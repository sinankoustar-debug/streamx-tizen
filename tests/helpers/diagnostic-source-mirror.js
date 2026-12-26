(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXDiagnosticSourceMirror = factory();
}(this, function () {
  'use strict';
function create(storage) {
  var expected = null, attempted = false;
  function prepare(source) {
    if (attempted) return { error: 'ALREADY_ATTEMPTED' };
    attempted = true;
    if (typeof source !== 'string' || !source.trim() || /[\r\n]/.test(source)) {
      return { error: 'SOURCE_INVALID' };
    }
    try { storage.setItem('streamx_playlist_url', source); }
    catch (ignore) { return { error: 'WRITE_FAILED' }; }
    var actual;
    try { actual = storage.getItem('streamx_playlist_url'); }
    catch (ignore) { return { error: 'READ_FAILED' }; }
    if (actual !== source) return { error: 'MISMATCH' };
    expected = source;
    return { ok: true };
  }
  function verify() {
    if (expected === null) return { error: 'NOT_PREPARED' };
    var actual;
    try { actual = storage.getItem('streamx_playlist_url'); }
    catch (ignore) { return { error: 'READ_FAILED' }; }
    return actual === expected ? { ok: true } : { error: 'MISMATCH' };
  }
  return { prepare: prepare, verify: verify };
}
return { create: create };
}));
