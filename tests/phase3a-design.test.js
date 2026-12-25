'use strict';
// Phase 3A static design-foundation regressions. Host-only; no TV evidence.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const css=fs.readFileSync('styles.css','utf8'),html=fs.readFileSync('index.html','utf8'),manifest=fs.readFileSync('config.xml','utf8');
const APPROVED_ICON_SHA256='4edc7cd10600ddd9faae827395cf8eb453f9499eaaaacd290fe114d38a10e027';

test('3A tokens are literal values without custom-property, zoom or transform dependencies',()=>{
 for(const token of ['#0b1018','#151e2b','#253244','#54e0bd','#f4f7fb','#a6b3c5','#35445a'])assert(css.toLowerCase().includes(token),token);
 assert(!/--[a-z-]+\s*:/i.test(css));assert(!/\bvar\(/.test(css));assert(!/(?:^|[;{\s])(?:zoom|transform|transition|animation)\s*:/m.test(css));
 assert(/font:28px Arial,Helvetica,sans-serif/.test(css));assert(!/@font-face|@import|url\(/.test(css));
});

test('3A focus, active, selected, playing, search and disabled states are separately styled',()=>{
 assert(/button:focus,input:focus \{\s*outline:4px solid #54e0bd;\s*outline-offset:-4px/.test(css));
 assert(/\.primary:focus \{\s*outline-color:#f4f7fb/.test(css));
 assert(/\.nav-btn\.active \{[^}]*box-shadow:inset 0 -6px 0 #54e0bd/.test(css));
 assert(/\.category\.active \{[^}]*box-shadow:inset 8px 0 0 #54e0bd/.test(css));
 assert(/\.item\.selected \{[^}]*box-shadow:inset 8px 0 0 #54e0bd/.test(css));
 assert(/\.category\.search-result-group \{[^}]*#f6bf66/.test(css));
 assert(/\.item\.now-playing-entry:after \{ content:'LÄUFT'/.test(css));assert(css.includes(".item.now-playing-entry .item-title:before { content:'▶ '"));
 assert(/button:disabled \{[^}]*border-style:dashed/.test(css));
 assert(/#video,#video:focus,\.video-frame,\.player-panel \{ border:0;outline:0;box-shadow:none \}/.test(css));
});

test('4C keeps Live group context in search and matches poster viewport caps to measured pitches',()=>{
 assert(css.includes('.area-live:not(.search-screen) #items .item-group { display:none }'));
 assert(css.includes('.poster-metric { width:220px;height:300px;margin-right:16px }'));
 assert(css.includes('.poster-library #items { max-height:602px;'));
 assert(css.includes('.poster-library #items .item-copy { flex-direction:column;align-items:stretch;flex-grow:0;flex-shrink:0;height:94px;padding:8px 4px 0 }'));
 assert(css.includes('.poster-library #items .item-title { flex-grow:0;font-size:24px;line-height:30px;max-height:60px;white-space:normal;word-wrap:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2 }'));
 assert(css.includes('.poster-library #items .item-group { width:100%;margin:4px 0 0;font-size:18px;line-height:22px }'));
 assert(css.includes('.poster-metric { width:160px;height:190px;margin-right:12px }'));
 assert(css.includes('.poster-library #items { max-height:382px }'));
 assert(css.includes('.poster-library #items .item-copy { height:70px;padding:6px 2px 0 }'));
 assert(css.includes('.poster-library #items .item-title { font-size:18px;line-height:22px;max-height:44px }'));
 assert(css.includes('.poster-library #items .item-group { font-size:14px;line-height:16px }'));
});

test('3A shell preserves every DOM contract consumed by app/playback modules',()=>{
 const ids=['main-nav','return-playback','settings-btn','search-focus','search','search-clear','search-status','sync-status','sync-cancel','last-sync','view-title','item-count','category-list','search-group-highlight','group-pages','groups-prev','groups-next','items','catalog-pages','page-prev','page-next','list-hint','series-back','player-panel','video','playback-overlay','vod-controls','vod-resume','playback-error','settings','operation-dialog','toast'];
 for(const id of ids)assert.equal(html.split('id="'+id+'"').length,2,id);
 assert.equal((html.match(/class="nav-btn[^"]*"[^>]*data-view="(?:live|movies|series)"/g)||[]).length,3);
 assert.equal((html.match(/class="nav-btn[^"]*"[^>]*data-screen="(?:search|settings)"/g)||[]).length,2);
 for(const script of ['app.js','js/virtual-list.js','js/playback-ui.js'])assert(fs.readFileSync(script,'utf8').length>0);
 assert(/rowHeight\|\|52/.test(fs.readFileSync('js/virtual-list.js','utf8')),'virtual row geometry unchanged in 3A');
});

test('approved launcher icon is mandatory, exact, declared once and release allow-listed',()=>{
 assert(manifest.includes('id="StrmX2026A.StreamX"')&&manifest.includes('package="StrmX2026A"')&&manifest.includes('required_version="4.0"')&&manifest.includes('version="1.4.4"'));
 assert(fs.existsSync('icon.png'),'icon.png must be present');
 assert.equal((manifest.match(/<icon\b[^>]*>/g)||[]).join(),'<icon src="icon.png"/>');
 const release=require('../scripts/prepare-release');assert(release.PUBLIC.includes('icon.png'));assert.equal(release.ICON_SHA256,APPROVED_ICON_SHA256);
 const png=fs.readFileSync('icon.png');assert.equal(crypto.createHash('sha256').update(png).digest('hex'),APPROVED_ICON_SHA256);
 assert.equal(png.toString('latin1',1,4),'PNG');assert.equal(png.readUInt32BE(16),117);assert.equal(png.readUInt32BE(20),117);assert.equal(png[25],2,'RGB colour type');
 for(const privilege of manifest.match(/tizen:privilege name="[^"]+"/g))assert(/internet|tv\.display|tv\.inputdevice/.test(privilege));
});
