try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("idb-store"); } catch (streamxTraceIgnored) {}
/* ES5 IndexedDB-1 callback adapter. No automatic open, deletion, network or logging. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXIDBStore = factory();
}(this, function () {
  'use strict';
  var NAME = 'streamx-catalog-v1';
  var VERSION = 1;
  var STORES = ['catalogMeta', 'catalogEntries', 'appState'];
  function error(code) { var e = new Error(code); e.code = code; return e; }
  // Diagnostics keep only fixed, allow-listed values. Native messages, keys,
  // records, URLs, tokens and stack traces are never copied.
  var NATIVE_NAMES = ['QuotaExceededError', 'UnknownError', 'AbortError', 'TransactionInactiveError', 'InvalidStateError',
    'ConstraintError', 'DataError', 'NotFoundError', 'ReadOnlyError', 'VersionError', 'TimeoutError', 'NotSupportedError',
    'DataCloneError', 'InvalidAccessError', 'SyntaxError'];
  var STEP = /^[a-z][a-z-]{0,39}$/, CODE = /^(REPO|CATALOG)_[A-Z_]+$/;
  function count(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && Math.floor(n) === n; }
  function annotate(target, value) {
    if (!value || typeof value !== 'object') return target;
    var native = typeof value.nativeName === 'string' ? value.nativeName : value.name;
    if (NATIVE_NAMES.indexOf(native) >= 0) target.nativeName = native;
    if (STORES.indexOf(value.store) >= 0) target.store = value.store;
    if (typeof value.subphase === 'string' && STEP.test(value.subphase)) target.subphase = value.subphase;
    if (typeof value.operation === 'string' && STEP.test(value.operation)) target.operation = value.operation;
    if (count(value.elapsedMs)) target.elapsedMs = value.elapsedMs;
    if (count(value.requests)) target.requests = value.requests;
    if (value.outcome === 'uncertain') target.outcome = 'uncertain';
    if (value.timedOut === true) target.timedOut = true;
    return target;
  }
  function safeError(value, fallback) {
    var code = value && value.code;
    if (typeof code === 'string' && CODE.test(code)) return annotate(error(code), value);
    if (value && value.name === 'QuotaExceededError') return annotate(error('REPO_QUOTA'), value);
    if (value && value.name === 'VersionError') return annotate(error('REPO_VERSION_UNSUPPORTED'), value);
    return annotate(error(fallback || 'REPO_STORAGE_FAILED'), value);
  }
  function storeOf(request) {
    try {
      var source = request && request.source;
      if (source && source.source) source = source.source;
      if (source && source.objectStore) source = source.objectStore;
      if (source && STORES.indexOf(source.name) >= 0) return source.name;
    } catch (ignore) { /* Optional diagnostic only. */ }
    return null;
  }
  function schema(db, tx) {
    if (db.objectStoreNames.length) throw error('REPO_SCHEMA_UNSUPPORTED');
    var meta = db.createObjectStore('catalogMeta', { keyPath: 'key' });
    meta.createIndex('byGroupOrder', ['catalogId', 'type', 'firstSequence'], { unique: true });
    meta.createIndex('byCatalog', 'catalogId', { unique: false });
    var entries = db.createObjectStore('catalogEntries', { keyPath: ['catalogId', 'sequence'] });
    entries.createIndex('byType', ['catalogId', 'type', 'sequence'], { unique: false });
    entries.createIndex('byGroup', ['catalogId', 'type', 'groupId', 'sequence'], { unique: false });
    entries.createIndex('byIdentity', ['catalogId', 'stableId'], { unique: true });
    db.createObjectStore('appState', { keyPath: 'key' }).put({ key: 'bootstrap', attempted: false });
  }
  function checkSchema(db, trackNative, callback) {
    if (db.objectStoreNames.length !== STORES.length) throw error('REPO_SCHEMA_UNSUPPORTED');
    var tx = db.transaction(STORES, 'readonly');
    var release = trackNative(), validationError = null, settled = false;
    function settle(err) {
      if (settled) return;
      settled = true;
      try { callback(err); } finally { release(); }
    }
    tx.onerror = function () {
      if (!validationError) validationError = safeError(tx.error, 'REPO_SCHEMA_UNSUPPORTED');
    };
    tx.oncomplete = function () { settle(validationError); };
    tx.onabort = function () { settle(validationError || safeError(tx.error, 'REPO_SCHEMA_UNSUPPORTED')); };
    var expected = [
      ['catalogMeta', 'key', [['byGroupOrder', ['catalogId','type','firstSequence'], true], ['byCatalog','catalogId',false]]],
      ['catalogEntries', ['catalogId','sequence'], [['byType',['catalogId','type','sequence'],false], ['byGroup',['catalogId','type','groupId','sequence'],false], ['byIdentity',['catalogId','stableId'],true]]],
      ['appState', 'key', []]
    ];
    var i, j;
    try {
      for (i = 0; i < expected.length; i += 1) {
        var store = tx.objectStore(expected[i][0]);
        if (JSON.stringify(store.keyPath) !== JSON.stringify(expected[i][1])) throw error('REPO_SCHEMA_UNSUPPORTED');
        for (j = 0; j < expected[i][2].length; j += 1) {
          var index = store.index(expected[i][2][j][0]);
          if (JSON.stringify(index.keyPath) !== JSON.stringify(expected[i][2][j][1]) || index.unique !== expected[i][2][j][2]) throw error('REPO_SCHEMA_UNSUPPORTED');
        }
      }
    } catch (e) { validationError = safeError(e, 'REPO_SCHEMA_UNSUPPORTED'); }
  }
  function create(options) {
    function measure(action,phase,h,counts){try{if(options.metrics)return action==='begin'?options.metrics.begin(phase):options.metrics.end(h,phase,counts);}catch(ignore){}}
    var db = null, opening = false, pendingOpen = false, cancelOpen = null, waiters = [], fresh = false, epoch = 0;
    var schedule = options.setTimeout || setTimeout, unschedule = options.clearTimeout || clearTimeout;
    var timeout = options.timeoutMs || 15000, now = options.now || Date.now;
    // After a timeout abort request, wait this long for the native terminal
    // event before reporting an uncertain outcome to the caller.
    var grace = options.terminalGraceMs || Math.min(timeout, 5000);
    var uncertain = 0, late = { committed: 0, aborted: 0 };
    var maintenance = false, maintenanceComplete = false, maintenanceFailure = null;
    var maintenanceWaiters = [], maintenanceTimer, nativeOperations = 0, connections = [];
    var maintenanceCloseAttempted = false;
    var quiescenceTimeout = options.quiescenceTimeoutMs || timeout + grace;
    function trackNative() {
      var ended = false;
      nativeOperations += 1;
      return function () {
        if (ended) return;
        ended = true;
        nativeOperations -= 1;
        settleMaintenance();
      };
    }
    function knownConnection(connection) {
      var i;
      for (i = 0; i < connections.length; i += 1) if (connections[i].db === connection) return connections[i];
      var record = { db: connection, closed: false };
      connections.push(record);
      return record;
    }
    function closeConnection(record) {
      if (record.closed) return;
      record.db.close();
      record.closed = true;
      if (db === record.db) db = null;
      var i;
      for (i = connections.length - 1; i >= 0; i -= 1) {
        if (connections[i] === record) { connections.splice(i, 1); break; }
      }
    }
    function notifyMaintenance(err) {
      var list = maintenanceWaiters, i;
      maintenanceWaiters = [];
      for (i = 0; i < list.length; i += 1) {
        try { list[i](err || null); } catch (ignore) { /* Caller callbacks do not affect the barrier. */ }
      }
    }
    function settleMaintenance() {
      var i;
      if (!maintenance || nativeOperations) return;
      if (maintenanceCloseAttempted) {
        if (maintenanceFailure) notifyMaintenance(maintenanceFailure);
        else if (maintenanceComplete) notifyMaintenance(null);
        return;
      }
      maintenanceCloseAttempted = true;
      try {
        for (i = connections.length - 1; i >= 0; i -= 1) closeConnection(connections[i]);
      } catch (e) {
        if (!maintenanceFailure) {
          maintenanceFailure = error('REPO_QUIESCENCE_UNCERTAIN');
          maintenanceFailure.outcome = 'uncertain';
        }
        notifyMaintenance(maintenanceFailure);
        return;
      }
      if (maintenanceFailure) {
        if (maintenanceTimer !== undefined) { unschedule(maintenanceTimer); maintenanceTimer = undefined; }
        notifyMaintenance(maintenanceFailure);
        return;
      }
      maintenanceComplete = true;
      if (maintenanceTimer !== undefined) { unschedule(maintenanceTimer); maintenanceTimer = undefined; }
      notifyMaintenance(null);
    }
    function quiesce(callback) {
      maintenance = true;
      if (typeof callback === 'function') maintenanceWaiters.push(callback);
      if (maintenanceFailure) {
        if (nativeOperations) notifyMaintenance(maintenanceFailure);
        else settleMaintenance();
        return;
      }
      settleMaintenance();
      if (!maintenanceComplete && maintenanceTimer === undefined) {
        maintenanceTimer = schedule(function () {
          maintenanceTimer = undefined;
          if (nativeOperations && !maintenanceComplete) {
            maintenanceFailure = error('REPO_QUIESCENCE_UNCERTAIN');
            maintenanceFailure.outcome = 'uncertain';
            notifyMaintenance(maintenanceFailure);
          } else settleMaintenance();
        }, quiescenceTimeout);
      }
    }
    function open(callback) {
      if (maintenance) { callback(error('REPO_MAINTENANCE')); return; }
      if (db) { callback(null, { fresh: fresh }); return; }
      if (pendingOpen && !opening) { callback(error('REPO_OPEN_PENDING')); return; }
      waiters.push(callback);
      if (opening) return;
      opening = true;
      fresh = false;
      var finished = false, request, reason = null, measured=measure('begin','db.open');
      var timer = schedule(function () { finish(error('REPO_OPEN_TIMEOUT')); }, timeout);
      cancelOpen = function () { finish(error('REPO_CLOSED')); };
      function finish(err) {
        if (finished) return;
        finished = true; opening = false; cancelOpen = null; unschedule(timer);measure('end',err?'error':'ok',measured);
        var list = waiters; waiters = [];
        var i;
        for (i = 0; i < list.length; i += 1) list[i](err, err ? null : { fresh: fresh });
      }
      try {
        if (!options.indexedDB || typeof options.indexedDB.open !== 'function') throw error('REPO_IDB_UNAVAILABLE');
        request = options.indexedDB.open(NAME, VERSION); pendingOpen = true;
        var openRelease = trackNative(), upgradeRelease = null;
        request.onupgradeneeded = function () {
          if (finished) { try { request.transaction.abort(); } catch (ignore) {} return; }
          if (!upgradeRelease && request.transaction) {
            upgradeRelease = trackNative();
            request.transaction.oncomplete = function () { upgradeRelease(); upgradeRelease = null; };
            request.transaction.onabort = function () { upgradeRelease(); upgradeRelease = null; };
          }
          var schemaTime=measure('begin','db.schema');
          try { schema(request.result, request.transaction); fresh = true; }
          catch (e) { reason = safeError(e, 'REPO_SCHEMA_UNSUPPORTED'); request.transaction.abort(); }
          measure('end',reason?'error':'ok',schemaTime);
        };
        request.onblocked = function () { finish(error('REPO_OPEN_BLOCKED')); };
        request.onerror = function () {
          pendingOpen = false;
          try { finish(reason || safeError(request.error, 'REPO_OPEN_FAILED')); }
          finally { openRelease(); }
        };
        request.onsuccess = function () {
          pendingOpen = false;
          var candidate = request.result;
          var record = knownConnection(candidate);
          if (finished) {
            try { if (!maintenance) closeConnection(record); }
            finally { openRelease(); }
            return;
          }
          try {
            if (candidate.version !== VERSION) throw error('REPO_VERSION_UNSUPPORTED');
            checkSchema(candidate, trackNative, function (schemaError) {
              if (finished) {
                if (!maintenance) closeConnection(record);
                return;
              }
              if (schemaError) {
                if (!maintenance) closeConnection(record);
                finish(schemaError);
                return;
              }
              if (maintenance) {
                finish(error('REPO_MAINTENANCE'));
                return;
              }
              db = candidate; epoch += 1;
              candidate.onversionchange = function () {
                epoch += 1; db = null;
                if (!maintenance) closeConnection(record);
                else settleMaintenance();
                if (options.onVersionChange) options.onVersionChange();
              };
              finish(null);
            });
          } catch (e) {
            if (!maintenance) closeConnection(record);
            finish(safeError(e, 'REPO_SCHEMA_UNSUPPORTED'));
          } finally { openRelease(); }
        };
      } catch (e) { finish(safeError(e, 'REPO_OPEN_FAILED')); }
    }
    function run(names, mode, body, callback, runOptions) {
      var tx, finished = false, reason = null, result, timer, watchdog, startEpoch = epoch, requests = 0, timedOut = false, pendingOutcome = false;
      var began = now(), measured, nativeStart;
      var transactionTimeout = runOptions && runOptions.timeoutMs || timeout;
      if (maintenance) { callback(error('REPO_MAINTENANCE')); return { abort: function () {} }; }
      // A readwrite transaction whose native outcome is still unknown fences all
      // further mutations. Reads continue; the native terminal event lifts it.
      if (uncertain && mode !== 'readonly') { callback(error('REPO_STORAGE_UNCERTAIN')); return { abort: function () {} }; }
      measured = measure('begin','db.transaction');
      function abort(e) {
        if (finished) return;
        // The first failure is the cause; a later timeout/cancel only requests abort.
        if (!reason) reason = safeError(e, 'REPO_TRANSACTION_ABORTED');
        try { tx.abort(); } catch (ignore) { /* Native complete/abort event remains authoritative. */ }
      }
      function finish(err) {
        if (finished) return;
        finished = true;
        if (timer !== undefined) unschedule(timer);
        if (watchdog !== undefined) unschedule(watchdog);
        measure('end',err?(err.code==='REPO_TRANSACTION_TIMEOUT'?'timer':err.code==='REPO_CANCELLED'?'cancelled':'error'):'ok',measured,{requests:requests});
        if (err) { err.elapsedMs = Math.max(0, now() - began); err.requests = requests; if (timedOut) err.timedOut = true; }
        callback(err, err ? null : result);
      }
      function settled(outcome) {
        if (!pendingOutcome) return;
        pendingOutcome = false; uncertain -= 1; late[outcome] += 1;
        if (options.onSettled) { try { options.onSettled(outcome); } catch (ignore) { /* Diagnostic hook only. */ } }
      }
      function observe(kind, eventError) {
        try {
          if (options.metrics && options.metrics.observe) {
            var elapsed = nativeStart === undefined ? null : now() - nativeStart;
            options.metrics.observe('db.native.' + mode + (finished ? '.late.' : '.') + kind, elapsed);
          }
        } catch (ignore) { /* Optional diagnostic only. */ }
        if (runOptions && runOptions.onNative && (kind === 'complete' || kind === 'abort' || kind === 'timeout')) {
          try { runOptions.onNative(kind, Math.max(0, now() - began), timedOut, finished, eventError ? safeError(eventError) : null); } catch (ignoreNative) { /* Diagnostic hook only. */ }
        }
      }
      try {
        if (!db) throw error('REPO_NOT_OPEN');
        tx = db.transaction(names, mode);
        var releaseNative = trackNative();
        try { nativeStart = now(); } catch (ignore) { /* Timing is optional. */ }
        tx.oncomplete = function () {
          try { observe('complete'); if (finished) settled('committed'); else finish(null); }
          finally { releaseNative(); }
        };
        tx.onabort = function () {
          try { observe('abort', tx.error); if (finished) settled('aborted'); else finish(reason || safeError(tx.error, 'REPO_TRANSACTION_ABORTED')); }
          finally { releaseNative(); }
        };
        tx.onerror = function (event) {
          observe('error');
          if (reason) return;
          var target = event && event.target, store = storeOf(target);
          reason = safeError(target && target.error || tx.error, 'REPO_TRANSACTION_FAILED');
          if (store) reason.store = store;
          if (runOptions && runOptions.onNative) {
            try { runOptions.onNative('error', Math.max(0, now() - began), timedOut, finished, safeError(reason)); } catch (ignoreTransactionError) { /* Diagnostic hook only. */ }
          }
        };
        timer = schedule(function () {
          timer = undefined; timedOut = true;
          observe('timeout');
          abort(error('REPO_TRANSACTION_TIMEOUT'));
          if (finished) return;
          watchdog = schedule(function () {
            watchdog = undefined;
            if (finished) return;
            // Timeout is not proof of rollback. Report a bounded error but keep
            // mutations fenced until the native terminal event arrives.
            var e = reason ? safeError(reason) : error('REPO_TRANSACTION_TIMEOUT');
            if (mode !== 'readonly') {
              e.outcome = 'uncertain'; pendingOutcome = true; uncertain += 1;
              if (options.onUncertain) { try { options.onUncertain(); } catch (ignore) { /* Fencing is already active. */ } }
            }
            finish(e);
          }, grace);
        }, transactionTimeout);
        var api = {
          store: function (name) { return tx.objectStore(name); },
          fail: abort,
          result: function (value) { result = value; },
          request: function (request, handler, operation) {
            var requestStarted = now();
            request.onerror = function () {
              var e = safeError(request.error), store = storeOf(request);
              if (store) e.store = store;
              if (runOptions && runOptions.onRequestError) {
                try { runOptions.onRequestError(operation || null, Math.max(0, now() - requestStarted), e); } catch (ignoreRequestError) { /* Diagnostic hook only. */ }
              }
              abort(e);
            };
            request.onsuccess = function () {
              requests+=1;
              if (finished || reason) return;
              if (startEpoch !== epoch) { abort(error('REPO_VERSION_CHANGED')); return; }
              try { handler(request.result); } catch (e) { abort(e); }
            };
            return request;
          }
        };
        body(api);
      } catch (e) { if (tx) abort(e); else finish(safeError(e)); }
      return { abort: function () { abort(error('REPO_CANCELLED')); } };
    }
    return { open: open, run: run, quiesce: quiesce, uncertain: function () { return uncertain; },
      outcomes: function () { return { uncertain: uncertain, lateCommits: late.committed, lateAborts: late.aborted }; },
      close: function () {
        epoch += 1; fresh = false; if (cancelOpen) cancelOpen();
        if (maintenance) settleMaintenance();
        else if (db) closeConnection(knownConnection(db));
      }, name: NAME, version: VERSION };
  }
  return { create: create, error: error, safeError: safeError, NATIVE_NAMES: NATIVE_NAMES, NAME: NAME, VERSION: VERSION };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("idb-store"); } catch (streamxTraceIgnored) {}
