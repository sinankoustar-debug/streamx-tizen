/* Isolated credential contract. Platform access requires an explicitly injected provider. */
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('credential-session'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXCredentialSession = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var gate = options.gate || null, provider = options.provider || null;
    var schedule = options.setTimeout || setTimeout;
    var unschedule = options.clearTimeout || clearTimeout, timeout = options.timeoutMs;
    if (typeof timeout !== 'number' || !isFinite(timeout) || timeout < 1 || timeout > 60000) timeout = 10000;
    var current = null, pending = null, epoch = 0, sessionRevision = 0, notifying = false;
    var providerReady = false, storeBlocked = false, deleteRequired = false;
    var storeOperation = null, removalCallback = null;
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
      sessionRevision += 1;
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
      sessionRevision += 1;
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
    function hasProviderMethod(name) {
      try { return !!provider && typeof provider[name] === 'function'; }
      catch (ignore) { return false; }
    }
    function stopStoreTimer(operation) {
      try { unschedule(operation.timer); } catch (ignore) {}
    }
    function notifyStore(operation, code, value) {
      if (operation.notified) return;
      operation.notified = true;
      notify(operation.callback, code, value);
    }
    function removePersisted() {
      var operation = { kind: 'remove', callback: removalCallback, notified: false, expired: false, started: false, timer: null };
      removalCallback = null;
      deleteRequired = true;
      storeOperation = operation;
      try {
        operation.timer = schedule(function () {
          if (storeOperation !== operation) return;
          operation.expired = true;
          storeBlocked = true;
          if (operation.started) notifyStore(operation, 'CREDENTIAL_DELETE_UNCONFIRMED');
        }, timeout);
      } catch (ignore) {
        storeBlocked = true;
        storeOperation = null;
        notifyStore(operation, 'CREDENTIAL_DELETE_UNCONFIRMED');
        return;
      }
      if (storeOperation !== operation) return;
      if (operation.expired || operation.notified) {
        storeOperation = null;
        storeBlocked = true;
        notifyStore(operation, 'CREDENTIAL_DELETE_UNCONFIRMED');
        return;
      }
      operation.started = true;
      try {
        provider.remove(function (error) {
          if (storeOperation !== operation) return;
          storeOperation = null;
          stopStoreTimer(operation);
          if (error) {
            storeBlocked = true;
            notifyStore(operation, 'CREDENTIAL_DELETE_UNCONFIRMED');
            return;
          }
          deleteRequired = false;
          storeBlocked = false;
          notifyStore(operation, null);
        });
      } catch (ignore) {
        if (storeOperation !== operation) return;
        storeOperation = null;
        stopStoreTimer(operation);
        storeBlocked = true;
        notifyStore(operation, 'CREDENTIAL_DELETE_UNCONFIRMED');
      }
    }
    function finishStoreWrite(operation, error) {
      if (storeOperation !== operation) return;
      stopStoreTimer(operation);
      if (operation.cancelled || operation.expired) {
        storeBlocked = true;
        storeOperation = null;
        removalCallback = operation.removeCallback || function () {};
        removePersisted();
        return;
      }
      storeOperation = null;
      if (error) {
        storeBlocked = true;
        notifyStore(operation, 'CREDENTIAL_FAILED');
        return;
      }
      storeBlocked = false;
      notifyStore(operation, null, 'persistent');
    }
    function persist(callback) {
      if (storeOperation || storeBlocked || pending || notifying) {
        notify(callback, 'CREDENTIAL_BUSY');
        return;
      }
      if (!providerReady || !hasProviderMethod('write')) {
        notify(callback, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE');
        return;
      }
      var value = copy(current);
      if (!value) { notify(callback, 'CREDENTIAL_INVALID'); return; }
      var operation = { kind: 'write', callback: callback, notified: false, cancelled: false, expired: false, started: false, timer: null };
      storeOperation = operation;
      try {
        operation.timer = schedule(function () {
          if (storeOperation !== operation) return;
          operation.expired = true;
          storeBlocked = true;
          if (operation.started) notifyStore(operation, 'CREDENTIAL_TIMEOUT');
        }, timeout);
      } catch (ignore) {
        storeOperation = null;
        storeBlocked = !!operation.expired;
        notifyStore(operation, operation.expired ? 'CREDENTIAL_TIMEOUT' : 'CREDENTIAL_FAILED');
        return;
      }
      if (storeOperation !== operation) return;
      if (operation.expired) {
        storeOperation = null;
        storeBlocked = false;
        stopStoreTimer(operation);
        notifyStore(operation, 'CREDENTIAL_TIMEOUT');
        return;
      }
      operation.started = true;
      try { provider.write(value, function (error) { finishStoreWrite(operation, error); }); }
      catch (ignore) { finishStoreWrite(operation, true); }
    }
    function restore(callback) {
      if (storeOperation || storeBlocked || pending || notifying) {
        notify(callback, 'CREDENTIAL_BUSY');
        return;
      }
      if (current) { notify(callback, 'CREDENTIAL_BUSY'); return; }
      if (!providerReady || !hasProviderMethod('read')) {
        notify(callback, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE');
        return;
      }
      var operation = { kind: 'read', callback: callback, notified: false, expired: false, started: false, timer: null, epoch: epoch };
      storeOperation = operation;
      try {
        operation.timer = schedule(function () {
          if (storeOperation !== operation) return;
          operation.expired = true;
          storeBlocked = true;
          if (operation.started) {
            storeOperation = null;
            notifyStore(operation, 'CREDENTIAL_TIMEOUT');
            if (operation.removeAfter) {
              removalCallback = function () {};
              removePersisted();
            }
          }
        }, timeout);
      } catch (ignore) {
        storeOperation = null;
        storeBlocked = !!operation.expired;
        notifyStore(operation, operation.expired ? 'CREDENTIAL_TIMEOUT' : 'CREDENTIAL_FAILED');
        return;
      }
      if (storeOperation !== operation) return;
      if (operation.expired || operation.notified) {
        storeOperation = null;
        storeBlocked = false;
        stopStoreTimer(operation);
        notifyStore(operation, 'CREDENTIAL_TIMEOUT');
        return;
      }
      operation.started = true;
      try {
        provider.read(function (error, value) {
          if (storeOperation !== operation) return;
          storeOperation = null;
          stopStoreTimer(operation);
          if (operation.epoch !== epoch) {
            notifyStore(operation, 'CREDENTIAL_CANCELLED');
            if (operation.removeAfter) {
              removalCallback = function () {};
              removePersisted();
            }
            return;
          }
          if (error) {
            notifyStore(operation, 'CREDENTIAL_FAILED');
            return;
          }
          var safe = copy(value);
          if (!safe) {
            notifyStore(operation, 'CREDENTIAL_INVALID');
            return;
          }
          current = safe;
          sessionRevision += 1;
          storeBlocked = false;
          notifyStore(operation, null, 'session');
        });
      } catch (ignore) {
        if (storeOperation !== operation) return;
        storeOperation = null;
        stopStoreTimer(operation);
        notifyStore(operation, 'CREDENTIAL_FAILED');
      }
    }
    function logout(callback) {
      invalidate(true);
      if (storeOperation && storeOperation.kind === 'write') {
        var operation = storeOperation;
        operation.cancelled = true;
        operation.removeAfter = true;
        operation.removeCallback = function () {};
        storeBlocked = true;
        if (!operation.notified) notifyStore(operation, 'CREDENTIAL_CANCELLED');
        notify(callback, 'CREDENTIAL_DELETE_UNCONFIRMED');
        return;
      }
      if (storeOperation && storeOperation.kind === 'read') {
        var readOperation = storeOperation;
        readOperation.removeAfter = true;
        readOperation.removeCallback = function () {};
        deleteRequired = true;
        storeBlocked = true;
        if (!readOperation.notified) notifyStore(readOperation, 'CREDENTIAL_CANCELLED');
        notify(callback, 'CREDENTIAL_DELETE_UNCONFIRMED');
        return;
      }
      if (storeOperation) {
        notify(callback, 'CREDENTIAL_BUSY');
        return;
      }
      if (!provider) { notify(callback, null); return; }
      if (!providerReady || !hasProviderMethod('remove')) {
        deleteRequired = true;
        notify(callback, 'CREDENTIAL_DELETE_UNCONFIRMED');
        return;
      }
      removalCallback = callback;
      removePersisted();
    }
    return {
      capability: function () { return { session: true, persistent: providerReady && !storeBlocked }; },
      requestPersistence: function (consent, callback) {
        if (typeof consent === 'function') {
          notify(consent, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE');
          return;
        }
        if (typeof callback !== 'function') return;
        if (consent === 'session') {
          var sessionValue = copy(current);
          notify(callback, sessionValue ? null : 'CREDENTIAL_INVALID', sessionValue ? 'session' : undefined);
          return;
        }
        if (consent !== true) { notify(callback, 'CREDENTIAL_CONSENT_REQUIRED'); return; }
        persist(callback);
      },
      probe: function (callback) {
        if (typeof callback !== 'function') return;
        var operation = begin(callback, null);
        if (!operation) return;
        try {
          if (provider) {
            providerReady = false;
            if (!hasProviderMethod('probe')) { providerReady = false; finish(operation, null, 'unavailable'); return; }
            provider.probe(function (error, status) {
              if (pending !== operation || operation.epoch !== epoch) return;
              providerReady = !error && status === 'available' &&
                hasProviderMethod('write') && hasProviderMethod('read') && hasProviderMethod('remove');
              if (providerReady && deleteRequired) storeBlocked = true;
              finish(operation, error ? 'CREDENTIAL_FAILED' : null,
                error ? undefined : (status === 'available' && !providerReady ? 'unavailable' : safeStatus(status)));
              if (providerReady && deleteRequired && !storeOperation) {
                removalCallback = function () {};
                removePersisted();
              }
            });
            return;
          }
          if (!gate || typeof gate.probe !== 'function') { finish(operation, null, 'unavailable'); return; }
          gate.probe(function (status) { finish(operation, null, safeStatus(status)); });
        } catch (ignore) { finish(operation, 'CREDENTIAL_FAILED'); }
      },
      write: function (value, consent, callback) {
        if (typeof callback !== 'function') return;
        if (pending || notifying || storeOperation || storeBlocked) { notify(callback, 'CREDENTIAL_BUSY'); return; }
        if (consent !== true) { notify(callback, 'CREDENTIAL_CONSENT_REQUIRED'); return; }
        var safe = copy(value);
        if (!safe) { notify(callback, 'CREDENTIAL_INVALID'); return; }
        var operation = begin(callback, safe);
        if (!operation) return;
        function confirmed(result) {
          if (pending !== operation || operation.epoch !== epoch) return;
          if (result !== true) { finish(operation, 'CREDENTIAL_FAILED'); return; }
          current = operation.value;
          sessionRevision += 1;
          finish(operation, null, 'session');
        }
        try {
          if (!gate || typeof gate.confirm !== 'function') { confirmed(true); return; }
          gate.confirm(confirmed);
        } catch (ignore) { finish(operation, 'CREDENTIAL_FAILED'); }
      },
      read: function () { return current ? { host: current.host, user: current.user, pass: current.pass } : null; },
      revision: function () { return sessionRevision; },
      restore: restore,
      cancel: function () {
        if (storeOperation && storeOperation.kind === 'write') {
          var operation = storeOperation;
          operation.cancelled = true;
          operation.removeAfter = true;
          operation.removeCallback = function () {};
          storeBlocked = true;
          if (!operation.notified) notifyStore(operation, 'CREDENTIAL_CANCELLED');
        }
        invalidate(false);
      },
      logout: logout
    };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('credential-session'); } catch (streamxTraceIgnored) {} }());
