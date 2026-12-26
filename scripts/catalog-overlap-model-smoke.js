'use strict';
const assert=require('node:assert/strict');
const {model}=require('../tests/helpers/idb-model');
const Repository=require('../js/catalog-repository');
const Metrics=require('../js/performance-metrics');
const makePlaylist=require('./synthetic-playlist-fixture').makePlaylist;
const overlap=require('./catalog-overlap-harness');

function openProbe(factory,name){
 return new Promise((resolve,reject)=>{
  const request=factory.open(name,1);
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('writer',{keyPath:'id'});
   request.result.createObjectStore('reader',{keyPath:'id'});
  };
  request.onerror=()=>reject(new Error('MODEL_PROBE_OPEN_FAILED'));
  request.onsuccess=()=>resolve(request.result);
 });
}
async function seed(db){
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['reader'],'readwrite');
  tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(new Error('MODEL_PROBE_SEED_FAILED'));
  tx.objectStore('reader').put({id:'seed',value:'synthetic'});
 });
}
async function main(){
 const fixture=makePlaylist(2000),metrics=Metrics.create(),factory=model({bulk:true});
 const repository=Repository.create({indexedDB:factory,keyRange:factory.keyRange,atomicRecheck:true,metrics});
 try{
  await new Promise((resolve,reject)=>repository.sync({
   sourceUrl:'https://streamx-test.invalid/overlap-smoke',text:fixture
  },(error,result)=>error?reject(new Error(error.code)):resolve(result)));
  const snapshot=metrics.snapshot();
  for(const phase of ['sync.append','sync.candidate','sync.recheck']){
   assert(snapshot.totals[phase].runs>0,phase);
   assert.equal(snapshot.totals[phase].lastOutcome,'ok',phase);
  }
  const db=await openProbe(factory,'overlap-model');
  await seed(db);
  const result=await overlap.run(db,2000);
  assert.equal(result.writerRequestsCompleted,2000);
  assert.equal(result.readerValue,'synthetic');
  assert.equal(result.readIssuedWhileWriterOpen,true);
  assert.equal(result.readResultWhileWriterOpen,false);
  console.log(JSON.stringify({adapter:'model',fixtureEntries:2000,fixtureCharacters:fixture.length,phases:['sync.append','sync.candidate','sync.recheck'],overlap:result}));
  db.close();
 }finally{repository.close();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
