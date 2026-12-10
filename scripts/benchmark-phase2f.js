#!/usr/bin/env node
'use strict';
// Paired synthetic host/API-model workloads. Never reads private configuration.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
let Repo=require('../js/catalog-repository');const Parser=require('../js/m3u-parser');
const {model}=require('../tests/helpers/idb-model'),{harness}=require('../tests/helpers/app-model');
const make=require('./generate-synthetic-playlist').makePlaylist;
const call=(o,name,...args)=>new Promise((resolve,reject)=>o[name](...args,(e,p)=>e?reject(e):resolve(p)));
const now=()=>process.hrtime.bigint(),ms=t=>Math.round(Number(now()-t)/1000)/1000,mib=n=>Math.round(n/10485.76)/100;
async function measure(size){
 if(global.gc)global.gc();const heapBefore=process.memoryUsage().heapUsed,db=model({bulk:true}),r=Repo.create({indexedDB:db,keyRange:db.keyRange});
 const text=make(size);let maxHeap=heapBefore,parserRecords=0,parserBatch=0,t=now();
 await new Promise((resolve,reject)=>Parser.parseAsync(text,{onBatch(batch,progress,ack){parserRecords+=batch.length;parserBatch=Math.max(parserBatch,batch.length);ack();},onComplete(){resolve();},onError:reject}));
 const parserMs=ms(t);assert.equal(parserRecords,size);
 t=now();await call(r,'sync',{sourceUrl:'https://streamx-test.invalid/phase2f',text});const syncMs=ms(t);r.close();
 if(global.gc)global.gc();const before={...db.metrics};let firstSender=null;
 t=now();const h=harness({db,waitMs:120000,repositoryCreate:o=>Repo.create({...o,indexedDB:db,keyRange:db.keyRange}),onFirstView(){firstSender=ms(t);},onCall(){maxHeap=Math.max(maxHeap,process.memoryUsage().heapUsed);},
  fetch(){throw Error('UNEXPECTED_NETWORK');},beforeStart(c){c.StreamXCatalog.createBuilder=()=>{throw Error('FULL_MATERIALIZATION');};}});
 try{
  await h.settle();const settledMs=ms(t),snap=h.context.StreamXMetrics.session.snapshot(),boot=h.context.StreamXBoot.snapshot(),nativeCalls=h.native.calls.length;
  const startupReads={};for(const k of ['transactions','requests','cursorVisits','bulkRequests','bulkRecords'])startupReads[k]=db.metrics[k]-before[k];
  const groups=await call(h.repo,'getGroups',{type:'live',limit:50});let queryMs=null;
  if(groups.items.length){t=now();const page=await call(h.repo,'query',{type:'live',groupId:groups.items[0].id,limit:100});queryMs=ms(t);assert(page.items.length<=100);}
  let groupSwitchMs=null,overlayMs=null;
  if(h.groups().length>1){t=now();h.groups()[1].click();await h.settle();groupSwitchMs=ms(t);}
  if(h.items().length){h.items()[0].focus();h.key(13);h.up();h.advance(1300);t=now();h.key(13);h.up();await h.settle();overlayMs=ms(t);assert.equal(h.context.__testAPI.remote.context(),'sender-overlay');}
  assert.equal(h.requests.length,0);assert.equal(h.state.catalog.count,size);assert.equal(h.state.entries.length,0);assert.equal(nativeCalls,0);
  const pools=h.context.__testAPI.playback.stats(),ui={nodes:h.document.querySelectorAll('*').length,senders:h.context.__testAPI.lists.items.stats().nodes+pools.items.nodes,groups:h.context.__testAPI.lists.groups.stats().nodes+pools.groups.nodes};
  assert(ui.senders<=80&&ui.groups<=48);assert(db.metrics.maxBulkRecords<=250);assert(h.context.__testAPI.cache().reads.peak<=2);
  const end=process.memoryUsage();maxHeap=Math.max(maxHeap,end.heapUsed);
  return {entries:size,timingsMs:{parser:parserMs,syncIncludingValidation:syncMs,firstSenderNode:firstSender,firstUsableFromEarlyJs:boot.readyFromJsMs,startupIncludingMaintenance:settledMs,groupSwitch:groupSwitchMs,groupPage:queryMs,senderOverlay:overlayMs},
   startupPhases:snap.startup,startupReads,maxBulkRecords:db.metrics.maxBulkRecords,maxParserBatch:parserBatch,playlistRequests:0,materializedStateEntries:0,nativeCallsBeforeSelection:nativeCalls,ui,readGate:h.context.__testAPI.cache().reads,
   memoryMiB:{heapBefore:mib(heapBefore),heapAfter:mib(end.heapUsed),maxSampledHeap:mib(maxHeap),rss:mib(end.rss)}};
 }finally{h.close();}
}
async function main(){const label=process.argv[2];assert(['baseline','optimized','release131'].includes(label));
 const baselineCommit=label==='release131'?'107dc24a0555ca4caa1d26e1618f3c59885fbd59':'da172894456188db7adfd8f3401d8e54d9a99529';let effectiveSource=fs.readFileSync('js/catalog-repository.js','utf8');
 if(label!=='optimized'){
  effectiveSource=require('node:child_process').execFileSync('git',['show',baselineCommit+':js/catalog-repository.js'],{encoding:'utf8'});
  const filename=require('node:path').resolve('js/catalog-repository.js'),Module=require('node:module'),reference=new Module(filename,module);
  reference.filename=filename;reference.paths=module.paths;reference._compile(effectiveSource,filename);Repo=reference.exports;
 }
 const results=[];for(const size of [2000,10000,50000,75000,100000,200000])results.push(await measure(size));
 const files=['app.js','js/catalog-repository.js','js/idb-store.js','js/catalog.js','js/m3u-parser.js','js/player-avplay.js','js/playback-session.js','js/resume-store.js','tests/helpers/idb-model.js','tests/helpers/app-model.js','scripts/benchmark-phase2f.js'];
 const out={label,baselineCommit,effectiveRepositorySha256:crypto.createHash('sha256').update(effectiveSource.replace(/\r\n/g,'\n')).digest('hex'),runtime:process.version,platform:process.platform+' '+process.arch,conditions:{repetitions:1,explicitGcOutsideTiming:!!global.gc,modelBulkCapability:true,parserExcludesFixtureGeneration:true,
  note:'Synthetic Node DOM/IDB API model, not native storage, actual paint, TV RAM/quota, crash recovery or decoder evidence. Both runs inject the same CommonJS repository adapter; baseline loads published repository source from git in RAM. Other runtime sources, metrics/harness and model are identical in the pair. Same harness supports bounded getAll in both runs; baseline production still uses cursors. JS ready is a handler/layout proxy. Timings overlap; memory includes entire model/input/runtime and sampled values are not peaks. Parser runs before sync; repeated sizes and process caches influence timings.'},
  sourceSha256:Object.fromEntries(files.map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')])),results};
 const json=JSON.stringify(out,null,2)+'\n';if(process.argv[3])fs.writeFileSync(process.argv[3],json);process.stdout.write(json);
}
if(require.main===module)main().catch(()=>{console.error('PHASE2F_SYNTHETIC_BENCHMARK_FAILED');process.exitCode=1;});
module.exports={measure};
