'use strict';
const fixture=require('./analyze-xtream-fetch-budget.js');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');
const Api=require('../js/xtream-fetch-api-transport.js');
const Prototype=require('../tests/helpers/xtream-sequential-scope-prototype.js');
const base='https://synthetic.invalid',secret={host:base,user:'fictional',pass:'fictional'};
const actions={live:['get_live_categories','get_live_streams'],movies:['get_vod_categories','get_vod_streams'],series:['get_series_categories','get_series']};
const types=['live','movies','series'];

async function run(total,mode){
 if(global.gc)global.gc();
 const old={};
 types.forEach(type=>{const pair=actions[type];old[type]={
  categories:fixture.payloadFor(pair[0],total,'Previous','representative'),
  titles:fixture.payloadFor(pair[1],total,'Previous','representative')};});
 const metrics={requests:0,bodyCopies:0,bodyCodeUnits:0,maxConcurrentBodyTexts:0,heapSamples:[],endpoints:[]};
 let bodies=0;
 function sample(label){metrics.heapSamples.push({label,heapUsedBytes:process.memoryUsage().heapUsed});}
 sample('old scopes retained');
 const lifecycle=Lifecycle.create({baseUrl:base,URL,maxRequests:6,timeoutMs:60000,setTimeout,clearTimeout,
  fetch(url){
   const action=new URL(url).searchParams.get('action');
   metrics.requests++;
   return Promise.resolve({status:200,headers:{get(){return null;}},text(){
    const text=JSON.stringify(fixture.payloadFor(action,total,'Current','representative'));
    metrics.bodyCopies++;metrics.bodyCodeUnits+=text.length;bodies++;
    metrics.maxConcurrentBodyTexts=Math.max(metrics.maxConcurrentBodyTexts,bodies);
    metrics.endpoints.push({action,codeUnits:text.length,utf8Bytes:Buffer.byteLength(text,'utf8')});
    sample(action+' body created');
    return new Promise(resolve=>setImmediate(()=>{bodies--;resolve(text);}));
   }});
  }});
 const transport=Api.create({baseUrl:base,URL,lifecycle});
 const model=Prototype.create({transport,secret,initial:old});
 const parallelScopes=Object.assign({},old);
 let parallelGeneration=0;
 function parallel(type){
  return new Promise(resolve=>{
   const pair=actions[type],data={},errors=[];
   let remaining=2;
   pair.forEach(action=>transport.request(action,{},secret,(error,value)=>{
    if(error)errors.push(error.code);else data[action]=value;
    if(--remaining)return;
    if(errors.length){resolve({status:'error',code:errors.indexOf('XTREAM_FETCH_TOO_LARGE')>=0?'XTREAM_FETCH_TOO_LARGE':'FETCH_ERROR'});return;}
    if(!Prototype.validScope(type,data[pair[0]],data[pair[1]])){resolve({status:'error',code:'INVALID'});return;}
    parallelScopes[type]={categories:data[pair[0]],titles:data[pair[1]]};
    resolve({status:'complete',generation:++parallelGeneration});
   }));
  });
 }
 const start=process.hrtime.bigint(),scopes=[];
 for(const type of types){
  const before=process.hrtime.bigint();
  const result=mode==='sequential'?await new Promise(resolve=>model.refresh(type,resolve)):await parallel(type);
  scopes.push({type,status:result.status,code:result.code||null,elapsedMs:Number(process.hrtime.bigint()-before)/1e6});
  sample(type+' settled');
 }
 const elapsedMs=Number(process.hrtime.bigint()-start)/1e6;
 const snapshot=mode==='sequential'?model.snapshot():{generation:parallelGeneration};
 return {totalTitles:total,mode,elapsedMs,scopes,generation:snapshot.generation,
  oldGenerationRetainedForFailures:scopes.filter(s=>s.status==='error').every(s=>
   mode==='sequential'?model.search('Previous '+s.type).items.length===old[s.type].titles.length:
    parallelScopes[s.type]===old[s.type]),
  ...metrics};
}

(async()=>{
 const results=[];
 for(const total of [2000,10000,50000,76080]){
  for(const mode of ['parallel','sequential'])results.push(await run(total,mode));
 }
 console.log(JSON.stringify({kind:'synthetic-node-sequential-scope-comparison',
  evidence:'Host Node model only; synthetic response construction is included in timings; sampled heap is not peak and is not TV evidence.',
  fixture:'Identical 8.5b.1 representative payloadFor, 50 groups per scope, no Content-Length, default 2 Mi code-unit limit.',
  methodology:'Each mode starts from the same complete synthetic old scopes and refreshes Live, Movies, Series in order. Parallel fetches two endpoints per scope; sequential fetches titles only after categories terminal success. Body copies count text() calls; max concurrent counts unresolved synthetic text promises, not all engine copies.',
  results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
