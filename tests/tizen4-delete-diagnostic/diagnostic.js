'use strict';
(function (root) {
  var DB = 'streamx-catalog-v1';
  var STORES = ['catalogMeta', 'catalogEntries', 'appState'];
  var KEY = 'streamx_delete_diagnostic_probe';
  var factory = root.webkitIndexedDB || root.indexedDB;
  var controller;
  function byId(id) { return root.document.getElementById(id); }
  function close(db) { try { if (db) db.close(); } catch (ignore) {} }
  function report(state) {
    byId('status').textContent = state.message;
    byId('detail').textContent = typeof state.detail === 'string' ? state.detail :
      (state.detail ? 'Datensätze: ' + state.detail.entries + ' · Metadaten: ' + state.detail.metadata : '');
    byId('preflight').disabled = state.phase !== 'idle';
    byId('confirm').disabled = state.phase !== 'ready';
    byId('recreate').disabled = state.phase !== 'deleted';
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
      var db = request.result, tx, values = {}, pending = 5, versionChanged = false;
      if (answered || blocked || upgrading) { close(db); answer('preflight-uncertain'); return; }
      if (db.version !== 1 || db.objectStoreNames.length !== STORES.length) {
        close(db); answer('schema-mismatch'); return;
      }
      db.onversionchange = function () { versionChanged = true; close(db); };
      try {
        tx = db.transaction(STORES, 'readonly');
        function read(requestValue, name) {
          requestValue.onerror = function () { answer('readonly-request-failed'); };
          requestValue.onsuccess = function () { values[name] = requestValue.result; pending -= 1; };
        }
        read(tx.objectStore('catalogEntries').count(), 'entries');
        read(tx.objectStore('catalogMeta').count(), 'metadata');
        read(tx.objectStore('appState').get('active'), 'active');
        read(tx.objectStore('appState').get('syncLease'), 'lease');
        read(tx.objectStore('appState').get('bootstrap'), 'bootstrap');
        tx.onerror = function () { answer('readonly-transaction-error'); };
        tx.onabort = function () { close(db); answer('readonly-transaction-aborted'); };
        tx.oncomplete = function () {
          close(db);
          if (versionChanged || pending !== 0 || !values.bootstrap ||
              values.bootstrap.attempted !== true) { answer('preflight-state-uncertain'); return; }
          answer(null, { entries: values.entries, metadata: values.metadata,
            active: !!values.active, lease: !!values.lease });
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
    controller = root.StreamXDeleteDiagnosticController.create({
      storage: root.localStorage, api: { preflight: preflight, deleteDatabase: deleteDatabase,
        clearLegacySource: function () {
          return root.StreamXDeleteDiagnosticController.clearLegacySource(root.localStorage);
        }, recreateAndProbe: recreateAndProbe }, onState: report
    });
    byId('preflight').onclick = function () { controller.preflight(); };
    byId('confirm').onclick = function () {
      controller.deleteCatalog(byId('accept-loss').checked === true);
    };
    byId('recreate').onclick = function () { controller.recreateAndProbe(); };
    controller.init();
  }
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot);
  else boot();
}(this));
