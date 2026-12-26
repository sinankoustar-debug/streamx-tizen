(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CompactSemantics = api;
}(this, function () {
  'use strict';

  function fail(code) {
    var error = new Error(code);
    error.code = code;
    throw error;
  }

  function validType(type) {
    return type === 'live' || type === 'movies' || type === 'series';
  }

  function integer(value) {
    return typeof value === 'number' && isFinite(value) && value >= 0 &&
      value <= 9007199254740991 && Math.floor(value) === value;
  }

  function field(value) {
    return value.length + ':' + value;
  }

  function groupId(type, group) {
    return 'g1:' + field(type) + field(group);
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('CATALOG_RECORD_INVALID');
    if (!validType(raw.type)) fail('CATALOG_TYPE_INVALID');
    if (typeof raw.url !== 'string' || !raw.url.trim() || /[\r\n]/.test(raw.url)) fail('CATALOG_URL_INVALID');
    if (typeof raw.name !== 'string' || typeof raw.group !== 'string' ||
        (raw.id !== undefined && typeof raw.id !== 'string') ||
        (raw.logo !== undefined && typeof raw.logo !== 'string')) fail('CATALOG_FIELDS_INVALID');
    return {
      name: raw.name.trim() || 'Unbekannt',
      group: raw.group.trim() || 'Ohne Kategorie',
      id: raw.id || '',
      logo: raw.logo || '',
      url: raw.url.trim(),
      type: raw.type
    };
  }

  function identity(record) {
    return 'e1:' + field(record.type) + field(record.id) + field(record.url) +
      field(record.name) + field(record.group) + field(record.logo);
  }

  function encodeRecord(raw, catalogId, sequence, duplicateIndex) {
    if (typeof catalogId !== 'string' || !catalogId) fail('CATALOG_GENERATION_INVALID');
    if (!integer(sequence) || !integer(duplicateIndex)) fail('CATALOG_SEQUENCE_INVALID');
    var record = normalize(raw);
    record.formatVersion = 1;
    record.catalogId = catalogId;
    record.sequence = sequence;
    record.duplicateIndex = duplicateIndex;
    record.stableId = identity(record) + ':' + duplicateIndex;
    record.groupId = groupId(record.type, record.group);
    record.searchName = record.name.toLowerCase();
    record.searchGroup = record.group.toLowerCase();
    return record;
  }

  function createCatalog(options) {
    options = options || {};
    var catalogId = options.catalogId === undefined ? 'memory' : options.catalogId;
    if (typeof catalogId !== 'string' || !catalogId) fail('CATALOG_GENERATION_INVALID');

    var records = [];
    var types = { live: [], movies: [], series: [] };
    var groups = { live: [], movies: [], series: [] };
    var buckets = Object.create(null);
    var occurrences = Object.create(null);
    var byIdentity = Object.create(null);
    var closed = false;
    var failed = false;

    function add(raw) {
      if (closed || failed) fail('CATALOG_BUILDER_CLOSED');
      try {
        var record = normalize(raw);
        var base = identity(record);
        var ordinal = occurrences[base] || 0;
        occurrences[base] = ordinal + 1;
        record.formatVersion = 1;
        record.catalogId = catalogId;
        record.sequence = records.length;
        record.duplicateIndex = ordinal;
        record.stableId = base + ':' + ordinal;
        record.groupId = groupId(record.type, record.group);
        record.searchName = record.name.toLowerCase();
        record.searchGroup = record.group.toLowerCase();
        Object.freeze(record);
        var bucket = buckets[record.groupId];
        if (!bucket) {
          bucket = { id: record.groupId, name: record.group, type: record.type, sequences: [] };
          buckets[record.groupId] = bucket;
          groups[record.type].push(bucket);
        }
        bucket.sequences.push(record.sequence);
        types[record.type].push(record.sequence);
        byIdentity[record.stableId] = record.sequence;
        records.push(record);
        return record;
      } catch (error) {
        failed = true;
        throw error;
      }
    }

    function scope(options) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) fail('CATALOG_QUERY_INVALID');
      if (!validType(options.type)) fail('CATALOG_TYPE_INVALID');
      if (options.groupId !== undefined && options.groupId !== null) {
        var bucket = buckets[options.groupId];
        return bucket && bucket.type === options.type ? bucket.sequences : [];
      }
      return types[options.type];
    }

    function bounds(options, defaultLimit) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) fail('CATALOG_QUERY_INVALID');
      var offset = options.offset === undefined ? 0 : options.offset;
      var limit = options.limit === undefined ? defaultLimit : options.limit;
      if (!integer(offset) || !integer(limit)) fail('CATALOG_RANGE_INVALID');
      return { offset: offset, limit: limit };
    }

    function page(sequences, range) {
      var result = [];
      var end = Math.min(sequences.length, range.offset + range.limit);
      for (var i = range.offset; i < end; i += 1) result.push(records[sequences[i]]);
      return result;
    }

    function query(options) {
      var range = bounds(options, 250);
      var sequences = scope(options);
      if (options.search !== undefined && typeof options.search !== 'string') fail('CATALOG_SEARCH_INVALID');
      var queryText = (options.search || '').toLowerCase();
      var scanned = 0;
      if (queryText) {
        if (cached && cached.source === sequences && cached.query === queryText) {
          sequences = cached.matches;
        } else {
          var matches = [];
          scanned = sequences.length;
          for (var i = 0; i < sequences.length; i += 1) {
            var record = records[sequences[i]];
            if (record.searchName.indexOf(queryText) >= 0 ||
                record.searchGroup.indexOf(queryText) >= 0) matches.push(sequences[i]);
          }
          cached = { source: sequences, query: queryText, matches: matches };
          sequences = matches;
        }
      }
      return { items: page(sequences, range), total: sequences.length, scanned: scanned };
    }

    var cached = null;
    return {
      add: add,
      addBatch: function (batch) {
        if (closed || failed) fail('CATALOG_BUILDER_CLOSED');
        if (!Array.isArray(batch)) {
          failed = true;
          fail('CATALOG_BATCH_INVALID');
        }
        for (var i = 0; i < batch.length; i += 1) add(batch[i]);
      },
      finish: function (expectedCount) {
        if (closed || failed) fail('CATALOG_BUILDER_CLOSED');
        if (!records.length) {
          failed = true;
          fail('CATALOG_EMPTY');
        }
        if (expectedCount !== undefined &&
            (!integer(expectedCount) || expectedCount !== records.length)) {
          failed = true;
          fail('CATALOG_COUNT_MISMATCH');
        }
        closed = true;
        occurrences = null;
        return {
          summary: function () {
            return {
              formatVersion: 1,
              catalogId: catalogId,
              count: records.length,
              counts: { live: types.live.length, movies: types.movies.length, series: types.series.length }
            };
          },
          count: function (options) { return scope(options).length; },
          getEntry: function (sequence) { return integer(sequence) ? records[sequence] || null : null; },
          getById: function (id) {
            if (typeof id !== 'string') return null;
            var sequence = byIdentity[id];
            return sequence === undefined ? null : records[sequence];
          },
          getBatch: function (offset, limit) {
            var range = bounds({ offset: offset, limit: limit }, 250);
            if (range.limit > 1000) fail('CATALOG_RANGE_INVALID');
            return records.slice(range.offset, range.offset + range.limit);
          },
          getGroupId: function (type, name) {
            if (!validType(type) || typeof name !== 'string') return null;
            var id = groupId(type, name);
            return buckets[id] ? id : null;
          },
          getGroups: function (type) {
            if (!validType(type)) fail('CATALOG_TYPE_INVALID');
            return groups[type].map(function (bucket) {
              return { id: bucket.id, name: bucket.name, type: type, count: bucket.sequences.length };
            });
          },
          resolveGroup: function (type, preferredId) {
            if (!validType(type)) fail('CATALOG_TYPE_INVALID');
            var bucket = typeof preferredId === 'string' ? buckets[preferredId] : null;
            if (bucket && bucket.type === type) return bucket.id;
            return groups[type].length ? groups[type][0].id : null;
          },
          query: query
        };
      }
    };
  }

  function parseEpisode(entry) {
    var name = entry && entry.name;
    if (typeof name !== 'string') return null;
    var pattern = /(?:^|[\s._-])(?:S(\d{1,3})\s*E(\d{1,4})|(\d{1,3})x(\d{1,4}))(?=$|[\s._-])/ig;
    var match = pattern.exec(name);
    if (!match || pattern.exec(name) ||
        /^(?:E\d|\s*[-+]\s*E?\d)/i.test(name.slice(match.index + match[0].length))) return null;
    var title = name.slice(0, match.index).replace(/[\s._-]+$/, '').trim();
    var season = Number(match[1] || match[3]);
    var number = Number(match[2] || match[4]);
    if (!title || !number) return null;
    return {
      title: title,
      key: title.toLowerCase().replace(/\s+/g, ' '),
      season: season,
      episode: number
    };
  }

  function createSeries(entries, options) {
    options = options || {};
    var seriesRows = [];
    var byKey = Object.create(null);
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i];
      if (!entry || entry.type !== 'series') continue;
      var info = parseEpisode(entry);
      var key = info ? entry.groupId + '|' + info.key : 'direct:' + entry.sequence;
      var row = byKey[key];
      if (!row) {
        var digest = null;
        if (info && typeof options.digest === 'function') {
          try { digest = options.digest(key); } catch (ignore) { digest = null; }
        }
        row = {
          key: key,
          digest: digest,
          name: info ? info.title : entry.name,
          group: entry.group,
          groupId: entry.groupId,
          first: entry.sequence,
          direct: !info,
          seasons: []
        };
        byKey[key] = row;
        seriesRows.push(row);
      }
      if (info) {
        var season = null;
        for (var s = 0; s < row.seasons.length; s += 1) {
          if (row.seasons[s].number === info.season) season = row.seasons[s];
        }
        if (!season) {
          season = { number: info.season, episodes: [] };
          row.seasons.push(season);
        }
        season.episodes.push({ number: info.episode, sequence: entry.sequence, entry: entry });
      }
    }

    function find(key) {
      for (var i = 0; i < seriesRows.length; i += 1) {
        if (seriesRows[i].key === key) return seriesRows[i];
      }
      return null;
    }

    function overview(query) {
      query = query || {};
      var search = (query.search || '').trim().toLowerCase();
      var group = search ? '' : query.groupId || '';
      var seen = Object.create(null);
      return seriesRows.filter(function (row) {
        var title = row.name.toLowerCase();
        var titleKey = row.groupId + '|' + title;
        if (search) {
          if (title.indexOf(search) < 0 || seen[titleKey]) return false;
          seen[titleKey] = true;
        }
        return !group || row.groupId === group;
      });
    }

    function seasons(key) {
      var row = find(key);
      return row ? row.seasons.slice().sort(function (a, b) { return a.number - b.number; }) : [];
    }

    function episodes(key, seasonNumber) {
      var seasonList = seasons(key);
      for (var i = 0; i < seasonList.length; i += 1) {
        if (seasonList[i].number === seasonNumber) {
          return seasonList[i].episodes.slice().sort(function (a, b) {
            return a.number - b.number || a.sequence - b.sequence;
          });
        }
      }
      return [];
    }

    function page(rows, request) {
      request = request || {};
      var backwards = request.direction === 'prev';
      var anchor = backwards ? request.anchorSequence : request.afterSequence;
      if (anchor === undefined || anchor === null) anchor = backwards ? rows.length : -1;
      var last = backwards ? Math.max(0, Math.min(rows.length, anchor)) :
        Math.min(rows.length, anchor + 101);
      var first = backwards ? Math.max(0, last - 100) : Math.max(0, anchor + 1);
      var items = rows.slice(first, last);
      return {
        items: items,
        scanned: items.length,
        afterSequence: last - 1,
        nextAnchor: last - 1,
        done: last === rows.length,
        previousDone: first === 0,
        previousAnchor: first,
        viewOrdered: true,
        viewStart: first - 1
      };
    }

    return {
      rows: seriesRows,
      overview: overview,
      seasons: seasons,
      episodes: episodes,
      page: page,
      pageOverview: function (query, request) { return page(overview(query), request); },
      get: find,
      digestCollisionSafe: function () {
        var digestRows = Object.create(null);
        for (var i = 0; i < seriesRows.length; i += 1) {
          var row = seriesRows[i];
          if (row.digest !== null) {
            if (!digestRows[row.digest]) digestRows[row.digest] = [];
            digestRows[row.digest].push(row.key);
          }
        }
        return digestRows;
      }
    };
  }

  function runTests() {
    var passed = 0;
    function assert(condition, message) {
      if (!condition) throw new Error('COMPACT_SEMANTICS_TEST_FAILED: ' + message);
      passed += 1;
    }
    function equal(actual, expected, message) {
      assert(JSON.stringify(actual) === JSON.stringify(expected), message);
    }
    function raw(type, name, group, url, id, logo) {
      return { type: type, name: name, group: group, url: url, id: id, logo: logo };
    }

    var builder = createCatalog({ catalogId: 'synthetic' });
    var first = builder.add(raw('live', '  News  ', ' Local ', ' http://example.invalid/a ', 'same'));
    var repeat = builder.add(raw('live', 'News', 'Local', 'http://example.invalid/a', 'same'));
    var boundaryA = builder.add(raw('live', 'ab', 'c', 'u'));
    var boundaryB = builder.add(raw('live', 'a', 'bc', 'u'));
    builder.add(raw('movies', 'News movie', 'Local', 'movie'));
    builder.add(raw('series', 'Drama S2E2', 'Shows', 'episode-2'));
    builder.add(raw('series', 'Drama S1E10', 'Shows', 'episode-10'));
    builder.add(raw('series', 'Drama S1E2', 'Shows', 'episode-2a'));
    builder.add(raw('series', 'Drama S1E2', 'Shows', 'episode-2b'));
    builder.add(raw('series', 'Drama S1E1', 'Other', 'other-group'));
    var catalog = builder.finish(10);

    equal([first.name, first.group, first.url, first.id, first.logo], [
      'News', 'Local', 'http://example.invalid/a', 'same', ''
    ], 'normalization matches production defaults and trims');
    equal([normalize(raw('movies', ' ', ' ', 'x')).name, normalize(raw('movies', ' ', ' ', 'x')).group],
      ['Unbekannt', 'Ohne Kategorie'], 'empty names and groups use production fallback labels');
    equal([first.duplicateIndex, repeat.duplicateIndex], [0, 1], 'exact normalized duplicate ordinals');
    assert(boundaryA.stableId !== boundaryB.stableId, 'length-prefixed identity avoids field-boundary collisions');
    assert(identity(boundaryA) !== identity(boundaryB), 'identity is structured, not a concatenated hash');
    equal([first.stableId, repeat.stableId], [identity(first) + ':0', identity(first) + ':1'],
      'stable IDs append per-identity ordinal');

    equal(catalog.summary().counts, { live: 4, movies: 1, series: 5 }, 'type counts');
    equal(catalog.getGroups('live').map(function (g) { return g.name; }), ['Local', 'c', 'bc'],
      'groups retain first-appearance order and normalized names');
    equal(catalog.query({ type: 'live', offset: 1, limit: 2 }).items.map(function (e) { return e.sequence; }),
      [1, 2], 'type pagination follows sequence order');
    var localGroup = catalog.getGroupId('live', 'Local');
    equal(catalog.query({ type: 'live', groupId: localGroup, limit: 10 }).items.map(function (e) { return e.sequence; }),
      [0, 1], 'group pagination is type-scoped and sequence-ordered');
    equal(catalog.query({ type: 'movies', groupId: localGroup }).total, 0, 'group id cannot cross types');
    var searched = catalog.query({ type: 'live', search: 'news' });
    equal(searched.items.map(function (e) { return e.sequence; }), [0, 1], 'search matches normalized names case-insensitively');
    assert(searched.scanned === 4, 'first search reports all scoped records scanned');
    assert(catalog.query({ type: 'live', search: 'NEWS' }).scanned === 0, 'same lowercase search uses one-query cache');
    equal(catalog.query({ type: 'movies', search: 'local' }).items.map(function (e) { return e.sequence; }),
      [4], 'search also matches group names');
    equal(catalog.query({ type: 'live', offset: 30, limit: 4 }).items, [], 'pagination past the end is empty');

    var series = createSeries(catalog.getBatch(0, 20), {
      digest: function () { return 'forced-collision'; }
    });
    var overview = series.overview({});
    equal(overview.map(function (row) { return row.first; }), [5, 9],
      'series overview follows first-appearance sequence; different groups remain distinct');
    equal(series.seasons(overview[0].key).map(function (season) { return season.number; }), [1, 2],
      'seasons sort numerically');
    equal(series.episodes(overview[0].key, 1).map(function (episode) {
      return [episode.number, episode.sequence];
    }), [[2, 7], [2, 8], [10, 6]], 'episodes sort by episode then source sequence');
    equal(series.overview({ search: 'drama', groupId: 'ignored-during-search' }).map(function (row) {
      return row.groupId;
    }), [overview[0].groupId, overview[1].groupId], 'series-title search spans groups and deduplicates per group');
    var collisions = series.digestCollisionSafe();
    assert(collisions['forced-collision'].length === 2 &&
      collisions['forced-collision'][0] !== collisions['forced-collision'][1],
    'digest collisions do not merge distinct series keys');
    var manyDirect = [];
    for (var directIndex = 0; directIndex < 105; directIndex += 1) {
      manyDirect.push({
        type: 'series',
        name: 'Direct ' + directIndex,
        group: 'Direct',
        groupId: groupId('series', 'Direct'),
        sequence: directIndex
      });
    }
    var directSeries = createSeries(manyDirect);
    equal(directSeries.pageOverview({}, {}).items.length, 100, 'series view pages are capped at 100');
    equal(directSeries.pageOverview({}, { afterSequence: 99 }).items.map(function (row) { return row.first; }),
      [100, 101, 102, 103, 104], 'series forward anchors continue from the prior view index');
    equal(directSeries.pageOverview({}, { direction: 'prev', anchorSequence: 100 }).items.map(function (row) { return row.first; }).slice(-1),
      [99], 'series backward anchors return the preceding ordered page');

    return { passed: passed, failed: 0 };
  }

  return {
    normalize: normalize,
    identity: identity,
    groupId: groupId,
    encodeRecord: encodeRecord,
    createCatalog: createCatalog,
    parseEpisode: parseEpisode,
    createSeries: createSeries,
    runTests: runTests
  };
}));
