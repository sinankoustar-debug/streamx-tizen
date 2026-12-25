'use strict';

function create(options) {
  var lifecycle = options.lifecycle, reference = options.reference || null;
  var old = options.oldGeneration || {};
  var operation = null, serial = 0, loggedOut = false;
  var generation = options.generation || 0;
  var types = { live: true, movies: true, series: true };
  function notify(callback, result) {
    try { if (typeof callback === 'function') callback(result); } catch (ignore) {}
  }
  function stop(code, logout) {
    var old = operation;
    serial += 1;
    operation = null;
    if (logout) loggedOut = true;
    if (old) {
      if (old.handle) old.handle.cancel();
      notify(old.callback, { status: code, complete: false });
    }
  }
  function probe(type, callback) {
    if (!Object.prototype.hasOwnProperty.call(types, type) || loggedOut ||
        !lifecycle || typeof lifecycle.request !== 'function' ||
        typeof lifecycle.activeCount !== 'function') {
      notify(callback, { status: 'unavailable', complete: false }); return;
    }
    if (operation || lifecycle.activeCount() !== 0) {
      notify(callback, { status: 'busy', complete: false }); return;
    }
    var op = { token: ++serial, callback: callback, handle: null, index: -1,
      revision: null, categories: [], categorySet: Object.create(null),
      seen: Object.create(null), titles: [], requests: 0 };
    operation = op;
    function finish(status) {
      if (operation !== op || op.token !== serial) return;
      operation = null;
      notify(callback, { status: status, complete: false, requests: op.requests,
        categories: op.categories.length, titles: op.titles.length });
    }
    function validateReference() {
      if (!reference || !reference[type] || !Array.isArray(reference[type].categories) ||
          !Array.isArray(reference[type].titles)) return false;
      var expected = reference[type], cats = Object.create(null), titles = Object.create(null);
      var idKey = type === 'series' ? 'series_id' : 'stream_id', valid = true;
      expected.categories.forEach(function (item) {
        var id = item && item.category_id;
        if (typeof id !== 'string' || !id || cats['$' + id]) valid = false;
        else cats['$' + id] = JSON.stringify(item);
      });
      expected.titles.forEach(function (item) {
        var id = item && item[idKey], cat = item && item.category_id;
        if (typeof id !== 'string' || !id || typeof cat !== 'string' ||
            !cats['$' + cat] || titles['$' + id]) valid = false;
        else titles['$' + id] = JSON.stringify(item);
      });
      if (!valid || expected.categories.length !== op.categories.length ||
          expected.titles.length !== op.titles.length) return false;
      return op.categories.every(function (item) {
        return cats['$' + item.category_id] === JSON.stringify(item);
      }) && op.titles.every(function (item) {
        return titles['$' + item[idKey]] === JSON.stringify(item);
      });
    }
    function next() {
      if (operation !== op) return;
      var index = op.index;
      var url = 'https://synthetic.invalid/probe?scope=' + type +
        (index < 0 ? '&kind=categories' : '&kind=titles&category_id=' +
          encodeURIComponent(op.categories[index].category_id));
      op.requests += 1;
      var handle = lifecycle.request(url, function (error, data) {
        if (operation !== op || op.token !== serial) return;
        op.handle = null;
        if (error) {
          finish(error.code === 'XTREAM_FETCH_TOO_LARGE' ? 'oversize' :
            error.code === 'XTREAM_FETCH_TIMEOUT' ? 'timeout' : 'transport-error');
          return;
        }
        if (lifecycle.activeCount() !== 0 || !data || typeof data.revision !== 'string' ||
            !data.revision || !Array.isArray(data.items)) { finish('invalid'); return; }
        if (op.revision === null) op.revision = data.revision;
        if (op.revision !== data.revision) { finish('changed'); return; }
        var valid = true;
        if (index < 0) {
          if (data.items.length > 100) { finish('limit'); return; }
          data.items.forEach(function (item) {
            var id = item && item.category_id;
            if (typeof id !== 'string' || !id || id.length > 256 ||
                typeof item.category_name !== 'string' || !item.category_name ||
                op.categorySet['$' + id]) valid = false;
            else op.categorySet['$' + id] = true;
          });
          op.categories = data.items;
        } else {
          var idKey = type === 'series' ? 'series_id' : 'stream_id';
          if (op.titles.length + data.items.length > 100000) { finish('limit'); return; }
          data.items.forEach(function (item) {
            var id = item && item[idKey], cat = item && item.category_id;
            if (typeof id !== 'string' || !id || id.length > 256 ||
                typeof item.name !== 'string' || !item.name ||
                cat !== op.categories[index].category_id || op.seen['$' + id]) valid = false;
            else op.seen['$' + id] = true;
          });
          if (valid) op.titles = op.titles.concat(data.items);
        }
        if (!valid) { finish('invalid'); return; }
        op.index = index + 1;
        if (op.index < op.categories.length) next();
        else finish(validateReference() ? 'synthetic-reference-match' : 'unproven');
      });
      if (operation === op && op.index === index) op.handle = handle;
    }
    next();
  }
  return {
    probe: probe,
    cancel: function () { stop('cancelled', false); },
    logout: function () { stop('logout', true); },
    snapshot: function () { return { generation: generation, complete: false }; },
    oldNames: function (type) {
      return Array.isArray(old[type]) ? old[type].map(function (item) { return item.name; }) : [];
    }
  };
}

module.exports = { create: create };
