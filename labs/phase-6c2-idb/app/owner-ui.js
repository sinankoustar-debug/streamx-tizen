(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var component = window.Phase6C2FencedIDB;
  var metrics = window.Phase6C2OwnerMetrics;
  var busy = false;
  var epoch = 0;
  var owner = null;
  var preparedHere = false;
  var confirmation = false;
  var count = 0;

  function now() {
    var value;
    if (!window.performance || typeof window.performance.now !== 'function') return null;
    try {
      value = window.performance.now();
      return typeof value === 'number' && isFinite(value) && value >= 0 ? value : null;
    } catch (ignore) { return null; }
  }
  function elapsed(start) {
    var end = now();
    return start === null || end === null || end < start ? null : end - start;
  }
  function code(error) {
    return error && /^[A-Z0-9_]{1,64}$/.test(error.code) ? error.code : 'UNEXPECTED_ERROR';
  }
  function status(text) { byId('owner-status').textContent = text; }
  function clearList() {
    var list = byId('owner-list');
    while (list.firstChild) list.removeChild(list.firstChild);
  }
  function controls(value) {
    var nodes = document.querySelectorAll('#owner-experiment button, #owner-rows');
    var i;
    busy = value;
    for (i = 0; i < nodes.length; i += 1) nodes[i].disabled = value;
    byId('owner-quick').disabled = value || preparedHere;
  }
  function renderMetrics() {
    metrics.read(function (error, rows) {
      var list = byId('owner-metrics');
      var i, item, row;
      if (error) {
        byId('owner-capacity').textContent = 'Messspeicherfehler: ' + code(error);
        return;
      }
      while (list.firstChild) list.removeChild(list.firstChild);
      byId('owner-capacity').textContent = rows.length + '/' + metrics.limit +
        ' persistente Laufplätze; keine automatische Verdrängung, keine Leerlaufproben.';
      for (i = rows.length - 1; i >= 0; i -= 1) {
        row = rows[i];
        item = document.createElement('li');
        item.textContent = row.id + ' · ' + row.variant + '/' + row.phase + '/' + row.path +
          ' · ' + row.status + ' · Öffnen ' + display(row.openMs) +
          ' · erste Liste ' + display(row.firstListMs) + ' · nutzbar ' + display(row.usableMs) +
          ' · Fehler ' + row.error + ' · fehlend ' + row.missing;
        list.appendChild(item);
      }
    });
  }
  function display(value) {
    return typeof value === 'number' && isFinite(value) ? Math.round(value) + ' ms' : 'offen';
  }

  function run(path, operation) {
    if (busy) return;
    confirmation = false;
    byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
    clearList();
    controls(true);
    var token = ++epoch;
    var started = now();
    var focus = document.activeElement && document.activeElement.id;
    count += 1;
    var record = {
      id: 'owner-' + new Date().getTime().toString(36) + '-' +
        Math.floor(Math.random() * 16777216).toString(36) + '-' + count,
      variant: 'fenced', phase: 'reserve-metric', path: path, status: 'pending',
      openMs: null, firstListMs: null, usableMs: null,
      error: '', missing: 'open,first-list,usable (pending/interrupted)'
    };
    function current() { return token === epoch; }
    function finish(error, message) {
      if (!current()) return;
      if (owner) owner.close();
      owner = null;
      if (error) clearList();
      status(error ? 'GESPERRT: ' + code(error) +
        '. Keine Liste freigegeben. Vollprüfung / separate Recovery manuell wählen.' : message);
      window.setTimeout(function () {
        if (!current()) return;
        controls(false);
        if (focus && byId(focus) && !byId(focus).disabled) byId(focus).focus();
        else byId('owner-verify').focus();
        record.usableMs = elapsed(started);
        record.status = error ? 'error' : 'complete';
        record.error = error ? code(error) : '';
        record.missing = (record.openMs === null ? 'open;' : '') +
          (record.firstListMs === null ? 'first-list;' : '') +
          (record.usableMs === null ? 'usable;' : '');
        metrics.finish(record, function (metricError) {
          if (!current()) return;
          if (metricError) status(byId('owner-status').textContent +
            ' Messabschluss fehlgeschlagen: ' + code(metricError) + '; gespeicherter Lauf bleibt offen.');
          renderMetrics();
        });
      }, 0);
    }
    function invoke(method, args, callback) {
      if (!current()) return;
      args = args || [];
      args.push(function (error, value) {
        if (!current()) return;
        if (error) { finish(error); return; }
        callback(value);
      });
      try { owner[method].apply(owner, args); }
      catch (error) { finish(error); }
    }
    var context = {
      record: record,
      phase: function (phase) {
        record.phase = phase;
        status(path + ' · ' + phase + ' (manuell; kein Timeout / kein Cancel)');
      },
      invoke: invoke,
      open: function (allowCreate, callback) {
        var began = now();
        record.phase = 'open-existing';
        owner.open(function (error) {
          if (!current()) return;
          if (error && allowCreate && error.code === 'DB_NOT_INITIALIZED') {
            record.phase = 'explicit-create';
            invoke('create', [], function () { record.openMs = elapsed(began); callback(); });
          } else if (error) finish(error);
          else { record.openMs = elapsed(began); callback(); }
        });
      },
      show: function (page) {
        var i, item;
        for (i = 0; i < page.records.length; i += 1) {
          item = document.createElement('li');
          item.textContent = page.records[i].key + ' · ' + page.records[i].value;
          byId('owner-list').appendChild(item);
        }
        record.firstListMs = elapsed(started);
      },
      finish: finish
    };
    status('Messlauf reservieren …');
    metrics.begin(record, function (error) {
      if (!current()) return;
      if (error) {
        controls(false);
        status('Aktion nicht gestartet: ' + code(error) + '. Keine Messwerte verdrängt.');
        renderMetrics();
        return;
      }
      owner = new component.Owner();
      operation(context);
    });
  }

  byId('owner-prepare').onclick = function () {
    var total = Number(byId('owner-rows').value);
    if ([30, 60, 120, 240, 50000].indexOf(total) === -1) return;
    run('prepare', function (action) {
      preparedHere = true;
      action.open(true, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('reserve-write');
          action.invoke('reserveWrite', [snapshot, action.record.id,
            snapshot.active === 'A' ? 'B' : 'A'], function (reservation) {
            var written = 0;
            function batch(expected) {
              var records = [], i;
              action.phase('write-' + written + '/' + total);
              for (i = written + 1; i <= Math.min(total, written + 50); i += 1) {
                records.push(component.fixtureRecord(i));
              }
              action.invoke('writeBatch', [expected, records], function (updated) {
                written += records.length;
                if (written < total) {
                  window.setTimeout(function () { batch(updated); }, 0);
                  return;
                }
                action.phase('full-candidate-verification');
                action.invoke('verifyCandidate', [updated], function (verified) {
                  action.phase('atomic-publication-full-recheck');
                  action.invoke('switchPointer', [verified], function () {
                    action.finish(null, total +
                      ' Fixtures vollständig geprüft und atomar publiziert. Neues Dokument laden, dann Schnellstart. Aktiver Altbestand nie gelöscht.');
                  });
                });
              });
            }
            batch(reservation);
          });
        });
      });
    });
  };
  byId('owner-quick').onclick = function () {
    if (preparedHere) return;
    run('quick-read', function (action) {
      action.open(false, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('bounded-page');
          // 49 returned records plus the component's one validated lookahead: at most 50.
          action.invoke('readFirstPage', [snapshot, 49], function (page) {
            action.show(page);
            action.finish(null, 'Begrenzte Fixture-Seite: ' + page.records.length +
              ' angezeigt, ' + page.recordsVisited + ' geprüft, Metadatenzahl ' +
              page.metadata.count + '. Kein Vollbeweis, kein Cleanup-Nachweis. Dokument-Reopen, kein Prozess-/TV-Neustart.');
          });
        });
      });
    });
  };
  byId('owner-verify').onclick = function () {
    run('full-verification', function (action) {
      action.open(false, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('full-active-scan');
          action.invoke('verifyRestart', [snapshot], function (proof) {
            action.finish(null, proof.count +
              ' aktive Fixtures vollständig geprüft. Nachweis verworfen; keine Cleanup-Autorisierung der UI.');
          });
        });
      });
    });
  };
  byId('owner-recover').onclick = function () {
    if (busy) return;
    if (!confirmation) {
      confirmation = true;
      byId('owner-recover').textContent = 'Nochmals OK: Reservierung übernehmen/freigeben; keine Daten löschen';
      status('Separate Recovery bestätigen. Kandidat bleibt liegen; keine automatische Publikation oder Bereinigung. Zurück bricht Bestätigung ab.');
      return;
    }
    run('explicit-recovery', function (action) {
      action.open(false, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('recover-release');
          action.invoke('recover', [snapshot, action.record.id], function (recovered) {
            action.invoke('release', [recovered], function (released) {
              action.phase('full-active-scan');
              action.invoke('verifyRestart', [released], function (proof) {
                action.finish(null, 'Reservierung freigegeben; ' + proof.count +
                  ' aktive Fixtures voll geprüft. Kandidaten bleiben erhalten/ggf. belegt. Keine Löschung, kein Cleanup-Nachweis.');
              });
            });
          });
        });
      });
    });
  };
  byId('owner-metrics-refresh').onclick = function () { if (!busy) renderMetrics(); };
  byId('owner-recover').onblur = function () {
    confirmation = false;
    byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
  };
  byId('owner-reload').onclick = function () { if (!busy) window.location.reload(); };
  document.addEventListener('keydown', function (event) {
    if ((event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') &&
        confirmation) {
      confirmation = false;
      byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
      status('Recovery nicht bestätigt.');
      event.preventDefault();
    }
  }, false);
  window.addEventListener('beforeunload', function () {
    epoch += 1;
    if (owner) owner.close();
  }, false);
}());
