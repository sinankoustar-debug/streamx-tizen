(function () {
  'use strict';
  var output = document.getElementById('result');
  var frame = document.getElementById('lab');
  var stage = new URLSearchParams(location.search).get('stage');
  var audit = { methods: [] };
  var checks = 0;
  var openedOwner;

  function assert(value, message) {
    checks += 1;
    if (!value) throw new Error(message);
  }
  function win() { return frame.contentWindow; }
  function doc() { return frame.contentDocument; }
  function status() { return doc().getElementById('owner-status').textContent; }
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
          if (Date.now() - started > 90000) throw new Error('timeout: ' + label + ' / ' + status());
          setTimeout(poll, 25);
        } catch (error) { reject(error); }
      }
      poll();
    });
  }
  function instrument() {
    var Owner = win().Phase6C2FencedIDB.Owner;
    audit = { methods: [] };
    ['open', 'create', 'snapshot', 'readFirstPage', 'verifyRestart',
      'saveRestartCheckpoint', 'reserveCleanup', 'cleanupBatch', 'finishCleanup',
      'reserveWrite', 'writeBatch', 'verifyCandidate', 'switchPointer'].forEach(function (name) {
      var method = Owner.prototype[name];
      Owner.prototype[name] = function () {
        audit.methods.push(name);
        return method.apply(this, arguments);
      };
    });
  }
  function loadApp() {
    return new Promise(function (resolve, reject) {
      frame.onload = function () {
        try { instrument(); resolve(); } catch (error) { reject(error); }
      };
      frame.onerror = function () { reject(new Error('labor app failed to load')); };
      frame.src = '../app/index.html';
    });
  }
  function action(id) {
    var before = doc().getElementById('owner-metrics').children.length;
    doc().getElementById(id).click();
    return wait(function () {
      return !doc().getElementById('owner-prepare').disabled &&
        doc().getElementById('owner-metrics').children.length > before &&
        doc().getElementById('owner-metrics').textContent.indexOf('pending') < 0;
    }, id).then(function () { return status(); });
  }
  function openHarnessOwner() {
    openedOwner = new (win().Phase6C2FencedIDB.Owner)();
    return call(openedOwner, 'open').then(function () { return openedOwner; });
  }
  function cleanupInactive(owner, token, proof) {
    var cleanupToken;
    function finishOrBatch() {
      return call(owner, 'finishCleanup', [cleanupToken]).catch(function (error) {
        if (error.code !== 'CLEANUP_INCOMPLETE') throw error;
        return call(owner, 'cleanupBatch', [cleanupToken, 50]).then(function (updated) {
          cleanupToken = updated;
          return finishOrBatch();
        });
      });
    }
    return call(owner, 'reserveCleanup',
      [token, 'host-process-restart-test', proof.inactive, true, proof])
      .then(function (reserved) {
        cleanupToken = reserved;
        return finishOrBatch();
      });
  }

  loadApp().then(function () {
    assert(!doc().getElementById('owner-cleanup'),
      'the separate owner UI has no cleanup action');
    if (stage === 'prepare') {
      return action('owner-prepare').then(function (message) {
        assert(message.indexOf('30 Fixtures') === 0, 'first UI publication completed');
        return openHarnessOwner();
      }).then(function (owner) {
        return call(owner, 'snapshot').then(function (token) {
          assert(token.active === 'B', 'first UI publication switched A to B');
          localStorage.setItem('phase6c2-active-generation',
            JSON.stringify({ id: token.activeGenerationId, exchange: token.activeExchangeId }));
          return action('owner-checkpoint');
        });
      }).then(function (message) {
        assert(message.indexOf('dauerhaft gespeichert') >= 0,
          'explicit UI action persisted a checkpoint');
        return new Promise(function (resolve) {
          frame.onload = function () { instrument(); resolve(); };
          win().location.reload();
        });
      }).then(function () {
        assert(audit.methods.length === 0, 'document reload does not automatically open the catalog');
        return action('owner-verify');
      }).then(function () {
        assert(audit.methods.indexOf('verifyRestart') >= 0,
          'same-process reopen verifies content but is not process evidence');
        assert(audit.methods.indexOf('reserveCleanup') < 0,
          'same-process reopen cannot trigger cleanup through the UI');
      });
    }

    assert(stage === 'verify', 'unknown restart-test stage');
    var lifecycle = new URLSearchParams(location.search);
    assert(lifecycle.get('previousPid') && lifecycle.get('processPid') &&
      lifecycle.get('previousPid') !== lifecycle.get('processPid'),
      'host runner must supply distinct, sequential browser process IDs');
    return action('owner-verify').then(function (message) {
      assert(message.indexOf('persistenter Prüfpunkt stimmt') >= 0,
        'persisted checkpoint and active full audit survive actual process restart');
      assert(audit.methods.indexOf('reserveCleanup') < 0,
        'the remote UI remains unable to clean after a real process restart');
      return openHarnessOwner();
    }).then(function (owner) {
      var token;
      var proof;
      var activeBefore;
      return call(owner, 'snapshot').then(function (snapshot) {
        token = snapshot;
        return call(owner, 'verifyRestart', [snapshot]);
      }).then(function (verified) {
        proof = verified;
        assert(proof.inactive === 'A' && proof.active === 'B',
          'restart proof names exactly the inactive synthetic generation');
        return call(owner, 'readFirstPage', [token, 5]);
      }).then(function (page) {
        activeBefore = JSON.stringify(page.records);
        return cleanupInactive(owner, token, proof);
      }).then(function () {
        return call(owner, 'snapshot');
      }).then(function (afterCleanup) {
        assert(afterCleanup.active === 'B', 'cleanup did not change the active pointer');
        return call(owner, 'readFirstPage', [afterCleanup, 5]);
      }).then(function (page) {
        assert(JSON.stringify(page.records) === activeBefore,
          'active catalog content is byte-for-byte unchanged after inactive cleanup');
        return action('owner-prepare');
      }).then(function (message) {
        assert(message.indexOf('30 Fixtures') === 0,
          'second UI publication reuses the cleaned slot as a new generation');
        return call(owner, 'snapshot');
      }).then(function (afterPublish) {
        var old = JSON.parse(localStorage.getItem('phase6c2-active-generation'));
        assert(afterPublish.active === 'A', 'UI completed the A to B to A role sequence');
        assert(afterPublish.activeGenerationId !== old.id &&
          afterPublish.activeExchangeId !== old.exchange,
          'reused slot and exchange receive fresh, non-reused identities');
        return new Promise(function (resolve) {
          frame.onload = function () { instrument(); resolve(); };
          win().location.reload();
        });
      }).then(function () {
        assert(audit.methods.length === 0, 'post-publication reload performs no startup scan');
        return action('owner-quick');
      }).then(function (message) {
        assert(message.indexOf('Begrenzte Fixture-Seite') === 0,
          'quick read after A to B to A shows the active catalog');
        assert(doc().getElementById('owner-list').children.length === 30,
          'bounded first page displays the 30-record synthetic catalog');
      });
    });
  }).then(function () {
    output.textContent = 'PASS ' + stage + ' · ' + checks + ' assertions';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + stage + ' · ' + (error.stack || error.message);
  });
}());
