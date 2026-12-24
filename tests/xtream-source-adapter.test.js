'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Adapter=require('../js/xtream-source-adapter.js');
const Session=require('../js/credential-session.js');
const Repo=require('../js/catalog-repository.js'),{model}=require('./helpers/idb-model.js');
const make=require('../scripts/generate-synthetic-playlist.js').makePlaylist;
const fixture=()=>({host:'https://synthetic-provider.invalid',user:'fictional-user',pass:'fictional-pass-sentinel'});
const categories=(type)=>[{category_id:type+'-cat',category_name:type+' category'}];
const titles=(type,id,name)=>[{stream_id:id,name:name,category_id:type+'-cat'}];
function credentials(){
 const session=Session.create();let error;
 session.write(fixture(),true,e=>{error=e;});assert.equal(error,null);
 return session;
}
function provider(overrides){
 const calls=[];
 return {
  calls,
  request(action,params,secret,callback){
   calls.push({action:action,params:params,secret:secret});
   let value;
   if(action==='')value={user_info:{auth:1}};
   else if(action==='get_live_categories')value=categories('live');
   else if(action==='get_live_streams')value=titles('live','11','Live Alpha');
   else if(action==='get_vod_categories')value=categories('movies');
   else if(action==='get_vod_streams')value=titles('movies','22','Movie Alpha');
   else if(action==='get_series_categories')value=categories('series');
   else if(action==='get_series')value=[{series_id:'33',name:'Series Alpha',category_id:'series-cat'}];
   else if(action==='get_series_info')value={episodes:{'1':[{id:'44',title:'Episode Alpha'}]}};
   if(overrides&&Object.prototype.hasOwnProperty.call(overrides,action)){
    const change=overrides[action];
    if(typeof change==='function')return change(params,secret,callback);
    if(change&&change.error)return callback(change.error);
    value=change;
   }
   callback(null,value);
  }
 };
}
function call(adapter,method,...args){
 return new Promise(resolve=>adapter[method](...args,resolve));
}
function connect(adapter){return call(adapter,'connect');}

test('complete Xtream source pages are bounded and IDs are source/type scoped',async()=>{
 const transport=provider(),adapter=Adapter.create({credentials:credentials(),transport,pageSize:2,sourceId:'host-A'});
 assert.equal(adapter.setSource('https://synthetic-provider.invalid'),false);
 assert.equal(adapter.snapshot().sourceId,'host-A');
 const connected=await connect(adapter);
 assert.equal(connected.status,'complete');assert.equal(connected.complete,true);
 assert.deepEqual(connected.counts,{live:1,movies:1,series:1});
 assert.equal(transport.calls.length,7);
 const page=await call(adapter,'listTitles','live',{offset:0,limit:99});
 assert.equal(page.status,'complete');assert.equal(page.limit,2);assert.equal(page.total,1);
 assert.equal(page.items[0].id,'host-A:live:11');
 assert.equal(page.items[0].group,'live category');
 assert.equal(page.items[0].url,undefined);assert.equal(page.items[0].logo,undefined);
 const categoriesPage=await call(adapter,'listCategories','movies',{});
 assert.equal(categoriesPage.items[0].id,'host-A:movies:category:movies-cat');
 assert.equal(JSON.stringify(page).includes('fictional-pass-sentinel'),false);
 assert.equal(JSON.stringify(adapter.snapshot()).includes('fictional-pass-sentinel'),false);
});

test('global search is complete only for fully validated requested scopes',async()=>{
 const adapter=Adapter.create({credentials:credentials(),transport:provider(),pageSize:1});
 await connect(adapter);
 const found=await call(adapter,'search','Alpha',{types:['live','movies','series'],limit:2});
 assert.equal(found.status,'complete');assert.equal(found.complete,true);
 assert.equal(found.total,3);assert.equal(found.items.length,1);assert.equal(found.hasMore,true);
 const next=await call(adapter,'search','Alpha',{types:['live','movies','series'],offset:2,limit:10});
 assert.deepEqual(next.items.map(item=>item.type),['series']);
 assert.equal(next.limit,1);
 const scoped=await call(adapter,'search','Alpha',{types:['series']});
 assert.equal(scoped.status,'complete');assert.equal(scoped.total,1);
 const noMatches=await call(adapter,'search','missing',{types:['live']});
 assert.equal(noMatches.status,'complete');assert.equal(noMatches.complete,true);assert.equal(noMatches.total,0);
});

test('provider deviations retain valid rows but mark data and search incomplete',async()=>{
 const transport=provider({
  get_live_streams:[
   {stream_id:'11',name:'Live Alpha',category_id:'live-cat'},
   {stream_id:'11',name:'Duplicate',category_id:'live-cat'},
   {name:'Missing provider id',category_id:'live-cat'},
   null
  ],
  get_vod_categories:{unexpected:'not an array'}
 });
 const adapter=Adapter.create({credentials:credentials(),transport});
 const result=await connect(adapter);
 assert.equal(result.status,'partial');assert.equal(result.complete,false);
 assert.equal(result.errorCode,'XTREAM_RESPONSE_PARTIAL');
 const live=await call(adapter,'listTitles','live',{});
 assert.equal(live.status,'partial');assert.equal(live.items.length,1);
 const movies=await call(adapter,'listTitles','movies',{});
 assert.equal(movies.status,'partial');assert.equal(movies.items.length,1);
 const search=await call(adapter,'search','not-present',{types:['live','movies','series']});
 assert.equal(search.status,'partial');assert.equal(search.complete,false);
 assert.equal(search.total,0);
 assert.equal(transport.calls.some(call=>call.action==='get_vod_streams'),true);
});

test('provider and authentication failures expose safe codes only',async()=>{
 const failed=provider({'get_live_streams':{error:new Error('fictional-pass-sentinel')},
  'get_vod_categories':{error:'fictional-private-provider-detail'}});
 const adapter=Adapter.create({credentials:credentials(),transport:failed});
 const result=await connect(adapter);
 assert.equal(result.status,'partial');
 assert.equal(result.errorCode,'XTREAM_RESPONSE_PARTIAL');
 assert.equal(JSON.stringify(result).includes('fictional-pass-sentinel'),false);
 assert.equal(JSON.stringify(result).includes('fictional-private-provider-detail'),false);
 const auth=Adapter.create({credentials:credentials(),transport:provider({'':{user_info:{auth:0,message:'fictional-private-detail'}}})});
 const authResult=await connect(auth);
 assert.equal(authResult.status,'error');assert.equal(authResult.errorCode,'XTREAM_AUTH_FAILED');
 assert.equal(JSON.stringify(authResult).includes('fictional-private-detail'),false);
 const unavailable=Adapter.create({credentials:credentials(),transport:provider({
  get_live_categories:{error:'safe-only'},get_live_streams:{error:'safe-only'},
  get_vod_categories:{error:'safe-only'},get_vod_streams:{error:'safe-only'},
  get_series_categories:{error:'safe-only'},get_series:{error:'safe-only'}
 })});
 const unavailableResult=await connect(unavailable);
 assert.equal(unavailableResult.status,'error');assert.equal(unavailableResult.errorCode,'XTREAM_PROVIDER_ERROR');
 assert.equal((await call(unavailable,'search','Alpha',{})).status,'error');
 const brokenCredentials={get read(){throw new Error('fictional-pass-sentinel');}};
 const noSession=Adapter.create({credentials:brokenCredentials,transport:provider()});
 const missing=await connect(noSession);
 assert.equal(missing.errorCode,'CREDENTIAL_INVALID');
 assert.equal((await call(noSession,'logout')).errorCode,'CREDENTIAL_SESSION_UNAVAILABLE');
 const throwing=Adapter.create({credentials:credentials(),transport:{request(){throw new Error('fictional-pass-sentinel');}}});
 const thrown=await connect(throwing);
 assert.equal(thrown.status,'error');assert.equal(thrown.errorCode,'XTREAM_PROVIDER_ERROR');
 assert.equal(JSON.stringify(thrown).includes('fictional-pass-sentinel'),false);
});

test('episodes are requested on demand and normalized without URL or credentials',async()=>{
 const transport=provider(),adapter=Adapter.create({credentials:credentials(),transport});
 await connect(adapter);
 assert.equal(transport.calls.some(call=>call.action==='get_series_info'),false);
 const series=await call(adapter,'listTitles','series',{});
 const episodes=await call(adapter,'listEpisodes',series.items[0].id);
 assert.equal(episodes.status,'complete');assert.equal(episodes.items.length,1);
 assert.equal(episodes.items[0].name,'Episode Alpha');
 assert.equal(episodes.items[0].group,'Staffel 1');
 assert.equal(episodes.items[0].seriesId,series.items[0].id);
 assert.equal(episodes.items[0].url,undefined);
 const request=transport.calls.find(call=>call.action==='get_series_info');
 assert.deepEqual(request.params,{series_id:'33'});
 assert.equal(JSON.stringify(episodes).includes('fictional-pass-sentinel'),false);
});

test('source switch, cancellation, and late responses are fenced',async()=>{
 const pending=[];
 const transport={request(action,params,secret,callback){pending.push({action,callback});}};
 const adapter=Adapter.create({credentials:credentials(),transport});
 const old=connect(adapter);
 assert.equal(pending.length,1);
 assert.equal(adapter.setSource('source-B'),true);
 const oldResult=await old;
 assert.equal(oldResult.status,'stale');assert.equal(oldResult.errorCode,'XTREAM_STALE');
 pending[0].callback(null,{user_info:{auth:1}});
 assert.equal(pending.length,1);
 assert.equal(adapter.snapshot().sourceId,'source-B');
 assert.equal(adapter.snapshot().ready,false);
 const cancelled=connect(adapter);
 pending[1].callback(null,{user_info:{auth:1}});
 assert.equal(pending.length,8);
 adapter.cancel();
 const done=await cancelled;assert.equal(done.status,'cancelled');
 pending.slice(2).forEach(item=>item.callback(null,[]));
 assert.equal(adapter.snapshot().ready,false);
 assert.deepEqual(adapter.snapshot().counts,{live:0,movies:0,series:0});
});

test('source switch blocks a reentrant connection from a stale callback',async()=>{
 const pending=[],adapter=Adapter.create({credentials:credentials(),transport:{
  request(action,params,secret,callback){pending.push({action,callback});}
 }});
 let reconnect;
 const connecting=new Promise(resolve=>adapter.connect(result=>{
  if(result.status==='stale') reconnect=call(adapter,'connect');
  resolve(result);
 }));
 assert.equal(adapter.setSource('source-B'),true);
 assert.equal((await connecting).status,'stale');
 assert.equal((await reconnect).errorCode,'XTREAM_SOURCE_CHANGE_IN_PROGRESS');
 assert.equal(adapter.snapshot().sourceId,'source-B');
 assert.equal(adapter.snapshot().status,'idle');
 pending[0].callback(null,{user_info:{auth:1}});
 assert.equal(pending.length,1);assert.equal(adapter.snapshot().ready,false);
});

test('cancel blocks an immediate reentrant reconnect but permits later explicit work',async()=>{
 const pending=[],adapter=Adapter.create({credentials:credentials(),transport:{
  request(action,params,secret,callback){pending.push({action,callback});}
 }});
 let reconnect;
 const connecting=new Promise(resolve=>adapter.connect(result=>{
  if(result.status==='cancelled') reconnect=call(adapter,'connect');
  resolve(result);
 }));
 adapter.cancel();
 assert.equal((await connecting).status,'cancelled');
 assert.equal((await reconnect).errorCode,'XTREAM_TRANSITION_IN_PROGRESS');
 assert.equal(pending.length,1);
 assert.equal(adapter.connect(()=>{}),undefined);
 assert.equal(pending.length,2);
 adapter.cancel();
});

test('logout fences an in-flight connection and clears the RAM credential session',async()=>{
 const pending=[],session=credentials();
 const adapter=Adapter.create({credentials:session,transport:{request(action,params,secret,callback){
  pending.push({action,callback});
 }}});
 const connecting=connect(adapter);
 pending[0].callback(null,{user_info:{auth:1}});
 const logout=call(adapter,'logout');
 assert.equal(session.read(),null);
 const result=await connecting;
 assert.equal(result.status,'cancelled');
 pending.slice(1).forEach(item=>item.callback(null,[]));
 const logoutResult=await logout;
 assert.equal(logoutResult.status,'cancelled');assert.equal(logoutResult.loggedOut,true);
 assert.equal(adapter.snapshot().ready,false);
});

test('logout blocks a reentrant reconnect before clearing credentials',async()=>{
 const pending=[],session=credentials(),transport={request(action,params,secret,callback){
  pending.push({action,callback});
 }};
 const adapter=Adapter.create({credentials:session,transport});
 let reconnect;
 const connecting=new Promise(resolve=>adapter.connect(result=>{
  if(result.status==='cancelled') reconnect=call(adapter,'connect');
  resolve(result);
 }));
 const logout=call(adapter,'logout');
 assert.equal((await connecting).status,'cancelled');
 assert.equal((await reconnect).errorCode,'XTREAM_LOGOUT_IN_PROGRESS');
 assert.equal(session.read(),null);
 assert.equal((await logout).loggedOut,true);
 pending[0].callback(null,{user_info:{auth:1}});
 assert.equal(pending.length,1);
 assert.equal(adapter.snapshot().ready,false);
});

test('on-demand episode detail is unavailable when its source is partial',async()=>{
 const adapter=Adapter.create({credentials:credentials(),transport:provider({
  get_series_categories:{error:'provider-detail'}
 })});
 await connect(adapter);
 const series=await call(adapter,'listTitles','series',{});
 assert.equal(series.status,'partial');
 const result=await call(adapter,'listEpisodes','series-from-partial-source');
 assert.equal(result.status,'partial');
 assert.equal(result.errorCode,'XTREAM_SOURCE_INCOMPLETE');
 assert.equal(JSON.stringify(result).includes('provider-detail'),false);
});

test('adapter load touches only injected objects and never browser, storage or platform globals',()=>{
 let touches=0;
 const context={};
 ['fetch','XMLHttpRequest','indexedDB','localStorage','tizen','webapis','console'].forEach(name=>{
  Object.defineProperty(context,name,{get(){touches++;throw new Error('unexpected access');}});
 });
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/xtream-source-adapter.js'),'utf8'),context);
 assert.equal(typeof context.StreamXXtreamSourceAdapter.create,'function');
 assert.equal(touches,0);
});

test('Xtream session operations leave the M3U catalog and independent playback unchanged',async t=>{
 const db=model(),repository=Repo.create({indexedDB:db,keyRange:db.keyRange});
 t.after(()=>repository.close());
 const url='https://synthetic-provider.invalid/m3u-fixture';
 await new Promise((resolve,reject)=>repository.sync({sourceUrl:url,text:make(12)},(error,value)=>error?reject(error):resolve(value)));
 const before=['appState','catalogMeta','catalogEntries'].map(name=>db.inspect(Repo.DATABASE_NAME,name));
 const playback={state:'PLAYING',changes:0};
 const adapter=Adapter.create({credentials:credentials(),transport:provider()});
 await connect(adapter);
 await call(adapter,'logout');
 assert.deepEqual(['appState','catalogMeta','catalogEntries'].map(name=>db.inspect(Repo.DATABASE_NAME,name)),before);
 const configuration=await new Promise((resolve,reject)=>repository.getConfiguration({},(error,value)=>error?reject(error):resolve(value)));
 const active=await new Promise((resolve,reject)=>repository.getActive((error,value)=>error?reject(error):resolve(value)));
 assert.equal(configuration.activeUrl,url);assert.equal(active.catalog.count,12);
 assert.deepEqual(playback,{state:'PLAYING',changes:0});
});
