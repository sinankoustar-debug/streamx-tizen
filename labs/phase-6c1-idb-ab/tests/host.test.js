'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../app/core');
const Catalog = require('../../../js/catalog');

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function memoryStorage() {
  const catalogs = new Map();
  const cancelled = new Set();
  let state = null;
  let pending = false;
  const calls = { writes: 0, verifies: 0, removes: 0, maxBatch: 0, published: 0 };
  return {
    calls,
    catalogs,
    inspect(callback) {
      const bytes = state ? state.logicalBytes : 0;
      const catalogList = Array.from(catalogs.entries()).map(([id, value]) => {
        const groups = new Set(value.records.map(record => record.groupId));
        return { id, entries: value.records.length, metadata: groups.size + 1, databases: [value.db] };
      });
      const entries = catalogList.reduce((total, item) => total + item.entries, 0);
      const metadataRows = catalogList.reduce((total, item) => total + item.metadata, 0);
      callback(null, { state: clone(state), pending,
        catalogs: catalogList, catalogIds: catalogList.map(item => item.id),
        entries, metadataRows,
        logicalBytes: Math.max(bytes, entries ? bytes : Core.LIMITS.controlReserveBytes),
        inactiveBytes: state ? state.inactiveBytes : 0 });
    },
    write(db, records, batchSize, progress, fault, operationId, callback) {
      assert(Core.allowedCatalogName(db === Core.DATABASES.A.mono ? 'A' : 'B', db));
      if (cancelled.has(operationId)) {
        callback(Object.assign(new Error('cancelled'), { code: 'LAB_CANCELLED' }));
        return;
      }
      pending = true;
      calls.writes += 1;
      calls.maxBatch = Math.max(calls.maxBatch, batchSize);
      if (this.failNativeQuota) {
        this.failNativeQuota = false;
        callback(Object.assign(new Error('synthetic native quota'), { code: 'NATIVE_QUOTA' }));
        return;
      }
      for (let offset = 0; offset < (fault ? batchSize : records.length); offset += batchSize) {
        const batch = records.slice(offset, offset + batchSize);
        assert(batch.length <= batchSize);
        if (progress) progress(Math.min(records.length, offset + batchSize));
      }
      catalogs.set(records[0].catalogId, {
        db, records: clone(fault ? records.slice(0, batchSize) : records)
      });
      callback(fault ? Object.assign(new Error('simulated'), {
        code: fault === 'quota' ? 'SIMULATED_QUOTA' : 'SIMULATED_WRITE'
      }) : null);
    },
    verify(db, id, rows, callback) {
      calls.verifies += 1;
      const record = catalogs.get(id);
      callback(null, record && record.db === db ? clone(record.records) : []);
    },
    publish(next, callback) {
      state = clone(next);
      if (state) state.pending = null;
      pending = false;
      calls.published += 1;
      callback(null);
    },
    remove(db, id, active, callback) {
      assert.equal(state.locked, true);
      assert.equal(state.inactive.id, id);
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
    cancel(id) { cancelled.add(id); }
  };
}

function engine(storage, bootId, fault) {
  return Core.create(storage, {
    bootId,
    fault: fault || '',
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

test('A initializes and exchanges whole catalogs in one allow-listed database', async () => {
  const storage = memoryStorage(), app = engine(storage, 'boot-a');
  await run(callback => app.initialize('A', 'A', 30, callback));
  const old = storage.catalogs.get('phase6c1-A-g0');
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
  const aCurrent = aStorage.catalogs.get('phase6c1-A-g1').records;
  const bCurrent = bStorage.catalogs.get('phase6c1-B-g1').records;
  assert.deepEqual(aCurrent.map(record => {
    const paired = clone(record);
    paired.catalogId = 'same-fixture';
    return paired;
  }), bCurrent.map(record => {
    const paired = clone(record);
    paired.catalogId = 'same-fixture';
    return paired;
  }));
  assert.notEqual(bStorage.catalogs.get('phase6c1-B-g0').db,
    bStorage.catalogs.get('phase6c1-B-g1').db);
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
  assert.equal(Core.allowedCatalogName('A', 'streamx-catalog-v1'), false);
  assert.equal(Core.allowedCatalogName('B', Core.DATABASES.B.a), true);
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
      assert.equal(storage.catalogs.get('phase6c1-A-g1').records.length, Core.LIMITS.batchRows);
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
  assert.notEqual(state.active.id, 'phase6c1-B-g0');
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
  assert.equal(state.active.id, 'phase6c1-A-g1');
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

test('a late write callback after cancellation cannot publish a stale catalog', async () => {
  const storage = memoryStorage();
  let delayed;
  const write = storage.write;
  storage.write = function (db, records, batchSize, progress, fault, operationId, callback) {
    delayed = function () { write.call(storage, db, records, batchSize, progress, fault, operationId, callback); };
  };
  const app = engine(storage, 'late-callback');
  const pending = run(callback => app.initialize('A', 'A', 30, callback));
  assert.equal(app.cancel(), true);
  await assert.rejects(pending,
    error => error.code === 'LAB_CANCELLED');
  delayed();
  const state = await new Promise(resolve => storage.inspect((error, value) => resolve(value)));
  assert.equal(state.state, null);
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
  assert.match(manifest, /Sx6C1ABLab/);
  assert.doesNotMatch(manifest, /<tizen:privilege/);
  for (const forbidden of ['databases(', 'deleteDatabase(', 'localStorage', 'XMLHttpRequest', 'fetch(']) {
    assert.equal(storage.includes(forbidden), false, forbidden);
  }
  for (const name of Object.values(Core.DATABASES.B)) assert(core.includes(name));
  const release = require('../../../scripts/prepare-release');
  assert.equal(release.PUBLIC.some(file => file.indexOf('labs/') === 0), false);
});
