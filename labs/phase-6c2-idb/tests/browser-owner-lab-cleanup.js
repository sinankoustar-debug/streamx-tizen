(function () {
  'use strict';
  var output = document.getElementById('result');
  var frame = document.getElementById('lab');
  var database = 'StreamX-Phase6C2-Fenced-IDB-Lab-v1';
  var checks = 0;
  var phase = 'start';
  var before;
  var second;

  function assert(value, message) {
    checks += 1;
    if (!value) throw new Error(message);
  }
  function doc() { return frame.contentDocument; }
  function win() { return frame.contentWindow; }
  function status() { return doc().getElementById('owner-status').textContent; }
  function click(id) { doc().getElementById(id).click(); }
  function wait(predicate, label) {
    var started = Date.now();
    return new Promise(function (resolve, reject) {
      function poll() {
        try {
          if (predicate()) { resolve(); return; }
          if (Date.now() - started > 90000) throw new Error(label + ': ' + status());
          setTimeout(poll, 15);
        } catch (error) { reject(error); }
      }
      poll();
    });
  }
  function load() {
    return new Promise(function (resolve) {
      frame.onload = resolve;
      if (frame.src) win().location.reload();
      else frame.src = '../app/index.html';
    });
  }
  function action(id) {
    var beforeRows = doc().getElementById('owner-metrics').children.length;
    click(id);
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled &&
        doc().getElementById('owner-metrics').children.length > beforeRows &&
        doc().getElementById('owner-metrics').firstChild &&
        doc().getElementById('owner-metrics').firstChild.textContent.indexOf(' · pending · ') < 0;
    }, id);
  }
  function beginCleanup() {
    click('owner-lab-cleanup');
    return wait(function () {
      return status().indexOf('WARNUNG: Rückfallkatalog') === 0;
    }, 'cleanup confirmation');
  }
  function readAll(storeName) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(database);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([storeName], 'readonly');
        var cursor = tx.objectStore(storeName).openCursor();
        var rows = [];
        cursor.onsuccess = function () {
          if (!cursor.result) return;
          rows.push(cursor.result.value);
          cursor.result.continue();
        };
        tx.oncomplete = function () { db.close(); resolve(JSON.stringify(rows)); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function mutate(storeName, fn) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(database);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([storeName], 'readwrite');
        fn(tx.objectStore(storeName));
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function call(owner, method, args) {
    return new Promise(function (resolve, reject) {
      owner[method].apply(owner, args.concat(function (error, value) {
        if (error) reject(error); else resolve(value);
      }));
    });
  }
  function cancelBack() {
    doc().dispatchEvent(new (win().KeyboardEvent)('keydown',
      { keyCode: 10009, key: 'Escape', bubbles: true }));
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled;
    }, 'cancel confirmation');
  }

  load().then(function () {
    return action('owner-prepare');
  }).then(function () {
    assert(status().indexOf('30 Fixtures') === 0, 'A to B UI publication');
    return action('owner-checkpoint');
  }).then(function () {
    return readAll('generationB');
  }).then(function (rows) {
    before = rows;
    return beginCleanup();
  }).then(function () {
    assert(status().indexOf('Rückfallkatalog A') >= 0 &&
      status().indexOf('Wechsel') >= 0 && status().indexOf('unbestätigt') >= 0,
    'confirmation shows exact target, exchange and restart warning');
    return cancelBack();
  }).then(function () {
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 2, 'Back did not delete the inactive generation');
    return beginCleanup();
  }).then(function () {
    doc().getElementById('status-button').focus();
    return wait(function () { return !doc().getElementById('owner-prepare').disabled; },
      'blur cancellation');
  }).then(function () {
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 2, 'focus loss did not delete');
    return beginCleanup();
  }).then(function () {
    return load();
  }).then(function () {
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 2, 'reload discarded pending confirmation');
    phase = 'corrupt active';
    return mutate('generationB', function (store) { store.put({ key: 30, value: 'corrupt' }); });
  }).then(function () {
    return action('owner-lab-cleanup');
  }).then(function () {
    assert(status().indexOf('RESTART_CONTENT_INVALID') >= 0,
      'corrupt active data cannot reach confirmation');
    return mutate('generationB', function (store) { store.put({ key: 30, value: 'fixture-30' }); });
  }).then(function () {
    phase = 'parallel checkpoint replacement';
    return beginCleanup();
  }).then(function () {
    second = new (win().Phase6C2FencedIDB.Owner)();
    return call(second, 'open', []);
  }).then(function () {
    return call(second, 'snapshot', []);
  }).then(function (snapshot) {
    return call(second, 'saveRestartCheckpoint', [snapshot]);
  }).then(function () {
    var beforeRows = doc().getElementById('owner-metrics').children.length;
    click('owner-lab-cleanup');
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled &&
        doc().getElementById('owner-metrics').children.length > beforeRows;
    }, 'stale confirmation');
  }).then(function () {
    assert(status().indexOf('CLEANUP_AUTHORIZATION_REQUIRED') >= 0,
      'replacement checkpoint invalidates old confirmation');
    second.close();
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 2, 'stale confirmation did not delete');
    return beginCleanup();
  }).then(function () {
    return readAll('generationA');
  }).then(function (rows) {
    var metadata = JSON.parse(rows)[0];
    return mutate('generationA', function (store) { store.delete(0); }).then(function () {
      var beforeRows = doc().getElementById('owner-metrics').children.length;
      click('owner-lab-cleanup');
      return wait(function () {
        return !doc().getElementById('owner-prepare').disabled &&
          doc().getElementById('owner-metrics').children.length > beforeRows;
      }, 'missing metadata confirmation');
    }).then(function () {
      assert(status().indexOf('CLEANUP_AUTHORIZATION_REQUIRED') >= 0 &&
        status().indexOf('Laborbereinigung abgeschlossen') < 0,
      'missing target metadata cannot display cleanup success');
      return readAll('generationA');
    }).then(function (target) {
      assert(JSON.parse(target).length === 1, 'missing metadata did not delete fixture');
      return mutate('generationA', function (store) { store.put(metadata); });
    });
  }).then(function () {
    phase = 'confirmed UI cleanup and A-B-A';
    return beginCleanup();
  }).then(function () {
    var beforeRows = doc().getElementById('owner-metrics').children.length;
    click('owner-lab-cleanup');
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled &&
        doc().getElementById('owner-metrics').children.length > beforeRows;
    }, 'confirmed cleanup');
  }).then(function () {
    assert(status().indexOf('Laborbereinigung abgeschlossen') === 0 &&
      status().indexOf('Kein Neustartnachweis') >= 0, 'cleanup status never claims restart proof');
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 0, 'only confirmed inactive target is empty');
    return readAll('generationB');
  }).then(function (rows) {
    assert(rows === before, 'all active records and metadata remain unchanged');
    return action('owner-prepare');
  }).then(function () {
    assert(status().indexOf('30 Fixtures') === 0, 'second UI publication succeeds');
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 31, 'new active A contains complete synthetic catalog');
    return readAll('generationB');
  }).then(function (rows) {
    assert(rows === before, 'B remains intact after A publication');
    output.textContent = 'PASS UI-only A→B→A, no restart; ' + checks + ' assertions';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + phase + ': ' + (error.stack || error.message);
  });
}());
