'use strict';
const fixture=require('./analyze-xtream-fetch-budget.js');
const Provider=require('../tests/helpers/xtream-category-synthetic-provider.js');
const Probe=require('../tests/helpers/xtream-category-capability-prototype.js');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');
const types=['live','movies','series'],total=76080;
const actions={live:['get_live_categories','get_live_streams'],movies:['get_vod_categories','get_vod_streams'],series:['get_series_categories','get_series']};
const data={};
types.forEach(type=>{const [categories,titles]=actions[type];data[type]={
 categories:fixture.payloadFor(categories,total,'Current','representative'),
 titles:fixture.payloadFor(titles,total,'Current','representative')};});

async function filtered(){
 const provider=Provider.create({data,setTimeout,clearTimeout}),probe=Probe.create({lifecycle:provider.lifecycle,reference:data,generation:7});
 const start=process.hrtime.bigint(),scopes={};
 for(const type of types)scopes[type]=await new Promise(resolve=>probe.probe(type,resolve));
 return {elapsedMs:Number(process.hrtime.bigint()-start)/1e6,scopes,requests:provider.calls.length,
  metrics:provider.metrics,snapshot:probe.snapshot()};
}
async function unfiltered(){
 const metrics={requests:0,totalCodeUnits:0,totalUtf8Bytes:0,perScope:{}};
 const lifecycle=Lifecycle.create({baseUrl:'https://synthetic.invalid',URL,maxRequests:1,timeoutMs:10000,setTimeout,clearTimeout,
  fetch(url){
   const parsed=new URL(url),scope=parsed.searchParams.get('scope'),kind=parsed.searchParams.get('kind');
   const text=JSON.stringify({revision:'synthetic-revision-1',items:data[scope][kind]});
   const stats=metrics.perScope[scope]||(metrics.perScope[scope]={requests:0,totalCodeUnits:0,totalUtf8Bytes:0,maxCodeUnits:0});
   metrics.requests++;metrics.totalCodeUnits+=text.length;metrics.totalUtf8Bytes+=Buffer.byteLength(text,'utf8');
   stats.requests++;stats.totalCodeUnits+=text.length;stats.totalUtf8Bytes+=Buffer.byteLength(text,'utf8');
   stats.maxCodeUnits=Math.max(stats.maxCodeUnits,text.length);
   return Promise.resolve({status:200,headers:{get(){return null;}},text(){return Promise.resolve(text);}});
  }});
 const start=process.hrtime.bigint(),scopes={};
 for(const type of types){
  scopes[type]=[];
  for(const kind of ['categories','titles']){
   const error=await new Promise(resolve=>lifecycle.request('https://synthetic.invalid/probe?scope='+type+'&kind='+kind,e=>resolve(e)));
   scopes[type].push({kind,status:error?error.code:'accepted'});
  }
 }
 return {elapsedMs:Number(process.hrtime.bigint()-start)/1e6,scopes,metrics};
}
(async()=>console.log(JSON.stringify({kind:'synthetic-category-capability-comparison',
 evidence:'Node host model only, same prebuilt synthetic records, no network/TV and no peak-memory evidence.',
 fixture:'76080 titles evenly across three scopes, 50 categories each, 8.5b.1 representative metadata. Synthetic revision envelope, no Content-Length, default lifecycle limit.',
 caveat:'Reference is a trusted host fixture oracle, not a provider capability proof. Matching it never marks global complete or publishes a generation.',
 unfiltered:await unfiltered(),filtered:await filtered()},null,2)))()
 .catch(error=>{console.error(error);process.exitCode=1;});
