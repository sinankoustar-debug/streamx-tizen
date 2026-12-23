'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
let acorn;
try {
  acorn = require('internal/deps/acorn/acorn/dist/acorn');
} catch (error) {
  throw new Error('Node internal ES5 parser unavailable; run with --expose-internals.');
}

const appFiles = ['app.js', 'core.js', 'metrics.js', 'storage.js', 'fenced-idb.js', 'owner-ui.js', 'owner-metrics.js'];
for (const name of appFiles) {
  const source = fs.readFileSync(path.join(root, 'app', name), 'utf8');
  acorn.parse(source, { ecmaVersion: 5 });
  process.stdout.write('ES5 PASS app/' + name + '\n');
}

const fencedOwner = fs.readFileSync(path.join(root, 'owner/fenced-idb.js'), 'utf8');
acorn.parse(fencedOwner, { ecmaVersion: 5 });
process.stdout.write('ES5 PASS owner/fenced-idb.js\n');
assert.match(fencedOwner, /StreamX-Phase6C2-Fenced-IDB-Lab-v1/);
assert.match(fencedOwner, /getRandomValues/);
assert.doesNotMatch(fencedOwner, /indexedDB\.databases\s*\(|deleteDatabase|XMLHttpRequest|fetch\s*\(/);
assert.doesNotMatch(fencedOwner, /Owner\.prototype\._(?:db|mutate|finishOpen|requireOpen)/);

const config = fs.readFileSync(path.join(root, 'app/config.xml'), 'utf8');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const storage = fs.readFileSync(path.join(root, 'app/storage.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'app/core.js'), 'utf8');
assert.match(config, /id="http:\/\/streamx-lab\.invalid\/phase-6c2-idb\/widget"/);
assert.match(config, /id="Sx6C2Lab\.Main" package="Sx6C2Lab" required_version="4\.0"/);
assert.match(config, /<tizen:profile name="tv-samsung"\/>/);
assert.doesNotMatch(config, /<tizen:privilege/);
assert.doesNotMatch(config, /<access\b/);
assert.doesNotMatch(storage, /(?:indexedDB|root\.indexedDB)\.databases\s*\(/);
assert.doesNotMatch(storage, /deleteDatabase|localStorage|XMLHttpRequest|fetch\s*\(/);
assert.match(storage, /byType/);
assert.match(storage, /byGroup/);
assert.match(storage, /byIdentity/);
assert.match(storage, /byGroupOrder/);
assert.match(core, /defaultRows:\s*30/);
assert.match(core, /maxRows:\s*50000/);
assert.match(core, /batchRows:\s*100/);
assert.match(core, /maxLogicalBytes:\s*402653184/);
assert.match(core, /controlReserveBytes:\s*32768/);
assert.match(core, /maxRunMs:\s*900000/);
assert.match(storage, /function scanPages/);
assert.match(storage, /pageSize = 500/);
assert.match(storage, /function deletePages/);
assert.match(storage, /RECOVERY_MARKER_CHANGED/);
assert.match(html, /value="30" selected/);
var rowsBlock = html.match(/<label for="rows">[\s\S]*?<\/select>/);
assert(rowsBlock);
assert.deepEqual(
  [...rowsBlock[0].matchAll(/<option value="(\d+)"/g)].map(match => Number(match[1])),
  [30, 60, 120, 240, 50000]
);
var batchBlock = html.match(/<label for="batch">[\s\S]*?<\/select>/);
assert(batchBlock);
assert.deepEqual(
  [...batchBlock[0].matchAll(/<option value="(\d+)"/g)].map(match => Number(match[1])),
  [50, 100, 250]
);
assert.deepEqual(
  [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]).sort(),
  ['app.js', 'core.js', 'fenced-idb.js', 'lab.css', 'metrics.js', 'owner-metrics.js', 'owner-ui.js', 'storage.js']
);
assert.equal(fs.readFileSync(path.join(root, 'app/fenced-idb.js'), 'utf8'), fencedOwner,
  'packaged owner component must remain byte-identical to canonical owner/fenced-idb.js');
assert(html.indexOf('src="fenced-idb.js"') < html.indexOf('src="owner-ui.js"'));
for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  assert(!match[1].includes('/') && fs.existsSync(path.join(root, 'app', match[1])),
    'every app asset stays inside the offline package root');
}
assert(html.indexOf('src="owner-metrics.js"') < html.indexOf('src="owner-ui.js"'));
const ownerUI = fs.readFileSync(path.join(root, 'app/owner-ui.js'), 'utf8');
assert.doesNotMatch(ownerUI, /indexedDB|['"]reserveCleanup['"]|Phase6C2Storage/);
assert.match(ownerUI, /verifyForLabCleanup/);
assert.match(ownerUI, /reserveLabCleanup/);
assert.match(ownerUI, /'readFirstPage', \[snapshot, 49\]/);
const ownerMetrics = fs.readFileSync(path.join(root, 'app/owner-metrics.js'), 'utf8');
assert.match(ownerMetrics, /StreamX-Phase6C2-Owner-Metrics-v1/);
assert.doesNotMatch(ownerUI + ownerMetrics, /deleteDatabase|localStorage|XMLHttpRequest|fetch\s*\(/);
assert.match(html, /id="measurements-prev"/);
assert.match(html, /id="measurements-next"/);
assert.match(fs.readFileSync(path.join(root, 'app/app.js'), 'utf8'),
  /Phase6C2Metrics\.createAsyncMetrics/);
assert.doesNotMatch(fs.readFileSync(path.join(root, 'app/app.js'), 'utf8'), /slice\(-100\)/);
const packaged = fs.readdirSync(path.join(root, 'app')).sort();
assert.deepEqual(packaged, ['app.js', 'config.xml', 'core.js', 'fenced-idb.js', 'index.html', 'lab.css', 'metrics.js', 'owner-metrics.js', 'owner-ui.js', 'storage.js']);
assert.equal(fs.existsSync(path.join(root, 'app/tests')), false);
assert.equal(fs.existsSync(path.join(root, 'app/README.md')), false);
const release = require('../../../scripts/prepare-release');
assert.equal(release.PUBLIC.some(file => file.startsWith('labs/')), false);
process.stdout.write('ISOLATION PASS app allowlist, Tizen manifest, no network/privileges, release excludes labs\n');
