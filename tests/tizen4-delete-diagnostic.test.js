'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),
  path=require('node:path'),os=require('node:os'),Controller=require('./tizen4-delete-diagnostic/controller'),
  Builder=require('../scripts/build-streamx-delete-diagnostic'),vm=require('node:vm'),
  Store=require('../js/idb-store'),model=require('./helpers/idb-model').model,
  SourceMirror=require('./helpers/diagnostic-source-mirror');
function memory(initial){
  const values=Object.assign({},initial||{});
  return {values:values,getItem:function(key){return Object.prototype.hasOwnProperty.call(values,key)?values[key]:null;},
    setItem:function(key,value){values[key]=String(value);},removeItem:function(key){delete values[key];}};
}
function harness(overrides){
  const calls={preflight:0,delete:0,clear:0,recreate:0},storage=memory();
  let state=null,deleteCallbacks=null,timeoutCallback=null,preflightCallback=null,recreateCallback=null;
  const api={
    preflight:function(callback){calls.preflight+=1;preflightCallback=callback;},
    deleteDatabase:function(callbacks){calls.delete+=1;deleteCallbacks=callbacks;},
    clearLegacySource:function(){calls.clear+=1;return true;},
    recreateAndProbe:function(callback){calls.recreate+=1;recreateCallback=callback;}
  };
  Object.assign(api,overrides||{});
  const controller=Controller.create({storage:storage,api:api,setTimeout:function(callback){timeoutCallback=callback;return 1;},
    onState:function(next){state=next;}});
  return {calls,storage,controller,state:function(){return state;},deleteCallbacks:function(){return deleteCallbacks;},
    timeout:function(){timeoutCallback();},preflightResult:function(error,result){preflightCallback(error,result);},
    recreateResult:function(error){recreateCallback(error);}};
}
function ready(h){
  h.controller.init();assert.equal(h.controller.preflight(),true);
  h.preflightResult(null,{entries:0,metadata:0,active:false,lease:false});
  assert.equal(h.controller.state(),'ready');
}
function deleteSuccess(h){
  assert.equal(h.controller.deleteCatalog(true),true);
  h.deleteCallbacks().onsuccess();
  assert.equal(h.controller.state(),'deleted');
}
function tempWorkspace(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'streamx-delete-diagnostic-'));
  t.after(function(){
    const resolved=fs.realpathSync(base);
    assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));
    assert(path.basename(resolved).startsWith('streamx-delete-diagnostic-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  });
  return base;
}

test('host-only source mirror requires an authoritative input and exact unchanged readback',()=>{
  const storage=memory({streamx_playlist_url:'stale-synthetic',streamx_resume_v1:'resume-record'});
  const source=' synthetic-source ';
  const mirror=SourceMirror.create(storage);
  assert.deepEqual(mirror.verify(),{error:'NOT_PREPARED'});
  assert.deepEqual(mirror.prepare(source),{ok:true});
  assert.equal(storage.getItem('streamx_playlist_url'),source);
  assert.deepEqual(mirror.verify(),{ok:true});
  assert.equal(storage.getItem('streamx_resume_v1'),'resume-record');
  storage.setItem('streamx_playlist_url',source.trim());
  assert.deepEqual(mirror.verify(),{error:'MISMATCH'});
  assert.deepEqual(mirror.prepare('another-source'),{error:'ALREADY_ATTEMPTED'});
  for(const value of [null,'','  ','bad\nsource']){
    const invalid=SourceMirror.create(storage);
    assert.deepEqual(invalid.prepare(value),{error:'SOURCE_INVALID'});
    assert.deepEqual(invalid.verify(),{error:'NOT_PREPARED'});
  }
});

test('host-only source mirror reports fixed failures without exposing source or exceptions',()=>{
  const source='synthetic-private-value',storage=memory({streamx_playlist_url:'stale-synthetic'});
  storage.setItem=function(key,value){this.values[key]=value;throw new Error(source);};
  const failedWrite=SourceMirror.create(storage);
  assert.deepEqual(failedWrite.prepare(source),{error:'WRITE_FAILED'});
  assert.deepEqual(failedWrite.verify(),{error:'NOT_PREPARED'});
  const failedRead=SourceMirror.create({setItem(){},getItem(){throw new Error(source);}});
  assert.deepEqual(failedRead.prepare(source),{error:'READ_FAILED'});
  assert.deepEqual(failedRead.verify(),{error:'NOT_PREPARED'});
  const mismatch=SourceMirror.create({setItem(){},getItem(){return 'stale-synthetic';}});
  assert.deepEqual(mismatch.prepare(source),{error:'MISMATCH'});
  const later=memory(),verified=SourceMirror.create(later);
  assert.deepEqual(verified.prepare(source),{ok:true});
  later.getItem=function(){throw new Error(source);};
  assert.deepEqual(verified.verify(),{error:'READ_FAILED'});
  require('internal/deps/acorn/acorn/dist/acorn').parse(
    fs.readFileSync(path.resolve('tests/helpers/diagnostic-source-mirror.js'),'utf8'),{ecmaVersion:5});
});

test('diagnostic startup is inert and restart with pending marker never opens catalog',()=>{
  const h=harness();assert.equal(h.controller.init(),'idle');assert.deepEqual(h.calls,{preflight:0,delete:0,clear:0,recreate:0});
  const restarted=harness();restarted.storage.setItem(Controller.key,'pending');
  assert.equal(restarted.controller.init(),'pending');
  assert.equal(restarted.controller.preflight(),false);
  assert.deepEqual(restarted.calls,{preflight:0,delete:0,clear:0,recreate:0});
  const interruptedClear=harness();interruptedClear.storage.setItem(Controller.key,'clearing-source');
  assert.equal(interruptedClear.controller.init(),'failed');
  assert.equal(interruptedClear.controller.preflight(),false);
  assert.equal(interruptedClear.calls.preflight,0);
  const unknown=harness();unknown.storage.setItem(Controller.key,'unknown-future-phase');
  assert.equal(unknown.controller.init(),'failed');
  assert.equal(unknown.controller.preflight(),false);
  assert.equal(unknown.calls.preflight,0);
});

test('preflight rejects any nonempty catalog, active pair or foreign lease',()=>{
  for(const result of [
    {entries:1,metadata:0,active:false,lease:false},
    {entries:0,metadata:1,active:false,lease:false},
    {entries:0,metadata:0,active:true,lease:false},
    {entries:0,metadata:0,active:false,lease:true},
    {entries:0,metadata:0,active:false,lease:false,quarantine:true}
  ]){
    const h=harness();h.controller.init();h.controller.preflight();h.preflightResult(null,result);
    assert.equal(h.controller.state(),'blocked');assert.equal(h.calls.delete,0);
  }
});

test('delete requires separate affirmative confirmation and a readable pending marker',()=>{
  const h=harness();ready(h);
  assert.equal(h.controller.deleteCatalog(false),false);assert.equal(h.calls.delete,0);
  h.storage.setItem=function(){};assert.equal(h.controller.deleteCatalog(true),false);
  assert.equal(h.calls.delete,0);assert.equal(h.controller.state(),'failed');
});

test('storage access and marker failures lock the diagnostic',()=>{
  const unavailable=Controller.create({storage:null});
  assert.equal(unavailable.init(),'failed');
  const h=harness();ready(h);deleteSuccess(h);
  h.storage.setItem=function(){throw new Error('unavailable');};
  assert.equal(h.controller.recreateAndProbe(),false);
  assert.equal(h.controller.state(),'failed');assert.equal(h.calls.recreate,0);
  const broken=memory();broken.removeItem=function(){throw new Error('unavailable');};
  assert.equal(Controller.clearLegacySource(broken),false);
});

test('browser adapter preflight and remote focus work against the existing IDB model',async()=>{
  const factory=model(),driver=Store.create({indexedDB:factory}),storage=memory();
  await new Promise((resolve,reject)=>driver.open(error=>error?reject(error):resolve()));
  await new Promise((resolve,reject)=>driver.run(['appState'],'readwrite',
    api=>api.store('appState').put({key:'bootstrap',attempted:true}),
    error=>error?reject(error):resolve()));
  driver.close();
  const elements={},handlers={};
  const document={readyState:'complete',activeElement:null,
    getElementById:id=>elements[id],addEventListener:(name,fn)=>{handlers[name]=fn;}};
  for(const id of ['status','detail','preflight','accept-loss','confirm','recreate']){
    const element=elements[id]={id,disabled:false,textContent:'',attributes:{}};
    element.focus=()=>{document.activeElement=element;};
    element.setAttribute=(name,value)=>{element.attributes[name]=value;};
    element.click=()=>{if(!element.disabled&&element.onclick)element.onclick({preventDefault(){}});};
  }
  const context={document,indexedDB:factory,localStorage:storage,StreamXIDBStore:Store,
    StreamXDeleteDiagnosticController:{create:function(options){
      options.setTimeout=function(){return 1;};return Controller.create(options);
    },clearLegacySource:Controller.clearLegacySource},setTimeout};
  vm.runInNewContext(fs.readFileSync(path.resolve('tests/tizen4-delete-diagnostic/diagnostic.js'),'utf8'),context);
  assert.equal(document.activeElement.id,'preflight');
  function key(keyCode,repeat){handlers.keydown({keyCode,repeat,preventDefault(){}});}
  function release(){handlers.keyup({keyCode:13});}
  key(13);elements.preflight.click();release();
  for(let i=0;i<100&&elements['accept-loss'].disabled;i++)await new Promise(resolve=>setTimeout(resolve,1));
  assert.equal(elements['accept-loss'].disabled,false);
  assert.equal(elements.confirm.disabled,true);
  key(40);assert.equal(document.activeElement.id,'accept-loss');
  key(13);key(13,true);elements['accept-loss'].click();
  assert.equal(elements['accept-loss'].attributes['aria-pressed'],'true');
  assert.match(elements['accept-loss'].textContent,/JA$/);assert.equal(elements.confirm.disabled,false);
  key(40);assert.equal(document.activeElement.id,'confirm');
  key(13,true);elements.confirm.click();assert.equal(storage.getItem(Controller.key),null);
  release();elements.confirm.click();assert.equal(storage.getItem(Controller.key),null);
  key(38);key(13);release();assert.equal(elements.confirm.disabled,true);
  assert.equal(elements['accept-loss'].attributes['aria-pressed'],'false');
  assert.match(elements['accept-loss'].textContent,/NEIN$/);
  key(13);release();key(40);key(13);
  assert.notEqual(storage.getItem(Controller.key),null);
});

test('blocked and timeout remain pending; only late native success enables manual recreate',()=>{
  const h=harness();ready(h);assert.equal(h.controller.deleteCatalog(true),true);
  h.deleteCallbacks().onblocked();h.timeout();
  assert.equal(h.controller.state(),'pending');assert.equal(h.controller.recreateAndProbe(),false);
  assert.equal(h.calls.recreate,0);
  h.deleteCallbacks().onsuccess();assert.equal(h.controller.state(),'deleted');
  assert.equal(h.calls.clear,1);
  assert.equal(h.controller.recreateAndProbe(),true);
  assert.equal(h.controller.state(),'probing');h.recreateResult(null);
  assert.equal(h.controller.state(),'complete');assert.equal(h.storage.getItem(Controller.key),'complete');
});

test('native terminal error and failed legacy-source clear fail closed',()=>{
  const failed=harness();ready(failed);failed.controller.deleteCatalog(true);
  failed.deleteCallbacks().onblocked();failed.deleteCallbacks().onerror();
  assert.equal(failed.controller.state(),'failed');assert.equal(failed.controller.recreateAndProbe(),false);
  const noClear=harness({clearLegacySource:function(){return false;}});ready(noClear);
  noClear.controller.deleteCatalog(true);noClear.deleteCallbacks().onsuccess();
  assert.equal(noClear.controller.state(),'failed');assert.equal(noClear.calls.recreate,0);
});

test('confirmed-reset cleanup removes only the legacy playlist mirror and leaves Resume untouched',()=>{
  const storage=memory({streamx_playlist_url:'legacy-value',streamx_resume_v1:'resume-record'});
  assert.equal(Controller.clearLegacySource(storage),true);
  assert.equal(storage.getItem('streamx_playlist_url'),null);
  assert.equal(storage.getItem('streamx_resume_v1'),'resume-record');
});

test('interrupted schema/write probe stays locked after restart',()=>{
  const h=harness();ready(h);deleteSuccess(h);
  assert.equal(h.controller.recreateAndProbe(),true);
  const restarted=harness();restarted.storage.setItem(Controller.key,'probing');
  assert.equal(restarted.controller.init(),'probing');
  assert.equal(restarted.controller.recreateAndProbe(),false);
  assert.equal(restarted.calls.recreate,0);
});

test('diagnostic staging keeps production allow-list and app startup out of experimental bundle',t=>{
  const destination=Builder.stage(path.join(tempWorkspace(t),'experiment'));
  const files=[];
  function walk(dir,prefix){
    fs.readdirSync(dir).forEach(function(name){
      const current=path.join(dir,name),relative=prefix?prefix+'/'+name:name;
      if(fs.statSync(current).isDirectory())walk(current,relative);else files.push(relative);
    });
  }
  walk(destination,'');
  assert.deepEqual(files.sort(),Builder.FILES.map(function(pair){return pair[1];}).sort());
  const html=fs.readFileSync(path.join(destination,'index.html'),'utf8');
  assert(!/app\.js|catalog-repository|player-avplay|resume-store/.test(html));
  assert(/controller\.js/.test(html)&&/diagnostic\.js/.test(html)&&/idb-store\.js/.test(html));
  const stagedConfig=fs.readFileSync(path.join(destination,'config.xml'),'utf8');
  const productionConfig=fs.readFileSync(path.resolve('config.xml'),'utf8');
  for(const value of ['id="StrmX2026A.StreamX"','package="StrmX2026A"','required_version="4.0"'])
    assert(stagedConfig.includes(value)&&productionConfig.includes(value));
  assert(!fs.existsSync(path.join(destination,'playlist-config.js')));
  const productionIndex=fs.readFileSync(path.resolve('index.html'),'utf8');
  assert(!productionIndex.includes('tizen4-delete-diagnostic'));
  assert(!productionIndex.includes('deleteDatabase'));
  const guard=fs.readFileSync(path.resolve('scripts/validate-offline.js'),'utf8');
  assert(/deleteDatabase/.test(guard));
  for(const file of ['tests/tizen4-delete-diagnostic/controller.js','tests/tizen4-delete-diagnostic/diagnostic.js']){
    const source=fs.readFileSync(path.resolve(file),'utf8');
    require('internal/deps/acorn/acorn/dist/acorn').parse(source,{ecmaVersion:5});
    assert(!source.includes('streamx_resume_v1'));
  }
});

test('diagnostic builder rejects symlinked sources',t=>{
  const base=tempWorkspace(t),real=path.join(base,'real'),inside=path.join(base,'inside');
  fs.mkdirSync(real);fs.writeFileSync(path.join(real,'source.js'),'synthetic');
  fs.symlinkSync(path.join(real,'source.js'),path.join(base,'source.js'));
  fs.symlinkSync(real,inside);
  assert.throws(()=>Builder.checkedSource('source.js',base),/DIAGNOSTIC_SOURCE_INVALID/);
  assert.throws(()=>Builder.checkedSource('inside/source.js',base),/DIAGNOSTIC_SOURCE_INVALID/);
  assert.throws(()=>Builder.checkedSource('../outside.js',base),/DIAGNOSTIC_SOURCE_INVALID/);
});
