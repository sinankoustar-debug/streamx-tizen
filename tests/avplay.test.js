'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Player=require('../js/player-avplay'),{avplayModel}=require('./helpers/avplay-model');
const {harness,until}=require('./helpers/app-model');
const source=(id='a',type='live')=>({url:'https://streamx-test.invalid/'+id,type});
function clock(){let time=1000,id=0;const jobs=new Map(),history=[];return{now:()=>time,
 setTimeout(fn,delay){jobs.set(++id,{fn,at:time+delay});history.push(fn);return id;},clearTimeout(id){jobs.delete(id);},
 tick(ms){time+=ms;for(const [id,job]of [...jobs])if(job.at<=time&&jobs.delete(id))job.fn();},size:()=>jobs.size,history};}
function lab(t,opts={}){
 const time=clock(),model=avplayModel({}, {manual:true,...opts}),errors=[],changes=[];
 const player=Player.create({...time,api:()=>model.api,onError:e=>errors.push(e),onState:s=>changes.push(s),...opts.controller});
 t.after(()=>{model.options.closeError=false;model.options.closeNoop=false;player.destroy();if(model.busy)model.complete();player.stop();assert.equal(time.size(),0);});
 return{player,model,time,errors,changes};
}
test('AVPlay: idle construction and snapshots do not initialize native resources',t=>{
 const h=lab(t);assert.equal(h.player.snapshot().state,'IDLE');assert.deepEqual(h.model.calls,[]);assert.equal(h.time.size(),0);
});
test('AVPlay: async open uses native IDLE rectangle, plays only after callback, no 4K property',t=>{
 const h=lab(t);h.player.select(source());assert.equal(h.player.snapshot().state,'PREPARING');assert.equal(h.model.calls.includes('play'),false);
 h.time.tick(70);h.model.complete();assert.equal(h.player.snapshot().prepareMs,70);assert.equal(h.model.state,'PLAYING');
 assert.deepEqual(h.model.calls.slice(0,5),['getState','open','setDisplayRect','setListener','prepareAsync']);assert(!h.model.calls.includes('setStreamingProperty'));assert.equal(h.time.size(),1);
});
test('AVPlay: missing SDK fails explicitly, never creates HTML5 fallback',()=>{
 const errors=[],p=Player.create({api:()=>null,onError:e=>errors.push(e)});assert(p.select(source()));assert.equal(p.snapshot().state,'ERROR');assert.equal(errors[0].code,'UNAVAILABLE');p.destroy();
});
test('AVPlay: unsupported source is rejected without disturbing active player',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();const count=h.model.calls.length;
 assert.equal(h.player.select({url:'javascript:synthetic',type:'live'}),false);assert.equal(h.model.calls.length,count);assert.equal(h.model.state,'PLAYING');
});
test('AVPlay: A→B→C while preparing holds one native owner and latest selection only',t=>{
 const h=lab(t),results=[];h.player.select(source('a'),e=>results.push(['a',e]));h.player.select(source('b'),e=>results.push(['b',e]));h.player.select(source('c'),e=>results.push(['c',e]));
 assert.equal(h.model.calls.filter(x=>x==='open').length,1);assert.equal(h.player.snapshot().pending,true);
 h.model.complete();assert.equal(h.model.url,source('c').url);assert.equal(h.model.calls.filter(x=>x==='play').length,0);
 h.model.complete();assert.equal(h.model.calls.filter(x=>x==='open').length,2);assert.equal(h.model.calls.filter(x=>x==='play').length,1);
 assert.deepEqual(results.map(r=>[r[0],r[1]&&r[1].code]),[['a','CANCELLED'],['b','CANCELLED'],['c',null]]);
});
test('AVPlay: stop during prepare cannot play on late success',t=>{
 const h=lab(t);h.player.select(source());h.player.stop();assert.equal(h.model.calls.includes('close'),false);h.model.complete();assert.equal(h.model.state,'NONE');assert.equal(h.model.calls.includes('play'),false);
});
test('AVPlay: timeout blocks physical slot until callback; no imaginary cancel or parallel open',t=>{
 const h=lab(t);h.player.select(source());h.time.tick(20000);assert.equal(h.player.snapshot().state,'BLOCKED');assert.equal(h.model.calls.includes('close'),false);
 h.player.select(source('next'));assert.equal(h.model.calls.filter(x=>x==='open').length,1);h.model.complete();assert.equal(h.model.url,source('next').url);h.model.complete();assert.equal(h.model.state,'PLAYING');
});
test('AVPlay: late old success/error/listener cannot close or update a later session',t=>{
 const h=lab(t);h.player.select(source());const old=h.model.callbacks[0],listener=h.model.listener;h.model.complete();h.player.select(source('next'));h.model.complete();
 const snapshot=h.player.snapshot(),count=h.model.calls.length;old.ok();old.fail('InvalidAccessError');listener.onerror('PLAYER_ERROR_CONNECTION_FAILED');listener.onstreamcompleted();
 assert.deepEqual(h.player.snapshot(),snapshot);assert.equal(h.model.calls.length,count);
});
test('AVPlay: global lease prevents two independent controllers from opening native AVPlay',t=>{
 const h=lab(t),other=avplayModel({}, {manual:true}),p=Player.create({api:()=>other.api});h.player.select(source());p.select(source('other'));assert.equal(p.snapshot().state,'BLOCKED');assert.equal(other.calls.length,0);p.destroy();
});
test('AVPlay: retry shares three-open budget; failures do not spin forever',t=>{
 const h=lab(t);h.player.select(source());for(let attempt=0;attempt<3;attempt++){
  h.model.complete('InvalidAccessError');if(attempt<2){assert.equal(h.player.snapshot().state,'RETRY_WAIT');h.time.tick((attempt+1)*1000);}
 }assert.equal(h.model.calls.filter(x=>x==='open').length,3);assert.equal(h.player.snapshot().state,'ERROR');assert.equal(h.errors.at(-1).code,'NETWORK');assert.equal(h.time.size(),0);
});
test('AVPlay: manual new source cancels retry timer and old callback exactly once',t=>{
 const h=lab(t),answers=[];h.player.select(source(),e=>answers.push(e));h.model.complete('InvalidAccessError');h.player.select(source('new'));h.model.complete();h.time.tick(10000);
 assert.equal(h.model.url,source('new').url);assert.equal(h.model.calls.filter(x=>x==='open').length,2);assert.deepEqual(answers,[{code:'CANCELLED'}]);
});
test('AVPlay: format and unknown failures never retry or expose raw exception text',t=>{
 const h=lab(t);h.player.select(source());h.model.complete('NotSupportedError');assert.equal(h.errors[0].code,'FORMAT');assert.equal(h.time.size(),0);
 h.player.select(source('next'));h.model.complete({name:'synthetic-sensitive-error',message:source().url});assert.equal(h.time.size(),0);assert(!JSON.stringify(h.errors).includes('synthetic-sensitive'));
});
test('AVPlay: live seek is unavailable; VOD seeks are serialized and endpoint bounded',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();assert.equal(h.player.seekBy(15000),false);
 h.player.select(source('film','movies'));h.model.complete();h.model.time(10000);assert(h.player.seekBy(999999));assert.equal(h.model.callbacks.at(-1).target,59000);
 const before=h.model.calls.length;h.player.getInfo();h.player.snapshot();h.player.pause();assert.equal(h.model.calls.length,before);
 h.model.complete();assert.equal(h.model.state,'PAUSED');h.player.seekBy(-999999);assert.equal(h.model.callbacks.at(-1).target,1000);h.model.complete();assert.equal(h.model.state,'PAUSED');
});
test('AVPlay: rapid VOD seeks keep only latest accumulated target, not a request queue',t=>{
 const h=lab(t);h.player.select(source('film','movies'));h.model.complete();h.model.time(10000);h.player.seekBy(5000);for(let i=0;i<5;i++)h.player.seekBy(1000);
 assert.equal(h.model.calls.filter(x=>x==='seekTo').length,1);h.model.complete();assert.equal(h.model.callbacks.at(-1).target,20000);h.model.complete();assert.equal(h.model.calls.filter(x=>x==='seekTo').length,2);
});
test('AVPlay: seek timeout and stop forbid all native calls until completion',t=>{
 const h=lab(t);h.player.select(source('film','movies'));h.model.complete();h.player.seekBy(1000);h.time.tick(8000);assert.equal(h.player.snapshot().state,'BLOCKED');const count=h.model.calls.length;
 h.player.getInfo();h.player.play();h.player.pause();h.player.stop();assert.equal(h.model.calls.length,count);h.model.complete();assert.equal(h.model.state,'NONE');
});
test('AVPlay: close exception and unconfirmed NONE retain ownership',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();h.model.options.closeError=true;h.player.stop();assert.equal(h.player.snapshot().state,'BLOCKED');
 h.player.select(source('new'));assert.equal(h.model.calls.filter(x=>x==='open').length,1);h.model.options.closeError=false;h.player.stop();assert.equal(h.model.state,'NONE');
 h.player.select(source());h.model.complete();h.model.options.closeNoop=true;h.player.stop();assert.equal(h.player.snapshot().state,'BLOCKED');
});
test('AVPlay: pause prevents stall recovery; resumed progress resets watchdog',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();h.time.tick(29000);h.model.time(1000);h.time.tick(29000);assert.equal(h.model.state,'PLAYING');
 h.player.pause();h.time.tick(120000);assert.equal(h.time.size(),0);h.player.play();h.time.tick(30000);assert.equal(h.player.snapshot().state,'RETRY_WAIT');
});
test('AVPlay: paused network error does not reconnect without user intent',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();h.player.pause();h.model.error('PLAYER_ERROR_CONNECTION_FAILED');assert.equal(h.player.snapshot().state,'ERROR');assert.equal(h.time.size(),0);
});
test('AVPlay: natural completion never loops or changes to a different engine',t=>{
 const h=lab(t);h.player.select(source('film','movies'));h.model.complete();h.model.ended();assert.equal(h.player.snapshot().state,'ENDED');assert.equal(h.time.size(),0);assert.equal(h.model.calls.filter(x=>x==='open').length,1);
});
test('AVPlay: suspend drains pending work; explicit resume preserves manual pause',t=>{
 const h=lab(t);h.player.select(source('film','movies'));h.model.complete();h.player.pause();h.player.seekBy(1000);h.player.suspend();assert.equal(h.model.busy,true);
 h.player.resume();h.model.complete();h.model.complete();assert.equal(h.model.state,'PAUSED');assert.equal(h.player.snapshot().paused,true);
});
test('AVPlay: repeated background signals preserve candidate; explicit Stop forgets it',t=>{
 const h=lab(t);h.player.select(source());h.model.complete();h.player.suspend();h.player.suspend();assert.equal(h.player.resume(),true);h.model.complete();
 h.player.suspend();h.player.stop();assert.equal(h.player.resume(),false);assert.equal(h.model.state,'NONE');
});
test('AVPlay: destroyed owner ignores late success and never starts another source',t=>{
 const h=lab(t);h.player.select(source());h.player.destroy();assert.equal(h.player.select(source('later')),false);h.model.complete();assert.equal(h.model.state,'NONE');assert(!h.model.calls.includes('play'));
});
test('AVPlay: stale cleared watchdog cannot terminate a later operation',t=>{
 const h=lab(t);h.player.select(source('film','movies'));h.model.complete();h.player.seekBy(1000);h.time.history[0]();h.time.history[1]();assert.equal(h.player.snapshot().state,'SEEKING');h.model.complete();
});
test('AVPlay: observer exceptions do not break native cleanup; reentrant stop prevents open',t=>{
 const h=lab(t,{controller:{onState(){throw Error('synthetic');},onError(){throw Error('synthetic');}}});h.player.select(source());h.model.complete();h.player.stop();assert.equal(h.model.state,'NONE');
 const m=avplayModel({}, {manual:true});let p;p=Player.create({api:()=>m.api,onState(s){if(s.state==='PREPARING')p.stop();}});p.select(source());assert(!m.calls.includes('open'));p.destroy();
});
test('AVPlay: diagnostics are bounded, sanitized, optional and never prove a video frame',t=>{
 const h=lab(t,{tracks:[{type:'VIDEO',extra_info:JSON.stringify({Width:'3840',Height:'2160',fourCC:'HEVC',url:source().url})}]});
 for(let i=0;i<50;i++){h.player.select(source());h.model.complete();h.model.time(1000);h.player.stop();}
 h.player.select(source());h.model.complete();const s=h.player.getInfo();assert.equal(s.width,3840);assert.equal(s.videoCodec,'HEVC');assert(s.events.length<=128);assert(!JSON.stringify(s).includes('https://'));assert.equal(s.engine,'AVPLAY');assert(!('videoConfirmed'in s));
});
test('AVPlay: production wiring has one native surface, system API and no HTML5 path',()=>{
 const html=fs.readFileSync('index.html','utf8'),app=fs.readFileSync('app.js','utf8'),ui=fs.readFileSync('js/playback-ui.js','utf8'),native=fs.readFileSync('js/player-avplay.js','utf8');
 assert(!/<video\b/.test(html));assert.equal((html.match(/application\/avplayer/g)||[]).length,1);assert(html.includes('$WEBAPIS/webapis/webapis.js'));
 assert(!/video\.(?:play|pause|load|src|currentTime|duration|seekable)/.test(app+ui));assert(!/setStreamingProperty\(/.test(native));
 assert(fs.readFileSync('config.xml','utf8').includes('version="1.4.3"'));
});
async function integration(t,options={}){
 const h=harness(options);t.after(()=>h.close());await h.settle();h.start('https://streamx-test.invalid/list');await h.settle();h.advance(1300);h.el('close-settings').click();return h;
}
test('AVPlay integration: actual Remote OK and rapid pending changes issue one prepare at a time',async t=>{
 const h=await integration(t,{avplay:{manual:true}});h.items()[0].focus();h.key(13);h.up();assert.equal(h.native.busy,true);const entry=h.items()[1].streamxRecord;
 h.context.__testAPI.playback.start(entry,{type:entry.type,groupId:entry.groupId,catalogId:entry.catalogId});assert.equal(h.native.calls.filter(x=>x==='open').length,1);h.native.complete();h.native.complete();assert.equal(h.native.url,entry.url);assert.equal(h.native.calls.filter(x=>x==='play').length,1);
});
test('AVPlay integration: no API fails visibly without affecting stored catalog',async t=>{
 const h=await integration(t,{noAVPlay:true});const catalog=h.state.catalog;h.items()[0].click();assert.equal(h.context.__testAPI.player.snapshot().code,'UNAVAILABLE');assert.equal(h.state.catalog,catalog);assert.equal(h.native.calls.length,0);assert.equal(h.document.activeElement.id,'dismiss-error');
});
test('AVPlay integration: Settings and sync leave actual native call counters unchanged',async t=>{
 const h=await integration(t);h.items()[0].click();const calls=h.native.calls.slice(),source=h.native.url;h.el('settings-btn').click();const focus=h.document.activeElement;h.start('https://streamx-test.invalid/replacement');await h.settle();
 assert.deepEqual(h.native.calls,calls);assert.equal(h.native.url,source);assert.equal(h.document.activeElement,focus);
});
test('AVPlay integration: late native errors preserve Settings focus and redact sensitive text',async t=>{
 const h=await integration(t);h.items()[0].click();h.el('settings-btn').click();h.native.error('synthetic-sensitive-error');assert.equal(h.document.activeElement.id,'playlist-url-focus');assert(h.el('playback-error').classList.contains('hidden'));assert(!h.el('toast').textContent.includes('synthetic-sensitive'));assert.equal(h.native.state,'NONE');
});
test('AVPlay integration: app background stop has no automatic return download or media restart',async t=>{
 const h=await integration(t);h.items()[0].click();h.document.hidden=true;for(const l of h.document.listeners)if(l.type==='visibilitychange')l.fn();assert.equal(h.native.state,'NONE');
 const calls=h.native.calls.slice(),requests=h.requests.length;h.document.hidden=false;for(const l of h.document.listeners)if(l.type==='visibilitychange')l.fn();assert.deepEqual(h.native.calls,calls);assert.equal(h.requests.length,requests);
});

test('1.4.3 live unknown prepare retries once, a new selection cancels retry',t=>{
 const h=lab(t);
 h.player.select(source());h.model.complete('UnknownError');
 assert.equal(h.player.snapshot().state,'RETRY_WAIT');
 h.time.tick(1000);h.model.complete('UnknownError');
 assert.equal(h.errors.length,1);assert.equal(h.time.size(),0);
 h.player.select(source());h.model.complete('UnknownError');
 h.player.select(source('b'));h.model.complete();h.time.tick(3000);
 assert.equal(h.player.snapshot().state,'PLAYING');assert.equal(h.model.url,source('b').url);
});
