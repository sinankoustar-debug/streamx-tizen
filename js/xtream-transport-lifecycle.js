/* Isolated host contract: the injected factory must return an unsent XHR-like object. */
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-transport-lifecycle'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamTransportLifecycle = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var make = options.createRequest, schedule = options.setTimeout, unschedule = options.clearTimeout;
    var timeout = options.timeoutMs === undefined ? 10000 : options.timeoutMs;
    var limit = options.maxRequests === undefined ? 6 : options.maxRequests, active = [];
    var valid = typeof timeout === 'number' && isFinite(timeout) && timeout >= 1 && timeout <= 60000 &&
      typeof limit === 'number' && Math.floor(limit) === limit && limit >= 1 && limit <= 6;

    function notify(callback, code, data) {
      if (typeof callback !== 'function') return;
      try { callback(code ? { code: code } : null, data); } catch (ignore) {}
    }
    function finish(op, code, data) {
      if (op.done) return;
      op.done = true;
      var callback = op.callback;
      var index = active.indexOf(op);
      if (index >= 0) active.splice(index, 1);
      if (op.timer !== null) {
        try { unschedule(op.timer); } catch (ignore) {}
        op.timer = null;
      }
      op.callback = null;
      op.data = undefined;
      op.xhr = null;
      notify(callback, code, data);
    }
    function stop(op, code) {
      if (op.done || op.reason) return;
      op.reason = code;
      op.data = undefined;
      try { op.xhr.abort(); } catch (ignore) {}
    }
    function request(action, params, secret, callback) {
      if (!valid) {
        notify(callback, 'XTREAM_TRANSPORT_UNAVAILABLE');
        return { cancel: function () {} };
      }
      if (active.length >= limit) {
        notify(callback, 'XTREAM_TRANSPORT_BUSY');
        return { cancel: function () {} };
      }
      var op = { callback: callback, done: false, reason: null, timer: null, xhr: null };
      var handle = { cancel: function () { stop(op, 'XTREAM_TRANSPORT_CANCELLED'); } };
      active.push(op);
      try {
        if (typeof make !== 'function' || typeof schedule !== 'function' || typeof unschedule !== 'function') {
          finish(op, 'XTREAM_TRANSPORT_UNAVAILABLE');
          return handle;
        }
        op.xhr = make(action, params, secret);
        if (!op.xhr || typeof op.xhr.send !== 'function' || typeof op.xhr.abort !== 'function') {
          finish(op, 'XTREAM_TRANSPORT_UNAVAILABLE');
          return handle;
        }
        op.xhr.onload = function () {
          if (op.done || op.reason || op.observed) return;
          op.observed = true;
          try {
            if (typeof op.xhr.status !== 'number' || !isFinite(op.xhr.status) ||
                op.xhr.status < 200 || op.xhr.status >= 300) op.reason = 'XTREAM_TRANSPORT_HTTP';
            else op.data = JSON.parse(op.xhr.responseText);
          } catch (ignore) { op.reason = 'XTREAM_TRANSPORT_RESPONSE'; }
        };
        op.xhr.onerror = function () { if (!op.done && !op.reason && !op.observed) op.reason = 'XTREAM_TRANSPORT_NETWORK'; };
        op.xhr.onabort = function () { if (!op.done && !op.reason && !op.observed) op.reason = 'XTREAM_TRANSPORT_ABORTED'; };
        op.xhr.ontimeout = function () { if (!op.done && !op.reason && !op.observed) op.reason = 'XTREAM_TRANSPORT_TIMEOUT'; };
        op.xhr.onloadend = function () {
          if (op.done) return;
          var code = op.reason || (Object.prototype.hasOwnProperty.call(op, 'data') ? null : 'XTREAM_TRANSPORT_FAILED');
          finish(op, code, code ? undefined : op.data);
        };
        op.timer = schedule(function () { stop(op, 'XTREAM_TRANSPORT_TIMEOUT'); }, timeout);
        if (op.done) {
          if (op.timer !== null) { try { unschedule(op.timer); } catch (ignore) {} op.timer = null; }
          return handle;
        }
        if (op.reason) { finish(op, op.reason); return handle; }
      } catch (ignore) {
        finish(op, 'XTREAM_TRANSPORT_UNAVAILABLE');
        return handle;
      }
      try { op.xhr.send(); } catch (ignore) { stop(op, 'XTREAM_TRANSPORT_FAILED'); }
      return handle;
    }
    function cancelAll() {
      active.slice().forEach(function (op) { stop(op, 'XTREAM_TRANSPORT_CANCELLED'); });
    }
    return { request: request, cancelAll: cancelAll, activeCount: function () { return active.length; } };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-transport-lifecycle'); } catch (streamxTraceIgnored) {} }());
