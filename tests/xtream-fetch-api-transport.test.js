'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Adapter=require('../js/xtream-source-adapter.js');
const Bridge=require('../js/xtream-page-bridge.js');
const Resolver=require('../js/xtream-play-resolver.js');
const Controller=require('../js/xtream-source-controller.js');
const Session=require('../js/credential-session.js');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');
const ApiTransport=require('../js/xtream-fetch-api-transport.js');

const BASE='https://synthetic.invalid:8443';
const SECRET={host:BASE,user:'fiction user&',pass:'fiction/pass?雪'};
function deferred() {
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
function fixture(action) {
 if(action==='')return {user_info:{auth:1}};
 if(action==='get_live_categories')return [{category_id:'1',category_name:'Live'}];
 if(action==='get_live_streams')return [{stream_id:'10',name:'Live title',category_id:'1'}];
 if(action==='get_vod_categories')return [{category_id:'2',category_name:'Movies'}];
 if(action==='get_vod_streams')return [{stream_id:'20',name:'Movie title',category_id:'2',container_extension:'mp4'}];
 if(action==='get_series_categories')return [{category_id:'3',category_name:'Series'}];
 if(action==='get_series')return [{series_id:'30',name:'Series title',category_id:'3'}];
 if(action==='get_series_info')return {episodes:{'1':[{id:'40',title:'Episode title',container_extension:'mp4'}]}};
 return null;
}
function harness(options={}) {
 const requests=[],timers=[],pending=options.pending||{};
 let oversize=options.oversize||null;
 const credentials=Session.create();
 credentials.write(SECRET,true,function(){});
 const lifecycle=Lifecycle.create({
  baseUrl:BASE,allowHttp:options.allowHttp===true,URL,timeoutMs:100,maxRequests:6,
  maxResponseChars:options.maxResponseChars||4096,
  setTimeout(fn){const timer={fn};timers.push(timer);return timer;},
  clearTimeout(timer){timer.cleared=true;},
  fetch(url,init){
   const call={url,init,fetch:deferred()};requests.push(call);
   const parsed=new URL(url),action=parsed.searchParams.get('action')||'';
   if(pending[action])return call.fetch.promise;
   if(oversize===action)return Promise.resolve({status:200,headers:{get(){return null;}},
    text(){return Promise.resolve('x'.repeat((options.maxResponseChars||4096)+1));}});
   const mode=options.failure&&options.failure(action);
   if(mode==='reject')return Promise.reject(new Error('fictional credential leak'));
   const status=mode==='http'?503:200;
   const body=mode==='json'?'private response':'';
   const payload=fixture(action);
   return Promise.resolve({status,headers:{get(){return null;}},
    text(){return Promise.resolve(mode==='json'?body:JSON.stringify(payload));}});
  }
 });
 const transport=ApiTransport.create({lifecycle,URL,baseUrl:BASE,
  allowHttp:options.allowHttp===true,synthetic:true});
 const controller=Controller.create({
  Adapter,Bridge,Resolver,TransportLifecycle:require('../js/xtream-transport-lifecycle.js'),
  credentials,transport,disablePlayback:true,sourceId:'fetch-test',pageSize:50
 });
 async function settle() {
  for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));
 }
 async function connect() {
  const result=new Promise(resolve=>controller.connect(resolve));
  await settle();
  return result;
 }
 return {controller,credentials,lifecycle,transport,requests,timers,pending,settle,connect,
  oversize(action){oversize=action;}};
}
function call(target,name,...args) {
 return new Promise(resolve=>target[name](...args,resolve));
}
function callPair(target,name,...args) {
 return new Promise(resolve=>target[name](...args,(error,result)=>resolve({error,result})));
}

test('controller fetch binding authenticates and loads all six catalog endpoints with encoded parameters',async()=>{
 const h=harness(),result=await h.connect();
 assert.equal(result.status,'complete');
 assert.equal(h.requests.length,7);
 const actions=h.requests.map(request=>new URL(request.url).searchParams.get('action')||'');
 assert.deepEqual(actions,['','get_live_categories','get_live_streams','get_vod_categories',
  'get_vod_streams','get_series_categories','get_series']);
 h.requests.forEach(request=>{
  const url=new URL(request.url);
  assert.equal(url.origin,BASE);
  assert.equal(url.pathname,'/player_api.php');
  assert.equal(url.searchParams.get('username'),SECRET.user);
  assert.equal(url.searchParams.get('password'),SECRET.pass);
  assert.equal(request.init.redirect,'error');
  assert.equal(request.init.credentials,'omit');
 });
 assert.equal(h.controller.activeTransportRequests(),0);
});

test('series details are on demand and playback resolution is disabled before any URL is built',async()=>{
 const h=harness();await h.connect();
 const seriesCall=await callPair(h.controller,'load',{type:'series'}),series=seriesCall.result;
 assert.equal(seriesCall.error,null);
 assert.equal(series.status,'complete');
 const result=await call(h.controller,'listEpisodes',series.rows[0].stableId);
 assert.equal(result.status,'complete');
 assert.equal(result.items.length,1);
 const detail=h.requests[h.requests.length-1],url=new URL(detail.url);
 assert.equal(url.searchParams.get('action'),'get_series_info');
 assert.equal(url.searchParams.get('series_id'),'30');
 const scope=h.controller.snapshot();
 const playback=await callPair(h.controller,'resolvePlay',{sourceId:scope.sourceId,epoch:scope.epoch,
  generation:scope.generation,type:'series',stableId:series.rows[0].stableId});
 assert.equal(playback.error.code,'XTREAM_PLAYBACK_DISABLED');
 assert.equal(playback.result,undefined);
 assert.equal(h.requests.length,8);
});

test('refresh commits a new generation without creating any playback URL or retuning',async()=>{
 const h=harness();await h.connect();
 const before=h.controller.snapshot().generation;
 const refreshCall=await callPair(h.controller,'refresh','live'),refreshed=refreshCall.result;
 assert.equal(refreshCall.error,null);
 assert.equal(refreshed.status,'complete');
 assert(h.controller.snapshot().generation>before);
 assert.equal(h.controller.activeTransportRequests(),0);
 assert(h.requests.every(request=>request.url.indexOf('/live/')===-1));
});

test('cancel, logout and source switch fence late fetch replies while slots remain occupied',async()=>{
 for(const transition of ['cancel','logout','source']) {
  const pending={},h=harness({pending});await h.connect();
  pending.get_live_categories=true;pending.get_live_streams=true;
  const refresh=new Promise(resolve=>h.controller.refresh('live',(error,result)=>resolve({error,result})));
  const late=h.requests.slice(-2);
  assert.equal(h.controller.activeTransportRequests(),2);
  if(transition==='cancel')h.controller.cancel();
  else if(transition==='logout')await call(h.controller,'logout');
  else h.controller.setSource('fetch-next');
  const settled=await refresh;
  assert.equal(settled.result.status,transition==='source'?'stale':'cancelled');
  assert.equal(h.controller.activeTransportRequests(),2);
  late.forEach(request=>request.fetch.resolve({status:200,headers:{get(){return null;}},
   text(){return Promise.resolve(JSON.stringify(fixture(new URL(request.url).searchParams.get('action'))));}}));
  await h.settle();
  assert.equal(h.controller.activeTransportRequests(),0);
  assert.equal(h.controller.snapshot().ready,false);
 }
});

test('Fetch rejection, HTTP failure and invalid JSON expose only fixed partial-state errors',async()=>{
 for(const failure of ['reject','http','json']) {
  const h=harness({failure:action=>action==='get_live_categories'?failure:null});
  const result=await h.connect();
  assert.equal(result.status,'partial');
  assert.equal(result.errorCode,'XTREAM_RESPONSE_PARTIAL');
  assert(!JSON.stringify(result).includes('fictional'));
  assert(!JSON.stringify(result).includes('private response'));
  await h.settle();
  assert.equal(h.controller.activeTransportRequests(),0);
 }
});

test('oversized initial endpoint responses stay incomplete and expose only a safe size code',async()=>{
 for(const action of ['get_live_categories','get_live_streams','get_vod_categories',
  'get_vod_streams','get_series_categories','get_series']){
  const h=harness({oversize:action,maxResponseChars:256});
  const result=await h.connect();
  assert.equal(result.status,'error',action);
  assert.equal(result.complete,false,action);
  assert.equal(result.errorCode,'XTREAM_FETCH_TOO_LARGE',action);
  assert.equal(h.controller.snapshot().status,'error',action);
  const page=await call(h.controller,'load',{type:action.indexOf('vod')>=0?'movies':
   (action.indexOf('series')>=0?'series':'live')});
  assert.notEqual(page.status,'complete',action);
  assert(!JSON.stringify(result).includes('fictional'));
  assert.equal(h.controller.activeTransportRequests(),0);
 }
});

test('oversized authentication and on-demand series detail retain the fixed safe error',async()=>{
 const auth=harness({oversize:'',maxResponseChars:32}),authResult=await auth.connect();
 assert.equal(authResult.status,'error');
 assert.equal(authResult.errorCode,'XTREAM_FETCH_TOO_LARGE');
 assert.equal(auth.controller.snapshot().status,'error');

 const detail=harness();await detail.connect();
 const series=await callPair(detail.controller,'load',{type:'series'});
 detail.oversize('get_series_info');
 const result=await call(detail.controller,'listEpisodes',series.result.rows[0].stableId);
 assert.equal(result.status,'error');
 assert.equal(result.errorCode,'XTREAM_FETCH_TOO_LARGE');
 assert(!JSON.stringify(result).includes(SECRET.pass));
 assert.equal(detail.controller.activeTransportRequests(),0);
});

test('oversized refresh endpoint preserves generation, counts and complete old search data',async()=>{
 for(const action of ['get_live_categories','get_live_streams']){
  const h=harness();await h.connect();
  const before=h.controller.snapshot();
  const oldPage=await callPair(h.controller,'load',{type:'live'});
  h.oversize(action);
  const refresh=await callPair(h.controller,'refresh','live');
  assert.equal(refresh.error.code,'XTREAM_FETCH_TOO_LARGE',action);
  assert.equal(refresh.result.status,'error',action);
  assert.equal(refresh.result.errorCode,'XTREAM_FETCH_TOO_LARGE',action);
  assert.equal(h.controller.snapshot().generation,before.generation,action);
  assert.deepEqual(h.controller.snapshot().counts,before.counts,action);
  const retained=await callPair(h.controller,'load',{type:'live'});
  assert.equal(retained.result.status,'complete',action);
  assert.equal(retained.result.total,oldPage.result.total,action);
  assert.equal(retained.result.rows[0].id,oldPage.result.rows[0].id,action);
  assert.equal(h.controller.activeTransportRequests(),0,action);
 }
});

test('API host is synthetic-only, origin/port scoped, HTTPS by default and HTTP requires explicit consent',()=>{
 const calls=[],lifecycle={request(url,callback){calls.push(url);return {cancel(){}};},activeCount(){return 0;}};
 const base=ApiTransport.create({lifecycle,URL,baseUrl:BASE,synthetic:true});
 const invalid=ApiTransport.create({lifecycle,URL,baseUrl:'https://provider.example:8443',synthetic:true});
 assert.equal(invalid.request('',{},SECRET,function(){}).cancel instanceof Function,true);
 assert.equal(calls.length,0);
 base.request('get_series_info',{series_id:'a&b'},Object.assign({},SECRET,{host:'https://synthetic.invalid:9443'}),function(){});
 assert.equal(calls.length,0);
 const http=ApiTransport.create({lifecycle,URL,baseUrl:'http://127.0.0.1:8123',allowHttp:true,synthetic:true});
 http.request('get_series_info',{series_id:'a&b'},Object.assign({},SECRET,{host:'http://127.0.0.1:8123'}),function(){});
 assert.equal(calls.length,1);
 const url=new URL(calls[0]);
 assert.equal(url.origin,'http://127.0.0.1:8123');
 assert.equal(url.pathname,'/player_api.php');
 assert.equal(url.searchParams.get('username'),SECRET.user);
 assert.equal(url.searchParams.get('password'),SECRET.pass);
 assert.equal(url.searchParams.get('action'),'get_series_info');
 assert.equal(url.searchParams.get('series_id'),'a&b');
});
