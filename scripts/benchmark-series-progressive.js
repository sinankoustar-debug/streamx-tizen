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
const coldOpen=process.argv[2]==='--cold-open';
const baselineCommit=coldOpen?process.argv[3]:process.argv[2];
if(!baselineCommit)throw Error('BASELINE_COMMIT_REQUIRED');
const runs=Math.max(1,Number(process.argv[coldOpen?4:3])||5);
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
// Hypothetical group-only hierarchy, NOT an implementation eligible for release:
// it deliberately cannot predict a later global error or limit.
function coldRecords(size,groupSize){
 const groups=size/groupSize,rows=[],byGroup=Array.from({length:groups},()=>[]);
 assert.equal(groups,Math.floor(groups));
 for(let i=0;i<size;i++){
  const g=i%groups,n=Math.floor(i/groups),title=n%50,round=Math.floor(n/50);
  const group='Synthetic '+g,groupId='g1:6:series'+group.length+':'+group;
  const season=round%3+1,number=String(Math.floor(round/6)+1).padStart(2,'0');
  const titleName=title===0&&round%2?'FICTION  0':'Fiction '+title;
  const name=title===49&&round%2?'Standalone '+n:
   titleName+(round%3===2?' '+season+'x'+number:' S0'+season+'E'+number);
  const row={catalogId:'benchmark-generation',type:'series',groupId,group,sequence:i,
   name,
   stableId:'synthetic-'+i,logo:n===50?'synthetic-cover':'',url:'https://streamx-test.invalid/'+i};
  rows.push(row);byGroup[g].push(row);
 }
 return {rows,group:byGroup[0],groupId:byGroup[0][0].groupId};
}
function coldSource(data,onlyGroup){
 let queries=0,entryReads=0,records=0;
 const rows=onlyGroup?data.group:data.rows;
 return {source:{
  query(request,cb){
   assert.equal(request.limit,250);assert.equal(request.scanLimit,1000);queries++;
   let lo=0,hi=rows.length;
   while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].sequence<=request.afterSequence)lo=mid+1;else hi=mid;}
   const slice=rows.slice(lo,lo+250);records+=slice.length;
   setImmediate(()=>cb(null,{catalogId:request.catalogId,items:slice,afterSequence:slice.length?slice[slice.length-1].sequence:request.afterSequence,done:lo+slice.length===rows.length}));
  },
  getEntries(request,cb){assert(request.sequences.length<=100);entryReads++;
   setImmediate(()=>cb(null,{items:request.sequences.map(sequence=>data.rows[sequence])}));}
 },stats:()=>({queries,entryReads,records})};
}
async function coldPages(view,base){
 let anchor=-1,all=[],p;
 do{p=await call(view,{...base,afterSequence:anchor});assert(!p.provisional,'HIERARCHY_MUST_BE_COMPLETE');all.push(...p.items);anchor=p.afterSequence;}while(!p.done);
 return all;
}
async function coldHierarchy(view,base,title){
 view.open(title);
 const seasons=await coldPages(view,base),out=[];
 for(const season of seasons){
  view.open(season);
  const episodes=await coldPages(view,base);
  out.push({season:season.seasonNumber,reference:season.uiReference,episodes:episodes.map(e=>({sequence:e.sequence,name:e.name,stableId:e.stableId}))});
  view.back();
 }
 view.back();return out;
}
async function coldMeasure(impl,data,useGroup){
 const global=coldSource(data,false),view=impl.create({source:global.source});
 const base={catalogId:'benchmark-generation',type:'series',groupId:data.groupId,search:'',afterSequence:-1};
 let extra=null,groupView=null;
 try{
  const first=await call(view,base);
  assert(first.provisional&&view.stats().building&&first.items.length,'OPEN_MUST_PRECEDE_GLOBAL_COMPLETION');
  const title=first.items[0],start=now();
  const globalResult=coldHierarchy(view,base,title);
  let hierarchy,firstStats,firstMs,groupRecords=0,groupReferences=0,early=false;
  if(useGroup&&data.group.length<=1000){
   extra=coldSource(data,true);groupView=impl.create({source:extra.source});
   groupView.restorePath(null,'');
   hierarchy=await coldHierarchy(groupView,base,title);
   firstMs=elapsed(start);firstStats={global:global.stats(),group:extra.stats()};early=view.stats().building;
   groupRecords=groupView.stats().records;
   // Peak retained index sequences: episodes, title firsts, and one cover.
   const direct=data.group.filter(row=>!impl.episode(row)).length;
   groupReferences=groupRecords-direct+groupView.stats().series+1;
   const oracle=await globalResult;assert.deepEqual(hierarchy,oracle,'GROUP_HIERARCHY_DIFFERS');
   const globalTitle=(await coldPages(view,base))[0],groupTitle=(await coldPages(groupView,base))[0];
   assert.deepEqual(groupTitle,globalTitle,'GROUP_TITLE_DIFFERS');
  }else{
   hierarchy=await globalResult;firstMs=elapsed(start);firstStats={global:global.stats(),group:null};
  }
  const total={global:global.stats(),group:extra&&extra.stats()};
  const warmStart=now(),warm=await coldHierarchy(view,base,title),warmMs=elapsed(warmStart);
  assert.deepEqual(warm,hierarchy,'WARM_HIERARCHY_DIFFERS');
  return {firstMs,warmMs,firstStats,total,early,groupRecords,groupReferences,hierarchyHash:sha(JSON.stringify(hierarchy)),seasonCount:hierarchy.length,
   episodeCount:hierarchy.reduce((n,s)=>n+s.episodes.length,0),firstTitle:{name:title.name,reference:title.uiReference,cover:title.logo}};
 }finally{view.reset();if(groupView)groupView.reset();}
}
async function coldMain(){
 const results=[];
 for(const [size,groupSize] of [[2000,250],[2000,1000],[2000,2000],[76000,250],[76000,1000],[76000,76000]]){
  const data=coldRecords(size,groupSize),samples={baseline:[],candidate:[]};
  for(let run=0;run<runs;run++)for(const label of run%2?['candidate','baseline']:['baseline','candidate']){
   samples[label].push(await coldMeasure(label==='baseline'?versions.baseline:versions.current,data,label==='candidate'));
  }
  const out={entries:size,groupSize};
  for(const label of ['baseline','candidate']){
   const v=samples[label];
   out[label]={coldMs:summary(v,'firstMs'),warmMs:summary(v,'warmMs'),readsAtHierarchy:v[0].firstStats,
    totalReads:v[0].total,groupCompletedBeforeGlobal:v[0].early,extraGroupRecords:v[0].groupRecords,
    retainedSequenceReferences:v[0].groupReferences,hierarchyHash:v[0].hierarchyHash,
    seasons:v[0].seasonCount,episodes:v[0].episodeCount,firstTitle:v[0].firstTitle};
  }
  assert.deepEqual(out.baseline.firstTitle,out.candidate.firstTitle,'TITLE_DIFFERS');
  for(const sample of samples.baseline.concat(samples.candidate))assert.equal(sample.hierarchyHash,out.baseline.hierarchyHash,'PAIRED_HIERARCHY_DIFFERS');
  results.push(out);
 }
 console.log(JSON.stringify({baselineCommit,baselineSeriesSha256:sha(baselineSource),currentSeriesSha256:sha(currentSource),
  runtime:process.version,repetitions:runs,conditions:'Synthetic asynchronous host model, no native IndexedDB or shared read-gate contention. Group-only result is unsafe on later global error/limit; not a product candidate. Opening starts before global completion. Group over 1000 falls back. retainedSequenceReferences is the peak retained index sequence count for this fixture, not temporary arrays or total memory. Total reads include oracle title comparisons. Not TV performance.',results},null,2));
}
(coldOpen?coldMain():main()).catch(e=>{console.error('SERIES_PROGRESSIVE_BENCHMARK_FAILED '+(e&&e.stack||e&&e.code||'UNKNOWN'));process.exitCode=1;});
