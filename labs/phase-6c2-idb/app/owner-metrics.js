(function (root) {
  'use strict';
  var DATABASE = 'StreamX-Phase6C2-Owner-Metrics-v1';
  var LIMIT = 64;

  function failure(code) { return { code: code }; }

  function valid(run) {
    var fields = ['id', 'variant', 'phase', 'path', 'status', 'openMs',
      'firstListMs', 'usableMs', 'error', 'missing'];
    var i, value;
    if (!run || Object.keys(run).length !== fields.length ||
        typeof run.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(run.id) ||
        run.variant !== 'fenced' || typeof run.phase !== 'string' ||
        !/^[a-z0-9/-]{1,80}$/.test(run.phase) ||
        ['prepare', 'quick-read', 'full-verification', 'explicit-recovery'].indexOf(run.path) < 0 ||
        ['pending', 'complete', 'error'].indexOf(run.status) < 0 ||
        typeof run.error !== 'string' || !/^[A-Z0-9_]{0,64}$/.test(run.error) ||
        typeof run.missing !== 'string' || run.missing.length > 128) return false;
    for (i = 5; i <= 7; i += 1) {
      value = run[fields[i]];
      if (value !== null && (typeof value !== 'number' || !isFinite(value) || value < 0)) return false;
    }
    return true;
  }

  function connect(callback) {
    var request;
    try { request = root.indexedDB.open(DATABASE, 1); }
    catch (error) { callback(failure('METRICS_OPEN_FAILED')); return; }
    request.onupgradeneeded = function () {
      request.result.createObjectStore('runs', { keyPath: 'id' });
    };
    request.onerror = function () { callback(failure('METRICS_OPEN_FAILED')); };
    request.onsuccess = function () {
      var db = request.result;
      if (db.version !== 1 || db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains('runs')) {
        db.close();
        callback(failure('METRICS_SCHEMA_INVALID'));
        return;
      }
      db.onversionchange = function () { db.close(); };
      callback(null, db);
    };
  }

  function transact(mode, operation, callback) {
    connect(function (error, db) {
      var tx, result, failed;
      if (error) { callback(error); return; }
      try {
        tx = db.transaction(['runs'], mode);
        var store = tx.objectStore('runs');
        if (store.keyPath !== 'id' || store.autoIncrement || store.indexNames.length !== 0) {
          failed = failure('METRICS_SCHEMA_INVALID');
          tx.abort();
        } else {
          operation(store, function (value) { result = value; },
            function (code) { failed = failure(code); tx.abort(); });
        }
      } catch (caught) {
        if (tx) {
          failed = failure('METRICS_TRANSACTION_FAILED');
          try { tx.abort(); } catch (ignore) {}
        } else {
          db.close();
          callback(failure('METRICS_TRANSACTION_FAILED'));
          return;
        }
      }
      tx.oncomplete = function () { db.close(); callback(null, result); };
      tx.onabort = function () { db.close(); callback(failed || failure('METRICS_ABORTED')); };
      tx.onerror = function () {};
    });
  }

  root.Phase6C2OwnerMetrics = {
    limit: LIMIT,
    begin: function (run, callback) {
      if (!valid(run) || run.status !== 'pending') {
        callback(failure('METRICS_RECORD_INVALID'));
        return;
      }
      transact('readwrite', function (store, result, fail) {
        var count = store.count();
        count.onsuccess = function () {
          if (count.result >= LIMIT) { fail('METRICS_CAPACITY'); return; }
          store.add(run);
          result(run.id);
        };
      }, callback);
    },
    finish: function (run, callback) {
      if (!valid(run) || run.status === 'pending') {
        callback(failure('METRICS_RECORD_INVALID'));
        return;
      }
      transact('readwrite', function (store, result, fail) {
        var read = store.get(run.id);
        read.onsuccess = function () {
          if (!valid(read.result) || read.result.status !== 'pending' ||
              read.result.path !== run.path) {
            fail('METRICS_RUN_INVALID');
            return;
          }
          store.put(run);
        };
      }, callback);
    },
    read: function (callback) {
      transact('readonly', function (store, result, fail) {
        var rows = [];
        var cursor = store.openCursor();
        cursor.onsuccess = function () {
          if (!cursor.result) { result(rows); return; }
          if (rows.length >= LIMIT) { fail('METRICS_CAPACITY_INVALID'); return; }
          if (!valid(cursor.result.value)) { fail('METRICS_RECORD_INVALID'); return; }
          rows.push(cursor.result.value);
          cursor.result.continue();
        };
      }, callback);
    }
  };
}(this));
