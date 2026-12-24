/* Isolated session-only credential contract. No platform storage is accessed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXCredentialSession = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var gate = options.gate || null, schedule = options.setTimeout || setTimeout;
    var unschedule = options.clearTimeout || clearTimeout, timeout = options.timeoutMs;
    if (typeof timeout !== 'number' || !isFinite(timeout) || timeout < 1 || timeout > 60000) timeout = 10000;
    var current = null, pending = null, epoch = 0, notifying = false;
    function notify(callback, code, value) {
      try { callback(code, value); } catch (ignore) {}
    }
    function stopTimer(operation) {
      try { unschedule(operation.timer); } catch (ignore) {}
    }
    function finish(operation, code, value) {
      if (pending !== operation || operation.epoch !== epoch) return;
      pending = null;
      stopTimer(operation);
      operation.value = null;
      notifying = true;
      try { notify(operation.callback, code, value); } finally { notifying = false; }
    }
    function invalidate(clear) {
      epoch += 1;
      if (clear) current = null;
      var old = pending;
      if (!old) return;
      pending = null;
      stopTimer(old);
      old.value = null;
      notifying = true;
      try { notify(old.callback, 'CREDENTIAL_CANCELLED'); } finally { notifying = false; }
    }
    function begin(callback, value) {
      if (pending || notifying) { notify(callback, 'CREDENTIAL_BUSY'); return null; }
      var operation = { callback: callback, value: value, epoch: ++epoch, timer: null };
      pending = operation;
      try { operation.timer = schedule(function () { finish(operation, 'CREDENTIAL_TIMEOUT'); }, timeout); }
      catch (ignore) { finish(operation, 'CREDENTIAL_FAILED'); }
      if (pending !== operation) { stopTimer(operation); return null; }
      return operation;
    }
    function copy(value) {
      try {
        if (!value || typeof value.host !== 'string' || typeof value.user !== 'string' ||
            typeof value.pass !== 'string' || !value.host || !value.user || !value.pass ||
            value.host.length > 4096 || value.user.length > 4096 || value.pass.length > 4096) return null;
        return { host: value.host, user: value.user, pass: value.pass };
      } catch (ignore) { return null; }
    }
    function safeStatus(value) {
      if (value === 'available' || value === 'locked' || value === 'unavailable') return value;
      return 'unknown';
    }
    return {
      capability: function () { return { session: true, persistent: false }; },
      requestPersistence: function (callback) {
        if (typeof callback === 'function') notify(callback, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE');
      },
      probe: function (callback) {
        if (typeof callback !== 'function') return;
        var operation = begin(callback, null);
        if (!operation) return;
        try {
          if (!gate || typeof gate.probe !== 'function') { finish(operation, null, 'unavailable'); return; }
          gate.probe(function (status) { finish(operation, null, safeStatus(status)); });
        } catch (ignore) { finish(operation, 'CREDENTIAL_FAILED'); }
      },
      write: function (value, consent, callback) {
        if (typeof callback !== 'function') return;
        if (pending || notifying) { notify(callback, 'CREDENTIAL_BUSY'); return; }
        if (consent !== true) { notify(callback, 'CREDENTIAL_CONSENT_REQUIRED'); return; }
        var safe = copy(value);
        if (!safe) { notify(callback, 'CREDENTIAL_INVALID'); return; }
        var operation = begin(callback, safe);
        if (!operation) return;
        function confirmed(result) {
          if (pending !== operation || operation.epoch !== epoch) return;
          if (result !== true) { finish(operation, 'CREDENTIAL_FAILED'); return; }
          current = operation.value;
          finish(operation, null, 'session');
        }
        try {
          if (!gate || typeof gate.confirm !== 'function') { confirmed(true); return; }
          gate.confirm(confirmed);
        } catch (ignore) { finish(operation, 'CREDENTIAL_FAILED'); }
      },
      read: function () { return current ? { host: current.host, user: current.user, pass: current.pass } : null; },
      cancel: function () { invalidate(false); },
      logout: function () { invalidate(true); }
    };
  }
  return { create: create };
}));
