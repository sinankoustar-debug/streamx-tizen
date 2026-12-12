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
function liveMetric(context){context.getComputedStyle=el=>({height:el.id==='row-metric'&&context.document.getElementById('app').classList.contains('area-live')?'64px':'52px'});}
async function app(t,text,options={}){
 const db=model(),r=R.create({indexedDB:db,keyRange:db.keyRange});
 await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/source',text});r.close();
 const h=harness({db,waitMs:90000,beforeStart:liveMetric,...options});t.after(()=>h.close());await h.settle();return h;
}
async function arrow(h,code){h.key(code,{repeat:true});if(h.context.__testAPI.busy())await h.settle();}
function visible(h,row){const list=h.el('items'),top=parseFloat(row.style.top),height=parseFloat(row.style.height);return top>=list.scrollTop&&top+height<=list.scrollTop+list.clientHeight;}
const text=id=>id.textContent;

test('3B: Live TV uses the measured 64px row; other areas and the overlay keep 52px',async t=>{
 const h=await app(t,synthetic(30)+'\n'+synthetic(3,1,'movies'));const list=h.context.__testAPI.lists.items;
 assert(h.el('app').classList.contains('area-live'));assert.equal(list.stats().rowHeight,64);
 const spacer=h.el('items').children.find(c=>c.className==='list-spacer');assert.equal(parseFloat(spacer.style.height),30*64);
 for(const row of h.items())assert.equal(row.style.height,'64px');
 h.context.__testAPI.setView('movies');await h.settle();
 assert(!h.el('app').classList.contains('area-live'));assert.equal(list.stats().rowHeight,52);for(const row of h.items())assert.equal(row.style.height,'52px');
 h.context.__testAPI.setView('live');await h.settle();assert.equal(list.stats().rowHeight,64);
 const css=fs.readFileSync('styles.css','utf8');
 assert(/\.area-live \.row-metric\s*\{\s*height:64px/.test(css));assert(/\.area-live \.row-metric\s*\{\s*height:43px/.test(css));
 assert(!/\.playback-overlay[^{]*\{[^}]*height:64px/.test(css),'overlay rows are not enlarged');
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
test('3B: failed search read is an explicit error and restores the labelled previous list for retry',async t=>{
 const h=await app(t,synthetic(20));const query=h.repo.query;let fail=true;
 h.repo.query=(o,cb)=>o.search&&fail?query(o,()=>cb(Object.assign(Error('SYNTHETIC_READ'),{name:'SyntheticError'}))):query(o,cb);
 h.el('search-focus').focus();const previous=h.items().map(r=>r.streamxKey);
 h.search('Fictional 1');await h.settle();
 assert(h.el('search-status').className.includes('search-error'));assert(text(h.el('search-status')).includes('fehlgeschlagen'));
 assert(h.el('list-state').className.includes('list-error'));assert(text(h.el('list-state')).includes('vorherige Liste'));
 assert.deepEqual(h.items().map(r=>r.streamxKey),previous);
 fail=false;h.search('Fictional 12');await h.settle();assert(h.items().length>0);assert(h.el('list-state').classList.contains('hidden'));
});
test('3B: stale Live search callback after switching area cannot repaint Live geometry, panel or list state',async t=>{
 const h=await app(t,synthetic(101,51)+'\n'+synthetic(2,2,'movies'));const query=h.repo.query;let reply;const images=h.images.length;
 h.repo.query=(o,cb)=>query(o,(...a)=>{if(o.search&&o.type==='live'&&!reply)reply=()=>cb(...a);else cb(...a);});
 h.search('Fictional');await until(()=>reply);h.context.__testAPI.setView('movies');
 await until(()=>h.items()[0]&&h.items()[0].streamxRecord.type==='movies');h.items()[0].focus();const key=h.document.activeElement.streamxKey,status=text(h.el('search-status'));
 reply();await h.settle();
 assert.equal(h.document.activeElement.streamxKey,key);assert(!h.el('app').classList.contains('area-live'));assert.equal(h.context.__testAPI.lists.items.stats().rowHeight,52);
 assert(text(h.el('search-status')).startsWith(status),'Movies status kept; only the existing cross-area preparation note may be appended');assert(!/Live TV/.test(text(h.el('search-status'))));assert(text(h.el('search-context')).startsWith('Filme'));
 assert.equal(h.images.length,images,'no extra image downloads');assert.equal(h.requests.length,0);assert.equal(h.native.calls.filter(c=>c==='open').length,0);
});
test('3B: Movies, Series and playback controls remain reachable in the three-column shell',async t=>{
 const h=await app(t,synthetic(4)+'\n'+synthetic(4,1,'movies')+'\n'+synthetic(4,1,'series'));
 for(const view of ['movies','series','live']){h.context.__testAPI.setView(view);await h.settle();assert(h.items().length>0,view);assert.equal(h.el('app').classList.contains('area-live'),view==='live');}
 const html=fs.readFileSync('index.html','utf8');for(const id of ['category-list','items','page-prev','page-next','search','search-clear','player-panel','video','live-info','list-state','row-metric','search-context'])assert(html.includes('id="'+id+'"'),id);
 assert(!html.includes('id="search-scope"'));
});
