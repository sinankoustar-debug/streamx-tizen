'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Resolver=require('../js/xtream-play-resolver');
const Session=require('../js/credential-session');
const Source=require('../js/xtream-source-adapter');
const Bridge=require('../js/xtream-page-bridge');
const Playback=require('../js/playback-session');

function fixture(){
 const credentials=Session.create();let error;
 credentials.write({host:'https://synthetic.invalid/base',user:'synthetic user',pass:'fictional value'},true,e=>{error=e;});
 assert.equal(error,null);
 const values={
  '':{user_info:{auth:1}},get_live_categories:[{category_id:'1',category_name:'Live'}],
  get_live_streams:[{stream_id:'12',name:'Live',category_id:'1'}],
  get_vod_categories:[{category_id:'2',category_name:'Movies'}],
  get_vod_streams:[{stream_id:'34',name:'Movie',category_id:'2',container_extension:'mkv'}],
  get_series_categories:[{category_id:'3',category_name:'Series'}],
  get_series:[{series_id:'56',name:'Series',category_id:'3'}],
  get_series_info:{episodes:{'1':[{id:'78',title:'Episode',container_extension:'mp4'}]}}
 };
 const source=Source.create({credentials,sourceId:'synthetic',transport:{request(action,params,secret,cb){cb(null,values[action]);}}});
 source.connect(()=>{});
 const pending=[];
 const lookup={get(ref,cb){pending.push({ref,cb});}};
 const resolver=Resolver.create({source,credentials,lookup});
 const ref=(type,id)=>({sourceId:'synthetic',epoch:source.snapshot().epoch,generation:source.snapshot().generation,
  type,stableId:type==='episode'?'synthetic:episode:56:1:'+id:'synthetic:'+type+':'+id,
  seriesId:type==='episode'?'synthetic:series:56':undefined});
 const reply=(op,id,format,extra)=>op.cb(null,Object.assign({},op.ref,{providerId:id,format},extra));
 return {source,credentials,lookup,resolver,pending,ref,reply};
}
function play(f,ref){return new Promise(resolve=>f.resolver.resolvePlay(ref,(error,result)=>resolve({error,result})));}
function bridgeLoad(bridge,request){return new Promise(resolve=>bridge.load(request,(error,result)=>resolve({error,result})));}

test('bridge live and movie references resolve only on explicit play; episode uses on-demand identity',async()=>{
 const f=fixture(),bridge=Bridge.create(f.source);
 const live=(await bridgeLoad(bridge,{type:'live'})).result;
 const movies=(await bridgeLoad(bridge,{type:'movies'})).result;
 const series=await new Promise(resolve=>f.source.listEpisodes('synthetic:series:56',resolve));
 assert.equal(f.pending.length,0);
 const liveRef=Object.assign(f.ref('live','12'),{stableId:live.rows[0].stableId});
 const livePlay=play(f,liveRef);f.reply(f.pending.shift(),'12');
 const one=await livePlay;
 assert.equal(one.error,null);assert.equal(one.result.type,'live');
 assert.equal(one.result.format,'ts');
 assert.equal(one.result.url,'https://synthetic.invalid/base/live/synthetic%20user/fictional%20value/12.ts');
 const movieRef=Object.assign(f.ref('movies','34'),{stableId:movies.rows[0].stableId});
 const moviePlay=play(f,movieRef);f.reply(f.pending.shift(),'34','mkv');
 const movieResult=await moviePlay;
 assert.equal(movieResult.result.url,'https://synthetic.invalid/base/movie/synthetic%20user/fictional%20value/34.mkv');
 assert.equal(movieResult.result.format,'mkv');
 const episodeRef=Object.assign(f.ref('episode','78'),{stableId:series.items[0].id});
 const episodePlay=play(f,episodeRef);f.reply(f.pending.shift(),'78','mp4');
 assert.equal((await episodePlay).result.url,'https://synthetic.invalid/base/series/synthetic%20user/fictional%20value/78.mp4');
 assert.equal(JSON.stringify(live).includes('fictional%20value'),false);
 assert.equal(JSON.stringify(movies).includes('fictional%20value'),false);
 assert.equal(JSON.stringify(series).includes('fictional%20value'),false);
});

test('missing IDs, mismatched source, type, generation and invalid metadata fail closed',async()=>{
 const f=fixture(),good=f.ref('movies','34');
 for(const ref of [{...good,stableId:''},{...good,sourceId:'other'},{...good,epoch:good.epoch+1},
  {...good,generation:good.generation+1},{...good,type:'series'}]){
  assert.equal((await play(f,ref)).error.code,'XTREAM_PLAY_STALE');
 }
 assert.equal(f.pending.length,0);
 for(const [id,format,code] of [['../34','mp4','XTREAM_PLAY_ID_INVALID'],['35','mp4','XTREAM_PLAY_ID_INVALID'],
  ['34','../mp4','XTREAM_PLAY_FORMAT_INVALID'],['34',undefined,'XTREAM_PLAY_FORMAT_INVALID'],
  ['34','exe','XTREAM_PLAY_FORMAT_INVALID']]){
  const result=play(f,good);f.reply(f.pending.shift(),id,format);
  const answer=await result;assert.equal(answer.error.code,code);assert.equal(answer.result,undefined);
  assert.equal(JSON.stringify(answer).includes('fictional'),false);
 }
});

test('logout, source change, refresh and credential replacement fence delayed callbacks',async()=>{
 for(const change of [
  f=>f.source.logout(()=>{}),
  f=>f.source.setSource('other'),
  f=>f.source.refresh('live',()=>{}),
  f=>f.credentials.write({host:'https://synthetic.invalid',user:'synthetic',pass:'replacement'},true,()=>{})
 ]){
  const f=fixture(),pending=play(f,f.ref('live','12')),op=f.pending.shift();
  change(f);f.reply(op,'12');
  const answer=await pending;assert.equal(answer.error.code,'XTREAM_PLAY_STALE');assert.equal(answer.result,undefined);
 }
});

test('credential logout and rewrite of the same session cannot revive an old play request',async()=>{
 const f=fixture(),pending=play(f,f.ref('live','12')),op=f.pending.shift(),before=f.credentials.revision();
 f.credentials.logout(()=>{});
 f.credentials.write({host:'https://synthetic.invalid/base',user:'synthetic user',pass:'fictional value'},true,()=>{});
 assert(f.credentials.revision()>before);
 f.reply(op,'12');
 assert.equal((await pending).error.code,'XTREAM_PLAY_STALE');
});

test('credentials replaced before play cannot authorize the old source connection',async()=>{
 const f=fixture(),ref=f.ref('live','12');
 f.credentials.write({host:'https://synthetic.invalid',user:'synthetic',pass:'replacement'},true,()=>{});
 const answer=await play(f,ref);
 assert.deepEqual(answer.error,{code:'XTREAM_PLAY_STALE'});
 assert.equal(f.pending.length,0);
});

test('a late credential write confirmation invalidates a source connected during confirmation',async()=>{
 let confirm;
 const credentials=Session.create({gate:{confirm(callback){confirm=callback;}}});
 credentials.write({host:'https://synthetic.invalid',user:'old',pass:'fictional'},true,()=>{});
 confirm(true);
 const transport={request(action,params,secret,callback){callback(null,action===''?{user_info:{auth:1}}:[]);}};
 const source=Source.create({credentials,transport,sourceId:'synthetic'});
 credentials.write({host:'https://synthetic.invalid',user:'new',pass:'fictional'},true,()=>{});
 source.connect(()=>{});
 const scope=source.snapshot(),before=credentials.revision();
 confirm(true);
 assert(credentials.revision()>before);
 const resolver=Resolver.create({source,credentials,lookup:{get(){assert.fail('stale source must not look up');}}});
 const result=await new Promise(resolve=>resolver.resolvePlay({sourceId:'synthetic',type:'live',
  epoch:scope.epoch,generation:scope.generation,stableId:'synthetic:live:12'},(error)=>resolve(error)));
 assert.deepEqual(result,{code:'XTREAM_PLAY_STALE'});
});

test('lookup scope mismatch, episode ID mismatch and duplicate replies never deliver unsafe entries',async()=>{
 const f=fixture(),badScope=play(f,f.ref('live','12'));
 f.reply(f.pending.shift(),'12',undefined,{generation:999});
 assert.deepEqual((await badScope).error,{code:'XTREAM_PLAY_LOOKUP_FAILED'});
 const badEpisode=play(f,f.ref('episode','78'));f.reply(f.pending.shift(),'79','mp4');
 assert.deepEqual((await badEpisode).error,{code:'XTREAM_PLAY_ID_INVALID'});
 let count=0;
 f.resolver.resolvePlay(f.ref('live','12'),()=>{count++;});
 const op=f.pending.shift();f.reply(op,'12');f.reply(op,'12');
 assert.equal(count,1);
});

test('replacement and cancel fence stale and duplicate callbacks without changing active playback',async()=>{
 const f=fixture(),playing={id:'previous',selects:0};
 const first=play(f,f.ref('live','12')),old=f.pending.shift();
 const second=play(f,f.ref('movies','34')),next=f.pending.shift();
 assert.equal((await first).error.code,'XTREAM_PLAY_STALE');
 f.reply(old,'12');f.resolver.cancel();f.reply(next,'34','mp4');
 assert.equal((await second).error.code,'XTREAM_PLAY_STALE');
 assert.deepEqual(playing,{id:'previous',selects:0});
});

test('real session contract stays playing across bridge navigation and refresh until explicit selection',async()=>{
 const f=fixture(),bridge=Bridge.create(f.source);
 let selects=0;
 const native={
  select(entry,cb){selects++;if(cb)cb(null);return true;},snapshot(){return {state:'PLAYING',busy:false,positionMs:0,durationMs:0};},
  getInfo(){return {};},tracks(){return [];},selectTrack(){},subtitlesOff(){},display(){},
  play(){},pause(){},stop(){},seekBy(){},suspend(){},destroy(){}
 };
 const history={save(){},get(){},remove(){},clear(){}};
 const session=Playback.create({player:native,history,setTimeout(){return 1;},clearTimeout(){}});
 session.select({stableId:'existing',type:'live',url:'https://synthetic.invalid/previous'});
 const live=(await bridgeLoad(bridge,{type:'live'})).result;
 await bridgeLoad(bridge,{type:'movies'});
 await new Promise(resolve=>bridge.refresh('live',resolve));
 assert.equal(selects,1);assert.equal(session.entry().stableId,'existing');
 const before=f.pending.length;
 assert.equal(before,0);
 const playResult=play(f,Object.assign(f.ref('live','12'),{stableId:live.rows[0].stableId}));
 f.reply(f.pending.shift(),'12');
 const resolved=await playResult;
 session.select(resolved.result);
 assert.equal(selects,2);assert.equal(session.entry().stableId,live.rows[0].stableId);
 session.destroy();
});

test('invalid session, lookup error, and delayed throwing metadata never leak sensitive text',async()=>{
 const f=fixture(),ref=f.ref('movies','34');
 const p=play(f,ref);f.pending.shift().cb(new Error('fictional value'));
 assert.deepEqual((await p).error,{code:'XTREAM_PLAY_LOOKUP_FAILED'});
 const q=play(f,ref),op=f.pending.shift();
 op.cb(null,Object.defineProperty({},'sourceId',{get(){throw new Error('fictional value');}}));
 assert.deepEqual((await q).error,{code:'XTREAM_PLAY_LOOKUP_FAILED'});
 f.credentials.logout(()=>{});
 const r=play(f,ref);
 assert.deepEqual((await r).error,{code:'XTREAM_PLAY_SESSION_UNAVAILABLE'});
 assert.equal(f.pending.length,0);
});

test('invalid host is rejected without URL in errors',async()=>{
 for(const host of ['https://user@synthetic.invalid','javascript:synthetic','https://synthetic.invalid/?token=x',
  'https://synthetic.invalid:99999']){
  const f=fixture();
  f.credentials.write({host,user:'synthetic',pass:'fictional'},true,()=>{});
  f.source.connect(()=>{});
  const p=play(f,f.ref('live','12'));f.reply(f.pending.shift(),'12');
  const answer=await p;
  assert.deepEqual(answer.error,{code:'XTREAM_PLAY_SESSION_UNAVAILABLE'});
  assert.equal(JSON.stringify(answer).includes('synthetic.invalid'),false);
 }
});

test('missing lookup and overlong encoded playback URL fail without exposing session values',async()=>{
 const f=fixture(),ref=f.ref('live','12');
 const absent=Resolver.create({source:f.source,credentials:f.credentials});
 const missing=await new Promise(resolve=>absent.resolvePlay(ref,(error,result)=>resolve({error,result})));
 assert.deepEqual(missing.error,{code:'XTREAM_PLAY_LOOKUP_UNAVAILABLE'});
 f.credentials.write({host:'https://synthetic.invalid',user:'synthetic',pass:'ä'.repeat(2000)},true,()=>{});
 f.source.connect(()=>{});
 const answer=play(f,f.ref('live','12'));f.reply(f.pending.shift(),'12');
 const result=await answer;
 assert.deepEqual(result.error,{code:'XTREAM_PLAY_SESSION_UNAVAILABLE'});
 assert.equal(result.result,undefined);
});

test('adapter-owned generation data authoritatively resolves title and episode metadata',async()=>{
 const values={
  '':{user_info:{auth:1}},get_live_categories:[{category_id:'1',category_name:'Live'}],
  get_live_streams:[{stream_id:'12',name:'Live',category_id:'1'}],
  get_vod_categories:[{category_id:'2',category_name:'Movies'}],
  get_vod_streams:[{stream_id:'34',name:'Movie',category_id:'2',container_extension:'mkv'}],
  get_series_categories:[{category_id:'3',category_name:'Series'}],
  get_series:[{series_id:'56',name:'Series',category_id:'3'}],
  get_series_info:{episodes:{'1':[{id:'78',title:'Episode',container_extension:'mp4'}]}}
 };
 const credentials=Session.create();credentials.write({host:'https://synthetic.invalid',user:'fixture',pass:'fictional'},true,()=>{});
 const source=Source.create({credentials,sourceId:'synthetic',
  transport:{request(action,params,secret,cb){cb(null,values[action]);}}});
 source.connect(()=>{});
 const resolver=Resolver.create({source,credentials,lookup:{get:source.lookupPlay}});
 const snap=source.snapshot();
 for(const ref of [
  {sourceId:'synthetic',epoch:snap.epoch,generation:snap.generation,type:'live',stableId:'synthetic:live:12'},
  {sourceId:'synthetic',epoch:snap.epoch,generation:snap.generation,type:'movies',stableId:'synthetic:movies:34'}
 ]){
  const answer=await new Promise(resolve=>resolver.resolvePlay(ref,(error,result)=>resolve({error,result})));
  assert.equal(answer.error,null);assert(answer.result.url.endsWith(ref.type==='live'?'/12.ts':'/34.mkv'));
 }
 const episodes=await new Promise(resolve=>source.listEpisodes('synthetic:series:56',resolve));
 const episode=episodes.items[0];
 const answer=await new Promise(resolve=>resolver.resolvePlay({sourceId:'synthetic',epoch:snap.epoch,
  generation:snap.generation,type:'episode',stableId:episode.id,seriesId:episode.seriesId},
  (error,result)=>resolve({error,result})));
 assert.equal(answer.error,null);assert(answer.result.url.endsWith('/78.mp4'));
 assert.deepEqual(await new Promise(resolve=>resolver.resolvePlay({sourceId:'synthetic',epoch:snap.epoch,
  generation:snap.generation,type:'episode',stableId:episode.id,seriesId:'synthetic:series:wrong'},
  error=>resolve(error))),{code:'XTREAM_PLAY_LOOKUP_FAILED'});
});
