'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Controller=require('./tizen4-source-diagnostic/controller'),Mirror=require('./helpers/diagnostic-source-mirror');
function memory(initial){
  const values=Object.assign({},initial||{});
  return {values,getItem:k=>Object.prototype.hasOwnProperty.call(values,k)?values[k]:null,setItem:(k,v)=>{values[k]=String(v);}};
}
function harness(initial){
  const storage=memory(initial),calls={preflight:0,delete:0},states=[];
  let preflight,callbacks,timeout;
  const c=Controller.create({storage,mirror:Mirror.create(storage),
    api:{preflight:cb=>{calls.preflight++;preflight=cb;},deleteDatabase:cb=>{calls.delete++;callbacks=cb;}},
    setTimeout:cb=>{timeout=cb;return 1;},clearTimeout:()=>{},onState:s=>states.push(s)});
  return {storage,c,calls,states,preflight:(e,v)=>preflight(e,v),callbacks:()=>callbacks,timeout:()=>timeout()};
}
function ready(h){assert.equal(h.c.init(),'idle');assert(h.c.preflight());h.preflight(null,'synthetic-source');assert.equal(h.c.state(),'ready');}
test('requires source, exact mirror, confirmation and native success without further DB calls',()=>{
  const h=harness({streamx_playlist_url:'stale',streamx_resume_v1:'synthetic-resume'});ready(h);
  assert.equal(h.storage.getItem('streamx_playlist_url'),'synthetic-source');
  assert.equal(h.c.deleteCatalog(false),false);
  assert.equal(h.c.deleteCatalog(true),true);assert.equal(h.c.deleteCatalog(true),false);
  assert.equal(h.calls.delete,1);h.callbacks().onsuccess();
  assert.equal(h.c.state(),'complete');assert.equal(h.storage.getItem('streamx_resume_v1'),'synthetic-resume');
  assert.equal(h.storage.getItem('streamx_playlist_url'),'synthetic-source');
  assert.equal(h.c.preflight(),false);assert.equal(h.calls.preflight,1);
  assert(!JSON.stringify(h.states).includes('synthetic-source'));
});
test('changed mirror or marker failure prevents deletion; post-delete mismatch fails closed',()=>{
  const h=harness();ready(h);h.storage.setItem('streamx_playlist_url','changed');
  assert.equal(h.c.deleteCatalog(true),false);assert.equal(h.calls.delete,0);assert.equal(h.c.state(),'failed');
  const marker=harness();ready(marker);marker.storage.setItem=()=>{throw Error('private');};
  assert.equal(marker.c.deleteCatalog(true),false);assert.equal(marker.calls.delete,0);
  const later=harness();ready(later);later.c.deleteCatalog(true);
  later.storage.setItem('streamx_playlist_url','changed');later.callbacks().onsuccess();
  assert.equal(later.c.state(),'failed');assert(!JSON.stringify(later.states).includes('synthetic-source'));
});
test('blocked, timeout, late callbacks and restart never permit reopening or retry',()=>{
  for(const event of ['onblocked','timeout']){
    const h=harness();ready(h);h.c.deleteCatalog(true);
    if(event==='timeout')h.timeout();else h.callbacks().onblocked();
    h.callbacks().onsuccess();assert.equal(h.c.state(),'pending');
    assert.equal(h.c.deleteCatalog(true),false);assert.equal(h.c.preflight(),false);
    const restarted=harness(h.storage.values);assert.equal(restarted.c.init(),'pending');
    assert.equal(restarted.c.preflight(),false);assert.equal(restarted.calls.delete,0);
  }
});
test('old complete allowed, uncertain old/new markers and unavailable storage fail closed',()=>{
  const old=harness({[Controller.oldKey]:'complete'});assert.equal(old.c.init(),'idle');
  for(const value of ['pending','deleted','probing','clearing-source','failed','unknown']){
    const h=harness({[Controller.oldKey]:value});assert.equal(h.c.init(),'failed');
    assert.equal(h.c.preflight(),false);
  }
  for(const value of ['complete','failed','unknown']){
    const h=harness({[Controller.key]:value});assert.equal(h.c.init(),'failed');assert.equal(h.c.preflight(),false);
  }
  const c=Controller.create({storage:null,api:{},mirror:{}});assert.equal(c.init(),'failed');
});
test('preflight errors and storage write/read faults do not enable deletion or leak errors',()=>{
  const absent=harness();absent.c.init();absent.c.preflight();absent.preflight(null,null);
  assert.equal(absent.c.state(),'failed');assert.equal(absent.calls.delete,0);
  const bad=harness();bad.c.init();bad.c.preflight();bad.preflight('private-exception','synthetic-source');
  assert.equal(bad.c.state(),'failed');assert(!JSON.stringify(bad.states).includes('private-exception'));
  const write=harness();write.c.init();write.c.preflight();write.storage.setItem=()=>{throw Error('private');};
  write.preflight(null,'synthetic-source');assert.equal(write.c.state(),'failed');assert.equal(write.calls.delete,0);
  const read=harness();read.c.init();read.c.preflight();
  const get=read.storage.getItem;read.storage.getItem=k=>{if(k==='streamx_playlist_url')throw Error('private');return get(k);};
  read.preflight(null,'synthetic-source');assert.equal(read.c.state(),'failed');assert.equal(read.calls.delete,0);
});
test('TV-like keydown repeat, focus change, keyup and native clicks require distinct OK',()=>{
  const elements={},handlers={},storage=memory(),calls={preflight:0,delete:0};
  const doc={readyState:'complete',activeElement:null,getElementById:id=>elements[id],addEventListener:(name,fn)=>{handlers[name]=fn;}};
  for(const id of ['status','detail','preflight','accept-loss','confirm']){
    const e=elements[id]={id,disabled:false,textContent:'',attributes:{}};
    e.focus=()=>{doc.activeElement=e;};e.setAttribute=(k,v)=>{e.attributes[k]=v;};
    e.click=()=>{if(!e.disabled&&e.onclick)e.onclick({preventDefault(){}});};
  }
  const source='synthetic-private-value';
  const context={document:doc,localStorage:storage,indexedDB:{deleteDatabase(){calls.delete++;return {};}},
    StreamXDiagnosticSourceMirror:Mirror,StreamXSourceDiagnosticController:{create:options=>{
      options.setTimeout=()=>1;options.clearTimeout=()=>{};return Controller.create(options);
    }},
    StreamXSourcePreflight:{create:()=>cb=>{calls.preflight++;cb(null,source);}},setTimeout:()=>1,clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync('tests/tizen4-source-diagnostic/diagnostic.js','utf8'),context);
  const key=(keyCode,repeat)=>handlers.keydown({keyCode,repeat,preventDefault(){}});
  const up=()=>handlers.keyup({keyCode:13});
  key(13);key(13,true);elements['accept-loss'].click();assert.equal(calls.preflight,1);
  up();key(40);key(13);key(13,true);elements['accept-loss'].click();
  assert.equal(elements['accept-loss'].attributes['aria-pressed'],'true');
  key(40);key(13,true);elements.confirm.click();assert.equal(calls.delete,0);
  up();key(13);key(13,true);elements.confirm.click();assert.equal(calls.delete,1);
  assert(!Object.values(elements).some(e=>e.textContent.includes(source)));
});
