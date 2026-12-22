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
  const nodes = {};
  const ids = ['rows', 'prepare', 'reload', 'quick', 'verify', 'recover', 'metrics-refresh',
    'status', 'list', 'metrics', 'capacity'];
  let time = 0;
  const document = {
    activeElement: null,
    getElementById(id) { return nodes[id]; },
    createElement() { return element(''); },
    querySelectorAll() {
      return ids.slice(0, 7).map(id => nodes['owner-' + id]);
    },
    addEventListener(name, callback) { events[name] = callback; }
  };
  function element(id) {
    return {
      id, disabled: false, value: '30', children: [], textContent: '',
      get firstChild() { return this.children[0]; },
      appendChild(child) { this.children.push(child); },
      removeChild(child) { this.children.splice(this.children.indexOf(child), 1); },
      focus() { document.activeElement = this; }
    };
  }
  for (const id of ids) nodes['owner-' + id] = element('owner-' + id);
  document.activeElement = nodes['owner-quick'];
  const snapshot = { active: 'B', phase: 'idle', revision: 1 };
  function Owner() {}
  Owner.prototype.close = function () { calls.push(['close']); };
  for (const name of ['open', 'create', 'snapshot', 'readFirstPage', 'reserveWrite',
    'writeBatch', 'verifyCandidate', 'switchPointer', 'verifyRestart', 'recover', 'release']) {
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
      else callback(null, { active: 'B', target: 'A', phase: 'writing', revision: 2 });
    };
  }
  const metrics = {
    limit: 64,
    begin(record, callback) {
      if (options.capacity) { callback({ code: 'METRICS_CAPACITY' }); return; }
      rows.push(JSON.parse(JSON.stringify(record)));
      callback(null);
    },
    finish(record, callback) {
      if (options.metricError) { callback({ code: 'METRICS_ABORTED' }); return; }
      rows[rows.findIndex(row => row.id === record.id)] = JSON.parse(JSON.stringify(record));
      callback(null);
    },
    read(callback) { callback(null, JSON.parse(JSON.stringify(rows))); }
  };
  const window = {
    Phase6C2FencedIDB: { Owner, fixtureRecord: key => ({ key, value: 'fixture-' + key }) },
    Phase6C2OwnerMetrics: metrics,
    setTimeout(callback) { timers.push(callback); },
    addEventListener(name, callback) { events[name] = callback; },
    location: { reload() { calls.push(['reload']); } },
    performance: options.noClock ? null : { now() { return ++time; } }
  };
  vm.runInNewContext(source, { window, document });
  return {
    calls, rows, nodes, events,
    click(id) { const node = nodes['owner-' + id]; if (!node.disabled) node.onclick(); },
    flush() { while (timers.length) timers.shift()(); }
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
    ['open', 'snapshot', 'recover', 'release', 'verifyRestart', 'close']);
});
