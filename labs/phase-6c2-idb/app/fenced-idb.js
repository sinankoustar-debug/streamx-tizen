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
      state = {
        owner: owner, db: null, restartProofs: [], openedExisting: false,
        generation: 0, cancelled: false, transactions: [], cancelWaiters: []
      };
      ownerStates.push(state);
    }
    return state;
  }

  function operationGeneration(owner) {
    var state = privateState(owner);
    return state ? state.generation : -1;
  }

  function operationIsCurrent(owner, generation) {
    var state = privateState(owner);
    return !!state && !state.cancelled && state.generation === generation;
  }

  function settleOperation(state, operation, outcome) {
    var index;
    if (operation.settled) return;
    operation.settled = true;
    operation.outcome = outcome;
    for (index = 0; index < state.transactions.length; index += 1) {
      if (state.transactions[index] === operation) {
        state.transactions.splice(index, 1);
        break;
      }
    }
    checkCancelWaiters(state);
  }

  function checkCancelWaiters(state) {
    var index, waiter, i, pending, summary;
    for (index = state.cancelWaiters.length - 1; index >= 0; index -= 1) {
      waiter = state.cancelWaiters[index];
      pending = false;
      summary = { settled: true, aborted: false, ambiguous: false, publicationCommitted: false };
      for (i = 0; i < waiter.transactions.length; i += 1) {
        if (!waiter.transactions[i].settled) {
          pending = true;
          break;
        }
        if (waiter.transactions[i].outcome === 'aborted') summary.aborted = true;
        if (waiter.transactions[i].outcome === 'complete' &&
            waiter.transactions[i].label === 'publication') {
          summary.publicationCommitted = true;
        }
        if (waiter.transactions[i].abortFailed &&
            waiter.transactions[i].label !== 'publication') summary.ambiguous = true;
      }
      if (!pending) {
        if (!waiter.readyScheduled) {
          waiter.readyScheduled = true;
          if (typeof root.setTimeout === 'function') {
            (function (waiting, result) {
              root.setTimeout(function () {
                var position = state.cancelWaiters.indexOf(waiting);
                if (position === -1) return;
                state.cancelWaiters.splice(position, 1);
                waiting.callback(null, result);
              }, 0);
            }(waiter, summary));
          } else {
            state.cancelWaiters.splice(index, 1);
            waiter.callback(null, summary);
          }
        }
      }
    }
  }

  function trackOperation(owner, operation, label) {
    var state = privateState(owner);
    var record = { operation: operation, label: label || 'operation', settled: false,
      outcome: null, abortFailed: false };
    if (!state) return record;
    state.transactions.push(record);
    record.settle = function (outcome) { settleOperation(state, record, outcome); };
    return record;
  }

  function trackTransaction(owner, tx, label) {
    var record = trackOperation(owner, tx, label);
    tx.addEventListener('complete', function () { record.settle('complete'); }, false);
    tx.addEventListener('abort', function () { record.settle('aborted'); }, false);
    return record;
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
    if (state.cancelled) throw makeError('ACTION_CANCELLED');
    return state.db;
  }

  function makeError(code, message) {
    var error = new Error(message || code);
    error.code = code;
    return error;
  }

  function transactionError(tx, fallback) {
    var error = tx && tx.error;
    if (error && error.name === 'QuotaExceededError') {
      return makeError('QUOTA_EXCEEDED', error.message);
    }
    return makeError(fallback, error && error.message);
  }

  function isTarget(target) {
    return target === 'A' || target === 'B';
  }

  function validIdentifier(value) {
    return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
  }

  function validGenerationMetadata(metadata) {
    return !!metadata && Object.keys(metadata).length === 6 && metadata.key === 0 &&
      metadata.verified === true && metadata.fixtureVersion === 1 &&
      typeof metadata.count === 'number' && metadata.count > 0 &&
      metadata.count <= MAX_FIXTURE_RECORDS && Math.floor(metadata.count) === metadata.count &&
      validIdentifier(metadata.generationId) && validIdentifier(metadata.exchangeId);
  }

  function checkCleanupTarget(tx, state, fail, callback) {
    var store;
    var metadataRequest;
    var countRequest;
    var recordsRequest;
    var ready = 0;
    if (!validIdentifier(state.targetGenerationId) ||
        !validIdentifier(state.targetExchangeId) ||
        typeof state.targetMetadataCount !== 'number' ||
        state.targetMetadataCount < 1 || state.targetMetadataCount > MAX_FIXTURE_RECORDS ||
        Math.floor(state.targetMetadataCount) !== state.targetMetadataCount) {
      fail('CLEANUP_TARGET_CHANGED');
      return;
    }
    store = tx.objectStore(storeName(state.target));
    metadataRequest = store.get(0);
    countRequest = store.count();
    recordsRequest = store.count(root.IDBKeyRange.lowerBound(1));
    function check() {
      var metadata;
      var records;
      if (++ready !== 3) return;
      metadata = metadataRequest.result;
      records = recordsRequest.result;
      if (state.cleanupComplete === true && countRequest.result === 0 &&
          metadata === undefined && records === 0) {
        callback(store, 0, true);
      } else if (state.cleanupComplete !== true && records > 0 &&
          records <= state.targetMetadataCount &&
          countRequest.result === records + 1 &&
          validGenerationMetadata(metadata) &&
          metadata.count === state.targetMetadataCount &&
          metadata.generationId === state.targetGenerationId &&
          metadata.exchangeId === state.targetExchangeId) {
        callback(store, records, false);
      } else {
        fail('CLEANUP_TARGET_CHANGED');
      }
    }
    metadataRequest.onsuccess = check;
    countRequest.onsuccess = check;
    recordsRequest.onsuccess = check;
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
        !isTarget(state.active) || PHASES.indexOf(state.phase) === -1 ||
        (typeof state.cleanupComplete !== 'undefined' &&
          (state.cleanupComplete !== true ||
            (state.phase !== 'cleanup' &&
              !(state.phase === 'recovering' && state.recoveryOf === 'cleanup'))))) return false;
    if (state.phase === 'idle') {
      return state.owner === null && state.target === null &&
        typeof state.written === 'undefined' &&
        (typeof state.activeGenerationId === 'undefined' ||
          validIdentifier(state.activeGenerationId)) &&
        (typeof state.activeExchangeId === 'undefined' ||
          validIdentifier(state.activeExchangeId)) &&
        (typeof state.inactiveGenerationId === 'undefined' ||
          validIdentifier(state.inactiveGenerationId)) &&
        (typeof state.inactiveExchangeId === 'undefined' ||
          validIdentifier(state.inactiveExchangeId)) &&
        (typeof state.targetGenerationId === 'undefined' ||
          validIdentifier(state.targetGenerationId)) &&
        (typeof state.targetExchangeId === 'undefined' ||
          validIdentifier(state.targetExchangeId));
    }
    return typeof state.owner === 'string' && state.owner.length > 0 &&
      isTarget(state.target) && state.target !== state.active &&
      (typeof state.exchangeId === 'undefined' || validIdentifier(state.exchangeId)) &&
      (typeof state.targetGenerationId === 'undefined' ||
        validIdentifier(state.targetGenerationId)) &&
      (typeof state.targetExchangeId === 'undefined' ||
        validIdentifier(state.targetExchangeId)) &&
      typeof state.written === 'number' && state.written >= 0 &&
      state.written <= MAX_FIXTURE_RECORDS && Math.floor(state.written) === state.written &&
      (state.phase !== 'verified' || state.written > 0);
  }

  function cloneToken(state) {
    var token = {
      instance: state.instance,
      revision: state.revision,
      owner: state.owner,
      phase: state.phase,
      target: state.target,
      active: state.active
    };
    ['activeGenerationId', 'activeExchangeId', 'inactiveGenerationId',
      'inactiveExchangeId', 'exchangeId', 'targetGenerationId', 'targetExchangeId']
      .forEach(function (field) {
        if (typeof state[field] !== 'undefined') token[field] = state[field];
      });
    return token;
  }

  function matches(state, expected) {
    return validState(state) && !!expected &&
      state.instance === expected.instance &&
      state.revision === expected.revision &&
      state.owner === expected.owner &&
      state.phase === expected.phase &&
      state.target === expected.target &&
      state.active === expected.active &&
      ['activeGenerationId', 'activeExchangeId', 'inactiveGenerationId',
        'inactiveExchangeId', 'exchangeId', 'targetGenerationId', 'targetExchangeId']
        .every(function (field) {
          return !Object.prototype.hasOwnProperty.call(expected, field) ||
            state[field] === expected[field];
        });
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

  function finishOpen(owner, db, callback, openedExisting, generation, keepOpen) {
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
      trackTransaction(owner, tx, 'open');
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
      if (owner && !operationIsCurrent(owner, generation)) {
        db.close();
        return;
      }
      if (!validState(request.result)) {
        db.close();
        callback(makeError('STATE_INVALID'));
        return;
      }
      if (owner && keepOpen !== false) {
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
      if (!owner || operationIsCurrent(owner, generation)) callback(makeError('STATE_READ_ABORTED'));
    };
    tx.onerror = function () {};
  };

  Owner.prototype.create = function (callback) {
    var self = this;
    var request;
    var initialized = false;
    var generation = operationGeneration(this);
    var pending;
    ensurePrivateState(this);
    generation = operationGeneration(this);
    try {
      request = root.indexedDB.open(DATABASE, VERSION);
      pending = trackOperation(this, request, 'create-open');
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
      var generationId;
      var exchangeId;
      var inactiveGenerationId;
      var inactiveExchangeId;
      if (!operationIsCurrent(self, generation)) {
        try { tx.abort(); } catch (ignoreCancelled) {}
        return;
      }
      trackTransaction(self, tx, 'create');
      if (event.oldVersion !== 0) {
        try { tx.abort(); } catch (ignore) {}
        return;
      }
      try {
        instance = makeInstance();
        generationId = makeInstance();
        exchangeId = makeInstance();
        inactiveGenerationId = makeInstance();
        inactiveExchangeId = makeInstance();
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
          active: 'A',
          activeGenerationId: generationId,
          activeExchangeId: exchangeId,
          inactiveGenerationId: inactiveGenerationId,
          inactiveExchangeId: inactiveExchangeId
        });
        active = tx.objectStore(STORE_A);
        active.add(fixtureRecord(1));
        active.add({
          key: 0,
          fixtureVersion: 1,
          count: 1,
          verified: true,
          generationId: generationId,
          exchangeId: exchangeId
        });
        initialized = true;
      } catch (error) {
        try { tx.abort(); } catch (ignoreAbort) {}
        request._phase6c2Error = error;
      }
    };
    request.onerror = function () {
      if (operationIsCurrent(self, generation)) callback(request._phase6c2Error ||
        makeError(request.error && request.error.name === 'VersionError' ?
          'SCHEMA_INVALID' : (initialized ? 'IDB_CREATE_FAILED' : 'DB_NOT_INITIALIZED'),
          request.error && request.error.message));
      pending.settle('error');
    };
    request.onsuccess = function () {
      if (!operationIsCurrent(self, generation)) {
        request.result.close();
        pending.settle('success');
        return;
      }
      if (!initialized) {
        finishOpen(self, request.result, function (error) {
          request.result.close();
          callback(error || makeError('DB_ALREADY_EXISTS'));
        }, true, generation, false);
        pending.settle('success');
        return;
      }
      finishOpen(self, request.result, callback, false, generation);
      pending.settle('success');
    };
  };

  Owner.prototype.open = function (callback) {
    var self = this;
    var request;
    var upgradeSeen = false;
    var generation;
    var pending;
    ensurePrivateState(this);
    generation = operationGeneration(this);
    try {
      request = root.indexedDB.open(DATABASE);
      pending = trackOperation(this, request, 'open-request');
    } catch (error) {
      callback(makeError('IDB_OPEN_FAILED', error.message));
      return;
    }
    request.onupgradeneeded = function (event) {
      upgradeSeen = true;
      trackTransaction(self, event.target.transaction, 'open-upgrade');
      try { event.target.transaction.abort(); } catch (ignore) {}
    };
    request.onerror = function () {
      if (operationIsCurrent(self, generation)) callback(makeError(
        upgradeSeen ? 'DB_NOT_INITIALIZED' : 'IDB_OPEN_FAILED',
        request.error && request.error.message));
      pending.settle('error');
    };
    request.onsuccess = function () {
      if (!operationIsCurrent(self, generation)) {
        request.result.close();
        pending.settle('success');
        return;
      }
      finishOpen(self, request.result, callback, true, generation);
      pending.settle('success');
    };
  };

  Owner.prototype.cancel = function (callback) {
    var state = privateState(this);
    var transactions;
    var index;
    callback = typeof callback === 'function' ? callback : function () {};
    if (!state) {
      callback(null, { settled: true, aborted: false, ambiguous: false,
        publicationCommitted: false });
      return;
    }
    state.cancelled = true;
    state.generation += 1;
    transactions = state.transactions.slice();
    if (!transactions.length) {
      callback(null, { settled: true, aborted: false, ambiguous: false,
        publicationCommitted: false });
      return;
    }
    state.cancelWaiters.push({ transactions: transactions, callback: callback });
    for (index = 0; index < transactions.length; index += 1) {
      if (transactions[index].operation &&
          typeof transactions[index].operation.abort === 'function') {
        try { transactions[index].operation.abort(); }
        catch (error) { transactions[index].abortFailed = true; }
      }
    }
    checkCancelWaiters(state);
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
    var thisOwner = this;
    var tx;
    var request;
    var generation = operationGeneration(this);
    try {
      tx = requireOpen(this).transaction([CONTROL], 'readonly');
      trackTransaction(this, tx, 'snapshot');
      request = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('SNAPSHOT_FAILED', error.message));
      return;
    }
    tx.oncomplete = function () {
      if (!operationIsCurrent(thisOwner, generation)) return;
      if (!validState(request.result)) {
        callback(makeError('STATE_INVALID'));
      } else {
        callback(null, cloneToken(request.result));
      }
    };
    tx.onabort = function () {
      if (operationIsCurrent(thisOwner, generation)) callback(makeError('SNAPSHOT_ABORTED'));
    };
    tx.onerror = function () {};
  };

  function mutate(owner, expected, stores, operation, callback, label) {
    var tx;
    var generation = operationGeneration(owner);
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
      trackTransaction(owner, tx, label || 'mutation');
      control = tx.objectStore(CONTROL);
      request = control.get('state');
    } catch (error) {
      callback(makeError('TRANSACTION_FAILED', error.message));
      return;
    }
    request.onsuccess = function () {
      var state = request.result;
      if (!operationIsCurrent(owner, generation)) return;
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
      if (!operationIsCurrent(owner, generation)) return;
      if (!validState(resultState)) {
        callback(makeError(label === 'publication' ?
          'PUBLICATION_COMMIT_UNKNOWN' : 'NO_COMMITTED_TOKEN'));
      } else {
        callback(null, cloneToken(resultState));
      }
    };
    tx.onabort = function () {
      if (callbackSent) return;
      callbackSent = true;
      if (!operationIsCurrent(owner, generation)) return;
      callback(failure || transactionError(tx, 'TX_ABORTED'));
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
          state.exchangeId = makeInstance();
          state.targetGenerationId = makeInstance();
          state.targetExchangeId = state.exchangeId;
          state.inactiveGenerationId = state.targetGenerationId;
          state.inactiveExchangeId = state.exchangeId;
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
            store.put({
              key: 0,
              fixtureVersion: 1,
              count: seen,
              verified: true,
              generationId: state.targetGenerationId,
              exchangeId: state.targetExchangeId
            });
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
      var previousGenerationId;
      var previousExchangeId;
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
            metadata.fixtureVersion !== 1 || metadata.count !== state.written ||
            metadata.generationId !== state.targetGenerationId ||
            metadata.exchangeId !== state.targetExchangeId) {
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
              previousGenerationId = state.activeGenerationId;
              previousExchangeId = state.activeExchangeId;
              nextRevision(state);
              state.active = state.target;
              state.activeGenerationId = metadata.generationId;
              state.activeExchangeId = metadata.exchangeId;
              state.inactiveGenerationId = previousGenerationId;
              state.inactiveExchangeId = previousExchangeId;
              state.owner = null;
              state.phase = 'idle';
              state.target = null;
              delete state.exchangeId;
              delete state.targetGenerationId;
              delete state.targetExchangeId;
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
    }, callback, 'publication');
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
      function takeOwnership() {
        try {
          nextRevision(state);
          if (state.phase !== 'recovering') state.recoveryOf = state.phase;
          state.owner = recoveryOwner;
          state.phase = 'recovering';
          control.put(state);
        } catch (error) {
          fail(error);
        }
      }
      if (state.phase === 'cleanup' ||
          (state.phase === 'recovering' && state.recoveryOf === 'cleanup')) {
        checkCleanupTarget(tx, state, fail, takeOwnership);
      } else takeOwnership();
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
      function releaseOwnership() {
        try {
          nextRevision(state);
          state.owner = null;
          state.phase = 'idle';
          state.target = null;
          delete state.exchangeId;
          if (state.recoveryOf !== 'cleanup') {
            delete state.targetGenerationId;
            delete state.targetExchangeId;
          }
          delete state.cleanupComplete;
          delete state.targetMetadataCount;
          delete state.recoveryOf;
          delete state.written;
          control.put(state);
        } catch (error) {
          fail(error);
        }
      }
      if (state.recoveryOf === 'cleanup') {
        checkCleanupTarget(tx, state, fail, releaseOwnership);
      } else releaseOwnership();
      return state;
    }, callback);
  };

  function checkpointMatches(checkpoint, state, activeMetadata, inactiveMetadata) {
    var inactive = state.active === 'A' ? 'B' : 'A';
    return !!checkpoint && checkpoint.key === 'restart-checkpoint' &&
      validIdentifier(checkpoint.checkpointId) &&
      checkpoint.instance === state.instance && checkpoint.revision === state.revision &&
      checkpoint.active === state.active && checkpoint.inactive === inactive &&
      checkpoint.activeGenerationId === activeMetadata.generationId &&
      checkpoint.activeExchangeId === activeMetadata.exchangeId &&
      checkpoint.inactiveGenerationId === state.inactiveGenerationId &&
      checkpoint.inactiveExchangeId === state.inactiveExchangeId &&
      (!inactiveMetadata ||
        (inactiveMetadata.generationId === state.inactiveGenerationId &&
          inactiveMetadata.exchangeId === state.inactiveExchangeId &&
          checkpoint.inactiveCount === inactiveMetadata.count)) &&
      checkpoint.exchangeId === activeMetadata.exchangeId &&
      state.activeGenerationId === activeMetadata.generationId &&
      state.activeExchangeId === activeMetadata.exchangeId &&
      validIdentifier(state.inactiveGenerationId) &&
      validIdentifier(state.inactiveExchangeId);
  }

  Owner.prototype.saveRestartCheckpoint = function (expected, callback) {
    var self = this;
    var generation = operationGeneration(this);
    var tx;
    var control;
    var stateRequest;
    var activeRequest;
    var inactiveRequest;
    var state;
    var activeMetadata;
    var inactiveMetadata;
    var checkpoint;
    var failure = null;
    var callbackSent = false;
    var ready = 0;
    var inactive;

    function fail(code) {
      if (!failure) failure = makeError(code);
      try { tx.abort(); } catch (ignore) {}
    }

    function maybeSave() {
      if (ready !== 2 || failure || callbackSent ||
          !operationIsCurrent(self, generation)) return;
      if (!validGenerationMetadata(activeMetadata) ||
          (inactiveMetadata && (!validGenerationMetadata(inactiveMetadata) ||
            inactiveMetadata.generationId !== state.inactiveGenerationId ||
            inactiveMetadata.exchangeId !== state.inactiveExchangeId)) ||
          state.activeGenerationId !== activeMetadata.generationId ||
          state.activeExchangeId !== activeMetadata.exchangeId) {
        fail('CHECKPOINT_UNAVAILABLE');
        return;
      }
      try {
        checkpoint = {
          key: 'restart-checkpoint',
          checkpointId: makeInstance(),
          instance: state.instance,
          revision: state.revision,
          active: state.active,
          inactive: inactive,
          activeGenerationId: activeMetadata.generationId,
          activeExchangeId: activeMetadata.exchangeId,
          inactiveGenerationId: state.inactiveGenerationId,
          inactiveExchangeId: state.inactiveExchangeId,
          inactiveCount: inactiveMetadata ? inactiveMetadata.count : null,
          exchangeId: activeMetadata.exchangeId
        };
      } catch (error) {
        fail(error.code || 'CHECKPOINT_ID_UNAVAILABLE');
        return;
      }
      control.put(checkpoint);
    }

    try {
      inactive = expected && expected.active === 'A' ? 'B' : 'A';
      tx = requireOpen(this).transaction([CONTROL, STORE_A, STORE_B], 'readwrite');
      trackTransaction(this, tx, 'restart-checkpoint');
      control = tx.objectStore(CONTROL);
      stateRequest = control.get('state');
    } catch (error) {
      callback(makeError('CHECKPOINT_FAILED', error.message));
      return;
    }
    stateRequest.onsuccess = function () {
      if (!operationIsCurrent(self, generation)) return;
      state = stateRequest.result;
      if (!matches(state, expected) || state.phase !== 'idle' || !isTarget(inactive)) {
        fail('CHECKPOINT_STATE_CHANGED');
        return;
      }
      activeRequest = tx.objectStore(storeName(state.active)).get(0);
      inactiveRequest = tx.objectStore(storeName(inactive)).get(0);
      activeRequest.onsuccess = function () {
        activeMetadata = activeRequest.result;
        ready += 1;
        maybeSave();
      };
      inactiveRequest.onsuccess = function () {
        inactiveMetadata = inactiveRequest.result;
        ready += 1;
        maybeSave();
      };
      activeRequest.onerror = function () {};
      inactiveRequest.onerror = function () {};
    };
    stateRequest.onerror = function () {};
    tx.oncomplete = function () {
      callbackSent = true;
      if (!operationIsCurrent(self, generation)) return;
      callback(null, checkpoint);
    };
    tx.onabort = function () {
      callbackSent = true;
      if (operationIsCurrent(self, generation)) {
        callback(failure || transactionError(tx, 'CHECKPOINT_ABORTED'));
      }
    };
    tx.onerror = function () {};
  };

  function verifyCheckpoint(owner, expected, callback, purpose) {
    var self = owner;
    var generation = operationGeneration(owner);
    var ownerState = privateState(owner);
    var tx;
    var controlRequest;
    var checkpointRequest;
    var metadataRequest;
    var inactiveMetadataRequest;
    var cursorRequest;
    var state;
    var checkpoint;
    var metadata;
    var inactiveMetadata;
    var seen = 0;
    var invalid = false;
    var result;
    var completed = false;
    var failure = null;
    var ready = 0;

    function fail(code) {
      if (!failure) failure = makeError(code);
      try { tx.abort(); } catch (ignore) {}
    }

    function scanIfReady() {
      if (ready !== 3 || failure || !operationIsCurrent(self, generation)) return;
      if (!checkpoint || checkpoint.key !== 'restart-checkpoint') {
        fail('RESTART_CHECKPOINT_MISSING');
        return;
      }
      if (!validGenerationMetadata(metadata) ||
          (purpose === 'lab-cleanup' && !validGenerationMetadata(inactiveMetadata)) ||
          (inactiveMetadata && !validGenerationMetadata(inactiveMetadata)) ||
          !checkpointMatches(checkpoint, state, metadata, inactiveMetadata)) {
        fail('RESTART_CHECKPOINT_STALE');
        return;
      }
      cursorRequest = tx.objectStore(storeName(state.active))
        .openCursor(root.IDBKeyRange.lowerBound(1));
      cursorRequest.onsuccess = function (event) {
        var cursor = event.target.result;
        if (!operationIsCurrent(self, generation)) return;
        if (!cursor) {
          if (invalid || seen !== metadata.count) {
            fail('RESTART_CONTENT_INVALID');
            return;
          }
          result = {
            instance: state.instance,
            revision: state.revision,
            active: state.active,
            count: seen,
            checkpointId: checkpoint.checkpointId,
            activeGenerationId: metadata.generationId,
            activeExchangeId: metadata.exchangeId,
            inactive: state.active === 'A' ? 'B' : 'A',
            inactiveGenerationId: state.inactiveGenerationId,
            inactiveExchangeId: state.inactiveExchangeId,
            inactiveCount: inactiveMetadata ? inactiveMetadata.count : null,
            exchangeId: metadata.exchangeId
          };
          return;
        }
        seen += 1;
        if (cursor.key !== seen || !validFixtureRecord(cursor.value)) invalid = true;
        cursor.continue();
      };
      cursorRequest.onerror = function () {};
    }

    try {
      if (!ownerState || !ownerState.openedExisting || !ownerState.db) {
        callback(makeError('REOPEN_REQUIRED'));
        return;
      }
      tx = requireOpen(owner).transaction([CONTROL, STORE_A, STORE_B], 'readonly');
      trackTransaction(owner, tx, 'verification');
      controlRequest = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('RESTART_VERIFY_FAILED', error.message));
      return;
    }
    controlRequest.onsuccess = function () {
      if (!operationIsCurrent(self, generation)) return;
      state = controlRequest.result;
      if (!matches(state, expected) || state.phase !== 'idle') {
        fail('RESTART_STATE_CHANGED');
        return;
      }
      checkpointRequest = tx.objectStore(CONTROL).get('restart-checkpoint');
      metadataRequest = tx.objectStore(storeName(state.active)).get(0);
      inactiveMetadataRequest = tx.objectStore(
        storeName(state.active === 'A' ? 'B' : 'A')).get(0);
      metadataRequest.onsuccess = function () {
        if (!operationIsCurrent(self, generation)) return;
        metadata = metadataRequest.result;
        ready += 1;
        scanIfReady();
      };
      inactiveMetadataRequest.onsuccess = function () {
        if (!operationIsCurrent(self, generation)) return;
        inactiveMetadata = inactiveMetadataRequest.result;
        ready += 1;
        scanIfReady();
      };
      checkpointRequest.onsuccess = function () {
        if (!operationIsCurrent(self, generation)) return;
        checkpoint = checkpointRequest.result;
        ready += 1;
        scanIfReady();
      };
      metadataRequest.onerror = function () {};
      inactiveMetadataRequest.onerror = function () {};
      checkpointRequest.onerror = function () {};
    };
    controlRequest.onerror = function () {};
    tx.oncomplete = function () {
      completed = true;
      if (!operationIsCurrent(self, generation)) return;
      if (!result) {
        callback(failure || makeError('RESTART_PROOF_FAILED'));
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
        purpose: purpose,
        instance: result.instance,
        revision: result.revision,
        active: result.active,
        count: result.count,
        checkpointId: result.checkpointId,
        inactive: result.inactive,
        activeGenerationId: result.activeGenerationId,
        activeExchangeId: result.activeExchangeId,
        inactiveGenerationId: result.inactiveGenerationId,
        inactiveExchangeId: result.inactiveExchangeId,
        inactiveCount: result.inactiveCount,
        exchangeId: result.exchangeId
      });
      callback(null, result);
    };
    tx.onabort = function () {
      if (!completed && operationIsCurrent(self, generation)) {
        callback(failure || makeError('RESTART_PROOF_FAILED'));
      }
    };
    tx.onerror = function () {};
  }

  Owner.prototype.verifyRestart = function (expected, callback) {
    verifyCheckpoint(this, expected, callback, 'restart');
  };

  Owner.prototype.verifyForLabCleanup = function (expected, callback) {
    verifyCheckpoint(this, expected, callback, 'lab-cleanup');
  };

  function reserveConfirmedCleanup(instance, expected, owner, target, confirmed, proof, callback, purpose) {
    var privateOwnerState = privateState(instance);
    if (!privateOwnerState || !expected) {
      callback(makeError('DB_NOT_OPEN'));
      return;
    }
    var proofIndexValue = proofIndex(privateOwnerState, proof);
    var proofEntry = proofIndexValue === -1 ? null :
      privateOwnerState.restartProofs[proofIndexValue];
    var proofValid = !!proofEntry && proofEntry.purpose === purpose && proof &&
      proof.instance === proofEntry.instance &&
      proof.revision === proofEntry.revision &&
      proof.active === proofEntry.active &&
      proof.count === proofEntry.count &&
      proof.checkpointId === proofEntry.checkpointId &&
      proof.inactive === proofEntry.inactive &&
      proof.activeGenerationId === proofEntry.activeGenerationId &&
      proof.activeExchangeId === proofEntry.activeExchangeId &&
      proof.inactiveGenerationId === proofEntry.inactiveGenerationId &&
      proof.inactiveExchangeId === proofEntry.inactiveExchangeId &&
      proof.inactiveCount === proofEntry.inactiveCount &&
      proof.exchangeId === proofEntry.exchangeId &&
      proof.inactive === target &&
      proofEntry.instance === expected.instance &&
      proofEntry.revision === expected.revision &&
      proofEntry.active === expected.active;
    mutate(instance, expected, isTarget(target) && expected ?
      [storeName(target), storeName(expected.active)] : [],
      function (tx, control, state, fail) {
      var store;
      var checkpointRequest;
      var metadataRequest;
      var activeMetadataRequest;
      var countRequest;
      var ready = 0;
      var checkpoint;
      var metadata;
      var activeMetadata;

      function reserveIfValid() {
        if (ready !== 3) return;
        if (!validGenerationMetadata(activeMetadata) ||
            !validGenerationMetadata(metadata) ||
            !checkpointMatches(checkpoint, state, activeMetadata, metadata) ||
            checkpoint.checkpointId !== proof.checkpointId ||
            proof.instance !== state.instance || proof.revision !== state.revision ||
            proof.active !== state.active || proof.inactive !== target ||
            proof.activeGenerationId !== activeMetadata.generationId ||
            proof.activeExchangeId !== activeMetadata.exchangeId ||
            proof.inactiveGenerationId !== state.inactiveGenerationId ||
            proof.inactiveExchangeId !== state.inactiveExchangeId ||
            proof.inactiveCount !== metadata.count ||
            (metadata && (!validGenerationMetadata(metadata) ||
              proof.inactiveGenerationId !== metadata.generationId ||
              proof.inactiveExchangeId !== metadata.exchangeId)) ||
            proof.exchangeId !== activeMetadata.exchangeId) {
          fail('CLEANUP_AUTHORIZATION_REQUIRED');
          return;
        }
        countRequest = store.count(root.IDBKeyRange.lowerBound(1));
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
            state.targetGenerationId = proof.inactiveGenerationId;
            state.targetExchangeId = proof.inactiveExchangeId;
            state.targetMetadataCount = metadata.count;
            state.written = 0;
            delete state.cleanupComplete;
            control.put(state);
          } catch (error) {
            fail(error);
          }
        };
        countRequest.onerror = function () {};
      }

      if (state.phase !== 'idle' || !isTarget(target) || target === state.active ||
          typeof owner !== 'string' || !owner.length || confirmed !== true ||
          !proofValid) {
        fail('CLEANUP_AUTHORIZATION_REQUIRED');
        return null;
      }
      store = tx.objectStore(storeName(target));
      checkpointRequest = control.get('restart-checkpoint');
      metadataRequest = store.get(0);
      activeMetadataRequest = tx.objectStore(storeName(state.active)).get(0);
      checkpointRequest.onsuccess = function () {
        checkpoint = checkpointRequest.result;
        ready += 1;
        reserveIfValid();
      };
      metadataRequest.onsuccess = function () {
        metadata = metadataRequest.result;
        ready += 1;
        reserveIfValid();
      };
      activeMetadataRequest.onsuccess = function () {
        activeMetadata = activeMetadataRequest.result;
        ready += 1;
        reserveIfValid();
      };
      checkpointRequest.onerror = function () {};
      metadataRequest.onerror = function () {};
      activeMetadataRequest.onerror = function () {};
      return state;
    }, function (error, token) {
      if (!error && proofValid) privateOwnerState.restartProofs.splice(proofIndexValue, 1);
      callback(error, token);
    });
  }

  Owner.prototype.reserveCleanup = function (expected, owner, target, confirmed, proof, callback) {
    reserveConfirmedCleanup(this, expected, owner, target, confirmed, proof, callback, 'restart');
  };

  Owner.prototype.reserveLabCleanup = function (expected, owner, target, confirmed, proof, callback) {
    reserveConfirmedCleanup(this, expected, owner, target, confirmed, proof, callback, 'lab-cleanup');
  };

  Owner.prototype.cleanupBatch = function (expected, limit, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      if (state.phase !== 'cleanup' || state.target === state.active ||
          !validIdentifier(state.targetGenerationId) ||
          !validIdentifier(state.targetExchangeId) ||
          typeof limit !== 'number' || limit < 1 || limit > 50 ||
          Math.floor(limit) !== limit) {
        fail('CLEANUP_REJECTED');
        return null;
      }
      checkCleanupTarget(tx, state, fail, function (store, remaining, complete) {
          var budget = Math.min(limit, remaining);
          var cursorRequest;
          var removed = 0;
          if (complete) {
            fail('CLEANUP_ALREADY_COMPLETE');
            return;
          }
          function committed() {
            try {
              nextRevision(state);
              state.written = removed;
              if (removed === remaining) state.cleanupComplete = true;
              control.put(state);
            } catch (error) {
              fail(error);
            }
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
      });
      return state;
    }, callback);
  };

  Owner.prototype.finishCleanup = function (expected, callback) {
    mutate(this, expected, expected && isTarget(expected.target) ?
      [storeName(expected.target)] : [], function (tx, control, state, fail) {
      if (state.phase !== 'cleanup' || state.target === state.active) {
        fail('CLEANUP_FINISH_REJECTED');
        return null;
      }
      checkCleanupTarget(tx, state, fail, function (store, remaining, complete) {
        if (!complete) {
          fail('CLEANUP_INCOMPLETE');
          return;
        }
        try {
          nextRevision(state);
          state.owner = null;
          state.phase = 'idle';
          state.target = null;
          delete state.targetGenerationId;
          delete state.targetExchangeId;
          delete state.targetMetadataCount;
          delete state.cleanupComplete;
          delete state.written;
          control.put(state);
        } catch (error) {
          fail(error);
        }
      });
      return state;
    }, callback);
  };

  Owner.prototype.readFirstPage = function (expected, limit, callback) {
    var self = this;
    var generation = operationGeneration(this);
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
      trackTransaction(this, tx, 'page-read');
      controlRequest = tx.objectStore(CONTROL).get('state');
    } catch (error) {
      callback(makeError('READ_FAILED', error.message));
      return;
    }
    controlRequest.onsuccess = function () {
      if (!operationIsCurrent(self, generation)) return;
      state = controlRequest.result;
      if (!matches(state, expected) || state.phase !== 'idle') {
        failRead('READ_SNAPSHOT_INVALID');
        return;
      }
      metadataRequest = tx.objectStore(storeName(state.active)).get(0);
      metadataRequest.onsuccess = function () {
        if (!operationIsCurrent(self, generation)) return;
        metadata = metadataRequest.result;
        if (!validGenerationMetadata(metadata) ||
            metadata.generationId !== state.activeGenerationId ||
            metadata.exchangeId !== state.activeExchangeId) {
          failRead('READ_METADATA_INVALID');
          return;
        }
        cursorRequest = tx.objectStore(storeName(state.active))
          .openCursor(root.IDBKeyRange.lowerBound(1));
        cursorRequest.onsuccess = function (event) {
          var cursor = event.target.result;
          if (!operationIsCurrent(self, generation)) return;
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
      if (!operationIsCurrent(self, generation)) return;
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
      if (!completed && operationIsCurrent(self, generation)) {
        callback(makeError(readFailure || 'READ_ABORTED'));
      }
    };
    tx.onerror = function () {};
  };

  root.Phase6C2FencedIDB = {
    Owner: Owner,
    databaseName: DATABASE,
    fixtureRecord: fixtureRecord
  };
}(this));
