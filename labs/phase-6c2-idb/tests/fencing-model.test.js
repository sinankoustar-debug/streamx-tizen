'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

// Each method models one committed transaction, not real IndexedDB behavior.
class Model {
  constructor(instance = 'control-1') {
    this.instance = instance;
    this.catalogInstance = instance;
    this.revision = 0;
    this.active = 'slot-0';
    this.pending = null;
    this.gates = { 'slot-0': { epoch: 0, mode: 'closed' } };
    this.data = { 'slot-0': ['active'] };
    this.valid = {};
  }
  snapshot() {
    return { instance: this.instance, revision: this.revision };
  }
  matches(version) {
    return version && version.instance === this.instance && version.revision === this.revision;
  }
  reserve(version, kind, slot, options = {}) {
    if (!this.matches(version) || this.pending || slot === this.active ||
        !['write', 'delete'].includes(kind)) return null;
    if (kind === 'delete' && (!options.confirmed || options.restartActive !== this.active)) return null;
    if (options.abort) return null;
    this.revision += 1;
    const op = { instance: this.instance, epoch: this.revision, kind, slot };
    this.pending = { op, phase: 'reserved' };
    return op;
  }
  gate(op, mode, abort = false) {
    if (op.instance !== this.catalogInstance) return false;
    const old = this.gates[op.slot] || { epoch: 0, mode: 'closed' };
    if (op.epoch <= old.epoch) return false;
    if (mode === 'write' && this.data[op.slot] && this.data[op.slot].length) return false;
    if (abort) return false;
    this.gates[op.slot] = { instance: op.instance, epoch: op.epoch, mode };
    return true;
  }
  batch(op, value) {
    const gate = this.gates[op.slot];
    if (!gate || gate.instance !== op.instance || gate.epoch !== op.epoch ||
        gate.mode !== op.kind) return false;
    if (op.kind === 'write') {
      if (!this.data[op.slot]) this.data[op.slot] = [];
      this.data[op.slot].push(value);
      delete this.valid[op.slot];
    } else {
      if (this.data[op.slot]) this.data[op.slot].shift();
      if (this.data[op.slot] && !this.data[op.slot].length) delete this.data[op.slot];
      delete this.valid[op.slot];
    }
    return true;
  }
  beginClose(version, expected) {
    if (!this.matches(version) || !this.pending ||
        this.pending.op !== expected || this.pending.phase !== 'reserved') return null;
    this.revision += 1;
    const barrier = { instance: this.instance, epoch: this.revision, slot: expected.slot };
    this.pending = { op: expected, phase: 'closing', barrier };
    return barrier;
  }
  recover(version) {
    if (!this.matches(version) || !this.pending) return null;
    this.revision += 1;
    const barrier = { instance: this.instance, epoch: this.revision, slot: this.pending.op.slot };
    this.pending = { op: this.pending.op, phase: 'recovering', barrier };
    return barrier;
  }
  verify(barrier) {
    const gate = this.gates[barrier.slot];
    if (!this.pending || this.pending.barrier !== barrier || !gate ||
        gate.instance !== barrier.instance || gate.epoch !== barrier.epoch ||
        gate.mode !== 'closed' || !this.data[barrier.slot]) return false;
    this.valid[barrier.slot] = barrier.epoch;
    return true;
  }
  finish(version, barrier, publish) {
    const pending = this.pending;
    const gate = this.gates[barrier.slot];
    if (!this.matches(version) || !pending || pending.barrier !== barrier ||
        !gate || gate.instance !== barrier.instance || gate.epoch !== barrier.epoch ||
        gate.mode !== 'closed') return false;
    if (publish && (pending.phase !== 'closing' || pending.op.kind !== 'write' ||
        this.valid[barrier.slot] !== barrier.epoch)) return false;
    if (publish) this.active = barrier.slot;
    this.pending = null;
    this.revision += 1;
    return true;
  }
  recreateControl(instance) {
    this.instance = instance;
    this.revision = 0;
    this.pending = null;
    // Existing catalog fences are not automatically trusted by a new control DB.
  }
}

function reserve(model, kind, slot) {
  const op = model.reserve(model.snapshot(), kind, slot,
    { confirmed: true, restartActive: model.active });
  assert.ok(op);
  return op;
}
function open(model, op) {
  assert.equal(model.gate(op, op.kind), true);
}
function recover(model) {
  const barrier = model.recover(model.snapshot());
  assert.ok(barrier);
  assert.equal(model.gate(barrier, 'closed'), true);
  assert.equal(model.finish(model.snapshot(), barrier, false), true);
  return barrier;
}
function publish(model, op) {
  const barrier = model.beginClose(model.snapshot(), op);
  assert.ok(barrier);
  assert.equal(model.gate(barrier, 'closed'), true);
  assert.equal(model.verify(barrier), true); // Abstracts a separately completed full verification.
  assert.equal(model.finish(model.snapshot(), barrier, true), true);
}
function clearOrphan(model, slot) {
  const cleanup = reserve(model, 'delete', slot);
  open(model, cleanup);
  do {
    assert.equal(model.batch(cleanup), true);
  } while (model.data[slot] && model.data[slot].length);
  const barrier = model.beginClose(model.snapshot(), cleanup);
  assert.ok(barrier);
  assert.equal(model.gate(barrier, 'closed'), true);
  assert.equal(model.finish(model.snapshot(), barrier, false), true);
}

test('negative control: control-only CAS permits a late batch after recovery', () => {
  const state = { revision: 1, pending: 'A', candidate: [] };
  const pausedWriter = () => state.candidate.push('late-A');
  assert.equal(state.pending, 'A');
  state.pending = null;
  state.revision += 1;
  pausedWriter();
  assert.deepEqual(state.candidate, ['late-A']);
  assert.equal(state.pending, null);
});

test('competing reservations serialize and a failed reservation cannot write or publish', () => {
  const m = new Model(), initial = m.snapshot();
  const a = m.reserve(initial, 'write', 'slot-1');
  assert.ok(a);
  assert.equal(m.reserve(initial, 'write', 'slot-2'), null);
  assert.equal(m.batch({ ...a, slot: 'slot-2' }, 'bad'), false);
  assert.equal(m.active, 'slot-0');
  assert.deepEqual(m.data['slot-0'], ['active']);
  open(m, a);
  assert.equal(m.batch(a, 'A1'), true);
  publish(m, a);
  assert.equal(m.active, 'slot-1');
});

test('recovery fences delayed grant and batch before releasing and reusing a slot', () => {
  const m = new Model(), a = reserve(m, 'write', 'slot-1');
  const barrier = m.recover(m.snapshot());
  assert.ok(barrier);
  assert.equal(m.gate(barrier, 'closed'), true);
  assert.equal(m.gate(a, 'write'), false);
  assert.equal(m.batch(a, 'late'), false);
  assert.equal(m.finish(m.snapshot(), barrier, false), true);
  const b = reserve(m, 'write', 'slot-1');
  open(m, b);
  assert.equal(m.batch(a, 'late-again'), false);
  assert.equal(m.batch(b, 'B'), true);
  publish(m, b);
  assert.deepEqual(m.data['slot-1'], ['B']);
});

test('stale cleanup cannot delete reused slot or the active generation', () => {
  const missingProof = new Model();
  assert.equal(missingProof.reserve(missingProof.snapshot(), 'delete', 'slot-1'), null);
  assert.equal(missingProof.reserve(missingProof.snapshot(), 'delete', 'slot-1',
    { confirmed: true, restartActive: 'wrong' }), null);
  const m = new Model(), cleanup = reserve(m, 'delete', 'slot-1');
  open(m, cleanup);
  recover(m);
  const writer = reserve(m, 'write', 'slot-1');
  open(m, writer);
  assert.equal(m.batch(writer, 'new'), true);
  assert.equal(m.batch(cleanup), false);
  publish(m, writer);
  assert.equal(m.batch(cleanup), false);
  assert.equal(m.reserve(m.snapshot(), 'delete', m.active), null);
  assert.deepEqual(m.data[m.active], ['new']);
});

test('ABA and recreated control instance reject stale control and local authority', () => {
  const m = new Model(), old = m.snapshot();
  const a = reserve(m, 'write', 'slot-1');
  recover(m);
  assert.equal(m.active, 'slot-0');
  assert.equal(m.reserve(old, 'write', 'slot-1'), null);
  m.recreateControl('control-2');
  assert.equal(m.reserve(old, 'write', 'slot-1'), null);
  assert.equal(m.gate(a, 'write'), false);
  assert.equal(m.batch(a, 'late'), false);
  const newOp = reserve(m, 'write', 'slot-1');
  assert.equal(m.gate(newOp, 'write'), false);
});

test('a replaced control DB alone does not revoke a still-open old catalog gate', () => {
  const m = new Model(), old = reserve(m, 'write', 'slot-1');
  open(m, old);
  m.recreateControl('control-2');
  assert.equal(m.batch(old, 'still-authorized'), true);
  const replacement = reserve(m, 'write', 'slot-1');
  assert.equal(m.gate(replacement, 'write'), false);
  assert.equal(m.active, 'slot-0');
});

test('aborted control and local transactions do not install a reservation or fence', () => {
  const m = new Model(), version = m.snapshot();
  assert.equal(m.reserve(version, 'write', 'slot-1', { abort: true }), null);
  assert.deepEqual(m.snapshot(), version);
  assert.equal(m.pending, null);
  const a = reserve(m, 'write', 'slot-1');
  assert.equal(m.gate(a, 'write', true), false);
  assert.equal(m.batch(a, 'no-commit'), false);
  open(m, a);
  recover(m);
  assert.equal(m.batch(a, 'late'), false);
});

test('a second recovery fences a writer after interruption before the first barrier', () => {
  const m = new Model(), a = reserve(m, 'write', 'slot-1');
  open(m, a);
  const first = m.recover(m.snapshot());
  assert.ok(first);
  assert.equal(m.batch(a, 'before-barrier'), true);
  assert.equal(m.finish(m.snapshot(), first, false), false);
  const second = m.recover(m.snapshot());
  assert.ok(second);
  assert.equal(m.gate(second, 'closed'), true);
  assert.equal(m.gate(first, 'closed'), false);
  assert.equal(m.batch(a, 'after-barrier'), false);
  assert.equal(m.finish(m.snapshot(), second, false), true);
  assert.deepEqual(m.data['slot-0'], ['active']);
  const next = reserve(m, 'write', 'slot-1');
  assert.equal(m.gate(next, 'write'), false);
  recover(m);
  clearOrphan(m, 'slot-1');
  const final = reserve(m, 'write', 'slot-1');
  open(m, final);
  assert.equal(m.batch(final, 'new'), true);
  publish(m, final);
});

test('partial cleanup is fenced before a recovery and can be safely completed', () => {
  const m = new Model();
  m.data['slot-1'] = ['page1', 'page2', 'page3'];
  const a = reserve(m, 'delete', 'slot-1');
  open(m, a);
  assert.equal(m.batch(a), true);
  assert.deepEqual(m.data['slot-1'], ['page2', 'page3']);
  recover(m);
  assert.equal(m.batch(a), false);
  clearOrphan(m, 'slot-1');
  assert.equal(m.data['slot-1'], undefined);
  assert.deepEqual(m.data[m.active], ['active']);
});

test('stale publication after recovery and ABA cannot publish an old candidate', () => {
  const m = new Model(), a = reserve(m, 'write', 'slot-1');
  open(m, a);
  assert.equal(m.batch(a, 'old'), true);
  const barrier = m.beginClose(m.snapshot(), a);
  const staleVersion = m.snapshot();
  assert.equal(m.gate(barrier, 'closed'), true);
  assert.equal(m.verify(barrier), true);
  recover(m);
  clearOrphan(m, 'slot-1');
  assert.equal(m.active, 'slot-0');
  assert.equal(m.finish(staleVersion, barrier, true), false);
  assert.equal(m.active, 'slot-0');
});

test('publication requires verification of this closed fence, not an earlier slot', () => {
  const m = new Model(), a = reserve(m, 'write', 'slot-1');
  open(m, a);
  assert.equal(m.batch(a, 'candidate'), true);
  const barrier = m.beginClose(m.snapshot(), a);
  assert.equal(m.gate(barrier, 'closed'), true);
  m.valid['slot-1'] = barrier.epoch - 1;
  assert.equal(m.finish(m.snapshot(), barrier, true), false);
  assert.equal(m.active, 'slot-0');
  assert.equal(m.verify(barrier), true);
  assert.equal(m.finish(m.snapshot(), barrier, true), true);
});

test('old delete confirmation is rejected after active slots change A to B to A', () => {
  const m = new Model(), first = reserve(m, 'write', 'slot-1');
  open(m, first);
  assert.equal(m.batch(first, 'B'), true);
  publish(m, first);
  const confirmed = m.snapshot();
  clearOrphan(m, 'slot-0');
  const second = reserve(m, 'write', 'slot-0');
  open(m, second);
  assert.equal(m.batch(second, 'A'), true);
  publish(m, second);
  clearOrphan(m, 'slot-1');
  const third = reserve(m, 'write', 'slot-1');
  open(m, third);
  assert.equal(m.batch(third, 'B-again'), true);
  publish(m, third);
  assert.equal(m.active, 'slot-1');
  assert.equal(m.reserve(confirmed, 'delete', 'slot-0',
    { confirmed: true, restartActive: 'slot-1' }), null);
  assert.deepEqual(m.data['slot-0'], ['A']);
  assert.deepEqual(m.data[m.active], ['B-again']);
});

test('interruption at each write transition is fenced and permits a fresh attempt', () => {
  for (const stage of ['reserved', 'granted', 'batch', 'closing', 'closed']) {
    const m = new Model(), a = reserve(m, 'write', 'slot-1');
    let oldBarrier;
    if (stage !== 'reserved') open(m, a);
    if (['batch', 'closing', 'closed'].includes(stage)) assert.equal(m.batch(a, 'old'), true);
    if (['closing', 'closed'].includes(stage)) oldBarrier = m.beginClose(m.snapshot(), a);
    if (stage === 'closed') assert.equal(m.gate(oldBarrier, 'closed'), true);
    const staleVersion = m.snapshot();
    recover(m);
    if (oldBarrier) assert.equal(m.gate(oldBarrier, 'closed'), false);
    assert.equal(m.batch(a, 'late'), false);
    assert.equal(m.finish(staleVersion, oldBarrier || a, false), false);
    clearOrphan(m, 'slot-1');
    const next = reserve(m, 'write', 'slot-1');
    open(m, next);
    assert.equal(m.batch(next, 'fresh'), true);
    publish(m, next);
    assert.deepEqual(m.data[m.active], ['fresh']);
  }
});

test('cleanup interruption and repeat exchange preserve the active catalog', () => {
  const m = new Model(), first = reserve(m, 'write', 'slot-1');
  open(m, first);
  assert.equal(m.batch(first, 'new-active'), true);
  publish(m, first);
  const cleanup = reserve(m, 'delete', 'slot-0');
  open(m, cleanup);
  assert.equal(m.batch(cleanup), true);
  recover(m);
  assert.equal(m.batch(cleanup), false);
  assert.deepEqual(m.data['slot-1'], ['new-active']);
  const second = reserve(m, 'write', 'slot-0');
  open(m, second);
  assert.equal(m.batch(second, 'next'), true);
  publish(m, second);
  assert.deepEqual(m.data[m.active], ['next']);
});

test('common database transaction rejects stale write without a separate gate', () => {
  const db = { revision: 1, pending: 'A', entries: [] };
  function atomicBatch(expected, value) {
    if (db.revision !== expected || db.pending !== 'A') return false;
    db.entries.push(value);
    return true;
  }
  assert.equal(atomicBatch(1, 'first'), true);
  db.pending = null;
  db.revision += 1;
  assert.equal(atomicBatch(1, 'late'), false);
  assert.deepEqual(db.entries, ['first']);
});
