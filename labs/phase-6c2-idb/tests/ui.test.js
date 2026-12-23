'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Metrics = require('../app/metrics');

const source = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');

function harness(initialState, saved, metricData, ownerControls) {
  const ids = ['status-button', 'initialize', 'exchange', 'checkpoint', 'restart', 'retire',
    'cleanup', 'measure', 'cancel', 'variant', 'rows', 'fault', 'batch', 'status', 'result',
    'results', 'measurements', 'measurements-prev', 'measurements-next', 'measurements-page',
    'measurement-capacity', 'measurement-run', 'measurement-remove', 'measurement-confirm',
    'variant-label', 'run-id', 'progress', 'elapsed'];
  const actions = ids.slice(0, 9);
  if (ownerControls) ids.push('owner-prepare', 'owner-quick', 'owner-rows');
  const nodes = {};
  const listeners = {};
  const timers = [];
  const state = { value: initialState, pending: false, pendingCandidate: null,
    saved: saved || [], writes: 0, reads: 0, removes: 0,
    metricData: metricData || null, legacyMeasurements: saved || [],
    metricReads: 0, metricWrites: 0 };
  const document = {
    activeElement: null,
    getElementById(id) { return nodes[id]; },
    createElement(tag) { return element('', tag.toUpperCase()); },
    querySelectorAll(selector) {
      if (selector === '#measurement-pages button') {
        return [nodes['measurements-prev'], nodes['measurements-next']];
      }
      const selected = selector === '#actions button' ? actions :
        ['variant', 'rows', 'fault', 'batch'].concat(actions);
      const result = selected.map(id => nodes[id]);
      if (selector.indexOf('#measurement-pages button') >= 0) {
        result.push(nodes['measurements-prev'], nodes['measurements-next'],
          nodes['measurement-run'], nodes['measurement-remove']);
      }
      if (ownerControls && selector.indexOf('#owner-experiment') >= 0) {
        result.push(nodes['owner-prepare'], nodes['owner-quick'], nodes['owner-rows']);
      }
      return result;
    },
    addEventListener(type, fn) { listeners[type] = fn; }
  };
  function element(id, tag) {
    return {
      id, tagName: tag || 'BUTTON', children: [], disabled: false, textContent: '', className: '',
      appendChild(child) {
        this.children.push(child);
        if (this.tagName === 'SELECT' && this.selectedIndex < 0) this.selectedIndex = 0;
        return child;
      },
      insertBefore(child) { this.children.unshift(child); },
      removeChild(child) { this.children.splice(this.children.indexOf(child), 1); },
      get firstChild() { return this.children[0]; },
      get lastChild() { return this.children[this.children.length - 1]; },
      focus() {
        const old = document.activeElement;
        if (old && old !== this && old.onblur) old.onblur();
        document.activeElement = this;
      },
      click() { if (!this.disabled && this.onclick) { this.focus(); this.onclick(); } }
    };
  }
  ids.forEach(id => { nodes[id] = element(id, ['variant', 'rows', 'fault', 'batch', 'measurement-run'].includes(id) ? 'SELECT' : 'BUTTON'); });
  function select(id, choices) {
    const node = nodes[id];
    node.options = choices.map(value => ({ value }));
    node.selectedIndex = 0;
    Object.defineProperty(node, 'value', {
      get() { return this.options[this.selectedIndex].value; },
      set(value) { this.selectedIndex = this.options.findIndex(item => item.value === value); }
    });

  }
  select('variant', ['A', 'B']);
  select('rows', ['30', '60', '120', '240', '50000']);
  nodes.rows.value = '30';
  select('fault', ['', 'cleanup', 'cleanupAfterDelete']);
  select('batch', ['50', '100', '250']);
  nodes.batch.value = '100';
  Object.defineProperty(nodes['measurement-run'], 'options', {
    get() { return this.children; }
  });
  nodes['measurement-run'].selectedIndex = -1;
  Object.defineProperty(nodes['measurement-run'], 'value', {
    get() {
      const option = this.options[this.selectedIndex];
      return option ? option.value : '';
    },
    set(value) { this.selectedIndex = this.options.findIndex(item => item.value === value); }
  });
  const storage = {
    inspect(callback) {
      if (state.inspectError) { callback(state.inspectError); return; }
      callback(null, { state: state.value, pending: state.pending,
        pendingCandidate: state.pendingCandidate });
    },
    readMeasurements(callback) {
      state.reads++;
      if (state.holdRead) { state.finishRead = callback; return; }
      callback(state.readError || null, state.readError ? null : state.saved.slice());
    },
    saveMeasurements(samples, callback) {
      state.writes++;
      if (state.holdSave) { state.finishSave = callback; return; }
      if (state.saveError) { callback(state.saveError); return; }
      state.saved = samples.slice();
      callback(null);
    },
    readMetricData(callback) {
      state.metricReads++;
      callback(state.readError || null, state.readError ? null : state.metricData,
        state.readError ? null : state.legacyMeasurements || null);
    },
    writeMetricData(data, callback) {
      state.metricWrites++;
      if (state.holdSave) {
        state.finishSave = error => {
          if (!error) state.metricData = JSON.parse(JSON.stringify(data));
          callback(error);
        };
        state.holdSave = false;
        return;
      }
      if (state.saveError) { callback(state.saveError); return; }
      state.metricData = JSON.parse(JSON.stringify(data));
      callback(null);
    },
    measureSuite(db, id, rows, callback, options) {
      state.measureTarget = { db, id, rows, options };
      if (state.measureCallback) state.measureCallback(callback);
      else callback(null, [{ name: 'Öffnen', ms: 1 }]);
    },
    closeAll() {}
  };
  const core = {
    create(adapter, options) {
      state.options = options;
      return {
        initialize(variant, mode, rows, callback) {
          if (state.holdInitialize) {
            options.onProgress('write', 10, rows);
            state.finishInitialize = callback;
            return;
          }
          state.value = { variant, mode, rows, active: { id: variant + '-0', db: variant, cycle: 0 },
            inactive: null, cycle: 0, logicalBytes: 1 };
          callback(null, { phase: 'initialized' });
        },
        exchange(variant, mode, rows, callback) {
          if (state.exchangeCallback) state.exchangeCallback(options, callback);
          else callback(null, { phase: 'published' });
        },
        cleanup(confirmed, callback, expected) {
          if (state.pending && state.pendingCandidate && state.pendingCandidate.markerMissing) {
            const target = state.pendingCandidate.target;
            if (!confirmed || target.id !== expected.id || target.db !== expected.db || target.cycle !== expected.cycle) {
              callback({ code: 'LAB_DELETE_NOT_AUTHORIZED' });
              return;
            }
            state.emptyClears = (state.emptyClears || 0) + 1;
            state.pending = false;
            state.pendingCandidate = null;
            callback(null, { phase: 'empty-candidate-cleared' });
            return;
          }
          const target = state.value && state.value.inactive;
          if (!target || target.id !== expected.id || target.db !== expected.db || target.cycle !== expected.cycle) {
            callback(Object.assign(new Error('target'), { code: 'LAB_DELETE_TARGET_INVALID' }));
          } else if (options.fault === 'cleanup') {
            callback(Object.assign(new Error('fault'), { code: 'SIMULATED_CLEANUP' }));
          } else if (options.fault === 'cleanupAfterDelete') {
            state.removes++;
            state.value.locked = true;
            state.value.cleanupPending = { db: target.db, id: target.id };
            state.value.deleted = true;
            callback(Object.assign(new Error('fault'), { code: 'SIMULATED_CLEANUP_AFTER_DELETE' }));
          } else {
            state.removes++;
            state.value = null;
            callback(null, { phase: 'inactive-removed' });
          }
        },
        verifyRestart(callback) {
          state.restartCalls = (state.restartCalls || 0) + 1;
          if (state.value && state.value.deleted) state.value = null;
          callback(null, { phase: 'checked' });
        },
        cancel() { state.cancelCalls = (state.cancelCalls || 0) + 1; }
      };
    }
  };
  const window = {
    Phase6C2Storage: storage, Phase6C2Core: core, Phase6C2Metrics: Metrics,
    performance: { now() { return state.clock; } },
    setTimeout(fn, delay) { if (delay === 0) timers.push(fn); return timers.length; },
    clearTimeout() {}, addEventListener() {}
  };
  vm.runInNewContext(source, { window, document, Date, Math, Error, Number, Array, String });
  return {
    nodes, state,
    focused() { return document.activeElement && document.activeElement.id; },
    text(id) {
      function flatten(node) {
        return String(node.textContent || '') + (node.children || []).map(flatten).join(' ');
      }
      return flatten(nodes[id]);
    },
    key(code) {
      listeners.keydown({ keyCode: code, preventDefault() {}, stopPropagation() {} });
      while (timers.length) timers.shift()();
      if (listeners.keyup) listeners.keyup({ keyCode: code });
    },
    deferKey(code) {
      listeners.keydown({ keyCode: code, preventDefault() {}, stopPropagation() {} });
      if (listeners.keyup) listeners.keyup({ keyCode: code });
    },
    flushTimers() {
      while (timers.length) timers.shift()();
    }
  };
}

function active() {
  return { variant: 'A', rows: 30, cycle: 0, active: { db: 'A', id: 'a', cycle: 0 },
    inactive: null, locked: false, logicalBytes: 1 };
}

test('owner Enter, Back and arrows use shared navigation without adding A/B input metrics', () => {
  const h = harness(null, null, null, true);
  h.flushTimers();
  const before = h.state.metricWrites;
  for (const id of ['owner-prepare', 'owner-quick']) {
    h.nodes[id].focus();
    h.key(13);
    h.key(10009);
    h.key(40);
    h.key(38);
  }
  assert.equal(h.state.metricWrites, before, 'owner-focused keys do not create A/B idle samples');
  h.nodes['owner-prepare'].focus();
  h.key(40);
  assert.equal(h.focused(), 'owner-quick');
  assert.equal(h.state.metricWrites, before);
});

function metricBuckets(h) {
  return h.state.metricData && h.state.metricData.runs ?
    h.state.metricData.runs.reduce((all, run) => all.concat(run.buckets), []) : [];
}

test('exchange measures six paths on the old active catalog and ignores late responses', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let late;
  const names = ['Öffnen', 'Erste Liste', 'Gruppe', 'Seite', 'Indexsuche', 'Nachbarsender'];
  h.state.measureCallback = callback => {
    callback(null, names.map((name, i) => ({
      name, ms: i + 1, requested: 21, first: i === 1 ? 35 : 26, finished: 40
    })));
    late = callback;
  };
  h.state.exchangeCallback = (options, callback) => {
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 12, finished: 20 });
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 25, finished: 30 });
    callback(null, { phase: 'published' });
  };
  h.nodes.exchange.click();
  assert.equal(h.state.measureTarget.db, 'A');
  assert.equal(h.state.measureTarget.id, 'a');
  assert.equal(h.state.measureTarget.rows, 30);
  assert.equal(h.state.measureTarget.options.timing, true);
  assert.equal(h.state.measureTarget.options.single, true);
  const run = h.state.metricData.runs.find(item => item.runId.startsWith('L-'));
  names.forEach(name => assert(run.buckets.some(bucket => bucket.path.includes(name))));
  assert(run.buckets.some(bucket => bucket.path.includes('Öffnen') &&
    bucket.path.includes('Zeitüberschneidung')));
  assert(run.buckets.some(bucket => bucket.path.includes('Erste Liste') &&
    bucket.path.includes('Warten möglich')));
  const saved = JSON.stringify(h.state.metricData);
  late(null, names.map(name => ({ name, ms: 99, requested: 1, first: 2, finished: 3 })));
  assert.equal(JSON.stringify(h.state.metricData), saved);
});

test('exchange reports missing and aborted probes without contaminating the next run', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let late, finishExchange;
  h.state.measureCallback = callback => { late = callback; };
  h.state.exchangeCallback = (options, callback) => {
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 1, finished: 2 });
    finishExchange = callback;
  };
  h.nodes.exchange.click();
  h.nodes.cancel.click();
  assert.equal(h.state.cancelCalls, 1);
  late(null, [{ name: 'Öffnen', ms: 5, requested: 1, first: 2, finished: 3 }]);
  finishExchange({ code: 'LAB_CANCELLED' });
  const run = h.state.metricData.runs.find(item => item.runId.startsWith('L-'));
  assert.equal(run.buckets.filter(bucket => bucket.path.includes('offen') && bucket.errors).length, 6);
  h.state.exchangeCallback = (options, callback) => callback(null, { phase: 'published' });
  h.nodes.exchange.click();
  const saved = JSON.stringify(h.state.metricData);
  late(null, [{ name: 'Öffnen', ms: 5, requested: 1, first: 2, finished: 3 }]);
  assert.equal(JSON.stringify(h.state.metricData), saved);
});

test('exchange distinguishes absent timebase, no evidence and incomplete read failure', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.state.measureCallback = callback => callback({ code: 'IDB_TRANSACTION_FAILED' }, [
    { name: 'Öffnen', ms: 1, requested: null, first: null, finished: null },
    { name: 'Erste Liste', ms: 2, requested: 21, first: 22, finished: 23 }
  ]);
  h.state.exchangeCallback = (options, callback) => {
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 10, finished: 20 });
    callback(null, { phase: 'published' });
  };
  h.nodes.exchange.click();
  const run = h.state.metricData.runs.find(item => item.runId.startsWith('L-'));
  assert(run.buckets.some(bucket => bucket.path.includes('Öffnen') && bucket.path.includes('Zeitbasis fehlt')));
  assert(run.buckets.some(bucket => bucket.path.includes('Erste Liste') && bucket.path.includes('kein Nachweis')));
  assert.equal(run.buckets.filter(bucket => bucket.path.includes('offen') && bucket.errors).length, 4);
  const reopened = harness(active(), null, JSON.parse(JSON.stringify(h.state.metricData)));
  reopened.nodes['status-button'].click();
  assert(reopened.state.metricData.runs.some(item => item.runId === run.runId));
  assert(reopened.text('measurements').includes(run.runId));
});

test('exchange input uses monotonic timer intervals and persists them under the fixed run', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let finish, options;
  h.state.exchangeCallback = (value, callback) => { options = value; finish = callback; };
  h.nodes.exchange.click();
  options.onProgress('write', 1, 30);
  h.state.clock = 10;
  h.deferKey(65);
  h.state.clock = 30;
  h.flushTimers();
  options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 15, finished: 20 });
  options.onProgress('verify', 1, 30);
  h.state.clock = 40;
  h.deferKey(65);
  h.state.clock = 45;
  h.flushTimers();
  finish(null, { phase: 'published' });
  const run = h.state.metricData.runs.find(item => item.runId.startsWith('L-'));
  const overlap = run.buckets.find(bucket => bucket.path === 'Ereignisschleife · Wechsel · Zeitüberschneidung');
  assert.equal(overlap.phase, 'write');
  assert.deepEqual(overlap.samples, [20]);
  assert(run.buckets.some(bucket => bucket.path.includes('Prüfung ohne Überschneidung') && bucket.phase === 'other'));
  assert(!run.buckets.some(bucket => bucket.path.includes('overlap-candidate')));
  const reopened = harness(active(), null, JSON.parse(JSON.stringify(h.state.metricData)));
  reopened.nodes['status-button'].click();
  assert.deepEqual(reopened.state.metricData.runs.find(item => item.runId === run.runId), run);
});

test('input missing clock, no input, aborted runs and late timers remain isolated', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let finish;
  h.state.exchangeCallback = (options, callback) => {
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 1, finished: 10 });
    finish = callback;
  };
  h.nodes.exchange.click();
  h.key(65);
  finish(null, { phase: 'published' });
  assert(metricBuckets(h).some(bucket => bucket.path.includes('Ereignisschleife') &&
    bucket.path.includes('Zeitbasis fehlt') && bucket.missing));
  h.nodes.exchange.click();
  finish(null, { phase: 'published' });
  assert(metricBuckets(h).some(bucket => bucket.path.includes('keine Eingabe') && bucket.missing));
  h.nodes.exchange.click();
  h.state.clock = 2;
  h.deferKey(65);
  h.nodes.cancel.click();
  finish({ code: 'LAB_CANCELLED' });
  const saved = JSON.stringify(h.state.metricData);
  h.state.clock = 9;
  h.flushTimers();
  assert.equal(JSON.stringify(h.state.metricData), saved);
});

test('unfinished input timer is retained as missing for its own completed run', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let finish;
  h.state.exchangeCallback = (options, callback) => { finish = callback; };
  h.nodes.exchange.click();
  h.state.clock = 10;
  h.deferKey(65);
  finish(null, { phase: 'published' });
  assert(metricBuckets(h).some(bucket => bucket.path.includes('Timer ausstehend') && bucket.missing === 1));
  const before = JSON.stringify(h.state.metricData);
  h.state.clock = 20;
  h.flushTimers();
  assert.equal(JSON.stringify(h.state.metricData), before);
});

test('zero duration and touching read intervals are not overlaps', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.state.measureCallback = callback => callback(null, [
    { name: 'Öffnen', ms: 1, requested: 11, first: null, finished: 12 },
    { name: 'Erste Liste', ms: 0, requested: 15, first: 15, finished: 15 },
    { name: 'Gruppe', ms: 5, requested: 20, first: 20, finished: 25 },
    { name: 'Seite', ms: 5, requested: 10, first: 10, finished: 15 }
  ]);
  h.state.exchangeCallback = (options, callback) => {
    options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 10, finished: 20 });
    options.onWriteBatch({ kind: 'entries', outcome: 'abort', first: 21, finished: 24 });
    callback(null, { phase: 'published' });
  };
  h.nodes.exchange.click();
  const buckets = metricBuckets(h);
  assert(buckets.some(bucket => bucket.path === 'Öffnen · offen' && bucket.samples[0] === 1));
  assert(buckets.some(bucket => bucket.path === 'Erste Liste · kein Nachweis'));
  assert(buckets.some(bucket => bucket.path === 'Gruppe · kein Nachweis'));
  assert(buckets.some(bucket => bucket.path === 'Seite · Zeitüberschneidung'));
  assert(!buckets.some(bucket => /Erste Liste.*Zeitüberschneidung|Gruppe.*Zeitüberschneidung/.test(bucket.path)));
});

test('zero duration and touching input intervals are not overlaps', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let finish, options;
  h.state.exchangeCallback = (value, callback) => { options = value; finish = callback; };
  h.nodes.exchange.click();
  options.onProgress('write', 1, 30);
  h.state.clock = 15;
  h.key(65);
  h.state.clock = 20;
  h.deferKey(65);
  h.state.clock = 25;
  h.flushTimers();
  options.onWriteBatch({ kind: 'entries', outcome: 'complete', first: 10, finished: 20 });
  options.onWriteBatch({ kind: 'entries', outcome: 'abort', first: 21, finished: 24 });
  finish(null, { phase: 'published' });
  const buckets = metricBuckets(h).filter(bucket => bucket.path.includes('Ereignisschleife'));
  assert.equal(buckets.length, 1);
  assert(buckets[0].path.includes('kein Nachweis'));
  assert.deepEqual(buckets[0].samples, [0, 5]);
});

test('exchange excludes metric management and reports bounded input overflow', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  let finish;
  h.state.exchangeCallback = (options, callback) => { finish = callback; };
  h.nodes.exchange.click();
  h.nodes['measurement-remove'].focus();
  h.state.clock = 1;
  h.key(65);
  h.nodes['status-button'].focus();
  for (let i = 0; i < 129; i++) h.key(65);
  finish(null, { phase: 'published' });
  const buckets = metricBuckets(h).filter(bucket => bucket.path.includes('Ereignisschleife'));
  assert(buckets.some(bucket => bucket.path.includes('Puffer voll') && bucket.missing === 1));
  assert.equal(buckets.reduce((n, bucket) => n + bucket.totalSamples, 0), 128);
});

test('remote confirmation frees one of eight runs and allows a ninth without changing the others', () => {
  const data = {};
  const seeded = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  for (let i = 1; i <= 8; i++) seeded.record({
    runId: 'old-' + i, variant: 'A', phase: 'write', path: 'input', durationMs: i
  });
  const original = JSON.parse(data['phase-6c2-metrics-v1']);
  const h = harness(active(), null, original);
  h.nodes['status-button'].click();
  assert.match(h.nodes['measurement-capacity'].textContent, /0 \/ 8/);
  h.nodes.measure.click();
  assert.match(h.nodes.result.textContent, /Messspeicher voll/);
  h.nodes['measurement-run'].value = 'old-3';
  h.nodes['measurement-run'].onchange();
  h.key(13);
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-confirm'].textContent, /old-3/);
  h.key(10009);
  assert.equal(h.state.metricData.runs.length, 8);
  h.key(13);
  h.nodes['measurement-remove'].click();
  h.key(13);
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-capacity'].textContent, /1 \/ 8/);
  assert(!h.state.metricData.runs.some(run => run.runId === 'old-3'));
  h.key(40);
  h.nodes.measure.click();
  assert.equal(h.state.metricData.runs.length, 8);
  for (const run of original.runs.filter(run => run.runId !== 'old-3')) {
    assert.deepEqual(h.state.metricData.runs.find(item => item.runId === run.runId), run);
  }
  const reopened = harness(active(), null, h.state.metricData);
  reopened.nodes['status-button'].click();
  assert.match(reopened.nodes['measurement-capacity'].textContent, /0 \/ 8/);
  assert.equal(reopened.state.metricData.runs.length, 8);
});

test('a pending idle input cannot recreate a removed idle run', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.key(65);
  const idleId = h.state.metricData.runs[0].runId;
  h.nodes['status-button'].focus();
  h.deferKey(65);
  h.nodes['measurement-run'].value = idleId;
  h.nodes['measurement-remove'].click();
  h.nodes['measurement-remove'].click();
  assert.equal(h.state.metricData.runs.length, 0, h.nodes['measurement-confirm'].textContent);
  h.flushTimers();
  h.nodes['status-button'].focus();
  h.key(65);
  assert(!h.state.metricData.runs.some(run => run.runId === idleId));
});

test('metric removal commit failure reloads and preserves the selected run for retry', () => {
  const data = {};
  const seeded = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  seeded.record({ runId: 'old-1', variant: 'A', phase: 'write', path: 'input', durationMs: 1 });
  const h = harness(active(), null, JSON.parse(data['phase-6c2-metrics-v1']));
  h.nodes['status-button'].click();
  h.state.saveError = Object.assign(new Error('abort'), { code: 'IDB_TRANSACTION_ABORTED' });
  h.nodes['measurement-remove'].click();
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-confirm'].textContent, /fehlgeschlagen oder unklar/);
  assert.equal(h.state.metricData.runs.length, 1);
  h.state.saveError = null;
  h.nodes['measurement-remove'].click();
  h.nodes['measurement-remove'].click();
  assert.equal(h.state.metricData.runs.length, 0);
});

test('remote selection cancels confirmation and capacity waits for delete commit', () => {
  const data = {};
  const seeded = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  for (let i = 1; i <= 8; i++) seeded.record({
    runId: 'old-' + i, variant: 'A', phase: 'write', path: 'input', durationMs: i
  });
  const h = harness(active(), null, JSON.parse(data['phase-6c2-metrics-v1']));
  h.nodes['status-button'].click();
  h.nodes['measurement-run'].focus();
  h.key(39);
  assert.equal(h.nodes['measurement-run'].value, 'old-2');
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-confirm'].textContent, /old-2/);
  h.nodes['measurement-run'].focus();
  h.key(39);
  assert.equal(h.nodes['measurement-confirm'].textContent, '');
  assert.equal(h.nodes['measurement-run'].value, 'old-3');
  h.state.holdSave = true;
  h.nodes['measurement-remove'].click();
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-capacity'].textContent, /0 \/ 8/);
  assert.equal(h.nodes['measurement-remove'].disabled, true);
  assert.equal(h.state.metricData.runs.length, 8);
  h.state.finishSave(null);
  assert.match(h.nodes['measurement-capacity'].textContent, /1 \/ 8/);
  assert.equal(h.state.metricData.runs.length, 7);
  assert(!h.state.metricData.runs.some(run => run.runId === 'old-3'));
});

test('failed reload after removal can be retried through status', () => {
  const data = {};
  const seeded = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  seeded.record({ runId: 'old-1', variant: 'A', phase: 'write', path: 'input', durationMs: 1 });
  const h = harness(active(), null, JSON.parse(data['phase-6c2-metrics-v1']));
  h.nodes['status-button'].click();
  h.state.saveError = Object.assign(new Error('abort'), { code: 'IDB_TRANSACTION_ABORTED' });
  h.state.readError = Object.assign(new Error('read'), { code: 'READ_ERROR' });
  h.nodes['measurement-remove'].click();
  h.nodes['measurement-remove'].click();
  assert.match(h.nodes['measurement-capacity'].textContent, /nicht verfügbar/);
  assert.equal(h.state.metricData.runs.length, 1);
  h.state.saveError = null;
  h.state.readError = null;
  h.nodes['status-button'].click();
  assert.match(h.nodes['measurement-capacity'].textContent, /7 \/ 8/);
  assert.equal(h.nodes['measurement-remove'].disabled, false);
});

test('full metric storage does not block the restart recovery path', () => {
  const data = {};
  const seeded = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  for (let i = 1; i <= 8; i++) seeded.record({
    runId: 'old-' + i, variant: 'A', phase: 'write', path: 'input', durationMs: i
  });
  const existing = JSON.parse(data['phase-6c2-metrics-v1']);
  const recovery = Object.assign(active(), { locked: true });
  const h = harness(recovery, null, existing);
  h.nodes['status-button'].click();
  h.nodes.restart.click();
  assert.equal(h.state.restartCalls, 1);
  assert.match(h.nodes.result.textContent, /Wiederherstellung ohne Messwertspeicherung/);
  assert.deepEqual(h.state.metricData, existing);
});

test('status reads without saving, preserves samples and never duplicates them', () => {
  const saved = [{ name: 'A · 30 · Öffnen', value: 7, outcome: null }];
  const h = harness(active(), saved);
  h.nodes['status-button'].click();
  h.nodes['status-button'].click();
  assert.equal(h.state.metricReads, 1);
  assert.equal(h.state.metricWrites, 0);
  h.nodes.measure.click();
  assert.equal(h.state.metricReads, 1);
  assert(h.state.metricWrites > 0);
  assert.match(h.text('measurements'), /A\/30\/batch-100/);
});

test('read errors never overwrite stored samples', () => {
  const h = harness(active(), [{ name: 'existing', value: 1 }]);
  h.state.readError = Object.assign(new Error('read'), { code: 'READ_ERROR' });
  h.nodes['status-button'].click();
  h.nodes.measure.click();
  assert.equal(h.state.metricWrites, 0);
  assert.equal(h.state.saved[0].name, 'existing');
});

test('real app UI retains 110 idle samples after reload instead of dropping them at 100', () => {
  const first = harness(active());
  first.nodes['status-button'].click();
  for (let i = 0; i < 110; i++) first.key(65);
  assert.match(first.text('measurements'), /110/);
  const saved = first.state.metricData;
  assert(saved);

  const reopened = harness(active(), null, saved);
  reopened.nodes['status-button'].click();
  assert.match(reopened.text('measurements'), /110/);
  assert.match(reopened.text('measurements'), /idle-/);
  assert.equal(reopened.state.metricWrites, 0);
});

test('remote-accessible measurement paging shows bounded rows and restores prior page position', () => {
  const data = {};
  const persistent = Metrics.createMetrics({
    getItem(key) { return data[key] || null; },
    setItem(key, value) { data[key] = value; }
  });
  for (let i = 0; i < 10; i++) {
    persistent.record({ runId: 'run-page', variant: 'A/30/batch-100',
      phase: 'idle', path: 'path-' + i, durationMs: i });
  }
  const stored = JSON.parse(data['phase-6c2-metrics-v1']);
  const h = harness(active(), null, stored);
  h.nodes['status-button'].click();
  assert.equal(h.nodes['measurements-page'].textContent, '1 / 2');
  assert.equal(h.nodes['measurements-next'].disabled, false);
  h.nodes['measurements-next'].click();
  assert.equal(h.nodes['measurements-page'].textContent, '2 / 2');
  assert.match(h.text('measurements'), /path-9/);
  assert.equal(h.nodes['measurements-prev'].disabled, false);
  h.key(37);
  assert.equal(h.nodes['measurements-prev'].tagName, 'BUTTON');
});

test('samples arriving during initial asynchronous load merge once and respect the cap', () => {
  const saved = Array.from({ length: 99 }, (_, i) => ({ name: 'saved-' + i, value: i, outcome: null }));
  const h = harness(null, saved);
  h.nodes['status-button'].click();
  h.key(40);
  const buckets = metricBuckets(h);
  assert.equal(buckets.find(bucket => bucket.path === 'legacy-import').totalSamples, 99);
  assert(buckets.some(bucket => bucket.path === 'Eingabeverzögerung'));
});

test('input samples distinguish selected variant, size, idle and writing phases', () => {
  const h = harness(null);
  h.nodes.variant.value = 'B';
  h.nodes.rows.value = '50000';
  h.nodes.rows.value = '60';
  h.nodes['status-button'].click();
  h.key(40);
  h.state.holdInitialize = true;
  h.nodes.initialize.click();
  h.key(40);
  h.state.finishInitialize(null, { phase: 'initialized' });
  assert(metricBuckets(h).some(bucket => bucket.variant === 'B/60/batch-100' &&
    bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung'));
  assert(metricBuckets(h).some(bucket => bucket.variant === 'B/60/batch-100' &&
    bucket.phase === 'write' && bucket.path === 'Eingabeverzögerung'));
});

test('batch profiles remain separate in recorded metric names', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.nodes.batch.value = '50';
  h.key(40);
  h.nodes.batch.value = '250';
  h.key(40);
  h.nodes.measure.click();
  assert(metricBuckets(h).some(bucket => bucket.variant === 'A/30/batch-50' &&
    bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung'));
  assert(metricBuckets(h).some(bucket => bucket.variant === 'A/30/batch-250' &&
    bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung'));
  assert(!metricBuckets(h).some(bucket => bucket.variant === 'A/30/batch-100' &&
    bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung'));
});

test('measurements retain active catalog variant and size when selectors differ', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.nodes.variant.value = 'B';
  h.nodes.rows.value = '60';
  h.key(40);
  h.nodes.measure.click();
  assert(metricBuckets(h).some(bucket => bucket.variant === 'A/30/batch-100' &&
    bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung'));
  assert(metricBuckets(h).some(bucket => bucket.variant === 'A/30/batch-100' &&
    bucket.phase === 'idle' && bucket.path === 'Öffnen'), JSON.stringify(metricBuckets(h)));
});

test('retired state disables measurement and stale state is rechecked', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.state.value = { retired: true, active: null, inactive: { db: 'A', id: 'a', cycle: 0 } };
  h.nodes.measure.click();
  assert.equal(h.nodes.status.textContent, 'GESTOPPT / FEHLER');
  assert.equal(h.nodes.measure.disabled, true);
  assert.equal(h.nodes.cancel.disabled, true);
});

test('retired cleanup recovery can be checked but cannot write or delete', () => {
  const h = harness({ retired: true, active: null, inactive: { db: 'A', id: 'a', cycle: 0 },
    locked: true, cleanupPending: { db: 'A', id: 'a' }, restartProof: null });
  h.nodes['status-button'].click();
  assert.equal(h.nodes.restart.disabled, false);
  assert.equal(h.nodes.cleanup.disabled, true);
  assert.equal(h.nodes.initialize.disabled, true);
  h.nodes.restart.click();
  assert.equal(h.state.restartCalls, 1);
});

test('cleanup confirmation is cancelled on blur and rejects a changed target', () => {
  const s = active();
  s.inactive = { db: 'A', id: 'old', cycle: 0 };
  s.restartProof = { confirmed: true };
  const h = harness(s);
  h.nodes['status-button'].click();
  h.nodes.cleanup.click();
  h.nodes.variant.focus();
  h.nodes.cleanup.click();
  assert.equal(h.state.removes, 0);
  h.state.value.inactive = { db: 'A', id: 'changed', cycle: 1 };
  h.nodes.cleanup.click();
  assert.equal(h.state.removes, 0);
  assert.equal(h.nodes.status.textContent, 'GESTOPPT / FEHLER');
});

test('remote arrows can switch from B back to A', () => {
  const h = harness(null);
  h.nodes.variant.focus();
  h.key(39);
  assert.equal(h.nodes.variant.value, 'B');
  h.key(37);
  assert.equal(h.nodes.variant.value, 'A');
});

test('retired cleanup simulations leave safe controls and allow recovery after deletion', () => {
  for (const fault of ['cleanup', 'cleanupAfterDelete']) {
    const retired = { variant: 'B', rows: 30, retired: true, active: null,
      inactive: { db: 'B', id: 'b', cycle: 0 }, locked: false,
      restartProof: { inactiveId: 'b', confirmed: true } };
    const h = harness(retired);
    h.nodes['status-button'].click();
    h.nodes.fault.value = fault;
    h.nodes.cleanup.click();
    h.nodes.cleanup.click();
    assert.equal(h.nodes.status.textContent, 'GESTOPPT / FEHLER');
    assert.equal(h.nodes.measure.disabled, true);
    if (fault === 'cleanupAfterDelete') {
      assert.equal(h.nodes.cleanup.disabled, true);
      assert.equal(h.nodes.restart.disabled, false);
      h.nodes.restart.click();
      assert.equal(h.state.value, null);
      assert.equal(h.nodes.initialize.disabled, false);
    } else {
      assert.equal(h.state.removes, 0);
      assert.equal(h.nodes.cleanup.disabled, false);
    }
  }
});

test('remote can start A after retired B is confirmed and cleaned up', () => {
  const h = harness({ variant: 'B', rows: 30, retired: true, active: null,
    inactive: { db: 'B', id: 'b', cycle: 0 }, locked: false,
    restartProof: { inactiveId: 'b', confirmed: true } });
  h.nodes.variant.value = 'B';
  h.nodes['status-button'].click();
  h.nodes.cleanup.click();
  h.nodes.cleanup.click();
  assert.equal(h.state.value, null);
  h.nodes.variant.focus();
  h.key(37);
  assert.equal(h.nodes.variant.value, 'A');
  h.nodes.initialize.click();
  assert.equal(h.state.value.variant, 'A');
});

test('30 is the conservative UI default and 50,000 remains selectable with pending recovery', () => {
  const h = harness(null);
  assert.equal(h.nodes.rows.value, '30');
  h.state.pending = true;
  h.state.pendingCandidate = { valid: true, target: { id: 'candidate', db: 'A' } };
  h.nodes['status-button'].click();
  assert.equal(h.nodes.restart.disabled, false);
  assert.equal(h.nodes.initialize.disabled, true);
  assert.equal(h.nodes.exchange.disabled, true);
  h.nodes.restart.click();
  assert.equal(h.state.restartCalls, 1);
});

test('empty markerless pending candidate requires explicit double confirmation', () => {
  for (const prior of [null, active()]) {
    const h = harness(prior);
    h.state.pending = true;
    h.state.pendingCandidate = { valid: true, markerMissing: true, empty: true,
      target: { id: 'candidate', db: 'A', cycle: 1 } };
    h.nodes['status-button'].click();
    assert.equal(h.nodes.cleanup.disabled, false);
    assert.equal(h.nodes.initialize.disabled, true);
    assert.equal(h.nodes.exchange.disabled, true);
    h.nodes.cleanup.click();
    assert.equal(h.state.emptyClears, undefined);
    assert.match(h.nodes.result.textContent, /Kein Katalog wird gelöscht/);
    h.nodes.cleanup.click();
    assert.equal(h.state.emptyClears, 1);
    assert.equal(h.state.pending, false);
  }
});

test('quota details and primary failure survive inventory refresh with or without measurement save failure', () => {
  for (const saveFailure of [false, true]) {
    const h = harness(null);
    h.nodes.variant.value = 'B';
    h.nodes.rows.value = '50000';
    h.nodes['status-button'].click();
    h.state.holdInitialize = true;
    h.nodes.initialize.click();
    h.state.pending = true;
    h.state.pendingCandidate = { valid: true, committedCount: 1300,
      target: { variant: 'B', count: 50000 } };
    if (saveFailure) h.state.saveError = { code: 'MEASUREMENT_SAVE_FAILED' };
    h.state.finishInitialize({ code: 'NATIVE_QUOTA' });
    const result = h.nodes.result.textContent;
    assert.match(result, /NATIVE_QUOTA/);
    assert.match(result, /Variante B, Stufe 50000, letzte Phase write/);
    assert.match(result, /Kandidatenmarker: 1300\/50000/);
    assert.match(result, /nicht vollverifiziert/);
    assert.match(result, /Unklarer Schreib-\/Löschzustand/);
    if (saveFailure) assert.match(result, /Messwerte nicht gesichert: MEASUREMENT_SAVE_FAILED/);
    else assert.doesNotMatch(result, /Messwerte nicht gesichert/);
    assert.equal(h.nodes.result.className, 'error');
  }
});

test('primary failure remains visible when inventory and measurement storage both fail', () => {
  const h = harness(null);
  h.nodes.rows.value = '50000';
  h.nodes['status-button'].click();
  h.state.holdInitialize = true;
  h.nodes.initialize.click();
  h.state.inspectError = { code: 'INSPECT_FAILED' };
  h.state.saveError = { code: 'SAVE_FAILED' };
  h.state.finishInitialize({ code: 'SIMULATED_QUOTA' });
  assert.match(h.nodes.result.textContent, /SIMULATED_QUOTA/);
  assert.match(h.nodes.result.textContent, /Variante A, Stufe 50000, letzte Phase write/);
  assert.match(h.nodes.result.textContent, /Kandidatenmarker nicht verfügbar/);
  assert.match(h.nodes.result.textContent, /Bestandsprüfung fehlgeschlagen: INSPECT_FAILED/);
  assert.match(h.nodes.result.textContent, /Messwerte nicht gesichert: SAVE_FAILED/);
  assert.equal(h.nodes.initialize.disabled, true);
});

test('ordinary failures remain visible and later explicit status clears the error style', () => {
  const h = harness(null);
  h.nodes['status-button'].click();
  h.state.holdInitialize = true;
  h.nodes.initialize.click();
  h.state.finishInitialize({ code: 'IDB_TRANSACTION_ABORTED' });
  assert.match(h.nodes.result.textContent, /IDB_TRANSACTION_ABORTED/);
  assert.equal(h.nodes.result.className, 'error');
  h.nodes['status-button'].click();
  assert.doesNotMatch(h.nodes.result.textContent, /IDB_TRANSACTION_ABORTED/);
  assert.equal(h.nodes.result.className, '');
});

test('asynchronous measurement failure preserves the primary error and rejects unrelated quota evidence', () => {
  const h = harness(null);
  h.nodes.variant.value = 'B';
  h.nodes['status-button'].click();
  h.state.holdInitialize = true;
  h.nodes.initialize.click();
  h.state.pending = true;
  h.state.pendingCandidate = { valid: true, committedCount: 1300,
    target: { variant: 'A', count: 50000 } };
  h.state.holdSave = true;
  h.state.finishInitialize({ code: 'NATIVE_QUOTA' });
  assert.match(h.nodes.result.textContent, /NATIVE_QUOTA/);
  h.state.finishSave({ code: 'SAVE_FAILED' });
  assert.match(h.nodes.result.textContent, /NATIVE_QUOTA/);
  assert.match(h.nodes.result.textContent, /Kandidatenmarker nicht verfügbar/);
  assert.doesNotMatch(h.nodes.result.textContent, /1300\/50000/);
  assert.match(h.nodes.result.textContent, /Messwerte nicht gesichert: SAVE_FAILED/);
});
