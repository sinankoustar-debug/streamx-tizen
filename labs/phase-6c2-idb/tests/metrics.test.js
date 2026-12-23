'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Metrics = require('../app/metrics');

function adapter() {
  const data = Object.create(null);
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = value; }
  };
}

function asyncAdapter() {
  const state = { value: null, writes: 0 };
  return {
    state,
    read(callback) {
      setImmediate(() => callback(null, state.value, null));
    },
    write(value, callback) {
      setImmediate(() => {
        state.value = JSON.parse(JSON.stringify(value));
        state.writes++;
        callback(null);
      });
    }
  };
}

function entry(overrides) {
  return Object.assign({ runId: 'run-1', variant: 'A', phase: 'write',
    path: 'group', durationMs: 1 }, overrides);
}

test('summary uses retained values, nearest-rank p95, even median and >2x outliers', () => {
  const metrics = Metrics.createMetrics(adapter());
  [1, 2, 3, 10].forEach(value => metrics.record(entry({ durationMs: value })));
  metrics.record(entry({ durationMs: null, failed: true }));
  metrics.record(entry({ durationMs: null, missing: true }));
  const summary = metrics.getSummary('run-1')[0];
  assert.deepEqual(summary.samples, [1, 2, 3, 10]);
  assert.equal(summary.count, 4);
  assert.equal(summary.median, 2.5);
  assert.equal(summary.p95, 10);
  assert.equal(summary.outliers, 1);
  assert.deepEqual(summary.outlierValues, [10]);
  assert.equal(summary.errors, 1);
  assert.equal(summary.failures, 1);
  assert.equal(summary.missing, 1);
  assert.equal(summary.totalSamples, 4);
  assert.equal(summary.dropped, 0);
  summary.samples.push(999);
  assert.deepEqual(metrics.getSummary('run-1')[0].samples, [1, 2, 3, 10]);
});

test('empty samples have null statistics and zero median has an explicit outlier rule', () => {
  const metrics = Metrics.createMetrics(adapter());
  metrics.record(entry({ durationMs: null, missing: true }));
  assert.deepEqual(
    [metrics.getSummary('run-1')[0].count, metrics.getSummary('run-1')[0].median,
      metrics.getSummary('run-1')[0].p95], [0, null, null]);
  [0, 0, 1].forEach(value => metrics.record(entry({ durationMs: value })));
  const summary = metrics.getSummary('run-1')[0];
  assert.equal(summary.median, 0);
  assert.deepEqual(summary.outlierValues, [1]);
});

test('durable keyed runs and independent phase, variant and path buckets', () => {
  const store = adapter();
  const metrics = Metrics.createMetrics(store, { maxSamplesPerBucket: 2 });
  metrics.record(entry({ durationMs: 7 }));
  metrics.record(entry({ phase: 'idle', durationMs: 20 }));
  metrics.record(entry({ variant: 'B', durationMs: 30 }));
  metrics.record(entry({ path: 'open', durationMs: 40 }));
  metrics.record(entry({ runId: 'run-2', durationMs: 50 }));
  for (let i = 0; i < 10; i += 1) metrics.record(entry({ phase: 'idle', durationMs: i }));
  const restored = Metrics.createMetrics(store, { maxSamplesPerBucket: 2 });
  const a = restored.getSummary('run-1');
  assert.equal(a.length, 4);
  assert.deepEqual(a.find(item => item.phase === 'write' && item.variant === 'A' &&
    item.path === 'group').samples, [7]);
  const idle = a.find(item => item.phase === 'idle');
  assert.deepEqual(idle.samples, [8, 9]);
  assert.equal(idle.totalSamples, 11);
  assert.equal(idle.dropped, 9);
  assert.equal(restored.getSummary('run-2')[0].samples[0], 50);
  assert.equal(restored.clearRun('run-1'), true);
  assert.deepEqual(metrics.getSummary('run-1'), []);
  assert.equal(metrics.getSummary('run-2')[0].samples[0], 50);
  assert.equal(restored.clearRun('run-1'), false);
});

test('capacity rejects rather than evicts and reserves writing independently of idle', () => {
  const metrics = Metrics.createMetrics(adapter(), {
    maxRuns: 1, maxBucketsPerPhase: 1, maxSamplesPerBucket: 1
  });
  metrics.record(entry({ phase: 'idle' }));
  assert.throws(() => metrics.record(entry({ phase: 'idle', path: 'open' })), /bucket limit/);
  metrics.record(entry({ phase: 'write', durationMs: 5 }));
  metrics.record(entry({ phase: 'other', durationMs: 9 }));
  assert.throws(() => metrics.record(entry({ phase: 'writing', path: 'open' })), /bucket limit/);
  assert.throws(() => metrics.record(entry({ runId: 'run-2' })), /run limit/);
  assert.equal(metrics.getSummary('run-1').find(item => item.phase === 'write').samples[0], 5);
  metrics.record(entry({ durationMs: 6, failed: true }));
  const writing = metrics.getSummary('run-1').find(item => item.phase === 'write');
  assert.deepEqual(writing.samples, [6]);
  assert.equal(writing.dropped, 1);
  assert.equal(writing.failures, 1);
});

test('bad input, corrupt storage, read and write failures never replace saved data', () => {
  const store = adapter();
  const metrics = Metrics.createMetrics(store);
  metrics.record(entry());
  const saved = store.data['phase-6c2-metrics-v1'];
  [NaN, Infinity, -1, 86400001].forEach(value =>
    assert.throws(() => metrics.record(entry({ durationMs: value })), /Invalid/));
  assert.throws(() => metrics.record(entry({ durationMs: null })), /Invalid/);
  assert.throws(() => metrics.record(entry({ runId: '' })), /Invalid/);
  assert.throws(() => metrics.record(entry({ failed: 'yes' })), /Invalid/);
  assert.equal(store.data['phase-6c2-metrics-v1'], saved);
  store.data['phase-6c2-metrics-v1'] = '{bad';
  assert.throws(() => metrics.record(entry()), SyntaxError);
  assert.equal(store.data['phase-6c2-metrics-v1'], '{bad');
  store.data['phase-6c2-metrics-v1'] = JSON.stringify({
    version: 1, runs: [{ runId: 'bad', buckets: [{
      variant: 'A', phase: 'write', path: 'group', samples: [1],
      totalSamples: 0, dropped: 0, errors: 0, missing: 0
    }] }]
  });
  assert.throws(() => metrics.getSummary('bad'), /Invalid metrics data/);
  store.data['phase-6c2-metrics-v1'] = saved;
  const readFail = Metrics.createMetrics({ getItem() { throw new Error('read'); }, setItem() {
    assert.fail('must not write after read failure');
  } });
  assert.throws(() => readFail.record(entry()), /read/);
  const writeFail = Metrics.createMetrics({ getItem: store.getItem, setItem() { throw new Error('quota'); } });
  assert.throws(() => writeFail.record(entry()), /quota/);
  assert.equal(store.data['phase-6c2-metrics-v1'], saved);
});

test('validates hard bounds and exposes ES5 browser global', () => {
  assert.throws(() => Metrics.createMetrics(adapter(), { maxRuns: 9 }), /Invalid metrics limit/);
  assert.throws(() => Metrics.createMetrics(adapter(), { maxSamplesPerBucket: 0 }), /Invalid metrics limit/);
  const source = fs.readFileSync(require.resolve('../app/metrics'), 'utf8');
  const acorn = require('internal/deps/acorn/acorn/dist/acorn');
  acorn.parse(source, { ecmaVersion: 5 });
  const context = {};
  vm.runInNewContext(source, context);
  assert.equal(typeof context.Phase6C2Metrics.createMetrics, 'function');
});

test('async IDB adapter confirms each write and preserves over 100 idle values across reopen', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  const record = value => new Promise((resolve, reject) => {
    metrics.record(entry(value), error => error ? reject(error) : resolve());
  });
  await record({ phase: 'write', path: 'input', durationMs: 41 });
  for (let i = 0; i < 110; i++) {
    await record({ phase: 'idle', path: 'input', durationMs: i });
  }
  assert.equal(store.state.writes, 111);
  const restored = Metrics.createAsyncMetrics(store);
  const summaries = await new Promise((resolve, reject) => {
    restored.getAllSummaries((error, result) => error ? reject(error) : resolve(result));
  });
  const idle = summaries.find(item => item.phase === 'idle');
  const writing = summaries.find(item => item.phase === 'write');
  assert.equal(idle.count, 110);
  assert.equal(idle.totalSamples, 110);
  assert.equal(idle.dropped, 0);
  assert.deepEqual(idle.samples, Array.from({ length: 110 }, (_, index) => index));
  assert.equal(writing.count, 1);
  assert.equal(writing.samples[0], 41);
});

test('legacy migration bounds excess buckets and preserves valid sample counts', async () => {
  const legacy = Array.from({ length: 40 }, (_, index) => ({
    name: 'A · 30 · Batch 100 · Leerlauf · Pfad-' + index,
    value: index,
    outcome: null
  }));
  const store = asyncAdapter();
  store.read = callback => setImmediate(() => callback(null, null, legacy));
  const metrics = Metrics.createAsyncMetrics(store);
  const summaries = await new Promise((resolve, reject) => {
    metrics.getAllSummaries((error, result) => error ? reject(error) : resolve(result));
  });
  assert(summaries.length <= 32);
  assert.equal(summaries.reduce((total, item) => total + item.totalSamples, 0), 40);
  assert.equal(summaries.reduce((total, item) => total + item.dropped, 0), 0);
  assert(summaries.some(item => item.variant === 'legacy-overflow'));
});

test('async writes are serialized, flush waits for commit, and failures retain prior state', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  const add = value => new Promise((resolve, reject) => {
    metrics.record(entry({ durationMs: value }), error => error ? reject(error) : resolve());
  });
  await Promise.all([add(1), add(2), add(3)]);
  await new Promise((resolve, reject) => metrics.flush(error => error ? reject(error) : resolve()));
  const before = JSON.stringify(store.state.value);
  const failing = Metrics.createAsyncMetrics({
    read(callback) { callback(null, store.state.value); },
    write(value, callback) { callback(new Error('IDB_COMMIT_FAILED')); }
  });
  await new Promise(resolve => failing.record(entry({ durationMs: 4 }), error => {
    assert.match(error.message, /IDB_COMMIT_FAILED/);
    resolve();
  }));
  assert.equal(JSON.stringify(store.state.value), before);
});

test('capacity and summaries wait for a committed removal; eight runs survive reopen and admit a ninth', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  const add = id => new Promise((resolve, reject) =>
    metrics.record(entry({ runId: id }), error => error ? reject(error) : resolve()));
  const capacity = instance => new Promise((resolve, reject) =>
    instance.getCapacity((error, result) => error ? reject(error) : resolve(result)));
  for (let i = 1; i <= 8; i++) await add('run-' + i);
  assert.equal((await capacity(metrics)).free, 0);
  await assert.rejects(add('run-9'), /Metrics run limit/);
  assert.equal((await capacity(Metrics.createAsyncMetrics(store))).runIds.length, 8);

  let releaseWrite;
  const originalWrite = store.write;
  store.write = (value, callback) => {
    releaseWrite = () => originalWrite(value, callback);
  };
  const removal = new Promise((resolve, reject) =>
    metrics.clearRun('run-3', (error, removed) => error ? reject(error) : resolve(removed)));
  let capacityCompleted = false;
  const pendingCapacity = capacity(metrics).then(value => {
    capacityCompleted = true;
    return value;
  });
  let summariesCompleted = false;
  const pendingSummaries = new Promise((resolve, reject) =>
    metrics.getAllSummaries((error, result) => error ? reject(error) : resolve(result)))
    .then(value => { summariesCompleted = true; return value; });
  assert.equal(capacityCompleted, false);
  assert.equal(summariesCompleted, false);
  assert.equal((await capacity(Metrics.createAsyncMetrics(store))).free, 0);
  releaseWrite();
  assert.equal(await removal, true);
  assert.equal((await pendingCapacity).free, 1);
  assert(!(await pendingSummaries).some(item => item.runId === 'run-3'));
  store.write = originalWrite;
  await add('run-9');
  const reopened = await capacity(Metrics.createAsyncMetrics(store));
  assert.deepEqual(reopened.runIds, ['run-1', 'run-2', 'run-4', 'run-5',
    'run-6', 'run-7', 'run-8', 'run-9']);
});

test('failed removal never reports free capacity or changes persisted runs', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  await new Promise((resolve, reject) =>
    metrics.record(entry(), error => error ? reject(error) : resolve()));
  const before = JSON.stringify(store.state.value);
  store.write = (value, callback) => setImmediate(() => callback(new Error('COMMIT_FAILED')));
  const failure = new Promise(resolve => metrics.clearRun('run-1', error => resolve(error)));
  const capacity = new Promise(resolve => metrics.getCapacity(error => resolve(error)));
  assert.match((await failure).message, /COMMIT_FAILED/);
  assert.match((await capacity).message, /COMMIT_FAILED/);
  assert.equal(JSON.stringify(store.state.value), before);
});

test('reload after an uncertain deletion reads actual storage before retry', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  const invoke = (method, ...args) => new Promise(resolve =>
    metrics[method](...args, (error, value) => resolve({ error, value })));
  assert.equal((await invoke('record', entry())).error, null);
  const normalWrite = store.write;
  store.write = (value, callback) => setImmediate(() => callback(new Error('COMMIT_FAILED')));
  assert.match((await invoke('clearRun', 'run-1')).error.message, /COMMIT_FAILED/);
  assert((await invoke('getCapacity')).error);
  store.write = normalWrite;
  const reloaded = await invoke('reload');
  assert.equal(reloaded.error, null);
  assert.match(reloaded.value.message, /COMMIT_FAILED/);
  assert.deepEqual((await invoke('getCapacity')).value.runIds, ['run-1']);
  assert.equal((await invoke('clearRun', 'run-1')).value, true);
  assert.deepEqual((await invoke('getCapacity')).value.runIds, []);
  assert.equal((await invoke('flush')).error, null);

  await invoke('record', entry({ runId: 'run-2' }));
  store.write = (value, callback) => setImmediate(() => {
    store.state.value = JSON.parse(JSON.stringify(value));
    callback(new Error('COMMIT_UNCERTAIN'));
  });
  assert.match((await invoke('clearRun', 'run-2')).error.message, /COMMIT_UNCERTAIN/);
  store.write = normalWrite;
  assert.equal((await invoke('reload')).error, null);
  assert.deepEqual((await invoke('getCapacity')).value.runIds, []);
  assert.equal((await invoke('clearRun', 'run-2')).value, false);
});

test('reload rejects corrupt persisted data without claiming recovery', async () => {
  const store = asyncAdapter();
  const metrics = Metrics.createAsyncMetrics(store);
  store.state.value = { version: 1, runs: 'corrupt' };
  const reload = await new Promise(resolve => metrics.reload(error => resolve(error)));
  assert.match(reload.message, /Invalid metrics data/);
  const capacityError = await new Promise(resolve => metrics.getCapacity(error => resolve(error)));
  assert.match(capacityError.message, /Invalid metrics data/);
  assert.deepEqual(store.state.value, { version: 1, runs: 'corrupt' });
});
