'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const parser = require('../js/m3u-parser');
const catalog = require('../js/catalog');
const legacy = require('./fixtures/phase0-parser');
const makePlaylist = require('../scripts/generate-synthetic-playlist').makePlaylist;

function m3u(meta, url = 'https://streamx-test.invalid/live/1') { return '#EXTM3U\n#EXTINF:-1 ' + meta + '\n' + url + '\n'; }
function record(overrides) { return Object.assign({ name: 'Fictional Channel', group: 'Synthetic Live', id: 'synthetic', logo: '', type: 'live', url: 'https://streamx-test.invalid/live/1' }, overrides); }
function build(entries, id = 'test-generation') { const b = catalog.createBuilder({ catalogId: id }); b.addBatch(entries); return b.finish(entries.length); }
function asyncParse(text, options = {}) {
  return new Promise((resolve, reject) => {
    const records = [];
    parser.parseAsync(text, Object.assign({ onBatch(batch, progress, resume) { records.push(...batch); resume(); }, onComplete(progress) { resolve({ records, progress }); }, onError: reject }, options));
  });
}
function scheduler() {
  let next = 0;
  const queue = new Map();
  return { schedule(fn) { queue.set(++next, fn); return next; }, unschedule(id) { queue.delete(id); },
    drain() { let guard = 100000; while (queue.size) { assert(guard-- > 0); const [id, fn] = queue.entries().next().value; queue.delete(id); fn(); } }, size() { return queue.size; } };
}

for (const [label, text] of [
  ['BOM and CRLF', '\uFEFF#EXTM3U\r\n#EXTINF:-1 tvg-id="s" group-title="Synthetic Live",Name, with commas\r\nhttps://streamx-test.invalid/a\r\n'],
  ['single quoted', m3u("tvg-id='s' tvg-logo='https://images.streamx-test.invalid/a' group-title='Synthetic Movies',Imaginary Film")],
  ['unquoted', m3u('tvg-id=s group-title=SyntheticLive,Channel')],
  ['case insensitive attributes', m3u('TVG-ID="s" GROUP-TITLE="VOD",Channel')],
  ['EXTGRP overrides', m3u('group-title="Live",Series\n#EXTGRP:Staffel 1')],
  ['comments and blanks', m3u('group-title="Live",Channel\n\n#comment\n#EXTVLCOPT:ignored')],
  ['missing comma', m3u('group-title="Live"')],
  ['empty name/group', m3u(',\n#EXTGRP:')],
  ['orphan and incomplete', 'https://streamx-test.invalid/orphan\n#EXTINF:-1,Missing\n#EXTINF:-1,Kept\nhttps://streamx-test.invalid/kept\n#EXTINF:-1,No URL'],
  ['no trailing newline', '#EXTINF:-1,Last\nhttps://streamx-test.invalid/last'],
  ['unquoted apostrophe', m3u("tvg-name=O'Brien group-title=Live,Channel")],
  ['adjacent attributes', m3u('tvg-id="s"group-title="Movies"tvg-logo="https://images.streamx-test.invalid/a",Film')],
  ['whitespace around equals', m3u("tvg-id \t= 's' GROUP-TITLE = \"Movies\",Film")],
  ['non-HTTP scheme retained', m3u('group-title="Live",Channel', 'udp://streamx-test.invalid:1234')]
]) test('legacy equivalence: ' + label, () => assert.deepEqual(parser.parse(text), legacy.parse(text)));

test('quoted attribute commas no longer corrupt name, logo, group and classification', () => {
  const entries = parser.parse(m3u('tvg-name="Imaginary, Film" tvg-logo="https://images.streamx-test.invalid/a,b.png" group-title="Movies, Archive",Imaginary, Film'));
  assert.equal(entries[0].name, 'Imaginary, Film');
  assert.equal(entries[0].group, 'Movies, Archive');
  assert.equal(entries[0].logo, 'https://images.streamx-test.invalid/a,b.png');
  assert.equal(entries[0].type, 'movies');
  assert.notDeepEqual(entries, legacy.parse(m3u('tvg-name="Imaginary, Film" group-title="Movies, Archive",Imaginary, Film')));
});
for (const [group, type] of [['TV SHOW', 'series'], ['Serie Film', 'series'], ['Staffel 1', 'series'], ['Kino', 'movies'], ['Film', 'movies'], ['Movie', 'movies'], ['VOD', 'movies'], ['News', 'live']]) {
  test('classification: ' + group, () => assert.equal(parser.classify(group), type));
}
test('F18 classification uses group metadata rather than episode-shaped titles or URL paths', () => {
  const entries = parser.parse(m3u('group-title="News",Fictional S01E01', 'https://streamx-test.invalid/series/1') +
    m3u('group-title="Series",Fictional S01E01', 'https://streamx-test.invalid/series/2') +
    m3u('group-title="Movies",Fictional Film', 'https://streamx-test.invalid/movie/3'));
  assert.deepEqual(entries.map(entry => entry.type), ['live', 'series', 'movies']);
});
test('unclosed quote is rejected with counters, no raw data', () => {
  const r = parser.createReader(m3u('group-title="unfinished,Ignored'));
  const b = r.readBatch();
  assert.equal(b.entries.length, 0); assert.equal(b.progress.invalidLines, 1); assert.equal(b.progress.orphanUrls, 1);
  assert(!JSON.stringify(b.progress).includes('unfinished'));
});
test('long metadata without equals is handled without regexp backtracking', { timeout: 2000 }, () => {
  const entries = parser.parse(m3u('x'.repeat(50000) + ',Fictional Channel'));
  assert.equal(entries.length, 1); assert.equal(entries[0].name, 'Fictional Channel');
});
test('single quoted comma and hostile unused attributes remain safe', () => {
  const entries = parser.parse(m3u("__proto__='synthetic' tvg-name='Imaginary, Film' group-title='Films, Archive',Imaginary Film"));
  assert.equal(entries[0].group, 'Films, Archive'); assert.equal(entries[0].type, 'movies'); assert.equal({}.synthetic, undefined);
});
test('oversized line cannot reuse pending EXTINF or allocate a huge parsed record', () => {
  const r = parser.createReader('#EXTINF:-1,Old\n' + 'x'.repeat(100) + '\nhttps://streamx-test.invalid/orphan', { maxLineLength: 40 });
  const b = r.readBatch(); assert.equal(b.entries.length, 0); assert.equal(b.progress.invalidLines, 1); assert.equal(b.progress.incompleteEntries, 1);
});
test('empty/comment/incomplete-only input yields no entries', () => {
  for (const text of ['', '\uFEFF', '#EXTM3U\n#comment\n', '#EXTINF:-1,Missing']) assert.deepEqual(parser.parse(text), []);
});
test('input and option errors use fixed codes', () => {
  assert.throws(() => parser.parse(null), { code: 'M3U_TEXT_INVALID' });
  for (const value of [0, -1, NaN, Infinity, 1.1, '250']) assert.throws(() => parser.parseAsync('', { batchSize: value }), { code: 'M3U_OPTIONS_INVALID' });
});
test('pending metadata survives single-line/character-budget slices', () => {
  const text = makePlaylist(2000), r = parser.createReader(text), result = [];
  let b;
  do { b = r.readBatch({ maxEntries: 1, maxLines: 1, maxChars: 1, maxMs: 0 }); result.push(...b.entries); } while (!b.done);
  assert.deepEqual(result, parser.parse(text)); assert.equal(b.progress.offset, text.length);
});
test('reader cancellation rejects future reads', () => { const r = parser.createReader(''); r.cancel(); assert.throws(() => r.readBatch(), { code: 'M3U_CANCELLED' }); });
test('async batches are bounded; exact monotonic progress; main-thread timer can run', async () => {
  let largest = 0, last = 0, ticks = 0;
  const heartbeat = setInterval(() => ticks++, 0);
  try {
    const result = await asyncParse(makePlaylist(2000), {
      batchSize: 73,
      onProgress(p) { assert(p.entries >= last); last = p.entries; },
      onBatch(batch, p, resume) { largest = Math.max(largest, batch.length); resume(); }
    });
    assert.equal(result.progress.entries, 2000); assert(largest <= 73); assert(ticks > 1);
  } finally { clearInterval(heartbeat); }
});
test('sink backpressure, duplicate acknowledgement and last-batch completion', () => {
  const s = scheduler(); let ack, calls = 0, complete = 0;
  const job = parser.parseAsync(makePlaylist(2), { ...s, batchSize: 1, onBatch(batch, p, resume) { calls++; ack = resume; }, onComplete() { complete++; } });
  s.drain(); assert.equal(calls, 1); assert(job.isWaiting()); assert.equal(complete, 0);
  const first = ack; first(); first(); s.drain(); assert.equal(calls, 2); assert.equal(complete, 0);
  ack(); s.drain(); assert.equal(complete, 1); assert(!job.isWaiting());
});
test('cancellation while waiting suppresses late sink acknowledgements', () => {
  const s = scheduler(); let ack, calls = 0, complete = 0; const errors = [];
  const job = parser.parseAsync(makePlaylist(2000), { ...s, onBatch(b, p, resume) { calls++; ack = resume; }, onComplete() { complete++; }, onError(e) { errors.push(e.code); } });
  s.drain(); job.cancel(); ack(); job.cancel(); s.drain(); assert.equal(calls, 1); assert.equal(complete, 0); assert.deepEqual(errors, ['M3U_CANCELLED']);
});
test('sink acknowledgement followed by exception cannot complete or publish', () => {
  const s = scheduler(); let complete = 0; const errors = [];
  parser.parseAsync(makePlaylist(1), { ...s, onBatch(b, p, resume) { resume(); throw new Error('synthetic-sensitive'); }, onComplete() { complete++; }, onError(e) { errors.push(e.code); } });
  s.drain(); assert.equal(complete, 0); assert.deepEqual(errors, ['M3U_SINK_FAILED']);
});
test('released readers cannot silently truncate and resume', () => {
  const r = parser.createReader(makePlaylist(10)); r.release(); assert.throws(() => r.readBatch(), { code: 'M3U_READER_RELEASED' });
});
test('cancellation before first slice and from progress clears scheduled work', () => {
  for (const duringProgress of [false, true]) {
    const s = scheduler(); let batches = 0, complete = 0, errors = 0, job;
    job = parser.parseAsync(makePlaylist(2), { ...s, onProgress() { if (duringProgress) job.cancel(); }, onBatch() { batches++; }, onComplete() { complete++; }, onError() { errors++; } });
    if (!duringProgress) job.cancel(); s.drain(); assert.equal(batches, 0); assert.equal(complete, 0); assert.equal(errors, 1); assert.equal(s.size(), 0);
  }
});
test('sink failures and callback exceptions do not leak messages or complete', () => {
  for (const stage of ['progress', 'sink', 'ack']) {
    const s = scheduler(); let complete = 0; const errors = [];
    parser.parseAsync(makePlaylist(2), { ...s,
      onProgress() { if (stage === 'progress') throw new Error('synthetic-sensitive'); },
      onBatch(b, p, resume) { if (stage === 'sink') throw new Error('synthetic-sensitive'); resume(new Error('synthetic-sensitive')); },
      onComplete() { complete++; }, onError(e) { errors.push(e); } });
    s.drain(); assert.equal(complete, 0); assert.equal(errors.length, 1); assert(!errors[0].message.includes('synthetic-sensitive'));
  }
});

test('catalog normalizes fallback labels, retains TVG ID and validates every record', () => {
  const c = build([record({ name: '', group: '', id: '' })]); const e = c.getEntry(0);
  assert.equal(e.name, 'Unbekannt'); assert.equal(e.group, 'Ohne Kategorie'); assert.equal(e.id, '');
  assert.equal(e.sequence, 0); assert.equal(e.formatVersion, 1); assert(catalog.validateStored(e, 'test-generation', 0).valid);
  assert(!('status' in c.summary()));
});
test('empty/count mismatched/failed builders cannot publish a valid catalog', () => {
  assert.throws(() => catalog.createBuilder().finish(), { code: 'CATALOG_EMPTY' });
  const b = catalog.createBuilder(); b.add(record()); assert.throws(() => b.finish(2), { code: 'CATALOG_COUNT_MISMATCH' });
  assert.throws(() => b.finish(), { code: 'CATALOG_BUILDER_CLOSED' });
});
test('finished builders reject even empty batches and cannot change returned catalogs', () => {
  const b = catalog.createBuilder(); b.add(record()); const c = b.finish(1);
  assert.throws(() => b.addBatch([]), { code: 'CATALOG_BUILDER_CLOSED' });
  assert.throws(() => b.add(record()), { code: 'CATALOG_BUILDER_CLOSED' });
  assert.throws(() => b.finish(), { code: 'CATALOG_BUILDER_CLOSED' });
  assert.equal(c.summary().count, 1);
});
for (const [label, overrides, code] of [
  ['URL missing', { url: '' }, 'CATALOG_URL_INVALID'], ['URL wrong type', { url: 3 }, 'CATALOG_URL_INVALID'], ['URL multiline', { url: 'a\nb' }, 'CATALOG_URL_INVALID'],
  ['type unknown', { type: 'episode' }, 'CATALOG_TYPE_INVALID'], ['name wrong type', { name: 7 }, 'CATALOG_FIELDS_INVALID'], ['group wrong type', { group: null }, 'CATALOG_FIELDS_INVALID'],
  ['ID wrong type', { id: 7 }, 'CATALOG_FIELDS_INVALID'], ['logo wrong type', { logo: [] }, 'CATALOG_FIELDS_INVALID']
]) test('validation rejects ' + label, () => {
  const b = catalog.createBuilder(); assert.throws(() => b.add(record(overrides)), { code }); assert.throws(() => b.finish(), { code: 'CATALOG_BUILDER_CLOSED' });
});
test('bad batch/record/generation is rejected', () => {
  assert.throws(() => catalog.createBuilder({ catalogId: '' }), { code: 'CATALOG_GENERATION_INVALID' });
  assert.throws(() => catalog.createBuilder().add(null), { code: 'CATALOG_RECORD_INVALID' });
  assert.throws(() => catalog.createBuilder().addBatch({}), { code: 'CATALOG_BATCH_INVALID' });
});
test('stable identities survive reorder and generation change; duplicate labels/TVG IDs do not merge', () => {
  const entries = [record(), record({ url: 'https://streamx-test.invalid/2' }), record({ group: 'Other' }), record({ name: 'Other name' }), record({ logo: 'https://images.streamx-test.invalid/alternate' })];
  const a = build(entries, 'a'), b = build(entries.slice().reverse(), 'b');
  for (let i = 0; i < entries.length; i++) assert.equal(a.getEntry(i).stableId, b.getEntry(entries.length - 1 - i).stableId);
  assert.equal(new Set(a.getBatch(0, entries.length).map(e => e.stableId)).size, entries.length);
});
test('identical duplicates retain multiplicity and deterministic occurrence IDs', () => {
  const c = build([record(), record(), record()]);
  assert.deepEqual(c.getBatch(0, 3).map(e => e.duplicateIndex), [0,1,2]); assert.equal(new Set(c.getBatch(0, 3).map(e => e.stableId)).size, 3);
});
test('length-prefixed identity avoids ambiguous concatenation and special object keys', () => {
  const c = build(['__proto__', 'constructor', 'toString', 'a:1:b', 'Alle'].map((name, i) => record({ name, group: name, id: name, url: 'https://streamx-test.invalid/' + i })));
  assert.equal(c.getGroups('live').length, 5); assert.equal(c.getById('__proto__'), null);
  for (const g of c.getGroups('live')) assert.equal(c.query({ type: 'live', groupId: g.id }).total, 1);
  assert.equal({}.polluted, undefined);
});
test('returned records immutable; query/group arrays cannot mutate indexes', () => {
  const input = record(), c = build([input]); input.name = 'Changed outside';
  assert.throws(() => { c.getEntry(0).name = 'Changed'; }, TypeError);
  c.query({ type: 'live' }).items.length = 0; c.getGroups('live')[0].name = 'Changed';
  assert.equal(c.count({ type: 'live' }), 1); assert.equal(c.getEntry(0).name, 'Fictional Channel'); assert.equal(c.getGroups('live')[0].name, 'Synthetic Live');
});
test('group resolution handles missing, wrong-media, aggregate and no-live preference', () => {
  const c = build([record(), record({ type: 'movies', group: 'Films' })]); const live = c.getGroups('live')[0].id;
  assert.equal(c.resolveGroup('live', 'Alle'), live); assert.equal(c.resolveGroup('live', c.getGroups('movies')[0].id), live);
  assert.equal(c.resolveGroup('series', 'missing'), null); assert.equal(c.resolveGroup('live', live), live);
  const movies = build([record({ type: 'movies' })]); assert.equal(movies.resolveGroup('live', null), null); assert.equal(movies.count({ type: 'live' }), 0);
});
test('search is scoped, lowercased once, substring-compatible and cached for paging', () => {
  const c = build([record({ name: 'AbC', group: 'DÉF' }), record({ name: 'Other', group: 'Elsewhere' })]);
  const id = c.getGroupId('live', 'DÉF');
  assert.equal(c.query({ type: 'live', groupId: id, search: 'BC' }).total, 1);
  assert.equal(c.query({ type: 'live', groupId: id, search: 'bc' }).scanned, 0);
  assert.equal(c.query({ type: 'live', groupId: id, search: 'dé' }).total, 1);
  assert.equal(c.query({ type: 'live', groupId: id, search: 'c d' }).total, 0); // Never join name/group across a boundary.
  assert.equal(c.query({ type: 'movies', groupId: id }).total, 0);
  assert.equal(c.query({ type: 'live', groupId: 'missing' }).total, 0);
});
test('ranges, lookup, type and query validation', () => {
  const c = build([record()]);
  for (const options of [null, [], { type: 'wrong' }, { type: 'live', offset: -1 }, { type: 'live', limit: Infinity }, { type: 'live', search: 4 }]) assert.throws(() => c.query(options));
  assert.deepEqual(c.query({ type: 'live', limit: 0 }).items, []); assert.equal(c.getEntry(-1), null); assert.equal(c.getEntry(1), null);
  assert.equal(c.getById(c.getEntry(0).stableId), c.getEntry(0)); assert.equal(c.getById({}), null);
  assert.throws(() => c.getBatch(0, 1001), { code: 'CATALOG_RANGE_INVALID' });
});
test('repository roundtrip builds the same indexes without an all-live list', () => {
  const a = build(parser.parse(makePlaylist(2000))); const b = catalog.createBuilder({ catalogId: 'test-generation' });
  for (let offset = 0; offset < a.summary().count; offset += 250) for (const e of a.getBatch(offset)) b.addStored(JSON.parse(JSON.stringify(e)));
  const restored = b.finish(2000); assert.deepEqual(restored.summary(), a.summary());
  for (const type of ['live','movies','series']) for (const g of a.getGroups(type)) assert.deepEqual(restored.query({ type, groupId: g.id, limit: 10000 }), a.query({ type, groupId: g.id, limit: 10000 }));
});
for (const field of ['formatVersion','catalogId','sequence','duplicateIndex','stableId','groupId','searchName','searchGroup','name','group','url','id','logo','type']) {
  test('stored validation detects corruption: ' + field, () => {
    const original = build([record()]).getEntry(0); const changed = { ...original, [field]: field === 'duplicateIndex' ? 100 : null };
    const b = catalog.createBuilder({ catalogId: 'test-generation' }); assert.throws(() => b.addStored(changed));
  });
}
test('stored gaps, wrong counts and duplicate occurrence order are rejected', () => {
  const original = build([record(), record()]);
  const b = catalog.createBuilder({ catalogId: 'test-generation' }); assert.throws(() => b.addStored(original.getEntry(1)), { code: 'CATALOG_SEQUENCE_INVALID' });
  const a = { ...original.getEntry(1), sequence: 0 }; assert.throws(() => catalog.createBuilder({ catalogId: 'test-generation' }).addStored(a), { code: 'CATALOG_DUPLICATE_INDEX_INVALID' });
});
for (const size of [2000,10000,50000,100000]) test('synthetic scale and reference indexes: ' + size, () => {
  const entries = parser.parse(makePlaylist(size)), c = build(entries);
  assert.equal(c.summary().count, size); assert.deepEqual(c.summary().counts, { live: size * 0.7, movies: size * 0.2, series: size * 0.1 });
  for (const type of ['live','movies','series']) {
    const reference = entries.filter(e => e.type === type); assert.equal(c.count({ type }), reference.length);
    const names = [...new Set(reference.map(e => e.group))]; assert.deepEqual(c.getGroups(type).map(g => g.name), names);
    for (const g of c.getGroups(type)) {
      const expected = reference.filter(e => e.group === g.name && (e.name.toLowerCase().includes('1') || e.group.toLowerCase().includes('1')));
      const result = c.query({ type, groupId: g.id, search: '1', limit: size });
      assert.deepEqual(result.items.map(e => e.url), expected.map(e => e.url)); assert(result.scanned <= g.count);
      const paged = c.query({ type, groupId: g.id, search: '1', offset: 1, limit: 3 }); assert.equal(paged.scanned, 0); assert.deepEqual(paged.items, result.items.slice(1,4));
    }
  }
});
