'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Session = require('../js/credential-session.js');
const KeyManagerProvider = require('./helpers/credential-keymanager-prototype.js');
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
      if (data === null) throw Error('not found');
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
      if (data === null) { const error = Error('not found'); error.name = 'NotFoundError'; throw error; }
      data = null;
    },
    succeed() { save(); }, fail() { reject(); },
    setFailure(value) { failure = value; },
    corrupt(value) { data = value; },
    data() { return data; }, deletes() { return deletes; }
  };
}
function clock() {
  let id = 0; const tasks = new Map();
  return {
    setTimeout(fn) { tasks.set(++id, fn); return id; },
    clearTimeout(id) { tasks.delete(id); },
    tick() { const list = [...tasks.values()]; tasks.clear(); list.forEach(fn => fn()); }
  };
}
function calls(run) { const result = []; run((...args) => result.push(args)); return result; }
function create(mock, options) {
  return Session.create(Object.assign({}, options || {}, { provider: KeyManagerProvider.create(mock) }));
}
function probe(session) { return calls(callback => session.probe(callback)); }

test('persistence capability is fail-closed and consent is distinct from explicit RAM-only choice', () => {
  const unavailable = create(null);
  assert.deepEqual(unavailable.capability(), { session: true, persistent: false });
  assert.deepEqual(calls(cb => unavailable.requestPersistence(true, cb)), [['CREDENTIAL_PERSISTENCE_UNAVAILABLE', undefined]]);
  const mock = platform(), session = create(mock);
  mock.setFailure('locked');
  assert.deepEqual(probe(session), [['CREDENTIAL_FAILED', undefined]]);
  assert.deepEqual(session.capability(), { session: true, persistent: false });
  mock.setFailure(null);
  assert.deepEqual(probe(session), [[null, 'available']]);
  assert.deepEqual(session.capability(), { session: true, persistent: true });
  session.write(fixture(), true, () => {});
  assert.deepEqual(calls(cb => session.requestPersistence(false, cb)), [['CREDENTIAL_CONSENT_REQUIRED', undefined]]);
  assert.deepEqual(calls(cb => session.requestPersistence('session', cb)), [[null, 'session']]);
  assert.equal(mock.data(), null);
  assert.deepEqual(calls(cb => session.requestPersistence(true, cb)), []);
  mock.succeed();
  assert.deepEqual(session.capability(), { session: true, persistent: true });
});

test('confirmed save restores a copied session and confirmed logout deletes the mock value', () => {
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  const saved = calls(cb => session.requestPersistence(true, cb));
  assert.deepEqual(saved, []); mock.succeed();
  assert.deepEqual(saved, [[null, 'persistent']]);
  const restored = create(mock); probe(restored);
  assert.deepEqual(calls(cb => restored.restore(cb)), [[null, 'session']]);
  assert.deepEqual(restored.read(), fixture());
  const value = restored.read(); value.pass = 'mutated';
  assert.deepEqual(restored.read(), fixture());
  assert.deepEqual(calls(cb => restored.logout(cb)), [[null, undefined]]);
  assert.equal(restored.read(), null); assert.equal(mock.data(), null);
});

test('logout before a provider probe cannot claim deletion; probe reconciles before new persistence', () => {
  const mock = platform(), writer = create(mock);
  probe(writer); writer.write(fixture(), true, () => {});
  writer.requestPersistence(true, () => {}); mock.succeed();
  const reader = create(mock);
  assert.deepEqual(calls(cb => reader.logout(cb)), [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.notEqual(mock.data(), null);
  probe(reader);
  assert.equal(mock.data(), null);
  assert.equal(mock.deletes(), 1);
  reader.write({ host: 'new-host.invalid', user: 'new-user', pass: 'new-fictional' }, true, () => {});
  const saved = calls(cb => reader.requestPersistence(true, cb));
  mock.succeed();
  assert.deepEqual(saved, [[null, 'persistent']]);
  assert.notEqual(mock.data(), null);
  assert.deepEqual(calls(cb => reader.logout(cb)), [[null, undefined]]);
  assert.equal(mock.data(), null);
});

test('unconfirmed logout is process-local and cannot promise a restart tombstone', () => {
  const mock = platform(), writer = create(mock);
  probe(writer); writer.write(fixture(), true, () => {});
  writer.requestPersistence(true, () => {}); mock.succeed();
  const loggingOut = create(mock);
  assert.deepEqual(calls(cb => loggingOut.logout(cb)), [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  const restarted = create(mock);
  probe(restarted);
  assert.deepEqual(calls(cb => restarted.restore(cb)), [[null, 'session']]);
  assert.deepEqual(restarted.read(), fixture());
});

test('denied, thrown and malformed provider operations expose only fixed errors and retain the lock', () => {
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  mock.setFailure('throw');
  assert.deepEqual(calls(cb => session.requestPersistence(true, cb)), [['CREDENTIAL_FAILED', undefined]]);
  assert.deepEqual(session.capability(), { session: true, persistent: false });
  assert.deepEqual(calls(cb => session.write(fixture(), true, cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.setFailure('delete');
  assert.deepEqual(calls(cb => session.logout(cb)), [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(session.read(), null);
  mock.setFailure(null);
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
  assert.equal(mock.data(), null);

  const malformed = platform(), second = create(malformed);
  probe(second); second.write(fixture(), true, () => {});
  second.requestPersistence(true, () => {});
  malformed.succeed();
  malformed.corrupt('{not json');
  const malformedRestore = create(malformed);
  probe(malformedRestore);
  assert.deepEqual(calls(cb => malformedRestore.restore(cb)), [['CREDENTIAL_FAILED', undefined]]);
});

test('logout during save reports unknown, fences callback, then reconciles removal on settlement', () => {
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  const write = calls(cb => session.requestPersistence(true, cb));
  const logout = calls(cb => session.logout(cb));
  assert.deepEqual(write, [['CREDENTIAL_CANCELLED', undefined]]);
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(session.read(), null); assert.equal(session.capability().persistent, false);
  assert.deepEqual(calls(cb => session.write(fixture(), true, cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.succeed();
  assert.equal(mock.data(), null); assert.equal(mock.deletes(), 1);
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(session.capability().persistent, true);
});

test('unsettled save times out, blocks reuse, and later logout reconciles after the save settles', () => {
  const timer = clock(), mock = platform(), session = create(mock, timer);
  probe(session); session.write(fixture(), true, () => {});
  const save = calls(cb => session.requestPersistence(true, cb));
  timer.tick();
  assert.deepEqual(save, [['CREDENTIAL_TIMEOUT', undefined]]);
  assert.equal(session.capability().persistent, false);
  assert.deepEqual(calls(cb => session.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  const logout = calls(cb => session.logout(cb));
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  mock.succeed();
  assert.equal(mock.data(), null); assert.equal(mock.deletes(), 1);
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
});

test('late completion after save timeout automatically deletes the uncertain stored value', () => {
  const timer = clock(), mock = platform(), session = create(mock, timer);
  probe(session); session.write(fixture(), true, () => {});
  const save = calls(cb => session.requestPersistence(true, cb));
  timer.tick();
  assert.deepEqual(save, [['CREDENTIAL_TIMEOUT', undefined]]);
  mock.succeed();
  assert.equal(mock.data(), null); assert.equal(mock.deletes(), 1);
  assert.deepEqual(session.capability(), { session: true, persistent: true });
  assert.equal(session.read().pass, 'fictional-value');
});

test('synchronous timer expiry does not call the persistence provider', () => {
  let expireNext = false, writes = 0, id = 0;
  const timers = new Map(), provider = {
    probe: callback => callback(null, 'available'),
    write: (value, callback) => { writes++; callback(null); },
    read: callback => callback(true),
    remove: callback => callback(null)
  };
  const session = Session.create({
    provider,
    setTimeout(fn) { if (expireNext) { expireNext = false; fn(); return ++id; } timers.set(++id, fn); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  probe(session); session.write(fixture(), true, () => {});
  expireNext = true;
  assert.deepEqual(calls(cb => session.requestPersistence(true, cb)), [['CREDENTIAL_TIMEOUT', undefined]]);
  assert.equal(writes, 0);
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
});

test('failed or timed out deletion remains blocked and explicit retry reconciles it', () => {
  const timer = clock(), mock = platform(), session = create(mock, timer);
  probe(session); session.write(fixture(), true, () => {});
  session.requestPersistence(true, () => {}); mock.succeed();
  mock.setFailure('delete');
  assert.deepEqual(calls(cb => session.logout(cb)), [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.equal(session.capability().persistent, false);
  assert.deepEqual(calls(cb => session.write(fixture(), true, cb)), [['CREDENTIAL_BUSY', undefined]]);
  mock.setFailure(null);
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
  assert.equal(mock.data(), null);
});

test('timed out removal remains locked until the late provider result reconciles', () => {
  const timer = clock(); let finishRemove, removes = 0;
  const provider = {
    probe: callback => callback(null, 'available'),
    write: (value, callback) => callback(null),
    read: callback => callback(null, fixture()),
    remove: callback => { removes++; if (removes === 1) finishRemove = callback; else callback(null); }
  };
  const session = Session.create(Object.assign({}, timer, { provider }));
  probe(session); session.write(fixture(), true, () => {});
  session.requestPersistence(true, () => {});
  const logout = calls(cb => session.logout(cb));
  assert.deepEqual(logout, []);
  timer.tick();
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  assert.deepEqual(session.capability(), { session: true, persistent: false });
  assert.deepEqual(calls(cb => session.write(fixture(), true, cb)), [['CREDENTIAL_BUSY', undefined]]);
  assert.deepEqual(calls(cb => session.logout(cb)), [['CREDENTIAL_BUSY', undefined]]);
  finishRemove(null);
  assert.deepEqual(session.capability(), { session: true, persistent: true });
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
});

test('restore response arriving after logout is fenced and cannot restore credentials', () => {
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  session.requestPersistence(true, () => {}); mock.succeed();
  let reply;
  const provider = {
    probe: KeyManagerProvider.create(mock).probe,
    write: KeyManagerProvider.create(mock).write,
    read(callback) { reply = callback; },
    remove: KeyManagerProvider.create(mock).remove
  };
  const restored = Session.create({ provider });
  probe(restored);
  const result = calls(cb => restored.restore(cb));
  const logout = calls(cb => restored.logout(cb));
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  reply(null, fixture());
  assert.deepEqual(result, [['CREDENTIAL_CANCELLED', undefined]]);
  assert.equal(restored.read(), null); assert.equal(mock.data(), null);
});

test('restore timeout after logout reconciles deletion without waiting for a late read', () => {
  const timer = clock(); let read, removes = 0;
  const provider = {
    probe: callback => callback(null, 'available'),
    write: (value, callback) => callback(null),
    read: callback => { read = callback; },
    remove: callback => { removes++; callback(null); }
  };
  const session = Session.create(Object.assign({}, timer, { provider }));
  probe(session);
  const restore = calls(cb => session.restore(cb));
  const logout = calls(cb => session.logout(cb));
  assert.deepEqual(restore, [['CREDENTIAL_CANCELLED', undefined]]);
  assert.deepEqual(logout, [['CREDENTIAL_DELETE_UNCONFIRMED', undefined]]);
  timer.tick();
  assert.equal(removes, 1);
  assert.deepEqual(session.capability(), { session: true, persistent: true });
  assert.equal(session.read(), null);
  read(null, fixture());
  assert.equal(session.read(), null);
});

test('restore cannot overwrite an explicitly created RAM session', () => {
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  assert.deepEqual(calls(cb => session.restore(cb)), [['CREDENTIAL_BUSY', undefined]]);
  assert.deepEqual(session.read(), fixture());
  assert.equal(mock.data(), null);
});

test('explicit RAM-only operation never touches provider persistence methods', () => {
  let writes = 0, reads = 0, removes = 0;
  const provider = {
    probe: callback => callback(null, 'available'),
    write: () => { writes++; }, read: () => { reads++; },     remove: callback => { removes++; callback(null); }
  };
  const session = Session.create({ provider });
  probe(session);
  session.write(fixture(), true, () => {});
  assert.deepEqual(calls(cb => session.requestPersistence('session', cb)), [[null, 'session']]);
  assert.deepEqual(session.read(), fixture());
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
  assert.deepEqual([writes, reads, removes], [0, 0, 1]);
});

test('documented missing KeyManager alias counts as confirmed absence on logout', () => {
  const mock = platform(), session = create(mock);
  probe(session);
  assert.deepEqual(calls(cb => session.logout(cb)), [[null, undefined]]);
  assert.equal(mock.deletes(), 1);
  assert.deepEqual(session.capability(), { session: true, persistent: true });
});

test('provider exceptions are sanitized and mocks receive only the documented method arguments', () => {
  const mock = platform(), provider = KeyManagerProvider.create(mock);
  let result;
  provider.probe((error, status) => { result = [error, status]; });
  assert.deepEqual(result, [null, 'available']);
  provider.write(fixture(), error => { result = error; });
  mock.succeed(); assert.equal(result, null);
  provider.read((error, value) => { result = [error, value]; });
  assert.deepEqual(result, [null, fixture()]);
  provider.remove(error => { result = error; });
  assert.equal(result, null);
});

test('credential provider activity leaves a synthetic M3U catalog and source untouched', async t => {
  const db = model(), repo = Repo.create({ indexedDB: db, keyRange: db.keyRange });
  const call = (method, ...args) => new Promise((resolve, reject) =>
    repo[method](...args, (error, value) => error ? reject(error) : resolve(value)));
  t.after(() => repo.close());
  const source = 'https://streamx-test.invalid/provider-independence';
  await call('sync', { sourceUrl: source, text: makePlaylist(12) });
  const stores = ['appState', 'catalogMeta', 'catalogEntries'];
  const before = stores.map(name => db.inspect(Repo.DATABASE_NAME, name));
  const mock = platform(), session = create(mock);
  probe(session); session.write(fixture(), true, () => {});
  session.requestPersistence(true, () => {}); mock.succeed();
  session.logout(() => {});
  assert.deepEqual(stores.map(name => db.inspect(Repo.DATABASE_NAME, name)), before);
  assert.equal((await call('getConfiguration', {})).activeUrl, source);
  assert.equal((await call('getActive')).catalog.count, 12);
});
