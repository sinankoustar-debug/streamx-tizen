#!/usr/bin/env node
'use strict';
// Synthetic asynchronous read + virtual DOM models only, no browser paint/TV.
const assert=require('node:assert/strict'),Series=require('../js/series-browser'),VL=require('../js/virtual-list');
const now=()=>Number(process.hrtime.bigint())/1e6;
const call=(view,request)=>new Promise((resolve,reject)=>view.query(request,(e,p)=>e?reject(e):resolve(p)));
function pool(){
 const doc={activeElement:null,createElement(){const el={style:{},classList:{add(){},remove(){}},focus(){doc.activeElement=el;}};return el;}};
 const root={ownerDocument:doc,clientHeight:700,scrollTop:0,appendChild(el){el.parentNode=root;},addEventListener(){},removeEventListener(){}};
 return VL.create({root,maxRows:40,create:()=>doc.createElement('button'),bind(b,r,i){b.streamxIndex=i;},key:r=>r.stableId});
}
function summary(values){const s=values.slice().sort((a,b)=>a-b);return {median:+s[Math.floor(s.length/2)].toFixed(3),min:+s[0].toFixed(3),max:+s[s.length-1].toFixed(3)};}
async function run(size){
 const samples=[];
 for(let run=0;run<3;run++){
  let queries=0,firstQueries=0;const titles=Math.ceil(size/20);
  const record=i=>({name:'Synthetic Show '+(i%titles)+' S01E'+(Math.floor(i/titles)+1),sequence:i,catalogId:'synthetic',groupId:'g',group:'Synthetic Series',type:'series',stableId:'synthetic-'+i,logo:''});
  const view=Series.create({source:{query(o,cb){queries++;const start=o.afterSequence+1,end=Math.min(size,start+250);
   setImmediate(()=>cb(null,{catalogId:'synthetic',items:Array.from({length:end-start},(_,j)=>record(start+j)),afterSequence:end-1,done:end===size}));},
   getEntries(o,cb){assert(o.sequences.length<=100);setImmediate(()=>cb(null,{items:o.sequences.map(record)}));}}});
  const request={catalogId:'synthetic',type:'series',groupId:'g',afterSequence:-1},list=pool();
  try{
   let start=now();const first=await call(view,request);const firstTitlesMs=now()-start;firstQueries=queries;
   start=now();list.setGeometry({columns:5,rowHeight:440,width:262,gutter:16});list.setWindow(first.items);list.focus(0);const firstPosterPoolMs=now()-start;
   assert(list.stats().nodes<=40);start=now();let moves=0;
   for(let j=0;j<1000;j++)if(list.moveGrid(j%2?'ArrowUp':'ArrowDown'))moves++;
   const navigation1000Ms=now()-start;assert(moves>0);
   start=now();view.open(first.items[0]);await call(view,request);const remainingFullIndexMs=now()-start;assert.equal(view.stats().records,size);
   samples.push({firstTitlesMs,firstPosterPoolMs,navigation1000Ms,remainingFullIndexMs,firstQueries,totalQueries:queries,firstRows:first.items.length,nodes:list.stats().nodes});
  }finally{view.reset();list.destroy();}
 }
 const result={entries:size,firstQueries:samples[0].firstQueries,totalQueries:samples[0].totalQueries,firstRows:samples[0].firstRows,nodes:samples[0].nodes};
 for(const key of ['firstTitlesMs','firstPosterPoolMs','navigation1000Ms','remainingFullIndexMs'])result[key]=summary(samples.map(s=>s[key]));
 return result;
}
// Series title-cover overhead: the same complete title index paged with and without catalog logos.
async function covers(size,withCovers){
 const titles=Math.ceil(size/20);let calls=0,sequences=0,pages=0;
 for(let run=0;run<3;run++){
  let getCalls=0,getSeq=0;
  const record=i=>({name:'Synthetic Show '+(i%titles)+' S01E'+(Math.floor(i/titles)+1),sequence:i,catalogId:'synthetic',groupId:'g',group:'Synthetic Series',type:'series',stableId:'synthetic-'+i,logo:withCovers?'https://streamx-test.invalid/cover/'+(i%titles)+'.png':''});
  const view=Series.create({source:{query(o,cb){const start=o.afterSequence+1,end=Math.min(size,start+250);setImmediate(()=>cb(null,{catalogId:'synthetic',items:Array.from({length:end-start},(_,j)=>record(start+j)),afterSequence:end-1,done:end===size}));},
   getEntries(o,cb){getCalls++;getSeq+=o.sequences.length;assert(o.sequences.length<=100);setImmediate(()=>cb(null,{items:o.sequences.map(record)}));}}});
  try{
   let page=await call(view,{catalogId:'synthetic',type:'series',groupId:'g',afterSequence:-1}),guard=0;
   while(page.provisional&&guard++<10000)page=await call(view,{catalogId:'synthetic',type:'series',groupId:'g',afterSequence:-1});
   getCalls=0;getSeq=0;let filled=0;
   for(;;){const next=page.done?null:await call(view,{catalogId:'synthetic',type:'series',groupId:'g',afterSequence:page.nextAnchor});
    if(!next)break;if(next.items.length)filled++;assert(next.items.length<=100);if(withCovers)assert(next.items.every(r=>r.logo));page=next;}
   await call(view,{catalogId:'synthetic',type:'series',groupId:'g',afterSequence:-1});filled++;
   calls=getCalls;sequences=getSeq;pages=filled;
  }finally{view.reset();}
 }
 return {titles,titlePageReads:pages,getEntriesCalls:calls,coverSequencesRead:sequences};
}
(async()=>{const results=[];for(const size of [2000,10000,50000,200000])results.push(await run(size));
 const coverReads=[];for(const size of [2000,10000,50000]){const none=await covers(size,false),withCovers=await covers(size,true);
  assert.equal(none.getEntriesCalls,0);assert(withCovers.getEntriesCalls===withCovers.titlePageReads,'exactly one bounded cover read per title page read '+JSON.stringify(withCovers));assert(withCovers.coverSequencesRead<=100*withCovers.titlePageReads);
  coverReads.push({entries:size,titles:none.titles,titlePageReads:withCovers.titlePageReads,withoutCovers:{getEntriesCalls:none.getEntriesCalls},withCovers:{getEntriesCalls:withCovers.getEntriesCalls,coverSequencesRead:withCovers.coverSequencesRead}});}
 console.log(JSON.stringify({repetitions:3,conditions:'Synthetic interleaved Series, asynchronous 250-record reads; first title callback, bounded poster DOM model and 1000 geometric moves measured separately from remaining full index. No IndexedDB, browser paint, images, native input or TV timing.',results,
  seriesCoverReads:{conditions:'Complete title index paged forward plus one return to the first page. Extra cost of covers is one bounded getEntries call (<=100 sequences) per non-empty title page read. Counts only; a zero-latency host model cannot measure native IndexedDB latency.',results:coverReads}},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
