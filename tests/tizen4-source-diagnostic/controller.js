'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXSourceDiagnosticController = factory();
}(this, function () {
  var KEY = 'streamx_source_diagnostic_v1';
  var OLD = 'streamx_delete_diagnostic_v1';
  var messages = {
    idle: 'Nur Diagnosemodus. Keine Datenbank geöffnet.',
    preflight: 'Read-only-Vorprüfung läuft.',
    ready: 'Quelle geprüft und Spiegel stimmt. Löschbestätigung erforderlich.',
    pending: 'Löschung anhängig oder ungewiss. Nicht neu öffnen oder wiederholen.',
    complete: 'Natives delete success bestätigt; Rohspiegel unverändert.',
    failed: 'Diagnose gesperrt. Keine automatische Wiederholung.'
  };
  function create(options) {
    var storage = options.storage, api = options.api, mirror = options.mirror;
    var showState = options.onState || function () {};
    var schedule = options.setTimeout || setTimeout, cancel = options.clearTimeout || clearTimeout;
    var phase = 'idle', timer = null, terminal = false;
    function show(detail) {
      try { showState({ phase: phase, message: messages[phase], detail: detail || null }); } catch (ignore) {}
    }
    function persist(value) {
      try { storage.setItem(KEY, value); return storage.getItem(KEY) === value; }
      catch (ignore) { return false; }
    }
    function oldClear() {
      try {
        var old = storage.getItem(OLD);
        return old === null || old === 'complete';
      } catch (ignore) { return false; }
    }
    function fail(code) {
      phase = 'failed'; persist('failed'); show(code);
    }
    function init() {
      var saved;
      try { saved = storage.getItem(KEY); } catch (ignore) { phase = 'failed'; show('MARKER_READ_FAILED'); return phase; }
      if (!oldClear()) { phase = 'failed'; show('OLD_MARKER_UNCERTAIN'); return phase; }
      if (saved === null) phase = 'idle';
      else if (saved === 'pending') phase = 'pending';
      // The expected source is process-local, so complete cannot be reverified after restart.
      else phase = 'failed';
      show();
      return phase;
    }
    function preflight() {
      if (phase !== 'idle') return false;
      phase = 'preflight'; show();
      try {
        api.preflight(function (error, source) {
          if (phase !== 'preflight') return;
          if (error) { fail('PREFLIGHT_FAILED'); return; }
          var result = mirror.prepare(source);
          source = null;
          if (!result || !result.ok) { fail(result && result.error || 'MIRROR_FAILED'); return; }
          phase = 'ready'; show('SOURCE_PRESENT_AND_MATCHES');
        });
      } catch (ignore) { fail('PREFLIGHT_FAILED'); }
      return true;
    }
    function deleteCatalog(confirmed) {
      if (phase !== 'ready' || confirmed !== true) return false;
      if (!oldClear() || !persist('pending')) { fail('MARKER_FAILED'); return false; }
      phase = 'pending'; show();
      var result = mirror.verify();
      if (!result || !result.ok) { fail(result && result.error || 'MIRROR_FAILED'); return false; }
      terminal = false;
      timer = schedule(function () {
        if (!terminal && phase === 'pending') { terminal = true; show('TIMEOUT_UNKNOWN'); }
      }, options.timeoutMs || 60000);
      try {
        api.deleteDatabase({
          onblocked: function () {
            if (!terminal && phase === 'pending') { terminal = true; cancel(timer); show('BLOCKED_UNKNOWN'); }
          },
          onerror: function () {
            if (!terminal && phase === 'pending') { terminal = true; cancel(timer); fail('DELETE_ERROR'); }
          },
          onsuccess: function () {
            if (terminal || phase !== 'pending') return;
            terminal = true; cancel(timer);
            var checked = mirror.verify();
            if (!checked || !checked.ok) { fail(checked && checked.error || 'MIRROR_FAILED'); return; }
            if (!persist('complete')) { fail('MARKER_FAILED'); return; }
            phase = 'complete'; show('SOURCE_UNCHANGED');
          }
        });
      } catch (ignore) { if (!terminal) { terminal = true; cancel(timer); fail('DELETE_EXCEPTION'); } }
      return true;
    }
    return { init: init, preflight: preflight, deleteCatalog: deleteCatalog, state: function () { return phase; } };
  }
  return { create: create, key: KEY, oldKey: OLD };
}));
