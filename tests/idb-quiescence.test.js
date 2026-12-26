'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Store=require('../js/idb-store.js');
const Repository=require('../js/catalog-repository.js');
const makePlaylist=require('../scripts/generate-synthetic-playlist').makePlaylist;
const {model}=require('./helpers/idb-model.js');
const NAME=Store.NAME;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(predicate){
 const end=Date.now()+1000;
 while(!predicate()){if(Date.now()>=end)throw new Error('test native event was not observed');await wait(0);}
}
const call=(store,name,...args)=>new Promise((resolve,reject)=>store[name](...args,(e,v)=>e?reject(e):resolve(v)));
const open=store=>call(store,'open');
function terminalGate(db){
 let armed=null,held=null,closed=0;
 const nativeOpen=db.open;
 db.open=function(...args){
  const request=nativeOpen(...args);
  let success;
  Object.defineProperty(request,'onsuccess',{
   get(){return success&&function(event){
    const connection=request.result,nativeTransaction=connection.transaction;
    if(!connection.__quiescenceCloseCounted){
     const nativeClose=connection.close;
     connection.close=function(){closed+=1;return nativeClose.apply(connection,arguments);};
     connection.__quiescenceCloseCounted=true;
    }
    connection.transaction=function(names,mode){
     const tx=nativeTransaction.call(connection,names,mode);
     if(armed&&armed(names,mode)){
      armed=null;
      held={tx,terminal:null,event:null,released:false,complete:null,abort:null};
      function dispatch(kind,handler){
       return function(event){
        held.terminal=kind;held.event=event;
        if(held.released)handler(event);
       };
      }
      Object.defineProperty(tx,'oncomplete',{get(){return dispatch('complete',held.complete);},set(fn){held.complete=fn;}});
      Object.defineProperty(tx,'onabort',{get(){return dispatch('abort',held.abort);},set(fn){held.abort=fn;}});
     }
     return tx;
    };
    success.call(this,event);
   };},
   set(fn){success=fn;}
  });
  return request;
 };
 return {
  arm(predicate){armed=predicate;held=null;},
  get closes(){return closed;},
  get held(){return held;},
  release(){assert(held&&held.terminal,'expected a held native terminal event');held.released=true;
   if(held.terminal==='complete')held.complete(held.event);else held.abort(held.event);}
 };
}
function makeStore(db,extra){
 return Store.create(Object.assign({indexedDB:db,timeoutMs:100,terminalGraceMs:10,quiescenceTimeoutMs:1000},extra||{}));
}
function quiesce(store){return new Promise(resolve=>store.quiesce(err=>resolve(err||null)));}

test('maintenance waits for an open still pending after the caller times out',async()=>{
 const db=model(),first=makeStore(db);await open(first);first.close();
 const gate=terminalGate(db),store=makeStore(db,{timeoutMs:8,quiescenceTimeoutMs:500});
 db.hang=true;
 await assert.rejects(open(store),{code:'REPO_OPEN_TIMEOUT'});
 let settled=false;const barrier=quiesce(store).then(err=>{settled=true;return err;});
 assert.equal((await new Promise(resolve=>store.open(e=>resolve(e.code)))), 'REPO_MAINTENANCE');
 assert.equal(settled,false);assert.equal(db.connections(NAME),0);
 db.resumeOpen();
 const result=await barrier;
 assert.equal(result,null);assert.equal(settled,true);assert.equal(db.connections(NAME),0);
});

test('maintenance waits for blocked open late success and closes its connection only afterward',async()=>{
 const db=model(),first=makeStore(db);await open(first);
 const store=makeStore(db,{timeoutMs:1000,quiescenceTimeoutMs:500}),gate=terminalGate(db);
 db.blocked=true;
 await assert.rejects(open(store),{code:'REPO_OPEN_BLOCKED'});
 let settled=false;const barrier=quiesce(store).then(err=>{settled=true;return err;});
 assert.equal(settled,false);assert.equal(db.connections(NAME),1);
 db.resumeOpen();
 assert.equal(await barrier,null);assert.equal(settled,true);
 assert.equal(db.connections(NAME),1);first.close();
});

test('maintenance accounts for the implicit readonly transaction used by schema checking',async()=>{
 const db=model(),store=makeStore(db),gate=terminalGate(db);
 gate.arm((names,mode)=>mode==='readonly'&&names.length===3);
 let barrierDone=false;
 const opening=new Promise(resolve=>store.open(e=>resolve(e&&e.code)));
 await waitFor(()=>gate.held);
 const barrier=quiesce(store).then(err=>{barrierDone=true;return err;});
 await wait(0);
 assert.equal(barrierDone,false);assert.equal(db.connections(NAME),1);
 await assert.rejects(open(store),{code:'REPO_MAINTENANCE'});
 gate.release();
 assert.equal(await opening,'REPO_MAINTENANCE');assert.equal(await barrier,null);
 assert.equal(barrierDone,true);assert.equal(db.connections(NAME),0);
});

test('late schema-check completion after open timeout cannot republish its connection',async()=>{
 const db=model(),store=makeStore(db,{timeoutMs:8,quiescenceTimeoutMs:500}),gate=terminalGate(db);
 gate.arm((names,mode)=>mode==='readonly'&&names.length===3);
 await assert.rejects(open(store),{code:'REPO_OPEN_TIMEOUT'});
 assert(gate.held);let done=false;
 const barrier=quiesce(store).then(err=>{done=true;return err;});
 assert.equal(db.connections(NAME),1);
 gate.release();assert.equal(await barrier,null);
 assert.equal(done,true);assert.equal(db.connections(NAME),0);
 await assert.rejects(open(store),{code:'REPO_MAINTENANCE'});
});

for(const mode of ['readonly','readwrite'])test('maintenance waits for timed-out '+mode+' native transaction',async()=>{
 const db=model(),store=makeStore(db,{timeoutMs:8,terminalGraceMs:8,quiescenceTimeoutMs:500});
 const gate=terminalGate(db);await open(store);gate.arm((names,txMode)=>txMode===mode);
 db.delayRequest=()=>100;
 const failed=new Promise(resolve=>store.run(['appState'],mode,api=>{
  api.request(api.store('appState').get('missing'),()=>{});
 },e=>resolve(e)));
 await waitFor(()=>gate.held);
 const failure=await failed;
 assert.equal(failure.code,'REPO_TRANSACTION_TIMEOUT');
 if(mode==='readonly')assert.equal(store.uncertain(),0);else assert.equal(store.uncertain(),1);
 let settled=false;const barrier=quiesce(store).then(err=>{settled=true;return err;});
 await wait(0);assert.equal(settled,false);assert.equal(db.connections(NAME),1);
 gate.release();assert.equal(await barrier,null);assert.equal(settled,true);
 assert.equal(db.connections(NAME),0);assert.equal(store.uncertain(),0);
});

test('transaction callback cannot reenter after requesting maintenance',async()=>{
 const db=model(),store=makeStore(db),gate=terminalGate(db);await open(store);
 let barrierDone=false,reopenCode=null,runCode=null;
 const completed=new Promise(resolve=>store.run(['appState'],'readonly',api=>{
  api.request(api.store('appState').get('bootstrap'),()=>{});
 },err=>{
  assert.ifError(err);
  store.quiesce(e=>{assert.ifError(e);barrierDone=true;});
  store.open(e=>{reopenCode=e.code;});
  store.run(['appState'],'readonly',()=>{},e=>{runCode=e.code;});
  assert.equal(barrierDone,false);
  resolve();
 }));
 await completed;await wait(0);
 assert.equal(reopenCode,'REPO_MAINTENANCE');assert.equal(runCode,'REPO_MAINTENANCE');
 assert.equal(barrierDone,true);assert.equal(db.connections(NAME),0);
});

test('transaction failure settles once and does not miscount native operations',async()=>{
 const db=model(),store=makeStore(db),gate=terminalGate(db);await open(store);
 db.onRequest=info=>info.method==='get'?'UnknownError':null;
 let barrierDone=false;
 const result=await new Promise(resolve=>store.run(['appState'],'readonly',api=>{
  api.request(api.store('appState').get('bootstrap'),()=>{});
 },err=>{
  assert.equal(err.code,'REPO_STORAGE_FAILED');
  store.quiesce(e=>{assert.ifError(e);barrierDone=true;});
  assert.equal(barrierDone,false);resolve();
 }));
 assert.equal(result,undefined);await wait(0);
 assert.equal(barrierDone,true);assert.equal(db.connections(NAME),0);
});

test('quiescence never reports immediate success while a terminal callback is pending',async()=>{
 const db=model(),store=makeStore(db),gate=terminalGate(db);await open(store);
 gate.arm((names,mode)=>mode==='readonly');
 store.run(['appState'],'readonly',api=>{api.request(api.store('appState').get('bootstrap'),()=>{});},()=>{});
 const barrierState={done:false};
 const barrier=quiesce(store).then(err=>{barrierState.done=true;return err;});
 await waitFor(()=>gate.held);
 await wait(0);assert.equal(barrierState.done,false);assert.equal(db.connections(NAME),1);
 gate.release();assert.equal(await barrier,null);assert.equal(barrierState.done,true);
 assert.equal(db.connections(NAME),0);
});

test('barrier deadline reports uncertainty without opening or closing under an active native operation',async()=>{
 const db=model(),store=makeStore(db,{quiescenceTimeoutMs:8,timeoutMs:1000}),gate=terminalGate(db);await open(store);
 gate.arm((names,mode)=>mode==='readonly');
 store.run(['appState'],'readonly',api=>{api.request(api.store('appState').get('bootstrap'),()=>{});},()=>{});
 await waitFor(()=>gate.held);
 const error=await quiesce(store);
 assert.equal(error.code,'REPO_QUIESCENCE_UNCERTAIN');assert.equal(error.outcome,'uncertain');
 assert.equal(db.connections(NAME),1);
 await assert.rejects(open(store),{code:'REPO_MAINTENANCE'});
 gate.release();await wait(0);assert.equal(db.connections(NAME),0);
 const repeated=await quiesce(store);
 assert.equal(repeated.code,'REPO_QUIESCENCE_UNCERTAIN');assert.equal(repeated.outcome,'uncertain');
});

test('repeated normal open/close prunes and closes each connection once',async()=>{
 const db=model(),store=makeStore(db),gate=terminalGate(db);
 for(let i=0;i<3;i+=1){await open(store);store.close();assert.equal(db.connections(NAME),0);}
 assert.equal(gate.closes,3);
 assert.equal(await quiesce(store),null);
 const repeated=await Promise.all([quiesce(store),quiesce(store)]);
 assert.deepEqual(repeated,[null,null]);
 assert.equal(gate.closes,3);assert.equal(db.connections(NAME),0);
});

test('repository refuses maintenance during sync without cancelling it',async()=>{
 const db=model(),repo=Repository.create({indexedDB:db,keyRange:db.keyRange});
 let supply;
 const syncing=call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/list',load(done){supply=done;}});
 await waitFor(()=>supply);
 await assert.rejects(call(repo,'enterMaintenance'),{code:'REPO_SYNC_BUSY'});
 supply(null,makePlaylist(10));assert.equal((await syncing).catalog.count,10);
 assert.equal((await call(repo,'getActive')).catalog.count,10);
 await call(repo,'enterMaintenance');assert.equal(db.connections(NAME),0);
});

test('repository refuses active standalone mutation and uncertain recovery',async()=>{
 const db=model(),gate=terminalGate(db);
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:8,terminalGraceMs:8});
 await call(repo,'init');gate.arm((names,mode)=>mode==='readwrite');
 db.delayRequest=()=>100;
 const write=call(repo,'claimBootstrap');
 await waitFor(()=>gate.held);
 await assert.rejects(call(repo,'enterMaintenance'),{code:'REPO_SYNC_BUSY'});
 await assert.rejects(write,{code:'REPO_TRANSACTION_TIMEOUT',outcome:'uncertain'});
 await assert.rejects(call(repo,'enterMaintenance'),{code:'REPO_STORAGE_UNCERTAIN'});
 db.delayRequest=null;gate.release();
 await waitFor(()=>!repo.getStorageDiagnostics().recoveryRequired);
 await call(repo,'enterMaintenance');assert.equal(db.connections(NAME),0);
});

test('repository cancels audit and info, waits for late read terminal, and fences further access',async()=>{
 const db=model(),gate=terminalGate(db),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:500});
 await call(repo,'sync',{sourceUrl:'https://streamx-test.invalid/list',text:makePlaylist(100)});
 await call(repo,'startup');
 let auditYielded=false;
 const audit=new Promise(resolve=>repo.auditStartup((error,result)=>resolve({error,result}),()=>{auditYielded=true;return true;}));
 await waitFor(()=>auditYielded);
 gate.arm((names,mode)=>mode==='readonly');
 let reopenError,opens=0;
 const nativeOpen=db.open;db.open=function(){opens+=1;return nativeOpen.apply(db,arguments);};
 const info=new Promise(resolve=>repo.storageInfo((error,result)=>{
  repo.init(e=>{reopenError=e;});resolve({error,result});
 }));
 await waitFor(()=>gate.held);
 let done=false;
 const barrier=call(repo,'enterMaintenance').then(()=>{done=true;});
 assert.equal((await info).result.status,'cancelled');
 assert.equal(reopenError.code,'REPO_MAINTENANCE');
 await wait(0);assert.equal(done,false);assert.equal(db.connections(NAME),1);
 const transactions=db.metrics.transactions;
 await assert.rejects(call(repo,'init'),{code:'REPO_MAINTENANCE'});
 await assert.rejects(call(repo,'claimBootstrap'),{code:'REPO_MAINTENANCE'});
 gate.release();await barrier;
 assert.equal(db.connections(NAME),0);
 assert.equal((await audit).result.status,'cancelled');
 await assert.rejects(call(repo,'getActive'),{code:'REPO_MAINTENANCE'});
 await call(repo,'enterMaintenance');await wait(10);
 assert.equal(db.metrics.transactions,transactions);assert.equal(opens,0);
});

test('repository waits for late open before completing maintenance',async()=>{
 const db=model(),seed=Repository.create({indexedDB:db,keyRange:db.keyRange});
 await call(seed,'init');seed.close();
 const repo=Repository.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:15});
 db.hang=true;
 await assert.rejects(call(repo,'init'),{code:'REPO_OPEN_TIMEOUT'});
 let done=false;
 const barrier=call(repo,'enterMaintenance').then(()=>{done=true;});
 await wait(0);assert.equal(done,false);
 await assert.rejects(call(repo,'init'),{code:'REPO_MAINTENANCE'});
 db.resumeOpen();await barrier;assert.equal(db.connections(NAME),0);
});

test('repository aborts foreground reads and keeps a timed-out barrier permanently uncertain',async()=>{
 const db=model(),gate=terminalGate(db),repo=Repository.create({indexedDB:db,keyRange:db.keyRange,timeoutMs:20,terminalGraceMs:10});
 await call(repo,'init');gate.arm((names,mode)=>mode==='readonly');
 db.delayRequest=()=>100;
 const read=call(repo,'getActive');
 await waitFor(()=>gate.held);
 const barrier=call(repo,'enterMaintenance');
 await assert.rejects(barrier,{code:'REPO_QUIESCENCE_UNCERTAIN',outcome:'uncertain'});
 assert.equal(db.connections(NAME),1);
 gate.release();
 await assert.rejects(read,{code:'REPO_CANCELLED'});
 await wait(0);assert.equal(db.connections(NAME),0);
 await assert.rejects(call(repo,'enterMaintenance'),{code:'REPO_QUIESCENCE_UNCERTAIN',outcome:'uncertain'});
 await assert.rejects(call(repo,'init'),{code:'REPO_MAINTENANCE'});
});
