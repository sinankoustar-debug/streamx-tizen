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
test('two generations, 50-row batches: cleanup removes g1 and preserves exact g2', async () => {
  const h = harness(), options = {...defaults,batch:50,generations:2,size:768};
  assert.equal((await h.run('append',options)).status,'verified');
  const before = h.idb.inspect(h.core.databaseName,'catalogEntries').filter(r => r.catalogId === 'g2');
  assert.equal((await h.run('cleanup',options)).status,'verified');
  assert.deepEqual(h.idb.inspect(h.core.databaseName,'catalogEntries'),before);
  assert.equal(h.idb.metrics.maxWriteRecords,50);
  assert.equal((await h.run('verify',options)).status,'verified');
});
test('quota append abort stops batches and verifies previous committed state', async () => {
  const h = harness();
  h.idb.onRequest = r => r.store === 'catalogEntries' && r.method === 'put' && r.value.sequence === 300 ? 'QuotaExceededError' : null;
  const result = await h.run('append');
  assert.equal(result.status,'failed'); assert.equal(result.nativeName,'QuotaExceededError');
  assert.equal(result.committed,250);
  assert.equal(h.idb.inspect(h.core.databaseName,'catalogEntries').length,250);
  assert.ok(h.events.some(e => e.step === 'append' && e.event === 'error'));
  assert.ok(h.events.some(e => e.step === 'append' && e.event === 'abort'));
  assert.equal(h.events.filter(e => e.event === 'batch-committed').length,1);
  h.idb.onRequest = null;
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
          transaction() {return {abort(){},objectStore(){return {keyPath:'key'};}};}};
        req.onsuccess();
      });
      return req;
    }}});
  const pending = new Promise(resolve => core.run('append',defaults,resolve));
  await new Promise(resolve=>setImmediate(resolve));
  jobs.find(j=>j.delay===15000).fn();
  jobs.find(j=>j.delay===5000).fn();
  const result = await pending;
  assert.equal(result.status,'uncertain'); assert.equal(result.fenced,true);
  const rejected = await new Promise(resolve=>core.run('reset',defaults,resolve));
  assert.equal(rejected.status,'rejected');
});
function uiHarness() {
  const handlers = {}, windowHandlers = {}, calls = [], elements = {};
  const ids = ['records','size','batch','generations','arm','append','verify','abort','cleanup',
    'confirm-reset','reset','cancel','back'];
  const buttons = ids.map(id => elements[id] = {id,tagName:'BUTTON',textContent:'',disabled:false,
    getAttribute(name) {return name === 'data-operation' && ['append','verify','abort','cleanup','reset'].includes(id) ? id : null;},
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
  h.dispatch('mousedown','verify',{button:0}); h.dispatch('click','verify');
  assert.equal(h.calls.length,3);
  h.dispatch('click','verify'); assert.equal(h.calls.length,3);
});
test('actual UI: changing configuration or losing focus clears permission/reset consent', () => {
  const h = uiHarness();
  h.press('arm'); h.press('confirm-reset'); h.press('size'); h.press('reset');
  assert.equal(h.calls.length,0);
  h.press('arm'); h.press('confirm-reset'); h.windowHandlers.blur(); h.press('reset');
  assert.equal(h.calls.length,0);
  h.press('verify'); assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].options.size,4096);
});
