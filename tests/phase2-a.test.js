'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../js/catalog-repository'),Metrics=require('../js/performance-metrics'),Data=require('../js/list-data');
const {model}=require('./helpers/idb-model'),{harness,until,tick}=require('./helpers/app-model');
const generate=require('../scripts/generate-synthetic-playlist').makePlaylist;
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,v)=>e?reject(e):resolve(v)));
async function seed(n,text){const db=model(),repo=R.create({indexedDB:db,keyRange:db.keyRange});await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/synthetic-source',text:text||generate(n)});repo.close();return {db};}
async function app(t,n=200,text){const h=harness({...await seed(n,text),waitMs:90000});t.after(()=>h.close());await h.settle();return h;}
const single=n=>Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" group-title="Synthetic Group",Fictional '+i+'\nhttps://streamx-test.invalid/stream-'+i).join('\n');

test('P2A: horizontal Flex layout, physical edges and single permanent full-viewport player',()=>{
 const css=fs.readFileSync('styles.css','utf8'),html=fs.readFileSync('index.html','utf8');
 assert(!/\b(?:gap|grid-gap|inset|place-items|grid-template-columns)\s*:/.test(css));assert(!/display\s*:\s*grid/.test(css));
 assert(/\.main-nav\s*\{\s*display:flex;\s*flex-direction:row/.test(css));assert(/\.tv-layout\s*\{\s*display:flex/.test(css));assert(css.includes('min-height:0'));assert(!css.includes('min-height:720'));
 assert.equal((html.match(/<object\b/g)||[]).length,1);assert(html.includes('id="player-panel" class="player-panel hidden"'));const nav=html.indexOf('id="main-nav"'),library=html.indexOf('<main class="library">');assert(nav>=0&&library>nav);assert(html.includes('id="search-clear"'));assert(html.includes('id="search-scope-live"'));assert.equal((html.match(/class="nav-btn/g)||[]).length,5);
});
test('P2A: numeric-only bounded metrics ignore unknown phases/fields and report clock reversal',()=>{
 let clock=30;const m=Metrics.create({now:()=>clock});assert.equal(m.begin('https://streamx-test.invalid/private'),null);
 const h=m.begin('dom.update');clock=20;m.end(h,'arbitrary-private-value',{records:5,url:'synthetic-secret'});assert.equal(m.snapshot().events[0].ms,null);
 for(let i=0;i<1000;i++){clock++;const h=m.begin('dom.update');m.end(h,'ok',{nodes:6});}
 const s=m.snapshot();assert.equal(s.events.length,256);assert.equal(s.pending,0);assert.equal(s.totals['dom.update'].runs,1001);assert(!JSON.stringify(s).includes('synthetic-secret'));assert(!JSON.stringify(s).includes('private'));
});
test('P2A: faulty metrics observer cannot change repository requests, import or commit',async()=>{
 const result=[];for(const metrics of [undefined,{begin(){throw Error('SYNTHETIC');},end(){throw Error('SYNTHETIC');}}]){
  const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange,metrics}),committed=await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:generate(20)});
  assert.equal(committed.catalog.count,20);result.push({...db.metrics});
  const active=await call(r,'getActive');assert.equal(active.catalog.count,20);r.close();
 }assert.equal(result[0].requests,result[1].requests);assert.equal(result[0].commits,result[1].commits);
});
test('P2A: readWindow exclusive next/prev traversal has no duplicates, including noncontiguous group sequences',async()=>{
 const {db}=await seed(300),r=R.create({indexedDB:db,keyRange:db.keyRange});const groups=await call(r,'getGroups',{type:'live'}),g=groups.items[0];
 const all=await call(r,'query',{type:'live',groupId:g.id});const a=await call(r,'readWindow',{kind:'entries',type:'live',groupId:g.id,direction:'next',anchorSequence:null,limit:3});
 assert.deepEqual(a.items.map(v=>v.sequence),all.items.slice(0,3).map(v=>v.sequence));
 const b=await call(r,'readWindow',{kind:'entries',type:'live',groupId:g.id,direction:'prev',anchorSequence:a.items[2].sequence,limit:2});assert.deepEqual(b.items.map(v=>v.sequence),a.items.slice(0,2).map(v=>v.sequence));
 const empty=await call(r,'readWindow',{kind:'entries',type:'live',groupId:g.id,direction:'prev',anchorSequence:a.items[0].sequence});assert.equal(empty.items.length,0);assert(empty.done);r.close();
});
test('P2A: readWindow forbids implicit total list; explicit nonempty global search and stale generation are checked',async()=>{
 const {db}=await seed(200),r=R.create({indexedDB:db,keyRange:db.keyRange});await assert.rejects(call(r,'readWindow',{kind:'entries',type:'live',direction:'next'}),{code:'REPO_QUERY_INVALID'});
 const p=await call(r,'readWindow',{kind:'entries',type:'live',direction:'next',globalSearch:true,search:'Fictional',limit:7,scanLimit:11});assert(p.items.length<=7);assert(p.scanned<=11);
 const g=(await call(r,'getGroups',{type:'live'})).items[0];await assert.rejects(call(r,'readWindow',{kind:'entries',type:'live',groupId:g.id,direction:'next',catalogId:'unrelated-generation'}),{code:'REPO_STALE_PAGE'});r.close();
});
test('P2A: group windows support reverse order and actual neighbor stays in its group',async()=>{
 const {db}=await seed(500),r=R.create({indexedDB:db,keyRange:db.keyRange}),g=(await call(r,'getGroups',{type:'live'})).items;
 const rev=await call(r,'readWindow',{kind:'groups',type:'live',direction:'prev',anchorSequence:g[5].firstSequence,limit:5});assert.deepEqual(rev.items.map(v=>v.id),g.slice(0,5).map(v=>v.id));
 const entries=(await call(r,'query',{type:'live',groupId:g[0].id})).items;const next=await call(r,'getAdjacent',{type:'live',groupId:g[0].id,stableId:entries[0].stableId,direction:'next'});assert.equal(next.item.stableId,entries[1].stableId);
 await assert.rejects(call(r,'getAdjacent',{type:'live',groupId:g[1].id,stableId:entries[0].stableId,direction:'next'}),{code:'REPO_ANCHOR_INVALID'});r.close();
});
test('P2A: normal startup is real-group only; explicit search reaches other groups without aggregate group',async t=>{
 const text='#EXTINF:-1 group-title="First",Fictional One\nhttps://streamx-test.invalid/one\n#EXTINF:-1 group-title="Second",Fictional Target\nhttps://streamx-test.invalid/two';
 const h=await app(t,2,text);assert.equal(h.items().length,1);assert(h.groups().every(g=>g.textContent!=='Alle'));assert.equal(h.requests.length,0);
 h.search('Target');await h.settle();assert.equal(h.items().length,1);assert.equal(h.items()[0].streamxRecord.name,'Fictional Target');
 h.groups()[0].click();await h.settle();assert.equal(h.items().length,1);assert.equal(h.items()[0].streamxRecord.name,'Fictional Target');assert.equal(h.state.category,'First');
});
test('P2A: bounded search snapshots are reused when returning to a searched area',async t=>{
 const text='#EXTINF:-1 group-title="First",Fictional Live Target\nhttps://streamx-test.invalid/live\n#EXTINF:-1 group-title="Cinema Movies",Fictional Movie Target\nhttps://streamx-test.invalid/movie.mp4';
 const h=await app(t,2,text);h.search('Target');await h.settle();assert.equal(h.items()[0].streamxRecord.name,'Fictional Live Target');const prepared=h.calls.methods.query||0,cache=h.context.__testAPI.searchCache();
 assert(cache.views.movies.pages.some(page=>page.first));h.context.__testAPI.setView('movies');await h.settle();assert.equal(h.items()[0].streamxRecord.name,'Fictional Movie Target');assert.equal(h.calls.methods.query||0,prepared);
 h.context.__testAPI.setView('live');await h.settle();assert.equal(h.items()[0].streamxRecord.name,'Fictional Live Target');assert.equal(h.calls.methods.query||0,prepared);
});
test('P2A: coalesced rapid group changes never paint a stale group or issue one read per repeat',async t=>{
 const h=await app(t,300),original=h.repo.query,pending=[];h.repo.query=(o,cb)=>original(o,(e,p)=>pending.push(()=>cb(e,p)));
 const targets=h.groups();targets[1].click();await until(()=>pending.length===1);for(let i=0;i<100;i++)targets[2+i%3].click();const wanted=h.state.groupId;
 pending[0]();await until(()=>pending.length===2);pending[1]();await h.settle();assert(h.items().every(b=>b.streamxRecord.groupId===wanted));assert.equal(pending.length,2);assert.equal(h.requests.length,0);
});
test('P2A: focus moves do not activate video; explicit OK opens full viewport and Back preserves playback',async t=>{
 const h=await app(t,200,single(200));h.el('search-focus').focus();h.context.__testAPI.lists.items.resize();h.context.__testAPI.lists.groups.resize();assert.equal(h.document.activeElement,h.el('search-focus'));
 h.items()[0].focus();for(let i=0;i<8;i++)h.key(40,{repeat:true});const focused=h.document.activeElement.streamxKey;h.context.__testAPI.lists.items.resize();h.context.__testAPI.lists.groups.resize();assert.equal(h.document.activeElement.streamxKey,focused);assert.equal(h.state.selected,null);assert.equal(h.el('video').playCalls,0);
 h.key(13);assert(!h.el('player-panel').classList.contains('hidden'));const before=h.el('video').src;h.up();h.key(10009);assert(h.el('player-panel').classList.contains('hidden'));assert.equal(h.el('video').src,before);assert.equal(h.el('video').pauseCalls,0);
});
test('P2A: 1000 arrow moves across data windows and back preserve identity, nodes and bounded cache',async t=>{
 const h=await app(t,1500,single(1500));h.items()[0].focus();const first=h.document.activeElement.streamxKey,pool=h.el('items').children.filter(n=>n.tagName==='BUTTON');
 for(let i=1;i<=1000;i++){h.key(40,{repeat:true});if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,i);assert(h.items().length<=40);}
 for(let i=999;i>=0;i--){h.key(38,{repeat:true});if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,i);}
 assert.equal(h.document.activeElement.streamxKey,first);assert(pool.every(n=>h.el('items').children.includes(n)));assert.equal(h.el('video').playCalls,0);assert(h.context.__testAPI.cache().entries<=300);assert(h.context.__testAPI.cache().groups<=150);
});
test('P2A: metrics separately expose opening, full validation, queries, DOM and readiness without content',async t=>{
 const h=await app(t,200);await h.awaitStartupAudit();const s=h.context.StreamXMetrics.session.snapshot();for(const p of ['app.initialization','db.open','catalog.validation','groups.query','senders.query','dom.create','dom.update','layout.probe','render.ready','list.ready'])assert(s.totals[p],p);
 assert.equal(s.totals['catalog.validation'].counts.records,200);assert(!/https?:|Fictional|Synthetic Group|stableId|playlistUrl/.test(JSON.stringify(s)));assert(s.events.length<=256);assert.equal(h.requests.length,0);
});
test('P2A: session adapter searches a whole media type without an aggregate UI group and seeks backwards',()=>{
 const entries=Array.from({length:300},(_,i)=>({name:'Fictional '+i,group:i%2?'Odd':'Even'})),s=Data.session(entries);
 const global=s.query(null,'Fictional 299',null,'next',100);assert.equal(global.items[0].sequence,299);
 const back=s.query('Even','',100,'prev',3);assert.deepEqual(back.items.map(v=>v.sequence),[94,96,98]);
});
for(const size of [2000,10000,50000,75000,100000,200000])test('P2A scale '+size+': unchanged stored catalog, bounded group/window/DOM access',async t=>{
 const start=performance.now(),data=await seed(size),importMs=performance.now()-start;
 const before=data.db.metrics.requests,opened=performance.now(),h=harness({...data,waitMs:120000});t.after(()=>h.close());await h.settle();const hostStartupMs=performance.now()-opened;await h.awaitStartupAudit();
 assert.equal(h.state.catalog.count,size);assert.equal(h.state.entries.length,0);assert.equal(h.requests.length,0);assert(h.state.groupId);assert(h.items().length<=40);assert(h.groups().length<=24);assert(h.context.__testAPI.view().rows.length<=100);
 assert(h.context.__testAPI.cache().entries<=300);assert(h.context.__testAPI.cache().groups<=150);
 const metrics=h.context.StreamXMetrics.session.snapshot();assert.equal(metrics.totals['catalog.validation'].counts.records,size);
 console.log('P2A_SCALE '+JSON.stringify({entries:size,importMs:+importMs.toFixed(3),hostStartupMs:+hostStartupMs.toFixed(3),senderNodes:h.items().length,groupNodes:h.groups().length,cachedEntries:h.context.__testAPI.cache().entries,modelRequests:data.db.metrics.requests-before,validationMs:metrics.totals['catalog.validation'].ms,heapMiB:+(process.memoryUsage().heapUsed/1048576).toFixed(3)}));
});
test('P2A: large single-group catalog still reads only bounded pages after validation',async t=>{
 const h=await app(t,50000,single(50000));const seen=h.db.metrics.cursorVisits;h.items()[0].focus();for(let i=0;i<90;i++)h.key(40,{repeat:true});assert.equal(h.db.metrics.cursorVisits,seen);assert(h.items().length<=40);assert.equal(h.state.selected,null);
});
test('P2A: candidate window is read-only and expires after publication',async()=>{
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});let view;
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:single(300),prepare(candidate,done){view=candidate;candidate.getGroups({type:'live'},(e,g)=>{if(e){done(e);return;}candidate.readWindow({kind:'entries',type:'live',groupId:g.items[0].id,direction:'next',limit:4},(bad,p)=>{if(!bad)assert.equal(p.items.length,4);done(bad);});});}});
 await assert.rejects(call(view,'readWindow',{kind:'groups',type:'live',direction:'next'}),{code:'REPO_PREVIEW_CLOSED'});r.close();
});
test('P2A: cached data guard detects changed generation, bounds LRU and counts cache reads as zero',async()=>{
 const {db}=await seed(1000,single(1000)),r=R.create({indexedDB:db,keyRange:db.keyRange}),source=Data.create(r),meta=await call(r,'getMetadata'),g=(await call(r,'getGroups',{type:'live'})).items[0];
 const o={catalogId:meta.catalogId,type:'live',groupId:g.id,limit:100};await call(source,'query',o);const cached=await call(source,'query',o);assert.equal(cached.scanned,0);assert(cached.cacheHit);
 for(let i=0;i<8;i++)await call(source,'query',{...o,afterSequence:i*100});assert(source.stats().entries<=300);
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/new',text:single(10)});await assert.rejects(call(source,'query',{...o,afterSequence:700}),{code:'REPO_STALE_PAGE'});r.close();
});
test('P2A: 120 real groups are reachable by held arrows without confirming or changing current group',async t=>{
 const text=single(120).replace(/group-title="Synthetic Group"/g,(()=>{let i=0;return()=> 'group-title="Fictional Group '+i+++'"';})());const h=await app(t,120,text),selected=h.state.groupId;
 h.groups()[0].focus();for(let i=1;i<120;i++){h.key(40,{repeat:true});if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.name,'Fictional Group '+i);assert(h.groups().length<=24);}
 assert.equal(h.state.groupId,selected);assert.equal(h.el('video').playCalls,0);
});
test('P2A: session media windows traverse beyond 32 pages and back without aggregate or video activation',async t=>{
 const data={get_live_categories:[{category_id:1,category_name:'Fictional Group'}],get_live_streams:Array.from({length:3500},(_,i)=>({stream_id:i+1,name:'Fictional '+i,category_id:1}))};
 const h=harness({fetch:async value=>({ok:true,json:async()=>data[new URL(value).searchParams.get('action')]||{user_info:{auth:1}}})});t.after(()=>h.close());await h.settle();
 h.el('xtream-host').value='https://streamx-test.invalid';h.el('xtream-user').value='synthetic';h.el('xtream-pass').value='synthetic';h.el('load-xtream').click();await h.settle();h.items()[0].focus();
 for(let i=1;i<=3400;i++){h.key(40,{repeat:true});assert.equal(h.document.activeElement.streamxRecord.sequence,i);assert(h.items().length<=40);}
 for(let i=3399;i>=0;i--){h.key(38,{repeat:true});assert.equal(h.document.activeElement.streamxRecord.sequence,i);}
 assert.equal(h.el('video').playCalls,0);assert(h.groups().every(g=>g.textContent!=='Alle'));
});
test('P2A: Back closes episode fullscreen before leaving the episode list',async t=>{
 const h=await app(t);h.state.local=false;h.state.catalog=null;h.state.view='series';h.state.episodeList=[{id:'fiction',name:'Fictional Episode',group:'Season One',type:'episode',url:'https://streamx-test.invalid/episode'}];h.context.__testAPI.render();
 h.items()[0].click();const source=h.el('video').src;h.key(10009);assert(h.el('player-panel').classList.contains('hidden'));assert.equal(h.state.episodeList.length,1);assert.equal(h.el('video').src,source);assert.equal(h.el('video').paused,true);assert.equal(h.native.calls.filter(x=>x==='prepareAsync').length,1);
 h.key(10009);assert.equal(h.state.episodeList,null);
});
