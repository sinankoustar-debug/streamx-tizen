'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Repository=require('../js/catalog-repository');
const {model}=require('./helpers/idb-model');
const {harness,until,tick,deletableModel}=require('./helpers/app-model');
const makePlaylist=require('../scripts/generate-synthetic-playlist').makePlaylist;
const NAME=Repository.DATABASE_NAME;
const url=n=>'https://streamx-test.invalid/list-'+n;
const call=(repo,method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(e,v)=>e?reject(e):resolve(v)));
const response=text=>({ok:true,text:async()=>text});
function small(groups=['News','Sport','Cinema Movies','Drama Series']){return groups.map((g,i)=>'#EXTINF:-1 tvg-id="synthetic-'+i+'" group-title="'+g+'",Fictional '+i+'\nhttps://streamx-test.invalid/stream-'+i+'\n').join('');}
async function seed(n=200,text=makePlaylist(n)){
 const db=model(),store=new Map(),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,mirror:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
 const result=await call(repo,'sync',{sourceUrl:url('old'),text});repo.close();return {db,store,result};
}
async function app(t,options={}){const h=harness(options);t.after(()=>h.close());await h.settle();return h;}
function pair(h){const s=h.db.inspect(NAME,'appState').find(v=>v.key==='active');return s&&{catalogId:s.catalogId,url:s.activePlaylistUrl};}
function videoSnapshot(h){const v=h.el('video');return {src:v.src,time:v.currentTime,pauses:v.pauseCalls,plays:v.playCalls,loads:v.loadCalls,writes:v.srcWrites};}
function decorateProgress(h,hook){const original=h.repo.sync;h.repo.sync=(input,cb)=>original({...input,onProgress(p){input.onProgress(p);hook(p);}},cb);}

test('startup maintenance gate blocks unsafe markers and all interactive routes before repository creation',async t=>{
 const keys=['streamx_delete_diagnostic_v1','streamx_source_diagnostic_v1','streamx_maintenance_v1'];
 const cases=[];
 for(const key of keys)for(const value of ['preparing','pending','unknown','blocked','timeout','interrupted','failed','', '{}'])cases.push({key,value});
 for(const value of ['clearing-source','deleted','probing'])cases.push({key:keys[0],value});
 for(const value of ['Complete','complete ','"complete"'])cases.push({key:keys[2],value});
 for(const key of keys)cases.push({readFailure:key});
 cases.push({storageFailure:true});
 for(const item of cases){
  let opens=0,creates=0;
  const store=new Map(item.key?[[item.key,item.value]]:[]);
  const h=harness({store,beforeStart(c){
   const open=c.indexedDB.open;c.indexedDB.open=function(...args){opens++;return open.apply(this,args);};
   const create=c.StreamXRepository.create;c.StreamXRepository.create=function(...args){creates++;return create.apply(this,args);};
   if(item.readFailure){const get=c.localStorage.getItem;c.localStorage.getItem=function(key){if(key===item.readFailure)throw Error('private-error');return get.call(this,key);};}
   if(item.storageFailure)Object.defineProperty(c,'localStorage',{get(){throw Error('private-error');}});
  }});
  t.after(()=>h.close());
  assert.equal(creates,0,JSON.stringify(item));assert.equal(opens,0,JSON.stringify(item));
  assert(h.el('app').classList.contains('hidden'));assert(!h.el('startup-blocked').classList.contains('hidden'));
  for(const id of ['settings-btn','load-playlist','storage-info','catalog-reset'])h.el(id).click();
  await tick();assert.equal(opens,0);assert.equal(h.requests.length,0);assert.deepEqual(h.writes,[]);
  assert.deepEqual([...store],item.key?[[item.key,item.value]]:[]);
  h.close();
 }
});
test('completed diagnostics permit ordinary offline startup',async t=>{
 const data=await seed(4,small());data.store.set('streamx_delete_diagnostic_v1','complete');data.store.set('streamx_source_diagnostic_v1','complete');data.store.set('streamx_maintenance_v1','complete');
 const h=await app(t,data);assert.equal(h.calls.methods.init,1);assert.equal(h.state.catalog.count,4);
 assert.equal(h.requests.length,0);assert(h.el('startup-blocked').classList.contains('hidden'));
});
test('completed source diagnostic permits explicit sync after a fresh empty database restart',async t=>{
 const store=new Map([['streamx_source_diagnostic_v1','complete'],['streamx_playlist_url',url('seed')]]);
 const h=await app(t,{store});assert.equal(h.requests.length,0);assert.equal(h.state.catalog,null);
 h.start(url('seed'));await h.settle();assert.equal(h.requests.length,1);assert.equal(h.state.catalog.count,10);
});

test('existing empty DB is not a bootstrap, even with a legacy seed and missing attempt',async t=>{
 const db=model(),r=Repository.create({indexedDB:db,keyRange:db.keyRange});await call(r,'init');r.close();
 const h=await app(t,{db,saved:url('seed')});assert.equal(h.requests.length,0);assert.equal(h.state.catalog,null);assert(!h.el('settings').classList.contains('hidden'));
});
test('fresh saved source waits for explicit import and never retries on restart',async t=>{
 let h;const db=model(),store=new Map([['streamx_playlist_url',url('seed')]]);
 h=await app(t,{db,store,fetch:async()=>{throw Error('synthetic-sensitive-error');}});
 assert.equal(h.requests.length,0);h.start(url('seed'));await h.settle();assert.equal(h.requests.length,1);assert.equal(h.state.catalog,null);assert.equal(pair(h),undefined);h.close();
 const next=await app(t,{db,store});assert.equal(next.requests.length,0);assert.equal(next.state.catalog,null);
 next.start(url('retry'));await next.settle();assert.equal(next.requests.length,1);assert.equal(next.state.catalog.count,10);
});
test('ordinary offline restart chooses Live and restores its real group without any playlist request',async t=>{
 const data=await seed(4,small());const h=await app(t,data);h.groups()[1].click();await h.settle();const id=h.state.groupId;
 h.context.__testAPI.setView('movies');await h.settle();h.close();
 const next=await app(t,{...data,fetch:async()=>{throw Error('OFFLINE');},beforeStart(c){c.StreamXCatalog.createBuilder=()=>{throw Error('FULL_CATALOG_FORBIDDEN');};}});
 assert.equal(next.requests.length,0);assert.equal(next.state.view,'live');assert.equal(next.state.groupId,id);assert.equal(next.state.entries.length,0);assert.equal(typeof next.state.catalog.getBatch,'undefined');assert.equal(next.items().length,1);
});
test('missing stored group falls back to the first nonempty Live group',async t=>{
 const data=await seed(4,small());data.db.corrupt(NAME,'appState','preferences',()=>({key:'preferences',lastLiveGroupId:'g1:missing'}));
 const h=await app(t,data);assert.equal(h.state.category,'News');assert.equal(h.requests.length,0);
});
test('movies-only data starts in an empty Live view without another import',async t=>{
 const h=await app(t,await seed(1,small(['Cinema Movies'])));assert.equal(h.state.view,'live');assert.equal(h.items().length,0);assert.equal(h.requests.length,0);
 h.context.__testAPI.setView('movies');await h.settle();assert.equal(h.items().length,1);
});
for(const name of ['UnknownError','VersionError'])test('open '+name+' never falls through to a network bootstrap',async t=>{
 const db=model();db.openFault=name;const h=await app(t,{db,saved:url('seed')});assert.equal(h.requests.length,0);assert.equal(h.state.catalog,null);assert(!h.el('load-playlist').disabled);
});
test('blocked DB has a recoverable local error and zero downloads',async t=>{
 const db=model();db.blocked=true;const h=await app(t,{db,saved:url('seed')});assert.equal(h.requests.length,0);assert(h.el('sync-status').textContent.includes('Speicher'));
});
test('broken metadata cannot trigger bootstrap or display an unvalidated generation',async t=>{
 const data=await seed();data.db.corrupt(NAME,'catalogMeta',['catalog',data.result.catalog.catalogId],()=>undefined);
 const h=await app(t,data);assert.equal(h.state.catalog,null);assert.equal(h.requests.length,0);assert.equal(h.items().length,0);
 h.start(url('manual-recovery'));await h.settle();assert.equal(h.state.catalog,null);assert.equal(h.requests.length,0);assert(h.el('sync-status').textContent.includes('Katalog löschen'));
});
test('previous-pair recovery restores its own URL on startup without fetch',async t=>{
 const data=await seed();const r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange});const current=await call(r,'sync',{sourceUrl:url('new'),text:makePlaylist(10)});r.close();
 data.db.corrupt(NAME,'catalogMeta',['catalog',current.catalog.catalogId],()=>undefined);
 const h=await app(t,data);assert.equal(h.state.catalog.catalogId,data.result.catalog.catalogId);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));assert.equal(h.requests.length,0);
});
test('manual URL switch is refused before download while the catalog exists',async t=>{
 const h=await app(t,await seed());const old=pair(h);
 h.start(url('candidate'));await h.settle();assert.equal(h.requests.length,0);assert.deepEqual(pair(h),old);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));assert(h.el('sync-status').textContent.includes('Katalog löschen'));
});
for(const [name,fetcher]of [['network',async()=>{throw Error('synthetic-sensitive-error');}],['HTTP',async()=>({ok:false})],['empty',async()=>response('')],['malformed',async()=>response('#EXTINF:-1,Missing URL\n')]])test('manual '+name+' failure cannot publish an incomplete catalog',async t=>{
 const h=await app(t);h.respond(fetcher);h.start(url('rejected'));await h.settle();
 assert.equal(h.requests.length,1);assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);
 assert(!h.el('sync-status').textContent.includes('synthetic-sensitive-error'));
});
test('QuotaExceededError in a later batch cannot publish an incomplete catalog',async t=>{
 const h=await app(t);let writes=0;assert.equal(h.db.inspect(NAME,'catalogEntries').length,0);
 h.db.onRequest=r=>r.store==='catalogEntries'&&r.method==='add'&&++writes===300?'QuotaExceededError':null;
 h.respond(async()=>response(makePlaylist(1000)));h.start(url('quota'));await h.settle();h.db.onRequest=null;
 assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);assert(h.el('sync-status').textContent.includes('Speicher'));assert(writes>=300);
});
for(const phase of ['downloading','parsing','staging','validating','preparing','publishing'])test('cancel at '+phase+' prevents activation and allows deliberate retry',async t=>{
 const h=await app(t);let cancelled=false;assert.equal(h.db.inspect(NAME,'catalogEntries').length,0);
 decorateProgress(h,p=>{if(p.phase===phase&&!cancelled){cancelled=true;h.context.__testAPI.cancel();}});
 h.respond(async()=>response(makePlaylist(1000)));h.start(url('cancelled'));await h.settle();
 assert(cancelled);assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);assert(h.el('sync-status').textContent.includes('abgebrochen'));
 h.respond(async()=>response(makePlaylist(10)));h.start(url('retry'));await h.settle();assert.equal(h.state.catalog.count,10);assert.equal(pair(h).url,url('retry'));assert.equal(h.db.inspect(NAME,'appState').find(v=>v.key==='active').previousCatalogId,null);
});
test('double OK and native clicks after the focus moves cannot start another sync or abort it',async t=>{
 const h=await app(t);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));
 h.el('settings-btn').click();h.el('playlist-url').value=url('one');h.el('load-playlist').focus();h.key(13);assert.equal(h.document.activeElement,h.el('settings-cancel'));
 h.key(13,{repeat:true});h.nativeClick(h.document.activeElement);h.pointer(h.document.activeElement);h.key(13,{repeat:true});await until(()=>!!resolve);
 assert.equal(h.requests.length,1);assert(h.context.__testAPI.busy());h.up();resolve(response(makePlaylist(10)));await h.settle();assert.equal(h.state.activeUrl,url('one'));
});
test('missing keyup recovers after a quiet gap, arrows repeat, genuine pointers stay usable',async t=>{
 const h=await app(t,await seed());h.el('settings-btn').focus();h.key(13);assert(!h.el('settings').classList.contains('hidden'));
 h.advance(1400);h.el('close-settings').focus();h.key(13);assert(h.el('settings').classList.contains('hidden'));h.up();
 h.advance(600);h.pointer(h.el('settings-btn'));assert(!h.el('settings').classList.contains('hidden'));
 // Left/Right now belong to native text/IME editing, not geometric focus routing.
 h.el('playlist-url-focus').rect={left:300,top:100,width:200,height:50};h.el('load-playlist').rect={left:520,top:100,width:100,height:50};
 h.el('playlist-url-focus').click();assert.equal(h.key(39,{repeat:true}).defaultPrevented,false);assert.equal(h.document.activeElement.id,'playlist-url');h.key(10009);h.key(39,{repeat:true});assert.equal(h.document.activeElement.id,'load-playlist');
 h.key(10009);assert(h.el('settings').classList.contains('hidden'));
});
test('refused sync preserves playback, navigation and focus without downloading',async t=>{
 const h=await app(t,await seed(4,small()));h.items()[0].click();h.el('video').currentTime=87;const video=videoSnapshot(h),selected=h.state.selected,prior=pair(h),group=h.state.groupId;
 h.el('search-focus').focus();h.start(url('new'));await h.settle();
 assert.equal(h.requests.length,0);assert.deepEqual(pair(h),prior);assert.equal(h.state.groupId,group);assert.equal(h.state.selected,selected);assert.deepEqual(videoSnapshot(h),video);assert.equal(h.document.activeElement,h.el('search-focus'));
});
test('confirmed reset stops playback, preserves source and preferences, and requires manual import after reload',async t=>{
 const data=await seed(4,small());const h=await app(t,data);h.groups()[1].click();await h.settle();const preferences=h.db.inspect(NAME,'appState').find(v=>v.key==='preferences');h.items()[0].click();assert.equal(h.native.state,'PLAYING');
 h.key(10009);h.up(10009);h.advance(1300);h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();h.advance(1300);h.pointer(h.el('catalog-reset'));h.el('reset-yes').click();
 await until(()=>h.context.location.reloaded);assert.equal(h.native.state,'NONE');assert.equal(h.db.inspect(NAME,'catalogEntries').length,0);assert.equal(h.db.inspect(NAME,'catalogMeta').length,0);assert.equal(pair(h),undefined);assert.equal(h.requests.length,0);h.close();
 const next=await app(t,data);assert.equal(next.requests.length,0);assert.equal(next.store.get('streamx_playlist_url'),url('old'));assert.equal((await call(next.repo,'getConfiguration',{})).seedUrl,url('old'));assert.deepEqual(next.db.inspect(NAME,'appState').find(v=>v.key==='preferences'),preferences);
 next.respond(async()=>response(small()));next.start(url('new'));await next.settle();assert.equal(next.requests.length,1);assert.equal(next.state.activeUrl,url('new'));assert.equal(next.native.state,'NONE');
});
function fullResetFakes(options={}){
 const result={deletes:0,preflights:0,entries:0,request:null};
 result.beforeStart=c=>{
  const create=c.StreamXRepository.create;
  c.StreamXRepository.create=function(...args){const repo=create(...args);repo.enterMaintenance=cb=>{result.entries++;if(options.maintenance)options.maintenance(cb);else cb(null);};return repo;};
  c.StreamXMaintenanceSource.create=()=>cb=>{result.preflights++;if(options.preflight)options.preflight(cb);else cb(null,url('old'));};
  c.indexedDB.deleteDatabase=()=>{result.deletes++;return result.request={};};
  const controller=c.StreamXMaintenanceController.create;
  c.StreamXMaintenanceController.create=input=>controller({...input,timeoutMs:options.timeoutMs||1000});
 };
 return result;
}
function openFullReset(h){
 h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();
 h.advance(1300);h.pointer(h.el('full-reset'));
}
test('experimental full reset requires remote confirmation and explicit restart after verified late success',async t=>{
 const f=fullResetFakes({timeoutMs:20}),data=await seed(4,small()),h=await app(t,{...data,beforeStart:f.beforeStart});
 h.items()[0].click();openFullReset(h);assert.equal(h.document.activeElement.id,'full-reset-no');
 h.key(39);assert.equal(h.document.activeElement.id,'full-reset-yes');h.up(39);h.key(13);h.up();
 assert.equal(h.native.state,'NONE');assert.equal(f.entries,1);assert.equal(f.preflights,1);assert.equal(f.deletes,1);
 h.el('full-reset-yes').click();h.el('load-playlist').click();assert.equal(f.deletes,1);assert.equal(h.requests.length,0);
 f.request.onblocked();await new Promise(resolve=>setTimeout(resolve,35));
 assert(h.el('full-reset-restart').classList.contains('hidden'));assert.equal(h.context.location.reloaded,false);
 assert.equal(h.store.get('streamx_maintenance_v1'),'pending');f.request.onsuccess();
 assert.equal(h.store.get('streamx_maintenance_v1'),'complete');assert.equal(h.context.location.reloaded,false);assert.equal(h.document.activeElement.id,'full-reset-restart');
 h.advance(1300);h.key(13);h.up();assert.equal(h.context.location.reloaded,true);assert.equal(h.requests.length,0);
});
test('experimental reset cancellation and unsafe preflight never delete or allow restart',async t=>{
 const f=fullResetFakes({preflight:cb=>cb({code:'TIMEOUT',outcome:'uncertain'})}),h=await app(t,{...(await seed(4,small())),beforeStart:f.beforeStart});
 openFullReset(h);h.key(10009);h.up(10009);assert(h.el('full-reset-dialog').classList.contains('hidden'));assert.equal(f.entries,0);
 h.items()[0].focus();const writes=h.calls.methods.setSelection||0;
 h.advance(1300);h.pointer(h.el('full-reset'));h.el('full-reset-yes').click();assert.equal(f.entries,1);assert.equal(f.deletes,0);
 assert(h.el('full-reset-restart').classList.contains('hidden'));h.el('storage-info').click();h.el('load-playlist').click();
 h.key(13);h.up();await new Promise(resolve=>setTimeout(resolve,100));assert.equal(h.calls.methods.setSelection||0,writes);
 assert.equal(h.calls.methods.storageInfo||0,0);assert.equal(h.requests.length,0);assert.equal(h.context.location.reloaded,false);
});
test('terminal pre-delete failure permits only an explicit restart',async t=>{
 const f=fullResetFakes({preflight:cb=>cb({code:'INVALID',outcome:'terminal'})}),h=await app(t,{...(await seed(4,small())),beforeStart:f.beforeStart});
 openFullReset(h);h.el('full-reset-yes').click();assert.equal(f.deletes,0);assert.equal(h.context.location.reloaded,false);
 assert(!h.el('full-reset-restart').classList.contains('hidden'));h.advance(1300);h.pointer(h.el('full-reset-restart'));assert.equal(h.context.location.reloaded,true);assert.equal(h.requests.length,0);
});
test('experimental full reset repeats after real manual imports and explicit restarts',async t=>{
 const source=url('manual'),data={db:deletableModel(model()),store:new Map([['streamx_resume_v1','synthetic-resume']])};
 function noLeak(h){assert(!h.document.body.textContent.includes(source));assert(!String(h.el('playlist-url-focus').getAttribute('aria-label')).includes(source));}
 async function resetAndRestart(h){
  openFullReset(h);assert.equal(h.document.activeElement.id,'full-reset-no');assert.equal(h.db.inspect(NAME,'catalogEntries').length,10);
  h.key(39);h.up(39);assert.equal(h.document.activeElement.id,'full-reset-yes');h.key(13);
  for(let i=0;i<5;i++)h.key(13,{repeat:true});
  await until(()=>!h.el('full-reset-restart').classList.contains('hidden'),1500);
  assert.equal(h.store.get('streamx_maintenance_v1'),'complete');assert.equal(h.store.get('streamx_playlist_url'),source);assert.equal(h.store.get('streamx_resume_v1'),'synthetic-resume');
  assert.equal(h.context.location.reloaded,false);assert.equal(h.document.activeElement.id,'full-reset-restart');assert.deepEqual(h.requests,[source]);noLeak(h);
  h.key(13,{repeat:true});h.nativeClick(h.el('full-reset-restart'));assert.equal(h.context.location.reloaded,false);
  h.up();h.advance(1300);h.key(13);h.up();assert.equal(h.context.location.reloaded,true);h.close();
 }
 const h=await app(t,data);assert.equal(h.state.catalog,null);assert.equal(h.requests.length,0);
 h.start(source);await h.settle();assert.deepEqual(h.requests,[source]);assert.equal(h.state.catalog.count,10);assert.equal(pair(h).url,source);noLeak(h);
 await resetAndRestart(h);
 const next=await app(t,data);assert.equal(next.state.catalog,null);assert.equal(next.db.inspect(NAME,'catalogEntries').length,0);
 assert.equal(next.store.get('streamx_playlist_url'),source);assert.equal(next.el('playlist-url').value,source);assert.equal(next.requests.length,0);noLeak(next);
 next.start(source);await next.settle();assert.deepEqual(next.requests,[source]);assert.equal(next.state.catalog.count,10);assert.equal(pair(next).url,source);noLeak(next);
 await resetAndRestart(next);
 const last=await app(t,data);assert.equal(last.state.catalog,null);assert.equal(last.db.inspect(NAME,'catalogEntries').length,0);
 assert.equal(last.store.get('streamx_playlist_url'),source);assert.equal(last.el('playlist-url').value,source);assert.equal(last.store.get('streamx_resume_v1'),'synthetic-resume');assert.equal(last.requests.length,0);noLeak(last);
});
test('experimental reset refuses while a sync is active without cancelling it',async t=>{
 const f=fullResetFakes(),h=await app(t,{beforeStart:f.beforeStart});let resolve;
 h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('sync'));await until(()=>!!resolve);
 h.advance(1300);h.pointer(h.el('full-reset'));h.el('full-reset-yes').click();
 assert.equal(f.entries,0);assert.equal(f.deletes,0);assert.equal(h.requests.length,1);
 resolve(response(small()));await h.settle();assert.equal(h.state.catalog.count,4);
});
for(const baseline of [null,'complete'])test('synchronous repository maintenance busy restores '+String(baseline)+' baseline and permits an explicit retry',async t=>{
 const data=await seed(4,small()),f={entries:0,controllers:0,deletes:0,errors:[]};
 data.db.corrupt(NAME,'appState','bootstrap',()=>({key:'bootstrap',attempted:true}));
 if(baseline!==null)data.store.set('streamx_maintenance_v1',baseline);
 const deletable=deletableModel(data.db),db=new Proxy(deletable,{get(target,key){if(key==='deleteDatabase')return function(...args){f.deletes++;return target.deleteDatabase(...args);};return target[key];}});
 const h=await app(t,{db,store:data.store,beforeStart(c){
  const create=c.StreamXRepository.create;
  c.StreamXRepository.create=function(input){
   const repo=create(input),enter=repo.enterMaintenance;
   repo.enterMaintenance=function(callback){
    f.entries++;
    return enter.call(repo,function(error){f.errors.push(error&&error.code);callback(error);});
   };
   return repo;
  };
  const controller=c.StreamXMaintenanceController.create;
  c.StreamXMaintenanceController.create=function(input){f.controllers++;return controller(input);};
 }});
 // Keep a real repository cleanup operation open, outside the app's sync lock.
 let cleanupDone=false,delay=true;
 h.db.delayRequest=()=>{if(delay){delay=false;return 250;}return 0;};
 h.repo.cleanup(()=>{cleanupDone=true;});
 await until(()=>h.calls.pending>0);
 assert.equal(cleanupDone,false);
 const source=url('old');
 openFullReset(h);h.key(39);h.up(39);h.key(13);h.up();
 assert.deepEqual(f.errors,['REPO_SYNC_BUSY']);assert.equal(f.entries,1);assert.equal(f.controllers,1);
 assert.equal(f.deletes,0);assert.equal(cleanupDone,false);assert.equal(h.requests.length,0);
 if(baseline===null)assert(!h.store.has('streamx_maintenance_v1'));
 else assert.equal(h.store.get('streamx_maintenance_v1'),baseline);
 assert(!h.el('operation-dialog').classList.contains('hidden'));
 assert(h.el('operation-message').textContent.includes('Datenbank wurde nicht geändert'));
 assert.equal(h.el('full-reset-restart').textContent,'Zur App zurückkehren');
 assert(!h.el('full-reset-restart').classList.contains('hidden'));
 assert(!h.document.body.textContent.includes(source));
 assert(!String(h.el('playlist-url-focus').getAttribute('aria-label')).includes(source));

 // Return is an explicit remote action: it must leave the app in place and
 // release the maintenance hold before a fresh controller can be attempted.
 h.key(13);h.up();
 assert.equal(h.context.location.reloaded,false);
 assert.equal(h.context.__testAPI.busy(),false);
 assert(h.el('operation-dialog').classList.contains('hidden'));
 assert.equal(h.document.activeElement,h.el('full-reset'));
 await h.settle();assert.equal(cleanupDone,true);
 h.db.delayRequest=null;

 openFullReset(h);h.key(39);h.up(39);h.key(13);h.up();
 await until(()=>!h.el('full-reset-restart').classList.contains('hidden'));
 assert.equal(f.controllers,2);assert.equal(f.entries,2);assert.deepEqual(f.errors,['REPO_SYNC_BUSY',null]);
 assert.equal(f.deletes,1,h.el('operation-message').textContent);assert.equal(h.store.get('streamx_maintenance_v1'),'complete');
 assert.equal(h.requests.length,0);assert.equal(h.context.location.reloaded,false);
 h.key(13,{repeat:true});h.up(13);h.nativeClick(h.el('full-reset-restart'));
 assert.equal(f.deletes,1);assert.equal(h.requests.length,0);assert.equal(h.context.location.reloaded,false);
});
test('failed post-commit mirror update is a warning; next startup repairs from the committed pair',async t=>{
 const data={db:model(),store:new Map([['streamx_playlist_url',url('old')]])};const h=await app(t,data);h.mirror.failWrite=true;h.start(url('new'));await h.settle();
 assert.equal(pair(h).url,url('new'));assert.equal(h.state.activeUrl,url('new'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));assert(h.el('sync-status').textContent.includes('gespeichert'));
 h.close();const next=await app(t,data);assert.equal(next.requests.length,0);assert.equal(next.state.activeUrl,url('new'));assert.equal(next.store.get('streamx_playlist_url'),url('new'));
});
test('view preparation failure occurs before publication',async t=>{
 const h=await app(t);const original=h.repo.sync;
 h.repo.sync=(input,cb)=>original({...input,prepare(view,done){done(Error('synthetic-sensitive-error'));}},cb);
 h.start(url('new'));await h.settle();assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);
});
test('read-only prepared candidate is inaccessible through public reads and expires after commit',async()=>{
 const data=await seed();const r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange});let capability;
 const result=await call(r,'sync',{sourceUrl:url('new'),text:makePlaylist(500),prepare(view,done){capability=view;
  Promise.all([call(r,'getMetadata'),call(view,'query',{type:'live',limit:7})]).then(([active,page])=>{assert.equal(active.catalogId,data.result.catalog.catalogId);assert.equal(page.items.length,7);assert.equal(view.metadata.committedPlaylistUrl,undefined);done(null,{safe:true});done(Error('IGNORED'));},done);
 }});assert.deepEqual(result.prepared,{safe:true});await assert.rejects(call(capability,'query',{type:'live'}),{code:'REPO_PREVIEW_CLOSED'});r.close();
});
test('prepared-view timeout and late callback cannot activate a candidate',async()=>{
 const data=await seed();const r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange,timeoutMs:30});let ready;
 await assert.rejects(call(r,'sync',{sourceUrl:url('late'),text:makePlaylist(10),prepare(view,done){ready=done;}}),{code:'REPO_PREPARE_TIMEOUT'});
 ready(null,{});assert.equal((await call(r,'getMetadata')).catalogId,data.result.catalog.catalogId);r.close();
});
test('preparation restarts for user navigation that changes while candidate reads are in flight',async t=>{
 const h=await app(t);const browser=h.context.StreamXCatalogBrowser,load=browser.load;let changed=false;
 browser.load=function(source,request,done){return load(source,request,function(e,v){if(source!==h.repo&&!changed){changed=true;h.context.__testAPI.setView('movies');}done(e,v);});};
 h.respond(async()=>response(small()));h.start(url('raced'));await h.settle();assert(changed);assert.equal(h.state.view,'movies');assert(h.items()[0].streamxKey.includes('movies'));assert.equal(h.state.activeUrl,url('raced'));
});
test('navigation during the final commit is reconciled after commit without restoring an old view',async t=>{
 const h=await app(t);let changed=false;
 h.db.beforeCommit=tx=>{if(!changed&&[...(tx.changes.get('appState')||new Map()).values()].some(v=>v&&v.key==='active')){changed=true;h.context.__testAPI.setView('series');}};
 h.respond(async()=>response(small()));h.start(url('final-race'));await h.settle();assert(changed);assert.equal(h.state.view,'series');assert(h.items()[0].streamxKey.includes('series'));
});
test('a new deliberate OK can cancel; its trailing native click cannot restart after focus returns',async t=>{
 const h=await app(t);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.el('load-playlist').focus();h.el('playlist-url').value=url('one');h.key(13);await until(()=>!!resolve);h.up();h.key(13);h.up();await h.settle();
 assert.equal(h.document.activeElement,h.el('load-playlist'));h.nativeClick(h.document.activeElement);await tick();assert.equal(h.requests.length,1);assert.equal(pair(h),undefined);resolve(response(makePlaylist(10)));await h.settle();assert.equal(pair(h),undefined);
});
test('Back dismisses settings during manual import without cancelling or starting playback',async t=>{
 const h=await app(t);const video=videoSnapshot(h);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('pending'));await until(()=>!!resolve);h.key(10009);
 assert(h.el('settings').classList.contains('hidden'));assert(h.context.__testAPI.busy());assert.deepEqual(videoSnapshot(h),video);assert(!h.el('sync-cancel').disabled);h.el('sync-cancel').click();await h.settle();resolve(response(makePlaylist(10)));
});
test('DOM construction failure in candidate preparation cannot publish data',async t=>{
 const h=await app(t);const create=h.document.createElement;
 h.document.createElement=tag=>{if(tag==='button')throw Error('synthetic-sensitive-error');return create(tag);};
 h.start(url('dom-failed'));await h.settle();h.document.createElement=create;assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);
});
test('sender pagination uses bounded replaceable pages with correct next/back and focus fallback',async t=>{
 const h=await app(t,await seed(140,small(Array.from({length:140},()=> 'News'))));h.groups()[0].click();await h.settle();assert.equal(h.context.__testAPI.view().rows.length,100);assert(h.items().length<=40);assert(!h.el('page-next').disabled);
 h.el('page-next').focus();h.el('page-next').click();await h.settle();assert.equal(h.context.__testAPI.view().rows.length,40);assert(h.items().length<=40);assert(h.el('page-next').disabled);assert.equal(h.document.activeElement,h.items()[0]);
 h.el('page-prev').click();await h.settle();assert.equal(h.context.__testAPI.view().rows.length,100);assert(h.items().length<=40);assert(h.el('page-prev').disabled);
});
test('confirmed sparse search yields across bounded pages and reaches the final matching record',async t=>{
 const h=await app(t,await seed(1100,small(Array(1100).fill('News'))));h.search('1099');await h.settle();
 assert.equal(h.items().length,1);assert.equal(h.items()[0].streamxRecord.sequence,1099);assert(h.el('page-next').disabled);assert(h.el('search-status').textContent.includes('abgeschlossen'));
});
test('group pages keep all real groups reachable without loading all entries',async t=>{
 const h=await app(t,await seed(120,small(Array.from({length:120},(_,i)=>'Synthetic Group '+i))));
 assert.equal(h.context.__testAPI.view().groups.length,50);assert(h.groups().length<=24);h.el('groups-next').click();await h.settle();assert.equal(h.context.__testAPI.view().groups.length,50);assert(h.groups().length<=24);
 h.groups()[0].click();await h.settle();assert.equal(h.state.category,'Synthetic Group 50');assert.equal(h.items().length,1);
 h.el('groups-next').click();await h.settle();assert.equal(h.context.__testAPI.view().groups.length,20);assert(h.groups().length<=24);assert(h.el('groups-next').disabled);h.el('groups-prev').click();await h.settle();assert.equal(h.context.__testAPI.view().groups.length,50);assert(h.groups().length<=24);
});
test('preference write failure leaves the catalog and URL intact',async t=>{
 const h=await app(t,await seed(4,small()));const prior=pair(h);h.db.onRequest=r=>r.store==='appState'&&r.method==='put'&&r.value&&r.value.key==='preferences'?'QuotaExceededError':null;
 h.groups()[1].click();await h.settle();h.db.onRequest=null;assert.deepEqual(pair(h),prior);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.state.category,'Sport');assert(h.el('sync-status').textContent.includes('Gruppenauswahl'));
});
test('download timeout releases UI lock and ignores a late network response',async t=>{
 const h=await app(t,{repoOptions:{downloadTimeoutMs:20}});let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('slow'));await h.settle();assert.equal(pair(h),undefined);assert(!h.el('load-playlist').disabled);
 resolve(response(makePlaylist(1000)));await h.settle();assert.equal(pair(h),undefined);assert.equal(h.state.catalog,null);
});
test('editing Backspace stays native and Enter finishes editing without sync',async t=>{
 const h=await app(t,await seed());h.el('settings-btn').click();h.el('playlist-url-focus').click();assert.equal(h.key(8).defaultPrevented,false);
 assert.equal(h.key(13).defaultPrevented,true);h.up();assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.equal(h.requests.length,0);
 assert(!h.el('settings').classList.contains('hidden'));
});
test('no startup downloader, full catalog builder or direct URL write remains in the M3U app path',()=>{
 const source=fs.readFileSync('app.js','utf8');assert(!/loadPlaylist\(true\)|parsePlaylistCatalog|StreamXCatalog\.createBuilder|localStorage\.setItem\('streamx_playlist_url'/.test(source));
 assert(!/repository\.claimBootstrap|if\s*\(claimed\)\s*loadPlaylist\(\)/.test(source));assert(source.includes('singleCatalog:true'));assert(!/setInterval|ReadableStream|AbortController|Worker\(/.test(source));
});
for(const n of [2000,10000,50000,100000])test('offline app scale '+n+' uses summaries, real groups and bounded repository pages',async t=>{
 const h=harness({...await seed(n),waitMs:45000,beforeStart(c){c.StreamXCatalog.createBuilder=()=>{throw Error('FULL_MATERIALIZATION');};}});t.after(()=>h.close());await h.settleForeground();
 assert.equal(h.requests.length,0);assert.equal(h.state.catalog.count,n);assert.equal(h.state.entries.length,0);assert(h.items().length<=100);assert(h.context.__testAPI.view().groups.length<=50);
 assert.equal(h.calls.methods.startup,1);assert.equal(h.calls.methods.query,1);assert(h.db.metrics.maxWriteRecords<=250);
});
