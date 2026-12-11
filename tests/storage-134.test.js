'use strict';
// StreamX 1.3.4 storage regressions. R1-R10 are the root-cause reproductions
// (docs/STREAMX-1.3.4-ROOT-CAUSE-ANALYSIS.md) inverted to the fixed behavior.
// Synthetic model evidence only: not native Tizen IndexedDB or crash simulation.
const test=require('node:test'),assert=require('node:assert/strict');
const Repo=require('../js/catalog-repository.js'),Store=require('../js/idb-store.js');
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
function holdTerminal(db,arm){
 const nativeOpen=db.open,held={tx:null,complete:false,abort:false,deliver(){}};
 db.open=function(...args){
  const req=nativeOpen(...args);let success;
  Object.defineProperty(req,'onsuccess',{set(fn){success=fn;},get(){return success&&function(){
   const native=req.result.transaction;
   req.result.transaction=function(names,mode){
    const tx=native(names,mode);
    if(!held.tx&&mode==='readwrite'&&arm(names)){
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
 db.onRequest=null;assert.equal((await call(r,'getActive')).catalog.catalogId,old);
 assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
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
 await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1)}),{code:'REPO_SYNC_BUSY',subphase:'acquire'});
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
 const original=h.repo.storageInfo;const callbacks=[];h.repo.storageInfo=fn=>{callbacks.push(fn);return {cancel(){}};};
 h.advance(1300);h.pointer(h.el('storage-info'));
 assert.match(h.el('storage-status').textContent,/werden ermittelt/);assert.match(h.el('settings-status').textContent,/werden ermittelt/);
 assert.equal(h.el('storage-info').disabled,false);
 h.advance(1300);h.pointer(h.el('storage-info'));assert.equal(callbacks.length,1);assert.match(h.el('storage-status').textContent,/noch ermittelt/);
 const value=await new Promise(resolve=>original((e,v)=>resolve(v)));
 callbacks[0](null,value);assert.match(h.el('storage-status').textContent,/Generationen: 1 \/ Einträge: 200/);
 h.advance(1300);h.pointer(h.el('storage-info'));assert.equal(callbacks.length,2);
 h.el('close-settings').click();assert(h.el('settings').classList.contains('hidden'));
 const statusBefore=h.el('storage-status').textContent;callbacks[1](null,value);
 assert.equal(h.el('storage-status').textContent,statusBefore);assert(!h.el('settings-status').textContent.includes('Generationen'));
 h.repo.storageInfo=original;
});

test('UI storage-info deadline produces bounded feedback when no callback arrives',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 h.advance(1300);h.pointer(h.el('settings-btn'));const original=h.repo.storageInfo;h.repo.storageInfo=()=>({cancel(){}});
 t.mock.timers.enable({apis:['setTimeout']});
 try{h.advance(1300);h.pointer(h.el('storage-info'));assert.match(h.el('storage-status').textContent,/werden ermittelt/);t.mock.timers.tick(25000);}
 finally{t.mock.timers.reset();h.repo.storageInfo=original;}
 assert.match(h.el('storage-status').textContent,/Zeitlimit erreicht/);
});

test('UI quota text no longer claims measured free space and shows safe detail only',async t=>{
 const {db}=await seed(t,20),h=harness({db});t.after(()=>h.close());await h.settle();
 db.onRequest=i=>i.store==='appState'&&i.method==='put'&&i.key==='syncLease'?'QuotaExceededError':null;
 h.start(url+'-quota');await h.settle();db.onRequest=null;
 const text=h.el('settings-status').textContent;
 assert.match(text,/Schreibvorgang abgelehnt \(Quote\)/);assert.match(text,/REPO_QUOTA \/ QuotaExceededError \/ acquire/);
 assert(!text.includes('Nicht genug Speicher'));assert(!text.includes('http'));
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
 const db=model(),held=holdTerminal(db,()=>true),s=await adapter(db,{timeoutMs:10,terminalGraceMs:1000});
 let n=0,result=null;s.run(['appState'],'readwrite',api=>{api.store('appState').put({key:'kept'});api.result('done');},(e,v)=>{n++;result=e||v;});
 await until(()=>held.complete);held.tx.abort=()=>{throw Object.assign(new Error('x'),{name:'InvalidStateError'});};
 await wait(30);assert.equal(n,0);held.deliver();await wait(5);
 assert.equal(n,1);assert.equal(result,'done');assert(db.inspect(NAME,'appState').some(v=>v.key==='kept'));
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
