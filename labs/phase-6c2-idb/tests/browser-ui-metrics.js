(function () {
  'use strict';
  var output = document.getElementById('result');
  var frame = document.getElementById('lab');
  var databaseName = 'sx6c2lab-control-v1';
  var owner = 'phase-6c2-idb-owned-v1';
  var injections = 110;
  var phase = 'fresh-origin check';
  var reloaded = false;

  function fail(message) {
    output.textContent = 'FAIL ' + phase + ' · ' + message;
  }

  function waitFor(predicate, callback, attempt) {
    if (predicate()) { callback(); return; }
    if (attempt >= 100) { fail('TIMEOUT'); return; }
    window.setTimeout(function () { waitFor(predicate, callback, attempt + 1); }, 100);
  }

  function waitForSamples(callback, attempt) {
    summarize(frame.contentWindow, function (error, found) {
      if (error) { fail(error.code || 'METRICS_READ_FAILED'); return; }
      if (found) { callback(found); return; }
      if (attempt >= 100) { fail('IDLE_SAMPLES_NOT_COMMITTED'); return; }
      window.setTimeout(function () { waitForSamples(callback, attempt + 1); }, 100);
    });
  }

  function summarize(frameWindow, callback) {
    frameWindow.Phase6C2Storage.readMetricData(function (error, data) {
      if (error) { callback(error); return; }
      var runs = data && data.runs || [];
      var found = null;
      var i, j;
      for (i = 0; i < runs.length; i += 1) {
        for (j = 0; j < runs[i].buckets.length; j += 1) {
          var bucket = runs[i].buckets[j];
          if (bucket.phase === 'idle' && bucket.path === 'Eingabeverzögerung' &&
              bucket.totalSamples === injections) found = { runId: runs[i].runId, bucket: bucket };
        }
      }
      callback(null, found);
    });
  }

  function verifyReload() {
    phase = 'reload and display';
    frame.contentDocument.getElementById('status-button').click();
    waitFor(function () {
      var doc = frame.contentDocument;
      return doc && doc.getElementById('measurements').textContent.indexOf('110') >= 0;
    }, function () {
      summarize(frame.contentWindow, function (error, saved) {
        if (error || !saved) { fail(error && error.code || 'PERSISTED_IDLE_BUCKET_MISSING'); return; }
        output.textContent = 'PASS real app UI + IndexedDB: 110 idle samples committed, page reloaded, ' +
          'and the persisted summary reappeared. Run ' + saved.runId;
      });
    }, 0);
  }

  function runUI() {
    phase = 'initial load';
    frame.onload = function () {
      if (reloaded) { verifyReload(); return; }
      frame.contentDocument.getElementById('status-button').click();
      waitFor(function () {
        var doc = frame.contentDocument;
        return doc && doc.getElementById('measurements').textContent.indexOf('Lauf-ID') >= 0;
      }, function () {
        phase = 'idle input sample';
        var doc = frame.contentDocument;
        var i;
        for (i = 0; i < injections; i += 1) {
          doc.getElementById('status-button').focus();
          doc.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown', {
            key: 'ArrowDown', keyCode: 40, which: 40, bubbles: true
          }));
          doc.dispatchEvent(new frame.contentWindow.KeyboardEvent('keyup', {
            key: 'ArrowDown', keyCode: 40, which: 40, bubbles: true
          }));
        }
        waitForSamples(function (saved) {
          if (saved.bucket.samples.length !== injections || saved.bucket.dropped !== 0) {
            fail('IDLE_SAMPLE_COUNT_INVALID');
            return;
          }
          phase = 'reload';
          reloaded = true;
          frame.contentWindow.location.reload();
        }, 0);
      }, 0);
    };
    frame.src = '../app/index.html';
  }

  function openFreshControlDatabase() {
    var request;
    var created = false;
    try { request = window.indexedDB.open(databaseName, 1); }
    catch (error) { fail('CONTROL_DATABASE_OPEN_FAILED'); return; }
    request.onupgradeneeded = function () {
      created = true;
      var store = request.result.createObjectStore('labControl', { keyPath: 'key' });
      store.put({ key: 'owner', value: owner });
      store.put({ key: 'state', value: null });
    };
    request.onerror = function () { fail('CONTROL_DATABASE_OPEN_FAILED'); };
    request.onblocked = function () { fail('CONTROL_DATABASE_BLOCKED'); };
    request.onsuccess = function () {
      var db = request.result;
      if (!created) {
        db.close();
        fail('USE_A_FRESH_BROWSER_ORIGIN; EXISTING DATA WAS NOT TOUCHED');
        return;
      }
      var fresh = db.objectStoreNames.length === 1 && db.objectStoreNames.contains('labControl');
      if (!fresh) { db.close(); fail('USE_A_FRESH_BROWSER_ORIGIN; EXISTING DATA WAS NOT TOUCHED'); return; }
      var tx = db.transaction(['labControl'], 'readonly');
      var store = tx.objectStore('labControl');
      var read = store.get('owner');
      var stateRead = store.get('state');
      var metricsRead = store.get('metrics-v2');
      var legacyRead = store.get('measurements');
      var records = {};
      read.onsuccess = function () { records.owner = read.result; };
      stateRead.onsuccess = function () { records.state = stateRead.result; };
      metricsRead.onsuccess = function () { records.metrics = metricsRead.result; };
      legacyRead.onsuccess = function () { records.legacy = legacyRead.result; };
      tx.oncomplete = function () {
        if (!records.owner || records.owner.value !== owner) {
          db.close();
          fail('CONTROL_OWNERSHIP_MISMATCH; EXISTING DATA WAS NOT TOUCHED');
          return;
        }
        if ((records.state && records.state.value !== null) || records.metrics ||
            (records.legacy && records.legacy.value && records.legacy.value.length)) {
          db.close();
          fail('USE_A_FRESH_BROWSER_ORIGIN; EXISTING DATA WAS NOT TOUCHED');
          return;
        }
        db.close();
        runUI();
      };
      tx.onerror = function () { db.close(); fail('CONTROL_OWNER_READ_FAILED'); };
    };
  }

  function prepareFreshControlDatabase() {
    if (!window.indexedDB || typeof window.indexedDB.databases !== 'function') {
      fail('FRESH_ORIGIN_ENUMERATION_UNAVAILABLE');
      return;
    }
    window.indexedDB.databases().then(function (databases) {
      if (!Array.isArray(databases) || databases.length) {
        fail('USE_A_FRESH_BROWSER_ORIGIN; EXISTING DATA WAS NOT TOUCHED');
        return;
      }
      openFreshControlDatabase();
    }, function () { fail('DATABASE_ENUMERATION_FAILED'); });
  }

  prepareFreshControlDatabase();
}());
