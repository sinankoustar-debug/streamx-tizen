'use strict';
const {model}=require('../tests/helpers/idb-model');
const Repository=require('../js/catalog-repository');
const Metrics=require('../js/performance-metrics');
const {harness}=require('../tests/helpers/app-model');
const makePlaylist=require('./synthetic-playlist-fixture').makePlaylist;
const overlap=require('./catalog-overlap-harness');

const sizes=[2000,10000,50000],repetitions=3;
const call=(repo,method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(error,value)=>error?reject(Object.assign(new Error(error.code),{response:value})):resolve(value)));
const now=()=>Number(process.hrtime.bigint())/1e6;
const elapsed=start=>Number((now()-start).toFixed(3));

async function openProbe(factory,name){
 const db=await new Promise((resolve,reject)=>{
  const request=factory.open(name,1);
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('writer',{keyPath:'id'});
   request.result.createObjectStore('reader',{keyPath:'id'});
  };
  request.onerror=()=>reject(new Error('PROBE_OPEN_FAILED'));
  request.onsuccess=()=>resolve(request.result);
 });
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['reader'],'readwrite');
  tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(new Error('PROBE_SEED_FAILED'));
  tx.objectStore('reader').put({id:'seed',value:'synthetic'});
 });
 return db;
}
async function trial(size,repeat){
 const factory=model({bulk:true}),metrics=Metrics.create(),name='benchmark-'+size+'-'+repeat,store=new Map();
 const options={indexedDB:factory,keyRange:factory.keyRange,atomicRecheck:true,confirmRetirement:true,metrics,
  mirror:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)}};
 let repo=Repository.create(options),ui;
 const fixture=makePlaylist(size),syncTimes=[];
 const urls=['https://streamx-test.invalid/a','https://streamx-test.invalid/b','https://streamx-test.invalid/c'];
 try{
  for(let i=0;i<2;i+=1){const start=now();await call(repo,'sync',{sourceUrl:urls[i],text:fixture});syncTimes.push(elapsed(start));}
  let approval,confirmationStart=now(),confirmationMs=null;
  try{await call(repo,'sync',{sourceUrl:urls[2],text:fixture});}
  catch(error){if(error.message!=='REPO_RETIRE_CONFIRM'||!error.response||!error.response.approval)throw error;approval=error.response.approval;confirmationMs=elapsed(confirmationStart);}
  metrics.clear();
  let readDuringSync=null,readIssuedWhileWriterOpen=false,readResultWhileWriterOpen=false,readTriggered=false,readPromise=Promise.resolve();
  factory.onRequest=(request,tx)=>{
   if(readTriggered||request.store!=='catalogEntries'||request.method!=='add')return null;
   readTriggered=true;readIssuedWhileWriterOpen=!tx.finished;
   let terminal=false;const complete=tx.oncomplete;
   tx.oncomplete=function(event){terminal=true;if(complete)complete.call(tx,event);};
   const readStart=now();
   readPromise=call(repo,'query',{type:'live',limit:50}).then(page=>{
    readDuringSync=elapsed(readStart);readResultWhileWriterOpen=!terminal&& !tx.finished;
    if(!page.items.length)throw new Error('MODEL_READ_DURING_SYNC_EMPTY');
   });
   return null;
  };
  const start=now();
  await call(repo,'sync',{sourceUrl:urls[2],text:fixture,approval});
  await readPromise;
  factory.onRequest=null;
  const syncMs=elapsed(start),diagnostics=repo.getStorageDiagnostics(),removal=diagnostics.lastRemoval;
  syncTimes.push(confirmationMs,syncMs);
  const phaseTotals=metrics.snapshot().totals;
  const phaseSummary={};
  ['sync.append','sync.candidate','sync.recheck','db.native.readwrite.complete','db.native.readwrite.abort','catalog.validation'].forEach(name=>{
   const value=phaseTotals[name];
   phaseSummary[name]=value?{runs:value.runs,totalMs:value.ms,lastMs:value.lastMs,errors:value.errors,aborted:value.aborted}:null;
  });
  repo.close();repo=Repository.create(options);
  let readStart=now();const active=await call(repo,'getActive');const activeValidationMs=elapsed(readStart);
  readStart=now();const groups=await call(repo,'getGroups',{type:'live'});const groupsMs=elapsed(readStart);
  readStart=now();const page=await call(repo,'query',{type:'live',groupId:groups.items[0].id,limit:50});const firstPageMs=elapsed(readStart);
  if(active.catalog.count!==size||page.items.length<1||page.items.length>50)throw new Error('MODEL_BENCHMARK_RESULT_INVALID '+active.catalog.count+'/'+page.items.length);
  const probeDb=await openProbe(factory,name+'-probe');
  const probe=await overlap.run(probeDb,size);probeDb.close();
  let firstUsableViewMs=null,inputLatencyMs=null;
  const viewStart=now();
  ui=harness({db:factory,store:store,waitMs:120000,fetch(){throw new Error('OFFLINE_BENCHMARK_NETWORK_FORBIDDEN');},
   onFirstView(){if(firstUsableViewMs===null)firstUsableViewMs=elapsed(viewStart);}});
  await ui.settleForeground();
  const startupMs=elapsed(viewStart);
  const startupCounts=ui.context.StreamXMetrics.session.snapshot().totals['catalog.start.counts'];
  const startupIndexCountMs=startupCounts?startupCounts.lastMs:null;
  if(firstUsableViewMs===null||ui.items().length<1)throw new Error('MODEL_FIRST_VIEW_NOT_REACHED');
  ui.items()[0].focus();
  const focused=ui.document.activeElement,inputStart=now();
  ui.key(40);ui.up(40);
  if(ui.document.activeElement!==focused)inputLatencyMs=elapsed(inputStart);
  return {adapter:'model',size:size,repeat:repeat,fixtureBytes:Buffer.byteLength(fixture),syncMs:syncMs,syncCallsMs:syncTimes,
   phaseSummary:phaseSummary,   activeValidationMs:activeValidationMs,groupsReadMs:groupsMs,firstPageReadMs:firstPageMs,firstPageRecords:page.items.length,
   startupMs:startupMs,startupIndexCountMs:startupIndexCountMs,confirmationMs:confirmationMs,firstUsableViewMs:firstUsableViewMs,inputLatencyMs:inputLatencyMs,readDuringSyncLatencyMs:readDuringSync,
   sameStoreRead:{issuedWhileWriterOpen:readIssuedWhileWriterOpen,resultWhileAnyWriterOpen:readResultWhileWriterOpen,
    issuingWriterStillOpenAtResult:readResultWhileWriterOpen},
   cleanup:removal?{ms:removal.ms,rows:removal.rows,batches:removal.batches}:null,
   overlap:{readIssuedWhileWriterOpen:probe.readIssuedWhileWriterOpen,readResultWhileWriterOpen:probe.readResultWhileWriterOpen,
    writerRequestsCompleted:probe.writerRequestsCompleted,readerValue:probe.readerValue,events:probe.events},
   inputDuringSyncLatencyMs:null,
   limitation:'Model serializes transactions; UI/input values are host-model proxies, not paint/physical remote latency.'};
 }finally{if(ui)ui.close();repo.close();}
}
async function main(){
 const requested=process.argv.indexOf('--size'),selected=requested>=0?[Number(process.argv[requested+1])]:sizes;
 if(selected.some(size=>sizes.indexOf(size)<0))throw new Error('MODEL_BENCHMARK_SIZE_INVALID');
 const raw=[];
 for(const size of selected)for(let repeat=1;repeat<=repetitions;repeat+=1)raw.push(await trial(size,repeat));
 console.log(JSON.stringify({adapter:'model',runtime:process.version,sizes:selected,repetitions:repetitions,raw:raw}));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
