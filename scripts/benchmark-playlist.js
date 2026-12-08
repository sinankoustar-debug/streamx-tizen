#!/usr/bin/env node
'use strict';
// Host-only: immutable Phase-0 parser and current parser, identical generated input.
// No app execution, network, private configuration, or arbitrary playlist file input.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const legacy = require('../tests/fixtures/phase0-parser');
const parser = require('../js/m3u-parser');
const catalog = require('../js/catalog');
const makePlaylist = require('./generate-synthetic-playlist').makePlaylist;
const repeats = 5;
function timed(fn) { const start = process.hrtime.bigint(); const result = fn(); return { ms: Number(process.hrtime.bigint() - start) / 1e6, result }; }
function rounded(n) { return Number(n.toFixed(3)); }
function stats(values) { const sorted = values.slice().sort((a,b) => a-b); return { median: rounded(sorted[Math.floor(sorted.length/2)]), min: rounded(sorted[0]), max: rounded(sorted[sorted.length-1]) }; }
function counts(entries) { const result = { live: 0, movies: 0, series: 0 }; for (const e of entries) result[e.type]++; return result; }
function oldPasses(entries) {
  const active = timed(() => entries.filter(e => e.type === 'live'));
  const groups = timed(() => { const result = ['Alle']; for (const e of active.result) if (result.indexOf(e.group) < 0) result.push(e.group); return result; });
  const search = timed(() => active.result.filter(e => e.name.toLowerCase().indexOf('fictional') >= 0 || e.group.toLowerCase().indexOf('fictional') >= 0));
  return { activeMs: active.ms, groupsMs: groups.ms, searchMs: search.ms, searchCount: search.result.length, groups: groups.result.length };
}
function sampleLegacy(text, size) {
  const parsed = timed(() => legacy.parse(text)); assert.equal(parsed.result.length, size);
  return { parseMs: parsed.ms, counts: counts(parsed.result), passes: oldPasses(parsed.result) };
}
function sampleCurrent(text, size) {
  const parsed = timed(() => parser.parse(text)); assert.equal(parsed.result.length, size);
  const indexed = timed(() => { const b = catalog.createBuilder({ catalogId: 'benchmark' }); b.addBatch(parsed.result); return b.finish(size); });
  const c = indexed.result;
  const reference = oldPasses(parsed.result); // Same corrected records for index comparisons.
  const groups = timed(() => c.getGroups('live'));
  const allSearch = timed(() => c.query({ type: 'live', search: 'fictional', limit: size }));
  assert.equal(allSearch.result.total, reference.searchCount);
  const group = groups.result[0];
  const groupPage = timed(() => c.query({ type: 'live', groupId: group.id, limit: 50 }));
  const scoped = timed(() => c.query({ type: 'live', groupId: group.id, search: '1', limit: 50 }));
  const cached = timed(() => c.query({ type: 'live', groupId: group.id, search: '1', offset: 1, limit: 50 }));
  assert.equal(cached.result.scanned, 0); assert(scoped.result.scanned <= group.count);
  return { parseMs: parsed.ms, indexMs: indexed.ms, counts: c.summary().counts, reference,
    groupsMs: groups.ms, allSearchMs: allSearch.ms, groupPageMs: groupPage.ms, groupSearchMs: scoped.ms, cachedPageMs: cached.ms,
    scopedRecordsScanned: scoped.result.scanned, liveCount: c.count({ type: 'live' }) };
}
async function asyncSample(text, size) {
  const b = catalog.createBuilder({ catalogId: 'async-benchmark' });
  let slices = 0, maxSliceMs = 0, maxBatch = 0, ticks = 0, maxGap = 0;
  const start = process.hrtime.bigint(); let last = start;
  const heartbeat = setInterval(() => { const now = process.hrtime.bigint(); maxGap = Math.max(maxGap, Number(now-last)/1e6); last = now; ticks++; }, 5);
  try {
    await new Promise((resolve, reject) => parser.parseAsync(text, {
      batchSize: 250,
      schedule(fn) { return setTimeout(() => { const measured = timed(fn); slices++; maxSliceMs = Math.max(maxSliceMs, measured.ms); }, 0); },
      unschedule: clearTimeout,
      onBatch(batch, progress, resume) { maxBatch = Math.max(maxBatch, batch.length); b.addBatch(batch); resume(); },
      onComplete(progress) { try { assert.equal(progress.entries, size); b.finish(size); resolve(); } catch(e) { reject(e); } }, onError: reject
    }));
    assert(maxBatch <= 250); if (size >= 2000) assert(ticks > 0);
    return { wallMs: rounded(Number(process.hrtime.bigint()-start)/1e6), slices, maxBatchRecords: maxBatch,
      maxSliceIncludingIndexMs: rounded(maxSliceMs), heartbeatIntervalMs: 5, heartbeatTicks: ticks, maxObservedHeartbeatGapMs: rounded(maxGap) };
  } finally { clearInterval(heartbeat); }
}
async function benchmark(size) {
  const text = makePlaylist(size);
  const before = process.memoryUsage();
  sampleLegacy(text, size); sampleCurrent(text, size);
  const old = [], current = [];
  for (let i = 0; i < repeats; i++) {
    if (global.gc) global.gc();
    if (i % 2) { current.push(sampleCurrent(text, size)); old.push(sampleLegacy(text, size)); }
    else { old.push(sampleLegacy(text, size)); current.push(sampleCurrent(text, size)); }
  }
  if (global.gc) global.gc();
  const asynchronous = await asyncSample(text, size);
  const after = process.memoryUsage();
  return { requestedEntries: size, syntheticBytes: Buffer.byteLength(text, 'utf8'), syntheticSha256: crypto.createHash('sha256').update(text).digest('hex'),
    legacyTypeCounts: old[0].counts, currentTypeCounts: current[0].counts,
    timingsMs: {
      legacyParser: stats(old.map(s => s.parseMs)), currentParser: stats(current.map(s => s.parseMs)), currentIndexAndValidation: stats(current.map(s => s.indexMs)),
      legacyActiveFilter: stats(old.map(s => s.passes.activeMs)), legacyGroupsIndexOf: stats(old.map(s => s.passes.groupsMs)), legacySubstringSearch: stats(old.map(s => s.passes.searchMs)),
      sameCurrentRecordsActiveFilter: stats(current.map(s => s.reference.activeMs)), sameCurrentRecordsGroupsIndexOf: stats(current.map(s => s.reference.groupsMs)),
      sameCurrentRecordsSubstringSearch: stats(current.map(s => s.reference.searchMs)), indexedGroupList: stats(current.map(s => s.groupsMs)),
      indexedAllLiveSubstringSearch: stats(current.map(s => s.allSearchMs)), indexedGroupPage: stats(current.map(s => s.groupPageMs)),
      indexedGroupSearch: stats(current.map(s => s.groupSearchMs)), cachedGroupSearchPage: stats(current.map(s => s.cachedPageMs))
    }, scopedRecordsScanned: current[0].scopedRecordsScanned, liveCount: current[0].liveCount, asynchronous,
    memorySnapshotsMiB: { heapBefore: rounded(before.heapUsed/1048576), heapAfter: rounded(after.heapUsed/1048576), rssBefore: rounded(before.rss/1048576), rssAfter: rounded(after.rss/1048576) } };
}
async function main() {
  const args = process.argv.slice(2); let outputPath = null;
  const sizes = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--output') { outputPath = args[++i]; if (!outputPath) throw new Error('OUTPUT_PATH_REQUIRED'); }
    else { const value = Number(args[i]); if (!Number.isSafeInteger(value) || value < 1 || value > 500000) throw new Error('SYNTHETIC_SIZE_INVALID'); sizes.push(value); }
  }
  if (!sizes.length) sizes.push(2000,10000,50000,100000);
  const results = [];
  for (const size of sizes) results.push(await benchmark(size));
  const output = { runtime: process.version, v8: process.versions.v8, platform: process.platform+' '+process.arch,
    sourceSha256: Object.fromEntries(['js/m3u-parser.js','js/catalog.js','tests/fixtures/phase0-parser.js'].map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', file))).digest('hex')])),
    conditions: { repetitions: repeats, warmupPerSize: 1, orderAlternated: true, explicitGcOutsideTimings: Boolean(global.gc),
      note: 'Offline synthetic Node host measurements, not TV results. Synchronous metrics are median/min/max; asynchronous pipeline is one separate run. Memory snapshots are not peaks or TV memory. Corrected quoted commas change type membership; sameCurrentRecords metrics isolate index comparisons.' }, results };
  const json = JSON.stringify(output, null, 2)+'\n';
  if (outputPath) fs.writeFileSync(path.resolve(outputPath), json, 'utf8');
  process.stdout.write(json);
}
main().catch(() => { process.stderr.write('Synthetic benchmark failed; no playlist data logged.\n'); process.exitCode = 1; });
