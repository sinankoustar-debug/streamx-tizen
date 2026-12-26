/* Isolated native IndexedDB safety experiment. This file never opens a production database. */
(function (root) {
  'use strict';

  var DATABASE = 'streamx-compact-safety-experiment-v1';
  var OPEN_DEADLINE_MS = 10000;
  var TRANSACTION_DEADLINE_MS = 10000;
  var TERMINAL_GRACE_MS = 5000;
  var RUN_DEADLINE_MS = 60000;
  var invocation = 0;
  var busy = false;

  function makeError(name, message) {
    var error = new Error(message || name);
    error.name = name;
    return error;
  }

  function check(condition, message) {
    if (!condition) {
      throw makeError('SafetyAssertionError', message);
    }
  }

  function note(report, name, details) {
    report.tests.push({ name: name, status: 'PASS', details: details });
  }

  function run(done) {
    if (typeof done !== 'function') {
      return;
    }
    if (busy) {
      done(makeError('SafetyBusyError', 'A CompactSafety run is already active'));
      return;
    }
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      done(makeError('IndexedDBUnavailableError', 'Native IndexedDB is unavailable'));
      return;
    }

    busy = true;
    invocation += 1;
    var ctx = {
      connections: [],
      fenced: false,
      finished: false,
      runId: 'safety-' + Date.now() + '-' + invocation + '-' +
        Math.floor(Math.random() * 1000000000),
      deadline: Date.now() + RUN_DEADLINE_MS,
      report: {
        database: DATABASE,
        runId: null,
        status: 'running',
        tests: [],
        blockers: [],
        semantics: {
          storage: 'A dedicated synthetic-only database; no production database is opened.',
          generations: 'Generation records are retained. The experiment never deletes a catalog generation or database.',
          publication: 'The active-catalog pointer and synthetic source record are written in one native readwrite transaction.',
          interruption: 'A partial staging generation is left unpublished across close/reopen.',
          quota: 'QuotaExceededError is injected by explicitly aborting a native transaction; this does not test device capacity or native quota behavior.',
          concurrency: 'Two native connections race readwrite transactions over a shared synthetic ownership record; this demonstrates transaction serialization and conditional ownership, not a cross-tab lease protocol.',
          uncertainty: 'The final writer intentionally withholds its application acknowledgement. If native completion is observed, the outcome is known and this is reported only as lost acknowledgement. If no terminal event is observed by the operation deadline, the writer is fenced and abort is requested; the experiment waits a bounded grace period for terminal evidence. It never recovers or writes while the native outcome remains unresolved.',
          blocker: 'A genuine native transaction with no terminal event through the bounded grace period cannot be induced reliably by this experiment. That case is fail-closed and reported as unresolved; successful runs demonstrate lost application acknowledgement plus read-only reconciliation, not genuine native-outcome uncertainty.',
          limits: 'Small bounded synthetic records, one fixed schema version, and finite open/transaction/run deadlines. No storage estimates, capacity claims, private URLs, or user data.'
        }
      }
    };
    ctx.report.runId = ctx.runId;
    var generations = {
      a: ctx.runId + '-generation-a',
      b: ctx.runId + '-generation-b',
      c: ctx.runId + '-generation-c'
    };
    var activeKey = ctx.runId + '-active';
    var sourceKey = ctx.runId + '-source';
    var leaseKey = ctx.runId + '-owner';
    var globalTimer = setTimeout(function () {
      if (ctx.finished) {
        return;
      }
      ctx.fenced = true;
      closeAll(ctx);
      finish(makeError('SafetyRunTimeoutError', 'Overall safety-experiment deadline exceeded; run fenced'));
    }, RUN_DEADLINE_MS);

    function finish(error) {
      if (ctx.finished) {
        return;
      }
      ctx.finished = true;
      clearTimeout(globalTimer);
      closeAll(ctx);
      ctx.report.status = error && (error.name === 'NativeOutcomeUncertaintyBlockedError' ||
        error.name === 'UncertainOutcomeError') ? 'blocked' : (error ? 'fail' : 'pass');
      busy = false;
      try {
        done(error || null, ctx.report);
      } catch (ignored) {}
    }

    function usable(recoveryReadOnly) {
      if (ctx.finished) {
        return false;
      }
      if (ctx.fenced && !recoveryReadOnly) {
        finish(makeError('SafetyFencedError', 'Run is fenced; no further writes are permitted'));
        return false;
      }
      if (Date.now() >= ctx.deadline) {
        ctx.fenced = true;
        finish(makeError('SafetyRunTimeoutError', 'Overall safety-experiment deadline exceeded'));
        return false;
      }
      return true;
    }

    function closeConnection(ctxRef, db) {
      var index;
      if (!db) {
        return;
      }
      try {
        db.close();
      } catch (ignored) {}
      for (index = ctxRef.connections.length - 1; index >= 0; index -= 1) {
        if (ctxRef.connections[index] === db) {
          ctxRef.connections.splice(index, 1);
        }
      }
    }

    function open(ctxRef, callback, recoveryReadOnly) {
      var request;
      var settled = false;
      var timer;
      if (!usable(recoveryReadOnly)) {
        return;
      }

      function settle(error, db) {
        if (settled) {
          if (db) {
            closeConnection(ctxRef, db);
          }
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (error) {
          callback(error);
          return;
        }
        ctxRef.connections.push(db);
        db.onversionchange = function () {
          closeConnection(ctxRef, db);
          ctxRef.fenced = true;
        };
        callback(null, db);
      }

      try {
        request = indexedDB.open(DATABASE, 1);
      } catch (error) {
        settle(error);
        return;
      }
      timer = setTimeout(function () {
        ctxRef.fenced = true;
        settle(makeError('SafetyOpenTimeoutError', 'Database open request had no terminal event before its deadline; run fenced'));
      }, OPEN_DEADLINE_MS);
      request.onupgradeneeded = function () {
        var db = request.result;
        try {
          db.createObjectStore('catalog', { keyPath: ['generation', 'sequence'] });
          db.createObjectStore('active', { keyPath: 'key' });
          db.createObjectStore('sources', { keyPath: 'key' });
          db.createObjectStore('staging', { keyPath: 'generation' });
          db.createObjectStore('owners', { keyPath: 'key' });
        } catch (error) {
          try {
            request.transaction.abort();
          } catch (ignored) {}
        }
      };
      request.onerror = function () {
        settle(request.error || makeError('SafetyOpenError', 'Database open failed'));
      };
      request.onblocked = function () {
        ctxRef.fenced = true;
        settle(makeError('SafetyOpenBlockedError', 'Database open was blocked; run fenced'));
      };
      request.onsuccess = function () {
        var db = request.result;
        var names = ['catalog', 'active', 'sources', 'staging', 'owners'];
        var i;
        if (settled) {
          closeConnection(ctxRef, db);
          return;
        }
        for (i = 0; i < names.length; i += 1) {
          if (!db.objectStoreNames.contains(names[i])) {
            closeConnection(ctxRef, db);
            settle(makeError('SafetySchemaError', 'Unexpected schema in isolated safety database'));
            return;
          }
        }
        settle(null, db);
      };
    }

    function transaction(ctxRef, db, stores, mode, action, callback, options) {
      var tx;
      var cause = null;
      var settled = false;
      var timer;
      var terminalTimer;
      var dropAcknowledgement = !!(options && options.dropAcknowledgement);
      var completionSeen = false;
      var terminalOutcome = null;
      var deadlineFired = false;
      var recoveryReadOnly = !!(options && options.recoveryReadOnly);

      if (!usable(recoveryReadOnly)) {
        return;
      }
      if (ctxRef.fenced && mode !== 'readonly') {
        finish(makeError('SafetyFencedError', 'A fenced run cannot start a write transaction'));
        return;
      }

      function settle(error, details) {
        if (settled || ctxRef.finished) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        clearTimeout(terminalTimer);
        callback(error || null, details || {
          completionEventSeen: completionSeen,
          terminalOutcome: terminalOutcome
        });
      }

      function abort(reason) {
        cause = reason || makeError('AbortError', 'Native transaction explicitly aborted');
        try {
          tx.abort();
        } catch (error) {
          settle(cause);
        }
      }

      try {
        tx = db.transaction(stores, mode);
      } catch (error) {
        settle(error);
        return;
      }

      timer = setTimeout(function () {
        var terminalTimeout;
        deadlineFired = true;
        ctxRef.fenced = true;
        closeAll(ctxRef);
        if (dropAcknowledgement && completionSeen) {
          var lostAck = makeError('LostAcknowledgementError',
            'Application acknowledgement was withheld after native transaction completion');
          lostAck.outcomeKnown = true;
          settle(lostAck, {
            completionEventSeen: true,
            terminalOutcome: terminalOutcome,
            outcomeKnown: true
          });
          return;
        }
        try {
          tx.abort();
        } catch (ignored) {}
        terminalTimeout = makeError('UncertainOutcomeError',
          'No native terminal event was observed before the bounded fencing grace expired');
        terminalTimeout.outcomeKnown = false;
        terminalTimer = setTimeout(function () {
          settle(terminalTimeout, {
            completionEventSeen: completionSeen,
            terminalOutcome: terminalOutcome,
            outcomeKnown: false
          });
        }, TERMINAL_GRACE_MS);
      }, TRANSACTION_DEADLINE_MS);

      tx.oncomplete = function () {
        completionSeen = true;
        terminalOutcome = 'complete';
        if (deadlineFired) {
          var lateCompletion = makeError('OutcomeResolvedAfterDeadlineError',
            'Native completion was observed after fencing; persisted-state recovery is now permitted');
          settle(lateCompletion, {
            completionEventSeen: true,
            terminalOutcome: terminalOutcome,
            outcomeKnown: true
          });
          return;
        }
        if (dropAcknowledgement) {
          return;
        }
        settle(null, { completionEventSeen: true, terminalOutcome: terminalOutcome, outcomeKnown: true });
      };
      tx.onabort = function () {
        terminalOutcome = 'abort';
        if (deadlineFired) {
          var lateAbort = makeError('OutcomeResolvedAfterDeadlineError',
            'Native abort was observed after fencing; persisted-state recovery is now permitted');
          settle(lateAbort, {
            completionEventSeen: completionSeen,
            terminalOutcome: terminalOutcome,
            outcomeKnown: true
          });
          return;
        }
        settle(cause || tx.error || makeError('AbortError', 'Native transaction aborted'));
      };
      tx.onerror = function () {
        if (!cause) {
          cause = tx.error || makeError('TransactionError', 'Native transaction request failed');
        }
      };

      try {
        action(tx, abort);
      } catch (error) {
        abort(error);
      }
    }

    function record(generation, sequence) {
      return {
        generation: generation,
        sequence: sequence,
        title: 'Synthetic title ' + sequence,
        content: 'synthetic-only:' + sequence
      };
    }

    function source(generation) {
      return {
        key: sourceKey,
        generation: generation,
        value: 'synthetic-source://' + generation
      };
    }

    function pointer(generation) {
      return {
        key: activeKey,
        generation: generation,
        sourceKey: sourceKey
      };
    }

    function readPair(ctxRef, db, callback, recoveryReadOnly) {
      var active;
      var storedSource;
      transaction(ctxRef, db, ['active', 'sources'], 'readonly', function (tx) {
        var activeRequest = tx.objectStore('active').get(activeKey);
        var sourceRequest = tx.objectStore('sources').get(sourceKey);
        activeRequest.onsuccess = function () {
          active = activeRequest.result;
        };
        sourceRequest.onsuccess = function () {
          storedSource = sourceRequest.result;
        };
      }, function (error) {
        if (error) {
          callback(error);
          return;
        }
        try {
          check(!!active, 'Active catalog pointer is missing');
          check(!!storedSource, 'Synthetic source publication is missing');
          check(active.sourceKey === sourceKey, 'Active pointer references an unexpected source key');
          check(active.generation === storedSource.generation,
            'Active catalog and source were not published as a consistent pair');
          check(storedSource.value === 'synthetic-source://' + active.generation,
            'Published source content does not match its catalog generation');
          callback(null, { active: active, source: storedSource });
        } catch (assertionError) {
          callback(assertionError);
        }
      }, { recoveryReadOnly: !!recoveryReadOnly });
    }

    function assertPair(ctxRef, db, expectedGeneration, callback) {
      readPair(ctxRef, db, function (error, pair) {
        if (!error) {
          try {
            check(pair.active.generation === expectedGeneration,
              'Unexpected active generation after transaction');
            check(pair.source.generation === expectedGeneration,
              'Unexpected source generation after transaction');
          } catch (assertionError) {
            error = assertionError;
          }
        }
        callback(error, pair);
      });
    }

    function verifyGeneration(ctxRef, db, generation, count, callback, recoveryReadOnly) {
      var rows = [];
      var i;
      transaction(ctxRef, db, ['catalog'], 'readonly', function (tx) {
        var store = tx.objectStore('catalog');
        for (i = 0; i < count; i += 1) {
          (function (sequence) {
            var request = store.get([generation, sequence]);
            request.onsuccess = function () {
              rows[sequence] = request.result;
            };
          }(i));
        }
      }, function (error) {
        var index;
        if (!error) {
          try {
            for (index = 0; index < count; index += 1) {
              check(JSON.stringify(rows[index]) === JSON.stringify(record(generation, index)),
                'Synthetic catalog record mismatch at sequence ' + index);
            }
          } catch (assertionError) {
            error = assertionError;
          }
        }
        callback(error);
      }, { recoveryReadOnly: !!recoveryReadOnly });
    }

    function verifyMissingRecord(ctxRef, db, generation, sequence, callback, recoveryReadOnly) {
      var result;
      transaction(ctxRef, db, ['catalog'], 'readonly', function (tx) {
        var request = tx.objectStore('catalog').get([generation, sequence]);
        request.onsuccess = function () {
          result = request.result;
        };
      }, function (error) {
        if (!error) {
          try {
            check(typeof result === 'undefined', 'Aborted synthetic catalog record was persisted');
          } catch (assertionError) {
            error = assertionError;
          }
        }
        callback(error);
      }, { recoveryReadOnly: !!recoveryReadOnly });
    }

    function seedGeneration(ctxRef, db, generation, count, callback) {
      transaction(ctxRef, db, ['catalog', 'staging'], 'readwrite', function (tx) {
        var store = tx.objectStore('catalog');
        var i;
        for (i = 0; i < count; i += 1) {
          store.put(record(generation, i));
        }
        tx.objectStore('staging').put({
          generation: generation,
          expectedCount: 3,
          writtenCount: count
        });
      }, callback);
    }

    function publish(ctxRef, db, generation, removeStage, callback, abortReason) {
      transaction(ctxRef, db, ['active', 'sources', 'staging'], 'readwrite', function (tx, abort) {
        tx.objectStore('active').put(pointer(generation));
        tx.objectStore('sources').put(source(generation));
        if (removeStage) {
          tx.objectStore('staging').delete(generation);
        }
        if (abortReason) {
          abort(abortReason);
        }
      }, callback);
    }

    function reopen(ctxRef, db, callback, recoveryReadOnly) {
      closeConnection(ctxRef, db);
      open(ctxRef, callback, !!recoveryReadOnly);
    }

    function assertStage(ctxRef, db, generation, written, callback) {
      var stage;
      transaction(ctxRef, db, ['staging'], 'readonly', function (tx) {
        var request = tx.objectStore('staging').get(generation);
        request.onsuccess = function () {
          stage = request.result;
        };
      }, function (error) {
        if (!error) {
          try {
            check(!!stage, 'Interrupted staging metadata was not retained');
            check(stage.expectedCount === 3 && stage.writtenCount === written,
              'Interrupted staging metadata did not match expected bounded partial write');
          } catch (assertionError) {
            error = assertionError;
          }
        }
        callback(error);
      });
    }

    function preflight(db, callback) {
      var active;
      var stageA;
      var stageB;
      var stageC;
      var owner;
      transaction(ctx, db, ['active', 'staging', 'owners'], 'readonly', function (tx) {
        var a = tx.objectStore('active').get(activeKey);
        var b = tx.objectStore('staging').get(generations.a);
        var c = tx.objectStore('staging').get(generations.b);
        var d = tx.objectStore('staging').get(generations.c);
        var e = tx.objectStore('owners').get(leaseKey);
        a.onsuccess = function () { active = a.result; };
        b.onsuccess = function () { stageA = b.result; };
        c.onsuccess = function () { stageB = c.result; };
        d.onsuccess = function () { stageC = d.result; };
        e.onsuccess = function () { owner = e.result; };
      }, function (error) {
        if (!error) {
          try {
            check(!active && !stageA && !stageB && !stageC && !owner,
              'Run identifier collision detected; existing synthetic records were not modified');
          } catch (assertionError) {
            error = assertionError;
          }
        }
        callback(error);
      });
    }

    function concurrentOwner(dbOne, dbTwo, callback) {
      var winners = [];
      var completed = 0;
      var failed = false;
      function doneOne(error, owner) {
        if (failed) {
          return;
        }
        if (error) {
          failed = true;
          callback(error);
          return;
        }
        if (owner) {
          winners.push(owner);
        }
        completed += 1;
        if (completed === 2) {
          try {
            check(winners.length === 1, 'Concurrent transactions did not produce exactly one owner');
            readOwner(dbOne, function (readError, stored) {
              if (!readError) {
                try {
                  check(stored.owner === winners[0] && stored.epoch === 1,
                    'Persisted ownership did not match the single transaction winner');
                } catch (assertionError) {
                  readError = assertionError;
                }
              }
              callback(readError, winners[0]);
            });
          } catch (assertionError) {
            callback(assertionError);
          }
        }
      }

      transaction(ctx, dbOne, ['owners'], 'readwrite', function (tx) {
        tx.objectStore('owners').put({ key: leaseKey, owner: null, epoch: 0 });
      }, function (error) {
        if (error) {
          callback(error);
          return;
        }
        race('connection-one', dbOne);
        race('connection-two', dbTwo);
      });

      function race(token, db) {
        var owns = false;
        transaction(ctx, db, ['owners'], 'readwrite', function (tx) {
          var store = tx.objectStore('owners');
          var request = store.get(leaseKey);
          request.onsuccess = function () {
            var current = request.result;
            if (current && current.owner === null && current.epoch === 0) {
              owns = true;
              store.put({ key: leaseKey, owner: token, epoch: 1 });
            }
          };
        }, function (error) {
          doneOne(error, owns ? token : null);
        });
      }
    }

    function readOwner(db, callback) {
      var owner;
      transaction(ctx, db, ['owners'], 'readonly', function (tx) {
        var request = tx.objectStore('owners').get(leaseKey);
        request.onsuccess = function () {
          owner = request.result;
        };
      }, function (error) {
        callback(error, owner);
      });
    }

    function begin() {
      open(ctx, function (openError, db) {
        if (openError) {
          finish(openError);
          return;
        }
        preflight(db, function (preflightError) {
          if (preflightError) {
            finish(preflightError);
            return;
          }
          note(ctx.report, 'isolated-database', 'Opened the dedicated schema and confirmed this run has no existing keys.');
          seedGeneration(ctx, db, generations.a, 3, function (seedError) {
            if (seedError) {
              finish(seedError);
              return;
            }
            publish(ctx, db, generations.a, true, function (publishError) {
              if (publishError) {
                finish(publishError);
                return;
              }
              assertPair(ctx, db, generations.a, function (pairError) {
                if (pairError) {
                  finish(pairError);
                  return;
                }
                verifyGeneration(ctx, db, generations.a, 3, function (verifyError) {
                  if (verifyError) {
                    finish(verifyError);
                    return;
                  }
                  note(ctx.report, 'initial-publication', 'Published and read back three synthetic records with a consistent active/source pair.');
                  testNativeAbort(db);
                });
              });
            });
          });
        });
      });
    }

    function testNativeAbort(db) {
      transaction(ctx, db, ['catalog'], 'readwrite', function (tx, abort) {
        tx.objectStore('catalog').put(record(generations.a, 99));
        abort(makeError('AbortError', 'Intentional native transaction abort'));
      }, function (error) {
        if (!error || error.name !== 'AbortError') {
          finish(makeError('NativeAbortNotObservedError', 'Native transaction abort was not observed'));
          return;
        }
        verifyMissingRecord(ctx, db, generations.a, 99, function (verifyError) {
          if (verifyError) {
            finish(verifyError);
            return;
          }
          note(ctx.report, 'native-transaction-abort', 'A native readwrite transaction was aborted; its queued catalog write was absent on readback.');
          stageInterrupted(db);
        });
      });
    }

    function stageInterrupted(db) {
      seedGeneration(ctx, db, generations.b, 2, function (seedError) {
        if (seedError) {
          finish(seedError);
          return;
        }
        reopen(ctx, db, function (openError, reopened) {
          if (openError) {
            finish(openError);
            return;
          }
          assertPair(ctx, reopened, generations.a, function (pairError) {
            if (pairError) {
              finish(pairError);
              return;
            }
            assertStage(ctx, reopened, generations.b, 2, function (stageError) {
              if (stageError) {
                finish(stageError);
                return;
              }
              verifyGeneration(ctx, reopened, generations.b, 2, function (recordsError) {
                if (recordsError) {
                  finish(recordsError);
                  return;
                }
                verifyMissingRecord(ctx, reopened, generations.b, 2, function (missingError) {
                  if (missingError) {
                    finish(missingError);
                    return;
                  }
                  note(ctx.report, 'interrupted-staging-reopen', 'After closing/reopening, partial generation B remained staged while generation A and its source stayed active.');
                  rollbackPublication(reopened);
                });
              });
            });
          });
        }, false);
      });
    }

    function rollbackPublication(db) {
      publish(ctx, db, generations.b, true, function (error) {
        if (!error || error.name !== 'AbortError') {
          finish(makeError('PublicationRollbackNotObservedError',
            'Expected the attempted active/source publication to abort'));
          return;
        }
        reopen(ctx, db, function (openError, reopened) {
          if (openError) {
            finish(openError);
            return;
          }
          assertPair(ctx, reopened, generations.a, function (pairError) {
            if (pairError) {
              finish(pairError);
              return;
            }
            assertStage(ctx, reopened, generations.b, 2, function (stageError) {
              if (stageError) {
                finish(stageError);
                return;
              }
              verifyGeneration(ctx, reopened, generations.a, 3, function (verifyError) {
                if (verifyError) {
                  finish(verifyError);
                  return;
                }
                note(ctx.report, 'atomic-publication-rollback', 'The attempted multi-store pointer/source/staging update was aborted; after reopen both old publication records and all active catalog data were intact.');
                completeGenerationB(reopened);
              });
            });
          });
        }, false);
      }, makeError('AbortError', 'Intentional active/source publication rollback'));
    }

    function completeGenerationB(db) {
      transaction(ctx, db, ['catalog', 'staging'], 'readwrite', function (tx) {
        tx.objectStore('catalog').put(record(generations.b, 2));
        tx.objectStore('staging').put({
          generation: generations.b,
          expectedCount: 3,
          writtenCount: 3
        });
      }, function (error) {
        if (error) {
          finish(error);
          return;
        }
        publish(ctx, db, generations.b, true, function (publishError) {
          if (publishError) {
            finish(publishError);
            return;
          }
          reopen(ctx, db, function (openError, reopened) {
            if (openError) {
              finish(openError);
              return;
            }
            assertPair(ctx, reopened, generations.b, function (pairError) {
              if (pairError) {
                finish(pairError);
                return;
              }
              verifyGeneration(ctx, reopened, generations.a, 3, function (oldError) {
                if (oldError) {
                  finish(oldError);
                  return;
                }
                verifyGeneration(ctx, reopened, generations.b, 3, function (newError) {
                  if (newError) {
                    finish(newError);
                    return;
                  }
                  note(ctx.report, 'atomic-publication-commit', 'A single native transaction published generation B and its source; reopening verified the pair and confirmed generation A was retained.');
                  testInjectedQuota(reopened);
                });
              });
            });
          }, false);
        });
      });
    }

    function testInjectedQuota(db) {
      transaction(ctx, db, ['catalog', 'active', 'sources'], 'readwrite', function (tx, abort) {
        tx.objectStore('catalog').put(record(generations.c, 0));
        tx.objectStore('active').put(pointer(generations.c));
        tx.objectStore('sources').put(source(generations.c));
        abort(makeError('QuotaExceededError', 'Injected quota-style abort; no capacity exhaustion was induced'));
      }, function (error) {
        if (!error || error.name !== 'QuotaExceededError') {
          finish(makeError('InjectedQuotaAbortNotObservedError', 'Injected quota-style transaction abort was not observed'));
          return;
        }
        reopen(ctx, db, function (openError, reopened) {
          if (openError) {
            finish(openError);
            return;
          }
          assertPair(ctx, reopened, generations.b, function (pairError) {
            if (pairError) {
              finish(pairError);
              return;
            }
            verifyGeneration(ctx, reopened, generations.b, 3, function (generationError) {
              if (generationError) {
                finish(generationError);
                return;
              }
              verifyMissingRecord(ctx, reopened, generations.c, 0, function (missingError) {
                if (missingError) {
                  finish(missingError);
                  return;
                }
                note(ctx.report, 'injected-quota-abort', 'A synthetic QuotaExceededError cause aborted native writes; generation B/source remained intact and generation C was absent. This is not a native-capacity test.');
                testConcurrentOwnership(reopened);
              });
            });
          });
        }, false);
      });
    }

    function testConcurrentOwnership(dbOne) {
      open(ctx, function (error, dbTwo) {
        if (error) {
          finish(error);
          return;
        }
        concurrentOwner(dbOne, dbTwo, function (raceError, winner) {
          if (raceError) {
            finish(raceError);
            return;
          }
          assertPair(ctx, dbOne, generations.b, function (pairError) {
            if (pairError) {
              finish(pairError);
              return;
            }
            note(ctx.report, 'two-connection-ownership', 'Two separate native connections raced; exactly one conditional transaction acquired the synthetic owner (' + winner + '), without changing the active pair.');
            stageGenerationC(dbOne);
          });
        });
      });
    }

    function stageGenerationC(db) {
      seedGeneration(ctx, db, generations.c, 3, function (error) {
        if (error) {
          finish(error);
          return;
        }
        uncertainPublication(db);
      });
    }

    function uncertainPublication(writer) {
      transaction(ctx, writer, ['active', 'sources'], 'readwrite', function (tx) {
        tx.objectStore('active').put(pointer(generations.c));
        tx.objectStore('sources').put(source(generations.c));
      }, function (error, details) {
        if (error && error.name === 'UncertainOutcomeError') {
          ctx.report.tests.push({
            name: 'genuine-native-outcome-uncertainty',
            status: 'BLOCKED',
            details: 'No native terminal event was observed through the bounded fencing grace. The writer remains fenced; no recovery transaction or further write was attempted.'
          });
          ctx.report.blockers.push('Native transaction outcome remained unresolved beyond the deadline and grace period; fail-closed without recovery.');
          finish(error);
          return;
        }
        if (error && error.name === 'LostAcknowledgementError') {
          note(ctx.report, 'lost-application-acknowledgement',
            'The native completion event was observed and its outcome is known; only the application-level acknowledgement was withheld. The writer was fenced before read-only reconciliation.');
        } else if (error && error.name === 'OutcomeResolvedAfterDeadlineError') {
          note(ctx.report, 'terminal-observed-after-deadline',
            'No terminal event was observed at the transaction deadline. The writer was fenced and no recovery was allowed until a native terminal event was observed (' +
            String(details && details.terminalOutcome) + ').');
        } else {
          finish(makeError('UncertainOutcomeNotFencedError',
            'The lost-acknowledgement transaction did not produce the expected fenced terminal outcome'));
          return;
        }
        reconcilePublication();
      }, { dropAcknowledgement: true });
    }

    function reconcilePublication() {
      closeAll(ctx);
      open(ctx, function (openError, recoveryDb) {
        if (openError) {
          finish(openError);
          return;
        }
        readPair(ctx, recoveryDb, function (pairError, pair) {
          if (pairError) {
            finish(pairError);
            return;
          }
          var recoveredGeneration = pair.active.generation;
          if (recoveredGeneration !== generations.b && recoveredGeneration !== generations.c) {
            finish(makeError('UncertainRecoveryStateError', 'Recovered publication was neither the old nor attempted generation'));
            return;
          }
          verifyGeneration(ctx, recoveryDb, generations.a, 3, function (oldError) {
            if (oldError) {
              finish(oldError);
              return;
            }
            verifyGeneration(ctx, recoveryDb, generations.b, 3, function (bError) {
              if (bError) {
                finish(bError);
                return;
              }
              verifyGeneration(ctx, recoveryDb, generations.c, 3, function (cError) {
                if (cError) {
                  finish(cError);
                  return;
                }
                note(ctx.report, 'read-only-publication-reconciliation', 'A new connection read the persisted active/source pair as generation ' +
                  (recoveredGeneration === generations.c ? 'C (committed)' : 'B (not committed)') +
                  ' and verified all retained generation records. Native transaction outcome was observed; reconciliation was read-only.');
                ctx.report.tests.push({
                  name: 'genuine-native-outcome-uncertainty',
                  status: 'BLOCKED',
                  details: 'This run demonstrated loss of an application acknowledgement and read-only reconciliation, not a genuinely unobserved native terminal outcome.'
                });
                ctx.report.blockers.push('Genuine native transaction-outcome uncertainty cannot be induced reliably here; uncertainty remains unproven. Only lost application acknowledgement was exercised.');
                finish(makeError('NativeOutcomeUncertaintyBlockedError',
                  'The requested experiment cannot demonstrate genuine native outcome uncertainty'));
              }, true);
            }, true);
          }, true);
        }, true);
      }, true);
    }

    function closeAll(ctxRef) {
      while (ctxRef.connections.length) {
        closeConnection(ctxRef, ctxRef.connections[ctxRef.connections.length - 1]);
      }
    }

    begin();
  }

  root.CompactSafety = {
    run: run,
    databaseName: DATABASE,
    semantics: {
      autoRun: false,
      productionDatabaseAccess: false,
      nativeStorageAssertions: true,
      quotaInjectionIsNotNativeCapacity: true,
      retainsAllCatalogGenerations: true,
      recoveryAfterLostAcknowledgementIsReadOnly: true
    }
  };
}(this));
