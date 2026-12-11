'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/catalog-repository'),Logos=require('../js/logo-loader'),Metrics=require('../js/performance-metrics');
const {model}=require('./helpers/idb-model'),{harness,until,tick}=require('./helpers/app-model');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,v)=>e?reject(e):resolve(v)));
const list=(n=300)=>'#EXTM3U\n'+Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" group-title="Fictional Group '+i%3+'",Fictional '+i+'\nhttps://streamx-test.invalid/fiction-'+i).join('\n');
const mixed='#EXTM3U\n#EXTINF:-1 group-title="Cinema Movies",Imaginary Film\nhttps://streamx-test.invalid/movie/film.mp4\n#EXTINF:-1 group-title="News",Fictional Live\nhttps://streamx-test.invalid/live/one.ts';
async function mixedApp(t){const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:mixed});r.close();const h=harness({db});t.after(()=>h.close());await h.settle();return h;}
async function app(t){const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:list()});r.close();const h=harness({db});t.after(()=>h.close());await h.settle();return h;}
const press=(h,code=13)=>{h.key(code);h.up(code);};
test('P2C regression: successful sync cannot overwrite newer overlay Live-group preference',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);let resolve;h.respond(()=>new Promise(r=>resolve=r));h.start('https://streamx-test.invalid/replacement');await until(()=>resolve);press(h,37);await until(()=>h.document.activeElement.parentNode.id==='overlay-groups');press(h,40);const chosen=h.document.activeElement.streamxRecord.id;press(h);await until(()=>h.document.activeElement.parentNode.id==='overlay-items');assert.equal(await call(h.repo,'getLiveGroup'),chosen);resolve({ok:true,text:async()=>list(360)});await h.settle();assert.equal(await call(h.repo,'getLiveGroup'),chosen);assert.equal(h.el('video').playCalls,1);
});
test('P2C regression: manual scroll preserves semantic focus rather than silently rebinding it',async t=>{
 const h=await app(t);h.items()[8].focus();const original=h.document.activeElement.streamxKey;h.el('items').scrollTop=5*52;h.el('items').emit('scroll');assert.equal(h.document.activeElement.streamxKey,original);h.el('items').scrollTop=50*52;h.el('items').emit('scroll');assert.equal(h.document.activeElement.streamxIndex,50);assert.equal(h.el('video').playCalls,0);
});
test('P2C regression: playback destroy removes control listeners and is idempotent',async t=>{
 const h=await app(t);h.context.__testAPI.playback.destroy();h.context.__testAPI.playback.destroy();for(const id of ['overlay-close','overlay-prev','overlay-next','overlay-settings'])assert.equal(h.el(id).listeners.filter(l=>l.type==='click').length,0,id);
});
test('P2C regression: a failed logo subscriber cannot strand queued jobs or other subscribers',()=>{
 const images=[],timers=new Set();const logos=Logos.create({image(){const img={};images.push(img);return img;},setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}});let delivered=0;logos.request('a','synthetic-a',{},()=>{throw Error('SYNTHETIC');});logos.request('b','synthetic-a',{},()=>delivered++);for(let i=0;i<5;i++)logos.request(i,'synthetic-'+i,{},()=>{});assert.doesNotThrow(()=>images[0].onload());assert.equal(delivered,1);assert.equal(images.length,4);logos.destroy();
});
test('P2C regression: unavailable image allocation yields a placeholder instead of throwing',()=>{
 const logos=Logos.create({image(){throw Error('SYNTHETIC');}});let delivered=0;assert.doesNotThrow(()=>logos.request('a','synthetic',{},image=>{assert.equal(image,null);delivered++;}));assert.equal(delivered,1);assert.equal(logos.stats().active,0);logos.destroy();
});
test('P2C regression: global search clear is reachable and does not open the native keyboard',async t=>{
 const h=await app(t);h.search('Fictional 1');await h.settle();h.el('search-focus').focus();press(h,39);assert.equal(h.document.activeElement.id,'search-clear');press(h);await h.settle();assert.equal(h.el('search').value,'');assert.equal(h.state.searchAll,undefined);assert.equal(h.document.activeElement.id,'search-focus');assert(h.el('search').classList.contains('hidden'));
});
test('P2C regression: Back cancels an unconfirmed search edit and keeps the last results',async t=>{
 const h=await app(t);h.search('Fictional 1');await h.settle();const rows=h.items().map(item=>item.streamxRecord.sequence);
 h.pointer(h.el('search-focus'));h.el('search').value='Fictional 2';h.el('search').emit('input');assert.deepEqual(h.items().map(item=>item.streamxRecord.sequence),rows);
 h.key(10009);await h.settle();assert.equal(h.el('search').value,'Fictional 1');assert.equal(h.el('search-focus').textContent,'Fictional 1');assert.deepEqual(h.items().map(item=>item.streamxRecord.sequence),rows);
});
test('P2C performance: core remote opens, scrolls, refreshes and leaves readable private-free metrics',async t=>{
 const h=await app(t);h.el('settings-btn').focus();press(h);h.advance(1300);h.pointer(h.el('metrics-btn'));assert.equal(h.context.__testAPI.remote.context(),'performance');assert.equal(h.document.activeElement.id,'metrics-panel');const before=h.el('metrics-panel').scrollTop;press(h,40);assert(h.el('metrics-panel').scrollTop>before);press(h);assert(/JS-Start bis bereit: \d/.test(h.el('metrics-panel').textContent));assert(h.el('metrics-panel').textContent.includes('Layoutprobe (kein Paint)'));assert(h.el('metrics-panel').textContent.includes('unbekannt'));assert(!/https?:|Fictional|stableId|playlistUrl/.test(h.el('metrics-panel').textContent));assert.equal(h.requests.length,0);press(h,10009);assert.equal(h.document.activeElement.id,'metrics-btn');press(h,10009);assert(h.el('settings').classList.contains('hidden'));
});
test('P2C performance: startup values survive ring eviction, synchronization and later queries',async t=>{
 const h=await app(t),before=JSON.stringify(h.context.StreamXMetrics.session.snapshot().startup),initial=JSON.parse(before);assert(initial['catalog.consistency']);assert(!initial['catalog.validation']);for(let i=0;i<400;i++){const m=h.context.StreamXMetrics.session,span=m.begin('dom.update');m.end(span,'ok',{nodes:1});}h.respond(async()=>({ok:true,text:async()=>list(360)}));h.start('https://streamx-test.invalid/replacement');await h.settle();const m=h.context.StreamXMetrics.session.snapshot();assert.equal(JSON.stringify(m.startup),before);assert(m.events.length<=256);assert.equal(m.totals['catalog.validation'].firstCounts.records,300);
});
test('P2C performance: formatter has fixed labels, rejects nonnumeric fields and distinguishes invalid timing',()=>{
 let now=10;const m=Metrics.create({now:()=>now});const h=m.begin('app.initialization');now=5;m.end(h,'ok',{records:1,url:'synthetic-secret'});m.freezeStartup();const text=Metrics.describe(m.snapshot(),{active:'synthetic-secret',queued:1,cache:2},{nodes:3});assert(text.includes('JS-Start bis bereit: unbekannt'));assert(!text.includes('synthetic-secret'));assert(text.includes('kein Paint'));assert(text.length<3500);
});
test('P2C resources: repeated group-boundary notifications retain one bounded toast timer',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);h.repo.getAdjacent=(o,cb)=>cb(null,{item:null});const before=h.timers.size;for(let i=0;i<1000;i++)h.key(40,{repeat:true});assert(h.timers.size<=before+1);assert.equal(h.el('video').playCalls,1);
});
test('P2C budgets: main and both overlay pools plus detached prepare nodes remain explicitly bounded',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);press(h);await h.settle();press(h,37);await h.settle();let prepared=false;const original=h.repo.sync;h.repo.sync=(input,cb)=>original({...input,prepare(view,done){input.prepare(view,(e,p)=>{if(!e){prepared=true;assert(p.itemNodes.length<=40);assert(p.groupNodes.length<=24);const stats=h.context.__testAPI.playback.stats();assert(h.context.__testAPI.lists.items.stats().nodes+stats.items.nodes<=80);assert(h.context.__testAPI.lists.groups.stats().nodes+stats.groups.nodes<=48);assert(p.itemNodes.length+stats.items.nodes+h.context.__testAPI.lists.items.stats().nodes<=120);}done(e,p);});}},cb);h.respond(async()=>({ok:true,text:async()=>list(360)}));h.start('https://streamx-test.invalid/replacement');await h.settle();assert(prepared);assert.equal(h.state.entries.length,0);assert.equal(h.el('video').playCalls,1);
});
test('P2C integration: failed sync with overlay leaves active pair and source intact',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);press(h);await h.settle();const catalog=h.state.catalog.catalogId,source=h.el('video').src,url=h.state.activeUrl,focus=h.document.activeElement.streamxKey;h.respond(async()=>({ok:true,text:async()=>''}));h.start('https://streamx-test.invalid/rejected');await h.settle();assert.equal(h.state.catalog.catalogId,catalog);assert.equal(h.state.activeUrl,url);assert.equal(h.el('video').src,source);assert.equal(h.document.activeElement.streamxKey,focus);assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');
});
test('P2C integration: actual controller listeners are removed without disturbing native input handlers',async t=>{
 const h=await app(t),before=h.document.listeners.length;h.context.__testAPI.remote.destroy();assert.equal(h.document.listeners.length,before-5);h.context.__testAPI.remote.destroy();assert.equal(h.document.listeners.length,before-5);
});
test('P2C regression: Back from Xtream episodes restores the parent series group and logical row',async t=>{
 const h=await app(t);h.state.local=false;h.state.catalog=null;h.state.view='series';h.state.xtream={host:'https://streamx-test.invalid',user:'synthetic',pass:'synthetic'};h.state.entries=[{id:'one',name:'Fictional Series One',group:'Group One',type:'series'},{id:'two',name:'Fictional Series Two',group:'Group Two',type:'series'}];h.respond(async()=>({ok:true,json:async()=>({episodes:{1:[{id:'fiction',title:'Fictional Episode'}]}})}));h.context.__testAPI.render();h.groups()[1].click();h.items()[0].focus();const parent=h.document.activeElement.streamxKey;press(h);await until(()=>h.state.episodeList);await h.settle();press(h,10009);await h.settle();assert.equal(h.state.category,'Group Two');assert.equal(h.document.activeElement.streamxKey,parent);
});
test('P2C regression: local search waits for confirmation and issues one global query',async t=>{
 const h=await app(t),before=h.calls.methods.query||0;h.advance(1300);h.pointer(h.el('search-focus'));for(let i=0;i<30;i++){h.el('search').value='Fictional '+i;h.el('search').emit('input');}await h.settle();assert.equal((h.calls.methods.query||0)-before,0);h.el('search').streamxFinish(true);await h.settle();assert.equal((h.calls.methods.query||0)-before,1);assert(h.items().every(b=>b.streamxRecord.name.includes('29')));assert.equal(h.el('search-clear').disabled,false);
});
test('P2C performance: numeric playlist-start counter is zero on restored startup and one on deliberate sync',async t=>{
 const h=await app(t);assert.equal(h.requests.length,0);assert(Metrics.describe(h.context.StreamXMetrics.session.snapshot()).includes('Playlist-Downloadstarts (App): 0'));h.respond(async()=>({ok:true,text:async()=>list(360)}));h.start('https://streamx-test.invalid/replacement');await h.settle();assert.equal(h.requests.length,1);assert.equal(h.context.StreamXMetrics.session.snapshot().totals['playlist.request'].counts.requests,1);
});
test('P2C regression: reverse group boundary retains first Live group after preceding movie records',async t=>{
 const h=await mixedApp(t),group=h.state.groupId;h.groups()[0].focus();press(h,38);await h.settle();assert.equal(h.groups().length,1);assert.equal(h.groups()[0].streamxRecord.id,group);assert.equal(h.state.entries.length,0);
});
test('P2C regression: reverse sender boundary after reconcile cannot lose the only positive-sequence Live entry',async t=>{
 const h=await mixedApp(t);h.items()[0].focus();const key=h.document.activeElement.streamxKey;h.respond(async()=>({ok:true,text:async()=>mixed}));h.start('https://streamx-test.invalid/replacement');await h.settle();h.items()[0].focus();press(h,38);await h.settle();assert.equal(h.items().length,1);assert.equal(h.items()[0].streamxKey,key);assert(h.el('page-prev').disabled);
});
