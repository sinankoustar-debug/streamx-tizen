(function () {
  'use strict';
  var output = document.getElementById('result');
  var Core = window.Phase6C2Core;
  var Storage = window.Phase6C2Storage;

  function run(phase) {
    var instance;
    var cancelled = false;
    instance = Core.create(Storage, {
      bootId: 'cancel-test-' + phase,
      onProgress: function (current) {
        if (current === phase && !cancelled) {
          cancelled = true;
          instance.cancel();
        }
      }
    });
    return new Promise(function (resolve, reject) {
      instance.exchange('A', 'A', 30, function (error) {
        if (!cancelled || !error || error.code !== 'LAB_CANCELLED') {
          reject(new Error('expected cancellation during ' + phase));
        } else resolve();
      });
    });
  }

  var first = Core.create(Storage, { bootId: 'cancel-test-base' });
  new Promise(function (resolve, reject) {
    first.initialize('A', 'A', 30, function (error) {
      if (error) reject(error); else resolve();
    });
  }).then(function () {
    return run('inventory');
  }).then(function () {
    return run('verify');
  }).then(function () {
    var batches = [];
    var fresh = Core.create(Storage, { bootId: 'cancel-test-fresh',
      onWriteBatch: function (event) { batches.push(event); } });
    return new Promise(function (resolve, reject) {
      fresh.exchange('A', 'A', 30, function (error) {
        if (error) { reject(error); return; }
        var kinds = {};
        batches.forEach(function (batch) {
          kinds[batch.kind] = true;
          if (batch.outcome !== 'complete' || batch.cancelled ||
              typeof batch.requested !== 'number' || typeof batch.first !== 'number' ||
              typeof batch.finished !== 'number' || batch.requested > batch.first ||
              batch.first > batch.finished) {
            reject(new Error('invalid native transaction events'));
          }
        });
        if (!kinds.entries || !kinds.metadata || !kinds['catalog-metadata'] ||
            !kinds['candidate-complete']) {
          reject(new Error('missing native batch event'));
        } else resolve();
      });
    });
  }).then(function () {
    output.textContent = 'PASS inventory and verify cancellation; fresh exchange native batch events';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + (error && (error.code || error.message) || 'UNKNOWN');
  });
}());
