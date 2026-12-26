try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("catalog-repository"); } catch (streamxTraceIgnored) {}
/* ES5 offline catalog repository. Loading this module performs no I/O. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./catalog'), require('./m3u-parser'), require('./idb-store'), root);
  else root.StreamXRepository = factory(root.StreamXCatalog, root.StreamXM3U, root.StreamXIDBStore, root);
}(this, function (Catalog, Parser, Store, root) {
  'use strict';
  var MAX = 9007199254740991, serial = 0;
  function integer(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n >= 0 && n <= MAX; }
  function typeValid(t) { return t === 'live' || t === 'movies' || t === 'series'; }
  function string(s) { return typeof s === 'string' && s.length > 0; }
  function sourceUrl(s) { return string(s) && !!s.trim() && !/[\r\n]/.test(s); }
  function emptyCounts() { return { live: 0, movies: 0, series: 0 }; }
  function sum(c) { return c && c.live + c.movies + c.series; }
  function countsEqual(a, b) { return a && b && a.live === b.live && a.movies === b.movies && a.series === b.series; }
  // Storage/connection failures do not establish corruption and must not move the
  // active pointer backwards. Only proven content/metadata failures allow recovery.
  function integrityFailure(e) {
    return e && (/^CATALOG_/.test(e.code) || e.code === 'REPO_CATALOG_INVALID' || e.code === 'REPO_COUNT_MISMATCH' ||
      e.code === 'REPO_GROUPS_INVALID' || e.code === 'REPO_DUPLICATE_INVALID');
  }
  function auditStorageState(e) {
    var code=e&&e.code;
    if(['REPO_IDB_UNAVAILABLE','REPO_OPEN_FAILED','REPO_OPEN_BLOCKED','REPO_OPEN_TIMEOUT','REPO_OPEN_PENDING',
        'REPO_CLOSED','REPO_NOT_OPEN','REPO_SCHEMA_UNSUPPORTED','REPO_VERSION_UNSUPPORTED'].indexOf(code)>=0)
      return {status:'storage-unavailable',retryable:false};
    if(['REPO_STORAGE_FAILED','REPO_TRANSACTION_ABORTED','REPO_TRANSACTION_FAILED','REPO_TRANSACTION_TIMEOUT',
        'REPO_VERSION_CHANGED'].indexOf(code)>=0)
      return {status:'storage-error',retryable:code!=='REPO_VERSION_CHANGED'};
    return {status:'storage-error',retryable:false};
  }
  function validCounts(c) { return c && integer(c.live) && integer(c.movies) && integer(c.series); }
  function metaKey(id) { return ['catalog', id]; }
  function groupKey(id, type, group) { return ['group', id, type, group]; }
  function summary(m) { return { catalogId: m.catalogId, formatVersion: m.formatVersion, count: m.committedCount,
    counts: m.counts, groupCounts: m.groupCounts, revision: m.revision, syncedAt: m.syncedAt }; }
  function sameState(a, b) {
    if (!a || !b) return !a && !b;
    return a.catalogId === b.catalogId && a.previousCatalogId === b.previousCatalogId && a.activePlaylistUrl === b.activePlaylistUrl && a.revision === b.revision;
  }
  function create(options) {
    options = options || {};
    var range = options.keyRange || root.IDBKeyRange;
    var now = options.now || Date.now;
    var schedule = options.setTimeout || setTimeout, unschedule = options.clearTimeout || clearTimeout;
    var leaseMs = options.leaseMs || 120000, downloadMs = options.downloadTimeoutMs || 60000;
    var resetting = false, auditEpoch = 0, provisional = null, resetDiagnostic = null;
    var maintenance = false, maintenanceReady = false, maintenanceResult, maintenanceWaiters = [], mutations = 0, writes = 0, reads = [];
    var op = null, fresh = false, verified = null, bulkUnavailable = false;
    var smallWrites = false, lastSync = null, storageReport = newReport('idle');
    // Tokens of finished local owners whose lease delete failed or whose
    // transaction outcome was uncertain. Only these may be taken over before
    // expiry; leases of any other owner keep the full expiry protection.
    var orphanTokens = {}, info = null, infoDeadlineMs = options.storageInfoDeadlineMs || 20000;
    // Set while a readwrite outcome is uncertain and until the persisted state
    // has been re-read afterwards. Mutations stay fenced the whole time.
    var recovery = null, recoveryFailure = null;
    var driver = Store.create({ indexedDB: options.indexedDB || root.indexedDB, timeoutMs: options.timeoutMs, terminalGraceMs: options.terminalGraceMs,
      setTimeout: schedule, clearTimeout: unschedule, now: now, metrics: options.metrics,
      onUncertain: function () { verified = null; provisional = null; if (!recovery) recovery = { outcome: null, running: false, waiting: false }; },
      onSettled: function (outcome) {
        verified = null; provisional = null;
        if (recovery && recovery.outcome !== 'committed') recovery.outcome = outcome;
        reconcile();
      },
      onVersionChange: function () { verified = null; fresh = false; if (op) cancel(op, 'REPO_VERSION_CHANGED'); } });
    var nativeRun = driver.run;
    driver.run = function (names, mode, body, callback, runOptions) {
      if (mode !== 'readwrite') {
        var read = { handle: null }, completed = false;
        reads.push(read);
        var handle = nativeRun(names, mode, body, function (e, result) {
          completed = true;
          var index = reads.indexOf(read);
          if (index >= 0) reads.splice(index, 1);
          callback(e, result);
        }, runOptions);
        if (!completed) read.handle = handle;
        return handle;
      }
      writes += 1;
      return nativeRun(names, mode, body, function (e, result) {
        writes -= 1;
        callback(e, result);
      }, runOptions);
    };
    function mutation(fn) {
      return function () {
        var args = Array.prototype.slice.call(arguments), callback = args[args.length - 1];
        if (maintenance) { callback(err('REPO_MAINTENANCE')); return; }
        mutations += 1;
        args[args.length - 1] = function () {
          mutations -= 1;
          callback.apply(null, arguments);
        };
        return fn.apply(null, args);
      };
    }
    function enterMaintenance(callback) {
      if (maintenance) {
        if (maintenanceReady) callback(maintenanceResult);
        else maintenanceWaiters.push(callback);
        return;
      }
      if (op || resetting || mutations || writes) { callback(err('REPO_SYNC_BUSY')); return; }
      if (driver.uncertain() || recovery) { callback(err('REPO_STORAGE_UNCERTAIN')); return; }
      maintenance = true;
      maintenanceWaiters.push(callback);
      auditEpoch += 1; provisional = null; verified = null; fresh = false;
      var setup = true, settled = false;
      function finish() {
        if (setup || !settled) return;
        maintenanceReady = true;
        var list = maintenanceWaiters, i;
        maintenanceWaiters = [];
        for (i = 0; i < list.length; i += 1) {
          try { list[i](maintenanceResult); } catch (ignore) { /* Independent waiters. */ }
        }
      }
      driver.quiesce(function (error) { maintenanceResult = error || null; settled = true; finish(); });
      try {
        reads.slice().forEach(function (read) { if (read.handle) read.handle.abort(); });
        stopInfo();
      } finally { setup = false; finish(); }
    }
    function newReport(phase) { return { phase: phase, code: 'OK', removedGenerations: 0, removedRecords: 0, cleanupIncomplete: false, quotaBytes: null, usedBytes: null,
      failure: null, cleanupFailure: null, releaseFailure: null, leaseReleased: null, acquire: null }; }
    function detail(e, phase) {
      if (!e) return null;
      return { code: e.code, nativeName: e.nativeName || null, phase: phase || null, subphase: e.subphase || null, store: e.store || null,
        elapsedMs: typeof e.elapsedMs === 'number' ? e.elapsedMs : null, outcome: e.outcome || null };
    }
    function step(e, name) { e = clean(e); if (!e.subphase && name) e.subphase = name; return e; }
    function orphan(token) { orphanTokens[token] = true; }
    function measure(action,phase,handle,counts) { try { if(options.metrics)return action==='begin'?options.metrics.begin(phase):options.metrics.end(handle,phase,counts); } catch(ignore) {} }
    function phaseStart() { try { return now(); } catch(ignore) { return null; } }
    function phaseEnd(phase,start,failed) {
      try { if(options.metrics && options.metrics.observe) options.metrics.observe(phase,start===null?null:now()-start,failed?'error':'ok'); } catch(ignore) {}
    }
    function elapsedSince(start) { try { return start === null ? null : Math.max(0, now() - start); } catch(ignore) { return null; } }
    function beginAcquireDiagnostic(owner) {
      var diagnostic = { open: 'pending', openMs: null, openError: null, read: 'pending', readMs: null, put: 'not-started',
        putMs: null, requestError: null, transactionError: null, nativeTerminal: null };
      owner.acquireDiagnostic = diagnostic;
      owner.openStarted = phaseStart();
      storageReport.acquire = diagnostic;
    }
    function finishOpenDiagnostic(owner, error) {
      var diagnostic = owner.acquireDiagnostic;
      if (!diagnostic) return;
      diagnostic.open = error ? 'error' : 'ok';
      diagnostic.openMs = elapsedSince(owner.openStarted);
      diagnostic.openError = error ? detail(error, 'open') : null;
    }
    function err(code) { return Store.error(code); }
    function clean(e) { return Store.safeError(e); }
    function init(callback) {
      if (!range || !Catalog || !Parser || !integer(leaseMs) || !integer(downloadMs) || leaseMs <= Math.max(downloadMs,options.timeoutMs || 15000) || downloadMs < 1) { callback(err('REPO_OPTIONS_INVALID')); return; }
      driver.open(function (e, info) { if (!e) fresh = info.fresh; callback(e, e ? null : { fresh: fresh, schemaVersion: Store.VERSION, formatVersion: Catalog.FORMAT_VERSION }); });
    }
    function run(owner, names, mode, body, callback, publication, runOptions) {
      if (owner && (owner.done || owner.finishing)) return;
      if (owner && owner.cancelCode) { fail(owner, err(owner.cancelCode)); return; }
      var completed = false;
      var handle = driver.run(names, mode, body, function (e, result) {
        completed = true;
        if (e && owner) e = step(e, owner.step);
        if (e && e.outcome === 'uncertain') { verified = null; provisional = null; if (owner && owner.token) orphan(owner.token); }
        if (owner) {
          owner.tx = null;
          if (owner.done || owner.finishing) return;
          if (!e && publication) owner.published = true;
          if (owner.cancelCode && !owner.published) e = err(owner.cancelCode);
        }
        callback(e, result);
      }, runOptions);
      if (owner && !completed) owner.tx = handle;
    }
    function lease(api, owner, callback) {
      api.request(api.store('appState').get('syncLease'), function (l) {
        if (!l || l.token !== owner.token || l.expiresAt <= now()) { api.fail(err('REPO_LEASE_LOST')); return; }
        l.expiresAt = now() + leaseMs;
        api.request(api.store('appState').put(l), function () { callback(l); });
      });
    }
    function progress(owner, phase, count) {
      owner.progress = { phase: phase, entries: count || 0 };
      if (owner.onProgress) owner.onProgress({ phase: phase, entries: count || 0 });
    }
    function mirror(url) {
      if (!options.mirror) return null;
      try { options.mirror.setItem('streamx_playlist_url', url); return null; }
      catch (ignore) { return 'REPO_MIRROR_WRITE_FAILED'; }
    }
    function release(owner, callback) {
      driver.run(['appState'], 'readwrite', function (api) {
        api.request(api.store('appState').get('syncLease'), function (l) {
          if (l && l.token === owner.token) api.store('appState').delete('syncLease');
        });
      }, function (e) {
        // A failed release leaves our own lease behind; the next local
        // acquisition may replace exactly that token instead of waiting.
        if (e) { e = step(e, 'release'); orphan(owner.token); }
        else delete orphanTokens[owner.token];
        storageReport.leaseReleased = !e;
        storageReport.releaseFailure = detail(e, 'release');
        callback(e);
      });
    }
    // After every late native outcome, re-read and fully validate the persisted
    // active pair before lifting the fence, rewrite the mirror from persisted
    // state and tell the application what is actually stored. The callback
    // owner of the uncertain operation is always answered first.
    function reconcile() {
      if (!recovery || recovery.running || driver.uncertain()) return;
      if (op || resetting) {
        if (!recovery.waiting) { recovery.waiting = true; schedule(function () { if (recovery) recovery.waiting = false; reconcile(); }, 25); }
        return;
      }
      var current = recovery; current.running = true;
      function done(bad, pair) {
        current.running = false;
        if (recovery !== current || driver.uncertain()) return;
        if (bad) bad = step(bad, 'reconcile');
        var known = !bad || bad.code === 'REPO_ACTIVE_INVALID', result = null;
        if (!known) { recoveryFailure = detail(bad, 'reconcile'); }
        else {
          recovery = null; recoveryFailure = null;
          if (!bad) result = { outcome: current.outcome, catalog: pair ? summary(pair.metadata) : null, activeUrl: pair ? pair.state.activePlaylistUrl : null,
            warning: (pair ? mirror(pair.state.activePlaylistUrl) : null) || (pair && pair.warning) || null };
        }
        if (options.onReconciled) { try { options.onReconciled(bad || null, result); } catch (ignore) { /* Application hook only. */ } }
      }
      init(function (e) { if (e) done(e); else active(null, done); });
    }
    function fenced() { if (!driver.uncertain() && !recovery) return false; reconcile(); return true; }
    function fail(owner, e) {
      if (owner.done || owner.finishing) return;
      owner.finishing = true;
      if (owner.timer !== null) unschedule(owner.timer);
      if (owner.parser) owner.parser.cancel();
      // Failed staging must not occupy the quota until the next successful sync.
      // A separate cleanup capability retains the lease, but cannot publish or
      // inherit the cancelled operation's callbacks. Every delete rechecks guards.
      // The first failure is reported; cleanup and release failures are kept
      // separately and never replace it.
      var original = step(e, owner.step), phase = owner.progress ? owner.progress.phase : storageReport.phase;
      var cleaner = { failedId:owner.id, token: owner.token, timer: null, step: 'failed-stage-cleanup' };
      function finish(cleanupError) { (owner.leaseAttempted ? release : function (o, next) { next(null); })(owner, function () {
        owner.done = true; if (op === owner) op = null;
        owner.sourceUrl = null;
        owner.prepared = null;
        storageReport.failurePhase = phase;
        owner.progress = { phase: owner.cancelCode ? 'cancelled' : 'error', entries: owner.progress && owner.progress.entries || 0 };
        storageReport.phase = 'failed'; storageReport.code = original.code;
        storageReport.failure = detail(original, phase);
        // Keep a quota failure final. Only the next explicit import uses smaller transactions.
        if (owner.step === 'append' && original.code === 'REPO_QUOTA') smallWrites = true;
        storageReport.cleanupFailure = detail(cleanupError && step(cleanupError, 'failed-stage-cleanup'), phase);
        storageReport.cleanupIncomplete = !!cleanupError || !!owner.cleanupIncomplete;
        if (owner.syncOwner) lastSync = storageReport;
        if (original.code === 'REPO_RETIRE_CONFIRM' && retirement && storageReport.leaseReleased &&
            original.outcome !== 'uncertain') owner.callback(original,{approval:retirement.ticket});
        else owner.callback(original);
      }); }
      // Nothing was staged before the stage transaction was attempted, so there
      // is no failed generation to remove (and possibly no lease to use).
      if (!owner.id || !owner.staged) { finish(null); return; }
      run(cleaner,['appState'],'readwrite',function (api) {
        lease(api,cleaner,function (l) { l.catalogId = null; api.store('appState').put(l); });
      },function (bad) { if (bad) finish(bad); else removeGeneration(cleaner,owner.id,false,function (error) { finish(error); }); });
    }
    function cancel(owner, code) {
      if (owner.done || owner.finishing || owner.published) return;
      owner.cancelCode = code || 'REPO_CANCELLED';
      if (owner.tx) owner.tx.abort();
      else fail(owner, err(owner.cancelCode));
    }
    function snapshot(callback) {
      driver.run(['appState'], 'readonly', function (api) {
        api.request(api.store('appState').get('active'), function (s) { api.result(s || null); });
      }, callback);
    }
    function validMeta(m, id, sealed) {
      if (!m || m.catalogId !== id || m.kind !== 'catalog' || m.status !== (sealed ? 'validating' : 'complete')) throw err('REPO_CATALOG_INVALID');
      if (m.formatVersion !== Catalog.FORMAT_VERSION) throw err('REPO_FORMAT_UNSUPPORTED');
      if (!integer(m.committedCount) || m.committedCount < 1 || m.expectedCount !== m.committedCount || !integer(m.revision) ||
          !validCounts(m.counts) || sum(m.counts) !== m.committedCount || !validCounts(m.groupCounts)) throw err('REPO_CATALOG_INVALID');
      if (!sealed && !sourceUrl(m.committedPlaylistUrl)) throw err('REPO_CATALOG_INVALID');
    }
    function validate(id, sealed, owner, callback, audit, yieldWhenBusy) {
      var measured=measure('begin','catalog.validation'),originalCallback=callback;
      callback=function(e,m){measure('end',e?'error':'ok',entryTime,{records:seen});measure('end',e?'error':'ok',groupTime,{groups:groupTotals.live+groupTotals.movies+groupTotals.series});measure('end',e?'error':'ok',measured,{records:seen});originalCallback(e,m);};
      var metadata, seen = 0, totals = emptyCounts(), groupTotals = emptyCounts(), groupRecords = 0;
      var entryTime = null, groupTime = null, duplicatePrefix = null, duplicateCount = 0;
      var batchLimit = audit !== undefined ? 50 : 250;
      var groupBatchLimit = audit !== undefined ? 25 : 250;
      function reportAuditSection(kind, entriesRead, groupsRead) {
        if (audit === undefined || typeof options.onAuditSection !== 'function') return;
        options.onAuditSection({kind:kind,entriesRead:entriesRead,groupsRead:groupsRead,totalObjects:entriesRead+groupsRead});
      }
      function part(body, cb) {
        if (audit !== undefined && audit !== auditEpoch) { cb(err('REPO_CANCELLED')); return; }
        run(owner, ['catalogMeta','catalogEntries','appState'], owner ? 'readwrite' : 'readonly', function (api) {
          if (owner) lease(api, owner, function () { body(api); }); else body(api);
        }, cb);
      }
      function yieldAudit(next) {
        if (audit === undefined) { next(); return; }
        if (audit !== auditEpoch) { callback(err('REPO_CANCELLED')); return; }
        schedule(function () {
          if (audit !== auditEpoch) { callback(err('REPO_CANCELLED')); return; }
          if (yieldWhenBusy && yieldWhenBusy()) { schedule(function(){yieldAudit(next);},50); return; }
          next();
        },0);
      }
      part(function (api) {
        api.request(api.store('catalogMeta').get(metaKey(id)), function (m) { validMeta(m, id, sealed); metadata = m; });
      }, function (e) { if (e) callback(e); else { entryTime=measure('begin','catalog.entries');entries(); } });
      function entries() {
        if (audit !== undefined) { yieldAudit(readEntries); return; }
        readEntries();
      }
      function readEntries() {
        var scanned = 0, batchTime = null;
        part(function (api) {
          var store = api.store('catalogEntries');
          var bounds = range.bound([id, seen], [id, MAX]), request;
          function inspect(record) {
            var result = Catalog.validateStored(record, id, seen);
            if (!result.valid) throw err(result.code);
            totals[record.type] += 1; seen += 1; scanned += 1;
          }
          function duplicate(record,next) {
            var prefix = record.stableId.slice(0, record.stableId.lastIndexOf(':') + 1);
            if (duplicatePrefix === prefix) { if (record.duplicateIndex >= duplicateCount) throw err('REPO_DUPLICATE_INVALID'); next(); return; }
            api.request(store.index('byIdentity').count(range.bound([id,prefix],[id,prefix+'\uffff'])), function (n) {
              duplicatePrefix=prefix;duplicateCount=n;if (record.duplicateIndex >= n) throw err('REPO_DUPLICATE_INVALID'); next();
            });
          }
          // Optional Chrome 48+ API, bounded to the same 250-record transaction.
          // Every record/duplicate/group check is retained. Old Samsung runtimes
          // without getAll (or synchronously rejecting it) keep the IDB-1 cursor.
          if (options.bulkValidation !== false && !bulkUnavailable && typeof store.getAll === 'function') {
            try { request = store.getAll(bounds,batchLimit); }
            catch (e) { if (e && e.name === 'NotSupportedError') bulkUnavailable=true; else throw e; }
            if (request) {
              batchTime=measure('begin','catalog.bulk');
              api.request(request,function (rows) {
                if (!Array.isArray(rows) || rows.length>batchLimit) throw err('REPO_CATALOG_INVALID');
                function consume(at) {
                  while (at<rows.length) {
                    var record=rows[at++];inspect(record);
                    if (record.duplicateIndex>0) { duplicate(record,function () { consume(at); });return; }
                  }
                }
                consume(0);
              });
              return;
            }
          }
          batchTime=measure('begin','catalog.cursor');
          api.request(store.openCursor(bounds), function (cursor) {
            if (!cursor) return;
            var record=cursor.value;inspect(record);
            function next() { if (scanned < batchLimit) cursor.continue(); }
            if (record.duplicateIndex>0) duplicate(record,next); else next();
          });
        }, function (e) {
          measure('end',e?'error':'ok',batchTime,{records:scanned});
          reportAuditSection('entries',scanned,0);
          if (e) { callback(e); return; }
          if (scanned === batchLimit) { if(audit!==undefined)schedule(entries,0);else entries(); return; }
          if (seen !== metadata.committedCount || !countsEqual(totals, metadata.counts)) { callback(err('REPO_COUNT_MISMATCH')); return; }
          measure('end','ok',entryTime,{records:seen});entryTime=null;groupTime=measure('begin','catalog.groups');
          groups(0, -1);
        });
      }
      function groups(typeIndex, after) {
        var type = ['live','movies','series'][typeIndex];
        if (!type) {
          if (groupRecords !== seen || !countsEqual(groupTotals, metadata.groupCounts)) { callback(err('REPO_GROUPS_INVALID')); return; }
          callback(null, metadata); return;
        }
        if (audit !== undefined) { yieldAudit(function () { readGroups(typeIndex,after); }); return; }
        readGroups(typeIndex,after);
      }
      function readGroups(typeIndex, after) {
        var type = ['live','movies','series'][typeIndex];
        var scanned = 0, last = after, groupObjects = 0, entryObjects = 0;
        part(function (api) {
          api.request(api.store('catalogMeta').index('byGroupOrder').openCursor(range.bound([id,type,after],[id,type,MAX],true,false)), function (cursor) {
            if (!cursor) return;
            var g = cursor.value;
            groupObjects += 1;
            if (g.kind !== 'group' || g.catalogId !== id || g.type !== type || !string(g.groupId) || !integer(g.count) || g.count < 1 || !integer(g.firstSequence)) throw err('REPO_GROUPS_INVALID');
            var groupRange = range.bound([id,type,g.groupId,0],[id,type,g.groupId,MAX]);
            var index = api.store('catalogEntries').index('byGroup');
            api.request(index.count(groupRange), function (n) {
              if (n !== g.count) throw err('REPO_GROUPS_INVALID');
              api.request(index.openCursor(groupRange), function (first) {
                if (first) entryObjects += 1;
                if (!first || first.value.sequence !== g.firstSequence || first.value.group !== g.name || first.value.groupId !== g.groupId ||
                    JSON.stringify(g.key) !== JSON.stringify(groupKey(id,type,g.groupId))) throw err('REPO_GROUPS_INVALID');
                groupRecords += n; groupTotals[type] += 1; scanned += 1; last = g.firstSequence;
                if (scanned < groupBatchLimit) cursor.continue();
              });
            });
          });
        }, function (e) {
          reportAuditSection('groups',entryObjects,groupObjects);
          if (e) callback(e);
          else if (scanned === groupBatchLimit) groups(typeIndex,last);
          else groups(typeIndex+1,-1);
        });
      }
    }
    function active(owner, callback, attempts) {
      // Rechecking for a manual sync must not invalidate an existing RAM proof
      // and make every concurrent UI read launch another whole-catalog scan.
      // Cold/public getActive still forces full validation; proven failure below
      // immediately revokes the proof. A persisted marker never creates one.
      if (!owner) { verified = null; provisional = null; }
      var pointerTime=measure('begin','catalog.pointer');
      snapshot(function (e, state) {
        measure('end',e?'error':'ok',pointerTime);
        if (e) { callback(e); return; }
        if (!state) { verified=null;callback(null, null); return; }
        if (!string(state.catalogId)) { verified=null;callback(err('REPO_ACTIVE_INVALID')); return; }
        validate(state.catalogId, false, owner, function (bad, metadata) {
          if (!bad && metadata.committedPlaylistUrl === state.activePlaylistUrl && integer(state.revision) && state.revision > 0 &&
              (state.previousCatalogId === null || string(state.previousCatalogId))) {
            snapshot(function (e2, latest) {
              if (e2) callback(e2);
              else if (!sameState(latest,state)) { if (!attempts) active(owner,callback,1); else callback(err('REPO_ACTIVE_CHANGED')); }
              else { verified = { id: state.catalogId, revision: metadata.revision }; if(provisional&&provisional.id===state.catalogId)provisional=null; callback(null, { state: state, metadata: metadata }); }
            });
            return;
          }
          verified=null;
          if (bad && !integrityFailure(bad)) { callback(bad); return; }
          if (!string(state.previousCatalogId)) { callback(err('REPO_ACTIVE_INVALID')); return; }
          validate(state.previousCatalogId, false, owner, function (previousError, previous) {
            if (previousError) { callback(integrityFailure(previousError) ? err('REPO_ACTIVE_INVALID') : previousError); return; }
            run(owner, ['appState','catalogMeta'], 'readwrite', function (api) {
              function restore() {
                api.request(api.store('appState').get('active'), function (latest) {
                  if (!sameState(latest,state)) throw err('REPO_ACTIVE_CHANGED');
                  var restored = { key: 'active', catalogId: previous.catalogId, previousCatalogId: null,
                    activePlaylistUrl: previous.committedPlaylistUrl, revision: (integer(state.revision) ? state.revision : 0) + 1 };
                  api.request(api.store('appState').put(restored), function () { api.result(restored); });
                });
              }
              if (owner) lease(api,owner,restore); else {
                api.request(api.store('appState').get('syncLease'), function (l) { if (l && l.expiresAt > now()) throw err('REPO_SYNC_BUSY'); restore(); });
              }
            }, function (e3, restored) {
              if (e3) { callback(e3); return; }
              verified = { id: previous.catalogId, revision: previous.revision };provisional=null;
              callback(null, { state: restored, metadata: previous, recovered: true, warning: mirror(restored.activePlaylistUrl) });
            });
          });
        });
      });
    }
    function ensureActive(callback) {
      init(function (e) {
        if (e) { callback(e); return; }
        snapshot(function (e2, s) {
          if (e2) callback(e2);
          else if (!s) callback(err('REPO_NO_CATALOG'));
          else if ((verified && verified.id === s.catalogId) || (provisional && provisional.id === s.catalogId)) callback(null, s);
          else active(null,function (e3, pair) { callback(e3, pair && pair.state); });
        });
      });
    }
    function pairInTransaction(api, state, callback) {
      api.request(api.store('appState').get('active'), function (s) {
        if (!sameState(s,state)) throw err('REPO_STALE_PAGE');
        if (!s || !integer(s.revision) || s.revision < 1 || (s.previousCatalogId !== null && !string(s.previousCatalogId))) throw err('REPO_ACTIVE_INVALID');
        api.request(api.store('catalogMeta').get(metaKey(s.catalogId)), function (m) {
          validMeta(m,s.catalogId,false);
          if (m.committedPlaylistUrl !== s.activePlaylistUrl) throw err('REPO_ACTIVE_INVALID');
          callback(s,m);
        });
      });
    }
    function cachedPair(callback) {
      snapshot(function (e,s) {
        if (e || !s) { callback(e,null); return; }
        var proof=verified&&verified.id===s.catalogId?verified:provisional&&provisional.id===s.catalogId?provisional:null;
        if (!proof) { active(null,callback); return; }
        driver.run(['appState','catalogMeta'],'readonly',function (api) {
          pairInTransaction(api,s,function (state,m) {
            if (m.revision !== proof.revision) throw err('REPO_STAGE_CHANGED');
            api.result({ state: state, metadata: m });
          });
        },function (bad,pair) { if (bad) { verified = null; active(null,callback); } else callback(null,pair); });
      });
    }
    // A prepared view is available only through the temporary validated candidate
    // capability. Public readers continue to follow the active pointer exclusively.
    function viewRead(context, body, callback) {
      if (resetting) { callback(err('REPO_RESET_IN_PROGRESS')); return; }
      if (context) {
        if (context.owner.done || context.owner.finishing || context.owner.published) { callback(err('REPO_PREVIEW_CLOSED')); return; }
        driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          api.request(api.store('appState').get('syncLease'),function (l) {
            if (!l || l.token !== context.owner.token || l.expiresAt <= now()) throw err('REPO_LEASE_LOST');
            api.request(api.store('catalogMeta').get(metaKey(context.id)),function (m) {
              validMeta(m,context.id,true);
              if (m.revision !== context.revision) throw err('REPO_STAGE_CHANGED');
              body(api,{ catalogId: context.id },m);
            });
          });
        },function (e,result) {
          if (context.owner.done || context.owner.finishing || context.owner.published) callback(err('REPO_PREVIEW_CLOSED'));
          else callback(e,result);
        });
      } else if (verified) {
        // A RAM proof exists only after a full validation in this process.
        // Read pointer, metadata and requested rows in one consistent native
        // transaction instead of a separate preliminary snapshot transaction.
        // This is NOT a persisted startup fast path.
        var proof=verified;
        driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          api.request(api.store('appState').get('active'),function (s) {
            if (!s || s.catalogId !== proof.id) throw err('REPO_REVALIDATE');
            if (!integer(s.revision) || s.revision < 1 || (s.previousCatalogId !== null && !string(s.previousCatalogId))) throw err('REPO_ACTIVE_INVALID');
            api.request(api.store('catalogMeta').get(metaKey(s.catalogId)),function (m) {
              validMeta(m,s.catalogId,false);
              if (m.revision !== proof.revision) throw err('REPO_REVALIDATE');
              if (m.committedPlaylistUrl !== s.activePlaylistUrl) throw err('REPO_ACTIVE_INVALID');
              body(api,s,m);
            });
          });
        },function (e,result) { if (e && e.code === 'REPO_REVALIDATE') { verified=null;viewRead(null,body,callback); } else callback(e,result); });
      } else ensureActive(function (e,state) {
        if (e) { callback(e); return; }
        driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          pairInTransaction(api,state,function (s,m) { body(api,s,m); });
        },callback);
      });
    }
    function lookup(kind, input, callback, context) {
      input = input || {};
      if ((kind === 'group' && (!typeValid(input.type) || !string(input.groupId))) || (kind === 'entry' && !string(input.stableId))) { callback(err('REPO_QUERY_INVALID')); return; }
      viewRead(context,function (api,s) {
        if (input.catalogId && input.catalogId !== s.catalogId) throw err('REPO_STALE_PAGE');
        var request = kind === 'group' ? api.store('catalogMeta').get(groupKey(s.catalogId,input.type,input.groupId)) :
          api.store('catalogEntries').index('byIdentity').get([s.catalogId,input.stableId]);
        api.request(request,function (v) {
          if (!v) { api.result(null); return; }
          if (kind === 'entry') {
            var check = Catalog.validateStored(v,s.catalogId,v.sequence);
            if (!check.valid) throw err(check.code);
            api.result(v);
          } else {
            if (v.kind !== 'group' || v.count < 1 || v.catalogId !== s.catalogId) throw err('REPO_GROUPS_INVALID');
            api.result({ id: v.groupId, name: v.name, type: v.type, count: v.count, firstSequence: v.firstSequence });
          }
        });
      },callback);
    }
    function page(options, callback, groupList, context) {
      options = options || {};
      var limit = options.limit === undefined ? 250 : options.limit;
      var after = options.afterSequence === undefined ? -1 : options.afterSequence;
      var scanLimit = options.scanLimit === undefined ? 1000 : options.scanLimit;
      if (!typeValid(options.type) || !integer(limit) || limit < 1 || limit > 250 || !(after === -1 || (integer(after) && after < MAX)) ||
          !integer(scanLimit) || scanLimit < 1 || scanLimit > 1000 || (options.search !== undefined && typeof options.search !== 'string') ||
          (options.groupId !== undefined && options.groupId !== null && typeof options.groupId !== 'string')) { callback(err('REPO_QUERY_INVALID')); return; }
      viewRead(context,function (api,s) {
            if (options.catalogId && options.catalogId !== s.catalogId) throw err('REPO_STALE_PAGE');
            var index, keyRange;
            if (groupList) {
              index = api.store('catalogMeta').index('byGroupOrder');
              keyRange = range.bound([s.catalogId,options.type,after],[s.catalogId,options.type,MAX],true,false);
            } else if (options.groupId !== undefined && options.groupId !== null) {
              index = api.store('catalogEntries').index('byGroup');
              keyRange = range.bound([s.catalogId,options.type,options.groupId,after],[s.catalogId,options.type,options.groupId,MAX],true,false);
            } else {
              index = api.store('catalogEntries').index('byType');
              keyRange = range.bound([s.catalogId,options.type,after],[s.catalogId,options.type,MAX],true,false);
            }
            var result = { catalogId: s.catalogId, items: [], scanned: 0, afterSequence: after, done: false };
            var q = (options.search || '').toLowerCase();
            api.result(result);
            // Sparse searches avoid a JS callback per non-match. Preserve cursor pagination.
            if(q&&!groupList&&typeof index.getAll==='function'){
              var chunk=function(){
                var start=[s.catalogId,options.type],request;
                if(options.groupId!==undefined&&options.groupId!==null)start.push(options.groupId);
                var bounds=range.bound(start.concat(result.afterSequence),start.concat(MAX),true,false);
                var size=Math.min(100,scanLimit-result.scanned+1);
                try { request=index.getAll(bounds,size); }
                catch(e){if(e.name!=='NotSupportedError')throw e;api.request(index.openCursor(bounds),walk);return;}
                api.request(request,function(rows){
                  if(!Array.isArray(rows)||rows.length>size)throw err('REPO_QUERY_INVALID');
                  for(var i=0;i<rows.length;i++){
                    if(result.items.length===limit||result.scanned===scanLimit)return;
                    var row=rows[i];
                    if(!row||row.type!==options.type||!(row.sequence>result.afterSequence))throw err('REPO_QUERY_INVALID');
                    accept(row);
                  }
                  if(rows.length<size)result.done=true;else chunk();
                });
              };
              chunk();return;
            }
            api.request(index.openCursor(keyRange),walk);
            function walk(cursor) {
                if (!cursor) { result.done = true; return; }
                // One cursor lookahead detects the end without counting the entire
                // remaining index range again for every page. Do not consume it.
                if (result.items.length === limit || result.scanned === scanLimit) return;
                accept(cursor.value);cursor.continue();
            }
            function accept(value){
                result.scanned += 1;
                result.afterSequence = groupList ? value.firstSequence : value.sequence;
                if (!groupList) {
                  var check = Catalog.validateStored(value,s.catalogId,value.sequence);
                  if (!check.valid) throw err(check.code);
                  if (!q || value.searchName.indexOf(q) >= 0 || value.searchGroup.indexOf(q) >= 0) result.items.push(value);
                } else {
                  if (value.kind !== 'group' || value.type !== options.type || !string(value.groupId) || !string(value.name) || !integer(value.count) || value.count < 1 || !integer(value.firstSequence)) throw err('REPO_GROUPS_INVALID');
                  result.items.push({ id: value.groupId, name: value.name, type: value.type, count: value.count, firstSequence: value.firstSequence });
                }
            }
      },callback);
    }
    function readWindow(o,callback,context) {
      o=o||{};var groups=o.kind==='groups',limit=o.limit===undefined?100:o.limit,scan=o.scanLimit===undefined?1000:o.scanLimit;
      var backwards=o.direction==='prev',anchor=o.anchorSequence===undefined?null:o.anchorSequence;
      if((o.kind!=='entries'&&!groups)||!typeValid(o.type)||['next','prev'].indexOf(o.direction)<0||!integer(limit)||limit<1||limit>250||
       !integer(scan)||scan<1||scan>1000||(anchor!==null&&(!integer(anchor)||anchor>=MAX))||
       (!groups&&!string(o.groupId)&&!(o.globalSearch===true&&typeof o.search==='string'&&o.search.trim()))||
       (o.search!==undefined&&typeof o.search!=='string')){callback(err('REPO_QUERY_INVALID'));return;}
      viewRead(context,function(api,s){
       if(o.catalogId&&o.catalogId!==s.catalogId)throw err('REPO_STALE_PAGE');
       var prefix=groups?[s.catalogId,o.type]:string(o.groupId)?[s.catalogId,o.type,o.groupId]:[s.catalogId,o.type];
       var low=prefix.concat(backwards||anchor===null?-1:anchor),high=prefix.concat(backwards&&anchor!==null?anchor:MAX);
       var index=api.store(groups?'catalogMeta':'catalogEntries').index(groups?'byGroupOrder':string(o.groupId)?'byGroup':'byType');
       var p={catalogId:s.catalogId,items:[],scanned:0,nextAnchor:anchor,done:false,direction:o.direction};api.result(p);
       api.request(index.openCursor(range.bound(low,high,true,backwards&&anchor!==null),backwards?'prev':'next'),function(c){
        if(!c){p.done=true;return;}if(p.items.length===limit||p.scanned===scan)return;
        var v=c.value;p.scanned+=1;p.nextAnchor=groups?v.firstSequence:v.sequence;
        if(groups){if(v.kind!=='group'||!integer(v.count)||v.count<1||!string(v.name)||!string(v.groupId)||!integer(v.firstSequence)||v.catalogId!==s.catalogId||v.type!==o.type)throw err('REPO_GROUPS_INVALID');p.items.push({id:v.groupId,name:v.name,type:v.type,count:v.count,firstSequence:v.firstSequence});}
        else {var valid=Catalog.validateStored(v,s.catalogId,v.sequence);if(!valid.valid)throw err(valid.code);var q=(o.search||'').toLowerCase();if(!q||v.searchName.indexOf(q)>=0||v.searchGroup.indexOf(q)>=0)p.items.push(v);}
        c.continue();
       });
      },function(e,p){if(!e&&backwards)p.items.reverse();callback(e,p);});
    }
    function adjacent(o,callback){
      o=o||{};if(o.type!=='live'||!string(o.groupId)||['next','prev'].indexOf(o.direction)<0){callback(err('REPO_QUERY_INVALID'));return;}
      lookup('entry',o,function(e,entry){if(e||!entry||entry.type!=='live'||entry.groupId!==o.groupId){callback(e||err('REPO_ANCHOR_INVALID'));return;}
       readWindow({kind:'entries',catalogId:entry.catalogId,type:'live',groupId:o.groupId,direction:o.direction,anchorSequence:entry.sequence,limit:1},function(bad,p){callback(bad,bad?null:{catalogId:p.catalogId,item:p.items[0]||null,boundary:!p.items.length});});
      });
    }
    // Bounded primary-key window for an explicitly derived series order. No schema
    // change, no key/URL synthesis; results still belong to the verified active pair.
    function getEntries(input,callback){
      input=input||{};var sequences=input.sequences;
      if(!string(input.catalogId)||!Array.isArray(sequences)||sequences.length>100||!typeValid(input.type)){callback(err('REPO_QUERY_INVALID'));return;}
      for(var i=0;i<sequences.length;i++)if(!integer(sequences[i])){callback(err('REPO_QUERY_INVALID'));return;}
      viewRead(null,function(api,s){
        if(input.catalogId!==s.catalogId)throw err('REPO_STALE_PAGE');
        var result={catalogId:s.catalogId,items:[],scanned:0};api.result(result);
        sequences.forEach(function(sequence,index){api.request(api.store('catalogEntries').get([s.catalogId,sequence]),function(entry){
          if(!entry||entry.type!==input.type||input.groupId&&entry.groupId!==input.groupId)throw err('REPO_ANCHOR_INVALID');
          var valid=Catalog.validateStored(entry,s.catalogId,sequence);if(!valid.valid)throw err(valid.code);
          result.items[index]=entry;result.scanned++;
        });});
      },callback);
    }
    function position(o,callback){
      o=o||{};if(!typeValid(o.type)||!string(o.groupId)||!string(o.stableId)){callback(err('REPO_QUERY_INVALID'));return;}
      viewRead(null,function(api,s){
        if(o.catalogId&&o.catalogId!==s.catalogId)throw err('REPO_STALE_PAGE');
        api.request(api.store('catalogEntries').index('byIdentity').get([s.catalogId,o.stableId]),function(entry){
          if(!entry||entry.type!==o.type||entry.groupId!==o.groupId)throw err('REPO_ANCHOR_INVALID');
          var valid=Catalog.validateStored(entry,s.catalogId,entry.sequence);if(!valid.valid)throw err(valid.code);
          api.request(api.store('catalogMeta').get(groupKey(s.catalogId,o.type,o.groupId)),function(g){
            if(!g||g.kind!=='group'||!integer(g.count)||g.count<1)throw err('REPO_GROUPS_INVALID');
            api.request(api.store('catalogEntries').index('byGroup').count(range.bound([s.catalogId,o.type,o.groupId,-1],[s.catalogId,o.type,o.groupId,entry.sequence])),function(n){
              if(n<1||n>g.count)throw err('REPO_GROUPS_INVALID');api.result({catalogId:s.catalogId,position:n,total:g.count});
            });
          });
        });
      },callback);
    }
    function prepare(owner, proof, input, callback) {
      if (typeof input.prepare !== 'function') { callback(null); return; }
      var answered = false;
      var context = { owner: owner, id: owner.id, revision: proof.revision };
      var preview = {
        metadata: summary(proof),
        readWindow: function(o,cb){readWindow(o,cb,context);},
        getGroups: function (o,cb) { page(o,cb,true,context); },
        query: function (o,cb) { page(o,cb,false,context); },
        getGroup: function (o,cb) { lookup('group',o,cb,context); },
        getById: function (o,cb) { lookup('entry',o,cb,context); }
      };
      owner.timer = schedule(function () { ready(err('REPO_PREPARE_TIMEOUT')); },options.timeoutMs || 15000);
      function ready(e,payload) {
        if (answered || owner.done || owner.finishing) return;
        answered = true; unschedule(owner.timer); owner.timer = null;
        if (e) callback(Store.safeError(e,'REPO_PREPARE_FAILED'));
        else { owner.prepared = payload; callback(null); }
      }
      try { progress(owner,'preparing',proof.committedCount); if (!owner.done && !owner.finishing) input.prepare(preview,ready); }
      catch (e) { ready(e); }
    }
    function acquire(owner, callback) {
      var diagnostic = owner.acquireDiagnostic, readStarted = null;
      owner.leaseAttempted = true;
      run(owner,['appState'],'readwrite',function (api) {
        readStarted = phaseStart();
        api.request(api.store('appState').get('syncLease'),function (l) {
          if (diagnostic) { diagnostic.read = 'ok'; diagnostic.readMs = elapsedSince(readStarted); }
          if (l && l.expiresAt > now() && !orphanTokens[l.token]) throw err('REPO_SYNC_BUSY');
          if (diagnostic) diagnostic.put = 'pending';
          var putStarted = phaseStart();
          owner.putStarted = putStarted;
          api.request(api.store('appState').put({ key: 'syncLease', token: owner.token, expiresAt: now()+leaseMs }),function () {
            if (diagnostic) { diagnostic.put = 'ok'; diagnostic.putMs = elapsedSince(putStarted); }
          }, 'lease-put');
          if (l) api.result(l.token);
        }, 'lease-read');
      },function (e, replaced) {
        if (diagnostic) {
          if (diagnostic.read === 'pending') { diagnostic.read = 'error'; diagnostic.readMs = elapsedSince(readStarted); }
          if (!e && diagnostic.put === 'pending') { diagnostic.put = 'ok'; diagnostic.putMs = elapsedSince(owner.putStarted); }
          else if (e && diagnostic.put === 'pending') { diagnostic.put = 'error'; diagnostic.putMs = elapsedSince(owner.putStarted); }
        }
        if (!e && replaced) delete orphanTokens[replaced];
        callback(e);
      }, false, {
        onRequestError: function (operation, elapsed, error) {
          if (diagnostic) diagnostic.requestError = { operation: operation, elapsedMs: elapsed,
            code: error.code, nativeName: error.nativeName || null, store: error.store || null };
        },
        onNative: function (kind, elapsed, timedOut, late, error) {
          if (!diagnostic) return;
          if (kind === 'error') { diagnostic.transactionError = detail(error, 'acquire'); diagnostic.transactionError.elapsedMs = elapsed; }
          else diagnostic.nativeTerminal = { kind: kind, elapsedMs: elapsed, timedOut: timedOut, late: !!late, error: detail(error, 'acquire') };
        }
      });
    }
    // Single-use approval stays inside this repository instance. The UI never
    // receives a source URL or a serialised marker. A retry revalidates active.
    var retirement = null;
    var lastRemoval = null;
    function clearPendingRetirement(owner, pending, callback) {
      run(owner,['appState'],'readwrite',function (api) {
        api.request(api.store('appState').get('pendingRetirement'),function (current) {
          if (!current || current.catalogId !== pending.catalogId || current.marker !== pending.marker)
            throw err('REPO_CLEANUP_CHANGED');
          api.store('appState').delete('pendingRetirement');
        });
      },callback);
    }
    function resumeRetirement(owner, callback) {
      var pending = null, metadata = null;
      run(owner,['appState','catalogMeta'],'readonly',function (api) {
        api.request(api.store('appState').get('pendingRetirement'),function (record) {
          if (!record) return;
          if (record.key !== 'pendingRetirement' || !string(record.catalogId) || typeof record.marker !== 'string')
            throw err('REPO_CLEANUP_CHANGED');
          pending = record;
          api.request(api.store('catalogMeta').get(metaKey(record.catalogId)),function (m) { metadata = m; });
        });
      },function (readError) {
        if (readError) { callback(readError); return; }
        if (!pending) { callback(null); return; }
        if (!metadata) { clearPendingRetirement(owner,pending,callback); return; }
        try {
          if (JSON.stringify(metadata) !== pending.marker) throw err('REPO_CLEANUP_CHANGED');
          validMeta(metadata,pending.catalogId,false);
          if (metadata.status !== 'complete') throw err('REPO_CLEANUP_CHANGED');
        } catch (validationError) { callback(validationError); return; }
        owner.retired = {id:pending.catalogId,marker:pending.marker};
        removeGeneration(owner,pending.catalogId,false,function (removeError) {
          if (removeError) callback(removeError);
          else clearPendingRetirement(owner,pending,callback);
        },{rows:0,started:now(),batches:0,marker:pending.marker});
      });
    }
    function retirePrevious(owner, pair, callback) {
      resumeRetirement(owner,function (pendingError) {
        if (pendingError) { callback(pendingError); return; }
        retirePreviousReady(owner,pair,callback);
      });
    }
    function retirePreviousReady(owner, pair, callback) {
      if (!pair || !string(pair.state.previousCatalogId)) { callback(null); return; }
      // Manual-sync preflight only: the current active catalog was just fully
      // validated. Atomically detach the obsolete rollback pair before deleting
      // it. The active pair remains intact at every crash/transaction boundary.
      run(owner,['appState','catalogMeta'],'readwrite',function (api) {
        lease(api,owner,function () { pairInTransaction(api,pair.state,function (s,m) {
          if (m.revision !== pair.metadata.revision) throw err('REPO_STAGE_CHANGED');
          var id = s.previousCatalogId;
          if (id === s.catalogId) throw err('REPO_CLEANUP_PROTECTED');
          api.request(api.store('catalogMeta').get(metaKey(id)),function (old) {
            if (!old || old.catalogId !== id || old.status !== 'complete') throw err('REPO_CLEANUP_CHANGED');
            validMeta(old,id,false);
            var fingerprint = JSON.stringify(old);
            if (options.confirmRetirement) {
              var previous = owner.approval;
              if (!previous ||
                  !sameState(previous.state,s) || previous.marker !== fingerprint ||
                  previous.current !== JSON.stringify(m) || previous.url !== owner.sourceUrl) {
                retirement = {state:s, marker:fingerprint, current:JSON.stringify(m),
                  url:owner.sourceUrl, expires:now()+60000, ticket:{}};
                throw err('REPO_RETIRE_CONFIRM');
              }
            }
            owner.retired = {id:id, marker:fingerprint};
            s.previousCatalogId = null; s.revision += 1;
            owner.preflight = s;
            api.store('appState').put({key:'pendingRetirement',catalogId:id,marker:fingerprint});
            api.store('appState').put(s);
          });
        }); });
      },callback);
    }
    function stage(owner, callback) {
      if (!owner.singleCatalog) owner.staged = true;
      run(owner,owner.singleCatalog ? ['appState','catalogMeta','catalogEntries'] : ['appState','catalogMeta'],'readwrite',function (api) {
        lease(api,owner,function (l) {
          api.request(api.store('appState').get('active'),function (s) {
            if (owner.preflight && !sameState(s,owner.preflight)) throw err('REPO_ACTIVE_CHANGED');
            if (owner.singleCatalog && s) throw err('REPO_CATALOG_NOT_EMPTY');
            owner.base = s || null;
            function createStage() {
              owner.staged = true;
              if(!s)api.request(api.store('appState').get('resetSource'),function(reset){
                if(reset)api.request(api.store('appState').get('navigation'),function(n){
                  if(validNavigation(n)&&options.digest)owner.resetNavigation=n;
                });
              });
              l.catalogId = owner.id; api.store('appState').put(l);
              api.store('catalogMeta').add({ key: metaKey(owner.id), kind: 'catalog', catalogId: owner.id, formatVersion: Catalog.FORMAT_VERSION,
                status: 'staging', committedCount: 0, expectedCount: null, counts: emptyCounts(), groupCounts: emptyCounts(), revision: 0 });
            }
            if (!owner.singleCatalog) { createStage(); return; }
            api.request(api.store('catalogMeta').count(),function (metaCount) {
              if (metaCount) throw err('REPO_CATALOG_NOT_EMPTY');
              api.request(api.store('catalogEntries').count(),function (entryCount) {
                if (entryCount) throw err('REPO_CATALOG_NOT_EMPTY');
                lease(api,owner,function (currentLease) {
                  owner.stageLeaseUntil = currentLease.expiresAt;
                  createStage();
                });
              });
            });
          });
        });
      },callback);
    }
    function append(owner, batch, callback) {
      var started=phaseStart();
      run(owner,['appState','catalogMeta','catalogEntries'],'readwrite',function (api) {
        lease(api,owner,function () {
          api.request(api.store('catalogMeta').get(metaKey(owner.id)),function (m) {
            if (!m || m.status !== 'staging') throw err('REPO_STAGE_INVALID');
            var i = 0, changed = Object.create(null), order = [];
            function next() {
              if (i === batch.length) { groups(0); return; }
              var raw = batch[i], sequence = m.committedCount;
              var record = Catalog.encodeRecord(raw,owner.id,sequence,0);
              var prefix = record.stableId.slice(0,-1);
              api.request(api.store('catalogEntries').index('byIdentity').count(range.bound([owner.id,prefix],[owner.id,prefix+'\uffff'])),function (n) {
                if (n) record = Catalog.encodeRecord(raw,owner.id,sequence,n);
                api.request(api.store('catalogEntries').add(record),function () {
                  var saved=owner.resetNavigation;
                  if(saved && saved.type===record.type && navDigest(record.groupId)===saved.groupDigest){
                    owner.matchGroup=record.groupId;
                    if(saved.entryDigest && navDigest(record.stableId)===saved.entryDigest)owner.matchEntry=record;
                  }
                  if (!changed[record.groupId]) { changed[record.groupId] = { record: record, count: 0 }; order.push(record.groupId); }
                  changed[record.groupId].count += 1; m.counts[record.type] += 1; m.committedCount += 1; i += 1; next();
                });
              });
            }
            function groups(at) {
              if (at === order.length) { m.revision += 1; api.store('catalogMeta').put(m); api.result(m.committedCount); return; }
              var change = changed[order[at]], record = change.record;
              var key = groupKey(owner.id,record.type,record.groupId);
              api.request(api.store('catalogMeta').get(key),function (g) {
                if (!g) { g = { key: key, kind: 'group', catalogId: owner.id, type: record.type, groupId: record.groupId,
                  name: record.group, count: 0, firstSequence: record.sequence }; m.groupCounts[record.type] += 1; }
                g.count += change.count;
                api.request(api.store('catalogMeta').put(g),function () { groups(at+1); });
              });
            }
            next();
          });
        });
      },function(e,count){phaseEnd('sync.append',started,!!e);callback(e,count);});
    }
    function navDigest(value) {
      if (typeof options.digest !== 'function' || typeof value !== 'string' || value.length > 65536) throw err('REPO_NAVIGATION_INVALID');
      var valueHash = options.digest(value); if (!/^[a-f0-9]{64}$/.test(valueHash)) throw err('REPO_NAVIGATION_INVALID'); return valueHash;
    }
    function validNavigation(n) {
      return n && n.version === 1 && typeValid(n.type) && string(n.catalogId) && integer(n.groupFirst) &&
        /^[a-f0-9]{64}$/.test(n.groupDigest) && (n.sequence === null || integer(n.sequence)) &&
        (n.entryDigest === null || /^[a-f0-9]{64}$/.test(n.entryDigest)) &&
        (n.seriesDigest === undefined || n.seriesDigest === null || /^[a-f0-9]{64}$/.test(n.seriesDigest)) &&
        ['entry','series','season','episode'].indexOf(n.level) >= 0 && (n.season === null || integer(n.season));
    }
    function navigationValue(state, group, entry, selection) {
      var info=entry&&entry.type==='series'&&typeof options.seriesInfo==='function'?options.seriesInfo(entry):null;
      var seriesDigest=info?navDigest(entry.groupId+'|'+info.key):!entry&&selection.level!=='episode'&&/^[a-f0-9]{64}$/.test(selection.seriesDigest||'')?selection.seriesDigest:null;
      return {key:'navigation',version:1,type:selection.type,catalogId:state.catalogId,
        groupFirst:group.firstSequence,groupDigest:navDigest(group.groupId),sequence:entry?entry.sequence:null,
        entryDigest:entry?navDigest(entry.stableId):null,seriesDigest:seriesDigest,level:entry||seriesDigest?selection.level:'entry',
        season:(entry||seriesDigest)&&integer(selection.season)?selection.season:null,episode:entry&&integer(selection.episode)?selection.episode:null};
    }
    function setSelection(input, callback) {
      input = input || {};
      if (!typeValid(input.type) || !string(input.groupId) || ['entry','series','season','episode'].indexOf(input.level) < 0 ||
          (input.sequence !== null && input.sequence !== undefined && !integer(input.sequence))) { callback(err('REPO_NAVIGATION_INVALID')); return; }
      ensureActive(function (e,s) {
        if (e) { callback(e); return; }
        driver.run(['appState','catalogMeta','catalogEntries'],'readwrite',function (api) {
          pairInTransaction(api,s,function () {
            if (input.catalogId && input.catalogId !== s.catalogId) throw err('REPO_STALE_PAGE');
            api.request(api.store('catalogMeta').get(groupKey(s.catalogId,input.type,input.groupId)),function (g) {
              if (!g || g.kind !== 'group' || g.count < 1) throw err('REPO_GROUP_INVALID');
              function save(entry) { api.store('appState').put(navigationValue(s,g,entry,input)); }
              if (input.sequence === undefined || input.sequence === null) { save(null); return; }
              api.request(api.store('catalogEntries').get([s.catalogId,input.sequence]),function (entry) {
                if (!entry || entry.type !== input.type || entry.groupId !== g.groupId) throw err('REPO_ANCHOR_INVALID');
                var check = Catalog.validateStored(entry,s.catalogId,input.sequence); if (!check.valid) throw err(check.code); save(entry);
              });
            });
          });
        },callback);
      });
    }
    function getSelection(callback) {
      ensureActive(function (e,s) {
        if (e) { callback(e); return; }
        driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          pairInTransaction(api,s,function () {
            api.request(api.store('appState').get('navigation'),function (n) {
              if (!validNavigation(n)) { api.result(null); return; }
              var answer = {type:n.type,groupId:null,groupFirst:0,entry:null,seriesDigest:n.seriesDigest||null,level:n.level,season:n.season,episode:n.episode}; api.result(answer);
              function group() {
                api.request(api.store('catalogMeta').index('byGroupOrder').get([s.catalogId,n.type,n.groupFirst]),function (g) {
                  if (g && g.kind === 'group' && g.count > 0 && navDigest(g.groupId) === n.groupDigest) { answer.groupId=g.groupId;answer.groupFirst=g.firstSequence; }
                });
              }
              if (n.catalogId !== s.catalogId || n.sequence === null || !n.entryDigest) { group(); return; }
              api.request(api.store('catalogEntries').get([s.catalogId,n.sequence]),function (entry) {
                if (entry && entry.type === n.type && Catalog.validateStored(entry,s.catalogId,n.sequence).valid && navDigest(entry.stableId) === n.entryDigest) {
                  answer.entry=entry;answer.groupId=entry.groupId;
                  api.request(api.store('catalogMeta').get(groupKey(s.catalogId,n.type,entry.groupId)),function (g) { if (!g || g.count < 1) { answer.entry=null;answer.groupId=null; } else answer.groupFirst=g.firstSequence; });
                } else group();
              });
            });
          });
        },callback);
      });
    }
    function remapNavigation(api, state, done) {
      api.request(api.store('appState').get('navigation'),function (n) {
        if (!validNavigation(n) || typeof options.digest !== 'function') { done(); return; }
        function choose(oldGroup, nextEntry) {
          function save(g) {
            if (g && g.kind === 'group' && g.count > 0) api.store('appState').put(navigationValue(state,g,nextEntry,n));
            else api.store('appState').delete('navigation');
            done();
          }
          if (nextEntry || oldGroup) {
            api.request(api.store('catalogMeta').get(groupKey(state.catalogId,n.type,nextEntry?nextEntry.groupId:oldGroup.groupId)),function (g) {
              if (g) save(g); else first();
            });
          } else first();
          function first() { api.request(api.store('catalogMeta').index('byGroupOrder').openCursor(range.bound([state.catalogId,n.type,0],[state.catalogId,n.type,MAX])),function (c) { nextEntry=null;save(c&&c.value); }); }
        }
        api.request(api.store('catalogMeta').index('byGroupOrder').get([n.catalogId,n.type,n.groupFirst]),function (oldGroup) {
          if (!oldGroup || navDigest(oldGroup.groupId) !== n.groupDigest) oldGroup=null;
          if (n.sequence === null || !n.entryDigest) { choose(oldGroup,null); return; }
          api.request(api.store('catalogEntries').get([n.catalogId,n.sequence]),function (oldEntry) {
            if (!oldEntry || !Catalog.validateStored(oldEntry,n.catalogId,n.sequence).valid || navDigest(oldEntry.stableId) !== n.entryDigest) { choose(oldGroup,null); return; }
            api.request(api.store('catalogEntries').index('byIdentity').get([state.catalogId,oldEntry.stableId]),function (entry) {
              if (entry && !Catalog.validateStored(entry,state.catalogId,entry.sequence).valid) throw err('REPO_CATALOG_INVALID');
              choose(oldGroup,entry||null);
            });
          });
        });
      });
    }
    // Re-read the sealed candidate after preview preparation. All requests
    // share the transaction that publishes the pointer and canonical URL.
    function publicationScan(api, id, proof, commit) {
      var store = api.store('catalogEntries'), seen = 0, totals = emptyCounts();
      function check(row) {
        if (seen >= proof.committedCount || !Catalog.validateStored(row,id,seen).valid)
          throw err('REPO_STAGE_CHANGED');
        totals[row.type] += 1;
        seen += 1;
      }
      function complete() {
        if (seen !== proof.committedCount || !countsEqual(proof.counts,totals))
          throw err('REPO_STAGE_CHANGED');
        commit();
      }
      function next() {
        var bounds = range.bound([id,seen],[id,MAX]), request;
        if (!bulkUnavailable && options.bulkValidation !== false && typeof store.getAll === 'function') {
          try { request = store.getAll(bounds,50); }
          catch (e) { if (e && e.name === 'NotSupportedError') bulkUnavailable=true; else throw e; }
        }
        if (request) {
          api.request(request,function (rows) {
            if (!Array.isArray(rows) || rows.length > 50) throw err('REPO_STAGE_CHANGED');
            rows.forEach(check);
            if (rows.length === 50) next(); else complete();
          });
          return;
        }
        api.request(store.openCursor(bounds),function (cursor) {
          if (!cursor) { complete(); return; }
          check(cursor.value);
          cursor.continue();
        });
      }
      next();
    }
    function publish(owner, proof, callback) {
      var recheckStart=null, recheckStarted=false, recheckEnded=false;
      run(owner,['appState','catalogMeta','catalogEntries'],'readwrite',function (api) {
        lease(api,owner,function () {
          api.request(api.store('appState').get('active'),function (s) {
            if (!sameState(s || null,owner.base)) throw err('REPO_ACTIVE_CHANGED');
            api.request(api.store('catalogMeta').get(metaKey(owner.id)),function (m) {
              validMeta(m,owner.id,true);
              if (m.revision !== proof.revision || JSON.stringify(m) !== JSON.stringify(proof))
                throw err('REPO_STAGE_CHANGED');
              m.status = 'complete'; m.committedPlaylistUrl = owner.sourceUrl; m.syncedAt = now();
              var nextState = { key: 'active', catalogId: owner.id,
                previousCatalogId: owner.previousValid ? owner.previousValid : null, activePlaylistUrl: owner.sourceUrl,
                revision: owner.base && integer(owner.base.revision) ? owner.base.revision+1 : 1 };
              function activate(){
                api.store('appState').delete('resetSource');
                api.store('catalogMeta').put(m);
                api.store('appState').put(nextState);
                api.result(m);
              }
              function commit(){
                if (options.atomicRecheck) {
                  recheckStarted=true;
                  recheckStart=phaseStart();
                  publicationScan(api,owner.id,proof,function(){phaseEnd('sync.recheck',recheckStart,false);recheckEnded=true;activate();});
                }
                else activate();
              }
              if(owner.matchGroup){
                api.request(api.store('catalogMeta').get(groupKey(owner.id,owner.resetNavigation.type,owner.matchGroup)),function(g){
                  api.store('appState').put(navigationValue(nextState,g,owner.matchEntry,owner.resetNavigation));commit();
                });
              }else remapNavigation(api,nextState,commit);
            });
          });
        });
      },function(e,result){if(recheckStarted&&!recheckEnded)phaseEnd('sync.recheck',recheckStart,true);callback(e,result);},true);
    }
    function sync(input, callback) {
      input = input || {};
      var owner = { token: 'sx-'+now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+(++serial), timer: null,
        sourceUrl: typeof input.sourceUrl === 'string' ? input.sourceUrl.trim() : input.sourceUrl, callback: callback, onProgress: input.onProgress, done: false, finishing: false, published: false, syncOwner: true, singleCatalog: input.singleCatalog === true };
      owner.id = owner.token;
      var job = { cancel: function () { cancel(owner); }, progress: function () { return { phase: owner.progress ? owner.progress.phase : 'initializing', entries: owner.progress ? owner.progress.entries : 0 }; } };
      if (op || resetting) { callback(err('REPO_SYNC_BUSY')); owner.done = true; return job; }
      if (fenced()) { callback(err('REPO_STORAGE_UNCERTAIN')); owner.done = true; return job; }
      if ((input.singleCatalog !== undefined && typeof input.singleCatalog !== 'boolean') ||
          !sourceUrl(owner.sourceUrl) || (typeof input.text !== 'string' && typeof input.load !== 'function')) { callback(err('REPO_INPUT_INVALID')); owner.done = true; owner.sourceUrl = null; return job; }
      if (retirement && retirement.ticket === input.approval && retirement.expires >= now()) owner.approval = retirement;
      retirement = null;
      auditEpoch++;if(provisional)verified=null;provisional=null;op = owner;stopInfo();
      storageReport = newReport('preflight');
      beginAcquireDiagnostic(owner);
      owner.step = 'open';
      init(function (e) {
        finishOpenDiagnostic(owner, e);
        if (owner.done || owner.finishing) return;
        if (e) { fail(owner,e); return; }
        owner.step = 'acquire';
        acquire(owner,function (e2) {
          if (e2) { fail(owner,e2); return; }
          if (owner.singleCatalog) {
            owner.step = 'stage';
            stage(owner,function (stageError) {
              if (stageError) fail(owner,stageError);
              else if (owner.stageLeaseUntil <= now()) fail(owner,err('REPO_LEASE_LOST'));
              else load();
            });
            return;
          }
          owner.step = 'validate-active';
          active(owner,function (e3,pair) {
            if (e3 && e3.code !== 'REPO_ACTIVE_INVALID') { fail(owner,e3); return; }
            owner.previousValid = pair && pair.state.catalogId;
            owner.preflight = pair && pair.state;
            owner.step = 'retire-previous';
            retirePrevious(owner,pair,function (retireError) {
             if (retireError) { fail(owner,retireError); return; }
            owner.step = 'cleanup';
            cleanupOwned(owner,!!pair,function (cleanupError) {
              // Required cleanup failed: do not download or stage another
              // generation on top of the retained ones. The active pair stays.
              if (cleanupError) { if (!owner.cancelCode) owner.cleanupIncomplete = true; fail(owner,cleanupError); return; }
              owner.step = 'stage';
              stage(owner,function (e4) { if (e4) fail(owner,e4); else load(); });
            });
            });
          });
        });
      });
      function load() {
        owner.step = 'download';
        try { progress(owner,'downloading',0); } catch (e) { fail(owner,e); return; }
        if (owner.done || owner.finishing || owner.cancelCode) return;
        var answered = false;
        owner.timer = schedule(function () { if (!answered) { answered = true; fail(owner,err('REPO_DOWNLOAD_TIMEOUT')); } },downloadMs);
        function received(e,text) {
          if (answered || owner.done || owner.finishing) return;
          answered = true; unschedule(owner.timer); owner.timer = null;
          if (e || typeof text !== 'string') { fail(owner,err('REPO_DOWNLOAD_FAILED')); return; }
          try { progress(owner,'parsing',0); } catch (parseProgressError) { fail(owner,parseProgressError); return; }
          if (owner.done || owner.finishing) return;
          owner.step = 'append';
          owner.parser = Parser.parseAsync(text, {
            batchSize: smallWrites ? 50 : 250,
            onBatch: function (batch,p,resume) {
              append(owner,batch,function (bad,count) {
                if (bad) { fail(owner,bad); return; }
                try { progress(owner,'staging',count); } catch (e2) { fail(owner,e2); return; }
                resume();
              });
            },
            onComplete: function (p) {
              owner.parser = null;
              owner.step = 'seal';
              run(owner,['appState','catalogMeta'],'readwrite',function (api) {
                lease(api,owner,function () {
                  api.request(api.store('catalogMeta').get(metaKey(owner.id)),function (m) {
                    if (!m || m.status !== 'staging' || p.entries < 1 || m.committedCount !== p.entries) throw err('REPO_COUNT_MISMATCH');
                    m.status = 'validating'; m.expectedCount = p.entries; m.revision += 1; api.store('catalogMeta').put(m);
                  });
                });
              },function (sealError) {
                if (sealError) { fail(owner,sealError); return; }
                try { progress(owner,'validating',p.entries); } catch (e2) { fail(owner,e2); return; }
                owner.step = 'validate-staged';
                var candidateStarted=phaseStart();
                validate(owner.id,true,owner,function (bad,proof) {
                  phaseEnd('sync.candidate',candidateStarted,!!bad);
                  if (bad) { fail(owner,bad); return; }
                  owner.step = 'prepare';
                  prepare(owner,proof,input,function (prepareError) {
                   if (prepareError) { fail(owner,prepareError); return; }
                   try { progress(owner,'publishing',proof.committedCount); } catch (e2) { fail(owner,e2); return; }
                   owner.step = 'publish';
                   publish(owner,proof,function (publishError,m) {
                    if (publishError) { fail(owner,publishError); return; }
                    verified = { id: m.catalogId, revision: m.revision };
                    owner.finishing = true;
                    var warning = mirror(owner.sourceUrl);
                    release(owner,function (releaseError) {
                      owner.done = true; owner.sourceUrl = null; if (op === owner) op = null;
                      owner.progress = { phase: 'complete', entries: m.committedCount };
                      storageReport.phase = 'complete'; storageReport.code = 'OK';
                      smallWrites = false; lastSync = storageReport;
                      owner.callback(null,{ catalog: summary(m), prepared: owner.prepared, warning: warning || (releaseError ? 'REPO_LEASE_RELEASE_FAILED' : null) });
                      owner.prepared = null;
                    });
                   });
                  });
                });
              });
            },
            onError: function () { if (!owner.finishing && !owner.done) fail(owner,err('REPO_PARSE_FAILED')); }
          });
        }
        try { if (typeof input.text === 'string') received(null,input.text); else input.load(received); }
        catch (ignore) { received(err('REPO_DOWNLOAD_FAILED')); }
      }
      return job;
    }
    // Validate the lease, both protected pointers and the same marker inside
    // every write transaction. No key range ever crosses a catalog boundary.
    function removeGeneration(owner, id, metaPhase, done, removed) {
      removed = removed || {rows:0, started:now(), batches:0};
      var deleted = 0, limit = 250, finished = false;
      run(owner,['appState','catalogMeta','catalogEntries'],'readwrite',function (api) {
        lease(api,owner,function (l) {
          api.request(api.store('appState').get('active'),function (s) {
            if (!string(id) || id === (s && s.catalogId) || id === (s && s.previousCatalogId) ||
                id === l.catalogId) throw err('REPO_CLEANUP_PROTECTED');
            if (owner.preflight && !sameState(s,owner.preflight)) throw err('REPO_ACTIVE_CHANGED');
            if (removed.bound && !sameState(s,removed.active)) throw err('REPO_ACTIVE_CHANGED');
            removed.active = s; removed.bound = true;
            api.request(api.store('catalogMeta').get(metaKey(id)),function (m) {
              if (!m || m.kind !== 'catalog' || m.catalogId !== id ||
                  m.formatVersion !== Catalog.FORMAT_VERSION || !integer(m.revision) ||
                  !integer(m.committedCount) || !validCounts(m.counts) ||
                  sum(m.counts) !== m.committedCount || !validCounts(m.groupCounts) ||
                  ['staging','validating','complete'].indexOf(m.status) < 0 ||
                  (owner.failedId && (m.status === 'complete' || id !== owner.failedId)))
                throw err('REPO_CLEANUP_CHANGED');
              if (m.status !== 'staging') validMeta(m,id,m.status === 'validating');
              var marker = JSON.stringify(m);
              if ((removed.marker && marker !== removed.marker) ||
                  (owner.retired && owner.retired.id === id && owner.retired.marker !== marker))
                throw err('REPO_CLEANUP_CHANGED');
              removed.marker = marker;
              var store = api.store(metaPhase ? 'catalogMeta' : 'catalogEntries');
              var source = metaPhase ? store.index('byCatalog') : store;
              var bounds = metaPhase ? range.only(id) : range.bound([id,0],[id,MAX]);
              var request;
              if (!metaPhase && typeof store.getAllKeys === 'function') {
                try { request = store.getAllKeys(bounds,limit); }
                catch (bad) { if (!bad || bad.name !== 'NotSupportedError') throw bad; }
                if (request) {
                  api.request(request,function (keys) {
                    var i;
                    if (!Array.isArray(keys) || keys.length > limit) throw err('REPO_CLEANUP_CHANGED');
                    for (i=0;i<keys.length;i+=1) {
                      if (!Array.isArray(keys[i]) || keys[i].length !== 2 || keys[i][0] !== id ||
                          !integer(keys[i][1]) || (i && keys[i-1][1] >= keys[i][1]))
                        throw err('REPO_CLEANUP_CHANGED');
                    }
                    if (keys.length) api.request(store.delete(range.bound(keys[0],keys[keys.length-1])),
                      function () { deleted = keys.length; });
                  });
                  return;
                }
              }
              api.request(source.openCursor(bounds),function (cursor) {
                if (!cursor) {
                  if (metaPhase) {
                    api.request(api.store('catalogEntries').openCursor(range.bound([id,0],[id,MAX])),function (left) {
                      if (left) throw err('REPO_CLEANUP_CHANGED');
                      api.request(store.delete(metaKey(id)),function () { finished = true; });
                    });
                  }
                  return;
                }
                if (cursor.value.catalogId !== id) throw err('REPO_CLEANUP_CHANGED');
                if (metaPhase && cursor.value.kind === 'catalog') {
                  if (JSON.stringify(cursor.value) !== marker) throw err('REPO_CLEANUP_CHANGED');
                  cursor.continue(); return;
                }
                api.request(cursor.delete(),function () { deleted += 1; if (deleted < limit) cursor.continue(); });
              });
            });
          });
        });
      },function (e) {
        if (e) { done(e); return; }
        storageReport.removedRecords += deleted;
        if (!metaPhase) { removed.rows += deleted; if (deleted) removed.batches += 1; }
        if (finished) {
          storageReport.removedGenerations += 1;
          lastRemoval = {ms:Math.max(0,now()-removed.started), batches:removed.batches, rows:removed.rows};
          done(null); return;
        }
        removeGeneration(owner,id,metaPhase || deleted < limit,done,removed);
      });
    }
    function cleanupOwned(owner, hasValidActive, callback) {
      var removed = 0;
      function scan(after) {
        var candidates = [], last = after, scanned = 0;
        run(owner,['appState','catalogMeta'],'readwrite',function (api) {
          lease(api,owner,function (l) {
            api.request(api.store('appState').get('active'),function (s) {
              api.request(api.store('catalogMeta').openCursor(range.bound(['catalog',after],['catalog','\uffff'],true,false)),function (c) {
                if (!c) return;
                var m = c.value; last = m.catalogId; scanned += 1;
                if (m.formatVersion === Catalog.FORMAT_VERSION && m.catalogId !== (s && s.catalogId) && m.catalogId !== (s && s.previousCatalogId) && m.catalogId !== l.catalogId &&
                    (m.status === 'staging' || m.status === 'validating' || (hasValidActive && m.status === 'complete' && (!options.confirmRetirement || (owner.retired && owner.retired.id === m.catalogId))))) candidates.push({id:m.catalogId,marker:JSON.stringify(m)});
                if (scanned < 50) c.continue();
              });
            });
          });
        },function (e) {
          if (e) { callback(e); return; }
          cleanNext(0);
          function cleanNext(i) {
            if (i === candidates.length) { if (scanned === 50) scan(last); else orphans(false,''); return; }
            removeGeneration(owner,candidates[i].id,false,function (bad) {
              if (bad) callback(bad); else { removed += 1; cleanNext(i+1); }
            },{rows:0,started:now(),batches:0,marker:candidates[i].marker});
          }
        });
      }
      function orphans(metaPhase, after) {
        var id = null, orphan = false;
        run(owner,['appState','catalogMeta','catalogEntries'],'readwrite',function (api) {
          lease(api,owner,function (l) {
            api.request(api.store('appState').get('active'),function (s) {
              var source = metaPhase ? api.store('catalogMeta').index('byCatalog') : api.store('catalogEntries');
              var keyRange = metaPhase ? range.bound(after,'\uffff',true,false) : range.bound([after,MAX],['\uffff',MAX],true,false);
              api.request(source.openCursor(keyRange),function (cursor) {
                if (!cursor) return;
                id = cursor.value.catalogId;
                if (!string(id) || id <= after) throw err('REPO_CLEANUP_INVALID');
                if (id === (s && s.catalogId) || id === (s && s.previousCatalogId) || id === l.catalogId) return;
                api.request(api.store('catalogMeta').get(metaKey(id)),function (m) { orphan = !m; });
              });
            });
          });
        },function (e) {
          if (e) { callback(e); return; }
          if (!id) { if (!metaPhase) orphans(true,''); else callback(null,{removedGenerations:removed,removedRecords:storageReport.removedRecords}); return; }
          if (!orphan) { orphans(metaPhase,id); return; }
          // Recovery may publish a separately validated replacement. Keep
          // unidentified rows quarantined rather than guessing ownership.
          storageReport.cleanupIncomplete = true;
          orphans(metaPhase,id);
        });
      }
      resumeRetirement(owner,function (retirementError) {
        if (retirementError) callback(retirementError);
        else scan('');
      });
    }
    function startup(callback) {
      var countSpan, span=measure('begin','catalog.consistency');
      function full() { active(null,function(e,p){callback(e,p?{catalog:summary(p.metadata),warning:p.warning}:null);}); }
      driver.run(['catalogMeta','catalogEntries','appState'],'readonly',function(api){
        var settings=api.store('appState'), meta=api.store('catalogMeta');
        api.request(settings.get('active'),function(s){
          if(!s)return;
          pairInTransaction(api,s,function(state,m){
            api.request(settings.get('quarantine'),function(q){if(q&&q.catalogId===s.catalogId)throw err('REPO_REVALIDATE');});
            api.request(settings.get('syncLease'),function(lock){if(lock)throw err('REPO_REVALIDATE');});
            api.request(meta.count(range.bound(['catalog'],['group'],false,true)),function(n){
              if(n!==(state.previousCatalogId?2:1)||state.previousCatalogId===state.catalogId)throw err('REPO_REVALIDATE');
              if(state.previousCatalogId)api.request(meta.get(metaKey(state.previousCatalogId)),function(previous){validMeta(previous,state.previousCatalogId,false);});
            });
            countSpan=measure('begin','catalog.start.counts');
            ['live','movies','series'].forEach(function(type){
              var bounds=range.bound([s.catalogId,type,0],[s.catalogId,type,MAX]);
              api.request(api.store('catalogEntries').index('byType').count(bounds),function(n){if(n!==m.counts[type])throw err('REPO_REVALIDATE');});
              api.request(meta.index('byGroupOrder').count(bounds),function(n){if(n!==m.groupCounts[type])throw err('REPO_REVALIDATE');});
            });
            api.result({state:state,metadata:m});
          });
        });
      },function(e,pair){
        if(countSpan)measure('end',e?'error':'ok',countSpan);
        measure('end',e?'error':'ok',span);
        if(e){
          if(['REPO_REVALIDATE','REPO_CATALOG_INVALID','REPO_ACTIVE_INVALID'].indexOf(e.code)>=0)full();
          else callback(e);
          return;
        }
        if(!pair){callback(null,null);return;}
        var m=pair.metadata;
        provisional={id:m.catalogId,revision:m.revision,activeRevision:pair.state.revision};
        callback(null,{catalog:summary(m),provisional:true});
      });
    }
    function auditStartup(callback, shouldYield) {
      var proof=provisional,id=proof&&proof.id,epoch=++auditEpoch;
      function finish(error,outcome){callback(error,outcome||{status:'complete'});}
      if(!id||op||resetting){finish(null,{status:'cancelled'});return;}
      validate(id,false,null,function(error,metadata){
        if(epoch!==auditEpoch){finish(null,{status:'cancelled'});return;}
        snapshot(function(bad,s){
          if(epoch!==auditEpoch){finish(null,{status:'cancelled'});return;}
          if (bad) { finish(bad,auditStorageState(bad));return; }
          if(!s||s.catalogId!==id||s.revision!==proof.activeRevision){if(provisional===proof)provisional=null;finish(null,{status:'stale'});return;}
          if(bad||error){
            if(!error||!integrityFailure(error)){
              if(error&&error.code==='REPO_CANCELLED'){finish(null,{status:'cancelled'});return;}
              finish(error,auditStorageState(error));return;
            }
            var fenced=false;
            driver.run(['appState'],'readwrite',function(api){
              api.request(api.store('appState').get('active'),function(current){
                if(epoch===auditEpoch&&sameState(s,current)){fenced=true;api.store('appState').put({key:'quarantine',catalogId:id,revision:s.revision,code:error.code});}
              });
            },function(lockError){
              if(epoch!==auditEpoch){finish(null,{status:'cancelled'});return;}
              if(lockError){if(provisional===proof)provisional=null;verified=null;finish(error,{status:'corrupt',quarantined:false,quarantineError:lockError.code||'REPO_STORAGE_FAILED'});return;}
              if(!fenced){if(provisional===proof)provisional=null;finish(null,{status:'stale'});return;}
              if(provisional===proof)provisional=null;verified=null;
              finish(error,{status:'corrupt',quarantined:true});
            });
            return;
          }
          if(provisional===proof)provisional=null;verified={id:id,revision:proof.revision};finish(null,{status:'complete',records:metadata.committedCount});
        });
      },epoch,shouldYield);
    }
    function resetCatalog(callback,onProgress) {
      // Reset never cancels or waits for another mutation; it is refused
      // before any state change so an active sync/cleanup keeps ownership.
      if (resetting || op) { callback(err('REPO_SYNC_BUSY')); return; }
      if (fenced()) { callback(err('REPO_STORAGE_UNCERTAIN')); return; }
      auditEpoch++;if(provisional)verified=null;provisional=null;resetting = true;stopInfo();
      resetDiagnostic = { terminal: 'pending', elapsedMs: null, timedOut: false };
      var diagnostic = resetDiagnostic;
      function report(phase){if(onProgress)onProgress(phase);}
      function finish(error) {
        resetting = false;
        if (!error) { verified = null; fresh = false; }
        else { error = step(error, 'reset'); storageReport = newReport('failed'); storageReport.code = error.code; storageReport.failurePhase = 'reset'; storageReport.failure = detail(error, 'reset'); }
        callback(error);
      }
      init(function (error) {
        if (error) { finish(error); return; }
        report('removing');
        driver.run(['catalogEntries','catalogMeta','appState'],'readwrite',function (api) {
          var state = api.store('appState');
          api.request(state.get('syncLease'),function (lock) {
            if (lock && lock.expiresAt > now() && !orphanTokens[lock.token]) throw err('REPO_SYNC_BUSY');
            api.request(state.get('active'),function (activeState) {
              api.request(state.get('resetSource'),function (saved) {
                if (activeState && !sourceUrl(activeState.activePlaylistUrl)) throw err('REPO_RESET_SOURCE_INVALID');
                if (saved && !sourceUrl(saved.url)) throw err('REPO_RESET_SOURCE_INVALID');
                var retained=activeState?activeState.activePlaylistUrl:saved&&saved.url||null;
                api.request(state.get('bootstrap'),function(bootstrap){
                if(retained&&(!saved||saved.url!==retained))state.put({key:'resetSource',url:retained});
                if(!bootstrap||bootstrap.attempted!==true)state.put({key:'bootstrap',attempted:true});
                state.delete('active');state.delete('syncLease');state.delete('quarantine');
                var pending=2;
                function cleared(){
                  pending-=1;if(pending)return;
                  report('verifying');
                  api.request(api.store('catalogEntries').count(),function(entries){
                    if(entries!==0)throw err('REPO_RESET_INCOMPLETE');
                    api.request(api.store('catalogMeta').count(),function(metadata){
                      if(metadata!==0)throw err('REPO_RESET_INCOMPLETE');
                      var checks=0;
                      function checked(){checks-=1;if(!checks)api.result({sourcePreserved:retained!==null});}
                      function verify(key,valid){checks+=1;api.request(state.get(key),function(value){if(valid(value))throw err('REPO_RESET_INCOMPLETE');checked();});}
                      verify('active',function(value){return !!value;});
                      verify('syncLease',function(value){return !!value;});
                      verify('quarantine',function(value){return !!value;});
                      verify('bootstrap',function(value){return !value||value.attempted!==true;});
                      verify('resetSource',function(value){return retained?(!value||value.url!==retained):!!value&&!!value.url;});
                    });
                  });
                }
                ['catalogMeta','catalogEntries'].forEach(function(name){
                  api.request(api.store(name).clear(),function(){
                    api.request(api.store(name).count(),function(count){if(count!==0)throw err('REPO_RESET_INCOMPLETE');cleared();});
                  });
                });
                });
              });
            });
          });
        },function(error,result){if(!error)orphanTokens={};finish(error,result);},
        { timeoutMs: options.resetTimeoutMs || options.timeoutMs || 120000, onNative: function (kind, elapsed, timedOut) {
          diagnostic.timedOut = timedOut;
          if (kind !== 'timeout') { diagnostic.terminal = kind; diagnostic.elapsedMs = elapsed; }
        } });
      });
    }
    // Bounded logical-size estimate: at most INFO_BATCH cursor records per
    // fresh readonly transaction, a timer yield between batches, an overall
    // deadline and cancellation by local mutations. A change of the active
    // pointer or lease between batches marks the totals as interrupted.
    var INFO_BATCH = 250;
    function stopInfo() { if (info) info.end('cancelled'); }
    // Diagnostics read in bounded batches. Each batch rechecks the active
    // pointer, the lease and the metadata row count; a final transaction then
    // compares both store counts with the start and with what was visited. A
    // mutation that leaves all of these equal cannot be excluded, so even a
    // complete result is reported as a multi-batch estimate, never a snapshot.
    function storageInfo(callback) {
      var caller = { callback: callback }, job = info;
      if (!job) { job = info = { callers: [], done: false, tx: null, timer: null }; job.callers.push(caller); startInfo(job); }
      else job.callers.push(caller);
      return { cancel: function () { job.drop(caller); } };
    }
    function startInfo(job) {
      var started = now(), totals = { generations: 0, entries: 0, groups: 0, bytes: 0 }, batches = 0, records = 0, metaRecords = 0;
      var signature = null, startEntries = null, phaseMs = { metadata: 0, entries: 0, verify: 0 }, phaseRuns = { metadata: 0, entries: 0, verify: 0 };
      var activePhase = null, activeStarted = null;
      var deadline = schedule(function () { deadline = null; job.end('deadline'); }, infoDeadlineMs);
      function value(status) {
        return { totalEntries:startEntries, generations: totals.generations, entries: totals.entries, groups: totals.groups, bytes: totals.bytes,
          status: status, complete: status === 'complete', coherent: false, estimate: true, batches: batches, records: records, elapsedMs: Math.max(0, now() - started),
          phases: { metadataMs: phaseMs.metadata, entryMs: phaseMs.entries, verifyMs: phaseMs.verify, metadataRuns: phaseRuns.metadata,
            entryRuns: phaseRuns.entries, verifyRuns: phaseRuns.verify, active: activePhase,
            activeMs: activePhase && activeStarted !== null ? Math.max(0, now() - activeStarted) : 0 } };
      }
      function phaseStart(name) { activePhase = name; activeStarted = now(); phaseRuns[name] += 1; }
      function phaseEnd(name) {
        if (activePhase !== name || activeStarted === null) return;
        phaseMs[name] += Math.max(0, now() - activeStarted);
        activePhase = null; activeStarted = null;
      }
      job.drop = function (caller) {
        var at = job.done ? -1 : job.callers.indexOf(caller);
        if (at < 0) return;
        job.callers.splice(at, 1);
        if (!job.callers.length) { job.end('cancelled'); caller.callback(null, value('cancelled')); return; }
        caller.callback(null, value('cancelled'));
      };
      job.end = function (status, error) {
        if (job.done) return;
        job.done = true; if (info === job) info = null;
        if (deadline !== null) unschedule(deadline);
        if (job.timer !== null) unschedule(job.timer);
        if (job.tx) { var tx = job.tx; job.tx = null; tx.abort(); }
        var result = error ? null : value(status);
        var list = job.callers, i; job.callers = [];
        for (i = 0; i < list.length; i += 1) list[i].callback(error ? step(error, 'storage-info') : null, result);
      };
      function guard(api, withEntries, next) {
        var state = api.store('appState');
        api.request(state.get('active'),function (s) {
          api.request(state.get('syncLease'),function (l) {
            api.request(api.store('catalogMeta').count(),function (metaCount) {
              var current = (s ? s.catalogId + '|' + s.revision : '-') + '|' + (l ? l.token + '|' + (l.catalogId || '') + '|' + l.expiresAt : '-') + '|' + metaCount;
              if (!withEntries) { next(current, metaCount, null); return; }
              api.request(api.store('catalogEntries').count(),function (entryCount) { next(current, metaCount, entryCount); });
            });
          });
        });
      }
      function verify() {
        var changed = true;
        job.timer = null;
        phaseStart('verify');
        job.tx = driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          guard(api, true, function (current, metaCount, entryCount) {
            changed = current !== signature || entryCount !== startEntries || entryCount !== totals.entries || metaCount !== metaRecords;
          });
        },function (e) {
          phaseEnd('verify');
          if (job.done) return;
          job.tx = null;
          if (e) job.end(null, e); else job.end(changed ? 'interrupted' : 'complete');
        });
      }
      function batch(store, after) {
        job.timer = null; batches += 1;
        var visited = 0, last = after, exhausted = false, changed = false;
        var phase = store === 'catalogMeta' ? 'metadata' : 'entries';
        phaseStart(phase);
        job.tx = driver.run(['appState','catalogMeta','catalogEntries'],'readonly',function (api) {
          guard(api, signature === null, function (current, metaCount, entryCount) {
            if (signature === null) { signature = current; startEntries = entryCount; }
            else if (signature !== current) { changed = true; return; }
            api.request(api.store(store).openCursor(after === null ? undefined : range.lowerBound(after, true)),function (c) {
              if (!c) { exhausted = true; return; }
              var v = c.value; last = c.primaryKey; visited += 1;
              if (store === 'catalogEntries') totals.entries += 1;
              else { metaRecords += 1; if (v.kind === 'catalog') totals.generations += 1; else if (v.kind === 'group') totals.groups += 1; }
              totals.bytes += JSON.stringify(v).length * 2;
              if (visited < INFO_BATCH) c.continue();
            });
          });
        },function (e) {
          phaseEnd(phase);
          if (job.done) return;
          job.tx = null;
          if (e) { job.end(null, e); return; }
          records += visited;
          if (changed) { job.end('interrupted'); return; }
          if (exhausted && store === 'catalogEntries') { job.timer = schedule(function () { if (!job.done) verify(); }, 0); return; }
          var nextStore = exhausted ? 'catalogEntries' : store, nextAfter = exhausted ? null : last;
          job.timer = schedule(function () { if (!job.done) batch(nextStore, nextAfter); }, 0);
        });
      }
      init(function (error) {
        if (job.done) return;
        if (error) { job.end(null, error); return; }
        batch('catalogMeta', null);
      });
    }
    return {
      discardRetirement:function(){retirement=null;},
      init: init, sync: sync, startup:startup, auditStartup:auditStartup, resetCatalog:resetCatalog, storageInfo:storageInfo, enterMaintenance:enterMaintenance,
      setSelection: mutation(setSelection), getSelection: getSelection,
      getStorageDiagnostics: function () {
        var o = driver.outcomes();
        return {nextWriteBatch:smallWrites?50:250,lastSync:lastSync && JSON.parse(JSON.stringify(lastSync)),lastRemoval:lastRemoval && {ms:lastRemoval.ms,batches:lastRemoval.batches,rows:lastRemoval.rows},failurePhase:storageReport.failurePhase || null,phase:storageReport.phase,code:storageReport.code,removedGenerations:storageReport.removedGenerations,removedRecords:storageReport.removedRecords,cleanupIncomplete:storageReport.cleanupIncomplete,quotaBytes:null,usedBytes:null,
          failure:storageReport.failure,cleanupFailure:storageReport.cleanupFailure,releaseFailure:storageReport.releaseFailure,leaseReleased:storageReport.leaseReleased,
          acquire:storageReport.acquire && JSON.parse(JSON.stringify(storageReport.acquire)),
          uncertainTransactions:o.uncertain,lateCommits:o.lateCommits,lateAborts:o.lateAborts,
          recoveryRequired:!!recovery,recoveryFailure:recoveryFailure,
          resetTerminal:resetDiagnostic && {terminal:resetDiagnostic.terminal,elapsedMs:resetDiagnostic.elapsedMs,timedOut:resetDiagnostic.timedOut}};
      },
      cleanup: function (callback) {
        if (op || resetting) { callback(err('REPO_SYNC_BUSY')); return; }
        if (fenced()) { callback(err('REPO_STORAGE_UNCERTAIN')); return; }
        var owner = { token: 'sx-clean-'+now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+(++serial), timer: null, callback: callback, progress: { phase: 'maintenance', entries: 0 } };
        if(provisional){callback(err('REPO_SYNC_BUSY'));return;}
        op = owner;stopInfo();storageReport = newReport('maintenance');
        beginAcquireDiagnostic(owner);
        owner.step = 'open';
        init(function (e) {
          finishOpenDiagnostic(owner, e);
          if (e) { fail(owner,e); return; }
          owner.step = 'acquire';
          acquire(owner,function (bad) {
            if (bad) { fail(owner,bad); return; }
            owner.step = 'validate-active';
            cachedPair(function (activeError,pair) {
              if (activeError) { fail(owner,activeError); return; }
              owner.step = 'cleanup';
              cleanupOwned(owner,!!pair,function (cleanupError,result) {
                if (cleanupError) { if (!owner.cancelCode) owner.cleanupIncomplete = true; fail(owner,cleanupError); return; }
                owner.finishing = true;
                release(owner,function (releaseError) { owner.done = true; if (op === owner) op = null; if (!releaseError) storageReport.phase = 'complete'; callback(releaseError,result); });
              });
            });
          });
        });
      },
      close: function () { auditEpoch++;provisional=null;stopInfo();if (op) cancel(op); driver.close(); verified = null; fresh = false; },
      getActive: function (callback) { init(function (e) { if (e) callback(e); else active(null,function (bad,pair) { callback(bad,pair ? { catalog: summary(pair.metadata), recovered: !!pair.recovered, warning: pair.warning || null } : null); }); }); },
      getMetadata: function (callback) { init(function (e) { if (e) callback(e); else cachedPair(function (bad,pair) { callback(bad,pair ? summary(pair.metadata) : null); }); }); },
      getGroups: function (options,callback) { page(options,callback,true); },
      query: function (options,callback) { page(options,callback,false); },
      readWindow: function(options,callback){readWindow(options,callback);},
      getAdjacent: adjacent,
      getPosition: position,
      getGroup: function (input,callback) { lookup('group',input,callback); },
      getById: function (input,callback) { lookup('entry',input,callback); },
      getEntries: getEntries,
      getConfiguration: function (input,callback) {
        input = input || {};
        init(function (e) {
          if (e) { callback(e); return; }
          cachedPair(function (bad,pair) {
            if (bad) { callback(bad); return; }
            var legacy = null, warning = null;
            try { if (options.mirror) legacy = options.mirror.getItem('streamx_playlist_url'); } catch (ignore) { warning = 'REPO_MIRROR_READ_FAILED'; }
            var url = pair ? pair.state.activePlaylistUrl : (sourceUrl(legacy) ? legacy.trim() : (sourceUrl(input.seedUrl) ? input.seedUrl.trim() : null));
            if (pair) warning = mirror(url) || warning;
            if (!pair) {
              driver.run(['appState'],'readonly',function (api) {
                api.request(api.store('appState').get('resetSource'),function (saved) {
                  api.result(saved && sourceUrl(saved.url) ? saved.url : null);
                });
              },function (error,saved) {callback(error,error?null:{activeUrl:null,seedUrl:saved||url,source:saved?'reset':(sourceUrl(legacy)?'legacy':(url?'seed':'none')),warning:warning});});
              return;
            }
            callback(null,{ activeUrl: pair ? url : null, seedUrl: pair ? null : url, source: pair ? 'catalog' : (sourceUrl(legacy) ? 'legacy' : (url ? 'seed' : 'none')), warning: warning });
          });
        });
      },
      claimBootstrap: mutation(function (callback) {
        init(function (e) {
          if (e) { callback(e); return; }
          driver.run(['appState'],'readwrite',function (api) {
            api.request(api.store('appState').get('bootstrap'),function (b) {
              api.request(api.store('appState').get('active'),function (s) {
                if (!fresh || !b || b.attempted || s) { api.result(false); return; }
                api.request(api.store('appState').get('syncLease'),function (l) {
                  if (l && l.expiresAt > now()) { api.result(false); return; }
                  b.attempted = true; api.store('appState').put(b); api.result(true);
                });
              });
            });
          },callback);
        });
      }),
      setLiveGroup: mutation(function (groupId,callback) {
        ensureActive(function (e,s) {
          if (e) { callback(e); return; }
          driver.run(['appState','catalogMeta'],'readwrite',function (api) {
            pairInTransaction(api,s,function () {
              api.request(api.store('catalogMeta').get(groupKey(s.catalogId,'live',groupId)),function (g) {
                if (!g || g.kind !== 'group' || g.count < 1) throw err('REPO_GROUP_INVALID');
                api.store('appState').put({ key: 'preferences', lastLiveGroupId: groupId });
              });
            });
          },callback);
        });
      }),
      getLiveGroup: function (callback) {
        ensureActive(function (e,s) {
          if (e) { callback(e); return; }
          driver.run(['appState','catalogMeta'],'readonly',function (api) {
            pairInTransaction(api,s,function () {
              api.request(api.store('appState').get('preferences'),function (p) {
                api.request(api.store('catalogMeta').get(groupKey(s.catalogId,'live',p && p.lastLiveGroupId || '')),function (g) {
                  if (g && g.count > 0) { api.result(g.groupId); return; }
                  api.request(api.store('catalogMeta').index('byGroupOrder').openCursor(range.bound([s.catalogId,'live',0],[s.catalogId,'live',MAX])),function (first) { api.result(first ? first.value.groupId : null); });
                });
              });
            });
          },callback);
        });
      }
    };
  }
  return { create: create, DATABASE_NAME: Store.NAME, SCHEMA_VERSION: Store.VERSION };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("catalog-repository"); } catch (streamxTraceIgnored) {}
