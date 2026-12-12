'use strict';
// Phase 3D host DOM/state models only. No television, native decoder, IME or layout proof.
const test=require('node:test'),assert=require('node:assert/strict');
const {harness}=require('./helpers/app-model');
const MASK='•••••••• (hinterlegt)',SENTINEL='p3d-sentinel-secret';
const URL='https://streamx-test.invalid/'+SENTINEL+'/playlist.m3u';
const press=(h,k=13)=>{h.key(k);h.up(k);};
const opens=h=>h.native.calls.filter(c=>c==='open').length;
const prepares=h=>h.native.calls.filter(c=>c==='prepareAsync').length;
function clock(){let time=20000000000,id=0;const jobs=new Map();return{now:()=>time,setTimeout(fn,ms){jobs.set(++id,{fn,at:time+ms});return id;},clearTimeout(i){jobs.delete(i);},tick(ms){time+=ms;for(const [i,j]of [...jobs])if(j.at<=time&&jobs.delete(i))j.fn();}};}
async function app(t,options={}){
 const c=clock(),h=harness({...options,beforeStart(ctx){const create=ctx.StreamXVod.create;ctx.StreamXVod.create=o=>create({...o,...c});if(options.beforeStart)options.beforeStart(ctx);}});
 t.after(()=>h.close());await h.settle();return h;
}
function openSettings(h){if(h.el('settings').classList.contains('hidden'))h.pointer(h.el('settings-btn'));assert(!h.el('settings').classList.contains('hidden'));}
function edit(h,id,value){h.el(id+'-focus').focus();h.advance(1300);h.el(id+'-focus').click();assert.equal(h.document.activeElement,h.el(id));h.el(id).value=value;}
function leakFree(h){
 assert(!h.document.documentElement.textContent.includes(SENTINEL),'credential sentinel must never appear in visible text');
 for(const id of ['playlist-url','xtream-host','xtream-user','xtream-pass']){const text=h.el(id+'-focus').textContent;assert(text===MASK||!h.el(id).value,id+' proxy must be masked');}
}
function film(h,duration){
 if(!h.el('settings').classList.contains('hidden'))h.el('close-settings').click();
 h.state.local=false;h.state.view='movies';h.state.entries=[{stableId:'fictional:film',url:'https://streamx-test.invalid/film',type:'movies',name:'Fictional Film',group:'Fiction'}];
 h.context.__testAPI.render();h.items()[0].focus();press(h);h.el('detail-play').focus();h.advance(1300);press(h);
 const v=h.el('video');if(duration!==undefined)v.duration=duration;return v;
}
const visible=(h,id)=>!h.el(id).classList.contains('hidden')&&!h.el(id).disabled;

test('3D: stored playlist URL is masked at startup and never mirrored into proxy text',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);
 assert.equal(h.el('playlist-url').value,URL,'stored value stays intact for synchronization');
 assert.equal(h.el('playlist-url-focus').textContent,MASK);leakFree(h);
});
test('3D: Enter, IME Done, IME Cancel and blur all restore masked proxies and keep input values',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);const requests=h.requests.length,opened=opens(h);
 edit(h,'xtream-host','https://'+SENTINEL+'.invalid');press(h,13);assert.equal(h.document.activeElement,h.el('xtream-host-focus'));
 edit(h,'xtream-user','user-'+SENTINEL);press(h,65376);
 edit(h,'xtream-pass','pass-'+SENTINEL);press(h,65385);
 edit(h,'playlist-url',URL+'?edited');h.el('playlist-url').emit('blur');
 for(const id of ['xtream-host','xtream-user','xtream-pass','playlist-url']){assert(h.el(id).classList.contains('hidden'),id+' input hidden');assert.equal(h.el(id+'-focus').textContent,MASK);}
 assert.equal(h.el('xtream-pass').getAttribute('type'),'password');
 assert.equal(h.el('xtream-user').value,'user-'+SENTINEL);assert.equal(h.el('playlist-url').value,URL+'?edited');
 leakFree(h);assert.equal(h.requests.length,requests,'editing never fetches');assert.equal(opens(h),opened);
});
test('3D: close, visibility hidden, pagehide, reset dialog and late sync end an active credential edit masked',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);
 edit(h,'xtream-user','close-'+SENTINEL);h.el('close-settings').click();assert(h.el('xtream-user').classList.contains('hidden'));openSettings(h);leakFree(h);
 edit(h,'xtream-pass','vis-'+SENTINEL);h.document.hidden=true;for(const l of h.document.listeners.filter(l=>l.type==='visibilitychange'))l.fn({type:'visibilitychange'});h.document.hidden=false;
 assert(h.el('xtream-pass').classList.contains('hidden'));leakFree(h);
 edit(h,'xtream-host','page-'+SENTINEL);for(const l of h.document.listeners.filter(l=>l.type==='pagehide'))l.fn({type:'pagehide'});
 assert(h.el('xtream-host').classList.contains('hidden'));leakFree(h);
 edit(h,'xtream-host','reset-'+SENTINEL);h.el('catalog-reset').click();assert(h.el('xtream-host').classList.contains('hidden'));assert.equal(h.document.activeElement.id,'reset-no');leakFree(h);
 press(h,13);
 edit(h,'playlist-url',URL+'?late');h.start(URL+'?late');await h.settle();
 assert(h.el('playlist-url').classList.contains('hidden'),'sync disables and ends a playlist edit');leakFree(h);
 assert(!h.el('settings-status').textContent.includes(SENTINEL));
});
test('3D: VOD unknown duration hides timeline, shows no invented time and skips hidden controls',async t=>{
 const h=await app(t);film(h);h.context.__testAPI.vod.open();
 assert(!visible(h,'vod-progress'),'unknown duration timeline hidden and disabled');
 assert(!/\//.test(h.el('vod-time').textContent),'no total/remaining time for unknown duration');
 assert(/^(\d+:\d\d:\d\d)?$/.test(h.el('vod-time').textContent),'only a known position is shown');
 h.el('vod-play').focus();press(h,38);assert.equal(h.document.activeElement.id,'vod-play','Up does not land on hidden timeline');
});
test('3D: VOD known duration keeps exact time format and 2-D navigation order',async t=>{
 const h=await app(t);const v=film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();h.context.__testAPI.vod.update();
 assert.equal(h.el('vod-time').textContent,'0:20:00 / 2:00:00 | Rest: 1:40:00');assert(visible(h,'vod-progress'));
 h.el('vod-play').focus();press(h,38);assert.equal(h.document.activeElement.id,'vod-progress');press(h,40);assert.equal(h.document.activeElement.id,'vod-play');
 const order=['vod-play'];for(let i=0;i<9;i++){press(h,39);order.push(h.document.activeElement.id);}
 assert.deepEqual(order,['vod-play','vod-forward','vod-audio','vod-text','vod-off','vod-format','vod-menu','vod-stop','vod-settings','vod-settings']);
 assert.equal(v.duration,7200);
});
test('3D: unsupported native track/display APIs hide and skip controls without native calls',async t=>{
 const h=await app(t,{beforeStart(ctx){const a=ctx.webapis.avplay;delete a.getTotalTrackInfo;delete a.setDisplayMethod;}});
 film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();h.context.__testAPI.vod.update();
 for(const id of ['vod-audio','vod-text','vod-format']){assert(h.el(id).classList.contains('hidden'),id+' hidden');assert(h.el(id).disabled,id+' disabled');}
 assert(visible(h,'vod-off'));const calls=h.native.calls.length;
 h.el('vod-forward').focus();press(h,39);assert.equal(h.document.activeElement.id,'vod-off');press(h,39);assert.equal(h.document.activeElement.id,'vod-menu');
 assert.equal(h.native.calls.length,calls,'navigation makes no native calls');assert.equal(opens(h),1);assert.equal(prepares(h),1);
});
