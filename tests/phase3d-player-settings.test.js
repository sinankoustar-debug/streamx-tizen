'use strict';
// Phase 3D host DOM/state models only. No television, native decoder, IME or layout proof.
const test=require('node:test'),assert=require('node:assert/strict');
const {harness,until}=require('./helpers/app-model');
const MASK='•••••••• (hinterlegt)',SENTINEL='p3d-sentinel-secret';
const URL='https://streamx-test.invalid/'+SENTINEL+'/playlist.m3u';
const NEXT='https://streamx-test.invalid/'+SENTINEL+'-next/playlist.m3u';
const DRAFT='https://streamx-test.invalid/'+SENTINEL+'-draft/playlist.m3u';
const IDS=['playlist-url','xtream-host','xtream-user','xtream-pass'];
const press=(h,k=13)=>{h.key(k);h.up(k);};
const opens=h=>h.native.calls.filter(c=>c==='open').length;
const prepares=h=>h.native.calls.filter(c=>c==='prepareAsync').length;
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,p)=>e?reject(e):resolve(p)));
function clock(){let time=20000000000,id=0;const jobs=new Map();return{now:()=>time,setTimeout(fn,ms){jobs.set(++id,{fn,at:time+ms});return id;},clearTimeout(i){jobs.delete(i);},tick(ms){time+=ms;for(const [i,j]of [...jobs])if(j.at<=time&&jobs.delete(i))j.fn();}};}
async function app(t,options={}){
 const c=clock(),logs=[],h=harness({...options,beforeStart(ctx){
  const record=(...a)=>logs.push(a.map(String).join(' '));ctx.console={log:record,info:record,warn:record,error:record,debug:record};
  const create=ctx.StreamXVod.create;ctx.StreamXVod.create=o=>create({...o,...c,...(options.vod?options.vod(o):{})});if(options.beforeStart)options.beforeStart(ctx);}});
 t.after(()=>h.close());if(!options.noSettle)await h.settle();h.logs=logs;return h;
}
function openSettings(h){if(h.el('settings').classList.contains('hidden'))h.pointer(h.el('settings-btn'));assert(!h.el('settings').classList.contains('hidden'));}
function edit(h,id,value){const category=id==='playlist-url'?'playlist':'xtream';h.el('settings').querySelector('[data-settings-category="'+category+'"]').click();h.el(id+'-focus').focus();h.advance(1300);h.el(id+'-focus').click();assert.equal(h.document.activeElement,h.el(id));if(value!==undefined)h.el(id).value=value;}
function commit(h,id,value){edit(h,id,value);press(h,13);h.advance(1300);}
const editing=h=>IDS.filter(id=>!h.el(id).classList.contains('hidden'));
function leakFree(h,...secrets){
 secrets=[SENTINEL,...secrets];const attrs=['aria-label','aria-valuetext','aria-describedby','title','placeholder','alt'];
 for(const s of secrets){
  assert(!h.document.documentElement.textContent.includes(s),'credential must never appear in visible text');
  for(const n of h.document.querySelectorAll('*'))for(const a of attrs){const v=n.getAttribute(a);assert(!(typeof v==='string'&&v.includes(s)),'credential in '+a+' of '+n.id);}
  assert(!h.logs.some(l=>l.includes(s)),'credential in console output');
 }
 for(const id of IDS){if(editing(h).includes(id))continue;const text=h.el(id+'-focus').textContent;assert(h.el(id).value?text===MASK:text!==MASK,id+' proxy must be masked');}
}
function film(h,duration){
 if(!h.el('settings').classList.contains('hidden'))h.el('close-settings').click();
 h.state.local=false;h.state.view='movies';h.state.entries=[{stableId:'fictional:film',url:'https://streamx-test.invalid/film',type:'movies',name:'Fictional Film',group:'Fiction'}];
 h.context.__testAPI.render();h.items()[0].focus();press(h);h.el('detail-play').focus();h.advance(1300);press(h);
 const v=h.el('video');if(duration!==undefined)v.duration=duration;return v;
}
const visible=(h,id)=>!h.el(id).classList.contains('hidden')&&!h.el(id).disabled;
const vodUpdate=h=>{h.context.__testAPI.player.getInfo();h.context.__testAPI.vod.update();};

// --- Credential editing contract -------------------------------------------------------------

test('3D: stored playlist URL is masked at startup and never mirrored into proxy or accessible text',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);
 assert.equal(h.el('playlist-url').value,URL,'stored value stays intact for synchronization');
 assert.equal(h.el('playlist-url-focus').textContent,MASK);assert.equal(h.el('playlist-url-focus').getAttribute('aria-label'),'Playlist-URL, hinterlegt');
 assert.equal(h.el('xtream-pass-focus').getAttribute('aria-label'),'Xtream-Passwort, leer');leakFree(h);
});
test('3D: Enter/IME Done commit; real IME Cancel and Back restore distinct previous values for all four fields',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);const requests=h.requests.length,opened=opens(h);
 const prev={'xtream-host':'http://prev-'+SENTINEL+'.invalid','xtream-user':'prev-user-'+SENTINEL,'xtream-pass':'prev-pass-'+SENTINEL};
 for(const id of Object.keys(prev))commit(h,id,prev[id]);
 const next={'playlist-url':NEXT,'xtream-host':'http://next-'+SENTINEL+'.invalid','xtream-user':'next-user-'+SENTINEL,'xtream-pass':'next-pass-'+SENTINEL};
 const previous={...prev,'playlist-url':URL};
 for(const [key,name] of [[65385,'IME Cancel'],[10009,'Back'],[27,'Escape']])for(const id of IDS){
  edit(h,id,next[id]);assert(!h.el('credential-warning').classList.contains('hidden'),'privacy warning during explicit edit');
  press(h,key);assert.equal(h.el(id).value,previous[id],name+' restores previous '+id);
  assert(h.el(id).classList.contains('hidden'));assert.equal(h.document.activeElement,h.el(id+'-focus'),name+' returns focus to proxy');
  assert(h.el('credential-warning').classList.contains('hidden'));h.advance(1300);
 }
 for(const id of IDS){edit(h,id,next[id]);press(h,id==='xtream-user'?65376:13);h.advance(1300);assert.equal(h.el(id).value,next[id],'commit '+id);assert.equal(h.el(id+'-focus').textContent,MASK);}
 assert.equal(h.el('xtream-pass').getAttribute('type'),'password');
 leakFree(h,...Object.values(next),...Object.values(prev));assert.equal(h.requests.length,requests,'editing never fetches');assert.equal(opens(h),opened);
});
test('3D: cancel restores unchanged and empty previous values; fixed accessible labels never carry values',async t=>{
 const h=await app(t);openSettings(h);
 edit(h,'xtream-pass','typed-'+SENTINEL);assert.equal(h.el('xtream-pass').getAttribute('aria-label'),'Xtream-Passwort eingeben');
 assert.equal(h.el('xtream-pass').getAttribute('aria-describedby'),'credential-warning');press(h,65385);
 assert.equal(h.el('xtream-pass').value,'','empty previous restored');assert.notEqual(h.el('xtream-pass-focus').textContent,MASK);
 assert.equal(h.el('xtream-pass-focus').getAttribute('aria-label'),'Xtream-Passwort, leer');
 commit(h,'xtream-user','kept-'+SENTINEL);edit(h,'xtream-user');press(h,10009);assert.equal(h.el('xtream-user').value,'kept-'+SENTINEL,'unchanged edit');
 assert.equal(h.el('xtream-user-focus').getAttribute('aria-label'),'Xtream-Benutzername, hinterlegt');leakFree(h,'typed-','kept-');
});
test('3D: ordinary element blur commits, window-level blur keeps the edit, and only one editor is visible',async t=>{
 const h=await app(t);openSettings(h);
 edit(h,'xtream-host','http://win-'+SENTINEL+'.invalid');h.el('xtream-host').emit('blur');
 assert.deepEqual(editing(h),['xtream-host'],'window blur (focus kept) does not end the edit');
 h.document.activeElement=h.el('load-xtream');h.el('xtream-host').emit('blur');
 assert.deepEqual(editing(h),[]);assert.equal(h.el('xtream-host').value,'http://win-'+SENTINEL+'.invalid','ordinary blur commits');
 edit(h,'xtream-user','first-'+SENTINEL);h.el('xtream-pass-focus').click();
 assert.deepEqual(editing(h),['xtream-pass'],'starting a second editor ends the first');assert.equal(h.el('xtream-user').value,'first-'+SENTINEL);
 press(h,65385);leakFree(h,'first-','win-');
});
test('3D: Sync uses the submitted value; a cancelled draft is never used and an active draft is not read',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);
 edit(h,'playlist-url',DRAFT);press(h,65385);h.advance(1300);h.el('load-playlist').click();await h.settle();
 assert.equal(h.requests[h.requests.length-1],URL,'cancelled draft never used');assert.equal(h.state.activeUrl,URL);
 commit(h,'playlist-url',NEXT);h.el('load-playlist').click();await h.settle();
 assert.equal(h.state.activeUrl,URL);
 assert.match(h.el('settings-status').textContent,/Ältere Sicherung/);
 h.advance(1300);h.el('load-playlist').click();await h.settle();
 assert.equal(h.requests[h.requests.length-1],NEXT,'submitted value used');assert.equal(h.state.activeUrl,NEXT);
 const n=h.requests.length;edit(h,'playlist-url',DRAFT);h.el('load-playlist').click();
 assert.equal(h.requests.length>n?h.requests[h.requests.length-1]:NEXT,NEXT,'an uncommitted draft is interrupted before Sync reads it');
 assert.equal(h.el('playlist-url').value,NEXT);assert(!h.document.activeElement.disabled,'focus never lands on a disabled proxy');
 assert(h.el('settings').contains(h.document.activeElement));await h.settle();
 assert(!h.requests.includes(DRAFT));leakFree(h,DRAFT,NEXT);
});
test('3D: failed and cancelled sync retain the active source',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);h.el('load-playlist').click();await h.settle();assert.equal(h.state.activeUrl,URL);
 h.respond(()=>Promise.resolve({ok:false,text:async()=>''}));commit(h,'playlist-url',NEXT);h.el('load-playlist').click();await h.settle();
 assert.equal(h.state.activeUrl,URL,'failed sync keeps active source');assert.equal((await call(h.repo,'getConfiguration',{})).activeUrl,URL);
 let release;h.respond(()=>new Promise(r=>{release=r;}));h.advance(1300);h.el('load-playlist').click();await until(()=>release);
 assert(!h.el('settings-cancel').disabled);h.el('settings-cancel').click();release({ok:true,text:async()=>'#EXTM3U\n#EXTINF:-1,Late\nhttps://streamx-test.invalid/late'});await h.settle();
 assert.equal(h.state.activeUrl,URL,'cancelled sync keeps active source');assert.equal((await call(h.repo,'getConfiguration',{})).activeUrl,URL);
 assert.equal(h.el('playlist-url-focus').textContent,MASK);leakFree(h,NEXT);
});
test('3D: late sync completion cannot overwrite, close or steal focus from a newer active edit',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);let release;h.respond(()=>new Promise(r=>{release=r;}));
 h.el('load-playlist').click();await until(()=>release);assert(h.el('playlist-url-focus').disabled);
 edit(h,'xtream-user','late-'+SENTINEL);
 release({ok:true,text:async()=>'#EXTM3U\n#EXTINF:-1 group-title="Synthetic",Fictional Late\nhttps://streamx-test.invalid/late'});await h.settle();
 assert.equal(h.state.activeUrl,URL);assert.deepEqual(editing(h),['xtream-user'],'edit stays active');
 assert.equal(h.document.activeElement,h.el('xtream-user'),'focus not stolen');assert.equal(h.el('xtream-user').value,'late-'+SENTINEL);
 assert(!h.el('settings').classList.contains('hidden'));press(h,65385);assert.equal(h.el('xtream-user').value,'');leakFree(h,'late-');
});
test('3D: delayed startup configuration and bootstrap sync cannot steal focus, expose credentials or discard an unrelated edit',async t=>{
 let held=null;const h=await app(t,{saved:URL,noSettle:true,beforeStart(ctx){const create=ctx.StreamXRepository.create;ctx.StreamXRepository.create=o=>{const r=create(o),get=r.getConfiguration;r.getConfiguration=(input,cb)=>get.call(r,input,(e,c)=>{held=()=>cb(e,c);});return r;};}});
 await until(()=>held);openSettings(h);assert(h.el('playlist-url-focus').disabled,'startup disables the playlist proxy');
 assert(!h.document.activeElement.disabled,'settings never focuses a disabled proxy');
 edit(h,'xtream-host','http://startup-'+SENTINEL+'.invalid');held();await h.settle();
 assert.deepEqual(editing(h),['xtream-host']);assert.equal(h.document.activeElement,h.el('xtream-host'));
 assert.equal(h.el('playlist-url').value,URL);press(h,13);leakFree(h,'startup-');
});
test('3D: close, background, pagehide, reset dialog and Connect start interrupt the edit and restore the previous value',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);commit(h,'xtream-user','stable-'+SENTINEL);
 const interrupted=(label,fn)=>{edit(h,'xtream-user','draft-'+SENTINEL);fn();assert.deepEqual(editing(h),[],label+' ends the edit');
  assert.equal(h.el('xtream-user').value,'stable-'+SENTINEL,label+' restores previous');assert(h.el('credential-warning').classList.contains('hidden'));leakFree(h,'draft-','stable-');};
 interrupted('close',()=>h.el('close-settings').click());openSettings(h);
 interrupted('visibility hidden',()=>{h.document.hidden=true;for(const l of h.document.listeners.filter(l=>l.type==='visibilitychange'))l.fn({type:'visibilitychange'});h.document.hidden=false;});
 interrupted('pagehide',()=>{for(const l of h.document.listeners.filter(l=>l.type==='pagehide'))l.fn({type:'pagehide'});});
 interrupted('reset dialog',()=>{h.el('settings').querySelector('[data-settings-category="storage"]').click();h.el('catalog-reset').click();});assert.equal(h.document.activeElement.id,'reset-no');press(h,13);
 h.advance(1300);let release;h.respond(()=>new Promise(r=>{release=r;}));
 interrupted('Connect start',()=>h.el('load-xtream').click());assert(!h.document.activeElement.disabled);await h.settle();
 edit(h,'xtream-user','unrelated-'+SENTINEL);h.el('load-playlist').listeners.find(l=>l.type==='click').fn();await until(()=>release);
 assert.deepEqual(editing(h),['xtream-user'],'a playlist sync does not discard an unrelated Xtream draft');assert.equal(h.document.activeElement,h.el('xtream-user'));
 press(h,65385);assert.equal(h.el('xtream-user').value,'stable-'+SENTINEL);release({ok:false,text:async()=>''});await h.settle();leakFree(h,'unrelated-');
});
test('3D: sync disabling the playlist proxy during an edit restores and focuses a safe enabled control',async t=>{
 const h=await app(t,{saved:URL});openSettings(h);edit(h,'playlist-url',DRAFT);
 let release;h.respond(()=>new Promise(r=>{release=r;}));h.el('load-playlist').click();
 assert.equal(h.el('playlist-url').value,URL);assert(h.el('playlist-url-focus').disabled);
 assert(!h.document.activeElement.disabled&&!h.document.activeElement.classList.contains('hidden'),'no focus on disabled proxy');
 assert.equal(h.document.activeElement.id,'settings-cancel');await until(()=>release);release({ok:false,text:async()=>''});await h.settle();leakFree(h,DRAFT);
});

// --- VOD controls ----------------------------------------------------------------------------

test('3D: VOD unknown duration hides timeline, shows no invented time and skips hidden controls',async t=>{
 const h=await app(t);film(h);h.context.__testAPI.vod.open();
 assert(!visible(h,'vod-progress'),'unknown duration timeline hidden and disabled');
 assert(!/\//.test(h.el('vod-time').textContent),'no total/remaining time for unknown duration');
 assert(/^(\d+:\d\d:\d\d)?$/.test(h.el('vod-time').textContent),'only a known position is shown');
 h.el('vod-play').focus();press(h,38);assert.equal(h.document.activeElement.id,'vod-play','Up does not land on hidden timeline');
});
test('3D: VOD known duration keeps exact time format and 2-D navigation order',async t=>{
 const h=await app(t);film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();h.context.__testAPI.vod.update();
 assert.equal(h.el('vod-time').textContent,'0:20:00 / 2:00:00 | Rest: 1:40:00');assert(visible(h,'vod-progress'));
 h.el('vod-play').focus();press(h,38);assert.equal(h.document.activeElement.id,'vod-progress');press(h,40);assert.equal(h.document.activeElement.id,'vod-play');
 const order=['vod-play'];for(let i=0;i<9;i++){press(h,39);order.push(h.document.activeElement.id);}
 assert.deepEqual(order,['vod-play','vod-forward','vod-audio','vod-text','vod-off','vod-format','vod-menu','vod-stop','vod-settings','vod-settings']);
});
test('3D: unsupported native track/display APIs hide and skip controls without native calls',async t=>{
 const h=await app(t,{beforeStart(ctx){const a=ctx.webapis.avplay;delete a.getTotalTrackInfo;delete a.setDisplayMethod;}});
 film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();h.context.__testAPI.vod.update();
 for(const id of ['vod-audio','vod-text','vod-format']){assert(h.el(id).classList.contains('hidden'),id+' hidden');assert(h.el(id).disabled,id+' disabled');}
 assert(visible(h,'vod-off'));const calls=h.native.calls.length;
 for(let i=0;i<5;i++)h.context.__testAPI.player.capabilities();assert.equal(h.native.calls.length,calls,'capability detection makes no native calls');
 h.el('vod-forward').focus();press(h,39);assert.equal(h.document.activeElement.id,'vod-off');press(h,39);assert.equal(h.document.activeElement.id,'vod-menu');
 assert.equal(h.native.calls.length,calls,'navigation makes no native calls');assert.equal(opens(h),1);assert.equal(prepares(h),1);
});
test('3D: dynamic timeline/capability loss moves focus to Play even after the browser already blurred it',async t=>{
 const h=await app(t);film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();vodUpdate(h);
 h.el('vod-progress').focus();h.native.api.getStreamingProperty=()=>'TRUE';vodUpdate(h);
 assert(h.el('vod-progress').disabled);assert.equal(h.document.activeElement.id,'vod-play','timeline loss falls back to Play');
 h.el('vod-audio').focus();delete h.native.api.getTotalTrackInfo;h.context.__testAPI.player.pause();
 h.el('vod-audio').disabled=true;h.document.activeElement=h.document.body;vodUpdate(h);
 assert(h.el('vod-audio').classList.contains('hidden'));assert.equal(h.document.activeElement.id,'vod-play','stale blur to body is reclaimed');
});
test('3D: unavailable Play falls back to visible enabled menu/stop/settings and never steals modal focus',async t=>{
 let blocked=false;const h=await app(t,{vod:o=>({player:{...o.player,snapshot(){const s=o.player.snapshot();return blocked?{...s,state:'BLOCKED'}:s;}}})});
 film(h,7200);h.native.time(1200000);h.context.__testAPI.vod.open();vodUpdate(h);h.el('vod-play').focus();
 blocked=true;vodUpdate(h);assert(h.el('vod-play').disabled);assert.equal(h.document.activeElement.id,'vod-menu','Play unavailable falls back to menu');
 h.context.__testAPI.vod.hide();h.context.__testAPI.vod.open();assert.equal(h.document.activeElement.id,'vod-menu','open never targets disabled Play');
 press(h,40);assert.equal(h.document.activeElement.id,'vod-menu');
 blocked=false;vodUpdate(h);h.el('vod-settings').focus();press(h);assert(!h.el('settings').classList.contains('hidden'));const inSettings=h.document.activeElement;assert(h.el('settings').contains(inSettings));
 h.native.api.getStreamingProperty=()=>'TRUE';vodUpdate(h);assert.equal(h.document.activeElement,inSettings,'modal focus is never stolen');
});
