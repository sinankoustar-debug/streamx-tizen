'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXDeleteDiagnosticController = factory();
}(this, function () {
  var KEY = 'streamx_delete_diagnostic_v1';
  var messages = {
    idle: 'Nur Diagnosemodus. Es wurde keine Datenbank geöffnet.',
    preflight: 'Read-only-Vorprüfung läuft.',
    ready: 'Katalog leer; Löschbestätigung erforderlich.',
    blocked: 'Vorprüfung fehlgeschlagen oder Zustand nicht eindeutig. Gesperrt.',
    pending: 'Löschung ungewiss/anhängig. Nicht neu öffnen oder wiederholen.',
    deleted: 'Natives delete success bestätigt. Schema-/Schreibprobe noch nicht ausgeführt.',
    probing: 'Schema-/Schreibprobe läuft oder wurde unterbrochen. Gesperrt.',
    complete: 'Diagnosetest vollständig bestätigt. Normale App separat installieren.',
    failed: 'Diagnosetest fehlgeschlagen oder Zustand ungewiss. Gesperrt.'
  };
  function clearLegacySource(storage) {
    try {
      storage.removeItem('streamx_playlist_url');
      return storage.getItem('streamx_playlist_url') === null;
    } catch (ignore) { return false; }
  }
  function create(options) {
    options = options || {};
    var storage = options.storage, api = options.api || {};
    var onState = options.onState || function () {};
    var schedule = options.setTimeout || setTimeout;
    var phase = 'idle', preflight = null, terminal = false, timer = null;
    function show(detail) {
      try { onState({ phase: phase, message: messages[phase], detail: detail || null }); } catch (ignore) {}
    }
    function persist(value) {
      try {
        storage.setItem(KEY, value);
        return storage.getItem(KEY) === value;
      } catch (ignore) { return false; }
    }
    function fail() {
      phase = 'failed';
      persist('failed');
      show();
    }
    function init() {
      var saved;
      try { saved = storage.getItem(KEY); } catch (ignore) { phase = 'failed'; show(); return phase; }
      if (saved === 'pending') phase = 'pending';
      else if (saved === 'clearing-source') phase = 'failed';
      else if (saved === 'deleted') phase = 'deleted';
      else if (saved === 'probing') phase = 'probing';
      else if (saved === 'complete') phase = 'complete';
      else if (saved === 'failed') phase = 'failed';
      else if (saved === null) phase = 'idle';
      else phase = 'failed';
      show();
      return phase;
    }
    function runPreflight() {
      if (phase !== 'idle' || typeof api.preflight !== 'function') return false;
      phase = 'preflight'; show();
      api.preflight(function (error, result) {
        if (phase !== 'preflight') return;
        if (error || !result || result.entries !== 0 || result.metadata !== 0 ||
            result.active || result.lease || result.quarantine) {
          phase = 'blocked';
          show(error || 'preflight-rejected');
          return;
        }
        preflight = result;
        phase = 'ready'; show({ entries: result.entries, metadata: result.metadata });
      });
      return true;
    }
    function deleteCatalog(confirmed) {
      if (phase !== 'ready' || confirmed !== true) return false;
      if (!persist('pending')) { fail(); return false; }
      phase = 'pending'; terminal = false; show();
      if (typeof api.deleteDatabase !== 'function') { fail(); return false; }
      timer = schedule(function () {
        if (!terminal && phase === 'pending') show('timeout-still-unknown');
      }, options.timeoutMs || 60000);
      try {
        api.deleteDatabase({
          onblocked: function () { if (!terminal && phase === 'pending') show('blocked-still-pending'); },
          onerror: function () {
            if (terminal || phase !== 'pending') return;
            terminal = true;
            fail();
          },
          onsuccess: function () {
            if (terminal || phase !== 'pending') return;
            terminal = true;
            if (!persist('clearing-source')) { fail(); return; }
            if (typeof api.clearLegacySource !== 'function' || api.clearLegacySource() !== true) { fail(); return; }
            if (!persist('deleted')) { fail(); return; }
            phase = 'deleted'; show();
          }
        });
      } catch (ignore) {
        if (!terminal) { terminal = true; fail(); }
      }
      return true;
    }
    function recreateAndProbe() {
      if (phase !== 'deleted') return false;
      if (typeof api.recreateAndProbe !== 'function' || !persist('probing')) { fail(); return false; }
      phase = 'probing'; show();
      try {
        api.recreateAndProbe(function (error) {
          if (phase !== 'probing') return;
          if (error || !persist('complete')) { fail(); return; }
          phase = 'complete'; show();
        });
      } catch (ignore) { fail(); }
      return true;
    }
    return { init: init, preflight: runPreflight, deleteCatalog: deleteCatalog,
      recreateAndProbe: recreateAndProbe, state: function () { return phase; } };
  }
  return { create: create, key: KEY, clearLegacySource: clearLegacySource };
}));
