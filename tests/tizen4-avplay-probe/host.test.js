'use strict';
// Host models only: no stream request, decoder, native plane or TV evidence.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('./core');
const Engines = require('./engines');
const Remote = require('./remote');
const source = {url: 'https://media.example.invalid/fictional.mp4', kind: 'vod'};

function clock() {
    let ms = 1000, serial = 0;
    const jobs = new Map();
    return {now: () => ms, setTimeout(fn, delay) {jobs.set(++serial, {fn, at: ms + delay}); return serial;},
        clearTimeout(id) {jobs.delete(id);}, size: () => jobs.size,
        tick(n) {ms += n; for (const [id, job] of [...jobs]) {if (job.at <= ms && jobs.delete(id)) job.fn();}}};
}
function native() {
    let state = 'NONE', pending = null, listeners, time = 10000;
    const calls = [], callbacks = [], properties = [];
    const api = {failClose: false, failOpen: false, failPlay: false, failPause: false, failInfo: false,
        check(name) {assert.equal(pending, null, 'native API during unresolved operation: ' + name); calls.push(name);},
        getState() {this.check('getState'); return state;},
        open(url) {this.check('open'); assert.equal(state, 'NONE'); assert.equal(url, source.url); if (this.failOpen) throw Error('private-detail'); state = 'IDLE';},
        setDisplayRect(...rect) {this.check('rect'); assert.equal(state, 'IDLE'); assert.deepEqual(rect, [0, 0, 1920, 1080]);},
        setStreamingProperty(key, value) {this.check('property'); assert.equal(state, 'IDLE'); assert.equal(key, 'SET_MODE_4K'); assert.ok(['TRUE','FALSE'].includes(value)); properties.push(value);},
        setListener(value) {this.check('listener'); listeners = value;},
        prepareAsync(ok, fail) {this.check('prepare'); assert.equal(state, 'IDLE'); pending = 'prepare'; callbacks.push({ok, fail});},
        play() {this.check('play'); assert.ok(['READY','PAUSED','PLAYING'].includes(state)); if (this.failPlay) throw Error('secret'); state = 'PLAYING';},
        pause() {this.check('pause'); assert.ok(['PLAYING','PAUSED'].includes(state)); if (this.failPause) throw Error('secret'); state = 'PAUSED';},
        seekTo(ms, ok, fail) {this.check('seek'); assert.ok(['PLAYING','PAUSED'].includes(state)); pending = 'seek'; callbacks.push({ok, fail, ms});},
        close() {this.check('close'); if (this.failClose) throw Error('secret'); state = 'NONE';},
        getDuration() {this.check('duration'); if (this.failInfo) throw Error('secret'); return 60000;},
        getCurrentTime() {this.check('time'); return time;},
        getTotalTrackInfo() {this.check('tracks'); return [{type:'VIDEO',index:0,extra_info:'{"fourCC":"H264","Width":"1920","Height":"1080"}'}];},
        getCurrentStreamInfo() {this.check('currentTracks'); return [];}
    };
    return {api, calls, callbacks, properties, get listener() {return listeners;}, get state() {return state;},
        resolve(error) {const cb = callbacks[callbacks.length - 1]; const kind = pending; assert.ok(kind); pending = null;
            if (kind === 'prepare' && !error) state = 'READY';
            if (kind === 'seek' && !error) time = cb.ms;
            if (error) cb.fail(error); else cb.ok();}};
}
function video() {
    const handlers = {}, calls = [];
    let src = null, position = 10;
    const v = {duration:60, paused:true, readyState:0, videoWidth:1920, videoHeight:1080, seekable:{length:1},
        audioTracks: {length:1}, playResult: undefined, failClose: false,
        addEventListener(name, fn) {(handlers[name] || (handlers[name] = [])).push(fn);},
        removeEventListener(name, fn) {handlers[name] = handlers[name].filter(x => x !== fn);},
        emit(name) {if(name==='loadedmetadata') this.readyState=1; (handlers[name] || []).slice().forEach(fn => fn());},
        load() {calls.push('load'); if(!src) {this.paused=true; this.readyState=0;}},
        play() {calls.push('play'); this.paused=false; return this.playResult;},
        pause() {calls.push('pause'); if (this.failClose) throw Error('secret'); this.paused=true;},
        removeAttribute(name) {assert.equal(name,'src'); src=null;},
        getAttribute() {return src;},
        listenerCount() {return Object.values(handlers).reduce((n,a) => n+a.length,0);}, calls,
        get src() {return src;}, set src(value) {src=value; calls.push('src');},
        get currentTime() {return position;}, set currentTime(value) {position=value;}
    };
    return v;
}
function harness() {
    const time = clock(), av = native(), videos = [], factories = [];
    const c = Core.create({...time, factory(engine) {factories.push(engine);
        if (engine === 'AVPLAY') return Engines.avplay(av.api);
        const v=video(); videos.push(v); return Engines.html5(v);}});
    return {c, time, av, videos, factories, start(engine='AVPLAY', s=source, mode=false) {return c.start(engine,s,0,mode);}};
}

test('default is idle, no automatic source loading or engine construction', () => {
    const h=harness(); assert.equal(h.c.snapshot().state,'IDLE'); assert.deepEqual(h.factories,[]); assert.equal(h.time.size(),0);
});
test('native load configures IDLE rectangle, prepares asynchronously, then plays once', () => {
    const h=harness(); h.start(); assert.equal(h.c.snapshot().state,'PREPARING'); assert.equal(h.av.calls.includes('play'),false);
    assert.deepEqual(h.av.calls.slice(0,6),['getState','open','rect','listener','prepare']);
    h.time.tick(70); h.av.resolve(); assert.equal(h.c.snapshot().state,'PLAYING');
    assert.equal(h.c.snapshot().prepareMs,70); assert.equal(h.c.snapshot().firstPlayingMs,null);
    assert.equal(h.av.calls.filter(x=>x==='play').length,1); assert.equal(h.time.size(),1);
});
test('same source is passed unchanged to HTML5 and AVPlay, strictly sequential', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; assert.equal(v.src,source.url); v.emit('loadedmetadata');
    h.start(); assert.equal(v.src,null); assert.equal(v.listenerCount(),0); assert.equal(h.c.snapshot().state,'PREPARING');
    h.av.resolve(); h.start('HTML5'); assert.equal(h.av.state,'NONE'); assert.equal(h.videos.length,2);
});
test('switch during native prepare is rejected without constructing second engine', () => {
    const h=harness(); h.start(); assert.equal(h.start('HTML5'),false); assert.deepEqual(h.factories,['AVPLAY']);
    h.c.stop(); assert.equal(h.c.snapshot().state,'RETIRING'); assert.equal(h.start('HTML5'),false);
    h.av.resolve(); assert.equal(h.av.calls.includes('play'),false); assert.equal(h.av.state,'NONE'); assert.equal(h.c.snapshot().state,'IDLE');
});
test('prepare timeout holds physical ownership; late completion drains without play', () => {
    const h=harness(); h.start(); h.time.tick(20000);
    assert.equal(h.c.snapshot().state,'BLOCKED'); assert.equal(h.c.snapshot().error,'PREPARE_TIMEOUT');
    assert.equal(h.start('HTML5'),false); assert.equal(h.av.calls.includes('close'),false);
    h.av.resolve(); assert.equal(h.c.snapshot().state,'ERROR'); assert.equal(h.av.state,'NONE'); assert.equal(h.av.calls.includes('play'),false);
    assert.equal(h.start('HTML5'),true);
});
test('error event while preparing cannot free native ownership before callback', () => {
    const h=harness(); h.start(); h.av.listener.onerror('PLAYER_ERROR_CONNECTION_FAILED');
    assert.equal(h.c.snapshot().state,'RETIRING'); assert.equal(h.start('HTML5'),false);
    h.av.resolve('UnknownError'); assert.equal(h.c.snapshot().state,'ERROR'); assert.equal(h.av.state,'NONE');
});
test('prepare failure and synchronous open failure release, never retry or fallback', () => {
    const h=harness(); h.start(); h.av.resolve('InvalidAccessError'); assert.equal(h.c.snapshot().state,'ERROR');
    assert.deepEqual(h.factories,['AVPLAY']); h.av.api.failOpen=true; h.start();
    assert.equal(h.c.snapshot().state,'ERROR'); assert.equal(h.c.snapshot().error,'PREPARE_FAILED');
});
test('missing native API fails honestly and leaves HTML5 available', () => {
    const time=clock(), c=Core.create({...time,factory(e){return e==='AVPLAY'?Engines.avplay({}):Engines.html5(video());}});
    assert.equal(c.start('AVPLAY',source,0,false),false); assert.equal(c.snapshot().error,'ENGINE_UNAVAILABLE');
    assert.equal(c.start('HTML5',source,0,false),true);
});
test('duplicate old prepare callbacks and listener events cannot alter new owner', () => {
    const h=harness(); h.start(); const old=h.av.callbacks[0], listener=h.av.listener; h.av.resolve(); h.c.stop(); h.start('HTML5');
    old.ok(); old.fail('UnknownError'); listener.onstreamcompleted(); listener.onerror('UnknownError');
    assert.equal(h.c.snapshot().engine,'HTML5'); assert.equal(h.c.snapshot().state,'PREPARING'); assert.equal(h.av.state,'NONE');
});
test('seek serializes native APIs, retains pause and uses millisecond inset bounds', () => {
    const h=harness(); h.start(); h.av.resolve(); h.c.pause(); assert.equal(h.c.seek(-999999),true);
    assert.equal(h.av.callbacks.at(-1).ms,1000); const before=h.av.calls.length;
    for(let i=0;i<5;i++) h.c.snapshot(); assert.equal(h.av.calls.length,before);
    assert.equal(h.c.play(),false); assert.equal(h.c.pause(),false); assert.equal(h.c.seek(3000),false);
    h.av.resolve(); assert.equal(h.c.snapshot().state,'PAUSED'); assert.equal(h.av.state,'PAUSED');
    h.c.play(); h.c.seek(999999); assert.equal(h.av.callbacks.at(-1).ms,59000); h.av.resolve(); assert.equal(h.c.snapshot().state,'PLAYING');
});
test('stop during seek defers close and prevents subsequent resume', () => {
    const h=harness(); h.start(); h.av.resolve(); h.c.seek(15000); h.c.stop();
    assert.equal(h.c.snapshot().state,'RETIRING'); assert.equal(h.av.calls.includes('close'),false);
    h.av.resolve(); assert.equal(h.c.snapshot().state,'IDLE'); assert.equal(h.av.state,'NONE');
    assert.equal(h.av.calls.filter(x=>x==='play').length,1);
});
test('seek timeout never issues another native call until late completion', () => {
    const h=harness(); h.start(); h.av.resolve(); h.c.seek(15000); h.time.tick(8000);
    assert.equal(h.c.snapshot().state,'BLOCKED'); assert.equal(h.c.snapshot().error,'SEEK_TIMEOUT');
    assert.equal(h.start('HTML5'),false); h.av.resolve(); assert.equal(h.av.state,'NONE'); assert.equal(h.c.snapshot().state,'ERROR');
});
test('seek failure is terminal, no hidden reopen', () => {
    const h=harness(); h.start(); h.av.resolve(); h.c.seek(15000); h.av.resolve('NotSupportedError');
    assert.equal(h.c.snapshot().error,'SEEK_FAILED'); assert.equal(h.av.state,'NONE'); assert.equal(h.factories.length,1);
});
test('live, nonseekable HTML, unknown and short durations do not seek', () => {
    for(const duration of [Infinity,NaN,0,1.5]) {
        const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.duration=duration; v.emit('loadedmetadata'); assert.equal(h.c.seek(15000),false);
    }
    const h=harness(); h.start('HTML5',{...source,kind:'live'}); h.videos[0].emit('loadedmetadata'); assert.equal(h.c.seek(15000),false);
    h.c.stop(); h.start('HTML5'); h.videos[1].seekable.length=0; h.videos[1].emit('loadedmetadata'); assert.equal(h.c.seek(15000),false);
});
test('HTML seek converts units and resumes only when it was previously playing', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.emit('loadedmetadata'); h.c.pause();
    h.c.seek(15000); assert.equal(v.currentTime,25); v.emit('seeked'); assert.equal(h.c.snapshot().state,'PAUSED');
    assert.equal(v.calls.filter(x=>x==='play').length,1); h.c.play(); assert.equal(h.c.snapshot().state,'PLAYING');
});
test('HTML prepare timeout removes source/listeners and permits next engine', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; h.time.tick(20000);
    assert.equal(v.src,null); assert.equal(v.listenerCount(),0); assert.equal(h.c.snapshot().state,'ERROR');
    assert.equal(h.start(),true);
});
test('HTML seek timeout releases media without assuming native seek cancellation', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.emit('loadedmetadata'); h.c.seek(15000); h.time.tick(8000);
    assert.equal(h.c.snapshot().error,'SEEK_TIMEOUT'); assert.equal(v.src,null); assert.equal(v.listenerCount(),0);
});
test('HTML media errors and rejected play promise produce safe fixed codes', async () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.playResult=Promise.reject(Error('synthetic-secret')); v.emit('loadedmetadata');
    await Promise.resolve(); assert.equal(h.c.snapshot().error,'PLAY_FAILED'); assert.equal(v.src,null);
    h.start('HTML5'); const v2=h.videos[1]; v2.error={code:3,message:'synthetic-secret'}; v2.emit('error');
    assert.equal(h.c.snapshot().error,'PREPARE_FAILED'); assert.equal(JSON.stringify(h.c.snapshot()).includes('synthetic-secret'),false);
});
test('late HTML play rejection after switch cannot close new native session', async () => {
    let reject; const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.playResult=new Promise((_,no)=>{reject=no;}); v.emit('loadedmetadata');
    h.start(); reject(Error('old')); await Promise.resolve(); assert.equal(h.c.snapshot().engine,'AVPLAY'); assert.equal(h.c.snapshot().state,'PREPARING');
});
test('resource release exceptions block switching and a retry must actually clean up', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.emit('loadedmetadata'); v.failClose=true; h.c.stop();
    assert.equal(h.c.snapshot().state,'BLOCKED'); assert.equal(h.start(),false); assert.notEqual(v.src,null);
    v.failClose=false; assert.equal(h.c.stop(),true); assert.equal(v.src,null); assert.equal(h.start(),true);
});
test('native close failure retains ownership and cannot be masked by timeout', () => {
    const h=harness(); h.start(); h.av.resolve(); h.av.api.failClose=true; h.c.stop(); assert.equal(h.c.snapshot().state,'BLOCKED');
    assert.equal(h.start('HTML5'),false); h.time.tick(60000); assert.equal(h.c.snapshot().state,'BLOCKED');
    h.av.api.failClose=false; assert.equal(h.c.stop(),true); assert.equal(h.av.state,'NONE');
});
test('destroy prevents future starts, drains outstanding prepare, ignores repeated completion', () => {
    const h=harness(); h.start(); h.c.destroy(); assert.equal(h.start('HTML5'),false); h.av.resolve();
    assert.equal(h.av.state,'NONE'); assert.equal(h.av.calls.includes('play'),false); h.av.callbacks[0].ok(); assert.equal(h.time.size(),0);
});
test('ended means ended, error means error; neither automatically repeats', () => {
    const h=harness(); h.start(); h.av.resolve(); h.av.listener.onstreamcompleted(); assert.equal(h.c.snapshot().state,'ENDED');
    h.start(); h.av.resolve(); h.av.listener.onerror('PLAYER_ERROR_CONNECTION_FAILED'); assert.equal(h.c.snapshot().state,'ERROR');
    assert.equal(h.factories.length,2);
});
test('audio/progress/buffering alone never confirms video; manual outcome belongs to one run', () => {
    const h=harness(); h.start(); h.av.resolve(); h.time.tick(250); h.av.listener.oncurrentplaytime(2000); h.av.listener.onbufferingcomplete();
    assert.equal(h.c.snapshot().image,'UNKNOWN'); assert.equal(h.c.snapshot().firstProgressMs,250);
    h.c.confirmImage('AUDIO_ONLY'); assert.equal(h.c.snapshot().image,'AUDIO_ONLY'); h.c.stop(); h.start(); assert.equal(h.c.snapshot().image,'UNKNOWN');
});
test('SET_MODE_4K remains opt-in, AVPlay-only, eligibility checked, configured before prepare', () => {
    const h=harness(); assert.equal(h.start('AVPLAY',source,true),false); assert.equal(h.factories.length,0);
    const eligible={...source,adaptiveMissingResolution:true}; assert.equal(h.start('HTML5',eligible,true),false);
    h.start('AVPLAY',eligible,true); assert.ok(h.av.calls.indexOf('property')<h.av.calls.indexOf('prepare')); h.av.resolve(); h.c.stop();
    h.start(); assert.deepEqual(h.av.properties,['TRUE','FALSE']);
});
test('track diagnostics accept only finite dimensions, known codecs and indexes, never raw metadata', () => {
    const raw=[{type:'AUDIO',index:1,extra_info:'{"fourCC":"AACL","language":"synthetic-secret","url":"hidden"}'},
        {type:'VIDEO',index:0,extra_info:'{"fourCC":"synthetic-secret","Width":"1920","Height":"1080"}'},
        {type:'VIDEO',index:-1,extra_info:'{}'}, {type:'AUDIO',index:2,extra_info:'bad json'}];
    const data=Engines.tracks(raw); assert.equal(data.length,3); assert.equal(data[0].codec,'AACL'); assert.equal(data[1].codec,'UNKNOWN');
    assert.equal(JSON.stringify(data).includes('synthetic-secret'),false); assert.equal(Engines.tracks(null),null);
    assert.equal(Engines.tracks(Array(100).fill(raw[0])).length,32);
});
test('unknown errors, nonfinite native metadata and missing track methods remain unknown', () => {
    const h=harness(); h.av.api.getTotalTrackInfo=undefined; h.av.api.getCurrentStreamInfo=undefined; h.av.api.getDuration=()=>Infinity;
    h.start(); h.av.resolve(); const s=h.c.snapshot(); assert.equal(s.durationMs,null); assert.equal(s.metadata.tracks,null);
    assert.equal(Core.safeError({message:'secret',name:'secret'}),'UNKNOWN_ENGINE_ERROR'); assert.equal(Core.safeError('InvalidStateError'),'InvalidStateError');
});
test('event log and timers remain bounded over repeated attempts and buffering storms', () => {
    const h=harness(); for(let i=0;i<40;i++){h.start(); h.av.resolve(); for(let j=0;j<20;j++) h.av.listener.onbufferingstart(); h.c.stop();}
    assert.equal(h.c.snapshot().events.length,200); assert.equal(h.time.size(),0); assert.equal(h.av.state,'NONE');
    assert.equal(JSON.stringify(h.c.snapshot()).includes(source.url),false);
});
test('invalid sources/schemes/types never reach either engine or diagnostics', () => {
    const h=harness(); for(const url of ['', 'javascript:alert(1)', 'file:///a', 'https://invalid path']) assert.equal(h.start('HTML5',{url,kind:'vod'}),false);
    assert.equal(h.start('HTML5',{...source,kind:'unknown'}),false); assert.deepEqual(h.factories,[]);
});

function dom() {
    const handlers={}, doc={activeElement:null};
    const actions=['sourcePrev','sourceNext','engine','start','play','pause','stop','seekBack','seekForward','mode4k','imageYes','audioOnly','imageNo','tracksNext','logPrev','logNext','overlay'];
    const nodes=actions.map(action=>({disabled:false,offsetWidth:100,parentNode:doc,style:{},textContent:'',
        getAttribute(name){return name==='data-action'?action:null;},setAttribute(){},focus(){doc.activeElement=this;}}));
    const ids={}; ['selection','status','badge','diagnostics','events','idleCover','panel','htmlSurface','avSurface'].forEach(id=>{ids[id]={style:{},textContent:'',firstChild:null,appendChild(){},removeChild(){}};});
    for(const id of ['start','engine','mode4k','overlay']) ids[id]=nodes[actions.indexOf(id)];
    doc.querySelectorAll=()=>nodes.filter(n=>n.getAttribute('data-action')==='overlay'||ids.panel.style.display!=='none');
    doc.getElementById=id=>ids[id];
    doc.addEventListener=(name,fn)=>{(handlers[name]||(handlers[name]=[])).push(fn);};
    doc.removeEventListener=(name,fn)=>{handlers[name]=handlers[name].filter(x=>x!==fn);};
    doc.createElement=()=>video();
    doc.fire=(type,props={})=>{const e={keyCode:0,repeat:false,detail:0,target:doc.activeElement,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props}; (handlers[type]||[]).slice().forEach(fn=>fn(e));};
    doc.activeElement=ids.start;
    return {doc,nodes,ids,handlers};
}
test('actual remote handlers route one OK once, including repeats and click after focus change', () => {
    const d=dom(), time=clock(), seen=[]; Remote.create(d.doc,a=>{seen.push(a); d.ids.engine.focus();},()=>{},time.now);
    d.doc.fire('keydown',{keyCode:13}); d.doc.fire('keydown',{keyCode:13,repeat:true}); d.doc.fire('click'); d.doc.fire('click',{detail:1});
    assert.deepEqual(seen,['start']); d.doc.fire('keyup',{keyCode:13}); d.doc.fire('click'); assert.equal(seen.length,1);
    d.doc.fire('keydown',{keyCode:13}); assert.deepEqual(seen,['start','engine']);
});
test('missing keyup recovers after quiet interval; held nonrepeat events keep sliding guard', () => {
    const d=dom(), time=clock(), seen=[]; Remote.create(d.doc,a=>seen.push(a),()=>{},time.now);
    d.doc.fire('keydown',{keyCode:13}); for(let i=0;i<20;i++){time.tick(100); d.doc.fire('keydown',{keyCode:13});}
    assert.equal(seen.length,1); time.tick(901); d.doc.fire('keydown',{keyCode:13}); assert.equal(seen.length,2);
});
test('arrow repeats navigate, pointer clicks work, disabled controls and teardown are respected', () => {
    const d=dom(), time=clock(), seen=[]; let backs=0; const remote=Remote.create(d.doc,a=>seen.push(a),()=>backs++,time.now);
    d.doc.fire('keydown',{keyCode:40}); d.doc.fire('keydown',{keyCode:40,repeat:true}); assert.equal(d.doc.activeElement,d.nodes[5]);
    d.doc.fire('keydown',{keyCode:13}); d.doc.fire('mousedown',{target:d.ids.engine}); d.doc.fire('click',{detail:1,target:d.ids.engine}); assert.deepEqual(seen,['pause','engine']);
    d.ids.start.disabled=true; d.doc.fire('click',{detail:1,target:d.ids.start}); assert.equal(seen.length,2);
    d.doc.fire('keydown',{keyCode:10009}); assert.equal(backs,1); remote.destroy(); d.doc.fire('keydown',{keyCode:13}); assert.equal(seen.length,2);
});
test('full UI handler integration: no auto-open, controls, overlay and background stop, no URL in UI', () => {
    const d=dom(), av=native(), listeners={}, intervals=[];
    const window={PLAYER_LAB_SOURCES:[source],PlayerLabCore:Core,PlayerLabEngines:Engines,PlayerLabRemote:Remote,
        webapis:{avplay:av.api},innerWidth:1920,innerHeight:1080,
        setInterval(fn){intervals.push(fn); return 1;},clearInterval(){},addEventListener(name,fn){listeners[name]=fn;}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'lab.js'),'utf8'),{window,document:d.doc,Array});
    assert.equal(av.calls.length,0); d.doc.fire('click',{detail:1,target:d.ids.engine}); d.doc.fire('click',{detail:1,target:d.ids.start});
    av.resolve(); intervals[0](); assert.match(d.ids.status.textContent,/PLAYING/);
    d.doc.fire('click',{detail:1,target:d.ids.overlay}); assert.equal(d.ids.panel.style.display,'none');
    d.doc.fire('keydown',{keyCode:10009}); assert.equal(d.ids.panel.style.display,'block'); assert.equal(av.state,'PLAYING');
    d.doc.hidden=true; d.doc.fire('visibilitychange'); assert.equal(av.state,'NONE');
    assert.equal(Object.values(d.ids).map(x=>x.textContent).join('').includes(source.url),false);
    listeners.unload(); assert.equal(d.handlers.keydown.length,0);
});

test('native play/pause failures and metadata exceptions never leak raw errors', () => {
    const h=harness(); h.av.api.failPlay=true; h.start(); h.av.resolve(); assert.equal(h.c.snapshot().error,'PLAY_FAILED');
    h.av.api.failPlay=false; h.start(); h.av.resolve(); h.av.api.failInfo=true;
    assert.equal(h.c.snapshot().durationMs,null); h.av.api.failPause=true; h.c.pause(); assert.equal(h.c.snapshot().error,'PAUSE_FAILED');
    assert.equal(JSON.stringify(h.c.snapshot()).includes('secret'),false);
});
test('native error callbacks without values cannot be misclassified as success', () => {
    const av=native(), engine=Engines.avplay(av.api); let result='unset';
    engine.load(source.url,{mode4k:false},()=>{},e=>{result=e;}); av.callbacks[0].fail(); assert.equal(result,'UnknownError');
});
test('buffer counters and HTML playing timing are observable without asserting first frame', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; h.time.tick(12); v.emit('loadedmetadata');
    h.time.tick(30); v.emit('waiting'); assert.equal(h.c.snapshot().buffering,true); v.emit('playing');
    assert.equal(h.c.snapshot().firstPlayingMs,42); assert.equal(h.c.snapshot().image,'UNKNOWN');
    v.emit('stalled'); assert.equal(h.c.snapshot().buffering,true);
});
test('run IDs distinguish repeated attempts, old source labels never enter diagnostics', () => {
    const h=harness(); h.start(); const run=h.c.snapshot().run; h.av.resolve(); h.c.stop(); h.start();
    assert.notEqual(h.c.snapshot().run,run); assert.equal(h.c.snapshot().source,'S1');
});
test('progress watchdog reports stall, does not run while paused, no automatic retry', () => {
    const h=harness(); h.start(); h.av.resolve(); h.time.tick(14000); h.av.listener.oncurrentplaytime(4000);
    h.time.tick(14000); assert.equal(h.c.snapshot().state,'PLAYING'); h.c.pause(); h.time.tick(60000);
    assert.equal(h.c.snapshot().state,'PAUSED'); assert.equal(h.time.size(),0); h.c.play(); h.time.tick(15000);
    assert.equal(h.c.snapshot().error,'PROGRESS_TIMEOUT'); assert.equal(h.av.state,'NONE'); assert.equal(h.factories.length,1);
});
test('already queued stale watchdog cannot cancel a later operation in the same session', () => {
    const callbacks=[], av=native(), c=Core.create({factory(){return Engines.avplay(av.api);},
        setTimeout(fn){callbacks.push(fn); return callbacks.length;},clearTimeout(){}});
    c.start('AVPLAY',source,0,false); av.resolve(); c.seek(15000); callbacks[0](); callbacks[1]();
    assert.equal(c.snapshot().state,'SEEKING'); av.resolve(); assert.equal(c.snapshot().state,'PLAYING'); c.stop();
});
test('probe manifest has independent identities and only the Internet privilege', () => {
    const xml=fs.readFileSync(path.join(__dirname,'config.xml'),'utf8');
    assert.match(xml,/package="Sx2bP00001"/); assert.match(xml,/id="Sx2bP00001\.PlaybackProbe"/);
    assert.match(xml,/required_version="4\.0"/); assert.match(xml,/id="http:\/\/streamx\.local\/playback-probe"/);
    assert.equal((xml.match(/<tizen:privilege /g)||[]).length,1); assert.doesNotMatch(xml,/unlimitedstorage|StrmX2026A|streamx-catalog/);
});
test('private config grammar accepts data only, rejects executable code and unexpected properties', () => {
    const {parseConfig}=require('./scripts/validate');
    assert.equal(parseConfig('window.PLAYER_LAB_SOURCES = [];'),true);
    assert.equal(parseConfig('window.PLAYER_LAB_SOURCES = [{url:"https://media.example.invalid/fictional.mp4",kind:"vod",adaptiveMissingResolution:true}];'),true);
    for(const text of ['window.PLAYER_LAB_SOURCES = readPrivate();','window.PLAYER_LAB_SOURCES = [{get url(){return "hidden";}}];',
        'window.PLAYER_LAB_SOURCES = []; alert(1);','window.PLAYER_LAB_SOURCES = [{url:"javascript:alert(1)",kind:"vod"}];',
        'window.PLAYER_LAB_SOURCES = [{url:"https://media.example.invalid/a",kind:"vod",url:"https://media.example.invalid/b"}];',
        'window.PLAYER_LAB_SOURCES = [{url:"https://media.example.invalid/a",kind:"vod",title:"private"}];']) {
        assert.throws(()=>parseConfig(text),/CONFIG_/);
    }
});
test('preparation allow-list copies exactly eight sources to external temp, without building', () => {
    const {prepare,inside}=require('./scripts/prepare'), {files}=require('./scripts/validate');
    const originals={copyFileSync:fs.copyFileSync,mkdtempSync:fs.mkdtempSync}, copies=[];
    try {
        fs.mkdtempSync=prefix=>{assert.equal(inside(path.resolve(__dirname,'../..'),prefix),false); return prefix+'synthetic';};
        fs.copyFileSync=(from,to)=>copies.push({from,to});
        const dest=prepare(); assert.equal(copies.length,8);
        assert.deepEqual(copies.map(x=>path.basename(x.to)),files); assert.ok(copies.every(x=>path.dirname(x.to)===dest));
        assert.ok(copies.every(x=>!x.to.endsWith('.wgt')));
    } finally {Object.assign(fs,originals);}
});
test('preparation rejects in-repository and production config before reading or copying', () => {
    const {prepare}=require('./scripts/prepare'), os=require('node:os');
    const originals={realpathSync:fs.realpathSync,readFileSync:fs.readFileSync,copyFileSync:fs.copyFileSync};
    let reads=0,copies=0;
    try {
        fs.realpathSync=file=>file;
        fs.readFileSync=()=>{reads++; throw Error('unexpected');}; fs.copyFileSync=()=>copies++;
        assert.throws(()=>prepare(path.join(__dirname,'sources.private.js')),/USE_SEPARATE_EXTERNAL_LAB_CONFIG/);
        assert.throws(()=>prepare(path.join(os.tmpdir(),'playlist-config.js')),/USE_SEPARATE_EXTERNAL_LAB_CONFIG/);
        assert.equal(reads,0); assert.equal(copies,0);
    } finally {Object.assign(fs,originals);}
});
test('native close returning without NONE cannot activate the other engine', () => {
    const h=harness(); h.start(); h.av.resolve(); h.av.api.close=function(){this.check('close');};
    h.c.stop(); assert.equal(h.c.snapshot().state,'BLOCKED'); assert.equal(h.start('HTML5'),false);
    assert.deepEqual(h.factories,['AVPLAY']);
});
test('HTML removing src alone is insufficient release proof if HAVE_NOTHING is not reached', () => {
    const h=harness(); h.start('HTML5'); const v=h.videos[0]; v.emit('loadedmetadata');
    v.load=function(){this.calls.push('load');}; h.c.stop();
    assert.equal(v.src,null); assert.equal(v.readyState,1); assert.equal(h.c.snapshot().state,'BLOCKED');
    assert.equal(h.start(),false); assert.deepEqual(h.factories,['HTML5']);
});
