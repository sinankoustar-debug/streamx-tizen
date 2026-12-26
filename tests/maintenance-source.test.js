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

test('empty reset source and ambiguous or stale states fail closed', async () => {
  const empty = {appState:[{key:'bootstrap',attempted:true},{key:'resetSource',url:'retained-fictional-source'}],
    catalogMeta:[],catalogEntries:[]};
  assert.deepEqual(await preflight(await seed(empty)), {error:null,value:'retained-fictional-source',connections:0});
  const mutations = [
    d => d.appState.push({key:'syncLease'}),
    d => d.appState.push({key:'quarantine'}),
    d => d.appState.push({key:'pendingRetirement'}),
    d => d.appState.push({key:'resetSource',url:'fictional-source'}),
    d => { d.appState[0].attempted = false; },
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
  assert.deepEqual(await preflight(readFail), {error:'READ_FAILED',value:undefined,connections:0});
  const abort = await seed(fixture());
  abort.beforeCommit = tx => tx.mode === 'readonly' ? 'AbortError' : null;
  assert.deepEqual(await preflight(abort), {error:'TRANSACTION_ABORTED',value:undefined,connections:0});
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
    let timer, reading;
    const started = new Promise(resolve => { reading = resolve; });
    factory.delayRequest = () => { reading(); return 20; };
    Source.create({indexedDB:factory,keyRange:factory.keyRange,
      setTimeout(fn) { timer = fn; return 1; },clearTimeout() {}})(
      (error,value) => results.push({error,value,connections:factory.connections('streamx-catalog-v1')}));
    await started;
    if (action === 'version') factory.versionchange('streamx-catalog-v1');
    else timer();
    assert.deepEqual(results, [{error:action === 'version' ? 'VERSION_CHANGED' : 'TIMEOUT',value:undefined,connections:0}]);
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
    }
    assert.equal(results[0].error, {blocked:'OPEN_BLOCKED',timeout:'TIMEOUT',upgrade:'UPGRADE_REQUIRED',error:'OPEN_FAILED'}[action]);
    request.result = db; request.onsuccess();
    assert.equal(results.length, 1);
    assert.equal(closed, action === 'upgrade' ? 2 : 1);
  }
});

test('module is inert, ES5, usable as a browser global, and rejects unavailable IDB', () => {
  const text = fs.readFileSync(require.resolve('../js/maintenance-source'), 'utf8');
  require('internal/deps/acorn/acorn/dist/acorn').parse(text, {ecmaVersion:5});
  const context = {setTimeout,clearTimeout}; vm.runInNewContext(text, context);
  const results = [];
  context.StreamXMaintenanceSource.create()((e, value) => results.push([e,value]));
  assert.deepEqual(results, [['UNAVAILABLE',undefined]]);
});
