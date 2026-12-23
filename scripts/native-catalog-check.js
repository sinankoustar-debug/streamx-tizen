'use strict';
// Synthetic native IndexedDB test. No production origin or provider requests.
const http=require('node:http'), fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'),os=require('node:os');
const benchmarkSizeAt=process.argv.indexOf('--benchmark-size'),benchmarkRepeatAt=process.argv.indexOf('--benchmark-repetitions');
const benchmarkSizes=benchmarkSizeAt>=0?[Number(process.argv[benchmarkSizeAt+1])]:[2000,10000,50000];
const benchmarkRepetitions=benchmarkRepeatAt>=0?Number(process.argv[benchmarkRepeatAt+1]):3;
async function exercise(overlapSmoke,benchmarkSizes,benchmarkRepetitions){
 const out=document.querySelector('pre');
 function check(value,label){if(!value)throw Error(label);out.textContent+='PASS '+label+'\n';}
 let name='synthetic-'+crypto.randomUUID();
 let repoDbName=name;
 let benchmarkObserver=null;
 function instrument(db){
  if(db.__streamXBenchInstrumented)return;
  db.__streamXBenchInstrumented=true;
  const transaction=db.transaction;
  db.transaction=function(){
   const tx=transaction.apply(db,arguments);
   const mode=arguments[1],scope=Array.prototype.slice.call(tx.objectStoreNames||[]);
   const observer=benchmarkObserver;
   if(observer&&mode==='readwrite'&&scope.indexOf('catalogEntries')>=0){
    const writerId=++observer.writerSequence;
    observer.activeWriterIds[writerId]=true;
    observer.activeWriters=Object.keys(observer.activeWriterIds).length;
    let terminal=false;
    tx.__streamXBenchWriterId=writerId;
    function finish(){if(terminal)return;terminal=true;delete observer.activeWriterIds[writerId];observer.activeWriters=Object.keys(observer.activeWriterIds).length;}
    tx.addEventListener('complete',finish);
    tx.addEventListener('abort',finish);
    const objectStore=tx.objectStore;
    tx.objectStore=function(storeName){
     const store=objectStore.call(tx,storeName);
     if(storeName==='catalogEntries'&&!store.__streamXBenchAddWrapped){
      store.__streamXBenchAddWrapped=true;
      const add=store.add;
      store.add=function(){
       const request=add.apply(store,arguments);
       if(benchmarkObserver&&!benchmarkObserver.triggered)benchmarkObserver.onFirstWrite(tx.__streamXBenchWriterId);
       return request;
      };
     }
     return store;
    };
   }
   return tx;
  };
 }
 const isolated={open:(db,v)=>{
  const request=indexedDB.open(overlapSmoke==='benchmark'?repoDbName:db,v);
  request.addEventListener('success',()=>instrument(request.result));
  return request;
 }};
 const metrics=StreamXMetrics.create();
 const open=()=>StreamXRepository.create({indexedDB:isolated,atomicRecheck:true,confirmRetirement:true,metrics});
 let repo=open();
 const call=(method,...args)=>new Promise((resolve,reject)=>{
  const fn=repo&&repo[method];
  if(typeof fn!=='function'){reject(Error('BENCH_METHOD_MISSING_'+method));return;}
  fn.apply(repo,args.concat((e,r)=>e?reject(Object.assign(new Error(e.code),{response:r})):resolve(r)));
 });
 function input(n,count){
  if(!count){
   const lines=['#EXTM3U'];
   for(let i=0;i<50000;i++)lines.push('#EXTINF:-1 tvg-id="s'+i+'" group-title="Live DE '+Math.floor(i/500)+'",Kanal '+i,'https://media.invalid/'+n+'/'+i+'.m3u8');
   return {sourceUrl:'https://synthetic.invalid/'+n,text:lines.join('\n')+'\n'};
  }
  return {sourceUrl:'https://streamx-test.invalid/native-'+n,text:StreamXSyntheticPlaylist.makePlaylist(count)};
 }
 let probeDb,probeName=name+'-overlap';
 try{
  if(overlapSmoke==='benchmark'){
   const results=[];
   for(const size of benchmarkSizes)for(let repeat=1;repeat<=benchmarkRepetitions;repeat+=1){
    if([2000,10000,50000].indexOf(size)<0||benchmarkRepetitions<1||benchmarkRepetitions>3)throw Error('BENCHMARK_OPTIONS_INVALID');
    name='benchmark-'+size+'-'+repeat+'-'+crypto.randomUUID();
    repoDbName=name;
    probeName=name+'-overlap';
    repo=open();
    const fixture=input('shared',size).text,urls=['https://streamx-test.invalid/a','https://streamx-test.invalid/b','https://streamx-test.invalid/c'];
    const syncCallsMs=[];
    for(let i=0;i<2;i+=1){let start=performance.now();await call('sync',{sourceUrl:urls[i],text:fixture});syncCallsMs.push(Number((performance.now()-start).toFixed(3)));}
    let approval,confirmationStart=performance.now(),confirmationMs=null;
    try{await call('sync',{sourceUrl:urls[2],text:fixture});}
    catch(error){if(error.message!=='REPO_RETIRE_CONFIRM'||!error.response||!error.response.approval)throw error;approval=error.response.approval;confirmationMs=Number((performance.now()-confirmationStart).toFixed(3));}
    metrics.clear();
    const sameStoreRead={writerIdAtIssue:null,writerStillOpenAtResult:null,activeWriterCountAtIssue:null,activeWriterCountAtResult:null,latencyMs:null,scope:['catalogEntries']};
    let readDuringSyncPromise=Promise.resolve();
    benchmarkObserver={activeWriters:0,activeWriterIds:{},writerSequence:0,triggered:false,onFirstWrite(writerId){
     if(this.triggered)return;
     this.triggered=true;sameStoreRead.writerIdAtIssue=writerId;sameStoreRead.activeWriterCountAtIssue=this.activeWriters;
     const observer=this;
     const readStart=performance.now();
     readDuringSyncPromise=call('query',{type:'live',limit:50}).then(page=>{
      sameStoreRead.latencyMs=Number((performance.now()-readStart).toFixed(3));
      sameStoreRead.activeWriterCountAtResult=observer.activeWriters;
      sameStoreRead.writerStillOpenAtResult=!!observer.activeWriterIds[writerId];
      if(!page.items.length)throw Error('SAME_STORE_READ_EMPTY');
     });
    }};
    let start=performance.now();await call('sync',{sourceUrl:urls[2],text:fixture,approval});
    await readDuringSyncPromise;
    if(!benchmarkObserver.triggered)throw Error('SAME_STORE_READ_NOT_TRIGGERED');
    benchmarkObserver=null;
    const syncMs=Number((performance.now()-start).toFixed(3)),snapshot=metrics.snapshot(),totals=snapshot.totals;
    const phaseSummary={};
    ['sync.append','sync.candidate','sync.recheck','db.native.readwrite.complete','db.native.readwrite.abort','catalog.validation'].forEach(phase=>{
     const value=totals[phase];phaseSummary[phase]=value?{runs:value.runs,totalMs:value.ms,lastMs:value.lastMs,errors:value.errors,aborted:value.aborted}:null;
    });
    const removal=repo.getStorageDiagnostics().lastRemoval;
    repo.close();repo=open();await call('init');
    start=performance.now();const active=await call('getActive');const activeValidationMs=Number((performance.now()-start).toFixed(3));
    start=performance.now();const groups=await call('getGroups',{type:'live'});const groupsReadMs=Number((performance.now()-start).toFixed(3));
    start=performance.now();const page=await call('query',{type:'live',groupId:groups.items[0].id,limit:50});const firstPageReadMs=Number((performance.now()-start).toFixed(3));
    check(active.catalog.count===size&&page.items.length>0&&page.items.length<=50,'benchmark catalog and first page '+size+' repeat '+repeat);
    probeDb=await new Promise((resolve,reject)=>{
     const request=indexedDB.open(probeName,1);
     request.onupgradeneeded=()=>{request.result.createObjectStore('writer',{keyPath:'id'});request.result.createObjectStore('reader',{keyPath:'id'});};
     request.onerror=()=>reject(Error('OVERLAP_PROBE_OPEN_FAILED'));
     request.onsuccess=()=>resolve(request.result);
    });
    await new Promise((resolve,reject)=>{
     const tx=probeDb.transaction(['reader'],'readwrite');
     tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error('OVERLAP_PROBE_SEED_FAILED'));
     tx.objectStore('reader').put({id:'seed',value:'synthetic'});
    });
    const overlapResult=await StreamXCatalogOverlap.run(probeDb,size);
    results.push({adapter:'chromium',size:size,repeat:repeat,fixtureBytes:new TextEncoder().encode(fixture).length,
     syncMs:syncMs,syncCallsMs:syncCallsMs,confirmationMs:confirmationMs,phaseSummary:phaseSummary,activeValidationMs:activeValidationMs,
     groupsReadMs:groupsReadMs,firstPageReadMs:firstPageReadMs,firstPageRecords:page.items.length,firstUsableViewMs:null,inputLatencyMs:null,
     readDuringSyncLatencyMs:sameStoreRead.latencyMs,sameStoreRead:{issuedWhileWriterOpen:sameStoreRead.activeWriterCountAtIssue>0,
      resultWhileAnyWriterOpen:sameStoreRead.activeWriterCountAtResult>0,writerIdAtIssue:sameStoreRead.writerIdAtIssue,
      issuingWriterStillOpenAtResult:sameStoreRead.writerStillOpenAtResult,activeWriterCountAtIssue:sameStoreRead.activeWriterCountAtIssue,
      activeWriterCountAtResult:sameStoreRead.activeWriterCountAtResult,scope:sameStoreRead.scope},
     cleanup:removal?{ms:removal.ms,rows:removal.rows,batches:removal.batches}:null,
     overlap:{readIssuedWhileWriterOpen:overlapResult.readIssuedWhileWriterOpen,readResultWhileWriterOpen:overlapResult.readResultWhileWriterOpen,
      writerRequestsCompleted:overlapResult.writerRequestsCompleted,readerValue:overlapResult.readerValue,events:overlapResult.events},
     inputDuringSyncLatencyMs:null,
     limitation:'Repo-only browser harness: UI first view and input latency are unknown; read timing is end-to-end including any unobservable IDB wait.'});
    probeDb.close();probeDb=null;repo.close();repo=open();
    await new Promise(resolve=>{const request=indexedDB.deleteDatabase(name);request.onsuccess=request.onerror=request.onblocked=resolve;});
    await new Promise(resolve=>{const request=indexedDB.deleteDatabase(probeName);request.onsuccess=request.onerror=request.onblocked=resolve;});
   }
   out.textContent=JSON.stringify({adapter:'chromium',userAgent:navigator.userAgent,sizes:benchmarkSizes,repetitions:benchmarkRepetitions,raw:results})+'\nDONE';
  }else if(overlapSmoke){
   const fixture=input('smoke',2000),a=await call('sync',fixture);
   check(a.catalog.count===2000,'shared fixture first 2000');
   const totals=metrics.snapshot().totals;
   ['sync.append','sync.candidate','sync.recheck'].forEach(phase=>check(totals[phase]&&totals[phase].runs>0,phase+' observed'));
   check(!JSON.stringify(metrics.snapshot()).includes('streamx-test.invalid'),'metrics contain no synthetic source URL');
   probeDb=await new Promise((resolve,reject)=>{
    const request=indexedDB.open(probeName,1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('writer',{keyPath:'id'});request.result.createObjectStore('reader',{keyPath:'id'});};
    request.onerror=()=>reject(Error('OVERLAP_PROBE_OPEN_FAILED'));
    request.onsuccess=()=>resolve(request.result);
   });
   await new Promise((resolve,reject)=>{
    const tx=probeDb.transaction(['reader'],'readwrite');
    tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error('OVERLAP_PROBE_SEED_FAILED'));
    tx.objectStore('reader').put({id:'seed',value:'synthetic'});
   });
   const result=await StreamXCatalogOverlap.run(probeDb,2000);
   check(result.writerRequestsCompleted===2000,'overlap writer completed 2000 requests');
   check(result.readerValue==='synthetic','overlap read result observed');
   check(result.readIssuedWhileWriterOpen,'read request issued before writer terminal event');
   check(result.readResultWhileWriterOpen,'read result delivered before writer terminal event');
   out.textContent+='OVERLAP '+JSON.stringify(result)+'\nDONE';
  }else{
  const a=await call('sync',input(1));
  check(a.catalog.count===50000,'first 50000');
  let job;
  const code=await new Promise(resolve=>{job=repo.sync({...input(2),onProgress:p=>{if(p.phase==='staging')job.cancel();}},e=>resolve(e&&e.code));});
  check(code==='REPO_CANCELLED'&&(await call('startup')).catalog.catalogId===a.catalog.catalogId,'cancel leaves active intact');
  const b=await call('sync',input(2));check(b.catalog.count===50000,'second 50000');
  const next=input(3);
  try{await call('sync',next);}catch(e){if(e.message!=='REPO_RETIRE_CONFIRM')throw e;next.approval=e.response.approval;}
  check(!!next.approval,'confirmation required');
  const c=await call('sync',next),d=repo.getStorageDiagnostics().lastRemoval;
  check(d&&d.rows===50000&&d.batches===200,'50000 removed in 200 blocks');
  out.textContent+='Cleanup ms '+d.ms+'\n';
  repo.close();repo=open();await call('init');
  check((await call('startup')).catalog.catalogId===c.catalog.catalogId,'reopen');
  check((await call('getActive')).catalog.count===50000,'full audit');
  const page=await call('query',{type:'live',search:'kanal 999',limit:10,scanLimit:1000});
  check(page.items.length===1&&page.scanned===1000&&!page.done,'bounded native search');
  const info=await call('storageInfo');
  check(info.totalEntries===100000,'active and fallback record count');
  out.textContent+='DONE';
  }
 }catch(e){out.textContent+='FAIL '+String(e.stack||e.message).slice(0,500);}
 finally{repo.close();if(probeDb)probeDb.close();indexedDB.deleteDatabase(probeName);indexedDB.deleteDatabase(name);}
 if(location.search==='?ci')await fetch('/result',{method:'POST',body:out.textContent});
}
const scripts=['m3u-parser','catalog','idb-store','catalog-repository'].map(n=>fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'));
const support=[fs.readFileSync(path.join(__dirname,'synthetic-playlist-fixture.js'),'utf8'),fs.readFileSync(path.join(__dirname,'catalog-overlap-harness.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../js/performance-metrics.js'),'utf8')];
const overlapSmoke=process.argv.includes('--overlap-smoke')?'overlap':(process.argv.includes('--benchmark')?'benchmark':'');
const html='<!doctype html><meta charset="utf-8"><title>StreamX IndexedDB</title><pre>Native IndexedDB\n</pre><script>'+support.concat(scripts).join('\n;\n')+'\n;('+exercise.toString()+')('+JSON.stringify(overlapSmoke)+','+JSON.stringify(benchmarkSizes)+','+benchmarkRepetitions+')</script>';
const local=process.argv.includes('--serve');
let chrome,profile,timer;
function stop(code){
 clearTimeout(timer);server.close();process.exitCode=code;
 if(chrome)chrome.kill();
}
const server=http.createServer((req,res)=>{
 if(req.url==='/result'&&!local&&req.method==='POST'){
  let data='';req.on('data',x=>{if(data.length<2000000)data+=x;});
  req.on('end',()=>{res.end();console.log(data);stop(data.endsWith('DONE')?0:1);});return;
 }
 if(!['/','/?ci'].includes(req.url)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
});
server.listen(local?8955:0,'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+server.address().port+'/';
 console.log(url);
 if(local)return;
 profile=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'streamx-synthetic-'));
 chrome=spawn('google-chrome',['--headless','--disable-background-networking','--no-first-run','--user-data-dir='+profile,url+'?ci'],{stdio:'ignore'});
 timer=setTimeout(()=>stop(1),600000);
 chrome.on('error',()=>stop(1));
 chrome.on('close',()=>{
  if(server.listening)stop(1);
  // GitHub cleans RUNNER_TEMP at job end after Chrome's child processes stop.
  if(!process.env.RUNNER_TEMP)fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:250});
 });
});
