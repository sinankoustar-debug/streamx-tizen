try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('maintenance-controller'); } catch (streamxTraceIgnored) {}
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXMaintenanceController = factory();
}(this, function () {
  'use strict';
  var KEY = 'streamx_maintenance_v1';
  var MIRROR = 'streamx_playlist_url';
  var DB = 'streamx-catalog-v1';

  // Dependency callbacks must report success only after native work is terminal.
  // Known-terminal errors have outcome === 'terminal'; unknown errors fail closed.
  function create(options) {
    options = options || {};
    var storage = options.storage, schedule = options.setTimeout || setTimeout;
    var cancel = options.clearTimeout || clearTimeout, timeout = options.timeoutMs;
    var phase = 'idle', code = 'IDLE', restartSafe = false, returnSafe = false, started = false;
    var expected = null, timer, generation = 0, callback = null, nativeTerminal = false, baseline = null;
    if (typeof timeout !== 'number' || !isFinite(timeout) || timeout < 1 || timeout > 60000) timeout = 15000;
    function status() { return { phase: phase, code: code, restartSafe: restartSafe, returnSafe: returnSafe }; }
    function notify() {
      try { if (typeof options.onState === 'function') options.onState(status()); } catch (ignore) {}
    }
    function stopTimer() {
      if (timer !== undefined) { try { cancel(timer); } catch (ignore) {} timer = undefined; }
    }
    function setState(next, reason, safe, canReturn) {
      phase = next; code = reason; restartSafe = safe; returnSafe = canReturn === true; notify();
    }
    function finish(next, reason, safe, canReturn) {
      var done = callback;
      callback = null; generation += 1; stopTimer(); expected = null;
      setState(next, reason, safe, canReturn);
      try { if (done) done(status()); } catch (ignore) {}
    }
    function priorMarkersClear() {
      var old = storage.getItem('streamx_delete_diagnostic_v1');
      var source = storage.getItem('streamx_source_diagnostic_v1');
      return (old === null || old === 'complete') && (source === null || source === 'complete');
    }
    function cleanPending() {
      try {
        var saved = storage.getItem(KEY);
        if (!priorMarkersClear()) return false;
        if (saved === baseline) return priorMarkersClear();
        if (saved !== 'pending' && saved !== 'preparing') return false;
        if (baseline === null) storage.removeItem(KEY);
        else storage.setItem(KEY, baseline);
        return storage.getItem(KEY) === baseline && priorMarkersClear();
      } catch (ignore) { return false; }
    }
    function known(error) {
      try {
        var errorCode = typeof error === 'string' ? error : error && error.code;
        return !!error && errorCode !== 'TIMEOUT' && errorCode !== 'OPEN_BLOCKED' && errorCode !== 'REPO_SYNC_BUSY' &&
          typeof error === 'object' && error.outcome === 'terminal';
      } catch (ignore) { return false; }
    }
    function beforeDeleteFailure(reason, terminal) {
      finish('failed', reason, terminal && cleanPending());
    }
    function arm(reason, onTimeout, duration) {
      var token = ++generation;
      try {
        timer = schedule(function () {
          if (token !== generation) return;
          timer = undefined;
          onTimeout(reason);
        }, duration || timeout);
        return true;
      } catch (ignore) { timer = undefined; return false; }
    }
    function verifyMirror() {
      try { return expected !== null && storage.getItem(MIRROR) === expected; }
      catch (ignore) { return false; }
    }
    function preparingIntact() {
      try { return priorMarkersClear() && storage.getItem(KEY) === 'preparing'; }
      catch (ignore) { return false; }
    }
    function prepareDelete() {
      var request, token;
      try {
        if (!priorMarkersClear() || storage.getItem(KEY) !== 'preparing') {
          finish('failed', 'PREDELETE_CHECK_FAILED', false); return;
        }
        if (!verifyMirror()) { beforeDeleteFailure('MIRROR_FAILED', true); return; }
        storage.setItem(KEY, 'pending');
        if (storage.getItem(KEY) !== 'pending') {
          beforeDeleteFailure('MARKER_FAILED', true); return;
        }
        if (!priorMarkersClear() || storage.getItem(KEY) !== 'pending' || !verifyMirror()) {
          beforeDeleteFailure('PREDELETE_CHECK_FAILED', true); return;
        }
      } catch (ignore) {
        beforeDeleteFailure('MARKER_FAILED', true); return;
      }
      setState('pending', 'DELETE_PENDING', false);
      if (!arm('DELETE_TIMEOUT', function (reason) { setState('pending', reason, false); })) {
        beforeDeleteFailure('TIMER_FAILED', true); return;
      }
      try {
        if (!priorMarkersClear() || storage.getItem(KEY) !== 'pending' || !verifyMirror()) {
          beforeDeleteFailure('PREDELETE_CHECK_FAILED', true); return;
        }
      } catch (ignore) { beforeDeleteFailure('PREDELETE_CHECK_FAILED', true); return; }
      token = generation;
      try {
        request = options.indexedDB.deleteDatabase(DB);
        request.onblocked = function () {
          if (token !== generation || nativeTerminal) return;
          setState('pending', 'DELETE_BLOCKED', false);
        };
        request.onerror = function () {
          if (token !== generation || nativeTerminal) return;
          nativeTerminal = true;
          finish('failed', 'DELETE_FAILED', false);
        };
        request.onsuccess = function () {
          if (token !== generation || nativeTerminal) return;
          nativeTerminal = true;
          stopTimer();
          if (!verifyMirror()) { finish('failed', 'MIRROR_FAILED', false); return; }
          try {
            if (!priorMarkersClear() || storage.getItem(KEY) !== 'pending') {
              finish('failed', 'MARKER_FAILED', false); return;
            }
            storage.setItem(KEY, 'complete');
            if (storage.getItem(KEY) !== 'complete') {
              try { storage.setItem(KEY, 'pending'); } catch (ignore) {}
              finish('failed', 'MARKER_FAILED', false); return;
            }
          } catch (ignore) {
            try { storage.setItem(KEY, 'pending'); } catch (ignored) {}
            finish('failed', 'MARKER_FAILED', false); return;
          }
          finish('complete', 'COMPLETE', true);
        };
      } catch (ignore) {
        if (token === generation && !nativeTerminal) finish('failed', 'DELETE_UNCERTAIN', false);
      }
    }
    function runPreflight() {
      var token;
      setState('preflight', 'PREFLIGHT_PENDING', false);
      if (!preparingIntact()) { finish('failed', 'MARKER_FAILED', false); return; }
      if (!arm('PREFLIGHT_TIMEOUT', function (reason) { finish('failed', reason, false); })) {
        beforeDeleteFailure('TIMER_FAILED', true); return;
      }
      token = generation;
      try {
        options.preflight(function (error, source) {
          if (token !== generation) return;
          stopTimer(); generation += 1;
          if (error) { beforeDeleteFailure('PREFLIGHT_FAILED', !!known(error)); return; }
          if (typeof source !== 'string' || !source.trim() || /[\r\n]/.test(source)) {
            beforeDeleteFailure('SOURCE_INVALID', true); return;
          }
          expected = source; source = null;
          try {
            storage.setItem(MIRROR, expected);
            if (!verifyMirror()) { beforeDeleteFailure('MIRROR_FAILED', true); return; }
          } catch (ignore) { beforeDeleteFailure('MIRROR_FAILED', true); return; }
          prepareDelete();
        });
      } catch (ignore) {
        if (token === generation) finish('failed', 'PREFLIGHT_UNCERTAIN', false);
      }
    }
    function start(confirmed, done) {
      var token, invoking = true;
      if (started || confirmed !== true || typeof done !== 'function') return false;
      started = true; callback = done;
      try {
        if (!storage || !priorMarkersClear() ||
            typeof options.enterMaintenance !== 'function' || typeof options.preflight !== 'function' ||
            !options.indexedDB || typeof options.indexedDB.deleteDatabase !== 'function') {
          finish('failed', 'UNAVAILABLE', false); return true;
        }
        baseline = storage.getItem(KEY);
        if (baseline !== null && baseline !== 'complete') {
          finish('failed', 'UNAVAILABLE', false); return true;
        }
      } catch (ignore) { finish('failed', 'UNAVAILABLE', false); return true; }
      try {
        storage.setItem(KEY, 'preparing');
        if (storage.getItem(KEY) !== 'preparing') {
          beforeDeleteFailure('MARKER_FAILED', true); return true;
        }
      } catch (ignore) { beforeDeleteFailure('MARKER_FAILED', true); return true; }
      setState('maintenance', 'MAINTENANCE_PENDING', false);
      if (!preparingIntact()) { finish('failed', 'MARKER_FAILED', false); return true; }
      // The repository's default quiescence deadline is 15s plus a 5s
      // terminal grace period. Give that barrier time to report its outcome.
      if (!arm('MAINTENANCE_TIMEOUT', function (reason) { finish('failed', reason, false); },
          Math.min(timeout + 6000, 66000))) {
        beforeDeleteFailure('TIMER_FAILED', true); return true;
      }
      token = generation;
      try {
        options.enterMaintenance(function (error) {
          if (token !== generation) return;
          stopTimer(); generation += 1;
          if (error) {
            var busy = false;
            try { busy = invoking && error.code === 'REPO_SYNC_BUSY'; } catch (ignore) {}
            if (busy) {
              finish('failed', 'MAINTENANCE_BUSY', false, cleanPending()); return;
            }
            beforeDeleteFailure('MAINTENANCE_FAILED', !!known(error)); return;
          }
          runPreflight();
        });
      } catch (ignore) {
        if (token === generation) finish('failed', 'MAINTENANCE_UNCERTAIN', false);
      }
      invoking = false;
      return true;
    }
    return { start: start, status: status };
  }
  return { create: create, key: KEY };
}));
try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('maintenance-controller'); } catch (streamxTraceIgnored) {}
