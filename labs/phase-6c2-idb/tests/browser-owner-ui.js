(function () {
  'use strict';
  var output = document.getElementById('result');
  var frame = document.getElementById('lab');
  var stage = 'fresh-origin';
  var catalog = 'StreamX-Phase6C2-Fenced-IDB-Lab-v1';
  var metricsDB = 'StreamX-Phase6C2-Owner-Metrics-v1';
  var checks = 0;
  var audit;
  var otherFrame;
  var other;
  var originalSnapshot;
  var savedRun;
  var abBefore;

  function assert(value, message) {
    checks += 1;
    if (!value) throw new Error(message);
  }
  function win() { return frame.contentWindow; }
  function doc() { return frame.contentDocument; }
  function text() { return doc().getElementById('owner-status').textContent; }
  function call(owner, method, args) {
    return new Promise(function (resolve, reject) {
      owner[method].apply(owner, (args || []).concat(function (error, value) {
        if (error) reject(error); else resolve(value);
      }));
    });
  }
  function wait(predicate, label) {
    var started = Date.now();
    return new Promise(function (resolve, reject) {
      function poll() {
        try {
          if (predicate()) { resolve(); return; }
          if (Date.now() - started > 180000) throw new Error('timeout: ' + label + ' / ' + text());
          setTimeout(poll, 15);
        } catch (error) { reject(error); }
      }
      poll();
    });
  }
  function click(id) { doc().getElementById(id).click(); }
  function action(id) {
    var before = doc().getElementById('owner-metrics').children.length;
    click(id);
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled &&
        doc().getElementById('owner-metrics').children.length > before &&
        doc().getElementById('owner-metrics').textContent.indexOf('pending') < 0;
    }, id + ' complete');
  }
  function load() {
    return new Promise(function (resolve) {
      frame.onload = function () { instrument(); resolve(); };
      if (frame.getAttribute('src')) frame.contentWindow.location.reload();
      else frame.src = '../app/index.html';
    });
  }
  function instrument() {
    var w = win();
    audit = { transactions: [], methods: [], visited: 0 };
    var original = w.IDBDatabase.prototype.transaction;
    w.IDBDatabase.prototype.transaction = function (stores, mode) {
      audit.transactions.push({ db: this.name, mode: mode || 'readonly',
        stores: Array.prototype.slice.call(typeof stores === 'string' ? [stores] : stores) });
      return original.apply(this, arguments);
    };
    var cursor = w.IDBObjectStore.prototype.openCursor;
    w.IDBObjectStore.prototype.openCursor = function () {
      var isCatalog = this.transaction.db.name === catalog;
      var request = cursor.apply(this, arguments);
      if (isCatalog) request.addEventListener('success', function () {
        if (request.result && request.result.key > 0) audit.visited += 1;
      });
      return request;
    };
    ['open', 'create', 'snapshot', 'readFirstPage', 'verifyRestart', 'verifyCandidate',
      'switchPointer', 'reserveWrite', 'writeBatch', 'recover', 'release', 'reserveCleanup',
      'cleanupBatch', 'finishCleanup', 'saveRestartCheckpoint'].forEach(function (name) {
      var method = w.Phase6C2FencedIDB.Owner.prototype[name];
      w.Phase6C2FencedIDB.Owner.prototype[name] = function () {
        audit.methods.push(name);
        return method.apply(this, arguments);
      };
    });
  }
  function metricRows() {
    return new Promise(function (resolve, reject) {
      win().Phase6C2OwnerMetrics.read(function (error, rows) {
        if (error) reject(error); else resolve(rows);
      });
    });
  }
  function abMetrics() {
    return new Promise(function (resolve, reject) {
      win().Phase6C2Storage.readMetricData(function (error, value) {
        if (error) reject(error); else resolve(JSON.stringify(value));
      });
    });
  }
  function key(code, name) {
    doc().dispatchEvent(new (win().KeyboardEvent)('keydown',
      { keyCode: code, which: code, key: name, bubbles: true }));
    doc().dispatchEvent(new (win().KeyboardEvent)('keyup',
      { keyCode: code, which: code, key: name, bubbles: true }));
  }
  function secondContext() {
    return new Promise(function (resolve) {
      otherFrame = document.createElement('iframe');
      otherFrame.src = '../app/index.html';
      otherFrame.onload = function () {
        other = new otherFrame.contentWindow.Phase6C2FencedIDB.Owner();
        call(other, 'open').then(resolve);
      };
      document.body.appendChild(otherFrame);
    });
  }
  function rawMutation(storeName, mutate) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(catalog);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([storeName], 'readwrite');
        mutate(tx.objectStore(storeName));
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function expectClosed(message) {
    assert(text().indexOf('GESPERRT') === 0, message + ' fails closed');
    assert(doc().getElementById('owner-list').children.length === 0, message + ' clears all rows');
    assert(!doc().getElementById('owner-verify').disabled, message + ' offers verification');
    assert(!doc().getElementById('owner-recover').disabled, message + ' offers separate recovery');
  }
  function quickAudit() {
    assert(audit.transactions.filter(function (tx) {
      return tx.db === catalog && tx.mode !== 'readonly';
    }).length === 0, 'quick path has zero readwrite catalog transactions');
    assert(audit.methods.join(',') === 'open,snapshot,readFirstPage',
      'quick path only open/snapshot/bounded page, no inspect/scan/create/cleanup');
    assert(audit.visited === 50, '49 returned + one validated lookahead = exactly 50 records');
    assert(audit.transactions.filter(function (tx) { return tx.db === catalog; }).length === 3,
      'quick open validation, snapshot and page: exactly three readonly transactions');
  }

  Promise.resolve().then(function () {
    if (!indexedDB.databases) throw new Error('fresh-origin enumeration unavailable');
    return indexedDB.databases();
  }).then(function (databases) {
    assert(databases.length === 0, 'requires fresh origin; no existing data touched');
    return load();
  }).then(function () {
    stage = 'no startup open / missing catalog';
    assert(audit.methods.length === 0, 'startup does not open or inspect fenced catalog');
    return action('owner-quick');
  }).then(function () {
    expectClosed('missing catalog');
    return indexedDB.databases();
  }).then(function (databases) {
    assert(!databases.some(function (db) { return db.name === catalog; }), 'quick does not create DB');
    stage = 'prepare real A/B metric run to preserve';
    click('status-button');
    return wait(function () { return !doc().getElementById('initialize').disabled; },
      'A/B initialize enabled');
  }).then(function () {
    click('initialize');
    return wait(function () {
      return doc().getElementById('status').textContent === 'ABGESCHLOSSEN' &&
        !doc().getElementById('status-button').disabled;
    }, 'A/B UI run complete');
  }).then(function () { return abMetrics(); }).then(function (saved) {
    assert(saved && JSON.parse(saved).runs.length > 0, 'nonempty real A/B metrics seeded through UI');
    abBefore = saved;
    stage = 'remote navigation';
    doc().getElementById('measurement-remove').disabled = true;
    doc().getElementById('measurements-next').disabled = true;
    doc().getElementById('owner-prepare').focus();
    key(40, 'ArrowDown');
    assert(doc().activeElement.id === 'owner-checkpoint',
      'remote can select the persistent checkpoint action');
    key(40, 'ArrowDown');
    assert(doc().activeElement.id === 'owner-reload', 'remote moves between new controls');
    key(38, 'ArrowUp');
    assert(doc().activeElement.id === 'owner-checkpoint', 'remote returns to checkpoint action');
    key(38, 'ArrowUp');
    assert(doc().activeElement.id === 'owner-prepare', 'remote can return to prepare');
    doc().getElementById('owner-rows').focus();
    key(37, 'ArrowLeft');
    assert(doc().getElementById('owner-rows').value === '50000', 'remote selects 50k');
    stage = 'prepare 50000 via actual UI';
    return action('owner-prepare');
  }).then(function () {
    assert(text().indexOf('50000 Fixtures') === 0, 'UI prepared fully verified published 50k');
    assert(doc().getElementById('owner-quick').disabled, 'prepare requires new document before quick');
    assert(audit.methods.indexOf('verifyCandidate') >= 0 &&
      audit.methods.indexOf('switchPointer') >= 0, 'preparation uses component full verification/publication');
    assert(audit.methods.indexOf('reserveCleanup') < 0, 'preparation never gains cleanup authority');
    assert(!doc().getElementById('owner-cleanup'), 'owner UI exposes no cleanup control');
    stage = 'persist explicit checkpoint through UI';
    return action('owner-checkpoint');
  }).then(function () {
    assert(audit.methods.indexOf('saveRestartCheckpoint') >= 0,
      'checkpoint is saved only by an explicit UI action');
    assert(text().indexOf('Kein Prozessneustartnachweis') >= 0,
      'checkpoint UI does not claim process restart evidence');
    return metricRows();
  }).then(function (rows) {
    assert(rows.length === 3, 'missing, prepare and checkpoint metric runs retained');
    assert(rows[1].path === 'prepare' || rows[0].path === 'prepare', 'prepare run persisted');
    stage = 'document reload and full verification are not cleanup authorization';
    return load();
  }).then(function () {
    assert(audit.methods.length === 0, 'reload does not automatically open catalog');
    return abMetrics();
  }).then(function (saved) {
    assert(saved === abBefore, 'preparation/reload preserve all prior real A/B runs');
    return action('owner-verify');
  }).then(function () {
    assert(audit.methods.indexOf('verifyRestart') >= 0,
      'UI full verification consumes the persistent checkpoint');
    assert(audit.methods.indexOf('reserveCleanup') < 0,
      'document reload plus full scan does not call cleanup reservation');
    audit = { transactions: [], methods: [], visited: 0 };
    stage = 'bounded quick read after document reload';
    return action('owner-quick');
  }).then(function () {
    quickAudit();
    assert(doc().getElementById('owner-list').children.length === 49, 'actual UI displays bounded first list');
    return metricRows();
  }).then(function (rows) {
    var quick = rows.filter(function (row) { return row.path === 'quick-read' && row.status === 'complete'; });
    assert(quick.length === 1, 'one completed quick metric');
    savedRun = JSON.stringify(quick[0]);
    assert(quick[0].openMs >= 0 && quick[0].firstListMs >= quick[0].openMs &&
      quick[0].usableMs >= quick[0].firstListMs, 'open / first list / usable timings recorded');
    assert(quick[0].missing === '' && quick[0].error === '', 'successful timing fields not missing');
    return abMetrics();
  }).then(function (saved) {
    assert(saved === abBefore, 'owner actions preserve prior A/B metric data byte-for-byte');
    stage = 'persistent metrics after second reload';
    return load();
  }).then(function () {
    click('owner-metrics-refresh');
    return wait(function () {
      return doc().getElementById('owner-metrics').children.length === 5;
    }, 'saved owner metrics display');
  }).then(function () {
    return metricRows();
  }).then(function (rows) {
    assert(rows.some(function (row) { return JSON.stringify(row) === savedRun; }),
      'exact quick metric survives new document');
    stage = 'occupied inactive generation blocks unsafe role reversal';
    audit.methods = [];
    return action('owner-prepare');
  }).then(function () {
    assert(text().indexOf('TARGET_NOT_EMPTY') >= 0,
      'second preparation refuses to reuse occupied inactive generation without restart evidence');
    assert(audit.methods.indexOf('writeBatch') < 0 && audit.methods.indexOf('switchPointer') < 0 &&
      audit.methods.indexOf('reserveCleanup') < 0, 'refusal performs no write, publication or cleanup');
    return load();
  }).then(function () {
    audit.methods = []; audit.transactions = []; audit.visited = 0;
    return action('owner-quick');
  }).then(function () {
    quickAudit();
    assert(doc().getElementById('owner-list').children.length === 49 &&
      text().indexOf('Metadatenzahl 50000') >= 0, 'active catalog unchanged after refused role reversal');
    stage = 'tail corruption is not claimed as full proof';
    return rawMutation('generationB', function (store) { store.put({ key: 80, value: 'corrupt' }); });
  }).then(function () {
    audit.methods = []; audit.transactions = []; audit.visited = 0;
    return action('owner-quick');
  }).then(function () {
    quickAudit();
    assert(doc().getElementById('owner-list').children.length === 49, 'tail outside bound remains undetected');
    return action('owner-verify');
  }).then(function () {
    expectClosed('separate full verification detects corrupt tail');
    return rawMutation('generationB', function (store) { store.put({ key: 80, value: 'fixture-80' }); });
  }).then(function () {
    stage = 'corrupt returned record';
    return rawMutation('generationB', function (store) { store.put({ key: 1, value: 'corrupt' }); });
  }).then(function () { return action('owner-quick'); }).then(function () {
    expectClosed('corrupt returned record');
    return rawMutation('generationB', function (store) { store.put({ key: 1, value: 'fixture-1' }); });
  }).then(function () {
    stage = 'metadata error';
    return rawMutation('generationB', function (store) {
      var request = store.get(0);
      request.onsuccess = function () {
        var metadata = request.result;
        metadata.verified = false;
        store.put(metadata);
      };
    });
  }).then(function () { return action('owner-quick'); }).then(function () {
    expectClosed('invalid metadata');
    return rawMutation('generationB', function (store) {
      var request = store.get(0);
      request.onsuccess = function () {
        var metadata = request.result;
        metadata.verified = true;
        store.put(metadata);
      };
    });
  }).then(function () {
    stage = 'snapshot / concurrent exchange barrier';
    return secondContext();
  }).then(function () {
    var prototype = win().Phase6C2FencedIDB.Owner.prototype;
    originalSnapshot = prototype.snapshot;
    var paused;
    var beforeCount = doc().getElementById('owner-metrics').children.length;
    prototype.snapshot = function (callback) {
      originalSnapshot.call(this, function (error, snapshot) {
        paused = function () { callback(error, snapshot); };
      });
    };
    click('owner-quick');
    return wait(function () { return !!paused; }, 'quick snapshot barrier').then(function () {
      return call(other, 'snapshot');
    }).then(function (snapshot) {
      return call(other, 'verifyRestart', [snapshot]).then(function (proof) {
        return call(other, 'reserveCleanup', [snapshot, 'other-context', 'A', true, proof]);
      });
    }).then(function () {
      prototype.snapshot = originalSnapshot;
      paused();
      return wait(function () {
        return !doc().getElementById('owner-prepare').disabled &&
          doc().getElementById('owner-metrics').children.length > beforeCount &&
          doc().getElementById('owner-metrics').textContent.indexOf('pending') < 0;
      }, 'stale quick rejected');
    });
  }).then(function () {
    expectClosed('second context advanced revision between snapshot and page');
    assert(text().indexOf('READ_SNAPSHOT_INVALID') >= 0, 'stale token detected');
    stage = 'remote recovery confirmation';
    click('owner-recover');
    key(10009, 'Escape');
    assert(text() === 'Recovery nicht bestätigt.', 'remote Back cancels recovery confirmation');
    click('owner-recover');
    return action('owner-recover');
  }).then(function () {
    assert(text().indexOf('Reservierung freigegeben; 50000') === 0,
      'separate recovery releases reservation and fully verifies active');
    assert(audit.methods.indexOf('reserveCleanup') < 0, 'quick/full/recovery never request cleanup');
    other.close();
    stage = 'persistent metric capacity / no eviction';
    return metricRows();
  }).then(function (before) {
    var originalRows = JSON.stringify(before);
    var chain = Promise.resolve();
    var i;
    for (i = before.length; i < 63; i += 1) {
      (function (id) {
        chain = chain.then(function () {
          return new Promise(function (resolve, reject) {
            win().Phase6C2OwnerMetrics.begin({ id: 'capacity-' + id,
              variant: 'fenced', phase: 'pending', path: 'prepare', status: 'pending',
              openMs: null, firstListMs: null, usableMs: null,
              error: '', missing: 'interrupted' }, function (error) {
              if (error) reject(error); else resolve();
            });
          });
        });
      }(i));
    }
    return chain.then(function () {
      function reserve(api, id) {
        return new Promise(function (resolve) {
          api.begin({ id: id, variant: 'fenced', phase: 'pending', path: 'prepare',
            status: 'pending', openMs: null, firstListMs: null, usableMs: null,
            error: '', missing: 'interrupted' }, function (error) {
            resolve(error ? error.code : 'reserved');
          });
        });
      }
      return Promise.all([
        reserve(win().Phase6C2OwnerMetrics, 'capacity-race-a'),
        reserve(otherFrame.contentWindow.Phase6C2OwnerMetrics, 'capacity-race-b')
      ]);
    }).then(function (results) {
      assert(results.filter(function (value) { return value === 'reserved'; }).length === 1,
        'two-context metric race has exactly one final-slot winner');
      assert(results.indexOf('METRICS_CAPACITY') >= 0, 'loser fails capacity without eviction');
      audit.methods = [];
      click('owner-quick');
      return wait(function () { return text().indexOf('METRICS_CAPACITY') >= 0; }, 'full metrics refuse action');
    }).then(function () {
      assert(audit.methods.length === 0, 'full metrics prevents catalog action');
      return metricRows();
    }).then(function (after) {
      assert(after.length === 64, 'hard metric bound');
      assert(JSON.stringify(after.filter(function (row) { return row.id.indexOf('capacity-') !== 0; })) ===
        originalRows, 'all prior runs retained exactly, no eviction');
      stage = 'full capacity permits unrecorded verification';
      audit.methods = [];
      click('owner-verify');
      return wait(function () {
        return !doc().getElementById('owner-prepare').disabled &&
          text().indexOf('OHNE MESSWERT') >= 0 &&
          text().indexOf('aktive Fixtures vollständig geprüft') >= 0;
      }, 'unrecorded verification');
    }).then(function () {
      assert(audit.methods.join(',') === 'open,snapshot,verifyRestart',
        'verification still runs at capacity without cleanup');
      click('owner-metrics-refresh');
      return wait(function () {
        return !doc().getElementById('owner-metric-run').disabled;
      }, 'select completed measurement');
    }).then(function () {
      var selected = doc().getElementById('owner-metric-run');
      var target = before.filter(function (row) {
        return row.status !== 'pending' && typeof row.incarnation === 'number';
      })[0];
      assert(!!target, 'at least one completed identified run is selectable');
      selected.value = target.id;
      selected.onchange();
      doc().getElementById('owner-metric-remove').focus();
      click('owner-metric-remove');
      assert(doc().getElementById('owner-metric-confirm').textContent.indexOf(target.id) >= 0,
        'first confirmation displays exact target');
      key(10009, 'Escape');
      return metricRows().then(function (rows) {
        assert(rows.length === 64, 'Back preserves all runs');
        click('owner-metric-remove');
        click('owner-metric-remove');
        return wait(function () {
          return doc().getElementById('owner-capacity').textContent.indexOf('63/64') >= 0;
        }, 'confirmed measurement removal').then(function () {
          return metricRows();
        }).then(function (remaining) {
          assert(remaining.length === 63 && !remaining.some(function (row) { return row.id === target.id; }),
            'only selected completed run removed after commit');
          assert(remaining.filter(function (row) { return row.status === 'pending'; }).length > 0,
            'pending measurements remain protected');
          return abMetrics();
        });
      });
    });
  }).then(function (saved) {
    assert(saved === abBefore, 'A/B metrics still untouched after capacity and failures');
    output.textContent = 'PASS ' + checks + ' checks: actual UI prepare 50000; document reload; ' +
      'bounded 50-record read / zero catalog writes; persistent separate metrics / hard capacity; ' +
      'corrupt page and metadata; tail full verification; two-context stale snapshot; remote navigation / recovery. ' +
      'No process/TV restart claim.';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + stage + ': ' + error.message;
  });
}());
