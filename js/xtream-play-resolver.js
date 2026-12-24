/* Isolated explicit-play contract. No player, transport, storage or logging access. */
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-play-resolver'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamPlayResolver = factory();
}(this, function () {
  'use strict';
  var formats = { mp4: true, mkv: true, avi: true, m3u8: true, ts: true, mov: true, webm: true };

  function create(options) {
    options = options || {};
    var source = options.source, credentials = options.credentials, lookup = options.lookup;
    var pending = null, serial = 0;

    function notify(callback, error, result) {
      if (typeof callback !== 'function') return;
      try { callback(error, result); } catch (ignore) {}
    }
    function finish(op, code, result) {
      if (pending !== op) return;
      pending = null;
      notify(op.callback, code ? { code: code } : null, result);
    }
    function snapshot() {
      try { return source && source.snapshot(); } catch (ignore) { return null; }
    }
    function revision() {
      try { return credentials && credentials.revision(); } catch (ignore) { return null; }
    }
    function validNumber(value) {
      return typeof value === 'number' && isFinite(value) && value >= 0 && Math.floor(value) === value;
    }
    function current(op) {
      var state = snapshot();
      return !!state && state.ready === true && state.status !== 'error' &&
        state.sourceId === op.sourceId && state.epoch === op.epoch && state.generation === op.generation &&
        state.credentialRevision === op.revision &&
        revision() === op.revision;
    }
    function validRef(ref, state) {
      if (!ref || !state || state.ready !== true || state.status === 'error' ||
          typeof ref.sourceId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(ref.sourceId) ||
          !validNumber(ref.epoch) || !validNumber(ref.generation) ||
          ref.sourceId !== state.sourceId || ref.epoch !== state.epoch || ref.generation !== state.generation ||
          ['live', 'movies', 'episode'].indexOf(ref.type) < 0 ||
          typeof ref.stableId !== 'string' || ref.stableId.length > 1024) return false;
      var prefix = ref.sourceId + ':' + ref.type + ':';
      if (ref.stableId.indexOf(prefix) !== 0 || ref.stableId.length <= prefix.length) return false;
      return ref.type !== 'episode' ||
        typeof ref.seriesId === 'string' && ref.seriesId.indexOf(ref.sourceId + ':series:') === 0;
    }
    function validHost(host) {
      if (typeof host !== 'string' || host.length > 4096) return null;
      var match = /^(https?:\/\/(?:\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+)(?::([0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%-]+)*)(?:\/)?$/i.exec(host);
      if (!match || match[2] && (+match[2] < 1 || +match[2] > 65535)) return null;
      return match[1];
    }
    function resolvePlay(ref, callback) {
      var own = ++serial;
      if (pending) finish(pending, 'XTREAM_PLAY_STALE');
      if (own !== serial) { notify(callback, { code: 'XTREAM_PLAY_STALE' }); return; }
      var state = snapshot(), version = revision();
      if (!validRef(ref, state)) { notify(callback, { code: 'XTREAM_PLAY_STALE' }); return; }
      if (!validNumber(version) || !credentials || typeof credentials.read !== 'function') {
        notify(callback, { code: 'XTREAM_PLAY_SESSION_UNAVAILABLE' }); return;
      }
      try {
        if (!credentials.read()) { notify(callback, { code: 'XTREAM_PLAY_SESSION_UNAVAILABLE' }); return; }
      } catch (ignore) { notify(callback, { code: 'XTREAM_PLAY_SESSION_UNAVAILABLE' }); return; }
      if (state.credentialRevision !== version || version !== revision() || !validRef(ref, snapshot())) {
        notify(callback, { code: 'XTREAM_PLAY_STALE' }); return;
      }
      if (!lookup || typeof lookup.get !== 'function') {
        notify(callback, { code: 'XTREAM_PLAY_LOOKUP_UNAVAILABLE' }); return;
      }
      var op = { callback: callback, sourceId: ref.sourceId, epoch: ref.epoch, generation: ref.generation,
        type: ref.type, stableId: ref.stableId, seriesId: ref.seriesId, revision: version };
      pending = op;
      var called = false;
      try {
        lookup.get({ sourceId: op.sourceId, epoch: op.epoch, generation: op.generation,
          type: op.type, stableId: op.stableId, seriesId: op.seriesId }, function (error, info) {
          if (called || pending !== op) return;
          called = true;
          try {
          if (!current(op)) { finish(op, 'XTREAM_PLAY_STALE'); return; }
          if (error || !info || info.sourceId !== op.sourceId || info.epoch !== op.epoch ||
              info.generation !== op.generation || info.type !== op.type || info.stableId !== op.stableId) {
            finish(op, 'XTREAM_PLAY_LOOKUP_FAILED'); return;
          }
          if (op.type === 'episode' && info.seriesId !== op.seriesId) {
            finish(op, 'XTREAM_PLAY_ID_INVALID'); return;
          }
          if (typeof info.providerId !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(info.providerId)) {
            finish(op, 'XTREAM_PLAY_ID_INVALID'); return;
          }
          if (op.type !== 'episode' && op.stableId !== op.sourceId + ':' + op.type + ':' + info.providerId ||
              op.type === 'episode' && op.stableId.slice(-(info.providerId.length + 1)) !== ':' + info.providerId) {
            finish(op, 'XTREAM_PLAY_ID_INVALID'); return;
          }
          var format = op.type === 'live' ? 'ts' : info.format;
          if (typeof format !== 'string' || !Object.prototype.hasOwnProperty.call(formats, format)) {
            finish(op, 'XTREAM_PLAY_FORMAT_INVALID'); return;
          }
          var secret, host, user, pass, url;
          try {
            secret = credentials.read();
            host = secret && validHost(secret.host);
            user = secret && secret.user;
            pass = secret && secret.pass;
            if (!host || typeof user !== 'string' || !user || user.length > 4096 ||
                typeof pass !== 'string' || !pass || pass.length > 4096) {
              finish(op, 'XTREAM_PLAY_SESSION_UNAVAILABLE'); return;
            }
            url = host + '/' + (op.type === 'movies' ? 'movie' : op.type === 'episode' ? 'series' : 'live') +
              '/' + encodeURIComponent(user) + '/' + encodeURIComponent(pass) + '/' + info.providerId + '.' + format;
          } catch (ignore) { finish(op, 'XTREAM_PLAY_SESSION_UNAVAILABLE'); return; }
          if (url.length > 8192 || !/^https?:\/\/[^\s\x00-\x1f]+$/i.test(url)) {
            finish(op, 'XTREAM_PLAY_SESSION_UNAVAILABLE'); return;
          }
          if (!current(op)) { finish(op, 'XTREAM_PLAY_STALE'); return; }
          finish(op, null, { stableId: op.stableId, type: op.type, format: format, url: url });
          } catch (ignore) { finish(op, 'XTREAM_PLAY_LOOKUP_FAILED'); }
        });
      } catch (ignore) { finish(op, 'XTREAM_PLAY_LOOKUP_FAILED'); }
    }
    function cancel() {
      serial += 1;
      if (pending) finish(pending, 'XTREAM_PLAY_STALE');
    }
    return { resolvePlay: resolvePlay, cancel: cancel };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-play-resolver'); } catch (streamxTraceIgnored) {} }());
