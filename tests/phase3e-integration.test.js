'use strict';
// Phase 3E cross-phase integration regressions. Host DOM/state model with synthetic
// data only: no television, native decoder, IME, storage capacity or layout proof.
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/catalog-repository'),{model}=require('./helpers/idb-model'),{harness}=require('./helpers/app-model');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,p)=>e?reject(e):resolve(p)));
const synthetic=n=>Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+i+'" group-title="Synthetic",Fictional '+i+'\nhttps://streamx-test.invalid/live/'+i+'.ts').join('\n');
const BLUE=406;
const press=(h,k=13)=>{h.key(k);h.up(k);};
const opens=h=>h.native.calls.filter(c=>c==='open').length;
const prepares=h=>h.native.calls.filter(c=>c==='prepareAsync').length;
const shown=(h,n)=>!!n&&!n.classList.contains('hidden')&&!n.disabled;
const vodUpdate=h=>{h.context.__testAPI.player.getInfo();h.context.__testAPI.vod.update();};
async function app(t,live=0,options={}){
 let db;if(live){db=model();const r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text:synthetic(live)});r.close();}
 const h=harness({...options,...(db?{db}:{}),beforeStart(c){c.tizen={tvinputdevice:{getSupportedKeys:()=>[{name:'ColorF3Blue',code:BLUE}],registerKey(){}}};}});
 t.after(()=>h.close());await h.settle();return h;
}
function film(h,duration){
 if(!h.el('settings').classList.contains('hidden'))h.el('close-settings').click();
 h.state.local=false;h.state.view='movies';h.state.entries=[{stableId:'fictional:film',url:'https://streamx-test.invalid/film',type:'movies',name:'Fictional Film',group:'Fiction'}];
 h.context.__testAPI.render();h.items()[0].focus();press(h);h.el('detail-play').focus();h.advance(1300);press(h);
 h.el('video').duration=duration;h.native.time(1200000);h.context.__testAPI.vod.open();vodUpdate(h);
}
function settingsFromBlue(h){h.advance(1300);press(h,BLUE);assert(!h.el('settings').classList.contains('hidden'),'Blue opens settings');assert(h.el('settings').contains(h.document.activeElement));}

for(const [name,start,lose] of [
 ['audio track capability',h=>h.el('vod-audio'),h=>{delete h.native.api.getTotalTrackInfo;}],
 ['display format capability',h=>h.el('vod-format'),h=>{delete h.native.api.setDisplayMethod;}],
 ['timeline (stream becomes non-seekable)',h=>h.el('vod-progress'),h=>{h.native.api.getStreamingProperty=()=>'TRUE';}],
])test('3E: settings return after '+name+' loss behind Settings lands on a visible enabled VOD control without reopen',async t=>{
 const h=await app(t);film(h,7200);const node=start(h);assert(shown(h,node),'control initially usable');node.focus();
 const opened=opens(h),prepared=prepares(h);settingsFromBlue(h);
 lose(h);h.context.__testAPI.player.pause();vodUpdate(h);
 assert(node.classList.contains('hidden')||node.disabled,'control lost while Settings has focus');assert(h.el('settings').contains(h.document.activeElement),'modal focus kept');
 h.advance(1300);h.el('close-settings').click();
 const a=h.document.activeElement;assert(h.el('vod-controls').contains(a),'focus returns into VOD controls');assert(shown(h,a),'never a hidden/disabled control: '+(a&&a.id));
 assert.equal(a.id,'vod-play','documented fallback target');press(h,39);assert(shown(h,h.document.activeElement),'remote navigation continues from fallback');
 assert.equal(opens(h),opened,'no native reopen');assert.equal(prepares(h),prepared,'no native re-prepare');
});

test('3E: settings return keeps a still-usable VOD control exactly',async t=>{
 const h=await app(t);film(h,7200);h.el('vod-off').focus();const opened=opens(h);
 settingsFromBlue(h);h.advance(1300);h.el('close-settings').click();assert.equal(h.document.activeElement.id,'vod-off','usable control restored exactly');
 assert.equal(opens(h),opened);assert.equal(prepares(h),1);
});

test('3E: Live overlay -> Settings -> Back restores the focused overlay row, keeps the playing label and never retunes',async t=>{
 const h=await app(t,134);const rows=()=>h.el('overlay-items').children.filter(b=>b.tagName==='BUTTON'&&!b.disabled);
 h.items()[0].focus();press(h);press(h);await h.settle();assert(rows().length>0,'Live channel overlay open');
 const opened=opens(h),prepared=prepares(h),playing=h.el('overlay-playing').textContent;assert.equal(playing,'Läuft: Fictional 0');
 for(let i=0;i<3;i++){h.key(40);h.up(40);}await h.settle();const focused=h.document.activeElement;assert(rows().includes(focused));
 assert.notEqual(focused.streamxKey,rows()[0].streamxKey,'focus moved away from the playing row');assert.equal(opens(h),opened,'arrows never tune');
 settingsFromBlue(h);press(h,10009);await h.settle();
 assert(h.el('settings').classList.contains('hidden'),'Back closes Settings');
 assert.equal(h.document.activeElement.streamxKey,focused.streamxKey,'same logical overlay row restored');
 assert.equal(h.el('overlay-playing').textContent,playing,'playing label unchanged and distinct from focus');
 h.key(40);h.up(40);await h.settle();assert(rows().includes(h.document.activeElement));
 assert.equal(opens(h),opened,'no retune after settings return');assert.equal(prepares(h),prepared,'no re-prepare');
});

test('4D: preparation, failed prepare, retry and stop never claim active playback',async t=>{
 const h=await app(t,3,{avplay:{manual:true}});
 h.items()[0].focus();press(h);
 assert.equal(h.context.__testAPI.player.snapshot().state,'PREPARING');
 assert(!h.items()[0].classList.contains('now-playing-entry'));
 assert.match(h.el('overlay-playing').textContent,/^Wiedergabe wird vorbereitet:/);
 press(h);await h.settle();
 const opened=opens(h);h.key(40);h.up(40);assert.equal(opens(h),opened,'overlay focus never retunes');
 h.native.complete('PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
 assert.equal(h.context.__testAPI.player.snapshot().state,'ERROR');
 assert.match(h.el('overlay-playing').textContent,/^Wiedergabe fehlgeschlagen:/);
 assert(!h.items()[0].classList.contains('now-playing-entry'));
 assert(!h.el('playback-error-message').textContent.includes('streamx-test.invalid'));
 h.el('dismiss-error').click();
 const row=h.el('overlay-items').children.find(b=>b.streamxRecord&&b.streamxRecord.name==='Fictional 0');
 h.context.__testAPI.playback.start(row.streamxRecord,{type:'live',groupId:row.streamxRecord.groupId,catalogId:row.streamxRecord.catalogId});
 assert.equal(h.context.__testAPI.player.snapshot().state,'PREPARING');
 h.native.complete();assert.equal(h.el('overlay-playing').textContent,'Läuft: Fictional 0');
 assert(h.items()[0].classList.contains('now-playing-entry'));
 h.context.__testAPI.player.pause();assert.equal(h.el('overlay-playing').textContent,'Pausiert: Fictional 0');
 assert(!h.items()[0].classList.contains('now-playing-entry'));
 h.context.__testAPI.player.play();assert.equal(h.el('overlay-playing').textContent,'Läuft: Fictional 0');
 h.context.__testAPI.player.stop();assert.equal(h.el('overlay-playing').textContent,'');
 assert(!h.items()[0].classList.contains('now-playing-entry'));
});

test('4D: retired prepare callbacks cannot claim playback for a newer choice or after stop',async t=>{
 const h=await app(t,3,{avplay:{manual:true}});
 h.items()[0].focus();press(h);const stale=h.native.callbacks[0];
 const next=h.items()[1].streamxRecord;
 h.context.__testAPI.playback.start(next,{type:'live',groupId:next.groupId,catalogId:next.catalogId});
 assert.equal(h.context.__testAPI.player.snapshot().state,'RETIRING');
 assert(!h.items()[1].classList.contains('now-playing-entry'));
 h.native.complete();assert.equal(h.context.__testAPI.player.snapshot().state,'PREPARING');
 stale.fail('PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
 assert.equal(h.context.__testAPI.player.snapshot().state,'PREPARING');
 h.native.complete();assert.equal(h.el('overlay-playing').textContent,'Läuft: Fictional 1');
 h.context.__testAPI.player.stop();stale.ok();
 assert.equal(h.context.__testAPI.player.snapshot().state,'IDLE');
 assert.equal(h.el('overlay-playing').textContent,'');
});

test('4D: network retry yields to a deliberate new source and background cannot claim playback',async t=>{
 const h=await app(t,3,{avplay:{manual:true}});
 h.items()[0].focus();press(h);h.native.complete();
 const oldListener=h.native.listener;
 h.native.error('PLAYER_ERROR_CONNECTION_FAILED');
 assert.equal(h.context.__testAPI.player.snapshot().state,'RETRY_WAIT');
 assert.match(h.el('overlay-playing').textContent,/^Verbindung wird erneut aufgebaut:/);
 assert(!h.items()[0].classList.contains('now-playing-entry'));
 const next=h.items()[1].streamxRecord;
 h.context.__testAPI.playback.start(next,{type:'live',groupId:next.groupId,catalogId:next.catalogId});
 assert.equal(h.context.__testAPI.player.snapshot().state,'PREPARING');
 oldListener.onerror('PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
 h.native.complete();assert.equal(h.el('overlay-playing').textContent,'Läuft: Fictional 1');
 h.context.__testAPI.player.suspend();
 assert.equal(h.context.__testAPI.player.snapshot().state,'SUSPENDED');
 assert(!h.el('overlay-playing').textContent.startsWith('Läuft:'));
 assert(!h.items()[1].classList.contains('now-playing-entry'));
});
