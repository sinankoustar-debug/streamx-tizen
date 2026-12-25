'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Adapter=require('../js/xtream-source-adapter.js');
const Session=require('../js/credential-session.js');
const Repo=require('../js/catalog-repository.js'),{model}=require('./helpers/idb-model.js');
const make=require('../scripts/generate-synthetic-playlist.js').makePlaylist;
const fixture=()=>({host:'https://synthetic-provider.invalid',user:'fictional-user',pass:'fictional-pass-sentinel'});
const categories=(type)=>[{category_id:type+'-cat',category_name:type+' category'}];
const titles=(type,id,name)=>[{stream_id:id,name:name,category_id:type+'-cat',container_extension:type==='movies'?'MKV':undefined}];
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
 assert.equal(adapter.snapshot().generation,connected.generation);
 assert.deepEqual(connected.counts,{live:1,movies:1,series:1});
 assert.equal(transport.calls.length,7);
 const page=await call(adapter,'listTitles','live',{offset:0,limit:99});
 assert.equal(page.status,'complete');assert.equal(page.limit,2);assert.equal(page.total,1);
 assert.equal(page.items[0].id,'host-A:live:11');
 assert.equal(page.items[0].group,'live category');
 assert.equal(page.items[0].groupId,'host-A:live:category:live-cat');
 assert.equal(page.items[0].url,undefined);assert.equal(page.items[0].logo,undefined);
 assert.equal((await call(adapter,'listTitles','movies',{})).items[0].format,'mkv');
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
 assert.equal(scoped.items[0].groupId,adapter.snapshot().sourceId+':series:category:series-cat');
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

test('unknown provider category maps retained title to the explicit uncategorized group ID',async()=>{
 const adapter=Adapter.create({credentials:credentials(),transport:provider({
  get_live_streams:[{stream_id:'11',name:'Live Alpha',category_id:'missing-category'}]
 }),sourceId:'host-A'});
 const connected=await connect(adapter);
 assert.equal(connected.status,'partial');
 const groups=await call(adapter,'listCategories','live',{});
 const titlesPage=await call(adapter,'listTitles','live',{});
 assert.equal(titlesPage.items[0].group,'Ohne Kategorie');
 assert.equal(titlesPage.items[0].groupId,groups.items[1].id);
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
 assert.equal(episodes.seasons[0].id,adapter.snapshot().sourceId+':season:33:1');
 assert.equal(episodes.items[0].seasonId,episodes.seasons[0].id);
 assert.equal(episodes.items[0].url,undefined);
 const request=transport.calls.find(call=>call.action==='get_series_info');
 assert.deepEqual(request.params,{series_id:'33'});
 assert.equal(JSON.stringify(episodes).includes('fictional-pass-sentinel'),false);
});

test('series detail replacement fences older responses, retains complete records on partial data and does not accumulate duplicate cache cost',async()=>{
 const pending=[];
 const transport=provider({get_series_info(params,secret,callback){pending.push(callback);}});
 const adapter=Adapter.create({credentials:credentials(),transport,sourceId:'host-A',maxLogicalBytes:8192});
 await connect(adapter);
 const seriesId=(await call(adapter,'listTitles','series',{})).items[0].id;
 const first=call(adapter,'listEpisodes',seriesId),second=call(adapter,'listEpisodes',seriesId);
 const valid={episodes:{'1':[{id:'44',title:'Episode',container_extension:'MP4'}],'2':[]}};
 pending[1](null,valid);assert.equal((await second).status,'complete');
 pending[0](null,{episodes:{'1':[{id:'45',title:'Outdated',container_extension:'mkv'}]}});
 assert.equal((await first).status,'stale');
 for(let i=0;i<4;i++){
  const again=call(adapter,'listEpisodes',seriesId);pending[pending.length-1](null,valid);
  const value=await again;assert.equal(value.status,'complete');assert.equal(value.seasons.length,2);
 }
 const partial=call(adapter,'listEpisodes',seriesId);
 pending[pending.length-1](null,{episodes:{'1':[{id:'46',title:'Candidate'}],'2':{}}});
 assert.equal((await partial).status,'partial');
 const scope=adapter.snapshot();
 const lookup=ref=>new Promise(resolve=>adapter.lookupPlay({...scope,type:'episode',seriesId,stableId:ref},(error,result)=>resolve({error,result})));
 assert.equal((await lookup('host-A:episode:33:1:44')).result.format,'mp4');
 assert.equal((await lookup('host-A:episode:33:1:46')).error.code,'XTREAM_PLAY_NOT_FOUND');
});

test('series detail candidate and existing lookup records share the temporary record budget',async()=>{
 const pending=[];
 const adapter=Adapter.create({credentials:credentials(),sourceId:'host-A',maxRecords:7,
  transport:provider({get_series_info(params,secret,callback){pending.push(callback);}})});
 await connect(adapter);
 const seriesId=(await call(adapter,'listTitles','series',{})).items[0].id;
 const data={episodes:{'1':[{id:'44',title:'One',container_extension:'mp4'}],
  '2':[{id:'45',title:'Two',container_extension:'mp4'}]}};
 const first=call(adapter,'listEpisodes',seriesId);pending.shift()(null,data);
 assert.equal((await first).status,'complete');
 const second=call(adapter,'listEpisodes',seriesId);pending.shift()(null,data);
 const result=await second;
 assert.equal(result.status,'partial');assert.equal(result.errorCode,'XTREAM_LIMIT_EXCEEDED');
 const scope=adapter.snapshot();
 const lookup=await new Promise(resolve=>adapter.lookupPlay({...scope,type:'episode',seriesId,
  stableId:'host-A:episode:33:1:44'},(error,value)=>resolve({error,value})));
 assert.equal(lookup.error,null);assert.equal(lookup.value.providerId,'44');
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

test('refresh publishes one complete scope atomically and invalidates old search pages',async()=>{
 const pending=[];
 const transport=provider();
 const original=transport.request;
 let defer=false;
 transport.request=function(action,params,secret,cb){
  if(defer&&action.indexOf('get_live_')===0){pending.push({action,cb});return;}
  original.call(transport,action,params,secret,cb);
 };
 const adapter=Adapter.create({credentials:credentials(),transport});
 await connect(adapter);
 const before=await call(adapter,'search','Alpha',{});
 const requests=transport.calls.length;
 await call(adapter,'search','Alpha',{});
 assert.equal(transport.calls.length,requests);
 defer=true;
 const updating=call(adapter,'refresh','live');
 pending.find(x=>x.action==='get_live_streams').cb(null,titles('live','99','Live New'));
 assert.equal((await call(adapter,'search','Alpha',{})).total,3);
 pending.find(x=>x.action==='get_live_categories').cb(null,categories('live'));
 const result=await updating;
 assert.equal(result.status,'complete');assert.ok(result.generation>before.generation);
 const stale=await call(adapter,'search','Alpha',{generation:before.generation});
 assert.equal(stale.status,'stale');
 const current=await call(adapter,'search','Alpha',{generation:result.generation});
 assert.equal(current.total,2);assert.deepEqual(current.scopeComplete,{live:true,movies:true,series:true});
 assert.equal((await call(adapter,'listTitles','live',{})).items[0].name,'Live New');
});

test('failed, malformed, limited and cancelled refreshes retain old committed data',async()=>{
 let pending=[],mode='error';
 const transport=provider(), original=transport.request;
 transport.request=function(action,params,secret,cb){
  if(mode&&action.indexOf('get_live_')===0){
   if(mode==='defer'){pending.push({action,cb});return;}
   if(action==='get_live_categories')return cb(null,categories('live'));
   if(mode==='error')return cb(new Error('private-error'));
   if(mode==='malformed')return cb(null,{});
   return cb(null,Array.from({length:101},(_,i)=>({stream_id:i,name:'n',category_id:'live-cat'})));
  }
  original.call(transport,action,params,secret,cb);
 };
 const adapter=Adapter.create({credentials:credentials(),transport,maxRecords:100});
 mode=null;await connect(adapter);
 const before=await call(adapter,'search','Alpha',{});
 for(const [next,code] of [['error','XTREAM_PROVIDER_ERROR'],['malformed','XTREAM_RESPONSE_INVALID'],['limit','XTREAM_LIMIT_EXCEEDED']]){
  mode=next;assert.equal((await call(adapter,'refresh','live')).errorCode,code);
  assert.deepEqual(await call(adapter,'search','Alpha',{}),before);
 }
 mode='defer';const cancelled=call(adapter,'refresh','live');
 assert.equal(adapter.cancelRefresh(),true);assert.equal((await cancelled).status,'cancelled');
 pending.forEach(x=>x.cb(null,x.action==='get_live_categories'?categories('live'):titles('live','99','Other')));
 assert.deepEqual(await call(adapter,'search','Alpha',{}),before);
});

test('late refresh replies after source switch and logout never publish',async()=>{
 for(const kind of ['switch','logout']){
  let deferred=false;const pending=[];
  const transport=provider(),original=transport.request;
  transport.request=function(action,params,secret,cb){
   if(deferred&&action.indexOf('get_live_')===0){pending.push({action,cb});return;}
   original.call(transport,action,params,secret,cb);
  };
  const adapter=Adapter.create({credentials:credentials(),transport});
  await connect(adapter);deferred=true;
  const updating=call(adapter,'refresh','live');
  if(kind==='switch')adapter.setSource('new-source');else await call(adapter,'logout');
  assert.ok(['stale','cancelled'].includes((await updating).status));
  pending.forEach(x=>x.cb(null,x.action==='get_live_categories'?categories('live'):titles('live','99','Late')));
  assert.equal(adapter.snapshot().ready,false);
 }
});

test('76080 synthetic titles support full bounded generation-bound search without requests',async()=>{
 const count=76080, data=Array.from({length:count},(_,i)=>({
  stream_id:String(i+1),name:'Synthetic '+(i%997===0?'Needle ':'Title ')+i,category_id:'live-cat'
 }));
 const transport=provider({get_live_streams:data,get_vod_streams:[],get_series:[]});
 const adapter=Adapter.create({credentials:credentials(),transport,pageSize:50});
 assert.equal((await connect(adapter)).status,'complete');
 const before=transport.calls.length;
 const first=await call(adapter,'search','Needle',{types:['live']});
 assert.equal(first.status,'complete');assert.equal(first.total,77);assert.equal(first.items.length,50);
 const second=await call(adapter,'search','Needle',{types:['live'],offset:50,generation:first.generation});
 assert.equal(second.items.length,27);assert.equal(second.hasMore,false);
 assert.equal(transport.calls.length,before);
 const refreshed=await call(adapter,'refresh','live');
 assert.equal(refreshed.status,'complete');assert.equal(transport.calls.length,before+2);
 assert.equal((await call(adapter,'search','Needle',{generation:first.generation})).status,'stale');
 assert.equal((await call(adapter,'search','Needle',{generation:refreshed.generation})).total,77);
});

test('logical byte cap rejects an oversized replacement without changing the generation',async()=>{
 let update=false;
 const transport=provider(),original=transport.request;
 transport.request=function(action,params,secret,cb){
  if(update&&action==='get_live_streams')return cb(null,titles('live','99','X'.repeat(1000)));
  original.call(transport,action,params,secret,cb);
 };
 const adapter=Adapter.create({credentials:credentials(),transport,maxLogicalBytes:3000});
 assert.equal((await connect(adapter)).status,'complete');
 const before=await call(adapter,'search','Alpha',{});
 update=true;assert.equal((await call(adapter,'refresh','live')).errorCode,'XTREAM_LIMIT_EXCEEDED');
 assert.deepEqual(await call(adapter,'search','Alpha',{}),before);
});

test('in-flight requests remain bounded even after cancelling an unfinished refresh',async()=>{
 let mode=false;const pending=[];
 const transport=provider(),original=transport.request;
 transport.request=function(action,params,secret,cb){
  if(mode){pending.push(cb);return;}
  original.call(transport,action,params,secret,cb);
 };
 const adapter=Adapter.create({credentials:credentials(),transport});
 await connect(adapter);mode=true;
 for(let i=0;i<3;i++){
  const updating=call(adapter,'refresh','live');
  assert.equal(adapter.cancelRefresh(),true);assert.equal((await updating).status,'cancelled');
 }
 assert.equal(pending.length,6);
 assert.equal((await call(adapter,'refresh','live')).errorCode,'XTREAM_BUSY');
 pending.forEach(cb=>cb(null,[]));
 const next=call(adapter,'refresh','live');
 assert.equal(pending.length,8);
 adapter.cancelRefresh();assert.equal((await next).status,'cancelled');
});
