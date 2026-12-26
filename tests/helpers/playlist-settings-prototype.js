'use strict';

/* Host-only prototype. The caller supplies storage and authoritative decisions. */
function create(storage) {
  function validUrl(value) {
    return typeof value === 'string' && value.trim() !== '' && !/[\r\n]/.test(value);
  }
  function read() {
    var raw, record, keys;
    try { raw = storage.read(); } catch (ignore) { return { error: 'READ_FAILED' }; }
    if (raw === null) return { state: 'absent' };
    if (typeof raw !== 'string') return { error: 'INVALID_RECORD' };
    try { record = JSON.parse(raw); } catch (ignore) { return { error: 'INVALID_RECORD' }; }
    if (!record || typeof record !== 'object' || Array.isArray(record) || record.version !== 1) return { error: 'INVALID_RECORD' };
    keys = Object.keys(record);
    if ((record.state === 'absent' || record.state === 'removed') && keys.length === 2) return { state: record.state };
    if (record.state === 'committed' && keys.length === 3 && validUrl(record.url)) return { state: 'committed', url: record.url };
    return { error: 'INVALID_RECORD' };
  }
  function write(state, url) {
    var record = { version: 1, state: state };
    if (state === 'committed') {
      if (!validUrl(url)) return { error: 'INVALID_SOURCE' };
      record.url = url.trim();
    } else if (state !== 'removed' || url !== undefined) return { error: 'INVALID_SOURCE' };
    try { storage.write(JSON.stringify(record)); } catch (ignore) { return { error: 'WRITE_FAILED' }; }
    return { ok: true };
  }
  return { read: read, committed: function (url) { return write('committed', url); },
    removed: function () { return write('removed'); } };
}
module.exports = { create: create };
