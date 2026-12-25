'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Journal = require('./helpers/credential-journal-prototype');
const fixture = () => ({ host: 'journal-fixture.invalid', user: 'fictional-user', pass: 'fictional-value' });
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

function persistentMock() {
 let record = { version: 1, generation: 0, kind: 'none', state: 'empty' }, stored = null, storedGeneration = null;
 let trustedRecord = clone(record);
 const operations = new Map(), caps = { atomicJournal: true, journalIntegrity: true, fencedDispatch: true, terminalSeal: true, atomicRestore: true };
 let fault = '', interpose = null, interposeCAS = null;
 const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
 return {
  capability() { return caps; },
  read() { if (fault === 'read') throw Error('private-error'); return equal(record, trustedRecord) ? clone(record) : null; },
  compareAndSet(expected, next) {
   if (fault === 'cas-before') throw Error('private-error');
   if (interposeCAS) { const run = interposeCAS; interposeCAS = null; run(); }
   if (!equal(record, trustedRecord) || !equal(record, expected)) return false;
   record = clone(next);
   trustedRecord = clone(next);
   if (fault === 'cas-after') throw Error('private-error');
   return true;
  },
  start(marker, value, callback) {
   if (!equal(record, trustedRecord) || !equal(record, marker) || operations.has(marker.generation)) return false;
   operations.set(marker.generation, { marker: clone(marker), value: clone(value), callback, terminal: false, sealed: false });
   if (fault === 'start-after') throw Error('private-error');
   return true;
  },
  complete(generation, success) {
   const operation = operations.get(generation);
   if (!operation) return;
   if (operation.terminal || operation.sealed) { operation.callback(); return; }
   if (success) {
    stored = operation.marker.kind === 'save' ? clone(operation.value) : null;
    storedGeneration = operation.marker.kind === 'save' ? operation.marker.generation : null;
   }
   operation.terminal = true; operation.outcome = success ? 'success' : 'failed';
   operation.value = null;
   operation.callback();
  },
  seal(marker) {
   if (!equal(record, trustedRecord) || !equal(record, marker)) return null;
   const operation = operations.get(marker.generation);
   if (!operation || !operation.terminal) return null;
   operation.sealed = true;
   return { terminal: true, generation: marker.generation, kind: marker.kind, outcome: operation.outcome };
  },
  readSaved(marker) {
   if (!equal(record, trustedRecord) || !equal(record, marker) || marker.state !== 'saved' ||
       storedGeneration !== marker.generation || !stored) return null;
   const result = { confirmed: true, marker: clone(marker), value: clone(stored) };
   if (interpose) { const run = interpose; interpose = null; run(); }
   return result;
  },
  fault(value) { fault = value; }, corrupt(value) { record = clone(value); },
  value() { return clone(stored); }, marker() { return clone(record); },
  caps, interpose(fn) { interpose = fn; }, interposeCAS(fn) { interposeCAS = fn; }
 };
}
function reserve(journal, kind) {
 const result = journal.begin(kind, true); assert.ok(result.marker); return result.marker;
}
function saved(mock) {
 const journal = Journal.create(mock), op = reserve(journal, 'save');
 assert.deepEqual(journal.dispatch(op, fixture()), { status: 'pending' });
 mock.complete(op.generation, true);
 assert.deepEqual(journal.reconcile(), { status: 'saved' });
 return journal;
}

test('explicit consent, fresh host capability and absence of implicit bootstrap or restore', () => {
 const mock = persistentMock(), journal = Journal.create(mock);
 assert.deepEqual(journal.session(false), { error: 'CONSENT_REQUIRED' });
 assert.deepEqual(journal.session(true), { status: 'session' });
 assert.deepEqual(journal.begin('save', false), { error: 'CONSENT_REQUIRED' });
 assert.deepEqual(journal.restore(), { error: 'BLOCKED' });
 for (const name of Object.keys(mock.caps)) {
  mock.caps[name] = false;
  assert.deepEqual(journal.begin('save', true), { error: 'UNAVAILABLE' });
  assert.deepEqual(journal.restore(), { error: 'UNAVAILABLE' });
  mock.caps[name] = true;
 }
 mock.corrupt(null);
 assert.deepEqual(journal.begin('save', true), { error: 'BLOCKED' });
 assert.deepEqual(journal.restore(), { error: 'BLOCKED' });
});

test('confirmed save, restart, explicit restore and confirmed delete do not expose secrets in journal', () => {
 const mock = persistentMock(), original = saved(mock), restart = Journal.create(mock);
 assert.deepEqual(restart.restore(), { value: fixture() });
 const op = reserve(restart, 'delete');
 assert.deepEqual(restart.dispatch(op), { status: 'pending' });
 assert.deepEqual(original.restore(), { error: 'BLOCKED' });
 assert.deepEqual(restart.reconcile(), { error: 'BLOCKED' });
 mock.complete(op.generation, true);
 assert.deepEqual(Journal.create(mock).reconcile(), { status: 'deleted' });
 assert.equal(mock.value(), null); assert.deepEqual(original.restore(), { error: 'BLOCKED' });
 assert.doesNotMatch(JSON.stringify(mock.marker()), /journal-fixture|fictional/);
});

for (const stage of ['reserved', 'dispatched', 'terminal', 'confirmed']) {
 test('simulated restart at save boundary: ' + stage, () => {
  const mock = persistentMock(), first = Journal.create(mock), op = reserve(first, 'save');
  if (stage !== 'reserved') assert.deepEqual(first.dispatch(op, fixture()), { status: 'pending' });
  if (stage === 'terminal' || stage === 'confirmed') mock.complete(op.generation, true);
  if (stage === 'confirmed') assert.deepEqual(first.reconcile(), { status: 'saved' });
  const restart = Journal.create(mock);
  if (stage !== 'confirmed') assert.deepEqual(restart.restore(), { error: 'BLOCKED' });
  if (stage === 'reserved' || stage === 'dispatched') {
   assert.deepEqual(restart.reconcile(), { error: 'BLOCKED' });
   assert.deepEqual(restart.begin('delete', true), { error: 'BLOCKED' });
  } else {
   if (stage === 'terminal') assert.deepEqual(restart.reconcile(), { status: 'saved' });
   assert.deepEqual(restart.restore(), { value: fixture() });
  }
 });
}

for (const stage of ['reserved', 'dispatched', 'terminal', 'confirmed']) {
 test('simulated restart at delete boundary: ' + stage, () => {
  const mock = persistentMock(), first = saved(mock), op = reserve(first, 'delete');
  if (stage !== 'reserved') assert.deepEqual(first.dispatch(op), { status: 'pending' });
  if (stage === 'terminal' || stage === 'confirmed') mock.complete(op.generation, true);
  if (stage === 'confirmed') assert.deepEqual(first.reconcile(), { status: 'deleted' });
  const restart = Journal.create(mock);
  assert.deepEqual(restart.restore(), { error: 'BLOCKED' });
  if (stage === 'reserved' || stage === 'dispatched') {
   assert.deepEqual(restart.reconcile(), { error: 'BLOCKED' });
   assert.deepEqual(restart.begin('save', true), { error: 'BLOCKED' });
   assert.deepEqual(mock.value(), fixture());
  } else {
   if (stage === 'terminal') assert.deepEqual(restart.reconcile(), { status: 'deleted' });
   assert.equal(mock.value(), null);
  }
 });
}

test('late callbacks cannot resurrect data after terminal proof and later delete across instances', () => {
 const mock = persistentMock(), first = Journal.create(mock), op = reserve(first, 'save');
 first.dispatch(op, fixture());
 assert.deepEqual(Journal.create(mock).reconcile(), { error: 'BLOCKED' });
 mock.complete(op.generation, true);
 const second = Journal.create(mock);
 assert.deepEqual(second.reconcile(), { status: 'saved' });
 const remove = reserve(second, 'delete'); second.dispatch(remove);
 assert.deepEqual(first.reconcile(), { error: 'BLOCKED' });
 mock.complete(remove.generation, true);
 assert.deepEqual(Journal.create(mock).reconcile(), { status: 'deleted' });
 mock.complete(op.generation, true);
 assert.equal(mock.value(), null);
 assert.deepEqual(first.dispatch(op, fixture()), { error: 'BLOCKED' });
 assert.deepEqual(first.restore(), { error: 'BLOCKED' });
});

test('concurrent reservations, stale generation and restore racing a new operation fail closed', () => {
 const mock = persistentMock(), a = saved(mock), b = Journal.create(mock);
 mock.interpose(() => { reserve(b, 'delete'); });
 assert.deepEqual(a.restore(), { error: 'BLOCKED' });
 const pending = mock.marker();
 assert.deepEqual(a.begin('save', true), { error: 'BLOCKED' });
 assert.deepEqual(a.dispatch({ ...pending, generation: pending.generation - 1 }, fixture()), { error: 'BLOCKED' });
 assert.deepEqual(b.dispatch(pending), { status: 'pending' });
 assert.deepEqual(a.dispatch(pending), { error: 'BLOCKED' });
});

test('simultaneous reservations use durable CAS so only one generation owner wins', () => {
 const mock = persistentMock(), first = Journal.create(mock), second = Journal.create(mock);
 let winner;
 mock.interposeCAS(() => { winner = second.begin('delete', true); });
 assert.deepEqual(first.begin('save', true), { error: 'BLOCKED' });
 assert.equal(winner.marker.generation, 1);
 assert.equal(winner.marker.kind, 'delete');
 assert.deepEqual(first.dispatch({ ...winner.marker, kind: 'save' }, fixture()), { error: 'BLOCKED' });
});

test('lost acknowledgements and uncertain dispatch never permit restore or duplicate mutations', () => {
 const mock = persistentMock(), a = saved(mock);
 mock.fault('cas-after');
 assert.deepEqual(a.begin('delete', true), { error: 'BLOCKED' });
 mock.fault('');
 const pending = mock.marker(), restart = Journal.create(mock);
 assert.equal(pending.state, 'pending');
 assert.deepEqual(restart.restore(), { error: 'BLOCKED' });
 mock.fault('start-after');
 assert.deepEqual(restart.dispatch(pending), { error: 'BLOCKED' });
 mock.fault('');
 assert.deepEqual(restart.dispatch(pending), { error: 'BLOCKED' });
 assert.deepEqual(restart.reconcile(), { error: 'BLOCKED' });
 mock.complete(pending.generation, true);
 mock.fault('cas-after');
 assert.deepEqual(restart.reconcile(), { error: 'BLOCKED' });
 mock.fault('');
 assert.equal(mock.marker().state, 'deleted');
 assert.deepEqual(Journal.create(mock).restore(), { error: 'BLOCKED' });
});

test('missing, corrupt and unknown markers, failed terminal results and exceptions fail closed', () => {
 for (const corrupt of [null, {}, { version: 1, generation: 1, kind: 'save', state: 'saved', secret: 'x' },
  { version: 1, generation: 1, kind: 'delete', state: 'saved' },
  { version: 1, generation: -1, kind: 'save', state: 'pending' }]) {
  const mock = persistentMock(); mock.read = () => clone(corrupt); const journal = Journal.create(mock);
  assert.deepEqual(journal.begin('save', true), { error: 'BLOCKED' });
  assert.deepEqual(journal.restore(), { error: 'BLOCKED' });
 }
 const forged = persistentMock();
 forged.corrupt({ version: 1, generation: 1, kind: 'save', state: 'saved' });
 assert.deepEqual(Journal.create(forged).restore(), { error: 'BLOCKED' });
 const mock = persistentMock(), journal = Journal.create(mock), op = reserve(journal, 'save');
 journal.dispatch(op, fixture()); mock.complete(op.generation, false);
 assert.deepEqual(journal.reconcile(), { error: 'BLOCKED' });
 assert.equal(mock.marker().state, 'blocked');
 assert.deepEqual(journal.begin('save', true), { error: 'BLOCKED' });
 const retry = reserve(journal, 'delete');
 assert.deepEqual(journal.dispatch(retry), { status: 'pending' });
 mock.complete(retry.generation, false);
 assert.deepEqual(journal.reconcile(), { error: 'BLOCKED' });
 const later = reserve(Journal.create(mock), 'delete');
 assert.deepEqual(journal.dispatch(later), { status: 'pending' });
 mock.complete(later.generation, true);
 assert.deepEqual(journal.reconcile(), { status: 'deleted' });
 mock.fault('read');
 assert.deepEqual(journal.restore(), { error: 'BLOCKED' });
});
