'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../app/core');
const Storage = require('../app/storage');
const Catalog = require('../../../js/catalog');

test('real storage adapter exposes durable metric read and write operations', () => {
  assert.equal(typeof Storage.readMetricData, 'function');
  assert.equal(typeof Storage.writeMetricData, 'function');
});

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function memoryStorage() {
  const catalogs = new Map();
  const cancelled = new Set();
  let state = null;
  let pending = false;
  let pendingCandidate = null;
  const calls = { writes: 0, verifies: 0, candidateVerifies: 0, emptyClears: 0, removes: 0, maxBatch: 0, published: 0 };
  return {
    calls,
    catalogs,
    owner: 'memory-owner',
    inspect(operationId, progress, callback) {
      if (typeof operationId === 'function') { callback = operationId; progress = null; }
      const bytes = state ? state.logicalBytes : 0;
      const catalogList = Array.from(catalogs.entries()).map(([id, value]) => {
        const groups = new Set(value.records.map(record => record.groupId));
        return { id, entries: value.records.length,
          metadata: value.metadata === undefined ? groups.size + 1 : value.metadata,
          databases: [value.db] };
      });
      const entries = catalogList.reduce((total, item) => total + item.entries, 0);
      const metadataRows = catalogList.reduce((total, item) => total + item.metadata, 0);
      callback(null, { state: clone(state), pending,
        pendingCandidate: clone(pendingCandidate),
        catalogs: catalogList, catalogIds: catalogList.map(item => item.id),
        entries, metadataRows,
        logicalBytes: Math.max(bytes, entries ? bytes : Core.LIMITS.controlReserveBytes),
        inactiveBytes: state ? state.inactiveBytes : 0 });
    },
    write(db, source, batchSize, progress, fault, operationId, callback) {
      assert(Core.allowedCatalogName(db === Core.DATABASES.A.mono ? 'A' : 'B', db));
      if (cancelled.has(operationId)) {
        callback(Object.assign(new Error('cancelled'), { code: 'LAB_CANCELLED' }));
        return;
      }
      pending = true;
      calls.writes += 1;
      calls.maxBatch = Math.max(calls.maxBatch, batchSize);
      pendingCandidate = { valid: true,
        target: { id: source.id, db, cycle: source.cycle, count: source.rows,
          variant: source.variant, mode: source.mode, bootId: source.bootId, owner: 'memory-owner' },
        marker: { owner: 'memory-owner', id: source.id, db, cycle: source.cycle,
          expectedCount: source.rows, committedCount: 0, status: 'writing' },
        committedCount: 0, status: 'writing' };
      if (this.failBeforeCandidateMarker) {
        this.failBeforeCandidateMarker = false;
        pendingCandidate = { valid: true, markerMissing: true, empty: true,
          target: Object.assign({}, pendingCandidate.target, { certainty: 'writing', committedRows: 0 }),
          marker: null };
        callback(Object.assign(new Error('open failed'), { code: 'IDB_OPEN_FAILED' }));
        return;
      }
      const saved = [];
      let written = 0;
      const failing = fault || this.failNativeQuota;
      const stopAt = failing ? Math.min(source.rows, 1300) : source.rows;
      this.failNativeQuota = false;
      const writeBatch = () => {
        if (cancelled.has(operationId)) {
          callback(Object.assign(new Error('cancelled'), { code: 'LAB_CANCELLED' }));
          return;
        }
        const end = Math.min(stopAt, written + batchSize);
        for (; written < end; written += 1) saved.push(Core.catalogRecord(written, source.id, source.cycle));
        pendingCandidate.marker.committedCount = written;
        pendingCandidate.committedCount = written;
        if (progress) progress(written, source.rows);
        if (written < stopAt) {
          setImmediate(writeBatch);
          return;
        }
        catalogs.set(source.id, { db, records: saved, metadata: 0, cycle: source.cycle });
        if (failing) {
          const nativeQuota = failing === true;
          callback(Object.assign(new Error('simulated'), {
            code: nativeQuota ? 'NATIVE_QUOTA' : (fault === 'quota' ? 'SIMULATED_QUOTA' : 'SIMULATED_WRITE')
          }));
          return;
        }
        const groupIds = new Set(saved.map(record => record.groupId));
        catalogs.get(source.id).metadata = 1 + groupIds.size;
        pendingCandidate.marker.status = 'complete';
        pendingCandidate.status = 'complete';
        callback(null);
      };
      writeBatch();
    },
    verify(db, id, rows, cycle, operationId, progress, callback) {
      calls.verifies += 1;
      const catalog = catalogs.get(id);
      if (!catalog || catalog.db !== db || catalog.records.length !== rows ||
          catalog.records.some((record, index) =>
            JSON.stringify(record) !== JSON.stringify(Core.catalogRecord(index, id, cycle)))) {
        callback(Object.assign(new Error('invalid'), { code: 'CATALOG_CONTENT_INVALID' }));
        return;
      }
      callback(null);
    },
    verifyCandidate(evidence, operationId, progress, callback) {
      calls.candidateVerifies += 1;
      const marker = evidence && evidence.marker;
      const target = evidence && evidence.target;
      const catalog = target && catalogs.get(target.id);
      if (!evidence || !evidence.valid || !marker || !target ||
          marker.owner !== 'memory-owner' || marker.db !== target.db ||
          (marker.committedCount && (!catalog || catalog.db !== target.db ||
            catalog.records.length !== marker.committedCount)) ||
          (catalog && catalog.records.some((record, index) =>
            JSON.stringify(record) !== JSON.stringify(Core.catalogRecord(index, target.id, marker.cycle))))) {
        callback(Object.assign(new Error('candidate evidence invalid'), { code: 'RECOVERY_EVIDENCE_INVALID' }));
        return;
      }
      callback(null);
    },
    clearEmptyCandidate(target, expectedState, operationId, callback) {
      if (this.beforeEmptyClear) this.beforeEmptyClear();
      const catalog = catalogs.get(target.id);
      if (!pending || !pendingCandidate || !pendingCandidate.markerMissing ||
          JSON.stringify(pendingCandidate.target) !== JSON.stringify(target) ||
          JSON.stringify(state) !== JSON.stringify(expectedState) || catalog) {
        callback(Object.assign(new Error('changed'), { code: 'RECOVERY_EMPTY_CHANGED' }));
        return;
      }
      pending = false;
      pendingCandidate = null;
      calls.emptyClears += 1;
      callback(null);
    },
    publish(next, callback) {
      state = clone(next);
      if (state) state.pending = null;
      pending = false;
      pendingCandidate = null;
      calls.published += 1;
      callback(null);
    },
    remove(db, id, active, operationId, progress, callback) {
      assert.equal(state.locked, true);
      assert.equal((state.recoveryCandidate || state.inactive).id, id);
      assert.equal(state.cleanupPending.id, id);
      assert(!active || id !== active.id);
      assert(Core.allowedCatalogName(db === Core.DATABASES.A.mono ? 'A' : 'B', db));
      catalogs.delete(id);
      calls.removes += 1;
      callback(null);
    },
    catalogPresence(db, id, callback) {
      const value = catalogs.get(id);
      callback(null, { empty: !value, entries: value ? value.records.length : 0, metadata: value ? 1 : 0 });
    },
    cancel(id) { cancelled.add(id); },
    releaseOperation(id) { cancelled.delete(id); }
  };
}

function engine(storage, bootId, fault, batchRows) {
  return Core.create(storage, {
    bootId,
    fault: fault || '',
    batchRows: batchRows || 100,
    now: (() => { let value = 100; return () => ++value; })(),
    setTimeout: () => 1,
    clearTimeout() {}
  });
}

function run(action) {
  return new Promise((resolve, reject) => {
    action((error, result, elapsed) => {
      if (error) reject(error);
      else resolve({ result, elapsed });
    });
  });
}

test('synthetic records match the StreamX 1.4.2 record and index contract', () => {
  const records = Core.makeCatalog(30, 'synthetic-generation', 2);
  assert.equal(records.length, 30);
  assert.deepEqual(new Set(records.map(record => record.type)), new Set(['live', 'movies', 'series']));
  assert(Core.validateCatalog(records, 30, 'synthetic-generation', 2));
  assert.equal(records[0].formatVersion, 1);
  assert.equal(records[0].sequence, 0);
  assert.equal(records[0].duplicateIndex, 0);
  assert.match(records[0].stableId, /^e1:/);
  assert.match(records[0].groupId, /^g1:/);
  assert.equal(records[0].searchName, records[0].name.toLowerCase());
  assert.match(records[0].url, /^synthetic:\/\//);
  for (const record of records) {
    assert.deepEqual(Catalog.validateStored(record, 'synthetic-generation', record.sequence), { valid: true });
  }
  const changed = clone(records);
  changed[0].sequence = 29;
  assert.equal(Core.validateCatalog(changed, 30, 'synthetic-generation', 2), false);
});

test('all sizes derive bounded real groups with accurate metadata and first-sequence ordering', () => {
  for (const rows of [30, 60, 120, 240, 50000]) {
    const observed = new Map();
    for (let index = 0; index < rows; index += 1) {
      const record = Core.catalogRecord(index, 'groups', 0);
      const key = record.type + ':' + record.groupId;
      const entry = observed.get(key) || { type: record.type, name: record.group, count: 0, first: index };
      entry.count += 1;
      observed.set(key, entry);
    }
    let total = 0;
    for (const type of ['live', 'movies', 'series']) {
      let first = -1;
      for (let number = 1; number <= Core.groupCount(rows, type); number += 1) {
        const group = Core.groupRecord('groups', 0, rows, type, number);
        const entry = observed.get(type + ':' + group.groupId);
        assert(entry);
        assert.equal(group.name, entry.name);
        assert.equal(group.count, entry.count);
        assert.equal(group.firstSequence, entry.first);
        assert(group.firstSequence > first);
        first = group.firstSequence;
        total += 1;
      }
    }
    assert.equal(total, observed.size);
    assert(total <= 239);
    if (rows === 50000) {
      assert.equal(total, 239);
      assert.deepEqual(['live', 'movies', 'series'].map(type => Core.groupCount(rows, type)),
        [80, 80, 79]);
    }
  }
});

test('A initializes and exchanges whole catalogs in one allow-listed database', async () => {
  const storage = memoryStorage(), app = engine(storage, 'boot-a');
  await run(callback => app.initialize('A', 'A', 30, callback));
  const old = storage.catalogs.get('phase6c2-A-g0');
  await run(callback => app.exchange('A', 'A', 30, callback));
  const state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(old.db, Core.DATABASES.A.mono);
  assert.equal(state.active.db, Core.DATABASES.A.mono);
  assert.equal(state.inactive.db, Core.DATABASES.A.mono);
  assert.notEqual(state.active.id, state.inactive.id);
  assert.equal(storage.calls.maxBatch, Core.LIMITS.batchRows);
  assert.equal(storage.calls.published, 2);
});

test('B uses distinct catalog databases and receives byte-identical paired fixtures', async () => {
  const aStorage = memoryStorage(), a = engine(aStorage, 'boot-a');
  const bStorage = memoryStorage(), b = engine(bStorage, 'boot-b');
  await run(callback => a.initialize('A', 'A', 30, callback));
  await run(callback => b.initialize('B', 'B', 30, callback));
  await run(callback => a.exchange('A', 'A', 30, callback));
  await run(callback => b.exchange('B', 'B', 30, callback));
  const aCurrent = aStorage.catalogs.get('phase6c2-A-g1').records;
  const bCurrent = bStorage.catalogs.get('phase6c2-B-g1').records;
  assert.deepEqual(aCurrent.map(record => {
    const paired = clone(record);
    paired.catalogId = 'same-fixture';
    return paired;
  }), bCurrent.map(record => {
    const paired = clone(record);
    paired.catalogId = 'same-fixture';
    return paired;
  }));
  assert.notEqual(bStorage.catalogs.get('phase6c2-B-g0').db,
    bStorage.catalogs.get('phase6c2-B-g1').db);
});

test('all generated sizes are bounded and both retained generations fit the logical ceiling', () => {
  for (const rows of [30, 60, 120, 240]) {
    const records = Core.makeCatalog(rows, 'capacity-check', 0);
    const bytes = Core.logicalCatalogBytes(records);
    assert(rows <= Core.LIMITS.maxRows);
    assert(bytes * 2 <= Core.LIMITS.maxLogicalBytes);
  }
  assert.equal(Core.isSize(240), true);
  assert.equal(Core.isSize(250), false);
  assert.equal(Core.LIMITS.defaultRows, 30);
  assert.equal(Core.isSize(50000), true);
  assert.deepEqual([30, 60, 120, 240, 50000].map(Core.isSize), [true, true, true, true, true]);
  assert.equal(Core.isSize(300), false);
  assert.equal(Core.isSize(50001), false);
  assert(Core.estimateCatalogBytes(50000, 'max-test', 0) * 2 +
    Core.LIMITS.controlReserveBytes <= Core.LIMITS.maxLogicalBytes);
  assert.equal(Core.allowedCatalogName('A', 'streamx-catalog-v1'), false);
  assert.equal(Core.allowedCatalogName('B', Core.DATABASES.B.a), true);
});

test('50,000-row A run keeps both full generations and writes only bounded batches', async () => {
  const storage = memoryStorage(), app = engine(storage, 'large-a');
  await run(callback => app.initialize('A', 'A', 50000, callback));
  const first = storage.catalogs.get('phase6c2-A-g0');
  await run(callback => app.exchange('A', 'A', 50000, callback));
  const state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(first.records.length, 50000);
  assert.equal(storage.catalogs.get(state.active.id).records.length, 50000);
  assert.equal(storage.catalogs.get(state.inactive.id).records.length, 50000);
  assert.equal(state.active.id, 'phase6c2-A-g1');
  assert(state.logicalBytes <= Core.LIMITS.maxLogicalBytes);
  assert.equal(storage.calls.maxBatch, Core.LIMITS.batchRows);
});

test('6C.2 alternative A batch profiles stay bounded and are comparable', async () => {
  assert.deepEqual(Core.LIMITS.batchProfiles, [50, 100, 250]);
  for (const batchRows of Core.LIMITS.batchProfiles) {
    const storage = memoryStorage();
    const app = engine(storage, 'batch-' + batchRows, '', batchRows);
    await run(callback => app.initialize('A', 'A', 240, callback));
    assert.equal(storage.calls.maxBatch, batchRows);
    assert(storage.calls.maxBatch <= 250);
    await run(callback => app.exchange('A', 'A', 240, callback));
    const state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
    assert.equal(state.active.id, 'phase6c2-A-g1');
    assert(state.logicalBytes <= Core.LIMITS.maxLogicalBytes);
  }
});

test('50,000-row B run is payload-equivalent to A while retaining separate slots', async () => {
  const aStorage = memoryStorage(), bStorage = memoryStorage();
  await run(callback => engine(aStorage, 'paired-a').initialize('A', 'A', 50000, callback));
  await run(callback => engine(aStorage, 'paired-a').exchange('A', 'A', 50000, callback));
  await run(callback => engine(bStorage, 'paired-b').initialize('B', 'B', 50000, callback));
  await run(callback => engine(bStorage, 'paired-b').exchange('B', 'B', 50000, callback));
  const aActive = aStorage.catalogs.get('phase6c2-A-g1').records;
  const bActive = bStorage.catalogs.get('phase6c2-B-g1').records;
  assert.equal(aActive.length, 50000);
  assert.equal(bActive.length, 50000);
  for (let i = 0; i < aActive.length; i += 1) {
    const a = clone(aActive[i]), b = clone(bActive[i]);
    a.catalogId = 'paired';
    b.catalogId = 'paired';
    assert.deepEqual(a, b);
  }
  assert.equal(bStorage.catalogs.get('phase6c2-B-g0').db, Core.DATABASES.B.a);
  assert.equal(bStorage.catalogs.get('phase6c2-B-g1').db, Core.DATABASES.B.b);
});

test('quota after 1,300 committed entries leaves old active intact and recoverable separately', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'quota-base').initialize('A', 'A', 50000, callback));
  const previous = storage.catalogs.get('phase6c2-A-g0');
  await assert.rejects(run(callback => engine(storage, 'quota-run', 'quota')
    .exchange('A', 'A', 50000, callback)), error => error.code === 'SIMULATED_QUOTA');
  let inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.state.active.id, 'phase6c2-A-g0');
  assert.equal(inventory.pending, true);
  assert.equal(inventory.pendingCandidate.committedCount, 1300);
  assert.equal(storage.catalogs.get('phase6c2-A-g0'), previous);
  await run(callback => engine(storage, 'quota-restart').verifyRestart(callback));
  inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.pending, false);
  assert.equal(inventory.state.active.id, 'phase6c2-A-g0');
  assert.equal(inventory.state.recoveryCandidate.committedRows, 1300);
  await run(callback => engine(storage, 'quota-restart').cleanup(true, callback,
    { id: 'phase6c2-A-g1', db: Core.DATABASES.A.mono, cycle: 1 }));
  inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.state.active.id, 'phase6c2-A-g0');
  assert.equal(inventory.state.recoveryCandidate, null);
  assert.equal(storage.catalogs.has('phase6c2-A-g1'), false);
});

test('markerless empty pending initialization or exchange clears only after restart and explicit confirmation', async () => {
  for (const variant of ['A', 'B']) {
    for (const hasActive of [false, true]) {
      const storage = memoryStorage();
      if (hasActive) await run(callback => engine(storage, 'base').initialize(variant, variant, 30, callback));
      storage.failBeforeCandidateMarker = true;
      const interrupted = engine(storage, 'write-boot');
      await assert.rejects(run(callback => hasActive ?
        interrupted.exchange(variant, variant, 30, callback) :
        interrupted.initialize(variant, variant, 30, callback)), error => error.code === 'IDB_OPEN_FAILED');
      const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
      const target = inventory.pendingCandidate.target;
      await assert.rejects(run(callback => interrupted.cleanup(true, callback, target)),
        error => error.code === 'LAB_DELETE_NOT_AUTHORIZED');
      await assert.rejects(run(callback => engine(storage, 'new-boot').cleanup(false, callback, target)),
        error => error.code === 'LAB_DELETE_NOT_AUTHORIZED');
      await assert.rejects(run(callback => engine(storage, 'new-boot').cleanup(true, callback,
        { id: 'other', db: target.db, cycle: target.cycle })),
      error => error.code === 'LAB_DELETE_NOT_AUTHORIZED');
      const verifiedBefore = storage.calls.verifies;
      const result = await run(callback => engine(storage, 'new-boot').cleanup(true, callback, target));
      assert.equal(result.result.phase, 'empty-candidate-cleared');
      assert.equal(storage.calls.verifies - verifiedBefore, hasActive ? 1 : 0);
      const after = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
      assert.equal(after.pending, false);
      assert.equal(after.state && after.state.active.id, hasActive ? 'phase6c2-' + variant + '-g0' : null);
      assert.equal(storage.calls.removes, 0);
    }
  }
});

test('markerless recovery remains locked if candidate data or active contents are ambiguous', async () => {
  for (const problem of ['entry', 'metadata', 'active', 'late-entry']) {
    const storage = memoryStorage();
    await run(callback => engine(storage, 'base').initialize('A', 'A', 30, callback));
    storage.failBeforeCandidateMarker = true;
    await assert.rejects(run(callback => engine(storage, 'interrupted')
      .exchange('A', 'A', 30, callback)), error => error.code === 'IDB_OPEN_FAILED');
    const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
    const target = inventory.pendingCandidate.target;
    const insertCandidate = () => storage.catalogs.set(target.id, { db: target.db,
      records: problem === 'metadata' ? [] : [Core.catalogRecord(0, target.id, target.cycle)],
      metadata: problem === 'metadata' ? 1 : 0 });
    if (problem === 'active') storage.catalogs.get('phase6c2-A-g0').records[0].name = 'corrupt';
    else if (problem === 'late-entry') storage.beforeEmptyClear = insertCandidate;
    else insertCandidate();
    await assert.rejects(run(callback => engine(storage, 'new-boot').cleanup(true, callback, target)));
    const after = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
    assert.equal(after.pending, true);
    assert.equal(after.state.active.id, 'phase6c2-A-g0');
    assert.equal(storage.calls.emptyClears, 0);
  }
});

test('candidate recovery does not grant restart proof when active catalog verification fails', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'active-integrity-base').initialize('A', 'A', 50000, callback));
  await assert.rejects(run(callback => engine(storage, 'active-integrity-write', 'quota')
    .exchange('A', 'A', 50000, callback)), error => error.code === 'SIMULATED_QUOTA');
  storage.catalogs.get('phase6c2-A-g0').records[0].name = 'corrupt-active';
  const candidateVerifiesBefore = storage.calls.candidateVerifies;
  await assert.rejects(run(callback => engine(storage, 'active-integrity-restart').verifyRestart(callback)),
    error => error.code === 'CATALOG_CONTENT_INVALID');
  const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.pending, true);
  assert.equal(inventory.state.restartProof, null);
  assert.equal(storage.calls.candidateVerifies, candidateVerifiesBefore);
});

test('partially deleted candidate remains explicitly locked after fresh inventory', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'partial-base').initialize('A', 'A', 50000, callback));
  await assert.rejects(run(callback => engine(storage, 'partial-write', 'quota')
    .exchange('A', 'A', 50000, callback)), error => error.code === 'SIMULATED_QUOTA');
  await run(callback => engine(storage, 'partial-proof').verifyRestart(callback));
  const remove = storage.remove;
  storage.remove = function (db, id, active, operationId, progress, callback) {
    const catalog = storage.catalogs.get(id);
    catalog.records = catalog.records.slice(0, 300);
    callback(Object.assign(new Error('interrupted deletion'), { code: 'IDB_TRANSACTION_ABORTED' }));
  };
  await assert.rejects(run(callback => engine(storage, 'partial-proof').cleanup(true, callback,
    { id: 'phase6c2-A-g1', db: Core.DATABASES.A.mono, cycle: 1 })),
  error => error.code === 'IDB_TRANSACTION_ABORTED');
  storage.remove = remove;
  await assert.rejects(run(callback => engine(storage, 'partial-delete-restart').verifyRestart(callback)),
    error => error.code === 'LAB_CLEANUP_PARTIAL_DELETE_UNKNOWN');
  const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.state.locked, true);
  assert.equal(inventory.state.active.id, 'phase6c2-A-g0');
  assert.equal(storage.catalogs.get('phase6c2-A-g0').records.length, 50000);
});

test('write, validation, pre-publication and simulated quota failures stop without publishing', async () => {
  for (const [fault, code] of [
    ['write', 'SIMULATED_WRITE'],
    ['verify', 'SIMULATED_VERIFY'],
    ['beforePublish', 'SIMULATED_BEFOREPUBLISH'],
    ['quota', 'SIMULATED_QUOTA']
  ]) {
    const storage = memoryStorage();
    const normal = engine(storage, 'boot-1');
    await run(callback => normal.initialize('A', 'A', 30, callback));
    const before = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
    const failing = engine(storage, 'boot-2', fault);
    await assert.rejects(run(callback => failing.exchange('A', 'A', 30, callback)),
      error => error.code === code);
    const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
    const after = inventory.state;
    assert.equal(storage.calls.published, 1);
    assert.equal(after.active.id, before.active.id);
    assert.equal(inventory.pending, true);
    if (fault === 'write' || fault === 'quota') {
      assert.equal(storage.catalogs.get('phase6c2-A-g1').records.length,
        Math.min(30, Core.LIMITS.batchRows));
    }
  }
});

test('post-publication uncertainty locks the active state and native quota stays distinct', async () => {
  const storage = memoryStorage(), initial = engine(storage, 'boot-a');
  await run(callback => initial.initialize('B', 'B', 30, callback));
  await assert.rejects(run(callback => engine(storage, 'boot-b', 'afterPublish')
    .exchange('B', 'B', 30, callback)), error => error.code === 'SIMULATED_AFTERPUBLISH');
  const state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(state.locked, true);
  assert.notEqual(state.active.id, 'phase6c2-B-g0');
  assert.notEqual('NATIVE_QUOTA', 'SIMULATED_QUOTA');
  await run(callback => engine(storage, 'boot-relaunched').verifyRestart(callback));
  const recovered = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(recovered.locked, false);
  assert.equal(recovered.restartProof.confirmed, true);

  const quotaStorage = memoryStorage(), baseline = engine(quotaStorage, 'boot-q');
  await run(callback => baseline.initialize('A', 'A', 30, callback));
  quotaStorage.failNativeQuota = true;
  await assert.rejects(run(callback => engine(quotaStorage, 'boot-q2')
    .exchange('A', 'A', 30, callback)), error => error.code === 'NATIVE_QUOTA');
  assert.equal(quotaStorage.calls.writes, 2);
});

test('restart needs a new boot token and explicit confirmation before only the inactive catalog is removed', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'boot-before').initialize('A', 'A', 30, callback));
  await run(callback => engine(storage, 'boot-before').exchange('A', 'A', 30, callback));
  await run(callback => engine(storage, 'boot-before').checkpoint(callback));
  await assert.rejects(run(callback => engine(storage, 'boot-before').verifyRestart(callback)),
    error => error.code === 'LAB_RESTART_NOT_PROVEN');
  await assert.rejects(run(callback => engine(storage, 'boot-after').cleanup(false, callback)),
    error => error.code === 'LAB_DELETE_NOT_AUTHORIZED');
  await run(callback => engine(storage, 'boot-after').verifyRestart(callback));
  const before = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  await run(callback => engine(storage, 'boot-after').cleanup(true, callback));
  const after = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(storage.catalogs.has(before.inactive.id), false);
  assert.equal(storage.catalogs.has(before.active.id), true);
  assert.equal(after.inactive, null);
  assert.equal(storage.calls.removes, 1);
});

test('unclear cleanup is locked and resolved only by a fresh full restart inspection', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'clean-before').initialize('A', 'A', 30, callback));
  await run(callback => engine(storage, 'clean-before').exchange('A', 'A', 30, callback));
  await run(callback => engine(storage, 'clean-before').checkpoint(callback));
  await run(callback => engine(storage, 'clean-after-checkpoint').verifyRestart(callback));
  const current = engine(storage, 'clean-after-checkpoint', 'cleanupAfterDelete');
  await assert.rejects(run(callback => current.cleanup(true, callback)),
    error => error.code === 'SIMULATED_CLEANUP_AFTER_DELETE');
  let state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(state.locked, true);
  assert(state.cleanupPending);
  await run(callback => engine(storage, 'clean-relaunched').verifyRestart(callback));
  state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(state.locked, false);
  assert.equal(state.inactive, null);
  assert.equal(state.active.id, 'phase6c2-A-g1');
});

test('retired cleanup failures before and after deletion preserve safe recovery', async () => {
  for (const fault of ['cleanup', 'cleanupAfterDelete']) {
    const storage = memoryStorage();
    await run(callback => engine(storage, 'before').initialize('B', 'B', 30, callback));
    await run(callback => engine(storage, 'before').checkpoint(callback));
    await run(callback => engine(storage, 'after').verifyRestart(callback));
    await run(callback => engine(storage, 'after').retire(callback));
    await assert.rejects(run(callback => engine(storage, 'after', fault).cleanup(true, callback)),
      error => error.code === (fault === 'cleanup' ? 'SIMULATED_CLEANUP' : 'SIMULATED_CLEANUP_AFTER_DELETE'));
    let state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
    if (fault === 'cleanup') {
      assert.equal(state.locked, false);
      assert.equal(storage.catalogs.has(state.inactive.id), true);
      await run(callback => engine(storage, 'after').cleanup(true, callback));
    } else {
      assert.equal(state.locked, true);
      assert.equal(storage.catalogs.has(state.inactive.id), false);
      await assert.rejects(run(callback => engine(storage, 'after').verifyRestart(callback)),
        error => error.code === 'LAB_RESTART_NOT_PROVEN');
      await run(callback => engine(storage, 'new-boot').verifyRestart(callback));
    }
    state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
    assert.equal(state, null);
  }
});

test('cleanup checks the confirmed inactive identity again inside the engine', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'before').initialize('A', 'A', 30, callback));
  await run(callback => engine(storage, 'before').exchange('A', 'A', 30, callback));
  await run(callback => engine(storage, 'before').checkpoint(callback));
  await run(callback => engine(storage, 'after').verifyRestart(callback));
  await assert.rejects(run(callback => engine(storage, 'after').cleanup(true, callback,
    { db: Core.DATABASES.A.mono, id: 'different', cycle: 0 })),
  error => error.code === 'LAB_DELETE_TARGET_INVALID');
  assert.equal(storage.calls.removes, 0);
});

test('cancelling inventory or verification settles before release and does not poison the next engine', async () => {
  for (const phase of ['inventory', 'verify']) {
    const storage = memoryStorage();
    await run(callback => engine(storage, 'base').initialize('A', 'A', 30, callback));
    const original = storage[phase === 'inventory' ? 'inspect' : 'verify'];
    const method = phase === 'inventory' ? 'inspect' : 'verify';
    const ids = [], released = [];
    const release = storage.releaseOperation;
    storage.releaseOperation = function (id) { released.push(id); release.call(storage, id); };
    let delayed, progress, firstId;
    storage[method] = function (...args) {
      const id = phase === 'inventory' ? args[0] : args[4];
      ids.push(id);
      if (!delayed) {
        firstId = id;
        progress = phase === 'inventory' ? args[1] : args[5];
        delayed = () => args[args.length - 1](Object.assign(new Error('aborted'),
          { code: 'IDB_TRANSACTION_ABORTED' }));
        return;
      }
      return original.apply(storage, args);
    };
    const app = engine(storage, 'cancel-' + phase);
    let settled = false;
    const pending = run(callback => app.exchange('A', 'A', 30, (...args) => {
      settled = true;
      callback(...args);
    }));
    assert.equal(app.cancel(), true);
    progress(1);
    assert.equal(settled, false);
    assert.deepEqual(released, []);
    delayed();
    await assert.rejects(pending, error => error.code === 'LAB_CANCELLED');
    assert.deepEqual(released, [firstId]);
    await run(callback => engine(storage, 'next-' + phase).exchange('A', 'A', 30, callback));
    assert.notEqual(ids[1], firstId);
  }
});

test('a late write callback after cancellation cannot publish a stale catalog', async () => {
  const storage = memoryStorage();
  let delayed;
  const write = storage.write;
  storage.write = function (db, records, batchSize, progress, fault, operationId, callback) {
    delayed = function () { write.call(storage, db, records, batchSize, progress, fault, operationId, callback); };
  };
  const app = engine(storage, 'late-callback');
  let settled = false;
  const pending = run(callback => app.initialize('A', 'A', 30, function (error, result, elapsed) {
    settled = true;
    callback(error, result, elapsed);
  }));
  assert.equal(app.cancel(), true);
  await Promise.resolve();
  assert.equal(settled, false);
  delayed();
  await assert.rejects(pending,
    error => error.code === 'LAB_CANCELLED');
  const state = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(state.state, null);
  assert.equal(storage.calls.published, 0);
});

test('exchange batch observers ignore events after cancellation and settlement', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'batch-base').initialize('A', 'A', 30, callback));
  const events = [];
  let observe, complete;
  storage.write = function (db, source, batchSize, progress, fault, operationId, callback, onBatch) {
    observe = onBatch;
    complete = callback;
  };
  const app = Core.create(storage, { bootId: 'batch-observer',
    onWriteBatch(event) { events.push(event); }, setTimeout: () => 1, clearTimeout() {} });
  const pending = run(callback => app.exchange('A', 'A', 30, callback));
  observe({ outcome: 'complete' });
  assert.equal(events.length, 1);
  assert.equal(app.cancel(), true);
  observe({ outcome: 'abort' });
  complete(Object.assign(new Error('cancelled'), { code: 'LAB_CANCELLED' }));
  await assert.rejects(pending, error => error.code === 'LAB_CANCELLED');
  observe({ outcome: 'complete' });
  assert.equal(events.length, 1);
  const inventory = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(inventory.state.active.id, 'phase6c2-A-g0');
  assert.equal(storage.calls.published, 1);
});

test('late native-style write errors settle only after cancellation and never publish', async () => {
  const storage = memoryStorage();
  let lateError;
  storage.write = function (db, source, batchSize, progress, fault, operationId, callback) {
    lateError = function () {
      callback(Object.assign(new Error('late quota'), { code: 'NATIVE_QUOTA' }));
    };
  };
  const app = engine(storage, 'late-error');
  let settled = false;
  const pending = run(callback => app.initialize('A', 'A', 30, error => {
    settled = true;
    callback(error);
  }));
  assert.equal(app.cancel(), true);
  await Promise.resolve();
  assert.equal(settled, false);
  lateError();
  await assert.rejects(pending, error => error.code === 'LAB_CANCELLED');
  assert.equal(storage.calls.published, 0);
});

test('one engine rejects competing operations while a write callback is pending', async () => {
  const storage = memoryStorage();
  let delayed;
  const write = storage.write;
  storage.write = function (db, records, batchSize, progress, fault, operationId, callback) {
    delayed = function () {
      write.call(storage, db, records, batchSize, progress, fault, operationId, callback);
    };
  };
  const app = engine(storage, 'competing-run');
  const first = run(callback => app.initialize('A', 'A', 30, callback));
  await assert.rejects(run(callback => app.exchange('A', 'A', 30, callback)),
    error => error.code === 'LAB_BUSY');
  delayed();
  await first;
  assert.equal(storage.calls.published, 1);
});

test('A then B and B then A require a restart-proven retirement; B slots reverse on the next exchange', async () => {
  const storage = memoryStorage();
  await run(callback => engine(storage, 'a1').initialize('A', 'A', 30, callback));
  await run(callback => engine(storage, 'a1').exchange('A', 'A', 30, callback));
  await run(callback => engine(storage, 'a1').checkpoint(callback));
  await run(callback => engine(storage, 'a2').verifyRestart(callback));
  await run(callback => engine(storage, 'a2').cleanup(true, callback));
  await run(callback => engine(storage, 'a2').exchange('A', 'A', 30, callback));
  await run(callback => engine(storage, 'a2').checkpoint(callback));
  await run(callback => engine(storage, 'a3').verifyRestart(callback));
  await run(callback => engine(storage, 'a3').cleanup(true, callback));
  await run(callback => engine(storage, 'a3').retire(callback));
  await run(callback => engine(storage, 'a3').cleanup(true, callback));
  await run(callback => engine(storage, 'b1').initialize('B', 'B', 30, callback));
  await run(callback => engine(storage, 'b1').exchange('B', 'B', 30, callback));
  let state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(state.active.db, Core.DATABASES.B.b);
  assert.equal(state.inactive.db, Core.DATABASES.B.a);
  await run(callback => engine(storage, 'b1').checkpoint(callback));
  await run(callback => engine(storage, 'b2').verifyRestart(callback));
  await run(callback => engine(storage, 'b2').cleanup(true, callback));
  await run(callback => engine(storage, 'b2').exchange('B', 'B', 30, callback));
  state = (await new Promise(resolve => storage.inspect((error, value) => resolve(value)))).state;
  assert.equal(state.active.db, Core.DATABASES.B.a);
  assert.equal(state.inactive.db, Core.DATABASES.B.b);
});

test('manifest and source are isolated from production storage and release allowlists', () => {
  const labRoot = path.resolve(__dirname, '..');
  const manifest = fs.readFileSync(path.join(labRoot, 'app/config.xml'), 'utf8');
  const storage = fs.readFileSync(path.join(labRoot, 'app/storage.js'), 'utf8');
  const core = fs.readFileSync(path.join(labRoot, 'app/core.js'), 'utf8');
  assert.match(manifest, /required_version="4\.0"/);
  assert.match(manifest, /profile name="tv-samsung"/);
  assert.match(manifest, /Sx6C2Lab/);
  assert.doesNotMatch(manifest, /<tizen:privilege/);
  for (const forbidden of ['databases(', 'deleteDatabase(', 'localStorage', 'XMLHttpRequest', 'fetch(']) {
    assert.equal(storage.includes(forbidden), false, forbidden);
  }
  for (const name of Object.values(Core.DATABASES.B)) assert(core.includes(name));
  const release = require('../../../scripts/prepare-release');
  assert.equal(release.PUBLIC.some(file => file.indexOf('labs/') === 0), false);
});
