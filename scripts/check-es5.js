#!/usr/bin/env node
'use strict';
// Host-only: reuse Node's bundled grammar parser, no npm install. Fail closed if
// this internal host-tool path changes. It is never shipped as a TV dependency.
var fs = require('fs');
var path = require('path');
var acorn;
try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); }
catch (ignore) { throw new Error('ES5 parser unavailable. Run with node --expose-internals; no dependencies were installed.'); }
var files = ['js/startup-trace.js','js/series-browser.js','app.js', 'js/performance-metrics.js', 'js/list-data.js', 'js/logo-loader.js','js/remote-controller.js','js/player-avplay.js','js/resume-store.js','js/playback-session.js','js/vod-controls.js','js/playback-ui.js','js/virtual-list.js', 'js/m3u-parser.js', 'js/catalog.js', 'js/idb-store.js', 'js/catalog-repository.js', 'js/catalog-browser.js'];
files.forEach(function (name) {
  acorn.parse(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), { ecmaVersion: 5 });
  process.stdout.write('ES5 PASS ' + name + '\n');
});
var html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),script=/<script\b([^>]*)>([\s\S]*?)<\/script>/g,match,count=0;
while((match=script.exec(html))){if(/\bsrc\s*=/.test(match[1]))continue;acorn.parse(match[2],{ecmaVersion:5});count++;}
process.stdout.write('ES5 PASS '+count+' inline startup markers\n');
