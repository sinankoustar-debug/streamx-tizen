'use strict';
// Issue #30: progressive Series title pages. Host models only; no TV evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const Series=require('../js/series-browser'),Repo=require('../js/catalog-repository');
const {model}=require('./helpers/idb-model'),{harness,until}=require('./helpers/app-model');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const call=(o,name,...args)=>new Promise((resolve,reject)=>o[name](...args,(e,p)=>e?reject(e):resolve(p)));
const ID='synthetic-generation';
function rec(name,i,groupId='g'){return {name,sequence:i,catalogId:ID,groupId,group:'Group '+groupId,type:'series',stableId:'synthetic-'+i,url:'https://streamx-test.invalid/series/'+i};}
// titles round-robin: every title appears early, its episodes span the catalog.
function interleaved(titles,episodes,prefix='Fiction'){const out=[];for(let e=0;e<episodes;e++)for(let t=0;t<titles;t++)out.push(rec(prefix+' '+t+' S0'+(e%2+1)+'E'+String(e+1).padStart(2,'0'),out.length));return out;}
// Independent oracle of the completed first-occurrence title list.
function oracle(records,{groupId=null,search=''}={}){const seen=new Set(),titles=new Set(),out=[];search=search.trim().toLowerCase();
 for(const e of records){const info=Series.episode(e),key=info?e.groupId+'|'+info.key:'direct:'+e.sequence;if(seen.has(key))continue;seen.add(key);
  const name=info?info.title:e.name,title=name.toLowerCase();
  if(search){if(!title.includes(search)||titles.has(e.groupId+'|'+title))continue;titles.add(e.groupId+'|'+title);}else if(groupId&&e.groupId!==groupId)continue;out.push(name);}
 return out;}
// Manually stepped repository: each step answers one pending index read.
function manual(records){const pending=[];let queries=0,answered=0;
 const source={query(o,cb){queries++;pending.push({o,cb});},getEntries(o,cb){setImmediate(()=>cb(null,{items:o.sequences.map(s=>records[s])}));}};
 return {source,pending,queries:()=>queries,answered:()=>answered,
  async step(n=1,override){for(let k=0;k<n;k++){await until(()=>pending.length,5000);answered++;const {o,cb}=pending.shift(),first=o.afterSequence+1,last=Math.min(records.length,first+o.limit);
   cb(...(override?override(o):[null,{catalogId:o.catalogId,items:records.slice(first,last),afterSequence:last-1,done:last===records.length}]));await tick();}},
  async drain(view){for(;;){await tick();if(pending.length)await this.step();else if(!view.stats().building)return;}}};}
function auto(records){let queries=0;return {queries:()=>queries,source:{query(o,cb){queries++;const first=o.afterSequence+1,last=Math.min(records.length,first+o.limit);setImmediate(()=>cb(null,{catalogId:o.catalogId,items:records.slice(first,last),afterSequence:last-1,done:last===records.length}));},
 getEntries(o,cb){setImmediate(()=>cb(null,{items:o.sequences.map(s=>records[s])}));}}};}
function settleState(promise){let state={done:false};promise.then(v=>{state={done:true,value:v};},e=>{state={done:true,error:e};});return ()=>state;}
const request=(extra={})=>({catalogId:ID,type:'series',groupId:'g',search:'',afterSequence:-1,...extra});
async function traverse(view,base){const pages=[];let p=await call(view,'query',base);pages.push(p);while(!p.done){p=await call(view,'query',{...base,afterSequence:p.afterSequence});pages.push(p);}return pages;}

test('first title page is published from the running scan, provisional, and the completed stream equals the full index',async t=>{
 const records=interleaved(300,10),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request()));await m.step(1);await until(()=>first().done,5000);
 const p=first().value;assert.equal(p.items.length,100);assert(p.provisional&&!p.done);assert(view.stats().building&&view.stats().provisional);assert.equal(m.answered(),1,'published after one 250-record read');
 const rest=traverse(view,{...request(),afterSequence:p.afterSequence});await m.drain(view);const pages=[p,...await rest];
 assert.deepEqual(pages.flatMap(x=>x.items.map(e=>e.name)),oracle(records,{groupId:'g'}));
 assert(pages.slice(0,-1).every(x=>!x.done&&x.items.length>0));assert(pages.at(-1).done&&!pages.at(-1).provisional);assert.equal(m.queries(),Math.ceil(records.length/250));
 const again=await traverse(view,request());assert.deepEqual(again.flatMap(x=>x.items.map(e=>e.stableId)),pages.flatMap(x=>x.items.map(e=>e.stableId)),'stable identities after completion');
});

for(const titles of [0,1,49,50,51,100,101])test('boundary '+titles+' titles: every title once in order, no false end, symmetric reverse paging',async t=>{
 const records=[...interleaved(titles,3),...Array.from({length:600},(_,i)=>rec('Other '+i+' S01E01',0,'h'))].map((e,i)=>({...e,sequence:i,stableId:'synthetic-'+i}));
 const a=auto(records),view=Series.create({source:a.source});t.after(()=>view.reset());
 const pages=await traverse(view,request());const names=pages.flatMap(p=>p.items.map(e=>e.name));
 assert.deepEqual(names,oracle(records,{groupId:'g'}));assert.equal(names.length,titles);
 for(const p of pages.slice(0,-1)){assert(p.items.length>0,'only a completed page may be empty');assert(!p.done);}
 const last=pages.at(-1);assert(last.done&&!last.provisional);
 if(pages.length>1){const back=await call(view,'readWindow',{...request(),direction:'prev',anchorSequence:last.previousAnchor});assert.deepEqual(back.items.map(e=>e.stableId),pages.at(-2).items.slice(-back.items.length).map(e=>e.stableId));}
});

test('sparse search never reports empty or end before the scan completes; late single match is found',async t=>{
 const records=[...interleaved(40,25),rec('Needle S01E01',0)].map((e,i)=>({...e,sequence:i,stableId:'synthetic-'+i})),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const hit=settleState(call(view,'query',request({groupId:null,search:'NEEDLE'})));await m.step(Math.ceil(records.length/250)-1);assert.equal(hit().done,false,'no false empty while scanning');
 await m.step(1);await until(()=>hit().done,5000);assert.deepEqual(hit().value.items.map(e=>e.name),['Needle']);assert(hit().value.done&&!hit().value.provisional);
 const miss=await call(view,'query',request({groupId:null,search:'absent'}));assert.equal(miss.items.length,0);assert(miss.done);assert.equal(view.stats().building,false);
});

test('an early sparse match is published after bounded patience; the continuation waits for completion before ending',async t=>{
 const records=[rec('Needle S01E01',0),...interleaved(30,60)].map((e,i)=>({...e,sequence:i,stableId:'synthetic-'+i})),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request({search:'needle'})));await m.step(3);assert.equal(first().done,false);await m.step(1);await until(()=>first().done,5000);
 const p=first().value;assert.deepEqual(p.items.map(e=>e.name),['Needle']);assert(p.provisional&&!p.done);
 const next=settleState(call(view,'query',request({search:'needle',afterSequence:p.afterSequence})));await m.step(1);assert.equal(next().done,false,'no false end');
 await m.drain(view);await until(()=>next().done,5000);assert.equal(next().value.items.length,0);assert(next().value.done);
});

test('opening a provisional title waits for the full hierarchy, including late interleaved seasons and episodes',async t=>{
 const records=interleaved(120,30),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request()));await m.step(1);await until(()=>first().done,5000);view.detach();view.open(first().value.items[3]);
 const seasons=settleState(call(view,'query',request()));await m.step(3);assert.equal(seasons().done,false,'hierarchy is not opened from a partial scan');
 await m.drain(view);await until(()=>seasons().done,5000);assert.deepEqual(seasons().value.items.map(e=>e.name),['Staffel 1','Staffel 2']);
 view.open(seasons().value.items[1]);const episodes=await call(view,'query',request());assert.equal(episodes.items.length,15);
 assert.deepEqual(episodes.items.map(e=>e.name),records.filter(e=>e.name.startsWith('Fiction 3 S02')).map(e=>e.name));
});

test('detach supersedes waiting answers without restarting the shared scan; reset discards late replies',async t=>{
 const records=interleaved(10,100),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const old=settleState(call(view,'query',request({afterSequence:20})));await m.step(1);view.detach();await until(()=>old().done,5000);assert.equal(old().error.code,'REPO_STALE_PAGE');
 assert(view.stats().building);const fresh=settleState(call(view,'query',request()));await m.drain(view);await until(()=>fresh().done,5000);assert.equal(fresh().value.items.length,10);
 assert.equal(m.queries(),Math.ceil(records.length/250),'detach must not restart the scan');
 view.reset();const m2=manual(records),second=Series.create({source:m2.source});t.after(()=>second.reset());
 const pending=settleState(call(second,'query',request()));await until(()=>m2.pending.length);second.reset();await until(()=>pending().done,5000);assert.equal(pending().error.code,'REPO_STALE_PAGE');
 await m2.step(1);assert.equal(second.stats().records,0,'late reply after reset is ignored');
});

test('superseded and out-of-generation replies cannot publish; read errors after publication surface and retry continues correctly',async t=>{
 const records=interleaved(300,4),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const a=settleState(call(view,'query',request({search:'fiction 1'})));const b=settleState(call(view,'query',request()));await m.step(1);
 await until(()=>a().done&&b().done,5000);assert.equal(a().error.code,'REPO_STALE_PAGE');assert.equal(b().value.items.length,100);
 const next=settleState(call(view,'query',request({afterSequence:249})));
 await m.step(1,()=>[{code:'REPO_READ_FAILED'}]);await until(()=>next().done,5000);assert.equal(next().error.code,'REPO_READ_FAILED');
 const retry=traverse(view,request({afterSequence:b().value.afterSequence}));await m.drain(view);
 assert.deepEqual([...b().value.items,...(await retry).flatMap(p=>p.items)].map(e=>e.name),oracle(records,{groupId:'g'}));
 const m2=manual(records),other=Series.create({source:m2.source});t.after(()=>other.reset());const stale=settleState(call(other,'query',request()));
 await m2.step(1,o=>[null,{catalogId:'other-generation',items:[],afterSequence:249,done:false}]);await until(()=>stale().done,5000);assert.equal(stale().error.code,'REPO_STALE_PAGE');
});

test('an index limit after publication invalidates title anchors and notifies the owner; a limit before publication keeps the raw fallback',async t=>{
 const records=interleaved(300,2),events=[],m=manual(records),view=Series.create({source:m.source,maxSeries:250,onIndex:k=>events.push(k)});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request()));await m.step(1);await until(()=>first().done,5000);assert(first().value.provisional);
 const next=settleState(call(view,'query',request({afterSequence:249})));await m.step(1);await until(()=>next().done,5000);
 assert.equal(next().error.code,'REPO_STALE_PAGE');assert.deepEqual(events,['replaced']);assert(view.stats().limited);
 const rawState=settleState(call(view,'query',request({limit:100})));while(!rawState().done){if(m.pending.length)await m.step(1);else await tick();}const raw=rawState().value;assert(raw&&raw.items.length&&raw.items.every(e=>e.uiEpisode&&e.url));
 const early=[],m2=manual(records),limited=Series.create({source:m2.source,maxEntries:100,onIndex:k=>early.push(k)});t.after(()=>limited.reset());
 const p=settleState(call(limited,'query',request({limit:100})));while(!p().done){if(m2.pending.length)await m2.step(1);else await tick();}assert(p().value.items.every(e=>e.uiEpisode));assert.deepEqual(early,[]);
});

test('completion notifies once after published provisional pages',async t=>{
 const records=interleaved(120,5),events=[],m=manual(records),view=Series.create({source:m.source,onIndex:k=>events.push(k)});t.after(()=>view.reset());
 call(view,'query',request());await m.step(1);await m.drain(view);assert.deepEqual(events,['complete']);
});

async function seedApp(t,names){const db=model(),repo=Repo.create({indexedDB:db,keyRange:db.keyRange});
 await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/synthetic-playlist',text:'#EXTM3U\n'+names.map((n,i)=>'#EXTINF:-1 group-title="Synthetic Series",'+n+'\nhttps://streamx-test.invalid/series/'+i+'.mp4').join('\n')});
 repo.close();const h=harness({db});t.after(()=>h.close());await h.settle();return h;}
test('DOM shows an explicit provisional state, clears it on completion, and opens a provisional title with its complete hierarchy',async t=>{
 const names=[];for(let e=1;e<=40;e++)for(let s=0;s<150;s++)names.push('Fiction '+s+' S0'+(e>20?2:1)+'E'+String(e).padStart(2,'0'));
 const h=await seedApp(t,names);h.context.__testAPI.setView('series');
 await until(()=>h.el('item-count').textContent.includes('vorläufig'),20000);assert(h.items().length>0);assert(h.context.__testAPI.seriesView.stats().building);
 const target=h.items()[2];assert.equal(target.streamxRecord.name,'Fiction 2');target.focus();h.key(13);h.up(13);
 await h.settle();assert.equal(h.el('view-title').textContent,'Staffeln');assert.deepEqual(h.items().map(b=>b.streamxRecord.name),['Staffel 1','Staffel 2']);
 h.items()[1].focus();h.key(13);h.up(13);await h.settle();assert.equal(h.items()[0].streamxRecord.name,'Fiction 2 S02E21');assert.equal(h.context.__testAPI.lists.items.stats().nodes<=40,true);
 h.key(10009);h.up(10009);await h.settle();h.key(10009);h.up(10009);await h.settle();
 assert.equal(h.el('view-title').textContent,'Serien');assert.equal(h.document.activeElement.streamxRecord.name,'Fiction 2');assert(!h.el('item-count').textContent.includes('vorläufig'));assert.equal(h.native.calls.filter(x=>x==='open').length,0);
});
