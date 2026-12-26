'use strict';
// Phase 3B host-model tests (synthetic data, fake DOM; not TV evidence).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const R=require('../js/catalog-repository');
const {model}=require('./helpers/idb-model'),{harness,until}=require('./helpers/app-model');
const call=(r,m,...args)=>new Promise((resolve,reject)=>r[m](...args,(e,p)=>e?reject(e):resolve(p)));
function synthetic(n,groups=1,type='live',prefix='Fictional'){
 return Array.from({length:n},(_,i)=>'#EXTINF:-1 tvg-id="fiction-'+type+'-'+i+'" group-title="'+(type==='live'?'Synthetic':type==='movies'?'Synthetic Movies':'Synthetic Series')+' '+(i%groups)+'",'+(type==='movies'?prefix+' Movie '+i+'.mp4':type==='series'?prefix+' S01E'+String(i+1).padStart(2,'0'):prefix+' '+i)+'\nhttps://streamx-test.invalid/'+(type==='movies'?'movie/':type==='series'?'series/':'live/')+i+(type==='movies'?'.mp4':'.ts')).join('\n');
}
// The browser measures #row-metric from CSS; the fake DOM has no layout, so model the 1080p rule.
function liveMetric(context){context.getComputedStyle=el=>el.id==='poster-metric'?{height:'440px',width:'220px',marginRight:'16px'}:{height:el.id==='row-metric'&&context.document.getElementById('app').classList.contains('area-live')?'64px':'52px'};}
async function app(t,text,options={}){
 const db=model(options.dbOptions),r=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text});r.close();
 const h=harness({db,waitMs:90000,beforeStart:liveMetric,...options});t.after(()=>h.close());await h.settle();return h;
}
async function arrow(h,code){h.key(code,{repeat:true});if(h.context.__testAPI.busy())await h.settle();}
function visible(h,row){const list=h.el('items'),top=parseFloat(row.style.top),height=parseFloat(row.style.height);return top>=list.scrollTop&&top+height<=list.scrollTop+list.clientHeight;}
const text=id=>id.textContent;
const nav=h=>h.context.__testAPI;
const press=(h,key=13)=>{h.key(key);h.up(key);};
const opens=h=>h.native.calls.filter(c=>c==='open').length;
const selectionWrites=h=>h.calls.methods.setSelection||0;
for(const type of ['live','movies','series'])test('F18 flat '+type+' search pages retain 49/50/51/101 results',async t=>{
 const group=type==='live'?'Synthetic':type==='movies'?'Synthetic Movies':'Synthetic Series';
 const entries=Array.from({length:101},(_,i)=>{
  const markers=[49,50,51,101].filter(n=>i<n).map(n=>'marker'+n).join(' ');
  const name='Fiction '+i+' '+markers+(type==='series'?' S01E01':'');
  return '#EXTINF:-1 group-title="'+group+'",'+name+'\nhttps://streamx-test.invalid/'+type+'/'+i+'.ts';
 });
 const h=await app(t,entries.join('\n'));nav(h).setView(type);await h.settle();
 for(const count of [49,50,51,101]){
  h.search('marker'+count);await h.settle();const pages=[];
  do{const page=nav(h).view();assert(page.rows.length<=50);pages.push(...page.rows.map(row=>row.stableId));
   if(h.el('page-next').disabled)break;
   h.el('page-next').click();await h.settle();
  }while(pages.length<=101);
  assert.equal(pages.length,count);assert.equal(new Set(pages).size,count);
  if(count>50){h.el('page-prev').click();await h.settle();assert(nav(h).view().rows.length<=50);}
 }
 assert.equal(opens(h),0);
});
for(const [type,bulk] of [['live',false],['live',true],['movies',true],['series',true]])test('F20 sparse '+type+' search has complete pages ('+(bulk?'getAll':'cursor')+')',async t=>{
 const group=type==='live'?'Synthetic':type==='movies'?'Synthetic Movies':'Synthetic Series',entries=[];
 function add(name,i){entries.push('#EXTINF:-1 group-title="'+group+' '+(i%3)+'",'+name+(type==='series'?' S01E01':'')+'\nhttps://streamx-test.invalid/'+type+'/'+i+'.ts');}
 let i=0;
 function match(n){const markers=[49,50,51,100,101,123].filter(count=>n<count).map(count=>' marker'+count).join('');add('Match '+n+markers,i++);}
 for(let n=0;n<45;n++)match(n);
 for(let n=0;n<2100;n++)add('Filler '+n,i++);
 for(let n=45;n<123;n++)match(n);
 for(let n=0;n<1100;n++)add('Tail '+n,i++);
 const h=await app(t,entries.join('\n'),{dbOptions:{bulk}});nav(h).setView(type);await h.settle();
 for(const count of [0,49,50,51,100,101,123]){
  h.search('marker'+count);await h.settle();const pages=[];
  do{const snapshot=nav(h).view(),names=Array.from(snapshot.rows,row=>row.name.match(/^Match \d+/)[0]);
   pages.push(names);assert(snapshot.done||names.length===50,'nonfinal page must be full');
   if(h.el('page-next').disabled)break;
   h.el('page-next').click();await h.settle();
  }while(pages.length<5);
  assert.deepEqual(pages.flat(),Array.from({length:count},(_,n)=>'Match '+n));
  assert.equal(pages.length,Math.max(1,Math.ceil(count/50)));
  for(let page=pages.length-2;page>=0;page--){h.el('page-prev').click();await h.settle();
   assert.deepEqual(Array.from(nav(h).view().rows,row=>row.name.match(/^Match \d+/)[0]),pages[page]);}
  assert(h.el('page-prev').disabled);
 }
 assert.equal(opens(h),0);
});
test('F20 accumulation discards stale queries and allows retry after an intermediate read error',async t=>{
 const h=await app(t,synthetic(2501,3));const original=h.repo.query;let held=null,failed=false;
 h.repo.query=(o,cb)=>{
  if(o.search==='Fictional 0'&&o.afterSequence>=999&&!held){held=()=>original(o,cb);return;}
  if(o.search==='Fictional 999'&&o.afterSequence>=999&&!failed){failed=true;cb({code:'REPO_READ_FAILED'});return;}
  original(o,cb);
 };
 h.search('Fictional 0');await until(()=>held,20000);
 h.search('Fictional 2500');held();await h.settle();
 assert.deepEqual(Array.from(nav(h).view().rows,row=>row.name),['Fictional 2500']);
 h.search('Fictional 999');await h.settle();assert(failed);assert(h.el('search-status').textContent.includes('fehlgeschlagen'));
 h.search('Fictional 999');await h.settle();assert.equal(nav(h).view().rows.length,1);assert(h.el('page-next').disabled);
 assert.equal(opens(h),0);
});
test('F20 changing search category during accumulation cannot publish the old area',async t=>{
 const h=await app(t,synthetic(2501,3)+'\n'+synthetic(1,1,'movies'));const original=h.repo.query;let held=null;
 h.repo.query=(o,cb)=>{if(o.type==='live'&&o.search==='Fictional 0'&&o.afterSequence>=999&&!held){held=()=>original(o,cb);return;}original(o,cb);};
 h.search('Fictional 0');await until(()=>held,20000);nav(h).setView('movies');held();await h.settle();
 assert.equal(h.state.view,'movies');assert.equal(nav(h).view().rows.length,0);assert(nav(h).view().done);assert.equal(opens(h),0);
});
function holdQueries(h,match){
 const query=h.repo.query,held=[];
 h.repo.query=(o,cb)=>match(o)?held.push({o,reply(error){if(error)cb(error);else query(o,cb);}}):query(o,cb);
 return held;
}
function noPublishedPage(h){
 assert.equal(nav(h).view(),null);assert.equal(h.items().length,0);assert.equal(h.groups().length,0);
 for(const id of ['page-prev','page-next','groups-prev','groups-next'])assert(h.el(id).disabled,id);
 assert(h.el('search-group-highlight').classList.contains('hidden'));
}

test('3B: Live TV keeps measured 64px rows; 3C Movies use measured poster pitch and overlay remains linear',async t=>{
 const h=await app(t,synthetic(30)+'\n'+synthetic(3,1,'movies'));const list=h.context.__testAPI.lists.items;
 assert(h.el('app').classList.contains('area-live'));assert.equal(list.stats().rowHeight,64);
 assert(h.el('app').classList.contains('live-hint-redundant'));
 list.focus(0);assert.equal(text(h.el('info-hint')),'Pfeile: blättern · OK: Sender abspielen');
 const spacer=h.el('items').children.find(c=>c.className==='list-spacer');assert.equal(parseFloat(spacer.style.height),30*64);
 for(const row of h.items())assert.equal(row.style.height,'64px');
 h.context.__testAPI.setView('movies');await h.settle();
 assert(!h.el('app').classList.contains('area-live'));assert.equal(list.stats().rowHeight,440);assert.equal(list.stats().columns,5);assert(list.stats().nodes<=40);
 h.context.__testAPI.setView('live');await h.settle();assert.equal(list.stats().rowHeight,64);
 assert(h.el('app').classList.contains('live-hint-redundant'));
 const css=fs.readFileSync('styles.css','utf8');
 assert(/\.live-hint-redundant:not\(\.search-screen\) #list-hint\s*\{\s*display:none/.test(css));
 assert(/\.area-live \.row-metric\s*\{\s*height:64px/.test(css));assert(/\.area-live \.row-metric\s*\{\s*height:43px/.test(css));
 assert(!/\.playback-overlay[^{]*\{[^}]*height:64px/.test(css),'overlay rows are not enlarged');
});
test('4C: normal Live suppresses only its duplicate default hint; paging and search guidance stay visible',async t=>{
 const h=await app(t,synthetic(101));
 assert(h.el('app').classList.contains('live-hint-redundant'));
 const query=h.repo.query;h.repo.query=(options,callback)=>options.afterSequence>=99?callback({code:'REPO_READ_FAILED'}):query(options,callback);
 h.pointer(h.el('page-next'));await h.settle();
 assert.equal(text(h.el('list-hint')),'Laden fehlgeschlagen. Rechts zum Pager, OK: erneut versuchen.');
 assert(!h.el('app').classList.contains('live-hint-redundant'),'the paging error hint remains visible');
 h.context.__testAPI.setView('live');await h.settle();
 h.search('Fictional');await h.settle();
 assert.equal(h.context.__testAPI.screen(),'search');
 assert(!h.el('app').classList.contains('live-hint-redundant'),'search entry/results retain their instructions');
});
test('3B: setRowHeight keeps the focused logical row visible and the DOM pool bounded',()=>{
 const VL=require('../js/virtual-list'),doc={activeElement:null,createElement(){const c=new Set();const el={style:{},children:[],classList:{add:v=>c.add(v),remove:v=>c.delete(v),contains:v=>c.has(v)},focus(){doc.activeElement=el;}};return el;}};
 const root={ownerDocument:doc,clientHeight:520,scrollTop:0,children:[],appendChild(c){c.parentNode=root;root.children.push(c);},addEventListener(){},removeEventListener(){}};
 const list=VL.create({root,maxRows:40,create:()=>doc.createElement('button'),bind(b,r,i){b.streamxIndex=i;},key:r=>r.id});
 assert.equal(list.rowHeight(),52);list.setWindow(Array.from({length:500},(_,i)=>({id:i})),0);
 list.focus(0);for(let i=0;i<120;i++)list.move(1);assert.equal(doc.activeElement.streamxIndex,120);
 const check=h=>{const b=doc.activeElement,top=parseFloat(b.style.top);assert.equal(b.streamxIndex,120);assert.equal(top,120*h);assert(top>=root.scrollTop&&top+h<=root.scrollTop+root.clientHeight);assert(root.children.filter(c=>c!==root.children[0]).length<=40);assert.equal(parseFloat(root.children[0].style.height),500*h);};
 check(52);assert.equal(list.setRowHeight(64),true);assert.equal(list.stats().rowHeight,64);check(64);
 assert.equal(list.setRowHeight(64),false,'unchanged height is a no-op');assert.equal(list.setRowHeight(0),false);
 assert.equal(list.setRowHeight(43),true);check(43);assert.equal(list.setRowHeight(52),true);check(52);
});
for(const boundary of [[49,50,51],[99,100,101]])test('3B: held Down/Up across '+boundary.join('/')+' with 64px geometry keeps focus visible, no autoplay',async t=>{
 const h=await app(t,synthetic(102));h.items()[0].focus();const before={...h.calls.methods};
 for(let i=1;i<=boundary[boundary.length-1];i++){await arrow(h,40);const row=h.document.activeElement;assert.equal(row.streamxRecord.sequence,i);if(boundary.includes(i))assert(visible(h,row),'row '+i+' visible');assert(h.items().length<=40);}
 for(let i=boundary[boundary.length-1]-1;i>=0;i--){await arrow(h,38);assert.equal(h.document.activeElement.streamxRecord.sequence,i);}
 assert(visible(h,h.document.activeElement));assert.equal(h.native.calls.filter(c=>c==='open').length,0);assert.equal(h.el('video').playCalls,0);assert.equal(h.requests.length,0);
 assert.equal(h.el('info-name').textContent,'Fictional 0');assert.equal(h.el('info-candidate-label').textContent,'Fokus');
 const reads=['readWindow','query','getGroup','getMetadata'];assert(Object.keys(h.calls.methods).every(m=>reads.includes(m)||h.calls.methods[m]===before[m]),'focus moves only page through read methods: '+JSON.stringify(h.calls.methods));
});
test('3B: information panel follows focus, then shows playing relation without retuning on arrows',async t=>{
 const h=await app(t,synthetic(12));h.items()[0].focus();
 assert.equal(text(h.el('info-name')),'Fictional 0');assert.equal(text(h.el('info-group')),'Synthetic 0');assert.equal(text(h.el('info-playing-name')),'Keine Wiedergabe');assert.equal(text(h.el('info-relation')),'');
 assert.equal(text(h.el('info-logo')),'F','missing logo falls back to an initial');
 h.key(13);await h.settle();h.up();h.key(10009);await h.settle();
 const opens=h.native.calls.filter(c=>c==='open').length;assert.equal(opens,1);
 h.items()[0].focus();assert.equal(text(h.el('info-playing-name')),'Fictional 0');assert(h.el('info-candidate').classList.contains('info-is-playing'));assert.equal(text(h.el('info-relation')),'Dieser Sender l\u00e4uft gerade.');assert(text(h.el('info-hint')).includes('zur laufenden Wiedergabe'));
 await arrow(h,40);await arrow(h,40);
 assert.equal(text(h.el('info-name')),'Fictional 2');assert(!h.el('info-candidate').classList.contains('info-is-playing'));assert.equal(text(h.el('info-relation')),'Nicht die aktuelle Wiedergabe.');assert.equal(text(h.el('info-playing-name')),'Fictional 0');assert(text(h.el('info-hint')).includes('Sender abspielen'));
 assert.equal(h.native.calls.filter(c=>c==='open').length,opens,'arrows never retune');
 h.el('search-focus').focus();assert.equal(text(h.el('info-candidate-label')),'Auswahl','selected row shown when focus leaves the list');
 for(const id of ['live-info','info-candidate','info-playing','info-logo','info-name'])assert(!/<(button|input|a)\b/.test(fs.readFileSync('index.html','utf8').split('id="'+id+'"')[1].split('</aside>')[0]),'no focusables in info panel');
});
test('3B: long and markup-like names render as text only',async t=>{
 const odd='<b>Fictional</b> & "very long synthetic channel name that keeps going for layout clamping purposes"';
 const h=await app(t,'#EXTINF:-1 group-title="Synthetic 0",'+odd+'\nhttps://streamx-test.invalid/live/odd.ts');h.items()[0].focus();
 assert.equal(text(h.el('info-name')),odd);assert.equal(h.el('info-name').children.length,0);
 const rule=/\.info-name\s*\{([^}]*)\}/.exec(fs.readFileSync('styles.css','utf8'))[1];assert(rule.includes('-webkit-line-clamp:2'));assert(rule.includes('max-height:88px'),'clamp fallback for engines without line-clamp');
});
test('3B: search states are distinct; pending hides stale rows and never claims an empty result',async t=>{
 const h=await app(t,synthetic(101,2)+'\n'+synthetic(3,1,'movies'));const query=h.repo.query;let hold=null;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.search==='Fictional 7'&&o.type==='live'&&!hold)hold=()=>cb(...a);else cb(...a);});
 h.el('search-focus').focus();assert(h.items().length>0);
 h.search('Fictional 7');await until(()=>hold);
 assert.equal(h.items().length,0,'old rows are not presented as the new result');assert(h.el('list-state').className.includes('list-pending'));assert(!/Keine Treffer/.test(text(h.el('list-state'))));
 assert(h.el('search-status').className.includes('search-pending'));
 assert(!h.el('search-context').classList.contains('hidden'));assert(text(h.el('search-context')).includes('Fictional 7'));
 hold();await h.settle();assert(h.items().length>0);assert(h.items().every(r=>r.streamxRecord.name.includes('7')));
 assert(/search-(complete|partial)/.test(h.el('search-status').className));assert(h.el('list-state').classList.contains('hidden'));
 h.search('No synthetic match');await h.settle();
 assert(h.el('search-status').className.includes('search-empty'));assert(h.el('list-state').className.includes('list-empty'));assert(/Keine Treffer/.test(text(h.el('list-state'))));
 h.search('');await h.settle();assert(h.el('search-context').classList.contains('hidden'));assert(!/search-(pending|partial|complete|empty|error)/.test(h.el('search-status').className));
 assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});
test('3B: changed-term failure fences old rows and anchors; remote Retry and Clear use the current intent',async t=>{
 const h=await app(t,synthetic(130,55));h.search('Fictional');await h.settle();
 const oldItem=h.items()[0],oldGroup=h.groups()[0];assert(!h.el('page-next').disabled&&!h.el('groups-next').disabled);
 let hold=true;const held=holdQueries(h,o=>hold&&o.type==='live'&&o.search==='Fictional 12'),writes=selectionWrites(h);
 h.search('Fictional 12');await until(()=>held.length===1);noPublishedPage(h);
 held[0].reply({code:'REPO_READ_FAILED'});await h.settle();noPublishedPage(h);
 assert(h.el('search-status').classList.contains('search-error'));assert(h.el('list-state').classList.contains('list-error'));
 assert(!h.el('view-retry').classList.contains('hidden'));assert.equal(text(h.el('info-name')),'Kein Sender ausgew\u00e4hlt');
 h.advance(1300);for(const b of [oldItem,oldGroup,h.el('page-next'),h.el('groups-next')]){b.focus();h.nativeClick(b);}
 assert.equal(h.document.activeElement,h.el('search-focus'));assert.equal(selectionWrites(h),writes);assert.equal(opens(h),0);assert.equal(held.length,1);
 h.key(40);assert.equal(h.document.activeElement,h.el('search-scope-live'));h.key(40);assert.equal(h.document.activeElement,h.el('view-retry'));press(h);await until(()=>held.length===2);
 assert.equal(held[1].o.afterSequence,-1);assert.equal(held[1].o.groupId,null);assert.equal(h.document.activeElement,h.el('search-focus'));noPublishedPage(h);
 hold=false;held[1].reply();await h.settle();assert(h.items().length>0);assert(h.items().every(b=>b.streamxRecord.name.includes('Fictional 12')));
 assert(h.el('view-retry').classList.contains('hidden'));assert(h.el('list-state').classList.contains('hidden'));assert.equal(opens(h),0);
 hold=true; h.search('Fictional');await h.settle();h.search('Fictional 12');await until(()=>held.length===3);held[2].reply({code:'REPO_READ_FAILED'});await h.settle();
 h.el('search-clear').focus();press(h);await h.settle();assert.equal(h.el('search').value,'');
 assert(h.el('view-retry').classList.contains('hidden'));assert(h.el('search-status').classList.contains('search-entry'));assert(h.el('tv-layout').classList.contains('hidden'));assert.equal(opens(h),0);
});
for(const searching of [false,true])test('3B: a focused item hands off before a failed '+(searching?'searched':'unfiltered')+' area transition',async t=>{
 const h=await app(t,synthetic(120,55)+'\n'+synthetic(4,1,'movies'));
 let hold=true;const held=holdQueries(h,o=>hold&&(o.type==='movies'||searching&&o.type==='live'&&o.search));
 const oldItem=h.items()[0],oldGroup=h.groups()[0];
 if(searching){h.search('Fictional');await until(()=>held.length===1);}
 else {oldItem.focus();await until(()=>selectionWrites(h)>0);}
 const writes=selectionWrites(h);nav(h).setView('movies');noPublishedPage(h);
 assert.equal(h.document.activeElement,h.el(searching?'search-focus':'search-btn'));assert.equal(text(h.el('view-title')),'Filme');
 assert(!h.el('app').classList.contains('area-live'));assert.equal(nav(h).lists.items.stats().rowHeight,440);
 assert(h.el('list-state').classList.contains('list-pending'));assert(h.el('view-retry').classList.contains('hidden'));
 await until(()=>held.some(q=>q.o.type==='movies'));held.find(q=>q.o.type==='movies').reply({code:'REPO_READ_FAILED'});await h.settle();
 if(searching){held[0].reply();await h.settle();assert(text(h.el('search-context')).startsWith('Filme'));}
 noPublishedPage(h);assert(h.el('list-state').classList.contains('list-error'));assert.equal(h.document.activeElement,h.el(searching?'search-focus':'search-btn'));
 h.advance(1300);h.nativeClick(oldItem);h.nativeClick(oldGroup);h.nativeClick(h.el('groups-next'));
 assert.equal(selectionWrites(h),writes);assert.equal(opens(h),0);assert.equal(h.state.groupId,null);
 hold=false;h.key(40);if(searching)h.key(40);press(h);await h.settle();assert(h.items().length>0);assert(h.items().every(b=>b.streamxRecord.type==='movies'));
 assert(h.el('view-retry').classList.contains('hidden'));assert.equal(opens(h),0);
});
test('3B: rapid A–B–C search transitions ignore late success and failure without moving native keyboard focus',async t=>{
 const h=await app(t,synthetic(10)+'\n'+synthetic(3,1,'movies')+'\n'+synthetic(3,1,'series'));
 let hold=true;const held=holdQueries(h,o=>hold&&o.search&&(o.type==='live'||o.type==='movies'));
 h.search('Fictional');await until(()=>held.length===1);nav(h).setView('movies');await until(()=>held.length===2);
 nav(h).setView('series');noPublishedPage(h);h.search('Draft',false);
 hold=false;held[1].reply({code:'REPO_READ_FAILED'});await until(()=>h.items().length>0);
 assert.equal(h.document.activeElement,h.el('search'));assert(text(h.el('search-context')).startsWith('Serien'));
 held[0].reply();await h.settle();assert.equal(h.document.activeElement,h.el('search'));assert(h.items().every(b=>b.streamxRecord.type==='series'));
 press(h,10009);assert.equal(h.el('search').value,'Fictional');assert.equal(h.document.activeElement,h.el('search-focus'));
 assert(!h.el('search-status').classList.contains('search-error'));assert.equal(opens(h),0);
});
test('3B: first-page failure can retry without a published snapshot',async t=>{
 let fail=true;
 const h=await app(t,synthetic(3),{beforeStart(context){
  liveMetric(context);const create=context.StreamXRepository.create;context.StreamXRepository.create=o=>{
   const repo=create(o),query=repo.query;repo.query=(request,cb)=>fail?cb({code:'REPO_READ_FAILED'}):query(request,cb);return repo;
  };
 }});
 noPublishedPage(h);assert(h.el('list-state').classList.contains('list-error'));
 fail=false;h.el('search-focus').focus();h.key(40);assert.equal(h.document.activeElement,h.el('view-retry'));press(h);
 await h.settle();assert.equal(h.items().length,3);assert(h.el('view-retry').classList.contains('hidden'));assert.equal(opens(h),0);
});
test('3B: a stale catalog page clears both windows and retry starts at the first anchor behind Settings',async t=>{
 const h=await app(t,synthetic(1,1,'live')+'\n'+synthetic(120,1,'movies'));nav(h).setView('movies');await h.settle();
 const held=holdQueries(h,o=>o.type==='movies'&&o.afterSequence>=0);h.el('page-next').click();await until(()=>held.length===1);
 h.el('settings-btn').click();const focus=h.document.activeElement;
 held[0].reply({code:'REPO_STALE_PAGE'});await h.settle();noPublishedPage(h);
 assert.equal(h.document.activeElement,focus);assert(!h.el('settings').classList.contains('hidden'));
 h.el('close-settings').click();h.el('search-focus').focus();h.key(40);assert.equal(h.document.activeElement,h.el('view-retry'));press(h);await h.settle();
 assert.equal(nav(h).view().rows[0].name,'Fictional Movie 0.mp4');assert.equal(held.length,1);assert.equal(opens(h),0);
});
test('3B: stale Live search callback after switching area cannot repaint Live geometry, panel or list state',async t=>{
 const h=await app(t,synthetic(101,51)+'\n'+synthetic(2,2,'movies'));const query=h.repo.query;let reply;const images=h.images.length;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.search&&o.type==='live'&&!reply)reply=()=>cb(...a);else cb(...a);});
 h.search('Fictional');await until(()=>reply);h.context.__testAPI.setView('movies');
 await until(()=>h.items()[0]&&h.items()[0].streamxRecord.type==='movies');h.items()[0].focus();const key=h.document.activeElement.streamxKey,status=text(h.el('search-status'));
 reply();await h.settle();
 assert.equal(h.document.activeElement.streamxKey,key);assert(!h.el('app').classList.contains('area-live'));assert.equal(h.context.__testAPI.lists.items.stats().rowHeight,440);
 assert(text(h.el('search-status')).startsWith(status),'Movies status kept; only the existing cross-area preparation note may be appended');assert(!/Live TV/.test(text(h.el('search-status'))));assert(text(h.el('search-context')).startsWith('Filme'));
 assert.equal(h.images.length,images,'no extra image downloads');assert.equal(h.requests.length,0);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});
test('3B: Movies, Series and playback controls remain reachable in the three-column shell',async t=>{
 const h=await app(t,synthetic(4)+'\n'+synthetic(4,1,'movies')+'\n'+synthetic(4,1,'series'));
 for(const view of ['movies','series','live']){h.context.__testAPI.setView(view);await h.settle();assert(h.items().length>0,view);assert.equal(h.el('app').classList.contains('area-live'),view==='live');}
 const html=fs.readFileSync('index.html','utf8');for(const id of ['category-list','items','page-prev','page-next','search','search-clear','player-panel','video','live-info','list-state','row-metric','search-context'])assert(html.includes('id="'+id+'"'),id);
 assert(html.includes('id="search-scope-live"')&&html.includes('id="search-scope-movies"')&&html.includes('id="search-scope-series"'));
});
test('3B: refused replacement retains metadata; information logos clone only loaded row images',async t=>{
 const source=synthetic(2).replace('tvg-id="fiction-live-0"','tvg-id="fiction-live-0" tvg-logo="https://streamx-test.invalid/logo.png"');
 const h=await app(t,source,{manualImages:true});const old=h.items()[0].streamxRecord;
 h.items()[0].focus();await until(()=>h.images[0]&&h.images[0].onload);
 assert.equal(text(h.el('info-logo')),'F');h.images[0].onload();await until(()=>h.el('info-logo').children.length===1);
 assert.notEqual(h.el('info-logo').children[0],h.items()[0].logoPart.children[0]);
 assert.equal(h.el('info-logo').children[0].src,h.items()[0].logoPart.children[0].src);
 const downloads=h.images.length;await arrow(h,40);await arrow(h,38);assert.equal(h.images.length,downloads);
 const name=text(h.el('info-name')),group=text(h.el('info-group'));h.start('https://streamx-test.invalid/replacement');await h.settle();
 assert.equal(h.state.catalog.catalogId,old.catalogId);assert.equal(h.document.activeElement.streamxKey,old.stableId);
 assert.equal(text(h.el('info-name')),name);assert.equal(text(h.el('info-group')),group);assert.equal(h.requests.length,0);assert.equal(opens(h),0);
});
