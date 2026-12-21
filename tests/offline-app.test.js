'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Repository=require('../js/catalog-repository');
const {model}=require('./helpers/idb-model');
const {harness,until,tick}=require('./helpers/app-model');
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

test('existing empty DB is not a bootstrap, even with a legacy seed and missing attempt',async t=>{
 const db=model(),r=Repository.create({indexedDB:db,keyRange:db.keyRange});await call(r,'init');r.close();
 const h=await app(t,{db,saved:url('seed')});assert.equal(h.requests.length,0);assert.equal(h.state.catalog,null);assert(!h.el('settings').classList.contains('hidden'));
});
test('bootstrap marker commits before fetch; failed bootstrap never retries on restart',async t=>{
 let h;const db=model(),store=new Map([['streamx_playlist_url',url('seed')]]);
 h=await app(t,{db,store,fetch:async()=>{assert.equal(db.inspect(NAME,'appState').find(v=>v.key==='bootstrap').attempted,true);throw Error('synthetic-sensitive-error');}});
 assert.equal(h.requests.length,1);assert.equal(h.state.catalog,null);assert.equal(pair(h),undefined);h.close();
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
 h.start(url('manual-recovery'));await h.settle();assert.equal(h.state.catalog.count,10);assert.equal(h.requests.length,1);
});
test('previous-pair recovery restores its own URL on startup without fetch',async t=>{
 const data=await seed();const r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange});const current=await call(r,'sync',{sourceUrl:url('new'),text:makePlaylist(10)});r.close();
 data.db.corrupt(NAME,'catalogMeta',['catalog',current.catalog.catalogId],()=>undefined);
 const h=await app(t,data);assert.equal(h.state.catalog.catalogId,data.result.catalog.catalogId);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));assert.equal(h.requests.length,0);
});
test('manual URL switch changes canonical URL and mirror only after native publication',async t=>{
 const h=await app(t,await seed());const old=pair(h);let resolve;
 h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('candidate'));await until(()=>!!resolve);assert.deepEqual(pair(h),old);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));
 resolve(response(makePlaylist(300)));await h.settle();assert.equal(h.state.activeUrl,url('candidate'));assert.equal(pair(h).url,url('candidate'));assert.equal(h.store.get('streamx_playlist_url'),url('candidate'));assert.equal(h.state.catalog.count,300);
});
for(const [name,fetcher]of [['network',async()=>{throw Error('synthetic-sensitive-error');}],['HTTP',async()=>({ok:false})],['empty',async()=>response('')],['malformed',async()=>response('#EXTINF:-1,Missing URL\n')]])test('manual '+name+' failure retains the old catalog, URL, focus and playback',async t=>{
 const h=await app(t,await seed(4,small()));h.items()[0].click();h.el('video').currentTime=45;const prior=pair(h),video=videoSnapshot(h),selected=h.state.selected;
 h.el('search-focus').focus();h.respond(fetcher);h.start(url('rejected'));await h.settle();
 assert.deepEqual(pair(h),prior);assert.deepEqual(videoSnapshot(h),video);assert.equal(h.state.selected,selected);assert.equal(h.state.activeUrl,url('old'));assert.equal(h.document.activeElement,h.el('search-focus'));
 assert(!h.el('sync-status').textContent.includes('synthetic-sensitive-error'));assert(h.el('sync-status').textContent.includes('bisherige'));
});
test('QuotaExceededError in a later batch keeps active data and does not erase it for space',async t=>{
 const h=await app(t,await seed());const prior=pair(h);let writes=0;
 h.db.onRequest=r=>r.store==='catalogEntries'&&r.method==='add'&&++writes===300?'QuotaExceededError':null;
 h.respond(async()=>response(makePlaylist(1000)));h.start(url('quota'));await h.settle();h.db.onRequest=null;
 assert.deepEqual(pair(h),prior);assert.equal(h.state.activeUrl,url('old'));assert(h.el('sync-status').textContent.includes('Speicher'));
 assert.equal(h.db.inspect(NAME,'catalogEntries').filter(v=>v.catalogId===prior.catalogId).length,200);
});
for(const phase of ['downloading','parsing','staging','validating','preparing','publishing'])test('cancel at '+phase+' prevents activation and allows deliberate retry',async t=>{
 const h=await app(t,await seed());const prior=pair(h);let cancelled=false;
 decorateProgress(h,p=>{if(p.phase===phase){cancelled=true;h.context.__testAPI.cancel();}});
 h.respond(async()=>response(makePlaylist(1000)));h.start(url('cancelled'));await h.settle();
 assert(cancelled);assert.deepEqual(pair(h),prior);assert.equal(h.state.activeUrl,url('old'));assert(h.el('sync-status').textContent.includes('abgebrochen'));
});
test('double OK and native clicks after the focus moves cannot start another sync or abort it',async t=>{
 const h=await app(t,await seed());let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));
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
test('navigation, search, focus and natural playback survive a successful sync, using latest user intent',async t=>{
 const h=await app(t,await seed(4,small()));const oldCatalog=h.state.catalog.catalogId;h.items()[0].click();h.el('video').currentTime=87;const video=videoSnapshot(h),selected=h.state.selected.stableId;let resolve;
 h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('new'));await until(()=>!!resolve);
 h.key(10009);h.context.__testAPI.setView('movies');await until(()=>h.items()[0]&&h.items()[0].streamxKey.includes('movies'));h.groups()[0].click();h.search('Fictional');
 await tick();const group=h.state.groupId;resolve(response(small()));
 await until(()=>h.calls.completed.sync===1&&h.state.catalog.catalogId!==oldCatalog&&h.calls.pending===0&&h.document.activeElement===h.el('search-focus'));
 assert.equal(h.state.view,'movies');assert.equal(h.state.groupId,group);assert.equal(h.el('search').value,'Fictional');assert.equal(h.document.activeElement,h.el('search-focus'));assert.equal(h.state.selected.stableId,selected);assert.deepEqual(videoSnapshot(h),video);
});
test('removed playing channel/group keeps its independent playback descriptor and uses a valid navigation fallback',async t=>{
 const h=await app(t,await seed(4,small()));h.groups()[1].click();await h.settle();h.items()[0].click();h.items()[0].focus();const old=h.state.selected,video=videoSnapshot(h);
 h.respond(async()=>response(small(['Other Live','Cinema Movies'])));h.start(url('replacement'));await h.settle();
 assert.equal(h.state.selected,old);assert.deepEqual(videoSnapshot(h),video);assert.equal(h.state.category,'Other Live');assert.equal(h.items().length,1);assert.equal(h.document.activeElement,h.items()[0]);
});
test('group preference selected during pending sync survives publication and restart',async t=>{
 const data=await seed(4,small());const h=await app(t,data);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('new'));await until(()=>!!resolve);
 h.groups()[1].click();await tick();const id=h.state.groupId;resolve(response(small()));await h.settle();h.close();
 const next=await app(t,data);assert.equal(next.state.groupId,id);assert.equal(next.requests.length,0);
});
test('failed post-commit mirror update is a warning; next startup repairs from the committed pair',async t=>{
 const data=await seed();const h=await app(t,data);h.mirror.failWrite=true;h.start(url('new'));await h.settle();
 assert.equal(pair(h).url,url('new'));assert.equal(h.state.activeUrl,url('new'));assert.equal(h.store.get('streamx_playlist_url'),url('old'));assert(h.el('sync-status').textContent.includes('gespeichert'));
 h.close();const next=await app(t,data);assert.equal(next.requests.length,0);assert.equal(next.state.activeUrl,url('new'));assert.equal(next.store.get('streamx_playlist_url'),url('new'));
});
test('view preparation failure occurs before publication and preserves the old DOM and canonical pair',async t=>{
 const h=await app(t,await seed());const prior=pair(h),node=h.items()[0];const original=h.repo.sync;
 h.repo.sync=(input,cb)=>original({...input,prepare(view,done){done(Error('synthetic-sensitive-error'));}},cb);
 h.start(url('new'));await h.settle();assert.deepEqual(pair(h),prior);assert.equal(h.items()[0],node);assert.equal(h.state.activeUrl,url('old'));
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
 const h=await app(t,await seed(4,small()));const browser=h.context.StreamXCatalogBrowser,load=browser.load;let changed=false;
 browser.load=function(source,request,done){return load(source,request,function(e,v){if(source!==h.repo&&!changed){changed=true;h.context.__testAPI.setView('movies');}done(e,v);});};
 h.respond(async()=>response(small()));h.start(url('raced'));await h.settle();assert(changed);assert.equal(h.state.view,'movies');assert(h.items()[0].streamxKey.includes('movies'));assert.equal(h.state.activeUrl,url('raced'));
});
test('navigation during the final commit is reconciled after commit without restoring an old view',async t=>{
 const h=await app(t,await seed(4,small()));let changed=false;
 h.db.beforeCommit=tx=>{if(!changed&&[...(tx.changes.get('appState')||new Map()).values()].some(v=>v&&v.key==='active')){changed=true;h.context.__testAPI.setView('series');}};
 h.respond(async()=>response(small()));h.start(url('final-race'));await h.settle();assert(changed);assert.equal(h.state.view,'series');assert(h.items()[0].streamxKey.includes('series'));
});
test('a new deliberate OK can cancel; its trailing native click cannot restart after focus returns',async t=>{
 const h=await app(t,await seed());let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.el('settings-btn').click();h.el('load-playlist').focus();h.el('playlist-url').value=url('one');h.key(13);await until(()=>!!resolve);h.up();h.key(13);h.up();await h.settle();
 assert.equal(h.document.activeElement,h.el('load-playlist'));h.nativeClick(h.document.activeElement);await tick();assert.equal(h.requests.length,1);assert.equal(h.state.activeUrl,url('old'));resolve(response(makePlaylist(10)));await h.settle();assert.equal(h.state.activeUrl,url('old'));
});
test('Back dismisses settings during sync without cancelling or pausing playback',async t=>{
 const h=await app(t,await seed());h.items()[0].click();const video=videoSnapshot(h);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.el('settings-btn').click();h.start(url('pending'));await until(()=>!!resolve);h.key(10009);
 assert(h.el('settings').classList.contains('hidden'));assert(h.context.__testAPI.busy());assert.deepEqual(videoSnapshot(h),video);assert(!h.el('sync-cancel').disabled);h.el('sync-cancel').click();await h.settle();resolve(response(makePlaylist(10)));
});
test('DOM construction failure in candidate preparation cannot publish or replace visible data',async t=>{
 const h=await app(t,await seed());const prior=pair(h),node=h.items()[0],create=h.document.createElement;
 h.document.createElement=tag=>{if(tag==='button')throw Error('synthetic-sensitive-error');return create(tag);};
 h.start(url('dom-failed'));await h.settle();h.document.createElement=create;assert.deepEqual(pair(h),prior);assert.equal(h.items()[0],node);assert.equal(h.state.activeUrl,url('old'));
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
 const h=await app(t,{...await seed(),repoOptions:{downloadTimeoutMs:20}});let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url('slow'));await h.settle();assert.equal(h.state.activeUrl,url('old'));assert(!h.el('load-playlist').disabled);
 resolve(response(makePlaylist(1000)));await h.settle();assert.equal(h.state.activeUrl,url('old'));assert.equal(h.state.catalog.count,200);
});
test('editing Backspace stays native and Enter finishes editing without sync',async t=>{
 const h=await app(t,await seed());h.el('settings-btn').click();h.el('playlist-url-focus').click();assert.equal(h.key(8).defaultPrevented,false);
 assert.equal(h.key(13).defaultPrevented,true);h.up();assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.equal(h.requests.length,0);
 assert(!h.el('settings').classList.contains('hidden'));
});
test('no startup downloader, full catalog builder or direct URL write remains in the M3U app path',()=>{
 const source=fs.readFileSync('app.js','utf8');assert(!/loadPlaylist\(true\)|parsePlaylistCatalog|StreamXCatalog\.createBuilder|localStorage\.setItem\('streamx_playlist_url'/.test(source));
 const bootstrap=source.indexOf('if(claimed)loadPlaylist()');assert(bootstrap>=0);assert(!/setInterval|ReadableStream|AbortController|Worker\(/.test(source));
});
for(const n of [2000,10000,50000,100000])test('offline app scale '+n+' uses summaries, real groups and bounded repository pages',async t=>{
 const h=harness({...await seed(n),waitMs:45000,beforeStart(c){c.StreamXCatalog.createBuilder=()=>{throw Error('FULL_MATERIALIZATION');};}});t.after(()=>h.close());await h.settleForeground();
 assert.equal(h.requests.length,0);assert.equal(h.state.catalog.count,n);assert.equal(h.state.entries.length,0);assert(h.items().length<=100);assert(h.context.__testAPI.view().groups.length<=50);
 assert.equal(h.calls.methods.startup,1);assert.equal(h.calls.methods.query,1);assert(h.db.metrics.maxWriteRecords<=250);
});
