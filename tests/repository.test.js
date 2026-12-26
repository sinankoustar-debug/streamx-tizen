'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Repository=require('../js/catalog-repository');
const Catalog=require('../js/catalog');
const {model}=require('./helpers/idb-model');
const makePlaylist=require('../scripts/generate-synthetic-playlist').makePlaylist;
const NAME=Repository.DATABASE_NAME;
const url=n=>'https://streamx-test.invalid/playlist-'+n;
function call(repo,name,...args){return new Promise((resolve,reject)=>repo[name](...args,(e,v)=>e?reject(e):resolve(v)));}
function harness(extra={}){
 const db=model(),values=new Map(),writes=[];
 const mirror={fail:false,getItem:k=>values.get(k)||null,setItem(k,v){if(mirror.fail)throw new Error('synthetic-sensitive-error');writes.push([k,v]);values.set(k,v);}};
 const options={indexedDB:db,keyRange:db.keyRange,mirror,...extra};
 const repo=Repository.create(options);
 return {db,repo,mirror,values,writes,another:()=>Repository.create(options),rows:s=>db.inspect(NAME,s),sync:(n=10,source=url(1),more={})=>call(repo,'sync',{sourceUrl:source,text:makePlaylist(n),...more})};
}
function published(tx){return [...(tx.changes.get('appState')||new Map()).values()].some(v=>v&&v.key==='active');}
function metaWrite(tx,status){return [...(tx.changes.get('catalogMeta')||new Map()).values()].some(v=>v&&v.kind==='catalog'&&v.status===status);}
async function assertPair(h,id,source){const active=await call(h.repo,'getActive');assert.equal(active.catalog.catalogId,id);const config=await call(h.repo,'getConfiguration',{});assert.equal(config.activeUrl,source);assert.equal(h.values.get('streamx_playlist_url'),source);}

test('streaming encoder matches A builder without retaining a full catalog',()=>{
 const raw={name:'Fictional Channel',group:'Synthetic',id:'s',logo:'',url:url('stream'),type:'live'};
 const b=Catalog.createBuilder({catalogId:'g'});const fromBuilder=b.add(raw);
 assert.deepEqual(Catalog.encodeRecord(raw,'g',0,0),fromBuilder);
 assert(Catalog.validateStored(Catalog.encodeRecord(raw,'g',10,3),'g',10).valid);
});
test('browser module loads without opening DB, touching localStorage, fetching or DOM',()=>{
 const c=vm.createContext({});c.window=c;
 for(const name of ['catalog','m3u-parser','idb-store','catalog-repository'])vm.runInContext(fs.readFileSync('js/'+name+'.js','utf8'),c);
 assert.equal(typeof c.StreamXRepository.create,'function');assert.equal(c.StreamXRepository.DATABASE_NAME,'streamx-catalog-v1');
});
test('initialization creates isolated schema but no catalog or network request',async()=>{
 const h=harness();const info=await call(h.repo,'init');assert.equal(info.fresh,true);assert.equal(info.schemaVersion,1);
 assert.equal(await call(h.repo,'getActive'),null);assert.equal(h.rows('catalogEntries').length,0);assert.equal(h.writes.length,0);
 assert.notEqual(NAME,'tizen4-idb-probe-baseline-v1');assert.notEqual(NAME,'tizen4-idb-probe-unlimitedstorage-v1');
});
test('failed open and missing IndexedDB are fixed safe errors',async()=>{
 const h=harness();h.db.openFault='UnknownError';await assert.rejects(call(h.repo,'init'),{code:'REPO_OPEN_FAILED'});
 const r=Repository.create({keyRange:h.db.keyRange});await assert.rejects(call(r,'init'),{code:'REPO_IDB_UNAVAILABLE'});
});
test('onblocked fails safely and a late success closes its unused connection',async()=>{
 const h=harness();await call(h.repo,'init');h.db.blocked=true;
 await assert.rejects(call(h.another(),'init'),{code:'REPO_OPEN_BLOCKED'});
 h.db.resumeOpen();await new Promise(setImmediate);assert.equal(h.db.connections(NAME),1);
});
test('blocked or timed-out opens do not accumulate retries; late success is closed',async()=>{
 const h=harness({timeoutMs:10});await call(h.repo,'init');const second=h.another();h.db.hang=true;
 await assert.rejects(call(second,'init'),{code:'REPO_OPEN_TIMEOUT'});
 await assert.rejects(call(second,'init'),{code:'REPO_OPEN_PENDING'});
 h.db.resumeOpen();await new Promise(setImmediate);assert.equal(h.db.connections(NAME),1);
 assert.equal((await call(second,'init')).fresh,false);
});
test('higher DB versions are not downgraded or deleted',async()=>{
 const h=harness();await h.sync();h.repo.close();h.db.setVersion(NAME,2);
 await assert.rejects(call(h.another(),'init'),{code:'REPO_VERSION_UNSUPPORTED'});assert.equal(h.rows('catalogEntries').length,10);
});
test('bootstrap marker claims only once on an actually new open',async()=>{
 const h=harness();await call(h.repo,'init');assert.equal(await call(h.repo,'claimBootstrap'),true);assert.equal(await call(h.repo,'claimBootstrap'),false);
 const second=h.another();assert.equal((await call(second,'init')).fresh,false);assert.equal(await call(second,'claimBootstrap'),false);
});
test('bootstrap claim cannot start another import while a manual lease exists',async()=>{
 const h=harness();let supply;const pending=call(h.repo,'sync',{sourceUrl:url('manual'),load(done){supply=done;}});
 while(!supply)await new Promise(setImmediate);assert.equal(await call(h.repo,'claimBootstrap'),false);
 supply(null,makePlaylist(10));await pending;
});
test('existing empty DB is not fresh, even after same-instance close/reopen',async()=>{
 const h=harness();await call(h.repo,'init');h.repo.close();assert.equal((await call(h.repo,'init')).fresh,false);assert.equal(await call(h.repo,'claimBootstrap'),false);
});
test('legacy URL overrides injected seed, but neither becomes active before commit',async()=>{
 const h=harness();h.values.set('streamx_playlist_url',url('legacy'));
 const config=await call(h.repo,'getConfiguration',{seedUrl:url('seed')});
 assert.equal(config.source,'legacy');assert.equal(config.seedUrl,url('legacy'));assert.equal(config.activeUrl,null);assert.equal(h.writes.length,0);
 await h.sync(10,url('new'));const active=await call(h.repo,'getConfiguration',{seedUrl:url('other')});assert.equal(active.source,'catalog');assert.equal(active.activeUrl,url('new'));
});
test('versioned prototype is not backward compatible with the legacy source mirror',async()=>{
 const h=harness(),settings=require('./helpers/playlist-settings-prototype').create({
  read:()=>h.mirror.getItem('streamx_playlist_url'),write:value=>h.mirror.setItem('streamx_playlist_url',value)
 });
 h.values.set('streamx_playlist_url',url('legacy'));assert.deepEqual(settings.read(),{error:'INVALID_RECORD'});
 assert.deepEqual(settings.committed(url('new')),{ok:true});
 const config=await call(h.repo,'getConfiguration',{});
 assert.equal(config.source,'legacy');assert.equal(config.seedUrl,h.values.get('streamx_playlist_url'));
 assert.notEqual(config.seedUrl,url('new'));assert.equal(config.activeUrl,null);
});
test('complete staged data and URL publish together, mirror runs only after commit',async()=>{
 const h=harness();let nativeCommit=false;
 h.db.afterCommit=tx=>{if(published(tx))nativeCommit=true;};
 const oldSet=h.mirror.setItem;h.mirror.setItem=(k,v)=>{assert(nativeCommit);oldSet(k,v);};
 const result=await h.sync(30);assert.equal(result.catalog.count,30);assert.equal(result.warning,null);
 const s=h.rows('appState').find(v=>v.key==='active'),m=h.rows('catalogMeta').find(v=>v.kind==='catalog');
 assert.equal(s.catalogId,m.catalogId);assert.equal(s.activePlaylistUrl,m.committedPlaylistUrl);assert.equal(m.status,'complete');
 assert(h.db.metrics.maxWriteRecords<=250);
});
test('staging never contains candidate source URL or appears through active reads',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));let whileStaged=false;
 await h.sync(1000,url('candidate'),{onProgress(p){if(p.phase==='staging'){
  whileStaged=true;
  const stages=h.rows('catalogMeta').filter(v=>v.status==='staging');assert(stages.length);
  assert(!JSON.stringify(stages).includes(url('candidate')));
  assert.equal(h.rows('appState').find(v=>v.key==='active').catalogId,old.catalog.catalogId);
 }}});assert(whileStaged);
});
test('no full-record A builder is used by repository imports',async()=>{
 const h=harness(),original=Catalog.createBuilder;Catalog.createBuilder=()=>{throw new Error('FULL_COPY_FORBIDDEN');};
 try{await h.sync(2000);}finally{Catalog.createBuilder=original;}
 assert(h.db.metrics.maxWriteRecords<=250);
});
test('cached metadata/config reads do not cursor-scan entries again',async()=>{
 const h=harness();await h.sync(1000);const before=h.db.metrics.cursorVisits;
 const meta=await call(h.repo,'getMetadata');assert.equal(meta.count,1000);assert(!('committedPlaylistUrl' in meta));
 await call(h.repo,'getConfiguration',{});assert.equal(h.db.metrics.cursorVisits,before);
 const groups=await call(h.repo,'getGroups',{type:'live'});assert.equal(h.db.metrics.cursorVisits-before,groups.items.length);
});
test('identical duplicates get transactional occurrence IDs across batch boundaries',async()=>{
 const h=harness();const line='#EXTINF:-1 tvg-id="s" group-title="Synthetic",Fictional\nhttps://streamx-test.invalid/stream\n';
 await call(h.repo,'sync',{sourceUrl:url(1),text:'#EXTM3U\n'+line.repeat(600)});
 const result=await call(h.repo,'query',{type:'live',limit:250});assert.deepEqual(result.items.map(v=>v.duplicateIndex),Array.from({length:250},(_,i)=>i));
 assert.equal(h.rows('catalogEntries').length,600);
 assert.equal((await call(h.repo,'getActive')).catalog.count,600);
});
for(const [at,name]of [[1,'QuotaExceededError'],[300,'QuotaExceededError'],[600,'AbortError']])test('write failure at record '+at+' preserves old catalog/URL',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));let count=0;
 h.db.onRequest=r=>r.store==='catalogEntries'&&r.method==='add'&&++count===at?name:null;
 await assert.rejects(h.sync(600,url('new')),{code:name==='QuotaExceededError'?'REPO_QUOTA':'REPO_STORAGE_FAILED'});
 h.db.onRequest=null;await assertPair(h,old.catalog.catalogId,url('old'));
});
test('final publish abort rolls back both metadata and URL/pointer',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));
 h.db.beforeCommit=tx=>published(tx)?'AbortError':null;
 await assert.rejects(h.sync(20,url('new')),{code:'REPO_TRANSACTION_ABORTED'});
 h.db.beforeCommit=null;await assertPair(h,old.catalog.catalogId,url('old'));
 assert.equal(h.rows('catalogMeta').filter(v=>v.status==='complete').length,1);
});
test('seal transaction failure cannot activate complete entry batches',async()=>{
 const h=harness();const old=await h.sync();
 h.db.beforeCommit=tx=>metaWrite(tx,'validating')?'QuotaExceededError':null;
 await assert.rejects(h.sync(500,url('new')),{code:'REPO_QUOTA'});
 h.db.beforeCommit=null;await assertPair(h,old.catalog.catalogId,url(1));
});

test('publication rechecks the active revision after validation',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));let changed=false;
 await assert.rejects(h.sync(20,url('candidate'),{onProgress(p){if(p.phase==='publishing'){
  changed=true;h.db.corrupt(NAME,'appState','active',v=>({...v,revision:v.revision+1}));
 }}}),{code:'REPO_ACTIVE_CHANGED'});
 assert(changed);await assertPair(h,old.catalog.catalogId,url('old'));
});

test('publication rejects changed candidate metadata after its validation proof',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));
 await assert.rejects(h.sync(20,url('candidate'),{onProgress(p){if(p.phase==='publishing'){
  const stage=h.rows('catalogMeta').find(v=>v.status==='validating');
  h.db.corrupt(NAME,'catalogMeta',stage.key,v=>({...v,revision:v.revision+1}));
 }}}),{code:'REPO_STAGE_CHANGED'});
 await assertPair(h,old.catalog.catalogId,url('old'));
});

test('repository pages remain available from the active generation during staged writes',async()=>{
 const h=harness();const old=await h.sync(100,url('old'));const groups=await call(h.repo,'getGroups',{type:'live'});let reading;
 await h.sync(2000,url('candidate'),{onProgress(p){if(p.phase==='staging'&&!reading){
  reading=call(h.repo,'query',{type:'live',groupId:groups.items[0].id,limit:10,catalogId:old.catalog.catalogId});
 }}});
 const page=await reading;assert.equal(page.catalogId,old.catalog.catalogId);assert(page.items.length>0);
});
test('raw metadata request QuotaExceededError is preserved before tx.error is set',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));
 h.db.onRequest=r=>r.store==='catalogMeta'&&r.method==='put'&&r.value&&r.value.status==='validating'?'QuotaExceededError':null;
 await assert.rejects(h.sync(20,url('new')),{code:'REPO_QUOTA'});
 h.db.onRequest=null;await assertPair(h,old.catalog.catalogId,url('old'));
});
test('cancel after native publication but before complete callback cannot undo committed pair',async()=>{
 const h=harness();await h.sync(10,url('old'));let job;
 h.db.afterCommit=tx=>{if(published(tx))job.cancel();};
 const result=await new Promise((resolve,reject)=>{job=h.repo.sync({sourceUrl:url('new'),text:makePlaylist(20)},(e,v)=>e?reject(e):resolve(v));});
 h.db.afterCommit=null;assert.equal(result.catalog.count,20);await assertPair(h,result.catalog.catalogId,url('new'));
});
test('post-commit mirror failure is warning and repair loads canonical URL',async()=>{
 const h=harness();await h.sync(10,url('old'));h.mirror.fail=true;
 const result=await h.sync(20,url('new'));assert.equal(result.warning,'REPO_MIRROR_WRITE_FAILED');assert.equal(h.values.get('streamx_playlist_url'),url('old'));
 h.mirror.fail=false;const config=await call(h.repo,'getConfiguration',{});assert.equal(config.activeUrl,url('new'));assert.equal(h.values.get('streamx_playlist_url'),url('new'));
});
test('reset and restart prefer committed reset source over stale or unreadable mirror',async()=>{
 const h=harness();await h.sync(10,url('old'));h.mirror.fail=true;
 assert.equal((await h.sync(20,url('new'))).warning,'REPO_MIRROR_WRITE_FAILED');
 await call(h.repo,'resetCatalog');h.repo.close();
 const next=h.another();try{
  assert.equal((await call(next,'getConfiguration',{})).seedUrl,url('new'));
  h.mirror.getItem=()=>{throw new Error('synthetic-sensitive-error');};
  const config=await call(next,'getConfiguration',{});
  assert.equal(config.seedUrl,url('new'));assert.equal(config.source,'reset');assert.equal(config.warning,'REPO_MIRROR_READ_FAILED');
  assert.equal(await call(next,'claimBootstrap'),false);assert.equal(await call(next,'getActive'),null);
 }finally{next.close();}
});
test('failed changed source followed by reset and restart retains last committed source',async()=>{
 const h=harness();await h.sync(10,url('old'));
 h.db.beforeCommit=tx=>published(tx)?'AbortError':null;
 await assert.rejects(h.sync(20,url('new')),{code:'REPO_TRANSACTION_ABORTED'});h.db.beforeCommit=null;
 await call(h.repo,'resetCatalog');h.repo.close();const next=h.another();
 try{const config=await call(next,'getConfiguration',{});
  assert.equal(config.source,'reset');assert.equal(config.seedUrl,url('old'));
  assert.equal(h.values.get('streamx_playlist_url'),url('old'));assert.equal(await call(next,'claimBootstrap'),false);
 }finally{next.close();}
});
for(const phase of ['downloading','staging','validating','publishing'])test('cancellation at '+phase+' prevents publication and ignores late callbacks',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));let job,callbackCount=0;
 await assert.rejects(new Promise((resolve,reject)=>{job=h.repo.sync({sourceUrl:url('new'),text:makePlaylist(1000),onProgress(p){if(p.phase===phase)job.cancel();}},(e,v)=>{callbackCount++;e?reject(e):resolve(v);});}),{code:'REPO_CANCELLED'});
 await new Promise(setImmediate);assert.equal(callbackCount,1);await assertPair(h,old.catalog.catalogId,url('old'));
});
test('duplicate requests in same repository and a second connection are rejected',async()=>{
 const h=harness();let supply;const first=call(h.repo,'sync',{sourceUrl:url('first'),load(done){supply=done;}});
 while(!supply)await new Promise(setImmediate);
 await assert.rejects(h.sync(10,url('second')),{code:'REPO_SYNC_BUSY'});
 await assert.rejects(call(h.another(),'sync',{sourceUrl:url('third'),text:makePlaylist(10)}),{code:'REPO_SYNC_BUSY'});
 supply(null,makePlaylist(10));const result=await first;await assertPair(h,result.catalog.catalogId,url('first'));
});
test('download timeout releases lock and a late response is ignored',async()=>{
 const h=harness({downloadTimeoutMs:15});let supply;
 await assert.rejects(call(h.repo,'sync',{sourceUrl:url('slow'),load(done){supply=done;}}),{code:'REPO_DOWNLOAD_TIMEOUT'});
 const latest=await h.sync(10,url('latest'));supply(null,makePlaylist(1000));await new Promise(setImmediate);await assertPair(h,latest.catalog.catalogId,url('latest'));
});
test('versionchange closes connection, cancels work and retains old pair',async()=>{
 let clock=1000;const h=harness({now:()=>clock});const old=await h.sync(10,url('old'));let supply;
 const pending=call(h.repo,'sync',{sourceUrl:url('slow'),load(done){supply=done;}});
 while(!supply)await new Promise(setImmediate);h.db.versionchange(NAME);
 await assert.rejects(pending,{code:'REPO_VERSION_CHANGED'});clock+=200000;
 const reopened=h.another();const active=await call(reopened,'getActive');assert.equal(active.catalog.catalogId,old.catalog.catalogId);
});
test('lease takeover fences a prior owner and its eventual callback',async()=>{
 let clock=1000;const h=harness({now:()=>clock});await h.sync(10,url('old'));let supply;
 const prior=call(h.repo,'sync',{sourceUrl:url('stale'),load(done){supply=done;}});
 while(!supply)await new Promise(setImmediate);clock+=200000;
 const other=h.another();const current=await call(other,'sync',{sourceUrl:url('current'),text:makePlaylist(20)});
 supply(null,makePlaylist(100));await assert.rejects(prior,{code:'REPO_LEASE_LOST'});
 assert.equal((await call(other,'getConfiguration',{})).activeUrl,url('current'));assert.equal(current.catalog.count,20);
});
test('persisted corruption refuses activation; old catalog remains intact',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));
 h.db.afterCommit=tx=>{if(metaWrite(tx,'validating')){
  const stage=h.rows('catalogMeta').find(v=>v.status==='validating');h.db.corrupt(NAME,'catalogEntries',[stage.catalogId,0],v=>({...v,name:'Corrupted'}));
 }};
 await assert.rejects(h.sync(100,url('new')),{code:'CATALOG_DERIVED_FIELDS_INVALID'});
 h.db.afterCommit=null;await assertPair(h,old.catalog.catalogId,url('old'));
});
test('missing staged row/count mismatch cannot activate',async()=>{
 const h=harness();await h.sync();h.db.afterCommit=tx=>{if(metaWrite(tx,'validating')){
  const stage=h.rows('catalogMeta').find(v=>v.status==='validating');h.db.corrupt(NAME,'catalogEntries',[stage.catalogId,0],()=>undefined);
 }};
 await assert.rejects(h.sync(100,url('new')),{code:'CATALOG_SEQUENCE_INVALID'});
});
test('group metadata corruption is detected before activation',async()=>{
 const h=harness();await h.sync();h.db.afterCommit=tx=>{if(metaWrite(tx,'validating')){
  const stage=h.rows('catalogMeta').find(v=>v.status==='validating');const g=h.rows('catalogMeta').find(v=>v.kind==='group'&&v.catalogId===stage.catalogId);
  h.db.corrupt(NAME,'catalogMeta',g.key,v=>({...v,count:v.count+1}));
 }};await assert.rejects(h.sync(100,url('new')),{code:'REPO_GROUPS_INVALID'});
});
test('missing current metadata recovers previous catalog with its own URL atomically',async()=>{
 const h=harness();const old=await h.sync(10,url('old'));const latest=await h.sync(20,url('new'));
 h.db.corrupt(NAME,'catalogMeta',['catalog',latest.catalog.catalogId],()=>undefined);
 const reopened=h.another();const recovered=await call(reopened,'getActive');assert(recovered.recovered);assert.equal(recovered.catalog.catalogId,old.catalog.catalogId);
 assert.equal((await call(reopened,'getConfiguration',{})).activeUrl,url('old'));assert.equal(h.values.get('streamx_playlist_url'),url('old'));
});

for(const name of ['UnknownError','AbortError','QuotaExceededError'])for(const action of ['getActive','sync'])test('transient '+name+' during '+action+' cannot roll back a healthy active pointer',async()=>{
 const h=harness();await h.sync(10,url('previous'));const latest=await h.sync(20,url('current'));let injected=false;
 h.db.onRequest=r=>{if(!injected&&r.store==='catalogEntries'&&r.method==='openCursor'){injected=true;return name;}};
 await assert.rejects(action==='sync'?h.sync(30,url('candidate')):call(h.repo,'getActive'),{code:name==='QuotaExceededError'?'REPO_QUOTA':'REPO_STORAGE_FAILED'});
 h.db.onRequest=null;assert(injected);await assertPair(h,latest.catalog.catalogId,url('current'));
});
test('incompatible record format never triggers downgrade or fallback publication',async()=>{
 const h=harness();const latest=await h.sync();h.db.corrupt(NAME,'catalogMeta',['catalog',latest.catalog.catalogId],v=>({...v,formatVersion:2}));
 await assert.rejects(call(h.repo,'getActive'),{code:'REPO_FORMAT_UNSUPPORTED'});
 await assert.rejects(h.sync(20,url('other')),{code:'REPO_FORMAT_UNSUPPORTED'});assert.equal(h.rows('catalogEntries').length,10);
});
test('live-group preference survives sync, falls back if removed and cannot overwrite active pair',async()=>{
 const h=harness();await h.sync(200);const groups=await call(h.repo,'getGroups',{type:'live'});const chosen=groups.items[1].id;
 await call(h.repo,'setLiveGroup',chosen);assert.equal(await call(h.repo,'getLiveGroup'),chosen);
 await h.sync(300,url('two'));assert.equal(await call(h.repo,'getLiveGroup'),chosen);
 await h.sync(10,url('three'));assert.notEqual(await call(h.repo,'getLiveGroup'),chosen);
 await assert.rejects(call(h.repo,'setLiveGroup','Alle'),{code:'REPO_GROUP_INVALID'});assert.equal((await call(h.repo,'getConfiguration',{})).activeUrl,url('three'));
});
test('preference changes during staging are not overwritten by publication',async()=>{
 const h=harness();await h.sync(200);const groups=await call(h.repo,'getGroups',{type:'live'});let update;
 await h.sync(300,url('new'),{onProgress(p){if(p.phase==='staging'&&!update)update=call(h.repo,'setLiveGroup',groups.items[1].id);}});
 await update;assert.equal(await call(h.repo,'getLiveGroup'),groups.items[1].id);
});
test('movies-only catalog provides an empty live page and no synthetic All group',async()=>{
 const h=harness();await call(h.repo,'sync',{sourceUrl:url('movies'),text:'#EXTINF:-1 group-title="Synthetic Movies",Imaginary Film\nhttps://streamx-test.invalid/film\n'});
 assert.equal(await call(h.repo,'getLiveGroup'),null);assert.equal((await call(h.repo,'getGroups',{type:'live'})).items.length,0);assert.equal((await call(h.repo,'query',{type:'live'})).done,true);
});
test('invalid inputs, ranges and failed loader/progress callbacks expose only fixed errors',async()=>{
 const h=harness();await assert.rejects(h.sync(10,' '),{code:'REPO_INPUT_INVALID'});await h.sync();
 for(const options of [{type:'wrong'},{type:'live',limit:0},{type:'live',afterSequence:9007199254740991},{type:'live',search:2},{type:'live',scanLimit:1001}])await assert.rejects(call(h.repo,'query',options),{code:'REPO_QUERY_INVALID'});
 await assert.rejects(call(h.repo,'sync',{sourceUrl:url('bad'),load(done){done(new Error('synthetic-sensitive-error'));}}),{code:'REPO_DOWNLOAD_FAILED'});
 await assert.rejects(h.sync(10,url('bad'),{onProgress(){throw new Error('synthetic-sensitive-error');}}),{code:'REPO_STORAGE_FAILED'});
});
test('paging is indexed, search is resumable and old page tokens cannot expose staging',async()=>{
 const h=harness();const initial=await h.sync(2000);const groups=await call(h.repo,'getGroups',{type:'live'});const groupId=groups.items[0].id;
 let after=-1,found=[];while(true){const p=await call(h.repo,'query',{type:'live',groupId,search:'1',limit:3,scanLimit:7,afterSequence:after});assert(p.items.length<=3);assert(p.scanned<=7);found.push(...p.items);after=p.afterSequence;if(p.done)break;}
 assert(found.length>0);assert(found.every(v=>v.groupId===groupId));
 assert.equal((await call(h.repo,'query',{type:'movies',groupId})).items.length,0);
 await h.sync(10,url('new'));await assert.rejects(call(h.repo,'query',{type:'live',catalogId:initial.catalog.catalogId}),{code:'REPO_STALE_PAGE'});
});

test('bounded cursor lookahead detects exact final pages without repeated index counts',async()=>{
 const h=harness();await h.sync(20);let counts=0;h.db.onRequest=r=>{if(r.method==='count')counts++;};
 const first=await call(h.repo,'query',{type:'live',limit:7,scanLimit:7});assert.equal(first.items.length,7);assert.equal(first.done,false);
 const last=await call(h.repo,'query',{type:'live',limit:7,scanLimit:7,afterSequence:first.afterSequence});assert.equal(last.items.length,7);assert.equal(last.done,true);
 const empty=await call(h.repo,'query',{type:'live',afterSequence:last.afterSequence});assert.equal(empty.items.length,0);assert.equal(empty.done,true);
 const search=await call(h.repo,'query',{type:'live',search:'NoSyntheticMatch',scanLimit:3});assert.equal(search.scanned,3);assert.equal(search.done,false);
 assert.equal(counts,0);
});
test('cleanup retains active and previous complete generations, removes older and stale data in bounded transactions',async()=>{
 const h=harness();const first=await h.sync(300,url('one'));const second=await h.sync(300,url('two'));const third=await h.sync(300,url('three'));
 await call(h.repo,'cleanup');const remaining=h.rows('catalogMeta').filter(v=>v.kind==='catalog').map(v=>v.catalogId);
 assert(!remaining.includes(first.catalog.catalogId));assert(remaining.includes(second.catalog.catalogId));assert(remaining.includes(third.catalog.catalogId));assert(h.db.metrics.maxWriteRecords<=250);
});
test('cleanup failure is safe and stale generation can be retried later',async()=>{
 const h=harness();const current=await h.sync(10,url('old'));let job;
 await assert.rejects(new Promise((resolve,reject)=>{job=h.repo.sync({sourceUrl:url('new'),text:makePlaylist(600),onProgress(p){if(p.phase==='staging'){h.db.onRequest=r=>r.store==='catalogEntries'&&r.method==='delete'?'QuotaExceededError':null;job.cancel();}}},(e,v)=>e?reject(e):resolve(v));}),{code:'REPO_CANCELLED'});
 h.db.onRequest=r=>r.store==='catalogEntries'&&r.method==='delete'?'QuotaExceededError':null;
 await assert.rejects(call(h.repo,'cleanup'),{code:'REPO_QUOTA'});h.db.onRequest=null;
 await assertPair(h,current.catalog.catalogId,url('old'));await call(h.repo,'cleanup');assert.equal(h.rows('catalogEntries').length,10);
});
for(const n of [2000,10000,50000,100000])test('repository scale: '+n,async()=>{
 const h=harness();const result=await h.sync(n);assert.equal(result.catalog.count,n);assert(h.db.metrics.maxWriteRecords<=250);
 const c=await call(h.repo,'getActive');assert.deepEqual(c.catalog.counts,{live:n*.7,movies:n*.2,series:n*.1});
 const groups=await call(h.repo,'getGroups',{type:'live'});assert.equal(groups.items.length,40);
 const page=await call(h.repo,'query',{type:'live',groupId:groups.items[0].id,limit:10});assert.equal(page.items.length,10);assert.equal(page.scanned,10);
 assert(h.db.storageBytes(NAME)>0);
});
