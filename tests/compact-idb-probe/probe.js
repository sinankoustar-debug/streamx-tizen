/* Isolated native IndexedDB experiment. No production code or data. */
(function (root) {
  'use strict';
  var DB = 'streamx-compact-synthetic-lab-v1', WRITE = 250, READ = 250, AUDIT = 50, TIMEOUT = 60000, fenced = false;
  var types = ['live', 'movies', 'series'];
  function fail(code) { throw new Error(code); }
  function check(condition, code) { if (!condition) fail(code); }
  function field(s) { return s.length + ':' + s; }
  function identity(r) { return 'e1:' + field(r.type) + field(r.id) + field(r.url) + field(r.name) + field(r.group) + field(r.logo); }
  function groupId(r) { return 'g1:' + field(r.type) + field(r.group); }
  function fixture(n) {
    var source = n % 101 === 100 ? n - 1 : n, t = source % 3, k = Math.floor(source / 3);
    return { type: types[t], id: 'id-' + source, url: 'https://synthetic.invalid/stream/' + source,
      name: t === 2 ? 'Show ' + (k % 17) + ' S' + (1 + k % 4) + 'E' + (1 + k % 23) : 'Title ' + source,
      group: 'Group ' + (k % 7), logo: 'https://synthetic.invalid/logo/' + (k % 11),
      source: source, duplicateIndex: source === n ? 0 : 1 };
  }
  function production(g, n) {
    var r = fixture(n), o = { name:r.name, group:r.group, id:r.id, logo:r.logo, url:r.url, type:r.type,
      formatVersion:1, catalogId:g, sequence:n, duplicateIndex:r.duplicateIndex };
    o.stableId = identity(r) + ':' + r.duplicateIndex; o.groupId = groupId(r);
    o.searchName = r.name.toLowerCase(); o.searchGroup = r.group.toLowerCase();
    return o;
  }
  function compact(g, n) {
    var r = fixture(n);
    return { g:g, n:n, t:types.indexOf(r.type), d:Math.floor(r.source / 3) % 7,
      i:r.source + 1, o:r.duplicateIndex, name:r.name, id:r.id, url:r.url, logo:r.logo };
  }
  function group(g, t, d) { return { g:g, t:t, d:d, name:'Group ' + d }; }
  function ident(g, n) { var r = fixture(n); return { g:g, i:r.source + 1, value:identity(r) }; }
  function bytes(o) { return JSON.stringify(o).length * 2; }
  function safeName(e) { var n = e && e.name; return typeof n === 'string' && /^[A-Za-z0-9]+$/.test(n) ? n : 'Error'; }
  function open(done) {
    var request, finished = false, timer;
    function finish(e, db) {
      if (finished) { if (db) db.close(); return; }
      finished = true; clearTimeout(timer);
      if (e && e.name === 'TimeoutError') fenced = true;
      done(e, db);
    }
    try { request = indexedDB.open(DB, 1); } catch (e) { done(e); return; }
    timer = setTimeout(function () { var e = new Error('Open deadline exceeded; outcome uncertain; stop session'); e.name = 'TimeoutError'; finish(e); }, TIMEOUT);
    request.onupgradeneeded = function () {
      if (finished) { request.transaction.abort(); return; }
      var db = request.result, p = db.createObjectStore('production', { keyPath:['catalogId','sequence'] });
      p.createIndex('type', ['catalogId','type','sequence']);
      p.createIndex('group', ['catalogId','type','groupId','sequence']);
      p.createIndex('identity', ['catalogId','stableId'], { unique:true });
      var c = db.createObjectStore('compact', { keyPath:['g','n'] });
      c.createIndex('type', ['g','t','n']);
      c.createIndex('group', ['g','t','d','n']);
      c.createIndex('identity', ['g','i','o'], { unique:true });
      db.createObjectStore('groups', { keyPath:['g','t','d'] });
      var ids = db.createObjectStore('identities', { keyPath:['g','i'] });
      ids.createIndex('value', ['g','value'], { unique:true });
      db.createObjectStore('marker', { keyPath:'key' });
    };
    request.onerror = function () { finish(request.error || new Error('OpenError')); };
    request.onblocked = function () { fenced = true; finish(new Error('Blocked')); };
    request.onsuccess = function () { request.result.onversionchange = function () { request.result.close(); }; finish(null, request.result); };
  }
  function tx(db, stores, mode, action, done) {
    var transaction, cause, finished = false, timer;
    function finish(e) { if (!finished) { finished = true; clearTimeout(timer); done(e); } }
    try {
      transaction = db.transaction(stores, mode);
      timer = setTimeout(function () {
        var e = new Error('Transaction deadline exceeded; outcome uncertain; stop session');
        e.name = 'TimeoutError'; fenced = true;
        try { transaction.abort(); } catch (ignored) {}
        db.close(); finish(e);
      }, TIMEOUT);
      transaction.oncomplete = function () { finish(null); };
      transaction.onabort = function () {
        var error = cause || transaction.error;
        if (!error) { error = new Error('Transaction aborted'); error.name = 'AbortError'; }
        finish(error);
      };
      transaction.onerror = function () { cause = transaction.error || cause; };
      action(transaction, function (e) { cause = e; try { transaction.abort(); } catch (ignored) { finish(e); } });
    } catch (e) {
      cause = e;
      if (transaction) { try { transaction.abort(); } catch (ignored) { finish(e); } }
      else finish(e);
    }
  }
  function later(fn) { setTimeout(fn, 0); }
  function append(db, g, size, mode, done) {
    var start = 0, logical = 0;
    function batch() {
      var end = Math.min(start + WRITE, size);
      tx(db, mode === 'production' ? ['production'] : ['compact','groups','identities'], 'readwrite', function (t) {
        var i, r, o;
        if (mode === 'compact' && start === 0) {
          for (i = 0; i < 21; i += 1) { o = group(g, Math.floor(i / 7), i % 7); t.objectStore('groups').add(o); logical += bytes(o); }
        }
        for (i = start; i < end; i += 1) {
          r = mode === 'production' ? production(g, i) : compact(g, i);
          t.objectStore(mode).add(r); logical += bytes(r);
          if (mode === 'compact' && r.o === 0) { o = ident(g, i); t.objectStore('identities').add(o); logical += bytes(o); }
        }
      }, function (e) {
        if (e) { done(e); return; }
        start = end;
        if (start < size) later(batch); else done(null, logical);
      });
    }
    batch();
  }
  function scan(db, store, index, range, batchSize, visit, done) {
    var last = null, count = 0;
    function page() {
      var seen = 0, nextLast = null;
      tx(db, [store], 'readonly', function (t, abort) {
        var source = t.objectStore(store), request;
        if (index) source = source.index(index);
        request = source.openCursor(last === null ? range : IDBKeyRange.bound(last, range.upper, true, range.upperOpen));
        request.onsuccess = function () {
          var cursor = request.result;
          if (!cursor || seen === batchSize) return;
          try { visit(cursor.value, count, cursor.key); } catch (e) { abort(e); return; }
          count += 1; seen += 1; nextLast = cursor.key; cursor.continue();
        };
      }, function (e) {
        if (e) { done(e); return; }
        if (seen === batchSize) { last = nextLast; later(page); } else done(null, count);
      });
    }
    page();
  }
  function range(g) { return IDBKeyRange.bound([g], [g, []], false, true); }
  function expected(mode, g, n) { return mode === 'production' ? production(g, n) : compact(g, n); }
  function verify(db, g, size, mode, batchSize, done) {
    scan(db, mode, null, range(g), batchSize, function (r, n) {
      check(n < size && JSON.stringify(r) === JSON.stringify(expected(mode, g, n)), 'RecordMismatch');
    }, function (e, count) {
      if (!e && count !== size) e = new Error('CountMismatch');
      done(e);
    });
  }
  function semantic(db, g, size, mode, done) {
    var tests = [], t, d, i;
    for (t = 0; t < 3; t += 1) {
      tests.push({ index:'type', t:t, d:null });
      for (d = 0; d < 7; d += 1) tests.push({ index:'group', t:t, d:d });
    }
    function run() {
      if (!tests.length) { done(null); return; }
      var test = tests.shift(), prefix = mode === 'production' ?
        [g, types[test.t]] : [g, test.t];
      if (test.d !== null) prefix.push(mode === 'production' ? groupId({type:types[test.t],group:'Group ' + test.d}) : test.d);
      var upper = prefix.concat([[]]), lower = prefix, expect = [], actualSearch = [], expectedSearch = [], actualSeries = [], expectedSeries = [];
      function project(r, sequence, searchRows, seriesRows) {
        var name = r.name, groupName = r.group, match;
        if (name.toLowerCase().indexOf('show 1') >= 0 || groupName.toLowerCase().indexOf('show 1') >= 0) searchRows.push(sequence);
        if (name.toLowerCase().indexOf('group 1') >= 0 || groupName.toLowerCase().indexOf('group 1') >= 0) searchRows.push(sequence + size);
        if (r.type === 'series') {
          match = /^(.*?) S(\d+)E(\d+)$/.exec(name);
          if (match) seriesRows.push([groupName, match[1].toLowerCase(), Number(match[2]), Number(match[3]), sequence]);
        }
      }
      function sortSeries(a, b) { return a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2]-b[2] || a[3]-b[3] || a[4]-b[4]; }
      for (i = 0; i < size; i += 1) {
        var f = fixture(i);
        if (f.type === types[test.t] && (test.d === null || f.group === 'Group ' + test.d)) {
          expect.push(i); project(f, i, expectedSearch, expectedSeries);
        }
      }
      scan(db, mode, test.index, IDBKeyRange.bound(lower, upper, false, true), READ, function (r, n) {
        var seq = mode === 'production' ? r.sequence : r.n;
        check(seq === expect[n], 'IndexOrderMismatch');
        check(JSON.stringify(r) === JSON.stringify(expected(mode, g, seq)), 'IndexRecordMismatch');
        project(mode === 'production' ? r : {name:r.name, group:'Group ' + r.d, type:types[r.t]}, seq, actualSearch, actualSeries);
      }, function (e, count) {
        actualSeries.sort(sortSeries); expectedSeries.sort(sortSeries);
        if (!e && (count !== expect.length || JSON.stringify(actualSearch) !== JSON.stringify(expectedSearch) ||
            JSON.stringify(actualSeries) !== JSON.stringify(expectedSeries))) e = new Error('SemanticMismatch');
        if (e) done(e); else later(run);
      });
    }
    run();
  }
  function dictionaries(db, g, size, done) {
    scan(db, 'groups', null, range(g), AUDIT, function (r, n) {
      check(JSON.stringify(r) === JSON.stringify(group(g, Math.floor(n / 7), n % 7)), 'GroupDictionaryMismatch');
    }, function (e, count) {
      if (e || count !== 21) { done(e || new Error('GroupDictionaryCount')); return; }
      var next = 0;
      scan(db, 'identities', null, range(g), AUDIT, function (r) {
        while (next < size && fixture(next).duplicateIndex) next += 1;
        check(next < size && JSON.stringify(r) === JSON.stringify(ident(g, next)), 'IdentityDictionaryMismatch');
        next += 1;
      }, function (err, total) {
        if (!err && total !== size - Math.floor(size / 101)) err = new Error('IdentityDictionaryCount');
        done(err);
      });
    });
  }
  function rollback(db, done) {
    tx(db, ['marker'], 'readwrite', function (t) { t.objectStore('marker').put({key:'rollback', value:1}); t.abort(); }, function (e) {
      if (!e || safeName(e) !== 'AbortError') { done(new Error('AbortNotObserved')); return; }
      var result;
      tx(db, ['marker'], 'readonly', function (t) { var r = t.objectStore('marker').get('rollback'); r.onsuccess = function () { result = r.result; }; },
        function (error) { done(error || (result ? new Error('RollbackFailed') : null)); });
    });
  }
  function constraint(db, done) {
    tx(db, ['marker','identities'], 'readwrite', function (t) {
      t.objectStore('marker').put({key:'constraint', value:1});
      t.objectStore('identities').add({g:'failure-test', i:1, value:'same'});
      t.objectStore('identities').add({g:'failure-test', i:2, value:'same'});
    }, function (e) {
      if (!e || safeName(e) !== 'ConstraintError') { done(new Error('ConstraintNotObserved')); return; }
      var marker, identity;
      tx(db, ['marker','identities'], 'readonly', function (t) {
        var a = t.objectStore('marker').get('constraint'), b = t.objectStore('identities').get(['failure-test',1]);
        a.onsuccess = function () { marker = a.result; }; b.onsuccess = function () { identity = b.result; };
      }, function (err) { done(err || (marker || identity ? new Error('ConstraintRollbackFailed') : null)); });
    });
  }
  function remove(db, g, store, done) {
    function page() {
      var count = 0;
      tx(db, [store], 'readwrite', function (t) {
        var r = t.objectStore(store).openCursor(range(g));
        r.onsuccess = function () { var c = r.result; if (!c || count === WRITE) return; c.delete(); count += 1; c.continue(); };
      }, function (e) { if (e) done(e); else if (count === WRITE) later(page); else done(null); });
    }
    page();
  }
  function run(size, report, done) {
    if (fenced) { done(new Error('FencedStopSession')); return; }
    if ([2000,10000,50000].indexOf(size) < 0) { done(new Error('InvalidSize')); return; }
    var db, modes = ['production','compact'], mi = 0, logical = {}, timings = {}, started = Date.now();
    function phase(label, work, next) {
      var start = Date.now();
      work(function (e, value) { timings[label] = Date.now() - start; if (e) { end(e); return; } if (value !== undefined) logical[label] = value; next(); });
    }
    function end(e) { if (db) db.close(); done(e, { size:size, timingsMs:timings, logicalBytes:logical, totalMs:Date.now()-started }); }
    open(function (e, connection) {
      if (e) { end(e); return; } db = connection;
      phase('rollback', function (cb) { rollback(db, cb); }, function () {
        phase('constraint-rollback', function (cb) { constraint(db, cb); }, nextMode);
      });
    });
    function nextMode() {
      if (mi === modes.length) { end(null); return; }
      var mode = modes[mi++], first = mode + '-a', second = mode + '-b';
      report('Running ' + mode);
      phase(mode+'-append-a', function (cb) { append(db, first, size, mode, cb); }, function () {
        phase(mode+'-read', function (cb) { verify(db, first, size, mode, READ, cb); }, function () {
          phase(mode+'-audit', function (cb) { verify(db, first, size, mode, AUDIT, cb); }, function () {
            phase(mode+'-semantic', function (cb) { semantic(db, first, size, mode, cb); }, function () {
              phase(mode+'-identity-index', function (cb) {
                scan(db, mode, 'identity', range(first), READ, function (r) {
                  var seq = mode === 'production' ? r.sequence : r.n;
                  check(seq >= 0 && seq < size && JSON.stringify(r) === JSON.stringify(expected(mode, first, seq)), 'IdentityIndexMismatch');
                }, function (e, count) { cb(e || (count !== size ? new Error('IdentityIndexCount') : null)); });
              }, function () { phase(mode+'-dictionary', function (cb) { if (mode === 'compact') dictionaries(db, first, size, cb); else cb(null); }, function () {
                phase(mode+'-append-b', function (cb) { append(db, second, size, mode, cb); }, function () {
                  logical[mode+'-two-generation-peak'] = logical[mode+'-append-a'] + logical[mode+'-append-b'];
                  phase(mode+'-reopen-verify-b', function (cb) {
                    db.close(); db = null;
                    open(function (e, connection) {
                      if (e) { cb(e); return; }
                      db = connection; verify(db, second, size, mode, AUDIT, cb);
                    });
                  }, function () {
                    if (mode !== 'compact') { nextMode(); return; }
                    phase(mode+'-dictionary-b', function (cb) { dictionaries(db, second, size, cb); }, nextMode);
                  }); });
                });
              });
            });
          });
        });
      });
    }
  }
  function cleanup(done) {
    if (fenced) { done(new Error('FencedStopSession')); return; }
    var jobs = [['production-a','production'],['production-b','production'],
      ['compact-a','compact'],['compact-b','compact'],['compact-a','groups'],['compact-b','groups'],
      ['compact-a','identities'],['compact-b','identities']], start = Date.now(), db;
    open(function (e, connection) {
      if (e) { done(e); return; }
      db = connection;
      function step() {
        var job = jobs.shift();
        if (!job) { db.close(); done(null, {cleanupMs:Date.now()-start}); return; }
        remove(db, job[0], job[1], function (error) { if (error) { db.close(); done(error); } else step(); });
      }
      step();
    });
  }
  function destroy(done) {
    var request, finished = false, timer;
    if (fenced) { done(new Error('FencedStopSession')); return; }
    function finish(e) { if (!finished) { finished = true; clearTimeout(timer); done(e); } }
    try { request = indexedDB.deleteDatabase(DB); } catch (e) { done(e); return; }
    timer = setTimeout(function () { fenced = true; var e = new Error('Delete outcome uncertain; stop session'); e.name = 'TimeoutError'; finish(e); }, TIMEOUT);
    request.onsuccess = function () { finish(null); };
    request.onerror = function () { finish(request.error || new Error('DeleteError')); };
    request.onblocked = function () { fenced = true; finish(new Error('Blocked')); };
  }
  root.CompactLab = { run:run, cleanup:cleanup, destroy:destroy, fixture:fixture, production:production, compact:compact, database:DB };
}(this));
