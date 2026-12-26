'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Controller = require('../js/maintenance-controller');

function harness(initial, custom) {
  const values = Object.assign({}, initial);
  const calls = { entry: 0, preflight: 0, deletion: 0 };
  const timers = new Map(), states = [], completed = [];
  let next = 0, entry, preflight, request;
  const storage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(values, k) ? values[k] : null; },
    setItem(k, v) { values[k] = String(v); },
    removeItem(k) { delete values[k]; }
  };
  const options = Object.assign({
    storage,
    indexedDB: { deleteDatabase(name) { calls.deletion++; assert.equal(name, 'streamx-catalog-v1'); request = {}; return request; } },
    enterMaintenance(cb) { calls.entry++; entry = cb; },
    preflight(cb) { calls.preflight++; preflight = cb; },
    setTimeout(cb) { const id = ++next; timers.set(id, cb); return id; },
    clearTimeout(id) { timers.delete(id); },
    onState(s) { states.push(s); }
  }, custom);
  const c = Controller.create(options);
  return {
    c, values, storage, calls, states, completed,
    start() { return c.start(true, s => completed.push(s)); },
    entry(e) { entry(e); },
    preflight(e, v) { preflight(e, v); },
    request() { return request; },
    timeout() { const fn = Array.from(timers.values())[0]; assert(fn); fn(); }
  };
}
function deleting(h) {
  assert.equal(h.start(), true);
  h.entry(null);
  h.preflight(null, 'fictional-source');
  assert.equal(h.c.status().phase, 'pending');
}
test('one confirmed activation fences, retains exact source, and completes only on native success', () => {
  const h = harness({ streamx_playlist_url: 'old', streamx_resume_v1: 'resume', settings: 'settings' });
  assert.equal(h.c.start(false, () => {}), false);
  deleting(h);
  assert.deepEqual(h.calls, { entry: 1, preflight: 1, deletion: 1 });
  assert.equal(h.values.streamx_playlist_url, 'fictional-source');
  assert.equal(h.values.streamx_maintenance_v1, 'pending');
  assert.equal(h.start(), false);
  h.request().onsuccess();
  assert.deepEqual(h.c.status(), { phase: 'complete', code: 'COMPLETE', restartSafe: true });
  assert.equal(h.values.streamx_maintenance_v1, 'complete');
  assert.equal(h.values.streamx_resume_v1, 'resume');
  assert.equal(h.values.settings, 'settings');
  assert.equal(h.completed.length, 1);
  h.request().onerror(); h.request().onsuccess();
  assert.equal(h.completed.length, 1);
  assert(!JSON.stringify(h.states).includes('fictional-source'));
  assert(!JSON.stringify(h.completed).includes('fictional-source'));
});
test('verified previous completion allows a later explicit reset', () => {
  const h = harness({ streamx_maintenance_v1: 'complete' });
  deleting(h);
  assert.equal(h.values.streamx_maintenance_v1, 'pending');
  h.request().onsuccess();
  assert.equal(h.values.streamx_maintenance_v1, 'complete');
  assert.equal(h.c.status().restartSafe, true);
});
test('interruption at each asynchronous stage persists a startup-blocking marker', () => {
  for (const stage of ['entry', 'preflight', 'delete', 'entry-timeout', 'preflight-timeout', 'delete-timeout']) {
    for (const previous of [undefined, 'complete']) {
      const h = harness(previous ? { streamx_maintenance_v1: previous } : {});
      h.start();
      if (stage !== 'entry' && stage !== 'entry-timeout') h.entry(null);
      if (stage === 'delete' || stage === 'delete-timeout') h.preflight(null, 'fictional-source');
      if (stage.indexOf('timeout') !== -1) h.timeout();
      assert.equal(h.values.streamx_maintenance_v1, stage.indexOf('delete') === 0 ? 'pending' : 'preparing');
      const restarted = harness(h.values);
      restarted.start();
      assert.equal(restarted.calls.entry, 0);
      assert.equal(restarted.c.status().restartSafe, false);
    }
  }
});
test('blocked or timeout remains pending, no retry, and late native success can complete', () => {
  for (const reason of ['blocked', 'timeout']) {
    const h = harness(); deleting(h);
    if (reason === 'blocked') h.request().onblocked(); else h.timeout();
    assert.equal(h.c.status().phase, 'pending');
    assert.equal(h.c.status().restartSafe, false);
    assert.equal(h.completed.length, 0);
    assert.equal(h.values.streamx_maintenance_v1, 'pending');
    assert.equal(h.start(), false);
    h.request().onsuccess();
    assert.equal(h.c.status().restartSafe, true);
    assert.equal(h.completed.length, 1);
    assert.equal(h.calls.deletion, 1);
  }
});
test('blocked or timed-out delete followed by native error remains fenced', () => {
  for (const reason of ['blocked', 'timeout']) {
    const h = harness(); deleting(h);
    if (reason === 'blocked') h.request().onblocked(); else h.timeout();
    h.request().onerror(); h.request().onsuccess();
    assert.deepEqual(h.c.status(), { phase: 'failed', code: 'DELETE_FAILED', restartSafe: false });
    assert.equal(h.values.streamx_maintenance_v1, 'pending');
    assert.equal(h.completed.length, 1);
  }
});
test('native error, throw, and failed post-delete verification never allow restart', () => {
  for (const mode of ['error', 'throw', 'mirror', 'marker']) {
    const h = harness({}, mode === 'throw' ? {
      enterMaintenance: cb => cb(null), preflight: cb => cb(null, 'fictional-source'),
      indexedDB: { deleteDatabase() { throw Error('private-error'); } }
    } : {});
    if (mode === 'throw') {
      h.start();
    } else {
      deleting(h);
      if (mode === 'mirror') h.values.streamx_playlist_url = 'changed';
      if (mode === 'marker') h.storage.setItem = () => { throw Error('private-error'); };
      if (mode === 'error') h.request().onerror(); else h.request().onsuccess();
    }
    assert.equal(h.c.status().restartSafe, false);
    assert.equal(h.values.streamx_maintenance_v1, 'pending');
    assert(!JSON.stringify(h.c.status()).includes('private-error'));
  }
});
test('known pre-delete failures are safe only after marker reconciliation', () => {
  for (const previous of [undefined, 'complete']) {
    const h = harness(previous ? { streamx_maintenance_v1: previous } : {});
    h.start(); h.entry(null);
    const original = h.storage.getItem;
    let reads = 0;
    h.storage.getItem = function (key) {
      if (key === 'streamx_maintenance_v1' && ++reads === 2) return 'wrong';
      return original.call(this, key);
    };
    h.preflight(null, 'fictional-source');
    assert.equal(h.calls.deletion, 0);
    assert.equal(h.c.status().restartSafe, true);
    assert.equal(h.storage.getItem(Controller.key), previous || null);
  }
  const h = harness(); h.start(); h.entry(null);
  const original = h.storage.getItem;
  let reads = 0;
  h.storage.getItem = function (key) {
    if (key === Controller.key && ++reads === 2) return 'wrong';
    return original.call(this, key);
  };
  h.storage.removeItem = () => { throw Error('private'); };
  h.preflight(null, 'fictional-source');
  assert.equal(h.c.status().restartSafe, false);
  assert.equal(h.values.streamx_maintenance_v1, 'pending');
});
test('a pending marker written before a storage exception is reconciled to its baseline', () => {
  for (const previous of [undefined, 'complete']) {
    const h = harness(previous ? { streamx_maintenance_v1: previous } : {});
    h.start(); h.entry(null);
    const set = h.storage.setItem;
    h.storage.setItem = function (key, value) {
      set.call(this, key, value);
      if (key === Controller.key && value === 'pending') throw Error('private');
    };
    h.preflight(null, 'fictional-source');
    assert.equal(h.c.status().restartSafe, true);
    assert.equal(h.storage.getItem(Controller.key), previous || null);
    assert.equal(h.calls.deletion, 0);
  }
});
test('terminal errors may permit restart, unknown and timeouts never do', () => {
  for (const stage of ['entry', 'preflight']) {
    for (const error of [{ code: 'KNOWN', outcome: 'terminal' }, { code: 'TIMEOUT', outcome: 'terminal' },
      { code: 'PRIVATE', outcome: 'uncertain' }, 'private-error']) {
      const h = harness(); h.start();
      if (stage === 'preflight') h.entry(null);
      h[stage](error);
      assert.equal(h.c.status().restartSafe, error.code === 'KNOWN');
      assert.equal(h.calls.deletion, 0);
      assert(!JSON.stringify(h.c.status()).includes('PRIVATE'));
    }
    const h = harness(); h.start();
    if (stage === 'preflight') h.entry(null);
    h.timeout();
    h[stage](null, 'fictional-source');
    assert.equal(h.c.status().restartSafe, false);
    assert.equal(h.calls.deletion, 0);
  }
});
test('invalid sources, mirror faults, existing markers and unsupported dependencies fail closed', () => {
  for (const source of [null, '', '  ', 'a\nb', 42]) {
    const h = harness(); h.start(); h.entry(null); h.preflight(null, source);
    assert.equal(h.c.status().code, 'SOURCE_INVALID');
    assert.equal(h.c.status().restartSafe, true);
    assert.equal(h.calls.deletion, 0);
  }
  const h = harness(); h.start(); h.entry(null);
  h.storage.setItem = () => { throw Error('private'); };
  h.preflight(null, 'fictional-source');
  assert.equal(h.c.status().code, 'MIRROR_FAILED');
  assert.equal(h.c.status().restartSafe, true);
  for (const key of [Controller.key, 'streamx_delete_diagnostic_v1', 'streamx_source_diagnostic_v1']) {
    const blocked = harness({ [key]: 'pending' }); blocked.start();
    assert.equal(blocked.calls.entry, 0);
    assert.equal(blocked.c.status().restartSafe, false);
  }
  const unavailable = harness({}, { indexedDB: null }); unavailable.start();
  assert.equal(unavailable.c.status().restartSafe, false);
});
test('pre-delete recheck detects mirror or marker changes even from state observer', () => {
  let h;
  h = harness({}, { onState(s) { if (s.phase === 'pending') h.values.streamx_playlist_url = 'changed'; } });
  h.start(); h.entry(null); h.preflight(null, 'fictional-source');
  assert.equal(h.calls.deletion, 0);
  assert.equal(h.values.streamx_maintenance_v1, undefined);
  assert.equal(h.c.status().restartSafe, true);
});
test('marker tampering before entry or preflight prevents native work', () => {
  for (const stage of ['maintenance', 'preflight']) {
    let h;
    h = harness({}, { onState(s) { if (s.phase === stage) delete h.values.streamx_maintenance_v1; } });
    h.start();
    if (stage === 'preflight') h.entry(null);
    assert.equal(h.c.status().restartSafe, false);
    assert.equal(h.calls.preflight, 0);
    assert.equal(h.calls.deletion, 0);
  }
});
test('browser global is ES5 and tracing failures do not break initialization', () => {
  const source = fs.readFileSync(require.resolve('../js/maintenance-controller'), 'utf8');
  const acorn = require('internal/deps/acorn/acorn/dist/acorn');
  acorn.parse(source, { ecmaVersion: 5 });
  const events = [], context = { setTimeout, clearTimeout };
  context.window = context;
  context.StreamXBoot = { enter(s) { events.push('enter:' + s); }, leave(s) { events.push('leave:' + s); } };
  vm.runInNewContext(source, context);
  assert.deepEqual(events, ['enter:maintenance-controller', 'leave:maintenance-controller']);
  assert.equal(typeof context.StreamXMaintenanceController.create, 'function');
  context.StreamXBoot = { enter() { throw Error(); }, leave() { throw Error(); } };
  vm.runInNewContext(source, context);
});
