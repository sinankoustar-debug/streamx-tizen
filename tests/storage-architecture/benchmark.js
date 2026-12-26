/* Host-only synthetic model benchmark; see the report for scope and exclusions. */
'use strict';
var os = require('os');
var lab = require('./model');
var sizes = [2000, 10000, 50000], repeats = 3;
var kinds = ['production', 'compact', 'hybrid'];
function timed(fn) {
  var start = process.hrtime();
  var value = fn(), elapsed = process.hrtime(start);
  return { ms: elapsed[0] * 1000 + elapsed[1] / 1000000, value: value };
}
function run(kind, count) {
  var rows = lab.fixture(count), next = lab.fixture(count, count), m = lab.create(kind), t, out = {}, source, target;
  m.stage('old');
  m.append('old', rows);
  m.seal('old', count);
  m.publish('old', 'source-old');
  m.stage('new');
  t = timed(function () { m.append('new', next); }); out.append = t.ms;
  t = timed(function () { m.seal('new', count); }); out.verify = t.ms;
  out.size = m.size('new');
  out.peak = m.size('old').total + out.size.total;
  m.publish('new', 'source-new');
  t = timed(function () { return m.startup(); }); out.startup = t.ms;
  ['group', 'search', 'series'].forEach(function (name, i) {
    t = timed(function () { return lab.query(m.read('new'), name, ['Group 0', 'title 12', 'Show 2'][i]); });
    out[name] = t.ms; out[name + 'Count'] = t.value.length;
  });
  t = timed(function () { m.publish('old', 'source-old'); }); out.rollback = t.ms;
  t = timed(function () { m.cleanup('new'); }); out.cleanup = t.ms;
  source = lab.create('production');
  source.stage('source'); source.append('source', rows); source.seal('source', count);
  source.publish('source', 'source-old');
  target = lab.create(kind);
  t = timed(function () {
    target.stage('converted'); target.append('converted', source.read('source'));
    target.seal('converted', count); target.publish('converted', 'source-old');
  });
  out.migration = t.ms;
  return out;
}
function summary(values) {
  values.sort(function (a, b) { return a - b; });
  return { median: values[Math.floor(values.length / 2)], min: values[0], max: values[values.length - 1] };
}
console.log(JSON.stringify({ node: process.version, platform: os.platform(), arch: os.arch(),
  cpu: os.cpus()[0].model, repeats: repeats, sizes: sizes }));
sizes.forEach(function (size) {
  kinds.forEach(function (kind) {
    var runs = [], results = {}, metrics = ['append', 'verify', 'startup', 'group', 'search', 'series', 'migration', 'rollback', 'cleanup'], i;
    for (i = 0; i < repeats; i += 1) {
      if (global.gc) global.gc();
      runs.push(run(kind, size));
    }
    metrics.forEach(function (metric) { results[metric] = summary(runs.map(function (r) { return r[metric]; })); });
    results.size = runs[0].size; results.peak = runs[0].peak;
    results.counts = [runs[0].groupCount, runs[0].searchCount, runs[0].seriesCount];
    console.log(JSON.stringify({ kind: kind, rows: size, result: results }));
  });
});
