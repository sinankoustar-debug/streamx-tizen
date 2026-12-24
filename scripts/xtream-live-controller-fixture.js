/* Host-only synthetic XHR. This file is never packaged with the app. */
(function () {
  'use strict';
  var held = false, deferAbort = false, requests = [], version = 0;
  var credentials = window.StreamXCredentialSession.create();
  credentials.write({ host: 'http://example.invalid', user: 'synthetic', pass: 'synthetic' }, true, function () {});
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
    completeFrom: function (start, fail) { requests.slice(start).forEach(function (xhr) { finish(xhr, fail); }); },
    completeRange: function (start, end, fail) { requests.slice(start, end).forEach(function (xhr) { finish(xhr, fail); }); },
    endAborts: function () { requests.forEach(function (xhr) {
      if (!xhr.abortPending) return;
      xhr.abortPending = false;
      if (xhr.onabort) xhr.onabort();
      if (xhr.onloadend) xhr.onloadend();
    }); },
    update: function () { version += 1; }
  };
  window.__STREAMX_LIVE_TEST_SWITCH__ = {
    enabled: true, transport: { credentials: credentials, createRequest: createRequest, timeoutMs: 1000 }
  };
}());
