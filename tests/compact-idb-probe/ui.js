(function () {
  'use strict';
  var out = document.getElementById('output'), busy = false, buttons = document.getElementsByTagName('button');
  function state(text) { out.textContent = text; }
  function finish(error, result) {
    var name = error && error.name;
    busy = false;
    if (!/^(Error|AbortError|ConstraintError|QuotaExceededError|TimeoutError|UnknownError|InvalidStateError|VersionError)$/.test(name)) name = 'Error';
    state(error ? 'FAIL ' + name + '; stop and inspect the isolated lab' : 'PASS ' + JSON.stringify(result));
    out.setAttribute('data-status', error ? 'fail' : 'pass');
  }
  function run(size, reverse) {
    if (busy) return;
    busy = true; out.setAttribute('data-status', 'running');
    CompactLab.run(size, state, finish, reverse === true);
  }
  Array.prototype.forEach.call(buttons, function (button) {
    button.onclick = function () {
      if (busy) return;
      if (button.id === 'cleanup') {
        if (!window.confirm('Delete only the isolated synthetic lab database?')) return;
        busy = true; CompactLab.destroy(function (e) { finish(e, {deleted:CompactLab.database}); });
      } else run(Number(button.getAttribute('data-size')));
    };
  });
  window.startCompactLab = run;
}());
