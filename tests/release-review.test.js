'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Repository=require('../js/catalog-repository');
const {model,keyRange}=require('./helpers/idb-model');
const {harness,until,tick}=require('./helpers/app-model');
const url=n=>'https://streamx-test.invalid/review-'+n;
const list=(n=350)=>Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="synthetic-'+i+'" group-title="News",Fictional '+i+'\n'+url('stream-'+i)+'\n').join('');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,v)=>e?reject(e):resolve(v)));
async function seed(text=list()) {const db=model(),store=new Map(),r=Repository.create({indexedDB:db,keyRange:db.keyRange,mirror:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});await call(r,'sync',{sourceUrl:url('source'),text});r.close();return {db,store};}
async function app(t,options={}){const h=harness({...await seed(),...options});t.after(()=>h.close());await h.settle();return h;}
function prepareInterleave(h,action){const original=h.repo.sync;h.repo.sync=(input,cb)=>original({...input,prepare(view,done){input.prepare(view,(e,p)=>{action();done(e,p);});}},cb);h.respond(async()=>({ok:true,text:async()=>list()}));}

test('review: a newly playing channel during prepare cannot be replaced by an old selection',async t=>{
 const h=await app(t);h.items()[0].click();const chosen=h.items()[1].streamxKey;
 prepareInterleave(h,()=>h.items()[1].click());h.start(url('new'));await h.settle();
 assert.equal(h.state.selected.stableId,chosen);assert.equal(h.el('video').src,h.state.selected.url);assert.equal(h.el('video').playCalls,2);
});
test('review: a focus move during prepare must reconcile the current logical row',async t=>{
 const h=await app(t);h.items()[12].focus();const wanted=h.items()[4].streamxKey;
 prepareInterleave(h,()=>h.items()[4].focus());h.start(url('new'));await h.settle();assert.equal(h.document.activeElement.streamxKey,wanted);
});
test('review: repeated next clicks while a page is pending cannot duplicate back history',async t=>{
 const h=await app(t),first=h.items()[0].streamxKey;
 h.el('page-next').click();h.el('page-next').click();await h.settle();assert.notEqual(h.items()[0].streamxKey,first);
 h.el('page-prev').click();await h.settle();assert.equal(h.items()[0].streamxKey,first);
});
test('review: old page callbacks cannot repaint a newer search',async t=>{
 const h=await app(t),original=h.repo.query,pending=[];
 h.repo.query=(o,cb)=>original(o,(e,v)=>pending.push(()=>cb(e,v)));
 h.el('search').value='Fictional 1';h.el('search').emit('input');await until(()=>pending.length===1);h.el('search').value='Fictional 2';h.el('search').emit('input');pending[0]();
 await until(()=>pending.length===2);pending[1]();pending[0]();await h.settle();assert(h.items().every(b=>b.textContent.includes('Fictional 2')));
});
test('review: legacy M56 URLSearchParams constructor needs no record overload',async t=>{
 const h=await app(t,{beforeStart(c){c.URLSearchParams=function(init){if(init&&typeof init==='object')throw Error('M56_RECORD_UNSUPPORTED');return new URLSearchParams(init);};},fetch:async()=>({ok:true,json:async()=>({user_info:{auth:1}})})});
 h.el('xtream-host').value='https://streamx-test.invalid';h.el('xtream-user').value='synthetic';h.el('xtream-pass').value='synthetic';assert.doesNotThrow(()=>h.el('load-xtream').click());await h.settle();
});
test('review: obsolete series response cannot replace a newer series selection',async t=>{
 const pending={};const data={get_live_categories:[],get_live_streams:[],get_vod_categories:[],get_vod_streams:[],get_series_categories:[{category_id:1,category_name:'Drama'}],get_series:[{series_id:1,name:'Fictional One',category_id:1},{series_id:2,name:'Fictional Two',category_id:1}]};
 const h=await app(t,{fetch:async value=>{const p=new URL(value).searchParams,a=p.get('action');if(a==='get_series_info')return new Promise(resolve=>{pending[p.get('series_id')]=resolve;});return {ok:true,json:async()=>data[a]||{user_info:{auth:1}}};}});
 h.el('xtream-host').value='https://streamx-test.invalid';h.el('xtream-user').value='synthetic';h.el('xtream-pass').value='synthetic';h.el('load-xtream').click();await h.settle();h.context.__testAPI.setView('series');h.items()[0].click();h.items()[1].click();await until(()=>pending[1]&&pending[2]);
 const response=id=>({ok:true,json:async()=>({episodes:{1:[{id,title:'Fictional episode '+id}]}})});
 pending[2](response(22));await tick();await tick();pending[1](response(11));await h.settle();assert.equal(h.state.episodeList[0].id,'22');
});
test('review: old-engine positioning has physical edges instead of unsupported inset',()=>{
 const css=fs.readFileSync('styles.css','utf8');assert(!/\binset\s*:/.test(css));assert(!/\bplace-items\s*:/.test(css));assert(css.includes('display:flex'));assert(!/\b(?:gap|grid-gap)\s*:/.test(css));
});
test('review: model abort event is asynchronous and store scope is enforced',async()=>{
 const db=model(),r=Repository.create({indexedDB:db,keyRange:db.keyRange});await call(r,'init');
 const connection=await new Promise((resolve,reject)=>{const q=db.open(Repository.DATABASE_NAME,1);q.onsuccess=()=>resolve(q.result);q.onerror=reject;});
 const tx=connection.transaction(['appState'],'readwrite'),order=[];assert.throws(()=>tx.objectStore('catalogEntries'),{name:'NotFoundError'});
 const ended=new Promise(resolve=>{tx.onabort=()=>{order.push('abort');resolve();};});order.push('before');tx.abort();order.push('after');await ended;assert.deepEqual(order,['before','after','abort']);connection.close();r.close();
});
test('review: model rejects empty or reversed native key ranges',()=>{
 assert.throws(()=>keyRange.bound(['g',4],['g',3]),{name:'DataError'});assert.throws(()=>keyRange.bound(1,1,true,false),{name:'DataError'});
});
test('review: repeated settings opening cannot restore focus to a hidden input',async t=>{
 const h=await app(t);h.el('settings-btn').focus();h.el('settings-btn').click();h.key(406);h.el('close-settings').click();assert.equal(h.document.activeElement,h.el('settings-btn'));assert(h.document.activeElement.offsetWidth>0);
});
test('review: registered PlayPause key toggles video without changing its source',async t=>{
 const h=await app(t,{beforeStart(context){context.tizen={tvinputdevice:{getSupportedKeys:()=>[{name:'MediaPlayPause',code:10252}],registerKey(){}}};}});h.items()[0].click();const source=h.el('video').src;h.key(10252);assert(h.el('video').paused);h.key(10252);assert(!h.el('video').paused);assert.equal(h.el('video').src,source);
});
test('review: Back with temporarily absent focus remains safe',async t=>{
 const h=await app(t);h.document.activeElement=null;assert.doesNotThrow(()=>h.key(8));
});
test('review: startup preserves a newer explicit Movies selection instead of overwriting it with the startup default',async t=>{
 const h=harness(await seed());t.after(()=>h.close());h.context.__testAPI.setView('movies');await h.settle();
 assert.equal(h.state.view,'movies');const buttons=h.document.querySelectorAll('.nav-btn');assert.deepEqual(buttons.filter(b=>b.classList.contains('active')).map(b=>b.getAttribute('data-view')),['movies']);
});
test('review: complete paginated identity traversal has no duplicates or losses, including identical records',async()=>{
 const text=list(350)+list(1).repeat(5),data=await seed(text),r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange});let after=-1,all=[];
 do{const p=await call(r,'query',{type:'live',limit:37,scanLimit:43,afterSequence:after});all.push(...p.items);after=p.afterSequence;if(p.done)break;assert(all.length<=355);}while(true);
 assert.equal(all.length,355);assert.equal(new Set(all.map(v=>v.stableId)).size,355);assert.deepEqual(all.map(v=>v.sequence),Array.from({length:355},(_,i)=>i));r.close();
});
test('review: more than one group-validation chunk remains fully reachable through group pages',async()=>{
 const text=list(300).replace(/group-title="News"/g,(()=>{let i=0;return()=> 'group-title="Synthetic Group '+i+++'"';})());const data=await seed(text),r=Repository.create({indexedDB:data.db,keyRange:data.db.keyRange});let after=-1,groups=[];
 while(true){const p=await call(r,'getGroups',{type:'live',limit:17,afterSequence:after});groups.push(...p.items);after=p.afterSequence;if(p.done)break;assert(groups.length<=300);}
 assert.equal(groups.length,300);assert.equal(new Set(groups.map(g=>g.id)).size,300);r.close();
});
test('review: cancelled publication after the native commit still reports the committed catalog/URL pair',async t=>{
 const h=await app(t);let requested=false;
 h.db.afterCommit=tx=>{if([...(tx.changes.get('appState')||new Map()).values()].some(v=>v&&v.key==='active')){requested=true;h.context.__testAPI.cancel();}};
 h.respond(async()=>({ok:true,text:async()=>list(5)}));h.start(url('committed'));await h.settle();assert(requested);assert.equal(h.state.catalog.count,5);assert.equal(h.state.activeUrl,url('committed'));assert(h.el('sync-status').textContent.includes('Synchronisiert'));
});
