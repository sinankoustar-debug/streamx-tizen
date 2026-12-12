(function () {
  'use strict';
  var options = { records: 100, size: 768, batch: 50, generations: 1 };
  var armed = false, resetConfirmed = false, held = false, lastOK = 0, pointer = null, rows = [], serial = 0;
  var byId = function (id) { return document.getElementById(id); };
  var core = window.IDBCapacity.create({ variant: window.CapacityVariant, indexedDB: window.indexedDB,
    keyRange: window.IDBKeyRange, log: function (event) {
      rows.push(JSON.stringify(event)); if (rows.length > 80) rows.shift();
      byId('events').textContent = rows.join('\n');
    } });
  byId('identity').textContent = window.CapacityVariant + ' / ' + core.databaseName;
  function permission() {
    byId('arm').textContent = 'Write permission: ' + (armed ? 'ARMED for one run' : 'LOCKED');
    byId('confirm-reset').textContent = 'Confirm probe reset / exclusive recovery: ' + (resetConfirmed ? 'YES' : 'NO');
  }
  function activate(button) {
    if (!button || button.disabled) return;
    var id = button.id, action = button.getAttribute('data-operation'), values;
    if (id === 'cancel') { core.cancel(); return; }
    if (core.busy()) return;
    if (id === 'back') { window.location.href = 'index.html'; return; }
    if (id === 'arm') { armed = !armed; permission(); return; }
    if (id === 'confirm-reset') { resetConfirmed = !resetConfirmed; permission(); return; }
    if (Object.prototype.hasOwnProperty.call(options, id)) {
      values = id === 'records' ? [100, 2000, 10000, 50000] : id === 'size' ? [768, 1400, 4096] :
        id === 'batch' ? [50, 250] : [1, 2];
      options[id] = values[(values.indexOf(options[id]) + 1) % values.length];
      button.textContent = id + ': ' + options[id]; armed = false; resetConfirmed = false; permission(); return;
    }
    if (!action) return;
    if (!armed || ((action === 'reset' || action === 'recover') && !resetConfirmed)) {
      byId('status').textContent = 'Rejected: arm writes and confirm reset or exclusive recovery when required.'; return;
    }
    armed = false; resetConfirmed = false; permission(); rows = []; serial += 1;
    var runId = window.CapacityVariant + '-' + Date.now() + '-' + serial;
    byId('status').textContent = runId + ' / ' + action + ' / ' + JSON.stringify(options);
    core.run(action, JSON.parse(JSON.stringify(options)), function (result) {
      byId('status').textContent = runId + ' / ' + action + ' / ' + JSON.stringify(result) +
        ' / logical estimates only; not native quota or TV performance';
    });
  }
  document.addEventListener('keydown', function (event) {
    var target = event.target, key = event.keyCode, time = Date.now();
    if (key === 13 && target.tagName === 'BUTTON') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.repeat === true || (held && time - lastOK < 700)) { lastOK = time; return; }
      held = true; lastOK = time; activate(target);
    } else if ([37, 38, 39, 40].indexOf(key) >= 0 && target.id !== 'events') {
      var buttons = document.querySelectorAll('#controls button'), i, at = -1;
      for (i = 0; i < buttons.length; i += 1) if (buttons[i] === target) at = i;
      if (at < 0) at = 0;
      else at = (at + (key === 37 || key === 38 ? buttons.length - 1 : 1)) % buttons.length;
      buttons[at].focus(); event.preventDefault();
    } else if ([10009, 8, 27].indexOf(key) >= 0) {
      event.preventDefault();
      if (core.busy()) core.cancel(); else byId('back').focus();
    }
  }, true);
  document.addEventListener('keyup', function (event) { if (event.keyCode === 13) held = false; }, true);
  document.addEventListener('mousedown', function (event) { pointer = event.button === 0 ? event.target : null; }, true);
  document.addEventListener('touchstart', function (event) { pointer = event.target; }, true);
  document.addEventListener('click', function (event) {
    if (event.target.tagName !== 'BUTTON') return;
    event.preventDefault(); event.stopImmediatePropagation();
    var accepted = pointer === event.target; pointer = null;
    if (accepted) activate(event.target);
  }, true);
  window.addEventListener('blur', function () { held = false; pointer = null; armed = false; resetConfirmed = false; permission(); });
  byId('records').focus();
}());
