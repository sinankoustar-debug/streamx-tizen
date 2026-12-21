'use strict';
// Review regressions through the production DOM/Remote handlers. Synthetic host models only.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../js/catalog-repository'),Data=require('../js/list-data');
const {model}=require('./helpers/idb-model'),{harness,until,tick}=require('./helpers/app-model');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,p)=>e?reject(e):resolve(p)));
const synthetic=(n,groups=1,prefix='A')=>Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" group-title="Synthetic '+prefix+' '+i%groups+'",Fictional '+i+'\nhttps://streamx-test.invalid/live/'+i+'.ts').join('\n');
async function app(t,n=134,groups=1,options={}){const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(n,groups)});r.close();const h=harness({db,...options});h.el('playlist-url-focus').rect={left:300,top:100,width:200,height:50};h.el('load-playlist').rect={left:520,top:100,width:100,height:50};t.after(()=>h.close());await h.settle();return h;}
const press=(h,key=13)=>{h.key(key);h.up(key);};
const arrow=async(h,key)=>{h.key(key,{repeat:true});if(h.context.__testAPI.busy())await h.settle();};
const overlayRows=h=>h.el('overlay-items').children.filter(b=>b.tagName==='BUTTON'&&!b.disabled);
const overlayGroups=h=>h.el('overlay-groups').children.filter(b=>b.tagName==='BUTTON'&&!b.disabled);
const videoState=h=>{const v=h.el('video');return {src:v.src,writes:v.srcWrites,plays:v.playCalls,pauses:v.pauseCalls,loads:v.loadCalls,time:v.currentTime};};
function defer(h,method,predicate=()=>true){const original=h.repo[method],replies=[];h.repo[method]=(o,cb)=>original(o,(...a)=>{if(predicate(o))replies.push({o,send(error){cb(...(error?[error]:a));}});else cb(...a);});return replies;}
async function openOverlay(h){h.items()[0].focus();press(h);press(h);await h.settle();}
async function pendingBoundary(h,method){const replies=defer(h,method);for(let i=1;i<100;i++)h.key(40,{repeat:true});h.key(40);await until(()=>replies.length===1&&h.calls.pending===0);await tick();await tick();return replies;}
function openSettingsByRemote(h){h.key(37);h.key(38);for(let i=0;i<4;i++)h.key(39);press(h);assert.equal(h.document.activeElement.id,'playlist-url-focus');}

for(const replacement of ['removed','shrunk','no-live'])test('R1: '+replacement+' catalog clears obsolete sender bindings and preserves current playback',async t=>{
 const h=await app(t);await openOverlay(h);h.el('video').currentTime=83;if(replacement==='shrunk')for(let i=1;i<=100;i++)await arrow(h,40);
 const oldId=h.state.catalog.catalogId,before=videoState(h),oldButton=overlayRows(h)[0],text=synthetic(10,1,replacement==='removed'?'B':replacement==='no-live'?'Movies':'A');
 h.respond(async()=>({ok:true,text:async()=>text}));h.start('https://streamx-test.invalid/replacement');await h.settle();
 assert.notEqual(h.state.catalog.catalogId,oldId);assert(overlayRows(h).every(b=>b.streamxRecord.catalogId===h.state.catalog.catalogId));assert.equal(h.context.__testAPI.playback.stats().items.records,replacement==='shrunk'?10:0);
 assert.deepEqual(videoState(h),before);assert.equal((await call(h.repo,'getConfiguration',{})).activeUrl,h.state.activeUrl);
 if(replacement!=='shrunk'){h.advance(1300);h.nativeClick(oldButton);assert.deepEqual(videoState(h),before);}
 if(replacement==='no-live'){h.key(37);await h.settle();assert.equal(overlayGroups(h).length,0);assert.equal(h.context.__testAPI.playback.stats().groups.records,0);assert.deepEqual(videoState(h),before);}
});
test('R1: commit removes stale bindings before a delayed replacement overlay read completes',async t=>{
 const h=await app(t);await openOverlay(h);const old=h.state.catalog.catalogId,before=videoState(h),button=overlayRows(h)[0],replies=defer(h,'readWindow',o=>o.catalogId!==old);
 h.respond(async()=>({ok:true,text:async()=>synthetic(10,1,'B')}));h.start('https://streamx-test.invalid/replacement');await until(()=>replies.length===1);
 assert.equal(h.context.__testAPI.playback.stats().items.records,0);assert.equal(overlayRows(h).length,0);h.advance(1300);h.nativeClick(button);assert.deepEqual(videoState(h),before);
 replies.shift().send();await h.settle();assert.equal(overlayRows(h).length,0);assert.deepEqual(videoState(h),before);
});
test('R1: group overlay refresh contains only current generation groups when all Live groups disappear',async t=>{
 const h=await app(t);await openOverlay(h);h.key(37);await h.settle();assert(overlayGroups(h).length);const before=videoState(h);
 h.respond(async()=>({ok:true,text:async()=>synthetic(10,1,'Movies')}));h.start('https://streamx-test.invalid/replacement');await h.settle();assert.equal(overlayGroups(h).length,0);assert.equal(h.context.__testAPI.playback.stats().groups.records,0);assert.deepEqual(videoState(h),before);
});
for(const error of [false,true])test('R2: main page '+(error?'error':'success')+' after Settings opening retains modal focus and blocks background activation',async t=>{
 const h=await app(t);h.items()[0].focus();const replies=await pendingBoundary(h,'query');openSettingsByRemote(h);const before=videoState(h);
 replies.shift().send(error?{code:'REPO_READ_FAILED'}:null);await h.settle();assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.equal(h.context.__testAPI.remote.context(),'settings');press(h);assert.deepEqual(videoState(h),before);
 h.advance(1300);h.nativeClick(h.items()[0]);assert.deepEqual(videoState(h),before);assert.equal(h.document.activeElement.id,'playlist-url');
});
for(const context of ['fullscreen','error-dialog'])test('R2/R7: delayed main page error preserves newer '+context+' focus without retune',async t=>{
 const h=await app(t);h.items()[0].focus();const replies=await pendingBoundary(h,'query');press(h);if(context==='error-dialog')h.el('video').emit('error');const before=videoState(h),target=h.document.activeElement;
 replies.shift().send({code:'REPO_READ_FAILED'});await h.settle();assert.equal(h.document.activeElement.id,target.id);assert.equal(h.context.__testAPI.remote.context(),context==='fullscreen'?'live-fullscreen':'error-dialog');assert.deepEqual(videoState(h),before);
});
for(const error of [false,true])test('R3: overlay '+(error?'error':'success')+' after header focus preserves deliberate Settings OK target',async t=>{
 const h=await app(t);await openOverlay(h);const before=videoState(h),replies=await pendingBoundary(h,'readWindow');h.key(39);h.key(40);h.key(39);assert.equal(h.document.activeElement.id,'overlay-settings');
 replies.shift().send(error?{code:'REPO_READ_FAILED'}:null);await h.settle();assert.equal(h.document.activeElement.id,'overlay-settings');h.advance(1300);press(h);assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.deepEqual(videoState(h),before);
});
for(const group of [49,50])test('R4: Right from confirmed group '+group+' enters senders at a 50-group window edge',async t=>{
 const h=await app(t,51,51);h.groups()[0].focus();for(let i=1;i<=group;i++)await arrow(h,40);press(h);await h.settle();h.key(39);assert.equal(h.document.activeElement.streamxKind,'item');assert.equal(h.document.activeElement.streamxRecord.groupId,h.state.groupId);assert.equal(h.el('video').playCalls,0);
});
test('R5: scheduler hard-bounds waiting work and reports saturation without silently losing callbacks',()=>{
 const gate=Data.budget(),answers=[];let callbacks=0,rejected=0;
 for(let i=0;i<100;i++)gate.run(done=>answers.push(done),e=>{callbacks++;if(e){assert.equal(e.code,'REPO_READ_BUSY');rejected++;}});
 assert(gate.stats().queued<=4);assert(gate.stats().active<=2);while(answers.length)answers.shift()(null,{});assert.equal(callbacks,100);assert.equal(rejected,94);assert.equal(gate.stats().active,0);assert.equal(gate.stats().queued,0);
});
test('R5: held Info toggling keeps one active position read and at most one latest need',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);const before=videoState(h),replies=defer(h,'getPosition');for(let i=0;i<160;i++)h.key(39,{repeat:true});await until(()=>replies.length>=1);
 assert.equal(replies.length,1);assert(h.context.__testAPI.cache().reads.queued<=1);replies.shift().send();await h.settle();assert.equal(replies.length,0);assert.deepEqual(videoState(h),before);
});
test('R5: Back lookup cannot bypass two occupied read slots',async t=>{
 const h=await app(t,200);h.items()[0].focus();press(h);for(let i=0;i<100;i++){press(h,40);await h.settle();}const before=videoState(h),positions=defer(h,'getPosition');h.key(39);h.key(39);const windows=defer(h,'readWindow');press(h);await until(()=>windows.length===1&&positions.length===1);
 let lookups=0;const lookup=h.repo.getById;h.repo.getById=(o,cb)=>{lookups++;lookup(o,cb);};press(h,10009);press(h,10009);assert.equal(lookups,0);assert.equal(h.context.__testAPI.cache().reads.active,2);
 positions.shift().send();windows.shift().send();await h.settle();assert.equal(lookups,1);assert.equal(h.document.activeElement.streamxRecord.sequence,100);assert.deepEqual(videoState(h),before);
});
test('R6: retry of a failed automatic reverse step restores 99 rather than the first page row',async t=>{
 const h=await app(t);h.items()[0].focus();for(let i=1;i<=100;i++)await arrow(h,40);const read=h.repo.readWindow;let fail=true;h.repo.readWindow=(o,cb)=>fail&&o.kind==='entries'&&o.direction==='prev'?cb({code:'REPO_READ_FAILED'}):read(o,cb);
 h.key(38);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,100);h.key(39);assert.equal(h.document.activeElement.id,'page-prev');fail=false;press(h);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,99);await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,100);
});
test('R7: reviewed titles do not claim fullscreen or playback in settings-only and catalog-only cases',()=>{
 const source=fs.readFileSync('tests/navigation-paging.test.js','utf8');assert(!source.includes('late main paging callback cannot steal focus from settings or fullscreen'));assert(!source.includes('synchronization generation switch fences an unfinished prefetch and retains playback/URL pair'));
});
test('R5: invalidated queued reads never start and an active lookup cannot deliver old context data',async()=>{
 const gate=Data.budget(),answers=[];let starts=0;
 const d=Data.create({getById(o,cb){starts++;answers.push(cb);}},gate);
 const first=call(d,'getById',{}).then(()=>null,e=>e.code),second=call(d,'getById',{}).then(()=>null,e=>e.code),queued=call(d,'getById',{}).then(()=>null,e=>e.code);
 assert.equal(starts,2);d.clear();assert.equal(gate.stats().queued,0);answers.forEach(cb=>cb(null,{catalogId:'old'}));assert.deepEqual(await Promise.all([first,second,queued]),['REPO_STALE_PAGE','REPO_STALE_PAGE','REPO_STALE_PAGE']);assert.equal(starts,2);
});
for(const method of ['getById','getGroup'])test('R3: focus ownership spans the initial '+method+' lookup and following overlay window',async t=>{
 const h=await app(t);h.items()[0].focus();press(h);const before=videoState(h),replies=defer(h,method);press(h,method==='getGroup'?37:13);await until(()=>replies.length===1);h.key(39);assert.equal(h.document.activeElement.id,'overlay-settings');replies.shift().send();await h.settle();assert.equal(h.document.activeElement.id,'overlay-settings');h.advance(1300);press(h);assert.equal(h.document.activeElement.id,'playlist-url-focus');assert.deepEqual(videoState(h),before);
});
test('R1/R2: removing the saved row while Settings owns focus returns to an accessible empty overlay',async t=>{
 const h=await app(t,134,1,{beforeStart(c){c.tizen={tvinputdevice:{getSupportedKeys:()=>[{name:'ColorF3Blue',code:406}],registerKey(){}}};}});await openOverlay(h);press(h,406);h.respond(async()=>({ok:true,text:async()=>synthetic(10,1,'Movies')}));h.el('playlist-url').value='https://streamx-test.invalid/replacement';press(h,39);assert.equal(h.document.activeElement.id,'load-playlist');press(h);await h.settle();assert.equal(h.document.activeElement.id,'load-playlist');press(h,10009);assert.equal(h.document.activeElement.id,'overlay-close');assert.equal(overlayRows(h).length,0);assert.equal(h.el('video').playCalls,1);
});
test('R5: stale queued position work is discarded before it reaches the repository',async()=>{
 const gate=Data.budget(),answers=[];let current=true,starts=0;gate.run(cb=>answers.push(cb),()=>{});gate.run(cb=>answers.push(cb),()=>{});
 const d=Data.create({getPosition(o,cb){starts++;cb(null,{});}},gate),result=new Promise(resolve=>d.getPosition({},e=>resolve(e&&e.code),()=>current));current=false;gate.purge();answers.forEach(cb=>cb(null,{}));assert.equal(await result,'REPO_STALE_PAGE');assert.equal(starts,0);
});
test('R3: group-overlay commit preserves a newer header focus instead of resetting it to a group',async t=>{
 const h=await app(t);await openOverlay(h);press(h,37);await h.settle();const before=videoState(h);let resolve;h.respond(()=>new Promise(r=>{resolve=r;}));h.start('https://streamx-test.invalid/replacement');await until(()=>resolve);press(h,38);await until(()=>!h.context.__testAPI.playback.stats().reading&&h.document.activeElement.id==='overlay-close');press(h,39);assert.equal(h.document.activeElement.id,'overlay-settings');resolve({ok:true,text:async()=>synthetic(140)});await h.settle();assert.equal(h.document.activeElement.id,'overlay-settings');assert.deepEqual(videoState(h),before);
});
test('R1/R3: a failed first overlay window has a reachable explicit retry without stale rows',async t=>{
 const h=await app(t),read=h.repo.readWindow;let fail=true;h.repo.readWindow=(o,cb)=>fail?cb({code:'REPO_READ_FAILED'}):read(o,cb);h.items()[0].focus();press(h);press(h);await h.settle();assert.equal(overlayRows(h).length,0);assert.equal(h.document.activeElement.id,'overlay-close');press(h,40);assert.equal(h.document.activeElement.id,'overlay-next');fail=false;press(h);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,0);assert.equal(h.el('video').playCalls,1);
});
test('R1/R2: an existing overlay Settings control remains the return target after Live removal',async t=>{
 const h=await app(t);await openOverlay(h);h.advance(1300);h.pointer(h.el('overlay-settings'));h.respond(async()=>({ok:true,text:async()=>synthetic(10,1,'Movies')}));h.el('playlist-url').value='https://streamx-test.invalid/replacement';press(h,39);press(h);await h.settle();press(h,10009);assert.equal(h.document.activeElement.id,'overlay-settings');assert.equal(overlayRows(h).length,0);assert.equal(h.el('video').playCalls,1);
});
test('R4: Left reaches the group pager and returning to the first group page focuses a button, not its spacer',async t=>{
 const h=await app(t,51,51);h.groups()[0].focus();for(let i=1;i<=50;i++)await arrow(h,40);press(h,37);assert.equal(h.document.activeElement.id,'groups-prev');press(h);await h.settle();assert.equal(h.document.activeElement.tagName,'BUTTON');assert.equal(h.document.activeElement.streamxKind,'group');assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic A 0');assert.equal(h.el('video').playCalls,0);
});
