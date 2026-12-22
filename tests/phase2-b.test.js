'use strict';
// Host behavioral models only: no TV, native IDB/decoder or real logo requests.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Logos=require('../js/logo-loader'),Remote=require('../js/remote-controller'),R=require('../js/catalog-repository');
const Data=require('../js/list-data');
const {model}=require('./helpers/idb-model'),{harness,until,tick}=require('./helpers/app-model');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,v)=>e?reject(e):resolve(v)));
const source='https://streamx-test.invalid/synthetic-source';
const playlist=(n,groups=1,logos=false)=>'#EXTM3U\n'+Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" '+(logos?'tvg-logo="https://images.streamx-test.invalid/'+i+'.png" ':'')+'group-title="Fictional Group '+i%groups+'",Fictional '+i+'\nhttps://streamx-test.invalid/stream-'+i).join('\n');
async function seed(n=300,groups=1,logos=false){const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:source,text:playlist(n,groups,logos)});r.close();return {db};}
async function app(t,n=300,groups=1,options={}){const h=harness({...await seed(n,groups,options.logos),...options});t.after(()=>h.close());await h.settle();return h;}
const press=(h,code=13)=>{h.key(code);h.up(code);};
const buttons=(h,id)=>h.el(id).children.filter(b=>b.tagName==='BUTTON'&&!b.disabled);
const snapshot=h=>{const v=h.el('video');return {src:v.src,writes:v.srcWrites,plays:v.playCalls,pauses:v.pauseCalls,loads:v.loadCalls,time:v.currentTime};};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function logoModel(){let clock=0,serial=0;const images=[],timers=new Map();const loader=Logos.create({now:()=>clock,image(){const img={onload:null,onerror:null,src:null};images.push(img);return img;},setTimeout(fn,ms){timers.set(++serial,{fn,at:clock+ms});return serial;},clearTimeout(id){timers.delete(id);}});return {loader,images,timers,advance(ms){clock+=ms;for(const [id,t]of [...timers])if(t.at<=clock){timers.delete(id);t.fn();}}};}

test('P2B logos: 3 active, 40 queued, dedup and numeric-only stats',()=>{
 const m=logoModel();for(let i=0;i<1000;i++)m.loader.request(i,'https://images.streamx-test.invalid/'+i,{},()=>{});assert.equal(m.images.length,3);assert.equal(m.loader.stats().queued,40);assert(!JSON.stringify(m.loader.stats()).includes('https:'));m.loader.destroy();assert.equal(m.timers.size,0);
});
test('P2B logos: same URL shares one job and bounded positive cache',()=>{
 const m=logoModel();let delivered=0;for(let i=0;i<30;i++)m.loader.request(i,'same-synthetic-logo',{},img=>{if(img)delivered++;});assert.equal(m.images.length,1);m.images[0].onload();assert.equal(delivered,30);m.loader.request(31,'same-synthetic-logo',{},img=>assert(img));assert.equal(m.images.length,1);assert.equal(m.loader.stats().hits,1);m.loader.destroy();
});
test('P2B logos: negative LRU, 64 entry budget and eviction',()=>{
 const m=logoModel();for(let i=0;i<70;i++){m.loader.request(i,'synthetic-'+i,{},()=>{});m.images.at(-1).onerror();}assert.equal(m.loader.stats().cache,64);const n=m.images.length;m.loader.request(1,'synthetic-69',{},img=>assert.equal(img,null));assert.equal(m.images.length,n);m.loader.request(2,'synthetic-0',{},()=>{});assert.equal(m.images.length,n+1);m.loader.destroy();
});
test('P2B logos: timeout retains real slots, circuit stops and terminal event can recover',()=>{
 const m=logoModel();for(let i=0;i<43;i++)m.loader.request(i,'synthetic-'+i,{},()=>{});m.advance(9000);assert.equal(m.loader.stats().active,3);assert.equal(m.loader.stats().timeouts,3);assert.equal(m.images.length,3);m.images[0].onerror();assert.equal(m.images.length,4);assert.equal(m.loader.stats().active,3);m.loader.destroy();
});
test('P2B logos: release/context discard stale subscribers and queued jobs',()=>{
 const m=logoModel(),binding={};let stale=0;m.loader.request('first','one',binding,()=>stale++);m.loader.release(binding);m.images[0].onload();assert.equal(stale,0);for(let i=0;i<10;i++)m.loader.request(i,'other-'+i,{},()=>stale++);m.loader.clearContext();assert.equal(m.loader.stats().queued,0);for(const img of m.images)if(img.onload)img.onload();assert.equal(stale,0);m.loader.destroy();
});
test('P2B logos: destroyed scheduler ignores late network callbacks and clears timers',()=>{
 const m=logoModel();let count=0;m.loader.request('a','synthetic',{},()=>count++);const late=m.images[0].onload;m.loader.destroy();late();assert.equal(count,0);assert.equal(m.timers.size,0);
});
test('P2B remote: optional keys only from successful supported-key registration',()=>{
 const registered=[],keys=Remote.register({getSupportedKeys:()=>[{name:'ChannelUp',code:427},{name:'VolumeUp',code:447},{name:'MediaPlayPause',code:10252},{name:'Home',code:999}],registerKey(name){registered.push(name);if(name==='MediaPlayPause')throw Error('SYNTHETIC');}});assert.deepEqual(registered,['ChannelUp','MediaPlayPause']);assert.deepEqual(keys,{427:'ChannelUp'});assert.deepEqual(Remote.register({}),{});
});
test('P2B remote: single OK, held OK and trailing native clicks keep original gesture after focus change',async t=>{
 const h=await app(t);h.items()[0].focus();h.key(13);assert.equal(h.el('video').playCalls,1);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');for(let i=0;i<50;i++)h.key(13,{repeat:true});h.nativeClick(h.el('video'));h.up();h.nativeClick(h.el('overlay-close'));assert.equal(h.el('video').playCalls,1);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');
});
test('P2B remote: separate deliberate OK opens sender overlay, missing/late keyup recovers conservatively',async t=>{
 const h=await app(t);h.items()[0].focus();h.key(13);h.advance(1300);h.key(13);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.equal(h.document.activeElement.streamxKey,h.state.selected.stableId);h.up();h.nativeClick(h.document.activeElement);assert.equal(h.el('video').playCalls,1);h.advance(1300);press(h);assert.equal(h.el('video').playCalls,1);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');
});
test('P2B remote: held gesture cannot activate rebound row or newly focused group',async t=>{
 const h=await app(t,300,3);h.groups()[1].focus();h.key(13);await h.settle();const group=h.state.groupId;h.items()[0].focus();h.key(13,{repeat:true});h.nativeClick(h.document.activeElement);assert.equal(h.el('video').playCalls,0);assert.equal(h.state.groupId,group);h.up();h.advance(501);h.pointer(h.items()[0]);assert.equal(h.el('video').playCalls,1);
});
test('P2B remote: text proxy opens only on OK; native input, IME and system-owned keys remain editable',async t=>{
 const h=await app(t);h.el('search-focus').focus();assert.equal(h.key(13).defaultPrevented,true);assert.equal(h.document.activeElement,h.el('search'));h.up();
 for(const code of [8,37,38,39,40,229,447,448,449,999,10182])assert.equal(h.key(code).defaultPrevented,false,'code '+code);
 h.el('search').emit('compositionstart');assert.equal(h.key(13).defaultPrevented,false);assert.equal(h.document.activeElement,h.el('search'));h.el('search').emit('compositionend');
 assert.equal(h.key(40).defaultPrevented,false);assert.equal(h.document.activeElement,h.el('search'));
 assert.equal(h.key(13).defaultPrevented,true);h.up();assert.equal(h.document.activeElement,h.el('search-focus'));
});
test('P2B remote: horizontal tabs reach settings with core arrows and native fields remain editable',async t=>{
 const h=await app(t);h.el('close-settings').rect={left:700,top:0,width:100,height:50};h.el('playlist-url-focus').rect={left:300,top:100,width:200,height:50};h.el('load-playlist').rect={left:520,top:100,width:100,height:50};
 h.document.querySelectorAll('.nav-btn')[2].focus();press(h,39);assert.equal(h.document.activeElement,h.el('search-btn'));press(h,39);assert.equal(h.document.activeElement,h.el('settings-btn'));press(h);assert.equal(h.context.__testAPI.remote.context(),'settings');press(h,39);assert.equal(h.document.activeElement,h.el('load-playlist'));press(h,37);assert.equal(h.document.activeElement,h.el('playlist-url-focus'));press(h,10009);assert.equal(h.document.activeElement,h.el('settings-btn'));
});
test('Phase 5B remote: settings arrows follow visible rows without activating actions',async t=>{
 const h=await app(t),api=h.context.__testAPI;h.el('settings-btn').focus();press(h);
 const category=h.document.querySelectorAll('[data-settings-category]')[1];category.focus();press(h);h.advance(501);
 const ids=['close-settings','xtream-host-focus','xtream-user-focus','xtream-pass-focus','load-xtream'];
 const rects=[[700,0],[300,100],[450,105],[600,110],[300,200]];
 ids.forEach((id,i)=>{h.el(id).rect={left:rects[i][0],top:rects[i][1],width:100,height:50};});
 const host=h.el(ids[1]),user=h.el(ids[2]),pass=h.el(ids[3]),load=h.el(ids[4]);host.focus();
 let activations=0;[host,user,pass,load].forEach(el=>el.addEventListener('click',()=>activations++));
 press(h,39);assert.equal(h.document.activeElement,user);press(h,39);assert.equal(h.document.activeElement,pass);press(h,39);assert.equal(h.document.activeElement,pass);
 press(h,40);assert.equal(h.document.activeElement,load);press(h,40);assert.equal(h.document.activeElement,load);press(h,38);assert.equal(h.document.activeElement,host);
 user.disabled=true;press(h,39);assert.equal(h.document.activeElement,pass);press(h,37);assert.equal(h.document.activeElement,host);press(h,37);assert.equal(h.document.activeElement,category);
 assert.equal(activations,0);assert.equal(api.remote.context(),'settings');
});
test('Phase 5C remote: rail focus selects exactly one panel without activating actions',async t=>{
 const h=await app(t),categories=Array.from(h.document.querySelectorAll('[data-settings-category]')),panels=Array.from(h.document.querySelectorAll('[data-settings-panel]'));
 h.el('settings-btn').focus();press(h);
 let activations=0;h.document.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>activations++));
 function selected(name){
  assert.equal(h.document.activeElement,categories[['playlist','xtream','storage','about'].indexOf(name)]);
  assert.deepEqual(panels.filter(panel=>!panel.classList.contains('hidden')).map(panel=>panel.getAttribute('data-settings-panel')),[name]);
  assert.equal(categories.filter(button=>button.getAttribute('aria-pressed')==='true').length,1);
  assert.equal(categories.find(button=>button.getAttribute('aria-pressed')==='true').getAttribute('data-settings-category'),name);
 }
 categories[0].focus();selected('playlist');
 h.key(40);h.up(40);selected('xtream');
 h.key(40);h.key(40,{repeat:true});h.key(40,{repeat:true});h.key(40,{repeat:true});h.up(40);selected('about');
 press(h,39);assert.equal(h.document.activeElement,h.el('close-settings'),'empty About panel has a Right return target');
 press(h,37);selected('about');
 categories[1].focus();selected('xtream');press(h,39);assert.equal(h.document.activeElement,h.el('xtream-host-focus'));
 press(h,37);selected('xtream');
 assert.equal(activations,0);assert.equal(h.native.calls.filter(call=>call==='open').length,0);
});
test('Phase 5C remote: late diagnostics stay scoped and do not steal category focus',async t=>{
 const h=await app(t),categories=h.document.querySelectorAll('[data-settings-category]'),panels=h.document.querySelectorAll('[data-settings-panel]');
 h.el('settings-btn').focus();press(h);categories[2].focus();
 let complete;h.repo.storageInfo=callback=>{complete=callback;return{cancel(){}};};
 h.el('storage-info').focus();press(h);
 assert.equal(typeof complete,'function');
 press(h,37);assert.equal(h.document.activeElement,categories[2]);
 press(h,40);assert.equal(h.document.activeElement,categories[3]);
 complete(null,{complete:false,status:'deadline',generations:1,entries:19,groups:3,bytes:2048});
 assert.equal(h.document.activeElement,categories[3]);
 assert.deepEqual(Array.from(panels).filter(panel=>!panel.classList.contains('hidden')).map(panel=>panel.getAttribute('data-settings-panel')),['about']);
 assert(h.el('storage-status').textContent.includes('Gezählte Einträge: 19'));
 press(h,38);assert.equal(h.document.activeElement,categories[2]);
 assert.deepEqual(Array.from(panels).filter(panel=>!panel.classList.contains('hidden')).map(panel=>panel.getAttribute('data-settings-panel')),['storage']);
 assert(h.el('storage-status').textContent.includes('unvollständig: Zeitlimit'));
});
test('Phase 5C remote: settings close and reopen during sync preserve the operation lock',async t=>{
 const h=await app(t);h.el('settings-btn').focus();press(h);
 let release;h.respond(()=>new Promise(resolve=>{release=resolve;}));
 h.el('load-playlist').focus();press(h);
 await until(()=>typeof release==='function');
 assert(h.el('load-playlist').disabled);assert(!h.el('settings-cancel').disabled);
 const resets=h.calls.methods.resetCatalog||0;
 h.el('settings').querySelector('[data-settings-category="storage"]').focus();
 h.el('catalog-reset').click();h.el('reset-yes').click();
 assert.equal(h.calls.methods.resetCatalog||0,resets,'synthetic confirmation during sync cannot reset the host catalog');
 press(h,10009);assert(h.el('settings').classList.contains('hidden'));
 assert.equal(h.calls.methods.sync,1,'closing settings does not cancel sync');
 h.el('settings-btn').focus();press(h);
 assert(!h.el('settings').classList.contains('hidden'));assert(!h.document.activeElement.disabled);
 release({ok:true,text:async()=>'#EXTM3U\n#EXTINF:-1 group-title="Synthetic",Fictional Replacement\nhttps://streamx-test.invalid/replacement.ts'});
 await h.settle();
 assert.equal(h.calls.methods.resetCatalog||0,resets);assert.equal(h.state.catalog.count,1);
 assert(!h.el('settings').classList.contains('hidden'));assert(!h.document.activeElement.disabled);
});
test('Phase 5B remote: resume dialog arrows only move among enabled actions',async t=>{
 const h=await app(t);h.state.local=false;h.state.view='movies';h.state.entries=[{stableId:'fictional:resume',url:'https://streamx-test.invalid/film',type:'movies',name:'Fictional Film',group:'Fiction'}];
 h.context.__testAPI.render();const record=h.items()[0].streamxRecord;h.context.__testAPI.resumeHistory.save(record,30000,120000);h.items()[0].focus();press(h);h.advance(1300);press(h);
 assert.equal(h.context.__testAPI.remote.context(),'resume-dialog');assert.equal(h.document.activeElement.id,'vod-continue');
 const before=h.native.calls.filter(c=>c==='open').length;
 press(h,40);assert.equal(h.document.activeElement.id,'vod-continue');h.el('vod-restart').disabled=true;press(h,39);assert.equal(h.document.activeElement.id,'vod-cancel');press(h,39);assert.equal(h.document.activeElement.id,'vod-cancel');
 assert.equal(h.native.calls.filter(c=>c==='open').length,before);press(h);assert.equal(h.context.__testAPI.remote.context(),'movie-detail');assert.equal(h.native.calls.filter(c=>c==='open').length,before);
});
test('P2B live: 150 channel steps cross repository windows without materializing group; boundaries never wrap',async t=>{
 const h=await app(t,155,1),v=h.el('video');h.items()[0].focus();press(h);const started=performance.now();for(let i=1;i<=150;i++){press(h,40);await h.settle();assert.equal(h.state.selected.sequence,i);}const old=v.src;press(h,38);await h.settle();assert.equal(h.state.selected.sequence,149);for(let i=150;i<155;i++){press(h,40);await h.settle();}assert.equal(h.state.selected.sequence,154);const end=snapshot(h);press(h,40);await h.settle();assert.deepEqual(snapshot(h),end);assert(h.el('toast').textContent.includes('Gruppenende'));assert.equal(h.state.entries.length,0);assert(h.context.__testAPI.cache().entries<=300);assert.notEqual(v.src,old);console.log('P2B_PERF '+JSON.stringify({channelSteps:156,hostRoundtripMs:+(performance.now()-started).toFixed(3),mainRows:h.items().length,overlayRows:h.context.__testAPI.playback.stats().items.nodes}));
});
test('P2B live: previous at start stays in real group and never wraps into another',async t=>{
 const h=await app(t,100,2);h.items()[0].focus();press(h);const old=snapshot(h);press(h,38);await h.settle();assert.deepEqual(snapshot(h),old);assert(h.el('toast').textContent.includes('Gruppenanfang'));press(h,40);await h.settle();assert.equal(h.state.selected.sequence,2);
});
test('P2B live: late adjacent answer cannot retune after return to overview',async t=>{
 const h=await app(t),original=h.repo.getAdjacent;let reply;h.repo.getAdjacent=(o,cb)=>original(o,(...a)=>{reply=()=>cb(...a);});h.items()[0].focus();press(h);const old=snapshot(h);press(h,40);await until(()=>reply);press(h,10009);reply();await h.settle();assert.deepEqual(snapshot(h),old);assert.equal(h.context.__testAPI.remote.context(),'items');
});
test('P2B live: repeated arrows coalesce pending channel queries to one latest demand',async t=>{
 const h=await app(t),original=h.repo.getAdjacent,replies=[];let calls=0;h.repo.getAdjacent=(o,cb)=>{calls++;original(o,(...a)=>replies.push(()=>cb(...a)));};h.items()[0].focus();press(h);h.key(40);await until(()=>replies.length===1);for(let i=0;i<100;i++)h.key(40,{repeat:true});assert.equal(calls,1);replies[0]();await until(()=>replies.length===2);assert.equal(calls,2);replies[1]();await h.settle();assert.equal(h.state.selected.sequence,2);
});
test('P2B overlays: opening/focus/group confirmation/Back never reload or pause video',async t=>{
 const h=await app(t,300,3);h.items()[3].focus();press(h);const old=snapshot(h),playing=h.state.selected.stableId;press(h);await h.settle();assert.equal(h.document.activeElement.streamxKey,playing);for(let i=0;i<20;i++)h.key(40,{repeat:true});assert.deepEqual(snapshot(h),old);press(h,37);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'group-overlay');assert.equal(h.document.activeElement.streamxRecord.id,h.state.selected.groupId);press(h,40);press(h);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.deepEqual(snapshot(h),old);assert.notEqual(h.document.activeElement.streamxRecord.groupId,h.state.selected.groupId);press(h,10009);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');press(h,40);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.deepEqual(snapshot(h),old);press(h);assert.equal(h.el('video').playCalls,old.plays+1);
});
test('P2B overlays: group Back restores previous sender overlay and logical focus',async t=>{
 const h=await app(t);h.items()[2].focus();press(h);press(h);await h.settle();for(let i=0;i<4;i++)press(h,40);const key=h.document.activeElement.streamxKey,old=snapshot(h);press(h,37);await h.settle();press(h,10009);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.equal(h.document.activeElement.streamxKey,key);assert.deepEqual(snapshot(h),old);
});
test('P2B overlays: full forward/back traversal recycles rows, preserves records and current highlight',async t=>{
 const h=await app(t,350);h.items()[0].focus();press(h);press(h);await h.settle();for(let i=1;i<=230;i++){h.key(40,{repeat:true});if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,i);}for(let i=229;i>=0;i--){h.key(38,{repeat:true});if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,i);}assert(h.document.activeElement.classList.contains('selected'));assert.equal(h.el('video').playCalls,1);assert(buttons(h,'overlay-items').length<=40);assert(h.items().length+buttons(h,'overlay-items').length<=80);
});
test('P2B overlays: group windows traverse in both directions without aggregate entries or retune',async t=>{
 const h=await app(t,130,130);h.items()[0].focus();press(h);const old=snapshot(h);press(h,37);await h.settle();for(let i=1;i<125;i++){press(h,40);if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.firstSequence,i);}for(let i=123;i>=0;i--){press(h,38);if(h.context.__testAPI.busy())await h.settle();assert.equal(h.document.activeElement.streamxRecord.firstSequence,i);}assert.deepEqual(snapshot(h),old);assert(buttons(h,'overlay-groups').length<=24);assert(buttons(h,'overlay-groups').every(b=>b.textContent!=='Alle'));
});
test('P2B overlays: late group/window results cannot reopen closed overlay',async t=>{
 const h=await app(t),original=h.repo.getGroup;let reply;h.repo.getGroup=(o,cb)=>original(o,(...a)=>{reply=()=>cb(...a);});h.items()[0].focus();press(h);press(h,37);await until(()=>reply);press(h,10009);reply();await h.settle();assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');assert(h.el('playback-overlay').classList.contains('hidden'));assert.equal(h.el('video').playCalls,1);
});
test('P2B info: exact relative group position uses indexed count, not global sequence; unavailable quality omitted',async t=>{
 const h=await app(t,100,3);h.items()[3].focus();press(h);const old=snapshot(h);press(h,39);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'info-overlay');assert(h.el('playback-details').textContent.includes('4 / 34'));assert(!/HD|bitrate|1080|codec|EPG/i.test(h.el('playback-details').textContent));assert.deepEqual(snapshot(h),old);press(h,10009);assert.equal(h.document.activeElement,h.el('video'));
});
test('P2B info: actual dimensions displayed, timeout hides info without reinitializing player',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);h.el('video').videoWidth=1280;h.el('video').videoHeight=720;const old=snapshot(h);press(h,39);await h.settle();assert(h.el('playback-details').textContent.includes('1280'));await delay(4050);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');assert(h.el('playback-info').classList.contains('hidden'));assert.equal(h.document.activeElement,h.el('video'));assert.deepEqual(snapshot(h),old);
});
test('P2B repository: position metadata is read-only and rejects mismatched anchors/generations',async()=>{
 const {db}=await seed(100,3),r=R.create({indexedDB:db,keyRange:db.keyRange});const groups=(await call(r,'getGroups',{type:'live'})).items,entries=(await call(r,'query',{type:'live',groupId:groups[1].id})).items,before=db.metrics.commits;const p=await call(r,'getPosition',{type:'live',groupId:groups[1].id,stableId:entries[4].stableId});assert.equal(p.position,5);assert.equal(p.total,33);await assert.rejects(call(r,'getPosition',{type:'live',groupId:groups[0].id,stableId:entries[4].stableId}),{code:'REPO_ANCHOR_INVALID'});await assert.rejects(call(r,'getPosition',{type:'live',groupId:groups[1].id,stableId:entries[4].stableId,catalogId:'wrong'}),{code:'REPO_STALE_PAGE'});assert(db.metrics.commits>=before);r.close();
});
test('P2B VOD: known-duration debounced seek preserves 1s inset; explicit controls never zap',async t=>{
 const h=await app(t);h.state.local=false;h.state.view='movies';h.state.entries=[{name:'Imaginary Film',group:'Fictional Films',type:'movies',url:'https://streamx-test.invalid/movie'}];h.context.__testAPI.render();h.items()[0].focus();press(h);assert.equal(h.native.calls.filter(x=>x==='open').length,0);h.advance(1300);h.el('detail-play').focus();press(h);const v=h.el('video');v.currentTime=20;const old=snapshot(h);press(h,39);await delay(220);assert.equal(v.currentTime,20);v.seekable={length:1,start:()=>10,end:()=>35};press(h,10009);press(h,39);await delay(220);assert.equal(v.currentTime,34);h.el('vod-progress').focus();press(h,37);await delay(220);assert.equal(v.currentTime,19);press(h,38);await h.settle();assert.equal(v.srcWrites,old.writes);assert.equal(h.state.selected.type,'movies');h.context.__testAPI.player.pause();assert(v.paused);press(h,10009);press(h,10009);assert(v.paused);assert.equal(h.document.activeElement.id,'detail-play');press(h,10009);assert.equal(h.document.activeElement.streamxKey,h.state.selected.stableId);
});

test('P2B errors: native failure releases source; dismiss restores focus without reopening',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);const old=snapshot(h);h.el('video').emit('error',{message:'synthetic-sensitive-error'});assert.equal(h.context.__testAPI.remote.context(),'error-dialog');assert.equal(h.document.activeElement,h.el('dismiss-error'));press(h,10009);assert.equal(h.document.activeElement,h.el('video'));assert.equal(h.native.state,'NONE');assert.equal(h.el('video').playCalls,old.plays);assert(!h.el('playback-error').textContent.includes('synthetic-sensitive-error'));
});
test('P2B sync: commit with fullscreen keeps player descriptor and source intact',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);const old=snapshot(h),descriptor=h.context.__testAPI.playback.current();h.respond(async()=>({ok:true,text:async()=>playlist(350)}));h.start('https://streamx-test.invalid/new-source');await h.settle();assert.equal(h.state.catalog.count,350);assert.deepEqual(snapshot(h),old);assert.equal(h.context.__testAPI.playback.current(),descriptor);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');press(h,40);await h.settle();assert.equal(h.state.selected.sequence,1);
});
test('P2B sync: open overlay refreshes generation without stealing focus into background or retuning',async t=>{
 const h=await app(t);h.items()[2].focus();press(h);press(h);await h.settle();press(h,40);const key=h.document.activeElement.streamxKey,old=snapshot(h);h.respond(async()=>({ok:true,text:async()=>playlist(350)}));h.start('https://streamx-test.invalid/new-source');await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.equal(h.document.activeElement.streamxKey,key);assert.equal(h.document.activeElement.parentNode,h.el('overlay-items'));assert.deepEqual(snapshot(h),old);assert(buttons(h,'overlay-items').every(b=>b.streamxRecord.catalogId===h.state.catalog.catalogId));
});
test('P2B sync: failed synchronization and missing anchor preserve playback without automatic retune',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);const old=snapshot(h),id=h.state.catalog.catalogId;h.respond(async()=>({ok:false}));h.start('https://streamx-test.invalid/rejected');await h.settle();assert.equal(h.state.catalog.catalogId,id);assert.deepEqual(snapshot(h),old);h.repo.getAdjacent=(o,cb)=>cb({code:'REPO_ANCHOR_INVALID'});press(h,40);await h.settle();assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');assert.deepEqual(snapshot(h),old);
});
test('P2B metrics: numeric-only remote/overlay/channel/logo measurements never include identities',async t=>{
 const h=await app(t,100,1,{logos:true});await delay(65);h.items()[0].focus();press(h);press(h);await h.settle();await delay(65);const m=h.context.StreamXMetrics.session.snapshot();for(const name of ['remote.response','overlay.build','channel.change','logo.queue','logo.load'])assert(m.totals[name],name);assert(!/https?:|Fictional|stableId|groupId|token/.test(JSON.stringify(m)));assert(m.events.length<=256);console.log('P2B_METRICS '+JSON.stringify(Object.fromEntries(['remote.response','overlay.build','channel.change','logo.queue','logo.load'].map(k=>[k,m.totals[k]]))));
});
test('P2B logos: viewport-only requests and stale recycled row responses never paint wrong logos',async t=>{
 const h=await app(t,300,3,{logos:true,manualImages:true});await delay(60);assert.equal(h.images.length,3);const old=h.images.slice(),oldBindings=h.items().map(b=>b.streamxBinding);h.groups()[1].click();await h.settle();await delay(60);for(const img of old)if(img.onload)img.onload();await tick();assert(h.context.__testAPI.logos.stats().queued<=40);assert(h.context.__testAPI.logos.stats().active<=3);for(const row of h.items()){assert(!row.logoPart.children.some(img=>old.includes(img)));if(row.logoPart.children.length)assert.equal(row.logoPart.children[0].src,row.streamxRecord.logo);}assert(h.images.length<300);assert(h.items().every((b,i)=>b.streamxBinding!==oldBindings[i]));
});
test('P2B release: new public modules wired before app, native controls removed, identity unchanged',()=>{
 const html=fs.readFileSync('index.html','utf8'),manifest=fs.readFileSync('config.xml','utf8');for(const name of ['logo-loader','remote-controller','playback-ui'])assert(html.indexOf('js/'+name+'.js')<html.indexOf('src="app.js"'));assert(!/<video[^>]*\bcontrols\b/.test(html));assert.equal((html.match(/<object\b/g)||[]).length,1);assert(manifest.includes('version="1.4.2"'));assert(!manifest.includes('unlimitedstorage'));assert(fs.readFileSync('.github/workflows/validate.yml','utf8').includes('tests/phase2-b.test.js'));
});
test('P2B sessions: indexed group windows and relative positions have strict anchors in both directions',()=>{
 const s=Data.session(Array.from({length:50000},(_,i)=>({name:'Fictional '+i,group:'Group '+i%2000})));
 const a=s.groupWindow(null,'next',50),b=s.groupWindow(a.nextAnchor,'next',50),back=s.groupWindow(b.items[0].firstSequence,'prev',50);assert.equal(a.items.length,50);assert.deepEqual(back.items.map(g=>g.id),a.items.map(g=>g.id));assert.equal(s.position('Group 3',4003).position,3);assert.equal(s.position('Group 3',4003).total,25);assert.equal(s.position('Group 3',4004),null);assert.equal(s.getGroup('missing'),null);
});
test('P2B live: returning from a channel beyond the initial data window restores its logical row',async t=>{
 const h=await app(t,300);h.items()[0].focus();press(h);h.repo.getAdjacent=(o,cb)=>h.repo.query({type:'live',groupId:o.groupId,afterSequence:149,limit:1},(e,p)=>cb(e,p&&{item:p.items[0]}));press(h,40);await h.settle();assert.equal(h.state.selected.sequence,150);const old=snapshot(h);press(h,10009);await h.settle();assert.equal(h.document.activeElement.streamxKey,h.state.selected.stableId);assert.deepEqual(snapshot(h),old);assert.equal(h.context.__testAPI.remote.context(),'items');
});
test('P2B live: overlay group preference survives a restart and overview restores that group',async t=>{
 const h=await app(t,100,2);h.items()[0].focus();press(h);const old=snapshot(h);press(h,37);await h.settle();press(h,40);const chosen=h.document.activeElement.streamxRecord.id;press(h);await h.settle();press(h,10009);press(h,10009);await h.settle();assert.equal(h.state.groupId,chosen);assert.deepEqual(snapshot(h),old);const next=harness({db:h.db,store:h.store});t.after(()=>next.close());await next.settle();assert.equal(next.state.groupId,chosen);assert.equal(next.requests.length,0);
});
test('P2B Xtream: live fullscreen neighbor/group overlays reuse session index; new provider resets old playback mode',async t=>{
 const data={get_live_categories:[{category_id:1,category_name:'Fictional One'},{category_id:2,category_name:'Fictional Two'}],get_live_streams:Array.from({length:260},(_,i)=>({stream_id:i+1,name:'Fictional '+i,category_id:i%2+1}))};
 const h=harness({fetch:async url=>({ok:true,json:async()=>data[new URL(url).searchParams.get('action')]||{user_info:{auth:1}}})});t.after(()=>h.close());await h.settle();h.el('xtream-host').value=source;h.el('xtream-user').value='synthetic';h.el('xtream-pass').value='synthetic';h.el('load-xtream').click();await h.settle();h.items()[0].focus();press(h);press(h,40);await h.settle();assert.equal(h.state.selected.sequence,2);const old=snapshot(h);press(h);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,2);press(h,37);await h.settle();press(h,40);press(h);await h.settle();assert.deepEqual(snapshot(h),old);assert.equal(h.document.activeElement.streamxRecord.sequence,1);press(h);assert.equal(h.state.selected.sequence,1);h.advance(1300);h.el('load-xtream').click();await h.settle();assert.equal(h.context.__testAPI.playback.context(),null);assert(!h.el('app').classList.contains('playing-fullscreen'));assert.equal(h.el('video').src,'');
});
test('P2B media: optional seek/channel/PlayPause respect live versus VOD and settings ownership',async t=>{
 const keys=[{name:'ChannelUp',code:427},{name:'ChannelDown',code:428},{name:'MediaPlayPause',code:10252},{name:'ColorF3Blue',code:406}];const h=await app(t,100,1,{beforeStart(c){c.tizen={tvinputdevice:{getSupportedKeys:()=>keys,registerKey(){}}};}});h.items()[0].focus();press(h);press(h,427);await h.settle();assert.equal(h.state.selected.sequence,1);press(h,428);await h.settle();assert.equal(h.state.selected.sequence,0);press(h,10252);assert(h.el('video').paused);press(h,10252);assert(!h.el('video').paused);press(h,406);const old=snapshot(h);assert.equal(h.context.__testAPI.remote.context(),'settings');assert.equal(h.key(427).defaultPrevented,false);assert.deepEqual(snapshot(h),old);press(h,10009);assert.equal(h.document.activeElement.id,'video');
});
test('P2B sync: deliberate core remote settings/commit while fullscreen keeps video and returns focus',async t=>{
 const h=await app(t);h.el('playlist-url-focus').rect={left:300,top:100,width:200,height:50};h.el('load-playlist').rect={left:520,top:100,width:100,height:50};h.items()[0].focus();press(h);const old=snapshot(h);press(h);await h.settle();press(h,38);await h.settle();assert.equal(h.document.activeElement.id,'overlay-close');press(h,39);assert.equal(h.document.activeElement.id,'overlay-settings');press(h);h.el('playlist-url').value='https://streamx-test.invalid/changed';h.respond(async()=>({ok:true,text:async()=>playlist(350)}));press(h,39);assert.equal(h.document.activeElement.id,'load-playlist');press(h);await h.settle();assert.equal(h.state.catalog.count,350);assert.deepEqual(snapshot(h),old);assert.equal(h.context.__testAPI.remote.context(),'settings');assert.equal(h.document.activeElement.id,'load-playlist');press(h,10009);assert.equal(h.document.activeElement.id,'overlay-settings');press(h,10009);assert.equal(h.context.__testAPI.remote.context(),'live-fullscreen');assert.equal(h.document.activeElement.id,'video');
});
test('P2B sync: an open group overlay follows the committed generation without reloading playback',async t=>{
 const h=await app(t,100,2);h.items()[0].focus();press(h);const old=snapshot(h);press(h,37);await h.settle();h.respond(async()=>({ok:true,text:async()=>playlist(200,2)}));h.start('https://streamx-test.invalid/replacement');await h.settle();assert.equal(h.context.__testAPI.remote.context(),'group-overlay');assert.equal(h.document.activeElement.parentNode.id,'overlay-groups');assert.deepEqual(snapshot(h),old);assert.equal(buttons(h,'overlay-groups')[0].streamxRecord.count,100);
});
test('P2B focus: late overlay data cannot steal focus from an open settings dialog',async t=>{
 const h=await app(t),original=h.repo.readWindow;let reply;h.repo.readWindow=(o,cb)=>original(o,(...a)=>{reply=()=>cb(...a);});h.items()[0].focus();press(h);press(h);await until(()=>reply);h.advance(1300);h.pointer(h.el('overlay-settings'));assert.equal(h.document.activeElement.id,'playlist-url-focus');reply();await h.settle();assert.equal(h.context.__testAPI.remote.context(),'settings');assert.equal(h.document.activeElement.id,'playlist-url-focus');press(h,10009);assert.equal(h.document.activeElement.id,'overlay-settings');
});
test('P2B focus: held OK cannot activate Playlist after automatic focus changes to the dialog',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);press(h);await h.settle();press(h,38);await h.settle();press(h,39);h.key(13);assert.equal(h.document.activeElement.id,'playlist-url-focus');h.key(13,{repeat:true});h.nativeClick(h.el('load-playlist'));h.up();assert.equal(h.requests.length,0);assert.equal(h.context.__testAPI.remote.context(),'settings');
});
test('P2B errors: native failure over settings preserves dialog and current field',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);h.advance(1300);h.pointer(h.el('settings-btn'));assert.equal(h.document.activeElement.id,'playlist-url-focus');h.el('video').emit('error');assert.equal(h.context.__testAPI.remote.context(),'settings');assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.equal(h.native.state,'NONE');assert(!h.el('toast').textContent.includes('synthetic-sensitive'));
});
