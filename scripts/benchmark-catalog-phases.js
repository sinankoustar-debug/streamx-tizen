'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const makePlaylist=require('./synthetic-playlist-fixture').makePlaylist;

function run(script,args){
 const result=spawnSync(process.execPath,[path.join(__dirname,script),...args],{encoding:'utf8',maxBuffer:20*1024*1024});
 if(result.status!==0)throw new Error('BENCHMARK_RUN_FAILED '+script+' '+(result.stderr||'').slice(0,200));
 return result.stdout;
}
function numeric(values){return values.filter(value=>typeof value==='number'&&Number.isFinite(value)).sort((a,b)=>a-b);}
function quantile(values,p){
 const sorted=numeric(values);if(!sorted.length)return null;
 return Number(sorted[Math.max(0,Math.ceil(p*sorted.length)-1)].toFixed(3));
}
function stats(values){
 const sorted=numeric(values);return {n:sorted.length,median:quantile(sorted,0.5),p95:quantile(sorted,0.95)};
}
function summarize(raw){
 const rows=[];
 for(const adapter of ['model','chromium'])for(const size of [2000,10000,50000]){
  const runs=raw.filter(item=>item.adapter===adapter&&item.size===size);
  const fieldValues={
   startupMs:runs.map(item=>item.startupMs),
   startupIndexCountMs:runs.map(item=>item.startupIndexCountMs),
   confirmationMs:runs.map(item=>item.confirmationMs),
   syncMs:runs.map(item=>item.syncMs),
   activeValidationMs:runs.map(item=>item.activeValidationMs),
   groupsReadMs:runs.map(item=>item.groupsReadMs),
   firstPageReadMs:runs.map(item=>item.firstPageReadMs),
   cleanupMs:runs.map(item=>item.cleanup&&item.cleanup.ms),
   appendTotalMs:runs.map(item=>item.phaseSummary['sync.append']&&item.phaseSummary['sync.append'].totalMs),
   candidateMs:runs.map(item=>item.phaseSummary['sync.candidate']&&item.phaseSummary['sync.candidate'].totalMs),
   publishRecheckMs:runs.map(item=>item.phaseSummary['sync.recheck']&&item.phaseSummary['sync.recheck'].totalMs),
   nativeReadwriteTerminalMs:runs.map(item=>item.phaseSummary['db.native.readwrite.complete']&&item.phaseSummary['db.native.readwrite.complete'].totalMs),
   firstUsableViewMs:runs.map(item=>item.firstUsableViewMs),
   inputLatencyMs:runs.map(item=>item.inputLatencyMs),
   inputDuringSyncLatencyMs:runs.map(item=>item.inputDuringSyncLatencyMs),
   readDuringSyncLatencyMs:runs.map(item=>item.readDuringSyncLatencyMs)
  };
  const timingStats={};Object.keys(fieldValues).forEach(name=>{timingStats[name]=stats(fieldValues[name]);});
  const phaseErrors={};
  ['sync.append','sync.candidate','sync.recheck','db.native.readwrite.complete','db.native.readwrite.abort'].forEach(name=>{
   phaseErrors[name]=runs.reduce((sum,item)=>sum+(item.phaseSummary[name]?(item.phaseSummary[name].errors||0)+(item.phaseSummary[name].aborted||0):0),0);
  });
  const overlaps=runs.filter(item=>item.overlap&&item.overlap.readResultWhileWriterOpen).length;
  rows.push({adapter:adapter,size:size,repetitions:runs.length,timings:timingStats,phaseErrors:phaseErrors,
   cleanupRows:runs.map(item=>item.cleanup&&item.cleanup.rows),cleanupBatches:runs.map(item=>item.cleanup&&item.cleanup.batches),
   disjointStoreReadResultBeforeWriterTerminal:{n:runs.filter(item=>item.overlap).length,yes:overlaps,no:runs.filter(item=>item.overlap&&!item.overlap.readResultWhileWriterOpen).length},
   sameStoreReadIssuedWhileWriterOpen:{n:runs.filter(item=>item.sameStoreRead).length,
    yes:runs.filter(item=>item.sameStoreRead&&item.sameStoreRead.issuedWhileWriterOpen).length},
   sameStoreReadResultWhileAnyWriterOpen:{n:runs.filter(item=>item.sameStoreRead).length,
    yes:runs.filter(item=>item.sameStoreRead&&item.sameStoreRead.resultWhileAnyWriterOpen).length},
   sameStoreReadResultWhileIssuingWriterStillOpen:{n:runs.filter(item=>item.sameStoreRead).length,
    yes:runs.filter(item=>item.sameStoreRead&&item.sameStoreRead.issuingWriterStillOpenAtResult).length}});
 }
 return rows;
}
function main(){
 const model=JSON.parse(run('benchmark-catalog-model.js',[]));
 const browserOutput=run('native-catalog-check.js',['--benchmark']);
 const jsonLine=browserOutput.split(/\r?\n/).find(line=>line.indexOf('{"adapter":"chromium"')===0);
 if(!jsonLine)throw new Error('CHROMIUM_BENCHMARK_OUTPUT_MISSING');
 const chromium=JSON.parse(jsonLine);
 const fixture=makePlaylist(2000);
 const report={benchmark:'StreamX 6D.1b.2 repeated synthetic catalog workloads',sourceSha:require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  fixture:{generator:'scripts/synthetic-playlist-fixture.js',entryCounts:[2000,10000,50000],utf8Bytes:{2000:Buffer.byteLength(fixture)},sha256_2k:crypto.createHash('sha256').update(fixture).digest('hex')},
  runtime:{node:process.version,platform:process.platform+' '+process.arch,chromium:chromium.userAgent},
  repetitionsPerAdapterSize:3,raw:model.raw.concat(chromium.raw),summary:summarize(model.raw.concat(chromium.raw)),
  limits:{firstUsableView:'unknown: repository-only benchmark does not instantiate/render the app UI',inputLatency:'unknown: no UI/remote input dispatch in this benchmark',readDuringSyncLatency:'unknown: standalone read samples are after sync; disjoint-store overlap is not same-store active catalog concurrency',idbQueueTime:'unknown: not observable and not estimated',terminalPhaseAssociation:'unknown: native terminal totals are not correlated to individual sync phases'}};
 const output=JSON.stringify(report,null,2)+'\n';
 if(process.argv[2]==='--output'&&process.argv[3])fs.writeFileSync(path.resolve(process.argv[3]),output);
 process.stdout.write(output);
}
try{main();}catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}
