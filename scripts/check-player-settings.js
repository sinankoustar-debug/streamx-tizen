#!/usr/bin/env node
'use strict';
// Phase 3D/5C installed-browser regression: the production app (fictional playlist, stubbed fetch, in-page
// AVPlay call recorder, no network) drives Live fullscreen, group/channel overlays, VOD controls,
// settings, credential masking, dialogs and exclusive category panels at 1920x1080 and 1280x720 through Remote key events.
// Host Chrome evidence only; not Tizen/TV/AVPlay evidence. Optional argv[3]: screenshot directory.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const cliArgs=process.argv.slice(3),browser=process.argv[2],smoke=cliArgs[0]==='--smoke-2k',fetchOnly=cliArgs[0]==='--fetch-only',fetchBenchmark=cliArgs[0]==='--fetch-benchmark';
const benchmarkCount=Number((cliArgs.find(x=>x.indexOf('--count=')===0)||'--count=2000').slice(8));
const benchmarkRuns=Number((cliArgs.find(x=>x.indexOf('--runs=')===0)||'--runs=3').slice(7));
const benchmarkOutput=(cliArgs.find(x=>x.indexOf('--output=')===0)||'').slice(9);
const shots=smoke||fetchOnly||fetchBenchmark?null:process.argv[3];if(!browser||!path.isAbsolute(browser)||!fs.existsSync(browser))throw Error('EXPLICIT_INSTALLED_BROWSER_REQUIRED');
if(fetchBenchmark&&(![2000,10000,50000,76080].includes(benchmarkCount)||!Number.isInteger(benchmarkRuns)||benchmarkRuns<1||benchmarkRuns>10))throw Error('INVALID_FETCH_BENCHMARK_OPTIONS');
if(benchmarkOutput&&(!path.isAbsolute(benchmarkOutput)||!path.resolve(benchmarkOutput).startsWith(path.resolve(os.tmpdir())+path.sep)))throw Error('BENCHMARK_OUTPUT_MUST_BE_UNDER_TMPDIR');
if(shots)fs.mkdirSync(shots,{recursive:true});
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'streamx-player-'));
const SEED='https://streamx-test.invalid/phase3d-seed.m3u';
// Synthetic sentinels only; they must never appear in non-edit visible text.
const SENTINEL={host:'http://sentinel-host-3d.invalid:8080',user:'sentinel_user_3d',pass:'sentinel_pass_3d',url:'https://sentinel-url-3d.invalid/get.php?username=sentinel_u&password=sentinel_p'};
const live=Array.from({length:30},(_,i)=>'#EXTINF:-1 group-title="Synthetic Live '+(i%2)+'",Fictional Channel '+i+(i===2?' with a deliberately long synthetic name for ellipsis checks':'')+'\nhttps://streamx-test.invalid/live/'+i+'.ts');
const movies=Array.from({length:6},(_,i)=>'#EXTINF:-1 group-title="Synthetic Movies",Fictional Movie '+i+(i===0?' with a deliberately long synthetic title that must ellipsize in the transport panel':'')+'.mp4\nhttps://streamx-test.invalid/movie/'+i+'.mp4');
const playlist=smoke||fetchBenchmark?require('./synthetic-playlist-fixture').makePlaylist(2000).replace(/ tvg-logo="[^"]*"/g,''):'#EXTM3U\n'+live.concat(movies).join('\n');
// Minimal synchronous-state AVPlay recorder. Duration/position/tracks are scenario-controlled.
const avplay=`window.__av={calls:[],duration:0,position:0,state:'NONE',listener:{}};window.webapis={avplay:{
 getState:function(){return __av.state;},open:function(u){__av.calls.push('open');__av.state='IDLE';},close:function(){__av.calls.push('close');__av.state='NONE';},
 setListener:function(l){__av.listener=l||{};},setDisplayRect:function(){__av.calls.push('setDisplayRect');},
 prepareAsync:function(ok){__av.calls.push('prepareAsync');setTimeout(function(){__av.state='READY';ok();},20);},
 play:function(){__av.calls.push('play');__av.state='PLAYING';},pause:function(){__av.calls.push('pause');__av.state='PAUSED';},
 seekTo:function(ms,ok){__av.calls.push('seekTo');__av.position=ms;setTimeout(ok,10);},
 getDuration:function(){return __av.duration;},getCurrentTime:function(){return __av.position;},getCurrentStreamInfo:function(){return [];},
 getStreamingProperty:function(){return 'FALSE';},
 getTotalTrackInfo:function(){return [{type:'AUDIO',index:0,extra_info:'{"language":"deu"}'},{type:'AUDIO',index:1,extra_info:'{"language":"eng"}'}];},
 setSelectTrack:function(){__av.calls.push('setSelectTrack');},setSilentSubtitle:function(){},setDisplayMethod:function(){}}};`;
function stage(liveTest=false,transportType='xhr',fetchCount=53){
 const root=path.join(temp,'app');fs.mkdirSync(path.join(root,'js'),{recursive:true});
 for(const f of fs.readdirSync('js'))if(f.endsWith('.js'))fs.copyFileSync(path.join('js',f),path.join(root,'js',f));
 fs.copyFileSync('styles.css',path.join(root,'styles.css'));
 const app=fs.readFileSync('app.js','utf8');assert(/\}\)\(\);\s*$/.test(app),'APP_HOOK_ANCHOR');
 fs.writeFileSync(path.join(root,'app.js'),app.replace(/\}\)\(\);\s*$/,'window.__p3d={state:state,setView:setView,items:itemList,remote:remote,playback:playback,xtreamLiveTest:liveTestView,xtreamController:liveTestController,xtreamCredentials:liveTestCredentials,player:player,vod:vod,repository:repository,openSettings:openSettings,settingsCategory:settingsCategory,screen:function(){return activeScreen;},busy:function(){return startupBusy||!!syncRun||!!reading||!!pendingLocal||pagingTimer!==null;},view:function(){return localSnapshot;}};\n})();'));
 const idbProbe=smoke?"window.__nativeIdbOpens=0;(function(){var open=indexedDB.open;indexedDB.open=function(){var r=open.apply(indexedDB,arguments);r.addEventListener('success',function(){if(r.result instanceof IDBDatabase)window.__nativeIdbOpens++;});return r;};})();":"";
 fs.writeFileSync(path.join(root,'playlist-config.js'),avplay+idbProbe+'localStorage.setItem("streamx_playlist_url",'+JSON.stringify(SEED)+');window.fetch=function(url){return url==='+JSON.stringify(SEED)+'?Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve('+JSON.stringify(playlist)+');}}):Promise.reject(new Error("BLOCKED_IN_HOST_CHECK"));};');
 let html=fs.readFileSync('index.html','utf8').replace(/<script src="\$WEBAPIS[^"]*"><\/script>/,'');assert(html.includes('playlist-config.js'));
 if(liveTest){
  fs.copyFileSync('scripts/xtream-live-controller-fixture.js',path.join(root,'js','xtream-live-controller-fixture.js'));
  const extra='<script>window.__STREAMX_TEST_TRANSPORT__='+JSON.stringify(transportType)+';window.__STREAMX_FETCH_FIXTURE_COUNT__='+JSON.stringify(fetchCount)+';window.__STREAMX_FETCH_FIXTURE_MINIMAL__='+JSON.stringify(fetchBenchmark)+'</script><script src="js/xtream-live-controller-fixture.js"></script>';
  html=html.replace('<script src="app.js"></script>',extra+'\n<script src="app.js"></script>');
 }
 fs.writeFileSync(path.join(root,'index.html'),html);return pathToFileURL(path.join(root,'index.html')).href;
}
function cdp(child){
 let id=0,buf=Buffer.alloc(0);const waiting=new Map();
 function disconnected(){for(const w of waiting.values())w.reject(Error('BROWSER_CONNECTION_CLOSED'));waiting.clear();}
 child.on('error',disconnected);child.on('close',disconnected);child.stdio[3].on('error',disconnected);child.stdio[4].on('error',disconnected);
 child.stdio[4].on('data',d=>{buf=Buffer.concat([buf,d]);let at;while((at=buf.indexOf(0))>=0){const msg=JSON.parse(buf.subarray(0,at).toString());buf=buf.subarray(at+1);
  if(msg.id&&waiting.has(msg.id)){const w=waiting.get(msg.id);waiting.delete(msg.id);msg.error?w.reject(Error(JSON.stringify(msg.error))):w.resolve(msg.result);}}});
 return (method,params,sessionId)=>new Promise((resolve,reject)=>{const m={id:++id,method,params:params||{}};if(sessionId)m.sessionId=sessionId;waiting.set(m.id,{resolve,reject});child.stdio[3].write(JSON.stringify(m)+'\0');});
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run(w,h){
 const url=stage();
 const child=cp.spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1',
  '--window-size='+w+','+h,'--user-data-dir='+path.join(temp,'profile-'+w),'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 const watchdog=smoke?setTimeout(()=>{console.error('TIMEOUT 2k app UI smoke');child.kill();process.exit(1);},120000):null;
 let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 const send=cdp(child),evidence={viewport:w+'x'+h};
 try{
  const {targetInfos}=await send('Target.getTargets');const page=targetInfos.find(t=>t.type==='page');assert(page,'NO_PAGE_TARGET '+stderr);
  const {sessionId}=await send('Target.attachToTarget',{targetId:page.targetId,flatten:true});
  const s=(m,p)=>send(m,p,sessionId);
  async function evaluate(fn,...args){const r=await s('Runtime.evaluate',{expression:'('+fn+')('+args.map(a=>JSON.stringify(a)).join(',')+')',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error('PAGE_EXCEPTION '+JSON.stringify(r.exceptionDetails).slice(0,600));return r.result.value;}
  async function until(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(fn))return;await wait(50);}throw Error('TIMEOUT '+label+' '+w);}
  async function frame(){await evaluate(function(){return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,50))));});}
  async function key(code,name){for(const type of ['rawKeyDown','keyUp'])await s('Input.dispatchKeyEvent',{type,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});await wait(40);}
  async function holdKey(code,name,repeats){await s('Input.dispatchKeyEvent',{type:'rawKeyDown',windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});for(let i=0;i<repeats;i++)await s('Input.dispatchKeyEvent',{type:'rawKeyDown',windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name,autoRepeat:true});await s('Input.dispatchKeyEvent',{type:'keyUp',windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});await wait(40);}
  async function settingsCategory(name){await evaluate(function(n){document.querySelector('[data-settings-category="'+n+'"]').focus();},name);await frame();}
  async function shot(name){if(!shots)return;await frame();const r=await s('Page.captureScreenshot',{format:'png'});const file=path.join(shots,'phase3d-'+name+'-'+w+'x'+h+'.png');fs.writeFileSync(file,Buffer.from(r.data,'base64'));console.log('HOST_SCREENSHOT '+file);}
  const opens=()=>evaluate(function(){return __av.calls.filter(function(c){return c==='open';}).length;});
  const active=()=>evaluate(function(){return document.activeElement&&(document.activeElement.id||document.activeElement.streamxKey||document.activeElement.className);});
  const inside=function(id,parentId){var e=document.getElementById(id),r=e.getBoundingClientRect(),p=parentId?document.getElementById(parentId).getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight};return r.width>0&&r.height>0&&r.left>=p.left-0.5&&r.right<=p.right+0.5&&r.top>=p.top-0.5&&r.bottom<=p.bottom+0.5;};
  const visibleText=function(){return document.body.innerText;};
  await s('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  await s('Page.enable');await s('Page.navigate',{url});
  await until(function(){var p=window.__p3d;return !!(p&&p.state.local&&p.view()&&!p.busy());},'startup',60000);
  await until(function(){return document.getElementById('settings').classList.contains('hidden')&&window.__p3d.view().rows.length>0;},'live rows');
  assert(await evaluate(function(){return getComputedStyle(document.getElementById('xtream-live-test-open')).display==='none'&&getComputedStyle(document.getElementById('xtream-live-test-view')).display==='none';}),'XTREAM_TEST_VIEW_DEFAULT_OFF');
  assert(await evaluate(function(){
   if(!window.StreamXXtreamFetchLifecycle||!window.StreamXXtreamFetchApiTransport)return false;
   return new Promise(function(resolve){
    var called=0,base='https://synthetic.invalid';
    var lifecycle=window.StreamXXtreamFetchLifecycle.create({baseUrl:base,URL:URL,setTimeout:setTimeout,clearTimeout:clearTimeout,
     fetch:function(url,init){if(init.redirect==='error'&&init.credentials==='omit')called++;return Promise.resolve({status:200,text:function(){return Promise.resolve('{"ok":true}');},
      headers:{get:function(){return null;}}});}});
    var transport=window.StreamXXtreamFetchApiTransport.create({baseUrl:base,URL:URL,lifecycle:lifecycle});
    transport.request('',{}, {host:base,user:'synthetic',pass:'synthetic'},function(error,data){resolve(!error&&data.ok===true&&called===1&&lifecycle.activeCount()===0);});
   });
  }),'XTREAM_FETCH_MODULE_BROWSER_SMOKE');
  await frame();

  if(smoke){
   assert(await evaluate(function(){return window.__nativeIdbOpens>0&&window.__p3d.state.catalog&&window.__p3d.state.catalog.count===2000;}),'NATIVE_IDB_2000_CATALOG');
   await s('Page.reload',{ignoreCache:true});
   await until(function(){var p=window.__p3d;return !!(p&&p.state.local&&p.state.catalog&&p.state.catalog.count===2000&&p.view()&&!p.busy()&&p.view().rows.length);},'reopened catalog',60000);
   assert(await evaluate(function(){return window.__nativeIdbOpens>0&&__av.state==='NONE'&&__av.calls.length===0;}),'NATIVE_IDB_REOPEN_NO_AUTOPLAY');
   await evaluate(function(){window.__p3d.items.focus(0);});
   assert.equal(await evaluate(function(){return document.activeElement.streamxIndex;}),0,'INITIAL_ITEM_FOCUS');
   await key(40,'ArrowDown');
   assert.equal(await evaluate(function(){return document.activeElement.streamxIndex;}),1,'REMOTE_FOCUS_MOVED');
   await key(13,'Enter');
   await until(function(){return __av.state==='PLAYING'&&document.getElementById('app').classList.contains('playing-fullscreen');},'stub playback');
   assert.equal(await opens(),1,'STUB_ONE_OPEN');
   assert.equal(await evaluate(function(){return __av.calls.filter(function(c){return c==='prepareAsync';}).length;}),1,'STUB_ONE_PREPARE');
   assert.equal(await evaluate(function(){return __av.calls.filter(function(c){return c==='play';}).length;}),1,'STUB_ONE_PLAY');
   console.log('PASS 2k app UI smoke: native IndexedDB import/reopen, remote focus, stub AVPlay (host Chromium only)');
   return;
  }

  // 1. Live fullscreen: transparent surface, full-viewport video geometry, one open.
  await evaluate(function(){window.__p3d.items.focus(1);});const playingName=await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.name;});assert(/deliberately long/.test(playingName),'LONG_CHANNEL_FOCUSED '+playingName);await key(13,'Enter');
  await until(function(){return __av.state==='PLAYING'&&document.getElementById('app').classList.contains('playing-fullscreen');},'live playing');await frame();
  evidence.fullscreen=await evaluate(function(){var v=document.getElementById('video').getBoundingClientRect(),bg=function(id){return getComputedStyle(document.getElementById(id)).backgroundColor;};
   return {video:[v.left,v.top,v.width,v.height],app:bg('app'),panel:bg('player-panel'),body:getComputedStyle(document.body).backgroundColor,html:getComputedStyle(document.documentElement).backgroundColor,videoBorder:getComputedStyle(document.getElementById('video')).borderTopWidth};});
  assert.deepEqual(evidence.fullscreen.video,[0,0,w,h],'VIDEO_GEOMETRY');
  for(const k of ['app','panel','body','html'])assert(/rgba\(0, 0, 0, 0\)|transparent/.test(evidence.fullscreen[k]),'TRANSPARENT_'+k+' '+evidence.fullscreen[k]);
  assert.equal(evidence.fullscreen.videoBorder,'0px');assert.equal(await opens(),1,'LIVE_ONE_OPEN');
  await shot('live-fullscreen');

  // 2. Channel overlay: playing entry is named separately; arrows move focus only, never tune.
  await key(13,'Enter');await until(function(){return !document.getElementById('playback-overlay').classList.contains('hidden')&&document.getElementById('overlay-items').querySelector('.item');},'senders overlay');
  await key(40,'ArrowDown');await key(40,'ArrowDown');await frame();
  evidence.senders=await evaluate(function(inside){inside=eval('('+inside+')');var o=document.getElementById('playback-overlay').getBoundingClientRect(),a=document.activeElement,p=document.getElementById('overlay-playing');
   return {label:document.getElementById('overlay-label').textContent,playing:p.textContent,playingEllipsis:p.scrollWidth>p.clientWidth,playingVisible:inside('overlay-playing','playback-overlay'),width:o.width,right:o.right,bottom:o.bottom,focusedIsPlaying:!!(a&&a.classList.contains('selected')),focusedInside:a&&a.getBoundingClientRect().bottom<=o.bottom,panelOpaque:getComputedStyle(document.getElementById('playback-overlay')).backgroundColor};},inside.toString());
  assert.equal(evidence.senders.label,'Sender');assert.equal(evidence.senders.playing,'Läuft: '+playingName,'OVERLAY_PLAYING');
  assert(evidence.senders.playingVisible&&evidence.senders.playingEllipsis,'OVERLAY_PLAYING_ELLIPSIS');assert(evidence.senders.width<=600&&evidence.senders.right<=w&&evidence.senders.bottom<=h);
  assert(!evidence.senders.focusedIsPlaying,'FOCUS_DISTINCT_FROM_PLAYING');assert(evidence.senders.focusedInside);assert.equal(evidence.senders.panelOpaque,'rgb(21, 30, 43)');
  assert.equal(await opens(),1,'ARROWS_NEVER_TUNE');
  await shot('channel-overlay');
  await key(37,'ArrowLeft');await until(function(){return document.getElementById('overlay-label').textContent==='Gruppen'&&document.getElementById('overlay-groups').querySelector('button');},'groups overlay');
  evidence.groups=await evaluate(function(){return {playing:document.getElementById('overlay-playing').textContent,active:!!document.getElementById('overlay-groups').querySelector('.active')};});
  assert(evidence.groups.playing.indexOf('Läuft: ')===0&&evidence.groups.active,'GROUP_OVERLAY_PLAYING');
  await key(40,'ArrowDown');assert.equal(await opens(),1,'GROUP_ARROWS_NEVER_TUNE');
  await shot('group-overlay');
  evidence.listOffsets=await evaluate(function(){return {items:document.getElementById('items').scrollTop,groups:document.getElementById('category-list').scrollTop};});
  await evaluate(function(){document.getElementById('overlay-settings').focus();});await key(13,'Enter');await until(function(){return !document.getElementById('settings').classList.contains('hidden');},'overlay settings');await frame();
  evidence.overlaySettings=await evaluate(function(){return {active:document.activeElement.id,playback:window.__av.state,overlay:getComputedStyle(document.getElementById('playback-overlay')).display,library:getComputedStyle(document.querySelector('.library')).display,screen:getComputedStyle(document.getElementById('settings')).zIndex};});
  assert.equal(evidence.overlaySettings.active,'playlist-url-focus');assert.equal(evidence.overlaySettings.playback,'PLAYING');assert.equal(evidence.overlaySettings.overlay,'none');assert.equal(evidence.overlaySettings.library,'none');assert.equal(await opens(),1,'SETTINGS_NO_REOPEN');
  await key(10009,'Escape');await frame();assert.equal(await active(),'overlay-settings','OVERLAY_SETTINGS_RETURN_FOCUS');assert.equal(await opens(),1,'SETTINGS_RETURN_NO_REOPEN');
  assert.deepEqual(await evaluate(function(){return {items:document.getElementById('items').scrollTop,groups:document.getElementById('category-list').scrollTop};}),evidence.listOffsets,'SETTINGS_PRESERVES_LIST_OFFSETS');
  for(let i=0;i<3&&!(await evaluate(function(){return document.getElementById('playback-overlay').classList.contains('hidden');}));i++)await key(10009,'Escape');
  await until(function(){return document.getElementById('playback-overlay').classList.contains('hidden');},'overlay closed');assert.equal(await opens(),1,'BACK_NEVER_TUNES');
  // Stop through the real transport Stop control (single native owner closes once).
  await wait(1300);assert(await evaluate(function(){var ok=window.__p3d.vod.open();document.getElementById('vod-stop').focus();return ok&&document.activeElement.id==='vod-stop';}),'STOP_FOCUS');await key(13,'Enter');
  await until(function(){return __av.state==='NONE'&&!document.getElementById('app').classList.contains('playing-fullscreen');},'live stopped');
  await evaluate(function(){document.getElementById('items').scrollTop=448;document.getElementById('category-list').scrollTop=64;});
  await frame();evidence.libraryOffsets=await evaluate(function(){return {items:document.getElementById('items').scrollTop,groups:document.getElementById('category-list').scrollTop};});
  await evaluate(function(){document.getElementById('settings-btn').focus();});await key(13,'Enter');await until(function(){return !document.getElementById('settings').classList.contains('hidden');},'settings from Live library');
  assert.equal(await evaluate(function(){return getComputedStyle(document.querySelector('.library')).display;}),'none','LIVE_LIST_SUPPRESSED');
  await key(10009,'Escape');await frame();assert.equal(await active(),'settings-btn','LIVE_SETTINGS_RETURN_FOCUS');
  assert.deepEqual(await evaluate(function(){return {items:document.getElementById('items').scrollTop,groups:document.getElementById('category-list').scrollTop};}),evidence.libraryOffsets,'LIVE_SETTINGS_PRESERVES_SCROLL');
  assert.equal(await opens(),1,'LIVE_SETTINGS_DOES_NOT_OPEN_AVPLAY');
  await evaluate(function(){document.getElementById('search-btn').focus();});await key(13,'Enter');await until(function(){return document.getElementById('app').classList.contains('search-screen');},'search screen');
  await evaluate(function(){document.getElementById('search-focus').focus();});await key(13,'Enter');await s('Input.insertText',{text:'Fictional Channel'});await key(13,'Enter');
  await until(function(){return document.getElementById('search').value==='Fictional Channel'&&document.getElementById('search-status').textContent.length>0;},'search results');
  await evaluate(function(){document.getElementById('search-clear').focus();});await key(39,'ArrowRight');assert.equal(await active(),'search-clear','SEARCH_ROW_RIGHT_BOUNDARY');await key(37,'ArrowLeft');assert.equal(await active(),'search-focus','SEARCH_ROW_LEFT');
  await evaluate(function(){['page-prev','page-next'].forEach(function(id){var b=document.getElementById(id);b.__disabled=b.disabled;b.disabled=false;});document.getElementById('page-prev').focus();});
  await key(37,'ArrowLeft');assert.equal(await active(),'page-prev','PAGER_LEFT_BOUNDARY');await key(39,'ArrowRight');assert.equal(await active(),'page-next','PAGER_RIGHT');await key(39,'ArrowRight');assert.equal(await active(),'page-next','PAGER_RIGHT_BOUNDARY');
  await evaluate(function(){['page-prev','page-next'].forEach(function(id){var b=document.getElementById(id);b.disabled=b.__disabled;});});
  await evaluate(function(){document.getElementById('settings-btn').focus();});await key(13,'Enter');await until(function(){return !document.getElementById('settings').classList.contains('hidden');},'settings from search');
  await evaluate(function(){document.querySelector('[data-settings-category="about"]').focus();});await key(13,'Enter');
  evidence.searchSettings=await evaluate(function(){return {screen:window.__p3d.screen(),search:document.getElementById('search').value,about:!document.querySelector('[data-settings-panel="about"]').classList.contains('hidden'),library:getComputedStyle(document.querySelector('.library')).display};});
  assert.equal(evidence.searchSettings.screen,'search');assert.equal(evidence.searchSettings.search,'Fictional Channel');assert(evidence.searchSettings.about);assert.equal(evidence.searchSettings.library,'none');
  await key(10009,'Escape');await frame();assert.equal(await active(),'settings-btn','SEARCH_SETTINGS_RETURN_FOCUS');
  assert.equal(await evaluate(function(){return window.__p3d.screen();}),'search','SEARCH_SCREEN_PRESERVED');assert.equal(await evaluate(function(){return document.getElementById('search').value;}),'Fictional Channel','SEARCH_QUERY_PRESERVED');
  await key(10009,'Escape');await until(function(){return !document.getElementById('app').classList.contains('search-screen');},'search back to live');

  // 3. VOD: unknown duration hides timeline/time parts; known duration shows exact time; capabilities gate tracks.
  await evaluate(function(){window.__p3d.setView('movies');});
  await until(function(){var p=window.__p3d;return p.state.view==='movies'&&!p.busy()&&p.view()&&p.view().rows.length>0;},'movies');
  await evaluate(function(){__av.duration=0;__av.position=0;window.__p3d.items.focus(0);});await wait(1300);await key(13,'Enter');
  await until(function(){return window.__p3d.remote.context()==='movie-detail';},'detail');await evaluate(function(){document.getElementById('detail-play').focus();});
  const before=await opens();await key(38,'ArrowUp');assert.equal(await active(),'detail-play','DETAIL_UP_BOUNDARY');await key(39,'ArrowRight');assert.equal(await active(),'detail-back','DETAIL_RIGHT');await key(40,'ArrowDown');assert.equal(await active(),'detail-back','DETAIL_DOWN_BOUNDARY');await key(37,'ArrowLeft');assert.equal(await active(),'detail-play','DETAIL_LEFT');assert.equal(await opens(),before,'DETAIL_ARROWS_NEVER_PLAY');await wait(1300);await key(13,'Enter');
  await until(function(){return __av.state==='PLAYING';},'vod playing');assert.equal(await opens(),before+1,'VOD_ONE_OPEN');
  await evaluate(function(){window.__p3d.vod.open();});await frame();
  evidence.vodUnknown=await evaluate(function(){var g=function(id){var e=document.getElementById(id);return {hidden:e.classList.contains('hidden'),disabled:e.disabled,shown:e.offsetWidth>0};};
   return {time:document.getElementById('vod-time').textContent,progress:g('vod-progress'),rewind:g('vod-rewind'),audio:g('vod-audio'),track:document.getElementById('vod-track-status').offsetHeight,active:document.activeElement.id,titleEllipsis:document.getElementById('vod-title').scrollWidth>document.getElementById('vod-title').clientWidth};});
  assert.equal(evidence.vodUnknown.time,'0:00:00','UNKNOWN_DURATION_TIME');assert(evidence.vodUnknown.progress.hidden&&evidence.vodUnknown.progress.disabled&&!evidence.vodUnknown.progress.shown,'UNKNOWN_PROGRESS_HIDDEN');
  assert(evidence.vodUnknown.rewind.shown&&evidence.vodUnknown.rewind.disabled,'UNSUPPORTED_SEEK_VISIBLE_DISABLED');assert(evidence.vodUnknown.audio.shown&&!evidence.vodUnknown.audio.disabled);
  assert.equal(evidence.vodUnknown.track,0,'EMPTY_TRACK_STATUS_HIDDEN');assert.equal(evidence.vodUnknown.active,'vod-play');assert(evidence.vodUnknown.titleEllipsis,'LONG_TITLE_ELLIPSIS');
  await shot('vod-unknown');
  await evaluate(function(){__av.duration=7200000;__av.position=1200000;window.__p3d.player.getInfo();window.__p3d.vod.update();});await frame();
  evidence.vodKnown=await evaluate(function(inside){inside=eval('('+inside+')');var buttons=Array.prototype.filter.call(document.querySelectorAll('#vod-controls button'),function(b){return b.offsetWidth>0;});
   return {time:document.getElementById('vod-time').textContent,progress:inside('vod-progress','vod-controls'),panel:inside('vod-controls'),buttons:buttons.length,inside:buttons.filter(function(b){return inside(b.id,'vod-controls');}).length,timeInside:inside('vod-time','vod-controls')};},inside.toString());
  assert.equal(evidence.vodKnown.time,'0:20:00 / 2:00:00 | Rest: 1:40:00');assert(evidence.vodKnown.progress&&evidence.vodKnown.panel&&evidence.vodKnown.timeInside);assert.equal(evidence.vodKnown.inside,evidence.vodKnown.buttons);assert.equal(evidence.vodKnown.buttons,11);
  // Remote traversal: Up -> timeline, Down -> play, Right walks only visible enabled buttons.
  await key(38,'ArrowUp');assert.equal(await active(),'vod-progress');await key(40,'ArrowDown');assert.equal(await active(),'vod-play');
  const order=[];for(let i=0;i<10;i++){await key(39,'ArrowRight');order.push(await active());}
  assert.deepEqual(order,['vod-forward','vod-audio','vod-text','vod-off','vod-format','vod-menu','vod-stop','vod-settings','vod-settings','vod-settings'],'VOD_ROW_ORDER');
  for(let i=0;i<10;i++)await key(37,'ArrowLeft');assert.equal(await active(),'vod-rewind');
  await shot('vod-known');
  // Capability detection is typeof-only: wrap every native function and count invocations.
  evidence.capabilityCalls=await evaluate(function(){var a=window.webapis.avplay,n=0,saved={};Object.keys(a).forEach(function(k){if(typeof a[k]==='function'){saved[k]=a[k];a[k]=function(){n++;return saved[k].apply(this,arguments);};}});
   for(var i=0;i<5;i++)window.__p3d.player.capabilities();Object.keys(saved).forEach(function(k){a[k]=saved[k];});return n;});
  assert.equal(evidence.capabilityCalls,0,'CAPABILITY_NO_NATIVE_CALLS');
  // Unsupported track/format API at runtime while Audio owns focus: hidden, skipped, focus falls back to Play.
  evidence.capabilityLoss=await evaluate(function(){var b=document.getElementById('vod-audio');b.focus();var a=window.webapis.avplay;delete a.getTotalTrackInfo;delete a.setDisplayMethod;window.__p3d.player.pause();
   window.__p3d.vod.update();var direct=document.activeElement.id;b.classList.remove('hidden');b.disabled=false;b.focus();b.classList.add('hidden');b.disabled=true;void b.offsetWidth;
   return new Promise(function(r){requestAnimationFrame(function(){setTimeout(function(){var blurred=document.activeElement===document.body;window.__p3d.vod.update();r({direct:direct,blurred:blurred,active:document.activeElement.id});},30);});});});
  assert.deepEqual(evidence.capabilityLoss,{direct:'vod-play',blurred:true,active:'vod-play'},'CAPABILITY_LOSS_FOCUS '+JSON.stringify(evidence.capabilityLoss));
  evidence.vodUnsupported=await evaluate(function(){var g=function(id){return document.getElementById(id).offsetWidth>0;};return {audio:g('vod-audio'),text:g('vod-text'),format:g('vod-format'),off:g('vod-off'),play:document.getElementById('vod-play').textContent};});
  assert(!evidence.vodUnsupported.audio&&!evidence.vodUnsupported.text&&!evidence.vodUnsupported.format&&evidence.vodUnsupported.off,'UNSUPPORTED_HIDDEN '+JSON.stringify(evidence.vodUnsupported));
  const skipped=[];for(let i=0;i<3;i++){await key(39,'ArrowRight');skipped.push(await active());}
  assert.deepEqual(skipped,['vod-forward','vod-off','vod-menu'],'UNSUPPORTED_SKIPPED');
  // Dynamic timeline loss while the timeline owns focus (stream reports IS_LIVE): real Chrome blurs the
  // disabled node; focus must land on visible enabled Play, never body.
  evidence.timelineLoss=await evaluate(function(){var p=document.getElementById('vod-progress');p.focus();window.webapis.avplay.getStreamingProperty=function(){return 'TRUE';};window.__p3d.player.getInfo();
   // Emulate the browser blurring the node before the next update(): disable, flush layout, wait a frame.
   p.disabled=true;void p.offsetWidth;return new Promise(function(r){requestAnimationFrame(function(){setTimeout(function(){var blurred=document.activeElement===document.body;window.__p3d.vod.update();r({blurred:blurred,active:document.activeElement.id,progressDisabled:p.disabled});},30);});});});
  assert.deepEqual(evidence.timelineLoss,{blurred:true,active:'vod-play',progressDisabled:true},'TIMELINE_LOSS_FOCUS '+JSON.stringify(evidence.timelineLoss));
  await key(38,'ArrowUp');assert.equal(await active(),'vod-play','DISABLED_TIMELINE_SKIPPED');
  await shot('vod-unsupported');
  assert.equal(await opens(),before+1,'VOD_NO_RETUNE');

  // 4. Settings from VOD: compact sections, every control reachable by Remote with visible focus.
  await evaluate(function(){document.getElementById('vod-settings').focus();});await key(13,'Enter');
  await until(function(){return !document.getElementById('settings').classList.contains('hidden');},'settings');await frame();
  const screenFits=await evaluate(function(){var d=document.getElementById('settings'),r=d.getBoundingClientRect();return {fits:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,overflowX:d.scrollWidth>d.clientWidth,library:getComputedStyle(document.querySelector('.library')).display,overlay:getComputedStyle(document.getElementById('playback-overlay')).display,header:getComputedStyle(document.querySelector('.topbar')).visibility};});
  assert(screenFits.fits&&!screenFits.overflowX&&screenFits.library==='none'&&screenFits.overlay==='none'&&screenFits.header==='visible','SETTINGS_SCREEN '+JSON.stringify(screenFits));
  await evaluate(function(){window.__settingsActionClicks=0;document.querySelectorAll('#settings [data-settings-panel] button').forEach(function(b){b.addEventListener('click',function(){window.__settingsActionClicks++;});});document.querySelector('[data-settings-category="playlist"]').focus();});
  const panelState=async()=>evaluate(function(){var active=document.activeElement,panels=Array.prototype.filter.call(document.querySelectorAll('[data-settings-panel]'),function(p){return p.offsetWidth>0;}).map(function(p){return p.getAttribute('data-settings-panel');});
   return {category:active.getAttribute('data-settings-category'),pressed:Array.prototype.filter.call(document.querySelectorAll('[data-settings-category][aria-pressed="true"]'),function(b){return b.offsetWidth>0;}).map(function(b){return b.getAttribute('data-settings-category');}),panels:panels,actions:window.__settingsActionClicks,documentOverflow:document.documentElement.scrollHeight>innerHeight||document.body.scrollHeight>innerHeight,backgroundOverflow:getComputedStyle(document.body).overflow};});
  let railState=await panelState();assert.deepEqual(railState,{category:'playlist',pressed:['playlist'],panels:['playlist'],actions:0,documentOverflow:false,backgroundOverflow:'hidden'},'FOCUSED_RAIL_SELECTS_ONE_PANEL');
  await holdKey(40,'ArrowDown',2);railState=await panelState();assert.equal(railState.category,'about');assert.deepEqual(railState.pressed,['about']);assert.deepEqual(railState.panels,['about']);assert.equal(railState.actions,0,'HELD_CATEGORY_ARROWS_NEVER_ACTIVATE');
  await key(39,'ArrowRight');assert.equal(await active(),'close-settings','ABOUT_RIGHT_RETURN');
  await key(37,'ArrowLeft');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'about','ABOUT_LEFT_RETURN');
  await settingsCategory('xtream');await key(39,'ArrowRight');assert.equal(await active(),'xtream-host-focus','CATEGORY_RIGHT_ENTERS_SELECTED_PANEL');
  await key(37,'ArrowLeft');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'xtream','FIRST_COLUMN_LEFT_RETURNS_TO_RAIL');
  railState=await panelState();assert.deepEqual(railState.panels,['xtream']);assert.equal(railState.actions,0,'FOCUS_CHANGES_NEVER_ACTIVATE_PANEL_ACTIONS');
  assert.equal(railState.documentOverflow,false,'SETTINGS_NO_BACKGROUND_SCROLLBAR');assert.equal(railState.backgroundOverflow,'hidden','BACKGROUND_SCROLL_LOCKED');
  const categoryIds=['playlist','xtream','storage','about'];for(const category of categoryIds){await settingsCategory(category);
    const state=await evaluate(function(name){var button=document.querySelector('[data-settings-category="'+name+'"]'),panel=document.querySelector('[data-settings-panel="'+name+'"]'),r=panel.getBoundingClientRect(),scroll=document.querySelector('.settings-scroll').getBoundingClientRect(),b=button.getBoundingClientRect(),screen=document.getElementById('settings').getBoundingClientRect();
      return {pressed:button.getAttribute('aria-pressed'),active:button.classList.contains('active'),panel:!panel.classList.contains('hidden'),inside:r.width>0&&r.left>=scroll.left-1&&r.right<=scroll.right+1,visible:b.width>0&&b.left>=screen.left-1&&b.right<=screen.right+1,outline:getComputedStyle(button).outlineStyle+' '+getComputedStyle(button).outlineWidth};},category);
    assert.equal(state.pressed,'true','SETTINGS_PRESSED '+category+' '+JSON.stringify(state));assert(state.active&&state.panel&&state.inside&&state.visible,'SETTINGS_CATEGORY '+category+' '+JSON.stringify(state));
    const clipped=await evaluate(function(){return Array.prototype.filter.call(document.querySelectorAll('#settings button'),function(b){return b.offsetWidth&&b.scrollWidth>b.clientWidth;}).map(function(b){return {id:b.id,text:b.textContent,width:b.clientWidth,scroll:b.scrollWidth};});});
    assert.deepEqual(clipped,[],'SETTINGS_BUTTON_LABELS '+category+' '+JSON.stringify(clipped));}
  evidence.about=await evaluate(function(){var version=document.getElementById('about-version'),platform=document.getElementById('about-platform');return {version:version.textContent,platform:platform.textContent,platformFits:platform.scrollWidth<=platform.clientWidth,versionBounds:version.getBoundingClientRect().width>0,platformBounds:platform.getBoundingClientRect().width>0};});
  assert(/^Version: /.test(evidence.about.version)&&/^Plattform: /.test(evidence.about.platform)&&evidence.about.platformFits&&evidence.about.versionBounds&&evidence.about.platformBounds,'ABOUT_RUNTIME_METADATA '+JSON.stringify(evidence.about));
  // Select and reopen every panel through the remote, keeping the VOD return context.
  let selected=3;
  for(let target=0;target<categoryIds.length;target++){
   while(selected>target){await key(38,'ArrowUp');selected--;}
   while(selected<target){await key(40,'ArrowDown');selected++;}
   await key(13,'Enter');await key(10009,'Escape');await frame();assert.equal(await active(),'vod-settings','SETTINGS_CATEGORY_RETURN '+categoryIds[target]);
   await key(13,'Enter');await frame();
   const focus=await evaluate(function(){var a=document.activeElement,s=document.getElementById('settings'),r=a.getBoundingClientRect();return {inside:s.contains(a),visible:r.width>0&&r.height>0&&getComputedStyle(a).visibility==='visible',id:a.id,category:a.getAttribute('data-settings-category')};});
   assert(focus.inside&&focus.visible,'REOPEN_SETTINGS_FOCUS '+categoryIds[target]+' '+JSON.stringify(focus));
   if(target!==3)await key(37,'ArrowLeft');
   assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),categoryIds[target],'SETTINGS_LEFT_CATEGORY');
   await key(39,'ArrowRight');
   if(target!==3){assert.notEqual(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),categoryIds[target],'SETTINGS_RIGHT_PANEL');await key(37,'ArrowLeft');}
   else assert.equal(await active(),'close-settings','EMPTY_PANEL_CLOSE_FALLBACK');
   if(target===3)await key(37,'ArrowLeft');
  }
  await key(38,'ArrowUp');await key(38,'ArrowUp');await key(13,'Enter');
  await evaluate(function(){Array.prototype.forEach.call(document.querySelectorAll('[data-settings-panel="xtream"] button'),function(b){b.disabled=true;});});
  await key(10009,'Escape');await key(13,'Enter');await frame();
  assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'xtream','DISABLED_PANEL_CATEGORY_FALLBACK');
  await evaluate(function(){Array.prototype.forEach.call(document.querySelectorAll('[data-settings-panel="xtream"] button'),function(b){b.disabled=false;});});
  await settingsCategory('xtream');await evaluate(function(){document.getElementById('xtream-host-focus').focus();window.__arrowClicks=0;['xtream-host-focus','xtream-user-focus','xtream-pass-focus','load-xtream'].forEach(function(id){document.getElementById(id).addEventListener('click',function(){window.__arrowClicks++;});});});
  const walk=[];for(const code of [39,39,40,38,37,37]){const m=await evaluate(function(){var a=document.activeElement,s=document.getElementById('settings').getBoundingClientRect(),r=a.getBoundingClientRect(),cs=getComputedStyle(a);
    return {id:a.id,visible:r.width>0&&r.top>=s.top-1&&r.bottom<=s.bottom+1&&r.left>=s.left-0.5&&r.right<=s.right+0.5,outline:cs.outlineStyle+' '+cs.outlineWidth};});
   walk.push(m);await key(code,code===39?'ArrowRight':code===37?'ArrowLeft':code===40?'ArrowDown':'ArrowUp');}
  evidence.settingsWalk=walk.map(m=>m.id);
  for(const id of ['xtream-host-focus','xtream-user-focus','xtream-pass-focus','load-xtream'])assert(evidence.settingsWalk.includes(id),'SETTINGS_REACHABLE '+id+' '+evidence.settingsWalk);
  const stroke=w>=1920?'4px':'3px';for(const m of walk){assert(m.visible,'SETTINGS_FOCUS_VISIBLE '+m.id);assert.equal(m.outline,'solid '+stroke,'SETTINGS_FOCUS_STROKE '+m.id);}
  assert.equal(await evaluate(function(){return window.__arrowClicks;}),0,'SETTINGS_ARROWS_NEVER_ACTIVATE');
  await evaluate(function(){document.getElementById('xtream-host-focus').focus();document.getElementById('xtream-user-focus').disabled=true;});
  await key(39,'ArrowRight');assert.equal(await active(),'xtream-pass-focus','SETTINGS_SKIP_DISABLED');await evaluate(function(){document.getElementById('xtream-user-focus').disabled=false;});
  await evaluate(function(){document.getElementById('xtream-host-focus').focus();document.getElementById('xtream-user-focus').style.visibility='hidden';});
  await key(39,'ArrowRight');assert.equal(await active(),'xtream-pass-focus','SETTINGS_SKIP_HIDDEN');await evaluate(function(){document.getElementById('xtream-user-focus').style.visibility='';});
  await evaluate(function(){document.getElementById('close-settings').focus();});await key(40,'ArrowDown');assert(['xtream-host-focus','xtream-user-focus','xtream-pass-focus'].includes(await active()),'SETTINGS_FIRST_ROW');
  await evaluate(function(){document.getElementById('xtream-host-focus').focus();});await key(37,'ArrowLeft');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'xtream','SETTINGS_LEFT_EDGE');
  await evaluate(function(){document.querySelector('[data-settings-category="storage"]').focus();});await key(39,'ArrowRight');assert.equal(await active(),'storage-info','FOCUSED_CATEGORY_ENTERS_ITS_PANEL');
  await shot('settings');
  await settingsCategory('storage');
  const storageRows=await evaluate(function(){var rows=[];Array.prototype.forEach.call(document.querySelectorAll('.settings-actions button'),function(b){var r=b.getBoundingClientRect(),row=rows.filter(function(x){return Math.abs(x.top-r.top)<2;})[0];if(!row){row={top:r.top,buttons:[]};rows.push(row);}row.buttons.push({id:b.id,left:r.left});b.addEventListener('click',function(){window.__arrowClicks++;});});return rows.sort(function(a,b){return a.top-b.top;}).map(function(row){return row.buttons.sort(function(a,b){return a.left-b.left;}).map(function(b){return b.id;});});});
  for(const row of storageRows)for(let i=0;i<row.length;i++){
   await evaluate(function(id){document.getElementById(id).focus();},row[i]);await key(39,'ArrowRight');assert.equal(await active(),row[Math.min(i+1,row.length-1)],'STORAGE_RIGHT '+row[i]);
   await evaluate(function(id){document.getElementById(id).focus();},row[i]);await key(37,'ArrowLeft');
   if(i)assert.equal(await active(),row[i-1],'STORAGE_LEFT '+row[i]);else assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'storage','STORAGE_ROW_LEFT_EDGE');
  }
  for(let n=0;n<storageRows.length;n++)for(const id of storageRows[n]){
   for(const [code,next] of [[38,n-1],[40,n+1]]){
    if(next<0||next>=storageRows.length)continue;
    const expected=await evaluate(function(from,choices){var r=document.getElementById(from).getBoundingClientRect(),x=r.left+r.width/2;return choices.map(function(id){var b=document.getElementById(id).getBoundingClientRect();return {id:id,d:Math.abs(b.left+b.width/2-x)};}).sort(function(a,b){return a.d-b.d;})[0].id;},id,storageRows[next]);
    await evaluate(function(id){document.getElementById(id).focus();},id);await key(code,code===38?'ArrowUp':'ArrowDown');assert.equal(await active(),expected,'STORAGE_NEAREST_COLUMN '+id);
   }
  }
  assert.equal(await evaluate(function(){return window.__arrowClicks;}),0,'STORAGE_ARROWS_NEVER_ACTIVATE');
  await evaluate(function(){document.getElementById('storage-info').focus();});await key(13,'Enter');
  await until(function(){return document.getElementById('storage-status').textContent.indexOf('Generationen:')>=0||document.getElementById('storage-status').textContent.indexOf('Katalog / Generationen:')>=0||document.getElementById('storage-status').textContent.indexOf('fehlgeschlagen')>=0;},'manual storage info');await frame();
  evidence.storage=await evaluate(function(){return {text:document.getElementById('storage-status').textContent,status:document.getElementById('settings-status').textContent,duplicate:document.getElementById('storage-status').textContent===document.getElementById('settings-status').textContent};});
  assert(evidence.storage.text.length>0&&!evidence.storage.duplicate,'DIAGNOSTIC_SINGLE_PRESENTATION '+JSON.stringify(evidence.storage));
  await evaluate(function(){var repo=window.__p3d.repository;window.__storageInfo=repo.storageInfo;repo.storageInfo=function(callback){callback(null,{complete:false,status:'deadline',generations:1,entries:19,groups:3,bytes:2048});return {cancel:function(){}};};document.getElementById('storage-info').focus();});await key(13,'Enter');
  evidence.partialStorage=await evaluate(function(){var repo=window.__p3d.repository;repo.storageInfo=window.__storageInfo;return document.getElementById('storage-status').textContent;});
  assert(/Gezählte Einträge: 19/.test(evidence.partialStorage)&&/unvollständig: Zeitlimit/.test(evidence.partialStorage),'PARTIAL_DIAGNOSTIC '+evidence.partialStorage);
  assert(/\nGenerationen:/.test(evidence.partialStorage)&&/\nLogische Größe/.test(evidence.partialStorage)&&/\nLetzte Speicheroperation:/.test(evidence.partialStorage)&&/\nFehler:/.test(evidence.partialStorage)&&/\nNative Quote/.test(evidence.partialStorage),'DIAGNOSTIC_LABELLED_ROWS');
  await evaluate(function(){var s=document.getElementById('storage-status');s.textContent=s.textContent.replace('Gezählte Einträge: 19','Gezählte Einträge: '+Array(401).join('1234567890'));document.getElementById('metrics-btn').focus();});
  await key(40,'ArrowDown');assert.equal(await active(),'storage-status','DIAGNOSTIC_KEYBOARD_REACHABLE');
  for(let i=0;i<20;i++)await key(40,'ArrowDown');
  const diagnostic=await evaluate(function(){var s=document.getElementById('storage-status'),box=document.querySelector('.settings-scroll'),r=s.getBoundingClientRect(),b=box.getBoundingClientRect();return {bottomVisible:r.bottom<=b.bottom+1,noOverflow:s.scrollWidth<=s.clientWidth&&box.scrollWidth<=box.clientWidth,scrollTop:box.scrollTop};});
  assert(diagnostic.bottomVisible&&diagnostic.noOverflow&&diagnostic.scrollTop>0,'DIAGNOSTIC_SCROLL_AND_WRAP '+JSON.stringify(diagnostic));
  await key(10009,'Escape');assert.equal(await active(),'storage-info','DIAGNOSTIC_BACK_FOCUS');
  await evaluate(function(){document.getElementById('metrics-btn').focus();});await key(13,'Enter');await frame();
  evidence.metrics=await evaluate(function(inside){inside=eval('('+inside+')');var m=document.getElementById('metrics-panel');m.focus();return {shown:m.offsetHeight>0,visible:inside('metrics-panel','settings'),height:m.getBoundingClientRect().height};},inside.toString());
  assert(evidence.metrics.shown&&evidence.metrics.visible,'METRICS_VISIBLE');await key(10009,'Escape');
  await settingsCategory('storage');await evaluate(function(){var r=window.__p3d.repository;window.__lateStorageOriginal=r.storageInfo;r.storageInfo=function(callback){window.__lateStorageCallback=callback;return{cancel:function(){}};};document.getElementById('storage-info').focus();});await key(13,'Enter');
  await until(function(){return typeof window.__lateStorageCallback==='function';},'held storage diagnostic');
  await key(37,'ArrowLeft');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'storage','LATE_DIAGNOSTIC_RETURN_TO_RAIL');
  await key(40,'ArrowDown');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'about','LATE_DIAGNOSTIC_SWITCH_PANEL');
  await evaluate(function(){window.__lateStorageCallback(null,{complete:false,status:'deadline',generations:1,entries:987654,groups:3,bytes:2048});});
  await frame();
  evidence.lateDiagnostic=await evaluate(function(){return {active:document.activeElement.getAttribute('data-settings-category'),visiblePanel:Array.prototype.filter.call(document.querySelectorAll('[data-settings-panel]'),function(p){return p.offsetWidth>0;}).map(function(p){return p.getAttribute('data-settings-panel');}),staleText:document.body.innerText.indexOf('Gezählte Einträge: 987654')>=0,status:document.getElementById('storage-status').textContent};});
  assert.equal(evidence.lateDiagnostic.active,'about');assert.deepEqual(evidence.lateDiagnostic.visiblePanel,['about']);assert.equal(evidence.lateDiagnostic.staleText,false,'HIDDEN_DIAGNOSTIC_TEXT_NOT_RENDERED');
  await key(38,'ArrowUp');assert.equal(await evaluate(function(){return document.activeElement.getAttribute('data-settings-category');}),'storage','LATE_DIAGNOSTIC_REOPEN');assert(/Gezählte Einträge: 987654/.test(await evaluate(function(){return document.getElementById('storage-status').textContent;})),'LATE_DIAGNOSTIC_REMAINS_CURRENT');
  await evaluate(function(){window.__p3d.repository.storageInfo=window.__lateStorageOriginal;});

  // 5. Credential masking: reveal only the edited field; Enter/Done commit, Cancel/Back restore, blur commits, close/pagehide interrupt.
  await settingsCategory('xtream');
  async function edit(id,value,finishKey){await evaluate(function(id){document.getElementById(id+'-focus').focus();},id);await key(13,'Enter');
   await until(function(){return document.activeElement&&document.activeElement.tagName==='INPUT';},'edit '+id);
   await evaluate(function(id){var f=document.getElementById(id);f.value='';},id);await s('Input.insertText',{text:value});
   const during=await evaluate(function(id){var f=document.getElementById(id);return {type:f.type,shown:f.offsetWidth>0,proxyShown:document.getElementById(id+'-focus').offsetWidth>0,text:document.body.innerText,warning:document.getElementById('credential-warning').offsetHeight>0,label:f.getAttribute('aria-label')};},id);
   if(finishKey)await key(finishKey[0],finishKey[1]);return during;}
  const host=await edit('xtream-host',SENTINEL.host,[13,'Enter']);assert(host.shown&&!host.proxyShown,'EDITED_FIELD_REVEALED');assert(host.warning,'PRIVACY_WARNING_DURING_EDIT');assert.equal(host.label,'Xtream-Server-URL eingeben');
  for(const v of [SENTINEL.user,SENTINEL.pass])assert(!host.text.includes(v));
  const user=await edit('xtream-user',SENTINEL.user,[65376,'Done']);assert(!user.text.includes(SENTINEL.host),'OTHER_FIELD_MASKED_WHILE_EDITING');
  const pass=await edit('xtream-pass',SENTINEL.pass,[65385,'Cancel']);assert.equal(pass.type,'password','PASSWORD_STAYS_MASKED');
  await settingsCategory('playlist');
  const plist=await edit('playlist-url',SENTINEL.url,null);await evaluate(function(){document.getElementById('load-playlist').focus();});await frame();
  evidence.masking=await evaluate(function(s){var t=document.body.innerText;Array.prototype.forEach.call(document.querySelectorAll('*'),function(n){for(var i=0;i<n.attributes.length;i++)t+=' '+n.attributes[i].value;});var leak=Object.keys(s).filter(function(k){return t.indexOf(s[k])>=0||t.indexOf('sentinel')>=0;});
   return {leak:leak,values:[document.getElementById('xtream-host').value===s.host,document.getElementById('xtream-user').value===s.user,document.getElementById('xtream-pass').value==='',document.getElementById('playlist-url').value===s.url],
    proxies:['playlist-url','xtream-host','xtream-user','xtream-pass'].map(function(id){return document.getElementById(id+'-focus').textContent;}),inputsHidden:['playlist-url','xtream-host','xtream-user','xtream-pass'].every(function(id){return document.getElementById(id).offsetWidth===0;}),warning:document.getElementById('credential-warning').offsetHeight>0};},SENTINEL);
  assert.deepEqual(evidence.masking.leak,[],'CREDENTIAL_LEAK');assert.deepEqual(evidence.masking.values,[true,true,true,true],'VALUES_PRESERVED');assert(evidence.masking.inputsHidden,'REMASKED_AFTER_BLUR');assert(!evidence.masking.warning,'WARNING_HIDDEN_AFTER_EDIT');
  assert.deepEqual(evidence.masking.proxies,['•••••••• (hinterlegt)','•••••••• (hinterlegt)','•••••••• (hinterlegt)','Passwort bearbeiten'],'MASKED_PROXIES_CANCEL_RESTORED_EMPTY');assert(!plist.text.includes(SENTINEL.host));
  await shot('settings-masked');
  // Back while editing restores the pre-edit value; then close and reopen: still masked.
  await settingsCategory('xtream');
  await edit('xtream-host','http://draft-discarded.invalid',null);await key(10009,'Escape');
  await evaluate(function(){document.getElementById('close-settings').focus();});await key(13,'Enter');
  await evaluate(function(){document.getElementById('vod-settings').focus();});await key(13,'Enter');await frame();
  const reopened=await evaluate(function(s){return {leak:document.body.innerText.indexOf('sentinel')>=0,hostHidden:document.getElementById('xtream-host').offsetWidth===0,value:document.getElementById('xtream-host').value===s.host};},SENTINEL);
  assert(!reopened.leak&&reopened.hostHidden&&reopened.value,'REMASK_ON_CLOSE '+JSON.stringify(reopened));

  // 6. Dialogs: reset confirmation inside settings, then resume/error/operation dialogs fit and focus visibly.
  await settingsCategory('storage');await evaluate(function(){document.getElementById('catalog-reset').focus();});await key(13,'Enter');await frame();
  evidence.reset=await evaluate(function(inside){inside=eval('('+inside+')');return {no:inside('reset-no','settings'),yes:inside('reset-yes','settings'),active:document.activeElement.id};},inside.toString());
  assert(evidence.reset.no&&evidence.reset.yes&&evidence.reset.active==='reset-no','RESET_DIALOG');await shot('reset-dialog');await key(40,'ArrowDown');assert.equal(await active(),'reset-no','RESET_DOWN_BOUNDARY');await key(39,'ArrowRight');assert.equal(await active(),'reset-yes','RESET_MODAL_PRIORITY');await key(37,'ArrowLeft');assert.equal(await active(),'reset-no','RESET_MODAL_CANCEL_PRIORITY');await key(10009,'Escape');
  assert.equal(await evaluate(function(){return document.getElementById('reset-dialog').classList.contains('hidden');}),true,'RESET_DISMISSED');
  await evaluate(function(){document.getElementById('playback-error').classList.remove('hidden');document.getElementById('dismiss-error').focus();});
  await key(10009,'Escape');await frame();assert.equal(await active(),'storage-info','ERROR_RETURN_VISIBLE_PANEL');
  for(const [modal,focus] of [['vod-resume','vod-continue'],['playback-error','dismiss-error'],['operation-dialog','operation-message']]){
   const m=await evaluate(function(modal,focus,inside){inside=eval('('+inside+')');document.getElementById('settings').classList.add('hidden');document.getElementById('app').classList.remove('settings-active');var el=document.getElementById(modal);el.classList.remove('hidden');
    if(modal==='vod-resume'){document.getElementById('vod-resume-text').textContent='Bei 0:20:00 fortsetzen?';['vod-continue','vod-restart','vod-cancel'].forEach(function(id){document.getElementById(id).tabIndex=0;});}
    if(modal==='operation-dialog')document.getElementById('operation-message').textContent='Wiedergabe wird sicher beendet …';
    document.getElementById(focus).focus();var d=el.querySelector('.dialog').getBoundingClientRect(),cs=getComputedStyle(document.activeElement);
    var buttons=Array.prototype.filter.call(el.querySelectorAll('button'),function(b){return b.offsetWidth>0;});
    return {fits:d.left>=0&&d.right<=innerWidth&&d.top>=0&&d.bottom<=innerHeight,buttons:buttons.length,inside:buttons.filter(function(b){return inside(b.id,modal);}).length,focus:document.activeElement.id,outline:cs.outlineStyle,backdrop:getComputedStyle(el).backgroundColor,z:+getComputedStyle(el).zIndex};},modal,focus,inside.toString());
   assert(m.fits&&m.inside===m.buttons&&m.focus===focus,'DIALOG '+modal+' '+JSON.stringify(m));if(modal!=='operation-dialog')assert.equal(m.outline,'solid');
   evidence[modal]={buttons:m.buttons,z:m.z};await shot(modal);await evaluate(function(modal){document.getElementById(modal).classList.add('hidden');},modal);
  }
  // 7. Background while editing: pagehide interrupts the edit, restores the pre-edit value and remasks.
  await evaluate(function(){document.getElementById('vod-resume').classList.add('hidden');window.__p3d.openSettings();});
  await settingsCategory('xtream');
  await edit('xtream-user','draft_discarded_user',null);
  const bg=await evaluate(function(s){window.dispatchEvent(new Event('pagehide'));return {hidden:document.getElementById('xtream-user').offsetWidth===0,value:document.getElementById('xtream-user').value===s.user,leak:document.body.innerText.indexOf('sentinel')>=0||document.body.innerText.indexOf('draft_discarded')>=0};},SENTINEL);
  assert(bg.hidden&&bg.value&&!bg.leak,'REMASK_ON_PAGEHIDE');
  evidence.calls=await evaluate(function(){var c={};__av.calls.forEach(function(n){c[n]=(c[n]||0)+1;});return c;});
  assert.equal(evidence.calls.open,2,'TOTAL_OPENS');assert.equal(evidence.calls.prepareAsync,2,'TOTAL_PREPARES');
  console.log('PASS installed browser Phase 3D player/settings (host Chrome, production app, fictional data, stubbed AVPlay) '+JSON.stringify(evidence));
 }finally{if(watchdog)clearTimeout(watchdog);child.kill();await wait(200);}
}
async function runLiveTestView(w,h){
 const url=stage(true),child=cp.spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1',
  '--window-size='+w+','+h,'--user-data-dir='+path.join(temp,'profile-live-'+w),'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 const send=cdp(child);
 try{
  const {targetInfos}=await send('Target.getTargets'),page=targetInfos.find(t=>t.type==='page');assert(page,'LIVE_VIEW_NO_PAGE '+stderr);
  const {sessionId}=await send('Target.attachToTarget',{targetId:page.targetId,flatten:true}),s=(m,p)=>send(m,p,sessionId);
  async function evaluate(fn,...args){const r=await s('Runtime.evaluate',{expression:'('+fn+')('+args.map(a=>JSON.stringify(a)).join(',')+')',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error('LIVE_VIEW_PAGE_EXCEPTION '+JSON.stringify(r.exceptionDetails).slice(0,600));return r.result.value;}
  async function frame(){await evaluate(function(){return new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(resolve,50);});});});});}
  async function until(fn,label,ms=60000){const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(fn))return;await wait(40);}const state=await evaluate(function(){return {active:window.__p3d.xtreamLiveTest.active(),type:window.__p3d.xtreamLiveTest.snapshot()&&window.__p3d.xtreamLiveTest.snapshot().type,movieTab:document.getElementById('xtream-live-test-movies').getAttribute('aria-pressed'),heading:document.getElementById('xtream-live-test-heading').textContent,status:document.getElementById('xtream-live-test-status').textContent,groups:document.querySelectorAll('#xtream-live-test-groups button').length,rows:document.querySelectorAll('#xtream-live-test-items button:not(.hidden)').length,source:window.__p3d.xtreamController.snapshot()};});throw Error('LIVE_VIEW_TIMEOUT '+label+' '+JSON.stringify(state));}
  async function click(id,selector){const point=await evaluate(function(target,query){var node=target?document.getElementById(target):document.querySelector(query),r=node&&node.getBoundingClientRect();return r&&r.width&&r.height?{x:r.left+r.width/2,y:r.top+r.height/2}:null;},id,selector);assert(point,'LIVE_VIEW_CLICK_TARGET '+(id||selector));await s('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});await s('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});}
  async function key(code,name){for(const type of ['rawKeyDown','keyUp'])await s('Input.dispatchKeyEvent',{type,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});await wait(40);}
  async function loginSynthetic(){await evaluate(function(){document.getElementById('xtream-live-test-host').value='http://example.invalid';document.getElementById('xtream-live-test-user').value='fixture_user_84f';document.getElementById('xtream-live-test-pass').value='fixture_pass_84f';});await click('xtream-live-test-login-button');return evaluate(function(){return {hasSession:!!window.__p3d.xtreamCredentials.read(),status:document.getElementById('xtream-live-test-status').textContent,loginVisible:!document.getElementById('xtream-live-test-login').classList.contains('hidden')};});}
  await s('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  await s('Page.enable');await s('Page.navigate',{url});
  await until(function(){var p=window.__p3d;return !!(p&&p.state.local&&p.view()&&!p.busy()&&document.getElementById('settings').classList.contains('hidden'));},'app startup');
  assert(await evaluate(function(){return getComputedStyle(document.getElementById('xtream-live-test-open')).display!=='none'&&window.__p3d.xtreamLiveTest.active()===false;}),'LIVE_VIEW_HOST_SWITCH_ON');
  await click('xtream-live-test-open');
  assert(await evaluate(function(){return window.__p3d.xtreamCredentials.read()===null&&window.__p3d.xtreamCredentials.capability().persistent===false&&document.getElementById('xtream-live-test-host')===document.activeElement&&document.getElementById('xtream-live-test-content').classList.contains('hidden')&&window.__xtreamFixture.count()===0;}),'RAM_ONLY_LOGIN_REQUIRED');
  const loginResult=await loginSynthetic();assert(loginResult.hasSession,'RAM_LOGIN_NOT_ACCEPTED '+JSON.stringify(loginResult));
  await until(function(){return !document.getElementById('xtream-live-test-view').classList.contains('hidden')&&document.querySelector('#xtream-live-test-items button:not(.hidden)');},'test view entry');
  assert(await evaluate(function(){return window.__p3d.xtreamLiveTest.active()&&window.__p3d.xtreamCredentials.capability().persistent===false&&document.getElementById('xtream-live-test-pass').value===''&&window.__p3d.state.local&&document.querySelector('#items .item:not(.hidden)');}),'LIVE_VIEW_SEPARATE_FROM_LEGACY_RAM_ONLY');
  const first=await evaluate(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)').streamxRecord.name;});
  assert.equal(first,'Synthetic Title 0','LIVE_VIEW_FIRST_PAGE');
  await evaluate(function(){var row=document.querySelector('#items .item:not(.hidden)');window.__p3d.playback.start(row.streamxRecord,{type:'live',groupId:row.streamxRecord.groupId,catalogId:row.streamxRecord.catalogId});});
  await until(function(){return window.__av.state==='PLAYING'&&window.__p3d.player.snapshot().state==='PLAYING';},'legacy playback starts');
  const legacyBefore=await evaluate(function(){return window.__av.calls.filter(function(v){return v==='open';}).length;});
  await evaluate(function(){var c=window.__p3d.xtreamController;window.__resolvePlay=c.resolvePlay;c.resolvePlay=function(ref,cb){window.__resolvePlay(ref,function(e,r){window.__latePlay=function(){cb(e,r);};});};});
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await evaluate(function(){window.__p3d.xtreamController.setSource('changed');window.__latePlay();window.__p3d.xtreamController.setSource('host-test');window.__p3d.xtreamController.resolvePlay=window.__resolvePlay;});
  assert.equal(await evaluate(function(){return window.__av.calls.filter(function(v){return v==='open';}).length;}),legacyBefore,'SOURCE_SWITCH_FENCES_LATE_PLAY');
  await key(10009,'Escape');
  await evaluate(function(){window.__p3d.playback.exit();});
  await click('xtream-live-test-open');
  await until(function(){return !!document.querySelector('#xtream-live-test-items button:not(.hidden)');},'reconnect after source switch');
  await evaluate(function(){window.__p3d.xtreamController.resolvePlay=function(ref,cb){cb({code:'fixture_pass_84f'});};});
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  assert(await evaluate(function(){return /Wiedergabe nicht verfügbar/.test(document.getElementById('xtream-live-test-status').textContent);}), 'SAFE_PLAY_ERROR');
  assert.equal(await evaluate(function(){return window.__av.calls.filter(function(v){return v==='open';}).length;}),legacyBefore,'FAILED_PLAY_PRESERVES_LEGACY');
  await evaluate(function(){window.__p3d.xtreamController.resolvePlay=window.__resolvePlay;});
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){return window.__p3d.player.entry()&&window.__p3d.player.entry().stableId==='host-test:live:0'&&window.__av.state==='PLAYING';},'explicit test playback');
  assert.equal(await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.stableId;}),'host-test:live:0','LIVE_PLAY_FOCUS');
  assert.equal(await evaluate(function(){return window.__av.calls.filter(function(v){return v==='open';}).length;}),legacyBefore+1,'LIVE_PLAY_USES_NATIVE_OWNER');
  await click(null,'#xtream-live-test-items button:not(.hidden):nth-of-type(2)');
  await until(function(){return window.__p3d.player.entry()&&window.__p3d.player.entry().stableId==='host-test:live:1'&&window.__av.state==='PLAYING';},'test channel change');
  await evaluate(function(){document.getElementById('xtream-live-test-query').value='Synthetic';});
  await click('xtream-live-test-search');
  await until(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===53&&p.rows.length===50;},'global Live search');
  await click('xtream-live-test-next');
  await until(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===53&&p.rows.length===3;},'global Live search next page');
  assert.equal(await evaluate(function(){return window.__p3d.xtreamLiveTest.snapshot().rows.length;}),3,'SEARCH_CROSS_GROUP_PAGE');
  await click('xtream-live-test-prev');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){return window.__p3d.player.entry()&&window.__p3d.player.entry().stableId==='host-test:live:0'&&window.__av.state==='PLAYING';},'explicit search play');
  const searchPlayback=await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});});
  await key(10009,'Escape');
  assert(await evaluate(function(){return document.activeElement.id==='xtream-live-test-live'&&document.getElementById('xtream-live-test-query').value==='Synthetic'&&window.__p3d.xtreamLiveTest.active();}),'SEARCH_BACK_LIVE_CATEGORY');
  assert.deepEqual(await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});}),searchPlayback,'SEARCH_BACK_NO_RETUNE');
  await click('xtream-live-test-movies');
  await until(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='movies'&&p.total===53;},'global movie search');
  await key(10009,'Escape');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-movies','SEARCH_BACK_MOVIE_CATEGORY');
  await click('xtream-live-test-series');
  await until(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.total===53;},'global series search');
  await key(10009,'Escape');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-series','SEARCH_BACK_SERIES_CATEGORY');
  await click('xtream-live-test-live');
  await key(10009,'Escape');
  await key(10009,'Escape');
  await evaluate(function(){window.__p3d.playback.exit();window.__p3d.playback.returnTo();document.getElementById('video').focus();window.__p3d.xtreamLiveTest.enter();});
  await until(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.rows[0].name==='Synthetic Title 0';},'return to regular Live view');
  const playbackBefore=await evaluate(function(){return {state:window.__p3d.player.snapshot().state,calls:window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;})};});
  await click('xtream-live-test-next');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Title 50';},'next title page');
  await click('xtream-live-test-prev');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Title 0';},'previous title page');
  await click('xtream-live-test-groups-next');
  await until(function(){return document.querySelectorAll('#xtream-live-test-groups button').length===1;},'next group page');
  await click(null,'#xtream-live-test-groups button');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Title 51';},'group selection');
  await click('xtream-live-test-groups-prev');
  await click(null,'#xtream-live-test-groups button');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Title 0';},'first group restored');
  await evaluate(function(){window.__xtreamFixture.hold(true);window.__refreshStart=window.__xtreamFixture.count();});
  await click('xtream-live-test-refresh');
  await click('xtream-live-test-next');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Title 50';},'navigate during refresh');
  await evaluate(function(){window.__xtreamFixture.completeFrom(window.__refreshStart,true);});
  assert(await evaluate(function(){return /bisherige Daten bleiben/.test(document.getElementById('xtream-live-test-status').textContent)&&document.querySelector('#xtream-live-test-items button:not(.hidden)').streamxRecord.name==='Synthetic Title 50';}),'LIVE_REFRESH_ERROR_PRESERVES_CURRENT_PAGE');
  await click('xtream-live-test-refresh');
  await until(function(){return /bisherige Daten bleiben/.test(document.getElementById('xtream-live-test-status').textContent);},'refresh timeout',2000);
  assert(await evaluate(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)').streamxRecord.name==='Synthetic Title 50'&&window.__p3d.xtreamController.activeTransportRequests()===0;}),'LIVE_REFRESH_TIMEOUT_PRESERVES_PAGE');
  await evaluate(function(){window.__xtreamFixture.update();window.__xtreamFixture.hold(false);});
  await click('xtream-live-test-refresh');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Updated Title 50';},'refresh retains current page');
  assert.deepEqual(await evaluate(function(){return {state:window.__p3d.player.snapshot().state,calls:window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;})};}),playbackBefore,'REFRESH_DID_NOT_RETUNE');
  await evaluate(function(){window.__xtreamFixture.hold(true);window.__xtreamFixture.deferAbort(true);window.__oldStart=window.__xtreamFixture.count();});
  await click('xtream-live-test-refresh');
  await evaluate(function(){window.__oldEnd=window.__xtreamFixture.count();});
  const beforeBack=await evaluate(function(){return {active:window.__p3d.xtreamLiveTest.active(),context:window.__p3d.remote.context(),focus:document.activeElement&&document.activeElement.id};});
  await key(10009,'Escape');
  const afterBack=await evaluate(function(){return {hidden:document.getElementById('xtream-live-test-view').classList.contains('hidden'),focus:document.activeElement&&document.activeElement.id,active:window.__p3d.xtreamLiveTest.active(),context:window.__p3d.remote.context()};});
  assert(afterBack.hidden&&afterBack.focus==='video','LIVE_VIEW_REMOTE_BACK '+JSON.stringify({before:beforeBack,after:afterBack}));
  assert.equal(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests();}),2,'ABORT_WAITS_FOR_TERMINAL_EVENT');
  await evaluate(function(){window.__p3d.playback.exit();});
  await click('xtream-live-test-open');
  const loadingFocus=await evaluate(function(){return {id:document.activeElement.id,active:window.__p3d.xtreamLiveTest.active(),status:document.getElementById('xtream-live-test-status').textContent,screen:window.__p3d.remote.context()};});
  assert.equal(loadingFocus.id,'xtream-live-test-view','LOADING_FOCUS_ROOT '+JSON.stringify(loadingFocus));
  await key(40,'ArrowDown');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-cancel','LOADING_REMOTE_CANCEL');
  await key(37,'ArrowLeft');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-refresh','LOADING_REMOTE_REFRESH');
  await key(38,'ArrowUp');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-close','LOADING_REMOTE_CLOSE');
  await key(40,'ArrowDown');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-refresh','CLOSE_TO_LIFECYCLE');
  await evaluate(function(){window.__xtreamFixture.completeRange(window.__oldStart,window.__oldEnd,false);window.__xtreamFixture.deferAbort(false);window.__xtreamFixture.hold(false);window.__xtreamFixture.completeRange(window.__oldEnd,window.__oldEnd+1,false);});
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Updated Title 0';},'reentry after stale refresh');
  assert.equal(await evaluate(function(){return document.activeElement.id;}),'xtream-live-test-refresh','ASYNC_DID_NOT_STEAL_FOCUS');
  await evaluate(function(){window.__xtreamFixture.hold(true);window.__xtreamFixture.deferAbort(true);window.__cancelStart=window.__xtreamFixture.count();});
  await click('xtream-live-test-refresh');
  await click('xtream-live-test-cancel');
  assert(await evaluate(function(){return /abgebrochen/.test(document.getElementById('xtream-live-test-status').textContent)&&document.activeElement.id==='xtream-live-test-view'&&window.__p3d.xtreamController.activeTransportRequests()===2;}),'CANCEL_FENCES_AND_PARKS_FOCUS');
  await evaluate(function(){window.__xtreamFixture.completeFrom(window.__cancelStart,false);window.__xtreamFixture.deferAbort(false);});
  assert.equal(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests();}),0,'CANCEL_TERMINAL_CLEANUP');
  await key(10009,'Escape');
  await evaluate(function(){window.__xtreamFixture.hold(false);});
  await click('xtream-live-test-open');
  await until(function(){return !!document.querySelector('#xtream-live-test-items button:not(.hidden)');},'reconnect before logout');
  assert.deepEqual(await evaluate(function(){return {state:window.__p3d.player.snapshot().state,calls:window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;})};}),playbackBefore,'BACK_CANCEL_DID_NOT_RETUNE');
  await click('xtream-live-test-movies');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.type==='movies'&&b.streamxRecord.name==='Updated Movie 0';},'VOD categories and first page');
  assert.equal(await evaluate(function(){return document.querySelectorAll('#xtream-live-test-groups button').length;}),50,'VOD_GROUP_PAGE_LIMIT');
  await click('xtream-live-test-next');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Updated Movie 50';},'VOD title next page');
  await click('xtream-live-test-prev');
  await click('xtream-live-test-groups-next');
  await until(function(){return document.querySelectorAll('#xtream-live-test-groups button').length===1;},'VOD next category page');
  await click(null,'#xtream-live-test-groups button');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Updated Movie 51';},'VOD category selection');
  const vodCalls=await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});});
  await evaluate(function(){window.__xtreamFixture.update();});
  await click('xtream-live-test-refresh');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Refreshed Movie 51';},'VOD refresh');
  assert.deepEqual(await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});}),vodCalls,'VOD_REFRESH_DID_NOT_RETUNE');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){var e=window.__p3d.player.entry();return e&&e.type==='movies'&&e.stableId==='host-test:movies:51'&&window.__av.state==='PLAYING';},'explicit VOD playback');
  assert.equal(await evaluate(function(){return window.__p3d.player.entry().format;}),'mkv','VOD_FORMAT_NORMALIZED_AND_VALIDATED');
  assert(await evaluate(function(){return document.getElementById('xtream-live-test-view').classList.contains('hidden')&&window.__p3d.vod.open();}),'VOD_CONTROLS_ACCESSIBLE');
  await evaluate(function(){window.__av.duration=120000;window.__av.position=20000;window.__p3d.vod.open();});
  await frame();
  assert(await evaluate(function(){return !document.getElementById('vod-forward').disabled;}),'VOD_SEEK_ENABLED_FOR_KNOWN_DURATION');
  await click('vod-forward');
  await until(function(){return window.__av.position===35000;},'VOD forward seek contract');
  await key(10009,'Escape');
  await key(10009,'Escape');
  assert(await evaluate(function(){return !document.getElementById('xtream-live-test-view').classList.contains('hidden')&&document.activeElement.streamxRecord&&document.activeElement.streamxRecord.type==='movies';}),'VOD_BACK_RESTORES_VIEW_FOCUS');
  const seriesStart=await evaluate(function(){return window.__xtreamFixture.count();});
  await click('xtream-live-test-series');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Series 0';},'series titles');
  assert.equal(await evaluate(function(){return window.__xtreamFixture.count();}),seriesStart,'SERIES_DETAILS_ON_DEMAND');
  await click('xtream-live-test-next');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Series 50';},'series title next page');
  await click('xtream-live-test-prev');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Episode 0';},'series episodes');
  assert.equal(await evaluate(function(){return window.__xtreamFixture.count();}),seriesStart+1,'ONE_SERIES_INFO_REQUEST');
  assert.equal(await evaluate(function(){return document.querySelectorAll('#xtream-live-test-groups button').length;}),2,'SEASON_GROUPS');
  await click('xtream-live-test-next');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Episode 50';},'episode next page');
  await click(null,'#xtream-live-test-groups button:nth-child(2)');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Synthetic Episode 51';},'season selection');
  const seriesCalls=await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});});
  await evaluate(function(){window.__xtreamFixture.update();});
  await click('xtream-live-test-refresh');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.name==='Refreshed Series 0';},'series refresh');
  assert.deepEqual(await evaluate(function(){return window.__av.calls.filter(function(v){return ['open','close','play','pause'].indexOf(v)>=0;});}),seriesCalls,'SERIES_REFRESH_DID_NOT_RETUNE');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){var b=document.querySelector('#xtream-live-test-items button:not(.hidden)');return b&&b.streamxRecord.type==='episode';},'refreshed episodes');
  await click(null,'#xtream-live-test-groups button:nth-child(2)');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){var e=window.__p3d.player.entry();return e&&e.stableId==='host-test:episode:0:2:51'&&window.__av.state==='PLAYING';},'explicit episode playback');
  assert.equal(await evaluate(function(){return window.__p3d.player.entry().format;}),'mkv','EPISODE_FORMAT_VALIDATED');
  await evaluate(function(){window.__av.duration=120000;window.__av.position=20000;window.__p3d.vod.open();});
  await frame();
  await click('vod-forward');
  await until(function(){return window.__av.position===35000;},'episode forward seek');
  await click('vod-rewind');
  await until(function(){return window.__av.position===20000;},'episode rewind seek');
  await key(10009,'Escape');
  await key(10009,'Escape');
  assert(await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.stableId==='host-test:episode:0:2:51';}),'EPISODE_BACK_FOCUS');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await until(function(){return window.__av.state==='PLAYING'&&window.__p3d.player.entry()&&window.__p3d.player.entry().type==='episode';},'restart episode');
  await evaluate(function(){window.__p3d.vod.open();});
  await click('vod-stop');
  assert(await evaluate(function(){return !document.getElementById('xtream-live-test-view').classList.contains('hidden')&&document.activeElement.streamxRecord&&document.activeElement.streamxRecord.type==='episode';}),'EPISODE_STOP_RESTORES_VIEW');
  await key(10009,'Escape');
  assert(await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.stableId==='host-test:series:0';}),'SERIES_BACK_FOCUS');
  await evaluate(function(){window.__xtreamFixture.hold(true);window.__xtreamFixture.deferAbort(true);window.__logoutStart=window.__xtreamFixture.count();});
  await click('xtream-live-test-refresh');
  await click('xtream-live-test-logout');
  assert(await evaluate(function(){return /abgemeldet/.test(document.getElementById('xtream-live-test-status').textContent)&&document.activeElement.id==='xtream-live-test-host'&&window.__p3d.xtreamCredentials.read()===null&&window.__p3d.xtreamCredentials.capability().persistent===false&&window.__p3d.xtreamController.activeTransportRequests()===2;}),'LOGOUT_FENCES_AND_REQUIRES_RAM_LOGIN');
  const requestsAfterLogout=await evaluate(function(){return window.__xtreamFixture.count();});
  await key(10009,'Escape');
  await click('xtream-live-test-open');
  assert(await evaluate(function(expected){return !document.getElementById('xtream-live-test-login').classList.contains('hidden')&&window.__p3d.xtreamCredentials.read()===null&&window.__xtreamFixture.count()===expected;},requestsAfterLogout),'LOGOUT_REENTRY_DOES_NOT_RESTORE_OR_CONNECT');
  await evaluate(function(){window.__xtreamFixture.completeFrom(window.__logoutStart,false);});
  assert(await evaluate(function(){return !document.querySelector('#xtream-live-test-items button:not(.hidden)')&&window.__p3d.xtreamController.activeTransportRequests()===0;}),'LOGOUT_LATE_RESPONSES_IGNORED');
  await key(10009,'Escape');
  assert(await evaluate(function(){return !window.__p3d.player.entry()&&window.__av.state==='NONE';}),'LOGOUT_STOPS_TEST_PLAYBACK');
  assert(await evaluate(function(){return !window.__xtreamFixture.leaked();}),'NO_CREDENTIALS_IN_STORAGE_LOGS_OR_UI');
  assert(await evaluate(function(){return window.__p3d.state.local&&document.querySelector('#items .item:not(.hidden)');}),'LEGACY_RENDERER_RETAINED');
  console.log('PASS installed Chrome app controller seam '+w+'x'+h+': synthetic XHR, pages/groups, refresh failure/timeout, cancel/logout/Back, stale fencing, focus, playback intact');
 }finally{child.kill();await wait(200);}
}
async function runFetchTransportSmoke(w,h){
 const url=stage(true,'fetch',51),child=cp.spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1',
  '--window-size='+w+','+h,'--user-data-dir='+path.join(temp,'profile-fetch-'+w),'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 const send=cdp(child);
 try{
  const {targetInfos}=await send('Target.getTargets'),page=targetInfos.find(t=>t.type==='page');assert(page,'FETCH_VIEW_NO_PAGE '+stderr);
  const {sessionId}=await send('Target.attachToTarget',{targetId:page.targetId,flatten:true}),s=(m,p)=>send(m,p,sessionId);
  async function evaluate(fn,...args){const r=await s('Runtime.evaluate',{expression:'('+fn+')('+args.map(a=>JSON.stringify(a)).join(',')+')',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error('FETCH_VIEW_PAGE_EXCEPTION '+JSON.stringify(r.exceptionDetails).slice(0,600));return r.result.value;}
  async function waitFor(fn,label,ms=20000,arg){const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(fn,arg))return;await wait(40);}const state=await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return {active:window.__p3d.xtreamLiveTest.active(),credentials:!!window.__p3d.xtreamCredentials.read(),viewHidden:document.getElementById('xtream-live-test-view').classList.contains('hidden'),loginHidden:document.getElementById('xtream-live-test-login').classList.contains('hidden'),status:document.getElementById('xtream-live-test-status').textContent,page:p&&{type:p.type,total:p.total,rows:p.rows.length,groups:p.groups.length,groupId:p.groupId,after:p.after},rows:document.querySelectorAll('#xtream-live-test-items button:not(.hidden)').length,source:window.__p3d.xtreamController.snapshot(),fetches:window.__xtreamFixture.fetchCount(),slots:window.__p3d.xtreamController.activeTransportRequests()};});throw Error('FETCH_VIEW_TIMEOUT '+label+' '+JSON.stringify(state));}
  async function click(id,selector){const point=await evaluate(function(target,query){var n=target?document.getElementById(target):document.querySelector(query),r=n&&n.getBoundingClientRect();return r&&r.width&&r.height?{x:r.left+r.width/2,y:r.top+r.height/2}:null;},id,selector);assert(point,'FETCH_VIEW_CLICK '+(id||selector)+' '+JSON.stringify(await evaluate(function(target){var n=document.getElementById(target),r=n&&n.getBoundingClientRect();return {exists:!!n,classes:n&&n.className,rect:r&&{x:r.x,y:r.y,width:r.width,height:r.height},login:document.getElementById('xtream-live-test-login')&&document.getElementById('xtream-live-test-login').className,view:document.getElementById('xtream-live-test-view')&&document.getElementById('xtream-live-test-view').className};},id)));
   await s('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});await s('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});}
  async function key(code,name){for(const type of ['rawKeyDown','keyUp'])await s('Input.dispatchKeyEvent',{type,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});await wait(40);}
  await s('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  await s('Page.enable');await s('Page.navigate',{url});
  await waitFor(function(){var p=window.__p3d;return !!(p&&p.state.local&&p.view()&&!p.busy()&&document.getElementById('settings').classList.contains('hidden'));},'app startup');
  await click('xtream-live-test-open');
  await waitFor(function(){return !document.getElementById('xtream-live-test-view').classList.contains('hidden')&&!document.getElementById('xtream-live-test-login').classList.contains('hidden');},'fetch login view open');
  assert(await evaluate(function(){return window.__p3d.xtreamCredentials.read()===null&&window.__p3d.xtreamCredentials.capability().persistent===false&&window.__p3d.xtreamController.activeTransportRequests()===0;}),'FETCH_RAM_ONLY_LOGIN');
  await evaluate(function(){document.getElementById('xtream-live-test-host').value='http://example.invalid';document.getElementById('xtream-live-test-user').value='fixture_user_84f';document.getElementById('xtream-live-test-pass').value='fixture_pass_84f';});
  await evaluate(function(){window.__xtreamFixture.oversizedFetch('get_vod_streams');});
  await click('xtream-live-test-login-button');
  await waitFor(function(){return /Eine Katalogantwort ist zu groß/.test(document.getElementById('xtream-live-test-status').textContent);},'oversized login response');
  assert(await evaluate(function(){var c=window.__p3d.xtreamController.snapshot();return !document.querySelector('#xtream-live-test-items button:not(.hidden)')&&!document.getElementById('xtream-live-test-login').classList.contains('hidden')&&c.status==='error'&&c.complete===false&&window.__p3d.xtreamController.activeTransportRequests()===0;}),'FETCH_OVERSIZED_LOGIN_FAILS_CLOSED');
  await evaluate(function(){document.getElementById('xtream-live-test-host').value='http://example.invalid';document.getElementById('xtream-live-test-user').value='fixture_user_84f';document.getElementById('xtream-live-test-pass').value='fixture_pass_84f';});
  await click('xtream-live-test-login-button');
  await waitFor(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)');},'fetch test login');
  assert(await evaluate(function(){var r=window.__xtreamFixture.fetchRequests(),actions=r.slice(-7).map(function(x){return x.action;});return actions.join('|')==='|get_live_categories|get_live_streams|get_vod_categories|get_vod_streams|get_series_categories|get_series'&&r.every(function(x){return x.safe;})&&window.__xtreamFixture.count()===0&&window.__p3d.xtreamCredentials.capability().persistent===false;}),'FETCH_AUTH_SIX_LISTS_RAM_ONLY');
  const liveFirstPage=await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&{total:p.total,rows:p.rows.length,groups:p.groups.length,status:p.status,scopeComplete:p.scopeComplete};});
  assert(liveFirstPage&&liveFirstPage.total===50&&liveFirstPage.rows===50&&liveFirstPage.groups===50,'FETCH_LIVE_FIRST_PAGES '+JSON.stringify(liveFirstPage));
  await click('xtream-live-test-groups-next');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.groups.length===1&&p.groupAfter!==null;}),'FETCH_LIVE_51ST_CATEGORY');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===1&&p.rows[0].name==='Synthetic Title 50';},'fetch Live last category/title');
  await click('xtream-live-test-groups-prev');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===50;},'fetch Live first category restored');
  for(const size of [49,50,51]){
   await evaluate(function(n){window.__xtreamFixture.setCount(n);},size);
   await click('xtream-live-test-refresh');
   await waitFor(function(n){return window.__p3d.xtreamController.snapshot().counts.live===n;},'live refresh count '+size,10000,size);
   await click('xtream-live-test-search');
   await evaluate(function(){document.getElementById('xtream-live-test-query').value='Synthetic';});
   await click('xtream-live-test-search');
   await waitFor(function(n){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===n&&p.rows.length===Math.min(n,50);},'global search boundary '+size,10000,size);
   if(size===51){
    await click('xtream-live-test-next');
    assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===51&&p.rows.length===1;}),'FETCH_SEARCH_51ST_TITLE');
    await click('xtream-live-test-prev');
   }
   await key(10009,'Escape');
   assert(await evaluate(function(){return document.activeElement.id==='xtream-live-test-live'&&document.getElementById('xtream-live-test-query').value==='Synthetic';}),'FETCH_BOUNDARY_BACK_FOCUS_QUERY '+size);
   await key(10009,'Escape');
   await click('xtream-live-test-open');
   await waitFor(function(n){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.total===n-1;},'regular reentry after boundary '+size,10000,size);
  }
  await click('xtream-live-test-movies');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='movies'&&p.total===50&&p.rows.length===50&&p.groups.length===50;},'fetch VOD first pages');
  await click('xtream-live-test-groups-next');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.groups.length===1;}),'FETCH_VOD_51ST_CATEGORY');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===1&&p.rows[0].name==='Synthetic Movie 50';},'fetch VOD last category/title');
  await click('xtream-live-test-groups-prev');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===50;},'fetch VOD first category restored');
  await click('xtream-live-test-series');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.total===50&&p.rows.length===50&&p.groups.length===50;},'fetch Series first pages');
  await click('xtream-live-test-groups-next');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.groups.length===1;}),'FETCH_SERIES_51ST_CATEGORY');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===1&&p.rows[0].name==='Synthetic Series 50';},'fetch Series last category/title');
  await click('xtream-live-test-groups-prev');
  await click(null,'#xtream-live-test-groups button');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===50;},'fetch Series first category restored');
  const seriesInfoBefore=await evaluate(function(){return window.__xtreamFixture.fetchRequests().filter(function(x){return x.action==='get_series_info';}).length;});
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows.length===50&&p.rows[0].type==='episode';},'fetch series on-demand details');
  assert.equal(await evaluate(function(){return window.__xtreamFixture.fetchRequests().filter(function(x){return x.action==='get_series_info';}).length;}),seriesInfoBefore+1,'FETCH_SERIES_INFO_ON_DEMAND');
  await click('xtream-live-test-next');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows.length===1&&p.rows[0].name==='Synthetic Episode 50';}),'FETCH_EPISODE_51ST_PAGE');
  await key(10009,'Escape');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.rows[0].name==='Synthetic Series 0';},'Fetch series parent Back');
  await click('xtream-live-test-live');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.total===50;},'Fetch Live before search');
  await click('xtream-live-test-search');
  await evaluate(function(){document.getElementById('xtream-live-test-query').value='Synthetic';});
  await click('xtream-live-test-search');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===51&&p.rows.length===50;},'fetch global title search');
  await click('xtream-live-test-next');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===51&&p.rows.length===1;}),'FETCH_GLOBAL_SEARCH_NEXT_PAGE');
  await click('xtream-live-test-prev');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  await key(10009,'Escape');
  const searchBackState=await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return {focus:document.activeElement&&document.activeElement.id,query:document.getElementById('xtream-live-test-query').value,total:p&&p.total,rows:p&&p.rows.length};});
  assert(searchBackState.focus==='xtream-live-test-live'&&searchBackState.query==='Synthetic'&&searchBackState.total===null,'FETCH_F15_BACK_RESTORES_CATEGORY_QUERY '+JSON.stringify(searchBackState));
  await click('xtream-live-test-live');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.total===51;},'Fetch search Live category');
  const liveSearchFocus=await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return {focus:document.activeElement&&document.activeElement.id,type:p&&p.type,total:p&&p.total};});
  assert(liveSearchFocus.total===51&&await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.type==='live';}),'FETCH_SEARCH_CATEGORY_LIVE '+JSON.stringify(liveSearchFocus));
  await click('xtream-live-test-movies');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='movies'&&p.total===51;},'Fetch search VOD category');
  assert(await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.type==='movies'&&window.__p3d.xtreamLiveTest.snapshot().total===51;}),'FETCH_SEARCH_CATEGORY_VOD');
  await click('xtream-live-test-series');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.total===51;},'Fetch search Series category');
  assert(await evaluate(function(){return document.activeElement.streamxRecord&&document.activeElement.streamxRecord.type==='series'&&window.__p3d.xtreamLiveTest.snapshot().total===51;}),'FETCH_SEARCH_CATEGORY_SERIES');
  await key(10009,'Escape');
  await key(10009,'Escape');
  await click('xtream-live-test-open');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.total===50;},'fetch regular view reentry');
  await click('xtream-live-test-movies');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='movies'&&p.total===50;},'fetch VOD after search');
  await evaluate(function(){window.__xtreamFixture.update();});
  await click('xtream-live-test-refresh');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows[0].name==='Updated Movie 0';},'fetch VOD successful refresh');
  await click('xtream-live-test-series');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.total===50;},'fetch series after VOD refresh');
  await click('xtream-live-test-live');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.total===50;},'fetch Live before refresh errors');
  await evaluate(function(){window.__xtreamFixture.failFetch();});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return /bisherige Daten bleiben/.test(document.getElementById('xtream-live-test-status').textContent);},'fetch refresh rejection');
  assert(await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===50&&window.__p3d.xtreamController.activeTransportRequests()===0;}),'FETCH_REFRESH_FAILURE_RETAINS_DATA');
  await evaluate(function(){window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return /bisherige Daten bleiben/.test(document.getElementById('xtream-live-test-status').textContent);},'fetch refresh timeout',5000);
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_TIMEOUT_RETAINS_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'fetch timeout body pending');
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_TIMEOUT_BODY_RETAINS_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'fetch timeout terminal');
  await evaluate(function(){window.__xtreamFixture.holdFetch(false);window.__xtreamFixture.holdBody(false);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===50&&window.__p3d.xtreamController.activeTransportRequests()===0;},'fetch refresh recovery');
  assert.equal(await evaluate(function(){return new Promise(function(resolve){window.__p3d.xtreamController.resolvePlay({},function(error){resolve(error&&error.code);});});}),'XTREAM_PLAYBACK_DISABLED','FETCH_PLAYBACK_CONTROLLER_GUARD');
  await click(null,'#xtream-live-test-items button:not(.hidden)');
  assert(await evaluate(function(){return /Wiedergabe gesperrt/.test(document.getElementById('xtream-live-test-status').textContent)&&window.__av.calls.length===0;}),'FETCH_PLAYBACK_REMAINS_BLOCKED');
  const beforeFailure=await evaluate(function(){return window.__xtreamFixture.fetchCount();});
  await evaluate(function(){window.__xtreamFixture.failFetch();});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return /bisherige Daten bleiben/.test(document.getElementById('xtream-live-test-status').textContent);},'fetch failure');
  assert(await evaluate(function(expected){return window.__xtreamFixture.fetchCount()>expected&&window.__xtreamFixture.count()===0&&window.__p3d.xtreamController.activeTransportRequests()===0;},beforeFailure),'FETCH_FAILURE_NO_XHR_FALLBACK');
  await evaluate(function(){window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;},'pending fetch slots');
  await click('xtream-live-test-cancel');
  assert(await evaluate(function(){return /abgebrochen/.test(document.getElementById('xtream-live-test-status').textContent)&&window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_CANCEL_KEEPS_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'pending fetch body');
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_BODY_STILL_OWNS_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'fetch cancellation terminal');
  await evaluate(function(){window.__xtreamFixture.holdFetch(false);window.__xtreamFixture.holdBody(false);});
  await key(10009,'Escape');
  await click('xtream-live-test-open');
  await waitFor(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)');},'fetch reconnect');
  await evaluate(function(){window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;},'source-switch pending fetch');
  await evaluate(function(){window.__p3d.xtreamController.setSource('changed-fetch-test');});
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0&&window.__p3d.xtreamController.snapshot().sourceId==='changed-fetch-test';}),'FETCH_SOURCE_SWITCH_KEEPS_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'source-switch pending body');
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'source-switch terminal');
  await evaluate(function(){window.__xtreamFixture.holdFetch(false);window.__xtreamFixture.holdBody(false);});
  assert(await evaluate(function(){var s=window.__p3d.xtreamController.snapshot();return s.sourceId==='changed-fetch-test'&&s.status==='idle'&&window.__xtreamFixture.count()===0;}),'FETCH_LATE_GENERATION_FENCED');
  await key(10009,'Escape');
  await click('xtream-live-test-open');
  await waitFor(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)');},'fetch reentry before logout');
  await evaluate(function(){window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;},'view-session pending fetch');
  await key(10009,'Escape');
  assert(await evaluate(function(){return !window.__p3d.xtreamLiveTest.active()&&window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_EXIT_RETAINS_SESSION_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'view-session pending body');
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_EXIT_BODY_RETAINS_SESSION_SLOTS');
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'view-session late body terminal');
  assert(await evaluate(function(){return !window.__p3d.xtreamLiveTest.active()&&window.__p3d.xtreamLiveTest.snapshot()===null;}),'FETCH_EXIT_FENCES_LATE_RESPONSE');
  await evaluate(function(){window.__xtreamFixture.holdFetch(false);window.__xtreamFixture.holdBody(false);});
  await click('xtream-live-test-open');
  await waitFor(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)');},'fetch reentry before logout');
  await evaluate(function(){window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;},'logout pending fetch');
  await click('xtream-live-test-logout');
  await waitFor(function(){return window.__p3d.xtreamCredentials.read()===null&&!document.getElementById('xtream-live-test-login').classList.contains('hidden');},'RAM logout');
  assert(await evaluate(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;}),'FETCH_LOGOUT_KEEPS_SLOTS');
  const afterLogout=await evaluate(function(){return window.__xtreamFixture.fetchCount();});
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'logout pending body');
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'logout terminal');
  await evaluate(function(){window.__xtreamFixture.holdFetch(false);window.__xtreamFixture.holdBody(false);});
  await key(10009,'Escape');
  await click('xtream-live-test-open');
  assert(await evaluate(function(expected){return window.__p3d.xtreamCredentials.read()===null&&window.__xtreamFixture.fetchCount()===expected&&window.__xtreamFixture.count()===0;},afterLogout),'FETCH_LOGOUT_NO_RESTORE_OR_FALLBACK');
  await evaluate(function(){document.getElementById('xtream-live-test-host').value='http://example.invalid';document.getElementById('xtream-live-test-user').value='fixture_user_84f';document.getElementById('xtream-live-test-pass').value='fixture_pass_84f';});
  await click('xtream-live-test-login-button');
  await waitFor(function(){return document.querySelector('#xtream-live-test-items button:not(.hidden)');},'explicit login for final playback retention test');
  await evaluate(function(){var row=document.querySelector('#items .item:not(.hidden)');window.__p3d.playback.start(row.streamxRecord,{type:'live',groupId:row.streamxRecord.groupId,catalogId:row.streamxRecord.catalogId});});
  await waitFor(function(){return window.__p3d.player.entry()&&window.__av.state==='PLAYING';},'legacy playback before oversized refresh');
  await click('xtream-live-test-search');
  await evaluate(function(){document.getElementById('xtream-live-test-query').value='Title';});
  await click('xtream-live-test-search');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===51;},'search state before oversized refresh');
  await click('xtream-live-test-next');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===51&&p.rows.length===1;},'second search page before oversized refresh');
  const beforeOversizedRefresh=await evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot(),c=window.__p3d.xtreamController.snapshot();return {generation:c.generation,counts:c.counts,total:p.total,first:p.rows[0].name,after:p.after,rows:p.rows.length,query:document.getElementById('xtream-live-test-query').value,playback:window.__p3d.player.entry().stableId,calls:window.__av.calls.length};});
  await evaluate(function(){window.__xtreamFixture.oversizedFetch('get_live_streams');});
  await click('xtream-live-test-refresh');
  await waitFor(function(){return /Eine Katalogantwort ist zu groß; bisherige Daten bleiben erhalten/.test(document.getElementById('xtream-live-test-status').textContent);},'oversized refresh response');
  assert(await evaluate(function(before){var p=window.__p3d.xtreamLiveTest.snapshot(),c=window.__p3d.xtreamController.snapshot();return c.generation===before.generation&&c.counts.live===before.counts.live&&p.total===before.total&&p.rows[0].name===before.first&&p.after===before.after&&p.rows.length===before.rows&&document.getElementById('xtream-live-test-query').value===before.query&&document.activeElement.id==='xtream-live-test-refresh'&&window.__p3d.player.entry().stableId===before.playback&&window.__av.calls.length===before.calls&&window.__p3d.xtreamController.activeTransportRequests()===0;},beforeOversizedRefresh),'FETCH_OVERSIZED_REFRESH_RETAINS_NAVIGATION_AND_PLAYBACK');
  console.log('PASS Chrome default-off Fetch transport seam '+w+'x'+h+': explicit selection, RAM login, no XHR fallback, playback blocked, cancel/source/logout retain slots through body end');
 }finally{child.kill();await wait(200);}
}
async function runFetchBaseline(count,runNumber){
 const url=stage(true,'fetch',count),child=cp.spawn(browser,['--headless=new','--disable-gpu','--enable-precise-memory-info','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1',
  '--window-size=1920,1080','--user-data-dir='+path.join(temp,'profile-benchmark-'+runNumber),'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 const send=cdp(child);
 try{
  const {targetInfos}=await send('Target.getTargets'),page=targetInfos.find(t=>t.type==='page');assert(page,'BENCHMARK_NO_PAGE '+stderr);
  const {sessionId}=await send('Target.attachToTarget',{targetId:page.targetId,flatten:true}),s=(m,p)=>send(m,p,sessionId);
  async function evaluate(fn,...args){const r=await s('Runtime.evaluate',{expression:'('+fn+')('+args.map(a=>JSON.stringify(a)).join(',')+')',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error('BENCHMARK_PAGE_EXCEPTION '+JSON.stringify(r.exceptionDetails).slice(0,600));return r.result.value;}
  async function waitFor(fn,label,ms=120000,arg){const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(fn,arg))return;await wait(25);}
   const diagnostic=await evaluate(function(){var p=window.__p3d,v=p&&p.xtreamLiveTest.snapshot(),c=p&&p.xtreamController.snapshot(),q=document.getElementById('xtream-live-test-query'),l=document.getElementById('xtream-live-test-items');
    return {catalogCount:p&&p.state.catalog&&p.state.catalog.count,catalogCounts:c&&c.counts,requests:window.__xtreamFixture.fetchRequests().length,
     requestsByAction:window.__xtreamFixture.fetchRequests().reduce(function(out,item){var key=item.action||'auth';out[key]=(out[key]||0)+1;return out;},{}),
     fixture:window.__xtreamFixture.fetchStats(),activeSlots:p&&p.xtreamController.activeTransportRequests(),
     view:v&&{type:v.type,total:v.total,rows:v.rows.length,groups:v.groups.length,groupId:v.groupId},
     listHidden:!!(l&&l.classList.contains('hidden')),renderedRows:document.querySelectorAll('#xtream-live-test-items button:not(.hidden)').length,
     focusedId:document.activeElement&&document.activeElement.id,query:q&&q.value,status:document.getElementById('xtream-live-test-status').textContent};});
   const error=new Error('BENCHMARK_TIMEOUT '+label);error.code='BENCHMARK_TIMEOUT';error.stage=label;error.diagnostic=diagnostic;throw error;}
  async function frame(){await evaluate(function(){return new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});});}
  async function click(id,selector){const point=await evaluate(function(target,query){var n=target?document.getElementById(target):document.querySelector(query),r=n&&n.getBoundingClientRect();return r&&r.width&&r.height?{x:r.left+r.width/2,y:r.top+r.height/2}:null;},id,selector);assert(point,'BENCHMARK_CLICK '+(id||selector));
   await s('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});await s('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});}
  async function key(code,name){for(const type of ['rawKeyDown','keyUp'])await s('Input.dispatchKeyEvent',{type: type,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});}
  async function sample(){return evaluate(function(){var p=window.__p3d.xtreamLiveTest.snapshot(),source=window.__p3d.xtreamController.snapshot(),m=performance.memory||null,stats=window.__xtreamFixture.fetchStats(),requests=window.__xtreamFixture.fetchRequests(),byAction={};
   requests.forEach(function(request){var key=request.action||'auth';byAction[key]=(byAction[key]||0)+1;});
   var query=document.getElementById('xtream-live-test-query'),list=document.getElementById('xtream-live-test-items'),groups=document.getElementById('xtream-live-test-groups');
   var renderedRows=document.querySelectorAll('#xtream-live-test-items button:not(.hidden)').length,listHidden=!!(list&&list.classList.contains('hidden'));
   return {elapsedMs:performance.now(),heap:{available:!!m,usedBytes:m?m.usedJSHeapSize:null,totalBytes:m?m.totalJSHeapSize:null,limitBytes:m?m.jsHeapSizeLimit:null},
    domNodes:document.getElementsByTagName('*').length,visibleRows:listHidden?0:renderedRows,
    legacyRows:document.querySelectorAll('#items .item:not(.hidden)').length,legacyCatalogCount:window.__p3d.state.catalog&&window.__p3d.state.catalog.count,
    catalogCounts:source&&source.counts,
    view:p&&{type:p.type,total:p.total,rows:p.rows.length,groups:p.groups.length,groupId:p.groupId,first:p.rows[0]&&p.rows[0].name},
    ui:{query:query&&query.value,focusedId:document.activeElement&&document.activeElement.id,
      listHidden:!!(list&&list.classList.contains('hidden')),groupRegionHidden:!!(groups&&groups.classList.contains('hidden')),
      groupId:p&&p.groupId,firstVisibleName:p&&p.rows[0]&&p.rows[0].name,
      renderedListRows:renderedRows,visibleListRows:listHidden?0:renderedRows},
    requests:requests.length,requestsByAction:byAction,body:stats,activeSlots:window.__p3d.xtreamController.activeTransportRequests()};});}
  async function measured(name,action,condition,conditionArg){const before=await evaluate(function(){return performance.now();}),wall=process.hrtime.bigint();await action();
   if(condition)await waitFor(condition,name,120000,conditionArg);await frame();const after=await sample();after.timing={browserMs:+(after.elapsedMs-before).toFixed(3),harnessMs:+(Number(process.hrtime.bigint()-wall)/1e6).toFixed(3)};delete after.elapsedMs;return {name:name,...after};}
  await s('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await s('Page.enable');const start=process.hrtime.bigint();await s('Page.navigate',{url});
  await waitFor(function(){var p=window.__p3d;return !!(p&&p.state.local&&p.state.catalog&&p.state.catalog.count===2000&&p.view()&&p.view().rows.length>0&&!p.busy());},'2k M3U app startup');
  await waitFor(function(){return getComputedStyle(document.getElementById('xtream-live-test-open')).display!=='none';},'test entry');
  await frame();
  const appSample=await sample(),appStartup={name:'appStart',timing:{harnessMs:+(Number(process.hrtime.bigint()-start)/1e6).toFixed(3),documentElapsedMs:+appSample.elapsedMs.toFixed(3)},...appSample};delete appStartup.elapsedMs;
  await click('xtream-live-test-open');
  await waitFor(function(){return !document.getElementById('xtream-live-test-login').classList.contains('hidden');},'login view');
  await evaluate(function(){document.getElementById('xtream-live-test-host').value='http://example.invalid';document.getElementById('xtream-live-test-user').value='fixture_user_84f';document.getElementById('xtream-live-test-pass').value='fixture_pass_84f';});
  const loginStart=process.hrtime.bigint();
  await evaluate(function(){performance.mark('streamx-bench-login-start');var root=document.getElementById('xtream-live-test-items'),done=false;
   window.__streamxBenchObserver=new MutationObserver(function(){var row=root.querySelector('button:not(.hidden)'),rect=row&&row.getBoundingClientRect();
    if(done||!rect||!rect.width||!rect.height)return;done=true;
    requestAnimationFrame(function(){requestAnimationFrame(function(){if(document.body.contains(row))performance.mark('streamx-bench-first-list-ready');});});
   });window.__streamxBenchObserver.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});});
  await click('xtream-live-test-login-button');
  await waitFor(function(){return performance.getEntriesByName('streamx-bench-auth-accepted').length>0;},'auth accepted');
  const authAcceptedHarness=process.hrtime.bigint();
  await waitFor(function(){return performance.getEntriesByName('streamx-bench-first-list-ready').length>0;},'first usable Xtream DOM list');
  const login=await sample(),loginHarnessEnd=process.hrtime.bigint();
  login.name='login';login.timing={browserMs:+(await evaluate(function(){return performance.getEntriesByName('streamx-bench-auth-accepted')[0].startTime-performance.getEntriesByName('streamx-bench-login-start')[0].startTime;})).toFixed(3),
   harnessMs:+(Number(authAcceptedHarness-loginStart)/1e6).toFixed(3)};
  const firstList=JSON.parse(JSON.stringify(login));firstList.name='firstUsableDOMList';
  firstList.timing={browserMs:+(await evaluate(function(){return performance.getEntriesByName('streamx-bench-first-list-ready')[0].startTime-performance.getEntriesByName('streamx-bench-auth-accepted')[0].startTime;})).toFixed(3),
   harnessMs:+(Number(loginHarnessEnd-authAcceptedHarness)/1e6).toFixed(3)};
  delete login.elapsedMs;delete firstList.elapsedMs;
  assert(login.catalogCounts&&login.catalogCounts.live===Math.ceil(count/3),'BENCHMARK_INITIAL_TITLE_COUNT '+JSON.stringify(login.catalogCounts));
  assert(await evaluate(function(){var r=window.__xtreamFixture.fetchRequests();return r.length===7&&r.every(function(x){return x.safe;});}),'BENCHMARK_SYNTHETIC_FETCH_ONLY');
  const category=await measured('categoriesChange',async function(){await click(null,'#xtream-live-test-groups button:nth-child(2)');},
   function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.groupId!==null&&p.total>0&&p.rows.length>0&&p.groupId.indexOf(':category:1')>=0;});
  const search=await measured('search',async function(){await click('xtream-live-test-search');await evaluate(function(){var e=document.getElementById('xtream-live-test-query');e.value='e';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await click('xtream-live-test-search');},function(n){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.total===Math.ceil(n/3)&&p.rows.length>0;},count);
  const paging=await measured('paging',async function(){await click('xtream-live-test-next');},
   function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows.length>0&&p.after!==null;});
  const series=await measured('seriesDetails',async function(){await click('xtream-live-test-series');await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='series'&&p.rows.length>0;},'series title results');
    await click(null,'#xtream-live-test-items button:not(.hidden)');},function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows.length>0&&p.rows[0].type==='episode';});
  await key(10009,'Escape');
  await click('xtream-live-test-live');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.type==='live'&&p.rows.length>0;},'return to Live');
  await evaluate(function(){window.__xtreamFixture.update();window.__xtreamFixture.holdFetch(true);window.__xtreamFixture.holdBody(true);});
  const refreshStart=process.hrtime.bigint(),refreshBrowserStart=await evaluate(function(){return performance.now();});await click('xtream-live-test-refresh');
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()>0;},'refresh slots');
  const oldSnapshot=await sample();
  await evaluate(function(){window.__xtreamFixture.completeFetch();});
  await waitFor(function(){return window.__xtreamFixture.pendingBodiesCount()>0;},'refresh body pending',15000);
  const heldBeforeInput=await sample();
  await evaluate(function(){var e=document.getElementById('xtream-live-test-query');e.focus();e.addEventListener('input',function(){performance.mark('streamx-bench-input-during-refresh');},{once:true});});
  const inputStart=process.hrtime.bigint(),inputBrowserStart=await evaluate(function(){return performance.now();});
  await s('Input.insertText',{text:' '});
  await waitFor(function(){return performance.getEntriesByName('streamx-bench-input-during-refresh').length>0;},'input during refresh');
  const inputBrowserEnd=await evaluate(function(){return performance.getEntriesByName('streamx-bench-input-during-refresh')[0].startTime;}),input=await evaluate(function(){return {valueLength:document.getElementById('xtream-live-test-query').value.length};});
  const inputHarnessMs=+(Number(process.hrtime.bigint()-inputStart)/1e6).toFixed(3);
  const afterInput=await sample();
  await evaluate(function(){window.__xtreamFixture.completeBodies();});
  await waitFor(function(){return window.__p3d.xtreamController.activeTransportRequests()===0;},'refresh terminal');
  const refresh=await sample();
  refresh.name='refresh';refresh.timing={browserMs:+(refresh.elapsedMs-refreshBrowserStart).toFixed(3),harnessMs:+(Number(process.hrtime.bigint()-refreshStart)/1e6).toFixed(3)};
  delete refresh.elapsedMs;
  const completedState=refresh.ui;
  await click('xtream-live-test-live');
  await waitFor(function(){var p=window.__p3d.xtreamLiveTest.snapshot();return p&&p.rows.length>0&&p.rows[0].name.indexOf('Updated Title')===0;},'restore refreshed search results');
  const restoredAfterRefresh=await sample();
  return {run:runNumber,count:count,viewport:'1920x1080',measurements:[appStartup,login,firstList,category,search,paging,series,refresh],
   inputDuringRefresh:{browserMs:+(inputBrowserEnd-inputBrowserStart).toFixed(3),harnessMs:inputHarnessMs,valueLength:input.valueLength},
   refreshOverlap:{beforeRefresh:{ui:oldSnapshot.ui,view:oldSnapshot.view,catalogCounts:oldSnapshot.catalogCounts,heapUsedBytes:oldSnapshot.heap.usedBytes},
    whileBodiesHeldBeforeInput:{ui:heldBeforeInput.ui,view:heldBeforeInput.view,catalogCounts:heldBeforeInput.catalogCounts,heapUsedBytes:heldBeforeInput.heap.usedBytes,
      pendingBodyCopies:heldBeforeInput.body.bodyCopies-oldSnapshot.body.bodyCopies,
      pendingResponseUtf8Bytes:Object.keys(heldBeforeInput.body.byAction).reduce(function(total,key){return total+heldBeforeInput.body.byAction[key].utf8Bytes-oldSnapshot.body.byAction[key].utf8Bytes;},0),
      pendingResponseUtf16Bytes:heldBeforeInput.body.responseUtf16Bytes-oldSnapshot.body.responseUtf16Bytes,
      pendingRecords:heldBeforeInput.body.encodedRecords-oldSnapshot.body.encodedRecords},
    afterSearchInputDuringRefresh:{ui:afterInput.ui,view:afterInput.view,catalogCounts:afterInput.catalogCounts,heapUsedBytes:afterInput.heap.usedBytes},
    afterRefreshBeforeCategoryReselect:{ui:completedState,view:refresh.view,catalogCounts:refresh.catalogCounts,heapUsedBytes:refresh.heap.usedBytes},
    afterCategoryReselect:{ui:restoredAfterRefresh.ui,view:restoredAfterRefresh.view,catalogCounts:restoredAfterRefresh.catalogCounts,heapUsedBytes:restoredAfterRefresh.heap.usedBytes}},
   final:{requestCount:refresh.requests,bodyCopies:refresh.body.bodyCopies,responseUtf16Bytes:refresh.body.responseUtf16Bytes,
    encodedRecords:refresh.body.encodedRecords,domNodes:refresh.domNodes,heap:refresh.heap}};
 }catch(error){if(error.code==='BENCHMARK_TIMEOUT')return {run:runNumber,count:count,viewport:'1920x1080',failure:{code:error.code,stage:error.stage,diagnostic:error.diagnostic}};throw error;
 }finally{child.kill();await wait(200);}
}
async function runFetchBenchmark(){
 const runs=[];for(let i=1;i<=benchmarkRuns;i++)runs.push(await runFetchBaseline(benchmarkCount,i));
 const fields=['appStart','login','firstUsableDOMList','categoriesChange','search','paging','seriesDetails','refresh'];
 const successfulRuns=runs.filter(function(run){return !run.failure;});
 const summary={};fields.forEach(function(name){const values=successfulRuns.map(function(run){const item=run.measurements.find(function(m){return m.name===name;});return name==='appStart'?item.timing.documentElapsedMs:item.timing.browserMs;}).sort(function(a,b){return a-b;});
  summary[name]={samplesMs:values,p50Ms:values.length?values[Math.floor((values.length-1)/2)]:null,maxMs:values.length?values[values.length-1]:null};});
 const inputValues=successfulRuns.map(function(run){return run.inputDuringRefresh.browserMs;}).sort(function(a,b){return a-b;});
 summary.inputDuringRefresh={samplesMs:inputValues,p50Ms:inputValues.length?inputValues[Math.floor((inputValues.length-1)/2)]:null,maxMs:inputValues.length?inputValues[inputValues.length-1]:null};
 const report={kind:'streamx-synthetic-xtream-chromium-baseline',evidence:'host Chromium only; not Tizen or TV timing; sampled heap is not peak memory',createdAt:new Date().toISOString(),count:benchmarkCount,runs:runs,summary:summary};
 const raw=JSON.stringify(report,null,2);if(benchmarkOutput)fs.writeFileSync(benchmarkOutput,raw+'\n');console.log('FETCH_BENCHMARK_RAW '+raw);
}
(async()=>{if(fetchOnly){await runFetchTransportSmoke(1920,1080);return;}if(fetchBenchmark){await runFetchBenchmark();return;}for(const [w,h] of (smoke?[[1920,1080]]:[[1920,1080],[1280,720]]))await run(w,h);if(!smoke){await runLiveTestView(1920,1080);for(const [w,h] of [[1920,1080],[1280,720]])await runFetchTransportSmoke(w,h);}})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 const target=fs.realpathSync(temp);assert.equal(path.dirname(target),fs.realpathSync(os.tmpdir()));assert(path.basename(target).startsWith('streamx-player-'));
 try{fs.rmSync(target,{recursive:true,force:true,maxRetries:3,retryDelay:200});}catch{console.log('Temporary isolated browser profile retained; fictional data only: '+target);}
});
