'use strict';
// Issue #30: progressive Series title pages. Host models only; no TV evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const Series=require('../js/series-browser'),Repo=require('../js/catalog-repository'),Browser=require('../js/catalog-browser');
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

test('obsolete catalog preparation cannot start a later Series query',()=>{
 let active=true,release,queries=0,result;
 const source={getGroups(o,cb){release=cb;},query(){queries++;}};
 Browser.load(source,{type:'series',catalogId:ID,preferFirst:true,current:()=>active},e=>{result=e;});
 active=false;release(null,{items:[{id:'g',name:'Group',firstSequence:0}]});
 assert.equal(result.code,'REPO_STALE_PAGE');assert.equal(queries,0);
});

test('guarded identity lookups do not count as group queries',()=>{
 const labels=[],source={getGroup(o,cb){cb(null,{id:'g',name:'Group',firstSequence:0});},
  getById(o,cb){cb(null,null);},getGroups(o,cb){cb(null,{items:[],done:true});},
  query(o,cb){cb(null,{catalogId:ID,items:[],afterSequence:-1,done:true});}};
 Browser.load(source,{type:'series',catalogId:ID,groupId:'g',selectedId:'x',reconcile:true,metrics:{begin(label){labels.push(label);return {};},end(){}}},e=>assert.ifError(e));
 assert.deepEqual(labels,['groups.query','groups.query','senders.query']);
});

test('search reconciliation and an empty reverse boundary retain the first matching page',async()=>{
 const group={id:'g',name:'Group',firstSequence:0},row={sequence:10,name:'Needle',groupId:'g',type:'live'};
 const source={getGroup(o,cb){cb(null,group);},getGroups(o,cb){cb(null,{items:[group],done:true});},
  getById(o,cb){cb(null,{sequence:900,groupId:'g',type:'live'});},
  query(o,cb){const items=o.afterSequence<row.sequence?[row]:[];cb(null,{catalogId:ID,items,scanned:items.length,afterSequence:items.length?row.sequence:o.afterSequence,done:true});},
  readWindow(o,cb){cb(null,{catalogId:ID,items:[],scanned:0,nextAnchor:o.anchorSequence,done:true});}};
 const base={type:'live',catalogId:ID,groupId:'g',search:'needle',searchAll:true};
 const reconciled=await call(Browser,'load',source,{...base,reconcile:true,focusId:'missing'});
 assert.deepEqual(reconciled.rows,[row]);assert.equal(reconciled.after,-1);
 const back=await call(Browser,'load',source,{...base,backward:true,before:10});
 assert.deepEqual(back.rows,[row]);assert(back.previousDone&&back.done);
});

for(const backward of [false,true])test('search accumulation rejects a changed generation during '+(backward?'reverse':'forward')+' lookahead',async()=>{
 const group={id:'g',name:'Group',firstSequence:0},rows=Array.from({length:50},(_,sequence)=>({sequence,name:'Needle'}));let reads=0;
 const source={getGroup(o,cb){cb(null,group);},getGroups(o,cb){cb(null,{items:[group],done:true});}};
 source[backward?'readWindow':'query']=function(o,cb){
  reads++;
  if(reads===1)cb(null,{catalogId:ID,items:rows,scanned:50,afterSequence:49,nextAnchor:0,done:false});
  else cb(null,{catalogId:'other-generation',items:[],scanned:0,afterSequence:49,nextAnchor:0,done:true});
 };
 await assert.rejects(call(Browser,'load',source,{type:'live',catalogId:ID,groupId:'g',search:'needle',backward,before:100}),{code:'REPO_STALE_PAGE'});
 assert.equal(reads,2);
});

test('superseding an asynchronously sorted episode page settles the old request once',async t=>{
 const records=Array.from({length:3000},(_,i)=>rec('Fiction S01E'+String(3000-i).padStart(4,'0'),i));
 const a=auto(records),timers=[],view=Series.create({source:a.source,setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{}});
 t.after(()=>view.reset());
 const first=settleState(call(view,'query',request()));
 while(!first().done){await tick();while(timers.length)timers.shift()();}
 while(view.stats().building){await tick();while(timers.length)timers.shift()();}
 view.open(first().value.items[0]);
 const seasons=await call(view,'query',request());view.open(seasons.items[0]);
 let calls=0,error;
 view.query(request(),e=>{calls++;error=e;});
 assert(timers.length,'episode sorting must yield');
 view.detach();
 while(timers.length)timers.shift()();
 assert.equal(calls,1);assert.equal(error.code,'REPO_STALE_PAGE');
});

test('superseded episode lookup reports stale instead of a late real read error',async t=>{
 const records=[rec('Alpha S01E01',0)],a=auto(records),view=Series.create({source:a.source});
 t.after(()=>view.reset());
 const titles=await call(view,'query',request());view.open(titles.items[0]);
 const seasons=await call(view,'query',request());view.open(seasons.items[0]);
 let release,result;a.source.getEntries=(o,cb)=>{release=()=>cb({code:'REPO_READ_FAILED'});};
 view.query(request(),e=>{result=e;});assert(release);view.detach();release();
 assert.equal(result.code,'REPO_STALE_PAGE');
});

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

test('an early sparse search match waits for the complete title index',async t=>{
 const records=[rec('Needle S01E01',0),...interleaved(30,60)].map((e,i)=>({...e,sequence:i,stableId:'synthetic-'+i})),m=manual(records),view=Series.create({source:m.source});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request({search:'needle'})));await m.step(4);assert.equal(first().done,false);
 await m.drain(view);await until(()=>first().done,5000);
 const p=first().value;assert.deepEqual(p.items.map(e=>e.name),['Needle']);assert(!p.provisional&&p.done);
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

for(const failure of ['read error','index limit'])test('a completed group cannot predict a later global '+failure,async t=>{
 const records=interleaved(300,2).map((e,i)=>({...e,groupId:i<250?'g':'other'}));
 const m=manual(records),events=[],view=Series.create({source:m.source,maxSeries:250,onIndex:k=>events.push(k)});
 const group=auto(records.slice(0,250)),candidate=Series.create({source:group.source});
 t.after(()=>{view.reset();candidate.reset();});
 const first=settleState(call(view,'query',request()));await m.step();await until(()=>first().done,5000);
 assert(first().value.provisional);const title=first().value.items[0];
 view.open(title);const pending=settleState(call(view,'query',request()));
 candidate.restorePath(null,'');candidate.open(title);
 const local=await call(candidate,'query',request());
 assert(local.done&&!local.provisional&&local.items[0].uiSeason);
 assert(!pending().done&&view.stats().building,'global hierarchy still waits');
 if(failure==='read error')await m.step(1,()=>[{code:'REPO_READ_FAILED'}]);else await m.step();
 await until(()=>pending().done,5000);
 assert.equal(pending().error.code,failure==='read error'?'REPO_READ_FAILED':'REPO_STALE_PAGE');
 assert.deepEqual(events,[failure==='read error'?'failed':'replaced']);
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
 await until(()=>h.el('item-count').textContent.includes('vorläufig'),20000);assert(h.items().length>0);assert(h.context.__testAPI.seriesView.stats().building);assert(!h.el('item-count').textContent.includes('6000'));
 const target=h.items()[2];assert.equal(target.streamxRecord.name,'Fiction 2');target.focus();h.key(13);h.up(13);
 await h.settle();assert.equal(h.el('view-title').textContent,'Staffeln');assert.equal(h.el('item-count').textContent,'2 Staffeln');assert.deepEqual(h.items().map(b=>b.streamxRecord.name),['Staffel 1','Staffel 2']);
 h.items()[1].focus();h.key(13);h.up(13);await h.settle();assert.equal(h.el('item-count').textContent,'20 Episoden');assert.equal(h.items()[0].streamxRecord.name,'Fiction 2 S02E21');assert.equal(h.context.__testAPI.lists.items.stats().nodes<=40,true);
 h.key(10009);h.up(10009);await h.settle();h.key(10009);h.up(10009);await h.settle();
 assert.equal(h.el('view-title').textContent,'Serien');assert.equal(h.document.activeElement.streamxRecord.name,'Fiction 2');assert(!h.el('item-count').textContent.includes('vorläufig'));assert.equal(h.native.calls.filter(x=>x==='open').length,0);
});

// Review of 022f2387: terminal states after provisional publication.
test('a read failure after publication with no pending request notifies the owner, stops building, and a later query retries the scan',async t=>{
 const records=interleaved(300,4),events=[],m=manual(records),view=Series.create({source:m.source,onIndex:(k,d)=>events.push([k,d&&d.code])});t.after(()=>view.reset());
 const first=settleState(call(view,'query',request()));await m.step(1);await until(()=>first().done,5000);assert(first().value.provisional);
 await until(()=>m.pending.length,5000);await m.step(1,()=>[{code:'REPO_READ_FAILED'}]);
 assert.deepEqual(events,[['failed','REPO_READ_FAILED']]);assert(!view.stats().building);assert.equal(view.titleCount({catalogId:ID,groupId:'g'}),null);
 const retry=settleState(call(view,'query',request({afterSequence:99})));await m.drain(view);await until(()=>retry().done,5000);
 assert.deepEqual(retry().value.items.map(e=>e.name),oracle(records,{groupId:'g'}).slice(100,200));assert.deepEqual(events.map(e=>e[0]),['failed','complete']);
 assert.equal(view.titleCount({catalogId:ID,groupId:'g'}),300);assert.equal(view.titleCount({catalogId:'other',groupId:'g'}),null);
});

test('stale generation: a newer catalog aborts the published scan silently, ignores its late reply, and a repository generation mismatch reports failed/stale',async t=>{
 const records=interleaved(300,4),events=[],m=manual(records),view=Series.create({source:m.source,onIndex:(k,d)=>events.push([k,d&&d.code])});t.after(()=>view.reset());
 const a=settleState(call(view,'query',request()));await m.step(1);await until(()=>a().done,5000);assert(a().value.provisional);
 await until(()=>m.pending.length,5000);const lateA=m.pending.shift();
 const waitingA=settleState(call(view,'query',request({afterSequence:299})));
 const b=settleState(call(view,'query',request({catalogId:'synthetic-generation-b'})));await until(()=>waitingA().done,5000);
 assert.equal(waitingA().error&&waitingA().error.code,'REPO_STALE_PAGE');
 lateA.cb(null,{catalogId:ID,items:records.slice(250,500),afterSequence:499,done:false});await tick();
 await m.drain(view);await until(()=>b().done,5000);assert(b().value.items.length===100);assert.deepEqual(events,[['complete',undefined]],'no notification for the aborted generation');
 const ev2=[],m2=manual(records),v2=Series.create({source:m2.source,onIndex:(k,d)=>ev2.push([k,d&&d.code])});t.after(()=>v2.reset());
 const p=settleState(call(v2,'query',request()));await m2.step(1);await until(()=>p().done,5000);
 await until(()=>m2.pending.length,5000);await m2.step(1,o=>[null,{catalogId:'replaced-generation',items:[],afterSequence:o.afterSequence+250,done:false}]);
 assert.deepEqual(ev2,[['failed','REPO_STALE_PAGE']]);assert(!v2.stats().building);
});

test('exact boundary: when the completed title count equals the published prefix, titleCount reports it and the next read is an empty final page',async t=>{
 const records=interleaved(100,6),events=[],m=manual(records),view=Series.create({source:m.source,onIndex:k=>events.push(k)});t.after(()=>view.reset());
 const p=settleState(call(view,'query',request()));await m.step(1);await until(()=>p().done,5000);
 assert.equal(p().value.items.length,100);assert(p().value.provisional&&!p().value.done);assert.equal(view.titleCount({catalogId:ID,groupId:'g'}),null);
 await m.drain(view);assert.deepEqual(events,['complete']);assert.equal(view.titleCount({catalogId:ID,groupId:'g'}),100);assert.equal(view.titleCount({catalogId:ID,search:'fiction 1'}),oracle(records,{search:'fiction 1'}).length);
 const tail=await call(view,'query',request({afterSequence:99}));assert.equal(tail.items.length,0);assert(tail.done&&!tail.provisional);
});

const names=(titles,episodes)=>{const out=[];for(let e=1;e<=episodes;e++)for(let s=0;s<titles;s++)out.push('Fiction '+s+' S01E'+String(e).padStart(2,'0'));return out;};
// Gate the derived Series index scan (250-record uncached reads): pass `pass` reads, hold the rest.
function gateIndex(h,pass){const ds=h.context.__testAPI.source(),orig=ds.queryUncached,held=[];let left=pass,holding=true;
 ds.queryUncached=function(o,cb){if(holding&&o.type==='series'&&o.limit===250&&o.scanLimit===1000&&left--<=0){held.push({o,cb});return;}return orig.call(ds,o,cb);};
 return {held,resume(){holding=false;held.splice(0).forEach(x=>orig.call(ds,x.o,x.cb));},fail(code){holding=false;held.splice(0).forEach(x=>x.cb({code}));},restore(){ds.queryUncached=orig;}};}
const api=h=>h.context.__testAPI,rows=h=>api(h).view().rows,building=h=>api(h).seriesView.stats().building;
async function provisional(h,g){await until(()=>g.held.length===1&&h.el('item-count').textContent.includes('vorläufig'),20000);await h.settle();}

test('DOM: current stale read retries once without replacing an unrelated status',async t=>{
 const h=await seedApp(t,['Alpha S01E01','Beta S01E01','Beta S02E01']),ds=api(h).seriesView,original=ds.getGroups;
 let attempts=0;ds.getGroups=function(o,cb){if(o.type==='series'&&attempts++===0)return cb({code:'REPO_STALE_PAGE'});return original.call(ds,o,cb);};
 t.after(()=>{ds.getGroups=original;});
 h.el('settings-status').textContent='Unresolved storage warning';h.el('sync-status').textContent='Unresolved storage warning';
 const syncs=h.calls.methods.sync||0,opens=h.native.calls.filter(x=>x==='open').length;
 api(h).setView('series');await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Alpha','Beta']);assert(attempts>=2);
 assert.equal(h.el('settings-status').textContent,'Unresolved storage warning');assert.equal(h.el('sync-status').textContent,'Unresolved storage warning');
 assert.equal(h.calls.methods.sync||0,syncs);assert.equal(h.native.calls.filter(x=>x==='open').length,opens);
});

test('DOM: one stale recovery adds no writes, sync or playback compared with a successful selection',async t=>{
 const control=await seedApp(t,['Alpha S01E01','Beta S01E01']),retry=await seedApp(t,['Alpha S01E01','Beta S01E01']);
 const view=api(retry).seriesView,groups=view.getGroups;let failures=0;
 view.getGroups=function(o,cb){if(failures++===0)return cb({code:'REPO_STALE_PAGE'});return groups.call(view,o,cb);};
 t.after(()=>{view.getGroups=groups;});
 api(control).setView('series');api(retry).setView('series');await control.settle();await retry.settle();
 await new Promise(resolve=>setTimeout(resolve,150));
 for(const method of ['setSelection','setLiveGroup','sync','resetCatalog'])assert.equal(retry.calls.methods[method]||0,control.calls.methods[method]||0,method);
 assert.equal(retry.native.calls.filter(x=>x==='open').length,0);
 assert(failures<=3,'one failed preparation and one bounded retry');
});

test('DOM: persistent current stale read stops and offers an explicit retry',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),ds=api(h).seriesView,original=ds.getGroups;
 let attempts=0;ds.getGroups=function(o,cb){if(o.type==='series'){attempts++;return cb({code:'REPO_STALE_PAGE'});}return original.call(ds,o,cb);};
 t.after(()=>{ds.getGroups=original;});
 api(h).setView('series');await h.settle();
 assert.equal(attempts,2);assert(!h.el('view-retry').classList.contains('hidden'));
 ds.getGroups=original;h.el('view-retry').click();await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Alpha']);assert(h.el('view-retry').classList.contains('hidden'));
});

test('DOM: stale read cannot retry against a different active generation',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),view=api(h).seriesView,groups=view.getGroups,metadata=h.repo.getMetadata;
 let attempts=0;view.getGroups=function(o,cb){attempts++;cb({code:'REPO_STALE_PAGE'});};
 h.repo.getMetadata=cb=>cb(null,{catalogId:'different-synthetic-generation'});
 t.after(()=>{view.getGroups=groups;h.repo.getMetadata=metadata;});
 api(h).setView('series');await h.settle();
 assert.equal(attempts,1);assert.equal(api(h).view(),null);assert(!h.el('view-retry').classList.contains('hidden'));
 view.getGroups=groups;h.repo.getMetadata=metadata;h.el('view-retry').click();await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Alpha']);
});

test('DOM: opening Settings during stale validation defers recovery to explicit retry',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),view=api(h).seriesView,groups=view.getGroups,metadata=h.repo.getMetadata;
 let attempts=0,release;view.getGroups=function(o,cb){if(attempts++===0)return cb({code:'REPO_STALE_PAGE'});return groups.call(view,o,cb);};
 h.repo.getMetadata=cb=>{release=()=>metadata(cb);};
 t.after(()=>{view.getGroups=groups;h.repo.getMetadata=metadata;});
 api(h).setView('series');await until(()=>release);h.el('settings-btn').click();const focus=h.document.activeElement;
 release();await h.settle();
 assert.equal(attempts,1);assert(!h.el('view-retry').classList.contains('hidden'));assert.equal(h.document.activeElement,focus);
 h.repo.getMetadata=metadata;h.el('close-settings').click();h.el('view-retry').click();await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Alpha']);
});

test('DOM: repeated stale progressive scans stop after one restart and require retry',async t=>{
 const h=await seedApp(t,names(150,4)),ds=api(h).source(),original=ds.queryUncached;
 let reads=0;
 ds.queryUncached=function(o,cb){if(o.type==='series'&&o.limit===250){reads++;if(o.afterSequence>=0)return setTimeout(()=>cb({code:'REPO_STALE_PAGE'}),0);}return original.call(ds,o,cb);};
 t.after(()=>{ds.queryUncached=original;});
 api(h).setView('series');await until(()=>!h.el('view-retry').classList.contains('hidden'),20000);await h.settle();
 assert.equal(reads,4);assert.equal(api(h).view(),null);
 ds.queryUncached=original;h.el('view-retry').click();await h.settle();
 assert.equal(rows(h).length,100);assert(h.el('view-retry').classList.contains('hidden'));
});

test('DOM: real read failure remains visible and does not retry automatically',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),ds=api(h).seriesView,original=ds.getGroups;
 let attempts=0;ds.getGroups=function(o,cb){attempts++;cb({code:'REPO_READ_FAILED'});};
 t.after(()=>{ds.getGroups=original;});
 api(h).setView('series');await h.settle();
 assert.equal(attempts,1);assert(!h.el('view-retry').classList.contains('hidden'));
 assert(h.el('settings-status').textContent.includes('REPO_READ_FAILED'));
 ds.getGroups=original;h.el('view-retry').click();await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Alpha']);assert(!h.el('settings-status').textContent.includes('REPO_READ_FAILED'));assert(!h.el('sync-status').textContent.includes('REPO_READ_FAILED'));
});

test('DOM: unresolved read diagnostics survive view switches and newer storage warnings survive retry',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),view=api(h).seriesView,groups=view.getGroups;
 view.getGroups=(o,cb)=>cb({code:'REPO_READ_FAILED'});t.after(()=>{view.getGroups=groups;});
 api(h).setView('series');await h.settle();assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 api(h).setView('live');await h.settle();assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 api(h).enterSearch();h.el('settings-btn').click();h.el('close-settings').click();api(h).leaveSearch('series');await h.settle();
 assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 h.el('sync-status').textContent='Unresolved storage warning';h.el('settings-status').textContent='Unresolved storage warning';
 view.getGroups=groups;h.el('view-retry').click();await h.settle();
 assert.equal(h.el('sync-status').textContent,'Unresolved storage warning');assert.equal(h.el('settings-status').textContent,'Unresolved storage warning');
});

test('DOM: a view failure and its recovery retain an earlier unresolved sync error',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),view=api(h).seriesView,groups=view.getGroups;
 h.respond(async()=>{throw Error('synthetic-sensitive-error');});h.start('https://streamx-test.invalid/synthetic-source');await h.settle();
 const warning=h.el('sync-status').textContent;assert.match(warning,/REPO_CATALOG_NOT_EMPTY/);assert.equal(h.requests.length,0);assert(!warning.includes('synthetic-sensitive-error'));
 view.getGroups=(o,cb)=>cb({code:'REPO_READ_FAILED'});t.after(()=>{view.getGroups=groups;});
 api(h).setView('series');await h.settle();assert(h.el('sync-status').textContent.includes(warning));assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 view.getGroups=groups;h.el('view-retry').click();await h.settle();assert.equal(h.el('sync-status').textContent,warning);
});

test('DOM: distinct failed views retain their diagnostics until each view recovers',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),series=api(h).seriesView,source=api(h).source(),sg=series.getGroups,lg=source.getGroups;
 series.getGroups=(o,cb)=>cb({code:'REPO_READ_FAILED'});source.getGroups=(o,cb)=>cb({code:'REPO_OPEN_FAILED'});
 t.after(()=>{series.getGroups=sg;source.getGroups=lg;});
 api(h).setView('series');await h.settle();api(h).setView('live');await h.settle();
 assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);assert.match(h.el('sync-status').textContent,/REPO_OPEN_FAILED/);
 source.getGroups=lg;h.el('view-retry').click();await h.settle();assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);assert(!h.el('sync-status').textContent.includes('REPO_OPEN_FAILED'));
 series.getGroups=sg;api(h).setView('series');await h.settle();assert(!h.el('sync-status').textContent.includes('REPO_READ_FAILED'));
});

test('DOM: refused sync does not discard an unresolved view diagnostic',async t=>{
 const h=await seedApp(t,['Alpha S01E01']),view=api(h).seriesView,groups=view.getGroups;
 view.getGroups=(o,cb)=>cb({code:'REPO_READ_FAILED'});t.after(()=>{view.getGroups=groups;});
 api(h).setView('series');await h.settle();
 h.start('https://streamx-test.invalid/synthetic-source');await h.settle();assert.equal(h.requests.length,0);
 assert.match(h.el('sync-status').textContent,/REPO_CATALOG_NOT_EMPTY/);assert.match(h.el('sync-status').textContent,/REPO_READ_FAILED/);
 view.getGroups=groups;h.el('view-retry').click();await h.settle();assert.match(h.el('sync-status').textContent,/REPO_CATALOG_NOT_EMPTY/);assert(!h.el('sync-status').textContent.includes('REPO_READ_FAILED'));
});

test('DOM: late first title read cannot replace second title hierarchy or its Back focus',async t=>{
 const h=await seedApp(t,['Alpha S01E01','Beta S01E01','Beta S02E01']),view=api(h).seriesView,original=view.getGroups;
 api(h).setView('series');await h.settle();
 let release;view.getGroups=function(o,cb){if(!release){release=()=>original.call(view,o,cb);return;}return original.call(view,o,cb);};
 t.after(()=>{view.getGroups=original;});
 h.items()[0].focus();h.key(13);h.up(13);await until(()=>release);
 h.key(10009);h.up(10009);release();await h.settle();
 assert.equal(h.el('view-title').textContent,'Serien');assert.equal(h.document.activeElement.streamxRecord.name,'Alpha');
 h.items()[1].focus();h.key(13);h.up(13);await h.settle();
 assert.equal(h.el('view-title').textContent,'Staffeln');assert.deepEqual(Array.from(rows(h),x=>x.name),['Staffel 1','Staffel 2']);
 h.items()[1].focus();h.key(13);h.up(13);await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Beta S02E01']);
 h.key(10009);h.up(10009);await h.settle();assert.equal(h.document.activeElement.streamxRecord.name,'Staffel 2');
 h.key(10009);h.up(10009);await h.settle();assert.equal(h.document.activeElement.streamxRecord.name,'Beta');
 assert.equal(h.native.calls.filter(x=>x==='open').length,0);
});

test('DOM: obsolete title preparation released after a new selection cannot supersede it',async t=>{
 const h=await seedApp(t,['Alpha S01E01','Beta S01E01','Beta S02E01']),view=api(h).seriesView,original=view.getGroups;
 api(h).setView('series');await h.settle();
 let release;view.getGroups=function(o,cb){if(!release){release=()=>original.call(view,o,cb);return;}return original.call(view,o,cb);};
 t.after(()=>{view.getGroups=original;});
 h.items()[0].focus();h.key(13);h.up(13);await until(()=>release);
 api(h).setView('live');await h.settle();api(h).setView('series');await h.settle();
 h.items()[1].focus();h.key(13);h.up(13);await h.settle();
 assert.deepEqual(Array.from(rows(h),x=>x.name),['Staffel 1','Staffel 2']);
 h.items()[1].focus();const selected=h.document.activeElement.streamxKey;
 release();await h.settle();
 assert.equal(h.el('view-title').textContent,'Staffeln');assert.deepEqual(Array.from(rows(h),x=>x.name),['Staffel 1','Staffel 2']);
 assert.equal(h.document.activeElement.streamxKey,selected);
 api(h).enterSearch();api(h).leaveSearch();await h.settle();
 assert.equal(h.el('view-title').textContent,'Staffeln');assert.equal(h.document.activeElement.streamxKey,selected);
 h.key(10009);h.up(10009);await h.settle();assert.equal(h.document.activeElement.streamxRecord.name,'Beta');
 assert.equal(h.native.calls.filter(x=>x==='open').length,0);
});

test('DOM: delayed index read failure after first publication with no pending request ends in an explicit incomplete state; Weiter retries and completes',async t=>{
 const h=await seedApp(t,names(150,40)),g=gateIndex(h,1);t.after(()=>g.restore());api(h).setView('series');await provisional(h,g);
 assert.equal(rows(h).length,100);const focused=h.items()[3];focused.focus();
 g.fail('REPO_READ_FAILED');await h.settle();const shown=api(h).view();
 assert(!building(h));assert(!h.el('item-count').textContent.includes('vorläufig'));assert(h.el('item-count').textContent.includes('Serienindex unvollständig'));
 assert(h.el('list-hint').textContent.includes('erneut versuchen'));assert.equal(h.el('page-next').disabled,false);assert.equal(shown.done,false);assert.equal(shown.provisional,false);
 assert.equal(rows(h).length,100);assert.equal(h.document.activeElement,focused);assert.equal(h.native.calls.filter(x=>x==='open').length,0);
 h.el('page-next').click();await h.settle();await until(()=>!building(h),20000);await h.settle();
 assert.equal(rows(h)[0].name,'Fiction 100');assert.equal(rows(h).length,50);
 assert(!/vorläufig|unvollständig/.test(h.el('item-count').textContent));assert.equal(h.el('page-next').disabled,true);assert.equal(api(h).view().done,true);
});

test('DOM: idle completion at the exact published boundary settles done/pager/label without a focus jump, also behind an open modal',async t=>{
 const h=await seedApp(t,names(100,30)),g=gateIndex(h,1);t.after(()=>g.restore());api(h).setView('series');await provisional(h,g);
 assert.equal(rows(h).length,100);assert.equal(h.el('page-next').disabled,false);const target=h.items()[7];target.focus();
 h.el('settings-btn').click();await h.settle();const modalFocus=h.document.activeElement;assert(!h.el('settings').classList.contains('hidden'));
 g.resume();await until(()=>!building(h),20000);await h.settle();
 assert(!h.el('settings').classList.contains('hidden'));assert.equal(h.document.activeElement,modalFocus,'completion behind a modal must not move focus');
 assert.equal(h.el('page-next').disabled,true);assert(api(h).view().done&&!api(h).view().provisional);assert(!h.el('item-count').textContent.includes('vorläufig'));
 h.el('close-settings').click();await h.settle();assert.equal(rows(h).length,100);
});

test('DOM: search during the build waits for the complete index at the exact boundary',async t=>{
 const h=await seedApp(t,names(50,30)),g=gateIndex(h,1);t.after(()=>g.restore());
 h.search('Fiction',false);h.el('search').streamxFinish(true);await until(()=>g.held.length===1,20000);
 api(h).setView('series');await new Promise(r=>setTimeout(r,20));assert(building(h));assert.equal(api(h).view(),null);
 g.resume();await until(()=>!building(h),20000);await h.settle();assert.equal(rows(h).length,50);
 assert.equal(h.el('page-next').disabled,true);assert(h.el('search-status').textContent.startsWith('Suchbereich abgeschlossen.'));
 assert(api(h).searchCache().views.series.pages[0].snapshot.done,'cached search page is the settled snapshot');
});

test('DOM: failure during an area switch never caches an incomplete series search and returning retries',async t=>{
 const h=await seedApp(t,names(150,40)),g=gateIndex(h,1);t.after(()=>g.restore());
 h.search('Fiction',false);h.el('search').streamxFinish(true);await until(()=>g.held.length===1,20000);
 assert(!api(h).searchCache().views.series);api(h).setView('live');const liveCount=h.el('item-count').textContent;
 g.fail('REPO_READ_FAILED');await h.settle();
 assert(!api(h).searchCache().views.series,'incomplete series search pages are not cached');assert.equal(h.state.view,'live');assert.equal(h.el('item-count').textContent,liveCount);
 api(h).setView('series');await h.settle();await until(()=>!building(h),20000);await h.settle();
 assert.equal(rows(h).length,50);assert.equal(rows(h)[0].name,'Fiction 0');assert(!/vorläufig|unvollständig/.test(h.el('item-count').textContent));assert.equal(h.el('page-next').disabled,false);
});

test('DOM: a title opened while the scan is held waits for its hierarchy; completion does not overwrite the newer Staffeln view',async t=>{
 const h=await seedApp(t,names(150,40)),g=gateIndex(h,1);t.after(()=>g.restore());api(h).setView('series');await provisional(h,g);
 const item=h.items()[4];item.focus();h.key(13);h.up(13);await new Promise(r=>setTimeout(r,20));assert(building(h));
 g.resume();await until(()=>!building(h),20000);await h.settle();
 assert.equal(h.el('view-title').textContent,'Staffeln');assert.deepEqual(h.items().map(b=>b.streamxRecord.name),['Staffel 1']);assert(!h.el('item-count').textContent.includes('vorläufig'));
 h.key(10009);h.up(10009);await h.settle();assert.equal(h.el('view-title').textContent,'Serien');assert.equal(h.document.activeElement.streamxRecord.name,'Fiction 4');
});

test('DOM: a stale-generation failure after publication reloads from the first title page instead of reusing title anchors',async t=>{
 const h=await seedApp(t,names(150,40)),g=gateIndex(h,1);t.after(()=>g.restore());api(h).setView('series');await provisional(h,g);
 h.el('page-next').click();await h.settle();assert.equal(rows(h)[0].name,'Fiction 100');assert.equal(g.held.length,1);
 g.fail('REPO_STALE_PAGE');await h.settle();await until(()=>!building(h),20000);await h.settle();
 assert.equal(rows(h)[0].name,'Fiction 0');assert.equal(rows(h).length,100);assert(!/vorläufig|unvollständig/.test(h.el('item-count').textContent));assert.equal(h.el('page-prev').disabled,true);
});
