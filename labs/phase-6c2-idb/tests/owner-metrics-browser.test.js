'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const source = fs.readFileSync(path.join(__dirname, '../app/owner-metrics.js'), 'utf8');

function browserChecks() {
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  function run(id, phase) {
    return { id: id, variant: 'fenced', phase: phase || 'test', path: 'quick-read',
      status: 'pending', openMs: null, firstListMs: null, usableMs: null,
      error: '', missing: 'pending' };
  }
  function call(api, name, args) {
    return new Promise(function (resolve) {
      api[name].apply(api, args.concat(function (error, value) {
        resolve({ error: error && error.code, value: value });
      }));
    });
  }
  function begin(api, row) {
    return call(api, 'begin', [row]).then(function (result) {
      if (!result.error) {
        check(result.value.id === row.id, 'reservation returns id');
        if (!result.value.legacy) {
          row.incarnation = result.value.incarnation;
          row.instance = result.value.instance;
        }
      }
      return result;
    });
  }
  function finish(api, row) { return call(api, 'finish', [row]); }
  function remove(api, row) { return call(api, 'remove', [row.id, row]); }
  function read(api) { return call(api, 'read', []); }
  function completed(row) {
    return Object.assign({}, row, { status: 'complete', openMs: 1, missing: '' });
  }
  function otherDatabase(write) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open('owner-metrics-other-test', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('data'); };
      request.onerror = function () { reject(new Error('other database open')); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['data'], write ? 'readwrite' : 'readonly');
        var store = tx.objectStore('data');
        var operation = write ? store.put('preserved', 'sentinel') : store.get('sentinel');
        tx.oncomplete = function () { db.close(); resolve(operation.result); };
        tx.onabort = function () { db.close(); reject(new Error('other database transaction')); };
      };
    });
  }
  function legacyDatabase() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open('StreamX-Phase6C2-Owner-Metrics-v1', 1);
      request.onupgradeneeded = function () {
        var store = request.result.createObjectStore('runs', { keyPath: 'id' });
        store.add(completed(run('legacy')));
        store.add(run('legacy-pending'));
        for (var i = 0; i < 61; i += 1) store.add(completed(run('legacy-' + i)));
      };
      request.onerror = function () { reject(new Error('legacy database open')); };
      request.onsuccess = function () { request.result.close(); resolve(); };
    });
  }
  function deleteTestDatabase() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.deleteDatabase('StreamX-Phase6C2-Owner-Metrics-v1');
      request.onsuccess = function () { resolve(); };
      request.onerror = function () { reject(new Error('isolated test database deletion')); };
      request.onblocked = function () { reject(new Error('isolated test database blocked')); };
    });
  }
  function changeTestMarker(value) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open('StreamX-Phase6C2-Owner-Metrics-v1', 1);
      request.onerror = function () { reject(new Error('test marker open')); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['runs'], 'readwrite');
        var store = tx.objectStore('runs');
        if (value === null) store.delete('!sequence');
        else {
          var marker = store.get('!sequence');
          marker.onsuccess = function () {
            store.put({ id: '!sequence', value: value, instance: marker.result.instance });
          };
        }
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(new Error('test marker mutation')); };
      };
    });
  }
  function oldContextWrite(row) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open('StreamX-Phase6C2-Owner-Metrics-v1', 1);
      request.onerror = function () { reject(new Error('old context open')); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['runs'], 'readwrite');
        tx.objectStore('runs').add(row);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(new Error('old context write')); };
      };
    });
  }

  var a = window.Phase6C2OwnerMetrics;
  var frame = document.createElement('iframe');
  document.body.appendChild(frame);
  frame.contentWindow.eval(window.metricSource);
  var b = frame.contentWindow.Phase6C2OwnerMetrics;
  var aRandom = window.crypto.getRandomValues;
  var bRandom = frame.contentWindow.crypto.getRandomValues;
  var pending = run('pending');
  var done = run('done');
  var stale, preserved, deletedSnapshot, interrupted, competingCompleted, priorInstance;
  return otherDatabase(true).then(function () {
    return legacyDatabase();
  }).then(function () {
    return read(a);
  }).then(function (result) {
    var legacy = result.value.filter(function (row) { return row.id === 'legacy'; })[0];
    check(legacy && legacy.incarnation === undefined, 'legacy record remains readable');
    return remove(a, legacy);
  }).then(function (result) {
    check(result.error === 'METRICS_IDENTITY_MISSING', 'legacy completion cannot be deleted');
    return remove(b, run('legacy-pending'));
  }).then(function (result) {
    check(result.error === 'METRICS_RUN_PENDING', 'legacy pending remains protected');
    return begin(a, run('legacy-unavailable'));
  }).then(function (result) {
    check(!result.error && result.value.legacy, 'legacy reservation works without marker');
    return finish(b, completed(run('legacy-unavailable')));
  }).then(function (result) {
    check(!result.error, 'legacy run finishes without a token');
    return read(b);
  }).then(function (result) {
    check(!result.error && result.value.length === 64, '64 legacy rows preserved without migration');
    return begin(a, run('legacy-overflow'));
  }).then(function (result) {
    check(result.error === 'METRICS_CAPACITY', 'legacy capacity remains bounded');
    return deleteTestDatabase();
  }).then(function () {
    window.crypto.getRandomValues = function (bytes) {
      for (var i = 0; i < bytes.length; i += 1) bytes[i] = 1;
      return bytes;
    };
    frame.contentWindow.crypto.getRandomValues = function (bytes) {
      for (var i = 0; i < bytes.length; i += 1) bytes[i] = 2;
      return bytes;
    };
    var before = run('recreated');
    return begin(a, before).then(function (result) {
      check(!result.error, 'reserve before database recreation');
      return finish(a, completed(before));
    }).then(function (result) {
      check(!result.error, 'finish before database recreation');
      priorInstance = completed(before);
      return deleteTestDatabase();
    });
  }).then(function () {
    var after = run('recreated');
    return begin(b, after).then(function (result) {
      check(!result.error && after.incarnation === priorInstance.incarnation &&
        after.instance !== priorInstance.instance, 'recreated database has a new instance');
      return finish(a, priorInstance);
    }).then(function (result) {
      check(result.error === 'METRICS_RUN_INVALID', 'old finish cannot affect recreated run');
      return finish(b, completed(after));
    }).then(function (result) {
      check(!result.error, 'finish recreated run');
      return remove(a, priorInstance);
    }).then(function (result) {
      check(result.error === 'METRICS_RUN_INVALID', 'stale confirmation rejects database recreation');
      return read(b);
    }).then(function (result) {
      check(result.value.length === 1 && result.value[0].instance === after.instance,
        'recreated run remains intact');
      return deleteTestDatabase();
    });
  }).then(function () {
    window.crypto.getRandomValues = aRandom;
    frame.contentWindow.crypto.getRandomValues = bRandom;
    return begin(a, pending);
  }).then(function (result) {
    check(!result.error, 'reserve pending');
    return begin(a, done);
  }).then(function (result) {
    check(!result.error, 'reserve done');
    return remove(b, pending);
  }).then(function (result) {
    check(result.error === 'METRICS_RUN_PENDING', 'other context cannot delete pending');
    stale = Object.assign({}, pending);
    pending.phase = 'changed';
    pending.status = 'complete';
    return finish(b, pending);
  }).then(function (result) {
    check(!result.error, 'finish accepts normal phase transition');
    return begin(a, run('interrupted'));
  }).then(function (result) {
    check(!result.error, 'reserve interrupted');
    var competing = run('competing');
    return begin(a, competing).then(function (value) {
      check(!value.error, 'reserve competing');
      return Promise.all([remove(b, competing), finish(a, completed(competing))]);
    }).then(function (results) {
      check(results[0].error === 'METRICS_RUN_PENDING' ||
        results[0].error === 'METRICS_RUN_INVALID', 'in-flight completion is protected');
      check(!results[1].error, 'in-flight completion succeeds');
    });
  }).then(function () {
    return finish(a, completed(done));
  }).then(function (result) {
    check(!result.error, 'finish done');
    var untouched = run('untouched');
    return begin(b, untouched).then(function (value) {
      check(!value.error, 'reserve unrelated run');
      return finish(b, completed(untouched));
    });
  }).then(function (result) {
    check(!result.error, 'complete unrelated run');
    return remove(b, done);
  }).then(function (result) {
    check(result.error === 'METRICS_RUN_INVALID', 'stale pending snapshot rejected');
    return read(a);
  }).then(function (result) {
    var found = result.value.filter(function (row) { return row.id === 'done'; })[0];
    deletedSnapshot = Object.assign({}, found);
    preserved = result.value.filter(function (row) { return row.id === 'untouched'; })[0];
    check(found && found.status === 'complete', 'completed record retained');
    var mismatch = Object.assign({}, found, { usableMs: 23 });
    return remove(b, mismatch).then(function (bad) {
      check(bad.error === 'METRICS_RUN_INVALID', 'all fields compared');
      var first = remove(a, found);
      var second = remove(b, found);
      found.missing = 'changed-after-call';
      return Promise.all([first, second]);
    });
  }).then(function (results) {
    check(results.filter(function (item) { return !item.error && item.value === true; }).length === 1,
      'one cross-context delete winner');
    check(results.filter(function (item) { return item.error === 'METRICS_RUN_INVALID'; }).length === 1,
      'stale concurrent delete rejected');
    var replacement = run('done');
    return begin(b, replacement).then(function (result) {
      check(!result.error && replacement.incarnation !== deletedSnapshot.incarnation,
        'reused id gets a different persistent incarnation');
      return finish(a, completed(done));
    }).then(function (result) {
      check(result.error === 'METRICS_RUN_INVALID', 'stale finish cannot complete replacement');
      return finish(b, completed(replacement));
    }).then(function (result) {
      check(!result.error, 'finish replacement');
      return read(a);
    }).then(function (result) {
      var newer = result.value.filter(function (row) { return row.id === 'done'; })[0];
      check(newer.incarnation !== deletedSnapshot.incarnation &&
        JSON.stringify(Object.assign({}, newer, { incarnation: deletedSnapshot.incarnation })) ===
        JSON.stringify(deletedSnapshot), 'identical replacement differs only by incarnation');
      return remove(a, deletedSnapshot).then(function (staleResult) {
        check(staleResult.error === 'METRICS_RUN_INVALID', 'stale confirmation rejects identical ABA');
        return remove(b, newer);
      });
    });
  }).then(function (result) {
    check(!result.error && result.value === true, 'remove current replacement');
    return remove(a, deletedSnapshot);
  }).then(function (result) {
    check(result.error === 'METRICS_RUN_INVALID', 'missing record rejected');
    var old = run('old-writer');
    var confirmed;
    return begin(a, old).then(function (reserved) {
      check(!reserved.error, 'reserve before old-context write');
      return finish(a, completed(old));
    }).then(function (finished) {
      check(!finished.error, 'complete before old-context write');
      confirmed = completed(old);
      return remove(a, confirmed);
    }).then(function (removed) {
      check(!removed.error, 'remove before old-context write');
      var replacement = completed(old);
      delete replacement.incarnation;
      delete replacement.instance;
      return oldContextWrite(replacement);
    }).then(function () {
      return remove(b, confirmed);
    }).then(function (staleResult) {
      check(staleResult.error === 'METRICS_IDENTITY_MISSING',
        'old-context replacement cannot be deleted with stale confirmation');
    });
  }).then(function () {
    return remove(b, run('interrupted'));
  }).then(function (result) {
    check(result.error === 'METRICS_RUN_PENDING', 'interrupted pending remains protected');
    var chain = Promise.resolve();
    for (var i = 0; i < 58; i += 1) {
      (function (number) {
        chain = chain.then(function () { return begin(a, run('fill-' + number)); })
          .then(function (value) { check(!value.error, 'fill capacity'); });
      }(i));
    }
    return chain;
  }).then(function () {
    return Promise.all([begin(a, run('race-a')), begin(b, run('race-b'))]);
  }).then(function (results) {
    check(results.filter(function (item) { return !item.error; }).length === 1,
      'one cross-context last-slot winner');
    check(results.filter(function (item) { return item.error === 'METRICS_CAPACITY'; }).length === 1,
      'one capacity refusal');
    return read(b);
  }).then(function (result) {
    check(!result.error && result.value.length === 64, 'no eviction at capacity');
    check(result.value.some(function (row) { return row.id === 'interrupted'; }),
      'pending and unrelated records retained');
    var untouched = result.value.filter(function (row) { return row.id === 'untouched'; })[0];
    check(JSON.stringify(untouched) === JSON.stringify(preserved), 'unrelated record unchanged');
    check(result.value.some(function (row) {
      return row.id === 'competing' && row.status === 'complete';
    }), 'in-flight run preserved');
    check(result.value.some(function (row) {
      return row.id === 'old-writer' && row.incarnation === undefined;
    }), 'old-context replacement preserved');
    interrupted = result.value.filter(function (row) { return row.id === 'interrupted'; })[0];
    competingCompleted = result.value.filter(function (row) { return row.id === 'competing'; })[0];
    return otherDatabase(false);
  }).then(function (value) {
    check(value === 'preserved', 'other database unchanged');
    return remove(a, preserved);
  }).then(function (result) {
    check(!result.error, 'free one slot without evicting other runs');
    return changeTestMarker(9007199254740991);
  }).then(function () {
    return begin(b, run('exhausted'));
  }).then(function (result) {
    check(result.error === 'METRICS_IDENTITY_EXHAUSTED', 'sequence never wraps');
    return changeTestMarker(null);
  }).then(function () {
    return begin(a, run('missing-marker'));
  }).then(function (result) {
    check(!result.error && result.value.legacy, 'missing marker permits only legacy reservation');
    return remove(a, competingCompleted);
  }).then(function (result) {
    check(result.error === 'METRICS_IDENTITY_INVALID', 'missing marker blocks deletion');
    return finish(b, completed(interrupted));
  }).then(function (result) {
    check(result.error === 'METRICS_IDENTITY_INVALID', 'missing marker blocks completion');
    return read(a);
  }).then(function (result) {
    check(!result.error && result.value.some(function (row) {
      return row.id === 'interrupted' && row.status === 'pending';
    }) && result.value.some(function (row) { return row.id === 'competing'; }),
    'missing marker leaves runs unchanged');
  });
}

test('native IndexedDB owner metrics deletion and cross-context reservations', { timeout: 60000 }, async t => {
  const chrome = process.env.CHROMIUM || '/usr/bin/chromium';
  if (!fs.existsSync(chrome)) {
    t.skip('Chromium is not installed');
    return;
  }
  const profile = path.join(__dirname, '.owner-metrics-browser-' + process.pid);
  assert.equal(fs.existsSync(profile), false);
  fs.mkdirSync(profile);
  const html = '<!doctype html><body>RUNNING<script>window.metricSource = ' +
    JSON.stringify(source).replace(/<\/script/gi, '<\\/script') + ';</script><script>' +
    source + '\n(' + browserChecks.toString() + ')().then(function () {' +
    "fetch('/result?value=PASS');}, function (error) {" +
    "fetch('/result?value=' + encodeURIComponent('FAIL: ' + error.message));});</script></body>";
  let resolveResult;
  const completed = new Promise(resolve => { resolveResult = resolve; });
  const server = http.createServer((request, response) => {
    if (request.url.indexOf('/result?') === 0) {
      resolveResult(new URL(request.url, 'http://localhost').searchParams.get('value'));
      response.writeHead(204).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(html);
  });
  let child;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    child = spawn(chrome, ['--headless', '--no-sandbox', '--disable-gpu',
      '--disable-background-networking', '--no-first-run', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, url],
    { cwd: profile, env: { ...process.env, TMPDIR: '.' }, stdio: 'ignore' });
    const exited = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', code => reject(new Error('Chromium exited early: ' + code)));
    });
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser checks timed out')), 45000);
    });
    try {
      assert.equal(await Promise.race([completed, exited, timeout]), 'PASS');
    } finally {
      clearTimeout(timer);
    }
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const closed = new Promise(resolve => child.once('close', resolve));
      child.kill('SIGTERM');
      await closed;
    }
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
