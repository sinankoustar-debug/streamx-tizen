/* Isolated native IndexedDB experiment. No production code or data. */
(function (root) {
  'use strict';
  var DB = 'streamx-compact-synthetic-lab-v2', WRITE = 250, READ = 250, AUDIT = 50, TIMEOUT = 60000, fenced = false;
  var types = ['live', 'movies', 'series'];
  function fail(code) { throw new Error(code); }
  function check(condition, code) { if (!condition) fail(code); }
  function field(s) { return s.length + ':' + s; }
  function identity(r) { return 'e1:' + field(r.type) + field(r.id) + field(r.url) + field(r.name) + field(r.group) + field(r.logo); }
  function groupId(r) { return 'g1:' + field(r.type) + field(r.group); }
  function fixture(n) {
    var source = n % 101 === 100 ? n - 1 : n, t = source % 3, k = Math.floor(source / 3);
    return { type: types[t], id: 'id-' + source, url: 'https://synthetic.invalid/live/subscriber-placeholder/playlist-token-placeholder/stream/' + source + '/index.m3u8',
      name: t === 2 ? 'Show ' + (k % 17) + ' S' + (1 + k % 4) + 'E' + (1 + k % 23) : 'Title ' + source,
      group: 'Group ' + (k % 7), logo: 'https://synthetic.invalid/assets/provider/placeholder/channel-logos/' + (k % 11) + '/logo-large.png',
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
  function group(g, t, d, first, count) { return { g:g, t:t, d:d, name:'Group ' + d, first:first, count:count }; }
  function productionGroup(g, t, d, first, count) {
    var name = 'Group ' + d;
    return { key:g + ':group:' + t + ':' + d, catalogId:g, type:types[t], groupId:groupId({type:types[t],group:name}),
      name:name, firstSequence:first, count:count };
  }
  function groupCounts(size) {
    var groups = [], i, f, t, d, pos;
    for (i = 0; i < size; i += 1) {
      f = fixture(i); t = types.indexOf(f.type); d = Math.floor(f.source / 3) % 7; pos = t * 7 + d;
      if (!groups[pos]) groups[pos] = {first:i, count:0};
      groups[pos].count += 1;
    }
    return groups;
  }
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
      var groups = db.createObjectStore('groups', { keyPath:['g','t','d'] });
      groups.createIndex('byOrder', ['g','t','first'], {unique:true});
      groups.createIndex('byCatalog', 'g');
      var meta = db.createObjectStore('productionMeta', {keyPath:'key'});
      meta.createIndex('byGroupOrder', ['catalogId','type','firstSequence'], {unique:true});
      meta.createIndex('byCatalog', 'catalogId');
      db.createObjectStore('types', {keyPath:['g','t']});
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
    var start = 0, logical = {values:0,primaryKeys:0,indexKeys:0,total:0}, counts = groupCounts(size);
    function account(value, key, indexes) {
      var i;
      logical.values += bytes(value);
      logical.primaryKeys += bytes(key);
      for (i = 0; i < indexes.length; i += 1) logical.indexKeys += bytes(indexes[i]) + bytes(key);
      logical.total = logical.values + logical.primaryKeys + logical.indexKeys;
    }
    function batch() {
      var end = Math.min(start + WRITE, size);
      tx(db, mode === 'production' ? ['production','productionMeta','marker'] : ['compact','groups','identities','types','marker'], 'readwrite', function (t) {
        var i, r, o, k, v, p;
        if (start === 0) {
          o = {key:'generation:' + g, catalogId:g, count:size, formatVersion:1};
          t.objectStore('marker').add(o); account(o, o.key, []);
          for (i = 0; i < 21; i += 1) {
            k = Math.floor(i / 7); v = i % 7; p = counts[i];
            if (!p) continue;
            if (mode === 'compact') {
              o = group(g, k, v, p.first, p.count); t.objectStore('groups').add(o);
              account(o, [g,k,v], [[g,k,p.first],g]);
            } else {
              o = productionGroup(g, k, v, p.first, p.count); t.objectStore('productionMeta').add(o);
              account(o, o.key, [[g,types[k],p.first],g]);
            }
          }
          if (mode === 'compact') for (i = 0; i < types.length; i += 1) {
            o = {g:g,t:i,value:types[i]}; t.objectStore('types').add(o); account(o, [g,i], []);
          }
        }
        for (i = start; i < end; i += 1) {
          r = mode === 'production' ? production(g, i) : compact(g, i);
          t.objectStore(mode).add(r);
          if (mode === 'production') account(r, [g,i], [[g,r.type,i],[g,r.type,r.groupId,i],[g,r.stableId]]);
          else account(r, [g,i], [[g,r.t,i],[g,r.t,r.d,i],[g,r.i,r.o]]);
          if (mode === 'compact' && r.o === 0) {
            o = ident(g, i); t.objectStore('identities').add(o); account(o, [g,o.i], [[g,o.value]]);
          }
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
  function firstPage(db, g, size, mode, groupOnly, done) {
    var pending = 0, actual = [], expectedRows = [], i, f;
    for (i = 0; i < size && expectedRows.length < 50; i += 1) {
      f = fixture(i);
      if (f.type === 'live' && (!groupOnly || f.group === 'Group 0')) expectedRows.push(i);
    }
    tx(db, [mode], 'readonly', function (t, abort) {
      var prefix = mode === 'production' ? [g,'live'] : [g,0];
      if (groupOnly) prefix.push(mode === 'production' ? groupId({type:'live',group:'Group 0'}) : 0);
      var request = t.objectStore(mode).index(groupOnly ? 'group' : 'type').openCursor(IDBKeyRange.bound(prefix, prefix.concat([[]]), false, true));
      request.onsuccess = function () {
        var c = request.result, r, n;
        if (!c || actual.length === 50) return;
        r = c.value; n = mode === 'production' ? r.sequence : r.n;
        try { check(JSON.stringify(r) === JSON.stringify(expected(mode, g, n)), 'FirstPageRecord'); }
        catch (e) { abort(e); return; }
        actual.push(n); pending += 1; c.continue();
      };
    }, function (e) {
      if (!e && (pending !== expectedRows.length || JSON.stringify(actual) !== JSON.stringify(expectedRows))) e = new Error('FirstPageMismatch');
      done(e);
    });
  }
  function lookupIdentities(db, g, size, done) {
    var samples = [0, 99, 100, Math.floor(size / 2), size - 1], i = 0;
    function next() {
      if (i === samples.length) {
        var missing;
        tx(db, ['identities'], 'readonly', function (t) {
          var request = t.objectStore('identities').index('value').get([g,'e1:not-a-valid-identity']);
          request.onsuccess = function () { missing = request.result; };
        }, function (e) { done(e || (missing ? new Error('UnexpectedIdentity') : null)); });
        return;
      }
      var n = samples[i++], f = fixture(n), found, row;
      tx(db, ['identities','compact'], 'readonly', function (t) {
        var a = t.objectStore('identities').index('value').get([g,identity(f)]);
        a.onsuccess = function () {
          found = a.result;
          if (!found) return;
          var b = t.objectStore('compact').index('identity').get([g,found.i,f.duplicateIndex]);
          b.onsuccess = function () { row = b.result; };
        };
      }, function (e) {
        if (!e && (!found || found.value !== identity(f) || found.i !== f.source + 1 ||
          !row || row.n !== n || JSON.stringify(row) !== JSON.stringify(compact(g,n)))) e = new Error('IdentityLookupMismatch');
        if (e) done(e); else next();
      });
    }
    next();
  }
  function verifyMetadata(db, g, size, mode, done) {
    var counts = groupCounts(size), checked = 0, expectedCount = 1 + 21 + (mode === 'compact' ? 3 : 0);
    var stores = mode === 'compact' ? ['marker','groups','types'] : ['marker','productionMeta'];
    tx(db, stores, 'readonly', function (t, abort) {
      function expect(request, value) {
        request.onsuccess = function () {
          try { check(JSON.stringify(request.result) === JSON.stringify(value), 'MetadataMismatch'); checked += 1; }
          catch (e) { abort(e); }
        };
      }
      expect(t.objectStore('marker').get('generation:' + g), {key:'generation:' + g,catalogId:g,count:size,formatVersion:1});
      counts.forEach(function (item, i) {
        var type = Math.floor(i / 7), id = i % 7, record;
        if (mode === 'compact') {
          record = group(g, type, id, item.first, item.count);
          expect(t.objectStore('groups').index('byOrder').get([g,type,item.first]), record);
        } else {
          record = productionGroup(g, type, id, item.first, item.count);
          expect(t.objectStore('productionMeta').index('byGroupOrder').get([g,types[type],item.first]), record);
        }
      });
      if (mode === 'compact') types.forEach(function (value, n) {
        expect(t.objectStore('types').get([g,n]), {g:g,t:n,value:value});
      });
    }, function (e) { done(e || (checked !== expectedCount ? new Error('MetadataCountMismatch') : null)); });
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
      var upper = prefix.concat([[]]), lower = prefix, expect = [], actualSearch = [], expectedSearch = [], actualSeries = [], expectedSeries = [], actualEntries = [], expectedEntries = [];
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
      function hierarchy(entries) {
        var index = root.CompactSemantics.createSeries(entries), rows = index.overview({});
        return rows.map(function (row) {
          return [row.key,row.first,row.direct,index.seasons(row.key).map(function (season) {
            return [season.number,index.episodes(row.key,season.number).map(function (episode) { return [episode.number,episode.sequence]; })];
          })];
        });
      }
      for (i = 0; i < size; i += 1) {
        var f = fixture(i);
        if (f.type === types[test.t] && (test.d === null || f.group === 'Group ' + test.d)) {
          expect.push(i); project(f, i, expectedSearch, expectedSeries); expectedEntries.push(production(g,i));
        }
      }
      scan(db, mode, test.index, IDBKeyRange.bound(lower, upper, false, true), READ, function (r, n) {
        var seq = mode === 'production' ? r.sequence : r.n;
        check(seq === expect[n], 'IndexOrderMismatch');
        check(JSON.stringify(r) === JSON.stringify(expected(mode, g, seq)), 'IndexRecordMismatch');
        var decoded = mode === 'production' ? r : {name:r.name, group:'Group ' + r.d, type:types[r.t], sequence:r.n,
          groupId:groupId({type:types[r.t],group:'Group ' + r.d})};
        project(decoded, seq, actualSearch, actualSeries); actualEntries.push(decoded);
      }, function (e, count) {
        actualSeries.sort(sortSeries); expectedSeries.sort(sortSeries);
        if (!e && (count !== expect.length || JSON.stringify(actualSearch) !== JSON.stringify(expectedSearch) ||
            JSON.stringify(actualSeries) !== JSON.stringify(expectedSeries))) e = new Error('SemanticMismatch');
        if (!e && test.t === 2 && JSON.stringify(hierarchy(actualEntries)) !== JSON.stringify(hierarchy(expectedEntries))) e = new Error('SeriesHierarchyMismatch');
        if (e) done(e); else later(run);
      });
    }
    run();
  }
  function dictionaries(db, g, size, done) {
    var counts = groupCounts(size);
    scan(db, 'groups', null, range(g), AUDIT, function (r, n) {
      check(JSON.stringify(r) === JSON.stringify(group(g, Math.floor(n / 7), n % 7, counts[n].first, counts[n].count)), 'GroupDictionaryMismatch');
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
  function run(size, report, done, reverse) {
    if (fenced) { done(new Error('FencedStopSession')); return; }
    if ([2000,10000,50000].indexOf(size) < 0) { done(new Error('InvalidSize')); return; }
    var db, modes = reverse ? ['compact','production'] : ['production','compact'], mi = 0, logical = {}, timings = {}, started = Date.now();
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
            phase(mode+'-type-first-page', function (cb) { firstPage(db, first, size, mode, false, cb); }, function () {
            phase(mode+'-group-first-page', function (cb) { firstPage(db, first, size, mode, true, cb); }, function () {
            phase(mode+'-semantic', function (cb) { semantic(db, first, size, mode, cb); }, function () {
              phase(mode+'-identity-index', function (cb) {
                scan(db, mode, 'identity', range(first), READ, function (r) {
                  var seq = mode === 'production' ? r.sequence : r.n;
                  check(seq >= 0 && seq < size && JSON.stringify(r) === JSON.stringify(expected(mode, first, seq)), 'IdentityIndexMismatch');
                }, function (e, count) { cb(e || (count !== size ? new Error('IdentityIndexCount') : null)); });
              }, function () { phase(mode+'-identity-lookup', function (cb) { if (mode === 'compact') lookupIdentities(db, first, size, cb); else cb(null); }, function () {
              phase(mode+'-metadata', function (cb) { verifyMetadata(db, first, size, mode, cb); }, function () {
              phase(mode+'-dictionary', function (cb) { if (mode === 'compact') dictionaries(db, first, size, cb); else cb(null); }, function () {
                phase(mode+'-append-b', function (cb) { append(db, second, size, mode, cb); }, function () {
                  logical[mode+'-two-generation-peak'] = logical[mode+'-append-a'].total + logical[mode+'-append-b'].total;
                  phase(mode+'-reopen-verify-b', function (cb) {
                    db.close(); db = null;
                    open(function (e, connection) {
                      if (e) { cb(e); return; }
                      db = connection; verify(db, second, size, mode, AUDIT, cb);
                    });
                  }, function () {
                    phase(mode+'-metadata-b', function (cb) { verifyMetadata(db, second, size, mode, cb); }, function () {
                      if (mode !== 'compact') { nextMode(); return; }
                      phase(mode+'-lookup-reopen', function (cb) { lookupIdentities(db, second, size, cb); }, function () {
                        phase(mode+'-dictionary-b', function (cb) { dictionaries(db, second, size, cb); }, nextMode);
                      });
                    });
                  }); });
                }); }); });
              });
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
      ['production-a','productionMeta'],['production-b','productionMeta'],
      ['compact-a','compact'],['compact-b','compact'],['compact-a','groups'],['compact-b','groups'],
      ['compact-a','identities'],['compact-b','identities'],['compact-a','types'],['compact-b','types']], start = Date.now(), db,
      durations = {production:0,compact:0};
    open(function (e, connection) {
      if (e) { done(e); return; }
      db = connection;
      function step() {
        var job = jobs.shift(), began = Date.now();
        function completed(error) {
          if (error) { db.close(); done(error); return; }
          durations[job[0].indexOf('production-') === 0 ? 'production' : 'compact'] += Date.now() - began;
          step();
        }
        if (!job) {
          tx(db, ['marker'], 'readwrite', function (t) {
            ['production-a','production-b','compact-a','compact-b'].forEach(function (g) { t.objectStore('marker').delete('generation:' + g); });
          }, function (error) { db.close(); done(error, error ? null : {cleanupMs:Date.now()-start,
            productionCleanupMs:durations.production, compactCleanupMs:durations.compact, sharedMetadataCleanupMs:Date.now()-began}); });
          return;
        }
        if (job[1] === 'productionMeta') {
          tx(db, ['productionMeta'], 'readwrite', function (t) {
            var r = t.objectStore('productionMeta').index('byCatalog').openCursor(IDBKeyRange.only(job[0]));
            r.onsuccess = function () { var c = r.result; if (c) { c.delete(); c.continue(); } };
          }, completed);
        } else remove(db, job[0], job[1], completed);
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
