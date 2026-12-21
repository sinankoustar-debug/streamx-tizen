(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Phase6C1Core = factory();
}(this, function () {
  'use strict';
  var LIMITS = {
    defaultRows: 30,
    maxRows: 240,
    batchRows: 10,
    maxLogicalBytes: 1048576,
    controlReserveBytes: 32768,
    maxRunMs: 60000,
    formatVersion: 1
  };
  var DATABASES = {
    control: 'sx6c1ab-control-v1',
    A: { mono: 'sx6c1ab-mono-v1' },
    B: { a: 'sx6c1ab-slot-a-v1', b: 'sx6c1ab-slot-b-v1' }
  };
  var TYPES = ['live', 'movies', 'series'];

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

  function makeCatalog(rows, catalogId, cycle) {
    if (!isSize(rows) || typeof catalogId !== 'string' || !catalogId ||
        typeof cycle !== 'number' || cycle < 0 || Math.floor(cycle) !== cycle) {
      throw fail('LAB_INPUT_INVALID');
    }
    var records = [];
    var i, type, group, record;
    for (i = 0; i < rows; i += 1) {
      type = TYPES[i % TYPES.length];
      group = type === 'live' ? 'Gruppe ' + (1 + Math.floor(i / 9)) :
        (type === 'movies' ? 'Filmgenre ' + (1 + Math.floor(i / 12)) :
          'Serie ' + (1 + Math.floor(i / 15)));
      record = {
        formatVersion: LIMITS.formatVersion,
        catalogId: catalogId,
        sequence: i,
        type: type,
        id: 'synthetic-' + type + '-' + i,
        name: (cycle % 2 ? 'Kandidat ' : 'Bestand ') + type + ' ' + (i + 1),
        group: group,
        logo: '',
        url: 'synthetic://phase-6c1/' + cycle + '/' + type + '/' + i,
        duplicateIndex: 0
      };
      record.stableId = identity(record) + ':0';
      record.groupId = groupId(type, group);
      record.searchName = record.name.toLowerCase();
      record.searchGroup = group.toLowerCase();
      records.push(record);
    }
    return records;
  }

  function isSize(rows) {
    return typeof rows === 'number' && rows >= 30 && rows <= LIMITS.maxRows &&
      Math.floor(rows) === rows && rows % 30 === 0;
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
    var expected = [], actual, ids = Object.create(null), i, ref, expectedData, groups = Object.create(null), groupCount;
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
      expectedData = makeCatalog(state.rows, ref.id, ref.cycle);
      groups = {};
      for (var rowAt = 0; rowAt < expectedData.length; rowAt += 1) {
        groups[expectedData[rowAt].groupId] = true;
      }
      groupCount = Object.keys(groups).length;
      if (actual.entries !== state.rows || actual.metadata !== groupCount + 1) return false;
      present += 1;
      expectedEntries += state.rows;
      expectedMetadata += groupCount + 1;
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
    var serial = 0;

    function begin(label, callback) {
      if (operation) { callback(fail('LAB_BUSY')); return null; }
      serial += 1;
      operation = { id: serial, label: label, start: now(), callback: callback, timer: null, done: false };
      operation.timer = schedule(function () {
        if (!operation || operation.done) return;
        if (storage.cancel) storage.cancel(operation.id);
        finish(operation, fail('LAB_TIME_LIMIT'));
      }, LIMITS.maxRunMs);
      return operation;
    }

    function finish(op, error, result) {
      if (!op || op.done || operation !== op) return;
      op.done = true;
      unschedule(op.timer);
      operation = null;
      op.callback(error || null, result || null, now() - op.start);
    }

    function current(op) { return operation === op && !op.done; }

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
      storage.inspect(function (inspectError, inventory) {
        if (!current(op)) return;
        if (inspectError) { finish(op, inspectError); return; }
        if (!inventory || inventory.state || inventory.pending ||
            !inventoryConsistent(inventory, null, false) ||
            inventory.logicalBytes > LIMITS.maxLogicalBytes) {
          finish(op, fail('LAB_RESTOCK_REQUIRED'));
          return;
        }
        var catalogId = 'phase6c1-' + variant + '-g0';
        var dbName = variant === 'A' ? DATABASES.A.mono : DATABASES.B.a;
        var records = makeCatalog(rows, catalogId, 0);
        var dataBytes = logicalCatalogBytes(records);
        if (dataBytes * 2 + LIMITS.controlReserveBytes > LIMITS.maxLogicalBytes) {
          finish(op, fail('LAB_SIZE_LIMIT'));
          return;
        }
        var writeStarted = now();
        storage.write(dbName, records, LIMITS.batchRows, function (count) {
          if (current(op) && options.onProgress) options.onProgress('write', count, rows);
        }, options.fault === 'write' || options.fault === 'quota' ? options.fault : '',
        op.id, function (writeError) {
          if (!current(op)) return;
          metric('Aufbau · Schreiben', writeStarted);
          if (writeError) { finish(op, writeError); return; }
          var verifyStarted = now();
          verify(dbName, catalogId, rows, 0, function (verifyError) {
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

    function verify(dbName, id, rows, cycle, callback) {
      storage.verify(dbName, id, rows, function (error, records) {
        if (error) { callback(error); return; }
        if (!validateCatalog(records, rows, id, cycle)) {
          callback(fail('LAB_CONTENT_INVALID'));
          return;
        }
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
      storage.inspect(function (error, inventory) {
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
        verify(state.active.db, state.active.id, rows, state.active.cycle, function (activeError) {
          if (!current(op)) return;
          metric('Wechsel · Ausgangsprüfung', activeStarted);
          if (activeError) { finish(op, activeError); return; }
          var cycle = state.cycle + 1;
          var catalogId = 'phase6c1-' + variant + '-g' + cycle;
          var records = makeCatalog(rows, catalogId, cycle);
          var bytes = logicalCatalogBytes(records);
          if (inventory.logicalBytes + bytes > LIMITS.maxLogicalBytes) {
            finish(op, fail('LAB_SIZE_LIMIT'));
            return;
          }
          var writeStarted = now();
          storage.write(dbName, records, LIMITS.batchRows, function (count) {
            if (current(op) && options.onProgress) options.onProgress('write', count, rows);
          }, options.fault === 'write' || options.fault === 'quota' ? options.fault : '',
          op.id, function (writeError) {
            if (!current(op)) return;
            metric('Wechsel · Aufbau', writeStarted);
            if (writeError) { finish(op, writeError); return; }
            fault = inject(options.fault, 'verify');
            if (fault) { finish(op, fault); return; }
            var verifyStarted = now();
            verify(dbName, catalogId, rows, cycle, function (verifyError) {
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
          });
        });
      });
    }

    function checkpoint(callback) {
      var op = begin('checkpoint', callback);
      if (!op) return;
      storage.inspect(function (error, inventory) {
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
      storage.inspect(function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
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
            verify(state.inactive.db, state.inactive.id, state.rows, state.inactive.cycle, function (inactiveError) {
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
        verify(state.active.db, state.active.id, state.rows, state.active.cycle, function (activeError) {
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
          verify(state.inactive.db, state.inactive.id, state.rows, state.inactive.cycle, function (inactiveError) {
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

    function retire(callback) {
      var op = begin('retire', callback);
      if (!op) return;
      storage.inspect(function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
        if (error || inventory.pending || !state || !state.active || state.inactive ||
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

    function cleanup(confirmed, callback, expectedTarget) {
      var op = begin('cleanup', callback);
      if (!op) return;
      storage.inspect(function (error, inventory) {
        if (!current(op)) return;
        var state = inventory && inventory.state;
        var proofMatches = state && state.restartProof && state.restartProof.confirmed === true &&
          (state.retired ? (!state.active && state.restartProof.inactiveId === state.inactive.id) :
            (state.active && state.restartProof.activeId === state.active.id));
        if (error || inventory.pending || !state || !inventoryConsistent(inventory, state, false) ||
            !confirmed || !state.inactive || !proofMatches ||
            state.locked || state.pending) {
          finish(op, error || fail('LAB_DELETE_NOT_AUTHORIZED'));
          return;
        }
        var target = state.inactive;
        if ((expectedTarget && (target.db !== expectedTarget.db || target.id !== expectedTarget.id ||
            target.cycle !== expectedTarget.cycle)) || !allowedCatalogName(state.mode, target.db) ||
            (state.active && target.id === state.active.id) ||
            (state.mode === 'B' && state.active && target.db === state.active.db)) {
          finish(op, fail('LAB_DELETE_TARGET_INVALID'));
          return;
        }
        if (options.fault === 'cleanup') {
          finish(op, fail('SIMULATED_CLEANUP'));
          return;
        }
        var locked = {};
        var key;
        for (key in state) if (Object.prototype.hasOwnProperty.call(state, key)) locked[key] = state[key];
        locked.locked = true;
        locked.cleanupPending = { db: target.db, id: target.id };
        locked.cleanupBoot = bootId;
        storage.publish(locked, function (lockError) {
          if (!current(op)) return;
          if (lockError) { finish(op, lockError); return; }
          var removeStarted = now();
          storage.remove(target.db, target.id, state.active, function (removeError) {
            if (!current(op)) return;
            if (!removeError && options.fault === 'cleanupAfterDelete') {
              metric('Bereinigung · Inaktiv prüfen/löschen', removeStarted);
              finish(op, fail('SIMULATED_CLEANUP_AFTER_DELETE'));
              return;
            }
            metric('Bereinigung · Inaktiv prüfen/löschen', removeStarted);
            if (removeError) { finish(op, removeError); return; }
            if (state.retired) state = null;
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
          });
        });
      });
    }

    function cancel() {
      if (!operation) return false;
      if (storage.cancel) storage.cancel(operation.id);
      finish(operation, fail('LAB_CANCELLED'));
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
    validateCatalog: validateCatalog,
    isSize: isSize,
    serializedBytes: serializedBytes,
    logicalCatalogBytes: logicalCatalogBytes,
    safeName: safeName,
    allowedCatalogName: allowedCatalogName
  };
}));
