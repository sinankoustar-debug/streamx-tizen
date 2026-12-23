'use strict';
// Synthetic native IndexedDB test. No production origin or provider requests.
const http=require('node:http'), fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'),os=require('node:os');
async function exercise(overlapSmoke){
 const out=document.querySelector('pre');
 function check(value,label){if(!value)throw Error(label);out.textContent+='PASS '+label+'\n';}
 const name='synthetic-'+crypto.randomUUID();
 const isolated={open:(db,v)=>indexedDB.open(name,v)};
 const metrics=StreamXMetrics.create();
 const open=()=>StreamXRepository.create({indexedDB:isolated,atomicRecheck:true,confirmRetirement:true,metrics});
 let repo=open();
 const call=(method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(e,r)=>e?reject(Object.assign(new Error(e.code),{response:r})):resolve(r)));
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
  if(overlapSmoke){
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
 }catch(e){out.textContent+='FAIL '+String(e.message).slice(0,100);}
 finally{repo.close();if(probeDb)probeDb.close();indexedDB.deleteDatabase(probeName);indexedDB.deleteDatabase(name);}
 if(location.search==='?ci')await fetch('/result',{method:'POST',body:out.textContent});
}
const scripts=['m3u-parser','catalog','idb-store','catalog-repository'].map(n=>fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'));
const support=[fs.readFileSync(path.join(__dirname,'synthetic-playlist-fixture.js'),'utf8'),fs.readFileSync(path.join(__dirname,'catalog-overlap-harness.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../js/performance-metrics.js'),'utf8')];
const overlapSmoke=process.argv.includes('--overlap-smoke');
const html='<!doctype html><meta charset="utf-8"><title>StreamX IndexedDB</title><pre>Native IndexedDB\n</pre><script>'+support.concat(scripts).join('\n;\n')+'\n;('+exercise.toString()+')('+overlapSmoke+')</script>';
const local=process.argv.includes('--serve');
let chrome,profile,timer;
function stop(code){
 clearTimeout(timer);server.close();process.exitCode=code;
 if(chrome)chrome.kill();
}
const server=http.createServer((req,res)=>{
 if(req.url==='/result'&&!local&&req.method==='POST'){
  let data='';req.on('data',x=>{if(data.length<1000)data+=x;});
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
