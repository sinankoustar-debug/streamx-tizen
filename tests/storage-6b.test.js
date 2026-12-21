'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const Catalog = require('../js/catalog');
const model = require('../scripts/benchmark-storage-6b');
const size = value => Buffer.byteLength(JSON.stringify(value));

test('synthetic dataset is deterministic, seed-sensitive, mixed, duplicate and safely reserved', () => {
  const rows = model.fixture(501, 42, false);
  assert.deepEqual(rows, model.fixture(501, 42, false));
  assert.notDeepEqual(rows, model.fixture(501, 43, false));
  assert.deepEqual(rows[97], rows[96]);
  assert.deepEqual(new Set(rows.map(r => r.type)), new Set(['live', 'movies', 'series']));
  assert.ok(rows.every(r => new URL(r.url).hostname === 'fixture.invalid' && r.url.length > 180));
  const next = model.change(rows);
  assert.equal(next.length, rows.length - 1);
  assert.notDeepEqual(next, rows);
  const replacement = model.fixture(501, 42, true);
  assert.ok(rows.every((r, i) => r.url !== replacement[i].url));
});

test('legacy uses actual encoder, duplicate ordinal and all three index keys', () => {
  const rows = model.fixture(98, 3, false);
  const s = model.makePages(rows, 'legacy', 'old');
  const records = JSON.parse(s.pages[0].raw);
  assert.deepEqual(records[0], Catalog.encodeRecord(rows[0], 'old', 0, 0));
  assert.equal(records[97].duplicateIndex, 1);
  assert.ok(records[97].stableId.includes(records[97].url));
  assert.equal(s.pageBytes, s.pages.reduce((n, p) => n + p.stored.length, 0));
  assert.equal(s.identityIndexBytes, records.reduce((n, r) =>
    n + size([['old', r.stableId], ['old', r.sequence]]), 0));
  const entryIndexBytes = records.reduce((n, r) => n +
    size([['old', r.type, r.sequence], ['old', r.sequence]]) +
    size([['old', r.type, r.groupId, r.sequence], ['old', r.sequence]]) +
    size([['old', r.stableId], ['old', r.sequence]]), 0);
  assert.ok(s.indexBytes > entryIndexBytes); // Includes group/catalog index entries.
  assert.equal(s.payloadBytes, s.pageBytes + s.metadataBytes + s.manifestBytes);
});

test('compact and zlib bounded pages reconstruct entries and duplicate identities', () => {
  const rows = model.fixture(203, 7, false);
  for (const mode of ['compact', 'zlib']) {
    const s = model.makePages(rows, mode, 'new');
    const dictionaries = s.dictionaryPages.flatMap(p => JSON.parse(
      (mode === 'zlib' ? zlib.inflateSync(p.stored) : p.stored).toString()));
    assert.deepEqual(dictionaries, s.urls);
    assert.ok(s.dictionaryPages.every(p => JSON.parse(p.raw).length <= model.PAGE));
    const tuples = s.pages.flatMap(p => {
      const raw = mode === 'zlib' ? zlib.inflateSync(p.stored) : p.stored;
      assert.deepEqual(raw, p.raw);
      const decoded = JSON.parse(raw);
      assert.ok(decoded.length <= model.PAGE);
      return decoded;
    });
    const rebuilt = tuples.map(t => ({ name: t[0], group: s.groups[t[1]], id: t[2],
      logo: t[3], url: dictionaries[t[4]], type: ['live', 'movies', 'series'][t[5]] }));
    assert.deepEqual(rebuilt, rows);
    const seen = new Map();
    const encoded = rebuilt.map((r, i) => {
      const k = JSON.stringify(r), ordinal = seen.get(k) || 0;
      seen.set(k, ordinal + 1);
      return Catalog.encodeRecord(r, 'new', i, ordinal);
    });
    assert.equal(encoded[97].duplicateIndex, 1);
    assert.equal(encoded[97].stableId, Catalog.encodeRecord(rows[97], 'new', 97, 1).stableId);
    assert.equal(s.read.decodedRows, rows.length);
    assert.equal(s.singlePageRead.decodedRows, Math.min(model.PAGE, rows.length - model.PAGE));
    assert.ok(s.singlePageRead.dictionaryPages > 0);
    assert.ok(s.singlePageRead.dictionaryPages <= s.singlePageRead.decodedRows);
  }
});

test('block reuse requires equal content, not the ordinal, and transition formulas preserve old', () => {
  const rows = model.fixture(500, 9, false);
  const old = model.makePages(rows, 'blocks', 'old');
  const reorder = rows.slice(100, 200).concat(rows.slice(0, 100), rows.slice(200));
  const moved = model.makePages(reorder, 'blocks', 'new');
  assert.equal(model.reusedBytes(old, moved), old.pageBytes);
  const changedRows = rows.slice();
  changedRows[0] = Object.assign({}, changedRows[0], { name: 'changed' });
  const changed = model.makePages(changedRows, 'blocks', 'new');
  assert.equal(model.reusedBytes(old, changed), old.pageBytes - old.pages[0].stored.length);
  const t = model.transition(old, changed, true);
  assert.equal(t.oldBytes, old.payloadBytes + old.indexBytes + t.oldActivePointerBytes);
  assert.equal(t.additionalWriteBytes, changed.payloadBytes + changed.indexBytes -
    t.reusedPageBytes + t.newActivePointerBytes);
  assert.equal(t.peakCoexistenceBytes, t.oldBytes + changed.payloadBytes + changed.indexBytes -
    t.reusedPageBytes + Math.max(0, t.newActivePointerBytes - t.oldActivePointerBytes));
  assert.equal(t.retainedPreviousAfterPublishBytes, t.peakCoexistenceBytes);
  assert.ok(t.afterCleanupBytes > changed.payloadBytes + changed.indexBytes);
  assert.equal(t.syntheticQuota.failBudgetBytes, t.peakCoexistenceBytes - 1);
  assert.equal(t.syntheticQuota.fail, true);
  assert.equal(t.syntheticQuota.success, true);
  assert.equal(t.syntheticQuota.oldPlusTenPercentBudgetBytes, t.oldBytes + Math.floor(t.oldBytes / 10));
  assert.equal(t.syntheticQuota.oldPlusTenPercentFeasible,
    t.peakCoexistenceBytes <= t.syntheticQuota.oldPlusTenPercentBudgetBytes);
  assert.equal(model.transition(old, changed, false).reusedPageBytes, 0);
  assert.equal(model.transition(null, changed, false).oldBytes, 0);
});

test('faults fence uncertainty, atomically select durable source and never delete active', () => {
  for (const fault of ['append-error', 'cancel', 'append-error-cleanup-failure', 'uncertain-before', 'uncertain-after',
    'cleanup-before', 'cleanup-after', 'success']) {
    const p = model.protocol(fault);
    const committed = ['uncertain-after', 'cleanup-after', 'success'].includes(fault);
    assert.equal(p.active, committed ? 'staged' : 'old');
    assert.equal(p.source, committed ? 'new-source' : 'old-source');
    assert.equal(p.selection, committed ? 'new-selection' : 'old-selection');
    assert.equal(p.previous, committed ? 'old' : null);
    assert.equal(p.previousRows, committed ? 10000 : 0);
    assert.equal(p.activeContent, committed ? 'new-content' : 'old-content');
    assert.equal(p.activeRows, 10000);
    assert.equal(p.resume, 'independent-resume');
    assert.equal(p.settings, 'retained-settings');
    assert.equal(p.protectedDeleteRefused, true);
    assert.equal(p.previousDeleteRefused, true);
    assert.equal(p.blockedDuringUncertainty, fault.startsWith('uncertain'));
    assert.equal(p.writeRefusedWhileUncertain, true);
    assert.equal(p.blockedAfterRestart, false);
    assert.equal(p.orphanGenerations, ['append-error-cleanup-failure', 'uncertain-before',
      'cleanup-before', 'cleanup-after'].includes(fault) ? 1 : 0);
    if (fault === 'append-error' || fault === 'cancel') assert.equal(p.appendedRows, 1300);
    if (fault === 'append-error-cleanup-failure') assert.equal(p.orphanRows, 1300);
    if (fault === 'cleanup-before') { assert.equal(p.appendedRows, 0); assert.equal(p.orphanRows, 200); }
  }
});

test('aggregate contains only metrics and explicitly accounts for first legacy migration', () => {
  const report = model.benchmark([210], 1, 123, 'test-source');
  assert.equal(report.runs.length, 12);
  for (const r of report.runs) {
    assert.equal(r.firstMigrationFromLegacy.reusedPageBytes, 0);
    assert.ok(r.firstMigrationFromLegacy.oldBytes > 0);
    const t = r.firstMigrationFromLegacy;
    assert.equal(t.peakCoexistenceBytes, t.oldBytes + t.newPayloadBytes + t.newIndexBytes +
      Math.max(0, t.newActivePointerBytes - t.oldActivePointerBytes));
    assert.ok(r.shape.identityLookupKeyReferenceBytes > 0);
  }
  const json = JSON.stringify(report);
  assert.doesNotMatch(json, /fixture\.invalid|synthetic-path-|Title [0-9]/);
  assert.ok(report.notes.some(n => n.includes('full legacy byIdentity key')));
});
