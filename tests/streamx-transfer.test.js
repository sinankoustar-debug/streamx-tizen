'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Repository=require('../js/catalog-repository');
const Metrics=require('../js/performance-metrics');
const {model}=require('./helpers/idb-model');
const {harness}=require('./helpers/app-model');
const make=require('../scripts/generate-synthetic-playlist').makePlaylist;
const NAME=Repository.DATABASE_NAME;
const url=n=>'https://streamx-test.invalid/source-'+n;
const invoke=(repo,method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(err,value)=>err?reject(Object.assign(err,{response:value})):resolve(value)));
test('6D.1b.1 identifies append, candidate validation and publication recheck without exposing fixture data',async t=>{
 const metrics=Metrics.create(),db=model({bulk:true}),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,atomicRecheck:true,metrics});
 t.after(()=>repo.close());
 await invoke(repo,'sync',{sourceUrl:'https://streamx-test.invalid/synthetic-source',text:make(25)});
 const snap=metrics.snapshot();
 for(const name of ['sync.append','sync.candidate','sync.recheck']) {
  assert.equal(snap.totals[name].runs,1,name);
  assert.equal(snap.totals[name].lastOutcome,'ok');
  assert(snap.totals[name].lastMs>=0);
 }
 assert(!JSON.stringify(snap).includes('streamx-test.invalid'));
 assert.equal((await invoke(repo,'getActive')).catalog.count,25);
});
test('6D.1b.1 failed append is reported without replacing active catalog or source',async t=>{
 const metrics=Metrics.create(),db=model({bulk:true}),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,atomicRecheck:true,metrics});
 t.after(()=>repo.close());
 const first=await invoke(repo,'sync',{sourceUrl:url(1),text:make(25)});
 metrics.clear();
 db.onRequest=r=>r.method==='add'&&r.store==='catalogEntries'?'QuotaExceededError':null;
 await assert.rejects(invoke(repo,'sync',{sourceUrl:url(2),text:make(25)}),{code:'REPO_QUOTA'});
 db.onRequest=null;
 const snap=metrics.snapshot();
 assert.equal(snap.totals['sync.append'].lastOutcome,'error');
 assert.equal(snap.totals['sync.candidate'],undefined);
 assert.equal(snap.totals['sync.recheck'],undefined);
 assert.equal(snap.pending,0);
 assert.equal((await invoke(repo,'getActive')).catalog.catalogId,first.catalog.catalogId);
 assert.equal(db.inspect(NAME,'appState').find(s=>s.key==='active').activePlaylistUrl,url(1));
 assert(!JSON.stringify(snap).includes('streamx-test.invalid'));
});
async function setup(t,flags={},size=501,metrics) {
 const db=model({rangeKeys:true,...flags});
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,confirmRetirement:true,atomicRecheck:true,metrics});
 t.after(()=>repo.close());
 const sync=(n,approval,extra={})=>invoke(repo,'sync',{sourceUrl:url(n),text:make(n===1?size:12),approval,...extra});
 const first=(await sync(1)).catalog.catalogId, second=(await sync(2)).catalog.catalogId;
 const active=()=>db.inspect(NAME,'appState').find(s=>s.key==='active');
 const rows=id=>db.inspect(NAME,'catalogEntries').filter(x=>x.catalogId===id);
 async function ask() {
  let ticket;
  await assert.rejects(sync(3),e=>{ticket=e.response&&e.response.approval;return e.code==='REPO_RETIRE_CONFIRM'&&!!ticket;});
  assert.equal(active().previousCatalogId,first);
  assert.equal(rows(first).length,size);
  return ticket;
 }
 return {db,repo,sync,first,second,active,rows,ask};
}
test('actual StreamX UI asks separately before reclaiming rollback, blur cancels, current survives',async t=>{
 const h=await setup(t,{},51);
 h.repo.close();
 const app=harness({db:h.db});t.after(()=>app.close());
 await app.settle();
 assert.equal(app.requests.length,0);
 app.el('settings-btn').click();
 app.start(url(3));await app.settle();
 assert.match(app.el('settings-status').textContent,/Ältere Sicherung/);
 assert.equal(app.requests.length,0);
 app.el('load-playlist').emit('blur');
 app.start(url(3));await app.settle();
 assert.equal(app.requests.length,0);
 app.start(url(3));await app.settle();
 assert.deepEqual(app.requests,[url(3)]);
 assert.equal(h.active().previousCatalogId,h.second);
 assert.equal(h.rows(h.first).length,0);
 assert.equal(h.rows(h.second).length,12);
});
for (const opts of [{},{rangeThrow:'NotSupportedError'}]) test('bounded removal with final singleton '+JSON.stringify(opts),async t=>{
 const h=await setup(t,opts), saved=h.rows(h.second);
 const ticket=await h.ask();
 const ranges=[];
 h.db.onRequest=r=>{if(r.store==='catalogEntries'&&r.method==='delete'&&r.key.lower)ranges.push(r.key);};
 await h.sync(3,ticket);
 assert.deepEqual(h.rows(h.second),saved);
 assert.equal(h.rows(h.first).length,0);
 assert.equal(h.active().previousCatalogId,h.second);
 assert.equal(ranges.length,opts.rangeThrow?0:3);
 for(const r of ranges)assert(r.lower[0]===h.first&&r.upper[0]===h.first&&r.upper[1]-r.lower[1]<250);
 const d=h.repo.getStorageDiagnostics();
 assert(d.lastRemoval.rows>=501&&d.lastRemoval.ms>=0);
 assert(!JSON.stringify(d).includes('https:'));
});
test('wrong source or replayed ticket cannot retire a rollback',async t=>{
 const h=await setup(t), ticket=await h.ask();
 await assert.rejects(h.sync(4,ticket),{code:'REPO_RETIRE_CONFIRM'});
 await assert.rejects(h.sync(3,ticket),{code:'REPO_RETIRE_CONFIRM'});
 assert.equal(h.active().previousCatalogId,h.first);
});
test('foreign range aborts before deletion',async t=>{
 const h=await setup(t,{rangeResult:keys=>[['foreign',1]]});
 await assert.rejects(h.sync(3,await h.ask()),{code:'REPO_CLEANUP_CHANGED'});
 assert.equal(h.rows(h.first).length,501);
 assert.equal(h.active().catalogId,h.second);
});
test('missing marker before approval fails closed',async t=>{
 const h=await setup(t), approval=await h.ask();
 h.db.corrupt(NAME,'catalogMeta',['catalog',h.first],()=>undefined);
 await assert.rejects(h.sync(3,approval),{code:'REPO_CLEANUP_CHANGED'});
 assert.equal(h.active().previousCatalogId,h.first);
 assert.equal(h.rows(h.first).length,501);
});
test('same revision changed rollback marker needs fresh approval',async t=>{
 const h=await setup(t), approval=await h.ask();
 h.db.corrupt(NAME,'catalogMeta',['catalog',h.first],m=>({...m,syncedAt:m.syncedAt+1}));
 await assert.rejects(h.sync(3,approval),{code:'REPO_RETIRE_CONFIRM'});
 assert.equal(h.active().previousCatalogId,h.first);
});
test('marker mutation between committed batches stops cleanup before next deletion',async t=>{
 const metrics=Metrics.create(),h=await setup(t,{},501,metrics), ticket=await h.ask();
 let once=false;
 h.db.afterCommit=tx=>{
  if(once||!tx.changes.get('catalogEntries')?.size)return;
  once=true;
  h.db.corrupt(NAME,'catalogMeta',['catalog',h.first],m=>({...m,revision:m.revision+1}));
 };
 await assert.rejects(h.sync(3,ticket),{code:'REPO_CLEANUP_CHANGED'});
 assert(once);
 assert.equal(h.rows(h.first).length,251);
 assert.equal(h.rows(h.second).length,12);
 assert.equal(h.active().catalogId,h.second);
 assert.equal(h.active().activePlaylistUrl,url(2));
 assert(metrics.snapshot().totals['db.native.readwrite.complete']);
 assert(!JSON.stringify(metrics.snapshot()).includes('streamx-test.invalid'));
});
test('range transaction abort keeps active entries and old batch',async t=>{
 const h=await setup(t), ticket=await h.ask();
 h.db.onRequest=r=>r.method==='delete'&&r.store==='catalogEntries'?'QuotaExceededError':null;
 await assert.rejects(h.sync(3,ticket),{code:'REPO_QUOTA'});
 assert.equal(h.active().catalogId,h.second);
 assert.equal(h.rows(h.first).length,501);
 assert.equal(h.rows(h.second).length,12);
});
for(const bulk of [true,false])test('atomic recheck rejects late entry corruption, bulk='+bulk,async t=>{
 const metrics=Metrics.create(),h=await setup(t,{bulk},51,metrics);
 const save=h.rows(h.second);
 const ticket=await h.ask();
 metrics.clear();
 await assert.rejects(h.sync(3,ticket,{onProgress(p){
  if(p.phase!=='publishing')return;
  const marker=h.db.inspect(NAME,'catalogMeta').find(m=>m.status==='validating');
  h.db.corrupt(NAME,'catalogEntries',[marker.catalogId,11],row=>({...row,searchName:'broken'}));
 }}),{code:'REPO_STAGE_CHANGED'});
 assert.equal(h.active().catalogId,h.second);
 assert.deepEqual(h.rows(h.second),save);
 assert.equal(metrics.snapshot().totals['sync.recheck'].lastOutcome,'error');
});

test('1.4.3 both horizontal directions follow header order with playback',async t=>{
 const h=harness();t.after(()=>h.close());await h.settle();
 h.start(url(1));await h.settle();
 if(!h.el('settings').classList.contains('hidden'))h.el('close-settings').click();
 h.items()[0].focus();h.key(13);h.up();h.key(10009);h.up(10009);
 const buttons=[...h.document.querySelectorAll('.nav-btn'),h.el('return-playback')];
 assert(!buttons[5].classList.contains('hidden'));
 buttons[0].focus();
 for(const delta of [1,-1])for(let i=delta>0?1:4;i>=0&&i<6;i+=delta){
  h.advance(300);const key=delta>0?39:37;h.key(key);h.up(key);
  assert.equal(h.document.activeElement===buttons[i],true,'button '+i);
 }
});
test('1.4.3 sparse search returns matching cursor and bulk pages',async t=>{
 for(const bulk of [true,false]){
  const h=await setup(t,{bulk},400);
  const p=await invoke(h.repo,'query',{type:'live',search:'no match 987',limit:3});
  assert(p.done);assert.equal(p.items.length,0);assert(p.scanned>0);
 }
});
test('1.4.3 quota stops, maintenance preserves the failure, next explicit sync uses small writes',async t=>{
 const db=model({bulk:true,rangeKeys:true});
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,confirmRetirement:true,atomicRecheck:true});
 t.after(()=>repo.close());
 const first=await invoke(repo,'sync',{sourceUrl:url(1),text:make(25)});
 db.onRequest=r=>r.method==='add'&&r.store==='catalogEntries'&&r.value.sequence===1300?'QuotaExceededError':null;
 await assert.rejects(invoke(repo,'sync',{sourceUrl:url(2),text:make(1600)}),{code:'REPO_QUOTA'});
 db.onRequest=null;
 await invoke(repo,'cleanup');
 db.onRequest=r=>r.store==='appState'&&r.method==='put'&&r.key==='syncLease'?'QuotaExceededError':null;
 await assert.rejects(invoke(repo,'cleanup'),{code:'REPO_QUOTA'});
 db.onRequest=null;
 const d=repo.getStorageDiagnostics();
 assert.equal(d.lastSync.code,'REPO_QUOTA');assert.equal(d.lastSync.failure.phase,'staging');assert.equal(d.lastSync.failure.subphase,'append');assert.equal(d.nextWriteBatch,50);
 assert.equal((await invoke(repo,'getActive')).catalog.catalogId,first.catalog.catalogId);
 const counts=[0];
 await invoke(repo,'sync',{sourceUrl:url(2),text:make(1600),onProgress:p=>{if(p.phase==='staging')counts.push(p.entries);}});
 assert.equal(counts.at(-1),1600);assert(counts.slice(1).every((n,i)=>n-counts[i]<=50));
 assert.equal(repo.getStorageDiagnostics().nextWriteBatch,250);
});
test('confirmation received before expiry remains valid when active validation crosses the deadline',async t=>{
 let clock=1000;const db=model({rangeKeys:true});
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,confirmRetirement:true,atomicRecheck:true,now:()=>clock});
 t.after(()=>repo.close());
 const sync=(n,approval)=>invoke(repo,'sync',{sourceUrl:url(n),text:make(12),approval});
 await sync(1);await sync(2);
 let approval;
 await assert.rejects(sync(3),e=>{approval=e.response&&e.response.approval;return e.code==='REPO_RETIRE_CONFIRM'&&!!approval;});
 clock=61000;
 let advanced=false;
 db.onRequest=request=>{
  if(!advanced&&request.store==='catalogMeta'&&request.method==='get'&&Array.isArray(request.key)&&request.key[0]==='catalog'){
   advanced=true;clock=61001;
  }
  return null;
 };
 await sync(3,approval);
 assert(advanced);
 assert.equal(db.inspect(NAME,'appState').find(s=>s.key==='active').activePlaylistUrl,url(3));
});
test('expired confirmation is rejected before deleting the rollback',async t=>{
 let clock=1000;const db=model({rangeKeys:true});
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,confirmRetirement:true,atomicRecheck:true,now:()=>clock});
 t.after(()=>repo.close());
 const sync=(n,approval)=>invoke(repo,'sync',{sourceUrl:url(n),text:make(12),approval});
 await sync(1);await sync(2);
 let approval;
 await assert.rejects(sync(3),e=>{approval=e.response&&e.response.approval;return e.code==='REPO_RETIRE_CONFIRM'&&!!approval;});
 clock=61001;
 await assert.rejects(sync(3,approval),e=>e.code==='REPO_RETIRE_CONFIRM'&&!!e.response.approval);
 const state=db.inspect(NAME,'appState').find(s=>s.key==='active');
 assert.equal(state.previousCatalogId,db.inspect(NAME,'catalogMeta').find(m=>m.catalogId!==state.catalogId).catalogId);
});
test('interrupted approved retirement resumes from its persisted marker without changing active source',async t=>{
 const h=await setup(t),approval=await h.ask();
 h.db.onRequest=request=>request.store==='catalogEntries'&&request.method==='delete'?'QuotaExceededError':null;
 await assert.rejects(h.sync(3,approval),{code:'REPO_QUOTA'});
 h.db.onRequest=null;
 const detached=h.active();
 assert.equal(detached.catalogId,h.second);
 assert.equal(detached.previousCatalogId,null);
 assert.equal(detached.activePlaylistUrl,url(2));
 assert.equal(h.db.inspect(NAME,'appState').find(s=>s.key==='pendingRetirement').catalogId,h.first);
 assert.equal(h.rows(h.first).length,501);
 const retiredMeta=h.db.inspect(NAME,'catalogMeta').find(m=>m.catalogId===h.first);
 h.repo.close();
 const restarted=Repository.create({indexedDB:h.db,keyRange:h.db.keyRange,confirmRetirement:true,atomicRecheck:true});
 t.after(()=>restarted.close());
 h.db.corrupt(NAME,'catalogMeta',['catalog',h.first],m=>({...m,syncedAt:m.syncedAt+1}));
 await assert.rejects(invoke(restarted,'cleanup'),{code:'REPO_CLEANUP_CHANGED'});
 assert.equal(h.rows(h.first).length,501);
 assert.equal(h.db.inspect(NAME,'appState').some(s=>s.key==='pendingRetirement'),true);
 h.db.corrupt(NAME,'catalogMeta',['catalog',h.first],()=>retiredMeta);
 await invoke(restarted,'cleanup');
 assert.equal(h.db.inspect(NAME,'appState').some(s=>s.key==='pendingRetirement'),false);
 assert.equal(h.rows(h.first).length,0);
 assert.equal(h.active().catalogId,h.second);
 assert.equal(h.active().activePlaylistUrl,url(2));
 assert.equal(h.rows(h.second).length,12);
});
test('1.4.3 left from a restored group targets the active area',async t=>{
 const db=model({bulk:true}),store=new Map();
 let app=harness({db,store,fetch:async()=>({ok:true,text:async()=>make(1200)})});
 t.after(()=>app.close());await app.settle();app.start(url(1));await app.settle();
 for(const type of ['live','movies','series']){
  if(!app.el('settings').classList.contains('hidden'))app.el('close-settings').click();
  const tab=[...app.document.querySelectorAll('.nav-btn')].find(x=>x.getAttribute('data-view')===type);
  tab.click();await app.settle();
  assert(app.groups().length,type);app.groups()[0].click();await app.settle();app.items()[0].focus();await new Promise(resolve=>setTimeout(resolve,130));await app.settle();
  app.close();app=harness({db,store});await app.settle();
  assert.equal(app.state.view,type);app.groups()[0].focus();app.key(37);app.up(37);
  assert.equal(app.document.activeElement.getAttribute('data-view'),type);
 }
});
