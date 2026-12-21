(function () {
  'use strict';
  var output = document.getElementById('result');
  var Core = window.Phase6C1Core;
  var Storage = window.Phase6C1Storage;
  var stage = 'starting';

  function assert(value, message) { if (!value) throw new Error(message); }
  function engine(boot) { return Core.create(Storage, { bootId: boot }); }
  function action(instance, method, args) {
    return new Promise(function (resolve, reject) {
      args.push(function (error, result) {
        if (error) reject(error); else resolve(result);
      });
      instance[method].apply(instance, args);
    });
  }
  function cleanup(instance, confirmed, target) {
    return new Promise(function (resolve, reject) {
      instance.cleanup(confirmed, function (error, result) {
        if (error) reject(error); else resolve(result);
      }, target);
    });
  }
  function inspect() {
    return new Promise(function (resolve, reject) {
      Storage.inspect(function (error, result) { if (error) reject(error); else resolve(result); });
    });
  }
  function mustFail(promise, code) {
    return promise.then(function () { throw new Error('expected ' + code); }, function (error) {
      assert(error.code === code, 'expected ' + code + ', received ' + error.code);
    });
  }
  function failNextCandidateOpen(instance, method) {
    var originalPut = IDBObjectStore.prototype.put;
    var originalOpen = IDBFactory.prototype.open;
    var armed = false;
    IDBObjectStore.prototype.put = function (value) {
      if (this.name === 'labControl' && value && value.key === 'state' &&
          value.value && value.value.pending) armed = true;
      return originalPut.apply(this, arguments);
    };
    IDBFactory.prototype.open = function (name) {
      if (armed && name === Core.DATABASES.A.mono) {
        armed = false;
        throw new DOMException('synthetic open failure', 'InvalidStateError');
      }
      return originalOpen.apply(this, arguments);
    };
    return mustFail(action(instance, method, ['A', 'A', 30]), 'IDB_OPEN_FAILED').then(function () {
      IDBObjectStore.prototype.put = originalPut;
      IDBFactory.prototype.open = originalOpen;
    }, function (error) {
      IDBObjectStore.prototype.put = originalPut;
      IDBFactory.prototype.open = originalOpen;
      throw error;
    });
  }
  function mutate(storeName, fn, dbName) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(dbName || Core.DATABASES.A.mono);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([storeName], 'readwrite');
        fn(tx.objectStore(storeName));
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function readEntry(id, sequence) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Core.DATABASES.A.mono);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['catalogEntries'], 'readonly');
        var read = tx.objectStore('catalogEntries').get([id, sequence]);
        var value;
        read.onsuccess = function () { value = read.result; };
        tx.oncomplete = function () { db.close(); resolve(value); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  var target = null;
  var activeEntry = null;
  var controlRecord = null;
  var first = engine('first-boot');
  stage = 'empty initialization';
  failNextCandidateOpen(first, 'initialize').then(function () {
    return inspect();
  }).then(function (inventory) {
    assert(inventory.pendingCandidate.valid && inventory.pendingCandidate.markerMissing &&
      inventory.pendingCandidate.empty, 'missing initial marker not identified');
    target = inventory.pendingCandidate.target;
    return mustFail(cleanup(first, true, target), 'LAB_DELETE_NOT_AUTHORIZED');
  }).then(function () {
    return mustFail(cleanup(engine('second-boot'), false, target), 'LAB_DELETE_NOT_AUTHORIZED');
  }).then(function () {
    return cleanup(engine('second-boot'), true, target);
  }).then(function () {
    return inspect();
  }).then(function (inventory) {
    assert(!inventory.pending && !inventory.state, 'empty initial state was not cleared');
    stage = 'active catalog';
    return action(engine('base-boot'), 'initialize', ['A', 'A', 30]);
  }).then(function () {
    stage = 'empty exchange';
    return failNextCandidateOpen(engine('write-boot'), 'exchange');
  }).then(function () {
    return inspect();
  }).then(function (inventory) {
    assert(inventory.pendingCandidate.valid && inventory.pendingCandidate.markerMissing, 'missing marker not identified');
    target = inventory.pendingCandidate.target;
    stage = 'unexpected entry';
    return mutate('catalogEntries', function (store) { store.put(Core.catalogRecord(0, target.id, target.cycle)); });
  }).then(function () {
    return mustFail(cleanup(engine('new-boot'), true, target), 'LAB_DELETE_NOT_AUTHORIZED');
  }).then(function () {
    return mutate('catalogEntries', function (store) { store.delete([target.id, 0]); });
  }).then(function () {
    stage = 'late marker';
    var original = Storage.clearEmptyCandidate;
    Storage.clearEmptyCandidate = function (candidate, state, operationId, callback) {
      Storage.clearEmptyCandidate = original;
      mutate('appState', function (store) { store.put({ key: 'candidate:' + candidate.id }); }).then(function () {
        original(candidate, state, operationId, callback);
      }, callback);
    };
    return mustFail(cleanup(engine('new-boot'), true, target), 'RECOVERY_EMPTY_CHANGED');
  }).then(function () {
    return mutate('appState', function (store) { store.delete('candidate:' + target.id); });
  }).then(function () {
    stage = 'corrupted active';
    return readEntry('phase6c1-A-g0', 0);
  }).then(function (record) {
    activeEntry = record;
    var changed = JSON.parse(JSON.stringify(record));
    changed.name = 'corrupt-active';
    return mutate('catalogEntries', function (store) { store.put(changed); });
  }).then(function () {
    return mustFail(cleanup(engine('new-boot'), true, target), 'CATALOG_CONTENT_INVALID');
  }).then(function () {
    return inspect();
  }).then(function (inventory) {
    assert(inventory.pending, 'corrupt active unexpectedly cleared pending state');
    return mutate('catalogEntries', function (store) { store.put(activeEntry); });
  }).then(function () {
    stage = 'late control change';
    var original = Storage.clearEmptyCandidate;
    Storage.clearEmptyCandidate = function (candidate, state, operationId, callback) {
      Storage.clearEmptyCandidate = original;
      mutate('labControl', function (store) {
        var get = store.get('state');
        get.onsuccess = function () {
          controlRecord = get.result;
          var changed = JSON.parse(JSON.stringify(controlRecord));
          changed.value.pending.bootId = 'changed-boot';
          store.put(changed);
        };
      }, Core.DATABASES.control).then(function () {
        original(candidate, state, operationId, callback);
      }, callback);
    };
    return mustFail(cleanup(engine('new-boot'), true, target), 'RECOVERY_CONTROL_CHANGED');
  }).then(function () {
    return mutate('labControl', function (store) { store.put(controlRecord); }, Core.DATABASES.control);
  }).then(function () {
    stage = 'confirmed empty exchange';
    return cleanup(engine('new-boot'), true, target);
  }).then(function () {
    return inspect();
  }).then(function (inventory) {
    assert(!inventory.pending && inventory.state.active.id === 'phase6c1-A-g0',
      'active catalog not retained');
    output.textContent = 'PASS markerless initialization/exchange, confirmation, ambiguity and active retention';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + stage + ' ' + (error && (error.code || error.message) || 'UNKNOWN');
  });
}());
