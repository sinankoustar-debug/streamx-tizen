#!/usr/bin/env node
'use strict';
// Supplemental offline/privacy checks. Reads only named public sources.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const read=p=>fs.readFileSync(p,'utf8');
const html=read('index.html'),app=read('app.js'),manifest=read('config.xml');
const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(v=>v[1]);
assert.deepEqual(scripts,['js/startup-trace.js','$WEBAPIS/webapis/webapis.js','playlist-config.js','js/performance-metrics.js','js/m3u-parser.js','js/catalog.js','js/idb-store.js','js/catalog-repository.js','js/list-data.js','js/series-browser.js','js/virtual-list.js','js/xtream-page-bridge.js','js/credential-session.js','js/xtream-source-adapter.js','js/xtream-play-resolver.js','js/xtream-transport-lifecycle.js','js/xtream-fetch-lifecycle.js','js/xtream-fetch-api-transport.js','js/xtream-source-controller.js','js/xtream-live-test-view.js','js/catalog-browser.js','js/logo-loader.js','js/remote-controller.js','js/player-avplay.js','js/resume-store.js','js/playback-session.js','js/vod-controls.js','js/playback-ui.js','app.js']);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(v=>v[1]);assert.equal(ids.length,new Set(ids).size);
for(const id of ['video','items','category-list','search','settings','load-playlist','sync-status','last-sync','sync-cancel','settings-cancel','page-prev','page-next','groups-prev','groups-next','xtream-live-test-open','xtream-live-test-view','xtream-live-test-groups','xtream-live-test-items','xtream-live-test-close'])assert(ids.includes(id),id);
assert(html.includes('Synchronisieren'));assert(!html.includes('beim nächsten Start automatisch geladen'));
assert(!/loadPlaylist\(true\)|parsePlaylistCatalog|StreamXCatalog\.createBuilder|localStorage\.setItem\('streamx_playlist_url'/.test(app));
for(const token of ['repository.init','repository.getActive','repository.getConfiguration','repository.getLiveGroup','repository.claimBootstrap','if(claimed)loadPlaylist()','repository.sync','StreamXCatalogBrowser.load'])assert(app.includes(token),token);
assert(!/\bconsole\s*\.|err\.message|error\.message|ReadableStream|AbortController|new Worker/.test(app));
for(const name of scripts.filter(name=>name.startsWith('js/'))){
 const source=read(name);assert(!/\b(fetch|XMLHttpRequest|WebSocket)\s*\(|\b(console|document)\s*\.|deleteDatabase|removeItem\(/.test(source),name);
 assert(!/tizen4-idb-probe|Sx4bA1dP01|Sx4uA1dP02|playlist-config\.js/.test(source),name);
}
assert(manifest.includes('version="1.4.3"'));
assert.equal((manifest.match(/<icon\b[^>]*>/g)||[]).join(),'<icon src="icon.png"/>');assert(manifest.includes('  <content src="index.html"/>\n  <icon src="icon.png"/>\n'));
// Phase 3A adds only the approved launcher icon; the rest of the 1.4.3 manifest identity stays pinned.
assert.equal(crypto.createHash('sha256').update(manifest.replace('  <icon src="icon.png"/>\n','').replace('version="1.4.3"','version="1.0.0"').replace(/\r\n/g,'\n').trimEnd()).digest('hex'),'2453cf72a1620d745cf8cb3963e150b57235dfb2cf77166a639165f5908e2ce9');
assert(!manifest.includes('unlimitedstorage'));assert(read('.gitignore').includes('playlist-config.js'));
console.log('PASS offline structure, module order, DOM IDs, privacy, manifest identity except approved 1.4.3 version and approved launcher icon, and storage isolation');
console.log('Python structural validator, native XML/TV behavior and CI execution are separate checks.');
