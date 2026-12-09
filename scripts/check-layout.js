#!/usr/bin/env node
'use strict';
// Optional installed Chromium/Edge host check. Synthetic DOM; never runs app/config or contacts a playlist.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const browser=process.argv[2];if(!browser||!path.isAbsolute(browser)||!fs.existsSync(browser))throw Error('EXPLICIT_INSTALLED_BROWSER_REQUIRED');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'streamx-layout-'));
try{
 const css=fs.readFileSync('styles.css','utf8'),virtual=fs.readFileSync('js/virtual-list.js','utf8');
 let html=fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace('<link rel="stylesheet" href="styles.css">','<style>'+css+'</style>');
 const probe=`
var source=[];for(var i=0;i<100;i++)source.push({id:i,name:'Fictional '+i});
function list(id,max,kind){return StreamXVirtualList.create({root:document.getElementById(id),document:document,maxRows:max,create:function(){var b=document.createElement('button');b.className=kind==='item'?'item':'category';return b;},bind:function(b,r){b.textContent=r.name;b.streamxKind=kind;},key:function(r){return r.id;}});}
var a=list('items',40,'item'),b=list('category-list',24,'group');a.setWindow(source);b.setWindow(source.slice(0,50));
setTimeout(function(){var items=document.getElementById('items'),groups=document.getElementById('category-list'),nav=document.getElementById('main-nav').getBoundingClientRect(),ar=items.getBoundingClientRect(),br=groups.getBoundingClientRect();var e={width:innerWidth,height:innerHeight,horizontalNav:document.querySelectorAll('.nav-btn')[0].getBoundingClientRect().top===document.querySelectorAll('.nav-btn')[2].getBoundingClientRect().top,bodyOverflow:document.body.scrollWidth>innerWidth||document.body.scrollHeight>innerHeight,items:{height:ar.height,bottom:ar.bottom,right:ar.right},groups:{height:br.height,bottom:br.bottom,right:br.right},listLeft:ar.left,senderNodes:a.stats().nodes,groupNodes:b.stats().nodes,playerHidden:getComputedStyle(document.getElementById('player-panel')).display==='none'};
var video=document.getElementById('video'),parent=video.parentNode,overlay=document.getElementById('playback-overlay');document.getElementById('app').classList.add('playing-fullscreen');document.getElementById('player-panel').classList.remove('hidden');overlay.classList.remove('hidden');var c=list('overlay-items',40,'item');c.setWindow(source);var rect=overlay.getBoundingClientRect(),listRect=document.getElementById('overlay-items').getBoundingClientRect();e.overlay={width:rect.width,height:rect.height,bottom:rect.bottom,right:rect.right,listHeight:listRect.height,rows:c.stats().nodes,bodyOverflow:document.body.scrollWidth>innerWidth||document.body.scrollHeight>innerHeight,videoSameParent:video.parentNode===parent,browseHidden:getComputedStyle(document.querySelector('.library')).visibility==='hidden'};
document.getElementById('overlay-sender').classList.add('hidden');document.getElementById('overlay-group').classList.remove('hidden');var d=list('overlay-groups',24,'group');d.setWindow(source.slice(0,50));e.allLists={senders:a.stats().nodes+c.stats().nodes,groups:b.stats().nodes+d.stats().nodes,buttons:document.querySelectorAll('.item,.categories>.category').length};
var settings=document.getElementById('settings'),dialog=settings.querySelector('.dialog'),metrics=document.getElementById('metrics-panel');settings.classList.remove('hidden');metrics.classList.remove('hidden');metrics.textContent=Array(28).join('Synthetic numeric performance measurement: 123 ms, no private data.\\n');var controls=['close-settings','playlist-url','load-playlist','xtream-host','xtream-user','xtream-pass','load-xtream','metrics-btn','metrics-panel'],visible=0;
for(var n=0;n<controls.length;n++){var control=document.getElementById(controls[n]);control.focus();var cr=control.getBoundingClientRect(),dr=dialog.getBoundingClientRect();if(cr.top>=Math.max(0,dr.top)-1&&cr.bottom<=Math.min(innerHeight,dr.bottom)+1&&cr.left>=dr.left&&cr.right<=dr.right)visible++;}
e.settings={focusVisible:visible,controls:controls.length,metricsHeight:metrics.getBoundingClientRect().height,scrollable:metrics.scrollHeight>metrics.clientHeight,horizontalOverflow:dialog.scrollWidth>dialog.clientWidth,errorLayerAboveSettings:+getComputedStyle(document.getElementById('playback-error')).zIndex>+getComputedStyle(settings).zIndex};
var pre=document.createElement('pre');pre.id='layout-evidence';pre.textContent=JSON.stringify(e);document.body.appendChild(pre);},100);`;
 html=html.replace('</body>','<script>'+virtual+'\n'+probe+'</script></body>');const file=path.join(temp,'layout.html');fs.writeFileSync(file,html);
 for(const [w,h]of [[1920,1080],[1280,720]]){
  let result,outerW=w,outerH=h;
  for(let attempt=0;attempt<3;attempt++){
   const output=cp.execFileSync(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1','--window-size='+outerW+','+outerH,'--user-data-dir='+path.join(temp,'profile-'+w+'-'+attempt),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',windowsHide:true,timeout:60000,stdio:['ignore','pipe','pipe'],maxBuffer:2*1024*1024});
   const match=output.match(/<pre id="layout-evidence">([^<]+)<\/pre>/);assert(match,'NATIVE_LAYOUT_RESULT_MISSING');result=JSON.parse(match[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
   if(result.width===w&&result.height===h)break;outerW+=w-result.width;outerH+=h-result.height;
  }
  assert.equal(result.width,w);assert.equal(result.height,h);
  assert(result.horizontalNav);assert(!result.bodyOverflow);assert(result.playerHidden);assert(result.items.height>250);assert(result.groups.height>250);assert(result.groups.right<=result.listLeft);assert(result.items.bottom<=result.height);assert(result.groups.bottom<=result.height);assert(result.items.right<=result.width);assert(result.senderNodes<=40&&result.groupNodes<=24);
  assert(result.overlay.width<=600);assert(result.overlay.listHeight>250);assert(result.overlay.bottom<=h&&result.overlay.right<=w);assert(result.overlay.rows<=40);assert(result.overlay.videoSameParent&&result.overlay.browseHidden&&!result.overlay.bodyOverflow);
  assert(result.allLists.senders<=80&&result.allLists.groups<=48);assert.equal(result.settings.focusVisible,result.settings.controls);assert(result.settings.metricsHeight>=200&&result.settings.scrollable);assert(!result.settings.horizontalOverflow);assert(result.settings.errorLayerAboveSettings);
  console.log('PASS installed browser host layout '+JSON.stringify(result));
 }
}finally{
 const target=fs.realpathSync(temp);assert.equal(path.dirname(target),fs.realpathSync(os.tmpdir()));assert(path.basename(target).startsWith('streamx-layout-'));
 try{fs.rmSync(target,{recursive:true,force:true,maxRetries:3,retryDelay:200});}catch{console.log('Temporary isolated browser profile retained; no private app data used.');}
}
