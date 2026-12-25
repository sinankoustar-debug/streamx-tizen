/* Host-only synthetic transports. This file is never packaged with the app. */
(function () {
  'use strict';
  var held = false, deferAbort = false, requests = [], version = 0, leak = false, fetchFixtureCount = window.__STREAMX_FETCH_FIXTURE_COUNT__ || 53;
  var minimalFetchFixture = window.__STREAMX_FETCH_FIXTURE_MINIMAL__ === true;
  var fetchHeld = false, bodyHeld = false, fetchFailure = false, oversizedFetchAction = null, fetchRequests = [], pendingFetch = [], pendingBodies = [], authMarked = false;
  var fetchStats = { bodyCopies: 0, responseChars: 0, responseUtf16Bytes: 0, encodedRecords: 0, byAction: {} };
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
  function payload(action) {
    var groups = [], titles = [], i;
    var typeIndex = action.indexOf('get_live_') === 0 ? 0 : (action.indexOf('get_vod_') === 0 ? 1 : 2);
    var titleCount = fetchFixtureCount === 53 || [49, 50, 51].indexOf(fetchFixtureCount) >= 0 ?
      fetchFixtureCount : Math.floor(fetchFixtureCount / 3) + (typeIndex < fetchFixtureCount % 3 ? 1 : 0);
    var groupCount = fetchFixtureCount === 53 ? 51 :
      ([49, 50, 51].indexOf(fetchFixtureCount) >= 0 ? fetchFixtureCount : Math.min(50, titleCount));
    if (!action) return { user_info: { auth: 1 } };
    if (action === 'get_live_categories') {
      for (i = 0; i < groupCount; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Group ' + i, parent_id: 0 });
      return groups;
    }
    if (action === 'get_live_streams') {
      for (i = 0; i < titleCount; i += 1) titles.push({ stream_id: String(i), name: (version ? 'Updated Title ' : 'Synthetic Title ') + i,
        category_id: fetchFixtureCount === 53 ? (i < 51 ? '0' : '50') : ([49, 50, 51].indexOf(fetchFixtureCount) >= 0 ?
          (i < fetchFixtureCount - 1 ? '0' : String(fetchFixtureCount - 1)) : String(i % groupCount)) });
      return titles;
    }
    if (action === 'get_vod_categories') {
      for (i = 0; i < groupCount; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Movie Group ' + i, parent_id: 0 });
      return groups;
    }
    if (action === 'get_vod_streams') {
      for (i = 0; i < titleCount; i += 1) {
        var movie = { stream_id: String(i), name: (version > 1 ? 'Refreshed Movie ' : version ? 'Updated Movie ' : 'Synthetic Movie ') + i,
          category_id: fetchFixtureCount === 53 ? (i < 51 ? '0' : '50') : ([49, 50, 51].indexOf(fetchFixtureCount) >= 0 ?
            (i < fetchFixtureCount - 1 ? '0' : String(fetchFixtureCount - 1)) : String(i % groupCount)) };
        if (!minimalFetchFixture) movie.container_extension = 'MKV';
        titles.push(movie);
      }
      return titles;
    }
    if (action === 'get_series_categories') {
      for (i = 0; i < groupCount; i += 1) groups.push({ category_id: String(i), category_name: 'Synthetic Series Group ' + i, parent_id: 0 });
      return groups;
    }
    if (action === 'get_series') {
      for (i = 0; i < titleCount; i += 1) titles.push({ series_id: String(i), name: (version > 2 ? 'Refreshed Series ' : 'Synthetic Series ') + i,
        category_id: fetchFixtureCount === 53 ? (i < 51 ? '0' : '50') : ([49, 50, 51].indexOf(fetchFixtureCount) >= 0 ?
          (i < fetchFixtureCount - 1 ? '0' : String(fetchFixtureCount - 1)) : String(i % groupCount)) });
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
  function fetchResponse(action) {
    return { status: 200, headers: { get: function () { return null; } },
      text: function () {
        if (oversizedFetchAction === action) {
          oversizedFetchAction = null;
          return Promise.resolve('x'.repeat(2097153));
        }
        var data = payload(action);
        var text = JSON.stringify(data);
        var actionName = action || 'auth';
        var actionStats = fetchStats.byAction[actionName] || (fetchStats.byAction[actionName] = {
          bodyCopies: 0, responseChars: 0, utf8Bytes: 0, utf16Bytes: 0, encodedRecords: 0
        });
        var records = Array.isArray(data) ? data.length :
          (data && data.episodes ? Object.keys(data.episodes).reduce(function (total, season) { return total + data.episodes[season].length; }, 0) : 0);
        var utf8Bytes = unescape(encodeURIComponent(text)).length;
        fetchStats.bodyCopies += 1;
        fetchStats.responseChars += text.length;
        fetchStats.responseUtf16Bytes += text.length * 2;
        fetchStats.encodedRecords += records;
        actionStats.bodyCopies += 1;
        actionStats.responseChars += text.length;
        actionStats.utf8Bytes += utf8Bytes;
        actionStats.utf16Bytes += text.length * 2;
        actionStats.encodedRecords += records;
        if (!bodyHeld) return Promise.resolve(text);
        return new Promise(function (resolve) { pendingBodies.push(function () { resolve(text); }); });
      } };
  }
  function syntheticFetch(url, options) {
    var action = new URL(url).searchParams.get('action') || '';
    if (action && !authMarked) { authMarked = true; window.performance.mark('streamx-bench-auth-accepted'); }
    fetchRequests.push({ action: action, safe: options && options.redirect === 'error' && options.credentials === 'omit' });
    return new Promise(function (resolve, reject) {
      if (fetchFailure) { fetchFailure = false; reject(new Error('synthetic failure')); return; }
      if (fetchHeld) pendingFetch.push(function () { resolve(fetchResponse(action)); });
      else resolve(fetchResponse(action));
    });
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
    fetchCount: function () { return fetchRequests.length; },
    fetchRequests: function () { return fetchRequests.slice(); },
    fetchStats: function () { return JSON.parse(JSON.stringify(fetchStats)); },
    failFetch: function () { fetchFailure = true; },
    oversizedFetch: function (action) { oversizedFetchAction = action; },
    holdFetch: function (value) { fetchHeld = value; },
    holdBody: function (value) { bodyHeld = value; },
    completeFetch: function () { pendingFetch.splice(0).forEach(function (finishFetch) { finishFetch(); }); },
    completeBodies: function () { pendingBodies.splice(0).forEach(function (finishBody) { finishBody(); }); },
    pendingBodiesCount: function () { return pendingBodies.length; },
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
    setCount: function (value) { if ([49, 50, 51, 2000, 10000, 50000, 76080].indexOf(value) >= 0) fetchFixtureCount = value; },
    probe: containsFixtureCredentials
  };
  window.__STREAMX_LIVE_TEST_SWITCH__ = {
    enabled: true, ramOnlyLogin: true,
    transport: { synthetic: true, type: window.__STREAMX_TEST_TRANSPORT__ || 'xhr',
      createRequest: createRequest, fetch: syntheticFetch, allowHttp: true, timeoutMs: 1000 }
  };
}());
