'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Preflight = require('./tizen4-source-diagnostic/preflight');

const specs = {
  catalogMeta: { key: 'key', indexes: { byGroupOrder: [['catalogId', 'type', 'firstSequence'], true], byCatalog: ['catalogId', false] } },
  catalogEntries: { key: ['catalogId', 'sequence'], indexes: { byType: [['catalogId', 'type', 'sequence'], false],
    byGroup: [['catalogId', 'type', 'groupId', 'sequence'], false], byIdentity: [['catalogId', 'stableId'], true] } },
  appState: { key: 'key', indexes: {} }
};
const keyRange = { bound: (lower, upper) => ({ lower, upper }) };
function cmp(a, b) {
  const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const n = cmp(a[i], b[i]); if (n) return n;
    }
    return a.length - b.length;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
function key(row, path) {
  const value = Array.isArray(path) ? path.map(p => row[p]) : row[path];
  return value === undefined || (Array.isArray(value) && value.some(v => v === undefined)) ? undefined : value;
}
function fixture() {
  const url = 'fictional-source';
  return {
    appState: [{key:'bootstrap', attempted:true}, {key:'active', catalogId:'gen', previousCatalogId:null,
      revision:2, activePlaylistUrl:url}],
    catalogMeta: [{key:['catalog','gen'], kind:'catalog', catalogId:'gen', formatVersion:1, status:'complete',
      revision:5, committedCount:3, expectedCount:3, counts:{live:1,movies:1,series:1},
      groupCounts:{live:1,movies:1,series:1}, committedPlaylistUrl:url},
    ...['live','movies','series'].map((type, i) => ({key:['group','gen',type,'g'], catalogId:'gen',
      kind:'group', type, groupId:'g', firstSequence:i}))],
    catalogEntries: ['live','movies','series'].map((type, i) => ({catalogId:'gen', sequence:i, type, groupId:'g', stableId:'item'+i}))
  };
}
function harness(data = fixture()) {
  const calls = [], queue = [], timers = new Map(), answers = [];
  let nextTimer = 0, closed = 0, aborted = 0;
  const open = {}, tx = { abort() { aborted++; }, onabort:null, onerror:null, oncomplete:null };
  const db = { version:1, objectStoreNames:Object.keys(specs), close() { closed++; },
    transaction(names, mode) {
      calls.push(['transaction', names, mode]);
      return tx;
    }
  };
  function request(work, name, method) {
    const r = {};
    calls.push([method, name]);
    queue.push({success() { r.result = work(); if (r.onsuccess) r.onsuccess(); },
      fail() { if (r.onerror) r.onerror(); }});
    return r;
  }
  function store(name, indexName) {
    const s = specs[name], index = indexName && s.indexes[indexName];
    if (!s || (indexName && !index)) throw new Error('schema');
    const path = index ? index[0] : s.key;
    return {
      keyPath:path, unique:index && index[1],
      index: n => store(name, n),
      get: k => request(() => data[name].find(row => cmp(key(row, path), k) === 0), name, 'get'),
      count: r => request(() => data[name].filter(row => {
        const k = key(row, path);
        if (k === undefined) return false;
        if (r === undefined) return true;
        if (!r || r.lower === undefined) return cmp(k, r) === 0;
        return cmp(k, r.lower) >= 0 && cmp(k, r.upper) <= 0;
      }).length, name + (indexName ? ':' + indexName : ''), 'count')
    };
  }
  tx.objectStore = name => store(name);
  const options = {indexedDB:{open(name, version) { calls.push(['open',name,version]); return open; }}, keyRange,
    setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); }, timeoutMs:123};
  return {data, calls, db, tx, open, options, answers,
    start() { Preflight.create(options)((error, source) => answers.push({error, source, closed})); },
    connect() { open.result = db; open.onsuccess(); },
    flush() { while (queue.length) queue.shift().success(); },
    failRequest() { queue.shift().fail(); },
    complete() { tx.oncomplete(); },
    timeout() { const fn = timers.values().next().value; assert.ok(fn); fn(); },
    closed:() => closed, aborted:() => aborted, timerCount:() => timers.size };
}
function run(data) {
  const h = harness(data); h.start(); h.connect(); h.flush(); h.complete(); return h;
}
function invalid(data) {
  const h = run(data);
  assert.deepEqual(h.answers, [{error:'STATE_INVALID',source:undefined,closed:1}]);
}

test('one readonly transaction returns source only on native completion after closing', () => {
  const h = harness(); h.start(); h.connect(); h.flush();
  assert.equal(h.answers.length, 0);
  h.complete();
  assert.deepEqual(h.answers, [{error:null, source:'fictional-source', closed:1}]);
  assert.deepEqual(h.calls.filter(c => c[0] === 'transaction'), [['transaction', ['catalogMeta','catalogEntries','appState'], 'readonly']]);
  assert.deepEqual(h.calls[0], ['open','streamx-catalog-v1',1]);
  assert.ok(h.calls.every(c => ['open','transaction','get','count'].includes(c[0])));
  assert.equal(h.timerCount(), 0);
});

test('empty catalogs require retained source and clean bootstrap state', () => {
  const empty = {appState:[{key:'bootstrap',attempted:true},{key:'resetSource',url:'retained-fictional-source'}],
    catalogMeta:[], catalogEntries:[]};
  assert.equal(run(empty).answers[0].source, 'retained-fictional-source');
  for (const change of [
    d => d.appState.pop(), d => { d.appState[1].url = ' \n '; },
    d => { d.appState[0].attempted = false; }, d => d.catalogMeta.push({key:'orphan'}),
    d => d.catalogEntries.push({catalogId:'orphan',sequence:0}),
    d => d.appState.push({key:'active',catalogId:'missing'}),
    d => d.appState.push({key:'syncLease'}), d => d.appState.push({key:'quarantine'}),
    d => d.appState.push({key:'pendingRetirement'})
  ]) { const d = structuredClone(empty); change(d); invalid(d); }
});

test('rejects uncertain pointers, metadata and source rather than attempting recovery', () => {
  for (const change of [
    d => { d.appState[1].previousCatalogId = 'old'; },
    d => { delete d.appState[1].previousCatalogId; },
    d => { d.appState[1].revision = 0; },
    d => { d.appState[1].catalogId = ''; },
    d => { d.appState[1].activePlaylistUrl = 'different'; },
    d => d.appState.push({key:'resetSource',url:'different'}),
    d => d.appState.push({key:'syncLease'}),
    d => d.appState.push({key:'quarantine'}),
    d => d.appState.push({key:'pendingRetirement'}),
    d => { d.catalogMeta[0].status = 'staging'; },
    d => { d.catalogMeta[0].formatVersion = 2; },
    d => { d.catalogMeta[0].expectedCount = 4; },
    d => { d.catalogMeta[0].revision = -1; },
    d => { d.catalogMeta[0].counts.live = 0; },
    d => { d.catalogMeta[0].groupCounts.live = 0; },
    d => { d.catalogMeta[0].groupCounts.live = NaN; },
    d => { d.catalogMeta[0].committedPlaylistUrl = 'different'; },
    d => d.catalogMeta.push({key:['catalog','old'],catalogId:'old'}),
    d => d.catalogEntries.push({catalogId:'old',sequence:0,type:'live',groupId:'g',stableId:'old'}),
    d => { delete d.catalogEntries[0].stableId; },
    d => { delete d.catalogEntries[0].groupId; },
    d => { delete d.catalogMeta[1].firstSequence; },
    d => { d.catalogEntries[0].type = 'unknown'; },
    d => { d.catalogMeta[1].catalogId = 'foreign'; }
  ]) { const d = fixture(); change(d); invalid(d); }
  const matching = fixture(); matching.appState.push({key:'resetSource',url:'fictional-source'});
  invalid(matching);
});

test('open failures, blocked, upgrade and timeout settle once; late opens are closed', () => {
  for (const action of ['blocked','timeout','error','upgrade']) {
    const h = harness(); h.start();
    if (action === 'blocked') h.open.onblocked();
    if (action === 'timeout') h.timeout();
    if (action === 'error') h.open.onerror();
    if (action === 'upgrade') {
      h.open.result = h.db; h.open.transaction = {abort() {}}; h.open.onupgradeneeded();
      assert.equal(h.closed(), 1);
    }
    assert.equal(h.answers.length, 1);
    assert.equal(h.answers[0].error, {blocked:'OPEN_BLOCKED',timeout:'TIMEOUT',error:'OPEN_FAILED',upgrade:'UPGRADE_REQUIRED'}[action]);
    h.connect();
    assert.equal(h.closed(), action === 'upgrade' ? 2 : 1);
    assert.equal(h.answers.length, 1);
  }
  const h = harness(); h.start(); h.timeout(); h.open.result = h.db;
  let abort = 0; h.open.transaction = {abort() { abort++; }}; h.open.onupgradeneeded();
  assert.equal(abort, 1); assert.equal(h.closed(), 1); assert.equal(h.answers.length, 1);
});

test('transaction failure, timeout, version change and schema failures close before reporting', () => {
  for (const action of ['timeout','abort','error','version','schema','request']) {
    const h = harness(); h.start();
    if (action === 'schema') h.db.objectStoreNames = [];
    h.connect();
    if (action === 'timeout') h.timeout();
    if (action === 'abort') h.tx.onabort();
    if (action === 'error') h.tx.onerror();
    if (action === 'version') h.db.onversionchange();
    if (action === 'request') {
      // The first get fails synchronously while constructing the request.
      const bad = harness(); bad.tx.objectStore = () => { throw new Error('private data'); };
      bad.start(); bad.connect();
      assert.deepEqual(bad.answers, [{error:'SCHEMA_OR_READ_FAILED',source:undefined,closed:1}]);
      continue;
    }
    assert.equal(h.answers.length, 1);
    assert.equal(h.answers[0].closed, 1);
    assert.equal(h.answers[0].source, undefined);
    if (action === 'timeout' || action === 'error' || action === 'version') assert.equal(h.aborted(), 1);
    if (action !== 'schema') { h.flush(); h.tx.oncomplete(); assert.equal(h.answers.length, 1); }
  }
});

test('individual request errors and premature completion fail closed exactly once', () => {
  const failed = harness(); failed.start(); failed.connect(); failed.failRequest();
  assert.deepEqual(failed.answers, [{error:'READ_FAILED',source:undefined,closed:1}]);
  assert.equal(failed.aborted(), 1);
  failed.flush(); failed.tx.onabort(); failed.tx.oncomplete();
  assert.equal(failed.answers.length, 1);
  const early = harness(); early.start(); early.connect(); early.complete();
  assert.deepEqual(early.answers, [{error:'READ_FAILED',source:undefined,closed:1}]);
  early.flush(); assert.equal(early.answers.length, 1);
});

test('empty reset source also works with repository asynchronous IDB model', async () => {
  const factory = require('./helpers/idb-model').model();
  const driver = require('../js/idb-store').create({indexedDB:factory});
  await new Promise((resolve, reject) => driver.open(e => e ? reject(e) : resolve()));
  await new Promise((resolve, reject) => driver.run(['appState'], 'readwrite', api => {
    api.store('appState').put({key:'bootstrap',attempted:true});
    api.store('appState').put({key:'resetSource',url:'retained-fictional-source'});
  }, e => e ? reject(e) : resolve()));
  driver.close();
  const before = factory.metrics.transactions;
  const result = await new Promise(resolve => Preflight.create({indexedDB:factory,keyRange:factory.keyRange})(
    (error, value) => resolve({error,value,connections:factory.connections('streamx-catalog-v1')})));
  assert.deepEqual(result, {error:null,value:'retained-fictional-source',connections:0});
  assert.equal(factory.metrics.transactions - before, 1);
});

test('repository IDB model orders mixed keys and supports exact-key counts', async () => {
  const Model = require('./helpers/idb-model');
  assert.ok(Model.cmp(1, []) < 0);
  assert.ok(Model.cmp('x', []) < 0);
  assert.ok(Model.cmp(1, '1') < 0);
  const factory = Model.model(), driver = require('../js/idb-store').create({indexedDB:factory});
  await new Promise((resolve, reject) => driver.open(e => e ? reject(e) : resolve()));
  await new Promise((resolve, reject) => driver.run(['catalogMeta','catalogEntries'], 'readwrite', api => {
    api.store('catalogMeta').put({key:['catalog','gen'],catalogId:'gen'});
    api.store('catalogMeta').put({key:['catalog','foreign'],catalogId:'foreign'});
    api.store('catalogEntries').put({catalogId:'gen',sequence:1,stableId:'a'});
    api.store('catalogEntries').put({catalogId:'foreign',sequence:1,stableId:'b'});
  }, e => e ? reject(e) : resolve()));
  const result = await new Promise((resolve, reject) => driver.run(['catalogMeta','catalogEntries'], 'readonly', api => {
    const result = {};
    api.request(api.store('catalogMeta').index('byCatalog').count('gen'), n => {result.exact=n;});
    api.request(api.store('catalogEntries').count(factory.keyRange.bound(['gen'],['gen',[]])), n => {result.prefix=n;});
    api.result(result);
  }, (e, value) => e ? reject(e) : resolve(value)));
  driver.close();
  assert.deepEqual(result, {exact:1,prefix:1});
});

test('real diagnostic UI and adapter preflight a populated repository model before remote confirmation', async () => {
  const factory = require('./helpers/idb-model').model();
  const driver = require('../js/idb-store').create({indexedDB:factory});
  const data = fixture();
  await new Promise((resolve, reject) => driver.open(e => e ? reject(e) : resolve()));
  await new Promise((resolve, reject) => driver.run(['catalogMeta','catalogEntries','appState'], 'readwrite', api => {
    for (const name of Object.keys(data)) for (const row of data[name]) api.store(name).put(row);
  }, e => e ? reject(e) : resolve()));
  driver.close();
  const elements = {}, handlers = {}, values = {streamx_playlist_url:'stale-fictional-mirror',streamx_resume_v1:'resume'};
  const storage = {getItem:k => Object.prototype.hasOwnProperty.call(values,k) ? values[k] : null,
    setItem:(k,v) => { values[k] = String(v); }};
  const document = {readyState:'complete', activeElement:null, getElementById:id => elements[id],
    addEventListener:(name, fn) => { handlers[name] = fn; }};
  for (const id of ['status','detail','preflight','accept-loss','confirm']) {
    const e = elements[id] = {id,disabled:false,textContent:'',attributes:{}};
    e.focus = () => { document.activeElement = e; };
    e.setAttribute = (k,v) => { e.attributes[k] = v; };
    e.click = () => { if (!e.disabled && e.onclick) e.onclick({preventDefault(){}}); };
  }
  let deletes = 0, preflightError;
  factory.deleteDatabase = () => { deletes++; return {}; };
  const Controller = require('./tizen4-source-diagnostic/controller');
  const context = {document, localStorage:storage, indexedDB:factory, IDBKeyRange:factory.keyRange,
    StreamXSourcePreflight:{create:options => {
      const actual = Preflight.create(options);
      return callback => actual((error, value) => { preflightError = error; callback(error, value); });
    }}, StreamXDiagnosticSourceMirror:require('./helpers/diagnostic-source-mirror'),
    StreamXSourceDiagnosticController:{create:options => {
      options.setTimeout = () => 1; options.clearTimeout = () => {}; return Controller.create(options);
    }}, setTimeout, clearTimeout};
  vm.runInNewContext(fs.readFileSync('tests/tizen4-source-diagnostic/diagnostic.js','utf8'), context);
  const keydown = (keyCode,repeat) => handlers.keydown({keyCode,repeat,preventDefault(){}});
  const release = () => handlers.keyup({keyCode:13});
  const txBefore = factory.metrics.transactions;
  keydown(13); keydown(13,true); release();
  for (let i=0; i<100 && elements['accept-loss'].disabled; i++) await new Promise(resolve => setTimeout(resolve,1));
  assert.equal(elements['accept-loss'].disabled,false, 'preflight: ' + preflightError);
  assert.equal(values.streamx_playlist_url,'fictional-source');
  assert.equal(values.streamx_resume_v1,'resume');
  assert.equal(factory.metrics.transactions-txBefore,1);
  assert.equal(factory.connections('streamx-catalog-v1'),0);
  assert.equal(deletes,0);
  keydown(40); keydown(13); keydown(13,true); elements['accept-loss'].click(); release();
  assert.equal(elements['accept-loss'].attributes['aria-pressed'],'true');
  keydown(40); elements.confirm.click(); assert.equal(deletes,0);
  keydown(13); keydown(13,true); assert.equal(deletes,1);
  assert.equal(values[Controller.key],'pending');
  assert.ok(!Object.values(elements).some(e => e.textContent.includes('fictional-source') || e.textContent.includes('stale-fictional-mirror')));
});

test('inert ES5 module works as browser global and validates options', () => {
  const text = fs.readFileSync(require.resolve('./tizen4-source-diagnostic/preflight'), 'utf8');
  require('internal/deps/acorn/acorn/dist/acorn').parse(text, {ecmaVersion:5});
  const context = {}; vm.runInNewContext(text, context);
  assert.equal(typeof context.StreamXSourcePreflight.create, 'function');
  const results = [];
  context.StreamXSourcePreflight.create({setTimeout(){},clearTimeout(){}})((e, s) => results.push([e,s]));
  assert.deepEqual(results, [['UNAVAILABLE',undefined]]);
});
