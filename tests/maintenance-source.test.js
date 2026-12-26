'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Source = require('../js/maintenance-source');
const Model = require('./helpers/idb-model');

function fixture() {
  const url = 'fictional-source';
  return {
    appState: [{key:'bootstrap',attempted:true}, {key:'active',catalogId:'gen',previousCatalogId:null,
      revision:2,activePlaylistUrl:url}],
    catalogMeta: [{key:['catalog','gen'],kind:'catalog',catalogId:'gen',status:'complete',formatVersion:1,
      revision:5,committedCount:3,expectedCount:3,counts:{live:1,movies:1,series:1},
      groupCounts:{live:1,movies:1,series:1},committedPlaylistUrl:url},
    ...['live','movies','series'].map((type, i) => ({key:['group','gen',type,'g'],kind:'group',
      catalogId:'gen',type,groupId:'g',firstSequence:i}))],
    catalogEntries: ['live','movies','series'].map((type, i) => ({catalogId:'gen',sequence:i,type,groupId:'g',stableId:'item:'+i}))
  };
}
async function seed(data) {
  const factory = Model.model();
  const db = await new Promise((resolve, reject) => {
    const r = factory.open('streamx-catalog-v1',1);
    r.onupgradeneeded = () => {
      const m = r.result.createObjectStore('catalogMeta',{keyPath:'key'});
      m.createIndex('byGroupOrder',['catalogId','type','firstSequence'],{unique:true});
      m.createIndex('byCatalog','catalogId',{unique:false});
      const e = r.result.createObjectStore('catalogEntries',{keyPath:['catalogId','sequence']});
      e.createIndex('byType',['catalogId','type','sequence'],{unique:false});
      e.createIndex('byGroup',['catalogId','type','groupId','sequence'],{unique:false});
      e.createIndex('byIdentity',['catalogId','stableId'],{unique:true});
      r.result.createObjectStore('appState',{keyPath:'key'});
    };
    r.onerror = () => reject(r.error);
    r.onsuccess = () => resolve(r.result);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction(Object.keys(data), 'readwrite');
    tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error);
    for (const name of Object.keys(data)) for (const row of data[name]) tx.objectStore(name).put(row);
  });
  db.close();
  return factory;
}
function preflight(factory, options = {}) {
  return new Promise(resolve => Source.create({...options,indexedDB:factory,keyRange:factory.keyRange})(
    (error, value) => resolve({error:error && error.code || error,value,
      connections:factory.connections('streamx-catalog-v1')})));
}
function observePreflight(factory, options = {}) {
  return new Promise(resolve => Source.create({...options,indexedDB:factory,keyRange:factory.keyRange})(
    (error, value) => resolve({error,value,connections:factory.connections('streamx-catalog-v1')})));
}

test('one readonly transaction returns only the clean committed source after closing', async () => {
  const factory = await seed(fixture());
  const calls = [], original = factory.onRequest;
  let delivered = false;
  factory.beforeCommit = tx => {
    if (tx.mode === 'readonly') assert.equal(delivered,false);
    return null;
  };
  factory.onRequest = (request, tx) => { calls.push([request.method,tx.mode]); if (original) return original(request, tx); };
  const before = factory.metrics.transactions;
  const result = await new Promise(resolve => Source.create({indexedDB:factory,keyRange:factory.keyRange})(
    (error,value) => { delivered = true; resolve({error,value,connections:factory.connections('streamx-catalog-v1')}); }));
  assert.deepEqual(result, {error:null,value:'fictional-source',connections:0});
  assert.equal(factory.metrics.transactions - before, 1);
  assert.ok(calls.length > 10);
  assert.ok(calls.every(([method,mode]) => mode === 'readonly' && ['get','count'].includes(method)));
});

test('a clean committed pair accepts either boolean bootstrap marker', async () => {
  for (const attempted of [true, false]) {
    const data = fixture();
    data.appState[0].attempted = attempted;
    assert.deepEqual(await preflight(await seed(data)), {
      error:null,value:'fictional-source',connections:0
    });
  }
});

test('malformed bootstrap values and mismatched committed pairs fail closed', async () => {
  for (const mutate of [
    d => { delete d.appState[0].attempted; },
    d => { d.appState[0].attempted = null; },
    d => { d.appState[0].attempted = 'false'; },
    d => { d.appState[1].activePlaylistUrl = 'mismatched-source'; },
    d => { d.catalogMeta[0].committedPlaylistUrl = 'mismatched-source'; },
    d => { d.catalogMeta[0].expectedCount = 4; }
  ]) {
    const data = fixture(); mutate(data);
    assert.deepEqual(await preflight(await seed(data)), {
      error:'STATE_INVALID',value:undefined,connections:0
    });
  }
});

test('empty reset source and ambiguous or stale states fail closed', async () => {
  const empty = {appState:[{key:'bootstrap',attempted:true},{key:'resetSource',url:'retained-fictional-source'}],
    catalogMeta:[],catalogEntries:[]};
  assert.deepEqual(await preflight(await seed(empty)), {error:null,value:'retained-fictional-source',connections:0});
  const falseBootstrapEmpty = structuredClone(empty);
  falseBootstrapEmpty.appState[0].attempted = false;
  assert.deepEqual(await preflight(await seed(falseBootstrapEmpty)), {
    error:'STATE_INVALID',value:undefined,connections:0
  });
  const mutations = [
    d => d.appState.push({key:'syncLease'}),
    d => d.appState.push({key:'quarantine'}),
    d => d.appState.push({key:'pendingRetirement'}),
    d => d.appState.push({key:'resetSource',url:'fictional-source'}),
    d => { d.appState[1].previousCatalogId = 'old'; },
    d => { d.appState[1].activePlaylistUrl = 'stale'; },
    d => { d.catalogMeta[0].status = 'staging'; },
    d => { d.catalogMeta[0].committedPlaylistUrl = 'stale'; },
    d => { d.catalogMeta[0].counts.live = 0; },
    d => { d.catalogMeta[0].groupCounts.live = 0; },
    d => { delete d.catalogEntries[0].groupId; },
    d => { delete d.catalogMeta[1].firstSequence; },
    d => d.catalogMeta.push({key:['catalog','old'],catalogId:'old'}),
    d => d.catalogEntries.push({catalogId:'old',sequence:0,stableId:'old'})
  ];
  for (const mutate of mutations) {
    const data = fixture(); mutate(data);
    assert.deepEqual(await preflight(await seed(data)), {error:'STATE_INVALID',value:undefined,connections:0});
  }
  for (const mutate of [
    d => d.appState.pop(), d => { d.appState[1].url = ' \n '; },
    d => d.catalogMeta.push({key:'orphan'}), d => d.catalogEntries.push({catalogId:'old',sequence:0,stableId:'old'})
  ]) {
    const data = structuredClone(empty); mutate(data);
    assert.deepEqual(await preflight(await seed(data)), {error:'STATE_INVALID',value:undefined,connections:0});
  }
});

test('read errors and native abort never expose a source or leave an open connection', async () => {
  const readFail = await seed(fixture());
  readFail.onRequest = ({method}) => method === 'count' ? 'UnknownError' : null;
  assert.deepEqual(await observePreflight(readFail), {
    error:{code:'READ_FAILED',outcome:'terminal'},value:undefined,connections:0
  });
  const abort = await seed(fixture());
  abort.beforeCommit = tx => tx.mode === 'readonly' ? 'AbortError' : null;
  assert.deepEqual(await observePreflight(abort), {
    error:{code:'TRANSACTION_ABORTED',outcome:'terminal'},value:undefined,connections:0
  });
});

test('native read failures wait for abort and a successful close before becoming terminal', async () => {
  const factory = await seed(fixture()), results = [];
  const originalOpen = factory.open;
  factory.onRequest = ({method}) => method === 'count' ? 'UnknownError' : null;
  factory.open = function (name, version) {
    const request = originalOpen(name, version);
    let success;
    Object.defineProperty(request, 'onsuccess', {
      configurable:true,
      get() { return success; },
      set(handler) {
        success = function (event) {
          const db = request.result, transaction = db.transaction;
          db.transaction = function () {
            const tx = transaction.apply(db, arguments);
            if (arguments[1] === 'readonly') {
              let abortHandler;
              Object.defineProperty(tx, 'onabort', {
                configurable:true,
                get() {
                  return function (abortEvent) {
                    setTimeout(() => abortHandler.call(tx, abortEvent), 20);
                  };
                },
                set(value) { abortHandler = value; }
              });
            }
            return tx;
          };
          return handler.call(request, event);
        };
      }
    });
    return request;
  };
  Source.create({indexedDB:factory,keyRange:factory.keyRange})(
    (error,value) => results.push({error,value,connections:factory.connections('streamx-catalog-v1')}));
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(results, []);
  assert.equal(factory.connections('streamx-catalog-v1'), 1);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(results, [{
    error:{code:'READ_FAILED',outcome:'terminal'},value:undefined,connections:0
  }]);

  const closeFailure = await seed(fixture()), close = closeFailure.open;
  closeFailure.onRequest = ({method}) => method === 'count' ? 'UnknownError' : null;
  closeFailure.open = function (name, version) {
    const request = close.call(closeFailure, name, version);
    let success;
    Object.defineProperty(request, 'onsuccess', {
      configurable:true,
      get() { return success; },
      set(handler) {
        success = function (event) {
          request.result.close = function () { throw new Error('synthetic close failure'); };
          return handler.call(request, event);
        };
      }
    });
    return request;
  };
  const failedClose = await observePreflight(closeFailure);
  assert.deepEqual(failedClose.error, {code:'READ_FAILED'});
  assert.equal(failedClose.value, undefined);
  assert.equal(failedClose.connections, 1);
});

test('missing identity index entry is rejected using real-style index counts', async () => {
  const factory = await seed(fixture());
  factory.corrupt('streamx-catalog-v1','catalogEntries',['gen',0], row => {
    delete row.stableId; return row;
  });
  assert.deepEqual(await preflight(factory), {error:'STATE_INVALID',value:undefined,connections:0});
});

test('version change and timeout abort active reads and ignore late completions', async () => {
  for (const action of ['version','timeout']) {
    const factory = await seed(fixture()), results = [];
    let timer, reading, settled;
    const started = new Promise(resolve => { reading = resolve; });
    const finished = new Promise(resolve => { settled = resolve; });
    factory.delayRequest = () => { reading(); return 20; };
    Source.create({indexedDB:factory,keyRange:factory.keyRange,
      setTimeout(fn) { timer = fn; return 1; },clearTimeout() {}})(
      (error,value) => {
        results.push({error,value,connections:factory.connections('streamx-catalog-v1')});
        settled();
      });
    await started;
    if (action === 'version') factory.versionchange('streamx-catalog-v1');
    else timer();
    await finished;
    assert.deepEqual(results, [{error:{
      code:action === 'version' ? 'VERSION_CHANGED' : 'TIMEOUT',
      ...(action === 'version' ? {outcome:'terminal'} : {})
    },value:undefined,connections:0}]);
    await new Promise(resolve => setTimeout(resolve,30));
    assert.equal(results.length,1);
  }
});

test('blocked, timeout, upgrade and late open settle once and close', () => {
  for (const action of ['blocked','timeout','upgrade','error']) {
    const request = {}, results = [];
    let timer, closed = 0, aborted = 0;
    const db = {close() { closed++; }};
    const options = {indexedDB:{open() { return request; }},keyRange:{bound() {}},
      setTimeout(fn) { timer = fn; return 1; },clearTimeout() {}};
    Source.create(options)((error,value) => results.push({error,value,closed}));
    if (action === 'blocked') request.onblocked();
    if (action === 'timeout') timer();
    if (action === 'error') request.onerror();
    if (action === 'upgrade') {
      request.result = db; request.transaction = {abort() { aborted++; }}; request.onupgradeneeded();
      assert.equal(aborted, 1);
      assert.equal(results.length, 0);
      request.onerror();
    }
    assert.deepEqual(results[0].error, {
      code:{blocked:'OPEN_BLOCKED',timeout:'TIMEOUT',upgrade:'UPGRADE_REQUIRED',error:'OPEN_FAILED'}[action],
      ...(action === 'upgrade' || action === 'error' ? {outcome:'terminal'} : {})
    });
    request.result = db; request.onsuccess();
    assert.equal(results.length, 1);
    assert.equal(closed, action === 'upgrade' ? 2 : 1);
  }
});

test('connection close failure cannot report source success or expose the source', async () => {
  const factory = await seed(fixture()), originalOpen = factory.open;
  const reads = [];
  let closeAttempts = 0;
  factory.onRequest = ({method}) => { reads.push(method); return null; };
  factory.open = function (name, version) {
    const request = originalOpen(name, version);
    let success;
    Object.defineProperty(request, 'onsuccess', {
      configurable: true,
      get() { return success; },
      set(handler) {
        success = function (event) {
          request.result.close = function () {
            closeAttempts += 1;
            throw new Error('synthetic close failure');
          };
          return handler.call(request, event);
        };
      }
    });
    return request;
  };
  assert.deepEqual(await observePreflight(factory), {
    error:{code:'CONNECTION_CLOSE_FAILED'}, value:undefined, connections:1
  });
  assert.equal(closeAttempts, 1);
  assert.ok(reads.length > 0);
  assert.ok(reads.every(method => method === 'get' || method === 'count'));
});

test('late native completion after timeout and late timeout after success never resettle', async () => {
  const timedOutFactory = await seed(fixture());
  let timeout, timedOutTx;
  timedOutFactory.afterCommit = tx => {
    if (tx.mode === 'readonly') {
      timedOutTx = tx;
      timeout();
    }
  };
  const timedOut = await new Promise(resolve => Source.create({
    indexedDB:timedOutFactory, keyRange:timedOutFactory.keyRange,
    setTimeout(fn) { timeout = fn; return 1; }, clearTimeout() {}
  })((error, value) => resolve({error, value,
    connections:timedOutFactory.connections('streamx-catalog-v1')})));
  assert.deepEqual(timedOut, {error:{code:'TIMEOUT'},value:undefined,connections:0});
  timedOutTx.oncomplete({target:timedOutTx});
  timedOutTx.onerror({target:timedOutTx});
  timedOutTx.onabort({target:timedOutTx});

  const successfulFactory = await seed(fixture()), results = [];
  let lateTimeout, successfulTx;
  successfulFactory.afterCommit = tx => {
    if (tx.mode === 'readonly') successfulTx = tx;
  };
  Source.create({
    indexedDB:successfulFactory, keyRange:successfulFactory.keyRange,
    setTimeout(fn) { lateTimeout = fn; return 1; }, clearTimeout() {}
  })((error, value) => results.push({error, value,
    connections:successfulFactory.connections('streamx-catalog-v1')}));
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(results, [{error:null,value:'fictional-source',connections:0}]);
  lateTimeout();
  successfulTx.onabort({target:successfulTx});
  successfulTx.onerror({target:successfulTx});
  assert.equal(results.length, 1);
  assert.equal(results[0].value, 'fictional-source');
});

test('error contract marks only quiescent native outcomes terminal', async () => {
  const abort = await seed(fixture());
  abort.beforeCommit = tx => tx.mode === 'readonly' ? 'AbortError' : null;
  assert.deepEqual(await observePreflight(abort), {
    error:{code:'TRANSACTION_ABORTED',outcome:'terminal'},
    value:undefined,connections:0
  });

  const readFail = await seed(fixture());
  readFail.onRequest = ({method}) => method === 'count' ? 'UnknownError' : null;
  const readFailure = await observePreflight(readFail);
  assert.deepEqual(readFailure.error, {code:'READ_FAILED',outcome:'terminal'});
  assert.equal(readFailure.value, undefined);
  assert.equal(readFailure.connections, 0);

  const blockedRequest = {};
  const blockedPromise = new Promise(resolve => Source.create({
    indexedDB:{open() { return blockedRequest; }},
    keyRange:{bound(){}}, setTimeout() { return 1; }, clearTimeout() {}
  })((error, value) => resolve({error, value})));
  blockedRequest.onblocked();
  assert.deepEqual(await blockedPromise, {error:{code:'OPEN_BLOCKED'},value:undefined});
});

test('module is inert, ES5, usable as a browser global, and rejects unavailable IDB', () => {
  const text = fs.readFileSync(require.resolve('../js/maintenance-source'), 'utf8');
  require('internal/deps/acorn/acorn/dist/acorn').parse(text, {ecmaVersion:5});
  const context = {setTimeout,clearTimeout}; vm.runInNewContext(text, context);
  const results = [];
  context.StreamXMaintenanceSource.create()((e, value) => results.push([e && e.code,value]));
  assert.deepEqual(results, [['UNAVAILABLE',undefined]]);
});
