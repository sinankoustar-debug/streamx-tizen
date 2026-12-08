#!/usr/bin/env node
'use strict';

// Offline Phase 0 baseline. Parses the production parser without editing app.js,
// then times the equivalent active-view, category collection, and search passes.
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var makePlaylist = require('./generate-synthetic-playlist').makePlaylist;
var root = path.resolve(__dirname, '..');
var appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function extractFunction(name) {
  var start = appSource.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('Could not find production function ' + name);
  var end = appSource.indexOf('\nfunction ', start + 1);
  if (end < 0) throw new Error('Could not find end of production function ' + name);
  return appSource.slice(start, end).trim();
}

var parserContext = {};
vm.runInNewContext(extractFunction('parseAttributes') + '\n' + extractFunction('parseM3U') +
  '\nthis.parseM3U = parseM3U;', parserContext, { timeout: 1000 });
var parseM3U = parserContext.parseM3U;

function time(fn) {
  var start = process.hrtime();
  var result = fn();
  var elapsed = process.hrtime(start);
  return { ms: elapsed[0] * 1000 + elapsed[1] / 1e6, result: result };
}

function benchmark(count) {
  var text = makePlaylist(count);
  var before = process.memoryUsage();
  var parsed = time(function () { return parseM3U(text); });
  var entries = parsed.result;
  if (entries.length !== count) throw new Error('Expected ' + count + ' parsed entries, got ' + entries.length);
  if (entries.some(function (e) { return !/\.invalid\//.test(e.url); })) {
    throw new Error('Synthetic playlist contains a URL outside the reserved .invalid domain');
  }
  var active = time(function () {
    return entries.filter(function (e) { return e.type === 'live'; });
  });
  var list = active.result;
  var grouped = time(function () {
    var groups = ['Alle'];
    list.forEach(function (e) { if (groups.indexOf(e.group) < 0) groups.push(e.group); });
    return groups;
  });
  var searched = time(function () {
    var q = 'fictional';
    var category = 'Alle';
    return list.filter(function (e) {
      return (category === 'Alle' || e.group === category) &&
        (!q || e.name.toLowerCase().indexOf(q) >= 0 || e.group.toLowerCase().indexOf(q) >= 0);
    });
  });
  var after = process.memoryUsage();
  return {
    requestedEntries: count,
    parsedEntries: entries.length,
    parsedTypeCounts: entries.reduce(function (a, e) { a[e.type] = (a[e.type] || 0) + 1; return a; }, {}),
    syntheticBytes: Buffer.byteLength(text, 'utf8'),
    timingsMs: {
      parseM3U: Number(parsed.ms.toFixed(3)),
      activeItemsFilter: Number(active.ms.toFixed(3)),
      categoryCollectionIndexOf: Number(grouped.ms.toFixed(3)),
      categoryAndSearchFilter: Number(searched.ms.toFixed(3))
    },
    groupCountIncludingAll: grouped.result.length,
    searchResultCount: searched.result.length,
    processMemoryMiB: {
      rssBefore: Number((before.rss / 1048576).toFixed(2)),
      rssAfter: Number((after.rss / 1048576).toFixed(2)),
      heapUsedBefore: Number((before.heapUsed / 1048576).toFixed(2)),
      heapUsedAfter: Number((after.heapUsed / 1048576).toFixed(2))
    }
  };
}

var sizes = process.argv.slice(2).map(Number);
if (!sizes.length) sizes = [2000, 10000, 50000];
if (sizes.some(function (n) { return !Number.isInteger(n) || n < 1; })) {
  process.stderr.write('Usage: node scripts/benchmark-playlist.js [2000 10000 50000]\n');
  process.exit(2);
}
var output = {
  runtime: process.version,
  platform: process.platform + ' ' + process.arch,
  note: 'Offline synthetic workload; timings are local Node measurements, not Tizen TV results.',
  results: sizes.map(benchmark)
};
process.stdout.write(JSON.stringify(output, null, 2) + '\n');
