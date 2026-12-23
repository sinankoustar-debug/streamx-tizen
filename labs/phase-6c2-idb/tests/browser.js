(function () {
  'use strict';
  var output = document.getElementById('result');
  var Storage = window.Phase6C2Storage;
  var Core = window.Phase6C2Core;
  var stage = 'starting';

  function action(engine, name, args) {
    return new Promise(function (resolve, reject) {
      args.push(function (error, result) {
        if (error) reject(error);
        else resolve(result);
      });
      engine[name].apply(engine, args);
    });
  }

  function inspect() {
    return new Promise(function (resolve, reject) {
      Storage.inspect(function (error, result) {
        if (error) reject(error);
        else resolve(result);
      });
    });
  }

  function cleanup(engineValue, target) {
    return new Promise(function (resolve, reject) {
      engineValue.cleanup(true, function (error, result) {
        if (error) reject(error);
        else resolve(result);
      }, target);
    });
  }

  function engine(bootId, onWriteBatch) {
    return Core.create(Storage, { bootId: bootId, onWriteBatch: onWriteBatch });
  }

  function assert(value, message) {
    if (!value) throw new Error(message);
  }

  function run() {
    stage = 'initialize 50k';
    var batches = [];
    var readSamples = null, readError = null, readStarted = false, candidateRejected = false;
    var before = engine('browser-quota-before', function (event) { batches.push(event); });
    return action(before, 'initialize', ['A', 'A', 50000]).then(function () {
      stage = 'native quota exchange';
      var originalPut = IDBObjectStore.prototype.put;
      var putCount = 0;
      IDBObjectStore.prototype.put = function () {
        if (this.name === 'catalogEntries') {
          putCount += 1;
          if (putCount === 1301) throw new DOMException('quota test', 'QuotaExceededError');
        }
        return originalPut.apply(this, arguments);
      };
      return action(before, 'exchange', ['A', 'A', 50000]).then(function () {
        IDBObjectStore.prototype.put = originalPut;
        throw new Error('native quota was not observed');
      }, function (quotaError) {
        IDBObjectStore.prototype.put = originalPut;
        assert(quotaError.code === 'NATIVE_QUOTA', 'native quota was not preserved: ' + quotaError.code);
        assert(putCount === 1301, 'quota injection did not occur after 1,300 committed puts');
        assert(batches.some(function (event) { return event.outcome === 'abort'; }),
          'aborted batch was not reported as an abort');
        return inspect();
      });
    }).then(function (inventory) {
      stage = 'check quota evidence';
      assert(inventory.pending, 'failed candidate was not held for recovery');
      assert(inventory.pendingCandidate.committedCount === 1300,
        'persisted candidate marker did not match committed 1,300-row prefix');
      assert(inventory.state.active.id === 'phase6c2-A-g0',
        'old active catalog changed after native quota');
      stage = 'restart candidate recovery';
      return action(engine('browser-quota-after-restart'), 'verifyRestart', []);
    }).then(function () {
      return inspect();
    }).then(function (inventory) {
      assert(!inventory.pending, 'restart did not resolve the candidate marker');
      assert(inventory.state.active.id === 'phase6c2-A-g0', 'recovery changed the active catalog');
      assert(inventory.state.recoveryCandidate.committedRows === 1300,
        'recovery did not preserve readback-confirmed candidate progress');
      stage = 'candidate cleanup';
      return cleanup(engine('browser-quota-after-restart'), {
        id: 'phase6c2-A-g1', db: Core.DATABASES.A.mono, cycle: 1
      });
    }).then(function () {
      stage = 'checkpoint and restart proof';
      return action(engine('browser-quota-after-restart'), 'checkpoint', []);
    }).then(function () {
      return action(engine('browser-after-checkpoint'), 'verifyRestart', []);
    }).then(function () {
      stage = 'retire and cleanup';
      return action(engine('browser-after-checkpoint'), 'retire', []);
    }).then(function () {
      return cleanup(engine('browser-after-checkpoint'));
    }).then(function () {
      stage = '50k initialize';
      return action(engine('browser-large'), 'initialize', ['A', 'A', 50000]);
    }).then(function () {
      stage = '50k exchange';
      return action(engine('browser-large', function (event) {
        if (readStarted || event.kind !== 'entries' || event.outcome !== 'complete') return;
        readStarted = true;
        Storage.measureSuite(Core.DATABASES.A.mono, 'phase6c2-A-g0', 50000,
          function (error, samples) { readError = error; readSamples = samples; },
          { timing: true, single: true, activeOnly: true });
        Storage.measureSuite(Core.DATABASES.A.mono, 'phase6c2-A-g1', 50000,
          function (error) { candidateRejected = !!error; },
          { timing: true, single: true, activeOnly: true });
      }), 'exchange', ['A', 'A', 50000]);
    }).then(function () {
      assert(readStarted && !readError && readSamples && readSamples.length === 6,
        'active catalog read suite did not complete during the exchange');
      assert(candidateRejected, 'candidate measurement was not rejected');
      readSamples.forEach(function (sample, index) {
        assert(typeof sample.requested === 'number' && typeof sample.finished === 'number' &&
          sample.requested <= sample.finished &&
          (index === 0 || typeof sample.first === 'number' &&
            sample.requested <= sample.first && sample.first <= sample.finished),
        'invalid active catalog read timestamps');
      });
      return inspect();
    }).then(function (inventory) {
      assert(!inventory.pending, 'large paired write left an unresolved marker');
      assert(inventory.state.rows === 50000, '50,000-row size was not retained');
      assert(inventory.catalogs.length === 2, 'expected both 50,000-row generations');
      assert(inventory.catalogs[0].entries + inventory.catalogs[1].entries === 100000,
        'expected 50,000 entries per catalog and 100,000 total');
      assert(inventory.catalogs[0].metadata === 240 && inventory.catalogs[1].metadata === 240,
        'expected 239 groups and one catalog metadata record per generation');
      assert(inventory.state.logicalBytes <= Core.LIMITS.maxLogicalBytes,
        'finite logical/index/metadata budget was exceeded');
      output.textContent = 'PASS native IndexedDB: 1,300 committed-prefix quota recovery; ' +
        'old active retained; 50,000 + 50,000 A catalogs and full index verification';
    }).catch(function (error) {
      output.textContent = 'FAIL ' + stage + ' ' +
        (error && error.code || error && error.message || 'UNKNOWN');
    });
  }

  run();
}());
