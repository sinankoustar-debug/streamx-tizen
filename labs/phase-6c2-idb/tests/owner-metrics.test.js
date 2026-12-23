'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../app/owner-metrics.js'), 'utf8');

function record() {
  return { id: 'owner-test-1', variant: 'fenced', phase: 'bounded-page', path: 'quick-read',
    status: 'pending', openMs: null, firstListMs: null, usableMs: null,
    error: '', missing: 'open;first-list;usable;' };
}
test('owner metric adapter rejects unbounded or invalid records before opening storage', () => {
  let opened = 0;
  const context = { indexedDB: { open() { opened++; throw new Error('must not open'); } } };
  vm.runInNewContext(source, context);
  const api = context.Phase6C2OwnerMetrics;
  for (const change of [
    run => { run.id = 'x'.repeat(81); },
    run => { run.variant = 'A'; },
    run => { run.phase = 'x'.repeat(81); },
    run => { run.path = 'arbitrary'; },
    run => { run.missing = 'x'.repeat(129); },
    run => { run.extra = 'unbounded field'; },
    run => { run.openMs = Infinity; },
    run => { run.firstListMs = -1; },
    run => { run.status = 'complete'; }
  ]) {
    const run = record();
    change(run);
    let result;
    api.begin(run, error => { result = error; });
    assert.equal(result.code, 'METRICS_RECORD_INVALID');
  }
  let finishError;
  api.finish(record(), error => { finishError = error; });
  assert.equal(finishError.code, 'METRICS_RECORD_INVALID');
  let removeError;
  api.remove('other-id', record(), error => { removeError = error; });
  assert.equal(removeError.code, 'METRICS_RECORD_INVALID');
  api.remove('owner-test-1', null, error => { removeError = error; });
  assert.equal(removeError.code, 'METRICS_RECORD_INVALID');
  assert.equal(opened, 0);
});

test('owner metrics storage failure is explicit and never claims a recorded run', () => {
  const context = { indexedDB: { open() { throw new Error('storage unavailable'); } } };
  vm.runInNewContext(source, context);
  let result;
  context.Phase6C2OwnerMetrics.begin(record(), error => { result = error; });
  assert.equal(result.code, 'METRICS_OPEN_FAILED');
});

test('new metrics database fails closed when secure instance randomness is unavailable', () => {
  let aborted = false, created = false;
  const request = {
    result: { createObjectStore() { created = true; } },
    transaction: { abort() { aborted = true; } }
  };
  const context = { indexedDB: { open() { return request; } } };
  vm.runInNewContext(source, context);
  let result;
  context.Phase6C2OwnerMetrics.begin(record(), error => { result = error; });
  request.onupgradeneeded();
  request.onerror();
  assert.equal(aborted, true);
  assert.equal(created, false);
  assert.equal(result.code, 'METRICS_IDENTITY_UNAVAILABLE');
});
