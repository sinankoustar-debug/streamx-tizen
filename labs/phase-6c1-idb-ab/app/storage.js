(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof global !== 'undefined' ? global : root, require('./core'));
  } else root.Phase6C1Storage = factory(root, root.Phase6C1Core);
}(this, function (root, Core) {
  'use strict';
  var OWNER = 'phase-6c1-idb-ab-owned-v1';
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

  function schema(db, transaction, control) {
    var meta, entries, owner;
    if (control) {
      if (db.objectStoreNames.length) throw error('CONTROL_SCHEMA_UNSUPPORTED');
      owner = db.createObjectStore('labControl', { keyPath: 'key' });
      owner.put({ key: 'owner', value: OWNER });
      owner.put({ key: 'state', value: null });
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
    var tx, finished = false, timer;
    function finish(err, result) {
      if (finished) return;
      finished = true;
      if (timer) root.clearTimeout(timer);
      var index = activeTransactions.indexOf(tx);
      if (index >= 0) activeTransactions.splice(index, 1);
      callback(err || null, result);
    }
    try {
      tx = db.transaction(stores, mode);
      activeTransactions.push(tx);
      timer = root.setTimeout(function () {
        try { tx.abort(); } catch (ignore) {}
        finish(error('IDB_TRANSACTION_TIMEOUT'));
      }, 10000);
      tx.oncomplete = function () { finish(null); };
      tx.onerror = function (event) {
        var targetError = event && event.target && event.target.error;
        if (targetError && targetError.name === 'QuotaExceededError') finish(error('NATIVE_QUOTA'));
      };
      tx.onabort = function () { finish(safe(tx.error, 'IDB_TRANSACTION_ABORTED')); };
      body(tx);
    } catch (transactionError) {
      if (tx) {
        try { tx.abort(); } catch (ignoreAbort) {}
      }
      finish(safe(transactionError, 'IDB_TRANSACTION_FAILED'));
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
        tx.objectStore('labControl').put({ key: 'state', value: state || null });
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

  function write(dbName, records, batchSize, onProgress, fault, operationId, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName) ||
        !Array.isArray(records) || !records.length) {
      callback(error('WRITE_INPUT_INVALID'));
      return;
    }
    controlRead(function (controlError, state) {
      if (controlError) { callback(controlError); return; }
      if (state && (state.pending || state.locked)) { callback(error('LAB_STATE_LOCKED')); return; }
      var id = records[0].catalogId;
      var pending = { id: id, db: dbName, count: records.length, owner: OWNER };
      controlWrite({ pending: pending, state: state }, function (pendingError) {
        if (pendingError) { callback(pendingError); return; }
        open(dbName, false, function (openError, db) {
          if (openError) { callback(openError); return; }
          var offset = 0;
          function batch() {
            if (cancelled[operationId]) { close(db); delete cancelled[operationId]; callback(error('LAB_CANCELLED')); return; }
            if (offset >= records.length) {
              transaction(db, ['catalogMeta'], 'readwrite', function (tx) {
                var store = tx.objectStore('catalogMeta'), groups = groupRows(records), i;
                store.put(metadata(records));
                for (i = 0; i < groups.length; i += 1) store.put(groups[i]);
              }, function (metaError) {
                close(db);
                if (!metaError && onProgress) onProgress(records.length);
                callback(metaError);
              });
              return;
            }
            var end = Math.min(records.length, offset + batchSize);
            transaction(db, ['catalogEntries'], 'readwrite', function (tx) {
              var store = tx.objectStore('catalogEntries'), i;
              for (i = offset; i < end; i += 1) store.put(records[i]);
            }, function (batchError) {
              if (batchError) { close(db); callback(batchError); return; }
              offset = end;
              if (onProgress) onProgress(offset);
              if (fault && offset >= batchSize) {
                close(db);
                callback(error(fault === 'quota' ? 'SIMULATED_QUOTA' : 'SIMULATED_WRITE'));
                return;
              }
              batch();
            });
          }
          batch();
        });
      });
    });
  }

  function verify(dbName, id, rows, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName)) {
      callback(error('DB_NAME_NOT_ALLOWED'));
      return;
    }
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var actual = [], meta = null, groups = [];
      transaction(db, ['catalogMeta', 'catalogEntries'], 'readonly', function (tx) {
        var entries = tx.objectStore('catalogEntries');
        var metaRequest = tx.objectStore('catalogMeta').get(['catalog', id]);
        var cursor = entries.openCursor();
        metaRequest.onsuccess = function () { meta = metaRequest.result || null; };
        metaRequest.onerror = function () { try { tx.abort(); } catch (ignore) {} };
        cursor.onsuccess = function () {
          var value = cursor.result;
          if (!value) return;
          if (value.value.catalogId === id) actual.push(value.value);
          value.continue();
        };
        cursor.onerror = function () { try { tx.abort(); } catch (ignoreCursor) {} };
        var groupCursor = tx.objectStore('catalogMeta').index('byCatalog').openCursor(id);
        groupCursor.onsuccess = function () {
          var value = groupCursor.result;
          if (!value) return;
          if (value.value.kind === 'group') groups.push(value.value);
          value.continue();
        };
        groupCursor.onerror = function () { try { tx.abort(); } catch (ignoreGroup) {} };
      }, function (txError) {
        close(db);
        if (txError) { callback(txError); return; }
        if (!meta || meta.kind !== 'catalog' || meta.catalogId !== id ||
            meta.status !== 'complete' || meta.committedCount !== rows ||
            meta.expectedCount !== rows || actual.length !== rows) {
          callback(error('CATALOG_METADATA_INVALID'));
          return;
        }
        actual.sort(function (a, b) { return a.sequence - b.sequence; });
        var expectedGroups = groupRows(actual), groupIndex, expectedGroup;
        if (groups.length !== expectedGroups.length) {
          callback(error('CATALOG_GROUP_INDEX_INVALID'));
          return;
        }
        for (groupIndex = 0; groupIndex < expectedGroups.length; groupIndex += 1) {
          expectedGroup = expectedGroups[groupIndex];
          var foundGroup = null, groupAt;
          for (groupAt = 0; groupAt < groups.length; groupAt += 1) {
            if (JSON.stringify(groups[groupAt].key) === JSON.stringify(expectedGroup.key)) foundGroup = groups[groupAt];
          }
          if (!foundGroup || foundGroup.count !== expectedGroup.count ||
              foundGroup.firstSequence !== expectedGroup.firstSequence ||
              foundGroup.name !== expectedGroup.name) {
            callback(error('CATALOG_GROUP_INDEX_INVALID'));
            return;
          }
        }
        verifyIndexes(dbName, id, rows, actual, expectedGroups, callback);
      });
    });
  }

  function verifyIndexes(dbName, id, rows, records, groups, callback) {
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      transaction(db, ['catalogEntries', 'catalogMeta'], 'readonly', function (tx) {
        var store = tx.objectStore('catalogEntries');
        var meta = tx.objectStore('catalogMeta');
        var types = ['live', 'movies', 'series'];
        var i, count;
        for (i = 0; i < types.length; i += 1) {
          count = records.filter(function (record) { return record.type === types[i]; }).length;
          store.index('byType').count(root.IDBKeyRange.bound([id, types[i], 0], [id, types[i], rows])).onsuccess =
            (function (expectedCount, expectedType) {
              return function (event) {
                if (event.target.result !== expectedCount) {
                  try { tx.abort(); } catch (ignore) {}
                }
              };
            }(count, types[i]));
        }
        var index = store.index('byIdentity');
        for (i = 0; i < records.length; i += 1) {
          index.get([id, records[i].stableId]).onsuccess = (function (expected) {
            return function (event) {
              if (!event.target.result ||
                  event.target.result.sequence !== expected.sequence ||
                  event.target.result.stableId !== expected.stableId) {
                try { tx.abort(); } catch (ignoreIdentity) {}
              }
            };
          }(records[i]));
        }
        var byGroup = store.index('byGroup');
        var byGroupOrder = meta.index('byGroupOrder');
        for (i = 0; i < groups.length; i += 1) {
          var currentGroup = groups[i];
          byGroup.count(root.IDBKeyRange.bound(
            [id, currentGroup.type, currentGroup.groupId, 0],
            [id, currentGroup.type, currentGroup.groupId, rows])).onsuccess =
            (function (expectedCount) {
              return function (event) {
                if (event.target.result !== expectedCount) {
                  try { tx.abort(); } catch (ignoreGroupCount) {}
                }
              };
            }(currentGroup.count));
          byGroupOrder.get([id, currentGroup.type, currentGroup.firstSequence]).onsuccess =
            (function (expected) {
              return function (event) {
                if (!event.target.result ||
                    JSON.stringify(event.target.result.key) !== JSON.stringify(expected.key)) {
                  try { tx.abort(); } catch (ignoreGroupOrder) {}
                }
              };
            }(currentGroup));
        }
      }, function (txError) {
        close(db);
        callback(txError, txError ? null : records);
      });
    });
  }

  function remove(dbName, id, active, callback) {
    if (!Core.allowedCatalogName(dbName === Core.DATABASES.A.mono ? 'A' : 'B', dbName) ||
        !id || (active && id === active.id) ||
        (active && dbName === active.db && dbName !== Core.DATABASES.A.mono)) {
      callback(error('DELETE_TARGET_INVALID'));
      return;
    }
    controlRead(function (controlError, state) {
      if (controlError) { callback(controlError); return; }
      var activeMatches = state && state.active && active &&
        state.active.db === active.db && state.active.id === active.id;
      var targetMatches = state && state.inactive &&
        state.inactive.db === dbName && state.inactive.id === id;
      var retiredMatches = state && state.retired && !state.active && !active;
      var restartMatches = state && state.restartProof && state.restartProof.confirmed === true &&
        (activeMatches ? state.restartProof.activeId === active.id :
          (retiredMatches && state.restartProof.inactiveId === id));
      if (!state || !state.locked || !targetMatches ||
          !state.cleanupPending || state.cleanupPending.db !== dbName ||
          state.cleanupPending.id !== id ||
          (!activeMatches && !retiredMatches) || !restartMatches ||
          (activeMatches && state.active.id === state.inactive.id)) {
        callback(error('DELETE_STATE_NOT_INACTIVE'));
        return;
      }
      open(dbName, false, function (openError, db) {
        if (openError) { callback(openError); return; }
        transaction(db, ['catalogMeta', 'catalogEntries'], 'readwrite', function (tx) {
          var entries = tx.objectStore('catalogEntries');
          var meta = tx.objectStore('catalogMeta');
          var cursor = entries.openCursor();
          cursor.onsuccess = function () {
            var value = cursor.result;
            if (!value) return;
            if (value.value.catalogId === id) value.delete();
            value.continue();
          };
          var metaCursor = meta.index('byCatalog').openCursor(id);
          metaCursor.onsuccess = function () {
            var value = metaCursor.result;
            if (!value) return;
            value.delete();
            value.continue();
          };
        }, function (txError) {
          close(db);
          if (txError) { callback(txError); return; }
          verifyRemoved(dbName, id, active, callback);
        });
      });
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
      var metadataRows = -1, entryRows = 0;
      transaction(db, ['catalogMeta', 'catalogEntries'], 'readonly', function (tx) {
        var metadataRequest = tx.objectStore('catalogMeta').index('byCatalog').count(id);
        var entryCursor = tx.objectStore('catalogEntries').openCursor();
        metadataRequest.onsuccess = function (event) { metadataRows = event.target.result; };
        entryCursor.onsuccess = function () {
          var value = entryCursor.result;
          if (!value) return;
          if (value.value.catalogId === id) entryRows += 1;
          value.continue();
        };
        entryCursor.onerror = function () { try { tx.abort(); } catch (ignore) {} };
      }, function (txError) {
        close(db);
        if (txError) { callback(txError); return; }
        callback(null, { empty: metadataRows === 0 && entryRows === 0, entries: entryRows, metadata: metadataRows });
      });
    });
  }

  function scanCatalogDatabase(dbName, callback) {
    open(dbName, false, function (openError, db) {
      if (openError) { callback(openError); return; }
      var catalogs = Object.create(null), bytes = 0, entries = 0, metadataRows = 0, invalid = false;
      function ensure(id) {
        if (!catalogs[id]) catalogs[id] = { id: id, entries: 0, metadata: 0 };
        return catalogs[id];
      }
      transaction(db, ['catalogMeta', 'catalogEntries'], 'readonly', function (tx) {
        var entryCursor = tx.objectStore('catalogEntries').openCursor();
        var metaCursor = tx.objectStore('catalogMeta').openCursor();
        entryCursor.onsuccess = function () {
          var cursor = entryCursor.result, value;
          if (!cursor) return;
          value = cursor.value;
          if (typeof value.catalogId === 'string') ensure(value.catalogId).entries += 1;
          else invalid = true;
          try { bytes += Core.serializedBytes(value); } catch (ignore) { invalid = true; }
          entries += 1;
          cursor.continue();
        };
        metaCursor.onsuccess = function () {
          var cursor = metaCursor.result, value;
          if (!cursor) return;
          value = cursor.value;
          metadataRows += 1;
          if (typeof value.catalogId === 'string') ensure(value.catalogId).metadata += 1;
          else invalid = true;
          try { bytes += Core.serializedBytes(value); } catch (ignore) { invalid = true; }
          cursor.continue();
        };
        entryCursor.onerror = function () { try { tx.abort(); } catch (ignore) {} };
        metaCursor.onerror = function () { try { tx.abort(); } catch (ignoreMeta) {} };
      }, function (txError) {
        close(db);
        if (txError) { callback(txError); return; }
        if (invalid) { callback(error('INVENTORY_RECORD_INVALID')); return; }
        callback(null, { catalogs: Object.keys(catalogs).map(function (id) {
          var summary = catalogs[id];
          summary.databases = [dbName];
          return summary;
        }),
          bytes: bytes, entries: entries, metadataRows: metadataRows });
      });
    });
  }

  function scanAllCatalogDatabases(callback) {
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
      scanCatalogDatabase(name, next);
    }
    next(null, null);
  }

  function measureSuite(dbName, id, rows, callback) {
    var timings = [], names = ['Öffnen', 'Erste Liste', 'Gruppe', 'Seite', 'Indexsuche', 'Nachbarsender'];
    var iteration = 0, records = [];
    function finish(errorValue) {
      if (errorValue) { callback(errorValue); return; }
      callback(null, timings);
    }
    function record(name, started) {
      timings.push({ name: name, ms: new Date().getTime() - started });
    }
    function openIteration() {
      if (iteration >= 3) { finish(null); return; }
      var started = new Date().getTime();
      open(dbName, false, function (openError, db) {
        if (openError) { finish(openError); return; }
        record(names[0], started);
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
      var started = new Date().getTime();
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
        request.onerror = function () { try { tx.abort(); } catch (ignore) {} };
      }, function (queryError) {
        if (!queryError) record(name, started);
        done(queryError);
      });
    }
    openIteration();
  }

  var storage = {
    inspect: function (callback) {
      controlRead(function (errorValue, state) {
        if (errorValue) { callback(errorValue); return; }
        var pending = !!(state && state.pending);
        if (state && Object.prototype.hasOwnProperty.call(state, 'state')) state = state.state;
        scanAllCatalogDatabases(function (scanError, scan) {
          if (scanError) { callback(scanError); return; }
          callback(null, {
            state: state || null,
            pending: pending,
            catalogs: scan.catalogs,
            catalogIds: scan.catalogs.map(function (catalog) { return catalog.id; }),
            logicalBytes: Math.max(state && state.logicalBytes || 0,
              scan.bytes + Core.LIMITS.controlReserveBytes),
            inactiveBytes: state && state.inactiveBytes || 0,
            entries: scan.entries,
            metadataRows: scan.metadataRows
          });
        });
      });
    },
    write: write,
    verify: verify,
    catalogPresence: catalogPresence,
    measureSuite: measureSuite,
    readMeasurements: readMeasurements,
    saveMeasurements: saveMeasurements,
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
    closeAll: function () {
      while (handles.length) close(handles[handles.length - 1]);
    },
    owner: OWNER
  };
  return storage;
}));
