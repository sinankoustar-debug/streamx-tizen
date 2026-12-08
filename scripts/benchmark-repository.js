#!/usr/bin/env node
'use strict';
// Repository host/API-model benchmark, never native IndexedDB/TV measurements.
const fs=require('node:fs');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const Repository=require('../js/catalog-repository');
const {model}=require('../tests/helpers/idb-model');
const makePlaylist=require('./generate-synthetic-playlist').makePlaylist;
const NAME=Repository.DATABASE_NAME;
const call=(repo,method,...args)=>new Promise((resolve,reject)=>repo[method](...args,(e,v)=>e?reject(e):resolve(v)));
const clock=()=>process.hrtime.bigint();
const elapsed=start=>Number((Number(clock()-start)/1e6).toFixed(3));
const mib=bytes=>Number((bytes/1048576).toFixed(3));
async function benchmark(size){
 if(global.gc)global.gc();
 const db=model(),mirrorValues=new Map();
 const options={indexedDB:db,keyRange:db.keyRange,mirror:{getItem:k=>mirrorValues.get(k)||null,setItem:(k,v)=>mirrorValues.set(k,v)}};
 let repo=Repository.create(options);
 await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/reference-list',text:makePlaylist(10)});
 const text=makePlaylist(size),before=process.memoryUsage();let maxObservedHeap=before.heapUsed,batches=0,last=0;
 const metricsBefore={...db.metrics};let start=clock();
 const imported=await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/synthetic-list',text,onProgress(p){
  if(p.phase==='staging'){assert(p.entries>last);last=p.entries;batches++;}maxObservedHeap=Math.max(maxObservedHeap,process.memoryUsage().heapUsed);
 }});
 const importMs=elapsed(start);assert.equal(imported.catalog.count,size);assert(db.metrics.maxWriteRecords<=250);
 repo.close();repo=Repository.create(options);start=clock();
 const active=await call(repo,'getActive');const reopenValidationMs=elapsed(start);assert.equal(active.catalog.count,size);
 start=clock();const meta=await call(repo,'getMetadata');const metadataMs=elapsed(start);
 start=clock();const groups=await call(repo,'getGroups',{type:'live'});const groupsMs=elapsed(start);
 start=clock();const page=await call(repo,'query',{type:'live',groupId:groups.items[0].id,limit:50});const groupPageMs=elapsed(start);
 start=clock();const search=await call(repo,'query',{type:'live',groupId:groups.items[0].id,search:'1',limit:50,scanLimit:1000});const groupSearchMs=elapsed(start);
 assert(page.items.length<=50);assert(search.scanned<=1000);assert.equal(meta.count,size);
 const after=process.memoryUsage();maxObservedHeap=Math.max(maxObservedHeap,after.heapUsed);
 const result={entries:size,syntheticBytes:Buffer.byteLength(text),timingsMs:{importAndValidation:importMs,reopenAndFullValidation:reopenValidationMs,metadata:metadataMs,groupList:groupsMs,groupPage:groupPageMs,groupSearch:groupSearchMs},
  writeBatches:batches,maxWriteRecords:db.metrics.maxWriteRecords,groupPageRecords:page.items.length,groupPageScanned:page.scanned,groupSearchScanned:search.scanned,
  modelTransactions:db.metrics.transactions-metricsBefore.transactions,modelRequests:db.metrics.requests-metricsBefore.requests,
  logicalJsonBytesIncludingPrevious:db.storageBytes(NAME),memoryMiB:{heapBefore:mib(before.heapUsed),heapAfter:mib(after.heapUsed),maxObservedHeap:mib(maxObservedHeap),rssAfter:mib(after.rss)}};
 repo.close();return result;
}
async function main(){
 const results=[];for(const size of [2000,10000,50000,100000])results.push(await benchmark(size));
 const sourceSha256=Object.fromEntries(['js/catalog.js','js/m3u-parser.js','js/idb-store.js','js/catalog-repository.js','tests/helpers/idb-model.js'].map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
 const output={runtime:process.version,platform:process.platform+' '+process.arch,note:'One run per size. Dependency-free IndexedDB API model in Node, NOT browser storage, TV, native I/O, quota capacity, or crash-recovery proof. Includes a retained 10-record reference generation. Logical JSON bytes exclude browser index/storage overhead; heap samples include the whole model, input text and Node runtime, not a true peak or repository-only RAM.',sourceSha256,results};
 const json=JSON.stringify(output,null,2)+'\n';
 if(process.argv[2]==='--output'&&process.argv[3])fs.writeFileSync(process.argv[3],json);
 process.stdout.write(json);
}
main().catch(()=>{process.stderr.write('Repository synthetic model benchmark failed; no data logged.\n');process.exitCode=1;});
