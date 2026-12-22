(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof global !== 'undefined' ? global : root, require('./core'));
  } else root.Phase6C2Storage = factory(root, root.Phase6C2Core);
}(this, function (root, Core) {
  'use strict';
  var OWNER = 'phase-6c2-idb-owned-v1';
  var VERSION = 1;
  var CONTROL = Core.DATABASES.control;
  var handles = [];
  var cancelled = {};
  var activeTransactions = [];

  function error(code) {
    var value = new Error(code);
    value.code = code;
    return value;
  }

  function safe(errorValue, fallback) {
    if (errorValue && errorValue.name === 'QuotaExceededError') return error('NATIVE_QUOTA');
    if (errorValue && errorValue.name === 'VersionError') return error('DB_VERSION_UNSUPPORTED');
    return error(fallback || 'IDB_OPERATION_FAILED');
  }

  function close(db) {
    var i;
    if (!db) return;
    try { db.close(); } catch (ignore) {}
    for (i = handles.length - 1; i >= 0; i -= 1) {
      if (handles[i] === db) handles.splice(i, 1);
    }
  }

  function revisionInstance() {
    try {
      if (!root.crypto || typeof root.crypto.getRandomValues !== 'function' ||
          typeof root.Uint8Array !== 'function') return null;
      var bytes = new root.Uint8Array(16), result = '', i;
      root.crypto.getRandomValues(bytes);
      for (i = 0; i < bytes.length; i += 1) result += ('0' + bytes[i].toString(16)).slice(-2);
      return result;
    } catch (ignore) { return null; }
  }

  function advanceRevision(store) {
    var stateRequest = store.get('state'), revisionRequest = store.get('catalogRevision');
    var stateDone = false, revisionDone = false;
    function advance() {
      if (!stateDone || !revisionDone) return;
      var record = revisionRequest.result, value = record && record.value;
      if (!stateRequest.result || !value || typeof value.instance !== 'string' ||
          !/^[0-9a-f]{32}$/.test(value.instance) ||
          typeof value.sequence !== 'number' || !isFinite(value.sequence) ||
          Math.floor(value.sequence) !== value.sequence || value.sequence < 0 ||
          value.sequence >= 9007199254740991) {
        if (record) store.put({ key: 'catalogRevision', value: null });
        return;
      }
      store.put({ key: 'catalogRevision', value: { instance: value.instance, sequence: value.sequence + 1 } });
    }
    stateRequest.onsuccess = function () { stateDone = true; advance(); };
    revisionRequest.onsuccess = function () { revisionDone = true; advance(); };
  }

  function schema(db, transaction, control) {
    var meta, entries, owner;
    if (control) {
      if (db.objectStoreNames.length) throw error('CONTROL_SCHEMA_UNSUPPORTED');
      owner = db.createObjectStore('labControl', { keyPath: 'key' });
      owner.put({ key: 'owner', value: OWNER });
      owner.put({ key: 'state', value: null });
      var instance = revisionInstance();
      if (instance) owner.put({ key: 'catalogRevision', value: { instance: instance, sequence: 0 } });
      return;
    }
    if (db.objectStoreNames.length) throw error('CATALOG_SCHEMA_UNSUPPORTED');
    owner = db.createObjectStore('labOwner', { keyPath: 'key' });
    owner.put({ key: 'owner', value: OWNER });
    meta = db.createObjectStore('catalogMeta', { keyPath: 'key' });
    meta.createIndex('byGroupOrder', ['catalogId', 'type', 'firstSequence'], { unique: true });
    meta.createIndex('byCatalog', 'catalogId', { unique: false });
    entries = db.createObjectStore('catalogEntries', { keyPath: ['catalogId', 'sequence'] });
    entries.createIndex('byType', ['catalogId', 'type', 'sequence'], { unique: false });
    entries.createIndex('byGroup', ['catalogId', 'type', 'groupId', 'sequence'], { unique: false });
    entries.createIndex('byIdentity', ['catalogId', 'stableId'], { unique: true });
    db.createObjectStore('appState', { keyPath: 'key' })
      .put({ key: 'bootstrap', attempted: false });
  }

  function checkSchema(db, control) {
    var tx, store, expected, i;
    if (control) {
      if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains('labControl')) {
        throw error('CONTROL_SCHEMA_UNSUPPORTED');
      }
      tx = db.transaction(['labControl'], 'readonly');
      if (JSON.stringify(tx.objectStore('labControl').keyPath) !== '"key"' ||
          tx.objectStore('labControl').indexNames.length !== 0) {
        throw error('CONTROL_SCHEMA_UNSUPPORTED');
      }
      return;
    }
    if (db.objectStoreNames.length !== 4 ||
        !db.objectStoreNames.contains('labOwner') ||
        !db.objectStoreNames.contains('catalogMeta') ||
        !db.objectStoreNames.contains('catalogEntries') ||
        !db.objectStoreNames.contains('appState')) throw error('CATALOG_SCHEMA_UNSUPPORTED');
    tx = db.transaction(['catalogMeta', 'catalogEntries', 'appState', 'labOwner'], 'readonly');
    expected = [
      ['catalogMeta', 'key', [['byGroupOrder', ['catalogId', 'type', 'firstSequence'], true],
        ['byCatalog', 'catalogId', false]]],
      ['catalogEntries', ['catalogId', 'sequence'], [['byType', ['catalogId', 'type', 'sequence'], false],
        ['byGroup', ['catalogId', 'type', 'groupId', 'sequence'], false],
        ['byIdentity', ['catalogId', 'stableId'], true]]],
      ['appState', 'key', []],
      ['labOwner', 'key', []]
    ];
    for (i = 0; i < expected.length; i += 1) {
      store = tx.objectStore(expected[i][0]);
      if (JSON.stringify(store.keyPath) !== JSON.stringify(expected[i][1])) {
        throw error('CATALOG_SCHEMA_UNSUPPORTED');
      }
      if (store.indexNames.length !== expected[i][2].length) {
        throw error('CATALOG_SCHEMA_UNSUPPORTED');
      }
      var indexAt;
      for (indexAt = 0; indexAt < expected[i][2].length; indexAt += 1) {
        var index = store.index(expected[i][2][indexAt][0]);
        if (JSON.stringify(index.keyPath) !== JSON.stringify(expected[i][2][indexAt][1]) ||
            index.unique !== expected[i][2][indexAt][2]) throw error('CATALOG_SCHEMA_UNSUPPORTED');
      }
    }
  }

  function open(name, control, callback) {
    if ((control && name !== CONTROL) ||
        (!control && !Core.allowedCatalogName(name === Core.DATABASES.A.mono ? 'A' : 'B', name))) {
      callback(error('DB_NAME_NOT_ALLOWED'));
      return;
    }
    if (!root.indexedDB || typeof root.indexedDB.open !== 'function') {
      callback(error('IDB_UNAVAILABLE'));
      return;
    }
    var request, finished = false, upgradeError = null, timer;
    function finish(err, db) {
      if (finished) { if (db) close(db); return; }
      finished = true;
      if (timer) root.clearTimeout(timer);
      if (err) callback(err);
      else {
        handles.push(db);
        db.onversionchange = function () { close(db); };
        callback(null, db);
      }
    }
    try {
      request = root.indexedDB.open(name, VERSION);
    } catch (openError) {
      callback(safe(openError, 'IDB_OPEN_FAILED'));
      return;
    }
    timer = root.setTimeout(function () {
      finish(error('IDB_OPEN_TIMEOUT'));
    }, 10000);
    request.onupgradeneeded = function (event) {
      try { schema(request.result, event.target.transaction, control); }
      catch (schemaError) {
        upgradeError = safe(schemaError, 'DB_SCHEMA_UNSUPPORTED');
        try { event.target.transaction.abort(); } catch (ignore) {}
      }
    };
    request.onblocked = function () { finish(error('IDB_OPEN_BLOCKED')); };
    request.onerror = function () { finish(upgradeError || safe(request.error, 'IDB_OPEN_FAILED')); };
    request.onsuccess = function () {
      var db = request.result, tx, ownerRequest, settled = false;
      if (finished) { close(db); return; }
      try {
        if (db.version !== VERSION) throw error('DB_VERSION_UNSUPPORTED');
        checkSchema(db, control);
        if (control) {
          tx = db.transaction(['labControl'], 'readonly');
          ownerRequest = tx.objectStore('labControl').get('owner');
        } else {
          tx = db.transaction(['labOwner'], 'readonly');
          ownerRequest = tx.objectStore('labOwner').get('owner');
        }
        ownerRequest.onsuccess = function () {
          if (!ownerRequest.result || ownerRequest.result.value !== OWNER) {
            settled = true;
            close(db);
            finish(error('DB_OWNERSHIP_MISMATCH'));
          }
        };
        ownerRequest.onerror = function () {
          settled = true;
          close(db);
          finish(safe(ownerRequest.error, 'DB_OWNER_READ_FAILED'));
        };
        tx.oncomplete = function () {
          if (settled || finished) return;
          finish(null, db);
        };
        tx.onabort = function () {
          if (settled || finished) return;
          finish(safe(tx.error, 'DB_OWNER_READ_FAILED'));
        };
      } catch (checkError) {
        close(db);
        finish(safe(checkError, 'DB_SCHEMA_UNSUPPORTED'));
      }
    };
  }

  function transaction(db, stores, mode, body, callback) {
    var tx, finished = false, timer, requestError = null, timedOut = false;
    function finish(err, result, outcome) {
      if (finished) return;
      finished = true;
      if (timer) root.clearTimeout(timer);
      var index = activeTransactions.indexOf(tx);
      if (index >= 0) activeTransactions.splice(index, 1);
      callback(err || null, result, outcome);
    }
    try {
      tx = db.transaction(stores, mode);
      activeTransactions.push(tx);
      timer = root.setTimeout(function () {
        timedOut = true;
        try { tx.abort(); }
        catch (ignore) { finish(error('IDB_COMMIT_UNCERTAIN'), null, 'uncertain'); }
      }, 10000);
      tx.oncomplete = function () { finish(null, null, 'complete'); };
      tx.onerror = function (event) {
        var targetError = event && event.target && event.target.error;
        if (targetError) requestError = safe(targetError, 'IDB_TRANSACTION_FAILED');
      };
      tx.onabort = function () {
        finish(timedOut ? error('IDB_TRANSACTION_TIMEOUT') :
          (requestError || safe(tx.error, 'IDB_TRANSACTION_ABORTED')), null, 'abort');
      };
      body(tx);
    } catch (transactionError) {
      if (tx) {
        requestError = safe(transactionError, 'IDB_TRANSACTION_FAILED');
        try { tx.abort(); }
        catch (ignoreAbort) { finish(error('IDB_COMMIT_UNCERTAIN'), null, 'uncertain'); }
      } else {
        finish(safe(transactionError, 'IDB_TRANSACTION_FAILED'), null, 'not-started');
      }
    }
  }

  function controlRead(callback) {
    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      var value = null;
      transaction(db, ['labControl'], 'readonly', function (tx) {
        var request = tx.objectStore('labControl').get('state');
        request.onsuccess = function () { value = request.result ? request.result.value : null; };
      }, function (txError) {
        close(db);
        callback(txError, txError ? null : value);
      });
    });
  }

  function controlWrite(state, callback) {
    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      transaction(db, ['labControl'], 'readwrite', function (tx) {
        var store = tx.objectStore('labControl');
        advanceRevision(store);
        store.put({ key: 'state', value: state || null });
      }, function (txError) {
        close(db);
        callback(txError);
      });
    });
  }

  function readMeasurements(callback) {
    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      var value = [];
      transaction(db, ['labControl'], 'readonly', function (tx) {
        var request = tx.objectStore('labControl').get('measurements');
        request.onsuccess = function () {
          value = request.result && Array.isArray(request.result.value) ? request.result.value : [];
        };
      }, function (txError) {
        close(db);
        callback(txError, txError ? null : value);
      });
    });
  }

  function saveMeasurements(samples, callback) {
    if (!Array.isArray(samples) || samples.length > 100) {
      callback(error('MEASUREMENT_INPUT_INVALID'));
      return;
    }
    var safe = [], i, sample;
    for (i = 0; i < samples.length; i += 1) {
      sample = samples[i];
      if (!sample || typeof sample.name !== 'string' || sample.name.length > 80 ||
          typeof sample.value !== 'number' || !isFinite(sample.value) || sample.value < 0) {
        callback(error('MEASUREMENT_INPUT_INVALID'));
        return;
      }
      safe.push({
        name: sample.name,
        value: Math.round(sample.value),
        outcome: sample.outcome === 'abort' || sample.outcome === 'error' ? sample.outcome : null
      });
    }

    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      transaction(db, ['labControl'], 'readwrite', function (tx) {
        tx.objectStore('labControl').put({ key: 'measurements', value: safe });
      }, function (txError) {
        close(db);
        callback(txError);
      });
    });
  }

  function readMetricData(callback) {
    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      var value = null;
      var legacy = null;
      transaction(db, ['labControl'], 'readonly', function (tx) {
        var store = tx.objectStore('labControl');
        var request = store.get('metrics-v2');
        var legacyRequest = store.get('measurements');
        request.onsuccess = function () {
          value = request.result ? request.result.value : null;
        };
        legacyRequest.onsuccess = function () {
          legacy = legacyRequest.result && Array.isArray(legacyRequest.result.value) ?
            legacyRequest.result.value : null;
        };
      }, function (txError) {
        close(db);
        callback(txError, txError ? null : value, txError ? null : legacy);
      });
    });
  }

  function writeMetricData(value, callback) {
    var serialized;
    try { serialized = JSON.stringify(value); }
    catch (serializationError) {
      callback(error('METRICS_SERIALIZATION_FAILED'));
      return;
    }
    if (typeof serialized !== 'string' || serialized.length > 2000000) {
      callback(error('METRICS_STORAGE_LIMIT'));
      return;
    }
    open(CONTROL, true, function (openError, db) {
      if (openError) { callback(openError); return; }
      transaction(db, ['labControl'], 'readwrite', function (tx) {
        tx.objectStore('labControl').put({ key: 'metrics-v2', value: value });
      }, function (txError) {
        close(db);
        callback(txError);
      });
    });
  }

  function groupRows(records) {
    var groups = {}, result = [], i, record, key, item;
    for (i = 0; i < records.length; i += 1) {
      record = records[i];
      key = record.type + '|' + record.groupId;
      item = groups[key];
      if (!item) {
        item = groups[key] = {
          key: ['group', record.catalogId, record.type, record.groupId],
          kind: 'group', catalogId: record.catalogId, type: record.type,
          groupId: record.groupId, name: record.group, count: 0,
          firstSequence: record.sequence
        };
        result.push(item);
      }
      item.count += 1;
    }
    return result;
  }

  function metadata(records) {
    var counts = { live: 0, movies: 0, series: 0 };
    var groupCounts = { live: 0, movies: 0, series: 0 };
    var groups = groupRows(records);
    var i;
    for (i = 0; i < records.length; i += 1) counts[records[i].type] += 1;
    for (i = 0; i < groups.length; i += 1) groupCounts[groups[i].type] += 1;
    return {
      key: ['catalog', records[0].catalogId],
      kind: 'catalog',
      catalogId: records[0].catalogId,
      formatVersion: Core.LIMITS.formatVersion,
      status: 'complete',
      expectedCount: records.length,
      committedCount: records.length,
      counts: counts,
      groupCounts: groupCounts,
      revision: 1
    };
  }

  function write(dbName, source, batchSize, onProgress, fault, operationId, callback, onBatch) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName) ||
        !source || !Core.isSize(source.rows) || typeof source.id !== 'string' ||
        typeof source.cycle !== 'number' || batchSize < 1 || batchSize > 250) {
      callback(error('WRITE_INPUT_INVALID'));
      return;
    }
    controlRead(function (controlError, controlState) {
      if (controlError) { callback(controlError); return; }
      if (controlState && (controlState.pending || controlState.locked)) {
        callback(error('LAB_STATE_LOCKED'));
        return;
      }
      var pending = { id: source.id, db: dbName, count: source.rows,
        cycle: source.cycle, variant: source.variant, mode: source.mode, bootId: source.bootId,
        owner: OWNER, certainty: 'writing', committedRows: 0 };
      controlWrite({ pending: pending, state: controlState }, function (pendingError) {
        if (pendingError) { callback(pendingError); return; }
        open(dbName, false, function (openError, db) {
          if (openError) { callback(openError); return; }
          var offset = 0, groupType = 0, groupNumber = 1, metadataBatch = [], metadataWritten = 0;
          var metadataTotal = 1 + Core.groupCount(source.rows, 'live') +
            Core.groupCount(source.rows, 'movies') + Core.groupCount(source.rows, 'series');
          var types = ['live', 'movies', 'series'];
          var counts = {
            live: Math.floor((source.rows + 2) / 3),
            movies: Math.floor((source.rows + 1) / 3),
            series: Math.floor(source.rows / 3)
          };
          function finishWrite(writeError) {
            close(db);
            callback(writeError || null);
          }
          function checkCancelled() {
            if (!cancelled[operationId]) return false;
            finishWrite(error('LAB_CANCELLED'));
            return true;
          }
          function writeTransaction(stores, kind, body, done) {
            var clock = onBatch && root.performance && typeof root.performance.now === 'function' ?
              root.performance : null;
            var requested = clock && clock.now(), first = null;
            transaction(db, stores, 'readwrite', function (tx) {
              body(tx, function (request) {
                if (!onBatch) return;
                request.onsuccess = function () {
                  if (first === null && clock) first = clock.now();
                };
              });
            }, function (txError, ignored, outcome) {
              if (onBatch) {
                var finished = clock && clock.now();
                try {
                  onBatch({ kind: kind, requested: requested, first: first,
                    finished: finished, outcome: outcome,
                    cancelled: !!cancelled[operationId] });
                } catch (ignore) {}
              }
              done(txError);
            });
          }
          function writeMetadata() {
            if (checkCancelled()) return;
            while (groupType < types.length && metadataBatch.length < batchSize) {
              if (groupNumber <= Core.groupCount(source.rows, types[groupType])) {
                metadataBatch.push(Core.groupRecord(source.id, source.cycle, source.rows,
                  types[groupType], groupNumber));
                groupNumber += 1;
              } else {
                groupType += 1;
                groupNumber = 1;
              }
            }
            if (!metadataBatch.length) {
              writeTransaction(['appState'], 'candidate-complete', function (tx, mark) {
                mark(tx.objectStore('appState').put({
                  key: 'candidate:' + source.id, id: source.id, db: dbName,
                  cycle: source.cycle,
                  owner: OWNER, expectedCount: source.rows, committedCount: source.rows,
                  status: 'complete'
                }));
              }, function (metaError) {
                if (!metaError && onProgress) onProgress(source.rows + metadataTotal,
                  source.rows + metadataTotal);
                finishWrite(metaError);
              });
              return;
            }
            var current = metadataBatch;
            metadataBatch = [];
            writeTransaction(['catalogMeta'], 'metadata', function (tx, mark) {
              var store = tx.objectStore('catalogMeta'), i;
              for (i = 0; i < current.length; i += 1) {
                var request = store.put(current[i]);
                if (i === 0) mark(request);
              }
            }, function (metaError) {
              if (metaError) { finishWrite(metaError); return; }
              metadataWritten += current.length;
              if (onProgress) onProgress(source.rows + metadataWritten, source.rows + metadataTotal);
              root.setTimeout(writeMetadata, 0);
            });
          }
          function writeCatalogMeta() {
            var groupCounts = {
              live: Core.groupCount(source.rows, 'live'),
              movies: Core.groupCount(source.rows, 'movies'),
              series: Core.groupCount(source.rows, 'series')
            };
            writeTransaction(['catalogMeta'], 'catalog-metadata', function (tx, mark) {
              mark(tx.objectStore('catalogMeta').put({
                key: ['catalog', source.id], kind: 'catalog', catalogId: source.id,
                formatVersion: Core.LIMITS.formatVersion, status: 'complete',
                expectedCount: source.rows, committedCount: source.rows,
                counts: counts, groupCounts: groupCounts, revision: 1
              }));
            }, function (metaError) {
              if (metaError) { finishWrite(metaError); return; }
              writeMetadata();
            });
          }
          function batch() {
            if (checkCancelled()) return;
            if (offset >= source.rows) { writeCatalogMeta(); return; }
            var start = offset, end = Math.min(source.rows, offset + batchSize);
            writeTransaction(['catalogEntries', 'appState'], 'entries', function (tx, mark) {
              var entries = tx.objectStore('catalogEntries'), appState = tx.objectStore('appState');
              var i;
              for (i = start; i < end; i += 1) {
                var request = entries.put(Core.catalogRecord(i, source.id, source.cycle));
                if (i === start) mark(request);
              }
              appState.put({
                key: 'candidate:' + source.id, id: source.id, db: dbName,
                cycle: source.cycle,
                owner: OWNER, expectedCount: source.rows, committedCount: end,
                status: 'writing'
              });
            }, function (batchError) {
              if (batchError) { finishWrite(batchError); return; }
              offset = end;
              if (onProgress) onProgress(offset, source.rows + metadataTotal);
              if (fault && offset >= Math.min(source.rows, 1300)) {
                finishWrite(error(fault === 'quota' ? 'SIMULATED_QUOTA' : 'SIMULATED_WRITE'));
                return;
              }
              root.setTimeout(batch, 0);
            });
          }
          batch();
        });
      });
    });
  }

  function compareKey(a, b) {
    var i;
    if (Array.isArray(a) && Array.isArray(b)) {
      for (i = 0; i < Math.min(a.length, b.length); i += 1) {
        var part = compareKey(a[i], b[i]);
        if (part) return part;
      }
      return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
    }
    return a === b ? 0 : a < b ? -1 : 1;
  }

  function scanPages(db, storeName, indexName, lower, upper, operationId, visit, callback, progress) {
    var lastKey = null, pageSize = 500, stopped = false, fault = null, processed = 0;
    function page() {
      if (cancelled[operationId]) { callback(error('LAB_CANCELLED')); return; }
      fault = null;
      var seen = 0, more = false;
      transaction(db, [storeName], 'readonly', function (tx) {
        var source = tx.objectStore(storeName);
        if (indexName) source = source.index(indexName);
        var range = lastKey === null ? root.IDBKeyRange.bound(lower, upper) :
          root.IDBKeyRange.lowerBound(lastKey, true);
        var request = source.openCursor(range);
        request.onsuccess = function () {
          var cursor = request.result;
          if (!cursor || compareKey(cursor.key, upper) > 0) return;
          if (seen >= pageSize) { more = true; return; }
          seen += 1;
          lastKey = cursor.key;
          try {
            if (visit(cursor.value, cursor.key) === false) {
              fault = error('CATALOG_CONTENT_INVALID');
              tx.abort();
              return;
            }
            processed += 1;
            if (progress) progress(processed);
          } catch (visitError) {
            fault = visitError;
            try { tx.abort(); } catch (ignoreVisit) {}
            return;
          }
          if (cancelled[operationId]) return;
          if (seen < pageSize) cursor.continue();
          else more = true;
        };
        request.onerror = function () { try { tx.abort(); } catch (ignoreCursor) {} };
      }, function (txError) {
        if (fault) { callback(fault); return; }
        if (txError) { callback(txError); return; }
        if (more && !stopped) root.setTimeout(page, 0);
        else callback(null);
      });
    }
    page();
  }

  function catalogMetaValue(source) {
    var counts = {
      live: Math.floor((source.rows + 2) / 3),
      movies: Math.floor((source.rows + 1) / 3),
      series: Math.floor(source.rows / 3)
    };
    return {
      key: ['catalog', source.id], kind: 'catalog', catalogId: source.id,
      formatVersion: Core.LIMITS.formatVersion, status: 'complete',
      expectedCount: source.rows, committedCount: source.rows, counts: counts,
      groupCounts: {
        live: Core.groupCount(source.rows, 'live'),
        movies: Core.groupCount(source.rows, 'movies'),
        series: Core.groupCount(source.rows, 'series')
      }, revision: 1
    };
  }

  function verify(dbName, id, rows, cycle, operationId, progress, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName)) {
      callback(error('DB_NAME_NOT_ALLOWED'));
      return;
    }
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var count = 0, progressCount = 0;
      var source = { id: id, rows: rows, cycle: cycle };
      function reportProgress() {
        progressCount += 1;
        if (progress) progress(progressCount);
      }
      function finish(err) { close(db); callback(err || null); }
      function checkEntries(done) {
        scanPages(db, 'catalogEntries', null, [id, 0], [id, rows - 1], operationId,
          function (value, key) {
            var expected = Core.catalogRecord(count, id, cycle);
            if (compareKey(key, [id, count]) !== 0 ||
                JSON.stringify(value) !== JSON.stringify(expected)) return false;
            count += 1;
            return true;
          }, function (scanError) {
            if (scanError) { done(scanError); return; }
            if (count !== rows) { done(error('CATALOG_ENTRY_COUNT_INVALID')); return; }
            done(null);
          }, reportProgress);
      }
      function checkMeta(done) {
        var metaCount = 0, groupRowsSeen = 0;
        scanPages(db, 'catalogMeta', null, [], ['\uffff'], operationId,
          function (value) {
            if (value.catalogId !== id) return true;
            var expected;
            if (value.kind === 'catalog') {
              expected = catalogMetaValue(source);
            } else if (value.kind === 'group' && typeof value.name === 'string') {
              var groupNumber = Number(value.name.slice(value.name.lastIndexOf(' ') + 1));
              if (!isFinite(groupNumber) || Math.floor(groupNumber) !== groupNumber ||
                  groupNumber < 1 || groupNumber > Core.groupCount(rows, value.type)) return false;
              expected = Core.groupRecord(id, cycle, rows, value.type, groupNumber);
              groupRowsSeen += 1;
            } else {
              return false;
            }
            metaCount += 1;
            return JSON.stringify(value) === JSON.stringify(expected);
          }, function (metaError) {
            var expectedCount = 1 + Core.groupCount(rows, 'live') +
              Core.groupCount(rows, 'movies') + Core.groupCount(rows, 'series');
            done(metaError || (metaCount === expectedCount &&
              groupRowsSeen === expectedCount - 1 ? null : error('CATALOG_METADATA_INVALID')));
          }, reportProgress);
      }
      function checkTypeIndex(done) {
        var seen = 0;
        scanPages(db, 'catalogEntries', 'byType',
          [id, 'live', 0], [id, 'series', rows - 1], operationId,
          function (value, key) {
            var expected = Core.catalogRecord(value.sequence, id, cycle);
            if (!expected ||
                JSON.stringify(key) !== JSON.stringify([id, expected.type, value.sequence]) ||
                JSON.stringify(value) !== JSON.stringify(expected)) return false;
            seen += 1;
            return true;
          }, function (indexError) {
            done(indexError || (seen === rows ? null : error('CATALOG_TYPE_INDEX_INVALID')));
          }, reportProgress);
      }
      function checkIdentityIndex(done) {
        var seen = 0;
        scanPages(db, 'catalogEntries', 'byIdentity',
          [id, ''], [id, '\uffff'], operationId, function (value, key) {
            if (value.sequence < 0 || value.sequence >= rows ||
                Math.floor(value.sequence) !== value.sequence) return false;
            var expected = Core.catalogRecord(value.sequence, id, cycle);
            if (!expected ||
                JSON.stringify(key) !== JSON.stringify([id, expected.stableId]) ||
                value.stableId !== expected.stableId) return false;
            seen += 1;
            return true;
          }, function (indexError) {
            done(indexError || (seen === rows ? null : error('CATALOG_IDENTITY_INDEX_INVALID')));
          }, reportProgress);
      }
      function checkGroupIndex(done) {
        var seen = 0;
        scanPages(db, 'catalogEntries', 'byGroup',
          [id, 'live', '', 0], [id, 'series', '\uffff', rows - 1],
          operationId, function (value, key) {
            var expected = Core.catalogRecord(value.sequence, id, cycle);
            if (value.sequence < 0 || value.sequence >= rows ||
                JSON.stringify(key) !== JSON.stringify([id, expected.type, expected.groupId, value.sequence]) ||
                JSON.stringify(value) !== JSON.stringify(expected)) return false;
            seen += 1;
            return true;
          }, function (indexError) {
            done(indexError || (seen === rows ? null : error('CATALOG_GROUP_INDEX_INVALID')));
          }, reportProgress);
      }
      function checkGroupOrder(done) {
        var seen = 0, typeAt = 0, groupNumber = 1;
        var types = ['live', 'movies', 'series'];
        scanPages(db, 'catalogMeta', 'byGroupOrder',
          [id, 'live', 0], [id, 'series', rows], operationId,
          function (value, key) {
            while (typeAt < types.length &&
                groupNumber > Core.groupCount(rows, types[typeAt])) {
              typeAt += 1;
              groupNumber = 1;
            }
            if (typeAt >= types.length) return false;
            var expected = Core.groupRecord(id, cycle, rows, types[typeAt], groupNumber);
            groupNumber += 1;
            seen += 1;
            return JSON.stringify(value) === JSON.stringify(expected) &&
              JSON.stringify(key) === JSON.stringify([id, expected.type, expected.firstSequence]);
          }, function (indexError) {
            var expectedCount = Core.groupCount(rows, 'live') +
              Core.groupCount(rows, 'movies') + Core.groupCount(rows, 'series');
            done(indexError || (seen === expectedCount ? null : error('CATALOG_GROUP_ORDER_INVALID')));
          }, reportProgress);
      }
      checkEntries(function (entriesError) {
        if (entriesError) { finish(entriesError); return; }
        checkMeta(function (metaError) {
          if (metaError) { finish(metaError); return; }
          checkTypeIndex(function (typeError) {
            if (typeError) { finish(typeError); return; }
            checkIdentityIndex(function (identityError) {
              if (identityError) { finish(identityError); return; }
              checkGroupIndex(function (groupError) {
                if (groupError) { finish(groupError); return; }
                checkGroupOrder(finish);
              });
            });
          });
        });
      });
    });
  }

  function verifyCandidate(target, operationId, progress, callback) {
    if (!target || !target.target || !target.marker) {
      callback(error('RECOVERY_EVIDENCE_INVALID'));
      return;
    }
    readCandidate(target.target.db, target.target.id, function (readError, persisted) {
      if (readError) { callback(readError); return; }
      if (!persisted || persisted.owner !== target.marker.owner ||
          persisted.id !== target.marker.id || persisted.db !== target.marker.db ||
          persisted.cycle !== target.marker.cycle ||
          persisted.expectedCount !== target.marker.expectedCount ||
          persisted.committedCount !== target.marker.committedCount ||
          persisted.status !== target.marker.status) {
        callback(error('RECOVERY_MARKER_CHANGED'));
        return;
      }
      verifyCandidateContents(target, operationId, progress, callback);
    });
  }

  function verifyCandidateContents(target, operationId, progress, callback) {
    if (!target || !target.valid || !target.marker || !target.target ||
        target.marker.owner !== OWNER || target.marker.id !== target.target.id ||
        target.marker.db !== target.target.db) {
      callback(error('RECOVERY_EVIDENCE_INVALID'));
      return;
    }
    var marker = target.marker, id = marker.id, dbName = marker.db;
    var rows = marker.expectedCount, cycle = marker.cycle;
    if (!Core.isSize(rows) || marker.committedCount < 0 ||
        marker.committedCount > rows || typeof cycle !== 'number') {
      callback(error('RECOVERY_EVIDENCE_INVALID'));
      return;
    }
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var entriesSeen = 0, metadataSeen = 0;
      var progressCount = 0;
      function reportProgress() {
        progressCount += 1;
        if (progress) progress(progressCount);
      }
      var expectedMetaMax = 1 + Core.groupCount(rows, 'live') +
        Core.groupCount(rows, 'movies') + Core.groupCount(rows, 'series');
      function finish(err) { close(db); callback(err || null); }
      function checkMetadata() {
        scanPages(db, 'catalogMeta', null, [], ['\uffff'], operationId, function (value) {
          if (value.catalogId !== id) return true;
          var expected;
          if (value.kind === 'catalog') {
            expected = catalogMetaValue({ id: id, rows: rows, cycle: cycle });
          } else if (value.kind === 'group' && typeof value.name === 'string') {
            var groupNumber = Number(value.name.slice(value.name.lastIndexOf(' ') + 1));
            if (!isFinite(groupNumber) || Math.floor(groupNumber) !== groupNumber ||
                groupNumber < 1 || groupNumber > Core.groupCount(rows, value.type)) return false;
            expected = Core.groupRecord(id, cycle, rows, value.type, groupNumber);
          } else {
            return false;
          }
          metadataSeen += 1;
          return metadataSeen <= expectedMetaMax &&
            JSON.stringify(value) === JSON.stringify(expected);
        }, function (metaError) {
          if (!metaError && marker.status === 'complete' &&
              metadataSeen !== expectedMetaMax) metaError = error('RECOVERY_METADATA_INCOMPLETE');
          finish(metaError);
        }, reportProgress);
      }
      function checkEntries() {
        scanPages(db, 'catalogEntries', null, [id, 0],
        [id, marker.committedCount - 1], operationId, function (value, key) {
          var expected = Core.catalogRecord(entriesSeen, id, cycle);
          if (entriesSeen >= marker.committedCount ||
              JSON.stringify(key) !== JSON.stringify([id, entriesSeen]) ||
              JSON.stringify(value) !== JSON.stringify(expected)) return false;
          entriesSeen += 1;
          return true;
        }, function (entryError) {
          if (entryError || entriesSeen !== marker.committedCount) {
            finish(entryError || error('RECOVERY_ENTRY_EVIDENCE_INVALID'));
            return;
          }
          checkMetadata();
        }, reportProgress);
      }
      if (marker.committedCount === 0) checkMetadata();
      else checkEntries();
    });
  }

  function deletePages(db, storeName, indexName, lower, upper, operationId, callback, progress, filter) {
    var lastKey = null, pageSize = 500, deleted = 0;
    function page() {
      if (cancelled[operationId]) { callback(error('LAB_CANCELLED')); return; }
      var seen = 0, more = false;
      transaction(db, [storeName], 'readwrite', function (tx) {
        var source = tx.objectStore(storeName);
        if (indexName) source = source.index(indexName);
        var range = lastKey === null ? root.IDBKeyRange.bound(lower, upper) :
          root.IDBKeyRange.lowerBound(lastKey, true);
        var request = source.openCursor(range);
        request.onsuccess = function () {
          var cursor = request.result;
          if (!cursor || compareKey(cursor.key, upper) > 0) return;
          if (seen >= pageSize) { more = true; return; }
          seen += 1;
          lastKey = cursor.key;
          if (!filter || filter(cursor.value)) {
            deleted += 1;
            cursor.delete();
          }
          cursor.continue();
        };
        request.onerror = function () { try { tx.abort(); } catch (ignore) {} };
      }, function (txError) {
        if (txError) { callback(txError); return; }
        if (progress) progress(deleted);
        if (more) root.setTimeout(page, 0);
        else callback(null);
      });
    }
    page();
  }

  function remove(dbName, id, active, operationId, progress, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName) ||
        !id || (active && id === active.id) ||
        (active && dbName === active.db && dbName !== Core.DATABASES.A.mono)) {
      callback(error('DELETE_TARGET_INVALID'));
      return;
    }
    storage.inspect(operationId, function (count) {
      if (progress) progress(count, 0);
    }, function (inspectError, inventory) {
      if (inspectError) { callback(inspectError); return; }
      var state = inventory && inventory.state;
      var activeMatches = state && state.active && active &&
        state.active.db === active.db && state.active.id === active.id;
      var recoveryTarget = state && state.recoveryCandidate;
      var targetMatches = state && state.inactive &&
        state.inactive.db === dbName && state.inactive.id === id;
      var recoveryMatches = recoveryTarget &&
        recoveryTarget.db === dbName && recoveryTarget.id === id;
      var retiredMatches = state && state.retired && !state.active && !active;
      var restartMatches = state && state.restartProof && state.restartProof.confirmed === true &&
        (activeMatches ? state.restartProof.activeId === active.id :
          (retiredMatches && state.restartProof.inactiveId === id));
      var summary = null, i, expectedEntries = recoveryMatches ? recoveryTarget.committedRows : state && state.rows;
      var expectedMeta = 1 + (state ? Core.groupCount(state.rows, 'live') +
        Core.groupCount(state.rows, 'movies') + Core.groupCount(state.rows, 'series') : 0);
      for (i = 0; inventory && i < inventory.catalogs.length; i += 1) {
        if (inventory.catalogs[i].id === id && inventory.catalogs[i].databases.length === 1 &&
            inventory.catalogs[i].databases[0] === dbName) summary = inventory.catalogs[i];
      }
      if (!state || !state.locked || (!targetMatches && !recoveryMatches) ||
          !state.cleanupPending || state.cleanupPending.db !== dbName ||
          state.cleanupPending.id !== id ||
          !!state.cleanupPending.recoveryCandidate !== !!recoveryMatches ||
          (!activeMatches && !retiredMatches) || !restartMatches ||
          (activeMatches && state.active.id === id) || !summary ||
          summary.entries !== expectedEntries ||
          (!recoveryMatches && summary.metadata !== expectedMeta) ||
          (recoveryMatches && summary.metadata !== recoveryTarget.metadataRows)) {
        callback(error('DELETE_STATE_NOT_INACTIVE'));
        return;
      }
      if (recoveryMatches) {
        var candidateEvidence = {
          valid: true,
          target: { id: id, db: dbName, cycle: recoveryTarget.cycle,
            count: recoveryTarget.rows, mode: state.mode, bootId: recoveryTarget.originBoot },
          marker: { owner: recoveryTarget.owner, id: id, db: dbName,
            cycle: recoveryTarget.cycle, expectedCount: recoveryTarget.expectedCount,
            committedCount: recoveryTarget.committedRows, status: recoveryTarget.status }
        };
        verifyCandidate(candidateEvidence, operationId, null, function (proofError) {
          if (proofError) { callback(proofError); return; }
          deleteTarget();
        });
      } else deleteTarget();

      function deleteTarget() {
        open(dbName, false, function (openError, db) {
          if (openError) { callback(openError); return; }
          deletePages(db, 'catalogEntries', null, [id, 0],
            [id, 9007199254740991], operationId, function (entryError) {
              if (entryError) { close(db); callback(entryError); return; }
              deletePages(db, 'catalogMeta', null, [], ['\uffff'],
                operationId, function (metaError) {
                  if (metaError) { close(db); callback(metaError); return; }
                  transaction(db, ['appState'], 'readwrite', function (tx) {
                    tx.objectStore('appState').delete('candidate:' + id);
                  }, function (markerError) {
                    close(db);
                    if (markerError) { callback(markerError); return; }
                    verifyRemoved(dbName, id, active, callback);
                  });
                }, function (deleted) {
                  if (progress) progress((summary.entries || 0) + deleted,
                    (summary.entries || 0) + (summary.metadata || 0));
                }, function (value) { return value.catalogId === id; });
            });
        });
      }
    });
  }

  function verifyRemoved(dbName, id, active, callback) {
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var metadataRows = -1, entryRows = 0;
      transaction(db, ['catalogMeta', 'catalogEntries'], 'readonly', function (tx) {
        var metaCount = tx.objectStore('catalogMeta').index('byCatalog').count(id);
        var typeIndex = tx.objectStore('catalogEntries').index('byType');
        var types = ['live', 'movies', 'series'], i;
        metaCount.onsuccess = function (event) {
          metadataRows = event.target.result;
        };
        for (i = 0; i < types.length; i += 1) {
          typeIndex.count(root.IDBKeyRange.bound([id, types[i], 0], [id, types[i], 9007199254740991]))
            .onsuccess = function (event) {
              entryRows += event.target.result;
            };
        }
      }, function (verifyError) {
        if (verifyError) {
          close(db);
          callback(verifyError);
          return;
        }
        if (metadataRows !== 0 || entryRows !== 0) {
          close(db);
          callback(error('DELETE_VERIFY_FAILED'));
          return;
        }
        if (active && active.db === dbName) {
          transaction(db, ['catalogMeta'], 'readonly', function (tx) {
            var activeRequest = tx.objectStore('catalogMeta').get(['catalog', active.id]);
            activeRequest.onsuccess = function () {
              if (!activeRequest.result || activeRequest.result.status !== 'complete') {
                try { tx.abort(); } catch (ignore) {}
              }
            };
          }, function (activeError) {
            close(db);
            callback(activeError ? error('ACTIVE_RETAIN_CHECK_FAILED') : null);
          });
        } else {
          close(db);
          callback(null);
        }
      });
    });
  }

  function catalogPresence(dbName, id, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName)) {
      callback(error('DB_NAME_NOT_ALLOWED'));
      return;
    }
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var metadataRows = -1, entryRows = 0, pendingCounts = 3;
      transaction(db, ['catalogMeta', 'catalogEntries'], 'readonly', function (tx) {
        var metadataRequest = tx.objectStore('catalogMeta').index('byCatalog').count(id);
        var typeIndex = tx.objectStore('catalogEntries').index('byType');
        var types = ['live', 'movies', 'series'], i;
        metadataRequest.onsuccess = function (event) { metadataRows = event.target.result; };
        for (i = 0; i < types.length; i += 1) {
          typeIndex.count(root.IDBKeyRange.bound([id, types[i], 0],
            [id, types[i], 9007199254740991])).onsuccess = function (event) {
            entryRows += event.target.result;
            pendingCounts -= 1;
          };
        }
      }, function (txError) {
        close(db);
        if (txError) { callback(txError); return; }
        if (metadataRows < 0 || pendingCounts !== 0) {
          callback(error('CATALOG_PRESENCE_INVALID'));
          return;
        }
        callback(null, { empty: metadataRows === 0 && entryRows === 0,
          entries: entryRows, metadata: metadataRows });
      });
    });
  }


  function scanCatalogDatabase(dbName, operationId, progress, callback) {
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var catalogs = Object.create(null), bytes = 0, entries = 0, metadataRows = 0, invalid = false;
      function ensure(id) {
        if (!catalogs[id] && Object.keys(catalogs).length >= 4) {
          invalid = true;
          return null;
        }
        if (!catalogs[id]) catalogs[id] = { id: id, entries: 0, metadata: 0 };
        return catalogs[id];
      }
      function scanEntries() {
        scanPages(db, 'catalogEntries', null, ['', 0], ['\uffff', 9007199254740991],
          operationId, function (value) {
            var summary = typeof value.catalogId === 'string' ? ensure(value.catalogId) : null;
            if (!summary) { invalid = true; return false; }
            summary.entries += 1;
            try {
              bytes += Core.serializedBytes(value) +
                Core.serializedBytes([value.catalogId, value.type, value.sequence]) +
                Core.serializedBytes([value.catalogId, value.type, value.groupId, value.sequence]) +
                Core.serializedBytes([value.catalogId, value.stableId]);
            } catch (ignore) { invalid = true; }
            entries += 1;
            if (progress) progress(entries + metadataRows);
            return true;
          }, function (entryError) {
            if (entryError) { close(db); callback(entryError); return; }
            scanMetadata();
          });
      }
      function scanMetadata() {
        scanPages(db, 'catalogMeta', null, [], ['\uffff'], operationId, function (value) {
          metadataRows += 1;
          var summary = typeof value.catalogId === 'string' ? ensure(value.catalogId) : null;
          if (!summary) { invalid = true; return false; }
          summary.metadata += 1;
          try {
            bytes += Core.serializedBytes(value) + Core.serializedBytes([value.catalogId]);
            if (value.kind === 'group') {
              bytes += Core.serializedBytes([value.catalogId, value.type, value.firstSequence]);
            }
          } catch (ignore) { invalid = true; }
          if (progress) progress(entries + metadataRows);
          return true;
        }, function (metaError) {
          close(db);
          if (metaError) { callback(metaError); return; }
          if (invalid) { callback(error('INVENTORY_RECORD_INVALID')); return; }
          callback(null, { catalogs: Object.keys(catalogs).map(function (id) {
            var summary = catalogs[id];
            summary.databases = [dbName];
            return summary;
          }), bytes: bytes, entries: entries, metadataRows: metadataRows });
        });
      }
      scanEntries();
    });
  }

  function scanAllCatalogDatabases(operationId, progress, callback) {
    var names = [Core.DATABASES.A.mono, Core.DATABASES.B.a, Core.DATABASES.B.b];
    var catalogs = Object.create(null), bytes = 0, entries = 0, metadataRows = 0, at = 0;
    function next(scanError, scan) {
      if (scanError) { callback(scanError); return; }
      if (scan) {
        bytes += scan.bytes;
        entries += scan.entries;
        var i;
        metadataRows += scan.metadataRows;
        for (i = 0; i < scan.catalogs.length; i += 1) {
          var summary = scan.catalogs[i], prior = catalogs[summary.id];
          if (!prior) prior = catalogs[summary.id] = {
            id: summary.id, entries: 0, metadata: 0, databases: []
          };
          prior.entries += summary.entries;
          prior.metadata += summary.metadata;
          prior.databases.push(summary.databases[0]);
        }
      }
      if (at >= names.length) {
        callback(null, { catalogs: Object.keys(catalogs).map(function (id) { return catalogs[id]; }),
          bytes: bytes, entries: entries, metadataRows: metadataRows });
        return;
      }
      var name = names[at];
      at += 1;
      scanCatalogDatabase(name, operationId, progress, next);
    }
    next(null, null);
  }

  function readCandidate(dbName, id, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName)) {
      callback(error('DB_NAME_NOT_ALLOWED'));
      return;
    }
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var value = null;
      transaction(db, ['appState'], 'readonly', function (tx) {
        var request = tx.objectStore('appState').get('candidate:' + id);
        request.onsuccess = function () { value = request.result || null; };
      }, function (readError) {
        close(db);
        callback(readError, readError ? null : value);
      });
    });
  }

  function clearEmptyCandidate(target, expectedState, operationId, callback) {
    if (!target || !Core.allowedCatalogName(target.mode, target.db) ||
        typeof target.id !== 'string' || target.owner !== OWNER) {
      callback(error('RECOVERY_EVIDENCE_INVALID'));
      return;
    }
    open(target.db, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var marker, entries = -1, metadata = -1;
      transaction(db, ['appState', 'catalogEntries', 'catalogMeta'], 'readonly', function (tx) {
        var markerRequest = tx.objectStore('appState').get('candidate:' + target.id);
        var entryRequest = tx.objectStore('catalogEntries').count(
          root.IDBKeyRange.bound([target.id], [target.id, []]));
        var metaRequest = tx.objectStore('catalogMeta').index('byCatalog').count(target.id);
        markerRequest.onsuccess = function () { marker = markerRequest.result; };
        entryRequest.onsuccess = function () { entries = entryRequest.result; };
        metaRequest.onsuccess = function () { metadata = metaRequest.result; };
      }, function (readError) {
        close(db);
        if (readError) { callback(readError); return; }
        if (cancelled[operationId]) { callback(error('LAB_CANCELLED')); return; }
        if (marker !== undefined || entries !== 0 || metadata !== 0) {
          callback(error('RECOVERY_EMPTY_CHANGED'));
          return;
        }
        open(CONTROL, true, function (controlError, controlDb) {
          if (controlError) { callback(controlError); return; }
          if (cancelled[operationId]) {
            close(controlDb);
            callback(error('LAB_CANCELLED'));
            return;
          }
          var mismatch = false;
          transaction(controlDb, ['labControl'], 'readwrite', function (tx) {
            var store = tx.objectStore('labControl');
            var request = store.get('state');
            request.onsuccess = function () {
              var current = request.result && request.result.value;
              if (!current || JSON.stringify(current.pending) !== JSON.stringify(target) ||
                  JSON.stringify(current.state || null) !== JSON.stringify(expectedState || null) ||
                  cancelled[operationId]) {
                mismatch = true;
                try { tx.abort(); } catch (ignore) {}
                return;
              }
              advanceRevision(store);
              store.put({ key: 'state', value: expectedState || null });
            };
          }, function (commitError) {
            close(controlDb);
            callback(mismatch ? error('RECOVERY_CONTROL_CHANGED') : commitError);
          });
        });
      });
    });
  }

  function measureSuite(dbName, id, rows, callback, options) {
    var timings = [], names = ['Öffnen', 'Erste Liste', 'Gruppe', 'Seite', 'Indexsuche', 'Nachbarsender'];
    var iteration = 0, records = [];
    var clock = options && options.timing && root.performance &&
      typeof root.performance.now === 'function' ? root.performance : null;
    var iterations = options && options.single ? 1 : 3;
    function time() { return clock ? clock.now() : null; }
    function finish(errorValue) {
      callback(errorValue || null, timings);
    }
    function record(name, started, requested, first) {
      var result = { name: name, ms: new Date().getTime() - started };
      if (options && options.timing) {
        var finished = time();
        result.requested = requested;
        result.first = first;
        result.finished = finished;
        result.ms = requested === null || finished === null ? null : finished - requested;
      }
      timings.push(result);
    }
    function openIteration() {
      if (options && options.isCurrent && !options.isCurrent()) { finish(error('LAB_CANCELLED')); return; }
      if (iteration >= iterations) { finish(null); return; }
      var started = new Date().getTime();
      var requested = time();
      open(dbName, false, function (openError, db) {
        if (openError) { finish(openError); return; }
        if (options && options.isCurrent && !options.isCurrent()) {
          close(db); finish(error('LAB_CANCELLED')); return;
        }
        record(names[0], started, requested, null);
        runQuery(db, 'first', function (queryError) {
          if (queryError) { close(db); finish(queryError); return; }
          runQuery(db, 'group', function (groupError) {
            if (groupError) { close(db); finish(groupError); return; }
            runQuery(db, 'page', function (pageError) {
              if (pageError) { close(db); finish(pageError); return; }
              runQuery(db, 'identity', function (identityError) {
                if (identityError) { close(db); finish(identityError); return; }
                runQuery(db, 'neighbor', function (neighborError) {
                  close(db);
                  if (neighborError) { finish(neighborError); return; }
                  iteration += 1;
                  openIteration();
                });
              });
            });
          });
        });
      });
    }
    function runQuery(db, kind, done) {
      if (options && options.isCurrent && !options.isCurrent()) {
        done(error('LAB_CANCELLED')); return;
      }
      var started = new Date().getTime();
      var requested = time(), first = null;
      var name = kind === 'first' ? names[1] : kind === 'group' ? names[2] :
        kind === 'page' ? names[3] : kind === 'identity' ? names[4] : names[5];
      transaction(db, ['catalogEntries'], 'readonly', function (tx) {
        var store = tx.objectStore('catalogEntries'), request, count = 0;
        if (kind === 'first') {
          request = store.index('byType').openCursor(
            root.IDBKeyRange.bound([id, 'live', 0], [id, 'live', rows]));
          request.onsuccess = function () {
            if (!request.result || count >= 9) return;
            records.push(request.result.value);
            count += 1;
            request.result.continue();
          };
        } else if (kind === 'group') {
          var group = records.length ? records[0].groupId : '';
          request = store.index('byGroup').count(
            root.IDBKeyRange.bound([id, 'live', group, 0], [id, 'live', group, rows]));
        } else if (kind === 'page') {
          request = store.index('byType').openCursor(
            root.IDBKeyRange.bound([id, 'live', 10], [id, 'live', rows]));
          request.onsuccess = function () {
            if (!request.result || count >= 9) return;
            count += 1;
            request.result.continue();
          };
        } else if (kind === 'identity') {
          request = store.index('byIdentity').get([id, records.length ? records[0].stableId : 'missing']);
        } else {
          request = store.index('byType').get([id, 'live', 3]);
        }
        if (options && options.timing) {
          var onSuccess = request.onsuccess;
          request.onsuccess = function (event) {
            if (first === null) first = time();
            if (onSuccess) onSuccess.call(this, event);
          };
        }
        request.onerror = function () { try { tx.abort(); } catch (ignore) {} };
      }, function (queryError) {
        if (!queryError) record(name, started, requested, first);
        done(queryError);
      });
    }
    if (options && options.activeOnly) {
      controlRead(function (controlError, control) {
        var state = control && control.state;
        if (controlError || !control || !control.pending || !state || !state.active ||
            state.active.db !== dbName || state.active.id !== id || state.rows !== rows ||
            control.pending.id === id) {
          finish(controlError || error('LAB_MEASUREMENT_UNAVAILABLE'));
          return;
        }
        openIteration();
      });
    } else openIteration();
  }

  var storage = {
    inspect: function (operationId, progress, callback) {
      if (typeof operationId === 'function') {
        callback = operationId;
        operationId = null;
        progress = null;
      }
      controlRead(function (errorValue, state) {
        if (errorValue) { callback(errorValue); return; }
        var controlValue = state;
        var pending = !!(controlValue && controlValue.pending);
        var pendingTarget = pending ? controlValue.pending : null;
        if (controlValue && Object.prototype.hasOwnProperty.call(controlValue, 'state')) {
          state = controlValue.state;
        }
        scanAllCatalogDatabases(operationId, progress, function (scanError, scan) {
          if (scanError) { callback(scanError); return; }
          function finish(candidate) {
            callback(null, {
            state: state || null,
            pending: pending,
            pendingCandidate: candidate || null,
            catalogs: scan.catalogs,
            catalogIds: scan.catalogs.map(function (catalog) { return catalog.id; }),
            logicalBytes: Math.max(state && state.logicalBytes || 0,
              scan.bytes + Core.LIMITS.controlReserveBytes),
            inactiveBytes: state && state.inactiveBytes || 0,
            entries: scan.entries,
            metadataRows: scan.metadataRows
            });
          }
          if (!pendingTarget || !pendingTarget.db || !pendingTarget.id) {
            finish(null);
            return;
          }
          readCandidate(pendingTarget.db, pendingTarget.id, function (candidateError, candidate) {
            if (candidateError) { callback(candidateError); return; }
            if (!candidate) {
              var empty = !scan.catalogs.some(function (catalog) { return catalog.id === pendingTarget.id; });
              finish({ valid: empty && pendingTarget.owner === OWNER, markerMissing: true,
                empty: empty, target: pendingTarget, marker: null });
              return;
            }
            if (candidate.owner !== OWNER || candidate.id !== pendingTarget.id ||
                candidate.db !== pendingTarget.db || candidate.expectedCount !== pendingTarget.count ||
                candidate.committedCount < 0 || candidate.committedCount > candidate.expectedCount) {
              finish({ valid: false, target: pendingTarget, marker: null });
              return;
            }
            finish({
              valid: true,
              target: pendingTarget,
              marker: candidate,
              committedCount: candidate.committedCount,
              status: candidate.status
            });
          });
        });
      });
    },
    write: write,
    verify: verify,
    verifyCandidate: verifyCandidate,
    clearEmptyCandidate: clearEmptyCandidate,
    catalogPresence: catalogPresence,
    measureSuite: measureSuite,
    readMeasurements: readMeasurements,
    saveMeasurements: saveMeasurements,
    readMetricData: readMetricData,
    writeMetricData: writeMetricData,
    publish: function (state, callback) {
      if (state) state.pending = null;
      controlWrite(state, callback);
    },
    remove: remove,
    cancel: function (id) {
      cancelled[id] = true;
      var i;
      for (i = activeTransactions.length - 1; i >= 0; i -= 1) {
        try { activeTransactions[i].abort(); } catch (ignore) {}
      }
    },
    releaseOperation: function (id) {
      delete cancelled[id];
    },
    closeAll: function () {
      while (handles.length) close(handles[handles.length - 1]);
    },
    owner: OWNER
  };
  return storage;
}));
