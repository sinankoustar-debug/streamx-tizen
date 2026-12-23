(function () {
  'use strict';
  var output = document.getElementById('result');
  var frames = [];
  var frameB;
  var ownerA;
  var ownerB;
  var otherOwner;
  var writeOwner;
  var staleWriter;
  var staleDelete;
  var staleProof;
  var current;
  var Fenced = window.Phase6C2FencedIDB;

  function assert(value, message) {
    if (!value) throw new Error(message);
  }

  function call(owner, method, args) {
    return new Promise(function (resolve, reject) {
      args = args || [];
      args.push(function (error, result) {
        if (error) reject(error);
        else resolve(result);
      });
      owner[method].apply(owner, args);
    });
  }

  function expectFailure(promise, code) {
    return promise.then(function () {
      throw new Error('expected ' + code);
    }, function (error) {
      assert(error.code === code, 'expected ' + code + ', got ' + error.code);
    });
  }

  function frame(id) {
    return new Promise(function (resolve, reject) {
      var element = document.createElement('iframe');
      element.src = 'browser-owner-context.html?owner=' + id;
      element.onload = function () {
        var Owner = element.contentWindow.Phase6C2FencedIDB &&
          element.contentWindow.Phase6C2FencedIDB.Owner;
        if (!Owner) {
          reject(new Error('component did not load in iframe'));
          return;
        }
        if (id.indexOf('B') === 0) frameB = element;
        frames.push(element);
        resolve(new Owner());
      };
      element.onerror = function () { reject(new Error('iframe load failed')); };
      document.body.appendChild(element);
    });
  }

  function state(owner) {
    return call(owner, 'snapshot');
  }

  function changedToken(token, field, value) {
    var changed = JSON.parse(JSON.stringify(token));
    changed[field] = value;
    return changed;
  }

  function restart(owner, token) {
    var oldFrame;
    if (owner !== ownerB) return Promise.reject(new Error('restart proof requires the other context'));
    oldFrame = frameB;
    return call(ownerB, 'saveRestartCheckpoint', [token]).then(function () {
      ownerB.close();
      if (oldFrame && oldFrame.parentNode) oldFrame.parentNode.removeChild(oldFrame);
      frameB = null;
      return frame('B-reopened').then(function (reopened) {
        ownerB = reopened;
        return call(ownerB, 'open');
      }).then(function () {
        return call(ownerB, 'verifyRestart', [token]);
      });
    });
  }

  function beginCleanup(owner, token, target, proof, confirmed) {
    return call(owner, 'reserveCleanup',
      [token, 'cleanup-owner', target, confirmed, proof]);
  }

  function clearTarget(owner, token) {
    var currentToken = token;
    function next() {
      return call(owner, 'cleanupBatch', [currentToken, 1]).then(function (updated) {
        currentToken = updated;
        return call(owner, 'finishCleanup', [currentToken]).catch(function (error) {
          if (error.code !== 'CLEANUP_INCOMPLETE') throw error;
          return next();
        });
      });
    }
    return next();
  }

  function mutateState(change) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['control'], 'readwrite');
        var store = tx.objectStore('control');
        var get = store.get('state');
        get.onsuccess = function () {
          var value = get.result;
          change(value);
          store.put(value);
        };
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function mutateGeneration(storeName, key, change) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction([storeName], 'readwrite');
        var store = tx.objectStore(storeName);
        var get = store.get(key);
        get.onsuccess = function () {
          var value = get.result;
          change(value);
          store.put(value);
        };
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function readStores() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['control', 'generationA', 'generationB'], 'readonly');
        var names = ['control', 'generationA', 'generationB'];
        var result = {};
        names.forEach(function (name) {
          result[name] = [];
          tx.objectStore(name).openCursor().onsuccess = function (event) {
            var cursor = event.target.result;
            if (cursor) {
              result[name].push(cursor.value);
              cursor.continue();
            }
          };
        });
        tx.oncomplete = function () { db.close(); resolve(result); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function changeMetadata(kind) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['generationA'], 'readwrite');
        var store = tx.objectStore('generationA');
        var get = store.get(0);
        var original;
        get.onsuccess = function () {
          original = get.result;
          if (kind === 'missing') store.delete(0);
          else {
            var changed = JSON.parse(JSON.stringify(original));
            if (kind === 'invalid') changed.verified = false;
            else if (kind === 'count') changed.count += 1;
            else changed.generationId = '00000000000000000000000000000000';
            store.put(changed);
          }
        };
        tx.oncomplete = function () { db.close(); resolve(original); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function restoreMetadata(metadata) {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        var db = request.result;
        var tx = db.transaction(['generationA'], 'readwrite');
        tx.objectStore('generationA').put(metadata);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function rejectDamagedBatch(token, kind) {
    var metadata;
    var before;
    return changeMetadata(kind).then(function (value) {
      metadata = value;
      return readStores();
    }).then(function (snapshot) {
      before = JSON.stringify(snapshot);
      return expectFailure(call(ownerB, 'cleanupBatch', [token, 1]), 'CLEANUP_TARGET_CHANGED');
    }).then(function () {
      return expectFailure(call(ownerB, 'finishCleanup', [token]), 'CLEANUP_TARGET_CHANGED');
    }).then(function () {
      return expectFailure(call(ownerB, 'recover', [token, 'recovery-owner']), 'CLEANUP_TARGET_CHANGED');
    }).then(function () {
      return readStores();
    }).then(function (after) {
      assert(JSON.stringify(after) === before,
        'rejected ' + kind + ' metadata changed control, target, or active content');
      return restoreMetadata(metadata);
    });
  }

  function addUnexpectedStore() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(Fenced.databaseName, 2);
      request.onupgradeneeded = function (event) {
        event.target.result.createObjectStore('unexpected', { keyPath: 'key' });
      };
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () {
        request.result.close();
        resolve();
      };
    });
  }

  function expectInvalidExistingState() {
    var reopened = new ownerA.constructor();
    return expectFailure(call(reopened, 'open'), 'STATE_INVALID');
  }

  function run() {
    return Promise.resolve().then(function () {
      assert(Fenced && Fenced.databaseName === 'StreamX-Phase6C2-Fenced-IDB-Lab-v1',
        'fixed isolated database name missing');
      assert(typeof indexedDB.databases === 'function', 'Chromium database inventory required');
      return indexedDB.databases();
    }).then(function (databases) {
      assert(databases.length === 0, 'use a fresh origin with no IndexedDB databases');
      return Promise.all([frame('A'), frame('B')]);
    }).then(function (owners) {
      ownerA = owners[0];
      ownerB = owners[1];
      assert(Object.keys(ownerA).length === 0 &&
        typeof ownerA._db === 'undefined' &&
        typeof ownerA._mutate === 'undefined', 'raw handle or transaction hook exposed');
      return expectFailure(call(ownerA, 'open'), 'DB_NOT_INITIALIZED');
    }).then(function () {
      return indexedDB.databases();
    }).then(function (databases) {
      assert(databases.length === 0, 'read-only open created a database');
      return call(ownerA, 'create');
    }).then(function () {
      return call(ownerB, 'open');
    }).then(function () {
      return expectFailure(call(ownerB, 'create'), 'DB_ALREADY_EXISTS');
    }).then(function () {
      return state(ownerA);
    }).then(function (initial) {
      assert(/^[0-9a-f]{32}$/.test(initial.instance),
        'instance must be a cryptographically random 128-bit identifier');
      assert(initial.phase === 'idle' && initial.active === 'A',
        'unexpected synthetic initial state');
      return expectFailure(call(ownerB, 'verifyRestart', [initial]),
        'RESTART_CHECKPOINT_MISSING').then(function () { return initial; });
    }).then(function (initial) {
      var releaseBarrier;
      var barrier = new Promise(function (resolve) { releaseBarrier = resolve; });
      var first = barrier.then(function () {
        return call(ownerA, 'reserveWrite', [initial, 'writer-A', 'B']).then(
          function (result) { return { result: result, owner: ownerA }; },
          function (error) { return { error: error }; });
      });
      var second = barrier.then(function () {
        return call(ownerB, 'reserveWrite', [initial, 'writer-B', 'B']).then(
          function (result) { return { result: result, owner: ownerB }; },
          function (error) { return { error: error }; });
      });
      releaseBarrier();
      return Promise.all([first, second]);
    }).then(function (results) {
      var successes = results.filter(function (item) { return !!item.result; });
      var failures = results.filter(function (item) { return !!item.error; });
      assert(successes.length === 1 && failures.length === 1,
        'competing reservations must have exactly one winner');
      assert(failures[0].error.code === 'STALE_STATE',
        'losing reservation must observe the committed revision: ' +
          failures[0].error.code + ' ' + failures[0].error.message);
      writeOwner = successes[0].owner;
      otherOwner = writeOwner === ownerA ? ownerB : ownerA;
      current = successes[0].result;
      return Promise.all([
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'instance', '00000000000000000000000000000000'),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE'),
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'revision', current.revision + 1),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE'),
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'owner', 'other-owner'),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE'),
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'phase', 'cleanup'),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE'),
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'target', 'A'),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE'),
        expectFailure(call(writeOwner, 'writeBatch',
          [changedToken(current, 'active', 'B'),
            [Fenced.fixtureRecord(1)]]), 'STALE_STATE')
      ]).then(function () {
        return expectFailure(call(writeOwner, 'reserveWrite',
          [current, 'active-write', 'A']), 'RESERVATION_REJECTED');
      });
    }).then(function () {
      return call(writeOwner, 'writeBatch', [current, [Fenced.fixtureRecord(1)]]);
    }).then(function (token) {
      current = token;
      return expectFailure(call(writeOwner, 'writeBatch', [current, [
        Fenced.fixtureRecord(2), Fenced.fixtureRecord(2)
      ]]), 'TX_ABORTED');
    }).then(function () {
      return state(otherOwner).then(function (snapshot) {
        assert(snapshot.revision === current.revision &&
          snapshot.phase === 'writing' && snapshot.target === 'B',
          'native abort changed control state or poisoned an independent connection');
        return call(writeOwner, 'writeBatch', [current, [
          Fenced.fixtureRecord(2),
          Fenced.fixtureRecord(3)
        ]]);
      });
    }).then(function (token) {
      staleWriter = token;
      return expectFailure(call(writeOwner, 'switchPointer', [token]),
        'SWITCH_REJECTED');
    }).then(function () {
      return state(writeOwner);
    }).then(function (token) {
      assert(token.revision === staleWriter.revision && token.active === 'A',
        'unverified candidate changed the active pointer');
      return call(writeOwner, 'verifyCandidate', [staleWriter]);
    }).then(function (verified) {
      return call(writeOwner, 'switchPointer', [verified]);
    }).then(function (token) {
      current = token;
      assert(token.active === 'B' && token.phase === 'idle',
        'verified pointer switch did not commit');
      return expectFailure(call(ownerA, 'verifyRestart', [token]), 'REOPEN_REQUIRED')
        .then(function () { return token; });
    }).then(function (token) {
      return call(writeOwner, 'readFirstPage', [token, 2]);
    }).then(function (page) {
      assert(page.metadata.count === 3 && page.records.length === 2 &&
        page.records[0].key === 1 && page.records[1].key === 2 &&
        page.recordsVisited === 3 && page.hasMore === true && page.bounded === true,
        'bounded metadata plus first-page result incorrect');
      return restart(ownerB, current);
    }).then(function (proof) {
      return mutateState(function (value) { value.revision += 1; })
        .then(function () { return state(ownerA); })
        .then(function (stale) {
          return expectFailure(call(ownerB, 'verifyRestart', [stale]),
            'RESTART_CHECKPOINT_STALE').then(function () {
            return call(ownerB, 'saveRestartCheckpoint', [stale]);
          }).then(function () {
            current = stale;
            return call(ownerB, 'verifyRestart', [stale]);
          });
        });
    }).then(function (proof) {
      return expectFailure(beginCleanup(ownerB, current, 'B', proof, true),
        'CLEANUP_AUTHORIZATION_REQUIRED');
    }).then(function () {
      return restart(ownerB, current);
    }).then(function (proof) {
      return expectFailure(call(ownerB, 'reserveLabCleanup',
        [current, 'cleanup-owner', 'A', true, proof]), 'CLEANUP_AUTHORIZATION_REQUIRED')
        .then(function () { return call(ownerB, 'verifyForLabCleanup', [current]); })
        .then(function (labProof) {
          return expectFailure(beginCleanup(ownerB, current, 'A', labProof, true),
            'CLEANUP_AUTHORIZATION_REQUIRED');
        }).then(function () {
          return state(ownerA);
        }).then(function (unchanged) {
          assert(unchanged.revision === current.revision && unchanged.phase === 'idle',
            'strict and laboratory proofs cannot be exchanged or mutate state');
          return proof;
        });
    }).then(function (proof) {
      var revision = proof.revision;
      var active = proof.active;
      var inactiveGenerationId = proof.inactiveGenerationId;
      proof.revision += 1;
      proof.active = 'A';
      proof.inactiveGenerationId = '00000000000000000000000000000000';
      return expectFailure(beginCleanup(ownerB, current, 'A', proof, true),
        'CLEANUP_AUTHORIZATION_REQUIRED').then(function () {
        proof.revision = revision;
        proof.active = active;
        proof.inactiveGenerationId = inactiveGenerationId;
      });
    }).then(function () {
      return restart(ownerB, current);
    }).then(function (proof) {
      return beginCleanup(ownerB, current, 'A', proof, false).then(
        function () { throw new Error('unconfirmed cleanup unexpectedly succeeded'); },
        function (error) {
          assert(error.code === 'CLEANUP_AUTHORIZATION_REQUIRED',
            'cleanup without explicit confirmation was accepted');
        });
    }).then(function () {
      return restart(ownerB, current);
    }).then(function (proof) {
      var metadata;
      var before;
      return changeMetadata('missing').then(function (value) {
        metadata = value;
        return readStores();
      }).then(function (snapshot) {
        before = JSON.stringify(snapshot);
        return expectFailure(beginCleanup(ownerB, current, 'A', proof, true),
          'CLEANUP_AUTHORIZATION_REQUIRED');
      }).then(function () {
        return readStores();
      }).then(function (after) {
        assert(JSON.stringify(after) === before, 'failed reservation changed stored data');
        return restoreMetadata(metadata);
      }).then(function () {
        return beginCleanup(ownerB, current, 'A', proof, true);
      });
    }).then(function (cleanupToken) {
      return rejectDamagedBatch(cleanupToken, 'missing').then(function () {
        return rejectDamagedBatch(cleanupToken, 'changed');
      }).then(function () {
        return rejectDamagedBatch(cleanupToken, 'invalid');
      }).then(function () {
        return rejectDamagedBatch(cleanupToken, 'count');
      }).then(function () { return cleanupToken; });
    }).then(function (cleanupToken) {
      return clearTarget(ownerB, cleanupToken);
    }).then(function (idle) {
      return call(ownerA, 'reserveWrite', [idle, 'first-A-writer', 'A']);
    }).then(function (token) {
      return call(ownerA, 'writeBatch', [token, [
        Fenced.fixtureRecord(1), Fenced.fixtureRecord(2)
      ]]);
    }).then(function (token) {
      staleWriter = token;
      return call(ownerA, 'verifyCandidate', [token]);
    }).then(function (verified) {
      return call(ownerB, 'recover', [verified, 'recovery-owner']);
    }).then(function (recovering) {
      return call(ownerB, 'release', [recovering]);
    }).then(function (idle) {
      return expectFailure(call(ownerA, 'writeBatch', [staleWriter,
        [Fenced.fixtureRecord(3)]]), 'STALE_STATE').then(function () {
        return restart(ownerB, idle);
      });
    }).then(function (proof) {
      return state(ownerA).then(function (idle) {
        return beginCleanup(ownerB, idle, 'A', proof, true);
      });
    }).then(function (cleanupToken) {
      return call(ownerB, 'cleanupBatch', [cleanupToken, 1]);
    }).then(function (token) {
      return rejectDamagedBatch(token, 'missing').then(function () {
        return rejectDamagedBatch(token, 'changed');
      }).then(function () {
        return rejectDamagedBatch(token, 'invalid');
      }).then(function () {
        return rejectDamagedBatch(token, 'count');
      }).then(function () { return token; });
    }).then(function (token) {
      staleDelete = token;
      return call(ownerB, 'recover', [token, 'delete-recovery']);
    }).then(function (recovering) {
      var metadata;
      var before;
      return changeMetadata('missing').then(function (value) {
        metadata = value;
        return readStores();
      }).then(function (value) {
        before = JSON.stringify(value);
        return expectFailure(call(ownerB, 'release', [recovering]), 'CLEANUP_TARGET_CHANGED');
      }).then(function () {
        return readStores();
      }).then(function (value) {
        assert(JSON.stringify(value) === before, 'failed release changed state or content');
        return restoreMetadata(metadata);
      }).then(function () {
        return call(ownerB, 'release', [recovering]);
      });
    }).then(function (idle) {
      return restart(ownerB, idle);
    }).then(function (proof) {
      return state(ownerA).then(function (idle) {
        return call(ownerB, 'verifyRestart', [idle]).then(function (secondProof) {
          staleProof = secondProof;
          return beginCleanup(ownerB, idle, 'A', proof, true);
        });
      });
    }).then(function (cleanupToken) {
      return call(ownerB, 'cleanupBatch', [cleanupToken, 1]);
    }).then(function (complete) {
      return call(ownerB, 'recover', [complete, 'empty-recovery']);
    }).then(function (recovering) {
      return call(ownerB, 'release', [recovering]);
    }).then(function (idle) {
      return call(ownerA, 'reserveWrite', [idle, 'reuse-A-writer', 'A']);
    }).then(function (token) {
      return expectFailure(call(ownerB, 'cleanupBatch', [staleDelete, 1]),
        'STALE_STATE').then(function () {
        return expectFailure(call(ownerB, 'writeBatch', [staleWriter,
          [Fenced.fixtureRecord(3)]]), 'STALE_STATE');
      }).then(function () {
        return call(ownerA, 'writeBatch', [token, [Fenced.fixtureRecord(1)]]);
      });
    }).then(function (token) {
      return call(ownerA, 'verifyCandidate', [token]);
    }).then(function (verified) {
      return call(ownerA, 'switchPointer', [verified]);
    }).then(function (token) {
      current = token;
      assert(token.active === 'A', 'A-to-B-to-A pointer switch failed');
      return expectFailure(beginCleanup(ownerB, current, 'B', (function () {
        staleProof.revision = current.revision;
        staleProof.active = current.active;
        return staleProof;
      }()), true), 'CLEANUP_AUTHORIZATION_REQUIRED').then(function () {
        return token;
      });
    }).then(function (token) {
      return call(ownerB, 'readFirstPage', [token, 1]);
    }).then(function (page) {
      assert(page.records.length === 1 && page.records[0].value === 'fixture-1',
        'late delete damaged the reused active generation');
      return mutateGeneration('generationA', 0, function (metadata) {
        metadata.verified = false;
      });
    }).then(function () {
      return expectFailure(call(ownerB, 'readFirstPage', [current, 1]),
        'READ_METADATA_INVALID');
    }).then(function () {
      return mutateGeneration('generationA', 0, function (metadata) {
        metadata.verified = true;
      });
    }).then(function () {
      return mutateGeneration('generationA', 1, function (record) {
        record.value = 'corrupt';
      });
    }).then(function () {
      return expectFailure(call(ownerB, 'readFirstPage', [current, 1]),
        'READ_CONTENT_INVALID');
    }).then(function () {
      return mutateGeneration('generationA', 1, function (record) {
        record.value = 'fixture-1';
      });
    }).then(function () {
      return mutateGeneration('generationA', 0, function (metadata) {
        metadata.count = 2;
      });
    }).then(function () {
      return expectFailure(call(ownerB, 'readFirstPage', [current, 1]),
        'READ_CONTENT_INVALID');
    }).then(function () {
      return mutateGeneration('generationA', 0, function (metadata) {
        metadata.count = 1;
      });
    }).then(function () {
      return mutateState(function (value) { delete value.revision; });
    }).then(expectInvalidExistingState).then(function () {
      return mutateState(function (value) { value.revision = 9007199254740991; });
    }).then(expectInvalidExistingState).then(function () {
      ownerA.close();
      ownerB.close();
      return addUnexpectedStore();
    }).then(function () {
      var invalidSchema = new ownerA.constructor();
      return expectFailure(call(invalidSchema, 'open'), 'SCHEMA_INVALID')
        .then(function () {
          return expectFailure(call(invalidSchema, 'create'), 'SCHEMA_INVALID');
        });
    }).then(function () {
      output.textContent = 'PASS native IDB: reservation race; recovery/reuse and delete ABA; abort rollback/isolation; verified switch; active protection; checkpoint-bound proof; stale-revision rejection; bounded/corrupt-page rejection; no-create reopen; invalid revision/schema fail closed';
    });
  }

  frame('A').then(function (owner) {
    ownerA = owner;
    return expectFailure(call(ownerA, 'open'), 'DB_NOT_INITIALIZED');
  }).then(function () {
    ownerA.close();
    ownerA = null;
    return run();
  }).catch(function (error) {
    output.textContent = 'FAIL ' + (error && (error.code || error.message) || 'UNKNOWN');
  });
}());
