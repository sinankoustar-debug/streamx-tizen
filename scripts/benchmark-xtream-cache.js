#!/usr/bin/env node
'use strict';
// Isolated synthetic host model; no application, network, IndexedDB or TV.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const os = require('node:os');

const TYPES = ['live', 'movies', 'series'];
const VARIANTS = ['objects', 'compact', 'hybrid'];
const SIZES = [2000, 10000, 50000, 76080];
const PAGE_LIMIT = 50;
const CACHE_LIMIT = 900;
const QUERY = 'needle';
const now = () => Number(process.hrtime.bigint()) / 1e6;
const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

function fixture(size, revision) {
 const groups = TYPES.map(type => Array.from({length: 81}, (_, i) =>
  ({category_id: String(i), category_name: type + ' group ' + i})));
 const titles = TYPES.map(() => []);
 for (let i = 0; i < size; i++) {
  const type = i % 3;
  const record = {
   name: (i % 997 === 0 ? 'Needle ' : 'Title ') + i + ' ' + 'x'.repeat(i % 41),
   category_id: String(i % 81),
   description: 'Synthetic metadata ' + revision + ' ' + 'd'.repeat((i * 13) % 181),
   year: String(1980 + i % 46), rating: String((i % 100) / 10),
   extension: i % 2 ? 'mp4' : 'mkv'
  };
  record[type === 2 ? 'series_id' : 'stream_id'] = String(i + 1);
  titles[type].push(record);
 }
 return {groups, titles};
}

function normalized(type, record) {
 return {
  id: type + ':' + (type === 'series' ? record.series_id : record.stream_id),
  type, name: record.name, group: type + ' group ' + record.category_id,
  description: record.description, year: record.year
 };
}
function pack(item) {
 return [item.id, TYPES.indexOf(item.type), item.name, item.group, item.description, item.year];
}
function unpack(item) {
 return {id:item[0], type:TYPES[item[1]], name:item[2], group:item[3], description:item[4], year:item[5]};
}
function makeModel(variant, size, observe, options) {
 options = options || {};
 let cache = [], cacheComplete = false, revision = 0, requests = 0, transferredBytes = 0, maxInflight = 0;
 function receive(revision) {
  // The six complete responses and JSON parse copy coexist in this host model.
  requests += 6;
  maxInflight = Math.max(maxInflight, 6);
  const original = fixture(size, revision);
  const wire = JSON.stringify(original);
  transferredBytes += Buffer.byteLength(wire, 'utf8');
  const parsed = JSON.parse(wire);
  parsed.complete = !options.incomplete;
  if (!parsed.complete) parsed.titles[2] = [];
  observe('providerAndCopies');
  return parsed;
 }
 function refresh(nextRevision) {
  const response = receive(nextRevision);
  const next = [];
  TYPES.forEach((type, index) => response.titles[index].forEach(record => {
   if (variant !== 'hybrid' || next.length < CACHE_LIMIT) {
    const item = normalized(type, record);
    next.push(variant === 'objects' ? item : pack(item));
   }
  }));
  observe('providerAndOldAndNewCache');
  cache = next;
  revision = nextRevision;
  cacheComplete = response.complete && (variant !== 'hybrid' || size <= CACHE_LIMIT);
  return {complete:cacheComplete, count:cache.length};
 }
 function firstPage() {
  return cache.slice(0, PAGE_LIMIT).map(item => variant === 'objects' ? item : unpack(item));
 }
 function search() {
  let matches = 0, complete = cacheComplete;
  const first = [];
  function consider(item) {
   if (item.name.toLowerCase().includes(QUERY)) {
    matches++;
    if (first.length < PAGE_LIMIT) first.push(item);
   }
  }
  if (variant === 'hybrid' && size > CACHE_LIMIT) {
   const response = receive(revision);
   complete = response.complete;
   TYPES.forEach((type, index) => response.titles[index].forEach(record => consider(normalized(type, record))));
   observe('fullSearchWithProvider');
  } else cache.forEach(item => consider(variant === 'objects' ? item : unpack(item)));
  return {complete, matches, first};
 }
 function cachedSearch() {
  let matches = 0;
  cache.forEach(item => {
   const name = variant === 'objects' ? item.name : item[2];
   if (name.toLowerCase().includes(QUERY)) matches++;
  });
  return {complete:cacheComplete, matches};
 }
 function episodes() {
  requests++;
  maxInflight = Math.max(maxInflight, 1);
  const data = Array.from({length:12}, (_, i) => ({
   id:String(i + 1), season:1 + Math.floor(i / 6),
   title:'Synthetic episode ' + (i + 1), description:'Episode metadata ' + 'e'.repeat(i * 7)
  }));
  transferredBytes += bytes(data);
  observe('episodes');
  return data.length;
 }
 return {
  refresh, firstPage, search, cachedSearch, episodes,
  stats: () => ({retainedRecords:cache.length, retainedLogicalBytes:bytes(cache), requests, transferredBytes, maxInflight})
 };
}

function runOne(variant, size, repetition) {
 assert(VARIANTS.includes(variant) && SIZES.includes(size));
 const samples = {};
 const observe = label => { samples[label] = process.memoryUsage().heapUsed; };
 if (global.gc) global.gc();
 observe('baseline');
 const model = makeModel(variant, size, observe);
 let t = now();
 const initial = model.refresh(0), first = model.firstPage(), firstPageMs = now() - t;
 const retained = model.stats(), cached = model.cachedSearch();
 t = now(); const search = model.search(), searchMs = now() - t;
 t = now(); const refreshed = model.refresh(1), refreshMs = now() - t;
 t = now(); const episodeCount = model.episodes(), episodeMs = now() - t;
 const totals = model.stats();
 assert.equal(first.length, Math.min(PAGE_LIMIT, size));
 assert.equal(search.complete, true);
 assert.equal(search.matches, Math.floor((size - 1) / 997) + 1);
 assert.equal(refreshed.count, variant === 'hybrid' ? Math.min(size, CACHE_LIMIT) : size);
 assert.equal(cached.complete, initial.complete);
 return {
  variant, titles:size, repetition, episodeCount, firstPageMs, searchMs, refreshMs, episodeMs,
  initialComplete:initial.complete, cachedSearchComplete:cached.complete,
  searchMatches:search.matches, searchFirstCount:search.first.length,
  ...retained, totalRequests:totals.requests, totalTransferredBytes:totals.transferredBytes,
  maxInflight:totals.maxInflight, heapSamplesBytes:samples,
  maxSampledHeapBytes:Math.max(...Object.values(samples))
 };
}

function main() {
 if (process.argv[2] === '--one') {
  console.log(JSON.stringify(runOne(process.argv[3], Number(process.argv[4]), Number(process.argv[5]))));
  return;
 }
 const raw = [];
 for (const size of SIZES) for (const variant of VARIANTS) for (let repetition = 1; repetition <= 3; repetition++) {
  const child = spawnSync(process.execPath, ['--expose-gc', __filename, '--one', variant, String(size), String(repetition)],
   {encoding:'utf8', maxBuffer:1024 * 1024});
  if (child.status !== 0) throw new Error('XTREAM_MODEL_RUN_FAILED ' + variant + ' ' + size);
  raw.push(JSON.parse(child.stdout));
 }
 const report = {
  description:'Synthetic isolated Node host model; not TV, real network, real IDB, app, or native playback',
  runtime:{node:process.version, platform:process.platform, arch:process.arch, cpus:os.cpus().length},
  repetitions:3, sizes:SIZES, variants:VARIANTS, pageLimit:PAGE_LIMIT, hybridRecordLimit:CACHE_LIMIT,
  fixture:'Deterministic three title types, 81 categories/type, variable names and descriptions; 12 on-demand episodes separately',
  limits:'Full provider responses and JSON copies included; sampled heap is not true peak. Logical bytes are UTF-8 JSON, not physical storage.',
  raw
 };
 console.log(JSON.stringify(report, null, 2));
}
if (require.main === module) {
 try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {fixture, makeModel, runOne, PAGE_LIMIT, CACHE_LIMIT};
