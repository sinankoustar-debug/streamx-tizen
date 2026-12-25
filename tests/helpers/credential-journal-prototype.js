'use strict';

/* Host-only contract: every backend method must implement the documented atomic fence. */
function create(backend) {
  var maximum = 9007199254740991;
  function number(value) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value &&
      value >= 0 && value <= maximum;
  }
  function marker(value) {
    if (!value || Object.prototype.toString.call(value) !== '[object Object]' ||
        Object.keys(value).sort().join(',') !== 'generation,kind,state,version' ||
        value.version !== 1 || !number(value.generation)) return null;
    if (value.generation === 0) {
      if (value.kind !== 'none' || value.state !== 'empty') return null;
    } else if ((value.kind !== 'save' && value.kind !== 'delete') ||
        ['pending', 'saved', 'deleted', 'blocked'].indexOf(value.state) < 0 ||
        value.state === 'saved' && value.kind !== 'save' ||
        value.state === 'deleted' && value.kind !== 'delete') return null;
    return { version: 1, generation: value.generation, kind: value.kind, state: value.state };
  }
  function same(a, b) {
    return !!a && !!b && a.version === b.version && a.generation === b.generation &&
      a.kind === b.kind && a.state === b.state;
  }
  function ready() {
    var c = backend && backend.capability();
    return !!c && c.atomicJournal === true && c.journalIntegrity === true && c.fencedDispatch === true &&
      c.terminalSeal === true && c.atomicRestore === true;
  }
  function read() { return marker(backend.read()); }
  function begin(kind, consent) {
    try {
      if (consent !== true) return { error: 'CONSENT_REQUIRED' };
      if (kind !== 'save' && kind !== 'delete') return { error: 'INVALID' };
      if (!ready()) return { error: 'UNAVAILABLE' };
      var previous = read();
      if (!previous || previous.state === 'pending' || previous.state === 'blocked' && kind !== 'delete' ||
          previous.generation === maximum) return { error: 'BLOCKED' };
      var next = { version: 1, generation: previous.generation + 1, kind: kind, state: 'pending' };
      if (backend.compareAndSet(previous, next) !== true) return { error: 'BLOCKED' };
      if (!same(read(), next)) return { error: 'BLOCKED' };
      return { marker: next };
    } catch (ignore) { return { error: 'BLOCKED' }; }
  }
  function dispatch(input, value) {
    try {
      var expected = marker(input);
      if (!ready() || !expected || expected.state !== 'pending' || !same(read(), expected)) return { error: 'BLOCKED' };
      if (expected.kind === 'save' && (!value || typeof value.host !== 'string' ||
          typeof value.user !== 'string' || typeof value.pass !== 'string' ||
          !value.host || !value.user || !value.pass)) return { error: 'INVALID' };
      if (backend.start(expected, expected.kind === 'save' ?
          { host: value.host, user: value.user, pass: value.pass } : null,
          function () {}) !== true) return { error: 'BLOCKED' };
      return { status: 'pending' };
    } catch (ignore) { return { error: 'BLOCKED' }; }
  }
  function reconcile() {
    try {
      if (!ready()) return { error: 'UNAVAILABLE' };
      var pending = read();
      if (!pending || pending.state !== 'pending') return { error: 'BLOCKED' };
      var proof = backend.seal(pending);
      if (!proof || proof.terminal !== true || proof.generation !== pending.generation ||
          proof.kind !== pending.kind || ['success', 'failed'].indexOf(proof.outcome) < 0) return { error: 'BLOCKED' };
      var state = proof.outcome === 'failed' ? 'blocked' : pending.kind === 'save' ? 'saved' : 'deleted';
      var finalMarker = { version: 1, generation: pending.generation, kind: pending.kind, state: state };
      if (backend.compareAndSet(pending, finalMarker) !== true || !same(read(), finalMarker)) return { error: 'BLOCKED' };
      return state === 'blocked' ? { error: 'BLOCKED' } : { status: state };
    } catch (ignore) { return { error: 'BLOCKED' }; }
  }
  function restore() {
    try {
      if (!ready()) return { error: 'UNAVAILABLE' };
      var current = read();
      if (!current || current.state !== 'saved') return { error: 'BLOCKED' };
      var result = backend.readSaved(current);
      if (!result || result.confirmed !== true || !same(marker(result.marker), current) ||
          !same(read(), current) || !result.value ||
          typeof result.value.host !== 'string' || typeof result.value.user !== 'string' ||
          typeof result.value.pass !== 'string' || !result.value.host || !result.value.user || !result.value.pass) {
        return { error: 'BLOCKED' };
      }
      return { value: { host: result.value.host, user: result.value.user, pass: result.value.pass } };
    } catch (ignore) { return { error: 'BLOCKED' }; }
  }
  return {
    begin: begin, dispatch: dispatch, reconcile: reconcile, restore: restore,
    session: function (consent) { return consent === true ? { status: 'session' } : { error: 'CONSENT_REQUIRED' }; }
  };
}
module.exports = { create: create };
