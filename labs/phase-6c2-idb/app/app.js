(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var storage = window.Phase6C2Storage;
  var engine = null;
  var running = false;
  var confirmCleanup = false;
  var cleanupTarget = null;
  var measurementsLoaded = false;
  var measurementLoading = false;
  var measurementWaiters = [];
  var measurementPage = 0;
  var measurementPageSize = 8;
  var measurementRows = [];
  var measurementErrors = 0;
  var metricCapacity = null;
  var metricConfirm = null;
  var metricRemoving = false;
  var metricEpoch = 0;
  var metricStarting = false;
  var metricSuppressed = false;
  var metricStorageError = false;
  var currentRun = 0;
  var runCount = 0;
  var currentRunId = '';
  var lastState = null;
  var lastInventory = null;
  var pendingState = false;
  var writeActive = false;
  var activeProbe = null;
  var writeWindow = { start: null, end: null };
  var preferredFocus = '';
  var okHeld = false;
  var okQuietTimer = null;
  var bootId = 'boot-' + new Date().getTime().toString(36) + '-' +
    Math.floor(Math.random() * 16777216).toString(36);
  var idleRunId = 'idle-' + bootId;
  var metrics = window.Phase6C2Metrics.createAsyncMetrics({
    read: storage.readMetricData,
    write: storage.writeMetricData
  });

  function runId() {
    runCount += 1;
    return 'L-' + new Date().getTime().toString(36) + '-' + runCount.toString(36);
  }

  function safeMessage(error) {
    var code = error && error.code;
    if (typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)) return code;
    return 'UNEXPECTED_ERROR';
  }

  function append(text) {
    var list = byId('results');
    var item = document.createElement('li');
    item.textContent = text;
    list.insertBefore(item, list.firstChild);
    while (list.children.length > 40) list.removeChild(list.lastChild);
  }

  function setBusy(value) {
    running = value;
    if (value) clearMetricConfirmation();
    byId('measurement-run').disabled = value || metricRemoving || !metricCapacity ||
      !metricCapacity.runIds.length;
    byId('measurement-remove').disabled = byId('measurement-run').disabled;
    byId('variant').disabled = value;
    byId('rows').disabled = value;
    byId('fault').disabled = value;
    var buttons = document.querySelectorAll('#actions button');
    var i;
    for (i = 0; i < buttons.length; i += 1) {
      if (buttons[i].id !== 'cancel') buttons[i].disabled = value;
    }
    byId('cancel').disabled = !value;
    if (!value) {
      var recoveryCandidate = lastState && lastState.recoveryCandidate;
      var candidateCleanupRecovery = recoveryCandidate && lastState.locked &&
        lastState.cleanupPending && lastState.cleanupPending.recoveryCandidate;
      var emptyPending = lastInventory && lastInventory.pending && lastInventory.pendingCandidate &&
        lastInventory.pendingCandidate.valid && lastInventory.pendingCandidate.markerMissing &&
        lastInventory.pendingCandidate.empty;
      var pendingRecovery = lastInventory && lastInventory.pending &&
        lastInventory.pendingCandidate && lastInventory.pendingCandidate.valid && !emptyPending;
      byId('initialize').disabled = !!lastState || pendingState;
      byId('exchange').disabled = !lastState || !lastState.active || !!lastState.inactive ||
        !!recoveryCandidate || !!lastState.locked || pendingState;
      byId('checkpoint').disabled = !lastState || !lastState.active ||
        !!recoveryCandidate || !!lastState.locked || pendingState;
      var retiredRecovery = lastState && lastState.retired && !lastState.active &&
        lastState.inactive && lastState.cleanupPending && lastState.locked;
      byId('restart').disabled = !lastState ||
        (!lastState.active && !retiredRecovery && !candidateCleanupRecovery) ||
        (!lastState.restartProof && !lastState.locked) || (pendingState && !pendingRecovery);
      if (pendingRecovery) byId('restart').disabled = false;
      byId('retire').disabled = !lastState || !lastState.active || !!lastState.inactive ||
        !!recoveryCandidate || !lastState.restartProof || !lastState.restartProof.confirmed ||
        !!lastState.locked || pendingState;
      byId('cleanup').disabled = !lastState || (!lastState.inactive && !recoveryCandidate) ||
        !lastState.restartProof || !!lastState.locked || pendingState;
      if (emptyPending) byId('cleanup').disabled = false;
      byId('measure').disabled = !lastState || !lastState.active || !!lastState.locked || pendingState;
    }
  }

  function refreshStatus(callback) {
    storage.inspect(function (error, inventory) {
      if (error) {
        pendingState = true;
        lastState = null;
        if (!running) setBusy(false);
        byId('result').textContent = 'Bestandsprüfung fehlgeschlagen: ' + safeMessage(error);
        byId('result').className = 'error';
        if (callback) callback(error);
        return;
      }
      pendingState = !!(inventory && inventory.pending);
      lastInventory = inventory || null;
      lastState = inventory && inventory.state || null;
      var emptyTarget = inventory && inventory.pending && inventory.pendingCandidate &&
        inventory.pendingCandidate.valid && inventory.pendingCandidate.markerMissing &&
        inventory.pendingCandidate.empty && inventory.pendingCandidate.target;
      if (confirmCleanup && !sameTarget(cleanupTarget,
          emptyTarget || lastState && (lastState.recoveryCandidate || lastState.inactive))) {
        clearCleanup();
      }
      if (inventory && inventory.pending) {
        byId('result').textContent = emptyTarget ?
          'Kandidat ohne Marker und ohne Einträge gefunden. Nach vollständigem Neustart kann der leere Zustand nach doppelter Bestätigung geprüft und freigegeben werden.' :
          'Unklarer Schreib-/Löschzustand. Weitere Schreib- und Löschvorgänge bleiben gesperrt.';
      } else if (!lastState) {
        byId('result').textContent = 'Keine registrierte Testgeneration. Es wurde nichts angelegt.';
      } else {
        byId('result').textContent = 'Variante ' + lastState.variant + ', ' + lastState.rows +
          ' Datensätze je Gesamtkatalog, Generation ' + lastState.cycle +
        ', aktiv ' + (lastState.active ? lastState.active.id : 'keine') + ', inaktiv ' +
          (lastState.inactive ? lastState.inactive.id : 'keine') +
          ', logische Schätzung ' + lastState.logicalBytes + ' Byte.' +
          (lastState.recoveryCandidate ? ', verifizierter Kandidat ' + lastState.recoveryCandidate.id +
            ' (' + lastState.recoveryCandidate.committedRows + '/' +
            lastState.recoveryCandidate.rows + ' Einträge; Bereinigung nach Bestätigung)' : '') +
          (lastState.locked ? ' ZUSTAND GESPERRT.' : '');
      }
      byId('result').className = '';
      byId('variant-label').textContent = byId('variant').value === 'A' ?
        'A · zwei Generationen / eine Datenbank' : 'B · zwei benannte Katalogdatenbanken';
      if (!running) setBusy(false);
      if (callback) callback(null, lastState);
    });
  }

  function makeEngine(context, progress, probe) {
    return window.Phase6C2Core.create(storage, {
      fault: byId('fault').value || '',
      batchRows: byId('batch') ? Number(byId('batch').value) : 100,
      bootId: bootId,
      onWriteBatch: function (event) {
        if (!probe || probe.closed || probe.cancelled || event.outcome !== 'complete') return;
        if (probe.batches.length < 1100) probe.batches.push(event);
        else probe.truncated = true;
        if (!probe.started && event.kind === 'entries') {
          probe.started = true;
          try {
            storage.measureSuite(probe.db, probe.id, probe.rows, function (error, samples) {
              if (probe.closed || probe.cancelled) return;
              probe.samples = samples || [];
              probe.failed = !!error;
              probe.done = true;
            }, { timing: true, single: true, activeOnly: true,
              isCurrent: function () { return !probe.closed && !probe.cancelled; } });
          } catch (ignore) {
            probe.failed = true;
            probe.done = true;
          }
        }
      },
      onProgress: function (phase, count, total) {
        progress.phase = typeof phase === 'string' && /^[a-z-]+$/.test(phase) ? phase : '';
        if (probe && !probe.closed) probe.phase = progress.phase;
        writeActive = phase === 'write';
        if (phase === 'write') {
          if (writeWindow.start === null) writeWindow.start = new Date().getTime();
          writeWindow.end = new Date().getTime();
        }
        byId('progress').textContent = phase + ' · ' + count +
          (total > 0 ? '/' + total : ' geprüft');
      },
      onMetric: function (name, milliseconds) {
        if (name === 'Aufbau · Schreiben' || name === 'Wechsel · Aufbau') writeActive = false;
        addMeasurement(measurementName(name, context), milliseconds);
      }
    });
  }

  function execute(label, action, recovery) {
    if (running || metricRemoving || metricStarting) return;
    metricStarting = true;
    metricEpoch += 1;
    metrics.getCapacity(function (capacityError, capacity) {
      metricStarting = false;
      if (capacityError || !capacity.free) {
        if (recovery) {
          metricSuppressed = true;
          executeReady(label, action);
          return;
        }
        byId('result').textContent = capacityError ?
          'Messplätze nicht verfügbar: ' + safeMessage(capacityError) :
          'Messspeicher voll. Bitte einen abgeschlossenen Messlauf entfernen.';
        byId('result').className = 'error';
        if (!capacityError) {
          updateCapacity(capacity);
          byId('measurement-run').focus();
        }
        return;
      }
      updateCapacity(capacity);
      metricSuppressed = false;
      executeReady(label, action);
    });
  }

  function executeReady(label, action) {
    clearCleanup();
    writeWindow = { start: null, end: null };
    var context = measurementContext();
    var selected = settings();
    var progress = { phase: '' };
    var probe = label === 'Vollständiger Katalogwechsel' && lastState && lastState.active ?
      { db: lastState.active.db, id: lastState.active.id, rows: lastState.rows,
        batches: [], samples: [], inputs: [], inputsDropped: 0,
        started: false, done: false, closed: false } : null;
    activeProbe = probe;
    engine = makeEngine(context, progress, probe);
    preferredFocus = document.activeElement && document.activeElement.id || 'status-button';
    currentRun += 1;
    var thisRun = currentRun;
    currentRunId = runId();
    if (probe) probe.runId = currentRunId;
    byId('run-id').textContent = currentRunId;
    byId('status').textContent = 'Läuft: ' + label;
    byId('progress').textContent = '—';
    byId('elapsed').textContent = '0 ms';
    setBusy(true);
    var started = new Date().getTime();
    action(engine, function (error, result, elapsed) {
      if (thisRun !== currentRun) return;
      writeActive = false;
      if (probe) finishExchangeProbe(probe, context, error);
      if (activeProbe === probe) activeProbe = null;
      var duration = typeof elapsed === 'number' ? elapsed : new Date().getTime() - started;
      byId('elapsed').textContent = duration + ' ms';
      byId('status').textContent = error ? 'GESTOPPT / FEHLER' : 'ABGESCHLOSSEN';
      var detail = error ? safeMessage(error) : (result && result.phase || 'OK');
      var actionMessage = error ?
        label + ' gestoppt: ' + detail + '. Keine automatische Wiederholung.' :
        label + ' abgeschlossen: ' + detail + '.';
      if (error) {
        addMeasurement(measurementName('Aktion ' + label, context), duration,
          error.code === 'LAB_CANCELLED' ? 'abort' : 'error');
      }
      append(byId('run-id').textContent + ' · ' + label + ' · ' + detail + ' · ' + duration + ' ms');
      byId('result').textContent = actionMessage;
      byId('result').className = error ? 'error' : '';
      showMeasurements();
      saveMeasurements(function (saveError) {
        refreshStatus(function (inspectError) {
          var inventoryMessage = byId('result').textContent;
          var quotaMessage = '';
          if (detail === 'SIMULATED_QUOTA' || detail === 'NATIVE_QUOTA') {
            var candidate = !inspectError && lastInventory && lastInventory.pendingCandidate;
            var target = candidate && candidate.target;
            var committed = candidate && candidate.committedCount;
            quotaMessage = ' Variante ' + selected.variant + ', Stufe ' + selected.rows +
              ', letzte Phase ' + (progress.phase || 'unbekannt') + '.';
            if (candidate && candidate.valid && target &&
                target.variant === selected.variant && target.count === selected.rows &&
                typeof committed === 'number' && isFinite(committed) &&
                Math.floor(committed) === committed && committed >= 0 && committed <= selected.rows) {
              quotaMessage += ' Schreibfortschritt laut Kandidatenmarker: ' + committed + '/' +
                selected.rows + ' Einträge (nicht vollverifiziert).';
            } else {
              quotaMessage += ' Schreibfortschritt laut Kandidatenmarker nicht verfügbar.';
            }
          }
          byId('result').textContent = actionMessage + quotaMessage + ' ' + inventoryMessage +
            (metricSuppressed ? ' Wiederherstellung ohne Messwertspeicherung (Messspeicher voll oder nicht verfügbar).' : '') +
            (saveError ? ' Messwerte nicht gesichert: ' + safeMessage(saveError) + '.' : '');
          byId('result').className = error || inspectError || saveError ? 'error' : '';
          currentRunId = '';
          metricSuppressed = false;
          metricEpoch += 1;
          setBusy(false);
          refreshCapacity();
          var focusTarget = byId(preferredFocus);
          if (!focusTarget || focusTarget.disabled) focusTarget = byId('status-button');
          if (focusTarget) focusTarget.focus();
        });
      });
    });
  }

  function settings() {
    return {
      variant: byId('variant').value,
      rows: Number(byId('rows').value),
      batch: byId('batch') ? Number(byId('batch').value) : 100
    };
  }

  function measurementContext() {
    return lastState ?
      { variant: lastState.variant, rows: lastState.rows, batch: byId('batch') ? Number(byId('batch').value) : 100 } :
      settings();
  }

  function measurementName(name, context) {
    context = context || measurementContext();
    return context.variant + ' · ' + context.rows + ' · Batch ' + context.batch + ' · ' + name;
  }

  function sameTarget(a, b) {
    return !!a && !!b && a.id === b.id && a.db === b.db && a.cycle === b.cycle;
  }

  function monotoneNow() {
    if (!window.performance || typeof window.performance.now !== 'function') return null;
    try {
      var value = window.performance.now();
      return typeof value === 'number' && isFinite(value) ? value : null;
    } catch (ignore) { return null; }
  }

  function positiveIntersection(a, b, c, d) {
    return Math.max(a, c) < Math.min(b, d);
  }

  function finishExchangeProbe(probe, context, actionError) {
    var names = ['Öffnen', 'Erste Liste', 'Gruppe', 'Seite', 'Indexsuche', 'Nachbarsender'];
    var i, j, sample, batch, label, overlap, waiting, valid, writeClock, missingWriteClock;
    probe.closed = true;
    for (i = 0; i < names.length; i += 1) {
      sample = null;
      for (j = 0; j < probe.samples.length; j += 1) {
        if (probe.samples[j].name === names[i]) { sample = probe.samples[j]; break; }
      }
      if (probe.cancelled || actionError && actionError.code === 'LAB_CANCELLED') sample = null;
      label = 'offen';
      if (sample) {
        valid = typeof sample.requested === 'number' && typeof sample.finished === 'number' &&
          isFinite(sample.requested) && isFinite(sample.finished) && sample.requested <= sample.finished;
        if (!valid) label = 'Zeitbasis fehlt';
        else if (typeof sample.first === 'number' && isFinite(sample.first) &&
            sample.requested <= sample.first && sample.first <= sample.finished && !probe.truncated) {
          overlap = false;
          waiting = false;
          writeClock = false;
          missingWriteClock = false;
          for (j = 0; j < probe.batches.length; j += 1) {
            batch = probe.batches[j];
            if (typeof batch.first !== 'number' || typeof batch.finished !== 'number' ||
                !isFinite(batch.first) || !isFinite(batch.finished) || batch.first > batch.finished) {
              missingWriteClock = true;
              continue;
            }
            writeClock = true;
            if (positiveIntersection(sample.first, sample.finished, batch.first, batch.finished)) overlap = true;
            if (sample.requested < batch.finished && sample.first >= batch.finished &&
                sample.finished >= batch.finished) waiting = true;
          }
          label = overlap ? 'Zeitüberschneidung' : waiting ? 'Warten möglich' :
            writeClock && !missingWriteClock ? 'kein Nachweis' : 'Schreibzeit fehlt';
        }
      }
      addMeasurement(measurementName(names[i] + ' · während Schreiben · ' + label, context),
        sample && sample.ms, !sample ? (probe.failed || actionError ? 'error' : 'missing') : null,
        null, probe.runId);
    }
    finishInputProbe(probe, context, actionError);
  }

  function finishInputProbe(probe, context, actionError) {
    var inputs = probe.inputs, i, j, input, batch, label, overlap, clockMissing;
    if (!inputs.length) {
      addMeasurement(measurementName('Ereignisschleife · Wechsel · keine Eingabe', context),
        null, 'missing', null, probe.runId);
      return;
    }
    for (i = 0; i < inputs.length; i += 1) {
      input = inputs[i];
      label = 'offen';
      if (!probe.cancelled && !actionError) {
        if (!input.done) label = 'Timer ausstehend';
        else if (input.start === null || input.end === null ||
            input.start > input.end) label = 'Zeitbasis fehlt';
        else if (!probe.truncated) {
          overlap = false;
          clockMissing = !probe.batches.length;
          for (j = 0; j < probe.batches.length; j += 1) {
            batch = probe.batches[j];
            if (batch.outcome !== 'complete') continue;
            if (typeof batch.first !== 'number' || typeof batch.finished !== 'number' ||
                !isFinite(batch.first) || !isFinite(batch.finished) || batch.first > batch.finished) {
              clockMissing = true;
              continue;
            }
            if (positiveIntersection(input.start, input.end, batch.first, batch.finished)) overlap = true;
          }
          label = overlap ? 'Zeitüberschneidung' : clockMissing ? 'Schreibzeit fehlt' :
            input.phase === 'verify' ? 'Prüfung ohne Überschneidung' : 'kein Nachweis';
        }
      }
      addMeasurement(measurementName('Ereignisschleife · Wechsel · ' + label +
        (label === 'Zeitüberschneidung' ? ' · während Schreiben' : ''), context),
        input.end !== null && input.start !== null && input.end >= input.start ?
          input.end - input.start : null,
        input.end === null || input.start === null || input.end < input.start ?
          'missing' : null, null, probe.runId);
    }
    if (probe.inputsDropped) {
      addMeasurement(measurementName('Ereignisschleife · Wechsel · Puffer voll', context),
        null, 'missing', null, probe.runId);
    }
  }

  function clearCleanup() {
    confirmCleanup = false;
    cleanupTarget = null;
    byId('cleanup').textContent = '6 · Inaktiven Bestand bereinigen';
  }

  function addMeasurement(name, value) {
    if (metricSuppressed) return;
    var outcome = arguments.length > 2 ? arguments[2] : null;
    var overlap = arguments.length > 3 ? arguments[3] : null;
    var targetRunId = arguments.length > 4 ? arguments[4] : currentRunId || idleRunId;
    var match = /^([AB]) · (\d+) · Batch (\d+) · (.*)$/.exec(name);
    var variant = match ? match[1] + '/' + match[2] + '/batch-' + match[3] : 'unknown';
    var detail = match ? match[4] : name;
    var phase = /Leerlauf/.test(detail) ? 'idle' :
      (/während Schreiben/.test(detail) || /Schreiben/.test(detail) || writeActive ? 'write' : 'other');
    var path = detail.replace(/^Leerlauf · /, '').replace(/ · Leerlauf/g, '')
      .replace(/ · während Schreiben/g, '') || 'unknown';
    metrics.record({
      runId: targetRunId,
      variant: variant,
      phase: phase,
      path: path,
      durationMs: typeof value === 'number' && isFinite(value) ? value : null,
      failed: outcome === 'error' || outcome === 'abort',
      missing: outcome === 'missing'
    }, function (error) {
      if (error) measurementErrors += 1;
      showMeasurements();
      refreshCapacity();
    });
    if (overlap) {
      metrics.record({
        runId: currentRunId || idleRunId,
        variant: variant,
        phase: phase,
        path: path + ' · overlap-candidate',
        durationMs: null,
        missing: true
      }, function () {});
    }
  }

  function showMeasurements() {
    metrics.getAllSummaries(function (error, summaries) {
      if (error) {
        byId('measurements').textContent = 'Messwertansicht nicht verfügbar: ' + safeMessage(error);
        return;
      }

      var i, table, row, cell, labels, values, start, end, pageCount;
      measurementRows = summaries || [];
      pageCount = Math.max(1, Math.ceil(measurementRows.length / measurementPageSize));
      measurementPage = Math.min(measurementPage, pageCount - 1);
      start = measurementPage * measurementPageSize;
      end = Math.min(measurementRows.length, start + measurementPageSize);
      labels = ['Lauf-ID', 'Variante / Phase / Pfad', 'Anzahl', 'Median ms', 'p95 ms',
        'Ausreißer', 'Fehler', 'Fehlend', 'Verdrängt'];
      table = document.createElement('table');
      row = document.createElement('tr');
      for (i = 0; i < labels.length; i += 1) {
        cell = document.createElement('th');
        cell.textContent = labels[i];
        row.appendChild(cell);
      }
      table.appendChild(row);
      for (i = start; i < end; i += 1) {
        var summary = measurementRows[i];
        row = document.createElement('tr');
        values = [summary.runId,
          summary.variant + ' / ' + summary.phase + ' / ' + summary.path,
          summary.count || '0 · offen', summary.median === null ? '—' : summary.median,
          summary.p95 === null ? '—' : summary.p95, summary.outliers,
          summary.failures, summary.missing, summary.dropped];
        for (var valueAt = 0; valueAt < values.length; valueAt += 1) {
          cell = document.createElement('td');
          cell.textContent = String(values[valueAt]);
          row.appendChild(cell);
        }
        table.appendChild(row);
      }
      var target = byId('measurements');
      while (target.firstChild) target.removeChild(target.firstChild);
      target.appendChild(table);
      byId('measurements-page').textContent = (measurementPage + 1) + ' / ' + pageCount +
        (measurementErrors ? ' · Speicherfehler ' + measurementErrors : '');
      byId('measurements-prev').disabled = measurementPage <= 0;
      byId('measurements-next').disabled = measurementPage >= pageCount - 1;
    });
  }

  function clearMetricConfirmation() {
    metricConfirm = null;
    byId('measurement-remove').textContent = 'Messlauf entfernen';
    byId('measurement-confirm').textContent = '';
  }

  function updateCapacity(capacity) {
    metricCapacity = capacity;
    var select = byId('measurement-run');
    var selected = select.value;
    while (select.firstChild) select.removeChild(select.firstChild);
    var i, option;
    for (i = 0; i < capacity.runIds.length; i += 1) {
      option = document.createElement('option');
      option.value = capacity.runIds[i];
      option.textContent = capacity.runIds[i];
      select.appendChild(option);
    }
    if (capacity.runIds.indexOf(selected) >= 0) select.value = selected;
    select.disabled = metricRemoving || running || !capacity.runIds.length;
    byId('measurement-remove').disabled = select.disabled;
    byId('measurement-capacity').textContent =
      'Freie Messplätze: ' + capacity.free + ' / ' + capacity.limit;
  }

  function refreshCapacity() {
    metrics.getCapacity(function (error, capacity) {
      if (error) {
        metricCapacity = null;
        metricStorageError = true;
        byId('measurement-capacity').textContent = 'Messplätze nicht verfügbar';
        return;
      }
      metricStorageError = false;
      updateCapacity(capacity);
    });
  }

  byId('measurement-run').onchange = clearMetricConfirmation;
  byId('measurement-remove').onblur = clearMetricConfirmation;
  byId('measurement-remove').onclick = function () {
    var id = byId('measurement-run').value;
    if (running || metricStarting || metricRemoving || !id) return;
    if (metricConfirm !== id) {
      metricConfirm = id;
      byId('measurement-remove').textContent = 'Erneut OK · Messlauf entfernen';
      byId('measurement-confirm').textContent = 'Messlauf ' + id + ' entfernen? Zurück bricht ab.';
      return;
    }
    metricRemoving = true;
    metricEpoch += 1;
    if (id === idleRunId) idleRunId = '';
    clearMetricConfirmation();
    byId('measurement-remove').disabled = true;
    byId('measurement-run').disabled = true;
    metrics.getCapacity(function (error, capacity) {
      if (error || running || capacity.runIds.indexOf(id) < 0 ||
          byId('measurement-run').value !== id) {
        metricRemoving = false;
        if (!error) updateCapacity(capacity);
        byId('measurement-confirm').textContent = 'Messlauf nicht entfernt.';
        return;
      }
      metrics.clearRun(id, function (clearError, removed) {
        if (clearError) {
          metrics.reload(function (reloadError) {
            metricRemoving = false;
            byId('measurement-confirm').textContent =
              'Freigabe fehlgeschlagen oder unklar; Bestand erneut prüfen.';
            if (!reloadError) { refreshCapacity(); showMeasurements(); }
            else {
              metricStorageError = true;
              metricCapacity = null;
              byId('measurement-capacity').textContent =
                'Messplätze nicht verfügbar. Bestand prüfen für erneuten Versuch.';
            }
          });
          return;
        }
        metricRemoving = false;
        byId('measurement-confirm').textContent = removed ?
          'Messlauf ' + id + ' entfernt.' : 'Messlauf nicht gefunden.';
        refreshCapacity();
        showMeasurements();
      });
    });
  };

  function loadMeasurements(callback) {
    refreshCapacity();
    if (measurementsLoaded) {
      showMeasurements();
      if (callback) callback(null);
      return;
    }
    if (callback) measurementWaiters.push(callback);
    if (measurementLoading) return;
    measurementLoading = true;
    metrics.getAllSummaries(function (error) {
      measurementLoading = false;
      if (error) {
        byId('result').textContent = 'Messwerte konnten nicht gelesen werden: ' + safeMessage(error);
      } else {
        measurementsLoaded = true;
        showMeasurements();
      }
      var waiters = measurementWaiters;
      measurementWaiters = [];
      waiters.forEach(function (waiter) { waiter(error); });
    });
  }

  function saveMeasurements(callback) {
    metrics.flush(callback || function () {});
  }

  function measureCurrent(callback) {
    if (!storage.measureSuite || !lastState || !lastState.active || lastState.locked || pendingState) {
      callback(new Error('LAB_MEASUREMENT_UNAVAILABLE'));
      return;
    }
    var state = lastState;
    storage.measureSuite(state.active.db, state.active.id, state.rows, function (error, result) {
      if (error) { callback(error); return; }
      var i;
      for (i = 0; i < result.length; i += 1) addMeasurement(
        state.variant + ' · ' + state.rows + ' · Batch ' +
        (byId('batch') ? Number(byId('batch').value) : 100) +
        ' · Leerlauf · ' + result[i].name, result[i].ms);
      showMeasurements();
      callback(null, { phase: 'measurements', count: result.length });
    });
  }

  function resetEngineAction(name, fn, recovery) {
    execute(name, function (activeEngine, callback) {
      var value = settings();
      fn(activeEngine, value, callback);
    }, recovery);
  }

  byId('measurements-prev').onclick = function () {
    if (measurementPage > 0) {
      measurementPage -= 1;
      showMeasurements();
    }
  };
  byId('measurements-next').onclick = function () {
    if ((measurementPage + 1) * measurementPageSize < measurementRows.length) {
      measurementPage += 1;
      showMeasurements();
    }
  };

  byId('status-button').onclick = function () {
    clearCleanup();
    refreshStatus(function (error) {
      if (!error && metricStorageError) {
        metrics.reload(function (reloadError) {
          if (!reloadError) loadMeasurements();
          else byId('measurement-capacity').textContent = 'Messplätze nicht verfügbar';
        });
      } else if (!error) loadMeasurements();
    });
  };
  byId('variant').onchange = function () {
    clearCleanup();
    byId('variant-label').textContent = this.value === 'A' ?
      'A · zwei Generationen / eine Datenbank' : 'B · zwei benannte Katalogdatenbanken';
  };
  byId('initialize').onclick = function () {
    resetEngineAction('Ersten Gesamtkatalog schreiben', function (activeEngine, value, callback) {
      activeEngine.initialize(value.variant, value.variant, value.rows, callback);
    });
  };
  byId('exchange').onclick = function () {
    resetEngineAction('Vollständiger Katalogwechsel', function (activeEngine, value, callback) {
      activeEngine.exchange(value.variant, value.variant, value.rows, callback);
    });
  };
  byId('checkpoint').onclick = function () {
    resetEngineAction('Neustart-Prüfpunkt speichern', function (activeEngine, value, callback) {
      activeEngine.checkpoint(callback);
    });
  };
  byId('restart').onclick = function () {
    resetEngineAction('Neustartnachweis', function (activeEngine, value, callback) {
      activeEngine.verifyRestart(callback);
    }, true);
  };
  byId('retire').onclick = function () {
    resetEngineAction('Variante stilllegen', function (activeEngine, value, callback) {
      activeEngine.retire(callback);
    });
  };
  byId('cleanup').onclick = function () {
    if (!confirmCleanup) {
      var pendingCandidate = lastInventory && lastInventory.pending && lastInventory.pendingCandidate;
      var pendingTarget = pendingCandidate && pendingCandidate.valid && pendingCandidate.markerMissing &&
        pendingCandidate.empty && pendingCandidate.target;
      if (!pendingTarget && (!lastState || (!lastState.inactive && !lastState.recoveryCandidate))) return;
      confirmCleanup = true;
      var cleanupRef = pendingTarget || lastState.recoveryCandidate || lastState.inactive;
      cleanupTarget = { id: cleanupRef.id, db: cleanupRef.db, cycle: cleanupRef.cycle };
      byId('cleanup').textContent = 'Bestätigen · Laborbestand löschen';
      byId('result').textContent = pendingTarget ?
        'Nur nach vollständigem Neustart: erneut OK bestätigt die Prüfung und Freigabe des leeren Kandidaten. Kein Katalog wird gelöscht.' :
        'Nur nach erfolgreichem Neustartnachweis: erneut OK bestätigt ausschließlich den zuvor erneut geprüften inaktiven Bestand/Kandidaten.';
      byId('cleanup').focus();
      return;
    }
    var target = cleanupTarget;
    clearCleanup();
    resetEngineAction('Bestätigte Bereinigung', function (activeEngine, value, callback) {
      activeEngine.cleanup(true, callback, target);
    }, true);
  };
  byId('cleanup').onblur = clearCleanup;
  byId('rows').onchange = clearCleanup;
  byId('fault').onchange = clearCleanup;
  if (byId('batch')) byId('batch').onchange = clearCleanup;
  byId('measure').onclick = function () {
    execute('Gepaarte Zugriffspfade', function (activeEngine, callback) {
      refreshStatus(function (error) {
        if (error) callback(error);
        else measureCurrent(callback);
      });
    });
  };
  byId('cancel').onclick = function () {
    if (activeProbe) activeProbe.cancelled = true;
    if (engine) engine.cancel();
  };

  function recordExchangeInput(probe, began) {
    if (probe.closed || probe.cancelled) return;
    if (probe.inputs.length >= 128) { probe.inputsDropped += 1; return; }
    var input = { start: began, end: null, done: false, phase: probe.phase };
    probe.inputs.push(input);
    window.setTimeout(function () {
      if (probe.closed || probe.cancelled) return;
      input.end = monotoneNow();
      input.done = true;
    }, 0);
  }

  document.addEventListener('keydown', function (event) {
    var beganMonotone = activeProbe && !activeProbe.closed ? monotoneNow() : null;
    var inputFocus = document.activeElement && document.activeElement.id;
    var ownerInput = inputFocus && inputFocus.indexOf('owner-') === 0;
    if (event.keyCode === 13 || event.key === 'Enter') {
      if (okHeld || event.repeat === true) {
        event.preventDefault();
        event.stopPropagation();
      } else {
        okHeld = true;
      }
      if (okQuietTimer !== null) window.clearTimeout(okQuietTimer);
      okQuietTimer = window.setTimeout(function () {
        okHeld = false;
        okQuietTimer = null;
      }, 700);
      if (event.repeat === true) return;
    }
    if (ownerInput && !(event.keyCode >= 37 && event.keyCode <= 40)) return;
    if (event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') {
      if (metricConfirm) {
        clearMetricConfirmation();
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (confirmCleanup) {
        clearCleanup();
        byId('result').textContent = 'Bereinigung nicht bestätigt.';
        event.preventDefault();
        event.stopPropagation();
      }
    }
    if (event.keyCode >= 37 && event.keyCode <= 40) {
      if ((event.keyCode === 37 || event.keyCode === 39) &&
          document.activeElement && document.activeElement.tagName === 'SELECT') {
        var select = document.activeElement;
        var step = event.keyCode === 37 ? -1 : 1;
        select.selectedIndex = (select.selectedIndex + step + select.options.length) % select.options.length;
        if (select.onchange) select.onchange();
        event.preventDefault();
        if (activeProbe && !ownerInput && inputFocus !== 'measurement-run') recordExchangeInput(activeProbe, beganMonotone);
        return;
      }
      var controls = document.querySelectorAll('#variant, #rows, #fault, #batch, #actions button, #measurement-pages button, #measurement-run, #owner-experiment button, #owner-rows, #owner-metric-run');
      var enabled = [], i, current = -1, direction = (event.keyCode === 37 || event.keyCode === 38) ? -1 : 1;
      for (i = 0; i < controls.length; i += 1) if (!controls[i].disabled) enabled.push(controls[i]);
      for (i = 0; i < enabled.length; i += 1) if (enabled[i] === document.activeElement) current = i;
      if (enabled.length) {
        event.preventDefault();
        enabled[(current + direction + enabled.length) % enabled.length].focus();
      }
      if (ownerInput || (document.activeElement && document.activeElement.id.indexOf('owner-') === 0)) return;
    }
    if (event.keyCode === 10009) return;
    if (inputFocus === 'measurement-run' || inputFocus === 'measurement-remove' ||
        inputFocus === 'measurements-prev' || inputFocus === 'measurements-next') return;
    if (document.activeElement && (document.activeElement.id === 'measurement-run' ||
        document.activeElement.id === 'measurement-remove' ||
        document.activeElement.id === 'measurements-prev' ||
        document.activeElement.id === 'measurements-next')) return;
    if (activeProbe) {
      recordExchangeInput(activeProbe, beganMonotone);
      return;
    }
    if (!running && (!idleRunId || !metricCapacity || metricCapacity.free <= 1)) return;
    var began = new Date().getTime();
    var capturedEpoch = metricEpoch;
    var phase = writeActive ? 'während Schreiben' : running ? 'während Prüfung/Wechsel' : 'Leerlauf';
    var sampleName = measurementName('Eingabeverzögerung · ' + phase);
    window.setTimeout(function () {
      if (capturedEpoch !== metricEpoch || metricRemoving) return;
      var delay = new Date().getTime() - began;
      var overlap = writeActive && writeWindow.start !== null ? {
        writeStart: writeWindow.start,
        inputAt: began,
        writeEnd: writeWindow.end,
        candidate: true
      } : null;
      addMeasurement(sampleName, delay, null, overlap);
      showMeasurements();
    }, 0);
  }, true);
  document.addEventListener('keyup', function (event) {
    if (event.keyCode === 13 || event.key === 'Enter') {
      okHeld = false;
      if (okQuietTimer !== null) window.clearTimeout(okQuietTimer);
      okQuietTimer = null;
    }
  }, true);

  window.addEventListener('beforeunload', storage.closeAll, false);
  byId('status').textContent = 'UNVOLLSTÄNDIG · nicht für TV-Versuche freigegeben';
  window.setTimeout(refreshCapacity, 0);
}());
