'use strict';
// Host IDB model only: no native quota, flash, crash or television evidence.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Capacity = require('./shared/capacity');
const Catalog = require('../../js/catalog');
const {model, keyRange} = require('../helpers/idb-model');
const defaults = {records:2000, size:1400, batch:250, generations:1};
function harness(variant = 'baseline', extra = {}) {
  const idb = model(), events = [], opens = [];
  const open = idb.open;
  idb.open = name => {opens.push(name); return open(name, 1);};
  const core = Capacity.create({variant, indexedDB:idb, keyRange, log:e => events.push(e), ...extra});
  return {core, idb, events, opens, run:(action, options = defaults) =>
    new Promise(resolve => core.run(action, {...options}, resolve))};
}
test('ES5 sources and inline scripts; packaging contains only isolated sources', () => {
  const acorn = require('internal/deps/acorn/acorn/dist/acorn');
  for (const file of ['capacity.js','capacity-ui.js','probe.js']) {
    acorn.parse(fs.readFileSync(path.join(__dirname,'shared',file),'utf8'), {ecmaVersion:5});
  }
  for (const file of ['capacity.html','index.html']) {
    const html = fs.readFileSync(path.join(__dirname,'shared',file),'utf8');
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
      if (!/\bsrc\s*=/i.test(match[1])) acorn.parse(match[2], {ecmaVersion:5});
    }
  }
  const script = fs.readFileSync(path.join(__dirname,'scripts/build-tizen4-idb-probe.sh'),'utf8');
  for (const file of ['capacity.js','capacity-ui.js','capacity.html']) assert.ok(script.includes('shared/' + file));
  assert.ok(!/playlist-config|app\.js|signing.*password/.test(script));
});
test('realistic records satisfy production encoding and size bounds', () => {
  for (const size of [768,1400,4096]) for (const sequence of [0,238,239,49999]) {
    const r = Capacity.record('g1',sequence,size);
    assert.deepEqual(Catalog.validateStored(r,'g1',sequence), {valid:true});
    assert.ok(Buffer.byteLength(JSON.stringify(r)) <= size);
    assert.ok(Buffer.byteLength(JSON.stringify(r)) >= size - 4);
  }
});
test('no open on creation; invalid limits and unknown variant never open', async () => {
  const h = harness();
  assert.equal(h.opens.length,0);
  for (const options of [{...defaults,records:Infinity},{...defaults,size:0},
    {...defaults,batch:251},{...defaults,records:50000,size:4096,generations:2}]) {
    assert.equal((await h.run('append',options)).status,'rejected');
  }
  assert.equal((await harness('production').run('append')).status,'rejected');
  assert.equal(h.opens.length,0);
});
for (const variant of ['baseline','unlimitedstorage']) {
  test(variant + ': append, reopen, explicit abort, reset and fresh reopen', async () => {
    const h = harness(variant);
    const result = await h.run('append');
    assert.equal(result.status,'verified');
    assert.equal(result.committed,2000);
    assert.equal(result.logicalBytes,h.idb.storageBytes(h.core.databaseName));
    assert.equal(h.idb.metrics.maxWriteRecords,250);
    assert.equal((await h.run('verify')).status,'verified');
    assert.equal((await h.run('abort')).status,'verified-abort');
    assert.equal((await h.run('reset')).status,'verified');
    assert.equal((await h.run('verify')).status,'verified');
    for (const store of ['catalogEntries','catalogMeta','appState']) assert.equal(h.idb.inspect(h.core.databaseName,store).length,0);
    assert.ok(h.events.some(e => e.step === 'intentional-abort' && e.event === 'abort'));
    assert.ok(h.events.some(e => e.step === 'reopen'));
    assert.ok(h.opens.every(name => name === h.core.databaseName));
    assert.equal(h.idb.connections(h.core.databaseName),0);
  });
}
test('intentional abort tolerates native AbortError bubbling but still verifies after reopen', async () => {
  const h = harness(), options = {records:100,size:768,batch:50,generations:1};
  assert.equal((await h.run('append',options)).status,'verified');
  const open = h.idb.open;
  h.idb.open = name => {
    const request = open(name);
    let success;
    Object.defineProperty(request,'onsuccess',{get(){return success;},set(fn){
      success = function () {
        const db = request.result, transaction = db.transaction;
        db.transaction = function (...args) {
          const tx = transaction.apply(db,args), store = tx.objectStore, abort = tx.abort;
          let explicit = false;
          tx.objectStore = function (name) {
            const result = store.call(tx,name);
            if (name === 'catalogMeta') {
              const clear = result.clear;
              result.clear = function () { explicit = true; return clear.apply(result,arguments); };
            }
            return result;
          };
          tx.abort = function () {
            if (explicit && tx.onerror) tx.onerror({target:{error:{name:'AbortError'}}});
            return abort.call(tx);
          };
          return tx;
        };
        fn();
      };
    }});
    return request;
  };
  assert.equal((await h.run('abort',options)).status,'verified-abort');
  assert.ok(h.events.some(e=>e.step==='intentional-abort' && e.event==='error' && e.nativeName==='AbortError'));
  assert.equal((await h.run('verify',options)).status,'verified');
});
test('two generations, 50-row batches: cleanup removes g1 and preserves exact g2', async () => {
  const h = harness(), options = {...defaults,batch:50,generations:2,size:768};
  assert.equal((await h.run('append',options)).status,'verified');
  const before = h.idb.inspect(h.core.databaseName,'catalogEntries').filter(r => r.catalogId === 'g2');
  assert.equal((await h.run('cleanup',options)).status,'verified');
  assert.deepEqual(h.idb.inspect(h.core.databaseName,'catalogEntries'),before);
  assert.equal(h.idb.metrics.maxWriteRecords,50);
  assert.equal((await h.run('verify',options)).status,'verified');
});
test('quota append abort stops batches and explicit recovery verifies committed state', async () => {
  const h = harness();
  h.idb.onRequest = r => r.store === 'catalogEntries' && r.method === 'put' && r.value.sequence === 300 ? 'QuotaExceededError' : null;
  const result = await h.run('append');
  assert.equal(result.status,'failed'); assert.equal(result.nativeName,'QuotaExceededError');
  assert.equal(result.committed,250);
  assert.equal(h.idb.inspect(h.core.databaseName,'catalogEntries').length,250);
  assert.ok(h.events.some(e => e.step === 'append' && e.event === 'quota-abort-request'));
  assert.ok(h.events.some(e => e.step === 'append' && e.event === 'abort'));
  assert.equal(h.events.filter(e => e.event === 'batch-committed').length,1);
  h.idb.onRequest = null;
  assert.equal((await h.run('verify')).status,'rejected');
  assert.equal((await h.run('recover')).status,'verified');
  assert.equal((await h.run('verify')).status,'verified');
});
for (const action of ['cleanup','reset']) {
  test(action + ' quota abort retains both generations and does not auto-reset', async () => {
    const h = harness(), options = {...defaults,generations:2};
    await h.run('append',options);
    const before = h.idb.inspect(h.core.databaseName,'catalogEntries');
    h.idb.onRequest = r => r.store === 'catalogEntries' && r.method === (action === 'cleanup' ? 'delete' : 'clear') ? 'QuotaExceededError' : null;
    const result = await h.run(action,options);
    assert.equal(result.status,'failed'); assert.equal(result.nativeName,'QuotaExceededError');
    assert.deepEqual(h.idb.inspect(h.core.databaseName,'catalogEntries'),before);
  });
}
test('corruption fails once, without repair or recursive verification', async () => {
  const h = harness(); await h.run('append');
  h.idb.corrupt(h.core.databaseName,'catalogEntries',['g1',10],r => ({...r,searchName:'wrong'}));
  const result = await h.run('verify');
  assert.equal(result.status,'failed'); assert.equal(result.nativeName,'ValidationError');
  assert.equal(h.idb.inspect(h.core.databaseName,'catalogEntries').length,2000);
});
test('reset requires reopened state store to be empty, not a matching zero-count journal', async () => {
  const h = harness(); await h.run('append');
  h.idb.afterCommit = tx => {
    if (tx.mode === 'readwrite' && !tx.read('appState','capacity')) {
      h.idb.corrupt(h.core.databaseName,'appState','capacity',() => ({key:'capacity',options:defaults,counts:[0,0]}));
    }
  };
  assert.equal((await h.run('reset')).status,'failed');
});
test('read-only verification never initializes a missing database', async () => {
  const h = harness();
  assert.equal((await h.run('verify')).status,'failed');
  assert.equal(h.idb.connections(h.core.databaseName),0);
});
test('open timeout and late upgrade/success are contained and cannot start another run', async () => {
  const jobs = [], events = [], req = {}, writes = [], late = {aborts:0, closed:0};
  const core = Capacity.create({variant:'baseline',keyRange,indexedDB:{open(){return req;}},
    log:e=>events.push(e),setTimeout:(fn,delay)=>{const job={fn,delay};jobs.push(job);return job;},
    clearTimeout:job=>{job.cleared=true;}});
  const pending = new Promise(resolve=>core.run('append',defaults,resolve));
  jobs.find(j=>j.delay===15000).fn();
  assert.equal((await pending).status,'uncertain');
  assert.equal((await new Promise(resolve=>core.run('recover',defaults,resolve))).status,'rejected');
  req.transaction = {abort(){late.aborts++;}};
  req.result = {createObjectStore(){writes.push('created');},close(){late.closed++;}};
  req.onupgradeneeded(); req.onsuccess();
  assert.equal(late.aborts,1); assert.equal(late.closed,1); assert.deepEqual(writes,[]);
  assert.ok(events.some(e=>e.step==='open' && e.event==='uncertain'));
});
test('blocked and delayed upgrade abort safely; late callbacks do not produce success', async () => {
  for (const phase of ['blocked','upgrade']) {
    const jobs = [], req = {}, outcome = [], closed = [];
    const core = Capacity.create({variant:'baseline',keyRange,indexedDB:{open(){return req;}},log(){},
      setTimeout:(fn,delay)=>{const j={fn,delay};jobs.push(j);return j;},clearTimeout:j=>{j.cleared=true;}});
    core.run('append',defaults,r=>outcome.push(r));
    let aborted = 0;
    req.transaction = {abort(){aborted++;},objectStore(){return {createIndex(){}};}};
    req.result = {createObjectStore(){},close(){closed.push(true);}};
    if (phase === 'upgrade') req.onupgradeneeded();
    else req.onblocked();
    if (phase === 'upgrade') jobs.find(j=>j.delay===15000).fn();
    else req.onupgradeneeded();
    assert.equal(aborted,1);
    req.onsuccess();
    assert.equal(outcome.length,1);
    assert.equal(outcome[0].status,phase==='blocked'?'blocked':'uncertain');
    assert.equal(closed.length,1);
  }
});
test('durable ownership rejects other cores and explicit recovery fences a paused predecessor', async () => {
  const idb = model(), open = idb.open, jobs = [];
  idb.open = name=>open(name,1);
  const log = ()=>{}, options = {records:100,size:768,batch:50,generations:1};
  const first = Capacity.create({variant:'baseline',indexedDB:idb,keyRange,log,
    setTimeout(fn,delay){if(delay===0){jobs.push(fn);return fn;} return setTimeout(fn,delay);},
    clearTimeout(id){if(typeof id !== 'function') clearTimeout(id);}});
  const second = Capacity.create({variant:'baseline',indexedDB:idb,keyRange,log});
  const run = (core,action)=>new Promise(resolve=>core.run(action,options,resolve));
  const old = run(first,'append');
  while (!jobs.length) await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await run(second,'append')).status,'rejected');
  assert.equal((await run(second,'recover')).status,'verified');
  jobs.shift()();
  assert.equal((await old).status,'failed');
  assert.equal(idb.inspect(first.databaseName,'catalogEntries').length,50);
  assert.equal((await run(second,'recover')).status,'verified');
  assert.equal((await run(second,'verify')).status,'verified');
});
for (const terminal of ['complete','abort']) {
  test('late ' + terminal + ' after missing terminal event requires explicit reopened recovery', async () => {
    const idb = model(), originalOpen = idb.open, jobs = [], options = {records:100,size:768,batch:50,generations:1};
    let late, failureEnabled = terminal === 'abort';
    idb.onRequest = r => failureEnabled && r.store === 'catalogEntries' && r.method === 'put' &&
      r.value.sequence === 60 ? 'QuotaExceededError' : null;
    idb.open = name => {
      const request = originalOpen(name,1);
      let success;
      Object.defineProperty(request,'onsuccess',{get(){return success;},set(fn){
        success = function () {
          const db = request.result, originalTransaction = db.transaction;
          db.transaction = function (...args) {
            const tx = originalTransaction.apply(db,args);
            for (const name of ['oncomplete','onabort']) {
              let handler;
              Object.defineProperty(tx,name,{get(){return handler;},set(fn){
                handler = function (event) {
                  if (!late && name === 'on' + terminal && tx.mode === 'readwrite' &&
                      ((terminal === 'complete' && tx.read('appState','capacity')?.counts[0] === 50) ||
                       (terminal === 'abort' && tx.error?.name === 'QuotaExceededError'))) {
                    late = ()=>fn(event); return;
                  }
                  fn(event);
                };
              }});
            }
            return tx;
          };
          fn();
        };
      }});
      return request;
    };
    const core = Capacity.create({variant:'baseline',indexedDB:idb,keyRange,log(){},
      setTimeout(fn,delay){if(delay===0){setImmediate(fn);return null;}const job={fn,delay};jobs.push(job);return job;},
      clearTimeout(job){if(job)job.cleared=true;}});
    const run = (instance,action)=>new Promise(resolve=>instance.run(action,options,resolve));
    const pending = run(core,'append');
    while (!late) await new Promise(resolve=>setImmediate(resolve));
    jobs.filter(j=>j.delay===15000&&!j.cleared).at(-1).fn();
    jobs.filter(j=>j.delay===5000&&!j.cleared).at(-1).fn();
    const result = await pending;
    assert.equal(result.status,'uncertain'); assert.equal(result.fenced,true);
    assert.equal((await run(core,'append')).status,'rejected');
    assert.equal(idb.inspect(core.databaseName,'catalogEntries').length,50);
    failureEnabled = false;
    const fresh = Capacity.create({variant:'baseline',indexedDB:idb,keyRange,log(){}});
    assert.equal((await run(fresh,'append')).status,'rejected');
    assert.equal((await run(fresh,'recover')).status,'verified');
    late();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(idb.inspect(core.databaseName,'catalogEntries').length,50);
    assert.equal((await run(fresh,'verify')).status,'verified');
  });
}
test('fresh core refuses orphaned lock until recovery; failed recovery keeps lock', async () => {
  const h = harness(), options = {records:100,size:768,batch:50,generations:1};
  h.idb.onRequest = r=>r.store==='catalogEntries' && r.method==='put'?'QuotaExceededError':null;
  assert.equal((await h.run('append',options)).status,'failed');
  h.idb.onRequest = null;
  const fresh = Capacity.create({variant:'baseline',indexedDB:h.idb,keyRange,log(){}});
  const run = action=>new Promise(resolve=>fresh.run(action,options,resolve));
  assert.equal((await run('append')).status,'rejected');
  h.idb.corrupt(fresh.databaseName,'appState','capacity',()=>({key:'capacity',options,counts:[1,0]}));
  assert.equal((await run('recover')).status,'failed');
  assert.equal((await run('append')).status,'rejected');
});
test('corrupt counts, metadata and out-of-range generation never verify or auto-repair', async () => {
  for (const kind of ['missing','extra','group','state']) {
    const h = harness(), options = {records:100,size:768,batch:50,generations:1};
    assert.equal((await h.run('append',options)).status,'verified');
    if (kind==='missing') h.idb.corrupt(h.core.databaseName,'catalogEntries',['g1',3],()=>undefined);
    if (kind==='extra') h.idb.corrupt(h.core.databaseName,'catalogEntries',['z',0],()=>Capacity.record('z',0,768));
    if (kind==='group') h.idb.corrupt(h.core.databaseName,'catalogMeta','g1:group:0',r=>({...r,count:9}));
    if (kind==='state') h.idb.corrupt(h.core.databaseName,'appState','capacity',r=>({...r,counts:[100,1]}));
    assert.equal((await h.run('verify',options)).status,'failed',kind);
    assert.equal((await h.run('recover',options)).status,'failed',kind);
  }
});
test('wrong index membership fails verification even if index counts still match', async () => {
  const h = harness(), options = {records:100,size:768,batch:50,generations:1};
  assert.equal((await h.run('append',options)).status,'verified');
  const open = h.idb.open;
  h.idb.open = name => {
    const request = open(name);
    let success;
    Object.defineProperty(request,'onsuccess',{get(){return success;},set(fn){
      success = function () {
        const db = request.result, transaction = db.transaction;
        db.transaction = function (...args) {
          const tx = transaction.apply(db,args), store = tx.objectStore;
          tx.objectStore = function (name) {
            const result = store.call(tx,name), index = result.index;
            result.index = function (indexName) {
              const found = index.call(result,indexName), get = found.get;
              if (name === 'catalogEntries' && indexName === 'byType') {
                found.get = function (...key) {
                  const req = get.apply(found,key);
                  let done;
                  Object.defineProperty(req,'onsuccess',{get(){return done;},set(fn){
                    done = function (event) { if (req.result) req.result.sequence += 1; fn(event); };
                  }});
                  return req;
                };
              }
              return found;
            };
            return result;
          };
          return tx;
        };
        fn();
      };
    }});
    return request;
  };
  assert.equal((await h.run('verify',options)).status,'failed');
  assert.equal(h.idb.inspect(h.core.databaseName,'catalogEntries').length,100);
});
test('cancel between batches and reject concurrent operation', async () => {
  const h = harness();
  h.idb.afterCommit = tx => {
    if (tx.read('appState','capacity')?.counts[0] === 250) h.core.cancel();
  };
  const pending = h.run('append');
  assert.equal((await h.run('reset')).status,'rejected');
  const result = await pending;
  assert.equal(result.status,'cancelled');
  assert.equal(h.idb.inspect(h.core.databaseName,'catalogEntries').length,250);
});
test('cancellation in batch completion callback retains ownership until reopened recovery', async () => {
  const idb = model(), open = idb.open, options = {records:100,size:768,batch:50,generations:1};
  idb.open = name=>open(name,1);
  let core, results = 0;
  core = Capacity.create({variant:'baseline',indexedDB:idb,keyRange,log(e) {
    if (e.event === 'batch-committed') core.cancel();
  }});
  const result = await new Promise(resolve=>core.run('append',options,r=>{results++;resolve(r);}));
  assert.equal(result.status,'cancelled'); assert.equal(result.fenced,true);
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(results,1); assert.equal(idb.inspect(core.databaseName,'catalogEntries').length,50);
  assert.equal((await new Promise(resolve=>core.run('verify',options,resolve))).status,'rejected');
  assert.equal((await new Promise(resolve=>core.run('recover',options,resolve))).status,'verified');
});
test('missing terminal event produces uncertain outcome and fences mutations', async () => {
  const jobs = [];
  const h = harness('baseline',{setTimeout:(fn,delay) => {jobs.push({fn,delay}); return fn;},
    clearTimeout:fn => {const j=jobs.find(j=>j.fn===fn); if(j)j.cancelled=true;}});
  h.idb.open = undefined;
  // Isolate terminal-event absence without pretending to simulate a TV engine.
  const core = Capacity.create({variant:'baseline',keyRange,log:e=>h.events.push(e),
    setTimeout:(fn,delay)=>{jobs.push({fn,delay});return fn;},clearTimeout:()=>{},
    indexedDB:{open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {objectStoreNames:['catalogMeta','catalogEntries','appState'],close(){},
          transaction() {return {abort(){},objectStore(){return {get(){return {};}};}};}};
        req.onsuccess();
      });
      return req;
    }}});
  const pending = new Promise(resolve => core.run('append',defaults,resolve));
  await new Promise(resolve=>setImmediate(resolve));
  jobs.filter(j=>j.delay===15000).at(-1).fn();
  jobs.filter(j=>j.delay===5000).at(-1).fn();
  const result = await pending;
  assert.equal(result.status,'uncertain'); assert.equal(result.fenced,true);
  const rejected = await new Promise(resolve=>core.run('reset',defaults,resolve));
  assert.equal(rejected.status,'rejected');
});
function uiHarness() {
  const handlers = {}, windowHandlers = {}, calls = [], elements = {};
  const ids = ['records','size','batch','generations','arm','append','verify','abort','cleanup','recover',
    'confirm-reset','reset','cancel','back'];
  const buttons = ids.map(id => elements[id] = {id,tagName:'BUTTON',textContent:'',disabled:false,
    getAttribute(name) {return name === 'data-operation' && ['append','verify','abort','cleanup','reset','recover'].includes(id) ? id : null;},
    focus() {document.activeElement=this;}});
  for (const id of ['status','events','identity']) elements[id] = {id,textContent:''};
  const document = {getElementById:id=>elements[id],querySelectorAll:()=>buttons,
    addEventListener:(name,fn)=>handlers[name]=fn};
  let busy = false, cancelled = 0, callback;
  const core = {databaseName:'isolated',busy:()=>busy,cancel:()=>cancelled++,
    run(action,options,cb) {calls.push({action,options}); busy=true; callback=cb;}};
  const window = {CapacityVariant:'baseline',location:{},IDBCapacity:{create:()=>core},
    addEventListener:(name,fn)=>windowHandlers[name]=fn};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'shared/capacity-ui.js'),'utf8'), {document,window,Date});
  function dispatch(type,id,extra={}) {
    handlers[type]({target:elements[id],keyCode:13,preventDefault(){},stopImmediatePropagation(){},...extra});
  }
  return {calls,elements,windowHandlers,window,dispatch,press(id) {dispatch('keydown',id);dispatch('keyup',id);},
    complete() {busy=false;callback({status:'verified'});},get cancelled(){return cancelled;}};
}
test('actual UI: locked startup, explicit one-run arm, confirmation and pointer ownership', () => {
  const h = uiHarness();
  assert.equal(h.calls.length,0);
  h.press('append'); assert.equal(h.calls.length,0);
  h.dispatch('keydown','arm');
  h.dispatch('keydown','append',{repeat:true});
  h.dispatch('click','append');
  assert.equal(h.calls.length,0);
  h.dispatch('keyup','arm');
  h.press('append'); assert.equal(h.calls.length,1);
  h.press('back'); assert.equal(h.window.location.href,undefined);
  h.press('cancel'); assert.equal(h.cancelled,1);
  h.complete(); h.press('append'); assert.equal(h.calls.length,1);
  h.press('arm'); h.press('reset'); assert.equal(h.calls.length,1);
  h.press('confirm-reset'); h.press('reset'); assert.equal(h.calls.length,2);
  h.complete();
  h.press('arm'); h.dispatch('mousedown','verify',{button:0}); h.dispatch('click','verify');
  assert.equal(h.calls.length,3);
  h.dispatch('click','verify'); assert.equal(h.calls.length,3);
});
test('actual UI: changing configuration or losing focus clears permission/reset consent', () => {
  const h = uiHarness();
  h.press('arm'); h.press('confirm-reset'); h.press('size'); h.press('reset');
  assert.equal(h.calls.length,0);
  h.press('arm'); h.press('confirm-reset'); h.windowHandlers.blur(); h.press('reset');
  assert.equal(h.calls.length,0);
  h.press('verify'); assert.equal(h.calls.length,0);
  h.press('arm'); h.press('verify'); assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].options.size,1400);
});
