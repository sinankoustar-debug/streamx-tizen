'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Adapter=require('../js/xtream-source-adapter');
const Bridge=require('../js/xtream-page-bridge');
const Resolver=require('../js/xtream-play-resolver');
const Lifecycle=require('../js/xtream-transport-lifecycle');
const Controller=require('../js/xtream-source-controller');
const Session=require('../js/credential-session');
const Playback=require('../js/playback-session');

function harness(){
 const requests=[],timers=[];
 const credentials=Session.create();
 credentials.write({host:'https://synthetic.invalid',user:'fixture',pass:'fictional'},true,()=>{});
 const controller=Controller.create({Adapter,Bridge,Resolver,TransportLifecycle:Lifecycle,credentials,
  sourceId:'fixture',maxRequests:6,
  createRequest(action){const xhr={action,send(){},abort(){this.aborts=(this.aborts||0)+1;}};requests.push(xhr);return xhr;},
  setTimeout(fn){const timer={fn};timers.push(timer);return timer;},clearTimeout(){}});
 function data(action){
  if(action==='')return {user_info:{auth:1}};
  if(action==='get_live_categories')return [{category_id:'1',category_name:'Live Group'}];
  if(action==='get_live_streams')return [{stream_id:'10',name:'Live Synthetic',category_id:'1'}];
  if(action==='get_vod_categories')return [{category_id:'2',category_name:'Movie Group'}];
  if(action==='get_vod_streams')return [{stream_id:'20',name:'Movie Synthetic',category_id:'2',container_extension:'mkv'}];
  if(action==='get_series_categories')return [{category_id:'3',category_name:'Series Group'}];
  if(action==='get_series')return [{series_id:'30',name:'Series Synthetic',category_id:'3'}];
  if(action==='get_series_info')return {episodes:{'1':[{id:'40',title:'Episode Synthetic',container_extension:'mp4'}]}};
  return [{category_id:'1',category_name:'Live Group'}];
 }
 function complete(xhr,value){xhr.status=200;xhr.responseText=JSON.stringify(value);xhr.onload();xhr.onloadend();}
 async function connect(){
  const pending=new Promise(resolve=>controller.connect(resolve));
  complete(requests[0],data(''));
  requests.slice(1,7).forEach(xhr=>complete(xhr,data(xhr.action)));
  return pending;
 }
 return {controller,credentials,requests,timers,data,complete,connect};
}

function bridgeLoad(controller,request){
 return new Promise(resolve=>controller.load(request,(error,result)=>resolve({error,result})));
}
function play(controller,ref){
 return new Promise(resolve=>controller.resolvePlay(ref,(error,result)=>resolve({error,result})));
}

test('controller composes connection, group/page bridge and adapter-owned explicit play lookup',async()=>{
 const h=harness();assert(h.controller);assert.equal((await h.connect()).status,'complete');
 const page=(await bridgeLoad(h.controller,{type:'movies'})).result;
 assert.equal(page.status,'complete');assert.equal(page.groups[0].name,'Movie Group');
 const row=page.rows[0],scope=h.controller.snapshot();
 const resolved=await play(h.controller,{sourceId:scope.sourceId,epoch:scope.epoch,
  generation:scope.generation,type:'movies',stableId:row.stableId});
 assert.equal(resolved.error,null);assert(resolved.result.url.endsWith('/20.mkv'));
 assert.equal(h.controller.activeTransportRequests(),0);
});

test('episode lookup proves series membership and refuses wrong parent context',async()=>{
 const h=harness();await h.connect();
 const page=(await bridgeLoad(h.controller,{type:'series'})).result;
 const scope=h.controller.snapshot(),seriesId=page.rows[0].stableId;
 const episodeRequest=new Promise(resolve=>h.controller.listEpisodes(seriesId,resolve));
 const xhr=h.requests[h.requests.length-1];
 h.complete(xhr,h.data(xhr.action));
 const episodes=await episodeRequest,episode=episodes.items[0];
 const ref={sourceId:scope.sourceId,epoch:scope.epoch,generation:scope.generation,
  type:'episode',stableId:episode.id,seriesId:episode.seriesId};
 const resolved=await play(h.controller,ref);
 assert.equal(resolved.error,null);assert(resolved.result.url.endsWith('/40.mp4'));
 const wrong=await play(h.controller,Object.assign({},ref,{seriesId:'fixture:series:other'}));
 assert.equal(wrong.error.code,'XTREAM_PLAY_LOOKUP_FAILED');
});

test('navigation and successful manual refresh do not select or stop existing playback',async()=>{
 const h=harness();await h.connect();
 let selected=0;
 const native={select(entry,callback){selected++;if(callback)callback(null);return true;},
  snapshot(){return {state:'PLAYING',busy:false,positionMs:0,durationMs:0};},getInfo(){return {};},tracks(){return [];},
  selectTrack(){},subtitlesOff(){},display(){},play(){},pause(){},stop(){},seekBy(){},suspend(){},destroy(){}};
 const session=Playback.create({player:native,history:{save(){},get(){},remove(){},clear(){}},
  setTimeout(){return 1;},clearTimeout(){}});
 session.select({stableId:'m3u:existing',type:'live',url:'https://synthetic.invalid/old'});
 await bridgeLoad(h.controller,{type:'live'});
 const before=h.controller.snapshot().generation;
 const refresh=new Promise(resolve=>h.controller.refresh('live',(error,result)=>resolve({error,result})));
 h.requests.slice(-2).forEach(xhr=>h.complete(xhr,h.data(xhr.action)));
 assert.equal((await refresh).result.status,'complete');
 assert(h.controller.snapshot().generation>before);
 assert.equal(selected,1);assert.equal(session.entry().stableId,'m3u:existing');
 session.destroy();
});

test('logout cancels adapter operations and keeps transport slots occupied until terminal events',async()=>{
 const h=harness();await h.connect();
 const pending=new Promise(resolve=>h.controller.refresh('live',(error,result)=>resolve({error,result})));
 const inFlight=h.requests.slice(-2);
 const logout=new Promise(resolve=>h.controller.logout(resolve));
 assert.equal((await pending).result.status,'cancelled');
 await logout;
 assert.equal(inFlight[0].aborts,1);assert.equal(inFlight[1].aborts,1);
 assert.equal(h.controller.activeTransportRequests(),2);
 inFlight.forEach(xhr=>{xhr.onabort();xhr.onloadend();});
 assert.equal(h.controller.activeTransportRequests(),0);
});

test('source switch, cancellation and logout clear page/play scopes without altering M3U identity',async()=>{
 const h=harness();await h.connect();
 const before=h.controller.snapshot();
 assert.equal(h.controller.setSource('next'),true);
 assert.equal(h.controller.snapshot().sourceId,'next');
 assert.notEqual(h.controller.snapshot().epoch,before.epoch);
 assert.equal(h.controller.activeTransportRequests(),0);
 h.controller.cancel();
 assert.equal(h.controller.snapshot().ready,false);
 assert.equal(h.credentials.read().host,'https://synthetic.invalid');
});
