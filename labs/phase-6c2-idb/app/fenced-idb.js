(function (root) {
  'use strict';

  var DATABASE = 'StreamX-Phase6C2-Fenced-IDB-Lab-v1';
  var VERSION = 1;
  var CONTROL = 'control';
  var STORE_A = 'generationA';
  var STORE_B = 'generationB';
  var MAX_REVISION = 9007199254740991;
  var MAX_FIXTURE_RECORDS = 50000;
  var PHASES = ['idle', 'writing', 'verified', 'cleanup', 'recovering'];
  var ownerStates = [];

  function privateState(owner) {
    var index;
    for (index = 0; index < ownerStates.length; index += 1) {
      if (ownerStates[index].owner === owner) return ownerStates[index];
    }
    return null;
  }

  function ensurePrivateState(owner) {
    var state = privateState(owner);
    if (!state) {
      state = { owner: owner, db: null, restartProofs: [], openedExisting: false };
      ownerStates.push(state);
    }
    return state;
  }

  function proofIndex(ownerState, proof) {
    var index;
    for (index = 0; index < ownerState.restartProofs.length; index += 1) {
      if (ownerState.restartProofs[index].handle === proof) return index;
    }
    return -1;
  }

  function requireOpen(owner) {
    var state = privateState(owner);
    if (!state || !state.db) throw makeError('DB_NOT_OPEN');
    return state.db;
  }

  function makeError(code, message) {
    var error = new Error(message || code);
    error.code = code;
    return error;
  }

  function isTarget(target) {
    return target === 'A' || target === 'B';
  }

  function storeName(target) {
    return target === 'A' ? STORE_A : STORE_B;
  }

  function makeInstance() {
    var cryptoObject = root.crypto;
    var bytes;
    var value = '';
    var index;
    if (!cryptoObject || typeof cryptoObject.getRandomValues !== 'function' ||
        typeof root.Uint8Array !== 'function') {
      throw makeError('RANDOM_SOURCE_UNAVAILABLE');
    }
    bytes = new root.Uint8Array(16);
    cryptoObject.getRandomValues(bytes);
    for (index = 0; index < bytes.length; index += 1) {
      value += (bytes[index] < 16 ? '0' : '') + bytes[index].toString(16);
    }
    return value;
  }

  function validState(state) {
    if (!state || typeof state.instance !== 'string' ||
        !/^[0-9a-f]{32}$/.test(state.instance) ||
        typeof state.revision !== 'number' || state.revision < 0 ||
        state.revision >= MAX_REVISION || Math.floor(state.revision) !== state.revision ||
        !isTarget(state.active) || PHASES.indexOf(state.phase) === -1) return false;
    if (state.phase === 'idle') {
      return state.owner === null && state.target === null &&
        typeof state.written === 'undefined';
    }
    return typeof state.owner === 'string' && state.owner.length > 0 &&
      isTarget(state.target) && state.target !== state.active &&
      typeof state.written === 'number' && state.written >= 0 &&
      state.written <= MAX_FIXTURE_RECORDS && Math.floor(state.written) === state.written &&
      (state.phase !== 'verified' || state.written > 0);
  }

  function cloneToken(state) {
    return {
      instance: state.instance,
      revision: state.revision,
      owner: state.owner,
      phase: state.phase,
      target: state.target,
      active: state.active
    };
  }

  function matches(state, expected) {
    return validState(state) && !!expected &&
      state.instance === expected.instance &&
      state.revision === expected.revision &&
      state.owner === expected.owner &&
      state.phase === expected.phase &&
      state.target === expected.target &&
      state.active === expected.active;
  }

  function nextRevision(state) {
    if (state.revision >= MAX_REVISION - 1) {
      throw makeError('REVISION_OVERFLOW');
    }
    state.revision += 1;
  }

  function fixtureRecord(key) {
    return { key: key, value: 'fixture-' + key };
  }

  function validFixtureRecord(record) {
    return !!record && typeof record.key === 'number' &&
      record.key > 0 && Math.floor(record.key) === record.key &&
      record.value === 'fixture-' + record.key;
  }

  function Owner() {
    ensurePrivateState(this);
  }

  Owner.DATABASE = DATABASE;

  function finishOpen(owner, db, callback, openedExisting) {
    var tx;
    var request;
    var stores = [CONTROL, STORE_A, STORE_B];
    var index;
    var complete = false;
    if (db.name !== DATABASE || db.version !== VERSION ||
        db.objectStoreNames.length !== stores.length ||
        !db.objectStoreNames.contains(CONTROL) ||
        !db.objectStoreNames.contains(STORE_A) ||
        !db.objectStoreNames.contains(STORE_B)) {
      db.close();
      callback(makeError('SCHEMA_INVALID'));
      return;
    }
    try {
      tx = db.transaction(stores, 'readonly');
      request = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      db.close();
      callback(makeError('SCHEMA_INVALID', error.message));
      return;
    }
    for (index = 0; index < stores.length; index += 1) {
      var objectStore = tx.objectStore(stores[index]);
      if (objectStore.keyPath !== 'key' || objectStore.autoIncrement ||
          objectStore.indexNames.length !== 0) {
        complete = true;
        try { tx.abort(); } catch (ignoreAbort) {}
        db.close();
        callback(makeError('SCHEMA_INVALID'));
        return;
      }
    }
    tx.oncomplete = function () {
      complete = true;
      if (!validState(request.result)) {
        db.close();
        callback(makeError('STATE_INVALID'));
        return;
      }
      if (owner) {
        ensurePrivateState(owner).db = db;
        ensurePrivateState(owner).openedExisting = openedExisting;
      } else {
        db.close();
      }
      callback(null);
    };
    tx.onabort = function () {
      if (complete) return;
      db.close();
      callback(makeError('STATE_READ_ABORTED'));
    };
    tx.onerror = function () {};
  };

  Owner.prototype.create = function (callback) {
    var self = this;
    var request;
    var initialized = false;
    ensurePrivateState(this);
    try {
      request = root.indexedDB.open(DATABASE, VERSION);
    } catch (error) {
      callback(makeError('IDB_OPEN_FAILED', error.message));
      return;
    }
    request.onupgradeneeded = function (event) {
      var db = event.target.result;
      var tx = event.target.transaction;
      var control;
      var active;
      var instance;
      if (event.oldVersion !== 0) {
        try { tx.abort(); } catch (ignore) {}
        return;
      }
      try {
        instance = makeInstance();
        control = db.createObjectStore(CONTROL, { keyPath: 'key' });
        db.createObjectStore(STORE_A, { keyPath: 'key' });
        db.createObjectStore(STORE_B, { keyPath: 'key' });
        control.add({
          key: 'state',
          instance: instance,
          revision: 0,
          owner: null,
          phase: 'idle',
          target: null,
          active: 'A'
        });
        active = tx.objectStore(STORE_A);
        active.add(fixtureRecord(1));
        active.add({
          key: 0,
          fixtureVersion: 1,
          count: 1,
          verified: true
        });
        initialized = true;
      } catch (error) {
        try { tx.abort(); } catch (ignoreAbort) {}
        request._phase6c2Error = error;
      }
    };
    request.onerror = function () {
      callback(request._phase6c2Error ||
        makeError(request.error && request.error.name === 'VersionError' ?
          'SCHEMA_INVALID' : (initialized ? 'IDB_CREATE_FAILED' : 'DB_NOT_INITIALIZED'),
          request.error && request.error.message));
    };
    request.onsuccess = function () {
      if (!initialized) {
        finishOpen(null, request.result, function (error) {
          callback(error || makeError('DB_ALREADY_EXISTS'));
        }, true);
        return;
      }
      finishOpen(self, request.result, callback, false);
    };
  };

  Owner.prototype.open = function (callback) {
    var self = this;
    var request;
    var upgradeSeen = false;
    ensurePrivateState(this);
    try {
      request = root.indexedDB.open(DATABASE);
    } catch (error) {
      callback(makeError('IDB_OPEN_FAILED', error.message));
      return;
    }
    request.onupgradeneeded = function (event) {
      upgradeSeen = true;
      try { event.target.transaction.abort(); } catch (ignore) {}
    };
    request.onerror = function () {
      callback(makeError(upgradeSeen ? 'DB_NOT_INITIALIZED' : 'IDB_OPEN_FAILED',
        request.error && request.error.message));
    };
    request.onsuccess = function () {
      finishOpen(self, request.result, callback, true);
    };
  };

  Owner.prototype.close = function () {
    var state = privateState(this);
    var index;
    if (state && state.db) state.db.close();
    for (index = 0; index < ownerStates.length; index += 1) {
      if (ownerStates[index].owner === this) {
        ownerStates.splice(index, 1);
        break;
      }
    }
  };

  Owner.prototype.snapshot = function (callback) {
    var tx;
    var request;
    try {
      tx = requireOpen(this).transaction([CONTROL], 'readonly');
      request = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('SNAPSHOT_FAILED', error.message));
      return;
    }
    tx.oncomplete = function () {
      if (!validState(request.result)) {
        callback(makeError('STATE_INVALID'));
      } else {
        callback(null, cloneToken(request.result));
      }
    };
    tx.onabort = function () { callback(makeError('SNAPSHOT_ABORTED')); };
    tx.onerror = function () {};
  };

  function mutate(owner, expected, stores, operation, callback) {
    var tx;
    var control;
    var request;
    var resultState = null;
    var failure = null;
    var callbackSent = false;

    function fail(code, message) {
      if (!failure) failure = code && code.code ? code : makeError(code, message);
      try { tx.abort(); } catch (ignore) {}
    }

    try {
      tx = requireOpen(owner).transaction([CONTROL].concat(stores || []), 'readwrite');
      control = tx.objectStore(CONTROL);
      request = control.get('state');
    } catch (error) {
      callback(makeError('TRANSACTION_FAILED', error.message));
      return;
    }
    request.onsuccess = function () {
      var state = request.result;
      if (!validState(state)) {
        fail('STATE_INVALID');
        return;
      }
      if (!matches(state, expected)) {
        fail('STALE_STATE');
        return;
      }
      try {
        resultState = operation(tx, control, state, fail);
      } catch (error) {
        fail(error);
      }
    };
    request.onerror = function () {};
    tx.oncomplete = function () {
      if (callbackSent) return;
      callbackSent = true;
      if (!validState(resultState)) {
        callback(makeError('NO_COMMITTED_TOKEN'));
      } else {
        callback(null, cloneToken(resultState));
      }
    };
    tx.onabort = function () {
      if (callbackSent) return;
      callbackSent = true;
      callback(failure || makeError('TX_ABORTED',
        tx.error && tx.error.message));
    };
    tx.onerror = function () {};
  }

  Owner.prototype.reserveWrite = function (expected, owner, target, callback) {
    mutate(this, expected, [storeName(target)], function (tx, control, state, fail) {
      var store;
      var countRequest;
      if (state.phase !== 'idle' || !isTarget(target) ||
          typeof owner !== 'string' || !owner.length || target === state.active) {
        fail('RESERVATION_REJECTED');
        return null;
      }
      store = tx.objectStore(storeName(target));
      countRequest = store.count();
      countRequest.onsuccess = function () {
        if (countRequest.result !== 0) {
          fail('TARGET_NOT_EMPTY');
          return;
        }
        try {
          nextRevision(state);
          state.owner = owner;
          state.phase = 'writing';
          state.target = target;
          state.written = 0;
          control.put(state);
        } catch (error) {
          fail(error);
        }
      };
      countRequest.onerror = function () {};
      return state;
    }, callback);
  };

  Owner.prototype.writeBatch = function (expected, records, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      var store;
      var index;
      if (state.phase !== 'writing' || state.target === state.active ||
          !records || !records.length || records.length > 50 ||
          state.written + records.length > MAX_FIXTURE_RECORDS) {
        fail('WRITE_REJECTED');
        return null;
      }
      for (index = 0; index < records.length; index += 1) {
        if (!validFixtureRecord(records[index])) {
          fail('FIXTURE_RECORD_INVALID');
          return null;
        }
      }
      store = tx.objectStore(storeName(state.target));
      try {
        nextRevision(state);
        for (index = 0; index < records.length; index += 1) {
          store.add(records[index]);
        }
        state.written += records.length;
        control.put(state);
      } catch (error) {
        fail(error);
        return null;
      }
      return state;
    }, callback);
  };

  Owner.prototype.verifyCandidate = function (expected, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      var store;
      var cursorRequest;
      var seen = 0;
      var invalid = false;
      if (state.phase !== 'writing' || state.written < 1 ||
          state.target === state.active) {
        fail('VERIFY_REJECTED');
        return null;
      }
      store = tx.objectStore(storeName(state.target));
      cursorRequest = store.openCursor(root.IDBKeyRange.lowerBound(1));
      cursorRequest.onsuccess = function (event) {
        var cursor = event.target.result;
        if (!cursor) {
          if (invalid || seen !== state.written) {
            fail('FIXTURE_CONTENT_INVALID');
            return;
          }
          try {
            nextRevision(state);
            store.put({ key: 0, fixtureVersion: 1, count: seen, verified: true });
            state.phase = 'verified';
            control.put(state);
          } catch (error) {
            fail(error);
          }
          return;
        }
        seen += 1;
        if (cursor.key !== seen || !validFixtureRecord(cursor.value)) invalid = true;
        cursor.continue();
      };
      cursorRequest.onerror = function () {};
      return state;
    }, callback);
  };

  Owner.prototype.switchPointer = function (expected, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      var store;
      var metadataRequest;
      var cursorRequest;
      var seen = 0;
      var invalid = false;
      if (state.phase !== 'verified' || state.target === state.active ||
          state.written < 1) {
        fail('SWITCH_REJECTED');
        return null;
      }
      store = tx.objectStore(storeName(state.target));
      metadataRequest = store.get(0);
      metadataRequest.onsuccess = function () {
        var metadata = metadataRequest.result;
        if (!metadata || metadata.verified !== true ||
            metadata.fixtureVersion !== 1 || metadata.count !== state.written) {
          fail('CANDIDATE_UNVERIFIED');
          return;
        }
        cursorRequest = store.openCursor(root.IDBKeyRange.lowerBound(1));
        cursorRequest.onsuccess = function (event) {
          var cursor = event.target.result;
          if (!cursor) {
            if (invalid || seen !== metadata.count) {
              fail('CANDIDATE_UNVERIFIED');
              return;
            }
            try {
              nextRevision(state);
              state.active = state.target;
              state.owner = null;
              state.phase = 'idle';
              state.target = null;
              delete state.written;
              control.put(state);
            } catch (error) {
              fail(error);
            }
            return;
          }
          seen += 1;
          if (cursor.key !== seen || !validFixtureRecord(cursor.value)) invalid = true;
          cursor.continue();
        };
        cursorRequest.onerror = function () {};
      };
      metadataRequest.onerror = function () {};
      return state;
    }, callback);
  };

  Owner.prototype.recover = function (expected, recoveryOwner, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      if (state.phase === 'idle' || !isTarget(state.target) ||
          state.target === state.active || typeof recoveryOwner !== 'string' ||
          !recoveryOwner.length) {
        fail('RECOVERY_REJECTED');
        return null;
      }
      try {
        nextRevision(state);
        state.owner = recoveryOwner;
        state.phase = 'recovering';
        control.put(state);
      } catch (error) {
        fail(error);
      }
      return state;
    }, callback);
  };

  Owner.prototype.release = function (expected, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      if (state.phase !== 'recovering' || state.target === state.active) {
        fail('RELEASE_REJECTED');
        return null;
      }
      try {
        nextRevision(state);
        state.owner = null;
        state.phase = 'idle';
        state.target = null;
        delete state.written;
        control.put(state);
      } catch (error) {
        fail(error);
      }
      return state;
    }, callback);
  };

  Owner.prototype.verifyRestart = function (expected, callback) {
    var self = this;
    var ownerState = privateState(this);
    var tx;
    var controlRequest;
    var metadataRequest;
    var cursorRequest;
    var state;
    var metadata;
    var seen = 0;
    var invalid = false;
    var result;
    var completed = false;
    try {
      if (!ownerState || !ownerState.openedExisting || !ownerState.db) {
        callback(makeError('REOPEN_REQUIRED'));
        return;
      }
      tx = requireOpen(this).transaction([CONTROL, storeName(expected && expected.active)], 'readonly');
      controlRequest = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('RESTART_VERIFY_FAILED', error.message));
      return;
    }
    controlRequest.onsuccess = function () {
      state = controlRequest.result;
      if (!matches(state, expected) || state.phase !== 'idle') {
        try { tx.abort(); } catch (ignore) {}
        return;
      }
      metadataRequest = tx.objectStore(storeName(state.active)).get(0);
      metadataRequest.onsuccess = function () {
        metadata = metadataRequest.result;
        if (!metadata || metadata.verified !== true || metadata.fixtureVersion !== 1 ||
            metadata.count < 1 || metadata.count > MAX_FIXTURE_RECORDS) {
          try { tx.abort(); } catch (ignoreMetadata) {}
          return;
        }
        cursorRequest = tx.objectStore(storeName(state.active))
          .openCursor(root.IDBKeyRange.lowerBound(1));
        cursorRequest.onsuccess = function (event) {
          var cursor = event.target.result;
          if (!cursor) {
            if (invalid || seen !== metadata.count) {
              try { tx.abort(); } catch (ignoreContent) {}
              return;
            }
            result = {
              instance: state.instance,
              revision: state.revision,
              active: state.active,
              count: seen
            };
            return;
          }
          seen += 1;
          if (cursor.key !== seen || !validFixtureRecord(cursor.value)) invalid = true;
          cursor.continue();
        };
        cursorRequest.onerror = function () {};
      };
      metadataRequest.onerror = function () {};
    };
    controlRequest.onerror = function () {};
    tx.oncomplete = function () {
      completed = true;
      if (!result) {
        callback(makeError('RESTART_PROOF_FAILED'));
        return;
      }
      if (privateState(self) !== ownerState || !ownerState.db ||
          !ownerState.openedExisting) {
        callback(makeError('REOPEN_REQUIRED'));
        return;
      }
      if (ownerState.restartProofs.length >= 8) {
        callback(makeError('PROOF_CAPACITY'));
        return;
      }
      ownerState.restartProofs.push({
        handle: result,
        instance: result.instance,
        revision: result.revision,
        active: result.active,
        count: result.count
      });
      callback(null, result);
    };
    tx.onabort = function () {
      if (!completed) callback(makeError('RESTART_PROOF_FAILED'));
    };
    tx.onerror = function () {};
  };

  Owner.prototype.reserveCleanup = function (expected, owner, target, confirmed, proof, callback) {
    var privateOwnerState = privateState(this);
    if (!privateOwnerState || !expected) {
      callback(makeError('DB_NOT_OPEN'));
      return;
    }
    var proofIndexValue = proofIndex(privateOwnerState, proof);
    var proofEntry = proofIndexValue === -1 ? null :
      privateOwnerState.restartProofs[proofIndexValue];
    var proofValid = !!proofEntry && proof &&
      proof.instance === proofEntry.instance &&
      proof.revision === proofEntry.revision &&
      proof.active === proofEntry.active &&
      proof.count === proofEntry.count &&
      proofEntry.instance === expected.instance &&
      proofEntry.revision === expected.revision &&
      proofEntry.active === expected.active;
    mutate(this, expected, [storeName(target)], function (tx, control, state, fail) {
      var store;
      var countRequest;
      if (state.phase !== 'idle' || !isTarget(target) || target === state.active ||
          typeof owner !== 'string' || !owner.length || confirmed !== true ||
          !proofValid) {
        fail('CLEANUP_AUTHORIZATION_REQUIRED');
        return null;
      }
      store = tx.objectStore(storeName(target));
      countRequest = store.count();
      countRequest.onsuccess = function () {
        if (countRequest.result < 1) {
          fail('CLEANUP_TARGET_EMPTY');
          return;
        }
        try {
          nextRevision(state);
          state.owner = owner;
          state.phase = 'cleanup';
          state.target = target;
          state.written = 0;
          control.put(state);
        } catch (error) {
          fail(error);
        }
      };
      countRequest.onerror = function () {};
      return state;
    }, function (error, token) {
      if (!error && proofValid) privateOwnerState.restartProofs.splice(proofIndexValue, 1);
      callback(error, token);
    }.bind(this));
  };

  Owner.prototype.cleanupBatch = function (expected, limit, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      var store;
      var countRequest;
      if (state.phase !== 'cleanup' || state.target === state.active ||
          typeof limit !== 'number' || limit < 1 || limit > 50 ||
          Math.floor(limit) !== limit) {
        fail('CLEANUP_REJECTED');
        return null;
      }
      store = tx.objectStore(storeName(state.target));
      countRequest = store.count(root.IDBKeyRange.lowerBound(1));
      countRequest.onsuccess = function () {
        var remaining = countRequest.result;
        var budget = Math.min(limit, remaining);
        var cursorRequest;
        var removed = 0;
        function committed() {
          try {
            nextRevision(state);
            state.written = removed;
            control.put(state);
          } catch (error) {
            fail(error);
          }
        }
        if (remaining === 0) {
          store.delete(0);
          committed();
          return;
        }
        cursorRequest = store.openCursor(root.IDBKeyRange.lowerBound(1));
        cursorRequest.onsuccess = function (event) {
          var cursor = event.target.result;
          if (!cursor || removed >= budget) {
            if (removed === remaining) store.delete(0);
            committed();
            return;
          }
          cursor.delete();
          removed += 1;
          if (removed >= budget) {
            if (removed === remaining) store.delete(0);
            committed();
            return;
          }
          cursor.continue();
        };
        cursorRequest.onerror = function () {};
      };
      countRequest.onerror = function () {};
      return state;
    }, callback);
  };

  Owner.prototype.finishCleanup = function (expected, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      var store;
      var countRequest;
      var metadataRequest;
      if (state.phase !== 'cleanup' || state.target === state.active) {
        fail('CLEANUP_FINISH_REJECTED');
        return null;
      }
      store = tx.objectStore(storeName(state.target));
      countRequest = store.count();
      metadataRequest = store.get(0);
      function finishIfEmpty() {
        if (countRequest.readyState !== 'done' || metadataRequest.readyState !== 'done') return;
        if (countRequest.result !== 0 || metadataRequest.result !== undefined) {
          fail('CLEANUP_INCOMPLETE');
          return;
        }
        try {
          nextRevision(state);
          state.owner = null;
          state.phase = 'idle';
          state.target = null;
          delete state.written;
          control.put(state);
        } catch (error) {
          fail(error);
        }
      }
      countRequest.onsuccess = finishIfEmpty;
      metadataRequest.onsuccess = finishIfEmpty;
      countRequest.onerror = function () {};
      metadataRequest.onerror = function () {};
      return state;
    }, callback);
  };

  Owner.prototype.readFirstPage = function (expected, limit, callback) {
    var tx;
    var controlRequest;
    var metadataRequest;
    var cursorRequest;
    var state;
    var metadata;
    var records = [];
    var visited = 0;
    var maximum = typeof limit === 'number' && isFinite(limit) && limit > 0 ?
      Math.max(1, Math.min(50, Math.floor(limit))) : 10;
    var hasMore = false;
    var completed = false;
    var readFailure = null;
    function failRead(code) {
      if (!readFailure) readFailure = code;
      try { tx.abort(); } catch (ignore) {}
    }
    try {
      if (!expected || !isTarget(expected.active)) throw makeError('SNAPSHOT_REQUIRED');
      tx = requireOpen(this).transaction([CONTROL, storeName(expected.active)], 'readonly');
      controlRequest = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('READ_FAILED', error.message));
      return;
    }
    controlRequest.onsuccess = function () {
      state = controlRequest.result;
      if (!matches(state, expected) || state.phase !== 'idle') {
        failRead('READ_SNAPSHOT_INVALID');
        return;
      }
      metadataRequest = tx.objectStore(storeName(state.active)).get(0);
      metadataRequest.onsuccess = function () {
        metadata = metadataRequest.result;
        if (!metadata || metadata.fixtureVersion !== 1 ||
            metadata.verified !== true || typeof metadata.count !== 'number' ||
            metadata.count < 1 || Math.floor(metadata.count) !== metadata.count ||
            metadata.count > MAX_FIXTURE_RECORDS) {
          failRead('READ_METADATA_INVALID');
          return;
        }
        cursorRequest = tx.objectStore(storeName(state.active))
          .openCursor(root.IDBKeyRange.lowerBound(1));
        cursorRequest.onsuccess = function (event) {
          var cursor = event.target.result;
          if (!cursor) return;
          visited += 1;
          if (records.length >= maximum) {
            hasMore = true;
            if (cursor.key !== records.length + 1 ||
                !validFixtureRecord(cursor.value)) {
              failRead('READ_CONTENT_INVALID');
            }
            return;
          }
          if (cursor.key !== records.length + 1 ||
              !validFixtureRecord(cursor.value)) {
            failRead('READ_CONTENT_INVALID');
            return;
          }
          records.push(cursor.value);
          cursor.continue();
        };
        cursorRequest.onerror = function () { failRead('READ_REQUEST_FAILED'); };
      };
      metadataRequest.onerror = function () { failRead('READ_REQUEST_FAILED'); };
    };
    controlRequest.onerror = function () { failRead('READ_REQUEST_FAILED'); };
    tx.oncomplete = function () {
      completed = true;
      if (!matches(state, expected) || !metadata || state.phase !== 'idle' ||
          records.length !== Math.min(maximum, metadata.count) ||
          hasMore !== (metadata.count > records.length)) {
        callback(makeError(readFailure || 'READ_CONTENT_INVALID'));
        return;
      }
      callback(null, {
        token: cloneToken(state),
        metadata: { count: metadata.count, verified: metadata.verified === true },
        records: records,
        recordsVisited: visited,
        hasMore: hasMore,
        bounded: true
      });
    };
    tx.onabort = function () {
      if (!completed) callback(makeError(readFailure || 'READ_ABORTED'));
    };
    tx.onerror = function () {};
  };

  root.Phase6C2FencedIDB = {
    Owner: Owner,
    databaseName: DATABASE,
    fixtureRecord: fixtureRecord
  };
}(this));
