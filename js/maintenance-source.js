try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("maintenance-source"); } catch (streamxTraceIgnored) {}
/* Read-only committed-source preflight, not a full catalog integrity audit. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXMaintenanceSource = factory();
}(this, function () {
  'use strict';
  var STORES = ['catalogMeta', 'catalogEntries', 'appState'];
  var TYPES = ['live', 'movies', 'series'];
  var MAX = 9007199254740991;
  var SCHEMA = [
    ['catalogMeta', 'key', [['byGroupOrder', ['catalogId', 'type', 'firstSequence'], true], ['byCatalog', 'catalogId', false]]],
    ['catalogEntries', ['catalogId', 'sequence'], [['byType', ['catalogId', 'type', 'sequence'], false],
      ['byGroup', ['catalogId', 'type', 'groupId', 'sequence'], false], ['byIdentity', ['catalogId', 'stableId'], true]]],
    ['appState', 'key', []]
  ];
  function integer(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && n <= MAX && Math.floor(n) === n; }
  function source(s) { return typeof s === 'string' && !!s.trim() && !/[\r\n]/.test(s); }
  function counts(c) { return c && typeof c === 'object' && integer(c.live) && integer(c.movies) && integer(c.series); }
  function sum(c) { return c.live + c.movies + c.series; }
  function schema(tx) {
    var i, j, store, index, spec;
    for (i = 0; i < SCHEMA.length; i += 1) {
      spec = SCHEMA[i]; store = tx.objectStore(spec[0]);
      if (JSON.stringify(store.keyPath) !== JSON.stringify(spec[1])) return false;
      for (j = 0; j < spec[2].length; j += 1) {
        index = store.index(spec[2][j][0]);
        if (JSON.stringify(index.keyPath) !== JSON.stringify(spec[2][j][1]) || index.unique !== spec[2][j][2]) return false;
      }
    }
    return true;
  }
  function inspect(v) {
    var a = v.active, m = v.metadata, g, i, type;
    if (!v.bootstrap || v.bootstrap.key !== 'bootstrap' || typeof v.bootstrap.attempted !== 'boolean' ||
        v.lease !== undefined || v.quarantine !== undefined || v.retirement !== undefined) return null;
    if (!a) {
      if (v.bootstrap.attempted !== true || v.active !== undefined || v.entries !== 0 || v.meta !== 0 || !v.reset ||
          v.reset.key !== 'resetSource' || !source(v.reset.url)) return null;
      return v.reset.url;
    }
    if (a.key !== 'active' || typeof a.catalogId !== 'string' || !a.catalogId.length ||
        !integer(a.revision) || a.revision < 1 || a.previousCatalogId !== null ||
        !source(a.activePlaylistUrl) || v.reset !== undefined) return null;
    if (!m || JSON.stringify(m.key) !== JSON.stringify(['catalog', a.catalogId]) || m.kind !== 'catalog' ||
        m.catalogId !== a.catalogId || m.status !== 'complete' || m.formatVersion !== 1 ||
        !integer(m.revision) || !integer(m.committedCount) || m.committedCount < 1 ||
        m.expectedCount !== m.committedCount || !counts(m.counts) || !counts(m.groupCounts) ||
        sum(m.counts) !== m.committedCount || !integer(sum(m.groupCounts)) ||
        m.committedPlaylistUrl !== a.activePlaylistUrl) return null;
    g = sum(m.groupCounts);
    if (v.entries !== m.committedCount || v.primary !== v.entries || v.identity !== v.entries ||
        v.meta !== g + 1 || v.catalogMeta !== v.meta) return null;
    for (i = 0; i < TYPES.length; i += 1) {
      type = TYPES[i];
      if (m.groupCounts[type] > m.counts[type] || (m.counts[type] > 0 && m.groupCounts[type] === 0) ||
          v['type-' + type] !== m.counts[type] || v['grouped-' + type] !== m.counts[type] ||
          v['groups-' + type] !== m.groupCounts[type]) return null;
    }
    return a.activePlaylistUrl;
  }
  function create(options) {
    options = options || {};
    var schedule = options.setTimeout || setTimeout, cancel = options.clearTimeout || clearTimeout;
    var timeout = options.timeoutMs;
    if (!integer(timeout) || timeout < 1 || timeout > 60000) timeout = 15000;
    return function preflight(callback) {
      var request, db = null, tx = null, done = false, upgrading = false, timer;
      var values = {}, pending = 0, failed = false, failureCode = null;
      function close() {
        var closing = db;
        if (!closing) return true;
        db = null;
        try { closing.close(); return true; }
        catch (ignore) { return false; }
      }
      function finish(error, result, terminal) {
        var closed;
        if (done) return;
        done = true;
        if (timer !== undefined) cancel(timer);
        closed = close();
        if (!closed && !error) error = 'CONNECTION_CLOSE_FAILED';
        if (error) {
          error = { code: error };
          if (terminal && closed) error.outcome = 'terminal';
        } else if (!terminal || !closed) {
          error = { code: 'PREFLIGHT_INCOMPLETE' };
        }
        callback(error, error ? undefined : result);
      }
      function fail(code) {
        if (done) return;
        failed = true;
        if (code === 'TIMEOUT') {
          failureCode = code;
          if (tx) { try { tx.abort(); } catch (ignore) {} }
          finish(code);
          return;
        }
        if (!failureCode) failureCode = code;
        if (tx) { try { tx.abort(); } catch (ignore) {} }
        else finish(failureCode, undefined, true);
      }
      function read(req, name, handler) {
        pending += 1;
        req.onerror = function () { fail('READ_FAILED'); };
        req.onsuccess = function () {
          if (done || failed) return;
          try {
            values[name] = req.result;
            pending -= 1;
            if (handler) handler(req.result);
          } catch (ignore) { fail('READ_FAILED'); }
        };
      }
      function prefix(parts) { return options.keyRange.bound(parts, parts.concat([[]])); }
      if (!options.indexedDB || typeof options.indexedDB.open !== 'function' ||
          !options.keyRange || typeof options.keyRange.bound !== 'function') {
        finish('UNAVAILABLE', undefined, true); return;
      }
      timer = schedule(function () { fail('TIMEOUT'); }, timeout);
      try {
        request = options.indexedDB.open('streamx-catalog-v1', 1);
        request.onupgradeneeded = function () {
          upgrading = true;
          db = request.result;
          try { request.transaction.abort(); } catch (ignore) {}
          if (done) close();
        };
        request.onblocked = function () { finish('OPEN_BLOCKED'); };
        request.onerror = function () { finish(upgrading ? 'UPGRADE_REQUIRED' : 'OPEN_FAILED', undefined, true); };
        request.onsuccess = function () {
          var state, meta, entries;
          db = request.result;
          if (done) { close(); return; }
          if (upgrading) { finish('UPGRADE_REQUIRED', undefined, true); return; }
          try {
            if (db.version !== 1 || db.objectStoreNames.length !== STORES.length) {
              finish('SCHEMA_MISMATCH', undefined, true); return;
            }
            db.onversionchange = function () { fail('VERSION_CHANGED'); };
            tx = db.transaction(STORES, 'readonly');
            tx.onabort = function () { finish(failureCode || 'TRANSACTION_ABORTED', undefined, true); };
            tx.onerror = function () {
              failed = true;
              if (!failureCode) failureCode = 'TRANSACTION_FAILED';
            };
            tx.oncomplete = function () {
              var selected;
              if (done) return;
              if (failureCode) { finish(failureCode, undefined, true); return; }
              if (failed || pending !== 0) { finish('READ_FAILED', undefined, true); return; }
              try { selected = inspect(values); }
              catch (ignore) { finish('STATE_INVALID', undefined, true); return; }
              finish(selected === null ? 'STATE_INVALID' : null, selected, true);
            };
            if (!schema(tx)) { fail('SCHEMA_MISMATCH'); return; }
            state = tx.objectStore('appState'); meta = tx.objectStore('catalogMeta'); entries = tx.objectStore('catalogEntries');
            read(state.get('active'), 'active', function (a) {
              var i, type, id;
              if (!a || typeof a.catalogId !== 'string' || !a.catalogId.length) return;
              id = a.catalogId;
              read(meta.get(['catalog', id]), 'metadata');
              read(entries.count(prefix([id])), 'primary');
              read(entries.index('byIdentity').count(prefix([id])), 'identity');
              read(meta.index('byCatalog').count(options.keyRange.bound(id, id)), 'catalogMeta');
              for (i = 0; i < TYPES.length; i += 1) {
                type = TYPES[i];
                read(entries.index('byType').count(prefix([id, type])), 'type-' + type);
                read(entries.index('byGroup').count(prefix([id, type])), 'grouped-' + type);
                read(meta.index('byGroupOrder').count(prefix([id, type])), 'groups-' + type);
              }
            });
            read(state.get('resetSource'), 'reset');
            read(state.get('syncLease'), 'lease');
            read(state.get('quarantine'), 'quarantine');
            read(state.get('pendingRetirement'), 'retirement');
            read(state.get('bootstrap'), 'bootstrap');
            read(meta.count(), 'meta');
            read(entries.count(), 'entries');
          } catch (ignore) { fail('SCHEMA_OR_READ_FAILED'); }
        };
      } catch (ignore) {
        if (!request) finish('OPEN_FAILED', undefined, true);
        else fail('OPEN_FAILED');
      }
    };
  }
  return { create: create };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("maintenance-source"); } catch (streamxTraceIgnored) {}
