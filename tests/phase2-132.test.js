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
 await until(()=>!h.el('sync-status').textContent.includes('vollständige Prüfung'),15000);
 assert.equal(h.state.catalog.count,1101);assert(h.items().length>0);assert.equal(h.context.location.reloaded,false);
 assert.equal(h.native.calls.filter(x=>x==='stop').length,0);assert.equal(h.requests.length,0);
});
test('slow startup stays pending until the catalog check finishes',async t=>{
 const {db}=await setup(t);let release;
 const h=harness({db,beforeStart(context){const create=context.StreamXRepository.create;context.StreamXRepository.create=o=>{const r=create(o),init=r.init;r.init=cb=>init.call(r,(...args)=>{release=()=>cb(...args);});return r;};}});t.after(()=>h.close());
 await until(()=>release);assert(h.el('list-state').classList.contains('list-pending'));assert(!/Keine/.test(h.el('list-state').textContent));assert.equal(h.el('item-count').textContent,'');
 h.context.__testAPI.setView('series');assert(h.el('list-state').classList.contains('list-pending'));
 release();await h.settle();assert(h.el('list-state').classList.contains('list-empty'));h.context.__testAPI.setView('live');await h.settle();assert(h.items().length>0);assert(h.el('list-state').classList.contains('hidden'));
});
test('a recovered audit warning cannot return after a concurrent view retry',async t=>{
 const {db}=await setup(t);let attempts=0,complete;
 const h=harness({db,beforeStart(context){const create=context.StreamXRepository.create;context.StreamXRepository.create=o=>{const r=create(o);r.auditStartup=cb=>{if(++attempts===1)setTimeout(()=>cb({code:'REPO_STORAGE_FAILED'},{status:'storage-error',retryable:true}),0);else complete=()=>cb(null,{status:'complete'});};return r;};}});t.after(()=>h.close());
 await until(()=>complete&&h.el('sync-status').textContent.includes('vollständige Prüfung'),10000);
 const series=h.context.__testAPI.seriesView,groups=series.getGroups;series.getGroups=(o,cb)=>cb({code:'REPO_READ_FAILED'});t.after(()=>{series.getGroups=groups;});
 h.context.__testAPI.setView('series');await h.settleForeground();assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 complete();await h.settle();assert(!h.el('sync-status').textContent.includes('vollständige Prüfung'));assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 series.getGroups=groups;h.el('view-retry').click();await h.settle();assert(!/vollständige Prüfung|REPO_READ_FAILED/.test(h.el('sync-status').textContent));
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
test('manual reset reports its removal and verification phases',async t=>{
 const {repo}=await setup(t),phases=[];await new Promise((resolve,reject)=>repo.resetCatalog(error=>error?reject(error):resolve(),phase=>phases.push(phase)));
 assert.deepEqual(phases,['removing','verifying']);assert.equal(await call(repo,'getActive'),null);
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
 const emptyInfo=await call(next,'storageInfo');assert.deepEqual({generations:emptyInfo.generations,entries:emptyInfo.entries,groups:emptyInfo.groups,bytes:emptyInfo.bytes,status:emptyInfo.status,complete:emptyInfo.complete},{generations:0,entries:0,groups:0,bytes:0,status:'complete',complete:true});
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
test('confirmed global search prepares bounded first pages in every media area and reuses them on navigation',async t=>{
 const db=model({bulk:true}),repo=Repo.create({indexedDB:db,keyRange:db.keyRange,digest:Resume.digest,seriesInfo:Series.episode});
 const entries=[
  ['Live News','Needle Live','/live/1'],
  ['Movie List','An unrelated movie','/movie/1'],
  ['Movie Drama','Needle Movie','/movie/2'],
  ['Drama Series','Needle Show S01E01','/series/1']
 ];
 const text='#EXTM3U\n'+entries.map((row,i)=>'#EXTINF:-1 group-title="'+row[0]+'",'+row[1]+'\nhttps://streamx-test.invalid'+row[2]).join('\n');
 await call(repo,'sync',{sourceUrl:url,text});repo.close();
 const h=harness({db});t.after(()=>h.close());await h.settle();
 const before=h.calls.methods.query||0;h.search('Needle',false);await h.settle();
 assert.equal(h.calls.methods.query||0,before,'unconfirmed text must not query the catalog');
 h.el('search').streamxFinish(true);await h.settle();
 const cache=h.context.__testAPI.searchCache();assert.deepEqual(Object.keys(cache.views).sort(),['live','movies','series']);
 for(const area of ['live','movies','series']){assert.equal(cache.views[area].pages.length,1);assert(cache.views[area].pages[0].first);assert(cache.views[area].pages[0].snapshot.rows.length);}
 const preparedQueries=h.calls.methods.query||0,preparedGroups=h.calls.methods.getGroups||0;
 h.context.__testAPI.setView('movies');await h.settle();assert.equal(h.el('search').value,'Needle');
 assert.equal(h.calls.methods.query||0,preparedQueries);assert.equal(h.calls.methods.getGroups||0,preparedGroups);
 const movie=h.items()[0],target=movie.streamxRecord.groupId,active=h.state.groupId;assert.notEqual(target,active);
 movie.focus();assert.equal(h.document.activeElement,movie);assert(h.groups().some(group=>group.streamxKey===target&&group.classList.contains('search-result-group')));
 assert(h.el('search-group-highlight').textContent.includes('Movie Drama'));
 assert.equal(h.state.groupId,active,'visual group marking must not activate a group filter');
 assert.equal(h.calls.methods.query||0,preparedQueries);
 h.context.__testAPI.setView('series');await h.settle();assert(h.items()[0].streamxRecord.uiSeries);
 h.items()[0].click();await h.settle();assert.equal(h.el('view-title').textContent,'Staffeln');
 h.items()[0].click();await h.settle();assert(h.items()[0].streamxRecord.uiEpisode);
 h.el('series-back').click();await h.settle();assert.equal(h.el('view-title').textContent,'Staffeln');
 h.el('series-back').click();await h.settle();assert.equal(h.el('view-title').textContent,'Serien');
 assert.equal(h.el('search').value,'Needle');assert.equal(h.requests.length,0);
});
test('global search pauses cross-area preparation during playback and resumes after stop',async t=>{
 const {db}=await setup(t),h=harness({db,avplay:{manual:true}});t.after(()=>h.close());await h.settle();
 function hasFirstPage(type){const cache=h.context.__testAPI.searchCache(),area=cache&&cache.views[type];return !!area&&area.pages.some(page=>page.first);}
 h.items()[0].click();h.native.complete();assert.equal(h.native.state,'PLAYING');
 h.search('Needle');
 await until(()=>h.items().some(item=>item.streamxRecord.name.includes('Needle'))&&h.calls.pending===0);
 assert(hasFirstPage('live'));assert(!hasFirstPage('movies'));assert(!hasFirstPage('series'));
 h.context.__testAPI.player.stop();await h.settle();
 assert(hasFirstPage('movies'));assert(hasFirstPage('series'));
});
test('global search cache keeps one term, at most three areas, three pages per area and 900 result references',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();h.search('Example');await h.settle();
 for(let i=0;i<5;i++){assert(!h.el('page-next').disabled);h.el('page-next').click();await h.settle();}
 let cache=h.context.__testAPI.searchCache();assert(cache);assert(cache.views.live.pages.length<=3);assert(cache.views.live.pages.some(page=>page.first));
 let references=0;Object.keys(cache.views).forEach(area=>{assert(cache.views[area].pages.length<=3);cache.views[area].pages.forEach(page=>{references+=page.snapshot.rows.length;});});
 assert(Object.keys(cache.views).length<=3);assert(references<=900);
 h.search('Needle');await h.settle();cache=h.context.__testAPI.searchCache();assert(cache.key.endsWith('|needle'));assert(Object.keys(cache.views).length<=3);
});
test('confirmed search surfaces a bounded repository error instead of leaving a false loading status',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();const query=h.repo.query;
 h.repo.query=(request,callback)=>request.search?callback({code:'REPO_READ_FAILED'}):query(request,callback);
 h.search('Needle');await h.settle();assert(h.el('search-status').textContent.includes('Suche in Live TV fehlgeschlagen'));
 assert(!h.el('search-status').textContent.includes('synthetic-sensitive-error'));assert.equal(h.requests.length,0);
});
test('cancel is the default in the reset dialog and preserves the playable generation',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();
 h.pointer(h.el('settings-btn'));h.pointer(h.el('catalog-reset'));assert.equal(h.document.activeElement.id,'reset-no');
 h.key(13);h.up();assert(h.el('reset-dialog').classList.contains('hidden'));assert.equal((await call(h.repo,'getActive')).catalog.count,1101);
});
test('confirmed reset stops active AVPlay before deleting the catalog',async t=>{
 const {db}=await setup(t),h=harness({db,avplay:{manual:true}});t.after(()=>h.close());await h.settle();
 const resumeEntry={type:'movies',stableId:'synthetic-movie',name:'Fictional Movie',url:'https://streamx-test.invalid/movie'};assert(h.context.__testAPI.resumeHistory.save(resumeEntry,20000,60000));
 await call(h.repo,'setLiveGroup',h.state.groupId);h.advance(1300);
 h.items()[0].click();assert.equal(h.native.state,'IDLE');h.native.complete();assert.equal(h.native.state,'PLAYING');
 h.pointer(h.el('settings-btn'));h.pointer(h.el('catalog-reset'));h.pointer(h.el('reset-yes'));
 h.el('reset-yes').click();assert.equal(h.native.state,'NONE');await until(()=>h.context.location.reloaded);assert.equal(await call(h.repo,'getActive'),null);
 assert.equal(h.calls.methods.resetCatalog,1);assert.equal(h.calls.completed.resetCatalog,1);h.calls.assertExactlyOnce();
 const restarted=harness({db,store:h.store});t.after(()=>restarted.close());await restarted.settle();assert.equal(restarted.requests.length,0);assert.equal(restarted.state.catalog,null);
 assert.equal(restarted.el('playlist-url').value,url);assert.equal(restarted.el('playlist-url-focus').textContent,'•••••••• (hinterlegt)');assert(!restarted.el('playlist-url-focus').textContent.includes('streamx-test'),'Phase 3D: proxy text must never mirror the stored URL');
 assert(restarted.el('sync-status').textContent.includes('erfolgreich gelöscht'),'completion must remain visible after reload');
 assert.equal(restarted.context.__testAPI.resumeHistory.get(resumeEntry).position,20000);
 assert(db.inspect(Repo.DATABASE_NAME,'appState').some(record=>record.key==='preferences'));
 restarted.start(url);await restarted.settle();assert.equal(restarted.requests.length,1);assert.equal(restarted.state.activeUrl,url);
 assert(restarted.el('sync-status').textContent.includes('Synchronisiert:'));
});
test('reset refuses a concurrent sync, and an interrupted reset keeps the old catalog without false success',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();const old=await call(h.repo,'getActive');let resolve;
 h.respond(()=>new Promise(r=>{resolve=r;}));h.start(url+'-pending');await until(()=>h.requests.length===1);
 h.pointer(h.el('settings-btn'));h.pointer(h.el('catalog-reset'));h.pointer(h.el('reset-yes'));
 assert.equal(h.calls.methods.resetCatalog||0,0);assert(h.el('sync-status').textContent.includes('Synchronisierung'));
 resolve({ok:true,text:async()=>'#EXTM3U\n#EXTINF:-1 group-title="Synthetic Live",Manual retry\nhttps://streamx-test.invalid/reimport'});await h.settle();assert.notEqual((await call(h.repo,'getActive')).catalog.catalogId,old.catalog.catalogId);
 h.db.onRequest=request=>request.store==='catalogEntries'&&request.method==='clear'?'UnknownError':null;
 h.pointer(h.el('catalog-reset'));h.pointer(h.el('reset-yes'));h.el('reset-yes').click();await h.settle();h.db.onRequest=null;
 assert.equal(h.context.location.reloaded,false);assert.equal((await call(h.repo,'getActive')).catalog.catalogId,h.state.catalog.catalogId);
 assert(h.el('sync-status').textContent.includes('Kataloglöschung fehlgeschlagen'));
 assert.equal(h.calls.methods.resetCatalog,1);assert.equal(h.calls.completed.resetCatalog,1);h.calls.assertExactlyOnce();
});
test('Playlist synchronization exposes actual import phases through the settings DOM and completes once',async t=>{
 const {db}=await setup(t),h=harness({db});t.after(()=>h.close());await h.settle();
 const phases=[],messages=[],original=h.repo.sync;
 h.repo.sync=(input,callback)=>original({...input,onProgress(progress){phases.push(progress.phase);if(input.onProgress)input.onProgress(progress);messages.push(h.el('sync-status').textContent);}},callback);
 h.pointer(h.el('settings-btn'));h.pointer(h.el('playlist-url-focus'));h.el('playlist-url').value=url+'-manual';
 h.el('load-playlist').focus();h.key(13);h.up();await h.settle();
 assert.deepEqual(phases,['downloading','parsing','staging','validating','preparing','publishing']);
 assert.deepEqual(messages,['Playlist wird heruntergeladen…','Playlist wird verarbeitet…','Verarbeiten und Speichern: 10 Einträge',
  'Gespeicherte Einträge werden geprüft: 10','Neue Ansicht wird vorbereitet…','Geprüfter Katalog wird aktiviert…']);
 assert(h.el('sync-status').textContent.includes('Synchronisiert: 10 Einträge.'));
 assert.equal(h.requests.length,1);assert.equal(h.calls.completed.sync,1);h.calls.assertExactlyOnce();
});
