'use strict';
(function (root) {
  var DB = 'streamx-catalog-v1';
  var STORES = ['catalogMeta', 'catalogEntries', 'appState'];
  var KEY = 'streamx_delete_diagnostic_probe';
  var factory = root.indexedDB;
  var controller, enterHeld = false, accepted = false;
  function byId(id) { return root.document.getElementById(id); }
  function close(db) { try { if (db) db.close(); } catch (ignore) {} }
  function report(state) {
    byId('status').textContent = state.message;
    byId('detail').textContent = typeof state.detail === 'string' ? state.detail :
      (state.detail ? 'Datensätze: ' + state.detail.entries + ' · Metadaten: ' + state.detail.metadata : '');
    byId('preflight').disabled = state.phase !== 'idle';
    byId('confirm').disabled = state.phase !== 'ready' || !accepted;
    byId('recreate').disabled = state.phase !== 'deleted';
    byId('accept-loss').disabled = state.phase !== 'ready';
    if (root.document.activeElement && root.document.activeElement.disabled) {
      if (state.phase === 'ready') byId('accept-loss').focus();
      else if (state.phase === 'deleted') byId('recreate').focus();
      else byId('status').focus();
    }
  }
  function checkSchema(tx) {
    var expected = [
      ['catalogMeta', 'key', [['byGroupOrder', ['catalogId', 'type', 'firstSequence'], true], ['byCatalog', 'catalogId', false]]],
      ['catalogEntries', ['catalogId', 'sequence'], [['byType', ['catalogId', 'type', 'sequence'], false],
        ['byGroup', ['catalogId', 'type', 'groupId', 'sequence'], false], ['byIdentity', ['catalogId', 'stableId'], true]]],
      ['appState', 'key', []]
    ];
    var i, j, store, index;
    for (i = 0; i < expected.length; i += 1) {
      store = tx.objectStore(expected[i][0]);
      if (JSON.stringify(store.keyPath) !== JSON.stringify(expected[i][1])) return false;
      for (j = 0; j < expected[i][2].length; j += 1) {
        index = store.index(expected[i][2][j][0]);
        if (JSON.stringify(index.keyPath) !== JSON.stringify(expected[i][2][j][1]) ||
            index.unique !== expected[i][2][j][2]) return false;
      }
    }
    return true;
  }
  function preflight(callback) {
    if (!factory || typeof factory.open !== 'function') { callback('idb-unavailable'); return; }
    var request, upgrading = false, blocked = false, answered = false;
    function answer(error, result) {
      if (answered) return;
      answered = true; callback(error, result);
    }
    try { request = factory.open(DB, 1); }
    catch (ignore) { answer('open-failed'); return; }
    request.onupgradeneeded = function () {
      upgrading = true;
      try { request.transaction.abort(); } catch (ignore) {}
    };
    request.onblocked = function () { blocked = true; answer('open-blocked'); };
    request.onerror = function () { answer(upgrading ? 'database-not-present-or-schema-mismatch' : 'open-failed'); };
    request.onsuccess = function () {
      var db = request.result, tx, values = {}, pending = 6, versionChanged = false;
      if (answered || blocked || upgrading) { close(db); answer('preflight-uncertain'); return; }
      if (db.version !== 1 || db.objectStoreNames.length !== STORES.length) {
        close(db); answer('schema-mismatch'); return;
      }
      db.onversionchange = function () { versionChanged = true; close(db); };
      try {
        tx = db.transaction(STORES, 'readonly');
        if (!checkSchema(tx)) { close(db); answer('schema-mismatch'); return; }
        function read(requestValue, name) {
          requestValue.onerror = function () { answer('readonly-request-failed'); };
          requestValue.onsuccess = function () { values[name] = requestValue.result; pending -= 1; };
        }
        read(tx.objectStore('catalogEntries').count(), 'entries');
        read(tx.objectStore('catalogMeta').count(), 'metadata');
        read(tx.objectStore('appState').get('active'), 'active');
        read(tx.objectStore('appState').get('syncLease'), 'lease');
        read(tx.objectStore('appState').get('quarantine'), 'quarantine');
        read(tx.objectStore('appState').get('bootstrap'), 'bootstrap');
        tx.onerror = function () { answer('readonly-transaction-error'); };
        tx.onabort = function () { close(db); answer('readonly-transaction-aborted'); };
        tx.oncomplete = function () {
          close(db);
          if (versionChanged || pending !== 0 || !values.bootstrap ||
              values.bootstrap.attempted !== true) { answer('preflight-state-uncertain'); return; }
          answer(null, { entries: values.entries, metadata: values.metadata,
            active: !!values.active, lease: !!values.lease, quarantine: !!values.quarantine });
        };
      } catch (ignore) { close(db); answer('readonly-open-failed'); }
    };
  }
  function deleteDatabase(callbacks) {
    if (!factory || typeof factory.deleteDatabase !== 'function') { callbacks.onerror(); return; }
    var request;
    try { request = factory.deleteDatabase(DB); }
    catch (ignore) { callbacks.onerror(); return; }
    request.onblocked = function () { callbacks.onblocked(); };
    request.onerror = function () { callbacks.onerror(); };
    request.onsuccess = function () { callbacks.onsuccess(); };
  }
  function recreateAndProbe(callback) {
    if (!root.StreamXIDBStore || !factory) { callback('storage-module-unavailable'); return; }
    var driver = root.StreamXIDBStore.create({ indexedDB: factory });
    driver.open(function (error, info) {
      if (error || !info || info.fresh !== true) {
        driver.close(); callback('fresh-schema-open-failed'); return;
      }
      driver.run(['appState'], 'readwrite', function (api) {
        var state = api.store('appState');
        api.request(state.put({ key: KEY, marker: 'write-read-delete' }), function () {
          api.request(state.get(KEY), function (row) {
            if (!row || row.marker !== 'write-read-delete') {
              api.fail(root.StreamXIDBStore.error('REPO_DIAGNOSTIC_PROBE_FAILED'));
              return;
            }
            state.delete(KEY);
            api.result(true);
          }, 'diagnostic-read');
        }, 'diagnostic-write');
      }, function (runError) {
        driver.close();
        callback(runError ? 'write-read-probe-failed' : null);
      });
    });
  }
  function boot() {
    var storage;
    try { storage = root.localStorage; } catch (ignore) { storage = null; }
    controller = root.StreamXDeleteDiagnosticController.create({
      storage: storage, api: { preflight: preflight, deleteDatabase: deleteDatabase,
        clearLegacySource: function () {
          return root.StreamXDeleteDiagnosticController.clearLegacySource(storage);
        }, recreateAndProbe: recreateAndProbe }, onState: report
    });
    function activate(id) {
      if (id === 'preflight') controller.preflight();
      else if (id === 'accept-loss' && controller.state() === 'ready') {
        accepted = !accepted;
        byId(id).setAttribute('aria-pressed', accepted ? 'true' : 'false');
        byId(id).textContent = 'Verlust aller IndexedDB-Einstellungen akzeptieren: ' + (accepted ? 'JA' : 'NEIN');
        byId('confirm').disabled = !accepted;
      } else if (id === 'confirm') controller.deleteCatalog(accepted);
      else if (id === 'recreate') controller.recreateAndProbe();
    }
    ['preflight', 'accept-loss', 'confirm', 'recreate'].forEach(function (id) {
      byId(id).onclick = function (event) { event.preventDefault(); };
    });
    root.document.addEventListener('keydown', function (event) {
      var key = event.keyCode, ids = ['preflight', 'accept-loss', 'confirm', 'recreate'];
      var current = ids.indexOf(root.document.activeElement && root.document.activeElement.id);
      var direction, next;
      if (key === 37 || key === 38) direction = -1;
      else if (key === 39 || key === 40) direction = 1;
      else if (key === 13) {
        event.preventDefault();
        if (!enterHeld && !event.repeat && current >= 0 && !byId(ids[current]).disabled) {
          activate(ids[current]);
        }
        enterHeld = true;
        return;
      } else return;
      event.preventDefault();
      next = current < 0 ? (direction > 0 ? -1 : ids.length) : current;
      do { next += direction; } while (next >= 0 && next < ids.length && byId(ids[next]).disabled);
      if (next >= 0 && next < ids.length) byId(ids[next]).focus();
    });
    root.document.addEventListener('keyup', function (event) {
      if (event.keyCode === 13) enterHeld = false;
    });
    controller.init();
    if (controller.state() === 'idle') byId('preflight').focus();
  }
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot);
  else boot();
}(this));
