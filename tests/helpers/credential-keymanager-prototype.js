'use strict';

/* Host-only experiment: injected mocks only; not a platform adapter. */
var Session = require('../../js/credential-session.js');

function create(mock, options) {
  options = options || {};
  var schedule = options.setTimeout || setTimeout, unschedule = options.clearTimeout || clearTimeout;
  var session = Session.create(), operation = null, removal = null, blocked = false, verified = false;
  var alias = { name: 'streamx-host-experiment' };

  function notify(callback, code, value) {
    if (typeof callback === 'function') {
      try { callback(code, value); } catch (ignore) {}
    }
  }
  function available() {
    try {
      return !!mock && typeof mock.saveData === 'function' &&
        typeof mock.getData === 'function' && typeof mock.removeData === 'function' &&
        typeof mock.getDataAliasList === 'function';
    } catch (ignore) { return false; }
  }
  function remove() {
    var callback = removal;
    try {
      if (!available()) throw new Error();
      mock.removeData(alias);
      blocked = false;
      removal = null;
      notify(callback, null);
    } catch (ignore) {
      blocked = true;
      removal = null;
      notify(callback, 'CREDENTIAL_DELETE_UNCONFIRMED');
    }
  }
  function settle(op, code) {
    if (operation !== op) return;
    operation = null;
    try { unschedule(op.timer); } catch (ignore) {}
    if (op.cancelled) {
      remove();
      return;
    }
    if (op.expired) return;
    if (code) blocked = true;
    op.notified = true;
    notify(op.callback, code, code ? undefined : 'mock-persistent');
  }
  function invalidate(clear, callback) {
    if (clear) session.logout();
    else session.cancel();
    if (removal) { notify(callback, 'CREDENTIAL_DELETE_UNCONFIRMED'); return; }
    if (!operation && !clear) { notify(callback, null); return; }
    blocked = true;
    removal = callback || function () {};
    if (!operation) { remove(); return; }
    operation.cancelled = true;
    if (!operation.notified) {
      operation.notified = true;
      notify(operation.callback, 'CREDENTIAL_CANCELLED');
    }
    if (operation && operation.expired && removal) {
      var waiting = removal;
      removal = function () {};
      notify(waiting, 'CREDENTIAL_DELETE_UNCONFIRMED');
    }
  }
  return {
    capability: function () { return { session: true, persistent: false }; },
    probe: function (callback) {
      verified = false;
      if (!available()) { notify(callback, null, 'unavailable'); return; }
      try {
        mock.getDataAliasList();
        verified = true;
        notify(callback, null, 'mock-available');
      } catch (ignore) { notify(callback, 'CREDENTIAL_FAILED'); }
    },
    write: function (value, consent, callback) {
      if (operation || blocked) { notify(callback, 'CREDENTIAL_BUSY'); return; }
      session.write(value, consent, callback);
    },
    read: function () { return session.read(); },
    restore: function (callback) {
      if (operation || blocked) { notify(callback, 'CREDENTIAL_BUSY'); return; }
      if (!verified || !available()) { notify(callback, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE'); return; }
      try {
        var value = JSON.parse(mock.getData(alias, null));
        session.write(value, true, callback);
      } catch (ignore) { notify(callback, 'CREDENTIAL_FAILED'); }
    },
    requestPersistence: function (consent, callback) {
      if (consent !== true) { notify(callback, 'CREDENTIAL_CONSENT_REQUIRED'); return; }
      if (operation || blocked) { notify(callback, 'CREDENTIAL_BUSY'); return; }
      if (!verified || !available()) { notify(callback, 'CREDENTIAL_PERSISTENCE_UNAVAILABLE'); return; }
      var value = session.read();
      if (!value) { notify(callback, 'CREDENTIAL_INVALID'); return; }
      var op = { callback: callback, cancelled: false, expired: false, notified: false, timer: null };
      operation = op;
      try {
        op.timer = schedule(function () {
          if (operation !== op) return;
          blocked = true;
          op.expired = true;
          if (!op.notified) {
            op.notified = true;
            notify(op.callback, 'CREDENTIAL_TIMEOUT');
          }
          if (removal) {
            var waiting = removal;
            removal = function () {};
            notify(waiting, 'CREDENTIAL_DELETE_UNCONFIRMED');
          }
        }, 10000);
      } catch (ignore) {
        if (op.cancelled) settle(op, 'CREDENTIAL_FAILED');
        else {
          operation = null;
          blocked = false;
          if (!op.notified) notify(callback, 'CREDENTIAL_FAILED');
        }
        return;
      }
      if (op.expired) {
        if (op.cancelled) settle(op, 'CREDENTIAL_TIMEOUT');
        else {
          operation = null;
          blocked = false;
          try { unschedule(op.timer); } catch (ignore) {}
        }
        return;
      }
      try {
        mock.saveData(alias.name, JSON.stringify(value), null,
          function () { settle(op, null); },
          function () { settle(op, 'CREDENTIAL_FAILED'); });
      } catch (ignore) { settle(op, 'CREDENTIAL_FAILED'); }
    },
    cancel: function (callback) { invalidate(false, callback); },
    logout: function (callback) { invalidate(true, callback); }
  };
}

module.exports = { create: create };
