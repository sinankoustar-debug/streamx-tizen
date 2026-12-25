'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Repo=require('../js/catalog-repository'),Series=require('../js/series-browser'),Data=require('../js/list-data'),Resume=require('../js/resume-store');
const {model}=require('./helpers/idb-model'),{harness,tick,until}=require('./helpers/app-model');
const make=require('../scripts/generate-synthetic-playlist').makePlaylist;
const Catalog=require('../js/catalog'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm'),cp=require('node:child_process');
const url='https://streamx-test.invalid/final-fixes';
const call=(o,n,...args)=>new Promise((resolve,reject)=>o[n](...args,(e,p)=>e?reject(e):resolve(p)));
const playlist=(names,group='Synthetic Series')=>'#EXTM3U\n'+names.map((n,i)=>'#EXTINF:-1 group-title="'+group+'",'+n+'\nhttps://streamx-test.invalid/series/'+i+'.mp4').join('\n');
async function seed(t,text=make(501)){const db=model({bulk:true}),r=Repo.create({indexedDB:db,keyRange:db.keyRange,digest:Resume.digest,seriesInfo:Series.episode});t.after(()=>r.close());await call(r,'sync',{sourceUrl:url,text});return {db,r};}
const press=(h,key=13)=>{h.key(key);h.up(key);};
test('1.3.1 manual sync rechecking active data does not force concurrent navigation into a second full scan',async t=>{
 const {db,r}=await seed(t);await call(r,'getActive');const before=db.metrics.bulkRecords;let read,triggered=false;
 db.onRequest=i=>{if(i.method==='getAll'&&!triggered){triggered=true;read=call(r,'query',{type:'live',limit:1});}};
 await assert.rejects(call(r,'sync',{sourceUrl:url,load(done){done({code:'REPO_DOWNLOAD_FAILED'});}}),{code:'REPO_DOWNLOAD_FAILED'});assert.equal((await read).items.length,1);assert.equal(db.metrics.bulkRecords-before,501);
});
test('1.3.1 pre-staging failure reports zero removed generations instead of inventing reclaimed space',async t=>{
 const {r}=await seed(t);await assert.rejects(call(r,'sync',{sourceUrl:url,load(done){done({code:'REPO_DOWNLOAD_FAILED'});}}),{code:'REPO_DOWNLOAD_FAILED'});assert.equal(r.getStorageDiagnostics().removedRecords,0);
 // A database opening failure occurs before this operation has a staging record.
 r.close();const db=model();db.openFault='UnknownError';const failed=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>failed.close());await assert.rejects(call(failed,'sync',{sourceUrl:url,text:make(1)}));assert.equal(failed.getStorageDiagnostics().removedGenerations,0);
});
test('1.3.1 overlay readers reuse only the in-process full proof and verify pair plus entry in one transaction',async t=>{
 const {db,r}=await seed(t),e=(await call(r,'query',{type:'live'})).items[0],before=db.metrics.transactions;
 assert.equal((await call(r,'getById',{stableId:e.stableId})).stableId,e.stableId);assert.equal(db.metrics.transactions-before,1);
});
test('1.3.1 quota preflight retains exactly active plus staging, not a third previous generation',async t=>{
 const {db,r}=await seed(t);await call(r,'sync',{sourceUrl:url,text:make(502)});const old=await call(r,'getActive');let peak=0;
 db.onRequest=()=>{peak=Math.max(peak,new Set(db.inspect(Repo.DATABASE_NAME,'catalogEntries').map(e=>e.catalogId)).size);};
 await call(r,'sync',{sourceUrl:url,text:make(503)});assert(peak<=2);assert.equal(db.inspect(Repo.DATABASE_NAME,'appState').find(s=>s.key==='active').previousCatalogId,old.catalog.catalogId);
});
test('1.3.1 failed staging is completely removed before the failure callback, without changing active URL',async t=>{
 const {db,r}=await seed(t),old=await call(r,'getActive');db.onRequest=i=>i.method==='add'&&i.store==='catalogEntries'&&i.value.sequence===300?'QuotaExceededError':null;
 await assert.rejects(call(r,'sync',{sourceUrl:'https://streamx-test.invalid/new',text:make(1000)}),{code:'REPO_QUOTA'});db.onRequest=null;
 assert(db.inspect(Repo.DATABASE_NAME,'catalogEntries').every(e=>e.catalogId===old.catalog.catalogId));assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
});
test('cleanup retains orphan entries when their generation metadata is absent',async t=>{
 const {db,r}=await seed(t);await call(r,'sync',{sourceUrl:url,text:make(502)});const orphan=db.inspect(Repo.DATABASE_NAME,'catalogMeta').find(m=>m.kind==='catalog');
 // Corrupt only synthetic model storage to represent an interrupted old cleanup.
 db.corrupt(Repo.DATABASE_NAME,'appState','active',s=>({...s,previousCatalogId:null}));db.corrupt(Repo.DATABASE_NAME,'catalogMeta',['catalog',orphan.catalogId],()=>undefined);
 const before=db.inspect(Repo.DATABASE_NAME,'catalogEntries');
 assert(before.some(e=>e.catalogId===orphan.catalogId));
 await call(r,'cleanup');
 assert.deepEqual(db.inspect(Repo.DATABASE_NAME,'catalogEntries'),before);
 assert.equal(r.getStorageDiagnostics().cleanupIncomplete,true);
});
test('1.3.1 series title search keeps every season and episode of a matched show, including off-page episodes',async t=>{
 const {r}=await seed(t,playlist(Array.from({length:134},(_,i)=>'Synthetic Show S01E'+String(i+1).padStart(3,'0'))));const m=await call(r,'getMetadata'),g=(await call(r,'getGroups',{type:'series'})).items[0],view=Series.create({source:Data.create(r)});t.after(()=>view.reset());
 const q={catalogId:m.catalogId,type:'series',groupId:g.id,search:'sHoW',afterSequence:-1};const p=await call(view,'query',q);view.open(p.items[0]);view.open((await call(view,'query',q)).items[0]);assert.equal((await call(view,'query',q)).items.length,100);
 const changed=await call(view,'query',{...q,search:'synthetic'});assert(changed.items[0].uiSeries,'a new search must start at series results, not remain inside an old season');
});
test('1.3.1 series search reuses its bounded scoped index instead of scanning the catalog per keystroke',async t=>{
 const {r}=await seed(t,playlist(['Synthetic Show S01E01','Other Show S02E01'])),m=await call(r,'getMetadata'),source=Data.create(r),view=Series.create({source});t.after(()=>view.reset());let reads=0;const original=source.queryUncached||source.query;source.queryUncached=(o,cb)=>{reads++;original(o,cb);};
 const q={catalogId:m.catalogId,type:'series',groupId:null,afterSequence:-1};await call(view,'query',{...q,search:'synthetic'});const first=reads;await call(view,'query',{...q,search:'other'});assert.equal(reads,first);
});
test('1.3.1 selection persists only hashes/numbers and resolves an off-page movie without autoplay',async t=>{
 const {db,r}=await seed(t,make(2000));const page=await call(r,'query',{type:'movies',limit:250}),e=page.items[120];await call(r,'setSelection',{type:'movies',groupId:e.groupId,sequence:e.sequence,level:'entry'});
 const stored=db.inspect(Repo.DATABASE_NAME,'appState').find(s=>s.key==='navigation');assert(stored);assert(!JSON.stringify(stored).includes('http'));assert(!JSON.stringify(stored).includes(e.name));
 const h=harness({db});t.after(()=>h.close());await h.settle();assert.equal(h.state.view,'movies');assert.equal(h.document.activeElement.streamxRecord.stableId,e.stableId);assert.equal(h.native.calls.length,0);assert.equal(h.requests.length,0);
});
test('1.3.1 publication remaps saved selection by original stable identity when catalog order changes',async t=>{
 const text=playlist(['First S01E01','Second S01E01']),{r}=await seed(t,text),e=(await call(r,'query',{type:'series'})).items[1];await call(r,'setSelection',{type:'series',groupId:e.groupId,sequence:e.sequence,level:'series'});
 await call(r,'sync',{sourceUrl:url,text:playlist(['First S01E01','Second S01E01']).split('\n').slice(0,1).join('\n')+'\n#EXTINF:-1 group-title="Synthetic Series",Second S01E01\nhttps://streamx-test.invalid/series/1.mp4\n#EXTINF:-1 group-title="Synthetic Series",First S01E01\nhttps://streamx-test.invalid/series/0.mp4'});
 const restored=await call(r,'getSelection');assert.equal(restored.entry.stableId,e.stableId);assert.equal(restored.entry.sequence,0);
});
test('1.3.1 a persisted validation marker never skips cold-start content validation',async t=>{
 const {db,r}=await seed(t),active=await call(r,'getActive');db.corrupt(Repo.DATABASE_NAME,'catalogMeta',['catalog',active.catalog.catalogId],m=>({...m,validated:true}));db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[active.catalog.catalogId,400],e=>({...e,searchName:'broken'}));r.close();const next=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>next.close());await assert.rejects(call(next,'getActive'),{code:'REPO_ACTIVE_INVALID'});
});
test('1.3.1 strict stored-record validation stays equivalent to the published normalizing validator',()=>{
 const archived=require('node:fs').readFileSync(__dirname+'/fixtures/catalog-370c03b.js','utf8').replace(/\r\n/g,'\n');
 const blob=require('node:crypto').createHash('sha1').update('blob '+Buffer.byteLength(archived)+'\0').update(archived).digest('hex');
 assert.equal(blob,'3e2f6de6adfb37ff0f6510681502dede08d55850');
 const source=archived,scope={module:{exports:{}}};vm.runInNewContext(source,scope);const before=scope.module.exports;
 const raw={type:'live',name:'Synthetic',group:'Synthetic Live',id:'',logo:'',url:'https://streamx-test.invalid/equivalence'},record=Catalog.encodeRecord(raw,'synthetic',0,0);
 const values=[undefined,null,'',0,false,{},[], 'bad', ' padded ', 'https://streamx-test.invalid/changed'];
 for(const field of Object.keys(record))for(const value of values){const changed={...record,[field]:value};assert.deepEqual(JSON.parse(JSON.stringify(Catalog.validateStored(changed,'synthetic',0))),JSON.parse(JSON.stringify(before.validateStored(changed,'synthetic',0))),field);}
 assert(Catalog.validateStored(record,'synthetic',0).valid);
});
test('1.3.1 repeated duplicate validation counts one identity prefix while still rejecting impossible ordinals',async t=>{
 const text='#EXTM3U\n'+Array(501).fill('#EXTINF:-1 group-title="Synthetic Live",Duplicate\nhttps://streamx-test.invalid/duplicate').join('\n'),{db,r}=await seed(t,text);r.close();let counts=0;db.onRequest=i=>{if(i.method==='count'&&i.store==='catalogEntries'&&i.key.lower.length===2)counts++;};const next=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>next.close());assert.equal((await call(next,'getActive')).catalog.count,501);assert.equal(counts,1);
});
test('1.3.1 a warm single-transaction read revalidates a newly published generation and rejects stale windows',async t=>{
 const {db,r}=await seed(t),old=(await call(r,'getActive')).catalog;const second=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>second.close());await call(second,'sync',{sourceUrl:'https://streamx-test.invalid/replaced',text:make(600)});await assert.rejects(call(r,'query',{catalogId:old.catalogId,type:'live'}),{code:'REPO_STALE_PAGE'});assert.equal((await call(r,'getConfiguration',{})).activeUrl,'https://streamx-test.invalid/replaced');
});
for(const area of ['live','movies'])test('1.3.1 '+area+' restores group and focused title beyond page 100 with zero native opens',async t=>{
 const group=area==='movies'?'Synthetic Movies':'Synthetic Live',text=playlist(Array.from({length:301},(_,i)=>'Synthetic Title '+i),group),{db,r}=await seed(t,text),e=(await call(r,'query',{type:area,limit:250})).items[175];await call(r,'setSelection',{type:area,groupId:e.groupId,sequence:e.sequence,level:'entry'});const h=harness({db});t.after(()=>h.close());await h.settle();assert.equal(h.state.view,area);assert.equal(h.state.groupId,e.groupId);assert.equal(h.document.activeElement.streamxRecord.stableId,e.stableId);assert(h.document.activeElement.classList.contains('selected'));assert.equal(h.requests.length,0);assert.equal(h.native.calls.length,0);assert(h.items().length<=40);
});
for(const level of ['series','season','episode'])test('1.3.1 restores series hierarchy '+level+' and Back parents without autoplay',async t=>{
 const names=Array.from({length:134},(_,i)=>'Synthetic S0'+(i<67?'2':'1')+'E'+String(134-i).padStart(3,'0')),{db,r}=await seed(t,playlist(names)),e=(await call(r,'query',{type:'series',limit:250})).items[10];await call(r,'setSelection',{type:'series',groupId:e.groupId,sequence:e.sequence,level,season:2});const h=harness({db});t.after(()=>h.close());await h.settle();assert.equal(h.state.view,'series');assert.equal(h.context.__testAPI.seriesView.depth(),level==='series'?0:level==='season'?1:2);assert.equal(h.native.calls.length,0);
 if(level==='episode'){assert.equal(h.document.activeElement.streamxRecord.stableId,e.stableId);press(h,10009);await h.settle();assert.equal(h.context.__testAPI.seriesView.depth(),1);press(h,10009);await h.settle();assert.equal(h.context.__testAPI.seriesView.depth(),0);assert(h.document.activeElement.streamxRecord.uiSeries);}
});
test('1.3.1 focus-only selection persists after a quiet interval and a restart never autoplays',async t=>{
 const {db}=await seed(t,playlist(Array.from({length:150},(_,i)=>'Synthetic Title '+i),'Synthetic Movies')),h=harness({db});t.after(()=>h.close());await h.settle();h.context.__testAPI.setView('movies');await h.settle();h.items()[4].focus();const id=h.items()[4].streamxRecord.stableId;await new Promise(r=>setTimeout(r,140));await h.settle();h.close();const next=harness({db});t.after(()=>next.close());await next.settle();assert.equal(next.state.view,'movies');assert.equal(next.document.activeElement.streamxKey,id);assert.equal(next.native.calls.length,0);
});
test('1.3.1 removed title retains its existing group after sync, removed group falls back deterministically',async t=>{
 const {r}=await seed(t,playlist(['Old title'],'Synthetic Movies A')+'\n'+playlist(['Other title'],'Synthetic Movies B').split('\n').slice(1).join('\n')),e=(await call(r,'query',{type:'movies'})).items[0];await call(r,'setSelection',{type:'movies',groupId:e.groupId,sequence:e.sequence,level:'entry'});
 await call(r,'sync',{sourceUrl:url,text:playlist(['Replacement'],'Synthetic Movies A')+'\n'+playlist(['Other title'],'Synthetic Movies B').split('\n').slice(1).join('\n')});let saved=await call(r,'getSelection');assert.equal(saved.type,'movies');assert.equal(saved.groupId,e.groupId);assert.equal(saved.entry,null);
 await call(r,'sync',{sourceUrl:url,text:playlist(['Other title'],'Synthetic Movies B')});saved=await call(r,'getSelection');assert(saved.groupId);assert.notEqual(saved.groupId,e.groupId);assert.equal(saved.entry,null);
});
test('1.3.1 invalid saved destination falls back to Live, and optional preference I/O failures never block startup',async t=>{
 const {db}=await seed(t);db.corrupt(Repo.DATABASE_NAME,'appState','navigation',()=>({key:'navigation',version:1,type:'invalid'}));db.onRequest=i=>i.method==='get'&&i.key==='navigation'?'UnknownError':null;const h=harness({db});t.after(()=>h.close());await h.settle();assert.equal(h.state.view,'live');assert(h.items().length);assert.equal(h.native.calls.length,0);assert.equal(h.requests.length,0);
});
test('1.3.1 a preference write failure is optional and cannot roll back a successful publication',async t=>{
 const {db,r}=await seed(t),e=(await call(r,'query',{type:'live'})).items[0];db.onRequest=i=>i.method==='put'&&i.key==='navigation'?'QuotaExceededError':null;await assert.rejects(call(r,'setSelection',{type:'live',groupId:e.groupId,sequence:e.sequence,level:'entry'}),{code:'REPO_QUOTA'});db.onRequest=null;await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/committed',text:make(600)});assert.equal((await call(r,'getActive')).catalog.count,600);assert.equal((await call(r,'getConfiguration',{})).activeUrl,'https://streamx-test.invalid/committed');
});
test('1.3.1 cleanup failure is diagnosed but never deletes the active catalog or discloses identities',async t=>{
 const {db,r}=await seed(t),old=(await call(r,'getActive')).catalog;db.onRequest=i=>i.method==='add'&&i.store==='catalogEntries'&&i.value.sequence===300?'QuotaExceededError':i.method==='delete'&&i.store==='catalogEntries'?'UnknownError':null;await assert.rejects(call(r,'sync',{sourceUrl:url,text:make(1000)}),{code:'REPO_QUOTA'});assert(r.getStorageDiagnostics().cleanupIncomplete);const report=JSON.stringify(r.getStorageDiagnostics());assert(!report.includes('http'));assert(!report.includes(old.catalogId));assert.equal(r.getStorageDiagnostics().quotaBytes,null);db.onRequest=null;await call(r,'cleanup');assert(db.inspect(Repo.DATABASE_NAME,'catalogEntries').every(e=>e.catalogId===old.catalogId));
});
for(const size of [75000,100000,200000])test('1.3.1 synthetic import '+size+' retains old pair on quota and removes failed staging in batches <=250',async t=>{
 const {db,r}=await seed(t,make(10));const start=Date.now();await call(r,'sync',{sourceUrl:url,text:make(size)});const importMs=Date.now()-start,active=(await call(r,'getActive')).catalog;
 let loads=0;db.onRequest=i=>i.method==='add'&&i.store==='catalogEntries'&&i.value.sequence===300?'QuotaExceededError':null;const failedAt=Date.now();
 await assert.rejects(call(r,'sync',{sourceUrl:'https://streamx-test.invalid/quota-large',load(done){loads++;done(null,make(1000));}}),{code:'REPO_QUOTA'});assert.equal(loads,1);db.onRequest=null;
 assert.equal(db.inspect(Repo.DATABASE_NAME,'catalogEntries').length,size);assert(db.inspect(Repo.DATABASE_NAME,'catalogEntries').every(e=>e.catalogId===active.catalogId));assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
 const quotaMs=Date.now()-failedAt;r.close();const next=Repo.create({indexedDB:db,keyRange:db.keyRange,digest:Resume.digest});t.after(()=>next.close());const reopenAt=Date.now();assert.equal((await call(next,'getActive')).catalog.count,size);assert(db.metrics.maxWriteRecords<=250);assert(db.metrics.maxBulkRecords<=250);
 const first=(await call(next,'getGroups',{type:'live'})).items[0],window=await call(next,'query',{type:'live',groupId:first.id,limit:100});assert(window.items.length<=100);
 console.log('FINAL_IMPORT_MODEL '+JSON.stringify({entries:size,importMs,quotaFailureAndCleanupMs:quotaMs,reopenAndFullValidationMs:Date.now()-reopenAt,maxWriteBatch:db.metrics.maxWriteRecords,maxBulkBatch:db.metrics.maxBulkRecords,logicalJsonBytes:db.storageBytes(Repo.DATABASE_NAME),heapSampleMiB:Math.round(process.memoryUsage().heapUsed/1048576),nativeQuotaBytes:null,nativeRamBytes:null}));
});
for(const status of ['staging','validating','complete'])test('1.3.1 injected interrupted '+status+' generation cannot become active and is reclaimed after restart',async t=>{
 const {db,r}=await seed(t,make(10)),old=(await call(r,'getActive')).catalog,id='sx-interrupted-'+status,m=db.inspect(Repo.DATABASE_NAME,'catalogMeta').find(x=>x.kind==='catalog');
 db.corrupt(Repo.DATABASE_NAME,'catalogMeta',['catalog',id],()=>({...m,key:['catalog',id],catalogId:id,status}));const raw=db.inspect(Repo.DATABASE_NAME,'catalogEntries')[0];db.corrupt(Repo.DATABASE_NAME,'catalogEntries',[id,0],()=>Catalog.encodeRecord(raw,id,0,0));db.corrupt(Repo.DATABASE_NAME,'appState','syncLease',()=>({key:'syncLease',token:'synthetic-expired',expiresAt:1,catalogId:id}));r.close();const next=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>next.close());assert.equal((await call(next,'getActive')).catalog.catalogId,old.catalogId);await call(next,'cleanup');assert(!db.inspect(Repo.DATABASE_NAME,'catalogEntries').some(e=>e.catalogId===id));assert.equal((await call(next,'getConfiguration',{})).activeUrl,url);
});
test('1.3.1 global series search preserves all seasons and rejects stale episode replies',async t=>{
 const {r}=await seed(t,playlist(['Synthetic Show S01E01','Synthetic Show S02E02'],'Synthetic Series A')+'\n'+playlist(['Other Show S01E01'],'Synthetic Series B').split('\n').slice(1).join('\n')),meta=await call(r,'getMetadata'),groups=await call(r,'getGroups',{type:'series'}),source=Data.create(r),view=Series.create({source});t.after(()=>view.reset());
 const q={catalogId:meta.catalogId,type:'series',groupId:groups.items[0].id,afterSequence:-1,search:'show'};let p=await call(view,'query',q);assert.equal(p.items.length,2);const show=p.items.find(item=>item.name==='Synthetic Show');assert(show);view.open(show);assert.equal((await call(view,'query',q)).items.length,2);
 view.reset();p=await call(view,'query',{...q,groupId:null});assert.equal(p.items.length,2);view.open(p.items[0]);view.open((await call(view,'query',{...q,groupId:null})).items[0]);
 const read=source.getEntries;let reply;source.getEntries=(o,cb)=>{reply=()=>read(o,cb);};const old=call(view,'query',{...q,groupId:null}).catch(e=>e.code);assert(reply);const latest=await call(view,'query',{...q,groupId:null,search:'other'});assert.equal(latest.items[0].name,'Other Show');reply();assert.equal(await old,'REPO_STALE_PAGE');
});
test('1.3.1 DOM series search leaves hierarchy, opens a matching result and Back restores filtered results',async t=>{
 const {db}=await seed(t,playlist(['Synthetic Show S01E01','Synthetic Show S02E02','Other Show S01E01'])),h=harness({db});t.after(()=>h.close());await h.settle();h.context.__testAPI.setView('series');await h.settle();h.items()[0].focus();press(h);await h.settle();h.search('oThEr');await h.settle();assert.equal(h.items().length,1);assert.equal(h.items()[0].streamxRecord.name,'Other Show');  h.items()[0].focus();press(h);await h.settle();h.items()[0].focus();press(h);await h.settle();h.items()[0].focus();press(h);assert.equal(h.native.calls.filter(x=>x==='open').length,1);press(h,10009);press(h,10009);
 await until(()=>h.el('view-title').textContent==='Staffeln'&&h.items()[0]&&h.items()[0].streamxRecord.name==='Staffel 1');
 press(h,10009);await until(()=>h.el('view-title').textContent==='Serien'&&h.items()[0]&&h.items()[0].streamxRecord.name==='Other Show'&&h.document.activeElement===h.items()[0]);
 assert.equal(h.items()[0].streamxRecord.name,'Other Show');assert.equal(h.document.activeElement.streamxRecord.name,'Other Show');assert.equal(h.el('search').value,'oThEr');
});
test('1.3.1 sync from Settings preserves the saved off-page movie and returns focus to its remapped position',async t=>{
 const names=Array.from({length:220},(_,i)=>'Synthetic Title '+i),group='Synthetic Movies',{db,r}=await seed(t,playlist(names,group)),e=(await call(r,'query',{type:'movies',limit:250})).items[175];await call(r,'setSelection',{type:'movies',groupId:e.groupId,sequence:e.sequence,level:'entry'});const h=harness({db});t.after(()=>h.close());await h.settle();h.el('settings-btn').click();
 const order=[175,...names.map((_,i)=>i).filter(i=>i!==175)],text='#EXTM3U\n'+order.map(i=>'#EXTINF:-1 group-title="'+group+'",'+names[i]+'\nhttps://streamx-test.invalid/series/'+i+'.mp4').join('\n');h.respond(async()=>({ok:true,text:async()=>text}));h.start(url);await h.settle();await new Promise(r=>setTimeout(r,140));await h.settle();assert.equal((await call(h.repo,'getSelection')).entry.stableId,e.stableId);h.advance(1300);h.el('close-settings').click();assert.equal(h.document.activeElement.streamxRecord.stableId,e.stableId);assert.equal(h.native.calls.length,0);
});
test('1.3.1 sync from Settings remaps a shifted episode window and preserves its series hierarchy',async t=>{
 const names=Array.from({length:134},(_,i)=>'Synthetic S02E'+String(i+1).padStart(3,'0')),{db,r}=await seed(t,playlist(names)),e=(await call(r,'query',{type:'series',limit:250})).items[120];await call(r,'setSelection',{type:'series',groupId:e.groupId,sequence:e.sequence,level:'episode',season:2});const h=harness({db});t.after(()=>h.close());await h.settle();h.el('settings-btn').click();h.respond(async()=>({ok:true,text:async()=>playlist(names)+'\n#EXTINF:-1 group-title="Synthetic Series",Synthetic S02E001 Special\nhttps://streamx-test.invalid/series/new.mp4'}));h.start(url);await h.settle();await new Promise(r=>setTimeout(r,140));await h.settle();assert.equal((await call(h.repo,'getSelection')).entry.stableId,e.stableId);h.advance(1300);h.el('close-settings').click();assert.equal(h.document.activeElement.streamxRecord.stableId,e.stableId);assert.equal(h.context.__testAPI.seriesView.depth(),2);assert.equal(h.native.calls.length,0);
});
test('1.3.1 a stale library episode during delayed sync refresh cannot play or overwrite the remapped preference',async t=>{
 const {db,r}=await seed(t,playlist(['Old Show S01E01'])),e=(await call(r,'query',{type:'series'})).items[0];await call(r,'setSelection',{type:'series',groupId:e.groupId,sequence:e.sequence,level:'episode',season:1});const h=harness({db});t.after(()=>h.close());await h.settle();const stale=h.items()[0];h.el('settings-btn').click();const get=h.repo.getSelection;let release;h.repo.getSelection=cb=>{release=()=>get(cb);};
 h.respond(async()=>({ok:true,text:async()=>playlist(['Other Show S01E01'])}));h.start(url);await until(()=>release);h.advance(1300);h.el('close-settings').click();
 assert(stale.disabled);assert.equal(h.items().length,0);assert(h.el('list-state').classList.contains('list-pending'));
 const lookups=h.calls.methods.getById,writes=h.calls.methods.setSelection;h.advance(1300);h.nativeClick(stale);await new Promise(r=>setTimeout(r,140));
 assert.equal(h.native.calls.length,0);assert.equal(h.calls.methods.getById,lookups);assert.equal(h.calls.methods.setSelection,writes);assert.equal((await call({get},'get')).entry,null);assert(h.context.__testAPI.cache().reads.peak<=2);release();await h.settle();assert.equal(h.native.calls.length,0);
});
for(const level of ['series','season'])test('1.3.1 '+level+' identity survives removal of its old first-episode anchor',async t=>{
 const {db,r}=await seed(t,playlist(['Synthetic S01E01','Synthetic S02E01'])),e=(await call(r,'query',{type:'series'})).items[0];await call(r,'setSelection',{type:'series',groupId:e.groupId,sequence:e.sequence,level,season:2});await call(r,'sync',{sourceUrl:url,text:'#EXTM3U\n#EXTINF:-1 group-title="Synthetic Series",Synthetic S02E01\nhttps://streamx-test.invalid/series/1.mp4'});const saved=await call(r,'getSelection');assert(saved.seriesDigest);assert.equal(saved.entry,null);assert.equal(saved.level,level);const h=harness({db});t.after(()=>h.close());await h.settle();assert.equal(h.state.view,'series');assert.equal(h.context.__testAPI.seriesView.depth(),level==='series'?0:1);assert.equal(h.document.activeElement.streamxRecord.name,level==='series'?'Synthetic':'Staffel 2');assert.equal(h.native.calls.length,0);
});
