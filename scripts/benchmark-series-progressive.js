#!/usr/bin/env node
'use strict';
// Paired synthetic Series title-read benchmark (issue #30). Host model only:
// asynchronous callback repository, no IndexedDB, layout, paint, network or TV.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const fs=require('node:fs');
const Module=require('node:module');
const path=require('node:path');
const baselineCommit=process.argv[2];
if(!baselineCommit)throw Error('BASELINE_COMMIT_REQUIRED');
const runs=Math.max(1,Number(process.argv[3])||5);
const sizes=(process.argv[4]||'2000,10000,50000,200000').split(',').map(Number);
function load(source,name){
 const file=path.resolve('js/'+name),m=new Module(file,module);
 m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));m._compile(source,file);return m.exports;
}
const baselineSource=cp.execFileSync('git',['show',baselineCommit+':js/series-browser.js'],{encoding:'utf8'});
const currentSource=fs.readFileSync('js/series-browser.js','utf8');
const versions={baseline:load(baselineSource,'series-browser-baseline.js'),current:load(currentSource,'series-browser-current.js')};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const now=()=>process.hrtime.bigint(),elapsed=start=>Number(now()-start)/1e6;

// grouped: 100 contiguous episodes per title. interleaved: titles round-robin,
// so every title's first occurrence is early but its episodes span the catalog.
function records(size,shape){
 const titles=Math.max(1,Math.floor(size/100)),result=new Array(size);
 for(let i=0;i<size;i++){
  const title=shape==='grouped'?Math.floor(i/100):i%titles,episode=shape==='grouped'?i%100+1:Math.floor(i/titles)+1;
  result[i]={name:'Synthetic Series '+title+' S01E'+String(episode).padStart(3,'0'),sequence:i,catalogId:'benchmark-generation',
   groupId:'synthetic-series',group:'Synthetic Series',type:'series',stableId:'synthetic-entry-'+i,url:'https://streamx-test.invalid/series/'+i};
 }
 return {items:result,titles:titles};
}
function sourceFor(items){
 let queries=0,entryReads=0;
 return {source:{
  query(request,callback){queries++;const first=request.afterSequence+1,last=Math.min(items.length,first+Math.min(request.limit||100,250));
   setImmediate(()=>callback(null,{catalogId:request.catalogId,items:items.slice(first,last),afterSequence:last-1,done:last===items.length}));},
  getEntries(request,callback){entryReads++;setImmediate(()=>callback(null,{items:request.sequences.map(s=>items[s])}));}
 },stats:()=>({queries,entryReads})};
}
const call=(view,request)=>new Promise((resolve,reject)=>view.query(request,(e,p)=>e?reject(e):resolve(p)));
async function measure(impl,data){
 const adapter=sourceFor(data.items),view=impl.create({source:adapter.source}),base={catalogId:'benchmark-generation',type:'series',groupId:'synthetic-series',search:'',afterSequence:-1};
 try{
  let start=now();const first=await call(view,base),firstMs=elapsed(start),firstQueries=adapter.stats().queries;
  const names=first.items.map(e=>e.name);let page=first;
  while(!page.done){page=await call(view,{...base,afterSequence:page.afterSequence});names.push(...page.items.map(e=>e.name));}
  const completeMs=elapsed(start);assert.equal(names.length,data.titles,'TITLE_COUNT');assert.equal(new Set(names).size,data.titles,'TITLE_DUPLICATE');
  view.open(first.items[0]);start=now();const seasons=await call(view,base),openMs=elapsed(start);assert(seasons.items[0].uiSeason);
  view.back();start=now();const back=await call(view,base),returnMs=elapsed(start);assert.equal(back.items[0].name,first.items[0].name);
  view.reset();
  // Fresh view: search for the last title (latest first occurrence).
  const fresh=sourceFor(data.items),searchView=impl.create({source:fresh.source}),term='synthetic series '+(data.titles-1);
  start=now();const hit=await call(searchView,{...base,groupId:null,search:term}),searchMs=elapsed(start);
  assert.equal(hit.items[0].name.toLowerCase(),term,'SEARCH_RESULT');searchView.reset();
  return {firstPageMs:firstMs,firstPageQueries:firstQueries,firstPageRows:first.items.length,firstPageProvisional:!!first.provisional,
   titleListCompleteMs:completeMs,openTitleMs:openMs,returnMs:returnMs,lateSearchFirstMs:searchMs,totalQueries:adapter.stats().queries,names:names.join('\n')};
 }finally{view.reset();}
}
function summary(values,key){const s=values.map(v=>v[key]).sort((a,b)=>a-b),mid=Math.floor(s.length/2),r=n=>+n.toFixed(3);
 return {median:r(s.length%2?s[mid]:(s[mid-1]+s[mid])/2),min:r(s[0]),max:r(s[s.length-1])};}
async function main(){
 const results=[];
 for(const shape of ['grouped','interleaved'])for(const size of sizes){
  const data=records(size,shape),samples={baseline:[],current:[]};
  for(let run=0;run<runs;run++){const order=run%2?['current','baseline']:['baseline','current'];for(const label of order)samples[label].push(await measure(versions[label],data));}
  assert.equal(samples.current[0].names,samples.baseline[0].names,'COMPLETED_TITLE_ORDER_DIFFERS');
  const out={shape,entries:size,titles:data.titles};
  for(const label of ['baseline','current']){const v=samples[label];out[label]={firstPageMs:summary(v,'firstPageMs'),titleListCompleteMs:summary(v,'titleListCompleteMs'),
   openTitleMs:summary(v,'openTitleMs'),returnMs:summary(v,'returnMs'),lateSearchFirstMs:summary(v,'lateSearchFirstMs'),
   firstPageQueries:v[0].firstPageQueries,firstPageRows:v[0].firstPageRows,firstPageProvisional:v[0].firstPageProvisional,totalQueries:v[0].totalQueries};}
  results.push(out);
 }
 console.log(JSON.stringify({baselineCommit,baselineSeriesSha256:sha(baselineSource),currentSeriesSha256:sha(currentSource),runtime:process.version,
  platform:process.platform+' '+process.arch,repetitions:runs,
  conditions:'Synthetic records, asynchronous setImmediate callback repository (250-record index reads), alternating paired order. Excludes M3U parsing, IndexedDB, layout/paint, logos, remote input, storage, network and playback. Medians [min,max]; not first-list or TV performance.',
  results},null,2));
}
main().catch(e=>{console.error('SERIES_PROGRESSIVE_BENCHMARK_FAILED '+(e&&e.message||e&&e.code||'UNKNOWN'));process.exitCode=1;});
