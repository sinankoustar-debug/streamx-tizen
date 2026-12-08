#!/usr/bin/env node
'use strict';

// Generates fictional M3U/M3U Plus entries. Every URL uses the reserved .invalid TLD.
var fs = require('fs');
var path = require('path');

function makePlaylist(count) {
  var lines = ['#EXTM3U'];
  for (var i = 1; i <= count; i += 1) {
    var kind = i % 10 < 7 ? 'live' : (i % 10 < 9 ? 'movies' : 'series');
    var groupNumber = Math.floor((i - 1) / 50) % 40 + 1;
    var group = kind === 'live' ? 'Synthetic Live ' + groupNumber :
      (kind === 'movies' ? 'Synthetic Movies ' + groupNumber : 'Synthetic Series ' + groupNumber);
    var name = (kind === 'live' ? 'Fictional Channel ' : kind === 'movies' ? 'Imaginary Film, Vol. ' : 'Made Up Series ') + i;
    lines.push('#EXTINF:-1 tvg-id="synthetic.' + i + '.invalid" tvg-name="' + name +
      '" tvg-logo="https://images.streamx-test.invalid/logo/' + i + '.png" group-title="' + group + '",' + name);
    if (i % 3 === 0) lines.push('#EXTGRP:' + group);
    lines.push('https://streamx-test.invalid/' + kind + '/' + i + '/index.m3u8');
  }
  return lines.join('\n') + '\n';
}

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
