#!/usr/bin/env node
'use strict';

// Generates fictional M3U/M3U Plus entries. Every URL uses the reserved .invalid TLD.
var fs = require('fs');
var path = require('path');
var makePlaylist = require('./synthetic-playlist-fixture').makePlaylist;

function main(argv) {
  var count = Number(argv[2] || 2000);
  var out = argv[3];
  if (!Number.isInteger(count) || count < 1) {
    process.stderr.write('Usage: node scripts/generate-synthetic-playlist.js <count> [output.m3u]\n');
    return 2;
  }
  var playlist = makePlaylist(count);
  if (out) {
    var target = path.resolve(out);
    fs.writeFileSync(target, playlist, 'utf8');
    process.stdout.write('Wrote ' + count + ' synthetic entries to ' + target + '\n');
  } else {
    process.stdout.write(playlist);
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv);
module.exports = { makePlaylist: makePlaylist };
