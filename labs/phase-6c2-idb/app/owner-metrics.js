(function (root) {
  'use strict';
  var DATABASE = 'StreamX-Phase6C2-Owner-Metrics-v1';
  var LIMIT = 64;
  var MAX_SEQUENCE = 9007199254740991;
  var MARKER = '!sequence';
  var FIELDS = ['id', 'variant', 'phase', 'path', 'status', 'openMs',
    'firstListMs', 'usableMs', 'error', 'missing'];

  function failure(code) { return { code: code }; }

  function valid(run) {
    var i, value;
    if (!run || Object.keys(run).length < FIELDS.length ||
        Object.keys(run).length > FIELDS.length + 2 ||
        typeof run.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(run.id) ||
        run.variant !== 'fenced' || typeof run.phase !== 'string' ||
        !/^[a-z0-9/-]{1,80}$/.test(run.phase) ||
        ['prepare', 'checkpoint', 'quick-read', 'full-verification', 'explicit-recovery',
          'lab-cleanup-no-restart'].indexOf(run.path) < 0 ||
        ['pending', 'complete', 'error'].indexOf(run.status) < 0 ||
        typeof run.error !== 'string' || !/^[A-Z0-9_]{0,64}$/.test(run.error) ||
        typeof run.missing !== 'string' || run.missing.length > 128) return false;
    for (i = 0; i < FIELDS.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(run, FIELDS[i])) return false;
    }
    if (Object.keys(run).length > FIELDS.length &&
        (!Object.prototype.hasOwnProperty.call(run, 'incarnation') ||
        typeof run.incarnation !== 'number' || run.incarnation < 1 ||
        run.incarnation > MAX_SEQUENCE || Math.floor(run.incarnation) !== run.incarnation)) return false;
    if (Object.keys(run).length === FIELDS.length + 2 &&
        (!Object.prototype.hasOwnProperty.call(run, 'instance') ||
        typeof run.instance !== 'string' || !/^[0-9a-f]{32}$/.test(run.instance))) return false;
    for (i = 5; i <= 7; i += 1) {
      value = run[FIELDS[i]];
      if (value !== null && (typeof value !== 'number' || !isFinite(value) || value < 0)) return false;
    }
    return true;
  }

  function snapshot(run) {
    var copy = {}, i;
    for (i = 0; i < FIELDS.length; i += 1) copy[FIELDS[i]] = run[FIELDS[i]];
    if (Object.prototype.hasOwnProperty.call(run, 'incarnation')) copy.incarnation = run.incarnation;
    if (Object.prototype.hasOwnProperty.call(run, 'instance')) copy.instance = run.instance;
    return copy;
  }

  function sameRun(left, right) {
    var i;
    for (i = 0; i < FIELDS.length; i += 1) {
      if (left[FIELDS[i]] !== right[FIELDS[i]]) return false;
    }
    return left.incarnation === right.incarnation && left.instance === right.instance;
  }

  function validMarker(marker) {
    return marker && Object.keys(marker).length === 3 && marker.id === MARKER &&
      typeof marker.instance === 'string' && /^[0-9a-f]{32}$/.test(marker.instance) &&
      typeof marker.value === 'number' && marker.value >= 0 &&
      marker.value <= MAX_SEQUENCE && Math.floor(marker.value) === marker.value;
  }

  function makeInstance() {
    var bytes, value = '', i;
    if (!root.crypto || typeof root.crypto.getRandomValues !== 'function' ||
        typeof root.Uint8Array !== 'function') throw new Error('random source unavailable');
    bytes = new root.Uint8Array(16);
    root.crypto.getRandomValues(bytes);
    for (i = 0; i < bytes.length; i += 1) {
      value += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    }
    return value;
  }

  function connect(callback) {
    var request, randomUnavailable = false;
    try { request = root.indexedDB.open(DATABASE, 1); }
    catch (error) { callback(failure('METRICS_OPEN_FAILED')); return; }
    request.onupgradeneeded = function () {
      // Only a new database can establish that no earlier sequence was lost.
      var instance, store;
      try {
        instance = makeInstance();
      } catch (error) {
        randomUnavailable = true;
        request.transaction.abort();
        return;
      }
      store = request.result.createObjectStore('runs', { keyPath: 'id' });
      store.add({ id: MARKER, value: 0, instance: instance });
    };
    request.onerror = function () {
      callback(failure(randomUnavailable ? 'METRICS_IDENTITY_UNAVAILABLE' : 'METRICS_OPEN_FAILED'));
    };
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
      if (!valid(run) || run.status !== 'pending' ||
          Object.prototype.hasOwnProperty.call(run, 'incarnation')) {
        callback(failure('METRICS_RECORD_INVALID'));
        return;
      }
      run = snapshot(run);
      transact('readwrite', function (store, result, fail) {
        var sequence = store.get(MARKER);
        sequence.onsuccess = function () {
          var marker = sequence.result;
          if (!marker) {
            var legacyCount = store.count();
            legacyCount.onsuccess = function () {
              if (legacyCount.result >= LIMIT) { fail('METRICS_CAPACITY'); return; }
              store.add(run);
              result({ id: run.id, legacy: true });
            };
            return;
          }
          if (!validMarker(marker)) { fail('METRICS_IDENTITY_INVALID'); return; }
          if (marker.value === MAX_SEQUENCE) { fail('METRICS_IDENTITY_EXHAUSTED'); return; }
          var count = store.count();
          count.onsuccess = function () {
            if (count.result - 1 >= LIMIT) { fail('METRICS_CAPACITY'); return; }
            run.incarnation = marker.value + 1;
            run.instance = marker.instance;
            store.put({ id: MARKER, value: run.incarnation, instance: marker.instance });
            store.add(run);
            result({ id: run.id, incarnation: run.incarnation, instance: run.instance });
          };
        };
      }, callback);
    },
    finish: function (run, callback) {
      if (!valid(run) || run.status === 'pending') {
        callback(failure('METRICS_RECORD_INVALID'));
        return;
      }
      run = snapshot(run);
      transact('readwrite', function (store, result, fail) {
        var read = store.get(run.id);
        read.onsuccess = function () {
          if (!valid(read.result) || read.result.status !== 'pending' ||
              read.result.path !== run.path ||
              read.result.incarnation !== run.incarnation ||
              read.result.instance !== run.instance) {
            fail('METRICS_RUN_INVALID');
            return;
          }
          if (!Object.prototype.hasOwnProperty.call(run, 'incarnation')) {
            store.put(run);
            return;
          }
          var marker = store.get(MARKER);
          marker.onsuccess = function () {
            if (!validMarker(marker.result) || marker.result.value < run.incarnation ||
                marker.result.instance !== run.instance) {
              fail('METRICS_IDENTITY_INVALID');
              return;
            }
            store.put(run);
          };
        };
      }, callback);
    },
    remove: function (id, expectedRun, callback) {
      if (!valid(expectedRun) || id !== expectedRun.id) {
        callback(failure('METRICS_RECORD_INVALID'));
        return;
      }
      expectedRun = snapshot(expectedRun);
      transact('readwrite', function (store, result, fail) {
        var read = store.get(id);
        read.onsuccess = function () {
          if (!valid(read.result)) { fail('METRICS_RUN_INVALID'); return; }
          if (read.result.status === 'pending') { fail('METRICS_RUN_PENDING'); return; }
          if (!Object.prototype.hasOwnProperty.call(read.result, 'incarnation') ||
              !Object.prototype.hasOwnProperty.call(expectedRun, 'incarnation') ||
              !Object.prototype.hasOwnProperty.call(read.result, 'instance') ||
              !Object.prototype.hasOwnProperty.call(expectedRun, 'instance')) {
            fail('METRICS_IDENTITY_MISSING');
            return;
          }
          if (!sameRun(read.result, expectedRun)) { fail('METRICS_RUN_INVALID'); return; }
          var marker = store.get(MARKER);
          marker.onsuccess = function () {
            if (!validMarker(marker.result) || marker.result.value < read.result.incarnation ||
                marker.result.instance !== read.result.instance) {
              fail('METRICS_IDENTITY_INVALID');
              return;
            }
            store.delete(id);
            result(true);
          };
        };
      }, callback);
    },
    read: function (callback) {
      transact('readonly', function (store, result, fail) {
        var rows = [];
        var cursor = store.openCursor();
        cursor.onsuccess = function () {
          if (!cursor.result) { result(rows); return; }
          if (cursor.result.key === MARKER) {
            if (!validMarker(cursor.result.value)) { fail('METRICS_IDENTITY_INVALID'); return; }
            cursor.result.continue();
            return;
          }
          if (rows.length >= LIMIT) { fail('METRICS_CAPACITY_INVALID'); return; }
          if (!valid(cursor.result.value)) { fail('METRICS_RECORD_INVALID'); return; }
          rows.push(cursor.result.value);
          cursor.result.continue();
        };
      }, callback);
    }
  };
}(this));
