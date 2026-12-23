(function () {
  'use strict';
  var output = document.getElementById('result');
  var Storage = window.Phase6C2Storage;
  var name = window.Phase6C2Core.DATABASES.control;
  var a = { variant: 'A', cycle: 0 }, b = { variant: 'A', cycle: 1 };

  function assert(value, message) { if (!value) throw new Error(message); }
  function publish(value) {
    return new Promise(function (resolve, reject) {
      Storage.publish(value && JSON.parse(JSON.stringify(value)), function (err) {
        if (err) reject(err); else resolve();
      });
    });
  }
  function read() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(name);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result, tx = db.transaction(['labControl'], 'readonly');
        var store = tx.objectStore('labControl'), rev = store.get('catalogRevision');
        var state = store.get('state');
        tx.oncomplete = function () {
          db.close();
          resolve({ revision: rev.result && rev.result.value, state: state.result && state.result.value });
        };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function mutate(fn) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(name);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result, tx = db.transaction(['labControl'], 'readwrite');
        fn(tx.objectStore('labControl'));
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function metrics() {
    return new Promise(function (resolve, reject) {
      Storage.writeMetricData({ version: 1, runs: [] }, function (err) {
        if (err) reject(err); else resolve();
      });
    });
  }
  function removeControl() {
    Storage.closeAll();
    return new Promise(function (resolve, reject) {
      var request = indexedDB.deleteDatabase(name);
      request.onsuccess = resolve;
      request.onerror = function () { reject(request.error); };
      request.onblocked = function () { reject(new Error('delete blocked')); };
    });
  }

  var initial, last;
  Promise.resolve().then(function () {
    assert(typeof indexedDB.databases === 'function', 'database inventory required');
    return indexedDB.databases();
  }).then(function (databases) {
    assert(databases.length === 0, 'use an empty isolated origin');
    return publish(a);
  }).then(read).then(function (value) {
    assert(value.revision && /^[0-9a-f]{32}$/.test(value.revision.instance), 'missing instance');
    initial = value;
    return publish(b);
  }).then(function () { return publish(a); }).then(read).then(function (value) {
    assert(JSON.stringify(value.state) === JSON.stringify(initial.state), 'ABA state changed');
    assert(value.revision.instance === initial.revision.instance &&
      value.revision.sequence === initial.revision.sequence + 2, 'ABA revision did not advance');
    last = value;
    return metrics();
  }).then(read).then(function (value) {
    assert(JSON.stringify(value.revision) === JSON.stringify(last.revision), 'metrics changed revision');
    var original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record) {
      if (this.name === 'labControl' && record && record.key === 'state') {
        throw new DOMException('synthetic abort', 'AbortError');
      }
      return original.apply(this, arguments);
    };
    return publish(b).then(function () {
      IDBObjectStore.prototype.put = original;
      throw new Error('expected abort');
    }, function () { IDBObjectStore.prototype.put = original; });
  }).then(read).then(function (value) {
    assert(JSON.stringify(value) === JSON.stringify(last), 'abort changed revision or state');
    return publish(null);
  }).then(read).then(function (value) {
    assert(value.state === null && value.revision.sequence === last.revision.sequence + 1,
      'clear did not preserve and advance revision');
    last = value;
    return removeControl();
  }).then(function () { return publish(a); }).then(read).then(function (value) {
    assert(value.revision.instance !== last.revision.instance, 'recreated instance reused');
    return mutate(function (store) { store.delete('catalogRevision'); });
  }).then(function () { return publish(b); }).then(read).then(function (value) {
    assert(value.revision === undefined, 'legacy revision was invented');
    return mutate(function (store) {
      store.put({ key: 'catalogRevision',
        value: { instance: '0123456789abcdef0123456789abcdef', sequence: 9007199254740991 } });
    });
  }).then(function () { return publish(a); }).then(read).then(function (value) {
    assert(value.revision === null, 'overflow revision must be invalidated');
    return mutate(function (store) {
      store.delete('state');
      store.put({ key: 'catalogRevision',
        value: { instance: '0123456789abcdef0123456789abcdef', sequence: 10 } });
    });
  }).then(function () { return publish(b); }).then(read).then(function (value) {
    assert(value.revision === null, 'missing state must invalidate revision');
    output.textContent = 'PASS ABA, abort, metric isolation, clear, recreation and legacy revision';
  }).catch(function (err) {
    output.textContent = 'FAIL ' + (err && (err.code || err.message) || 'UNKNOWN');
  });
}());
