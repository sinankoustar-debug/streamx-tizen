(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Phase6C2Core = factory();
}(this, function () {
  'use strict';
  var LIMITS = {
    defaultRows: 30,
    maxRows: 50000,
    batchRows: 100,
    batchProfiles: [50, 100, 250],
    maxLogicalBytes: 402653184,
    controlReserveBytes: 32768,
    maxRunMs: 900000,
    actionTimeoutMs: {
      initialize: 600000,
      exchange: 900000,
      checkpoint: 180000,
      'restart-verify': 900000,
      retire: 180000,
      cleanup: 900000
    },
    formatVersion: 1
  };
  var DATABASES = {
    control: 'sx6c2lab-control-v1',
    A: { mono: 'sx6c2lab-mono-v1' },
    B: { a: 'sx6c2lab-slot-a-v1', b: 'sx6c2lab-slot-b-v1' }
  };
  var TYPES = ['live', 'movies', 'series'];
  var GROUP_LIMITS = { live: 80, movies: 80, series: 79 };
  var operationSerial = 0;

  function fail(code) {
    var error = new Error(code);
    error.code = code;
    return error;
  }

  function safeName(error) {
    var name = error && error.name ? String(error.name) : 'UnknownError';
    return /^[A-Za-z0-9_]+$/.test(name) ? name : 'UnknownError';
  }

  function identity(record) {
    function field(value) { return value.length + ':' + value; }
    return 'e1:' + field(record.type) + field(record.id) + field(record.url) +
      field(record.name) + field(record.group) + field(record.logo);
  }

  function groupId(type, group) {
    return 'g1:' + type.length + ':' + type + group.length + ':' + group;
  }

  function catalogRecord(index, catalogId, cycle) {
    var type = TYPES[index % TYPES.length];
    var group = (type === 'live' ? 'Gruppe ' : type === 'movies' ? 'Filmgenre ' : 'Serie ') +
      (1 + Math.floor(index / 3) % GROUP_LIMITS[type]);
    var record = {
      formatVersion: LIMITS.formatVersion,
      catalogId: catalogId,
      sequence: index,
      type: type,
      id: 'synthetic-' + type + '-' + index,
      name: (cycle % 2 ? 'Kandidat ' : 'Bestand ') + type + ' ' + (index + 1),
      group: group,
      logo: '',
      url: 'synthetic://phase-6c2/' + cycle + '/' + type + '/' + index,
      duplicateIndex: 0
    };
    record.stableId = identity(record) + ':0';
    record.groupId = groupId(type, group);
    record.searchName = record.name.toLowerCase();
    record.searchGroup = group.toLowerCase();
    return record;
  }

  function makeCatalog(rows, catalogId, cycle) {
    if (!isSize(rows) || typeof catalogId !== 'string' || !catalogId ||
        typeof cycle !== 'number' || cycle < 0 || Math.floor(cycle) !== cycle) {
      throw fail('LAB_INPUT_INVALID');
    }
    var records = [];
    var i;
    for (i = 0; i < rows; i += 1) {
      records.push(catalogRecord(i, catalogId, cycle));
    }
    return records;
  }

  function isSize(rows) {
    return typeof rows === 'number' &&
      (rows === 30 || rows === 60 || rows === 120 || rows === 240 ||
        rows === 50000);
  }

  function groupCount(rows, type) {
    var typeIndex = TYPES.indexOf(type);
    if (typeIndex < 0) return 0;
    return Math.min(GROUP_LIMITS[type], Math.max(0, Math.floor((rows + 2 - typeIndex) / 3)));
  }

  function groupRecord(catalogId, cycle, rows, type, groupNumber) {
    var typeIndex = TYPES.indexOf(type);
    var first = 3 * (groupNumber - 1) + typeIndex;
    var count = first < rows ? Math.floor((rows - 1 - first) / (3 * GROUP_LIMITS[type])) + 1 : 0;
    var label = (type === 'live' ? 'Gruppe ' : type === 'movies' ? 'Filmgenre ' : 'Serie ') + groupNumber;
    return {
      key: ['group', catalogId, type, groupId(type, label)],
      kind: 'group',
      catalogId: catalogId,
      type: type,
      groupId: groupId(type, label),
      name: label,
      count: count,
      firstSequence: first
    };
  }

  function allowedCatalogName(mode, name) {
    return mode === 'A' ? name === DATABASES.A.mono :
      (mode === 'B' && (name === DATABASES.B.a || name === DATABASES.B.b));
  }

  function serializedBytes(value) {
    return JSON.stringify(value).length * 2;
  }

  function logicalCatalogBytes(records) {
    var groups = {}, i;
    for (i = 0; i < records.length; i += 1) groups[records[i].groupId] = true;
    return serializedBytes(records) + serializedBytes(groups) + 1024;
  }

  function estimateCatalogBytes(rows, catalogId, cycle) {
    var maxRecord = 0, maxIndex = 0, i, j, last, record, types = TYPES;
    var groupTotal = groupCount(rows, 'live') + groupCount(rows, 'movies') +
      groupCount(rows, 'series');
    for (i = 0; i < types.length; i += 1) {
      last = rows - 1 - ((rows - 1 - i + 3) % 3);
      for (j = 0; j < GROUP_LIMITS[types[i]] && last - 3 * j >= i; j += 1) {
        record = catalogRecord(last - 3 * j, catalogId, cycle);
        maxRecord = Math.max(maxRecord, serializedBytes(record));
        maxIndex = Math.max(maxIndex,
          serializedBytes([catalogId, record.type, record.sequence]) +
          serializedBytes([catalogId, record.type, record.groupId, record.sequence]) +
          serializedBytes([catalogId, record.stableId]));
      }
    }
    return rows * (maxRecord + maxIndex) + groupTotal * 512;
  }

  function validateCatalog(actual, rows, catalogId, cycle) {
    var expected, i;
    if (!Array.isArray(actual) || actual.length !== rows) return false;
    try { expected = makeCatalog(rows, catalogId, cycle); }
    catch (ignore) { return false; }
    for (i = 0; i < expected.length; i += 1) {
      if (JSON.stringify(actual[i]) !== JSON.stringify(expected[i])) return false;
    }
    return true;
  }

  function inventoryConsistent(inventory, state, allowMissingInactive) {
    var expected = [], actual, ids = Object.create(null), i, ref, catalogMetadata;
    var present = 0, expectedEntries = 0, expectedMetadata = 0;
    if (!inventory || !Array.isArray(inventory.catalogs)) return false;
    if (!state) return inventory.catalogs.length === 0 &&
      inventory.entries === 0 && inventory.metadataRows === 0;
    if (state.active) expected.push(state.active);
    if (state.inactive) expected.push(state.inactive);
    for (i = 0; i < expected.length; i += 1) {
      ref = expected[i];
      if (!ref || !allowedCatalogName(state.mode, ref.db) || ids[ref.id]) return false;
      ids[ref.id] = true;
    }
    for (i = 0; i < expected.length; i += 1) {
      ref = expected[i];
      actual = null;
      var catalogAt;
      for (catalogAt = 0; catalogAt < inventory.catalogs.length; catalogAt += 1) {
        if (inventory.catalogs[catalogAt].id === ref.id) actual = inventory.catalogs[catalogAt];
      }
      if (!actual && allowMissingInactive && state.inactive === ref) continue;
      if (!actual) return false;
      if (actual.databases.length !== 1 || actual.databases[0] !== ref.db) return false;
      catalogMetadata = 1 + groupCount(state.rows, 'live') +
        groupCount(state.rows, 'movies') + groupCount(state.rows, 'series');
      if (actual.entries !== state.rows || actual.metadata !== catalogMetadata) return false;
      present += 1;
      expectedEntries += state.rows;
      expectedMetadata += catalogMetadata;
    }
    if (inventory.catalogs.length !== present) return false;
    for (i = 0; i < inventory.catalogs.length; i += 1) {
      if (!ids[inventory.catalogs[i].id]) return false;
    }
    return inventory.entries === expectedEntries && inventory.metadataRows === expectedMetadata;
  }

  function create(storage, options) {
    options = options || {};
    var now = options.now || function () { return new Date().getTime(); };
    var schedule = options.setTimeout || setTimeout;
    var unschedule = options.clearTimeout || clearTimeout;
    var bootId = options.bootId || ('boot-' + now().toString(36) + '-' +
      Math.floor(Math.random() * 16777216).toString(36));
    var operation = null;

    function begin(label, callback) {
      if (operation) { callback(fail('LAB_BUSY')); return null; }
      operationSerial += 1;
      operation = { id: operationSerial, label: label, start: now(), callback: callback, timer: null, done: false };
      operation.timer = schedule(function () {
        if (!operation || operation.done) return;
        operation.cancelled = true;
        operation.cancelError = fail('LAB_TIME_LIMIT');
        if (storage.cancel) storage.cancel(operation.id);
      }, LIMITS.actionTimeoutMs[label] || LIMITS.maxRunMs);
      return operation;
    }

    function finish(op, error, result) {
      if (!op || op.done || operation !== op) return;
      op.done = true;
      unschedule(op.timer);
      operation = null;
      if (storage.releaseOperation) storage.releaseOperation(op.id);
      op.callback(error || null, result || null, now() - op.start);
    }

    function current(op) {
      if (operation !== op || op.done) return false;
      if (op.cancelled) {
        finish(op, op.cancelError || fail('LAB_CANCELLED'));
        return false;
      }
      return true;
    }

    function inspect(op, callback) {
      storage.inspect(op.id, function (count) {
        if (operation === op && !op.done && !op.cancelled && options.onProgress) {
          options.onProgress('inventory', count, 0);
        }
      }, callback);
    }

    function inject(fault, phase) {
      if (fault !== phase) return null;
      return fail(fault === 'quota' ? 'SIMULATED_QUOTA' : 'SIMULATED_' + phase.toUpperCase());
    }

    function metric(name, started) {
      if (options.onMetric) {
        try { options.onMetric(name, Math.max(0, now() - started)); } catch (ignore) {}
      }
    }

    function openTarget(mode, active) {
      if (mode === 'A') return DATABASES.A.mono;
      return active === DATABASES.B.a ? DATABASES.B.b : DATABASES.B.a;
    }

    function initialize(variant, mode, rows, callback) {
      var op, error;
      if ((variant !== 'A' && variant !== 'B') || mode !== variant || !isSize(rows)) {
        callback(fail('LAB_INPUT_INVALID'));
        return;
      }
      op = begin('initialize', callback);
      if (!op) return;
      inspect(op, function (inspectError, inventory) {
        if (!current(op)) return;
        if (inspectError) { finish(op, inspectError); return; }
        if (!inventory || inventory.state || inventory.pending ||
            !inventoryConsistent(inventory, null, false) ||
            inventory.logicalBytes > LIMITS.maxLogicalBytes) {
          finish(op, fail('LAB_RESTOCK_REQUIRED'));
          return;
        }
        var catalogId = 'phase6c2-' + variant + '-g0';
        var dbName = variant === 'A' ? DATABASES.A.mono : DATABASES.B.a;
        var source = { id: catalogId, rows: rows, cycle: 0,
          variant: variant, mode: mode, bootId: bootId };
        var dataBytes = estimateCatalogBytes(rows, catalogId, 0);
        if (dataBytes * 2 + LIMITS.controlReserveBytes > LIMITS.maxLogicalBytes) {
          finish(op, fail('LAB_SIZE_LIMIT'));
          return;
        }
        var writeStarted = now();
        var writeBatch = options.batchRows && LIMITS.batchProfiles.indexOf(options.batchRows) >= 0 ?
          options.batchRows : LIMITS.batchRows;
        storage.write(dbName, source, writeBatch, function (count, total) {
          if (operation === op && !op.done && !op.cancelled && options.onProgress) {
            options.onProgress('write', count, total || rows);
          }
        }, options.fault === 'write' || options.fault === 'quota' ? options.fault : '',
        op.id, function (writeError) {
          if (!current(op)) return;
          metric('Aufbau · Schreiben', writeStarted);
          if (writeError) { finish(op, writeError); return; }
          var verifyStarted = now();
          verify(dbName, catalogId, rows, 0, op.id, function (verifyError) {
            if (!current(op)) return;
            metric('Aufbau · Vollprüfung', verifyStarted);
            if (verifyError) { finish(op, verifyError); return; }
            var publishStarted = now();
            storage.publish({
              variant: variant, mode: mode, rows: rows, cycle: 0,
              active: { db: dbName, id: catalogId, cycle: 0 },
              inactive: null, catalogBytes: dataBytes,
              logicalBytes: dataBytes + LIMITS.controlReserveBytes,
              activeBytes: dataBytes,
              inactiveBytes: 0,
              restartProof: null, locked: false, publicationBoot: bootId
            }, function (publishError) {
              if (!current(op)) return;
              metric('Aufbau · Veröffentlichung', publishStarted);
              finish(op, publishError, publishError ? null : { phase: 'initialized', variant: variant });
            });
          });
        });
      });
    }

    function verify(dbName, id, rows, cycle, operationId, callback) {
      storage.verify(dbName, id, rows, cycle, operationId, function (count) {
        if (operation && operation.id === operationId && !operation.done &&
            !operation.cancelled && options.onProgress) {
          options.onProgress('verify', count, rows * 4 + groupCount(rows, 'live') +
            groupCount(rows, 'movies') + groupCount(rows, 'series') + 1);
        }
      }, function (error) {
        if (error) { callback(error); return; }
        callback(null);
      });
    }

    function exchange(variant, mode, rows, callback) {
      var op, fault;
      if ((variant !== 'A' && variant !== 'B') || mode !== variant || !isSize(rows)) {
        callback(fail('LAB_INPUT_INVALID'));
        return;
      }
      op = begin('exchange', callback);
      if (!op) return;
      inspect(op, function (error, inventory) {
        if (!current(op)) return;
        if (error) { finish(op, error); return; }
        var state = inventory && inventory.state;
        if (!state || inventory.pending || !inventoryConsistent(inventory, state, false) ||
            state.variant !== variant || state.mode !== mode ||
            state.rows !== rows || state.pending || state.locked || state.inactive) {
          finish(op, fail('LAB_STATE_NOT_READY'));
          return;
        }
        var dbName = mode === 'A' ? DATABASES.A.mono : openTarget(mode, state.active.db);
        var activeStarted = now();
        verify(state.active.db, state.active.id, rows, state.active.cycle, op.id, function (activeError) {
          if (!current(op)) return;
          metric('Wechsel · Ausgangsprüfung', activeStarted);
          if (activeError) { finish(op, activeError); return; }
          var cycle = state.cycle + 1;
          var catalogId = 'phase6c2-' + variant + '-g' + cycle;
          var source = { id: catalogId, rows: rows, cycle: cycle,
            variant: variant, mode: mode, bootId: bootId };
          var bytes = estimateCatalogBytes(rows, catalogId, cycle);
          if (inventory.logicalBytes + bytes > LIMITS.maxLogicalBytes) {
            finish(op, fail('LAB_SIZE_LIMIT'));
            return;
          }
          var writeStarted = now();
          var writeBatch = options.batchRows && LIMITS.batchProfiles.indexOf(options.batchRows) >= 0 ?
            options.batchRows : LIMITS.batchRows;
          storage.write(dbName, source, writeBatch, function (count, total) {
            if (operation === op && !op.done && !op.cancelled && options.onProgress) {
              options.onProgress('write', count, total || rows);
            }
          }, options.fault === 'write' || options.fault === 'quota' ? options.fault : '',
          op.id, function (writeError) {
            if (!current(op)) return;
            metric('Wechsel · Aufbau', writeStarted);
            if (writeError) { finish(op, writeError); return; }
            fault = inject(options.fault, 'verify');
            if (fault) { finish(op, fault); return; }
            var verifyStarted = now();
            verify(dbName, catalogId, rows, cycle, op.id, function (verifyError) {
              if (!current(op)) return;
              metric('Wechsel · Kandidatenprüfung', verifyStarted);
              if (verifyError) { finish(op, verifyError); return; }
              fault = inject(options.fault, 'beforePublish');
              if (fault) { finish(op, fault); return; }
              var next = {
                variant: variant, mode: mode, rows: rows, cycle: cycle,
                active: { db: dbName, id: catalogId, cycle: cycle },
                inactive: state.active,
                catalogBytes: state.catalogBytes + bytes,
                logicalBytes: state.logicalBytes + bytes,
                activeBytes: bytes,
                inactiveBytes: state.activeBytes,
                restartProof: null, locked: options.fault === 'afterPublish',
                publicationBoot: bootId
              };
              var publishStarted = now();
              storage.publish(next, function (publishError) {
                if (!current(op)) return;
                metric('Wechsel · Umschalten', publishStarted);
                if (publishError) { finish(op, publishError); return; }
                fault = inject(options.fault, 'afterPublish');
                if (fault) { finish(op, fault); return; }
                finish(op, null, { phase: 'published', state: next });
              });
            });
          }, typeof options.onWriteBatch === 'function' ? function (event) {
            if (operation === op && !op.done && !op.cancelled) {
              options.onWriteBatch(event);
            }
          } : null);
        });
      });
    }

    function checkpoint(callback) {
      var op = begin('checkpoint', callback);
      if (!op) return;
      inspect(op, function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
        if (error || inventory.pending || !state || !inventoryConsistent(inventory, state, false) ||
            state.locked || state.pending) {
          finish(op, error || fail('LAB_STATE_NOT_READY'));
          return;
        }
        state.restartProof = { checkpointBoot: bootId, activeId: state.active.id, confirmed: false };
        state.publicationBoot = bootId;
        storage.publish(state, function (publishError) {
          if (!current(op)) return;
          finish(op, publishError, publishError ? null : { phase: 'restart-checkpoint' });
        });
      });
    }

    function verifyRestart(callback) {
      var op = begin('restart-verify', callback);
      if (!op) return;
      inspect(op, function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
        if (!error && inventory && inventory.pending && inventory.pendingCandidate) {
          if (inventory.pendingCandidate.markerMissing && inventory.pendingCandidate.valid) {
            finish(op, fail('LAB_EMPTY_CONFIRM_REQUIRED'));
            return;
          }
          recoverCandidate(op, inventory, state);
          return;
        }
        if (!error && state && state.locked && state.cleanupPending &&
            state.cleanupPending.recoveryCandidate && state.recoveryCandidate &&
            state.cleanupBoot !== bootId) {
          recoverCandidateCleanup(op, inventory, state);
          return;
        }
        var recovering = state && state.locked &&
          ((state.publicationBoot && state.publicationBoot !== bootId) ||
            (state.cleanupPending && state.cleanupBoot && state.cleanupBoot !== bootId));
        var checkpointValid = state && state.active && state.restartProof &&
          state.restartProof.checkpointBoot !== bootId && state.restartProof.activeId === state.active.id;
        var cleanupRestart = state && state.retired && !state.active && state.inactive &&
          state.cleanupPending && state.cleanupBoot !== bootId;
        if (error || inventory.pending || !state ||
            !inventoryConsistent(inventory, state, !!(state.cleanupPending && recovering)) ||
            (!state.active && !cleanupRestart) ||
            (!recovering && !checkpointValid) ||
            (state.locked && !recovering) || state.pending) {
          finish(op, error || fail('LAB_RESTART_NOT_PROVEN'));
          return;
        }
        if (cleanupRestart) {
          storage.catalogPresence(state.inactive.db, state.inactive.id, function (presenceError, presence) {
            if (!current(op)) return;
            if (presenceError) { finish(op, presenceError); return; }
            if (presence.empty) {
              state = null;
              storage.publish(state, function (publishError) {
                if (!current(op)) return;
                finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-empty' });
              });
              return;
            }
            verify(state.inactive.db, state.inactive.id, state.rows, state.inactive.cycle, op.id, function (inactiveError) {
              if (!current(op)) return;
              if (inactiveError) { finish(op, inactiveError); return; }
              state.locked = false;
              state.cleanupPending = null;
              state.restartProof = { checkpointBoot: state.cleanupBoot, inactiveId: state.inactive.id, confirmed: true };
              storage.publish(state, function (publishError) {
                if (!current(op)) return;
                finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-retained' });
              });
            });
          });
          return;
        }
        verify(state.active.db, state.active.id, state.rows, state.active.cycle, op.id, function (activeError) {
          if (!current(op)) return;
          if (activeError) { finish(op, activeError); return; }
          if (!state.inactive) {
            state.locked = false;
            state.restartProof = {
              checkpointBoot: recovering ? state.publicationBoot : state.restartProof.checkpointBoot,
              activeId: state.active.id, confirmed: true
            };
            storage.publish(state, function (publishError) {
              if (!current(op)) return;
              finish(op, publishError, publishError ? null : { phase: 'restart-verified', inactiveVerified: false });
            });
            return;
          }
          verify(state.inactive.db, state.inactive.id, state.rows, state.inactive.cycle, op.id, function (inactiveError) {
            if (!current(op)) return;
            if (inactiveError && state.cleanupPending && recovering) {
              storage.catalogPresence(state.inactive.db, state.inactive.id, function (presenceError, presence) {
                if (!current(op)) return;
                if (presenceError || !presence.empty) {
                  finish(op, presenceError || inactiveError);
                  return;
                }
                state.catalogBytes = Math.max(0, state.catalogBytes - state.inactiveBytes);
                state.logicalBytes = state.catalogBytes + LIMITS.controlReserveBytes;
                state.inactive = null;
                state.inactiveBytes = 0;
                state.cleanupPending = null;
                state.locked = false;
                state.restartProof = { checkpointBoot: state.cleanupBoot, activeId: state.active.id, confirmed: true };
                storage.publish(state, function (publishError) {
                  if (!current(op)) return;
                  finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-empty' });
                });
              });
              return;
            }
            if (inactiveError) { finish(op, inactiveError); return; }
            state.locked = false;
            state.cleanupPending = null;
            state.restartProof = {
              checkpointBoot: recovering ? state.publicationBoot : state.restartProof.checkpointBoot,
              activeId: state.active.id, confirmed: true
            };
            storage.publish(state, function (publishError) {
              if (!current(op)) return;
              finish(op, publishError, publishError ? null : { phase: 'restart-verified', inactiveVerified: true });
            });
          });
        });
      });
    }

    function recoverCandidateCleanup(op, inventory, state) {
      var candidate = state.recoveryCandidate, summary = null, i;
      if (!candidate || state.cleanupPending.id !== candidate.id ||
          state.cleanupPending.db !== candidate.db ||
          !allowedCatalogName(state.mode, candidate.db)) {
        finish(op, fail('LAB_CLEANUP_RECOVERY_INVALID'));
        return;
      }
      for (i = 0; i < inventory.catalogs.length; i += 1) {
        if (inventory.catalogs[i].id === candidate.id &&
            inventory.catalogs[i].databases.length === 1 &&
            inventory.catalogs[i].databases[0] === candidate.db) summary = inventory.catalogs[i];
      }
      var baseInventory = {
        catalogs: inventory.catalogs.filter(function (catalog) { return catalog.id !== candidate.id; }),
        entries: inventory.entries - (summary ? summary.entries : 0),
        metadataRows: inventory.metadataRows - (summary ? summary.metadata : 0)
      };
      if (state.active) {
        if (!inventoryConsistent(baseInventory, state, false)) {
          finish(op, fail('LAB_CLEANUP_ACTIVE_INVENTORY_INVALID'));
          return;
        }
        verify(state.active.db, state.active.id, state.rows, state.active.cycle, op.id,
          function (activeError) {
            if (!current(op)) return;
            if (activeError) { finish(op, activeError); return; }
            settleCandidateCleanup();
          });
      } else {
        if (!inventoryConsistent(baseInventory, null, false)) {
          finish(op, fail('LAB_CLEANUP_INVENTORY_INVALID'));
          return;
        }
        settleCandidateCleanup();
      }
      function settleCandidateCleanup() {
        if (!summary) {
          storage.catalogPresence(candidate.db, candidate.id, function (presenceError, presence) {
            if (!current(op)) return;
            if (presenceError || !presence.empty) {
              finish(op, presenceError || fail('LAB_CLEANUP_ABSENCE_UNCONFIRMED'));
              return;
            }
            if (state.active) {
              state.recoveryCandidate = null;
              state.locked = false;
              state.cleanupPending = null;
              state.cleanupBoot = null;
              storage.publish(state, function (publishError) {
                if (!current(op)) return;
                finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-empty' });
              });
            } else {
              storage.publish(null, function (publishError) {
                if (!current(op)) return;
                finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-empty' });
              });
            }
          });
          return;
        }
        if (summary.entries !== candidate.committedRows ||
            summary.metadata !== candidate.metadataRows) {
          finish(op, fail('LAB_CLEANUP_PARTIAL_DELETE_UNKNOWN'));
          return;
        }
        var evidence = {
          valid: true,
          target: { id: candidate.id, db: candidate.db, cycle: candidate.cycle,
            count: candidate.rows, mode: state.mode, bootId: candidate.originBoot },
          marker: { owner: candidate.owner, id: candidate.id, db: candidate.db,
            cycle: candidate.cycle, expectedCount: candidate.expectedCount,
            committedCount: candidate.committedRows, status: candidate.status }
        };
        storage.verifyCandidate(evidence, op.id, null, function (candidateError) {
          if (!current(op)) return;
          if (candidateError) { finish(op, candidateError); return; }
          state.locked = false;
          state.cleanupPending = null;
          state.cleanupBoot = null;
          storage.publish(state, function (publishError) {
            if (!current(op)) return;
            finish(op, publishError, publishError ? null : { phase: 'cleanup-recovered-retained' });
          });
        });
      }
    }

    function recoverCandidate(op, inventory, state) {
      var evidence = inventory.pendingCandidate;
      var target = evidence && evidence.target;
      var marker = evidence && evidence.marker;
      var summary = null, i, baseInventory, expectedMetadata;
      if (!evidence.valid || !target || !marker || !target.db || !target.id ||
          target.owner !== storage.owner && target.owner !== undefined ||
          target.bootId === bootId || marker.cycle !== target.cycle ||
          marker.committedCount !== evidence.committedCount) {
        finish(op, fail('LAB_RECOVERY_EVIDENCE_INVALID'));
        return;
      }
      for (i = 0; i < inventory.catalogs.length; i += 1) {
        if (inventory.catalogs[i].id === target.id &&
            inventory.catalogs[i].databases.length === 1 &&
            inventory.catalogs[i].databases[0] === target.db) summary = inventory.catalogs[i];
      }
      expectedMetadata = 1 + groupCount(marker.expectedCount, 'live') +
        groupCount(marker.expectedCount, 'movies') + groupCount(marker.expectedCount, 'series');
      if ((!summary && (evidence.committedCount !== 0 || !evidence.valid)) ||
          (summary && (summary.entries !== evidence.committedCount ||
            summary.metadata > expectedMetadata)) ||
          !allowedCatalogName(target.mode, target.db) ||
          !isSize(marker.expectedCount) || target.count !== marker.expectedCount) {
        finish(op, fail('LAB_RECOVERY_INVENTORY_INVALID'));
        return;
      }
      baseInventory = {
        catalogs: inventory.catalogs.filter(function (catalog) { return catalog.id !== target.id; }),
        entries: inventory.entries - (summary ? summary.entries : 0),
        metadataRows: inventory.metadataRows - (summary ? summary.metadata : 0)
      };
      if (state) {
        if (state.active && state.active.id === target.id) {
          finish(op, fail('LAB_RECOVERY_TARGET_ACTIVE'));
          return;
        }
        if (!inventoryConsistent(baseInventory, state, false) || state.locked ||
            state.inactive || state.pending) {
          finish(op, fail('LAB_RECOVERY_ACTIVE_INVALID'));
          return;
        }
      } else if (!inventoryConsistent(baseInventory, null, false)) {
        finish(op, fail('LAB_RECOVERY_ORPHAN_INVENTORY'));
        return;
      }
      function verifyCandidateEvidence() {
        storage.verifyCandidate(evidence, op.id, function (count) {
          if (operation === op && !op.done && !op.cancelled && options.onProgress) options.onProgress('recovery-verify', count,
            evidence.committedCount * 2 + evidence.marker.expectedCount);
        }, function (candidateError) {
          if (!current(op)) return;
          if (candidateError) { finish(op, candidateError); return; }
          if (!state) {
            state = {
              variant: target.variant, mode: target.mode, rows: marker.expectedCount, cycle: target.cycle,
              active: null, inactive: null, catalogBytes: 0,
              logicalBytes: LIMITS.controlReserveBytes, activeBytes: 0, inactiveBytes: 0,
              retired: true, locked: false, restartProof: null
            };
          }
          state.recoveryCandidate = {
            db: target.db, id: target.id, cycle: target.cycle,
            rows: marker.expectedCount, committedRows: evidence.committedCount,
            metadataRows: summary ? summary.metadata : 0, certainty: 'readback-verified',
            owner: marker.owner, expectedCount: marker.expectedCount,
            status: marker.status, originBoot: target.bootId
          };
          state.locked = false;
          state.cleanupPending = null;
          state.cleanupBoot = null;
          state.restartProof = state.active ? {
            checkpointBoot: target.bootId, activeId: state.active.id, confirmed: true
          } : { checkpointBoot: target.bootId, inactiveId: target.id, confirmed: true };
          state.publicationBoot = bootId;
          storage.publish(state, function (publishError) {
            if (!current(op)) return;
            finish(op, publishError, publishError ? null : {
              phase: 'candidate-recovery-proven', committedRows: evidence.committedCount
            });
          });
        });
      }
      if (state && state.active) {
        verify(state.active.db, state.active.id, state.rows, state.active.cycle, op.id,
          function (activeError) {
            if (!current(op)) return;
            if (activeError) { finish(op, activeError); return; }
            verifyCandidateEvidence();
          });
      } else {
        verifyCandidateEvidence();
      }
    }

    function retire(callback) {
      var op = begin('retire', callback);
      if (!op) return;
      inspect(op, function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
        if (error || inventory.pending || !state || !state.active || state.inactive ||
            state.recoveryCandidate ||
            !state.restartProof || state.restartProof.confirmed !== true ||
            state.restartProof.activeId !== state.active.id || state.locked || state.pending) {
          finish(op, error || fail('LAB_RETIRE_NOT_AUTHORIZED'));
          return;
        }
        var oldActive = state.active;
        state.active = null;
        state.inactive = oldActive;
        state.inactiveBytes = state.activeBytes;
        state.retired = true;
        state.restartProof = {
          checkpointBoot: state.restartProof.checkpointBoot,
          inactiveId: oldActive.id,
          confirmed: true
        };
        storage.publish(state, function (publishError) {
          if (!current(op)) return;
          finish(op, publishError, publishError ? null : { phase: 'variant-retired' });
        });
      });
    }

    function emptyCandidateValid(inventory, target) {
      var evidence = inventory && inventory.pendingCandidate;
      var state = inventory && inventory.state;
      var expectedDb;
      if (!inventory || !inventory.pending || !evidence || !evidence.valid ||
          !evidence.markerMissing || !evidence.empty || evidence.marker ||
          JSON.stringify(evidence.target) !== JSON.stringify(target) ||
          !target || target.owner !== storage.owner || target.certainty !== 'writing' ||
          target.committedRows !== 0 || !isSize(target.count) ||
          (target.variant !== 'A' && target.variant !== 'B') || target.mode !== target.variant ||
          typeof target.bootId !== 'string' || !target.bootId || target.bootId === bootId ||
          typeof target.cycle !== 'number' || target.cycle < 0 ||
          Math.floor(target.cycle) !== target.cycle ||
          target.id !== 'phase6c2-' + target.variant + '-g' + target.cycle ||
          !inventoryConsistent(inventory, state, false)) return false;
      if (state) {
        if (!state.active || state.retired || state.locked || state.pending || state.inactive ||
            state.recoveryCandidate || state.variant !== target.variant || state.mode !== target.mode ||
            state.rows !== target.count || state.cycle + 1 !== target.cycle ||
            state.active.id === target.id || !allowedCatalogName(state.mode, state.active.db)) return false;
        expectedDb = state.mode === 'A' ? DATABASES.A.mono : openTarget(state.mode, state.active.db);
      } else {
        if (target.cycle !== 0) return false;
        expectedDb = target.mode === 'A' ? DATABASES.A.mono : DATABASES.B.a;
      }
      return target.db === expectedDb;
    }

    function clearEmptyPending(op, inventory, confirmed, expectedTarget) {
      var evidence = inventory && inventory.pendingCandidate;
      var target = evidence && evidence.target;
      var state = inventory && inventory.state;
      if (!confirmed || !expectedTarget || !target || expectedTarget.id !== target.id ||
          expectedTarget.db !== target.db || expectedTarget.cycle !== target.cycle ||
          !emptyCandidateValid(inventory, target) || !storage.clearEmptyCandidate) {
        finish(op, fail('LAB_DELETE_NOT_AUTHORIZED'));
        return;
      }
      function reinspect() {
        inspect(op, function (inspectError, fresh) {
          if (!current(op)) return;
          if (inspectError || !emptyCandidateValid(fresh, target) ||
              JSON.stringify(fresh.state || null) !== JSON.stringify(state || null)) {
            finish(op, inspectError || fail('LAB_RECOVERY_INVENTORY_INVALID'));
            return;
          }
          storage.clearEmptyCandidate(target, state, op.id, function (clearError) {
            if (!current(op)) return;
            finish(op, clearError, clearError ? null : { phase: 'empty-candidate-cleared' });
          });
        });
      }
      if (state) {
        verify(state.active.db, state.active.id, state.rows, state.active.cycle, op.id,
          function (activeError) {
            if (!current(op)) return;
            if (activeError) { finish(op, activeError); return; }
            reinspect();
          });
      } else {
        reinspect();
      }
    }

    function cleanup(confirmed, callback, expectedTarget) {
      var op = begin('cleanup', callback);
      if (!op) return;
      inspect(op, function (error, inventory) {
        if (!current(op)) return;
        if (!error && inventory && inventory.pending && inventory.pendingCandidate &&
            inventory.pendingCandidate.markerMissing) {
          clearEmptyPending(op, inventory, confirmed, expectedTarget);
          return;
        }
        var state = inventory && inventory.state;
        var recoveringCandidate = !!(state && state.recoveryCandidate);
        var recovery = state && state.recoveryCandidate;
        var proofMatches = state && state.restartProof && state.restartProof.confirmed === true &&
          (recoveringCandidate ?
            (state.active ? state.restartProof.activeId === state.active.id :
              state.restartProof.inactiveId === recovery.id) :
            (state.retired ? (!state.active && state.restartProof.inactiveId === state.inactive.id) :
              (state.active && state.restartProof.activeId === state.active.id)));
        var consistencyInventory = inventory;
        if (recoveringCandidate && inventory) {
          var candidateSummary = null;
          var candidateIndex;
          for (candidateIndex = 0; candidateIndex < inventory.catalogs.length; candidateIndex += 1) {
            if (inventory.catalogs[candidateIndex].id === recovery.id &&
                inventory.catalogs[candidateIndex].databases.length === 1 &&
                inventory.catalogs[candidateIndex].databases[0] === recovery.db) {
              candidateSummary = inventory.catalogs[candidateIndex];
            }
          }
          if (!candidateSummary || candidateSummary.entries !== recovery.committedRows ||
              candidateSummary.metadata !== recovery.metadataRows) {
            finish(op, fail('LAB_RECOVERY_INVENTORY_INVALID'));
            return;
          }
          consistencyInventory = {
            catalogs: inventory.catalogs.filter(function (catalog) { return catalog.id !== recovery.id; }),
            entries: inventory.entries - candidateSummary.entries,
            metadataRows: inventory.metadataRows - candidateSummary.metadata
          };
        }
        if (error || inventory.pending || !state ||
            !inventoryConsistent(consistencyInventory, state, false) ||
            !confirmed || (!state.inactive && !recoveringCandidate) || !proofMatches ||
            state.locked || state.pending) {
          finish(op, error || fail('LAB_DELETE_NOT_AUTHORIZED'));
          return;
        }
        var target = recoveringCandidate ? recovery : state.inactive;
        if ((expectedTarget && (target.db !== expectedTarget.db || target.id !== expectedTarget.id ||
            target.cycle !== expectedTarget.cycle)) || !allowedCatalogName(state.mode, target.db) ||
            (state.active && target.id === state.active.id) ||
            (state.mode === 'B' && state.active && target.db === state.active.db)) {
          finish(op, fail('LAB_DELETE_TARGET_INVALID'));
          return;
        }
        function removeAfterProof() {
          if (options.fault === 'cleanup') {
            finish(op, fail('SIMULATED_CLEANUP'));
            return;
          }
          beginRemoval();
        }
        function beginRemoval() {
          var locked = {};
          var key;
          for (key in state) if (Object.prototype.hasOwnProperty.call(state, key)) locked[key] = state[key];
          locked.locked = true;
          locked.cleanupPending = { db: target.db, id: target.id, cycle: target.cycle,
            recoveryCandidate: recoveringCandidate };
          locked.cleanupBoot = bootId;
          storage.publish(locked, function (lockError) {
            if (!current(op)) return;
            if (lockError) { finish(op, lockError); return; }
            var removeStarted = now();
            storage.remove(target.db, target.id, state.active, op.id, function (count, total) {
              if (operation === op && !op.done && !op.cancelled && options.onProgress) options.onProgress('cleanup', count, total);
            }, function (removeError) {
              if (!current(op)) return;
              if (!removeError && options.fault === 'cleanupAfterDelete') {
                metric('Bereinigung · Inaktiv prüfen/löschen', removeStarted);
                finish(op, fail('SIMULATED_CLEANUP_AFTER_DELETE'));
                return;
              }
              metric('Bereinigung · Inaktiv prüfen/löschen', removeStarted);
              if (removeError) { finish(op, removeError); return; }
              if (state.active) {
                verify(state.active.db, state.active.id, state.rows, state.active.cycle,
                  op.id, function (activeVerifyError) {
                    if (!current(op)) return;
                    if (activeVerifyError) { finish(op, activeVerifyError); return; }
                    finalizeCleanup();
                  });
                return;
              }
              finalizeCleanup();
              function finalizeCleanup() {
              if (recoveringCandidate && state.retired && !state.active) state = null;
              else if (recoveringCandidate) {
                state.recoveryCandidate = null;
                state.locked = false;
                state.cleanupPending = null;
                state.cleanupBoot = null;
              } else if (state.retired) state = null;
              else {
                state.inactive = null;
                state.catalogBytes = Math.max(0, state.catalogBytes - inventory.inactiveBytes);
                state.logicalBytes = state.catalogBytes + LIMITS.controlReserveBytes;
                state.activeBytes = state.active ? state.activeBytes : 0;
                state.inactiveBytes = 0;
                state.locked = false;
                state.cleanupPending = null;
                state.cleanupBoot = null;
              }
              storage.publish(state, function (publishError) {
                if (!current(op)) return;
                finish(op, publishError, publishError ? null : { phase: 'inactive-removed' });
              });
              }
            });
          });
        }
        if (recoveringCandidate) {
          var candidateEvidence = {
            valid: true,
            target: { id: recovery.id, db: recovery.db, cycle: recovery.cycle,
              count: recovery.rows, mode: state.mode, bootId: recovery.originBoot },
            marker: { owner: recovery.owner, id: recovery.id, db: recovery.db,
              cycle: recovery.cycle, expectedCount: recovery.expectedCount,
              committedCount: recovery.committedRows, status: recovery.status }
          };
          storage.verifyCandidate(candidateEvidence, op.id, function (count) {
            if (operation === op && !op.done && !op.cancelled && options.onProgress) options.onProgress('recovery-verify', count,
              recovery.committedRows * 2 + recovery.rows);
          }, function (evidenceError) {
            if (!current(op)) return;
            if (evidenceError) { finish(op, evidenceError); return; }
            removeAfterProof();
          });
          return;
        }
        removeAfterProof();
      });
    }

    function cancel() {
      if (!operation) return false;
      operation.cancelled = true;
      operation.cancelError = fail('LAB_CANCELLED');
      if (storage.cancel) storage.cancel(operation.id);
      return true;
    }

    return {
      initialize: initialize,
      exchange: exchange,
      checkpoint: checkpoint,
      verifyRestart: verifyRestart,
      retire: retire,
      cleanup: cleanup,
      cancel: cancel,
      bootId: bootId
    };
  }

  return {
    LIMITS: LIMITS,
    DATABASES: DATABASES,
    create: create,
    makeCatalog: makeCatalog,
    catalogRecord: catalogRecord,
    groupCount: groupCount,
    groupRecord: groupRecord,
    estimateCatalogBytes: estimateCatalogBytes,
    validateCatalog: validateCatalog,
    isSize: isSize,
    serializedBytes: serializedBytes,
    logicalCatalogBytes: logicalCatalogBytes,
    safeName: safeName,
    allowedCatalogName: allowedCatalogName
  };
}));
