/* Host-only synthetic XHR. This file is never packaged with the app. */
(function () {
  'use strict';
  var held = false, deferAbort = false, requests = [], version = 0, leak = false;
  var user = 'fixture_user_84f', pass = 'fixture_pass_84f', host = 'http://example.invalid';
  var fixtureAuthority = /^https?:\/\/([^/?#]+)/i.exec(host)[1].toLowerCase();
  function containsFixtureCredentials(value) {
    var found = false;
    try { var text = typeof value === 'string' ? value : JSON.stringify(value);
      if (text && (text.indexOf(user) >= 0 || text.indexOf(pass) >= 0)) found = true;
      text = String(value);
      if (text.indexOf(user) >= 0 || text.indexOf(pass) >= 0) found = true;
      var urls = text.match(/https?:\/\/[^\s"'<>]+/gi) || [];
      urls.forEach(function (candidate) {
        var parsed = /^https?:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(candidate);
        if (!parsed || parsed[1].toLowerCase() !== fixtureAuthority) return;
        var parts = (parsed[2] || '').split('/');
        if (parts.indexOf(encodeURIComponent(user)) >= 0 ||
            parts.indexOf(encodeURIComponent(pass)) >= 0) found = true;
      });
    } catch (ignore) { return found; }
    return found;
  }
  function inspect(value) {
    if (containsFixtureCredentials(value)) leak = true;
  }
  ['log', 'warn', 'error', 'info'].forEach(function (name) {
    var original = window.console[name];
    window.console[name] = function () {
      Array.prototype.forEach.call(arguments, inspect);
      return original.apply(window.console, arguments);
    };
  });
  if (window.IDBObjectStore) ['put', 'add'].forEach(function (name) {
    var original = window.IDBObjectStore.prototype[name];
    window.IDBObjectStore.prototype[name] = function () {
      Array.prototype.forEach.call(arguments, inspect);
      return original.apply(this, arguments);
    };
  });
  if (window.Storage) {
    var setItem = window.Storage.prototype.setItem;
    window.Storage.prototype.setItem = function (key, value) {
      inspect(key); inspect(value);
      return setItem.apply(this, arguments);
    };
  }
  var credentials = window.StreamXCredentialSession.create();
  credentials.write({ host: host, user: user, pass: pass }, true, function () {});
  function payload(action) {
    var groups = [], titles = [], i;
    if (!action) return { user_info: { auth: 1 } };
    if (action === 'get_live_categories') {
      for (i = 0; i < 51; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Group ' + i });
      return groups;
    }
    if (action === 'get_live_streams') {
      for (i = 0; i < 53; i += 1) titles.push({ stream_id: String(i), name: (version ? 'Updated Title ' : 'Synthetic Title ') + i, category_id: i < 51 ? '0' : '50' });
      return titles;
    }
    if (action === 'get_vod_categories') {
      for (i = 0; i < 51; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Movie Group ' + i });
      return groups;
    }
    if (action === 'get_vod_streams') {
      for (i = 0; i < 53; i += 1) titles.push({ stream_id: String(i), name: (version > 1 ? 'Refreshed Movie ' : version ? 'Updated Movie ' : 'Synthetic Movie ') + i, category_id: i < 51 ? '0' : '50', container_extension: 'MKV' });
      return titles;
    }
    if (action === 'get_series_categories') {
      for (i = 0; i < 51; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Series Group ' + i });
      return groups;
    }
    if (action === 'get_series') {
      for (i = 0; i < 53; i += 1) titles.push({ series_id: String(i), name: (version > 2 ? 'Refreshed Series ' : 'Synthetic Series ') + i, category_id: i < 51 ? '0' : '50' });
      return titles;
    }
    if (action === 'get_series_info') {
      var episodes = { '1': [], '2': [] };
      for (i = 0; i < 51; i += 1) episodes['1'].push({ id: String(i), title: 'Synthetic Episode ' + i, container_extension: 'MP4' });
      episodes['2'].push({ id: '51', title: 'Synthetic Episode 51', container_extension: 'MKV' });
      return { episodes: episodes };
    }
    return [];
  }
  function finish(xhr, fail) {
    xhr.status = fail ? 500 : 200;
    xhr.responseText = JSON.stringify(payload(xhr.action));
    if (xhr.onload) xhr.onload();
    if (xhr.onloadend) xhr.onloadend();
  }
  function createRequest(action) {
    var xhr = { action: action, send: function () {
      if (!held) setTimeout(function () { finish(xhr, false); }, 0);
    }, abort: function () {
      if (deferAbort) { xhr.abortPending = true; return; }
      if (xhr.onabort) xhr.onabort();
      if (xhr.onloadend) xhr.onloadend();
    } };
    requests.push(xhr);
    return xhr;
  }
  window.XMLHttpRequest = function () { throw new Error('HOST_NETWORK_BLOCKED'); };
  window.__xtreamFixture = {
    hold: function (value) { held = value; },
    deferAbort: function (value) { deferAbort = value; },
    count: function () { return requests.length; },
    leaked: function () { inspect(document.body.textContent); return leak; },
    completeFrom: function (start, fail) { requests.slice(start).forEach(function (xhr) { finish(xhr, fail); }); },
    completeRange: function (start, end, fail) { requests.slice(start, end).forEach(function (xhr) { finish(xhr, fail); }); },
    endAborts: function () { requests.forEach(function (xhr) {
      if (!xhr.abortPending) return;
      xhr.abortPending = false;
      if (xhr.onabort) xhr.onabort();
      if (xhr.onloadend) xhr.onloadend();
    }); },
    update: function () { version += 1; },
    probe: containsFixtureCredentials
  };
  window.__STREAMX_LIVE_TEST_SWITCH__ = {
    enabled: true, transport: { credentials: credentials, createRequest: createRequest, timeoutMs: 1000 }
  };
}());
