(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IDBCapacity = factory();
}(this, function () {
  'use strict';
  var STORES = ['catalogMeta', 'catalogEntries', 'appState'];
  var TYPES = ['live', 'movies', 'series'];
  var INDEXES = [
    ['catalogMeta', 'byGroupOrder', ['catalogId', 'type', 'firstSequence'], true],
    ['catalogMeta', 'byCatalog', 'catalogId', false],
    ['catalogEntries', 'byType', ['catalogId', 'type', 'sequence'], false],
    ['catalogEntries', 'byGroup', ['catalogId', 'type', 'groupId', 'sequence'], false],
    ['catalogEntries', 'byIdentity', ['catalogId', 'stableId'], true]
  ];
  function field(s) { return s.length + ':' + s; }
  function identity(r) { return 'e1:' + field(r.type) + field(r.id) + field(r.url) + field(r.name) + field(r.group) + field(r.logo); }
  function record(generation, sequence, size) {
    var slot = sequence % 239;
    var r = { name: 'Synthetic title ' + sequence, group: 'Synthetic group ' + slot,
      id: 'synthetic-' + sequence, logo: 'https://probe.invalid/logo/' + sequence,
      url: 'https://probe.invalid/stream/' + sequence, type: TYPES[slot % 3],
      formatVersion: 1, catalogId: generation, sequence: sequence, duplicateIndex: 0 };
    r.groupId = 'g1:' + field(r.type) + field(r.group);
    r.searchName = r.name.toLowerCase(); r.searchGroup = r.group.toLowerCase();
    r.stableId = identity(r) + ':0';
    var padding = Math.max(0, Math.floor((size - JSON.stringify(r).length) / 2) - 16);
    r.url += new Array(padding + 1).join('x'); r.stableId = identity(r) + ':0';
    while (JSON.stringify(r).length + 2 <= size) {
      r.url += 'x'; r.stableId = identity(r) + ':0';
    }
    return r;
  }
  function group(generation, slot, count) {
    var r = record(generation, slot, 0);
    return { key: generation + ':group:' + slot, kind: 'group', catalogId: generation,
      type: r.type, groupId: r.groupId, name: r.group, firstSequence: slot,
      count: Math.floor((count - 1 - slot) / 239) + 1 };
  }
  function schema(db) {
    db.createObjectStore('catalogMeta', { keyPath: 'key' });
    db.createObjectStore('catalogEntries', { keyPath: ['catalogId', 'sequence'] });
    db.createObjectStore('appState', { keyPath: 'key' });
  }
  function checkOptions(o) {
    return o && [100, 2000, 10000, 50000].indexOf(o.records) >= 0 &&
      [768, 1400, 4096].indexOf(o.size) >= 0 && [50, 250].indexOf(o.batch) >= 0 &&
      [1, 2].indexOf(o.generations) >= 0 && o.records * o.generations * o.size + 2097152 <= 134217728;
  }
  function safeName(e) {
    var allowed = ['QuotaExceededError', 'AbortError', 'UnknownError', 'InvalidStateError',
      'TransactionInactiveError', 'ConstraintError', 'DataError', 'VersionError',
      'NotFoundError', 'NotSupportedError', 'TimeoutError', 'BlockedError', 'ValidationError', 'LimitError'];
    return e && allowed.indexOf(e.name) >= 0 ? e.name : 'UnknownError';
  }
  function fault(name) { return { name: name }; }
  function create(env) {
    var busy = false, fenced = false, active = null, pendingOpen = false;
    var name = env.variant === 'baseline' ? 'tizen4-idb-probe-baseline-capacity-v1' :
      env.variant === 'unlimitedstorage' ? 'tizen4-idb-probe-unlimitedstorage-capacity-v1' : null;
    var schedule = env.setTimeout || setTimeout, unschedule = env.clearTimeout || clearTimeout;
    var now = env.now || Date.now;
    function emit(step, event, count, start, error) {
      env.log({ step: step, event: event, count: count, elapsedMs: Math.max(0, now() - start),
        nativeName: error ? safeName(error) : null });
    }
    function run(action, options, callback) {
      if (busy || pendingOpen || !name || ['append', 'cleanup', 'reset', 'verify', 'abort', 'recover'].indexOf(action) < 0 ||
          !checkOptions(options) || (fenced && action !== 'recover')) {
        callback({ status: 'rejected', nativeName: 'LimitError' }); return;
      }
      busy = true;
      var run = { start: now(), db: null, tx: null, cancelled: false, finished: false,
        expected: null, committed: 0, logicalBytes: 0, owner: null, releasing: false,
        token: String(now()) + '-' + Math.random().toString(36).slice(2) };
      active = run;
      function finish(status, error) {
        if (run.finished) return;
        if (run.owner && !run.releasing && !fenced && (status === 'verified' || status === 'verified-abort' || status === 'cancelled' || status === 'rejected')) {
          run.releasing = true;
          transaction('release', 'readwrite', function (tx, request) {
            request(tx.objectStore('appState').delete('probe-owner'));
          }, function () { run.owner = null; finish(status, error); });
          return;
        }
        if (run.owner && status !== 'verified' && status !== 'verified-abort') fenced = true;
        run.finished = true; unschedule(run.deadline);
        if (run.db) run.db.close();
        active = null; busy = false;
        callback({ status: status, nativeName: error ? safeName(error) : null,
          committed: run.committed, logicalBytes: run.logicalBytes, elapsedMs: Math.max(0, now() - run.start),
          fenced: fenced });
      }
      function stop(cause) {
        if (run.finished) return;
        run.cancelled = true;
        emit('run', cause === 'deadline' ? 'deadline-abort-request' : 'cancel-abort-request', run.committed, run.start);
        if (run.openAbort) run.openAbort();
        if (run.tx) {
          try { run.tx.abort(); } catch (ignore) {}
        } else {
          if (run.owner) fenced = true;
          finish('cancelled');
        }
      }
      run.stop = stop;
      run.deadline = schedule(function () { stop('deadline'); }, 120000);
      function open(initialize, next) {
        var request, openTimer, upgrade = null, abandoned = false;
        function abandon(status, error) {
          if (abandoned || run.finished) return;
          abandoned = true; fenced = true;
          emit('open', status, 0, run.start, error);
          if (upgrade) { try { upgrade.abort(); } catch (ignore) {} }
          finish(status, error);
        }
        try { request = env.indexedDB.open(name); }
        catch (e) { finish('failed', e); return; }
        pendingOpen = true;
        run.openAbort = function () { if (upgrade) { try { upgrade.abort(); } catch (ignore) {} } };
        openTimer = schedule(function () { abandon('uncertain', fault('TimeoutError')); }, 15000);
        request.onupgradeneeded = function () {
          upgrade = request.transaction;
          if (!initialize || run.finished || run.cancelled || abandoned) { try { upgrade.abort(); } catch (ignore) {} return; }
          try {
            schema(request.result);
            INDEXES.forEach(function (i) {
              upgrade.objectStore(i[0]).createIndex(i[1], i[2], { unique: i[3] });
            });
          } catch (error) { try { upgrade.abort(); } catch (ignore) {} }
          upgrade.oncomplete = function () { emit('schema', 'complete', 0, run.start); };
          upgrade.onabort = function () { emit('schema', 'abort', 0, run.start, upgrade.error); };
          upgrade.onerror = function () { emit('schema', 'error', 0, run.start, upgrade.error); };
        };
        request.onblocked = function () { abandon('blocked', fault('BlockedError')); };
        request.onerror = function () {
          pendingOpen = false; run.openAbort = null; unschedule(openTimer);
          if (!run.finished) finish('failed', request.error);
        };
        request.onsuccess = function () {
          pendingOpen = false; run.openAbort = null; unschedule(openTimer);
          if (run.finished || abandoned || run.cancelled) { request.result.close(); if (!run.finished) finish('cancelled'); return; }
          run.db = request.result;
          run.db.onversionchange = function () { stop(); run.db.close(); };
          next();
        };
      }
      function transaction(step, mode, body, next, intentionalAbort, acquiring) {
        if (run.finished) return;
        if (run.cancelled || now() - run.start >= 120000) { finish('cancelled'); return; }
        var tx, reason = null, terminal = false, start = now(), count = 0, grace, abortIssued = false;
        var timer;
        function end(event) {
          if (terminal) return;
          terminal = true; unschedule(timer); unschedule(grace);
          run.tx = null;
          emit(step, event, count, start, reason || tx.error);
          if (run.finished) return;
          if (event === 'complete' && reason) { fenced = true; finish('uncertain', reason); return; }
          if (event === 'abort' && !intentionalAbort) {
            var cancelled = run.cancelled;
            run.cancelled = false;
            if (run.owner) fenced = true;
            finish(cancelled ? 'cancelled' : 'failed', reason || tx.error);
          } else if (intentionalAbort && (event === 'complete' || reason)) finish('failed', reason || fault('ValidationError'));
          else if (run.cancelled && mode === 'readonly') finish('cancelled');
          else next();
        }
        try {
          tx = run.db.transaction(STORES, mode); run.tx = tx;
          tx.oncomplete = function () { end('complete'); };
          tx.onabort = function () { end('abort'); };
          tx.onerror = function (event) {
            var error = (event.target && event.target.error) || tx.error || fault('UnknownError');
            if (!reason && !(intentionalAbort && abortIssued && error.name === 'AbortError')) reason = error;
            emit(step, 'error', count, start, error);
          };
          timer = schedule(function () {
            reason = reason || fault('TimeoutError');
            emit(step, 'timeout-abort-request', count, start, reason);
            try { tx.abort(); } catch (ignore) {}
            grace = schedule(function () {
              if (terminal || run.finished) return;
              fenced = true; finish('uncertain', reason);
            }, 5000);
          }, 15000);
          function wrap(request, success) {
            count += 1;
            request.onerror = function () {
              if (intentionalAbort && abortIssued && request.error && request.error.name === 'AbortError') return;
              if (!reason) reason = request.error;
              if (reason && reason.name === 'QuotaExceededError') {
                emit(step, 'quota-abort-request', count, start, reason);
                try { tx.abort(); } catch (ignore) {}
              }
            };
            request.onsuccess = function () {
              if (run.finished) return;
              try { if (success) success(request.result); }
              catch (e) { reason = fault('ValidationError'); try { tx.abort(); } catch (ignore) {} }
            };
          }
          function perform() {
            try {
              body(tx, wrap);
              if (intentionalAbort) { abortIssued = true; tx.abort(); }
            } catch (e) { reason = e; try { tx.abort(); } catch (ignore) {} }
          }
          if (acquiring) perform();
          else wrap(tx.objectStore('appState').get('probe-owner'), function (owner) {
            if (!owner || owner.token !== run.token) throw fault('ValidationError');
            perform();
          });
        } catch (e) {
          reason = e;
          if (tx) { try { tx.abort(); } catch (ignore) {} }
          else finish('failed', e);
        }
      }
      function acquire() {
          var claimed = false;
          transaction('acquire', 'readwrite', function (tx, request) {
            request(tx.objectStore('appState').get('probe-owner'), function (owner) {
              if (owner && action !== 'recover') return;
              request(tx.objectStore('appState').put({ key: 'probe-owner', token: run.token }));
              claimed = true;
            });
          }, function () {
            if (!claimed) { finish('rejected', fault('BlockedError')); return; }
            run.owner = true;
            reopen(function () {
              readState(function () {
                verify(function () {
                  if (action === 'recover') { fenced = false; finish('verified'); return; }
                  proceed();
                });
              });
            });
          }, false, true);
      }
      function reopen(next) {
        if (run.finished) return;
        if (run.db) { run.db.close(); run.db = null; }
        emit('reopen', 'start', 0, run.start);
        open(false, next);
      }
      function afterWrite(next) {
        if (run.finished) return;
        if (!run.cancelled) { next(); return; }
        run.cancelled = false;
        reopen(function () { verify(function () { finish('cancelled'); }); });
      }
      function readState(next) {
        var state;
        transaction('state', 'readonly', function (tx, request) {
          if (run.db.objectStoreNames.length !== 3 ||
              tx.objectStore('catalogMeta').keyPath !== 'key' || tx.objectStore('appState').keyPath !== 'key' ||
              JSON.stringify(tx.objectStore('catalogEntries').keyPath) !== JSON.stringify(['catalogId', 'sequence']) ||
              tx.objectStore('catalogMeta').indexNames.length !== 2 ||
              tx.objectStore('catalogEntries').indexNames.length !== 3 ||
              tx.objectStore('appState').indexNames.length !== 0) throw fault('ValidationError');
          INDEXES.forEach(function (i) {
            var index = tx.objectStore(i[0]).index(i[1]);
            if (JSON.stringify(index.keyPath) !== JSON.stringify(i[2]) || index.unique !== i[3]) throw fault('ValidationError');
          });
          request(tx.objectStore('appState').get('capacity'), function (value) { state = value; });
        }, function () {
          if (state && (!checkOptions(state.options) || !Array.isArray(state.counts) || state.counts.length !== 2 ||
              state.counts.some(function (n) { return typeof n !== 'number' || n < 0 || n > state.options.records || Math.floor(n) !== n; }) ||
              (state.options.generations === 1 && state.counts[1]))) {
            finish('failed', fault('ValidationError')); return;
          }
          run.expected = state || { key: 'capacity', options: options, counts: [0, 0] };
          next();
        });
      }
      function verify(next) {
        var total = 0, bytes = 0, seen = [0, 0], last = null, meta = {};
        var expected = run.expected, stored;
        function page() {
          var n = 0, end = false;
          transaction('verify-entries', 'readonly', function (tx, request) {
            var range = last ? env.keyRange.bound(last, ['g2', 9007199254740991], true, false) : null;
            request(tx.objectStore('catalogEntries').openCursor(range), function cursor(c) {
              if (!c) { end = true; return; }
              var r = c.value, g = r.catalogId === 'g1' ? 0 : r.catalogId === 'g2' ? 1 : -1;
              if (g < 0 || r.sequence !== seen[g] || r.sequence >= expected.counts[g] ||
                  JSON.stringify(c.primaryKey) !== JSON.stringify([r.catalogId, r.sequence]) ||
                  JSON.stringify(r) !== JSON.stringify(record(r.catalogId, r.sequence, expected.options.size))) throw fault('ValidationError');
              [['byType', [r.catalogId, r.type, r.sequence]],
                ['byGroup', [r.catalogId, r.type, r.groupId, r.sequence]],
                ['byIdentity', [r.catalogId, r.stableId]]].forEach(function (index) {
                request(tx.objectStore('catalogEntries').index(index[0]).get(index[1]), function (found) {
                  if (JSON.stringify(found) !== JSON.stringify(r)) throw fault('ValidationError');
                });
              });
              seen[g] += 1; total += 1; n += 1; bytes += JSON.stringify(r).length; last = c.primaryKey;
              if (n < expected.options.batch) c.continue();
            });
          }, function () {
            if (!end) { schedule(page, 0); return; }
            if (seen[0] !== expected.counts[0] || seen[1] !== expected.counts[1]) { finish('failed', fault('ValidationError')); return; }
            metadata();
          });
        }
        function metadata() {
          transaction('verify-metadata-indexes', 'readonly', function (tx, request) {
            var count = 0;
            request(tx.objectStore('catalogMeta').openCursor(), function cursor(c) {
              if (!c) return;
              count += 1; if (count > 480) throw fault('ValidationError');
              meta[c.key] = c.value; bytes += JSON.stringify(c.value).length; c.continue();
            });
            request(tx.objectStore('appState').get('capacity'), function (value) { stored = value; });
            request(tx.objectStore('appState').count(), function (n) {
              if (n !== (stored ? 2 : 1)) throw fault('ValidationError');
            });
            request(tx.objectStore('catalogEntries').count(), function (n) {
              if (n !== total) throw fault('ValidationError');
            });
            [0, 1].forEach(function (g) {
              var id = 'g' + (g + 1), n = expected.counts[g];
              request(tx.objectStore('catalogMeta').index('byCatalog').count(env.keyRange.only(id)), function (found) {
                if (found !== (n ? Math.min(239, n) + 1 : 0)) throw fault('ValidationError');
              });
              for (var slot = 0; slot < Math.min(239, n); slot += 1) {
                (function (expectedGroup) {
                  request(tx.objectStore('catalogMeta').index('byGroupOrder').get(
                    [id, expectedGroup.type, expectedGroup.firstSequence]), function (found) {
                    if (JSON.stringify(found) !== JSON.stringify(expectedGroup)) throw fault('ValidationError');
                  });
                }(group(id, slot, n)));
              }
            });
            INDEXES.forEach(function (i) {
              request(tx.objectStore(i[0]).index(i[1]).count(), function (n) {
                var groups = Math.min(239, expected.counts[0]) + Math.min(239, expected.counts[1]);
                var generations = (expected.counts[0] ? 1 : 0) + (expected.counts[1] ? 1 : 0);
                if (n !== (i[0] === 'catalogEntries' ? total : i[1] === 'byCatalog' ? groups + generations : groups)) throw fault('ValidationError');
              });
            });
          }, function () {
            var keys = 0, g, slot;
            for (g = 0; g < 2; g += 1) {
              var id = 'g' + (g + 1), n = expected.counts[g];
              if (!n) continue;
              keys += 1;
              if (JSON.stringify(meta[id]) !== JSON.stringify({ key: id, kind: 'catalog', catalogId: id, committedCount: n })) {
                finish('failed', fault('ValidationError')); return;
              }
              for (slot = 0; slot < Math.min(239, n); slot += 1) {
                keys += 1;
                if (JSON.stringify(meta[id + ':group:' + slot]) !== JSON.stringify(group(id, slot, n))) {
                  finish('failed', fault('ValidationError')); return;
                }
              }
            }
            if (Object.keys(meta).length !== keys || (run.expectEmpty && stored) ||
                (stored && JSON.stringify(stored) !== JSON.stringify(expected)) ||
                (!stored && total)) { finish('failed', fault('ValidationError')); return; }
            bytes += stored ? JSON.stringify(stored).length : 0;
            run.logicalBytes = bytes;
            emit('verify', 'verified', total, run.start); next();
          });
        }
        page();
      }
      function append(g) {
        var expected = run.expected;
        if (g >= options.generations) { reopen(function () { verify(function () { finish('verified'); }); }); return; }
        var offset = expected.counts[g], id = 'g' + (g + 1);
        if (offset >= options.records) { append(g + 1); return; }
        var n = Math.min(options.batch, options.records - offset);
        var nextState = JSON.parse(JSON.stringify(expected)); nextState.counts[g] += n;
        transaction('append', 'readwrite', function (tx, request) {
          var i, slots = {};
          for (i = offset; i < offset + n; i += 1) {
            request(tx.objectStore('catalogEntries').put(record(id, i, options.size)));
            slots[i % 239] = true;
          }
          Object.keys(slots).forEach(function (slot) {
            request(tx.objectStore('catalogMeta').put(group(id, Number(slot), offset + n)));
          });
          request(tx.objectStore('catalogMeta').put({ key: id, kind: 'catalog', catalogId: id, committedCount: offset + n }));
          request(tx.objectStore('appState').put(nextState));
        }, function () {
          run.expected = nextState; run.committed += n;
          emit('append', 'batch-committed', run.committed, run.start);
          afterWrite(function () { schedule(function () { append(g); }, 0); });
        });
      }
      function cleanup() {
        var state = run.expected;
        if (!state.counts[1]) { finish('rejected', fault('ValidationError')); return; }
        var remaining = state.counts[0], removed = 0;
        function batch() {
          var n = Math.min(state.options.batch, remaining - removed);
          if (!n) { reopen(function () { verify(function () { finish('verified'); }); }); return; }
          var nextState = JSON.parse(JSON.stringify(state));
          nextState.counts[0] = remaining - removed - n;
          transaction('cleanup', 'readwrite', function (tx, request) {
            var i;
            // Delete from the tail so every committed state remains contiguous.
            for (i = nextState.counts[0]; i < remaining - removed; i += 1) request(tx.objectStore('catalogEntries').delete(['g1', i]));
            for (i = 0; i < Math.min(239, remaining); i += 1) {
              if (i < nextState.counts[0]) request(tx.objectStore('catalogMeta').put(group('g1', i, nextState.counts[0])));
              else request(tx.objectStore('catalogMeta').delete('g1:group:' + i));
            }
            if (nextState.counts[0]) request(tx.objectStore('catalogMeta').put({ key: 'g1', kind: 'catalog', catalogId: 'g1', committedCount: nextState.counts[0] }));
            else request(tx.objectStore('catalogMeta').delete('g1'));
            request(tx.objectStore('appState').put(nextState));
          }, function () {
            removed += n; state = nextState; run.expected = state;
            emit('cleanup', 'batch-removed', removed, run.start);
            afterWrite(function () { schedule(batch, 0); });
          });
        }
        batch();
      }
      function proceed() {
            if (action === 'verify') { finish('verified'); return; }
            if (action === 'append') {
              if (JSON.stringify(run.expected.options) !== JSON.stringify(options) &&
                  (run.expected.counts[0] || run.expected.counts[1])) { finish('rejected', fault('ValidationError')); return; }
              run.expected.options = options; append(0);
            } else if (action === 'cleanup') cleanup();
            else if (action === 'reset') {
              transaction('reset', 'readwrite', function (tx, request) {
                request(tx.objectStore('catalogMeta').clear());
                request(tx.objectStore('catalogEntries').clear());
                request(tx.objectStore('appState').delete('capacity'));
              }, function () {
                run.expected.counts = [0, 0];
                run.expectEmpty = true;
                afterWrite(function () { reopen(function () { verify(function () { finish('verified'); }); }); });
              });
            } else {
              transaction('intentional-abort', 'readwrite', function (tx, request) {
                request(tx.objectStore('catalogEntries').put(record('g1', 0, options.size)));
                request(tx.objectStore('catalogMeta').clear());
                request(tx.objectStore('appState').delete('capacity'));
              }, function () { afterWrite(function () { reopen(function () { verify(function () { finish('verified-abort'); }); }); }); }, true);
            }
      }
      open(action === 'append', acquire);
    }
    return { run: run, cancel: function () { if (active) active.stop(); }, busy: function () { return busy; },
      databaseName: name };
  }
  return { create: create, record: record, group: group, checkOptions: checkOptions, indexes: INDEXES };
}));
