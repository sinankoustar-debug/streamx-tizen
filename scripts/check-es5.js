#!/usr/bin/env node
'use strict';
// Host-only: reuse Node's bundled grammar parser, no npm install. Fail closed if
// this internal host-tool path changes. It is never shipped as a TV dependency.
var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');
var acorn;
try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); }
catch (ignore) { throw new Error('ES5 parser unavailable. Run with node --expose-internals; no dependencies were installed.'); }
var files = ['js/startup-trace.js','js/series-browser.js','app.js', 'js/performance-metrics.js', 'js/list-data.js', 'js/logo-loader.js','js/remote-controller.js','js/player-avplay.js','js/resume-store.js','js/credential-session.js','js/xtream-source-adapter.js','js/xtream-page-bridge.js','js/xtream-play-resolver.js','js/xtream-transport-lifecycle.js','js/xtream-source-controller.js','js/xtream-live-test-view.js','tests/helpers/credential-keymanager-prototype.js','tests/helpers/credential-journal-prototype.js','tests/helpers/xtream-sequential-scope-prototype.js','tests/helpers/xtream-category-capability-prototype.js','js/xtream-fetch-slot-pool.js','js/xtream-category-ram-cache.js','js/xtream-category-on-demand.js','js/xtream-fetch-lifecycle.js','js/xtream-fetch-api-transport.js','js/playback-session.js','js/vod-controls.js','js/playback-ui.js','js/virtual-list.js', 'js/m3u-parser.js', 'js/catalog.js', 'js/idb-store.js', 'js/catalog-repository.js', 'js/catalog-browser.js'];
function checkInlineScripts(html) {
  var output;
  try {
    output = childProcess.execFileSync('python3', [path.join(__dirname, 'extract-inline-scripts.py')], {
      input: html, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (ignore) { throw new Error('INLINE_SCRIPT_EXTRACTION_FAILED'); }
  var scripts = JSON.parse(output);
  scripts.forEach(function (script) { acorn.parse(script, { ecmaVersion: 5 }); });
  return scripts.length;
}
if (require.main === module) {
  files.forEach(function (name) {
    acorn.parse(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), { ecmaVersion: 5 });
    process.stdout.write('ES5 PASS ' + name + '\n');
  });
  var html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),count=checkInlineScripts(html);
  process.stdout.write('ES5 PASS '+count+' inline startup markers\n');
}
module.exports = { checkInlineScripts: checkInlineScripts };
