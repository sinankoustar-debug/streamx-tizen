#!/usr/bin/env node
'use strict';
const Repo=require('../js/catalog-repository'),Parser=require('../js/m3u-parser');
const {model}=require('../tests/helpers/idb-model'),{harness,until}=require('../tests/helpers/app-model');
const make=require('./generate-synthetic-playlist').makePlaylist;
const call=(o,name,...args)=>new Promise((resolve,reject)=>o[name](...args,(e,p)=>e?reject(e):resolve(p)));
const stamp=()=>process.hrtime.bigint(),elapsed=start=>Number(process.hrtime.bigint()-start)/1e6;
const size=Number(process.argv[2]),run=Number(process.argv[3]),label=process.env.STREAMX_BENCHMARK_LABEL||'unspecified';
if(!Number.isSafeInteger(size)||size<1||!Number.isSafeInteger(run)||run<1)throw Error('BENCHMARK_ARGUMENTS_INVALID');
async function main(){
 const db=model({bulk:true}),repo=Repo.create({indexedDB:db,keyRange:db.keyRange});
 const text=make(size),parseStart=stamp();let parsed=0;
 await new Promise((resolve,reject)=>Parser.parseAsync(text,{onBatch(batch,progress,ack){parsed+=batch.length;ack();},onComplete:resolve,onError:reject}));
 const parseMs=elapsed(parseStart);if(parsed!==size)throw Error('BENCHMARK_PARSE_COUNT_INVALID');
 const seedStart=stamp();await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/release-benchmark',text});const seedMs=elapsed(seedStart);repo.close();
 if(global.gc)global.gc();
 const before=Object.assign({},db.metrics.readObjectsByStore);let h,firstViewMs=null,preViewEntryObjects=null,auditStart=null,auditEnd=null,auditOutcome=null,foregroundPromise=null,foregroundMs=null;
 const sections=[];
 const appStart=stamp();
 h=harness({db,waitMs:120000,onFirstView(){firstViewMs=elapsed(appStart);preViewEntryObjects=db.metrics.readObjectsByStore.catalogEntries-before.catalogEntries;},
  onMethodStart(method){if(method==='auditStartup'&&auditStart===null)auditStart=stamp();},
  onCall(method,error,outcome){if(method==='auditStartup'){auditEnd=stamp();auditOutcome=outcome||{status:error?'error':'complete'};}},
  repoOptions:{onAuditSection(section){
   sections.push(section);
   if(!foregroundPromise&&h&&h.context.__testAPI.setView){
    const started=stamp();h.context.__testAPI.setView('movies');
    foregroundPromise=until(()=>h.items().some(row=>row.streamxRecord&&row.streamxRecord.type==='movies'),60000).then(()=>{foregroundMs=elapsed(started);});
   }
  }},
  fetch(){throw Error('UNEXPECTED_NETWORK');},beforeStart(context){context.StreamXCatalog.createBuilder=()=>{throw Error('FULL_MATERIALIZATION');};}});
 try{
  await h.settle();
  if(typeof h.repo.auditStartup==='function'){
   await until(()=>h.calls.methods.auditStartup>0,120000);
   await h.awaitStartupAudit();await until(()=>auditOutcome!==null,120000);
  }
  if(foregroundPromise)await foregroundPromise;
  await h.settle();
  const metrics=h.context.StreamXMetrics.session.snapshot(),startup=h.context.StreamXBoot.snapshot();
  if(h.requests.length!==0)throw Error('UNEXPECTED_PLAYLIST_REQUEST');
  if(h.state.catalog.count!==size||h.state.entries.length!==0)throw Error('STARTUP_CATALOG_ASSERTION_FAILED');
  const result={label:label,run:run,entries:size,elapsedMs:{
   seedImport:seedMs,parse:parseMs,firstListNode:firstViewMs,jsReady:startUpValue(startup),
   preUIEntryObjects:preViewEntryObjects,auditDuration:auditStart&&auditEnd?Number(auditEnd-auditStart)/1e6:null,
   auditValidationMs:metrics.totals['catalog.validation']?metrics.totals['catalog.validation'].ms:null,
   foregroundMoviesView:foregroundMs
  },audit:{status:auditOutcome&&auditOutcome.status,sections:sections.length,maxCombinedObjects:sections.reduce((m,s)=>Math.max(m,s.totalObjects),0),
   totalEntryObjects:sections.reduce((n,s)=>n+s.entriesRead,0),totalGroupObjects:sections.reduce((n,s)=>n+s.groupsRead,0)},
   automaticPlaylistRequests:h.requests.length,model:'synthetic IndexedDB/DOM host; not native storage, TV paint, TV RAM or TV input latency'};
  console.log(JSON.stringify(result));
 }finally{h.close();}
}
function startUpValue(snapshot){return snapshot&&snapshot.readyFromJsMs;}
main().catch(error=>{console.error('RELEASE_BENCHMARK_FAILED '+(error&&error.code||error&&error.message||'UNKNOWN'));process.exitCode=1;});
