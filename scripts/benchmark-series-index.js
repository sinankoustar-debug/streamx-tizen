#!/usr/bin/env node
'use strict';
// Paired synthetic benchmark for the derived M3U series index; not a TV benchmark.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const fs=require('node:fs');
const Module=require('node:module');
const path=require('node:path');
const Series=require('../js/series-browser');
const baselineCommit=process.argv[2];
if(!baselineCommit)throw Error('BASELINE_COMMIT_REQUIRED');
const baselineSource=cp.execFileSync('git',['show',baselineCommit+':js/series-browser.js'],{encoding:'utf8'});
const baselinePath=path.resolve('js/series-browser-baseline.js');
const baselineModule=new Module(baselinePath,module);
baselineModule.filename=baselinePath;
baselineModule.paths=Module._nodeModulePaths(path.dirname(baselinePath));
baselineModule._compile(baselineSource,baselinePath);
const BaselineSeries=baselineModule.exports;
const currentSource=fs.readFileSync('js/series-browser.js','utf8');
const currentHash=crypto.createHash('sha256').update(currentSource).digest('hex');
const baselineHash=crypto.createHash('sha256').update(baselineSource).digest('hex');
const now=()=>process.hrtime.bigint();
const elapsed=start=>Number(now()-start)/1e6;

function records(size){
 const result=new Array(size);
 for(let i=0;i<size;i++){
  const title=Math.floor(i/100),episode=i%100+1;
  result[i]={name:'Synthetic Series '+title+' S01E'+String(episode).padStart(2,'0'),sequence:i,
   catalogId:'benchmark-generation',groupId:'synthetic-series',group:'Synthetic Series',
   type:'series',stableId:'synthetic-entry-'+i,url:'https://streamx-test.invalid/series/'+i};
 }
 return result;
}
function sourceFor(items){
 let queries=0,entryReads=0;
 return {source:{
  query(request,callback){
   queries++;const first=request.afterSequence+1,last=Math.min(items.length,first+Math.min(request.limit||100,250));
   callback(null,{catalogId:request.catalogId,items:items.slice(first,last),afterSequence:last-1,done:last===items.length});
  },
  getEntries(request,callback){entryReads++;callback(null,{items:request.sequences.map(sequence=>items[sequence])});}
 },stats:()=>({queries:queries,entryReads:entryReads})};
}
function query(view,request){
 return new Promise((resolve,reject)=>view.query(request,(error,result)=>error?reject(error):resolve(result)));
}
async function measure(implementation,items,label){
 const adapter=sourceFor(items),view=implementation.create({source:adapter.source}),request={
  catalogId:'benchmark-generation',type:'series',groupId:null,search:'Synthetic Series 17',afterSequence:-1
 };
 try{
  let start=now(),seriesPage=await query(view,request);const seriesFirstPageMs=elapsed(start);
  // Issue #30 publishes provisional title pages; this metric keeps measuring the complete index.
  while(view.stats().building)await new Promise(resolve=>setImmediate(resolve));
  const seriesMs=elapsed(start);
  assert(view.stats().records===items.length,'SERIES_INDEX_RECORD_COUNT');
  assert(seriesPage.items.length>0&&seriesPage.items[0].uiSeries,'SERIES_TITLE_RESULTS_MISSING');
  view.open(seriesPage.items[0]);start=now();
  const seasonPage=await query(view,request),seasonMs=elapsed(start);
  assert(seasonPage.items.length>0&&seasonPage.items[0].uiSeason,'SERIES_SEASON_MISSING');
  view.open(seasonPage.items[0]);start=now();
  const episodePage=await query(view,request),episodeMs=elapsed(start);
  assert.equal(episodePage.items.length,label==='1.3.2'?100:50,label+'_FIRST_EPISODE_PAGE_SIZE');
  let page=episodePage,episodes=[];
  while(true){
   assert(page.items.every(item=>item.uiEpisode),label+'_EPISODE_TYPE');
   episodes.push(...page.items);
   assert(episodes.length<=100,label+'_EPISODES_EXCEEDED');
   if(page.done)break;
   assert(page.items.length>0&&page.afterSequence>request.afterSequence,label+'_EPISODE_PAGE_STALLED');
   request.afterSequence=page.afterSequence;
   page=await query(view,request);
  }
  assert.deepEqual(episodes.map(item=>item.sequence),Array.from({length:100},(_,i)=>1700+i),label+'_EPISODES_MISSING_OR_OUT_OF_ORDER');
  return {seriesIndexAndFirstSearchMs:seriesMs,seriesFirstPageMs:seriesFirstPageMs,firstSeasonMs:seasonMs,firstEpisodePageMs:episodeMs,seriesIndexLogicalBytes:view.stats().logicalBytes,
   recordsIndexed:view.stats().records,seriesRows:seriesPage.items.length,
   episodeRows:episodePage.items.length,episodeTotalRows:episodes.length,repositoryQueries:adapter.stats().queries,entryReads:adapter.stats().entryReads};
 }finally{view.reset();}
}
function summary(values,key){
 const sorted=values.map(value=>value[key]).sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
 return {medianMs:+(sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2).toFixed(3),
  minMs:+sorted[0].toFixed(3),maxMs:+sorted[sorted.length-1].toFixed(3)};
}
async function main(){
 const results=[];
 for(const size of [2000,10000,50000,75000,100000,200000]){
  const items=records(size),runs=[];
  for(let run=1;run<=3;run++){
   const first=run%2?BaselineSeries:Series,second=run%2?Series:BaselineSeries;
   const firstName=run%2?'1.3.2':'1.3.3',secondName=run%2?'1.3.3':'1.3.2';
   runs.push({run,label:firstName,...await measure(first,items,firstName)});
   runs.push({run,label:secondName,...await measure(second,items,secondName)});
  }
  const versions={};
  for(const label of ['1.3.2','1.3.3']){
   const values=runs.filter(result=>result.label===label);
   versions[label]={runs:values.length,
    seriesIndexAndFirstSearch:summary(values,'seriesIndexAndFirstSearchMs'),seriesFirstPage:summary(values,'seriesFirstPageMs'),
    firstSeason:summary(values,'firstSeasonMs'),firstEpisodePage:summary(values,'firstEpisodePageMs')};
  }
  results.push({entries:size,runs:runs,summary:versions});
 }
 console.log(JSON.stringify({baselineCommit:baselineCommit,baselineSeriesSha256:baselineHash,currentSeriesSha256:currentHash,
  runtime:process.version,platform:process.platform+' '+process.arch,repetitionsPerVersionAndSize:3,
  conditions:'Synthetic records and callback source only; excludes M3U parsing, IndexedDB, browser layout/paint, native TV input, storage, network and playback. Alternating paired order; report medians and ranges, never interpret as TV performance. Series index pages are 100 records in baseline and 250 in current.',
  results:results},null,2));
}
main().catch(error=>{console.error('SERIES_BENCHMARK_FAILED '+(error&&error.message||error&&error.code||'UNKNOWN'));process.exitCode=1;});
