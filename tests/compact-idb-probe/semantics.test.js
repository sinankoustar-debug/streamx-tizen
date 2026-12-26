'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Catalog = require('../../js/catalog');
const Series = require('../../js/series-browser');
const Semantics = require('./semantics');

function raw(type, name, group, token, extra) {
  return Object.assign({
    type: type,
    name: name,
    group: group,
    url: 'https://example.invalid/synthetic/' + token
  }, extra);
}

function catalogs(fixtures) {
  const expected = Semantics.createCatalog({ catalogId: 'synthetic-parity' });
  const actual = Catalog.createBuilder({ catalogId: 'synthetic-parity' });
  fixtures.forEach(function (entry) {
    assert.deepEqual(expected.add(entry), actual.add(entry));
  });
  return { expected: expected.finish(fixtures.length), actual: actual.finish(fixtures.length) };
}

function call(view, method, request) {
  return new Promise(function (resolve, reject) {
    view[method](request, function (error, page) {
      if (error) reject(error);
      else resolve(page);
    });
  });
}

function seriesHarness(t, fixtures, digest) {
  const pair = catalogs(fixtures);
  const entries = pair.actual.getBatch(0, 1000);
  let reads = 0;
  const source = {
    query: function (request, callback) {
      reads += 1;
      const remaining = entries.filter(function (entry) {
        return entry.type === 'series' && entry.sequence > request.afterSequence;
      });
      const items = remaining.slice(0, 37);
      callback(null, {
        catalogId: request.catalogId,
        items: items,
        afterSequence: items.length ? items[items.length - 1].sequence : request.afterSequence,
        done: remaining.length <= 37
      });
    },
    getEntries: function (request, callback) {
      callback(null, {
        items: request.sequences.map(function (sequence) {
          const entry = pair.actual.getEntry(sequence);
          assert.equal(entry.type, request.type);
          if (request.groupId) assert.equal(entry.groupId, request.groupId);
          return entry;
        })
      });
    }
  };
  const view = Series.create({ source: source, digest: digest });
  t.after(function () { view.reset(); });
  return {
    view: view,
    oracle: Semantics.createSeries(pair.expected.getBatch(0, 1000), { digest: digest }),
    request: { catalogId: 'synthetic-parity', type: 'series', search: '', afterSequence: -1 },
    reads: function () { return reads; }
  };
}

function compareBounds(actual, expected) {
  ['afterSequence', 'nextAnchor', 'done', 'previousDone', 'previousAnchor',
    'viewOrdered', 'viewStart'].forEach(function (key) {
    assert.equal(actual[key], expected[key], key);
  });
}

function compareOverview(actual, expected) {
  compareBounds(actual, expected);
  assert.deepEqual(actual.items.map(function (row) {
    return [row.uiSeries ? row.uiReference : row.sequence, row.name, row.groupId, !row.uiSeries];
  }), expected.items.map(function (row) {
    return [row.first, row.name, row.groupId, row.direct];
  }));
}

test('oracle self-tests are independently executable', function () {
  assert.deepEqual(Semantics.runTests(), { passed: 24, failed: 0 });
});

test('production normalization, field identities and interleaved duplicate ordinals', function () {
  const fixture = [
    raw('live', ' Name ', ' Group ', 'one', { id: ' id ', logo: ' logo ' }),
    raw('movies', 'Name', 'Group', 'one', { id: ' id ', logo: ' logo ' }),
    raw('live', 'Name', 'Group', 'one', { id: ' id ', logo: ' logo ' }),
    raw('live', 'Name', 'Group', 'two', { id: ' id ', logo: ' logo ' }),
    raw('live', 'Name', 'Group', 'one', { id: ' id ', logo: ' logo ' }),
    raw('live', 'Name', 'Group', 'one', { id: 'id', logo: ' logo ' }),
    raw('live', 'Name', 'Group', 'one', { id: ' id ', logo: 'logo' }),
    raw('series', ' \t ', ' \t ', 'empty')
  ];
  fixture[0].url = ' ' + fixture[0].url + ' ';
  const pair = catalogs(fixture);
  const rows = pair.expected.getBatch(0, 20);
  assert.deepEqual(rows.map(function (row) { return row.duplicateIndex; }), [0, 0, 1, 0, 2, 0, 0, 0]);
  rows.forEach(function (row, sequence) {
    assert.deepEqual(Semantics.encodeRecord(fixture[sequence], 'synthetic-parity', sequence, row.duplicateIndex),
      Catalog.encodeRecord(fixture[sequence], 'synthetic-parity', sequence, row.duplicateIndex));
    assert.equal(row.stableId, Semantics.identity(Semantics.normalize(fixture[sequence])) + ':' + row.duplicateIndex);
    assert.deepEqual(pair.expected.getById(row.stableId), pair.actual.getById(row.stableId));
  });
});

test('hash collisions and field boundaries do not alias production identities or duplicates', function () {
  function hash(text) {
    let value = 0;
    for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) | 0;
    return value;
  }
  assert.equal(hash('Aa'), hash('BB'));
  const fixture = [
    raw('live', 'Aa', 'g', 'shared'),
    raw('live', 'BB', 'g', 'shared'),
    raw('live', 'Aa', 'g', 'shared'),
    raw('live', 'ab', 'c', 'boundary'),
    raw('live', 'a', 'bc', 'boundary'),
    raw('live', 'BB', 'g', 'shared'),
    raw('live', 'e1:1:x:0', '__proto__', 'delimiters')
  ];
  const pair = catalogs(fixture);
  const rows = pair.actual.getBatch(0, 20);
  assert.deepEqual(rows.map(function (row) { return row.duplicateIndex; }), [0, 0, 1, 0, 0, 1, 0]);
  assert.notEqual(rows[0].stableId, rows[1].stableId);
  assert.notEqual(rows[3].stableId, rows[4].stableId);
  assert.equal(new Set(rows.map(function (row) { return row.stableId; })).size, fixture.length);
});

test('catalog pagination, group order, scoped search and cache scan counts match production', function () {
  const fixture = [];
  for (let i = 0; i < 277; i += 1) {
    fixture.push(raw(['live', 'movies', 'series'][i % 3],
      i % 7 === 0 ? 'ÄLPHA Needle ' + i : 'Plain ' + i,
      ['Zulu', 'needle group', 'Alpha', '__proto__'][i % 4], i));
  }
  const pair = catalogs(fixture);
  assert.deepEqual(pair.expected.summary(), pair.actual.summary());
  ['live', 'movies', 'series'].forEach(function (type) {
    const groups = pair.actual.getGroups(type);
    assert.deepEqual(pair.expected.getGroups(type), groups);
    [null, 'missing', pair.actual.getGroups('live')[0].id].concat(groups.map(function (group) {
      return group.id;
    })).forEach(function (groupId) {
      assert.equal(pair.expected.count({ type: type, groupId: groupId }),
        pair.actual.count({ type: type, groupId: groupId }));
      ['', 'needle', 'NEEDLE', 'älpha', ' needle ', 'missing', '__proto__'].forEach(function (search) {
        [0, 1, 50, 250, 1000].forEach(function (offset) {
          [0, 1, 17, 250].forEach(function (limit) {
            const query = { type: type, groupId: groupId, search: search, offset: offset, limit: limit };
            assert.deepEqual(pair.expected.query(query), pair.actual.query(query));
          });
        });
      });
    });
    assert.equal(pair.expected.resolveGroup(type, 'missing'), pair.actual.resolveGroup(type, 'missing'));
  });
  [0, 1, 250, 1000].forEach(function (offset) {
    assert.deepEqual(pair.expected.getBatch(offset, 100), pair.actual.getBatch(offset, 100));
  });
});

test('invalid record and query error codes agree with actual catalog functions', function () {
  function code(fn) {
    try { fn(); } catch (error) { return error.code; }
    assert.fail('expected rejection');
  }
  [null, [], {}, raw('bad', 'n', 'g', 'x'),
    raw('live', 3, 'g', 'x'), raw('live', 'n', null, 'x'),
    raw('live', 'n', 'g', 'x', { id: 3 }), raw('live', 'n', 'g', 'x', { logo: null }),
    raw('live', 'n', 'g', 'x', { url: '\ninvalid' }),
    raw('live', 'n', 'g', 'x', { url: ' ' })].forEach(function (entry) {
    assert.equal(code(function () { Semantics.encodeRecord(entry, 'synthetic', 0, 0); }),
      code(function () { Catalog.encodeRecord(entry, 'synthetic', 0, 0); }));
  });
  const pair = catalogs([raw('live', 'n', 'g', 'x')]);
  [null, [], {}, { type: 'bad' }, { type: 'live', offset: -1 },
    { type: 'live', limit: 0.5 }, { type: 'live', search: null }].forEach(function (query) {
    assert.equal(code(function () { pair.expected.query(query); }),
      code(function () { pair.actual.query(query); }));
  });
});

test('adversarial episode parser cases agree with actual production parser', function () {
  ['Fiction S01E01', 'Fiction - S1 E2 - title', 'Fiction 1x01',
    'Fiction.Name.S00E001', ' Fiction  Name S999E9999 ',
    'S01E01', 'Movie 2026', 'Fiction S01E01E02', 'Fiction S01E01 - E02',
    'Fiction S01E01 and S02E02', 'Fiction 1x00', 'FictionS01E01',
    'Fiction S1000E1', 'Fiction S1E10000', 'Fiction S1E2suffix',
    'Fiction S1E2 + 3', 'Fiction S1E2 - E3', 'Fiction 1080p',
    '', null, 42].forEach(function (name) {
    assert.deepEqual(Semantics.parseEpisode({ name: name }), Series.episode({ name: name }));
  });
});

test('series aggregation, group/name search and forced digest collisions match production', async function (t) {
  const fixture = [
    raw('series', 'Fiction S2E10', 'Zulu', 'a'),
    raw('series', 'fiction S1E2', 'Zulu', 'b'),
    raw('series', 'Fiction S1E2', 'Alpha', 'c'),
    raw('series', 'Fiction', 'Zulu', 'direct'),
    raw('series', 'Fiction', 'Zulu', 'direct-repeat'),
    raw('series', 'Two  Spaces S1E1', 'Zulu', 'spaces'),
    raw('series', 'two spaces S1E2', 'Zulu', 'spaces-repeat'),
    raw('series', 'Unnumbered', 'needle provider', 'other'),
    raw('live', 'Ignored', 'Zulu', 'live')
  ];
  const h = seriesHarness(t, fixture, function () { return 'forced-collision'; });
  const groups = [null, 'missing', Semantics.groupId('series', 'Zulu'), Semantics.groupId('series', 'Alpha')];
  for (const search of ['', ' FICTION ', 'two', 'needle provider', 'missing']) {
    for (const groupId of groups) {
      const request = Object.assign({}, h.request, { search: search, groupId: groupId });
      compareOverview(await call(h.view, 'query', request), h.oracle.pageOverview(request, request));
    }
  }
  const collisionKeys = h.oracle.digestCollisionSafe()['forced-collision'];
  assert.equal(collisionKeys.length, 3);
  assert.equal(new Set(collisionKeys).size, 3);
});

test('numeric seasons and duplicate episode order match production across 100-row forward/backward pages', async function (t) {
  const fixture = [];
  for (let i = 0; i < 134; i += 1) {
    fixture.push(raw('series', 'Fiction S2E' + (134 - i), 'Group', 'episode-' + i));
  }
  fixture.push(raw('series', 'Fiction S1E10', 'Group', 'season-one'));
  fixture.push(raw('series', 'Fiction S2E2', 'Group', 'duplicate-number'));
  fixture.push(Object.assign({}, fixture[132]));
  const h = seriesHarness(t, fixture);
  const top = await call(h.view, 'query', h.request);
  const series = h.oracle.overview({})[0];
  h.view.open(top.items[0]);
  const seasons = await call(h.view, 'query', h.request);
  const expectedSeasons = h.oracle.page(h.oracle.seasons(series.key), h.request);
  compareBounds(seasons, expectedSeasons);
  assert.deepEqual(seasons.items.map(function (row) { return row.seasonNumber; }),
    expectedSeasons.items.map(function (row) { return row.number; }));
  h.view.open(seasons.items[1]);
  const episodeRows = h.oracle.episodes(series.key, 2);
  const first = await call(h.view, 'query', h.request);
  const nextRequest = Object.assign({}, h.request, { afterSequence: first.afterSequence });
  const next = await call(h.view, 'query', nextRequest);
  const backRequest = Object.assign({}, h.request, { direction: 'prev', anchorSequence: next.previousAnchor });
  const back = await call(h.view, 'readWindow', backRequest);
  [[first, h.request], [next, nextRequest], [back, backRequest]].forEach(function (pair) {
    const expected = h.oracle.page(episodeRows, pair[1]);
    compareBounds(pair[0], expected);
    assert.deepEqual(pair[0].items.map(function (row) { return [row.sequence, row.stableId, row.url]; }),
      expected.items.map(function (row) { return [row.sequence, row.entry.stableId, row.entry.url]; }));
    assert.equal(pair[0].scanned, expected.scanned);
  });
  assert.deepEqual(back.items.map(function (row) { return row.stableId; }),
    first.items.map(function (row) { return row.stableId; }));
  assert.equal(h.reads(), Math.ceil(fixture.length / 37));
});

test('overview title and direct-entry pages preserve production 100/101 boundaries', async function (t) {
  const fixture = [];
  for (let i = 0; i < 207; i += 1) {
    fixture.push(raw('series', i % 2 ? 'Direct ' + i : 'Show ' + i + ' S1E1', 'Group', i));
  }
  const h = seriesHarness(t, fixture);
  const first = await call(h.view, 'query', h.request);
  const nextRequest = Object.assign({}, h.request, { afterSequence: first.afterSequence });
  const next = await call(h.view, 'query', nextRequest);
  const lastRequest = Object.assign({}, h.request, { afterSequence: next.afterSequence });
  const last = await call(h.view, 'query', lastRequest);
  const backRequest = Object.assign({}, h.request, { direction: 'prev', anchorSequence: next.previousAnchor });
  const back = await call(h.view, 'readWindow', backRequest);
  [[first, h.request], [next, nextRequest], [last, lastRequest], [back, backRequest]].forEach(function (pair) {
    compareOverview(pair[0], h.oracle.pageOverview({}, pair[1]));
  });
  assert.deepEqual([first.items.length, next.items.length, last.items.length], [100, 100, 7]);
  assert.equal(h.reads(), Math.ceil(fixture.length / 37));
});
