'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Lifecycle=require('../js/xtream-transport-lifecycle.js');
const Adapter=require('../js/xtream-source-adapter.js');
const Session=require('../js/credential-session.js');

function harness(limit=6) {
 const requests=[],timers=[];
 const transport=Lifecycle.create({
  maxRequests:limit,timeoutMs:100,
  setTimeout(fn){const timer={fn};timers.push(timer);return timer;},
  clearTimeout(timer){timer.cleared=true;},
  createRequest(action){
   const xhr={action,send(){this.sent=true;},abort(){this.aborts=(this.aborts||0)+1;}};
   requests.push(xhr);return xhr;
  }
 });
 function success(xhr,data){xhr.status=200;xhr.responseText=JSON.stringify(data);xhr.onload();xhr.onloadend();}
 function error(xhr){xhr.onerror();xhr.onloadend();}
 return {transport,requests,timers,success,error};
}
const credentials=()=>{const c=Session.create();c.write({host:'https://synthetic.invalid',user:'fictional',pass:'fictional'},true,()=>{});return c;};
function call(adapter,name,...args){return new Promise(resolve=>adapter[name](...args,resolve));}
function fixture(action) {
 if(action==='')return {user_info:{auth:1}};
 if(action.indexOf('categories')>=0)return [{category_id:'1',category_name:'Group'}];
 if(action==='get_series')return [{series_id:'3',name:'Series',category_id:'1'}];
 return [{stream_id:'1',name:'Original',category_id:'1'}];
}
async function connected(h){
 const adapter=Adapter.create({credentials:credentials(),transport:h.transport,sourceId:'one'});
 const promise=call(adapter,'connect');
 h.success(h.requests[0],fixture(''));
 h.requests.slice(1).forEach(xhr=>h.success(xhr,fixture(xhr.action)));
 assert.equal((await promise).status,'complete');
 return adapter;
}

test('success, duplicates and callback reentry settle once and reconcile slots',()=>{
 const h=harness(1),results=[];
 h.transport.request('',{},null,(err,data)=>{
  results.push([err,data,h.transport.activeCount()]);
  h.transport.request('',{},null,(e,d)=>results.push([e,d]));
 });
 const first=h.requests[0];h.success(first,{value:1});
 first.onload();first.onloadend();first.onerror();
 assert.equal(h.transport.activeCount(),1);
 h.success(h.requests[1],{value:2});
 assert.deepEqual(results,[[null,{value:1},0],[null,{value:2}]]);
 assert.equal(h.transport.activeCount(),0);
 assert(h.timers.every(t=>t.cleared));
});

test('timeout, cancel and abort remain occupied until loadend, including missing events',()=>{
 const h=harness(1),results=[];
 const handle=h.transport.request('',{},null,(e,d)=>results.push([e,d]));
 const xhr=h.requests[0];
 h.timers[0].fn();handle.cancel();h.timers[0].fn();
 assert.equal(xhr.aborts,1);assert.equal(h.transport.activeCount(),1);assert.equal(results.length,0);
 h.transport.request('',{},null,e=>results.push([e]));
 assert.equal(results[0][0].code,'XTREAM_TRANSPORT_BUSY');
 xhr.onabort();xhr.onloadend();xhr.onloadend();
 assert.equal(results[1][0].code,'XTREAM_TRANSPORT_TIMEOUT');
 assert.equal(results[1][1],undefined);assert.equal(h.transport.activeCount(),0);
 const again=h.transport.request('',{},null,e=>results.push([e]));
 again.cancel();assert.equal(h.transport.activeCount(),1);
 h.requests[1].onloadend();
 assert.equal(results[2][0].code,'XTREAM_TRANSPORT_CANCELLED');
 assert.equal(h.transport.activeCount(),0);
});

test('HTTP, invalid JSON, network, native timeout and abort use safe fixed codes',()=>{
 const h=harness(),out=[];
 for(let i=0;i<5;i++)h.transport.request('',{},null,(e,d)=>out.push([e,d]));
 const [http,json,network,timeout,abort]=h.requests;
 http.status=403;http.responseText='private';http.onload();http.onloadend();
 json.status=200;json.responseText='private';json.onload();json.onloadend();
 network.onerror({message:'private'});network.onloadend();
 timeout.ontimeout();timeout.onloadend();
 abort.onabort();abort.onloadend();
 assert.deepEqual(out.map(x=>x[0].code),['XTREAM_TRANSPORT_HTTP','XTREAM_TRANSPORT_RESPONSE',
  'XTREAM_TRANSPORT_NETWORK','XTREAM_TRANSPORT_TIMEOUT','XTREAM_TRANSPORT_ABORTED']);
 assert(out.every(x=>x[1]===undefined));assert(!JSON.stringify(out).includes('private'));
});

test('unavailable factory, timer and ambiguous send/abort exceptions fail closed',()=>{
 const out=[];
 Lifecycle.create({}).request('',{},null,e=>out.push(e.code));
 Lifecycle.create({createRequest(){throw Error('private');},setTimeout(){},clearTimeout(){}})
  .request('',{},null,e=>out.push(e.code));
 let xhr;
 const t=Lifecycle.create({createRequest(){return xhr={send(){throw Error('private');},abort(){throw Error('private');}};},
  setTimeout(){return 1;},clearTimeout(){}});
 t.request('',{},null,e=>out.push(e.code));
 assert.equal(t.activeCount(),1);assert.equal(out.length,2);
 xhr.onloadend();assert.equal(t.activeCount(),0);
 assert.deepEqual(out,['XTREAM_TRANSPORT_UNAVAILABLE','XTREAM_TRANSPORT_UNAVAILABLE','XTREAM_TRANSPORT_FAILED']);
});

test('invalid request limits and timeouts fail closed rather than widening the budget',()=>{
 for(const options of [{maxRequests:0},{maxRequests:7},{timeoutMs:0},{timeoutMs:60001}]){
  let code,created=false;
  const t=Lifecycle.create({...options,createRequest(){created=true;},setTimeout(){},clearTimeout(){}});
  t.request('',{},null,e=>{code=e.code;});
  assert.equal(code,'XTREAM_TRANSPORT_UNAVAILABLE');assert.equal(created,false);assert.equal(t.activeCount(),0);
 }
});

test('cancelAll uses a snapshot and cannot cancel a reentrant new request',()=>{
 const h=harness(2),out=[];
 h.transport.request('',{},null,e=>{out.push(e.code);h.transport.request('new',{},null,()=>{});});
 const xhr=h.requests[0];
 xhr.abort=function(){this.onabort();this.onloadend();};
 h.transport.cancelAll();
 assert.deepEqual(out,['XTREAM_TRANSPORT_CANCELLED']);
 assert.equal(h.requests.length,2);assert.equal(h.requests[1].aborts,undefined);
 assert.equal(h.transport.activeCount(),1);h.success(h.requests[1],{});
});

test('duplicate pre-end events cannot replace the first result; cancellation discards it',()=>{
 const h=harness(),out=[];
 h.transport.request('',{},null,(e,d)=>out.push([e,d]));
 const xhr=h.requests[0];xhr.status=200;xhr.responseText='{"value":1}';xhr.onload();
 xhr.responseText='{"value":2}';xhr.onload();xhr.onerror();xhr.onloadend();
 assert.deepEqual(out,[[null,{value:1}]]);
 const handle=h.transport.request('',{},null,(e,d)=>out.push([e,d]));
 const second=h.requests[1];second.status=200;second.responseText='{"private":true}';second.onload();
 handle.cancel();second.onloadend();
 assert.equal(out[1][0].code,'XTREAM_TRANSPORT_CANCELLED');assert.equal(out[1][1],undefined);
});

test('synchronous timer cancellation before send and synchronous abort end are safe',()=>{
 let xhr,cleared=false,result;
 const t=Lifecycle.create({
  createRequest(){return xhr={send(){assert.fail('cancelled before send');},abort(){this.onabort();this.onloadend();}};},
  setTimeout(fn){fn();return 5;},clearTimeout(){cleared=true;}
 });
 t.request('',{},null,e=>{result=e;});
 assert.equal(result.code,'XTREAM_TRANSPORT_TIMEOUT');
 assert.equal(t.activeCount(),0);assert.equal(cleared,true);
});

test('six missing endings prevent new adapter work until confirmed reconciliation',async()=>{
 const h=harness(),adapter=Adapter.create({credentials:credentials(),transport:h.transport});
 const connect=call(adapter,'connect');
 h.success(h.requests[0],fixture(''));
 assert.equal(h.transport.activeCount(),6);
 adapter.cancel();assert.equal((await connect).status,'cancelled');
 h.transport.cancelAll();
 assert.equal(h.transport.activeCount(),6);
 const rejected=await call(adapter,'connect');
 assert.equal(rejected.status,'error');assert.equal(h.requests.length,7);
 h.requests.slice(1).forEach(xhr=>xhr.onloadend());
 assert.equal(h.transport.activeCount(),0);
 const retry=call(adapter,'connect');
 h.success(h.requests[7],fixture(''));
 h.requests.slice(8).forEach(xhr=>h.success(xhr,fixture(xhr.action)));
 assert.equal((await retry).status,'complete');assert.equal(h.transport.activeCount(),0);
});

test('failed and cancelled refresh retains committed data and reconciles slots only after end',async()=>{
 const h=harness(),adapter=await connected(h);
 const generation=adapter.snapshot().generation;
 const refresh=call(adapter,'refresh','live');
 const [a,b]=h.requests.slice(-2);
 h.error(a);assert.equal((await refresh).status,'error');
 assert.equal(adapter.snapshot().generation,generation);
 assert.equal((await call(adapter,'listTitles','live',{})).items[0].name,'Original');
 assert.equal(h.transport.activeCount(),1);
 h.success(b,fixture(b.action));assert.equal(h.transport.activeCount(),0);
 const refresh2=call(adapter,'refresh','live'),late=h.requests.slice(-2);
 assert.equal(adapter.cancelRefresh(),true);assert.equal((await refresh2).status,'cancelled');
 h.transport.cancelAll();assert.equal(h.transport.activeCount(),2);
 late.forEach(xhr=>{xhr.onabort();xhr.onloadend();});
 assert.equal(h.transport.activeCount(),0);assert.equal(adapter.snapshot().generation,generation);
 assert.equal((await call(adapter,'listTitles','live',{})).items[0].name,'Original');
});

test('logout and source changes fence late requests without freeing unconfirmed slots',async()=>{
 for(const transition of ['logout','source']){
  const h=harness(),adapter=await connected(h);
  const pending=call(adapter,'refresh','live'),late=h.requests.slice(-2);
  if(transition==='logout')await call(adapter,'logout');
  else assert.equal(adapter.setSource('two'),true);
  assert.equal((await pending).status,transition==='logout'?'cancelled':'stale');
  h.transport.cancelAll();assert.equal(h.transport.activeCount(),2);
  late.forEach(xhr=>{xhr.status=200;xhr.responseText=JSON.stringify(fixture(xhr.action));xhr.onload();xhr.onloadend();});
  assert.equal(h.transport.activeCount(),0);assert.equal(adapter.snapshot().ready,false);
 }
});
