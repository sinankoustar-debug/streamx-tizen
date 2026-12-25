'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { harness: offlineHarness, until } = require('./helpers/app-model');
const makePlaylist = require('../scripts/generate-synthetic-playlist').makePlaylist;
const root = path.resolve(__dirname, '..');

function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function harness(options={}){return offlineHarness(options);}

test('module scripts ordered before app; existing config order, manifest and controls retained', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(scripts, ['js/startup-trace.js','$WEBAPIS/webapis/webapis.js','playlist-config.js','js/performance-metrics.js','js/m3u-parser.js','js/catalog.js','js/idb-store.js','js/catalog-repository.js','js/list-data.js','js/series-browser.js','js/virtual-list.js','js/xtream-page-bridge.js','js/credential-session.js','js/xtream-source-adapter.js','js/xtream-play-resolver.js','js/xtream-transport-lifecycle.js','js/xtream-fetch-lifecycle.js','js/xtream-fetch-api-transport.js','js/xtream-source-controller.js','js/xtream-live-test-view.js','js/catalog-browser.js','js/logo-loader.js','js/remote-controller.js','js/player-avplay.js','js/resume-store.js','js/playback-session.js','js/vod-controls.js','js/playback-ui.js','app.js']);
  const xml = fs.readFileSync(path.join(root, 'config.xml'), 'utf8');
  for (const value of ['StrmX2026A.StreamX','StrmX2026A','required_version="4.0"']) assert(xml.includes(value));
  assert(!xml.includes('unlimitedstorage'));
  for (const source of ['js/catalog.js','js/m3u-parser.js']) {
    const text = fs.readFileSync(path.join(root, source), 'utf8');
    assert(!/\b(fetch|localStorage|indexedDB|ReadableStream|Worker)\s*[.(]/.test(text));
  }
});
test('no URL stays local; a fresh configured DB alone permits the initial import', async t => {
  const empty = harness(); await empty.settle(); assert.equal(empty.requests.length, 0);
  t.after(()=>empty.close());
  const app = harness({ saved: 'https://streamx-test.invalid/startup' }); await app.settle();
  t.after(()=>app.close());assert.equal(app.requests.length, 1); assert.equal(app.state.catalog.count, 10); assert.equal(app.state.view, 'live');
});
test('M3U app uses bounded repository views and keeps playback and movie/series behavior', async t => {
  const app = harness();t.after(()=>app.close());await app.settle();app.start('https://streamx-test.invalid/list'); await app.settle();
  assert.equal(app.state.catalog.count, 10); assert.equal(app.state.entries.length, 0);
  assert.equal(app.items().length, 7); assert(app.groups().every(b=>b.textContent!=='Alle'));assert(app.state.groupId);
  // A deliberate import leaves Settings open. Close it before activating content;
  // background button clicks must remain blocked by the modal activation guard.
  app.key(10009);assert(app.el('settings').classList.contains('hidden'));
  app.items()[0].click(); assert.equal(app.el('video').paused, false); assert(app.el('video').src.includes('.invalid/'));
  const pauses = app.el('video').pauseCalls;
  app.search('nonexistent');await until(()=>app.items().length===0&&app.calls.pending===0);
  assert.equal(app.el('video').pauseCalls, pauses);
  const searchCache=app.context.__testAPI.searchCache();
  assert(!searchCache.views.movies||!searchCache.views.movies.pages.some(page=>page.first));
  assert(!searchCache.views.series||!searchCache.views.series.pages.some(page=>page.first));
  app.context.__testAPI.player.stop();await app.settle();
  app.search('');app.document.querySelectorAll('.nav-btn')[1].click();await app.settle();assert.equal(app.items().length, 2);
  app.context.__testAPI.setView('series');await app.settle();const episode=app.items()[0].streamxRecord;assert(episode.uiEpisode);app.items()[0].click();assert.equal(app.state.selected.stableId,episode.stableId);assert.equal(app.el('video').src,episode.url);assert.equal(app.el('video').paused,false);
});
test('group selection and search do not require a flattened Live array', async t => {
  const app = harness({ fetch: () => Promise.resolve({ ok: true, text: async () => makePlaylist(200) }) });
  t.after(()=>app.close());await app.settle();
  app.start('https://streamx-test.invalid/list'); await app.settle();
  app.key(10009);assert(app.el('settings').classList.contains('hidden'));
  const group = app.groups()[1],expectedGroup = group.streamxRecord.id; group.click();await app.settle();
  assert.equal(app.state.groupId,expectedGroup);
  assert.equal(app.context.__testAPI.view().rows.length,app.context.__testAPI.view().group.count);assert(app.items().length<=40);
  assert.equal(app.state.entries.length, 0); app.search('1');
  await app.settle();assert(app.items().length > 0);
});
test('failed or empty replacement keeps previously loaded catalog, URL and video', async t => {
  let text = makePlaylist(10), ok = true;
  const app = harness({ fetch: () => Promise.resolve({ ok, text: async () => text }) });
  t.after(()=>app.close());await app.settle();
  app.start('https://streamx-test.invalid/old'); await app.settle();
  app.key(10009);assert(app.el('settings').classList.contains('hidden'));
  app.items()[0].click();assert.equal(app.el('video').paused,false);
  const prior = app.state.catalog, source = app.el('video').src, writes = app.writes.length, pauses = app.el('video').pauseCalls;
  for (const mode of ['empty','http']) {
    text = ''; ok = mode !== 'http'; app.start('https://streamx-test.invalid/rejected'); await app.settle();
    assert.equal(app.state.catalog, prior); assert.equal(app.el('video').src, source); assert.equal(app.el('video').pauseCalls, pauses); assert.equal(app.writes.length, writes);
  }
});
test('untrusted download exception text is not shown in M3U errors', async t => {
  const app = harness({ fetch: async () => { throw new Error('synthetic-sensitive-error'); } });
  t.after(()=>app.close());await app.settle();
  app.start('https://streamx-test.invalid/failed'); await app.settle(); assert(!app.el('settings-status').textContent.includes('synthetic-sensitive-error'));
});
test('cancelled late fetch cannot publish over a later deliberate sync', async t => {
  const old = deferred();
  const app = harness({ fetch: url => url.endsWith('/old') ? old.promise : Promise.resolve({ ok: true, text: async () => makePlaylist(10) }) });
  t.after(()=>app.close());await app.settle();app.start('https://streamx-test.invalid/old');app.context.__testAPI.cancel();await app.settle();app.start('https://streamx-test.invalid/new'); await app.settle();
  old.resolve({ ok: true, text: async () => makePlaylist(100) }); await app.settle();
  assert.equal(app.state.catalog.count, 10); assert.equal(app.store.get('streamx_playlist_url'), 'https://streamx-test.invalid/new');
});
test('explicit parser cancellation permits a later sync and ignores stale callbacks', async t => {
  const app = harness({ fetch: url => Promise.resolve({ ok: true, text: async () => makePlaylist(url.endsWith('/old') ? 2000 : 10) }) });
  t.after(()=>app.close());await app.settle();app.start('https://streamx-test.invalid/old');app.context.__testAPI.cancel();await app.settle();assert.equal(app.state.catalog,null);
  app.start('https://streamx-test.invalid/new');await app.settle();assert.equal(app.state.catalog.count,10);assert.equal(app.store.get('streamx_playlist_url'),'https://streamx-test.invalid/new');
});
test('Xtream remains functional after M3U: live/movie, series and episode playback', async t => {
  const data = {
    get_live_categories: [{ category_id: '1', category_name: 'Synthetic Live' }], get_live_streams: [{ stream_id: 1, name: 'Fictional Channel', category_id: '1' }],
    get_vod_categories: [{ category_id: '2', category_name: 'Synthetic Movies' }], get_vod_streams: [{ stream_id: 2, name: 'Imaginary Film', category_id: '2' }],
    get_series_categories: [{ category_id: '3', category_name: 'Synthetic Series' }], get_series: [{ series_id: 3, name: 'Made Up Series', category_id: '3' }],
    get_series_info: { episodes: { '1': [{ id: 4, title: 'Made Up Episode' }] } }
  };
  const app = harness({ fetch: async url => ({ ok: true, text: async () => makePlaylist(10), json: async () => data[new URL(url).searchParams.get('action')] || { user_info: { auth: 1 } } }) });
  t.after(()=>app.close());await app.settle();
  app.start('https://streamx-test.invalid/list'); await app.settle();
  app.el('xtream-host').value = 'https://api.streamx-test.invalid'; app.el('xtream-user').value = 'synthetic-user'; app.el('xtream-pass').value = 'synthetic-pass'; app.el('load-xtream').click(); await app.settle();
  assert(app.el('player-panel').classList.contains('hidden'));assert.equal(app.state.catalog, null); assert.equal(app.state.entries.length, 3); app.items()[0].click(); assert(app.el('video').src.endsWith('/1.ts'));
  app.key(10009);app.up(10009);app.context.__testAPI.setView('movies'); app.items()[0].click();app.advance(1300);app.el('detail-play').click(); assert(app.el('video').src.endsWith('/2.mp4'));
  app.key(10009);app.up(10009);app.context.__testAPI.setView('series'); app.items()[0].click(); await app.settle();
  app.items()[0].click(); assert(app.el('video').src.endsWith('/4.mp4'));
});
