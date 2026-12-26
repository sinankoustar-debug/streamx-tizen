'use strict';
// StreamX 1.3.4 storage regressions. R1-R10 are the root-cause reproductions
// (docs/STREAMX-1.3.4-ROOT-CAUSE-ANALYSIS.md) inverted to the fixed behavior.
// Synthetic model evidence only: not native Tizen IndexedDB or crash simulation.
const test=require('node:test'),assert=require('node:assert/strict');
const Repo=require('../js/catalog-repository.js'),Store=require('../js/idb-store.js');
const Metrics=require('../js/performance-metrics.js');
const {model}=require('./helpers/idb-model.js'),{harness,until}=require('./helpers/app-model.js');
const make=require('../scripts/generate-synthetic-playlist.js').makePlaylist;
const NAME=Repo.DATABASE_NAME,url='https://streamx-test.invalid/storage-134';
const STORES=['appState','catalogMeta','catalogEntries'];
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,v)=>e?reject(e):resolve(v)));
const resetCall=r=>new Promise((resolve,reject)=>r.resetCatalog(e=>e?reject(e):resolve()));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const generations=db=>new Set(db.inspect(NAME,'catalogEntries').map(e=>e.catalogId)).size;
const lease=db=>db.inspect(NAME,'appState').find(v=>v.key==='syncLease')||null;
async function seed(t,n=2000,extra={},db=model()){
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,...extra});
 t.after(()=>r.close());await call(r,'sync',{sourceUrl:url,text:make(n)});
 return {db,r,old:(await call(r,'getActive')).catalog.catalogId};
}
// Hold the native terminal event (complete or abort) of the next readwrite
// transaction for which arm() returns true. Delivery happens only via release().
function holdTerminal(db,arm,modeToHold='readwrite'){
 const nativeOpen=db.open,held={tx:null,complete:false,abort:false,deliver(){}};
 db.open=function(...args){
  const req=nativeOpen(...args);let success;
  Object.defineProperty(req,'onsuccess',{set(fn){success=fn;},get(){return success&&function(){
   const native=req.result.transaction;
   req.result.transaction=function(names,mode){
    const tx=native(names,mode);
    if(!held.tx&&mode===modeToHold&&arm(names)){
     held.tx=tx;let complete,abort,open=false;
     Object.defineProperty(tx,'oncomplete',{set(fn){complete=fn;},get(){return open?complete:()=>{held.complete=true;};}});
     Object.defineProperty(tx,'onabort',{set(fn){abort=fn;},get(){return open?abort:()=>{held.abort=true;};}});
     held.deliver=()=>{open=true;if(held.complete)complete({target:tx});else if(held.abort)abort({target:tx});};
    }
    return tx;
   };
   success();
  };}});
  return req;
 };
 return held;
}
function adapter(db,extra={}){const s=Store.create({indexedDB:db,timeoutMs:30,terminalGraceMs:30,...extra});return new Promise((resolve,reject)=>s.open(e=>e?reject(e):resolve(s)));}
const put=(s,value,body)=>new Promise(resolve=>{let n=0;s.run(['appState'],'readwrite',body||(api=>api.store('appState').put(value)),(e,v)=>{n++;resolve({e,v,count:()=>n});});});

test('R1 quota at lease acquisition: no download, active/source kept, exact subphase, no false cleanup flag',async t=>{
 const {db,r,old}=await seed(t);let loads=0;
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 let error;try{await call(r,'sync',{sourceUrl:url+'-new',load(){loads++;}});}catch(e){error=e;}
 assert.equal(error.code,'REPO_QUOTA');assert.equal(error.nativeName,'QuotaExceededError');
 assert.equal(error.subphase,'acquire');assert.equal(error.store,'appState');assert.equal(loads,0);
 const d=r.getStorageDiagnostics();
 assert.equal(d.failurePhase,'preflight');assert.equal(d.failure.subphase,'acquire');assert.equal(d.failure.nativeName,'QuotaExceededError');
 assert.equal(d.cleanupIncomplete,false);assert.equal(d.cleanupFailure,null);assert.equal(d.leaseReleased,true);assert.equal(d.removedRecords,0);
 assert.equal(d.acquire.open,'ok');assert.equal(d.acquire.read,'ok');assert.equal(d.acquire.put,'error');
 assert.equal(d.acquire.requestError.operation,'lease-put');assert.equal(d.acquire.requestError.nativeName,'QuotaExceededError');
 assert.equal(d.acquire.nativeTerminal.kind,'abort');assert.equal(typeof d.acquire.nativeTerminal.elapsedMs,'number');
 assert.deepEqual(Object.keys(d.acquire).sort(),['open','openMs','openError','read','readMs','put','putMs','requestError','transactionError','nativeTerminal'].sort());
 db.onRequest=null;assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
});

test('acquire diagnostic separates open/read/put and records explicit retry after transient quota',async t=>{
 const {db,r}=await seed(t,20),before=(await call(r,'getConfiguration',{})).activeUrl;let attempts=0,loads=0;
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='syncLease'&&++attempts===1?'QuotaExceededError':null;
 await assert.rejects(call(r,'sync',{sourceUrl:before,load(){loads++;}}),{code:'REPO_QUOTA',subphase:'acquire'});
 let diagnostic=r.getStorageDiagnostics().acquire;
 assert.equal(diagnostic.open,'ok');assert.equal(diagnostic.read,'ok');assert.equal(diagnostic.put,'error');
 assert.equal(diagnostic.nativeTerminal.kind,'abort');assert.equal(diagnostic.requestError.operation,'lease-put');
 assert.equal(loads,0);assert.equal(attempts,1);
 db.onRequest=null;
 const result=await call(r,'sync',{sourceUrl:before,text:make(21)});
 diagnostic=r.getStorageDiagnostics().acquire;
 assert.equal(result.catalog.count,21);assert.equal(diagnostic.open,'ok');assert.equal(diagnostic.read,'ok');
 assert.equal(diagnostic.put,'ok');assert.equal(diagnostic.nativeTerminal.kind,'complete');
 assert.equal(attempts,1);assert.equal(loads,0);
});

test('acquire diagnostic distinguishes commit-time abort from a lease request error',async t=>{
 const {db,r}=await seed(t,20);let armed=true;
 db.beforeCommit=tx=>{
  const pending=tx.changes.get('appState');
  if(armed&&tx.mode==='readwrite'&&pending&&pending.has(JSON.stringify('syncLease'))){armed=false;return 'QuotaExceededError';}
  return null;
 };
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1)}),{code:'REPO_QUOTA',subphase:'acquire'});
 const diagnostic=r.getStorageDiagnostics().lastSync.acquire;
 assert.equal(diagnostic.requestError,null);assert.equal(diagnostic.put,'ok');
 assert.equal(diagnostic.nativeTerminal.kind,'abort');assert.equal(diagnostic.nativeTerminal.error.nativeName,'QuotaExceededError');
 db.beforeCommit=null;assert.equal((await call(r,'getActive')).catalog.count,20);
});

test('acquire diagnostic keeps caller timeout separate from a late native complete',async t=>{
 const db=model(),initial=Repo.create({indexedDB:db,keyRange:db.keyRange});await call(initial,'sync',{sourceUrl:url,text:make(20)});initial.close();
 const held=holdTerminal(db,names=>names.length===1&&names[0]==='appState');
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:20,terminalGraceMs:20});t.after(()=>r.close());
 let loads=0;const failure=await new Promise(resolve=>r.sync({sourceUrl:url,text:make(1),load(){loads++;}},resolve));
 assert.equal(failure.code,'REPO_TRANSACTION_TIMEOUT');assert.equal(failure.outcome,'uncertain');assert(held.complete);
 assert.equal(loads,0);assert.equal(r.getStorageDiagnostics().acquire.nativeTerminal.kind,'timeout');
 held.deliver();await until(()=>r.getStorageDiagnostics().uncertainTransactions===0);
 const terminal=r.getStorageDiagnostics().acquire.nativeTerminal;
 assert.equal(terminal.kind,'complete');assert.equal(terminal.late,true);assert.equal(terminal.error,null);
});

test('blocked IndexedDB open is reported without acquire writes or an automatic retry',async t=>{
 const db=model();db.blocked=true;let writes=0;db.onRequest=i=>{if(['put','add','delete','clear'].includes(i.method))writes++;};
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:30});t.after(()=>r.close());
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1)}),{code:'REPO_OPEN_BLOCKED'});
 const diagnostic=r.getStorageDiagnostics().acquire;
 assert.equal(diagnostic.open,'error');assert.equal(diagnostic.openError.code,'REPO_OPEN_BLOCKED');
 assert.equal(diagnostic.read,'pending');assert.equal(diagnostic.put,'not-started');
 assert.equal(writes,0);
 db.resumeOpen();await wait(5);
 assert.equal(db.connections(NAME),0);
});

test('post-reset acquire quota preserves empty catalog and preferences across reopen until explicit retry',async t=>{
 const {db,r}=await seed(t,30),entry=(await call(r,'query',{type:'live'})).items[0];
 await call(r,'setLiveGroup',entry.groupId);await resetCall(r);
 const before=STORES.map(s=>db.inspect(NAME,s));let loads=0,attempts=0,writes=[];
 db.onRequest=(i,tx)=>{
  if(tx.mode==='readwrite'&&['put','add','delete','clear'].includes(i.method))writes.push([i.store,i.method,i.key]);
  if(i.store==='appState'&&i.method==='put'&&i.key==='syncLease'){attempts++;return 'QuotaExceededError';}
  return null;
 };
 await assert.rejects(call(r,'sync',{sourceUrl:url,singleCatalog:true,load(){loads++;}}),{code:'REPO_QUOTA',nativeName:'QuotaExceededError',subphase:'acquire',store:'appState'});
 assert.equal(attempts,1);assert.equal(loads,0);assert.deepEqual(writes,[['appState','put','syncLease']]);
 assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);assert.equal(lease(db),null);
 r.close();const next=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>next.close());
 assert.equal(await call(next,'getActive'),null);assert.equal((await call(next,'getConfiguration',{})).seedUrl,url);
 assert.equal(await call(next,'claimBootstrap'),false);assert.equal(attempts,1);assert.equal(loads,0);
 assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);
 db.onRequest=null;
 const result=await call(next,'sync',{sourceUrl:url,text:make(3),singleCatalog:true});
 assert.equal(result.catalog.count,3);assert.equal(generations(db),1);
 assert.deepEqual(db.inspect(NAME,'appState').find(v=>v.key==='preferences'),before[0].find(v=>v.key==='preferences'));
});

test('empty storageInfo completes normally and reports a delayed read as deadline without changing stores',async t=>{
 const {db,r}=await seed(t,3);await resetCall(r);const before=STORES.map(s=>db.inspect(NAME,s));
 const empty=await call(r,'storageInfo');
 assert.deepEqual({status:empty.status,complete:empty.complete,entries:empty.entries,groups:empty.groups,generations:empty.generations,bytes:empty.bytes},
  {status:'complete',complete:true,entries:0,groups:0,generations:0,bytes:0});
 assert.equal(empty.phases.active,null);assert(empty.phases.metadataRuns>0);assert(empty.phases.entryRuns>0);assert.equal(empty.phases.verifyRuns,1);
 r.close();const delayed=Repo.create({indexedDB:db,keyRange:db.keyRange,storageInfoDeadlineMs:5});t.after(()=>delayed.close());
 await call(delayed,'init');db.delayRequest=()=>30;
 const timed=await call(delayed,'storageInfo');db.delayRequest=null;
 assert.equal(timed.status,'deadline');assert.equal(timed.complete,false);
 assert.equal(timed.phases.active,'metadata');assert(timed.phases.activeMs>0);
 assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);
});

test('R2 quota renewing the lease during active validation reports validate-active',async t=>{
 const {db,r,old}=await seed(t);let puts=0;
 db.onRequest=i=>i.method==='put'&&i.key==='syncLease'&&++puts===2?'QuotaExceededError':null;
 await assert.rejects(call(r,'sync',{sourceUrl:url+'-new',text:make(1)}),{code:'REPO_QUOTA',subphase:'validate-active'});
 assert.equal(r.getStorageDiagnostics().failurePhase,'preflight');assert.equal(r.getStorageDiagnostics().failure.subphase,'validate-active');
 db.onRequest=null;assert.equal((await call(r,'getActive')).catalog.catalogId,old);
});

test('R3 preflight cleanup quota stops before download; no third generation; diagnostics accurate',async t=>{
 const {db,r}=await seed(t);await call(r,'sync',{sourceUrl:url,text:make(2001)});
 const active=(await call(r,'getActive')).catalog.catalogId;let loads=0,deletes=0;
 db.onRequest=i=>i.method==='delete'&&i.store==='catalogEntries'?(deletes++,'QuotaExceededError'):null;
 await assert.rejects(call(r,'sync',{sourceUrl:url,load(){loads++;}}),{code:'REPO_QUOTA',subphase:'cleanup',store:'catalogEntries'});
 assert.equal(loads,0);assert(deletes>0);assert.equal(generations(db),2);
 const d=r.getStorageDiagnostics();
 assert.equal(d.code,'REPO_QUOTA');assert.equal(d.phase,'failed');assert.equal(d.cleanupIncomplete,true);assert.equal(d.failure.subphase,'cleanup');
 db.onRequest=null;
 assert.equal((await call(r,'getActive')).catalog.catalogId,active);assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
 await call(r,'sync',{sourceUrl:url,text:make(2002)});assert(generations(db)<=2);
 assert.equal(r.getStorageDiagnostics().cleanupIncomplete,false);
});

test('R3b storage I/O failure in cleanup also stops and never deletes the active catalog',async t=>{
 const {db,r}=await seed(t,300);await call(r,'sync',{sourceUrl:url,text:make(301)});
 const active=(await call(r,'getActive')).catalog;
 db.onRequest=i=>i.method==='delete'&&i.store==='catalogEntries'?'UnknownError':null;
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(5)}),{code:'REPO_STORAGE_FAILED',nativeName:'UnknownError',subphase:'cleanup'});
 db.onRequest=null;
 assert.equal(db.inspect(NAME,'catalogEntries').filter(e=>e.catalogId===active.catalogId).length,301);
 assert.deepEqual((await call(r,'getActive')).catalog.counts,active.counts);
});

test('R4 reset UnknownError keeps all stores unchanged and reports native name, store and subphase',async t=>{
 const {db,r,old}=await seed(t);
 const before=STORES.map(s=>db.inspect(NAME,s));
 db.onRequest=i=>i.method==='clear'&&i.store==='catalogEntries'?'UnknownError':null;
 await assert.rejects(resetCall(r),{code:'REPO_STORAGE_FAILED',nativeName:'UnknownError',store:'catalogEntries',subphase:'reset'});
 assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);
 assert.equal(r.getStorageDiagnostics().failure.subphase,'reset');
 db.onRequest=null;assert.equal((await call(r,'getActive')).catalog.catalogId,old);
});

test('R5 repository reset refuses an active sync without side effects; the sync completes',async t=>{
 const {db,r}=await seed(t);let received;
 const before=STORES.map(s=>db.inspect(NAME,s).length);
 const pending=call(r,'sync',{sourceUrl:url+'-next',load(cb){received=cb;}});
 await until(()=>!!received);
 await assert.rejects(resetCall(r),{code:'REPO_SYNC_BUSY'});
 received(null,make(10));const result=await pending;
 assert.equal(result.catalog.count,10);assert.equal((await call(r,'getActive')).catalog.count,10);
 assert(before[1]>0);
});

test('R5b reset refuses during maintenance cleanup and concurrent resets resolve deterministically',async t=>{
 const {db,r}=await seed(t,50);let refused=null;
 db.onRequest=i=>{if(i.method==='openCursor'&&i.store==='catalogMeta'&&refused===null)r.resetCatalog(e=>{refused=e&&e.code;});return null;};
 await call(r,'cleanup');db.onRequest=null;assert.equal(refused,'REPO_SYNC_BUSY');
 assert.equal((await call(r,'getActive')).catalog.count,50);
 const first=resetCall(r),second=resetCall(r).then(()=>'ok',e=>e.code);
 await first;assert.equal(await second,'REPO_SYNC_BUSY');assert.equal(await call(r,'getActive'),null);
});

test('reset retains source and settings; no automatic re-import',async t=>{
 const {db,r}=await seed(t,30);const entry=(await call(r,'query',{type:'live'})).items[2];
 await call(r,'setLiveGroup',entry.groupId);
 await resetCall(r);
 const keys=db.inspect(NAME,'appState').map(v=>v.key).sort();
 assert.deepEqual(keys,['bootstrap','preferences','resetSource']);
 assert.equal(db.inspect(NAME,'appState').find(v=>v.key==='preferences').lastLiveGroupId,entry.groupId);
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);assert.equal(db.inspect(NAME,'catalogMeta').length,0);
 assert.equal((await call(r,'getConfiguration',{})).seedUrl,url);assert.equal(await call(r,'claimBootstrap'),false);
});

test('reset skips unchanged source and bootstrap puts under injected quota',async t=>{
 const {db,r}=await seed(t,10);
 db.corrupt(NAME,'appState','resetSource',()=>({key:'resetSource',url}));
 db.corrupt(NAME,'appState','bootstrap',()=>({key:'bootstrap',attempted:true}));
 db.onRequest=i=>i.store==='appState'&&i.method==='put'?'QuotaExceededError':null;
 await resetCall(r);db.onRequest=null;
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);
 assert.equal((await call(r,'getConfiguration',{})).seedUrl,url);
 assert.equal(await call(r,'claimBootstrap'),false);
});

test('reset updates a stale saved source from the active catalog',async t=>{
 const {db,r}=await seed(t,10);
 db.corrupt(NAME,'appState','resetSource',()=>({key:'resetSource',url:url+'-old'}));
 db.corrupt(NAME,'appState','bootstrap',()=>({key:'bootstrap',attempted:true}));
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='resetSource'?'QuotaExceededError':null;
 await assert.rejects(resetCall(r),{code:'REPO_QUOTA',store:'appState'});
 db.onRequest=null;assert.equal((await call(r,'getActive')).catalog.count,10);
 await resetCall(r);assert.equal((await call(r,'getConfiguration',{})).seedUrl,url);
});

for(const key of ['resetSource','bootstrap']){
 test('reset required '+key+' put quota aborts atomically',async t=>{
  const {db,r,old}=await seed(t,10);
  if(key==='bootstrap')db.corrupt(NAME,'appState','resetSource',()=>({key:'resetSource',url}));
  const before=STORES.map(s=>db.inspect(NAME,s));
  db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key===key?'QuotaExceededError':null;
  await assert.rejects(resetCall(r),{code:'REPO_QUOTA',store:'appState',subphase:'reset'});
  db.onRequest=null;assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);
  assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 });
}

for(const operation of ['clear-meta','clear-entries','verify','commit']){
 test('reset quota at '+operation+' preserves active and stores atomically',async t=>{
  const {db,r,old}=await seed(t,10);const before=STORES.map(s=>db.inspect(NAME,s));let clearSeen=false;
  db.onRequest=i=>{
   if(i.method==='clear')clearSeen=true;
   if(operation==='clear-meta'&&i.store==='catalogMeta'&&i.method==='clear')return 'QuotaExceededError';
   if(operation==='clear-entries'&&i.store==='catalogEntries'&&i.method==='clear')return 'QuotaExceededError';
   if(operation==='verify'&&clearSeen&&i.store==='catalogEntries'&&i.method==='count')return 'QuotaExceededError';
   return null;
  };
  if(operation==='commit')db.beforeCommit=()=>clearSeen?'QuotaExceededError':null;
  await assert.rejects(resetCall(r),{code:'REPO_QUOTA',subphase:'reset'});
  db.onRequest=null;db.beforeCommit=null;
  assert.deepEqual(STORES.map(s=>db.inspect(NAME,s)),before);
  assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 });
}

test('reset quota model: 152161 entries, 486 groups and an incomplete generation', {timeout:300000},async t=>{
 function playlist(count){
  const lines=['#EXTM3U'];
  for(let i=0;i<count;i++){
   lines.push('#EXTINF:-1 group-title="Synthetic group '+(i%243)+'",Synthetic channel '+i);
   lines.push('https://streamx-test.invalid/live/'+i+'.m3u8');
  }
  return lines.join('\n')+'\n';
 }
 const db=model(),r=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>r.close());
 await call(r,'init');assert.equal(await call(r,'claimBootstrap'),true);
 await call(r,'sync',{sourceUrl:url,text:playlist(76080)});
 const first=(await call(r,'query',{type:'live'})).items[0];await call(r,'setLiveGroup',first.groupId);
 const preferences=db.inspect(NAME,'appState').find(v=>v.key==='preferences');
 let validating=false;
 db.onRequest=i=>validating&&i.store==='appState'&&i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:playlist(76081),onProgress(p){if(p.phase==='validating')validating=true;}}),{code:'REPO_QUOTA'});
 db.onRequest=null;
 const entries=db.inspect(NAME,'catalogEntries'),metadata=db.inspect(NAME,'catalogMeta');
 assert.equal(entries.length,152161);assert.equal(metadata.filter(m=>m.kind==='group').length,486);
 assert.equal(metadata.filter(m=>m.status==='validating').length,1);
 db.onRequest=i=>i.store==='appState'&&i.method==='put'?'QuotaExceededError':null;
 await assert.rejects(resetCall(r),{code:'REPO_QUOTA',store:'appState',subphase:'reset'});
 db.onRequest=null;
 assert.equal(db.inspect(NAME,'catalogEntries').length,152161);
 assert.equal(db.inspect(NAME,'catalogMeta').filter(m=>m.kind==='group').length,486);
 assert.equal((await call(r,'getActive')).catalog.count,76080);
 db.corrupt(NAME,'appState','resetSource',()=>({key:'resetSource',url}));
 db.onRequest=i=>i.store==='appState'&&i.method==='put'?'QuotaExceededError':null;
 await resetCall(r);db.onRequest=null;
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);assert.equal(db.inspect(NAME,'catalogMeta').length,0);
 assert.deepEqual(db.inspect(NAME,'appState').find(v=>v.key==='preferences'),preferences);
 assert.equal((await call(r,'getConfiguration',{})).seedUrl,url);assert.equal(await call(r,'claimBootstrap'),false);
});

test('single catalog import refuses active or partial stores without cleanup or download',async t=>{
 const {db,r,old}=await seed(t,12);let loads=0;
 const input={sourceUrl:url,singleCatalog:true,load(){loads++;}};
 await assert.rejects(call(r,'sync',{sourceUrl:url,singleCatalog:'true',text:make(1)}),{code:'REPO_INPUT_INVALID'});
 await assert.rejects(call(r,'sync',input),{code:'REPO_CATALOG_NOT_EMPTY'});
 assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 db.corrupt(NAME,'appState','active',()=>undefined);
 await assert.rejects(call(r,'sync',input),{code:'REPO_CATALOG_NOT_EMPTY'});
 const meta=db.inspect(NAME,'catalogMeta');
 for(const row of meta)db.corrupt(NAME,'catalogMeta',row.key,()=>undefined);
 await assert.rejects(call(r,'sync',input),{code:'REPO_CATALOG_NOT_EMPTY'});
 assert.equal(loads,0);assert.equal(db.inspect(NAME,'catalogEntries').length,12);
});

test('single catalog import refuses a dangling active pointer or metadata alone',async t=>{
 const {db,r}=await seed(t,2);const active=db.inspect(NAME,'appState').find(v=>v.key==='active');
 for(const row of db.inspect(NAME,'catalogEntries'))db.corrupt(NAME,'catalogEntries',[row.catalogId,row.sequence],()=>undefined);
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 db.corrupt(NAME,'appState','active',()=>undefined);
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 for(const row of db.inspect(NAME,'catalogMeta'))db.corrupt(NAME,'catalogMeta',row.key,()=>undefined);
 db.corrupt(NAME,'appState','active',()=>active);
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 assert.deepEqual(db.inspect(NAME,'appState').find(v=>v.key==='active'),active);
});

test('single catalog import after explicit reset preserves settings and creates no backup',async t=>{
 const {db,r}=await seed(t,30);const entry=(await call(r,'query',{type:'live'})).items[2];
 await call(r,'setLiveGroup',entry.groupId);await resetCall(r);
 const saved=db.inspect(NAME,'appState').find(v=>v.key==='preferences');
 assert.equal(await call(r,'claimBootstrap'),false);
 const result=await call(r,'sync',{sourceUrl:url,text:make(31),singleCatalog:true});
 assert.equal(result.catalog.count,31);assert.equal(generations(db),1);
 assert.equal(db.inspect(NAME,'appState').find(v=>v.key==='active').previousCatalogId,null);
 assert.deepEqual(db.inspect(NAME,'appState').find(v=>v.key==='preferences'),saved);
});

test('single catalog does not download when stage completion is delayed past lease expiry',async t=>{
 let clock=1000,armed=false,loads=0;const db=model();
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>clock});t.after(()=>r.close());
 db.onRequest=i=>{if(i.store==='catalogEntries'&&i.method==='count')armed=true;return null;};
 db.afterCommit=()=>{if(armed){armed=false;clock+=120001;}};
 await assert.rejects(call(r,'sync',{sourceUrl:url,singleCatalog:true,load(){loads++;}}),{code:'REPO_LEASE_LOST'});
 db.onRequest=null;db.afterCommit=null;
 assert.equal(loads,0);assert.equal(await call(r,'getActive'),null);
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 await resetCall(r);assert.equal((await call(r,'sync',{sourceUrl:url,text:make(1),singleCatalog:true})).catalog.count,1);
});

test('single catalog import refuses after aborted or quota-failed reset',async t=>{
 const {db,r,old}=await seed(t,20);let loads=0;
 for(const fault of ['UnknownError','QuotaExceededError']){
  db.onRequest=i=>i.method==='clear'&&i.store==='catalogEntries'?fault:null;
  await assert.rejects(resetCall(r),{code:fault==='QuotaExceededError'?'REPO_QUOTA':'REPO_STORAGE_FAILED'});
  db.onRequest=null;
  await assert.rejects(call(r,'sync',{sourceUrl:url,singleCatalog:true,load(){loads++;}}),{code:'REPO_CATALOG_NOT_EMPTY'});
  assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 }
 assert.equal(loads,0);
});

test('single catalog import waits for uncertain reset to settle on the same controller',async t=>{
 const db=model(),initial=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>initial.close());
 await call(initial,'sync',{sourceUrl:url,text:make(20)});initial.close();
 let armed=true;const held=holdTerminal(db,()=>armed);
 let reconciled=false;
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:30,terminalGraceMs:30,onReconciled(e){if(!e)reconciled=true;}});t.after(()=>r.close());
 const error=await new Promise(resolve=>r.resetCatalog(e=>resolve(e)));armed=false;
 assert.equal(error.outcome,'uncertain');assert(held.complete);
 let loads=0;
 await assert.rejects(call(r,'sync',{sourceUrl:url,singleCatalog:true,load(){loads++;}}),{code:'REPO_STORAGE_UNCERTAIN'});
 held.deliver();await until(()=>r.getStorageDiagnostics().uncertainTransactions===0);
 await until(()=>reconciled);
 const result=await call(r,'sync',{sourceUrl:url,text:make(2),singleCatalog:true});
 assert.equal(result.catalog.count,2);assert.equal(loads,0);
});

test('single catalog lease blocks concurrent reset and stale download cannot publish after takeover',async t=>{
 let clock=1000;const db=model(),r=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>clock});
 const other=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>clock});
 t.after(()=>{r.close();other.close();});
 let received;const pending=call(r,'sync',{sourceUrl:url,singleCatalog:true,load(cb){received=cb;}}).catch(e=>e);
 await until(()=>!!received);await assert.rejects(resetCall(other),{code:'REPO_SYNC_BUSY'});
 await assert.rejects(call(other,'sync',{sourceUrl:url,text:make(2),singleCatalog:true}),{code:'REPO_SYNC_BUSY'});
 clock+=120001;
 await assert.rejects(call(other,'sync',{sourceUrl:url,text:make(2),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 await resetCall(other);
 const result=await call(other,'sync',{sourceUrl:url,text:make(3),singleCatalog:true});
 received(null,make(4));const late=await pending;
 assert.equal(late.code,'REPO_LEASE_LOST');assert.equal(result.catalog.count,3);
 assert.equal((await call(other,'getActive')).catalog.count,3);assert.equal(generations(db),1);
});

test('single catalog restart refuses unfinished candidate until explicit reset',async t=>{
 let clock=1000,received;const db=model();
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>clock});
 const pending=call(r,'sync',{sourceUrl:url,singleCatalog:true,load(cb){received=cb;}}).catch(e=>e);
 await until(()=>!!received);
 const restarted=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>clock});t.after(()=>{r.close();restarted.close();});
 await call(restarted,'init');assert.equal(await call(restarted,'getActive'),null);
 assert.equal(await call(restarted,'claimBootstrap'),false);
 clock+=120001;
 await assert.rejects(call(restarted,'sync',{sourceUrl:url,text:make(1),singleCatalog:true}),{code:'REPO_CATALOG_NOT_EMPTY'});
 await resetCall(restarted);
 await call(restarted,'sync',{sourceUrl:url,text:make(2),singleCatalog:true});
 received(null,make(4));assert.equal((await pending).code,'REPO_LEASE_LOST');
 assert.equal((await call(restarted,'getActive')).catalog.count,2);
});

test('single catalog 76080 to reset to 76081 synthetic entries', {timeout:300000},async t=>{
 const {db,r}=await seed(t,76080);
 await resetCall(r);
 assert.equal(db.inspect(NAME,'catalogMeta').length,0);assert.equal(db.inspect(NAME,'catalogEntries').length,0);
 const result=await call(r,'sync',{sourceUrl:url,text:make(76081),singleCatalog:true});
 assert.equal(result.catalog.count,76081);assert.equal(generations(db),1);
 assert.equal(db.inspect(NAME,'appState').find(v=>v.key==='active').previousCatalogId,null);
});

test('reset-specific default deadline does not change ordinary transaction timers',async t=>{
 const scheduled=[];let recording=false;
 const {r}=await seed(t,20,{setTimeout(fn,ms){if(recording)scheduled.push(ms);return setTimeout(fn,ms);}});
 recording=true;await resetCall(r);recording=false;
 assert(scheduled.includes(120000));assert(!scheduled.includes(15000));
 scheduled.length=0;recording=true;await call(r,'getActive');recording=false;
 assert(scheduled.includes(15000));assert(!scheduled.includes(120000));
});

test('reset-specific deadline permits delayed clear beyond the ordinary deadline',async t=>{
 const {db,r}=await seed(t,20,{timeoutMs:40,resetTimeoutMs:500});
 const before=db.inspect(NAME,'appState').find(v=>v.key==='preferences');
 let delayed=false,ticks=0;
 db.delayRequest=req=>{if(!delayed&&req.testMethod==='clear'&&req.source.name==='catalogEntries'){delayed=true;return 100;}return 0;};
 const timer=setInterval(()=>ticks++,10);
 try { await resetCall(r); } finally {clearInterval(timer);db.delayRequest=null;}
 assert(delayed);assert(ticks>0);
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);assert.equal(db.inspect(NAME,'catalogMeta').length,0);
 assert.deepEqual(db.inspect(NAME,'appState').find(v=>v.key==='preferences'),before);
 const diagnostic=r.getStorageDiagnostics().resetTerminal;
 assert.equal(diagnostic.terminal,'complete');assert.equal(diagnostic.timedOut,false);
 assert(diagnostic.elapsedMs>=40);
});

test('reset-specific timeout requests native abort during delayed clear',async t=>{
 const {db,r,old}=await seed(t,20,{timeoutMs:500,resetTimeoutMs:30});
 let delayed=false;
 db.delayRequest=req=>{if(!delayed&&req.testMethod==='clear'&&req.source.name==='catalogEntries'){delayed=true;return 100;}return 0;};
 await assert.rejects(resetCall(r),{code:'REPO_TRANSACTION_TIMEOUT',subphase:'reset'});
 db.delayRequest=null;
 assert(delayed);assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 assert.equal(db.inspect(NAME,'catalogEntries').length,20);
 const diagnostic=r.getStorageDiagnostics().resetTerminal;
 assert.equal(diagnostic.terminal,'abort');assert.equal(diagnostic.timedOut,true);
});

test('R6 failed lease release: warning and diagnostics; own orphaned lease is reclaimed without waiting for expiry',async t=>{
 let now=1000;const {db,r}=await seed(t,200,{now:()=>now});
 db.onRequest=i=>i.store==='appState'&&i.method==='delete'&&i.key==='syncLease'?'UnknownError':null;
 const result=await call(r,'sync',{sourceUrl:url,text:make(201)});
 assert.equal(result.warning,'REPO_LEASE_RELEASE_FAILED');
 const d=r.getStorageDiagnostics();assert.equal(d.leaseReleased,false);assert.equal(d.releaseFailure.subphase,'release');assert.equal(d.releaseFailure.nativeName,'UnknownError');
 assert.equal(d.code,'OK');assert(lease(db));
 db.onRequest=null;await call(r,'cleanup');assert.equal(lease(db),null);
 assert.equal((await call(r,'getActive')).catalog.count,201);
});

test('lease ownership: a live foreign lease blocks sync, cleanup and reset until expiry',async t=>{
 let now=1000;const db=model(),{r}=await seed(t,20,{now:()=>now},db);
 const other=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>now});t.after(()=>other.close());
 let received;const held=call(other,'sync',{sourceUrl:url+'-other',load(cb){received=cb;}}).catch(e=>e.code);
 await until(()=>!!received);
 const foreignLease=lease(db);
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1)}),{code:'REPO_SYNC_BUSY',subphase:'acquire'});
 const diagnostic=r.getStorageDiagnostics();assert.equal(diagnostic.acquire.read,'ok');assert.equal(diagnostic.acquire.put,'not-started');
 assert.equal(diagnostic.leaseReleased,true);assert.equal(lease(db).token,foreignLease.token);
 await assert.rejects(call(r,'cleanup'),{code:'REPO_SYNC_BUSY'});
 await assert.rejects(resetCall(r),{code:'REPO_SYNC_BUSY'});
 assert.equal((await call(r,'getActive')).catalog.count,20);
 now+=120001;await call(r,'cleanup');
 received(null,make(3));assert.equal(await held,'REPO_LEASE_LOST');
 assert.equal((await call(r,'getActive')).catalog.count,20);
});

test('R7 storageInfo reads at most 250 cursor records per transaction with exact totals',async t=>{
 const {db,r}=await seed(t);
 const expected=['catalogEntries','catalogMeta'].reduce((n,s)=>n+db.inspect(NAME,s).reduce((m,v)=>m+JSON.stringify(v).length*2,0),0);
 const meta=db.inspect(NAME,'catalogMeta');const perTx=new Map();
 db.onRequest=(i,tx)=>{if(i.method==='openCursor')perTx.set(tx,(perTx.get(tx)||0)+1);return null;};
 const info=await call(r,'storageInfo');db.onRequest=null;
 assert.equal(info.status,'complete');assert.equal(info.complete,true);
 assert.equal(info.entries,2000);assert.equal(info.generations,1);assert.equal(info.groups,meta.length-1);assert.equal(info.bytes,expected);
 assert.equal(info.records,2000+meta.length);assert(info.batches>=9);
 assert(Math.max(...perTx.values())<=251,'cursor steps per transaction '+Math.max(...perTx.values()));
});

test('storageInfo: concurrent change is reported as interrupted, deduplicated, deadline-bounded and cancelled by sync',async t=>{
 const {db,r}=await seed(t);let changed=false,visits=0;
 db.onRequest=i=>{if(i.method==='openCursor'&&i.store==='catalogEntries'&&++visits===100&&!changed){changed=true;db.corrupt(NAME,'appState','syncLease',()=>({key:'syncLease',token:'foreign',expiresAt:1}));}return null;};
 const interrupted=await call(r,'storageInfo');db.onRequest=null;db.corrupt(NAME,'appState','syncLease',()=>undefined);
 assert.equal(interrupted.status,'interrupted');assert.equal(interrupted.complete,false);
 const tx=db.metrics.transactions;const results=[];
 await new Promise(resolve=>{let n=0;const done=(e,v)=>{results.push(v);if(++n===2)resolve();};r.storageInfo(done);r.storageInfo(done);});
 assert.deepEqual(results[0],results[1]);assert.equal(results[0].status,'complete');
 const single=db.metrics.transactions-tx;await call(r,'storageInfo');assert.equal(db.metrics.transactions-tx-single,single);
 const timed=Repo.create({indexedDB:db,keyRange:db.keyRange,storageInfoDeadlineMs:1});t.after(()=>timed.close());
 const late=await call(timed,'storageInfo');assert.equal(late.status,'deadline');assert.equal(late.complete,false);
 const info=call(r,'storageInfo');const sync=call(r,'sync',{sourceUrl:url,text:make(5)});
 assert.equal((await info).status,'cancelled');await sync;
});

test('R8 UI shows immediate pending feedback, deduplicates and ignores results after Settings close',async t=>{
 const {db}=await seed(t,200),h=harness({db});t.after(()=>h.close());await h.settle();
 h.advance(1300);h.pointer(h.el('settings-btn'));
 h.el('settings').querySelector('[data-settings-category="storage"]').click();
 const original=h.repo.storageInfo;const callbacks=[];h.repo.storageInfo=fn=>{callbacks.push(fn);return {cancel(){}};};
 h.advance(1300);h.pointer(h.el('storage-info'));
 assert.match(h.el('storage-status').textContent,/werden ermittelt/);assert.doesNotMatch(h.el('settings-status').textContent,/werden ermittelt/);
 assert.equal(h.el('storage-info').disabled,false);
 h.advance(1300);h.pointer(h.el('storage-info'));assert.equal(callbacks.length,1);assert.match(h.el('storage-status').textContent,/noch ermittelt/);
 const value=await new Promise(resolve=>original((e,v)=>resolve(v)));
 callbacks[0](null,value);assert.match(h.el('storage-status').textContent,/Gezählte Einträge: 200\nGenerationen: 1 \/ Gruppen:/);
 assert.match(h.el('storage-status').textContent,/Lesephasen ms \(Läufe\): Metadaten/);
 h.advance(1300);h.pointer(h.el('storage-info'));assert.equal(callbacks.length,2);
 h.el('close-settings').click();assert(h.el('settings').classList.contains('hidden'));
 const statusBefore=h.el('storage-status').textContent;callbacks[1](null,value);
 assert.equal(h.el('storage-status').textContent,statusBefore);assert(!h.el('settings-status').textContent.includes('Generationen'));
 h.repo.storageInfo=original;
});

test('UI storage-info deadline produces bounded feedback when no callback arrives',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 h.advance(1300);h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();const original=h.repo.storageInfo;h.repo.storageInfo=()=>({cancel(){}});
 t.mock.timers.enable({apis:['setTimeout']});
 try{h.advance(1300);h.pointer(h.el('storage-info'));assert.match(h.el('storage-status').textContent,/werden ermittelt/);t.mock.timers.tick(25000);}
 finally{t.mock.timers.reset();h.repo.storageInfo=original;}
 assert.match(h.el('storage-status').textContent,/Zeitlimit erreicht/);
});
test('UI storage-info failure presents a single labelled diagnostic',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();
 const original=h.repo.storageInfo;h.repo.storageInfo=fn=>{fn({code:'REPO_READ_FAILED'});return {cancel(){}};};
 h.advance(1300);h.pointer(h.el('storage-info'));
 const text=h.el('storage-status').textContent;assert.match(text,/fehlgeschlagen \(REPO_READ_FAILED\)\nLetzte Speicheroperation:/);assert.match(text,/\nFehlerphase:/);assert.match(text,/\nNative Quote/);assert.notEqual(h.el('settings-status').textContent,text);
 h.repo.storageInfo=original;
});

test('UI quota text no longer claims measured free space and shows safe detail only',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 const entry={type:'movies',stableId:'synthetic-resume',url:'https://streamx-test.invalid/resume',name:'Synthetic resume'};
 h.context.__testAPI.resumeHistory.save(entry,20000,120000);
 const resumeBefore=h.context.__testAPI.resumeHistory.get(entry),appStateBefore=db.inspect(NAME,'appState');
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 h.start(url+'-quota');await h.settle();db.onRequest=null;
 const text=h.el('settings-status').textContent;
 assert.match(text,/Schreibvorgang abgelehnt \(Quote\)/);assert.match(text,/REPO_QUOTA \/ QuotaExceededError \/ acquire/);
 assert(!text.includes('Nicht genug Speicher'));assert(!text.includes('http'));
 assert.equal(h.repo.getStorageDiagnostics().lastSync.code,"REPO_QUOTA");
 assert.equal(h.repo.getStorageDiagnostics().lastSync.acquire.requestError.operation,'lease-put');
 h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();
 h.pointer(h.el('storage-info'));await h.settle();
 assert.match(h.el('storage-status').textContent,/Acquire: open ok .* Lease-Read ok .* Lease-Put error/);
 assert.deepEqual(db.inspect(NAME,'appState'),appStateBefore);
 assert.deepEqual(h.context.__testAPI.resumeHistory.get(entry),resumeBefore);
});

test('R9 missing abort event: bounded first-error callback, writes fenced until the native outcome settles',async t=>{
 let now=1000;const db=model();const r=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>now,timeoutMs:20,terminalGraceMs:20});t.after(()=>r.close());
 await call(r,'sync',{sourceUrl:url,text:make(20)});
 let armed=true;const held=holdTerminal(db,()=>armed);
 r.close();const fresh=Repo.create({indexedDB:db,keyRange:db.keyRange,now:()=>now,timeoutMs:20,terminalGraceMs:20});t.after(()=>fresh.close());
 db.onRequest=i=>i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 let callbacks=0;const error=await new Promise(resolve=>fresh.sync({sourceUrl:url,text:make(1)},e=>{callbacks++;resolve(e);}));armed=false;
 assert.equal(error.code,'REPO_QUOTA');assert.equal(error.outcome,'uncertain');assert.equal(error.subphase,'acquire');assert(held.abort);
 db.onRequest=null;
 const d=fresh.getStorageDiagnostics();assert.equal(d.uncertainTransactions,1);assert.equal(d.leaseReleased,false);
 await assert.rejects(call(fresh,'cleanup'),{code:'REPO_STORAGE_UNCERTAIN'});
 await assert.rejects(call(fresh,'sync',{sourceUrl:url,text:make(1)}),{code:'REPO_STORAGE_UNCERTAIN'});
 await assert.rejects(resetCall(fresh),{code:'REPO_STORAGE_UNCERTAIN'});
 assert.equal((await call(fresh,'getActive')).catalog.count,20);
 held.deliver();await wait(5);
 assert.equal(fresh.getStorageDiagnostics().uncertainTransactions,0);assert.equal(fresh.getStorageDiagnostics().lateAborts,1);
 await call(fresh,'cleanup');assert.equal(callbacks,1);
});

test('delayed commit after timeout is reported uncertain, never as rollback; reconciliation adopts the committed catalog',async t=>{
 const db=model();const r=Repo.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:200,terminalGraceMs:30});t.after(()=>r.close());
 await call(r,'sync',{sourceUrl:url,text:make(20)});
 let publishing=false;const held=holdTerminal(db,names=>publishing&&names.length===3);
 r.close();const fresh=Repo.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:200,terminalGraceMs:30});t.after(()=>fresh.close());
 const error=await new Promise(resolve=>fresh.sync({sourceUrl:url,text:make(7),onProgress(p){if(p.phase==='publishing')publishing=true;}},e=>resolve(e)));
 publishing=false;
 assert.equal(error.code,'REPO_TRANSACTION_TIMEOUT');assert.equal(error.outcome,'uncertain');assert.equal(error.subphase,'publish');assert(held.complete);
 // The committed new generation must not be deleted by fenced failure cleanup.
 assert.equal(db.inspect(NAME,'catalogEntries').length,27);
 held.deliver();await wait(5);
 assert.equal(fresh.getStorageDiagnostics().lateCommits,1);
 assert.equal((await call(fresh,'getActive')).catalog.count,7);
 await call(fresh,'sync',{sourceUrl:url,text:make(9)});assert.equal((await call(fresh,'getActive')).catalog.count,9);assert(generations(db)<=2);
});

test('adapter: delayed abort keeps the first error; cancel does not overwrite it; callback exactly once',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),s=await adapter(db,{timeoutMs:1000,terminalGraceMs:1000});
 db.onRequest=i=>i.method==='put'?'QuotaExceededError':null;
 let n=0,result;const handle=s.run(['appState'],'readwrite',api=>api.request(api.store('appState').put({key:'x'}),()=>{}),e=>{n++;result=e;});
 await until(()=>held.abort);handle.abort();assert.equal(n,0);held.deliver();await wait(5);
 assert.equal(n,1);assert.equal(result.code,'REPO_QUOTA');assert.equal(result.nativeName,'QuotaExceededError');assert.equal(result.store,'appState');
 assert.equal(result.outcome,undefined);assert.equal(s.uncertain(),0);
});

test('adapter: complete stays authoritative when abort throws after a timeout',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),metrics=Metrics.create(),s=await adapter(db,{timeoutMs:10,terminalGraceMs:1000,metrics});
 let n=0,result=null;s.run(['appState'],'readwrite',api=>{api.store('appState').put({key:'kept'});api.result('done');},(e,v)=>{n++;result=e||v;});
 await until(()=>held.complete);held.tx.abort=()=>{throw Object.assign(new Error('x'),{name:'InvalidStateError'});};
 await wait(30);assert.equal(n,0);held.deliver();await wait(5);
 assert.equal(n,1);assert.equal(result,'done');assert(db.inspect(NAME,'appState').some(v=>v.key==='kept'));
 assert.equal(metrics.snapshot().totals['db.native.readwrite.timeout'].runs,1);
 assert.equal(metrics.snapshot().totals['db.native.readwrite.complete'].runs,1);
 assert.equal(metrics.snapshot().totals['db.transaction'].lastOutcome,'ok');
});

test('adapter: missing terminal event is bounded, fences writes only, and late events never call back twice',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),s=await adapter(db);
 const first=await put(s,{key:'late'});
 assert.equal(first.e.code,'REPO_TRANSACTION_TIMEOUT');assert.equal(first.e.outcome,'uncertain');assert.equal(first.e.timedOut,true);
 assert.equal(s.uncertain(),1);
 const blocked=await put(s,{key:'other'});assert.equal(blocked.e.code,'REPO_STORAGE_UNCERTAIN');
 const read=await new Promise(resolve=>s.run(['appState'],'readonly',api=>api.request(api.store('appState').get('bootstrap'),v=>api.result(v)),(e,v)=>resolve(e||v)));
 assert.equal(read.key,'bootstrap');
 held.deliver();await wait(5);
 assert.equal(first.count(),1);assert.equal(s.uncertain(),0);assert.deepEqual(s.outcomes(),{uncertain:0,lateCommits:1,lateAborts:0});
 assert(db.inspect(NAME,'appState').some(v=>v.key==='late'));
 assert.equal((await put(s,{key:'after'})).e,null);
});

test('adapter: repeated fenced writes do not exhaust bounded metrics handles',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),metrics=Metrics.create(),s=await adapter(db,{metrics});
 const first=await put(s,{key:'late'});
 assert.equal(first.e.outcome,'uncertain');
 for(let i=0;i<70;i++)assert.equal((await put(s,{key:'blocked'})).e.code,'REPO_STORAGE_UNCERTAIN');
 assert.equal(metrics.snapshot().pending,0);
 const read=await new Promise(resolve=>s.run(['appState'],'readonly',api=>api.request(api.store('appState').get('bootstrap'),v=>api.result(v)),(e,v)=>resolve(e||v)));
 assert.equal(read.key,'bootstrap');
 assert.equal(metrics.snapshot().pending,0);
 const span=metrics.begin('remote.response');assert.notEqual(span,null);metrics.end(span,'ok');
 held.deliver();await wait(5);
 assert.equal(s.uncertain(),0);assert.equal((await put(s,{key:'after'})).e,null);
});

test('6D.1a: native completion is observed separately from caller timeout and late commit',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),metrics=Metrics.create(),s=await adapter(db,{metrics});
 const first=await put(s,{key:'private-fixture'});
 assert.equal(first.e.outcome,'uncertain');
 let snap=metrics.snapshot();
 assert.equal(snap.pending,0);
 assert.equal(snap.totals['db.transaction'].lastOutcome,'timer');
 assert.equal(snap.totals['db.native.readwrite.timeout'].runs,1);
 assert.equal(snap.totals['db.native.readwrite.complete'],undefined);
 assert.equal(snap.totals['db.native.readwrite.late.complete'],undefined);
 held.deliver();await wait(5);
 snap=metrics.snapshot();
 assert.equal(snap.totals['db.native.readwrite.late.complete'].runs,1);
 assert.equal(snap.totals['db.native.readwrite.late.complete'].invalid,0);
 assert.equal(snap.pending,0);assert.equal(first.count(),1);
 assert(!JSON.stringify(snap).includes('private-fixture'));
 assert(Metrics.describe(snap).includes('IDB-interne Queuezeit: unbekannt'));
 assert.equal((await put(s,{key:'after'})).e,null);
 assert.equal(metrics.snapshot().totals['db.native.readwrite.complete'].runs,1);
 s.close();
});

test('6D.1a: native error is not terminal; late abort and unknown durations remain distinct',async()=>{
 const db=model(),held=holdTerminal(db,()=>true),metrics=Metrics.create(),s=await adapter(db,{metrics});
 db.onRequest=i=>i.method==='put'?'QuotaExceededError':null;
 const first=await put(s,{key:'fixture'});
 assert.equal(first.e.code,'REPO_QUOTA');assert.equal(first.e.outcome,'uncertain');
 assert(held.abort);
 held.tx.onerror({target:{error:{name:'UnknownError',message:'private-fixture'}}});
 let snap=metrics.snapshot();
 assert.equal(snap.totals['db.native.readwrite.late.error'].runs,1);
 assert.equal(snap.totals['db.transaction'].lastOutcome,'error');
 assert.equal(snap.totals['db.native.readwrite.late.abort'],undefined);
 held.deliver();await wait(5);
 snap=metrics.snapshot();
 assert.equal(snap.totals['db.native.readwrite.late.abort'].runs,1);
 assert.equal(snap.totals['db.native.readwrite.late.abort'].lastOutcome,'aborted');
 assert.equal(snap.totals['db.native.readwrite.late.abort'].errors,0);
 assert.equal(snap.totals['db.native.readwrite.late.complete'],undefined);
 assert(!JSON.stringify(snap).includes('private-fixture'));
 metrics.observe('db.native.readwrite.complete',NaN);
 assert.equal(metrics.snapshot().totals['db.native.readwrite.complete'].lastMs,null);
 assert.equal(metrics.snapshot().pending,0);s.close();
});

test('6D.1a: a broken metrics observer cannot affect transaction completion',async()=>{
 const db=model(),metrics={begin(){throw Error('fixture');},end(){throw Error('fixture');},observe(){throw Error('fixture');}};
 const s=await adapter(db,{metrics});
 assert.equal((await put(s,{key:'fixture'})).e,null);
 assert(db.inspect(NAME,'appState').some(v=>v.key==='fixture'));s.close();
});

test('6D.1a: readonly late completion is observed without fencing writes',async()=>{
 const db=model();let armed=false;
 const held=holdTerminal(db,()=>armed,'readonly'),metrics=Metrics.create(),s=await adapter(db,{metrics});
 armed=true;
 const result=await new Promise(resolve=>s.run(['appState'],'readonly',api=>api.request(api.store('appState').get('bootstrap'),v=>api.result(v)),e=>resolve(e)));
 assert.equal(result.code,'REPO_TRANSACTION_TIMEOUT');assert.equal(s.uncertain(),0);
 assert.equal(metrics.snapshot().totals['db.native.readonly.late.complete'],undefined);
 assert.equal((await put(s,{key:'fixture'})).e,null);
 held.deliver();await wait(5);
 assert.equal(metrics.snapshot().totals['db.native.readonly.late.complete'].runs,1);
 assert.equal(metrics.snapshot().pending,0);s.close();
});

test('adapter: a synchronously thrown native storage error stays the first cause after follow-up request aborts',async()=>{
 const db=model(),s=await adapter(db,{timeoutMs:1000});
 const r=await put(s,null,api=>{const st=api.store('appState');st.put({key:'a'});api.request(st.get('a'),()=>{api.request(st.put({key:'b'}),()=>{});const e=new Error('https://secret.invalid/?token=abc');e.name='UnknownError';throw e;});});
 // Existing 2F contract: a synchronous throw is a transaction abort; nativeName now identifies the cause.
 assert.equal(r.e.code,'REPO_TRANSACTION_ABORTED');assert.equal(r.e.nativeName,'UnknownError');assert(!JSON.stringify({...r.e,m:r.e.message}).includes('secret'));
 assert.equal(db.inspect(NAME,'appState').some(v=>v.key==='a'),false);
 const scripted=await put(s,null,api=>{api.request(api.store('appState').get('x'),()=>{throw new TypeError('bug');});});
 assert.equal(scripted.e.code,'REPO_TRANSACTION_ABORTED');assert.equal(scripted.e.nativeName,undefined);
});

test('R10 safeError keeps safe codes and only allow-listed native diagnostics',()=>{
 for(const name of ['UnknownError','AbortError','TransactionInactiveError','InvalidStateError']){
  const e=Store.safeError({name,message:'https://secret.invalid/?token=abc'});
  assert.equal(e.code,'REPO_STORAGE_FAILED');assert.equal(e.nativeName,name);assert(!JSON.stringify({...e,m:e.message}).includes('secret'));
 }
 const q=Store.safeError({name:'QuotaExceededError'});assert.equal(q.code,'REPO_QUOTA');assert.equal(q.nativeName,'QuotaExceededError');
 const odd=Store.safeError({name:'https://evil.invalid',store:'secretStore',subphase:'Bad Phase!',elapsedMs:-1});
 assert.deepEqual(Object.keys(odd).sort(),['code']);
 const kept=Store.safeError(Object.assign(Store.error('REPO_QUOTA'),{nativeName:'QuotaExceededError',store:'catalogMeta',subphase:'cleanup',elapsedMs:12,token:'sx-1'}));
 assert.deepEqual({...kept},{code:'REPO_QUOTA',nativeName:'QuotaExceededError',store:'catalogMeta',subphase:'cleanup',elapsedMs:12});
});

// ---- Independent review remediation (Findings 1-3) ----
// Late native outcomes are reproduced with holdTerminal(): the model applies the
// commit/abort immediately, but the terminal event reaches the adapter only after
// the watchdog has already reported an uncertain outcome to the application.
const REPO_SLOW={timeoutMs:300,terminalGraceMs:30};
async function lateHarness(t,kind){
 const db=model(),src=url+'-a';
 let armed=false;const held=holdTerminal(db,names=>armed&&(kind==='reset'?names.length===3:names.length===3));
 const h=harness({db,repoOptions:REPO_SLOW});t.after(()=>h.close());await h.settle();
 if(kind!=='sync'){h.el('settings-btn').click();h.start(src);await h.settle();assert.equal(h.state.activeUrl,src);}
 return {db,h,held,arm(on){armed=on;}};
}
test('F1 late publication commit from empty: app adopts persisted catalog and source; mutations fenced until verified',async t=>{
 const {db,h,held,arm}=await lateHarness(t,'sync');
 const calls=h.native.calls.slice();assert.equal(h.state.catalog,null);
 const sync=h.repo.sync;h.repo.sync=function(input,cb){const progress=input.onProgress;input.onProgress=p=>{if(p.phase==='publishing')arm(true);if(progress)progress(p);};return sync.call(this,input,cb);};
 h.repo.close();h.start(url+'-b');
 await until(()=>held.complete&&/unbestätigt/.test(h.el('settings-status').textContent));arm(false);h.repo.sync=sync;
 await until(()=>!h.context.__testAPI.busy());
 const text=h.el('settings-status').textContent;
 assert.match(text,/gespeicherte Zustand wird geprüft/);assert(!text.includes('bisherige Katalog bleibt verfügbar'));
 assert.equal(h.state.catalog,null);assert.equal(h.store.get('streamx_playlist_url'),undefined);
 const syncs=h.calls.methods.sync;h.start(url+'-c');assert.equal(h.calls.methods.sync,syncs);assert.match(h.el('settings-status').textContent,/noch unbestätigt/);
 held.deliver();
 await until(()=>/nachträglich bestätigt/.test(h.el('settings-status').textContent));await h.settle();
 const persisted=(await call(h.repo,'getActive')).catalog;
 assert.equal(h.state.catalog.catalogId,persisted.catalogId);
 assert.equal(h.state.activeUrl,url+'-b');assert.equal(h.store.get('streamx_playlist_url'),url+'-b');
 assert.equal((await call(h.repo,'getConfiguration',{})).activeUrl,url+'-b');
 assert.equal(h.state.local,true);assert(h.items().length>0);
 assert.deepEqual(h.native.calls,calls);assert.equal(h.native.url,'');
 assert(h.document.documentElement.contains(h.document.activeElement));
 const d=h.repo.getStorageDiagnostics();assert.equal(d.recoveryRequired,false);assert.equal(d.uncertainTransactions,0);assert.equal(d.lateCommits,1);
 h.start(url+'-c');await h.settle();
 assert.equal(h.state.activeUrl,url+'-b');
 assert.match(h.el('settings-status').textContent,/Katalog löschen/);assert(generations(db)<=1);
});
test('F1 late publication abort from empty: fence lifted only after reconciliation',async t=>{
 const {h,held,arm}=await lateHarness(t,'sync');assert.equal(h.state.catalog,null);
 const sync=h.repo.sync;h.repo.sync=function(input,cb){const progress=input.onProgress;input.onProgress=p=>{if(p.phase==='publishing'){arm(true);}if(progress)progress(p);};return sync.call(this,input,cb);};
 // The model aborts the held publish transaction via a failing request.
 h.db.onRequest=i=>i.method==='put'&&i.store==='appState'&&i.key==='active'?'UnknownError':null;
 h.repo.close();h.start(url+'-b');
 await until(()=>/unbestätigt/.test(h.el('settings-status').textContent)||!h.context.__testAPI.busy());
 h.db.onRequest=null;arm(false);h.repo.sync=sync;await until(()=>!h.context.__testAPI.busy());
 assert(held.abort);assert.match(h.el('settings-status').textContent,/unbestätigt/);assert.equal(h.repo.getStorageDiagnostics().recoveryRequired,true);
 held.deliver();await until(()=>/nicht übernommen/.test(h.el('settings-status').textContent));
 await h.settle();
 assert.equal(h.state.catalog,null);assert.equal(h.store.get('streamx_playlist_url'),undefined);
 assert.equal(await call(h.repo,'getActive'),null);assert.equal(h.repo.getStorageDiagnostics().recoveryRequired,false);
});
async function lateReset(t,commit){
 const {db,h,held,arm}=await lateHarness(t,'reset');
 const reset=h.repo.resetCatalog;h.repo.resetCatalog=function(cb){arm(true);if(!commit)db.onRequest=i=>i.method==='clear'&&i.store==='catalogEntries'?'UnknownError':null;return reset.call(this,cb);};
 h.repo.close();
 h.el('settings').querySelector('[data-settings-category="storage"]').click();h.pointer(h.el('catalog-reset'));h.el('reset-yes').click();
 await until(()=>(commit?held.complete:held.abort)&&/unbestätigt/.test(h.el('settings-status').textContent));
 arm(false);db.onRequest=null;h.repo.resetCatalog=reset;
 // Possibly deleted rows are never presented as available while uncertain.
 assert.equal(h.state.catalog,null);assert.equal(h.items().length,0);
 assert(!h.el('settings-status').textContent.includes('bisherige Katalog bleibt verfügbar'));
 assert.equal(h.repo.getStorageDiagnostics().recoveryRequired,true);
 assert.equal(h.repo.getStorageDiagnostics().resetTerminal.terminal,'pending');
 assert.equal(h.repo.getStorageDiagnostics().resetTerminal.timedOut,true);
 h.el('metrics-btn').click();assert.match(h.el('metrics-panel').textContent,/Reset-Terminal: pending.*Timeout ausgelöst: true/);h.el('metrics-btn').click();
 const syncs=h.calls.methods.sync;h.start(url+'-c');assert.equal(h.calls.methods.sync,syncs);
 held.deliver();return {db,h};
}
test('F1 late reset commit: browsing cleared, source/settings retained, no reload, no re-import',async t=>{
 const {db,h}=await lateReset(t,true);
 await until(()=>/Kataloglöschung bestätigt/.test(h.el('settings-status').textContent));await h.settle();
 assert.equal(h.state.catalog,null);assert.equal(h.items().length,0);assert.equal(h.context.location.reloaded,false);
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);assert.equal(h.store.get('streamx_playlist_url'),url+'-a');
 assert.equal((await call(h.repo,'getConfiguration',{})).playlistUrl||url+'-a',url+'-a');
 assert.equal(h.repo.getStorageDiagnostics().recoveryRequired,false);
 assert.equal(h.repo.getStorageDiagnostics().resetTerminal.terminal,'complete');
 h.el('metrics-btn').click();assert.match(h.el('metrics-panel').textContent,/Reset-Terminal: complete/);h.el('metrics-btn').click();
 const syncs=h.calls.methods.sync||0;await wait(50);assert.equal(h.calls.methods.sync||0,syncs);
});
test('F1 late reset abort: persisted catalog re-adopted, nothing deleted',async t=>{
 const {db,h}=await lateReset(t,false);
 await until(()=>/nicht übernommen/.test(h.el('settings-status').textContent));await h.settle();
 assert(h.state.catalog);assert(h.items().length>0);assert(db.inspect(NAME,'catalogEntries').length>0);
 assert.equal(h.state.activeUrl,url+'-a');assert.equal(h.repo.getStorageDiagnostics().recoveryRequired,false);
 assert.equal(h.repo.getStorageDiagnostics().resetTerminal.terminal,'abort');
 h.el('metrics-btn').click();assert.match(h.el('metrics-panel').textContent,/Reset-Terminal: abort/);h.el('metrics-btn').click();
});
test('F1 repository: recovery fences sync/reset/cleanup until reconciliation and reports onReconciled once per outcome',async t=>{
 const db=model(),seen=[];let publishing=false;
 const r0=Repo.create({indexedDB:db,keyRange:db.keyRange});await call(r0,'sync',{sourceUrl:url,text:make(20)});r0.close();
 const held=holdTerminal(db,names=>publishing&&names.length===3);
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,...REPO_SLOW,onReconciled:(e,v)=>seen.push({e,v})});t.after(()=>r.close());
 const error=await new Promise(resolve=>r.sync({sourceUrl:url+'-b',text:make(7),onProgress(p){if(p.phase==='publishing')publishing=true;}},e=>resolve(e)));publishing=false;
 assert.equal(error.outcome,'uncertain');assert.equal(seen.length,0);
 await assert.rejects(call(r,'cleanup'),{code:'REPO_STORAGE_UNCERTAIN'});await assert.rejects(resetCall(r),{code:'REPO_STORAGE_UNCERTAIN'});
 held.deliver();await until(()=>seen.length===1);
 assert.equal(seen[0].e,null);assert.equal(seen[0].v.outcome,'committed');assert.equal(seen[0].v.catalog.count,7);assert.equal(seen[0].v.activeUrl,url+'-b');
 assert.equal(r.getStorageDiagnostics().recoveryRequired,false);await call(r,'cleanup');assert.equal(seen.length,1);
});
test('F1 repository: a reconciliation read failure keeps the fence and retries on the next mutation attempt',async t=>{
 const db=model(),seen=[];let publishing=false;
 const r0=Repo.create({indexedDB:db,keyRange:db.keyRange});await call(r0,'sync',{sourceUrl:url,text:make(20)});r0.close();
 const held=holdTerminal(db,names=>publishing&&names.length===3);
 const r=Repo.create({indexedDB:db,keyRange:db.keyRange,...REPO_SLOW,onReconciled:(e,v)=>seen.push({e,v})});t.after(()=>r.close());
 await new Promise(resolve=>r.sync({sourceUrl:url+'-b',text:make(7),onProgress(p){if(p.phase==='publishing')publishing=true;}},()=>resolve()));publishing=false;
 db.onRequest=i=>i.store==='appState'&&i.method==='get'?'UnknownError':null;
 held.deliver();await until(()=>seen.length===1);db.onRequest=null;
 assert(seen[0].e);assert.equal(r.getStorageDiagnostics().recoveryRequired,true);assert(r.getStorageDiagnostics().recoveryFailure);
 await assert.rejects(call(r,'cleanup'),{code:'REPO_STORAGE_UNCERTAIN'});
 await until(()=>seen.length===2);assert.equal(seen[1].e,null);assert.equal(r.getStorageDiagnostics().recoveryRequired,false);
 await call(r,'cleanup');
});
test('F2 storageInfo: a complete second-connection cleanup between batches is reported as interrupted',async t=>{
 const db=model();let inject=null,zero=0;
 const timer=(fn,ms)=>setTimeout(()=>{if(ms===0&&++zero===3&&inject){const f=inject;inject=null;f().then(fn);}else fn();},ms);
 const a=Repo.create({indexedDB:db,keyRange:db.keyRange,setTimeout:timer});t.after(()=>a.close());
 await call(a,'sync',{sourceUrl:url,text:make(600)});await call(a,'sync',{sourceUrl:url,text:make(601)});
 // Turn the previous generation into unreferenced debris that cleanup() removes.
 const prev=db.inspect(NAME,'appState').find(v=>v.key==='active').previousCatalogId;
 db.corrupt(NAME,'appState','active',v=>({...v,previousCatalogId:null}));
 db.corrupt(NAME,'catalogMeta',prev,()=>undefined);
 const before=db.inspect(NAME,'catalogEntries').length;
 const b=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>b.close());
 inject=()=>call(b,'cleanup');
 const info=await call(a,'storageInfo');
 assert.equal(inject,null,'cleanup ran between batches');assert(db.inspect(NAME,'catalogEntries').length<before);
 assert.equal(info.status,'interrupted');assert.equal(info.complete,false);assert.equal(info.coherent,false);
});
test('F2 storageInfo: lease acquire and release on a second connection between batches cannot yield a complete result with mixed counts',async t=>{
 const db=model();let inject=null,zero=0;
 const timer=(fn,ms)=>setTimeout(()=>{if(ms===0&&++zero===2&&inject){const f=inject;inject=null;f().then(fn,fn);}else fn();},ms);
 const a=Repo.create({indexedDB:db,keyRange:db.keyRange,setTimeout:timer});t.after(()=>a.close());
 await call(a,'sync',{sourceUrl:url,text:make(600)});
 const b=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>b.close());
 // A full sync on B acquires and releases the lease and publishes a new generation.
 inject=()=>call(b,'sync',{sourceUrl:url,text:make(700)});
 const info=await call(a,'storageInfo');assert.equal(inject,null);
 assert.equal(info.status,'interrupted');assert.equal(info.complete,false);
 const clean=await call(a,'storageInfo');assert.equal(clean.status,'complete');assert.equal(clean.coherent,false);assert.equal(clean.estimate,true);
 assert.equal(clean.entries,db.inspect(NAME,'catalogEntries').length);
});
test('F3 storageInfo handles: an old or shared handle never cancels another caller; each caller gets exactly one result',async t=>{
 const {r}=await seed(t,600);
 const results=[];const first=r.storageInfo((e,v)=>results.push(['a',v.status]));const second=r.storageInfo((e,v)=>results.push(['b',v.status]));
 first.cancel();first.cancel();assert.deepEqual(results,[['a','cancelled']]);
 await until(()=>results.length===2);assert.deepEqual(results[1],['b','complete']);
 second.cancel();first.cancel();assert.equal(results.length,2);
 const old=r.storageInfo(()=>{});await wait(0);old.cancel();
 const fresh=await call(r,'storageInfo');assert.equal(fresh.status,'complete');old.cancel();
});
test('F3 UI: uncertain quota shows the uncertainty warning, not a plain quota message',async t=>{
 const {db}=await seed(t,20),h=harness({db,repoOptions:{timeoutMs:20,terminalGraceMs:20}});t.after(()=>h.close());await h.settle();
 let armed=true;const held=holdTerminal(db,()=>armed);h.repo.close();
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 h.el('settings-btn').click();h.start(url+'-quota');await until(()=>!h.context.__testAPI.busy());armed=false;db.onRequest=null;
 const text=h.el('settings-status').textContent;
 assert.match(text,/unbestätigt/);assert.match(text,/REPO_QUOTA/);assert(!text.includes('bisherige Katalog bleibt verfügbar'));
 held.deliver();await until(()=>!h.repo.getStorageDiagnostics().recoveryRequired);await h.settle();
});
test('F3 UI: cancelling storage information replaces the pending text; an old handle cannot cancel a newer request',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 h.advance(1300);h.pointer(h.el('settings-btn'));
 const original=h.repo.storageInfo,runs=[];h.repo.storageInfo=fn=>{const run={fn,cancelled:0};runs.push(run);return {cancel(){run.cancelled++;}};};
 h.advance(1300);h.pointer(h.el('settings-btn'));h.el('settings').querySelector('[data-settings-category="storage"]').click();h.advance(1300);h.pointer(h.el('storage-info'));assert.match(h.el('storage-status').textContent,/werden ermittelt/);
 h.el('close-settings').click();assert.match(h.el('storage-status').textContent,/abgebrochen/);assert.equal(runs[0].cancelled,1);
 h.advance(1300);h.pointer(h.el('settings-btn'));h.advance(1300);h.pointer(h.el('storage-info'));
 assert.equal(runs.length,2);assert.match(h.el('storage-status').textContent,/werden ermittelt/);
 runs[0].fn(null,{status:'cancelled',complete:false});assert.match(h.el('storage-status').textContent,/werden ermittelt/);
 assert.equal(runs[1].cancelled,0);
 const value=await new Promise(resolve=>original((e,v)=>resolve(v)));runs[1].fn(null,value);
 assert.match(h.el('storage-status').textContent,/vollständig gelesen; keine garantierte Momentaufnahme/);assert.match(h.el('storage-status').textContent,/Native Quote \/ physische Belegung \/ Flash \/ RAM: unbekannt/);
 h.repo.storageInfo=original;
});
test('F1 late reset commit during catalog-backed live playback: playback continues, overlay shows no deleted rows and fails safely',async t=>{
 const {db,h,held,arm}=await lateHarness(t,'reset');
 h.el('close-settings').click();h.items()[0].focus();h.key(13);h.up(13);h.key(13);h.up(13);await h.settle();
 if(h.native.busy)h.native.complete();
 assert(h.el('overlay-items').children.some(b=>b.streamxRecord&&!b.disabled));
 const calls=h.native.calls.slice(),source=h.native.url,video=h.el('video'),plays=video.playCalls;
 // Fault/race injection: the UI always stops AVPlay before reset, so the
 // repository API is driven directly to reach this state defensively.
 arm(true);const error=await new Promise(resolve=>h.repo.resetCatalog(e=>resolve(e)));arm(false);
 assert.equal(error&&error.outcome,'uncertain');
 held.deliver();
 await until(()=>/Kataloglöschung bestätigt/.test(h.el('settings-status').textContent));await h.settle();
 assert.equal(db.inspect(NAME,'catalogEntries').length,0);assert.equal(h.state.catalog,null);
 assert.deepEqual(h.native.calls,calls);assert.equal(h.native.url,source);assert.equal(video.playCalls,plays);
 assert.equal(h.context.location.reloaded,false);assert.equal(h.store.get('streamx_playlist_url'),url+'-a');
 assert(!h.el('overlay-items').children.some(b=>b.streamxRecord&&!b.disabled),'deleted rows must not remain selectable');
 assert.match(h.el('overlay-status').textContent,/Kein lokaler Katalog/);
 // Group list and channel zapping must not read the deleted catalog or throw.
 h.key(37);h.up(37);await h.settle();
 assert(!h.el('overlay-groups').children.some(b=>b.streamxRecord&&!b.disabled));
 assert.match(h.el('overlay-status').textContent,/Kein lokaler Katalog/);
 assert.deepEqual(h.native.calls,calls);assert.equal(h.native.url,source);
 const syncs=h.calls.methods.sync||0;await wait(50);assert.equal(h.calls.methods.sync||0,syncs);
});
