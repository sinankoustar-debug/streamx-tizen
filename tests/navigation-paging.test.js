'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/catalog-repository'),Data=require('../js/list-data');
const {model}=require('./helpers/idb-model'),{harness,until,tick}=require('./helpers/app-model');
const call=(r,m,...args)=>new Promise((resolve,reject)=>r[m](...args,(e,p)=>e?reject(e):resolve(p)));
function synthetic(n,groups=1,type='live'){
 return Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" group-title="'+(type==='live'?'Synthetic':type==='movies'?'Synthetic Movies':'Synthetic Series')+' '+(i%groups)+'",'+(type==='movies'?'Fictional Movie '+i+'.mp4':type==='series'?'Fictional S01E'+String(i+1).padStart(2,'0'):'Fictional '+i)+'\nhttps://streamx-test.invalid/'+(type==='movies'?'movie/':type==='series'?'series/':'live/')+i+(type==='movies'?'.mp4':'.ts')).join('\n');
}
async function app(t,n,groups=1,options={}){
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:n?synthetic(n,groups):synthetic(1,1,'movies')});r.close();
 const h=harness({db,waitMs:90000,...options});t.after(()=>h.close());await h.settle();return h;
}
test('2A regression: actual OK group selection and held Down crosses 100 within native-click guard',async t=>{
 const h=await app(t,134);h.groups()[0].focus();h.key(13);h.up();await h.settle();h.key(39);
 for(let i=1;i<=100;i++){h.key(40,{repeat:true});if(h.context.__testAPI.busy())await h.settle();}
 assert.equal(h.document.activeElement.streamxRecord.sequence,100);assert.equal(h.el('video').playCalls,0);
 h.nativeClick(h.el('page-next'));assert.equal(h.document.activeElement.streamxRecord.sequence,100);
});
function bounds(h){const s=h.context.__testAPI.cache();assert(s.entries<=300);assert(s.groups<=50);assert(s.reads.active<=2);assert(s.reads.peak<=2);assert(h.items().length<=40);assert(h.groups().length<=24);assert.equal(h.state.entries.length,0);}
async function arrow(h,code){h.key(code,{repeat:true});if(h.context.__testAPI.busy())await h.settle();}
function searchFocus(h){
 const row=h.document.activeElement,entry=row.streamxRecord;
 assert.equal(row.streamxKind,'item');
 assert(!row.disabled&&!row.classList.contains('hidden'));
 assert.equal(h.el('search-group-highlight').textContent,'Suchtreffer-Gruppe: '+entry.group);
 for(const group of h.groups())assert.equal(group.classList.contains('search-result-group'),group.streamxKey===entry.groupId);
 assert(row.classList.contains('selected'),'logical selection follows focused result');
}
for(const nativeScroll of [false,true])test('issue 28: recycled search focus with '+(nativeScroll?'clamped asynchronous':'model')+' scrolling preserves marker, selection and filter',async t=>{
 const h=await app(t,101,51,{nativeScroll});h.search('Fictional');await h.settle();const active=h.state.groupId;
 h.items()[0].focus();searchFocus(h);
 for(let i=1;i<=100;i++){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,i);searchFocus(h);assert.equal(h.state.groupId,active);}
 for(let i=99;i>=0;i--){await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,i);searchFocus(h);assert.equal(h.state.groupId,active);}
 bounds(h);assert.equal(h.el('video').playCalls,0);assert.equal(h.requests.length,0);
});
test('issue 28: cached area replacement on the same focused DOM row updates the result marker',async t=>{
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(1)+'\n'+synthetic(1,1,'movies')});r.close();
 const h=harness({db});t.after(()=>h.close());await h.settle();h.search('Fictional');await h.settle();
 h.items()[0].focus();const row=h.document.activeElement;searchFocus(h);
 h.context.__testAPI.setView('movies');await h.settle();
 assert.equal(h.document.activeElement,row);assert.equal(row.streamxRecord.type,'movies');searchFocus(h);
 h.context.__testAPI.setView('live');await h.settle();searchFocus(h);
 assert.equal(h.el('video').playCalls,0);assert.equal(h.requests.length,0);
});
test('issue 28: stale search callback cannot replace newer area focus or its marker',async t=>{
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(101,51)+'\n'+synthetic(2,2,'movies')});r.close();
 const h=harness({db});t.after(()=>h.close());await h.settle();const query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.search&&o.type==='live'&&!reply)reply=()=>cb(...a);else cb(...a);});
 h.search('Fictional');await until(()=>reply);h.context.__testAPI.setView('movies');
 await until(()=>h.items()[0]&&h.items()[0].streamxRecord.type==='movies');
 h.items()[0].focus();const key=h.document.activeElement.streamxKey,active=h.state.groupId;searchFocus(h);
 reply();await h.settle();assert.equal(h.document.activeElement.streamxKey,key);assert.equal(h.state.groupId,active);searchFocus(h);
 h.search('No synthetic match');await h.settle();assert.equal(h.items().length,0);assert(h.el('search-group-highlight').classList.contains('hidden'));assert.equal(h.document.activeElement,h.el('search-focus'));
 assert.equal(h.el('video').playCalls,0);assert.equal(h.requests.length,0);bounds(h);
});
test('issue 28: session search marks the focused result group without changing its filter',async t=>{
 const h=harness();t.after(()=>h.close());await h.settle();h.el('settings').classList.add('hidden');
 h.state.local=false;h.state.entries=Array.from({length:16},(_,i)=>({name:'Fictional '+i,group:'Synthetic '+i%2,type:'live',url:'https://streamx-test.invalid/live/'+i}));
 h.context.__testAPI.render();h.search('Fictional');await h.settle();const active=h.state.groupId;h.items()[0].focus();
 for(let i=0;i<16;i++){if(i)await arrow(h,40);const entry=h.document.activeElement.streamxRecord;assert.equal(entry.sequence,i);assert.equal(h.el('search-group-highlight').textContent,'Suchtreffer-Gruppe: '+entry.group);assert.equal(h.state.groupId,active);assert(h.groups().some(g=>g.streamxKey===entry.group&&g.classList.contains('search-result-group')));}
 assert.equal(h.el('video').playCalls,0);
});
for(const n of [0,1,99,100,101,134,971,1000,10000])test('2A actual Remote: '+n+' entries forward/back, no skips, duplicates or wrap',async t=>{
 const h=await app(t,n);assert.equal(h.requests.length,0);
 if(!n){h.key(40);assert.equal(h.document.activeElement,h.el('search-btn'));bounds(h);return;}
 h.groups()[0].focus();h.key(13);h.up();await h.settle();h.key(39);const first=h.document.activeElement.streamxKey;
 for(let i=1;i<n;i++){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,i);if(i%100===0)bounds(h);}
 await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,n-1);
 for(let i=n-2;i>=0;i--){await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}
 assert.equal(h.document.activeElement.streamxKey,first);bounds(h);assert.equal(h.el('video').playCalls,0);assert.equal(h.requests.length,0);
});
for(const n of [49,50,51])test('2A actual Remote: '+n+' groups cross 50 forward and back without confirmation',async t=>{
 const h=await app(t,n,n),selected=h.state.groupId;h.groups()[0].focus();
 for(let i=1;i<n;i++){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic '+i);bounds(h);}
 await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic '+(n-1));
 for(let i=n-2;i>=0;i--){await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic '+i);}
 assert.equal(h.state.groupId,selected);assert.equal(h.el('video').playCalls,0);
});
test('2A prefetch begins only near boundary, joins demand and coalesces held arrows while pending',async t=>{
 const h=await app(t,300),query=h.repo.query,replies=[];let calls=0;
 h.repo.query=(o,cb)=>{calls++;query(o,(...a)=>replies.push(()=>cb(...a)));};h.items()[0].focus();
 for(let i=1;i<=91;i++)h.key(40,{repeat:true});assert.equal(calls,0);
 h.key(40);await until(()=>replies.length===1);assert.equal(calls,1);assert.equal(h.document.activeElement.streamxRecord.sequence,92);
 for(let i=0;i<1000;i++)h.key(40,{repeat:true});await tick();assert.equal(calls,1);assert.equal(h.document.activeElement.streamxRecord.sequence,99);bounds(h);
 replies.shift()();await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);assert.equal(calls,1);
 await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,101);
});
test('2A demand error keeps logical focus/scroll and old anchors; reachable fallback explicitly retries',async t=>{
 const h=await app(t,134),query=h.repo.query;let fail=true,calls=0;
 h.repo.query=(o,cb)=>{calls++;if(fail)cb({code:'REPO_READ_FAILED'});else query(o,cb);};h.items()[0].focus();
 for(let i=1;i<100;i++)h.key(40,{repeat:true});await h.settle();const top=h.el('items').scrollTop,key=h.document.activeElement.streamxKey;
 h.key(40);await h.settle();assert.equal(h.document.activeElement.streamxKey,key);assert.equal(h.el('items').scrollTop,top);assert.equal(h.context.__testAPI.view().rows[0].sequence,0);
 const failed=calls;for(let i=0;i<100;i++)h.key(40,{repeat:true});assert.equal(calls,failed);assert(h.el('list-hint').textContent.includes('erneut'));
 h.key(39);assert.equal(h.document.activeElement,h.el('page-next'));fail=false;h.key(13);h.up();await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);bounds(h);
});
test('2A stale prefetch after group change cannot repopulate cache or replace new rows/focus',async t=>{
 const h=await app(t,300,2),query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.afterSequence>0)reply=()=>cb(...a);else cb(...a);});h.items()[0].focus();
 for(let i=1;i<=92;i++)h.key(40,{repeat:true});await until(()=>reply);
 h.groups()[1].focus();h.key(13);h.up();await until(()=>h.items()[0]&&h.items()[0].streamxRecord.groupId===h.state.groupId);const group=h.state.groupId;
 reply();await h.settle();assert(h.items().every(b=>b.streamxRecord.groupId===group));assert.equal(h.document.activeElement.streamxKind,'group');bounds(h);
});
test('2A opposite paging after group backward does not replay a previous reverse query',async t=>{
 const h=await app(t,180,60);h.groups()[0].focus();for(let i=1;i<55;i++)await arrow(h,40);for(let i=54;i>=49;i--)await arrow(h,38);
 const g=h.document.activeElement.streamxRecord;h.key(13);h.up();await h.settle();h.key(39);assert.equal(h.document.activeElement.streamxKind,'item');assert.equal(h.document.activeElement.streamxRecord.groupId,g.id);bounds(h);
});
test('2A sparse global search yields across bounded pages and finds a late result',async t=>{
 const h=await app(t,3101);h.search('Fictional 3100');await h.settle();assert(h.items().some(item=>item.streamxRecord.sequence===3100));assert(h.items().every(item=>item.streamxRecord.name.includes('3100')));assert(h.el('page-next').disabled);assert(h.el('search-status').textContent.includes('abgeschlossen'));bounds(h);
});
test('2A automatic boundary search yields across empty scan pages and allows context cancellation',async t=>{
 const h=await app(t,3101);h.search('Fictional 0');await h.settle();h.items()[0].focus();assert.equal(h.document.activeElement.streamxRecord.sequence,0);
 h.key(40);await h.settle();assert(h.el('page-next').disabled);assert.equal(h.document.activeElement.streamxRecord.sequence,0);assert.equal(h.requests.length,0);bounds(h);
});
test('2A OK without keyup and trailing click after page focus change cannot start playback or skip a page',async t=>{
 const h=await app(t,300);h.groups()[0].focus();h.key(13);for(let i=0;i<30;i++)h.key(13,{repeat:true});await h.settle();h.key(39);
 for(let i=1;i<=100;i++)await arrow(h,40);h.nativeClick(h.document.activeElement);h.key(13,{repeat:true});assert.equal(h.document.activeElement.streamxRecord.sequence,100);assert.equal(h.el('video').playCalls,0);
 h.advance(1300);h.key(13);h.up();assert.equal(h.el('video').playCalls,1);
});
test('2A late successful main paging callback preserves an open Settings dialog',async t=>{
 const h=await app(t,134),query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.afterSequence>0)reply=()=>cb(...a);else cb(...a);});h.items()[0].focus();for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>reply);
 h.pointer(h.el('settings-btn'));assert.equal(h.document.activeElement.id,'playlist-url-focus');reply();await h.settle();assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.equal(h.context.__testAPI.remote.context(),'settings');
});
test('2A refused synchronization preserves an unfinished prefetch and catalog/URL consistency',async t=>{
 const h=await app(t,134),query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.afterSequence>0)reply=()=>cb(...a);else cb(...a);});h.items()[0].focus();for(let i=1;i<=92;i++)h.key(40,{repeat:true});await until(()=>reply);
 const id=h.state.catalog.catalogId,source=h.state.activeUrl;h.start('https://streamx-test.invalid/next');await until(()=>h.calls.completed.sync===1);reply();await h.settle();
 assert.equal(h.context.__testAPI.view().catalogId,id);assert(h.items().every(b=>b.streamxRecord.catalogId===id));assert.equal(h.state.activeUrl,source);assert.equal(h.requests.length,0);bounds(h);
});
test('2A actual Remote: bounded sparse scan can be superseded without continuing the old search',async t=>{
 const h=await app(t,3101),query=h.repo.query;let reply,oldQueries=0;
 h.repo.query=(o,cb)=>{if(o.search==='Fictional 0'){oldQueries++;reply=()=>query(o,cb);}else query(o,cb);};
 h.search('Fictional 0');await until(()=>reply);h.search('Fictional 3100');reply();await h.settle();
 assert(h.items().some(item=>item.streamxRecord.sequence===3100));assert(h.items().every(item=>item.streamxRecord.name.includes('3100')));assert.equal(oldQueries,1);bounds(h);
});
async function stepContent(h,delta){
 const list=h.context.__testAPI.lists.items,s=list.stats(),at=h.document.activeElement.streamxIndex;
 if(s.columns===1){await arrow(h,delta>0?40:38);return;}
 if(delta>0){if(at%s.columns<s.columns-1&&at<s.records-1)await arrow(h,39);
  else{await arrow(h,40);while(h.document.activeElement.streamxKind==='item'&&h.document.activeElement.streamxIndex%s.columns)await arrow(h,37);}}
 else if(at%s.columns)await arrow(h,37);
 else {await arrow(h,38);const next=list.stats(),index=h.document.activeElement.streamxIndex,last=Math.min(next.records-1,Math.floor(index/next.columns)*next.columns+next.columns-1);
  while(h.document.activeElement.streamxKind==='item'&&h.document.activeElement.streamxIndex<last)await arrow(h,39);}
}
for(const type of ['movies','series'])test('2A local '+type+' uses bounded remote paging with 3C poster geometry and no activation',async t=>{
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(134,1,type)});r.close();const h=harness({db});t.after(()=>h.close());await h.settle();
 const tab=h.document.querySelectorAll('.nav-btn').find(b=>b.getAttribute('data-view')===type);tab.focus();h.key(13);h.up();await h.settle();if(type==='series'){assert.equal(h.items().length,1);h.items()[0].focus();h.key(13);h.up();await h.settle();h.items()[0].focus();h.key(13);h.up();await h.settle();h.groups()[0].focus();}else h.key(40);h.key(39);for(let i=1;i<134;i++){await stepContent(h,1);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}for(let i=132;i>=0;i--){await stepContent(h,-1);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}bounds(h);assert.equal(h.el('video').playCalls,0);
});
test('2A overlay 50-to-51 group boundary keeps selected group and playback independent',async t=>{
 const h=await app(t,51,51);h.items()[0].focus();h.key(13);h.up();h.key(37);await h.settle();const playing=h.state.selected.stableId;
 for(let i=1;i<51;i++){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic '+i);}for(let i=49;i>=0;i--){await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic '+i);}assert.equal(h.state.selected.stableId,playing);assert.equal(h.el('video').playCalls,1);assert(h.context.__testAPI.playback.stats().groups.nodes<=24);bounds(h);
});
test('F17 ArrowLeft from a paged group list returns focus to the active area',async t=>{
 const h=await app(t,120,60),tab=h.document.querySelectorAll('.nav-btn').find(b=>b.getAttribute('data-view')==='live');
 h.nativeClick(h.el('groups-next'));await h.settle();assert(h.groups()[0]);h.groups()[0].focus();
 const plays=h.el('video').playCalls;h.key(39);assert.equal(h.document.activeElement.streamxKind,'item');
 h.key(37);assert.equal(h.document.activeElement.streamxKind,'group');h.key(37);
 assert.equal(h.document.activeElement,tab);assert.equal(h.el('video').playCalls,plays);
});
test('F17 two separate Left presses after paging with live playback preserve the stream',async t=>{
 const h=await app(t,120,60),tab=h.document.querySelectorAll('.nav-btn').find(b=>b.getAttribute('data-view')==='live');
 h.items()[0].focus();h.key(13);h.up(13);h.key(10009);h.up(10009);await h.settle();
 assert.equal(h.native.state,'PLAYING');h.groups()[0].focus();for(let i=0;i<20;i++)await arrow(h,40);
 h.nativeClick(h.el('groups-next'));await h.settle();
 h.groups()[0].focus();h.nativeClick(h.groups()[0]);await h.settle();
 h.items()[0].focus();h.advance(1300);h.key(13);h.up(13);h.key(10009);h.up(10009);await h.settle();
 assert.equal(h.native.state,'PLAYING');h.items()[0].focus();const selected=h.state.selected.stableId,calls=h.native.calls.slice(),group=h.state.groupId;
 h.key(37);h.up(37);assert.equal(h.document.activeElement.streamxKind,'group');
 assert.equal(h.state.groupId,group);h.key(37);h.up(37);
 assert.equal(h.document.activeElement,tab);assert.equal(h.state.groupId,group);
 assert.equal(h.state.selected.stableId,selected);assert.equal(h.native.state,'PLAYING');assert.deepEqual(h.native.calls,calls);
});
test('2A Session sparse terminal boundary retains the last matching entry and does not wrap',async t=>{
 const h=harness();t.after(()=>h.close());await h.settle();h.el('settings').classList.add('hidden');h.state.local=false;h.state.view='live';h.state.entries=Array.from({length:3101},(_,i)=>({name:i===0?'Fictional Match':'Synthetic Other '+i,group:'Synthetic',type:'live',url:'https://streamx-test.invalid/'+i}));h.context.__testAPI.render();
 h.search('Fictional Match');h.items()[0].focus();h.key(40);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,0);assert(h.el('page-next').disabled);assert.equal(h.el('video').playCalls,0);
});
test('2A reverse overlay failure offers the correct previous-page retry and retains the loaded page',async t=>{
 const h=await app(t,134);h.items()[0].focus();h.key(13);h.up();h.key(13);h.up();await h.settle();for(let i=1;i<=100;i++)await arrow(h,40);const read=h.repo.readWindow;let fail=true;
 h.repo.readWindow=(o,cb)=>fail&&o.direction==='prev'?cb({code:'REPO_READ_FAILED'}):read(o,cb);h.key(38);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);h.key(39);assert.equal(h.document.activeElement.id,'overlay-prev');fail=false;h.key(13);h.up();await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,99);assert.equal(h.el('video').playCalls,1);
});
test('2A actual Remote: opposite navigation direction after an item reverse page retains the group window',async t=>{
 const h=await app(t,300,1);h.items()[0].focus();for(let i=1;i<=134;i++)await arrow(h,40);for(let i=133;i>=99;i--)await arrow(h,38);const id=h.document.activeElement.streamxRecord.groupId;
 h.key(37);assert.equal(h.document.activeElement.streamxKind,'group');assert.equal(h.document.activeElement.streamxRecord.id,id);h.key(39);assert.equal(h.document.activeElement.streamxRecord.sequence,99);bounds(h);
});
test('2A group confirmation and sender paging restore the same logical group and scroll position',async t=>{
 const h=await app(t,134*80,80);h.groups()[0].focus();for(let i=1;i<=70;i++)await arrow(h,40);const key=h.document.activeElement.streamxKey,top=h.el('category-list').scrollTop;assert(top>0);
 h.key(13);h.up();await h.settle();h.key(39);for(let i=1;i<=100;i++)await arrow(h,40);h.key(37);assert.equal(h.document.activeElement.streamxKey,key);assert.equal(h.el('category-list').scrollTop,top);assert.equal(h.state.selected,null);bounds(h);
});
test('2A asynchronous clamped scroll events retain identity during recycled-row paging',async t=>{
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(134)});r.close();const h=harness({db,nativeScroll:true});t.after(()=>h.close());await h.settle();
 h.groups()[0].focus();h.key(13);h.up();await h.settle();h.key(39);for(let i=1;i<134;i++){await arrow(h,40);await tick();assert.equal(h.document.activeElement.streamxRecord.sequence,i);}for(let i=132;i>=0;i--){await arrow(h,38);await tick();assert.equal(h.document.activeElement.streamxRecord.sequence,i);}bounds(h);
});
test('2A shared reads and cached reverse pages isolate mutable response envelopes without copying rows',async()=>{
 let done;const rows=[{sequence:0}],d=Data.create({readWindow(o,cb){done=cb;},getMetadata(cb){cb(null,{catalogId:'synthetic'});}}),o={kind:'entries',anchorSequence:100,direction:'prev'};
 const first=call(d,'readWindow',o).then(p=>{p.done=false;return p;}),second=call(d,'readWindow',o);done(null,{items:rows,done:true,catalogId:'synthetic'});
 const [a,b]=await Promise.all([first,second]);assert.equal(a.done,false);assert.equal(b.done,true);const cached=await call(d,'readWindow',o);assert.equal(cached.done,true);assert.equal(cached.items,rows);assert.equal(d.stats().inflight,0);
});
for(const overlay of [false,true])test('2A latest opposite direction supersedes a pending '+(overlay?'overlay':'main')+' page without a stale focus jump',async t=>{
 const h=await app(t,134);h.items()[0].focus();if(overlay){h.key(13);h.up();h.key(13);h.up();await h.settle();}const method=overlay?'readWindow':'query',read=h.repo[method];let reply;
 h.repo[method]=(o,cb)=>read(o,(...a)=>{reply=()=>cb(...a);});for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>reply);
 h.key(38,{repeat:true});assert.equal(h.document.activeElement.streamxRecord.sequence,98);reply();await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,98);assert.equal(h.context.__testAPI.view().rows[0].sequence,0);assert.equal(h.el('video').playCalls,overlay?1:0);bounds(h);
});
test('2A canceled page intent remains canceled after refused synchronization',async t=>{
 const h=await app(t,134),query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(!reply&&o.afterSequence===99)reply=()=>cb(...a);else cb(...a);});h.items()[0].focus();for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>reply);
 const id=h.state.catalog.catalogId;h.key(38);h.start('https://streamx-test.invalid/replacement');await until(()=>h.calls.completed.sync===1);reply();await h.settle();
 assert.equal(h.requests.length,0);assert.equal(h.context.__testAPI.view().catalogId,id);assert(h.items().every(b=>b.streamxRecord.catalogId===id));assert.equal(h.document.activeElement.streamxRecord.sequence,98);bounds(h);
});
test('2A late query after search replacement cannot overwrite new search',async t=>{
 const h=await app(t,300),query=h.repo.query;let reply;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.afterSequence>0&&!o.search)reply=()=>cb(...a);else cb(...a);});h.items()[0].focus();for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>reply);
 h.search('Fictional 250');reply();await h.settle();assert.equal(h.items()[0].streamxRecord.sequence,250);assert.equal(h.document.activeElement,h.el('search-focus'));bounds(h);
});
test('2A shared read budget caps two active operations and duplicate page demands share one read',async()=>{
 const gate=Data.budget(),pending=[];let calls=0;
 const source={query(o,cb){calls++;pending.push(()=>cb(null,{catalogId:'synthetic',items:[{sequence:o.afterSequence}],done:false}));},getMetadata(cb){cb(null,{catalogId:'synthetic'});}};
 const a=Data.create(source,gate),b=Data.create(source,gate);let delivered=0;
 a.prefetch('query',{afterSequence:99});a.query({afterSequence:99},()=>delivered++);b.query({afterSequence:199},()=>delivered++);a.query({afterSequence:299},()=>delivered++);
 assert.equal(calls,2);assert.equal(gate.stats().queued,1);pending.shift()();assert.equal(calls,3);while(pending.length)pending.shift()();assert.equal(delivered,3);assert.equal(gate.stats().peak,2);assert.equal(gate.stats().active,0);
});
test('2A cache invalidation fences a late prefetch without storing old-generation references',()=>{
 let done;const source=Data.create({query(o,cb){done=cb;}});source.prefetch('query',{afterSequence:99});source.clear();done(null,{items:Array(100).fill({}),catalogId:'old'});assert.equal(source.stats().entries,0);assert.equal(source.stats().warming,false);assert.equal(source.stats().inflight,0);
});
test('2A overlays: delayed boundary retains focus; repeat coalesces, forward/reverse do not retune',async t=>{
 const h=await app(t,134);h.items()[0].focus();h.key(13);h.up();h.key(13);h.up();await h.settle();const video=h.el('video'),plays=video.playCalls,read=h.repo.readWindow,replies=[];let count=0;
 h.repo.readWindow=(o,cb)=>{count++;read(o,(...a)=>replies.push(()=>cb(...a)));};
 for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>replies.length===1);const key=h.document.activeElement.streamxKey;
 for(let i=0;i<100;i++)h.key(40,{repeat:true});assert.equal(h.document.activeElement.streamxKey,key);assert.equal(count,1);replies.shift()();await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);
 // Restore real adapter to exercise reverse reuse, while retaining actual DOM routes.
 h.repo.readWindow=read;await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,99);assert.equal(video.playCalls,plays);assert.equal(h.context.__testAPI.playback.context(),'sender-overlay');bounds(h);
});
test('2A overlays: read error retains row, pager retry is reachable and native OK tail cannot activate twice',async t=>{
 const h=await app(t,134);h.items()[0].focus();h.key(13);h.up();h.key(13);h.up();await h.settle();const read=h.repo.readWindow;let fail=true;
 h.repo.readWindow=(o,cb)=>fail?cb({code:'REPO_READ_FAILED'}):read(o,cb);for(let i=1;i<100;i++)h.key(40,{repeat:true});await h.settle();const key=h.document.activeElement.streamxKey;
 h.key(40);await h.settle();assert.equal(h.document.activeElement.streamxKey,key);h.key(39);assert.equal(h.document.activeElement,h.el('overlay-next'));fail=false;h.key(13);h.up();h.nativeClick(h.el('overlay-prev'));await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);assert.equal(h.el('video').playCalls,1);
});
test('2A Session/Xtream movies, series and episodes retain the same 100-to-101 navigation route',async t=>{
 const h=harness();t.after(()=>h.close());await h.settle();h.el('settings').classList.add('hidden');
 for(const type of ['live','movies','series','episode']){
  h.state.local=false;h.state.catalog=null;h.state.view=type==='episode'?'series':type;h.state.entries=Array.from({length:134},(_,i)=>({id:String(i),type,name:'Fictional '+i,group:'Synthetic',url:'https://streamx-test.invalid/'+i}));h.state.episodeList=type==='episode'?h.state.entries:null;
  h.context.__testAPI.render();h.groups()[0].focus();h.key(13);h.up();h.key(39);
  for(let i=1;i<134;i++){await stepContent(h,1);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}
  for(let i=132;i>=0;i--){await stepContent(h,-1);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}assert.equal(h.el('video').playCalls,0);
 }
});
