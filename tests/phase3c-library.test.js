'use strict';
// Synthetic host DOM/read models, not native TV or layout evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/catalog-repository'),{model}=require('./helpers/idb-model');
const {harness,until}=require('./helpers/app-model');
const call=(r,m,...a)=>new Promise((resolve,reject)=>r[m](...a,(e,p)=>e?reject(e):resolve(p)));
const press=(h,k=13)=>{h.key(k);h.up(k);};
const api=h=>h.context.__testAPI;
const opens=h=>h.native.calls.filter(c=>c==='open').length;
function movies(n,images=false){return Array.from({length:n},(_,i)=>'#EXTINF:-1 group-title="Synthetic Movies"'+(images?' tvg-logo="https://streamx-test.invalid/cover/'+i+'.png"':'')+',Fictional Movie '+i+'.mp4\nhttps://streamx-test.invalid/movie/'+i+'.mp4').join('\n');}
function series(names){return names.map((name,i)=>'#EXTINF:-1 group-title="Synthetic Series" tvg-logo="https://streamx-test.invalid/cover/'+i+'.png",'+name+'\nhttps://streamx-test.invalid/series/'+i+'.mp4').join('\n');}
function metric(ctx){ctx.getComputedStyle=e=>e.id==='poster-metric'?{height:'440px',width:'220px',marginRight:'16px'}:{height:ctx.document.getElementById('app').classList.contains('area-live')?'64px':'52px'};}
async function app(t,text,options={}){
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text});r.close();
 const h=harness({db,beforeStart:metric,...options});t.after(()=>h.close());await h.settle();return h;
}
async function arrow(h,k){h.key(k,{repeat:true});if(api(h).busy())await h.settle();}
test('3C: five physical columns, partial rows, horizontal non-wrap and geometric vertical movement',async t=>{
 const h=await app(t,movies(12));api(h).setView('movies');await h.settle();const list=api(h).lists.items;
 assert.equal(list.stats().columns,5);assert.equal(list.stats().rowHeight,440);
 list.focus(3);await arrow(h,40);assert.equal(h.document.activeElement.streamxIndex,8);
 await arrow(h,40);assert.equal(h.document.activeElement.streamxIndex,11,'clamp to actual partial final row');
 await arrow(h,38);assert.equal(h.document.activeElement.streamxIndex,6);
 list.focus(4);await arrow(h,39);assert.equal(h.document.activeElement,h.el('search-focus'),'no horizontal wrap to next row');
 list.focus(5);await arrow(h,37);assert.equal(h.document.activeElement.streamxKind,'group');
 assert.equal(opens(h),0);assert(list.stats().nodes<=40);
 for(const b of h.items()){assert.equal(parseFloat(b.style.top),Math.floor(b.streamxIndex/5)*440);assert.equal(parseFloat(b.style.left),b.streamxIndex%5*(list.stats().width+16));}
 assert.equal(parseFloat(h.el('items').children[0].style.height),3*440);
});
for(const n of [99,100,101])test('3C: held vertical keys at '+n+' movies preserve bounded pages and column through page boundaries',async t=>{
 const h=await app(t,movies(n));api(h).setView('movies');await h.settle();api(h).lists.items.focus(0);
 for(let i=0;i<19;i++){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,(i+1)*5);}
 if(n===101){await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,100);await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,95);}
 assert(api(h).view().rows.length<=100);assert(api(h).lists.items.stats().nodes<=40);assert.equal(opens(h),0);
});
test('3C: resize and reordered windows keep stable focus; only visible posters enqueue images',async t=>{
 const h=await app(t,movies(101,true),{manualImages:true});api(h).setView('movies');await h.settle();
 await new Promise(r=>setTimeout(r,140));const list=api(h).lists.items,root=h.el('items');
 const visible=h.items().filter(b=>parseFloat(b.style.top)<root.scrollTop+root.clientHeight&&parseFloat(b.style.top)+parseFloat(b.style.height)>root.scrollTop);
 assert.equal(api(h).logos.stats().misses,visible.length,'exact visible-only scheduling, including partially visible rows');
 assert(h.images.length<=3,'native loader concurrency stays bounded');
 for(const b of h.items())if(!visible.includes(b))assert.equal(b.logoContext,-1,'offscreen pool buffer does not enqueue');
 list.focus(52);const key=h.document.activeElement.streamxKey;
 root.clientWidth=930;h.document.listeners.filter(l=>l.type==='resize').forEach(l=>l.fn());
 assert.equal(list.stats().columns,4);assert.equal(h.document.activeElement.streamxKey,key);
 assert(parseFloat(h.document.activeElement.style.top)>=root.scrollTop);
 const rows=api(h).view().rows;list.setWindow(rows.slice().reverse());list.focusKey(key);assert.equal(h.document.activeElement.streamxKey,key);assert(list.stats().nodes<=40);
 const first=h.images[0];if(first&&first.onerror)first.onerror();assert.equal(opens(h),0,'failed covers are text fallbacks, not playback');
});
test('3C: movie OK opens text-only detail, arrows never play, Back restores tile, explicit Play retains Resume/Restart',async t=>{
 const h=await app(t,movies(3));api(h).setView('movies');await h.settle();api(h).lists.items.focus(1);const key=h.document.activeElement.streamxKey,e=h.document.activeElement.streamxRecord;
 press(h);assert.equal(api(h).remote.context(),'movie-detail');assert.equal(opens(h),0);assert.equal(h.el('detail-title').textContent,e.name);assert.equal(h.el('detail-title').children.length,0);
 press(h,39);assert.equal(h.document.activeElement,h.el('detail-back'));press(h,10009);assert.equal(h.document.activeElement.streamxKey,key);
 h.advance(1300);press(h);api(h).resumeHistory.save(e,20000,120000);h.el('detail-play').focus();h.advance(1300);press(h);await h.settle();
 assert.equal(api(h).remote.context(),'resume-dialog');assert.equal(opens(h),0);h.el('vod-restart').focus();h.advance(1300);press(h);await h.settle();assert.equal(opens(h),1);
 press(h,10009);assert.equal(api(h).remote.context(),'movie-detail');press(h,10009);assert.equal(h.document.activeElement.streamxKey,key);assert.equal(opens(h),1);
});
test('3C: detail lookup and generation replacement cannot start stale playback or steal Settings focus',async t=>{
 const h=await app(t,movies(2));api(h).setView('movies');await h.settle();h.items()[0].focus();press(h);
 const get=h.repo.getById;let reply;h.repo.getById=(o,cb)=>{reply=()=>get(o,cb);};h.el('detail-play').focus();h.advance(1300);press(h);await until(()=>reply);
 api(h).setView('live');h.advance(1300);h.el('settings-btn').click();reply();await h.settle();assert.equal(opens(h),0);assert.equal(h.document.activeElement.id,'playlist-url-focus');assert(h.el('movie-detail').classList.contains('hidden'));
 h.repo.getById=get;h.el('close-settings').click();api(h).setView('movies');await h.settle();h.items()[0].focus();h.advance(1300);press(h);const old=h.state.catalog.catalogId;
 h.respond(async()=>({ok:true,text:async()=>movies(1).replace('Fictional Movie 0','Replacement Movie')}));h.start('https://streamx-test.invalid/replacement');await h.settle();
 assert.notEqual(h.state.catalog.catalogId,old);assert(h.el('movie-detail').classList.contains('hidden'));assert.equal(opens(h),0);assert(h.items().every(b=>b.streamxRecord.catalogId===h.state.catalog.catalogId));
});
test('3C: failed reverse poster page retains coherent focus and exposes the correct retry pager',async t=>{
 const h=await app(t,movies(101));api(h).setView('movies');await h.settle();api(h).lists.items.focus(95);await arrow(h,40);assert.equal(h.document.activeElement.streamxRecord.sequence,100);
 const read=h.repo.readWindow;let fail=true;h.repo.readWindow=(o,cb)=>fail?cb({code:'REPO_READ_FAILED'}):read(o,cb);
 await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,100);await arrow(h,39);assert.equal(h.document.activeElement,h.el('page-prev'));
 fail=false;h.advance(1300);press(h);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,95);assert.equal(opens(h),0);
});
test('3C: title covers come from bounded actual records; real hierarchy and return stay distinct without autoplay',async t=>{
 const h=await app(t,series(['Fictional S02E02','Fictional S01E02','Fictional S01E01','Unnumbered Special']));api(h).setView('series');await h.settle();
 assert.equal(api(h).lists.items.stats().columns,5);const title=h.items().find(b=>b.streamxRecord.uiSeries);assert(title.streamxRecord.logo.includes('/cover/0.png'));const key=title.streamxKey;
 title.focus();press(h);await h.settle();assert.equal(api(h).lists.items.stats().columns,1);assert.equal(api(h).lists.items.stats().rowHeight,52);assert.equal(opens(h),0);
 h.items()[0].focus();press(h);await h.settle();assert.equal(h.items()[0].streamxRecord.name,'Fictional S01E01');assert.equal(opens(h),0);
 press(h,10009);await h.settle();press(h,10009);await h.settle();assert.equal(h.document.activeElement.streamxKey,key);assert.equal(api(h).lists.items.stats().columns,5);assert.equal(opens(h),0);
});
