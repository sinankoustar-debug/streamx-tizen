'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Repo=require('../js/catalog-repository'),Series=require('../js/series-browser'),Resume=require('../js/resume-store');
const {model}=require('./helpers/idb-model'),{harness,until,trackExactlyOnce}=require('./helpers/app-model');
const call=(obj,key,...args)=>new Promise((resolve,reject)=>obj[key](...args,(err,v)=>err?reject(err):resolve(v)));
const url='https://streamx-test.invalid/source';
async function setup(t,group='Synthetic Live'){
 const db=model({bulk:true}),opts={indexedDB:db,keyRange:db.keyRange,digest:Resume.digest,seriesInfo:Series.episode};
 const repo=Repo.create(opts),text='#EXTM3U\n'+Array.from({length:1101},(_,i)=>
  '#EXTINF:-1 group-title="'+group+'",'+(i===1100?'Needle':'Example '+i)+(group.endsWith('Series')?' S02E01':'')+'\nhttps://streamx-test.invalid/channel/'+i).join('\n');
 await call(repo,'sync',{sourceUrl:url,text});t.after(()=>repo.close());return {repo,db,text,opts};
}
test('host read metrics include directly returned stored entries',async t=>{
 const {repo,db}=await setup(t),entry=db.inspect(Repo.DATABASE_NAME,'catalogEntries')[0];db.metrics.readObjectsByStore.catalogEntries=0;
 const result=await call(repo,'getById',{catalogId:entry.catalogId,stableId:entry.stableId});
 assert.equal(result.stableId,entry.stableId);assert.equal(db.metrics.readObjectsByStore.catalogEntries,1);
});
test('consistency check reads no record batches before returning and audit detects later content corruption',async t=>{
 const {repo,db}=await setup(t);const n=db.metrics.bulkRecords,p=await call(repo,'startup');assert(p.provisional);assert.equal(db.metrics.bulkRecords,n);
 db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[p.catalog.catalogId,900],e=>({...e,searchName:'broken'}));
 const result=await new Promise(resolve=>repo.auditStartup((error,outcome)=>resolve({error,outcome})));
 assert.equal(result.outcome.status,'corrupt');assert.equal(result.outcome.quarantined,true);assert.match(result.error.code,/^CATALOG_/);
});
test('consistency-check storage errors surface without retrying as a full scan',async t=>{
 const {repo,db}=await setup(t);let inject=true;db.onRequest=i=>{if(inject&&i.method==='get'&&i.store==='appState'){inject=false;return 'AbortError';}return null;};
 const before=db.metrics.transactions;await assert.rejects(call(repo,'startup'),{code:'REPO_STORAGE_FAILED'});
 assert.equal(db.metrics.transactions-before,1);assert.equal(db.metrics.bulkRecords,1101);
});
test('one transient background read abort keeps the active view and retries to a complete audit',async t=>{
 const {db}=await setup(t);let failed=false;db.onRequest=i=>{if(!failed&&i.method==='getAll'&&i.store==='catalogEntries'){failed=true;return 'AbortError';}return null;};
 const h=harness({db});t.after(()=>h.close());
 await until(()=>failed&&h.context.StreamXMetrics.session.snapshot().totals['startup.audit'].runs>=2,15000);
 assert.equal(h.state.catalog.count,1101);assert(h.items().length>0);assert.equal(h.context.location.reloaded,false);
 assert.equal(h.native.calls.filter(x=>x==='stop').length,0);assert.equal(h.requests.length,0);
});
test('repeated transient audit failures remain provisional without stopping playback or reloading',async t=>{
 const {db}=await setup(t);let failures=0;db.onRequest=i=>{if(i.method==='getAll'&&i.store==='catalogEntries'&&failures<3){failures++;return 'AbortError';}return null;};
 const h=harness({db});t.after(()=>h.close());
 await until(()=>{const phase=h.context.StreamXMetrics.session.snapshot().totals['startup.audit'];return !!(phase&&phase.runs>=3);},15000);
 assert.equal(failures,3);assert.equal(h.state.catalog.count,1101);assert(h.items().length>0);assert.equal(h.context.location.reloaded,false);
 assert.equal(h.native.calls.filter(x=>x==='stop').length,0);assert.match(h.el('sync-status').textContent,/vollständige Prüfung konnte nicht abgeschlossen werden/);
 assert.equal(h.requests.length,0);
});
test('permanently unavailable storage is reported without retry, invalidation, stop, or reload',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());
 await until(()=>h.items().length>0&&h.calls.methods.auditStartup>0);
 db.versionchange(Repo.DATABASE_NAME);
 await until(()=>h.el('sync-status').textContent.includes('konnte nicht abgeschlossen werden'),5000);
 const phase=h.context.StreamXMetrics.session.snapshot().totals['startup.audit'];
 assert(phase&&phase.runs<=1);assert(h.state.catalog);assert(h.items().length>0);
 assert.equal(h.context.location.reloaded,false);assert.equal(h.native.calls.filter(x=>x==='stop').length,0);assert.equal(h.requests.length,0);
});
test('background audit yields throughout active playback and resumes after playback ends',async t=>{
 const {db}=await setup(t),before=db.metrics.bulkRecords,h=harness({db,avplay:{manual:true}});t.after(()=>h.close());
 await until(()=>h.items().length>0);h.items()[0].click();assert.equal(h.native.state,'IDLE');h.native.complete();assert.equal(h.native.state,'PLAYING');
 await new Promise(resolve=>setTimeout(resolve,400));assert.equal(db.metrics.bulkRecords,before);assert.equal(h.state.catalog.count,1101);
 h.context.__testAPI.player.stop();
 await until(()=>['IDLE','ERROR','SUSPENDED'].indexOf(h.context.__testAPI.player.snapshot().state)>=0);
 await until(()=>h.context.StreamXMetrics.session.snapshot().totals['startup.audit']&&h.context.StreamXMetrics.session.snapshot().totals['startup.audit'].runs>0,10000);await h.settle();
 assert(db.metrics.bulkRecords>before);assert.equal(h.context.location.reloaded,false);assert.equal(h.requests.length,0);
});
test('exactly-once harness detector forwards every callback and fails explicitly on duplicates',()=>{
 const calls={pending:1,duplicates:[]},received=[],callback=trackExactlyOnce(calls,'auditStartup',(e,v)=>received.push([e,v]));
 callback(null,'first');callback(null,'duplicate');
 assert.deepEqual(received,[[null,'first'],[null,'duplicate']]);assert.equal(calls.pending,0);assert.deepEqual(calls.duplicates,['auditStartup']);
 assert.throws(()=>{if(calls.duplicates.length)throw Error('HARNESS_DUPLICATE_CALLBACK: '+calls.duplicates.join(','));},/HARNESS_DUPLICATE_CALLBACK/);
});
test('audit sections yield and read no more than 50 entry and group objects combined',async t=>{
 for(const bulk of [true,false]){
  const db=model({bulk}),sections=[],text='#EXTM3U\n'+Array.from({length:120},(_,i)=>
   '#EXTINF:-1 group-title="Group '+i+'",Example '+i+'\nhttps://streamx-test.invalid/group/'+i).join('\n');
  let scheduled=0,gate=true,gateChecks=0;
  const opts={indexedDB:db,keyRange:db.keyRange,digest:Resume.digest,seriesInfo:Series.episode,
   onAuditSection:section=>sections.push(section),setTimeout(fn,delay){if(delay===0)scheduled++;return setTimeout(fn,delay);},clearTimeout};
  const repo=Repo.create(opts);t.after(()=>repo.close());await call(repo,'sync',{sourceUrl:url,text});await call(repo,'startup');
  const result=new Promise((resolve,reject)=>repo.auditStartup((e,v)=>e?reject(e):resolve(v),()=>{gateChecks++;return gate;}));
  await new Promise(resolve=>setTimeout(resolve,60));assert.equal(sections.length,0);gate=false;
  assert.equal((await result).status,'complete');assert(sections.length>0);assert(sections.every(x=>x.totalObjects<=50));
  assert(sections.some(x=>x.kind==='groups'&&x.groupsRead>0&&x.entriesRead>0));
  assert.equal(sections.reduce((sum,x)=>sum+x.entriesRead,0),240);
  assert.equal(sections.reduce((sum,x)=>sum+x.groupsRead,0),120);
  assert(gateChecks>1);assert(scheduled>1);
 }
});
test('foreground work cancels a yielded audit before a new catalog is published',async t=>{
 const {repo,text}=await setup(t);await call(repo,'startup');let syncPromise=null,triggered=false;
 const audit=new Promise(resolve=>repo.auditStartup(resolve,()=>{if(!triggered){triggered=true;syncPromise=call(repo,'sync',{sourceUrl:url+'-next',text});}return true;}));
 assert.equal(await audit,null);await syncPromise;assert.equal((await call(repo,'getActive')).catalog.count,1101);
});
test('manual reset cancels a yielded background audit without republishing catalog state',async t=>{
 const {repo}=await setup(t);await call(repo,'startup');let resetPromise=null,yielded=false;
 const audit=new Promise(resolve=>repo.auditStartup(resolve,()=>{yielded=true;if(!resetPromise)resetPromise=call(repo,'resetCatalog');return true;}));
 assert.equal(await audit,null);await resetPromise;assert(yielded);assert.equal(await call(repo,'getActive'),null);
});
test('background corruption invalidates the visible generation and does not start playback',async t=>{
 const {repo,db}=await setup(t);const startup=await call(repo,'startup');repo.close();
 db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[startup.catalog.catalogId,900],e=>({...e,searchName:'broken'}));
 const h=harness({db});t.after(()=>h.close());
 await until(()=>/CATALOG_/.test(h.el('sync-status').textContent));
 assert.equal(h.state.catalog,null);assert.equal(h.items().length,0);assert.equal(h.native.calls.filter(x=>x==='open').length,0);
 await assert.rejects(call(h.repo,'getActive'),{code:'REPO_ACTIVE_INVALID'});
});
test('corrupt active generation recovers its previous pair before reload',async t=>{
 const {repo,db,text}=await setup(t),previous=(await call(repo,'getActive')).catalog;
 await call(repo,'sync',{sourceUrl:url+'-next',text});const current=await call(repo,'startup');repo.close();
 db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[current.catalog.catalogId,900],e=>({...e,searchName:'broken'}));
 const h=harness({db});t.after(()=>h.close());await until(()=>h.context.location.reloaded);
 const recovered=await call(h.repo,'getActive');assert.equal(recovered.catalog.catalogId,previous.catalogId);
 assert.equal(h.state.catalog,null);assert.equal(h.native.calls.filter(x=>x==='open').length,0);
});
test('reset transaction rolls back on abort, preserves selection and URL across empty restart and failed import',async t=>{
 const {repo,db,text,opts}=await setup(t),entry=(await call(repo,'query',{type:'live'})).items[4];
 await call(repo,'setSelection',{type:'live',sequence:entry.sequence,groupId:entry.groupId,level:'entry'});
 db.onRequest=i=>i.method==='clear'&&i.store==='catalogEntries'?'AbortError':null;
 await assert.rejects(call(repo,'resetCatalog'));db.onRequest=null;assert.equal((await call(repo,'getActive')).catalog.count,1101);
 await call(repo,'resetCatalog');repo.close();const next=Repo.create(opts);t.after(()=>next.close());
 assert.equal(await call(next,'getActive'),null);assert.equal(await call(next,'claimBootstrap'),false);
 assert.equal((await call(next,'getConfiguration',{})).seedUrl,url);
 assert.deepEqual(await call(next,'storageInfo'),{generations:0,entries:0,groups:0,bytes:0});
 db.onRequest=i=>i.method==='add'&&i.store==='catalogEntries'?'QuotaExceededError':null;
 await assert.rejects(call(next,'sync',{sourceUrl:url,text}),{code:'REPO_QUOTA'});db.onRequest=null;
 assert.equal(await call(next,'getActive'),null);await call(next,'sync',{sourceUrl:url,text});
 assert.equal((await call(next,'getSelection')).entry.stableId,entry.stableId);
});
test('storage diagnostics sum every serialized entry and metadata record',async t=>{
 const {repo,db}=await setup(t);const active=await call(repo,'getActive');
 db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[active.catalog.catalogId,4],e=>({...e,name:e.name+'x'.repeat(200)}));
 const entries=db.inspect(Repo.DATABASE_NAME,'catalogEntries'),metadata=db.inspect(Repo.DATABASE_NAME,'catalogMeta');
 const expected=entries.concat(metadata).reduce((total,record)=>total+JSON.stringify(record).length*2,0);
 const info=await call(repo,'storageInfo');assert.equal(info.entries,1101);assert.equal(info.bytes,expected);assert(info.bytes>0);
});
for(const [area,group] of [['live','Synthetic Live'],['movies','Synthetic Movies'],['series','Synthetic Series']]){
 test(area+' remote search opens only on OK and finds a mixed-case substring beyond record 1000',async t=>{
  const {db}=await setup(t,group),h=harness({db});t.after(()=>h.close());await h.settle();
  h.context.__testAPI.setView(area);await h.settle();h.el('search-focus').focus();
  h.key(13);assert.equal(h.document.activeElement.id,'search');h.key(13,{repeat:true});h.up();
  h.el('search').emit('compositionstart');h.key(13);assert.equal(h.document.activeElement.id,'search');
  h.el('search').value='EeDl';h.el('search').emit('compositionend');h.el('search').emit('input');h.key(13);h.up();
  assert.equal(h.document.activeElement.id,'search-focus');await h.settle();
  assert.equal(h.items().length,1);assert.match(h.items()[0].streamxRecord.name,/Needle/);assert.equal(h.native.calls.length,0);
 });
}
test('cancel is the default in the reset dialog and preserves the playable generation',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();
 h.pointer(h.el('settings-btn'));h.pointer(h.el('catalog-reset'));assert.equal(h.document.activeElement.id,'reset-no');
 h.key(13);h.up();assert(h.el('reset-dialog').classList.contains('hidden'));assert.equal((await call(h.repo,'getActive')).catalog.count,1101);
});
test('confirmed reset stops active AVPlay before deleting the catalog',async t=>{
 const {db}=await setup(t),h=harness({db,avplay:{manual:true}});t.after(()=>h.close());await h.settle();h.advance(1300);
 h.items()[0].click();assert.equal(h.native.state,'IDLE');h.native.complete();assert.equal(h.native.state,'PLAYING');
 h.pointer(h.el('settings-btn'));h.pointer(h.el('catalog-reset'));h.pointer(h.el('reset-yes'));
 assert.equal(h.native.state,'NONE');await until(()=>h.context.location.reloaded);assert.equal(await call(h.repo,'getActive'),null);
});
