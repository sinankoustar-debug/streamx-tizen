#!/usr/bin/env node
'use strict';

// Host-only analytical model. Nothing here opens or modifies the application DB.
const os = require('node:os');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Catalog = require('../js/catalog');

const PAGE = 100;
const DEFAULT_SEED = 6042026;
const TYPES = ['live', 'movies', 'series'];
const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
const SOURCE = 'https://fixture.invalid/synthetic-playlist.m3u';
const stateBytes = (catalogId, previousCatalogId) => bytes({ key: 'active', catalogId,
  previousCatalogId: previousCatalogId || null, activePlaylistUrl: SOURCE, revision: 1 });

function fixture(count, seed, replacement) {
  let state = (seed ^ (replacement ? 0x7f4a7c15 : 0)) >>> 0;
  const rows = [];
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    if (i && i % 97 === 0) {
      rows.push(Object.assign({}, rows[i - 1]));
      continue;
    }
    const type = TYPES[i % 3];
    const token = state.toString(16).padStart(8, '0');
    rows.push({
      name: type === 'series' ? `Series ${i} S01E01` : `Title ${i}`,
      group: `Group ${i % 24}`, id: `synthetic-${i}`, logo: '',
      url: `https://fixture.invalid/${token}/${'synthetic-path-'.repeat(12)}${i}.m3u8`,
      type
    });
  }
  return rows;
}

function change(rows) {
  const result = rows.slice();
  for (let i = 13; i < result.length; i += 997) {
    result[i] = Object.assign({}, result[i], { group: 'Group 23' });
  }
  // A page move and a deletion: later boundaries shift, so no ordinal-reuse shortcut.
  if (result.length > PAGE * 4) result.splice(PAGE * 2, 0, ...result.splice(PAGE, PAGE));
  if (result.length > 200) result.splice(201, 1);
  return result;
}

function measureStart() {
  return { time: process.hrtime.bigint(), cpu: process.cpuUsage(), rss: process.memoryUsage().rss,
    heap: process.memoryUsage().heapUsed };
}
function sample(stats) {
  const m = process.memoryUsage();
  stats.rss = Math.max(stats.rss, m.rss);
  stats.heap = Math.max(stats.heap, m.heapUsed);
}
function measureEnd(stats) {
  const cpu = process.cpuUsage(stats.cpu);
  sample(stats);
  return { elapsedMs: Number(process.hrtime.bigint() - stats.time) / 1e6,
    cpuUserMs: cpu.user / 1000, cpuSystemMs: cpu.system / 1000,
    sampledPeakRssBytes: stats.rss, sampledPeakHeapUsedBytes: stats.heap };
}

function makePages(rows, mode, catalogId) {
  const start = measureStart();
  const pages = [], groups = new Map(), urls = new Map(), dictGroups = [], dictUrls = [];
  if (mode !== 'legacy') {
    Array.from(new Set(rows.map(row => row.group))).sort().forEach(group => {
      groups.set(group, dictGroups.length); dictGroups.push(group);
    });
  }
  const duplicates = new Map();
  let indexBytes = 0, identityIndexBytes = 0;
  const groupStats = new Map();
  const dictIndex = (map, list, value) => {
    if (!map.has(value)) { map.set(value, list.length); list.push(value); }
    return map.get(value);
  };
  for (let offset = 0; offset < rows.length; offset += PAGE) {
    const page = [];
    for (let i = offset; i < Math.min(offset + PAGE, rows.length); i++) {
      const row = rows[i], identity = JSON.stringify(row);
      const duplicate = duplicates.get(identity) || 0;
      duplicates.set(identity, duplicate + 1);
      const record = Catalog.encodeRecord(row, catalogId, i, duplicate);
      identityIndexBytes += bytes([[catalogId, record.stableId], [catalogId, i]]);
      const groupKey = record.groupId;
      if (!groupStats.has(groupKey)) groupStats.set(groupKey, { record, first: i, count: 0 });
      groupStats.get(groupKey).count++;
      if (mode === 'legacy') {
        page.push(record);
        // JSON UTF-8 encoded key + primary-key reference; not native IDB representation.
        indexBytes += bytes([[catalogId, record.type, i], [catalogId, i]]);
        indexBytes += bytes([[catalogId, record.type, groupKey, i], [catalogId, i]]);
      } else {
        const group = dictIndex(groups, dictGroups, row.group);
        const url = mode === 'compact' || mode === 'zlib' ?
          dictIndex(urls, dictUrls, row.url) : row.url;
        page.push([row.name, group, row.id, row.logo, url, TYPES.indexOf(row.type)]);
        // Proposed type/group indexes plus conservative full byIdentity below.
        indexBytes += bytes([[catalogId, row.type, group, i], [catalogId, i]]);
        indexBytes += bytes([[catalogId, row.type, i], [catalogId, i]]);
      }
    }
    const serialized = Buffer.from(JSON.stringify(page));
    const stored = mode === 'zlib' ? zlib.deflateSync(serialized) : serialized;
    pages.push({ raw: serialized, stored });
    sample(start);
  }
  let metadataBytes = 0;
  const dictionaryPages = [];
  if (mode === 'legacy') {
    const counts = { live: 0, movies: 0, series: 0 };
    const groupCounts = { live: 0, movies: 0, series: 0 };
    rows.forEach(row => counts[row.type]++);
    groupStats.forEach(g => {
      const r = g.record;
      groupCounts[r.type]++;
      const meta = { key: ['group', catalogId, r.type, r.groupId], kind: 'group', catalogId,
        type: r.type, groupId: r.groupId, name: r.group, count: g.count, firstSequence: g.first };
      metadataBytes += bytes(meta);
      indexBytes += bytes([[catalogId, r.type, g.first], meta.key]);
      indexBytes += bytes([catalogId, meta.key]);
    });
    const meta = { key: ['catalog', catalogId], kind: 'catalog', catalogId, formatVersion: 1,
      status: 'complete', committedCount: rows.length, expectedCount: rows.length, counts,
      groupCounts, revision: Math.ceil(rows.length / 250), syncedAt: 0, committedPlaylistUrl: SOURCE };
    metadataBytes += bytes(meta);
    // byCatalog indexes the catalog metadata as well.
    indexBytes += bytes([catalogId, meta.key]);
  } else {
    for (let i = 0; i < dictUrls.length; i += PAGE) {
      const raw = Buffer.from(JSON.stringify(dictUrls.slice(i, i + PAGE)));
      dictionaryPages.push({ raw, stored: mode === 'zlib' ? zlib.deflateSync(raw) : raw });
    }
    metadataBytes = bytes({ catalogId, count: rows.length, groups: dictGroups,
      urlDictionaryPages: dictionaryPages.length, types: TYPES, pages: pages.length }) +
      dictionaryPages.reduce((n, p) => n + p.stored.length, 0);
  }
  const pageBytes = pages.reduce((sum, p) => sum + p.stored.length, 0);
  if (mode === 'blocks') {
    const seen = new Map();
    for (const p of pages) {
      const id = blockId(p.raw);
      if (seen.has(id) && !seen.get(id).equals(p.raw)) throw new Error('BLOCK_ID_COLLISION');
      seen.set(id, p.raw);
    }
  }
  // Explicit generation manifest stores ordered page IDs and the dictionary above.
  const manifestBytes = mode === 'blocks' ?
    bytes({ catalogId, pages: pages.map(p => blockId(p.raw)) }) : 0;
  indexBytes += identityIndexBytes;
  const result = { mode, catalogId, pages, dictionaryPages, groups: dictGroups, urls: dictUrls,
    pageBytes, metadataBytes, manifestBytes, indexBytes, identityIndexBytes,
    payloadBytes: pageBytes + metadataBytes + manifestBytes };
  result.build = measureEnd(start);
  const read = measureStart();
  let decodedRows = 0;
  for (const page of dictionaryPages) {
    JSON.parse((mode === 'zlib' ? zlib.inflateSync(page.stored) : page.stored).toString('utf8'));
    sample(read);
  }
  for (const page of pages) {
    const data = mode === 'zlib' ? zlib.inflateSync(page.stored) : page.stored;
    decodedRows += JSON.parse(data.toString('utf8')).length;
    sample(read);
  }
  result.read = Object.assign(measureEnd(read), { decodedRows, pages: pages.length,
    dictionaryPages: dictionaryPages.length });
  const single = measureStart();
  const middle = pages[Math.floor(pages.length / 2)];
  let dictionaryRead = 0, decoded = [];
  if (middle) {
    decoded = JSON.parse((mode === 'zlib' ? zlib.inflateSync(middle.stored) : middle.stored).toString('utf8'));
    if (mode === 'compact' || mode === 'zlib') {
      const readGroups = JSON.parse(JSON.stringify(dictGroups));
      const required = new Set(decoded.map(tuple => Math.floor(tuple[4] / PAGE)));
      const lookup = new Map();
      for (const index of required) {
        const dictionary = dictionaryPages[index];
        lookup.set(index, JSON.parse((mode === 'zlib' ?
          zlib.inflateSync(dictionary.stored) : dictionary.stored).toString('utf8')));
        dictionaryRead++;
        sample(single);
      }
      decoded = decoded.map(tuple => ({ name: tuple[0], group: readGroups[tuple[1]], id: tuple[2],
        logo: tuple[3], url: lookup.get(Math.floor(tuple[4] / PAGE))[tuple[4] % PAGE],
        type: TYPES[tuple[5]] }));
    } else if (mode === 'blocks') {
      const readGroups = JSON.parse(JSON.stringify(dictGroups));
      decoded = decoded.map(tuple => ({ name: tuple[0], group: readGroups[tuple[1]], id: tuple[2],
        logo: tuple[3], url: tuple[4], type: TYPES[tuple[5]] }));
    }
  }
  result.singlePageRead = Object.assign(measureEnd(single), { decodedRows: decoded.length,
    dataPages: middle ? 1 : 0, dictionaryPages: dictionaryRead });
  return result;
}

function blockId(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}
function reusedBytes(previous, next) {
  if (!previous || previous.mode !== 'blocks' || next.mode !== 'blocks') return 0;
  const old = new Map();
  for (const page of previous.pages) {
    const id = blockId(page.raw);
    if (!old.has(id)) old.set(id, []);
    old.get(id).push(page);
  }
  let reused = 0;
  for (const page of next.pages) {
    const candidates = old.get(blockId(page.raw)) || [];
    // Equality is authoritative even in the event of a digest collision.
    if (candidates.some(candidate => !candidate.raw.equals(page.raw))) throw new Error('BLOCK_ID_COLLISION');
    if (candidates.length) reused += page.stored.length;
  }
  return reused;
}
function transition(previous, next, reuse) {
  const reused = reuse ? reusedBytes(previous, next) : 0;
  const oldPointer = previous ? stateBytes(previous.catalogId) : 0;
  const pointer = stateBytes(next.catalogId, previous && previous.catalogId);
  const cleanedPointer = stateBytes(next.catalogId);
  const prior = previous ? previous.payloadBytes + previous.indexBytes + oldPointer : 0;
  const nextTotal = next.payloadBytes + next.indexBytes;
  const writes = nextTotal - reused + pointer;
  const peak = prior + nextTotal - reused + Math.max(0, pointer - oldPointer);
  const fixedBudget = prior + Math.floor(prior / 10);
  return { oldBytes: prior, newPayloadBytes: next.payloadBytes, newIndexBytes: next.indexBytes,
    oldActivePointerBytes: oldPointer, newActivePointerBytes: pointer,
    reusedPageBytes: reused, additionalWriteBytes: writes, peakCoexistenceBytes: peak,
    afterCleanupBytes: nextTotal + cleanedPointer, retainedPreviousAfterPublishBytes: peak,
    syntheticQuota: { failBudgetBytes: Math.max(0, peak - 1), fail: peak > Math.max(0, peak - 1),
      successBudgetBytes: peak, success: true, oldPlusTenPercentBudgetBytes: fixedBudget,
      oldPlusTenPercentFeasible: peak <= fixedBudget } };
}

function protocol(fault) {
  const state = { active: 'old', previous: null, source: 'old-source', selection: 'old-selection',
    resume: 'independent-resume', settings: 'retained-settings',
    contents: { old: 'old-content', staged: 'new-content', orphan: 'orphan-content' },
    generations: { old: 10000, orphan: 200 }, blocked: false, published: false };
  function cleanup(id) {
    if (state.blocked || id === state.active || id === state.previous) return false;
    delete state.generations[id]; return true;
  }
  let appendedRows = 0;
  if (fault !== 'cleanup-before') {
    cleanup('orphan');
    appendedRows = fault === 'append-error' || fault === 'cancel' ||
      fault === 'append-error-cleanup-failure' ? 1300 : 10000;
    state.generations.staged = appendedRows;
  }
  if (fault === 'append-error' || fault === 'cancel') cleanup('staged');
  else if (fault === 'append-error-cleanup-failure' || fault === 'cleanup-before') {
    // Failed cleanup leaves the unreferenced generation for a later retry.
  } else {
    if (fault === 'uncertain-before' || fault === 'uncertain-after') state.blocked = true;
    if (fault !== 'uncertain-before') {
      // This assignment models one durable pointer/source/selection transaction.
      [state.active, state.previous, state.source, state.selection] =
        ['staged', 'old', 'new-source', 'new-selection'];
      state.published = true;
    }
    if (fault === 'cleanup-after') state.generations.orphan = 200;
  }
  const blockedDuringUncertainty = state.blocked;
  const protectedDeleteRefused = !cleanup(state.active);
  const previousDeleteRefused = !state.previous || !cleanup(state.previous);
  const writeRefusedWhileUncertain = !state.blocked || !cleanup(state.active === 'old' ? 'staged' : 'orphan');
  // Restart re-reads the durable pair before lifting the fence; no automatic deletion.
  state.blocked = false;
  const orphans = Object.keys(state.generations).filter(id => id !== state.active && id !== state.previous);
  return { active: state.active, previous: state.previous, source: state.source, selection: state.selection,
    resume: state.resume, settings: state.settings, activeContent: state.contents[state.active], appendedRows,
    activeRows: state.generations[state.active], published: state.published,
    previousRows: state.previous ? state.generations[state.previous] : 0,
    blockedDuringUncertainty, protectedDeleteRefused, previousDeleteRefused, writeRefusedWhileUncertain,
    orphanGenerations: orphans.length, orphanRows: orphans.reduce((n, id) => n + state.generations[id], 0),
    blockedAfterRestart: state.blocked };
}

function summarize(shape) {
  return { payloadBytes: shape.payloadBytes, pageBytes: shape.pageBytes,
    metadataAndDictionaryBytes: shape.metadataBytes, manifestBytes: shape.manifestBytes,
    indexKeyReferenceBytes: shape.indexBytes, identityLookupKeyReferenceBytes: shape.identityIndexBytes,
    pageCount: shape.pages.length, build: shape.build, pageAccessAndDecode: shape.read,
    singlePageAccessAndDecode: shape.singlePageRead };
}
function benchmark(sizes, repetitions, seed, source) {
  const runs = [];
  for (const count of sizes) {
    const base = fixture(count, seed, false);
    const scenarios = { unchanged: base, smallChanges: change(base),
      replacement: fixture(count, seed, true) };
    for (let run = 1; run <= repetitions; run++) {
      if (global.gc) global.gc();
      const oldLegacy = makePages(base, 'legacy', 'old');
      for (const mode of ['legacy', 'compact', 'blocks', 'zlib']) {
        const old = mode === 'legacy' ? oldLegacy : makePages(base, mode, 'old');
        for (const [scenario, rows] of Object.entries(scenarios)) {
          const next = makePages(rows, mode, 'new');
          runs.push({ count, run, scenario, mode, shape: summarize(next),
            firstImport: transition(null, next, false),
            followingSync: transition(old, next, true),
            firstMigrationFromLegacy: transition(oldLegacy, next, false),
            protocolFaultModel: 'faults (shared intended protocol, not product tests)' });
        }
      }
    }
  }
  const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return { schemaVersion: 1, sourceReference: source,
    behavioralReference: 'c70a72e73919a32a74184daaa03f3127af0792a0',
    sourceSha256: { benchmark: digest(__filename), catalog: digest(path.join(__dirname, '../js/catalog.js')) },
    seed, sizes, repetitions,
    commands: ['node --expose-gc scripts/benchmark-storage-6b.js > docs/PHASE-6B-STORAGE-BENCHMARK.json',
      'node --test tests/storage-6b.test.js'],
    environment: { node: process.version, zlib: process.versions.zlib, platform: os.platform(),
      release: os.release(), architecture: os.arch(), cpu: os.cpus()[0].model, logicalCpus: os.cpus().length },
    parameters: { pageRows: PAGE, modeledAppendBatchRows: PAGE, actualLegacyAppendBatchRows: 250,
      serializedEncoding: 'UTF-8 JSON bytes',
      quotaUnit: 'arbitrary logical bytes', quotaBudgets: 'exact peak and one byte less' },
    notes: [
      'Synthetic host analytical model, not actual product behavior, physical quota, IndexedDB overhead, TV performance or an implementation guarantee.',
      'Legacy URL occurs in both url and stableId in each actual entry; no separate URL object store exists. Index estimates serialize key and primary-key reference as JSON.',
      'Index byte estimates are secondary keys and their primary-key references only; primary key fields are included in record JSON, but native primary-key storage overhead is unknown and excluded.',
      'Active pointer/source is one replaced record, counted in transition totals; legacy catalog metadata also contains committed source. Active pointer values and source are synthetic and lengths approximate.',
      'Pages model bounded batches; legacy page arrays approximate per-record JSON plus array delimiters. Metadata revision/timestamp and proposed indexes are simplified.',
      'Compact and zlib use a generation-local URL dictionary in bounded pages; block pages use group dictionaries and full URLs. Every variant estimates the full legacy byIdentity key and primary reference; other proposed indexes and retrieval behavior are analytical, not proven equivalent.',
      'Block reuse requires matching SHA-256 and exact serialized bytes; digest collision aborts rather than aliasing. Ordered manifest and dictionaries are rewritten. Full pages, including shifted boundaries, are compared.',
      'Block payload counts each page reference even when equal within a generation, conservatively overestimating storage if same-generation blocks are deduplicated.',
      'Additional writes estimate logical materialization, not cumulative repeated metadata/index rewrites, transaction amplification or native bytes. Payload and index estimates exclude native storage overhead, temporary engine allocations and unrelated settings/history. Previous remains protected after publication; afterCleanup is hypothetical later retirement after it is no longer protected.',
      'Memory is sampled at page boundaries, process-wide and affected by prior runs; CPU and timing are host measurements. Page access decodes every page, not a TV first-list measurement.',
      'The single middle-page measurement resolves its group and needed URL dictionary pages; it does not reconstruct duplicate ordinals or benchmark persisted identity lookups.',
      'Node built-in zlib is an isolated comparison only; no Tizen codec support or deployment is claimed.',
      'Synthetic quota outcomes compare the full logical coexistence estimate against arbitrary finite budgets including old size plus 10%; they are not device capacity predictions.',
      'Fault results specify an intended shared protocol model for all transitions, not a test of the product or durable storage.',
      'This isolated analysis command is not included in the repository CI explicit test list.'
    ],
    faults: Object.fromEntries(['append-error', 'cancel', 'append-error-cleanup-failure', 'uncertain-before', 'uncertain-after',
      'cleanup-before', 'cleanup-after', 'success'].map(name => [name, protocol(name)])), runs };
}
module.exports = { PAGE, fixture, change, makePages, reusedBytes, transition, protocol, benchmark };
if (require.main === module) {
  const source = require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  process.stdout.write(JSON.stringify(benchmark([10000, 75000, 100000], 3, DEFAULT_SEED, source), null, 2) + '\n');
}
