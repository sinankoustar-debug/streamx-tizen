'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Prototype = require('./helpers/credential-keymanager-prototype.js');
const Repo = require('../js/catalog-repository.js'), { model } = require('./helpers/idb-model.js');
const makePlaylist = require('../scripts/generate-synthetic-playlist.js').makePlaylist;
const fixture = () => ({ host: 'synthetic-host.invalid', user: 'fictional-user', pass: 'fictional-value' });

function platform() {
  let data = null, save, reject, failure = null, deletes = 0;
  return {
    getDataAliasList() { if (failure === 'locked') throw Error('fictional-private-error'); return []; },
    getData(alias, password) {
      assert.deepEqual(alias, { name: 'streamx-host-experiment' }); assert.equal(password, null);
      if (failure === 'read') throw Error('fictional-private-error');
      return data;
    },
    saveData(name, value, password, success, error) {
      assert.equal(name, 'streamx-host-experiment'); assert.equal(password, null);
      let committed = false;
      save = () => { if (!committed) { data = value; committed = true; } success(); };
      reject = () => error(Error('fictional-private-error'));
      if (failure === 'throw') throw Error('fictional-private-error');
    },
    removeData(alias) {
      assert.deepEqual(alias, { name: 'streamx-host-experiment' }); deletes++;
      if (failure === 'delete') throw Error('fictional-private-error');
      data = null;
    },
    succeed() { save(); }, fail() { reject(); },
    setFailure(value) { failure = value; },
    data() { return data; }, deletes() { return deletes; }
  };
}
function result(method) {
  let calls = [];
  method((...args) => calls.push(args));
  return calls;
}

test('mock capability is fail-closed and persistence requires separate explicit consent', () => {
  const missing = Prototype.create(null);
  assert.deepEqual(missing.capability(), { session: true, persistent: false });
  assert.deepEqual(result(cb => missing.probe(cb)), [[null, 'unavailable']]);
  assert.deepEqual(result(cb => missing.requestPersistence(true, cb)), [['CREDENTIAL_PERSISTENCE_UNAVAILABLE', undefined]]);
  const mock = platform(), p = Prototype.create(mock);
  mock.setFailure('locked');
  assert.deepEqual(result(cb => p.probe(cb)), [['CREDENTIAL_FAILED', undefined]]);
  p.write(fixture(), true, () => {});
  assert.deepEqual(result(cb => p.requestPersistence(true, cb)), [['CREDENTIAL_PERSISTENCE_UNAVAILABLE', undefined]]);
  assert.equal(mock.data(), null);
  mock.setFailure(null);
  assert.deepEqual(result(cb => p.probe(cb)), [[null, 'mock-available']]);
  assert.equal(p.capability().persistent, false);
  p.write(fixture(), true, () => {});
  assert.deepEqual(result(cb => p.requestPersistence(false, cb)), [['CREDENTIAL_CONSENT_REQUIRED', undefined]]);
  assert.equal(mock.data(), null);
});

test('mock KeyManager uses documented call shapes and restores only validated data', () => {
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  assert.deepEqual(writes, []); mock.succeed();
  assert.deepEqual(writes, [[null, 'mock-persistent']]);
  const other = Prototype.create(mock);
  other.probe(() => {});
  assert.deepEqual(result(cb => other.restore(cb)), [[null, 'session']]);
  assert.deepEqual(other.read(), fixture());
  mock.setFailure('read');
  assert.deepEqual(result(cb => other.restore(cb)), [['CREDENTIAL_FAILED', undefined]]);
  assert.deepEqual(other.read(), fixture());
});

test('failed and thrown writes are sanitized and block new writes until confirmed removal', () => {
  for (const kind of ['callback', 'throw']) {
    const mock = platform(), p = Prototype.create(mock);
    p.probe(() => {});
    p.write(fixture(), true, () => {});
    if (kind === 'throw') mock.setFailure('throw');
    const writes = result(cb => p.requestPersistence(true, cb));
    if (kind === 'callback') mock.fail();
    assert.deepEqual(writes, [['CREDENTIAL_FAILED', undefined]]);
    assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
    assert.deepEqual(result(cb => p.write(fixture(), true, cb)), [['CREDENTIAL_BUSY', undefined]]);
    mock.setFailure(null);
    assert.deepEqual(result(cb => p.logout(cb)), [[null, undefined]]);
    assert.equal(p.read(), null);
  }
});

test('logout waits for late writes, fences callbacks and reports failed removal', () => {
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  const logout = result(cb => p.logout(cb));
  assert.deepEqual(writes, [['CREDENTIAL_CANCELLED', undefined]]); assert.equal(p.read(), null);
  assert.deepEqual(logout, []); assert.equal(mock.deletes(), 0);
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.setFailure('delete'); mock.succeed();
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.notEqual(mock.data(), null);
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.setFailure(null);
  assert.deepEqual(result(cb => p.logout(cb)), [[null, undefined]]);
  assert.equal(mock.data(), null);
  mock.succeed();
  assert.equal(mock.data(), null);
  assert.deepEqual(writes, [['CREDENTIAL_CANCELLED', undefined]]); assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
});

test('cancel fences a pending failure and deletes only after the outcome; unresolved saves remain blocked', () => {
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  const cancelled = result(cb => p.cancel(cb));
  assert.deepEqual(writes, [['CREDENTIAL_CANCELLED', undefined]]); assert.deepEqual(cancelled, []);
  assert.deepEqual(p.read(), fixture()); assert.equal(mock.deletes(), 0);
  assert.deepEqual(result(cb => p.requestPersistence(true, cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.fail();
  assert.deepEqual(cancelled, [[null, undefined]]); assert.equal(mock.deletes(), 1);
  assert.deepEqual(p.read(), fixture());
});

test('malformed or inaccessible mock data and platform getters fail closed', () => {
  const getter = Prototype.create({ get saveData() { throw Error('fictional-private-error'); } });
  assert.deepEqual(result(cb => getter.probe(cb)), [[null, 'unavailable']]);
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_INVALID', undefined]]);
  mock.setFailure('read');
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_FAILED', undefined]]);
  assert.equal(p.read(), null);
});

test('logout clears RAM even when a previous cancel is awaiting native settlement', () => {
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  p.write(fixture(), true, () => {});
  p.requestPersistence(true, () => {});
  const cancel = result(cb => p.cancel(cb));
  assert.deepEqual(result(cb => p.logout(cb)), [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(p.read(), null);
  mock.succeed();
  assert.deepEqual(cancel, [[null, undefined]]);
  assert.equal(mock.data(), null);
});

test('timeout reports uncertainty without deleting or allowing new operations before settlement', () => {
  let tick;
  const mock = platform(), p = Prototype.create(mock, {
    setTimeout(fn) { tick = fn; return 1; }, clearTimeout() {}
  });
  p.probe(() => {}); p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  const logout = result(cb => p.logout(cb));
  tick();
  assert.deepEqual(writes, [['CREDENTIAL_CANCELLED', undefined]]);
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(mock.deletes(), 0);
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.succeed();
  assert.equal(mock.data(), null); assert.equal(mock.deletes(), 1);
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
});

test('timed out saves cannot report late success; scheduler failures do not invoke save', () => {
  let tick;
  const mock = platform(), p = Prototype.create(mock, {
    setTimeout(fn) { tick = fn; return 1; }, clearTimeout() {}
  });
  p.probe(() => {}); p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  tick(); mock.succeed();
  assert.deepEqual(writes, [['CREDENTIAL_TIMEOUT', undefined]]);
  assert.deepEqual(result(cb => p.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  assert.deepEqual(result(cb => p.logout(cb)), [[null, undefined]]);
  assert.equal(mock.data(), null);
  const failed = Prototype.create(mock, { setTimeout() { throw Error('fictional-private-error'); } });
  failed.probe(() => {}); failed.write(fixture(), true, () => {});
  assert.deepEqual(result(cb => failed.requestPersistence(true, cb)), [['CREDENTIAL_FAILED', undefined]]);
});

test('a scheduler that expires synchronously then throws cannot notify twice', () => {
  const mock = platform(), p = Prototype.create(mock, {
    setTimeout(fn) { fn(); throw Error('fictional-private-error'); }, clearTimeout() {}
  });
  p.probe(() => {}); p.write(fixture(), true, () => {});
  const writes = result(cb => p.requestPersistence(true, cb));
  assert.deepEqual(writes, [['CREDENTIAL_TIMEOUT', undefined]]);
  assert.deepEqual(result(cb => p.write(fixture(), true, cb)), [[null, 'session']]);
  assert.equal(mock.data(), null);
  const events = [];
  p.requestPersistence(true, code => {
    events.push(code);
    p.logout(error => events.push(error));
  });
  assert.deepEqual(events, ['CREDENTIAL_TIMEOUT', 'CREDENTIAL_DELETE_UNCONFIRMED']);
  assert.equal(p.read(), null); assert.equal(mock.deletes(), 1);
});

test('mock provider operations do not alter the synthetic M3U catalog and source', async t => {
  const db = model(), repo = Repo.create({ indexedDB: db, keyRange: db.keyRange });
  const call = (method, ...args) => new Promise((resolve, reject) =>
    repo[method](...args, (error, value) => error ? reject(error) : resolve(value)));
  t.after(() => repo.close());
  const source = 'https://streamx-test.invalid/mock-isolation';
  await call('sync', { sourceUrl: source, text: makePlaylist(20) });
  const stores = ['appState', 'catalogMeta', 'catalogEntries'];
  const before = stores.map(name => db.inspect(Repo.DATABASE_NAME, name));
  const mock = platform(), p = Prototype.create(mock);
  p.probe(() => {});
  p.write(fixture(), true, () => {});
  p.requestPersistence(true, () => {});
  p.logout(() => {}); mock.succeed();
  assert.deepEqual(stores.map(name => db.inspect(Repo.DATABASE_NAME, name)), before);
  assert.equal((await call('getConfiguration', {})).activeUrl, source);
  assert.equal((await call('getActive')).catalog.count, 20);
});
