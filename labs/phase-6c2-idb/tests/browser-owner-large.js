(function () {
  'use strict';
  var output = document.getElementById('result');
  var frame = document.getElementById('lab');
  var database = 'StreamX-Phase6C2-Fenced-IDB-Lab-v1';
  var phase = 'load';
  var before;
  var metricsBefore;
  var batchCount = 0;
  var candidateCount = 0;
  var times = [];

  function assert(value, message) { if (!value) throw new Error(message); }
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
          if (Date.now() - started > 930000) throw new Error(label + ': ' + status());
          setTimeout(poll, 25);
        } catch (error) { reject(error); }
      }
      poll();
    });
  }
  function load() {
    return new Promise(function (resolve) {
      frame.onload = function () {
        var proto = win().Phase6C2FencedIDB.Owner.prototype;
        var cleanup = proto.cleanupBatch;
        var verify = proto.verifyCandidate;
        proto.cleanupBatch = function () { batchCount += 1; return cleanup.apply(this, arguments); };
        proto.verifyCandidate = function () {
          candidateCount += 1;
          return verify.apply(this, arguments);
        };
        resolve();
      };
      if (frame.src) win().location.reload();
      else frame.src = '../app/index.html';
    });
  }
  function action(id, label) {
    var count = doc().getElementById('owner-metrics').children.length;
    var started = performance.now();
    click(id);
    return wait(function () {
      var list = doc().getElementById('owner-metrics');
      return !doc().getElementById('owner-prepare').disabled &&
        list.children.length > count && list.firstChild &&
        list.firstChild.textContent.indexOf(' · pending · ') < 0;
    }, label).then(function () {
      var elapsed = Math.round(performance.now() - started);
      times.push(label + '=' + elapsed + 'ms');
      assert(elapsed < 900000 && status().indexOf('ACTION_TIMEOUT') < 0,
        label + ' exceeded action deadline or timed out: ' + status());
    });
  }
  function cleanup(label) {
    var start = performance.now();
    var count = doc().getElementById('owner-metrics').children.length;
    var batches = batchCount;
    click('owner-lab-cleanup');
    return wait(function () { return status().indexOf('WARNUNG: Rückfallkatalog') === 0; },
      label + ' full scan and confirmation').then(function () {
      assert(status().indexOf('unbestätigt') >= 0, 'restart warning missing');
      assert(batchCount === batches, 'deletion before separate confirmation');
      click('owner-lab-cleanup');
      return wait(function () {
        return !doc().getElementById('owner-prepare').disabled &&
          doc().getElementById('owner-metrics').children.length > count;
      }, label + ' confirmed');
    }).then(function () {
      var elapsed = Math.round(performance.now() - start);
      var actual = batchCount - batches;
      times.push(label + '=' + elapsed + 'ms/' + actual + 'batches');
      assert(elapsed < 900000, label + ' exceeded action deadline');
      assert(status().indexOf('Laborbereinigung abgeschlossen') === 0, status());
      return actual;
    });
  }
  function readAll(name) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(database);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([name], 'readonly');
        var rows = [];
        tx.objectStore(name).openCursor().onsuccess = function (event) {
          var cursor = event.target.result;
          if (cursor) { rows.push(cursor.value); cursor.continue(); }
        };
        tx.oncomplete = function () { db.close(); resolve(JSON.stringify(rows)); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  function prepare(label) {
    doc().getElementById('owner-rows').value = '50000';
    return action('owner-prepare', label).then(function () {
      assert(status().indexOf('50000 Fixtures') === 0, label + ': ' + status());
    });
  }
  load().then(function () {
    phase = 'first preparation';
    return prepare('prepare-B');
  }).then(function () {
    return readAll('generationB');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 50001, 'first B is not 50000 records plus metadata');
    return readAll('generationA');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 2, 'initial A must be one fixture plus metadata');
    return action('owner-checkpoint', 'checkpoint-1');
  }).then(function () {
    return cleanup('cleanup-initial-A');
  }).then(function (batches) {
    assert(batches === 1, 'initial cleanup must have one batch');
    return prepare('prepare-A');
  }).then(function () {
    return readAll('generationA');
  }).then(function (rows) {
    before = rows;
    assert(JSON.parse(rows).length === 50001, 'active A is not 50000 records plus metadata');
    return readAll('generationB');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 50001, 'inactive B is not 50000 records plus metadata');
    return action('owner-checkpoint', 'checkpoint-2');
  }).then(function () {
    phase = 'large cleanup';
    return cleanup('cleanup-50000-B');
  }).then(function (batches) {
    assert(batches === 1000, 'expected exactly 1000 deletion batches, got ' + batches);
    return readAll('generationA');
  }).then(function (rows) {
    assert(rows === before, 'active A content changed during cleanup');
    return readAll('generationB');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 0, 'inactive B was not fully cleared');
    phase = 'follow-up preparation';
    return prepare('prepare-B-again');
  }).then(function () {
    return readAll('generationB');
  }).then(function (rows) {
    assert(JSON.parse(rows).length === 50001, 'new B is not 50000 records plus metadata');
    assert(candidateCount === 3, 'every candidate must be verified');
    metricsBefore = doc().getElementById('owner-metrics').textContent;
    return load();
  }).then(function () {
    click('owner-metrics-refresh');
    return wait(function () {
      return doc().getElementById('owner-metrics').textContent === metricsBefore;
    }, 'measurement reload');
  }).then(function () {
    assert(doc().getElementById('owner-metrics').textContent.indexOf('lab-cleanup-no-restart') >= 0,
      'cleanup metrics not retained');
    output.textContent = 'PASS initial-A=1 active-A=50000 target-B=50000 new-B=50000; ' +
      times.join('; ') + '; metrics reload; no process restart';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + phase + ': ' + (error.stack || error.message) +
      '; ' + times.join('; ');
  });
}());
