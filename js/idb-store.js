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
  function safeError(value, fallback) {
    var code = value && value.code;
    if (typeof code === 'string' && /^(REPO|CATALOG)_[A-Z_]+$/.test(code)) return error(code);
    if (value && value.name === 'QuotaExceededError') return error('REPO_QUOTA');
    if (value && value.name === 'VersionError') return error('REPO_VERSION_UNSUPPORTED');
    return error(fallback || 'REPO_STORAGE_FAILED');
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
  function checkSchema(db) {
    if (db.objectStoreNames.length !== STORES.length) throw error('REPO_SCHEMA_UNSUPPORTED');
    var tx = db.transaction(STORES, 'readonly');
    var expected = [
      ['catalogMeta', 'key', [['byGroupOrder', ['catalogId','type','firstSequence'], true], ['byCatalog','catalogId',false]]],
      ['catalogEntries', ['catalogId','sequence'], [['byType',['catalogId','type','sequence'],false], ['byGroup',['catalogId','type','groupId','sequence'],false], ['byIdentity',['catalogId','stableId'],true]]],
      ['appState', 'key', []]
    ];
    var i, j;
    for (i = 0; i < expected.length; i += 1) {
      var store = tx.objectStore(expected[i][0]);
      if (JSON.stringify(store.keyPath) !== JSON.stringify(expected[i][1])) throw error('REPO_SCHEMA_UNSUPPORTED');
      for (j = 0; j < expected[i][2].length; j += 1) {
        var index = store.index(expected[i][2][j][0]);
        if (JSON.stringify(index.keyPath) !== JSON.stringify(expected[i][2][j][1]) || index.unique !== expected[i][2][j][2]) throw error('REPO_SCHEMA_UNSUPPORTED');
      }
    }
  }
  function create(options) {
    function measure(action,phase,h,counts){try{if(options.metrics)return action==='begin'?options.metrics.begin(phase):options.metrics.end(h,phase,counts);}catch(ignore){}}
    var db = null, opening = false, pendingOpen = false, cancelOpen = null, waiters = [], fresh = false, epoch = 0;
    var schedule = options.setTimeout || setTimeout, unschedule = options.clearTimeout || clearTimeout;
    var timeout = options.timeoutMs || 15000;
    function open(callback) {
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
        request.onupgradeneeded = function () {
          if (finished) { try { request.transaction.abort(); } catch (ignore) {} return; }
          var schemaTime=measure('begin','db.schema');
          try { schema(request.result, request.transaction); fresh = true; }
          catch (e) { reason = safeError(e, 'REPO_SCHEMA_UNSUPPORTED'); request.transaction.abort(); }
          measure('end',reason?'error':'ok',schemaTime);
        };
        request.onblocked = function () { finish(error('REPO_OPEN_BLOCKED')); };
        request.onerror = function () { pendingOpen = false; finish(reason || safeError(request.error, 'REPO_OPEN_FAILED')); };
        request.onsuccess = function () {
          pendingOpen = false;
          var candidate = request.result;
          if (finished) { candidate.close(); return; }
          try {
            if (candidate.version !== VERSION) throw error('REPO_VERSION_UNSUPPORTED');
            checkSchema(candidate);
            db = candidate; epoch += 1;
            candidate.onversionchange = function () {
              epoch += 1; db = null; candidate.close();
              if (options.onVersionChange) options.onVersionChange();
            };
            finish(null);
          } catch (e) { candidate.close(); finish(safeError(e, 'REPO_SCHEMA_UNSUPPORTED')); }
        };
      } catch (e) { finish(safeError(e, 'REPO_OPEN_FAILED')); }
    }
    function run(names, mode, body, callback) {
      var tx, finished = false, reason = null, result, timer, startEpoch = epoch,requests=0,measured=measure('begin','db.transaction');
      function abort(e) {
        if (finished) return;
        reason = safeError(e, 'REPO_TRANSACTION_ABORTED');
        try { tx.abort(); } catch (ignore) { /* Native complete/abort event remains authoritative. */ }
      }
      function finish(err) {
        if (finished) return;
        finished = true; if (timer !== undefined) unschedule(timer);measure('end',err?'error':'ok',measured,{requests:requests});
        callback(err, err ? null : result);
      }
      try {
        if (!db) throw error('REPO_NOT_OPEN');
        tx = db.transaction(names, mode);
        tx.oncomplete = function () { finish(null); };
        tx.onabort = function () { finish(reason || safeError(tx.error, 'REPO_TRANSACTION_ABORTED')); };
        tx.onerror = function (event) { if (!reason) reason = safeError(event && event.target && event.target.error || tx.error, 'REPO_TRANSACTION_FAILED'); };
        timer = schedule(function () { abort(error('REPO_TRANSACTION_TIMEOUT')); }, timeout);
        var api = {
          store: function (name) { return tx.objectStore(name); },
          fail: abort,
          result: function (value) { result = value; },
          request: function (request, handler) {
            request.onerror = function () { abort(safeError(request.error)); };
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
    return { open: open, run: run, close: function () { epoch += 1; fresh = false; if (cancelOpen) cancelOpen(); if (db) db.close(); db = null; }, name: NAME, version: VERSION };
  }
  return { create: create, error: error, safeError: safeError, NAME: NAME, VERSION: VERSION };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("idb-store"); } catch (streamxTraceIgnored) {}
