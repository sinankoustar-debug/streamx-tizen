(function () {
  'use strict';

  var config = window.IDBProbeConfig;
  var currentRun = null;
  var runCounter = 0;
  var timerHandle = null;
  var dbHandle = null;
  var baselineExtras = null;

  function byId(id) { return document.getElementById(id); }

  function makeRunId() {
    runCounter += 1;
    return 'R-' + config.variant + '-' + Date.now().toString(36) + '-' + runCounter.toString(36) + '-' +
      Math.floor(Math.random() * 16777216).toString(36);
  }

  function safeErrorName(error) {
    var name = error && error.name ? String(error.name) : 'UnknownError';
    return /^[A-Za-z0-9_]+$/.test(name) ? name : 'UnknownError';
  }

  function addResult(text) {
    var list = byId('result-list');
    var item = document.createElement('li');
    item.textContent = text;
    list.insertBefore(item, list.firstChild);
  }

  function clearResults() {
    var list = byId('result-list');
    while (list.firstChild) list.removeChild(list.firstChild);
  }

  function updateElapsed() {
    if (!currentRun) return;
    byId('elapsed').textContent = String(Date.now() - currentRun.startedAt) + ' ms';
  }

  function beginRun(label) {
    if (currentRun) return null;
    clearResults();
    currentRun = {
      id: makeRunId(),
      label: label,
      startedAt: Date.now()
    };
    byId('run-id').textContent = currentRun.id;
    byId('test-status').textContent = 'Läuft: ' + label;
    byId('elapsed').textContent = '0 ms';
    if (baselineExtras) baselineExtras.beforeDisable(currentRun);
    setButtonsDisabled(true);
    timerHandle = window.setInterval(updateElapsed, 100);
    addResult(currentRun.id + ' · START · ' + label);
    if (baselineExtras) baselineExtras.onStart(currentRun);
    return currentRun;
  }

  function setButtonsDisabled(disabled) {
    var buttons = document.querySelectorAll('#actions button');
    var i;
    for (i = 0; i < buttons.length; i += 1) buttons[i].disabled = disabled;
  }

  function finishRun(run, success, detail) {
    if (!run || currentRun !== run) return;
    if (baselineExtras) baselineExtras.onFinish(run);
    var outcome = config.variant === 'baseline' && run.outcome ? run.outcome :
      (success ? 'BESTANDEN' : 'FEHLGESCHLAGEN');
    var duration = Date.now() - run.startedAt;
    if (timerHandle !== null) window.clearInterval(timerHandle);
    timerHandle = null;
    byId('elapsed').textContent = String(duration) + ' ms';
    byId('test-status').textContent = outcome;
    addResult(run.id + ' · ' + outcome + ' · ' +
      String(duration) + ' ms · ' + detail);
    currentRun = null;
    setButtonsDisabled(false);
  }

  function failRun(run, step, error) {
    finishRun(run, false, step + ' · ' + safeErrorName(error));
  }

  function closeDb(db) {
    if (db) {
      try { db.close(); } catch (ignore) {}
    }
    if (dbHandle === db) dbHandle = null;
  }

  function openDb(onSuccess, onFailure) {
    if (!window.indexedDB) {
      onFailure('IndexedDB nicht verfügbar', { name: 'NotSupportedError' });
      return;
    }
    var request;
    try {
      request = window.indexedDB.open(config.databaseName);
    } catch (error) {
      onFailure('Datenbank öffnen', error);
      return;
    }
    request.onupgradeneeded = function (event) {
      var db = request.result;
      var meta;
      var records;
      if (!db.objectStoreNames.contains(config.metaStore)) {
        meta = db.createObjectStore(config.metaStore, { keyPath: 'key' });
        meta.put({ key: config.prefix + 'schema', value: 'v1' });
        meta.put({ key: config.prefix + 'confirmed-a', value: 'confirmed-a' });
        meta.put({ key: config.prefix + 'confirmed-b', value: 'confirmed-b' });
      }
      if (!db.objectStoreNames.contains(config.recordsStore)) {
        records = db.createObjectStore(config.recordsStore, { keyPath: 'id' });
        records.put({ id: config.prefix + 'seed-a', batch: config.prefix + 'seed', kind: 'seed', value: 'seed-a' });
        records.put({ id: config.prefix + 'seed-b', batch: config.prefix + 'seed', kind: 'seed', value: 'seed-b' });
      }
      records = event.target.transaction.objectStore(config.recordsStore);
      if (!records.indexNames.contains(config.byBatchIndex)) records.createIndex(config.byBatchIndex, 'batch', { unique: false });
      if (!records.indexNames.contains(config.byKindIndex)) records.createIndex(config.byKindIndex, 'kind', { unique: false });
    };
    request.onerror = function () { onFailure('Datenbank öffnen', request.error); };
    request.onblocked = function () { onFailure('Datenbank-Upgrade blockiert', { name: 'BlockedError' }); };
    request.onsuccess = function () {
      dbHandle = request.result;
      request.result.onversionchange = function () { closeDb(request.result); };
      onSuccess(request.result);
    };
  }

  function withDb(run, label, callback) {
    openDb(function (db) {
      if (currentRun !== run) { closeDb(db); return; }
      try {
        callback(db);
      } catch (error) {
        closeDb(db);
        failRun(run, label, error);
      }
    }, function (step, error) {
      failRun(run, step, error);
    });
  }

  function testSchema() {
    var run = beginRun('Öffnen und Schema');
    if (!run) return;
    withDb(run, 'Schema prüfen', function (db) {
      var valid = db.objectStoreNames.contains(config.metaStore) &&
        db.objectStoreNames.contains(config.recordsStore);
      if (!valid) {
        closeDb(db);
        finishRun(run, false, 'Object Store fehlt');
        return;
      }
      var tx = db.transaction([config.metaStore, config.recordsStore], 'readonly');
      var records = tx.objectStore(config.recordsStore);
      var indexesValid = records.indexNames.contains(config.byBatchIndex) &&
        records.indexNames.contains(config.byKindIndex);
      tx.oncomplete = function () {
        closeDb(db);
        finishRun(run, indexesValid, indexesValid ? 'Stores und Indizes vorhanden' : 'Index fehlt');
      };
      tx.onerror = function () {
        closeDb(db);
        failRun(run, 'Schema-Transaktion', tx.error);
      };
      tx.onabort = function () {
        closeDb(db);
        failRun(run, 'Schema-Transaktion abgebrochen', tx.error);
      };
    });
  }

  function testSchemaUpgrade() {
    var run = beginRun('Kontrolliertes Schema-Upgrade');
    if (!run) return;
    withDb(run, 'Upgrade vorbereiten', function (db) {
      var oldVersion = db.version;
      var targetVersion = oldVersion + 1;
      var preserveValue = 'preserved-before-upgrade-' + config.variant;
      var seedTx;
      try {
        seedTx = db.transaction([config.recordsStore], 'readwrite');
        seedTx.objectStore(config.recordsStore).put({
          id: config.prefix + 'upgrade-preserved',
          batch: config.prefix + 'upgrade-baseline',
          kind: 'upgrade-baseline',
          value: preserveValue
        });
      } catch (error) {
        closeDb(db);
        failRun(run, 'Upgrade-Basis schreiben', error);
        return;
      }
      seedTx.oncomplete = function () {
        closeDb(db);
        upgradeProbeDatabase(run, oldVersion, targetVersion, preserveValue);
      };
      seedTx.onerror = function () { closeDb(db); failRun(run, 'Upgrade-Basis schreiben', seedTx.error); };
      seedTx.onabort = function () { closeDb(db); failRun(run, 'Upgrade-Basis abgebrochen', seedTx.error); };
    });
  }

  function upgradeProbeDatabase(run, oldVersion, targetVersion, preserveValue) {
    var request;
    var upgradeObserved = false;
    var schemaCreated = false;
    try {
      request = window.indexedDB.open(config.databaseName, targetVersion);
    } catch (error) {
      failRun(run, 'Upgrade auf Version ' + String(targetVersion), error);
      return;
    }
    request.onupgradeneeded = function (event) {
      upgradeObserved = true;
      var db = request.result;
      var store;
      if (!db.objectStoreNames.contains(config.upgradeStore)) {
        schemaCreated = true;
        store = db.createObjectStore(config.upgradeStore, { keyPath: 'key' });
        store.createIndex(config.upgradeIndex, 'kind', { unique: false });
      } else {
        store = event.target.transaction.objectStore(config.upgradeStore);
        if (!store.indexNames.contains(config.upgradeIndex)) {
          schemaCreated = true;
          store.createIndex(config.upgradeIndex, 'kind', { unique: false });
        }
      }
    };
    request.onerror = function () { failRun(run, 'Schema-Upgrade', request.error); };
    request.onblocked = function () { failRun(run, 'Schema-Upgrade blockiert', { name: 'BlockedError' }); };
    request.onsuccess = function () {
      var db = request.result;
      dbHandle = db;
      db.onversionchange = function () { closeDb(db); };
      if (currentRun !== run) { closeDb(db); return; }
      var validSchema = db.version === targetVersion &&
        db.objectStoreNames.contains(config.metaStore) &&
        db.objectStoreNames.contains(config.recordsStore) &&
        db.objectStoreNames.contains(config.upgradeStore);
      if (!validSchema) {
        closeDb(db);
        finishRun(run, false, 'Version oder Object Stores nach Upgrade stimmen nicht');
        return;
      }
      var tx;
      var preserved = null;
      var indexValid = false;
      var readError = null;
      try {
        tx = db.transaction([config.recordsStore, config.upgradeStore], 'readonly');
        indexValid = tx.objectStore(config.upgradeStore).indexNames.contains(config.upgradeIndex);
        var read = tx.objectStore(config.recordsStore).get(config.prefix + 'upgrade-preserved');
        read.onsuccess = function () { preserved = read.result || null; };
        read.onerror = function () { readError = read.error || { name: 'ReadError' }; };
      } catch (error) {
        closeDb(db);
        failRun(run, 'Upgrade-Daten prüfen', error);
        return;
      }
      tx.oncomplete = function () {
        closeDb(db);
        var kept = preserved && preserved.value === preserveValue;
        var passed = indexValid && !!kept && !readError;
        if (config.variant === 'baseline') {
          passed = passed && upgradeObserved;
          finishRun(run, passed, 'Versionswechsel ' + String(oldVersion) + ' → ' + String(targetVersion) +
            '; Upgrade-Ereignis ' + (upgradeObserved ? 'beobachtet' : 'fehlt') +
            '; Schema ' + (schemaCreated ? 'in diesem Lauf ergänzt' : 'bereits vorhanden, keine neue Schemaanlage') +
            '; Referenz ' + (kept ? 'erhalten' : 'abweichend'));
          return;
        }
        finishRun(run, passed,
          'Version ' + String(oldVersion) + ' → ' + String(targetVersion) +
          '; neues Schema ' + (indexValid ? 'vorhanden' : 'fehlt') +
          '; vorhandener Datensatz ' + (kept ? 'erhalten' : 'fehlt/abweichend'));
      };
      tx.onerror = function () { closeDb(db); failRun(run, 'Upgrade-Verifikation', readError || tx.error); };
      tx.onabort = function () { closeDb(db); failRun(run, 'Upgrade-Verifikation abgebrochen', readError || tx.error); };
    };
  }

  function testCursor() {
    var run = beginRun('Indizes und Cursor');
    if (!run) return;
    withDb(run, 'Cursor lesen', function (db) {
      var tx = db.transaction([config.recordsStore], 'readonly');
      var index = tx.objectStore(config.recordsStore).index(config.byKindIndex);
      var request = index.openCursor();
      var count = 0;
      request.onsuccess = function () {
        var cursor = request.result;
        if (cursor) {
          count += 1;
          cursor.continue();
        }
      };
      request.onerror = function () { failRun(run, 'Index-Cursor', request.error); };
      tx.oncomplete = function () {
        closeDb(db);
        finishRun(run, count >= 2, 'Index-Cursor las ' + String(count) + ' synthetische Datensätze');
      };
      tx.onerror = function () { closeDb(db); failRun(run, 'Cursor-Transaktion', tx.error); };
      tx.onabort = function () { closeDb(db); failRun(run, 'Cursor-Transaktion abgebrochen', tx.error); };
    });
  }

  function failWriteBatch(db, run, batchNumber, batchCount, batchStartedAt, error) {
    if (currentRun !== run) return;
    closeDb(db);
    addResult(run.id + ' · Batch ' + String(batchNumber + 1) + '/' + String(run.batchTotal) +
      ' FEHLER · ' + String(batchCount) + ' versucht · ' +
      String(Date.now() - batchStartedAt) + ' ms · ' + safeErrorName(error));
    finishRun(run, false, 'Abbruch bei ' + String(run.writtenCount) + '/' + String(run.totalCount) +
      ' bestätigten Datensätzen; keine weiteren Batches gestartet');
  }

  function writeBatch(db, run, batchNumber) {
    if (currentRun !== run) { closeDb(db); return; }
    if (batchNumber >= run.batchTotal) {
      closeDb(db);
      finishRun(run, run.writtenCount === run.totalCount,
        'Gesamt ' + String(run.writtenCount) + '/' + String(run.totalCount) +
        ' Datensätze in ' + String(run.batchTotal) + ' getrennten Transaktionen committed');
      return;
    }
    var batchCount = Math.min(run.batchSize, run.totalCount - run.writtenCount);
    var batchStartedAt = Date.now();
    var tx;
    var store;
    var i;
    byId('test-status').textContent = 'Läuft: Batch ' + String(batchNumber + 1) + '/' + String(run.batchTotal) +
      ' · ' + String(run.writtenCount) + '/' + String(run.totalCount) + ' committed';
    try {
      tx = db.transaction([config.recordsStore], 'readwrite');
      store = tx.objectStore(config.recordsStore);
      for (i = 0; i < batchCount; i += 1) {
        store.put({
          id: config.prefix + 'size-' + String(run.totalCount) + '-batch-' + String(batchNumber) + '-row-' + String(i),
          batch: config.prefix + 'size-' + String(run.totalCount) + '-batch-' + String(batchNumber),
          kind: 'synthetic-size-' + String(run.totalCount),
          value: 'synthetic-row-' + String(i)
        });
      }
    } catch (error) {
      if (tx) { try { tx.abort(); } catch (ignore) {} }
      failWriteBatch(db, run, batchNumber, batchCount, batchStartedAt, error);
      return;
    }
    tx.oncomplete = function () {
      if (currentRun !== run) { closeDb(db); return; }
      run.writtenCount += batchCount;
      addResult(run.id + ' · Batch ' + String(batchNumber + 1) + '/' + String(run.batchTotal) +
        ' · ' + String(batchCount) + ' Datensätze committed · Gesamt ' +
        String(run.writtenCount) + '/' + String(run.totalCount) + ' · ' +
        String(Date.now() - batchStartedAt) + ' ms');
      writeBatch(db, run, batchNumber + 1);
    };
    tx.onerror = function () {
      failWriteBatch(db, run, batchNumber, batchCount, batchStartedAt, tx.error);
    };
    tx.onabort = function () {
      failWriteBatch(db, run, batchNumber, batchCount, batchStartedAt, tx.error || { name: 'AbortError' });
    };
  }

  function testBatches(totalCount) {
    var batchSize = 250;
    var run = beginRun('Schreibtest ' + String(totalCount));
    if (!run) return;
    run.totalCount = totalCount;
    run.batchSize = batchSize;
    run.batchTotal = Math.ceil(totalCount / batchSize);
    run.writtenCount = 0;
    addResult(run.id + ' · Gesamt ' + String(totalCount) + ' Datensätze · ' +
      String(batchSize) + ' pro Batch (letzter Batch ggf. kleiner)');
    withDb(run, 'Batch-Schreiben', function (db) { writeBatch(db, run, 0); });
  }

  function ensureAbortBaseline(db, run) {
    var tx = db.transaction([config.recordsStore], 'readwrite');
    var store = tx.objectStore(config.recordsStore);
    store.put({ id: config.prefix + 'confirmed-a', batch: config.prefix + 'confirmed', kind: 'confirmed', value: 'confirmed-a' });
    store.put({ id: config.prefix + 'confirmed-b', batch: config.prefix + 'confirmed', kind: 'confirmed', value: 'confirmed-b' });
    tx.oncomplete = function () { runAbortTransaction(db, run); };
    tx.onerror = function () { closeDb(db); failRun(run, 'Abort-Basis committen', tx.error); };
    tx.onabort = function () { closeDb(db); failRun(run, 'Abort-Basis abgebrochen', tx.error); };
  }

  function verifyAbort(db, run) {
    var tx;
    var meta;
    var records;
    var allPassed = true;
    var readCount = 0;
    var expectedReads = 5;
    function checkRead(request, validator, label) {
      request.onsuccess = function () {
        readCount += 1;
        if (!validator(request.result)) allPassed = false;
      };
      request.onerror = function () {
        closeDb(db);
        failRun(run, label, request.error || { name: 'ReadError' });
      };
    }
    try {
      tx = db.transaction([config.metaStore, config.recordsStore], 'readonly');
      meta = tx.objectStore(config.metaStore);
      records = tx.objectStore(config.recordsStore);
      checkRead(records.get(config.prefix + 'abort-' + run.id + '-a'), function (value) {
        return typeof value === 'undefined';
      }, 'Abort-Verifikation: neuer Datensatz A lesen');
      checkRead(records.get(config.prefix + 'abort-' + run.id + '-b'), function (value) {
        return typeof value === 'undefined';
      }, 'Abort-Verifikation: neuer Datensatz B lesen');
      checkRead(records.get(config.prefix + 'confirmed-a'), function (value) {
        return !!value && value.value === 'confirmed-a';
      }, 'Abort-Verifikation: bestätigten Datensatz A lesen');
      checkRead(records.get(config.prefix + 'confirmed-b'), function (value) {
        return !!value && value.value === 'confirmed-b';
      }, 'Abort-Verifikation: bestätigten Datensatz B lesen');
      checkRead(meta.get(config.prefix + 'abort-meta-' + run.id), function (value) {
        return typeof value === 'undefined';
      }, 'Abort-Verifikation: Metadaten lesen');
    } catch (error) {
      closeDb(db);
      failRun(run, 'Abort-Verifikation konnte nicht gestartet werden', error);
      return;
    }
    tx.oncomplete = function () {
      closeDb(db);
      var passed = allPassed && readCount === expectedReads;
      finishRun(run, passed, passed ?
        'Alle ' + String(readCount) + ' Leseprüfungen erfolgreich: keine Abort-Schreiboperation übernommen; bestätigte Datensätze unverändert' :
        'Abort-Verifikation unvollständig oder Datenabweichung (' + String(readCount) + '/' + String(expectedReads) + ' Leseprüfungen)');
    };
    tx.onerror = function () { closeDb(db); failRun(run, 'Abort-Verifikation', tx.error || { name: 'ReadError' }); };
    tx.onabort = function () { closeDb(db); failRun(run, 'Abort-Verifikation abgebrochen', tx.error || { name: 'AbortError' }); };
  }

  function runAbortTransaction(db, run) {
    var tx;
    var records;
    var meta;
    try {
      tx = db.transaction([config.metaStore, config.recordsStore], 'readwrite');
      records = tx.objectStore(config.recordsStore);
      meta = tx.objectStore(config.metaStore);
      records.put({ id: config.prefix + 'abort-' + run.id + '-a', batch: config.prefix + 'abort', kind: 'aborted', value: 'must-not-exist-a' });
      records.put({ id: config.prefix + 'abort-' + run.id + '-b', batch: config.prefix + 'abort', kind: 'aborted', value: 'must-not-exist-b' });
      records.put({ id: config.prefix + 'confirmed-a', batch: config.prefix + 'confirmed', kind: 'confirmed', value: 'must-not-replace-a' });
      records.delete(config.prefix + 'confirmed-b');
      meta.put({ key: config.prefix + 'abort-meta-' + run.id, value: 'must-not-exist' });
    } catch (error) {
      closeDb(db);
      failRun(run, 'Absichtlicher Transaktions-Abort', error);
      return;
    }
    tx.onabort = function () { verifyAbort(db, run); };
    tx.onerror = function () {};
    tx.oncomplete = function () {
      closeDb(db);
      finishRun(run, false, 'Transaktion wurde unerwartet committed');
    };
    try {
      tx.abort();
    } catch (abortError) {
      closeDb(db);
      failRun(run, 'Absichtlicher Transaktions-Abort', abortError);
    }
  }

  function testAbort() {
    var run = beginRun('Mehrfachschreiben und Abort');
    if (!run) return;
    withDb(run, 'Abort-Test', function (db) { ensureAbortBaseline(db, run); });
  }

  function testSaveRestartMarker() {
    var run = beginRun('Neustart-Marker speichern');
    if (!run) return;
    withDb(run, 'Neustart-Marker', function (db) {
      var tx = db.transaction([config.metaStore], 'readwrite');
      tx.objectStore(config.metaStore).put({ key: config.prefix + 'restart-marker', value: run.id });
      tx.oncomplete = function () {
        closeDb(db);
        finishRun(run, true, 'Marker committed; Probe jetzt vollständig beenden und neu starten');
      };
      tx.onerror = function () { closeDb(db); failRun(run, 'Neustart-Marker speichern', tx.error); };
      tx.onabort = function () { closeDb(db); failRun(run, 'Neustart-Marker abgebrochen', tx.error); };
    });
  }

  function testCheckRestartMarker() {
    var run = beginRun('Neustart-Persistenz prüfen');
    if (!run) return;
    withDb(run, 'Neustart-Persistenz', function (db) {
      var tx = db.transaction([config.metaStore], 'readonly');
      var request = tx.objectStore(config.metaStore).get(config.prefix + 'restart-marker');
      var marker = null;
      request.onsuccess = function () { marker = request.result; };
      request.onerror = function () { closeDb(db); failRun(run, 'Neustart-Marker lesen', request.error); };
      tx.oncomplete = function () {
        closeDb(db);
        finishRun(run, !!marker && typeof marker.value === 'string',
          marker ? 'Marker aus vorherigem Lauf vorhanden: ' + marker.value : 'Marker nach Neustart fehlt');
      };
      tx.onerror = function () { closeDb(db); failRun(run, 'Neustart-Persistenz lesen', tx.error); };
      tx.onabort = function () { closeDb(db); failRun(run, 'Neustart-Persistenz abgebrochen', tx.error); };
    });
  }

  function runAction(action) {
    if (action === 'capacity') { if (!currentRun) window.location.href = 'capacity.html'; }
    else if (action === 'schema') testSchema();
    else if (action === 'cursor') testCursor();
    else if (action === 'write-2000') testBatches(2000);
    else if (action === 'write-10000') testBatches(10000);
    else if (action === 'write-50000') testBatches(50000);
    else if (action === 'abort') testAbort();
    else if (action === 'upgrade') testSchemaUpgrade();
    else if (action === 'save-restart') testSaveRestartMarker();
    else if (action === 'check-restart') testCheckRestartMarker();
  }

  // Baseline-only additions. Legacy test entry functions above remain intact.
  function createBaselineExtras() {
    var bootId = makeRunId();
    var sequence = 0;
    var collector = 'unbound';
    var crashPrefix = config.prefix + 'ext-crash-';
    var measured = null;
    var samplingEnabled = false;
    var lastRun = null;
    var resources = 'RAM/Speicher: unbekannt';
    var writePermission = false;
    var diagnosticsEnabled = false;
    var diagnosticEvents = [];
    var okHeld = false;
    var lastOkAt = -Infinity;
    var lastOkStamp = 0;
    var okTarget = null;
    var okAction = 'keine';
    var pointerTarget = null;
    var controls = byId('baseline-extra');
    controls.style.display = 'block';
    byId('actions').style.display = 'none';

    function clock() {
      return window.performance && typeof window.performance.now === 'function' ? window.performance.now() : Date.now();
    }
    function trace(run, phase, count) {
      sequence += 1;
      // Only a fixed protocol, identifiers, counters and timestamps leave the app console.
      if (window.console && typeof window.console.log === 'function') {
        window.console.log('IDBPROBE|' + bootId + '|' + run.id + '|' + String(sequence) + '|' +
          phase + '|' + String(Date.now()) + '|' + String(count || 0) + '|' + collector);
      }
    }
    function log(run, detail) {
      if (currentRun !== run) return;
      addResult(run.id + ' · ' + detail);
      var list = byId('result-list');
      while (list.children.length > 600) list.removeChild(list.lastChild);
    }
    function live(run) { return currentRun === run && !run.ending; }
    function guarded(run, callback) {
      return function () {
        if (!live(run)) return;
        try { callback.apply(this, arguments); }
        catch (error) { end(run, 'FEHLGESCHLAGEN', 'Callback · ' + safeErrorName(error)); }
      };
    }
    function cleanup(run) {
      var j;
      while (run.extraTimers.length) window.clearTimeout(run.extraTimers.pop());
      var transactions = run.extraTx.slice();
      var connections = run.extraDb.slice();
      for (j = 0; j < transactions.length; j += 1) {
        try { transactions[j].abort(); } catch (ignore) {}
      }
      for (j = 0; j < connections.length; j += 1) {
        try { closeConnection(run, connections[j]); } catch (ignoreClose) {}
      }
    }
    function forget(array, value) {
      var index = array.indexOf(value);
      if (index >= 0) array.splice(index, 1);
    }
    function releaseClosed(run, db) {
      var j;
      if (run.closingDb.indexOf(db) < 0) return;
      for (j = 0; j < run.extraTx.length; j += 1) if (run.extraTx[j].db === db) return;
      forget(run.extraDb, db);
      forget(run.closingDb, db);
    }
    function closeConnection(run, db) {
      db.close();
      if (run.closingDb.indexOf(db) < 0) run.closingDb.push(db);
      releaseClosed(run, db);
    }
    function end(run, status, detail) {
      if (!live(run)) return;
      run.ending = true;
      if (run.attempt) {
        run.crashOpen = false;
        byId('evidence-status').textContent = 'Abbruchfenster geschlossen · ' + status + ' · Prozesscrash NICHT NACHGEWIESEN';
      }
      trace(run, status === 'BESTANDEN' ? 'PASS' : 'INVALID', 0);
      cleanup(run);
      run.outcome = status;
      run.releaseA = null;
      run.releaseB = null;
      finishRun(run, status === 'BESTANDEN', detail);
    }
    function later(run, callback, delay) {
      var timer = window.setTimeout(function () {
        forget(run.extraTimers, timer);
        guarded(run, callback)();
      }, delay || 0);
      run.extraTimers.push(timer);
    }
    function start(label, timeout) {
      var run = beginRun(label);
      if (!run) return null;
      run.extension = true;
      run.extraTimers = [];
      run.extraTx = [];
      run.extraDb = [];
      run.closingDb = [];
      updateRuntimeControls(run);
      run.deadline = Date.now() + (timeout || 300000);
      trace(run, 'START', 0);
      later(run, function () { end(run, 'NICHT NACHGEWIESEN', 'Zeitlimit; kein vollständiger Nachweis'); }, timeout || 300000);
      return run;
    }
    function schemaValid(run, db) {
      if (!db.objectStoreNames.contains(config.metaStore) || !db.objectStoreNames.contains(config.recordsStore)) return false;
      var tx = transaction(run, db, [config.recordsStore], 'readonly');
      var store = tx.objectStore(config.recordsStore);
      return store.indexNames.contains(config.byBatchIndex) && store.indexNames.contains(config.byKindIndex);
    }
    function existing(run, callback) {
      var request;
      try { request = window.indexedDB.open(config.databaseName); }
      catch (error) { end(run, 'FEHLGESCHLAGEN', 'IndexedDB öffnen · ' + safeErrorName(error)); return; }
      request.onupgradeneeded = function () {
        // Opening a missing DB must never initialize or repair the TV's evidence.
        request.transaction.abort();
        end(run, 'FEHLGESCHLAGEN', 'Probe-Datenbank fehlt; Neuanlage abgebrochen, keine Initialisierung');
      };
      request.onerror = guarded(run, function () { end(run, 'FEHLGESCHLAGEN', 'Öffnen · ' + safeErrorName(request.error)); });
      request.onblocked = guarded(run, function () { end(run, 'NICHT NACHGEWIESEN', 'Bestandsöffnung blockiert'); });
      request.onsuccess = function () {
        var db = request.result;
        if (!live(run)) { db.close(); return; }
        run.extraDb.push(db);
        try {
          if (!schemaValid(run, db)) { end(run, 'FEHLGESCHLAGEN', 'Schema/Index fehlt; keine Reparatur'); return; }
          db.onversionchange = function () {
            closeConnection(run, db);
            end(run, 'NICHT NACHGEWIESEN', 'Unerwarteter Versionswechsel');
          };
          callback(db);
        } catch (error) { end(run, 'FEHLGESCHLAGEN', 'Bestand öffnen · ' + safeErrorName(error)); }
      };
    }
    function transaction(run, db, stores, mode, complete) {
      var tx = db.transaction(stores, mode);
      run.extraTx.push(tx);
      function settled() {
        forget(run.extraTx, tx);
        releaseClosed(run, db);
        tx.removeEventListener('complete', settled);
        tx.removeEventListener('abort', settled);
      }
      // Separate listeners survive the crash test's own oncomplete/onabort handlers.
      tx.addEventListener('complete', settled);
      tx.addEventListener('abort', settled);
      tx.onerror = guarded(run, function () { end(run, 'FEHLGESCHLAGEN', 'Transaktion · ' + safeErrorName(tx.error)); });
      tx.onabort = guarded(run, function () { end(run, 'FEHLGESCHLAGEN', 'Transaktionsabbruch · ' + safeErrorName(tx.error)); });
      tx.oncomplete = guarded(run, complete || function () {});
      return tx;
    }
    function requestError(run, request) {
      request.onerror = guarded(run, function () { end(run, 'FEHLGESCHLAGEN', 'Lese-/Schreibanfrage · ' + safeErrorName(request.error)); });
      return request;
    }
    function readValues(run, db, specs, callback) {
      var values = [];
      var completed = 0;
      var tx = transaction(run, db, [config.metaStore, config.recordsStore], 'readonly', function () {
        if (completed !== specs.length) { end(run, 'FEHLGESCHLAGEN', 'Unvollständige Leseprüfung'); return; }
        callback(values);
      });
      var j;
      function readOne(index) {
        var req = requestError(run, tx.objectStore(specs[index][0]).get(specs[index][1]));
        req.onsuccess = guarded(run, function () { completed += 1; values[index] = req.result; });
      }
      for (j = 0; j < specs.length; j += 1) readOne(j);
    }

    function validateSize(run, db, total, callback) {
      var prefix = config.prefix + 'size-' + String(total) + '-';
      var seen = [];
      var actual = 0;
      var present = 0;
      var bad = 0;
      var unexpected = 0;
      var indexErrors = 0;
      var lastKey = null;
      var page = 0;
      var startedAt = clock();
      function check(key, value, mark) {
        var suffix = typeof key === 'string' && key.indexOf(prefix) === 0 ? key.substring(prefix.length) : '';
        var match = /^batch-(0|[1-9][0-9]*)-row-(0|[1-9][0-9]*)$/.exec(suffix);
        var batch = match ? Number(match[1]) : -1;
        var row = match ? Number(match[2]) : -1;
        var slot = batch * 250 + row;
        if (!match || batch >= total / 250 || row >= 250 || slot < 0 || slot >= total) {
          if (mark) unexpected += 1;
          return false;
        }
        if (mark) {
          if (seen[slot]) { unexpected += 1; return false; }
          seen[slot] = true;
          present += 1;
        }
        return !!value && value.id === key && value.batch === prefix + 'batch-' + String(batch) &&
          value.kind === 'synthetic-size-' + String(total) && value.value === 'synthetic-row-' + String(row);
      }
      function primaryPage() {
        var pageStarted = clock();
        var count = 0;
        var eof = false;
        var tx = transaction(run, db, [config.recordsStore], 'readonly', function () {
          page += 1;
          log(run, 'Lesebatch ' + String(page) + ' · ' + String(count) + ' Datensätze · ' +
            String(Math.round(clock() - pageStarted)) + ' ms · Gesamt ' + String(actual) + '/' + String(total));
          if (eof) { indexBatch(0); return; }
          later(run, primaryPage);
        });
        var range = window.IDBKeyRange.bound(lastKey || prefix, prefix + '\uffff', lastKey !== null, false);
        var req = requestError(run, tx.objectStore(config.recordsStore).openCursor(range));
        req.onsuccess = guarded(run, function () {
          var cursor = req.result;
          if (!cursor) { eof = true; return; }
          actual += 1;
          count += 1;
          lastKey = cursor.primaryKey;
          if (!check(cursor.primaryKey, cursor.value, true)) bad += 1;
          if (actual > total + 1000) { end(run, 'FEHLGESCHLAGEN', 'Zu viele unerwartete Datensätze; sichere Lesegrenze'); return; }
          if (count < 250) cursor.continue();
        });
      }
      function indexBatch(batch) {
        if (batch >= total / 250) { kindCount(); return; }
        var batchName = prefix + 'batch-' + String(batch);
        var count = 0;
        var localSeen = [];
        var batchStarted = clock();
        var tx = transaction(run, db, [config.recordsStore], 'readonly', function () {
          if (count !== 250) indexErrors += 1;
          log(run, 'Indexbatch ' + String(batch + 1) + '/' + String(total / 250) + ' · ' + String(count) +
            ' Datensätze · ' + String(Math.round(clock() - batchStarted)) + ' ms');
          later(run, function () { indexBatch(batch + 1); });
        });
        var req = requestError(run, tx.objectStore(config.recordsStore).index(config.byBatchIndex).openCursor(window.IDBKeyRange.only(batchName)));
        req.onsuccess = guarded(run, function () {
          var cursor = req.result;
          if (!cursor) return;
          count += 1;
          if (count > 1250) { end(run, 'FEHLGESCHLAGEN', 'Indexbereich unerwartet groß'); return; }
          var key = cursor.primaryKey;
          if (!check(key, cursor.value, false) || cursor.value.batch !== batchName || localSeen[key]) indexErrors += 1;
          localSeen[key] = true;
          cursor.continue();
        });
      }
      function kindCount() {
        var count = null;
        var tx = transaction(run, db, [config.recordsStore], 'readonly', function () {
          if (count !== total) indexErrors += 1;
          var missing = total - present;
          var passed = actual === total && missing === 0 && bad === 0 && unexpected === 0 && indexErrors === 0;
          log(run, 'Vollprüfung ' + String(total) + ' · gelesen ' + String(actual) + ' · fehlt ' + String(missing) +
            ' · fehlerhaft ' + String(bad) + ' · unerwartet ' + String(unexpected) + ' · Indexfehler ' + String(indexErrors) +
            ' · ' + String(Math.round(clock() - startedAt)) + ' ms (Lesen + Inhalt + Indizes)');
          callback(passed);
        });
        var req = requestError(run, tx.objectStore(config.recordsStore).index(config.byKindIndex).count(window.IDBKeyRange.only('synthetic-size-' + String(total))));
        req.onsuccess = guarded(run, function () { count = req.result; });
      }
      primaryPage();
    }
    function readTest(total) {
      var run = start('Bestand vollständig lesen ' + String(total));
      if (!run) return;
      existing(run, function (db) {
        validateSize(run, db, total, function (passed) {
          end(run, passed ? 'BESTANDEN' : 'FEHLGESCHLAGEN', 'Vollprüfung abgeschlossen; keine Daten geschrieben');
        });
      });
    }

    function blockedTest() {
      var run = start('Kontrollierte Blockierung', 60000);
      if (!run) return;
      run.blockPhase = 'vorbereiten';
      updateRuntimeControls(run);
      existing(run, function (a) {
        var oldVersion = a.version;
        readValues(run, a, [[config.recordsStore, config.prefix + 'seed-a']], function (before) {
          if (!before[0]) { end(run, 'FEHLGESCHLAGEN', 'Blockierung: Referenz fehlt'); return; }
          existing(run, function (b) {
            if (b.version !== oldVersion) { end(run, 'FEHLGESCHLAGEN', 'Version während Vorbereitung geändert'); return; }
            var aReleased = false;
            var bReleased = false;
            var observed = false;
            var observationStart = 0;
            var blocked = false;
            var upgraded = false;
            var versionEvents = 0;
            a.onversionchange = guarded(run, function () { versionEvents += 1; log(run, 'A: versionchange; absichtlich offen'); });
            b.onversionchange = guarded(run, function () { versionEvents += 1; log(run, 'B: versionchange; absichtlich offen'); });
            var req = window.indexedDB.open(config.databaseName, oldVersion + 1);
            req.onerror = guarded(run, function () { end(run, 'FEHLGESCHLAGEN', 'Blockierungs-Upgrade · ' + safeErrorName(req.error)); });
            req.onblocked = guarded(run, function () {
              blocked = true;
              log(run, 'C: onblocked nachgewiesen. A bereit; B gesperrt (60 s Gesamtlimit).');
              run.releaseA = function () {
                if (!live(run) || run.blockPhase !== 'A bereit') throw new Error('ReleaseAState');
                closeConnection(run, a); aReleased = true; run.releaseA = null;
                run.blockPhase = 'beobachten';
                updateRuntimeControls(run, 'cancel-extra');
                observationStart = clock();
                log(run, 'A geschlossen; B bleibt mindestens 1000 ms offen. B noch gesperrt.');
                function observe() {
                  var elapsed = clock() - observationStart;
                  if (elapsed < 0 || !isFinite(elapsed) || bReleased || upgraded) {
                    end(run, 'FEHLGESCHLAGEN', 'Beobachtungsphase ungültig'); return;
                  }
                  if (elapsed < 1000) { later(run, observe, Math.ceil(1000 - elapsed)); return; }
                  observed = true;
                  run.blockPhase = 'B bereit';
                  updateRuntimeControls(run, 'release-b');
                  log(run, 'Beobachtung erfolgreich: ' + String(Math.floor(elapsed)) + ' ms; B blieb offen, kein Upgrade. B jetzt manuell freigeben.');
                }
                later(run, observe, 1000);
              };
              run.releaseB = function () {
                if (!live(run) || !aReleased || !observed || run.blockPhase !== 'B bereit') throw new Error('ReleaseBState');
                closeConnection(run, b); bReleased = true; run.releaseB = null;
                run.blockPhase = 'Upgrade abwarten';
                updateRuntimeControls(run, 'cancel-extra');
                log(run, 'B geschlossen; C darf jetzt fortfahren');
              };
              run.blockPhase = 'A bereit';
              updateRuntimeControls(run, 'release-a');
            });
            req.onupgradeneeded = function () {
              if (!live(run) || !blocked || !aReleased || !observed || !bReleased) {
                req.transaction.abort();
                end(run, 'FEHLGESCHLAGEN', 'Upgrade ohne belegte Blockierung/Freigabe');
                return;
              }
              upgraded = true;
              req.transaction.objectStore(config.metaStore).put({ key: config.prefix + 'ext-blocked', value: run.id });
            };
            req.onsuccess = function () {
              var db = req.result;
              if (!live(run)) { db.close(); return; }
              run.extraDb.push(db);
              if (!observed || !bReleased || !upgraded) {
                end(run, 'FEHLGESCHLAGEN', 'Vorzeitiger Upgrade-Erfolg'); return;
              }
              try {
                readValues(run, db, [[config.recordsStore, config.prefix + 'seed-a'], [config.metaStore, config.prefix + 'ext-blocked']], function (after) {
                  var passed = blocked && observed && upgraded && versionEvents === 2 && db.version === oldVersion + 1 &&
                    JSON.stringify(before[0]) === JSON.stringify(after[0]) && after[1] && after[1].value === run.id;
                  end(run, passed ? 'BESTANDEN' : 'FEHLGESCHLAGEN', 'Blockierung/Freigabe; Version ' +
                    String(oldVersion) + ' → ' + String(db.version) + '; Referenz und Upgrade-Marker geprüft');
                });
              } catch (error) { end(run, 'FEHLGESCHLAGEN', 'Blockierungsprüfung · ' + safeErrorName(error)); }
            };
          });
        });
      });
    }
    function refRecord(id, value) {
      return { id: crashPrefix + id, batch: crashPrefix + 'refs', kind: 'extension-reference', value: value };
    }
    function sameRecord(a, b) {
      return !!a && !!b && a.id === b.id && a.batch === b.batch && a.kind === b.kind && a.value === b.value && Object.keys(a).length === 4;
    }
    function schemaSignature(run, db) {
      var names = [];
      var result = [];
      var j;
      for (j = 0; j < db.objectStoreNames.length; j += 1) names.push(db.objectStoreNames[j]);
      names.sort();
      var tx = transaction(run, db, names, 'readonly');
      for (j = 0; j < names.length; j += 1) {
        var store = tx.objectStore(names[j]);
        var indexes = [];
        var k;
        for (k = 0; k < store.indexNames.length; k += 1) {
          var index = store.index(store.indexNames[k]);
          indexes.push([index.name, index.keyPath, index.unique, index.multiEntry]);
        }
        indexes.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
        result.push([store.name, store.keyPath, store.autoIncrement, indexes]);
      }
      return JSON.stringify(result);
    }
    function journalValid(journal) {
      return !!journal && typeof journal.attempt === 'string' && /^R-baseline-[a-z0-9-]+$/.test(journal.attempt) &&
        journal.key === crashPrefix + 'journal' && typeof journal.boot === 'string' && /^R-baseline-[a-z0-9-]+$/.test(journal.boot) &&
        typeof journal.version === 'number' && journal.version >= 1 && Math.floor(journal.version) === journal.version &&
        typeof journal.schema === 'string' && journal.schema.length > 0 &&
        sameRecord(journal.a, refRecord('a', 'reference-a-' + journal.attempt)) &&
        sameRecord(journal.b, refRecord('b', 'reference-b-' + journal.attempt));
    }
    function crashSpecs() {
      var specs = [[config.metaStore, crashPrefix + 'journal'], [config.recordsStore, crashPrefix + 'a'],
        [config.recordsStore, crashPrefix + 'b'], [config.metaStore, crashPrefix + 'candidate']];
      var j;
      for (j = 0; j < 8; j += 1) specs.push([config.recordsStore, crashPrefix + 'new-' + String(j)]);
      return specs;
    }
    function crashValuesValid(values) {
      var journal = values[0];
      var j;
      if (!journalValid(journal) || !sameRecord(values[1], journal.a) || !sameRecord(values[2], journal.b) ||
          typeof values[3] !== 'undefined') return false;
      for (j = 4; j < values.length; j += 1) if (typeof values[j] !== 'undefined') return false;
      return values.length === 12;
    }
    function prepareCrash() {
      var run = start('Crash-Referenzen vorbereiten', 15000);
      if (!run) return;
      existing(run, function (db) {
        var journal = { key: crashPrefix + 'journal', attempt: run.id, boot: bootId, version: db.version, schema: schemaSignature(run, db),
          a: refRecord('a', 'reference-a-' + run.id), b: refRecord('b', 'reference-b-' + run.id) };
        var tx = transaction(run, db, [config.metaStore, config.recordsStore], 'readwrite', function () {
          readValues(run, db, crashSpecs(), function (values) {
            var passed = crashValuesValid(values);
            log(run, 'Versuch ' + journal.attempt + '; nur feste ext-crash-Schlüssel vorbereitet');
            end(run, passed ? 'BESTANDEN' : 'FEHLGESCHLAGEN', 'Referenz-Commit und alle 12 Leseanfragen geprüft');
          });
        });
        var records = tx.objectStore(config.recordsStore);
        var meta = tx.objectStore(config.metaStore);
        requestError(run, records.put(journal.a));
        requestError(run, records.put(journal.b));
        requestError(run, meta.put(journal));
        requestError(run, meta.delete(crashPrefix + 'candidate'));
        var j;
        for (j = 0; j < 8; j += 1) requestError(run, records.delete(crashPrefix + 'new-' + String(j)));
      });
    }
    function holdTransaction() {
      var run = start('Offene Schreibtransaktion / extern beenden', 30000);
      if (!run) return;
      collector = 'unbound';
      existing(run, function (db) {
        readValues(run, db, crashSpecs(), function (values) {
          if (!crashValuesValid(values) || values[0].version !== db.version || values[0].schema !== schemaSignature(run, db)) {
            end(run, 'FEHLGESCHLAGEN', 'Zuerst passende Referenzen vorbereiten; keine implizite Reparatur'); return;
          }
          var tx = transaction(run, db, [config.metaStore, config.recordsStore], 'readwrite');
          var records = tx.objectStore(config.recordsStore);
          var meta = tx.objectStore(config.metaStore);
          var reads = 0;
          var lastSignal = 0;
          run.attempt = values[0].attempt;
          run.crashOpen = false;
          tx.oncomplete = function () {
            run.crashOpen = false;
            trace(run, 'COMMIT', reads);
            end(run, 'NICHT NACHGEWIESEN', 'Unerwarteter Commit; kein offener Abbruchnachweis');
          };
          tx.onabort = function () {
            run.crashOpen = false;
            trace(run, 'ABORT', reads);
            end(run, 'NICHT NACHGEWIESEN', 'Abort beobachtet; externe Beendigung nicht bewiesen');
          };
          tx.onerror = function () {
            run.crashOpen = false;
            trace(run, 'ERROR', reads);
            end(run, 'FEHLGESCHLAGEN', 'Offene Transaktion · ' + safeErrorName(tx.error));
          };
          var j;
          for (j = 0; j < 8; j += 1) requestError(run, records.put({ id: crashPrefix + 'new-' + String(j),
            batch: crashPrefix + 'candidate', kind: 'extension-candidate', value: run.id }));
          requestError(run, records.put(refRecord('a', 'uncommitted-' + run.id)));
          requestError(run, records.delete(crashPrefix + 'b'));
          var lastWrite = requestError(run, meta.put({ key: crashPrefix + 'candidate', value: run.id }));
          // All operations precede the read-back in this same transaction.
          lastWrite.onsuccess = guarded(run, function () {
            var verifyA = requestError(run, records.get(crashPrefix + 'a'));
            verifyA.onsuccess = guarded(run, function () {
              if (!sameRecord(verifyA.result, refRecord('a', 'uncommitted-' + run.id))) {
                end(run, 'FEHLGESCHLAGEN', 'Eigene uncommittete Änderung fehlt'); return;
              }
              var verifyB = requestError(run, records.get(crashPrefix + 'b'));
              verifyB.onsuccess = guarded(run, function () {
                if (typeof verifyB.result !== 'undefined') { end(run, 'FEHLGESCHLAGEN', 'Eigene Löschung fehlt'); return; }
                keepPending();
              });
            });
          });
          function keepPending() {
            // No timer/Promise gap: the next request is enqueued inside the active callback.
            var req = requestError(run, meta.get(crashPrefix + 'candidate'));
            req.onsuccess = guarded(run, function () {
              if (!req.result || req.result.value !== run.id || reads >= 1000000) {
                end(run, 'NICHT NACHGEWIESEN', 'Request-Kette ungültig oder Mengenlimit erreicht'); return;
              }
              reads += 1;
              run.requestCount = reads;
              keepPending();
              run.crashOpen = true;
              if (Date.now() - lastSignal >= 100) {
                lastSignal = Date.now();
                trace(run, 'OPEN', reads);
                byId('evidence-status').textContent = 'OFFEN · ' + run.id + ' · Request ' + String(reads) +
                  ' · Collector ' + collector + ' · 30 s Gesamtlimit';
              }
            });
          }
        });
      });
    }
    function recoveryTest() {
      var run = start('Recovery lesen; kein automatischer Crash-Nachweis', 300000);
      if (!run) return;
      existing(run, function (db) {
        readValues(run, db, crashSpecs(), function (values) {
          if (!journalValid(values[0])) { end(run, 'FEHLGESCHLAGEN', 'Gültige Versuchsbeschreibung fehlt'); return; }
          if (!crashValuesValid(values) || values[0].version !== db.version || values[0].schema !== schemaSignature(run, db)) {
            end(run, 'FEHLGESCHLAGEN', 'Referenz/Abwesenheit/Version inkonsistent'); return;
          }
          if (values[0].boot === bootId) {
            end(run, 'NICHT NACHGEWIESEN', 'Kein neuer Startkontext seit Vorbereitung'); return;
          }
          log(run, 'Versuch ' + values[0].attempt + ' · 12/12 Leseprüfungen erfolgreich; neuer Startkontext');
          var sizes = [2000, 10000, 50000];
          function next(index) {
            if (index === sizes.length) {
              byId('evidence-status').textContent = 'Daten-Recovery BESTANDEN; Prozesscrash NICHT NACHGEWIESEN (Hostnachweis separat)';
              end(run, 'BESTANDEN', 'Referenzen, Abwesenheiten, Version, Schema und alle Größen geprüft. Prozesscrash: NICHT NACHGEWIESEN');
              return;
            }
            validateSize(run, db, sizes[index], function (passed) {
              if (!passed) { end(run, 'FEHLGESCHLAGEN', 'Recovery-Vollprüfung fehlerhaft'); return; }
              next(index + 1);
            });
          }
          next(0);
        });
      });
    }
    window.IDBProbeEvidence = {
      identity: function () {
        var appId = 'unknown';
        try { appId = window.tizen.application.getCurrentApplication().appInfo.id; } catch (ignore) {}
        return { appId: appId, database: config.databaseName, variant: config.variant, boot: bootId,
          run: currentRun && currentRun.extension ? currentRun.id : null,
          remainingMs: currentRun && currentRun.deadline ? Math.max(0, currentRun.deadline - Date.now()) : 0,
          requestCount: currentRun && currentRun.requestCount ? currentRun.requestCount : 0 };
      },
      bind: function (nonce) {
        if (!/^[a-f0-9]{32}$/.test(nonce) || !currentRun || !currentRun.crashOpen) return false;
        collector = nonce;
        trace(currentRun, 'BOUND', 0);
        return true;
      }
    };
    function optionalResources() {
      var info = window.tizen && window.tizen.systeminfo;
      var parts = [];
      var sample = measured;
      if (!sample) return;
      function display() {
        if (sample !== measured) return;
        resources = parts.length ? parts.join(' · ') : 'RAM/Speicher: unbekannt';
        byId('resource-status').textContent = resources + ' · App-RAM/IDB-Quota/IDB-Dateigröße: unbekannt';
      }
      function number(name, value) {
        if (typeof value === 'number' && isFinite(value) && value >= 0) parts.push(name + ': ' + String(value) + ' B');
      }
      try {
        if (info && typeof info.getTotalMemory === 'function') number('System-RAM gesamt', info.getTotalMemory());
        if (info && typeof info.getAvailableMemory === 'function') number('System-RAM frei', info.getAvailableMemory());
      } catch (ignore) { parts.push('System-RAM: unbekannt'); }
      if (info && typeof info.getPropertyValue === 'function') {
        try {
          info.getPropertyValue('MEMORY', function (value) {
            if (value && (value.status === 'NORMAL' || value.status === 'WARNING')) parts.push('RAM-Zustand: ' + value.status);
            display();
          }, function () { display(); });
          info.getPropertyValue('STORAGE', function (value) {
            var j;
            if (value && value.units) {
              for (j = 0; j < value.units.length; j += 1) {
                if (value.units[j].type === 'INTERNAL') {
                  number('Interner Speicher gesamt', value.units[j].capacity);
                  number('Interner Speicher frei', value.units[j].availableCapacity);
                  break;
                }
              }
            }
            display();
          }, function () { display(); });
        } catch (ignoreProperty) {}
      }
      display();
    }
    function metricsStart(run) {
      if (!samplingEnabled) return;
      measured = { run: run, last: clock(), bins: [], samples: 0, maximum: 0, keys: 0, acknowledgements: 0,
        countA: 0, countB: 0, domMax: 0, rafMax: null, clockError: false };
      var sample = measured;
      sample.timer = window.setInterval(function () {
        if (measured !== sample) return;
        var now = clock();
        var delta = now - sample.last;
        sample.last = now;
        if (delta < 0 || !isFinite(delta)) { sample.clockError = true; return; }
        var lag = Math.max(0, delta - 50);
        var bin = Math.min(1000, Math.ceil(lag));
        sample.bins[bin] = (sample.bins[bin] || 0) + 1;
        sample.samples += 1;
        sample.maximum = Math.max(sample.maximum, lag);
        byId('input-status').textContent = 'Tasten ' + String(sample.keys) + ' · A/B ' +
          String(sample.countA) + '/' + String(sample.countB) + ' · Heartbeat max ' + String(Math.round(sample.maximum)) + ' ms';
      }, 50);
      sample.resourceTimer = window.setInterval(optionalResources, 2000);
      optionalResources();
    }
    function metricsFinish(run) {
      if (!measured || measured.run !== run) return;
      var sample = measured;
      window.clearInterval(sample.timer);
      window.clearInterval(sample.resourceTimer);
      var sum = 0;
      var p95 = 0;
      var j;
      for (j = 0; j < sample.bins.length; j += 1) {
        sum += sample.bins[j] || 0;
        if (sum >= Math.ceil(sample.samples * 0.95)) { p95 = j; break; }
      }
      var validTiming = sample.samples > 0 && !sample.clockError;
      var detail = 'Bedienmessung · Heartbeats ' + String(sample.samples) + ' · p95 ' +
        (validTiming ? (p95 === 1000 ? '>=1000' : String(p95)) + ' ms' : 'unbekannt') +
        ' (1-ms-Bins, ab 1000 ms Sammelbin) · max ' + (validTiming ? String(Math.round(sample.maximum)) + ' ms' : 'unbekannt') +
        ' · Tasten empfangen ' + String(sample.keys) + ' · DOM-Quittungen ' + String(sample.acknowledgements) +
        ' · DOM max ' + (sample.acknowledgements ? String(Math.round(sample.domMax)) + ' ms' : 'unbekannt') + ' · rAF max ' +
        (sample.rafMax === null ? 'unbekannt' : String(Math.round(sample.rafMax)) + ' ms');
      addResult(run.id + ' · ' + detail);
      addResult(run.id + ' · ' + resources + ' · App-Spitzen-RAM und IDB-Quota: unbekannt');
      byId('input-status').textContent = sample.samples && sample.keys && !sample.clockError ?
        'Messung erfasst; physische Taste → Bild nur extern messbar; Zielwerte siehe README' :
        'Bedienbarkeit NICHT NACHGEWIESEN: Samples/Tasteneingaben fehlen oder Uhrfehler';
      measured = null;
    }
    function inputAck(name) {
      if (!measured) { byId('input-status').textContent = 'Testtaste ' + name + ' erkannt; Messmodus einschalten'; return; }
      var sample = measured;
      var received = clock();
      if (name === 'A') sample.countA += 1;
      if (name === 'B') sample.countB += 1;
      byId('input-status').textContent = 'Quittung ' + name + ' · ' + String(sample.keys);
      sample.acknowledgements += 1;
      sample.domMax = Math.max(sample.domMax, clock() - received);
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(function () {
          if (sample !== measured) return;
          var duration = clock() - received;
          sample.rafMax = Math.max(sample.rafMax || 0, duration);
        });
      }
    }
    function beforeDisable(run) {
      run.returnFocus = document.activeElement;
      if (run.returnFocus && (run.returnFocus.getAttribute('data-extra') || run.returnFocus.getAttribute('data-action'))) {
        byId(run.label === 'Kontrollierte Blockierung' ? 'result-list' : 'input-a').focus();
      }
    }
    function onStart(run) {
      var nodes = controls.querySelectorAll('button[data-extra]');
      var j;
      for (j = 0; j < nodes.length; j += 1) {
        if (nodes[j] === document.activeElement) byId('input-a').focus();
        nodes[j].disabled = true;
      }
      lastRun = run;
      metricsStart(run);
    }
    function onFinish(run) {
      metricsFinish(run);
      var nodes = controls.querySelectorAll('button[data-extra]');
      var j;
      for (j = 0; j < nodes.length; j += 1) nodes[j].disabled = false;
      lastRun = null;
      updateRuntimeControls(null);
      if (run.returnFocus && typeof run.returnFocus.focus === 'function') {
        // Legacy buttons are re-enabled by finishRun after this hook.
        window.setTimeout(function () {
          if (!currentRun && !run.returnFocus.disabled && run.returnFocus.getClientRects().length) run.returnFocus.focus();
          run.returnFocus = null;
        }, 0);
      }
    }
    function writesEnabled() { return writePermission; }
    function controlledToggle(target) {
      return target === byId('allow-writes') || target === byId('diagnostics-toggle');
    }
    function renderPermission(message) {
      var state = writePermission ? 'FREIGEGEBEN' : 'GESPERRT';
      byId('allow-writes').textContent = 'Schreibtests: ' + state;
      byId('allow-writes').setAttribute('aria-pressed', writePermission ? 'true' : 'false');
      byId('write-permission-status').textContent = 'Schreibtests: ' + state + ' – ' +
        (message || (writePermission ? 'Schreib-/Upgrade-/Crashtests ausdrücklich freigegeben.' : 'Zuerst Bestände lesen, dann bewusst mit OK freigeben.'));
    }
    function toggleControl(target) {
      if (target === byId('allow-writes')) {
        if (currentRun) renderPermission('Laufender Test: Freigabe bleibt unverändert.');
        else { writePermission = !writePermission; renderPermission(); }
      } else {
        diagnosticsEnabled = !diagnosticsEnabled;
        target.textContent = 'Ereignisdiagnose: ' + (diagnosticsEnabled ? 'AN' : 'AUS');
        target.setAttribute('aria-pressed', diagnosticsEnabled ? 'true' : 'false');
        byId('event-diagnostics').style.display = diagnosticsEnabled ? 'block' : 'none';
        if (!diagnosticsEnabled) { diagnosticEvents = []; byId('event-diagnostics').textContent = ''; }
      }
      target.focus();
    }
    function diagnose(event, before, action, decision) {
      if (!diagnosticsEnabled) return;
      var target = event.target;
      var allowed = ['allow-writes', 'diagnostics-toggle', 'read-2000', 'input-a', 'input-b', 'release-a',
        'release-b', 'show-legacy', 'cancel-extra', 'measure-toggle', 'result-list'];
      var name = target && allowed.indexOf(target.id) >= 0 ? target.id : 'anderes Probe-Element';
      if (target && typeof target.getAttribute === 'function' && name === 'anderes Probe-Element') {
        var extra = target.getAttribute('data-extra');
        var legacy = target.getAttribute('data-action');
        if (['read-2000', 'read-10000', 'read-50000', 'recovery', 'blocked', 'prepare', 'hold'].indexOf(extra) >= 0) name = 'Zusatztest:' + extra;
        else if (['schema', 'cursor', 'write-2000', 'write-10000', 'write-50000', 'abort', 'upgrade', 'save-restart', 'check-restart'].indexOf(legacy) >= 0) name = 'Bisheriger Test:' + legacy;
      }
      diagnosticEvents.push({ type: event.type, keycode: typeof event.keyCode === 'number' ? event.keyCode : null,
        target: name, repeat: typeof event.repeat === 'boolean' ? event.repeat : 'unbekannt',
        defaultPrevented: !!event.defaultPrevented, before: before ? 'FREIGEGEBEN' : 'GESPERRT',
        after: writePermission ? 'FREIGEGEBEN' : 'GESPERRT',
        action: action || 'keine', decision: decision || 'KEINE AKTIVIERUNG' });
      if (diagnosticEvents.length > 30) diagnosticEvents.shift();
      byId('event-diagnostics').textContent = diagnosticEvents.map(function (entry) { return JSON.stringify(entry); }).join('\n');
    }
    function updateRuntimeControls(run, focusId) {
      var blocking = !!run && (run.blockPhase || run.label === 'Kontrollierte Blockierung');
      byId('release-a').disabled = !run || run.blockPhase !== 'A bereit';
      byId('release-b').disabled = !run || run.blockPhase !== 'B bereit';
      byId('cancel-extra').disabled = !run || !run.extension;
      byId('input-a').disabled = !!blocking;
      byId('input-b').disabled = !!blocking;
      byId('measure-toggle').disabled = !!blocking;
      if (run && run.blockPhase) byId('evidence-status').textContent = 'Blockierung: ' + run.blockPhase + ' · 60 s Gesamtlimit';
      if (focusId && !byId(focusId).disabled) byId(focusId).focus();
      else if (document.activeElement && document.activeElement.disabled) byId('result-list').focus();
    }
    function actionOf(target) {
      if (!target || typeof target.getAttribute !== 'function') return 'keine';
      var fixed = ['allow-writes', 'diagnostics-toggle', 'show-legacy', 'measure-toggle', 'input-a', 'input-b', 'release-a', 'release-b', 'cancel-extra'];
      if (fixed.indexOf(target.id) >= 0) return target.id;
      var extra = target.getAttribute('data-extra');
      var legacy = target.getAttribute('data-action');
      if (['read-2000', 'read-10000', 'read-50000', 'blocked', 'prepare', 'hold', 'recovery'].indexOf(extra) >= 0) return 'extra:' + extra;
      if (['capacity', 'schema', 'cursor', 'write-2000', 'write-10000', 'write-50000', 'abort', 'upgrade', 'save-restart', 'check-restart'].indexOf(legacy) >= 0) return 'legacy:' + legacy;
      return 'keine';
    }
    function actionReport(action, accepted, reason) {
      var message = action + ' · ' + (accepted ? 'ANGENOMMEN' : 'ABGELEHNT') + ' · ' + reason;
      byId('action-status').textContent = message;
      if (action === 'release-a' || action === 'release-b') {
        if (currentRun) log(currentRun, message);
        else addResult('Freigabe · ' + message);
      }
      return message;
    }
    function activate(target) {
      var action = actionOf(target);
      var run = currentRun;
      if (action === 'keine') return actionReport(action, false, 'Kein Bedienelement');
      if (target.disabled || !target.getClientRects().length) return actionReport(action, false, 'Im aktuellen Zustand gesperrt');
      if (action === 'release-a' || action === 'release-b') {
        var expected = action === 'release-a' ? 'A bereit' : 'B bereit';
        var release = run && (action === 'release-a' ? run.releaseA : run.releaseB);
        if (!run || !live(run) || run.blockPhase !== expected || typeof release !== 'function') {
          return actionReport(action, false, 'Keine passende Freigabe bereit');
        }
        actionReport(action, true, 'Freigabe wird ausgeführt');
        try { release(); return actionReport(action, true, 'Verbindung freigegeben'); }
        catch (error) {
          var reason = action + ' · Freigabefehler · ' + safeErrorName(error);
          var rejected = actionReport(action, false, reason);
          end(run, 'FEHLGESCHLAGEN', reason);
          return rejected;
        }
      }
      if (action === 'allow-writes' && run) {
        renderPermission('Laufender Test: Freigabe bleibt unverändert.');
        return actionReport(action, false, 'Test läuft');
      }
      if ((action.indexOf('extra:') === 0 || action.indexOf('legacy:') === 0 || action === 'measure-toggle') && run) {
        return actionReport(action, false, 'Kein paralleler Test oder Messwechsel');
      }
      if ((action.indexOf('legacy:') === 0 && action !== 'legacy:capacity' || ['extra:blocked', 'extra:prepare', 'extra:hold'].indexOf(action) >= 0) && !writesEnabled()) {
        return actionReport(action, false, 'Schreibtests GESPERRT');
      }
      if ((action === 'input-a' || action === 'input-b') && run && run.blockPhase) {
        return actionReport(action, false, 'Messschaltflächen im Blockierungstest gesperrt');
      }
      if (action === 'cancel-extra' && (!run || !run.extension)) return actionReport(action, false, 'Kein Zusatztest aktiv');
      try {
        if (controlledToggle(target)) toggleControl(target);
        else if (action.indexOf('extra:') === 0) extensionAction(action.substring(6));
        else if (action.indexOf('legacy:') === 0) runAction(action.substring(7));
        else if (action === 'show-legacy') {
          var old = byId('actions'); old.style.display = old.style.display === 'none' ? 'flex' : 'none';
        } else if (action === 'measure-toggle') {
          samplingEnabled = !samplingEnabled;
          target.textContent = 'Bedien-/Ressourcenmessung: ' + (samplingEnabled ? 'AN' : 'AUS');
        } else if (action === 'input-a') inputAck('A');
        else if (action === 'input-b') inputAck('B');
        else if (action === 'cancel-extra') end(run, 'NICHT NACHGEWIESEN', 'Manuell abgebrochen; kein Crashnachweis');
        return actionReport(action, true, 'Aktion ausgeführt');
      } catch (errorAction) {
        var failure = safeErrorName(errorAction);
        if (currentRun && currentRun.extension) end(currentRun, 'FEHLGESCHLAGEN', 'Bedienaktion · ' + failure);
        return actionReport(action, false, 'Bedienfehler · ' + failure);
      }
    }
    function activationKey(event) {
      var now = clock();
      var elapsed = now - lastOkAt;
      var duplicate = event.repeat === true || (okHeld && elapsed >= 0 && elapsed < 700);
      if (!duplicate) {
        okTarget = document.activeElement;
        okAction = actionOf(okTarget);
      }
      okHeld = true;
      lastOkAt = now;
      lastOkStamp = typeof event.timeStamp === 'number' ? event.timeStamp : 0;
      pointerTarget = null;
      // Prevent the native action before changing state. No synthetic click is generated.
      event.preventDefault(); event.stopImmediatePropagation();
      return duplicate ? actionReport(okAction, false, 'OK-Wiederholung; Ziel bleibt fest') : activate(okTarget);
    }
    function armPointer(event) {
      pointerTarget = actionOf(event.target) !== 'keine' && !(typeof event.button === 'number' && event.button !== 0) ? event.target : null;
    }
    document.addEventListener('mousedown', armPointer, true);
    document.addEventListener('touchstart', armPointer, true);
    if (window.PointerEvent) document.addEventListener('pointerdown', armPointer, true);
    document.addEventListener('keyup', function (event) {
      var before = writePermission;
      if (event.keyCode === 13) {
        // A queued keyup older than the last keydown cannot release the new press.
        if (!(event.timeStamp > 0 && lastOkStamp > 0 && event.timeStamp < lastOkStamp)) okHeld = false;
        event.preventDefault(); event.stopImmediatePropagation();
      }
      diagnose(event, before, event.keyCode === 13 ? okAction : 'keine', 'KEINE AKTIVIERUNG');
    }, true);
    window.addEventListener('blur', function () { okHeld = false; pointerTarget = null; });
    renderPermission();
    updateRuntimeControls(null);
    function extensionAction(action) {
      if (currentRun) return;
      if ((action === 'blocked' || action === 'prepare' || action === 'hold') && !writesEnabled()) {
        byId('evidence-status').textContent = 'Zuerst Bestände lesen, danach Schreib-/Upgrade-Freigabe bewusst setzen'; return;
      }
      if (action === 'read-2000') readTest(2000);
      else if (action === 'read-10000') readTest(10000);
      else if (action === 'read-50000') readTest(50000);
      else if (action === 'blocked') blockedTest();
      else if (action === 'prepare') prepareCrash();
      else if (action === 'hold') holdTransaction();
      else if (action === 'recovery') recoveryTest();
    }
    // Capture only in Baseline; Unlimited keeps all original event paths.
    document.addEventListener('click', function (event) {
      var before = writePermission;
      var target = event.target;
      event.preventDefault(); event.stopImmediatePropagation();
      var action = actionOf(target);
      // One shared route; click-only events cannot activate a new target after OK moved focus.
      var decision = pointerTarget === target && action !== 'keine' ? activate(target) :
        actionReport(action, false, 'Click ohne neue Pointer-Geste; OK-Ziel ' + okAction);
      pointerTarget = null;
      diagnose(event, before, action, decision);
    }, true);
    document.addEventListener('keydown', function (event) {
      var before = writePermission;
      if (measured) measured.keys += 1;
      var key = event.keyCode;
      if (key === 13) {
        var decision = activationKey(event);
        diagnose(event, before, okAction, decision); return;
      }
      if (key !== 37 && key !== 38 && key !== 39 && key !== 40 && key !== 13) { diagnose(event, before); return; }
      var nodes = document.querySelectorAll('#baseline-extra button, #baseline-extra input, #actions button, #result-list');
      var usable = [];
      var k;
      var index = -1;
      for (k = 0; k < nodes.length; k += 1) {
        if (!nodes[k].disabled && nodes[k].getClientRects().length) {
          if (nodes[k] === document.activeElement) index = usable.length;
          usable.push(nodes[k]);
        }
      }
      var list = byId('result-list');
      var backwards = key === 37 || key === 38;
      var atEnd = backwards ? list.scrollTop <= 1 : list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
      if (document.activeElement === list && key !== 13 && !atEnd) {
        event.stopImmediatePropagation(); diagnose(event, before); return;
      }
      if (usable.length) {
        index = index < 0 ? 0 : (index + (key === 37 || key === 38 ? usable.length - 1 : 1)) % usable.length;
        usable[index].focus();
      }
      event.preventDefault(); event.stopImmediatePropagation();
      diagnose(event, before);
    }, true);
    window.addEventListener('unload', function () {
      if (lastRun && lastRun.extension) {
        // Do not call abort here: an intentional application abort must not masquerade as an external termination.
        trace(lastRun, 'UNLOAD', 0);
      }
    });
    byId('evidence-status').textContent = 'Boot ' + bootId + ' · Start ohne Datenbankzugriff; zuerst 2.000/10.000/50.000 lesen';
    return { onStart: onStart, onFinish: onFinish, beforeDisable: beforeDisable };
  }

  var buttons = document.querySelectorAll('#actions button');
  var i;
  if (config.variant !== 'baseline') {
    for (i = 0; i < buttons.length; i += 1) {
      buttons[i].addEventListener('click', function () { runAction(this.getAttribute('data-action')); });
    }
  }

  document.addEventListener('keydown', function (event) {
    var target = event.target || document.activeElement;
    var allButtons = document.querySelectorAll('#actions button');
    var activeIndex = -1;
    var j;
    if (event.keyCode === 37 || event.keyCode === 38 || event.keyCode === 39 || event.keyCode === 40) {
      if (target && target.id === 'result-list') {
        if ((event.keyCode === 37 || event.keyCode === 38) && byId('result-list').scrollTop <= 0 && allButtons.length) {
          allButtons[allButtons.length - 1].focus();
          event.preventDefault();
        }
        return;
      }
      for (j = 0; j < allButtons.length; j += 1) if (allButtons[j] === target) activeIndex = j;
      if (activeIndex < 0 && allButtons.length) {
        activeIndex = event.keyCode === 37 || event.keyCode === 38 ? allButtons.length - 1 : 0;
        allButtons[activeIndex].focus();
      } else if (activeIndex >= 0) {
        if ((event.keyCode === 39 || event.keyCode === 40) && activeIndex === allButtons.length - 1) {
          byId('result-list').focus();
        } else {
          activeIndex = event.keyCode === 37 || event.keyCode === 38 ?
            (activeIndex + allButtons.length - 1) % allButtons.length : (activeIndex + 1) % allButtons.length;
          allButtons[activeIndex].focus();
        }
      }
      event.preventDefault();
    } else if (event.keyCode === 13 && target && target.tagName !== 'BUTTON') {
      if (allButtons.length) allButtons[0].focus();
      event.preventDefault();
    } else if (event.keyCode === 10009 || event.keyCode === 8 || event.keyCode === 27) {
      byId('test-status').textContent = currentRun ? 'Läuft: ' + currentRun.label : 'Bereit · BACK erkannt';
      event.preventDefault();
    }
  });

  window.addEventListener('unload', function () { closeDb(dbHandle); });
  if (config.variant === 'baseline') baselineExtras = createBaselineExtras();
  byId('variant').textContent = config.variant;
  byId('database').textContent = config.databaseName;
  if (baselineExtras) byId('read-2000').focus();
  else if (buttons.length) buttons[0].focus();
})();
