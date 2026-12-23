(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var component = window.Phase6C2FencedIDB;
  var metrics = window.Phase6C2OwnerMetrics;
  var busy = false;
  var limitedNavigation = false;
  var epoch = 0;
  var owner = null;
  var preparedHere = false;
  var confirmation = false;
  var count = 0;
  var actionLimitMs = 900000;
  var cancelActive = null;
  var metricRows = [];
  var metricConfirmation = null;
  var metricsReadEpoch = 0;
  var cleanupConfirm = null;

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
    limitedNavigation = false;
    for (i = 0; i < nodes.length; i += 1) {
      nodes[i].disabled = nodes[i].id === 'owner-cancel' ? !value : value;
    }
    byId('owner-quick').disabled = value || preparedHere;
    if (byId('owner-cancel')) byId('owner-cancel').disabled = !value;
    if (byId('owner-metric-run')) {
      byId('owner-metric-run').disabled = value || !metricRows.length;
      byId('owner-metric-remove').disabled = value || !metricRows.length;
    }
  }
  function clearMetricConfirmation(keepMessage) {
    metricConfirmation = null;
    byId('owner-metric-remove').textContent = 'Owner-Messlauf entfernen';
    if (keepMessage !== true) byId('owner-metric-confirm').textContent = '';
  }
  function renderMetrics() {
    var readEpoch = ++metricsReadEpoch;
    metrics.read(function (error, rows) {
      var list = byId('owner-metrics');
      var select = byId('owner-metric-run');
      var selected = select.value;
      var i, item, row, option;
      if (readEpoch !== metricsReadEpoch) return;
      if (error) {
        metricRows = [];
        select.disabled = true;
        byId('owner-metric-remove').disabled = true;
        byId('owner-capacity').textContent = 'Messspeicherfehler: ' + code(error);
        return;
      }
      clearMetricConfirmation(true);
      while (list.firstChild) list.removeChild(list.firstChild);
      while (select.firstChild) select.removeChild(select.firstChild);
      metricRows = [];
      byId('owner-capacity').textContent = rows.length + '/' + metrics.limit +
        ' persistente Laufplätze; keine automatische Verdrängung, keine Leerlaufproben.';
      for (i = rows.length - 1; i >= 0; i -= 1) {
        row = rows[i];
        if (row.status !== 'pending') {
          metricRows.push(row);
          option = document.createElement('option');
          option.value = row.id;
          option.textContent = row.id + ' · ' + row.status;
          select.appendChild(option);
        }
        item = document.createElement('li');
        item.textContent = row.id + ' · ' + row.variant + '/' + row.phase + '/' + row.path +
          ' · ' + row.status + ' · Öffnen ' + display(row.openMs) +
          ' · erste Liste ' + display(row.firstListMs) + ' · nutzbar ' + display(row.usableMs) +
          ' · Fehler ' + row.error + ' · fehlend ' + row.missing;
        list.appendChild(item);
      }
      if (selected) select.value = selected;
      if (select.selectedIndex < 0 && select.options.length) select.selectedIndex = 0;
      select.disabled = (busy && !limitedNavigation) || !metricRows.length;
      byId('owner-metric-remove').disabled = busy || !metricRows.length;
    });
  }
  function display(value) {
    return typeof value === 'number' && isFinite(value) ? Math.round(value) + ' ms' : 'offen';
  }

  function run(path, operation) {
    if (busy) return;
    confirmation = false;
    clearMetricConfirmation();
    byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
    clearList();
    controls(true);
    var token = ++epoch;
    var started = now();
    var focus = document.activeElement && document.activeElement.id;
    var deadline = null;
    var deadlineExpired = false;
    var cancellationRequested = false;
    var cancellationSummary = null;
    var actionDone = false;
    var metricPending = true;
    var metricReserved = false;
    var metricIdentityInvalid = false;
    var unrecorded = false;
    var unrecordedCode = '';
    var publicationStarted = false;
    count += 1;
    var record = {
      id: 'owner-' + new Date().getTime().toString(36) + '-' +
        Math.floor(Math.random() * 16777216).toString(36) + '-' + count,
      variant: 'fenced', phase: 'reserve-metric', path: path, status: 'pending',
      openMs: null, firstListMs: null, usableMs: null,
      error: '', missing: 'open,first-list,usable (pending/interrupted)'
    };
    function current() { return token === epoch; }
    function clearDeadline() {
      if (deadline !== null && typeof window.clearTimeout === 'function') {
        window.clearTimeout(deadline);
      }
      deadline = null;
    }
    function finishCancellation() {
      var errorCode;
      var message;
      var finishEpoch;
      if (!cancellationRequested || !cancellationSummary || metricPending || actionDone) return;
      actionDone = true;
      cleanupConfirm = null;
      clearDeadline();
      cancelActive = null;
      finishEpoch = epoch;
      if (owner) owner.close();
      owner = null;
      clearList();
      controls(false);
      errorCode = cancellationSummary.publicationCommitted ? 'PUBLICATION_COMMITTED' :
        (cancellationSummary.ambiguous ? 'PUBLICATION_UNCERTAIN' :
          (deadlineExpired ? 'ACTION_TIMEOUT' : 'ACTION_CANCELLED'));
      if (path === 'lab-cleanup-no-restart') {
        message = errorCode + ' · Laborbereinigung unterbrochen: Bereits bestätigte Löschbatches bleiben bestehen. ' +
          'Aktiven Bestand nicht löschen; Zustand und Recovery manuell prüfen. Kein Neustartnachweis.';
      } else if (cancellationSummary.publicationCommitted) {
        message = 'VERÖFFENTLICHT · PUBLICATION_COMMITTED: Der Abbruch kam nach dem atomaren Commit. Der neue aktive Zeiger ist bestätigt; nicht erneut veröffentlichen.';
      } else if (cancellationSummary.ambiguous) {
        message = 'PUBLICATION_UNCERTAIN · ABBRUCH UNGEWISS: Transaktion wurde nicht sicher als abgebrochen bestätigt. Nicht erneut starten; vollständige Prüfung/Recovery manuell ausführen.';
      } else if (publicationStarted && cancellationSummary.aborted) {
        message = errorCode + ' · ABGEBROCHEN: Veröffentlichungstransaktion wurde abgebrochen; der vorherige aktive Zeiger bleibt bestehen. Kandidaten/Reservierung können verbleiben; Recovery manuell prüfen.';
      } else {
        message = errorCode + ' · ABGEBROCHEN: Aktive Veröffentlichung nicht erfolgt. Zwischenstand kann verbleiben; vollständige Prüfung/Recovery manuell prüfen.';
      }
      if (metricIdentityInvalid) message +=
        ' METRICS_IDENTITY_INVALID: Messlaufreservierung kann offen bleiben.';
      if (unrecorded) {
        status('OHNE MESSWERT · ' + unrecordedCode + ' · ' + errorCode + ' · ' + message);
      } else {
        status(message);
      }
      if (metricReserved) {
        record.usableMs = elapsed(started);
        record.status = cancellationSummary.publicationCommitted ? 'complete' : 'error';
        record.error = errorCode;
        record.missing = record.missing || (cancellationSummary.publicationCommitted ?
          'cancel-after-publication;' : 'cancelled;');
        metrics.finish(record, function (metricError) {
          if (epoch !== finishEpoch) return;
          if (metricError) status(byId('owner-status').textContent +
            ' Messabschluss fehlgeschlagen: ' + code(metricError) + '; gespeicherter Lauf bleibt offen.');
          renderMetrics();
        });
      } else if (!unrecorded) {
        renderMetrics();
      }
      if (focus && byId(focus) && !byId(focus).disabled) byId(focus).focus();
      else byId('owner-verify').focus();
    }
    function requestCancel(reason) {
      if (!busy || actionDone || cancellationRequested) return;
      cancellationRequested = true;
      cleanupConfirm = null;
      deadlineExpired = reason === 'ACTION_TIMEOUT';
      epoch += 1;
      if (byId('owner-cancel')) byId('owner-cancel').disabled = true;
      status((unrecorded ? 'OHNE MESSWERT · ' + unrecordedCode + ' · ' : '') +
        (deadlineExpired ? '15-Minuten-Limit erreicht. ' : 'Abbruch angefordert. ') +
        'Warte auf Settlement eigener Katalogtransaktionen/Anfragen' +
        (metricPending ? ' und Messlauf-Reservierung' : '') +
        '; solange nicht erneut starten oder schließen.');
      if (!owner && metricPending) {
        cancellationSummary = { settled: true, aborted: false,
          ambiguous: false, publicationCommitted: false };
        finishCancellation();
        return;
      }
      if (!owner || typeof owner.cancel !== 'function') {
        status('ABBRUCH NICHT BESTÄTIGT: IDB-Kündigungsschnittstelle fehlt. Aktion bleibt gesperrt; nicht erneut starten.');
        return;
      }
      owner.cancel(function (error, summary) {
        if (error || !summary || summary.settled !== true) {
          status('ABBRUCH NICHT BESTÄTIGT: Transaktionsstatus ungeklärt. Aktion bleibt gesperrt; nicht erneut starten.');
          return;
        }
        cancellationSummary = summary;
        finishCancellation();
      });
    }
    function exposeLimitedNavigation() {
      if (actionDone || !cancellationRequested) return;
      limitedNavigation = true;
      byId('owner-reload').disabled = false;
      byId('owner-metrics-refresh').disabled = false;
      byId('owner-rows').disabled = false;
      byId('owner-metric-run').disabled = !metricRows.length;
      byId('owner-metric-remove').disabled = true;
      byId('owner-cancel').disabled = true;
      status((unrecorded ? 'OHNE MESSWERT · ' + unrecordedCode + ' · ' : '') +
        '15-MINUTEN-LIMIT · AUSGANG UNGEWISS: IDB-Anfrage oder Transaktion noch offen. ' +
        'Keine neue Katalogaktion oder Messwertlöschung; Messwerte ansehen oder Dokument neu laden. ' +
        'Nach Laden Zustand prüfen; ein Commit kann bereits erfolgt sein.');
      if (document.activeElement && document.activeElement.disabled) byId('owner-reload').focus();
    }
    cancelActive = requestCancel;
    function finish(error, message) {
      var errorMessage;
      if (!current()) return;
      actionDone = true;
      cleanupConfirm = null;
      clearDeadline();
      cancelActive = null;
      if (owner) owner.close();
      owner = null;
      if (error && !unrecorded) clearList();
      if (error && path === 'lab-cleanup-no-restart') {
        errorMessage = code(error) + ' · Laborbereinigung gestoppt. Bestätigte Löschbatches können bestehen bleiben; ' +
          'Zustand und Recovery manuell prüfen. Kein Neustartnachweis.';
      } else if (error && code(error) === 'PUBLICATION_COMMIT_UNKNOWN') {
        errorMessage = 'PUBLICATION_UNCERTAIN: Der atomare Commit lieferte keinen bestätigten Zustand. Nicht erneut veröffentlichen; vollständige Prüfung/Recovery manuell ausführen.';
      } else if (error && publicationStarted) {
        errorMessage = code(error) + ' · PUBLICATION_NOT_COMMITTED: Die Veröffentlichung meldete einen Transaktionsfehler; der vorherige aktive Zeiger bleibt bestehen. Kandidaten/Reservierung können verbleiben.';
      } else if (error) {
        errorMessage = code(error) + ' · PRE_PUBLICATION_FAILURE: Die Veröffentlichung wurde noch nicht begonnen; der vorherige aktive Zeiger bleibt bestehen. Zwischenstand kann verbleiben.';
      }
      status(unrecorded ? 'OHNE MESSWERT · ' + unrecordedCode + ' · ' +
        (error ? errorMessage : message) :
        (error ? 'GESPERRT · ' + errorMessage : message));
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
        if (metricReserved) {
          metrics.finish(record, function (metricError) {
            if (!current()) return;
            if (metricError) status(byId('owner-status').textContent +
              ' Messabschluss fehlgeschlagen: ' + code(metricError) + '; gespeicherter Lauf bleibt offen.');
            renderMetrics();
          });
        }
      }, 0);
    }
    function invoke(method, args, callback, allowedError) {
      if (!current() || actionDone) return;
      if (method === 'switchPointer') publicationStarted = true;
      args = args || [];
      args.push(function (error, value) {
        if (!error && method === 'switchPointer') publicationStarted = true;
        if (!current() || actionDone) return;
        if (error) {
          if (allowedError && code(error) === allowedError) {
            callback(null, error);
          } else finish(error);
          return;
        }
        callback(value);
      });
      try { owner[method].apply(owner, args); }
      catch (error) { finish(error); }
    }
    var context = {
      record: record,
      phase: function (phase) {
        record.phase = phase;
        status((unrecorded ? 'OHNE MESSWERT · ' : '') + path + ' · ' + phase +
          ' (Abbruch wartet auf Transaktionsabschluss)');
      },
      invoke: invoke,
      open: function (allowCreate, callback) {
        var began = now();
        record.phase = 'open-existing';
        owner.open(function (error) {
          if (!current() || actionDone) return;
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
      confirmLabCleanup: function (proof, callback) {
        if (!current() || actionDone) return;
        record.phase = 'await-lab-cleanup-confirmation';
        cleanupConfirm = function () {
          cleanupConfirm = null;
          byId('owner-lab-cleanup').disabled = true;
          callback();
        };
        byId('owner-lab-cleanup').disabled = false;
        byId('owner-lab-cleanup').focus();
        status('WARNUNG: Rückfallkatalog ' + proof.inactive + ' · Generation ' +
          proof.inactiveGenerationId + ' · Wechsel ' + proof.exchangeId +
          ' wird entfernt. Beständigkeit nach echtem Neustart unbestätigt. ' +
          'Erneut OK zur getrennten Bestätigung; Zurück oder Fokusverlust bricht ab.');
      },
      finish: finish
    };
    deadline = window.setTimeout(function () {
      requestCancel('ACTION_TIMEOUT');
      exposeLimitedNavigation();
    }, actionLimitMs);
    status('Messlauf reservieren … (Zeitlimit 15 Minuten)');
    metrics.begin(record, function (error, reservation) {
      metricPending = false;
      if (!error) {
        if (reservation && reservation.id === record.id && reservation.legacy === true &&
            typeof reservation.incarnation === 'undefined' &&
            typeof reservation.instance === 'undefined') {
          metricReserved = true;
        } else if (reservation && reservation.id === record.id &&
            typeof reservation.incarnation === 'number' &&
            isFinite(reservation.incarnation) && reservation.incarnation > 0 &&
            reservation.incarnation <= 9007199254740991 &&
            Math.floor(reservation.incarnation) === reservation.incarnation &&
            typeof reservation.instance === 'string' &&
            /^[0-9a-f]{32}$/.test(reservation.instance)) {
          metricReserved = true;
          record.incarnation = reservation.incarnation;
          record.instance = reservation.instance;
        } else {
          metricIdentityInvalid = true;
          error = { code: 'METRICS_IDENTITY_INVALID' };
        }
      }
      if (cancellationRequested) {
        finishCancellation();
        return;
      }
      if (!current()) return;
      if (error) {
        if (path === 'full-verification' || path === 'explicit-recovery') {
          unrecorded = true;
          unrecordedCode = code(error);
          status('OHNE MESSWERT · ' + code(error) +
            ' · Vollprüfung/Recovery läuft unaufgezeichnet; Persistenz fehlt.');
        } else {
          actionDone = true;
          clearDeadline();
          if (owner) owner.close();
          owner = null;
          controls(false);
          status('Aktion nicht gestartet: ' + code(error) + '. Keine Messwerte verdrängt.' +
            (metricIdentityInvalid ? ' Messlaufreservierung kann offen bleiben.' : ''));
          renderMetrics();
          return;
        }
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
  byId('owner-checkpoint').onclick = function () {
    run('checkpoint', function (action) {
      action.open(false, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('persistent-restart-checkpoint');
          action.invoke('saveRestartCheckpoint', [snapshot], function (checkpoint) {
            action.finish(null, 'Prüfpunkt ' + checkpoint.checkpointId +
              ' dauerhaft gespeichert: Instanz, Revision, aktive/inaktive Generation und Wechsel-ID gebunden. ' +
              'Kein Prozessneustartnachweis; die separate Laborbereinigung braucht eine neue Vollprüfung und Bestätigung.');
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
              ' aktive Fixtures vollständig geprüft; persistenter Prüfpunkt stimmt. ' +
              'Dies belegt keinen Prozessneustart. Nachweis verworfen; keine Cleanup-Autorisierung der UI.');
          });
        });
      });
    });
  };
  byId('owner-lab-cleanup').onclick = function () {
    if (cleanupConfirm) {
      cleanupConfirm();
      return;
    }
    if (busy) return;
    run('lab-cleanup-no-restart', function (action) {
      action.open(false, function () {
        action.invoke('snapshot', [], function (snapshot) {
          action.phase('full-active-scan-no-restart');
          action.invoke('verifyForLabCleanup', [snapshot], function (proof) {
            action.confirmLabCleanup(proof, function () {
              action.phase('reserve-lab-cleanup');
              action.invoke('reserveLabCleanup', [snapshot, action.record.id,
                proof.inactive, true, proof], function (reservation) {
                function batch(expected) {
                  action.phase('lab-cleanup-batch');
                  action.invoke('cleanupBatch', [expected, 50], function (updated) {
                    action.invoke('finishCleanup', [updated], function (finished, incomplete) {
                      if (incomplete) {
                        window.setTimeout(function () { batch(updated); }, 0);
                      } else {
                        action.finish(null, 'Laborbereinigung abgeschlossen: inaktive Generation ' +
                          proof.inactive + ' entfernt. Kein Neustartnachweis; ' +
                          'Beständigkeit nach echtem Neustart unbestätigt.');
                      }
                    }, 'CLEANUP_INCOMPLETE');
                  });
                }
                batch(reservation);
              });
            });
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
              action.invoke('saveRestartCheckpoint', [released], function () {
                action.phase('full-active-scan');
                action.invoke('verifyRestart', [released], function (proof) {
                  action.finish(null, 'Reservierung freigegeben; ' + proof.count +
                    ' aktive Fixtures voll geprüft. Kandidaten bleiben erhalten/ggf. belegt. ' +
                    'Kein Prozessneustartnachweis, keine Löschung.');
                });
              });
            });
          });
        });
      });
    });
  };
  byId('owner-metrics-refresh').onclick = function () {
    if (!busy || limitedNavigation) renderMetrics();
  };
  byId('owner-metric-run').onchange = clearMetricConfirmation;
  byId('owner-metric-remove').onblur = clearMetricConfirmation;
  byId('owner-metric-remove').onclick = function () {
    var id = byId('owner-metric-run').value;
    var row = null;
    var i;
    if (busy || !id) return;
    for (i = 0; i < metricRows.length; i += 1) {
      if (metricRows[i].id === id) row = metricRows[i];
    }
    if (!row) return;
    if (metricConfirmation !== row) {
      metricConfirmation = row;
      byId('owner-metric-remove').textContent = 'Erneut OK · Owner-Messlauf entfernen';
      byId('owner-metric-confirm').textContent = 'Messlauf ' + id +
        ' entfernen? Zurück bricht ab.';
      return;
    }
    clearMetricConfirmation();
    metricsReadEpoch += 1;
    controls(true);
    byId('owner-cancel').disabled = true;
    metrics.remove(id, row, function (error) {
      controls(false);
      byId('owner-metric-confirm').textContent = error ?
        'Freigabe fehlgeschlagen oder unklar: ' + code(error) + '. Bestand erneut lesen.' :
        'Messlauf ' + id + ' entfernt.';
      renderMetrics();
    });
  };
  if (byId('owner-cancel')) {
    byId('owner-cancel').disabled = true;
    byId('owner-cancel').onclick = function () {
      if (cancelActive) cancelActive('USER_CANCEL');
    };
  }
  byId('owner-recover').onblur = function () {
    confirmation = false;
    byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
  };
  byId('owner-lab-cleanup').onblur = function () {
    if (cleanupConfirm && cancelActive) cancelActive('USER_CANCEL');
  };
  byId('owner-reload').onclick = function () {
    if (!busy || limitedNavigation) window.location.reload();
  };
  document.addEventListener('keydown', function (event) {
    if ((event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') &&
        cleanupConfirm && cancelActive) {
      cancelActive('USER_CANCEL');
      event.preventDefault();
    }
    if ((event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') &&
        confirmation) {
      confirmation = false;
      byId('owner-recover').textContent = 'Unterbrochene Reservierung freigeben (ohne Löschen)';
      status('Recovery nicht bestätigt.');
      event.preventDefault();
    }
    if ((event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') &&
        metricConfirmation) {
      clearMetricConfirmation();
      byId('owner-metric-confirm').textContent = 'Freigabe nicht bestätigt.';
      event.preventDefault();
    }
  }, false);
  window.addEventListener('beforeunload', function () {
    var closingOwner = owner;
    epoch += 1;
    cleanupConfirm = null;
    owner = null;
    if (closingOwner) {
      if (typeof closingOwner.cancel === 'function') {
        closingOwner.cancel(function () { closingOwner.close(); });
      } else closingOwner.close();
    }
  }, false);
}());
