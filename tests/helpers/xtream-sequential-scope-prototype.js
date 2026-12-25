'use strict';

var actions = {
  live: ['get_live_categories', 'get_live_streams'],
  movies: ['get_vod_categories', 'get_vod_streams'],
  series: ['get_series_categories', 'get_series']
};
var types = ['live', 'movies', 'series'];

function validScope(type, categories, titles) {
  if (!Array.isArray(categories) || !Array.isArray(titles)) return false;
  var groups = Object.create(null), ids = Object.create(null), valid = true;
  function value(v) { return (typeof v === 'string' || typeof v === 'number') && String(v).length > 0; }
  categories.forEach(function (item) {
    if (!item || !value(item.category_id) || !value(item.category_name) ||
        groups['$' + item.category_id]) { valid = false; return; }
    groups['$' + item.category_id] = true;
  });
  titles.forEach(function (item) {
    var id = item && item[type === 'series' ? 'series_id' : 'stream_id'];
    if (!item || !value(id) || !value(item.name) || !value(item.category_id) ||
        !groups['$' + item.category_id] || ids['$' + id]) { valid = false; return; }
    ids['$' + id] = true;
  });
  return valid;
}

function create(options) {
  var transport = options.transport, secret = options.secret, initial = options.initial || {};
  var scopes = {}, generation = 0, operation = null, serial = 0;
  types.forEach(function (type) {
    var scope = initial[type];
    if (scope && validScope(type, scope.categories, scope.titles)) scopes[type] = scope;
  });
  function notify(callback, result) {
    try { if (typeof callback === 'function') callback(result); } catch (ignore) {}
  }
  function snapshot() {
    var counts = {}, complete = true;
    types.forEach(function (type) {
      counts[type] = scopes[type] ? scopes[type].titles.length : null;
      if (!scopes[type]) complete = false;
    });
    return { generation: generation, counts: counts, complete: complete };
  }
  function search(query) {
    var found = [], complete = true, term = String(query).toLowerCase();
    types.forEach(function (type) {
      if (!scopes[type]) { complete = false; return; }
      scopes[type].titles.forEach(function (item) {
        if (String(item.name).toLowerCase().indexOf(term) >= 0) found.push(String(item.name));
      });
    });
    return { complete: complete, items: found };
  }
  function stop(code, clear) {
    var old = operation;
    serial += 1;
    operation = null;
    if (clear) { scopes = {}; generation += 1; }
    if (old) {
      if (old.handle) old.handle.cancel();
      notify(old.callback, { status: 'error', code: code });
    }
  }
  function refresh(type, callback) {
    if (!Object.prototype.hasOwnProperty.call(actions, type) || !secret ||
        !transport || typeof transport.request !== 'function' ||
        typeof transport.activeCount !== 'function') {
      notify(callback, { status: 'error', code: 'UNAVAILABLE' }); return;
    }
    if (operation || transport.activeCount() !== 0) {
      notify(callback, { status: 'error', code: 'BUSY' }); return;
    }
    var op = { token: ++serial, callback: callback, handle: null, index: 0, categories: null };
    operation = op;
    function finish(code) {
      if (operation !== op || op.token !== serial) return;
      operation = null;
      notify(callback, code ? { status: 'error', code: code } :
        { status: 'complete', generation: generation });
    }
    function next() {
      var index = op.index;
      var handle = transport.request(actions[type][index], {}, secret, function (error, data) {
        if (operation !== op || op.token !== serial) return;
        op.handle = null;
        if (error) {
          var allowed = ['XTREAM_FETCH_TOO_LARGE', 'XTREAM_FETCH_TIMEOUT', 'XTREAM_FETCH_CANCELLED'];
          finish(allowed.indexOf(error.code) >= 0 ? error.code : 'FETCH_ERROR'); return;
        }
        if (transport.activeCount() !== 0 || !Array.isArray(data)) { finish('INVALID'); return; }
        if (index === 0) { op.categories = data; op.index = 1; next(); return; }
        if (!validScope(type, op.categories, data)) { finish('INVALID'); return; }
        scopes[type] = { categories: op.categories, titles: data };
        generation += 1;
        finish(null);
      });
      if (operation === op && op.index === index) op.handle = handle;
    }
    next();
  }
  return { refresh: refresh, snapshot: snapshot, search: search,
    cancel: function () { stop('CANCELLED', false); },
    logout: function () { secret = null; stop('LOGOUT', true); } };
}

module.exports = { create: create, validScope: validScope };
