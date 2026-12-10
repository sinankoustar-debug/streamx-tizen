#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const Repository=require('../js/catalog-repository');
const {model}=require('../tests/helpers/idb-model');
const {harness}=require('../tests/helpers/app-model');
const makePlaylist=require('./generate-synthetic-playlist').makePlaylist;
const call=(repo,method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(e,v)=>e?reject(e):resolve(v)));
const clock=()=>process.hrtime.bigint();
const ms=start=>Number((Number(clock()-start)/1e6).toFixed(3));
const mib=bytes=>Number((bytes/1048576).toFixed(3));
async function seed(size){
 const db=model(),store=new Map(),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,mirror:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
 await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/synthetic-source',text:makePlaylist(size)});repo.close();return {db,store};
}
async function measure(size){
 const data=await seed(size);if(global.gc)global.gc();const before=process.memoryUsage(),start=clock(),metricsBefore={...data.db.metrics};
 let localCatalogReadyMs=null,firstSenderNodeMs=null,queriesAtFirstView=null,maxObservedHeap=before.heapUsed;
 const h=harness({...data,onCall(method,error){if(method==='getLiveGroup'&&!error)localCatalogReadyMs=ms(start);maxObservedHeap=Math.max(maxObservedHeap,process.memoryUsage().heapUsed);},
  onFirstView(calls){firstSenderNodeMs=ms(start);queriesAtFirstView={...calls.methods};},
  fetch(){throw Error('OFFLINE_NO_PLAYLIST_REQUEST_ALLOWED');},waitMs:45000,
  beforeStart(c){c.StreamXCatalog.createBuilder=()=>{throw Error('FULL_CATALOG_MATERIALIZATION_FORBIDDEN');};}});
 try{
  await h.settleForeground();const startupFirstViewMs=ms(start),after=process.memoryUsage();maxObservedHeap=Math.max(maxObservedHeap,after.heapUsed);
  assert.equal(h.requests.length,0);assert.equal(h.state.catalog.count,size);assert.equal(h.state.entries.length,0);assert(firstSenderNodeMs!==null);assert(h.items().length<=40);
  return {entries:size,timingsMs:{localCatalogReady:localCatalogReadyMs,firstSenderNode:firstSenderNodeMs,startupFirstViewReady:startupFirstViewMs},
   playlistRequests:h.requests.length,materializedStateEntries:h.state.entries.length,renderedSenders:h.items().length,renderedGroupButtons:h.groups().length,
   repositoryCallsAtFirstView:queriesAtFirstView,repositoryCallsAtFirstViewAndAuditProgress:{...h.calls.methods},
   backgroundAuditPendingAtFirstView:(h.calls.methods.auditStartup||0)>(h.calls.completed.auditStartup||0),
   modelTransactions:data.db.metrics.transactions-metricsBefore.transactions,modelRequests:data.db.metrics.requests-metricsBefore.requests,cursorVisits:data.db.metrics.cursorVisits-metricsBefore.cursorVisits,
   logicalJsonBytes:data.db.storageBytes(Repository.DATABASE_NAME),memoryMiB:{heapBefore:mib(before.heapUsed),heapAfter:mib(after.heapUsed),maxObservedHeap:mib(maxObservedHeap),rssAfter:mib(after.rss)}};
 }finally{h.close();}
}
async function main(){
 const results=[];for(const size of [2000,10000,50000,100000])results.push(await measure(size));
 const files=['app.js','index.html','js/m3u-parser.js','js/catalog.js','js/idb-store.js','js/catalog-repository.js','js/catalog-browser.js','tests/helpers/idb-model.js','tests/helpers/app-model.js'];
 const output={runtime:process.version,v8:process.versions.v8,platform:process.platform+' '+process.arch,
  conditions:{runsPerSize:1,explicitGcOutsideTimings:!!global.gc,note:'Dependency-free Node DOM/events and IndexedDB API model. Seed import excluded. Startup includes VM/source evaluation, local validation and bounded view reads. First sender means a node attached in the DOM model, not browser paint. No network, native storage, TV, real RAM/quota or crash-recovery proof. RAM includes the entire model and runtime; observed samples are not actual peaks. Consecutive sizes/GC and timer resolution affect results.'},
  sourceSha256:Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')])),results};
 const json=JSON.stringify(output,null,2)+'\n';if(process.argv[2]==='--output'&&process.argv[3])fs.writeFileSync(process.argv[3],json);process.stdout.write(json);
}
main().catch(error=>{const reason=error&&error.code||error&&error.message||'UNKNOWN';process.stderr.write('Offline startup model benchmark failed: '+reason+'\n');process.exitCode=1;});
