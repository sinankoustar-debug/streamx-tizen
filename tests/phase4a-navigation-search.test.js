'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/catalog-repository');
const {model}=require('./helpers/idb-model'),{harness,until}=require('./helpers/app-model');
const call=(r,m,...args)=>new Promise((resolve,reject)=>r[m](...args,(e,p)=>e?reject(e):resolve(p)));
function synthetic(n,type='live',groups=1){
 return Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="phase4a-'+type+'-'+i+'" group-title="Synthetic '+(type==='movies'?'Movies ':type==='series'?'Series ':'Live ')+(i%groups)+'",Fictional '+(type==='movies'?'Movie ':type==='series'?'Series S01E'+String(i+1).padStart(2,'0')+' ':'Live ')+i+'\nhttps://streamx-test.invalid/'+type+'/'+i+(type==='movies'?'.mp4':'.ts')).join('\n');
}
async function app(t,text){
 const db=model(),repo=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/source',text});repo.close();
 const h=harness({db});t.after(()=>h.close());await h.settle();return h;
}
const press=(h,key)=>{h.key(key);h.up(key);};
const api=h=>h.context.__testAPI;

for(const type of ['live','movies','series'])test('F19 search selection restores the canonical '+type+' group after restart',async t=>{
 const group=type==='live'?'Live':type==='movies'?'Movies':'Series';
 const title=type==='series'?'Fictional Same S01E01':type==='movies'?'Fictional Same.mp4':'Fictional Same';
 const text=[0,1].map(i=>'#EXTINF:-1 tvg-id="f19-'+type+'-'+i+'" group-title="Synthetic '+group+' '+i+'",'+title+'\nhttps://streamx-test.invalid/'+type+'/'+i+(type==='movies'?'.mp4':'.ts')).join('\n');
 const h=await app(t,text),db=h.db,store=h.store;
 h.search('Fictional');if(type!=='live'){h.el('search-scope-'+type).click();await h.settle();}
 await until(()=>h.items().length===2);const target=h.items()[1].streamxRecord,groupId=target.groupId;
 h.items()[1].focus();h.items()[1].click();if(type!=='live')await h.settle();
 if(type==='series'){assert.equal(api(h).seriesView.depth(),1);assert(h.items()[0].streamxRecord.uiSeason);}
 await until(()=>db.inspect(R.DATABASE_NAME,'appState').some(x=>x.key==='navigation'&&x.type===type&&x.sequence===(type==='series'?target.uiReference:target.sequence)&&(type!=='series'||x.level==='season')),3000);
 await until(()=>h.calls.pending===0,3000);
 h.close();const next=harness({db,store});t.after(()=>next.close());await next.settle();
 assert.equal(api(next).screen(),'library');assert.equal(next.state.view,type);assert.equal(next.state.groupId,groupId);
 assert.equal(next.requests.length,0);assert.equal(next.native.calls.filter(x=>x==='open').length,0);
 if(type==='series'){assert.equal(api(next).seriesView.depth(),1);assert(next.items()[0].streamxRecord.uiSeason);press(next,10009);await next.settle();assert.equal(next.document.activeElement.streamxRecord.groupId,groupId);assert.equal(next.document.activeElement.streamxRecord.name,'Fictional Same');}
 else assert.equal(next.document.activeElement.streamxRecord.stableId,target.stableId);
});

test('F19 search episode restores the selected season, episode and independent resume after restart',async t=>{
 const text=[0,1].flatMap(group=>[1,2].flatMap(season=>[1,2].map(episode=>
  '#EXTINF:-1 tvg-id="f19-'+group+'-'+season+'-'+episode+'" group-title="Synthetic Series '+group+'",Fictional Same S0'+season+'E0'+episode+'\nhttps://streamx-test.invalid/series/'+group+'/'+season+'/'+episode+'.ts'))).join('\n');
 const h=await app(t,text),db=h.db,store=h.store;
 h.search('Fictional');h.el('search-scope-series').click();await h.settle();
 assert.equal(h.items().length,2);const groupId=h.items()[1].streamxRecord.groupId;
 h.items()[1].focus();h.items()[1].click();await h.settle();
 h.items()[1].focus();h.items()[1].click();await h.settle();
 assert.equal(api(h).seriesView.depth(),2);const episode=h.items()[1].streamxRecord;
 assert(api(h).resumeHistory.save(episode,30000,120000));
 h.items()[1].focus();h.items()[1].click();assert.equal(api(h).remote.context(),'resume-dialog');h.el('vod-cancel').click();
 await until(()=>db.inspect(R.DATABASE_NAME,'appState').some(x=>x.key==='navigation'&&x.sequence===episode.sequence&&x.level==='episode'),3000);
 await until(()=>h.calls.pending===0,3000);h.close();
 const next=harness({db,store});next.advance(3000);t.after(()=>next.close());await next.settle();
 assert.equal(api(next).screen(),'library');assert.equal(next.state.view,'series');assert.equal(next.state.groupId,groupId);
 assert.equal(api(next).seriesView.depth(),2);assert.equal(next.document.activeElement.streamxRecord.stableId,episode.stableId);
 assert.equal(api(next).resumeHistory.get(episode).position,30000);assert.equal(next.native.calls.filter(x=>x==='open').length,0);assert.equal(next.requests.length,0);
});

test('F19 missing search-selected identity falls back within its group without autoplay',async t=>{
 const h=await app(t,synthetic(2,'movies',2)),db=h.db,store=h.store;
 h.search('Fictional');h.el('search-scope-movies').click();await h.settle();
 const target=h.items()[1].streamxRecord;h.items()[1].focus();h.items()[1].click();
 await until(()=>db.inspect(R.DATABASE_NAME,'appState').some(x=>x.key==='navigation'&&x.sequence===target.sequence),3000);
 await until(()=>h.calls.pending===0,3000);h.close();
 db.corrupt(R.DATABASE_NAME,'appState','navigation',n=>({...n,entryDigest:'0'.repeat(64)}));
 const next=harness({db,store});t.after(()=>next.close());await next.settle();
 assert.equal(api(next).screen(),'library');assert.equal(next.state.view,'movies');assert.equal(next.state.groupId,target.groupId);
 assert.equal(next.native.calls.filter(x=>x==='open').length,0);assert.equal(next.requests.length,0);
});

test('F19 late search hierarchy cannot overwrite a newer movie selection',async t=>{
 const h=await app(t,synthetic(2,'series')+'\n'+synthetic(2,'movies')),db=h.db,store=h.store;
 h.search('Fictional');h.el('search-scope-series').click();await h.settle();
 const series=api(h).seriesView,original=series.getGroups;let release;
 series.getGroups=function(o,cb){if(!release){release=()=>original.call(series,o,cb);return;}return original.call(series,o,cb);};
 h.items()[0].focus();h.items()[0].click();await until(()=>release,3000);
 h.el('search-scope-movies').click();await until(()=>h.items()[0]&&h.items()[0].streamxRecord.type==='movies',3000);
 const movie=h.items()[0].streamxRecord;h.items()[0].focus();h.items()[0].click();release();await h.settle();
 await until(()=>db.inspect(R.DATABASE_NAME,'appState').some(x=>x.key==='navigation'&&x.type==='movies'&&x.sequence===movie.sequence),3000);
 await until(()=>h.calls.pending===0,3000);h.close();
 const next=harness({db,store});t.after(()=>next.close());await next.settle();
 assert.equal(api(next).screen(),'library');assert.equal(next.state.view,'movies');assert.equal(next.state.groupId,movie.groupId);
 assert.equal(next.document.activeElement.streamxRecord.stableId,movie.stableId);assert.equal(next.native.calls.filter(x=>x==='open').length,0);
});

test('4A shell has five destinations and search opens independently without replacing the media area',async t=>{
 const h=await app(t,synthetic(8)+'\n'+synthetic(3,'movies')+'\n'+synthetic(3,'series'));
 const nav=h.el('main-nav').children.filter(b=>b.classList.contains('nav-btn'));
 assert.deepEqual(nav.map(b=>b.getAttribute('data-screen')==='library'?b.getAttribute('data-view'):b.getAttribute('data-screen')),['live','movies','series','search','settings']);
 h.items()[2].focus(); const selected=h.items()[2].streamxKey,view=api(h).view(),groupId=view.groupId,firstSequence=view.rows[0].sequence;
 h.el('search-btn').click();
 assert.equal(api(h).screen(),'search');assert.equal(h.state.view,'live');
 assert(h.el('search-btn').classList.contains('active'));assert(h.el('app').classList.contains('search-entry'));
 assert(h.el('tv-layout').classList.contains('hidden'));assert.equal(h.el('search-scope-live').getAttribute('aria-pressed'),'true');
 press(h,10009);await h.settle();
 assert.equal(api(h).screen(),'library');assert.equal(h.state.view,'live');
 assert(!h.el('tv-layout').classList.contains('hidden'));
 assert.equal(api(h).view().groupId,groupId);assert.equal(api(h).view().rows[0].sequence,firstSequence);
 assert.equal(h.document.activeElement.streamxKey,selected);assert.equal(h.el('search-btn').classList.contains('active'),false);
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('4B settings categories preserve the originating Live context and restore focus and list offsets',async t=>{
 const h=await app(t,synthetic(16,'live',3));
 const row=h.items()[3];row.focus();h.el('items').scrollTop=128;h.el('category-list').scrollTop=64;
 const reads=h.requests.length;h.el('settings-btn').focus();h.el('settings-btn').click();
 assert(!h.el('settings').classList.contains('hidden'));assert(h.el('app').classList.contains('settings-active'));
 for(const name of ['playlist','xtream','storage','about']){
  const button=h.el('settings').querySelector('[data-settings-category="'+name+'"]');button.click();
  assert.equal(button.getAttribute('aria-pressed'),'true');assert(button.classList.contains('active'));
  assert(!h.el('settings').querySelector('[data-settings-panel="'+name+'"]').classList.contains('hidden'));
  for(const other of ['playlist','xtream','storage','about'])if(other!==name)assert(h.el('settings').querySelector('[data-settings-panel="'+other+'"]').classList.contains('hidden'));
 }
 press(h,10009);assert(h.el('settings').classList.contains('hidden'));assert(!h.el('app').classList.contains('settings-active'));
 assert.equal(h.document.activeElement,h.el('settings-btn'));assert.equal(h.el('items').scrollTop,128);assert.equal(h.el('category-list').scrollTop,64);
 assert.equal(h.requests.length,reads);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('4B settings entered from dedicated search return to search with its query and focus context',async t=>{
 const h=await app(t,synthetic(12,'live',2)+'\n'+synthetic(4,'movies'));
 h.el('search-btn').focus();press(h,13);h.search('Fictional Channel');await h.settle();
 assert.equal(api(h).screen(),'search');const query=h.el('search').value;
 h.el('settings-btn').focus();press(h,13);
 assert(!h.el('settings').classList.contains('hidden'));assert(h.el('app').classList.contains('settings-active'));
 h.el('settings').querySelector('[data-settings-category="about"]').click();
 press(h,10009);
 assert(h.el('settings').classList.contains('hidden'));assert(!h.el('app').classList.contains('settings-active'));
 assert.equal(api(h).screen(),'search');assert.equal(h.el('search').value,query);
 assert.equal(h.document.activeElement,h.el('settings-btn'));assert(h.el('search-btn').classList.contains('active'));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

for(const route of ['back','movies'])test('4A clearing search then leaving by '+route+' reveals the target library',async t=>{
 const h=await app(t,synthetic(8)+'\n'+synthetic(3,'movies'));
 h.items()[1].focus();h.el('search-btn').click();h.search('Fictional');await h.settle();
 h.el('search-clear').click();assert(h.el('tv-layout').classList.contains('hidden'));
 if(route==='back')press(h,10009);else h.document.querySelectorAll('.nav-btn')[1].click();
 await h.settle();
 assert.equal(api(h).screen(),'library');assert(!h.el('tv-layout').classList.contains('hidden'));
 assert(h.items().length>0);assert.equal(h.state.view,route==='back'?'live':'movies');
 assert(!h.document.activeElement.classList.contains('hidden'));
});

test('4A catalog replacement discards old generation focus, history, cursors and scroll',async t=>{
 const h=await app(t,synthetic(5202,'live',51));
 h.el('page-next').click();await h.settle();assert(!h.el('page-prev').disabled);
 h.el('groups-next').click();await h.settle();assert(!h.el('groups-prev').disabled);
 h.items()[1].focus();h.el('items').scrollTop=128;h.el('category-list').scrollTop=64;
 const catalog=h.state.catalog;
 h.state.catalog={...catalog,catalogId:'synthetic-old-generation'};
 h.el('search-btn').click();h.state.catalog=catalog;const query=h.repo.query,requests=[];
 h.repo.query=(request,cb)=>{requests.push(request);query(request,cb);};
 press(h,10009);await h.settle();
 assert.equal(h.state.catalog.catalogId,catalog.catalogId);assert(h.state.groupId);
 assert(!h.el('tv-layout').classList.contains('hidden'));assert.equal(h.el('items').scrollTop,0);
 assert.equal(h.el('category-list').scrollTop,0);assert.equal(h.document.activeElement.streamxRecord.sequence,0);
 assert(h.items().every(row=>row.streamxRecord.catalogId===catalog.catalogId));
 assert(h.el('page-prev').disabled&&h.el('groups-prev').disabled);
 assert(requests.every(request=>request.afterSequence===-1&&!request.groupId));
});

for(const destination of ['settings','movies','same-tab'])test('4A delayed search return cannot steal '+destination+' focus',async t=>{
 const h=await app(t,synthetic(12)+'\n'+synthetic(4,'movies'));
 h.items()[2].focus();h.el('search-btn').click();
 const query=h.repo.query;let release;
 api(h).source().clear();
 h.repo.query=(request,cb)=>request.type==='live'&&!request.search&&!release?release=()=>query(request,cb):query(request,cb);
 press(h,10009);await until(()=>release);
 if(destination==='settings')h.el('settings-btn').click();else if(destination==='movies')api(h).setView('movies');
 else {const tab=h.document.activeElement;h.el('search-btn').focus();tab.focus();}
 if(destination==='movies')await until(()=>h.state.view==='movies'&&h.items().length>0);
 const focused=h.document.activeElement;release();await h.settle();
 assert.equal(h.document.activeElement,focused);
 if(destination==='settings')assert(!h.el('settings').classList.contains('hidden'));else assert.equal(h.state.view,destination==='movies'?'movies':'live');
});

test('4A query remains separate from scope, searches real groups, and clear returns to entry',async t=>{
 const h=await app(t,synthetic(20,'live',5)+'\n'+synthetic(8,'movies',2)+'\n'+synthetic(8,'series',2));
 h.el('search-btn').click();h.search('Fictional');
 await h.settle();
 assert.equal(h.el('search').value,'Fictional');assert(h.items().every(row=>row.streamxRecord.type==='live'));
 assert(h.groups().every(group=>group.streamxRecord.name!=='Alle'));
 for(const [scope,type] of [['movies','movies'],['series','series'],['live','live']]){
  h.el('search-scope-'+scope).click();await h.settle();
  assert.equal(h.el('search').value,'Fictional');assert(h.items().length>0);
  assert(h.items().every(row=>row.streamxRecord.type===type));
  assert(h.el('search-scope-'+scope).getAttribute('aria-pressed')==='true');
 }
 h.el('search-clear').click();
 assert.equal(h.el('search').value,'');assert(h.el('app').classList.contains('search-entry'));
 assert(h.el('tv-layout').classList.contains('hidden'));assert(h.el('search-status').classList.contains('search-entry'));
 assert(!/Keine Treffer/.test(h.el('search-status').textContent));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('4A scope changes fence late reads and do not persist or activate search focus',async t=>{
 const h=await app(t,synthetic(20,'live')+'\n'+synthetic(5,'movies'));
 let release;const query=h.repo.query;
 h.repo.query=(request,cb)=>request.type==='live'&&request.search?release=()=>query(request,cb):query(request,cb);
 h.search('Fictional');
 await until(()=>typeof release==='function');
 const before=h.calls.methods.setSelection||0;
 h.el('search-scope-movies').click();
 await until(()=>h.items()[0]&&h.items()[0].streamxRecord.type==='movies');
 const focused=h.document.activeElement;
 assert(h.items().every(row=>row.streamxRecord.type==='movies'));
 release();await h.settle();
 assert.equal(h.document.activeElement,focused);assert(h.items().every(row=>row.streamxRecord.type==='movies'));
 assert.equal(h.calls.methods.setSelection||0,before);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('4A search Back restores a Series hierarchy without autoplay',async t=>{
 const h=await app(t,synthetic(5,'series'));
 api(h).setView('series');await h.settle();
 h.items()[0].click();await h.settle();
 assert.equal(api(h).seriesView.depth(),1);
 const selected=h.items()[0].streamxKey;
 h.el('search-btn').click();assert.equal(api(h).screen(),'search');
 assert.equal(api(h).seriesView.depth(),0);
 press(h,10009);await h.settle();
 assert.equal(api(h).screen(),'library');assert.equal(h.state.view,'series');
 assert.equal(api(h).seriesView.depth(),1);assert.equal(h.document.activeElement.streamxKey,selected);
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('F15 Back from search results focuses the current scope without changing playback or query',async t=>{
 const h=await app(t,synthetic(110)+'\n'+synthetic(4,'movies')+'\n'+synthetic(4,'series'));
 h.items()[0].focus();press(h,13);press(h,10009);await h.settle();
 const selected=h.state.selected, calls=h.native.calls.slice();assert.equal(h.native.state,'PLAYING');
 assert(selected);h.el('search-btn').click();h.search('Fictional');
 await until(()=>h.items().length>0&&h.calls.pending===0);
 for(const scope of ['live','movies','series']){
  h.el('search-scope-'+scope).click();
  await until(()=>h.items().length>0&&h.items().every(row=>row.streamxRecord.type===scope)&&h.calls.pending===0);
  assert(h.items().length>0);h.items()[0].focus();press(h,10009);
  assert.equal(api(h).screen(),'search');assert.equal(h.document.activeElement,h.el('search-scope-'+scope));
  assert.equal(h.state.view,scope);assert.equal(h.el('search').value,'Fictional');
  assert.equal(h.state.selected,selected);assert.deepEqual(h.native.calls,calls);
 }
 h.el('search-scope-live').click();await until(()=>h.items().length>0&&h.items()[0].streamxRecord.type==='live'&&h.calls.pending===0);
 assert.equal(h.el('page-next').disabled,false);h.el('page-next').focus();press(h,10009);
 assert.equal(h.document.activeElement,h.el('search-scope-live'));
 press(h,10009);await until(()=>h.calls.pending===0);assert.equal(api(h).screen(),'library');
 assert.equal(h.state.selected,selected);assert.deepEqual(h.native.calls,calls);
});

test('4A Back cancels the active native search edit before leaving the search screen',async t=>{
 const h=await app(t,synthetic(8));
 h.search('Fictional');await h.settle();
 h.el('search-focus').click();h.el('search').value='Temporary';h.el('search').emit('input');
 press(h,10009);
 assert.equal(api(h).screen(),'search');assert.equal(h.el('search').value,'Fictional');
 assert.equal(h.document.activeElement,h.el('search-focus'));assert(h.items().length>0);
 h.el('search-clear').click();assert(h.el('app').classList.contains('search-entry'));
 h.el('search-focus').click();h.el('search').value='Draft';h.el('search').emit('input');
 press(h,10009);
 assert.equal(api(h).screen(),'search');assert.equal(h.el('search').value,'');
 assert.equal(h.document.activeElement,h.el('search-focus'));assert(h.el('app').classList.contains('search-entry'));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('4A movie detail opened from search returns to the same scoped results',async t=>{
 const h=await app(t,synthetic(3,'live')+'\n'+synthetic(5,'movies'));
 h.el('search-btn').click();h.el('search-scope-movies').click();h.search('Fictional Movie');await h.settle();
 const row=h.items()[0],key=row.streamxKey;row.focus();row.click();
 assert(!h.el('movie-detail').classList.contains('hidden'));assert.equal(h.native.calls.filter(c=>c==='open').length,0);
 h.el('detail-back').click();
 assert.equal(api(h).screen(),'search');assert.equal(h.el('search').value,'Fictional Movie');
 assert.equal(h.document.activeElement.streamxKey,key);assert(h.items().every(item=>item.streamxRecord.type==='movies'));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('Phase 5D remote follows search rows, retains the query and restores the originating group and selection',async t=>{
 const h=await app(t,synthetic(12,'live',2)+'\n'+synthetic(6,'movies',2)+'\n'+synthetic(6,'series',2));
 h.groups()[1].click();await h.settle();h.items()[1].focus();
 const group=api(h).view().groupId,selected=h.document.activeElement.streamxKey;
 h.el('search-btn').focus();press(h,13);
 assert.equal(h.document.activeElement,h.el('search-focus'));
 press(h,40);assert.equal(h.document.activeElement,h.el('search-scope-live'));
 press(h,39);assert.equal(h.document.activeElement,h.el('search-scope-movies'));assert.equal(h.state.view,'live');
 press(h,37);press(h,38);assert.equal(h.document.activeElement,h.el('search-focus'));
 h.advance(1300);press(h,13);assert.equal(h.document.activeElement,h.el('search'));
 h.el('search').value='Fictional';h.el('search').emit('input');press(h,13);await h.settle();
 assert.equal(h.document.activeElement,h.el('search-focus'));assert.equal(h.el('search').value,'Fictional');
 assert.match(h.el('search-status').textContent,/12 Treffer auf dieser Seite/);
 press(h,39);assert.equal(h.document.activeElement,h.el('search-clear'));
 press(h,40);assert.equal(h.document.activeElement,h.el('search-scope-live'));
 for(const [scope,type] of [['movies','movies'],['series','series'],['live','live']]){
  if(scope==='live'){press(h,37);press(h,37);}else press(h,39);
  assert.equal(h.document.activeElement,h.el('search-scope-'+scope));
  h.advance(1300);press(h,13);await h.settle();
  assert.equal(h.el('search').value,'Fictional');assert.equal(h.state.view,type);
  assert(h.items().length>0);assert(h.items().every(row=>row.streamxRecord.type===type&&row.streamxRecord.group));
  assert.match(h.el('search-status').textContent,/Treffer auf dieser Seite/);
  press(h,40);assert.equal(h.document.activeElement.streamxKind,'item');
  press(h,38);assert.equal(h.document.activeElement,h.el('search-scope-'+scope));
 }
 press(h,10009);await h.settle();
 assert.equal(api(h).screen(),'library');assert.equal(api(h).view().groupId,group);
 assert.equal(h.document.activeElement.streamxKey,selected);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('Phase 5D remote editor Done, Cancel, Back and clear keep empty results reachable',async t=>{
 const h=await app(t,synthetic(6));
 h.el('search-btn').focus();press(h,13);h.advance(1300);press(h,13);
 h.el('search').value='No fictional match';h.el('search').emit('input');press(h,13);await h.settle();
 assert.match(h.el('search-status').textContent,/Keine Treffer/);
 press(h,40);assert.equal(h.document.activeElement,h.el('search-scope-live'));
 press(h,40);assert.equal(h.document.activeElement,h.el('search-scope-live'));
 press(h,38);h.advance(1300);press(h,13);
 h.el('search').value='Draft';h.el('search').emit('input');press(h,65385);
 assert.equal(h.document.activeElement,h.el('search-focus'));assert.equal(h.el('search').value,'No fictional match');
 h.advance(1300);press(h,13);h.el('search').value='Another draft';press(h,10009);
 assert.equal(api(h).screen(),'search');assert.equal(h.el('search').value,'No fictional match');
 press(h,39);h.advance(1300);press(h,13);
 assert.equal(h.el('search').value,'');assert.equal(h.document.activeElement,h.el('search-focus'));
 assert(h.el('app').classList.contains('search-entry'));assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('Phase 5D results page in both directions without autoplay',async t=>{
 const h=await app(t,synthetic(110));h.search('Fictional');await h.settle();
 assert.match(h.el('search-status').textContent,/50 Treffer auf dieser Seite/);
 api(h).lists.items.focus(49);press(h,40);await h.settle();
 assert.equal(h.document.activeElement.streamxRecord.sequence,50);assert(!h.el('page-prev').disabled);
 press(h,38);await h.settle();assert.equal(h.document.activeElement.streamxRecord.sequence,49);
 api(h).lists.items.focus(0);press(h,38);assert.equal(h.document.activeElement,h.el('search-scope-live'));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

for(const n of [0,1,49,50,51,99,100,101])test('7.1 search pagination: '+n+' matching records across Live, Movies and Series',async t=>{
 const seriesCount=n||1;
 const seriesText=Array.from({length:seriesCount},(_,i)=>'#EXTINF:-1 tvg-id="phase7-series-'+i+'" group-title="Synthetic Series '+(i%51)+'",Fictional Series '+i+'\nhttps://streamx-test.invalid/series/'+i+'.ts').join('\n');
 const fixture=n?synthetic(n,'live',51)+'\n'+synthetic(n,'movies',51)+'\n'+seriesText:synthetic(1,'live',51)+'\n'+synthetic(1,'movies',51)+'\n'+seriesText;
 const h=await app(t,fixture);
 for(const scope of ['live','movies','series']){
  h.el('search-scope-'+scope).click();
  const term=n?'Fictional '+(scope==='live'?'Live':scope==='movies'?'Movie':'Series'):'No matching 7.1 record';
  h.search(term);await h.settle();
  if(!n){
   assert.equal(h.items().length,0);assert.match(h.el('search-status').textContent,/Keine Treffer/);continue;
  }
  assert.equal(api(h).view().rows.length,Math.min(50,n));assert(api(h).view().rows.every(row=>row.type===scope));
  assert(h.groups().length>0);
  assert.equal(h.el('page-next').disabled,n<=50);
  var sequences={},pages=1;
  api(h).view().rows.forEach(function(row){if(!sequences[row.sequence])sequences[row.sequence]=true;});
  while(!h.el('page-next').disabled&&pages<4){
   h.el('page-next').click();await h.settle();
   pages++;
   assert(api(h).view().rows.every(row=>row.type===scope),scope+' page '+pages+' type');
   api(h).view().rows.forEach(function(row){assert(!sequences[row.sequence],scope+' duplicate sequence '+row.sequence);sequences[row.sequence]=true;});
  }
  assert.equal(Object.keys(sequences).length,n,scope+' full match count');
  assert(h.el('page-next').disabled,scope+' terminal page');
  while(pages>1){h.el('page-prev').click();await h.settle();pages--;}
  assert.equal(api(h).view().rows.length,Math.min(50,n),scope+' returned to first page');
 }
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});

test('Phase 5D remote can explicitly retry a failed search result page',async t=>{
 const h=await app(t,synthetic(110));h.search('Fictional');await h.settle();
 const query=h.repo.query;let fail=true;
 h.repo.query=(request,cb)=>fail&&request.search&&request.afterSequence>=49?cb({code:'REPO_READ_FAILED'}):query(request,cb);
 api(h).lists.items.focus(49);press(h,40);await h.settle();
 assert.equal(h.document.activeElement.streamxRecord.sequence,49);assert.match(h.el('list-hint').textContent,/erneut/);
 press(h,39);assert.equal(h.document.activeElement,h.el('page-next'));
 fail=false;h.advance(1300);press(h,13);await h.settle();
 assert.equal(h.document.activeElement.streamxRecord.sequence,50);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});
