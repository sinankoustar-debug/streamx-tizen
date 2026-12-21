(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var storage = window.Phase6C1Storage;
  var engine = null;
  var running = false;
  var confirmCleanup = false;
  var samples = [];
  var currentRun = 0;
  var runCount = 0;
  var lastState = null;
  var pendingState = false;
  var writeActive = false;
  var preferredFocus = '';
  var okHeld = false;
  var okQuietTimer = null;
  var bootId = 'boot-' + new Date().getTime().toString(36) + '-' +
    Math.floor(Math.random() * 16777216).toString(36);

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
      byId('initialize').disabled = !!lastState || pendingState;
      byId('exchange').disabled = !lastState || !lastState.active || !!lastState.inactive || !!lastState.locked || pendingState;
      byId('checkpoint').disabled = !lastState || !lastState.active || !!lastState.locked || pendingState;
      byId('restart').disabled = !lastState || !lastState.active ||
        (!lastState.restartProof && !lastState.locked) || pendingState;
      byId('retire').disabled = !lastState || !lastState.active || !!lastState.inactive ||
        !lastState.restartProof || !lastState.restartProof.confirmed || !!lastState.locked || pendingState;
      byId('cleanup').disabled = !lastState || !lastState.inactive || !lastState.restartProof || !!lastState.locked || pendingState;
      byId('measure').disabled = !lastState || !!lastState.locked || pendingState;
    }
  }

  function refreshStatus(callback) {
    storage.inspect(function (error, inventory) {
      if (error) {
        byId('result').textContent = 'Bestandsprüfung fehlgeschlagen: ' + safeMessage(error);
        byId('result').className = 'error';
        if (callback) callback(error);
        return;
      }
      pendingState = !!(inventory && inventory.pending);
      lastState = inventory && inventory.state || null;
      if (inventory && inventory.pending) {
        byId('result').textContent = 'Unklarer Schreib-/Löschzustand. Weitere Schreib- und Löschvorgänge bleiben gesperrt.';
      } else if (!lastState) {
        byId('result').textContent = 'Keine registrierte Testgeneration. Es wurde nichts angelegt.';
      } else {
        byId('result').textContent = 'Variante ' + lastState.variant + ', ' + lastState.rows +
          ' Datensätze je Gesamtkatalog, Generation ' + lastState.cycle +
        ', aktiv ' + (lastState.active ? lastState.active.id : 'keine') + ', inaktiv ' +
          (lastState.inactive ? lastState.inactive.id : 'keine') +
          ', logische Schätzung ' + lastState.logicalBytes + ' Byte.' +
          (lastState.locked ? ' ZUSTAND GESPERRT.' : '');
      }
      byId('variant-label').textContent = byId('variant').value === 'A' ?
        'A · zwei Generationen / eine Datenbank' : 'B · zwei benannte Katalogdatenbanken';
      if (!running) setBusy(false);
      if (callback) callback(null, lastState);
    });
  }

  function makeEngine() {
    return window.Phase6C1Core.create(storage, {
      fault: byId('fault').value || '',
      bootId: bootId,
      onProgress: function (phase, count, total) {
        writeActive = phase === 'write';
        byId('progress').textContent = phase + ' · ' + count + '/' + total;
      },
      onMetric: function (name, milliseconds) {
        if (name === 'Aufbau · Schreiben' || name === 'Wechsel · Aufbau') writeActive = false;
        addMeasurement(byId('variant').value + ' · ' + name, milliseconds);
      }
    });
  }

  function execute(label, action) {
    if (running) return;
    engine = makeEngine();
    preferredFocus = document.activeElement && document.activeElement.id || 'status-button';
    currentRun += 1;
    var thisRun = currentRun;
    byId('run-id').textContent = runId();
    byId('status').textContent = 'Läuft: ' + label;
    byId('progress').textContent = '—';
    byId('elapsed').textContent = '0 ms';
    setBusy(true);
    var started = new Date().getTime();
    action(engine, function (error, result, elapsed) {
      if (thisRun !== currentRun) return;
      writeActive = false;
      setBusy(false);
      var duration = typeof elapsed === 'number' ? elapsed : new Date().getTime() - started;
      byId('elapsed').textContent = duration + ' ms';
      byId('status').textContent = error ? 'GESTOPPT / FEHLER' : 'ABGESCHLOSSEN';
      var detail = error ? safeMessage(error) : (result && result.phase || 'OK');
      if (error) {
        addMeasurement(byId('variant').value + ' · Aktion ' + label, duration,
          error.code === 'LAB_CANCELLED' ? 'abort' : 'error');
      }
      append(byId('run-id').textContent + ' · ' + label + ' · ' + detail + ' · ' + duration + ' ms');
      byId('result').textContent = error ?
        label + ' gestoppt: ' + detail + '. Keine automatische Wiederholung.' :
        label + ' abgeschlossen: ' + detail + '.';
      byId('result').className = error ? 'error' : '';
      showMeasurements();
      saveMeasurements(function () {
        refreshStatus(function () {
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
      rows: Number(byId('rows').value)
    };
  }

  function addMeasurement(name, value) {
    var outcome = arguments.length > 2 ? arguments[2] : null;
    samples.push({ name: name, value: value, outcome: outcome });
    if (samples.length > 100) samples.shift();
  }

  function summarize(name) {
    var values = samples.filter(function (sample) { return sample.name === name; })
      .filter(function (sample) { return !sample.outcome; })
      .map(function (sample) { return sample.value; }).sort(function (a, b) { return a - b; });
    if (!values.length) return { count: 0, median: '—', p95: '—', outliers: 0 };
    var median = values[Math.floor((values.length - 1) / 2)];
    var p95 = values[Math.ceil(values.length * 0.95) - 1];
    var outliers = values.filter(function (value) { return median > 0 && value > median * 2; }).length;
    return { count: values.length, median: median, p95: p95, outliers: outliers };
  }

  function showMeasurements() {
    var names = [], i, summary, table = document.createElement('table');
    var labels = ['Messpunkt', 'Anzahl', 'Median ms', 'p95 ms', 'Ausreißer > 2× Median', 'Abbrüche/Fehler'];
    var row = document.createElement('tr'), cell;
    for (i = 0; i < labels.length; i += 1) {
      cell = document.createElement('th');
      cell.textContent = labels[i];
      row.appendChild(cell);
    }
    table.appendChild(row);
    for (i = 0; i < samples.length; i += 1) {
      if (names.indexOf(samples[i].name) < 0) names.push(samples[i].name);
    }
    for (i = 0; i < names.length; i += 1) {
      summary = summarize(names[i]);
      row = document.createElement('tr');
      var failures = samples.filter(function (sample) {
        return sample.name === names[i] && (sample.outcome === 'abort' || sample.outcome === 'error');
      }).length;
      var values = [names[i], summary.count, summary.median, summary.p95, summary.outliers, failures];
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
  }

  function loadMeasurements() {
    if (!storage.readMeasurements) return;
    storage.readMeasurements(function (error, saved) {
      if (error) {
        byId('result').textContent = 'Messwerte konnten nicht gelesen werden: ' + safeMessage(error);
        return;
      }
      samples = Array.isArray(saved) ? saved.slice(0, 100) : [];
      showMeasurements();
    });
  }

  function saveMeasurements(callback) {
    if (!storage.saveMeasurements) { if (callback) callback(null); return; }
    storage.saveMeasurements(samples.slice(-100), callback || function () {});
  }

  function measureCurrent(callback) {
    if (!storage.measureSuite || !lastState) {
      callback(new Error('LAB_MEASUREMENT_UNAVAILABLE'));
      return;
    }
    storage.measureSuite(lastState.active.db, lastState.active.id, lastState.rows, function (error, result) {
      if (error) { callback(error); return; }
      var i;
      for (i = 0; i < result.length; i += 1) addMeasurement(lastState.variant + ' · ' + result[i].name, result[i].ms);
      showMeasurements();
      callback(null, { phase: 'measurements', count: result.length });
    });
  }

  function resetEngineAction(name, fn) {
    execute(name, function (activeEngine, callback) {
      var value = settings();
      fn(activeEngine, value, callback);
    });
  }

  byId('status-button').onclick = function () {
    saveMeasurements(function (saveError) {
      if (saveError) {
        byId('result').textContent = 'Messwerte konnten nicht gesichert werden: ' + safeMessage(saveError);
        return;
      }
      refreshStatus(function (error) {
        if (!error) loadMeasurements();
      });
    });
  };
  byId('variant').onchange = function () {
    confirmCleanup = false;
    byId('cleanup').textContent = '6 · Inaktiven Bestand bereinigen';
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
    });
  };
  byId('retire').onclick = function () {
    resetEngineAction('Variante stilllegen', function (activeEngine, value, callback) {
      activeEngine.retire(callback);
    });
  };
  byId('cleanup').onclick = function () {
    if (!confirmCleanup) {
      confirmCleanup = true;
      byId('cleanup').textContent = 'Bestätigen · inaktiven Laborbestand löschen';
      byId('result').textContent = 'Nur nach erfolgreichem Neustartnachweis: erneut OK bestätigt ausschließlich den inaktiven Laborbestand.';
      byId('cleanup').focus();
      return;
    }
    confirmCleanup = false;
    byId('cleanup').textContent = '6 · Inaktiven Bestand bereinigen';
    resetEngineAction('Bestätigte Bereinigung', function (activeEngine, value, callback) {
      activeEngine.cleanup(true, callback);
    });
  };
  byId('measure').onclick = function () {
    execute('Gepaarte Zugriffspfade', function (activeEngine, callback) {
      refreshStatus(function (error) {
        if (error) callback(error);
        else measureCurrent(callback);
      });
    });
  };
  byId('cancel').onclick = function () {
    if (engine) engine.cancel();
  };

  document.addEventListener('keydown', function (event) {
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
    if (event.keyCode === 10009 || event.key === 'Escape' || event.key === 'Backspace') {
      if (confirmCleanup) {
        confirmCleanup = false;
        byId('cleanup').textContent = '6 · Inaktiven Bestand bereinigen';
        byId('result').textContent = 'Bereinigung nicht bestätigt.';
        event.preventDefault();
        event.stopPropagation();
      }
    }
    if (event.keyCode >= 37 && event.keyCode <= 40) {
      var controls = document.querySelectorAll('#variant, #rows, #fault, #actions button');
      var enabled = [], i, current = -1, direction = (event.keyCode === 37 || event.keyCode === 38) ? -1 : 1;
      for (i = 0; i < controls.length; i += 1) if (!controls[i].disabled) enabled.push(controls[i]);
      for (i = 0; i < enabled.length; i += 1) if (enabled[i] === document.activeElement) current = i;
      if (enabled.length) {
        event.preventDefault();
        enabled[(current + direction + enabled.length) % enabled.length].focus();
      }
    }
    if (event.keyCode === 10009) return;
    var began = new Date().getTime();
    window.setTimeout(function () {
      var delay = new Date().getTime() - began;
      var phase = writeActive ? 'während Schreiben' : running ? 'während Prüfung/Wechsel' : 'Leerlauf';
      addMeasurement('Eingabeverzögerung · ' + phase, delay);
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
  byId('status').textContent = 'Bereit · keine DB geöffnet';
}());
