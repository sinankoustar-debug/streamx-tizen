'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');

function harness(initialState, saved) {
  const ids = ['status-button', 'initialize', 'exchange', 'checkpoint', 'restart', 'retire',
    'cleanup', 'measure', 'cancel', 'variant', 'rows', 'fault', 'status', 'result',
    'results', 'measurements', 'variant-label', 'run-id', 'progress', 'elapsed'];
  const actions = ids.slice(0, 9);
  const nodes = {};
  const listeners = {};
  const timers = [];
  const state = { value: initialState, pending: false, saved: saved || [], writes: 0, reads: 0, removes: 0 };
  const document = {
    activeElement: null,
    getElementById(id) { return nodes[id]; },
    createElement(tag) { return element('', tag.toUpperCase()); },
    querySelectorAll(selector) {
      return (selector === '#actions button' ? actions : ['variant', 'rows', 'fault'].concat(actions))
        .map(id => nodes[id]);
    },
    addEventListener(type, fn) { listeners[type] = fn; }
  };
  function element(id, tag) {
    return {
      id, tagName: tag || 'BUTTON', children: [], disabled: false, textContent: '', className: '',
      appendChild(child) { this.children.push(child); return child; },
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
  ids.forEach(id => { nodes[id] = element(id, ['variant', 'rows', 'fault'].includes(id) ? 'SELECT' : 'BUTTON'); });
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
  select('rows', ['30', '60', '120', '240']);
  select('fault', ['', 'cleanup', 'cleanupAfterDelete']);
  const storage = {
    inspect(callback) { callback(null, { state: state.value, pending: state.pending }); },
    readMeasurements(callback) {
      state.reads++;
      if (state.holdRead) { state.finishRead = callback; return; }
      callback(state.readError || null, state.readError ? null : state.saved.slice());
    },
    saveMeasurements(samples, callback) { state.writes++; state.saved = samples.slice(); callback(null); },
    measureSuite(db, id, rows, callback) {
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
        cleanup(confirmed, callback, expected) {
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
        cancel() {}
      };
    }
  };
  const window = {
    Phase6C1Storage: storage, Phase6C1Core: core,
    setTimeout(fn, delay) { if (delay === 0) timers.push(fn); return timers.length; },
    clearTimeout() {}, addEventListener() {}
  };
  vm.runInNewContext(source, { window, document, Date, Math, Error, Number, Array, String });
  return {
    nodes, state,
    key(code) {
      listeners.keydown({ keyCode: code, preventDefault() {}, stopPropagation() {} });
      while (timers.length) timers.shift()();
      if (listeners.keyup) listeners.keyup({ keyCode: code });
    }
  };
}

function active() {
  return { variant: 'A', rows: 30, cycle: 0, active: { db: 'A', id: 'a', cycle: 0 },
    inactive: null, locked: false, logicalBytes: 1 };
}

test('status reads without saving, preserves samples and never duplicates them', () => {
  const saved = [{ name: 'A · 30 · Öffnen', value: 7, outcome: null }];
  const h = harness(active(), saved);
  h.key(40);
  h.nodes['status-button'].click();
  h.nodes['status-button'].click();
  assert.equal(h.state.reads, 1);
  assert.equal(h.state.writes, 0);
  h.nodes.measure.click();
  assert.equal(h.state.saved.filter(sample => sample.name === saved[0].name).length, 1);
  assert(h.state.saved.some(sample => sample.name.includes('A · 30 · Leerlauf · Öffnen')));
  assert(h.state.saved.some(sample => sample.name.includes('A · 30 · Eingabeverzögerung · Leerlauf')));
});

test('read errors never overwrite stored samples', () => {
  const h = harness(active(), [{ name: 'existing', value: 1 }]);
  h.state.readError = Object.assign(new Error('read'), { code: 'READ_ERROR' });
  h.nodes['status-button'].click();
  h.nodes.measure.click();
  assert.equal(h.state.writes, 0);
  assert.equal(h.state.saved[0].name, 'existing');
});

test('samples arriving during initial asynchronous load merge once and respect the cap', () => {
  const saved = Array.from({ length: 99 }, (_, i) => ({ name: 'saved-' + i, value: i, outcome: null }));
  const h = harness(null, saved);
  h.state.holdRead = true;
  h.nodes['status-button'].click();
  h.key(40);
  h.state.finishRead(null, saved);
  h.nodes.initialize.click();
  assert.equal(h.state.saved.length, 100);
  assert.equal(h.state.saved.filter(sample => sample.name === 'saved-0').length, 1);
  assert.equal(h.state.saved.filter(sample => sample.name.includes('Eingabeverzögerung')).length, 1);
});

test('input samples distinguish selected variant, size, idle and writing phases', () => {
  const h = harness(null);
  h.nodes.variant.value = 'B';
  h.nodes.rows.value = '60';
  h.nodes['status-button'].click();
  h.key(40);
  h.state.holdInitialize = true;
  h.nodes.initialize.click();
  h.key(40);
  h.state.finishInitialize(null, { phase: 'initialized' });
  assert(h.state.saved.some(sample => sample.name === 'B · 60 · Eingabeverzögerung · Leerlauf'));
  assert(h.state.saved.some(sample => sample.name === 'B · 60 · Eingabeverzögerung · während Schreiben'));
});

test('measurements retain active catalog variant and size when selectors differ', () => {
  const h = harness(active());
  h.nodes['status-button'].click();
  h.nodes.variant.value = 'B';
  h.nodes.rows.value = '60';
  h.key(40);
  h.nodes.measure.click();
  assert(h.state.saved.some(sample => sample.name === 'A · 30 · Eingabeverzögerung · Leerlauf'));
  assert(h.state.saved.some(sample => sample.name === 'A · 30 · Leerlauf · Öffnen'));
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
