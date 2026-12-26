'use strict';
(function (root) {
  var DB = 'streamx-catalog-v1', controller, enterHeld = false, accepted = false;
  function byId(id) { return root.document.getElementById(id); }
  function report(state) {
    byId('status').textContent = state.message;
    byId('detail').textContent = state.detail || '';
    byId('preflight').disabled = state.phase !== 'idle';
    byId('accept-loss').disabled = state.phase !== 'ready';
    byId('confirm').disabled = state.phase !== 'ready' || !accepted;
    if (root.document.activeElement && root.document.activeElement.disabled) {
      if (state.phase === 'ready') byId('accept-loss').focus();
      else byId('status').focus();
    }
  }
  function deleteDatabase(callbacks) {
    var request = root.indexedDB.deleteDatabase(DB);
    request.onblocked = callbacks.onblocked;
    request.onerror = callbacks.onerror;
    request.onsuccess = callbacks.onsuccess;
  }
  function boot() {
    var storage;
    try { storage = root.localStorage; } catch (ignore) { storage = null; }
    controller = root.StreamXSourceDiagnosticController.create({
      storage: storage, mirror: root.StreamXDiagnosticSourceMirror.create(storage),
      api: { preflight: root.StreamXSourcePreflight.create({
        indexedDB: root.indexedDB, keyRange: root.IDBKeyRange
      }), deleteDatabase: deleteDatabase }, onState: report
    });
    function activate(id) {
      if (id === 'preflight') controller.preflight();
      else if (id === 'accept-loss' && controller.state() === 'ready') {
        accepted = !accepted;
        byId(id).setAttribute('aria-pressed', accepted ? 'true' : 'false');
        byId(id).textContent = 'Verlust aller IndexedDB-Einstellungen akzeptieren: ' + (accepted ? 'JA' : 'NEIN');
        byId('confirm').disabled = !accepted;
      } else if (id === 'confirm') controller.deleteCatalog(accepted);
    }
    ['preflight', 'accept-loss', 'confirm'].forEach(function (id) {
      byId(id).onclick = function (event) { event.preventDefault(); };
    });
    root.document.addEventListener('keydown', function (event) {
      var key = event.keyCode, ids = ['preflight', 'accept-loss', 'confirm'];
      var current = ids.indexOf(root.document.activeElement && root.document.activeElement.id);
      var direction, next;
      if (key === 37 || key === 38) direction = -1;
      else if (key === 39 || key === 40) direction = 1;
      else if (key === 13) {
        event.preventDefault();
        if (!enterHeld && !event.repeat && current >= 0 && !byId(ids[current]).disabled) activate(ids[current]);
        enterHeld = true; return;
      } else return;
      event.preventDefault();
      next = current < 0 ? (direction > 0 ? -1 : ids.length) : current;
      do { next += direction; } while (next >= 0 && next < ids.length && byId(ids[next]).disabled);
      if (next >= 0 && next < ids.length) byId(ids[next]).focus();
    });
    root.document.addEventListener('keyup', function (event) { if (event.keyCode === 13) enterHeld = false; });
    controller.init();
    if (controller.state() === 'idle') byId('preflight').focus();
  }
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot);
  else boot();
}(this));
