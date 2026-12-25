'use strict';
// Exercise the packaged UI handlers with the repository's in-memory host adapters.
const {harness}=require('../tests/helpers/app-model');
const {model}=require('../tests/helpers/idb-model');
const {DATABASE_NAME}=require('../js/catalog-repository');
const assert=require('node:assert/strict');
const db=model({bulk:true,rangeKeys:true}),store=new Map();
const count=50000;
function playlist(g){
 const lines=['#EXTM3U'];
 for(let i=1;i<=count;i++){
  const area=i%10<6?'Live':i%10<9?'Movies':'Series';
  const lang=['DE','TR','EL','EN'][Math.floor(i/10)%4];
  const name=area==='Series'?'Σειρά '+Math.floor(i/120)+' S01E'+(1+Math.floor(i/10)%12):area+' Menü '+i;
  lines.push('#EXTINF:-1 tvg-id="synthetic.'+i+'" tvg-logo="https://logos.invalid/'+i+'.png" group-title="'+area+' '+lang+' '+Math.floor(i/500)+'",'+name+' '+g,
    'https://media.invalid/'+g+'/'+i+(area==='Live'?'.m3u8':'.mp4'));
 }
 return lines.join('\n')+'\n';
}
async function run(){
 let h, generation=0, deletes=0;
 db.onRequest=r=>{if(r.store==='catalogEntries'&&r.method==='delete'&&r.key.lower)deletes++;};
 function open(){return harness({db,store,waitMs:300000,fetch:async()=>({ok:true,text:async()=>playlist(++generation)})});}
 try {
  h=open(); await h.settle();
  const ids=[];
  for(let n=1;n<=3;n++){
   if(h.el('settings').classList.contains('hidden'))h.el('settings-btn').click();
   const url='https://playlist.invalid/'+n;
   h.start(url);await h.settle();
   if(n===3){
    assert.equal(generation,2);
    assert.match(h.el('settings-status').textContent,/Ältere Sicherung/);
    assert.equal(deletes,0);
    h.start(url);await h.settle();
   }
   assert.equal(h.state.catalog?.count,count,h.el('settings-status').textContent);
   assert.equal(h.state.activeUrl,url);
   assert.deepEqual({...h.state.catalog.counts},{live:30000,movies:15000,series:5000});
   ids.push(h.state.catalog.catalogId);
   console.log('PASS StreamX UI import',n,'50,000 entries');
  }
  assert.equal(new Set(ids).size,3);
  assert.equal(deletes,200);
  const remaining=db.inspect(DATABASE_NAME,'catalogEntries');
  assert.equal(remaining.length,100000);
  for(const id of ids.slice(1))assert.equal(remaining.filter(r=>r.catalogId===id).length,count);
  console.log('PASS 200 bounded ranges, active and fallback each contain 50,000 entries');
  h.close();h=open();await h.settle();
  assert.equal(h.requests.length,0);
  assert.equal(h.state.catalog.catalogId,ids[2]);
  assert(h.items().length>0);
  assert.equal((await new Promise((ok,fail)=>h.repo.getActive((err,v)=>err?fail(err):ok(v)))).catalog.count,count);
  console.log('PASS host UI reopen with zero playlist fetches, visible entries and full active validation');
 } finally {if(h)h.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
