'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../app/owner-ui.js'), 'utf8');

function harness(options = {}) {
  const calls = [];
  const timers = [];
  const events = {};
  const rows = options.saved || [];
  const removals = [];
  const instance = '0123456789abcdef0123456789abcdef';
  let metricFinishes = 0;
  let metricIncarnation = 0;
  const nodes = {};
  const ids = ['rows', 'prepare', 'checkpoint', 'reload', 'quick', 'verify', 'lab-cleanup', 'recover', 'metrics-refresh',
    'cancel', 'metric-run', 'metric-remove', 'metric-confirm',
    'status', 'list', 'metrics', 'capacity'];
  let time = 0;
  const document = {
    activeElement: null,
    getElementById(id) { return nodes[id]; },
    createElement(tag) { return element('', tag.toUpperCase()); },
    querySelectorAll() {
      return ['rows', 'prepare', 'checkpoint', 'reload', 'quick', 'verify', 'lab-cleanup', 'recover',
        'metrics-refresh', 'cancel', 'metric-remove'].map(id => nodes['owner-' + id]);
    },
    addEventListener(name, callback) { events[name] = callback; }
  };
  function element(id, tag = 'BUTTON') {
    const node = {
      id, tagName: tag, disabled: false, value: '30', children: [], textContent: '',
      get firstChild() { return this.children[0]; },
      appendChild(child) {
        this.children.push(child);
        if (this.tagName === 'SELECT' && this.selectedIndex < 0) this.selectedIndex = 0;
      },
      removeChild(child) {
        this.children.splice(this.children.indexOf(child), 1);
        if (this.tagName === 'SELECT' && this.selectedIndex >= this.children.length) {
          this.selectedIndex = this.children.length ? 0 : -1;
        }
      },
      focus() {
        const old = document.activeElement;
        if (old && old !== this && old.onblur) old.onblur();
        document.activeElement = this;
      }
    };
    if (tag === 'SELECT') {
      node.selectedIndex = -1;
      Object.defineProperty(node, 'options', { get() { return this.children; } });
      Object.defineProperty(node, 'value', {
        get() { return this.selectedIndex < 0 ? '' : this.options[this.selectedIndex].value; },
        set(value) { this.selectedIndex = this.options.findIndex(item => item.value === value); }
      });
    }
    return node;
  }
  for (const id of ids) nodes['owner-' + id] = element('owner-' + id,
    id === 'metric-run' ? 'SELECT' : 'BUTTON');
  document.activeElement = nodes['owner-quick'];
  const snapshot = { active: 'B', phase: 'idle', revision: 1 };
  function Owner() {}
  Owner.prototype.close = function () { calls.push(['close']); };
  Owner.prototype.cancel = function (callback) {
    calls.push(['cancel']);
    if (options.holdCancel) { options.finishCancel = callback; return; }
    callback(null, options.cancelSummary || {
      settled: true, aborted: true, ambiguous: false, publicationCommitted: false
    });
  };
  for (const name of ['open', 'create', 'snapshot', 'readFirstPage', 'reserveWrite',
    'writeBatch', 'verifyCandidate', 'switchPointer', 'verifyRestart',
    'saveRestartCheckpoint', 'recover', 'release', 'verifyForLabCleanup',
    'reserveLabCleanup', 'cleanupBatch', 'finishCleanup']) {
    Owner.prototype[name] = function (...args) {
      const callback = args.pop();
      calls.push([name, ...args]);
      if (options.hold === name) { options.complete = callback; return; }
      if (options.error && options.error.method === name) {
        callback({ code: options.error.code }); return;
      }
      if (name === 'snapshot') callback(null, snapshot);
      else if (name === 'readFirstPage') callback(null, {
        records: [{ key: 1, value: 'fixture-1' }], recordsVisited: 1,
        metadata: { count: 1 }
      });
      else if (name === 'verifyRestart') callback(null, { count: 30 });
      else if (name === 'verifyForLabCleanup') callback(null, {
        count: 30, inactive: 'A', inactiveGenerationId: instance, exchangeId: instance
      });
      else if (name === 'saveRestartCheckpoint') callback(null, {
        checkpointId: '0123456789abcdef0123456789abcdef'
      });
      else callback(null, { active: 'B', target: 'A', phase: 'writing', revision: 2 });
    };
  }
  const metrics = {
    limit: 64,
    begin(record, callback) {
      if (options.capacity) { callback({ code: 'METRICS_CAPACITY' }); return; }
      function complete(error) {
        if (error) { callback(error); return; }
        metricIncarnation += 1;
        const saved = JSON.parse(JSON.stringify(record));
        if (!options.legacy) {
          saved.incarnation = metricIncarnation;
          saved.instance = instance;
        }
        rows.push(saved);
        callback(null, options.reservation || (options.legacy ? { id: record.id, legacy: true } :
          { id: record.id, incarnation: metricIncarnation, instance }));
      }
      if (options.holdMetricBegin) { options.finishBegin = complete; return; }
      complete();
    },
    finish(record, callback) {
      metricFinishes += 1;
      if (options.holdMetricFinish) { options.finishMetric = callback; return; }
      if (options.metricError) { callback({ code: 'METRICS_ABORTED' }); return; }
      rows[rows.findIndex(row => row.id === record.id)] = JSON.parse(JSON.stringify(record));
      callback(null);
    },
    read(callback) {
      const snapshot = JSON.parse(JSON.stringify(rows));
      if (options.holdMetricRead) { options.finishRead = () => callback(null, snapshot); return; }
      callback(null, snapshot);
    },
    remove(id, expected, callback) {
      removals.push({ id, expected: JSON.parse(JSON.stringify(expected)) });
      function complete(error) {
        if (error) { callback(error); return; }
        const index = rows.findIndex(row => row.id === id);
        if (index < 0 || JSON.stringify(rows[index]) !== JSON.stringify(expected)) {
          callback({ code: 'METRICS_RUN_INVALID' });
          return;
        }
        rows.splice(index, 1);
        callback(null, true);
      }
      if (options.holdMetricRemove) { options.finishRemove = complete; return; }
      complete();
    }
  };
  const window = {
    Phase6C2FencedIDB: { Owner, fixtureRecord: key => ({ key, value: 'fixture-' + key }) },
    Phase6C2OwnerMetrics: metrics,
    setTimeout(callback, delay) {
      const timer = { callback, delay: delay || 0, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimeout(timer) { if (timer) timer.cleared = true; },
    addEventListener(name, callback) { events[name] = callback; },
    location: { reload() { calls.push(['reload']); } },
    performance: options.noClock ? null : { now() { return ++time; } }
  };
  vm.runInNewContext(source, { window, document });
  return {
    calls, rows, nodes, events, removals,
    click(id) { const node = nodes['owner-' + id]; if (!node.disabled && node.onclick) node.onclick(); },
    flush() {
      let index;
      while ((index = timers.findIndex(timer => !timer.cleared && timer.delay === 0)) !== -1) {
        timers.splice(index, 1)[0].callback();
      }
    },
    expire() {
      const timer = timers.find(item => !item.cleared && item.delay === 900000);
      assert(timer, '15 minute action deadline exists');
      timer.cleared = true;
      timer.callback();
    },
    metricFinishes() { return metricFinishes; }
  };
}

test('owner UI starts inert and quick read only opens/snapshots/reads bounded page', () => {
  const h = harness();
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.rows, []);
  h.click('quick');
  assert.deepEqual(h.calls.map(call => call[0]), ['open', 'snapshot', 'readFirstPage', 'close']);
  assert.equal(h.calls[2][2], 49);
  assert.equal(h.nodes['owner-list'].children.length, 1);
  assert.equal(h.nodes['owner-quick'].disabled, true, 'wait for usable timer before another action');
  h.flush();
  assert.equal(h.nodes['owner-quick'].disabled, false);
  assert.equal(h.rows[0].status, 'complete');
  assert.equal(h.rows[0].incarnation, 1, 'identity token returned by begin is retained for finish');
  assert.equal(h.rows[0].instance, '0123456789abcdef0123456789abcdef');
  assert.equal(h.rows[0].missing, '');
  assert(h.rows[0].usableMs >= h.rows[0].firstListMs);
  assert(h.rows[0].firstListMs >= h.rows[0].openMs);
});

test('preparation batches then fully verifies and publishes; quick requires new document', () => {
  const h = harness();
  h.nodes['owner-rows'].value = '60';
  h.click('prepare');
  h.flush();
  assert.deepEqual(h.calls.map(call => call[0]),
    ['open', 'snapshot', 'reserveWrite', 'writeBatch', 'writeBatch', 'verifyCandidate',
      'switchPointer', 'close']);
  assert.deepEqual(h.calls.filter(call => call[0] === 'writeBatch').map(call => call[2].length),
    [50, 10]);
  assert.equal(h.nodes['owner-quick'].disabled, true);
  h.click('quick');
  assert.equal(h.rows.length, 1);
  const reopened = harness({ saved: h.rows });
  assert.equal(reopened.nodes['owner-quick'].disabled, false);
  reopened.click('quick');
  reopened.flush();
  assert.equal(reopened.rows.length, 2);
  assert.equal(reopened.rows[0].path, 'prepare');
});

test('checkpoint is an explicit measured action and exposes no cleanup operation', () => {
  const h = harness();
  h.click('checkpoint');
  h.flush();
  assert.deepEqual(h.calls.map(call => call[0]),
    ['open', 'snapshot', 'saveRestartCheckpoint', 'close']);
  assert.equal(h.rows[0].path, 'checkpoint');
  assert.match(h.nodes['owner-status'].textContent, /Kein Prozessneustartnachweis/);
  assert(!h.calls.some(call => call[0] === 'reserveCleanup'));
});

test('laboratory cleanup requires a fresh scan and separate confirmation; Back and blur cancel', () => {
  const h = harness();
  h.click('lab-cleanup');
  assert.deepEqual(h.calls.map(call => call[0]), ['open', 'snapshot', 'verifyForLabCleanup']);
  assert.match(h.nodes['owner-status'].textContent, /Rückfallkatalog A.*Wechsel.*unbestätigt/);
  h.events.keydown({ keyCode: 10009, preventDefault() {} });
  h.flush();
  assert(!h.calls.some(call => call[0] === 'reserveLabCleanup'));
  h.calls.length = 0;
  h.click('lab-cleanup');
  h.nodes['owner-lab-cleanup'].onblur();
  h.flush();
  assert(!h.calls.some(call => call[0] === 'reserveLabCleanup'));
  h.calls.length = 0;
  h.click('lab-cleanup');
  h.click('lab-cleanup');
  h.flush();
  assert.deepEqual(h.calls.map(call => call[0]), [
    'open', 'snapshot', 'verifyForLabCleanup', 'reserveLabCleanup',
    'cleanupBatch', 'finishCleanup', 'close'
  ]);
  assert.equal(h.rows[h.rows.length - 1].path, 'lab-cleanup-no-restart');
  assert.match(h.nodes['owner-status'].textContent, /Kein Neustartnachweis/);
});

test('laboratory cleanup fails safely on quota and reservation errors without retry', () => {
  for (const method of ['verifyForLabCleanup', 'reserveLabCleanup', 'cleanupBatch', 'finishCleanup']) {
    const h = harness({ error: { method, code: 'QUOTA_SIMULATED' } });
    h.click('lab-cleanup');
    if (method !== 'verifyForLabCleanup') h.click('lab-cleanup');
    h.flush();
    assert.match(h.nodes['owner-status'].textContent, /QUOTA_SIMULATED.*Löschbatches.*Kein Neustartnachweis/);
    assert.equal(h.calls.filter(call => call[0] === method).length, 1);
    if (method === 'verifyForLabCleanup' || method === 'reserveLabCleanup') {
      assert(!h.calls.some(call => call[0] === 'cleanupBatch'));
    }
    assert(!h.calls.some(call => call[0] === 'switchPointer'));
    assert.equal(h.rows[0].status, 'error');
  }
});

test('cancel and deadline invalidate late laboratory cleanup callbacks', () => {
  for (const method of ['verifyForLabCleanup', 'reserveLabCleanup', 'cleanupBatch', 'finishCleanup']) {
    for (const timeout of [false, true]) {
      const options = { hold: method };
      const h = harness(options);
      h.click('lab-cleanup');
      if (method !== 'verifyForLabCleanup') h.click('lab-cleanup');
      if (timeout) h.expire();
      else h.click('cancel');
      h.flush();
      assert.match(h.nodes['owner-status'].textContent, /Laborbereinigung unterbrochen.*Löschbatches/);
      const calls = h.calls.length;
      options.complete(null, { active: 'B', target: 'A', revision: 3 });
      h.flush();
      assert.equal(h.calls.length, calls, 'late transaction callback must not continue cleanup');
      assert.equal(h.nodes['owner-prepare'].disabled, false);
      assert.equal(h.rows[0].status, 'error');
    }
  }
  const full = harness({ capacity: true });
  full.click('lab-cleanup');
  full.flush();
  assert(!full.calls.some(call => call[0] === 'open'), 'full measurement store blocks cleanup');
});

test('missing DB and stale page fail closed without creation or automatic recovery', () => {
  for (const failure of [
    { method: 'open', code: 'DB_NOT_INITIALIZED' },
    { method: 'readFirstPage', code: 'READ_SNAPSHOT_INVALID' }
  ]) {
    const h = harness({ error: failure });
    h.click('quick');
    h.flush();
    assert.equal(h.nodes['owner-list'].children.length, 0);
    assert.match(h.nodes['owner-status'].textContent, /GESPERRT/);
    assert.equal(h.rows[0].error, failure.code);
    assert.match(h.rows[0].missing, /first-list/);
    assert(!h.calls.some(call => ['create', 'verifyRestart', 'recover'].includes(call[0])));
    assert.equal(h.nodes['owner-verify'].disabled, false);
  }
});

test('full metric capacity stops before opening catalog and preserves earlier runs', () => {
  const saved = [{ id: 'existing', path: 'quick-read' }];
  const h = harness({ capacity: true, saved });
  h.click('quick');
  h.flush();
  assert.deepEqual(h.calls, []);
  assert.deepEqual(saved, [{ id: 'existing', path: 'quick-read' }]);
  assert.match(h.nodes['owner-status'].textContent, /METRICS_CAPACITY/);
});

test('unload ignores late callbacks; missing clock and metric failures remain explicit', () => {
  const options = { hold: 'readFirstPage' };
  const h = harness(options);
  h.click('quick');
  h.events.beforeunload();
  options.complete(null, { records: [{ key: 1 }], metadata: { count: 1 } });
  h.flush();
  assert.equal(h.nodes['owner-list'].children.length, 0);
  assert.equal(h.rows[0].status, 'pending', 'interrupted run is retained, not falsely completed');
  const noClock = harness({ noClock: true, metricError: true });
  noClock.click('quick');
  noClock.flush();
  assert.equal(noClock.rows[0].status, 'pending');
  assert.match(noClock.nodes['owner-status'].textContent, /METRICS_ABORTED/);
  const missing = harness({ noClock: true });
  missing.click('quick');
  missing.flush();
  assert.equal(missing.rows[0].openMs, null);
  assert.equal(missing.rows[0].missing, 'open;first-list;usable;');
});

test('verification proof is discarded; recovery needs confirmation, Back and blur cancel it', () => {
  const h = harness();
  h.click('verify');
  h.flush();
  assert.deepEqual(h.calls.map(call => call[0]), ['open', 'snapshot', 'verifyRestart', 'close']);
  h.calls.length = 0;
  h.click('recover');
  assert.deepEqual(h.calls, []);
  h.events.keydown({ keyCode: 10009, preventDefault() {} });
  h.click('recover');
  assert.deepEqual(h.calls, []);
  h.nodes['owner-recover'].onblur();
  h.click('recover');
  assert.deepEqual(h.calls, []);
  h.click('recover');
  h.flush();
  assert.deepEqual(h.calls.map(call => call[0]),
    ['open', 'snapshot', 'recover', 'release', 'saveRestartCheckpoint',
      'verifyRestart', 'close']);
});

test('cancel waits for owned transaction settlement, invalidates late callbacks, and preserves committed publication truth', () => {
  const held = { hold: 'readFirstPage', holdCancel: true };
  const pending = harness(held);
  pending.click('quick');
  assert.equal(pending.nodes['owner-cancel'].disabled, false);
  pending.click('cancel');
  assert.equal(pending.nodes['owner-prepare'].disabled, true, 'do not unlock before settlement');
  assert.match(pending.nodes['owner-status'].textContent, /Warte auf Settlement/);
  assert.deepEqual(pending.calls.map(call => call[0]),
    ['open', 'snapshot', 'readFirstPage', 'cancel']);
  held.complete(null, { records: [{ key: 1, value: 'late' }], metadata: { count: 1 } });
  assert.equal(pending.nodes['owner-list'].children.length, 0, 'late callback cannot render');
  held.finishCancel(null, { settled: true, aborted: true, ambiguous: false, publicationCommitted: false });
  pending.flush();
  assert.equal(pending.nodes['owner-prepare'].disabled, false);
  assert.match(pending.nodes['owner-status'].textContent, /ABGEBROCHEN/);
  assert.equal(pending.rows[0].error, 'ACTION_CANCELLED');

  const committedOptions = { hold: 'switchPointer', cancelSummary: {
    settled: true, aborted: false, ambiguous: false, publicationCommitted: true
  } };
  const committed = harness(committedOptions);
  committed.nodes['owner-rows'].value = '30';
  committed.click('prepare');
  committed.click('cancel');
  committedOptions.complete(null, { active: 'A', phase: 'idle', revision: 3 });
  committed.flush();
  assert.match(committed.nodes['owner-status'].textContent, /VERÖFFENTLICHT/);
  assert.equal(committed.rows[0].status, 'complete');
  assert.equal(committed.rows[0].error, 'PUBLICATION_COMMITTED');
});

test('15 minute timeout requests cancellation and does not unlock until settlement', () => {
  const options = { hold: 'verifyRestart', holdCancel: true };
  const h = harness(options);
  h.click('verify');
  h.expire();
  assert.equal(h.nodes['owner-prepare'].disabled, true);
  assert.match(h.nodes['owner-status'].textContent, /15-MINUTEN-LIMIT.*AUSGANG UNGEWISS/);
  options.complete(null, { count: 30 });
  options.finishCancel(null, {
    settled: true, aborted: true, ambiguous: false, publicationCommitted: false
  });
  h.flush();
  assert.equal(h.nodes['owner-prepare'].disabled, false);
  assert.match(h.nodes['owner-status'].textContent, /ACTION_TIMEOUT/);
});

test('blocked metric reservation exposes only safe navigation at deadline until late settlement', () => {
  const options = { holdMetricBegin: true, saved: [metricRow('old', 'complete', 12)] };
  const h = harness(options);
  h.click('metrics-refresh');
  h.click('quick');
  h.expire();
  assert.match(h.nodes['owner-status'].textContent, /AUSGANG UNGEWISS/);
  for (const id of ['quick', 'prepare', 'checkpoint', 'verify', 'recover', 'cancel', 'metric-remove']) {
    assert.equal(h.nodes['owner-' + id].disabled, true, id + ' stays fenced');
  }
  for (const id of ['reload', 'metrics-refresh', 'metric-run', 'rows']) {
    assert.equal(h.nodes['owner-' + id].disabled, false, id + ' remains available');
  }
  h.click('metrics-refresh');
  assert.equal(h.nodes['owner-metric-run'].value, 'old');
  assert.equal(h.nodes['owner-metric-remove'].disabled, true);
  h.click('quick');
  h.click('metric-remove');
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.removals, []);
  h.click('reload');
  assert.deepEqual(h.calls, [['reload']]);
  options.finishBegin();
  h.flush();
  assert.equal(h.nodes['owner-quick'].disabled, false, 'late reservation settlement releases fence');
  assert.equal(h.rows[1].error, 'ACTION_TIMEOUT');
  assert.equal(h.rows[1].incarnation, 1);
  assert.equal(h.rows[1].instance, '0123456789abcdef0123456789abcdef');
  assert(!h.calls.some(call => call[0] === 'open'), 'cancelled action never opens catalog');
});

test('blocked open remains fenced while allowing reload, then settles without a late catalog callback', () => {
  const options = { hold: 'open', holdCancel: true };
  const h = harness(options);
  h.click('prepare');
  h.expire();
  assert.match(h.nodes['owner-status'].textContent, /AUSGANG UNGEWISS/);
  assert.equal(h.nodes['owner-reload'].disabled, false);
  assert.equal(h.nodes['owner-metrics-refresh'].disabled, false);
  assert.equal(h.nodes['owner-prepare'].disabled, true);
  assert.equal(h.nodes['owner-recover'].disabled, true);
  assert.equal(h.nodes['owner-metric-remove'].disabled, true);
  h.click('verify');
  options.complete(null);
  assert(!h.calls.some(call => call[0] === 'snapshot'));
  options.finishCancel(null, { settled: true, aborted: true,
    ambiguous: false, publicationCommitted: false });
  h.flush();
  assert.equal(h.nodes['owner-verify'].disabled, false);
  assert.match(h.nodes['owner-status'].textContent, /ACTION_TIMEOUT/);
  assert(!h.calls.some(call => call[0] === 'snapshot'));
});

test('manual cancellation still exposes safe navigation at original deadline if settlement hangs', () => {
  const options = { hold: 'open', holdCancel: true };
  const h = harness(options);
  h.click('quick');
  h.click('cancel');
  assert.equal(h.nodes['owner-reload'].disabled, true);
  h.expire();
  assert.equal(h.nodes['owner-reload'].disabled, false);
  assert.equal(h.nodes['owner-quick'].disabled, true);
  assert.match(h.nodes['owner-status'].textContent, /AUSGANG UNGEWISS/);
  options.finishCancel(null, { settled: true, aborted: true,
    ambiguous: false, publicationCommitted: false });
  assert.match(h.nodes['owner-status'].textContent, /ACTION_CANCELLED/);
});

test('late publication commit after deadline replaces unknown outcome with confirmed publication', () => {
  const options = { hold: 'switchPointer', holdCancel: true };
  const h = harness(options);
  h.click('prepare');
  h.expire();
  assert.match(h.nodes['owner-status'].textContent, /AUSGANG UNGEWISS/);
  assert.equal(h.nodes['owner-prepare'].disabled, true);
  options.complete(null, { active: 'A', phase: 'idle', revision: 3 });
  options.finishCancel(null, { settled: true, aborted: false,
    ambiguous: false, publicationCommitted: true });
  h.flush();
  assert.match(h.nodes['owner-status'].textContent, /PUBLICATION_COMMITTED/);
  assert.equal(h.rows[0].status, 'complete');
  assert.equal(h.nodes['owner-prepare'].disabled, false);
});

test('metric reservation fallback is explicit only for full verification and recovery', () => {
  const full = harness({ capacity: true });
  full.click('verify');
  full.flush();
  assert.deepEqual(full.calls.map(call => call[0]), ['open', 'snapshot', 'verifyRestart', 'close']);
  assert.match(full.nodes['owner-status'].textContent, /OHNE MESSWERT.*METRICS_CAPACITY/);
  assert.equal(full.rows.length, 0);
  assert.equal(full.metricFinishes(), 0, 'unrecorded action must not call metrics.finish');

  const recovery = harness({ capacity: true });
  recovery.click('recover');
  recovery.click('recover');
  recovery.flush();
  assert(recovery.calls.some(call => call[0] === 'recover'));
  assert.match(recovery.nodes['owner-status'].textContent, /OHNE MESSWERT.*METRICS_CAPACITY/);
  assert.equal(recovery.metricFinishes(), 0);

  const failed = harness({ capacity: true,
    error: { method: 'verifyRestart', code: 'RESTART_PROOF_FAILED' } });
  failed.click('verify');
  failed.flush();
  assert.match(failed.nodes['owner-status'].textContent,
    /OHNE MESSWERT.*METRICS_CAPACITY.*RESTART_PROOF_FAILED/);
  assert.equal(failed.metricFinishes(), 0);

  for (const id of ['quick', 'prepare']) {
    const stopped = harness({ capacity: true });
    stopped.click(id);
    assert.deepEqual(stopped.calls, [], id + ' is blocked when metric reservation fails');
    assert.equal(stopped.rows.length, 0);
  }
});

test('malformed reservation identity never starts quick or finishes an unidentifiable run', () => {
  const h = harness({ reservation: { incarnation: 1, instance: 'invalid' } });
  h.click('quick');
  h.flush();
  assert.deepEqual(h.calls, []);
  assert.equal(h.rows[0].status, 'pending');
  assert.equal(h.metricFinishes(), 0);
  assert.match(h.nodes['owner-status'].textContent,
    /METRICS_IDENTITY_INVALID.*Messlaufreservierung kann offen bleiben/);
});

test('legacy metric reservations finish without adding incompatible identity fields', () => {
  const normal = harness({ legacy: true });
  normal.click('quick');
  normal.flush();
  assert.equal(normal.rows[0].status, 'complete');
  assert(!('incarnation' in normal.rows[0]));
  assert(!('instance' in normal.rows[0]));

  const options = { legacy: true, holdMetricBegin: true };
  const cancelled = harness(options);
  cancelled.click('quick');
  cancelled.expire();
  options.finishBegin();
  cancelled.flush();
  assert.equal(cancelled.rows[0].error, 'ACTION_TIMEOUT');
  assert(!('incarnation' in cancelled.rows[0]));
  assert(!('instance' in cancelled.rows[0]));
  assert(!cancelled.calls.some(call => call[0] === 'open'));
});

test('late cancellation metric completion cannot overwrite a subsequent action status', () => {
  const options = { hold: 'readFirstPage', holdCancel: true, holdMetricFinish: true };
  const h = harness(options);
  h.click('quick');
  h.click('cancel');
  options.finishCancel(null, { settled: true, aborted: true,
    ambiguous: false, publicationCommitted: false });
  assert.equal(h.nodes['owner-prepare'].disabled, false);
  options.hold = 'verifyRestart';
  h.click('verify');
  const nextStatus = h.nodes['owner-status'].textContent;
  assert.match(nextStatus, /full-verification.*full-active-scan/);
  options.finishMetric({ code: 'METRICS_ABORTED' });
  assert.equal(h.nodes['owner-status'].textContent, nextStatus);
  options.complete({ code: 'RESTART_PROOF_FAILED' });
  h.flush();
});

test('late duplicate callback after a settled action cannot restart or overwrite it', () => {
  const options = { hold: 'readFirstPage' };
  const h = harness(options);
  h.click('quick');
  const page = { records: [{ key: 1, value: 'fixture-1' }], recordsVisited: 1,
    metadata: { count: 1 } };
  options.complete(null, page);
  h.flush();
  const status = h.nodes['owner-status'].textContent;
  const closes = h.calls.filter(call => call[0] === 'close').length;
  options.complete({ code: 'LATE_ERROR' });
  assert.equal(h.nodes['owner-status'].textContent, status);
  assert.equal(h.calls.filter(call => call[0] === 'close').length, closes);
});

test('quota/error boundaries distinguish pre-publication, publication abort, and unknown commit outcomes', () => {
  const before = harness({ error: { method: 'writeBatch', code: 'QUOTA_EXCEEDED' } });
  before.click('prepare');
  before.flush();
  assert.match(before.nodes['owner-status'].textContent,
    /QUOTA_EXCEEDED.*PRE_PUBLICATION_FAILURE.*vorherige aktive Zeiger bleibt bestehen/);
  assert(!before.nodes['owner-status'].textContent.includes('PUBLICATION_UNCERTAIN'));

  const during = harness({ error: { method: 'switchPointer', code: 'QUOTA_EXCEEDED' } });
  during.click('prepare');
  during.flush();
  assert.match(during.nodes['owner-status'].textContent,
    /QUOTA_EXCEEDED.*PUBLICATION_NOT_COMMITTED.*vorherige aktive Zeiger bleibt bestehen/);

  const unknown = harness({ error: {
    method: 'switchPointer', code: 'PUBLICATION_COMMIT_UNKNOWN'
  } });
  unknown.click('prepare');
  unknown.flush();
  assert.match(unknown.nodes['owner-status'].textContent, /PUBLICATION_UNCERTAIN/);
  assert(!unknown.nodes['owner-status'].textContent.includes('vorherige aktive Zeiger bleibt bestehen'));
});

function metricRow(id, status, incarnation) {
  return { id, incarnation, variant: 'fenced', phase: 'done', path: 'quick-read',
    status, openMs: 1, firstListMs: 2, usableMs: 3, error: '', missing: '' };
}

test('metric selection requires confirmation; remote Back, selection change and blur cancel it', () => {
  const saved = [metricRow('first', 'complete', 1), metricRow('second', 'error', 2),
    metricRow('unfinished', 'pending', 3)];
  const h = harness({ saved });
  h.click('metrics-refresh');
  const select = h.nodes['owner-metric-run'];
  assert.deepEqual(select.options.map(option => option.value), ['second', 'first']);
  select.value = 'first';
  h.nodes['owner-metric-remove'].focus();
  h.click('metric-remove');
  assert.match(h.nodes['owner-metric-confirm'].textContent, /first/);
  assert.equal(h.removals.length, 0);
  let prevented = false;
  h.events.keydown({ keyCode: 10009, preventDefault() { prevented = true; } });
  assert(prevented);
  h.click('metric-remove');
  assert.equal(h.removals.length, 0, 'Back requires a fresh confirmation');
  select.value = 'second';
  select.onchange();
  h.click('metric-remove');
  assert.equal(h.removals.length, 0, 'changing the selected run cancels confirmation');
  h.nodes['owner-verify'].focus();
  h.nodes['owner-metric-remove'].focus();
  h.click('metric-remove');
  assert.equal(h.removals.length, 0, 'blur cancels confirmation');
  h.click('metric-remove');
  assert.deepEqual(h.removals, [{ id: 'second', expected: metricRow('second', 'error', 2) }]);
  assert.deepEqual(saved.map(row => row.id), ['first', 'unfinished']);
  assert.deepEqual(select.options.map(option => option.value), ['first']);
});

test('in-flight metric removal blocks overlapping catalog actions and handles stale snapshot safely', () => {
  const saved = [metricRow('selected', 'complete', 7), metricRow('other', 'complete', 8)];
  const options = { saved, holdMetricRemove: true };
  const h = harness(options);
  h.click('metrics-refresh');
  h.nodes['owner-metric-run'].value = 'selected';
  h.click('metric-remove');
  h.click('metric-remove');
  assert.equal(h.removals.length, 1);
  assert.equal(h.nodes['owner-quick'].disabled, true);
  assert.equal(h.nodes['owner-metric-run'].disabled, true);
  assert.equal(h.nodes['owner-metric-remove'].disabled, true);
  assert.equal(h.nodes['owner-cancel'].disabled, true);
  h.click('quick');
  h.click('metric-remove');
  assert.deepEqual(h.calls, []);
  assert.equal(h.removals.length, 1);
  saved[0].incarnation = 9;
  options.finishRemove();
  assert.deepEqual(saved.map(row => row.id), ['selected', 'other']);
  assert.equal(h.nodes['owner-quick'].disabled, false);
  assert.equal(h.nodes['owner-metric-remove'].disabled, false);
  assert.equal(h.nodes['owner-metric-run'].value, 'selected');
  h.click('metric-remove');
  assert.equal(h.removals.length, 1, 'stale failure requires fresh confirmation');
  h.click('metric-remove');
  assert.equal(h.removals.length, 2);
  assert.equal(h.removals[1].expected.incarnation, 9);
  options.finishRemove();
  assert.deepEqual(saved.map(row => row.id), ['other']);
});

test('a stale metric read cannot re-enable controls or restore deleted selections during removal', () => {
  const saved = [metricRow('selected', 'complete', 1)];
  const options = { saved, holdMetricRemove: true };
  const h = harness(options);
  h.click('metrics-refresh');
  options.holdMetricRead = true;
  h.click('metrics-refresh');
  const completeStaleRead = options.finishRead;
  h.click('metric-remove');
  h.click('metric-remove');
  completeStaleRead();
  assert.equal(h.nodes['owner-metric-remove'].disabled, true);
  assert.equal(h.nodes['owner-metric-run'].disabled, true);
  options.holdMetricRead = false;
  options.finishRemove();
  assert.equal(h.rows.length, 0);
  assert.equal(h.nodes['owner-metric-run'].options.length, 0);
  assert.equal(h.nodes['owner-metric-remove'].disabled, true);
});
