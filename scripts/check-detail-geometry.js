#!/usr/bin/env node
'use strict';
// Real installed-browser regression: the production app (synthetic fictional playlist, stubbed fetch, no network)
// opens movie detail, resizes 1920x1080 <-> 1280x720 while the library is display:none, then returns.
// Host Chrome evidence only; not Tizen/TV evidence.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const browser=process.argv[2];if(!browser||!path.isAbsolute(browser)||!fs.existsSync(browser))throw Error('EXPLICIT_INSTALLED_BROWSER_REQUIRED');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'streamx-detail-'));
const SEED='https://streamx-test.invalid/phase3c-detail.m3u';
const playlist='#EXTM3U\n'+Array.from({length:30},(_,i)=>'#EXTINF:-1 group-title="Synthetic Movies",Fictional Movie '+i+(i===7?' with a deliberately long title that must wrap safely':'')+'.mp4\nhttps://streamx-test.invalid/movie/'+i+'.mp4').join('\n');
function stage(){
 const root=path.join(temp,'app');fs.mkdirSync(path.join(root,'js'),{recursive:true});
 for(const f of fs.readdirSync('js'))if(f.endsWith('.js'))fs.copyFileSync(path.join('js',f),path.join(root,'js',f));
 fs.copyFileSync('styles.css',path.join(root,'styles.css'));
 const app=fs.readFileSync('app.js','utf8');assert(/\}\)\(\);\s*$/.test(app),'APP_HOOK_ANCHOR');
 fs.writeFileSync(path.join(root,'app.js'),app.replace(/\}\)\(\);\s*$/,'window.__detailProbe={state:state,setView:setView,items:itemList,remote:remote,busy:function(){return startupBusy||!!syncRun||!!reading||!!pendingLocal||pagingTimer!==null;},view:function(){return localSnapshot;}};\n})();'));
 // Fictional seed and in-page fetch stub: no request leaves the browser.
 fs.writeFileSync(path.join(root,'playlist-config.js'),'localStorage.setItem("streamx_playlist_url",'+JSON.stringify(SEED)+');window.fetch=function(url){return url==='+JSON.stringify(SEED)+'?Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve('+JSON.stringify(playlist)+');}}):Promise.reject(new Error("BLOCKED_IN_HOST_CHECK"));};');
 const html=fs.readFileSync('index.html','utf8').replace(/<script src="\$WEBAPIS[^"]*"><\/script>/,'');assert(html.includes('playlist-config.js'));
 fs.writeFileSync(path.join(root,'index.html'),html);return pathToFileURL(path.join(root,'index.html')).href;
}
function cdp(child){
 let id=0,buf=Buffer.alloc(0);const waiting=new Map();
 child.stdio[4].on('data',d=>{buf=Buffer.concat([buf,d]);let at;while((at=buf.indexOf(0))>=0){const msg=JSON.parse(buf.subarray(0,at).toString());buf=buf.subarray(at+1);
  if(msg.id&&waiting.has(msg.id)){const w=waiting.get(msg.id);waiting.delete(msg.id);msg.error?w.reject(Error(JSON.stringify(msg.error))):w.resolve(msg.result);}}});
 return (method,params,sessionId)=>new Promise((resolve,reject)=>{const m={id:++id,method,params:params||{}};if(sessionId)m.sessionId=sessionId;waiting.set(m.id,{resolve,reject});child.stdio[3].write(JSON.stringify(m)+'\0');});
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const url=stage();
 const child=cp.spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1',
  '--window-size=1920,1080','--user-data-dir='+path.join(temp,'profile'),'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 const send=cdp(child);
 try{
  const {targetInfos}=await send('Target.getTargets');const page=targetInfos.find(t=>t.type==='page');assert(page,'NO_PAGE_TARGET '+stderr);
  const {sessionId}=await send('Target.attachToTarget',{targetId:page.targetId,flatten:true});
  const s=(m,p)=>send(m,p,sessionId);
  async function evaluate(fn,...args){const r=await s('Runtime.evaluate',{expression:'('+fn+')('+args.map(a=>JSON.stringify(a)).join(',')+')',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error('PAGE_EXCEPTION '+JSON.stringify(r.exceptionDetails).slice(0,600));return r.result.value;}
  async function until(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(fn))return;await wait(50);}throw Error('TIMEOUT '+label);}
  async function viewport(w,h){await s('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
   await until('function(){return innerWidth==='+w+'&&innerHeight==='+h+';}','viewport '+w);await evaluate(function(){return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,50))));});}
  async function key(code,name){for(const type of ['rawKeyDown','keyUp'])await s('Input.dispatchKeyEvent',{type,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,key:name,code:name});await wait(30);}
  const settled=function(){var p=window.__detailProbe;return !!(p&&p.state.local&&p.view()&&!p.busy());};
  await viewport(1920,1080);await s('Page.enable');await s('Page.navigate',{url});
  await until(settled,'app sync/startup',60000);
  await evaluate(function(){window.__detailProbe.setView('movies');});await until(settled,'movies view');
  await until(function(){var p=window.__detailProbe;return p.view().rows.length>=30&&document.getElementById('app').classList.contains('poster-library');},'poster library');
  const measure=function(){
   var p=window.__detailProbe,items=document.getElementById('items'),a=document.activeElement,st=p.items.stats(),ir=items.getBoundingClientRect();
   var tiles=Array.prototype.filter.call(items.children,function(n){return n.tagName==='BUTTON'&&!n.classList.contains('hidden');}).map(function(n){var r=n.getBoundingClientRect();return {i:n.streamxIndex,left:r.left,top:r.top,width:r.width,height:r.height,right:r.right};});
   var m=getComputedStyle(document.getElementById('poster-metric'));
   var ar=a&&a.getBoundingClientRect();
   return {w:innerWidth,h:innerHeight,columns:st.columns,statWidth:st.width,gutter:st.gutter,rowHeight:st.rowHeight,metricHeight:parseFloat(m.height),metricWidth:parseFloat(m.width),metricGutter:parseFloat(m.marginRight),
    itemsWidth:items.clientWidth,itemsLeft:ir.left,itemsRight:ir.right,itemsTop:ir.top,itemsBottom:ir.bottom,scrollTop:items.scrollTop,tiles:tiles,
    active:a&&a.streamxKey||a&&a.id||null,activeIndex:a&&a.streamxIndex,activeRect:ar&&{left:ar.left,top:ar.top,right:ar.right,bottom:ar.bottom,width:ar.width},context:p.remote.context(),detailOpen:document.getElementById('app').classList.contains('detail-open')};
  };
  function check(m,label,cols){
   assert.equal(m.columns,cols,label+' COLUMNS '+JSON.stringify(m));
   const expected=(m.itemsWidth-(cols-1)*m.metricGutter)/cols;assert(Math.abs(m.statWidth-expected)<0.5,label+' TILE_WIDTH');
   assert.equal(m.rowHeight,m.metricHeight,label+' PITCH');assert(m.statWidth>=m.metricWidth-0.5,label+' MIN_TILE_WIDTH');
   const byRow=new Map();for(const t of m.tiles){assert(Math.abs(t.width-m.statWidth)<1,label+' ACTUAL_TILE_WIDTH '+t.width);const r=Math.floor(t.i/cols);if(!byRow.has(r))byRow.set(r,[]);byRow.get(r).push(t);}
   for(const [r,row] of byRow){row.sort((a,b)=>a.i-b.i);for(let k=0;k<row.length;k++){assert.equal(row[k].i%cols,k,label+' ROW_ORDER');assert(Math.abs(row[k].top-row[0].top)<0.5,label+' ROW_TOP');
     if(k)assert(Math.abs(row[k].left-row[k-1].left-(m.statWidth+m.metricGutter))<1,label+' COLUMN_PITCH');}
    assert(row[row.length-1].right<=m.itemsRight+0.5,label+' TILE_INSIDE');if(byRow.has(r+1))assert(Math.abs(byRow.get(r+1)[0].top-row[0].top-m.rowHeight)<1,label+' ROW_PITCH');}
   assert(m.activeRect.top>=m.itemsTop-0.5&&m.activeRect.bottom<=m.itemsBottom+0.5,label+' FOCUS_VISIBLE '+JSON.stringify(m.activeRect));
   assert(Math.abs(m.activeRect.left-(m.tiles.find(t=>t.i===m.activeIndex).left))<0.5);
  }
  await evaluate(function(){window.__detailProbe.items.focus(12);});const start=await evaluate(measure);check(start,'1080 START',5);const tile=start.active;assert(tile);
  const evidence={start:{columns:start.columns,width:start.statWidth,pitch:start.rowHeight}};
  // Open detail, resize while hidden 1080 -> 720 -> 1080 -> 720, then Back at 720.
  await key(13,'Enter');await until(function(){return window.__detailProbe.remote.context()==='movie-detail';},'detail open');
  const hidden=await evaluate(measure);assert.equal(hidden.itemsWidth,0,'LIBRARY_ACTUALLY_HIDDEN');assert.equal(hidden.active,'detail-play');
  for(const [w,h] of [[1280,720],[1920,1080],[1280,720]]){await viewport(w,h);const m=await evaluate(measure);assert.equal(m.columns,5,'HIDDEN_RESIZE_KEEPS_LAST_REAL_GEOMETRY '+w);assert(m.detailOpen);}
  await key(10009,'Escape');await until(function(){return window.__detailProbe.remote.context()!=='movie-detail';},'detail close 720');
  const back720=await evaluate(measure);check(back720,'720 AFTER BACK',4);assert.equal(back720.active,tile,'SAME_LOGICAL_TILE_720');assert.equal(back720.activeIndex,12);
  evidence.back720={columns:back720.columns,width:back720.statWidth,pitch:back720.rowHeight,scrollTop:back720.scrollTop,focusRow:Math.floor(12/4)};
  // Reopen, return to 1080 while hidden, Back.
  await key(13,'Enter');await until(function(){return window.__detailProbe.remote.context()==='movie-detail';},'detail reopen');
  await viewport(1920,1080);assert.equal((await evaluate(measure)).columns,4,'HIDDEN_RESIZE_DEFERRED_1080');
  await key(10009,'Escape');await until(function(){return window.__detailProbe.remote.context()!=='movie-detail';},'detail close 1080');
  const back1080=await evaluate(measure);check(back1080,'1080 AFTER BACK',5);assert.equal(back1080.active,tile,'SAME_LOGICAL_TILE_1080');
  evidence.back1080={columns:back1080.columns,width:back1080.statWidth,pitch:back1080.rowHeight,scrollTop:back1080.scrollTop,focusRow:Math.floor(12/5)};
  // Visible resize still adapts immediately.
  await viewport(1280,720);const live=await evaluate(measure);check(live,'720 VISIBLE RESIZE',4);assert.equal(live.active,tile);
  console.log('PASS installed browser detail/hidden-resize geometry (host Chrome, production app, fictional data) '+JSON.stringify(evidence));
  for(const [w,h] of [[1920,1080],[1280,720]]){
   await viewport(w,h);
   for(const route of ['empty-back','clear-back','clear-tab']){
    await evaluate(function(){window.__detailProbe.items.focus(2);document.getElementById('search-btn').focus();});
    await key(13,'Enter');await until(function(){return document.getElementById('app').classList.contains('search-entry');},'search entry');
    if(route!=='empty-back'){
     await key(13,'Enter');
     await evaluate(function(){var input=document.getElementById('search');input.value='Fictional';input.dispatchEvent(new Event('input',{bubbles:true}));});
     await key(13,'Enter');await until(settled,'search results');
     await evaluate(function(){document.getElementById('search-clear').focus();});await key(13,'Enter');
     await until(function(){return document.getElementById('app').classList.contains('search-entry');},'search cleared');
    }
    if(route==='clear-tab'){await evaluate(function(){document.querySelector('[data-view="movies"]').focus();});await key(13,'Enter');}
    else await key(10009,'Escape');
    await until(settled,'library return');
    const restored=await evaluate(function(){
     var layout=document.getElementById('tv-layout'),items=document.getElementById('items'),active=document.activeElement,r=active.getBoundingClientRect(),ir=items.getBoundingClientRect(),css=getComputedStyle(active);
     return {hidden:layout.classList.contains('hidden'),display:getComputedStyle(layout).display,visibility:getComputedStyle(layout).visibility,
      width:ir.width,height:ir.height,rows:window.__detailProbe.view().rows.length,focus:active.id||active.streamxKey,
      focusVisible:r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
      outline:css.outlineStyle,focusDisplay:css.display,focusVisibility:css.visibility};
    });
    assert(!restored.hidden&&restored.display!=='none'&&restored.visibility==='visible',route+' HIDDEN '+JSON.stringify(restored));
    assert(restored.width>0&&restored.height>0&&restored.rows>0,route+' EMPTY_GEOMETRY '+JSON.stringify(restored));
    assert(restored.focusVisible&&restored.outline==='solid'&&restored.focusDisplay!=='none'&&restored.focusVisibility==='visible',route+' FOCUS '+JSON.stringify(restored));
    console.log('PASS production search exit '+w+'x'+h+' '+route+' '+JSON.stringify(restored));
   }
  }
 }finally{child.kill();await wait(200);}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 const target=fs.realpathSync(temp);assert.equal(path.dirname(target),fs.realpathSync(os.tmpdir()));assert(path.basename(target).startsWith('streamx-detail-'));
 try{fs.rmSync(target,{recursive:true,force:true,maxRetries:3,retryDelay:200});}catch{console.log('Temporary isolated browser profile retained; fictional data only: '+target);}
});
