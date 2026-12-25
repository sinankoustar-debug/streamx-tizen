'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');

function deferred() {
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
function harness(options={}) {
 const calls=[],timers=[];
 const lifecycleOptions={
  baseUrl:options.baseUrl||'https://synthetic.invalid:8443/api',
  allowHttp:options.allowHttp===true,URL,timeoutMs:options.timeoutMs||100,
  maxRequests:options.maxRequests||1,
  fetch(url,init){const call={url,init,fetch:deferred()};calls.push(call);return call.fetch.promise;},
  setTimeout(fn){const timer={fn};timers.push(timer);return timer;},
  clearTimeout(timer){timer.cleared=true;}
 };
 if(options.maxResponseChars!==undefined)lifecycleOptions.maxResponseChars=options.maxResponseChars;
 const lifecycle=Lifecycle.create(lifecycleOptions);
 return {lifecycle,calls,timers};
}
function response(body,status=200,headers={}) {
 return {status,headers:{get(name){return headers[name]||null;}},text(){return body.promise;}};
}
function ok(text='{"ok":true}') {
 const body=deferred();
 return {body,response:response(body),finish(){body.resolve(text);}};
}

test('success keeps slot until body completion and uses fail-closed Fetch options',async()=>{
 const h=harness(),out=[],pending=ok();
 h.lifecycle.request('https://synthetic.invalid:8443/player_api.php?user=fictional&token=fictional',
  (error,data)=>out.push([error,data]));
 assert.equal(h.calls[0].init.redirect,'error');
 assert.equal(h.calls[0].init.credentials,'omit');
 assert.equal(h.lifecycle.activeCount(),1);
 h.calls[0].fetch.resolve(pending.response);
 await Promise.resolve();
 assert.equal(h.lifecycle.activeCount(),1);
 assert.deepEqual(out,[]);
 pending.finish();
 await Promise.resolve();await Promise.resolve();
 assert.equal(h.lifecycle.activeCount(),0);
 assert.deepEqual(out,[[null,{ok:true}]]);
});

test('fetch rejection and body rejection free slots with fixed secret-free errors',async()=>{
 const h=harness(),out=[];
 h.lifecycle.request('https://synthetic.invalid:8443/api?token=fictional',error=>out.push(error));
 h.calls[0].fetch.reject(new Error('fictional-secret response URL'));
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out,[{code:'XTREAM_FETCH_FAILED'}]);
 assert.equal(h.lifecycle.activeCount(),0);

 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 const body=deferred();
 h.calls[1].fetch.resolve(response(body));
 await Promise.resolve();
 body.reject(new Error('fictional-secret'));
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out[1],{code:'XTREAM_FETCH_FAILED'});
 assert(!JSON.stringify(out).includes('fictional-secret'));
 assert.equal(h.lifecycle.activeCount(),0);
});

test('timeout reports to caller but holds slot until a late body reaches terminal state',async()=>{
 const h=harness(),out=[],pending=ok();
 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 h.calls[0].fetch.resolve(pending.response);
 await Promise.resolve();
 h.timers[0].fn();
 assert.deepEqual(out,[{code:'XTREAM_FETCH_TIMEOUT'}]);
 assert.equal(h.lifecycle.activeCount(),1);
 assert.equal(h.timers[0].cleared,true);
 pending.finish();
 await Promise.resolve();await Promise.resolve();
 assert.equal(h.lifecycle.activeCount(),0);
 assert.deepEqual(out,[{code:'XTREAM_FETCH_TIMEOUT'}]);
});

test('cancel is caller-side only; full slots stay busy until the fetch promise terminates',async()=>{
 const h=harness(),out=[];
 const handle=h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 assert.equal(h.lifecycle.activeCount(),1);
 handle.cancel();
 assert.deepEqual(out,[{code:'XTREAM_FETCH_CANCELLED'}]);
 assert.equal(h.lifecycle.activeCount(),1);
 h.lifecycle.request('https://synthetic.invalid:8443/second',error=>out.push(error));
 assert.deepEqual(out[1],{code:'XTREAM_FETCH_BUSY'});
 h.calls[0].fetch.reject(new Error('fictional'));
 await Promise.resolve();await Promise.resolve();
 assert.equal(h.lifecycle.activeCount(),0);
 assert.deepEqual(out,[{code:'XTREAM_FETCH_CANCELLED'},{code:'XTREAM_FETCH_BUSY'}]);
});

test('missing Fetch or body terminal completion fails closed after caller timeout',async()=>{
 const h=harness(),out=[];
 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 h.calls[0].fetch.resolve({status:200,text(){return {then(){}};}});
 await Promise.resolve();
 h.timers[0].fn();
 assert.deepEqual(out,[{code:'XTREAM_FETCH_TIMEOUT'}]);
 assert.equal(h.lifecycle.activeCount(),1);
 h.lifecycle.request('https://synthetic.invalid:8443/second',error=>out.push(error));
 assert.deepEqual(out[1],{code:'XTREAM_FETCH_BUSY'});
});

test('HTTP status, malformed JSON and bounded response size settle only after body completion',async()=>{
 const h=harness({maxResponseChars:8}),out=[];
 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 const http=ok('private');
 h.calls[0].fetch.resolve(response(http.body,503));
 await Promise.resolve();http.finish();await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out[0],{code:'XTREAM_FETCH_HTTP'});

 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 const malformed=ok('{bad');
 h.calls[1].fetch.resolve(malformed.response);
 await Promise.resolve();malformed.finish();await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out[1],{code:'XTREAM_FETCH_RESPONSE'});

 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 const large=ok('{"larger":true}');
 h.calls[2].fetch.resolve(large.response);
 await Promise.resolve();large.finish();await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out[2],{code:'XTREAM_FETCH_TOO_LARGE'});
 assert.equal(h.lifecycle.activeCount(),0);
 assert(!JSON.stringify(out).includes('private'));
});

test('oversized late body reports a fixed error and releases its slot only at body termination',async()=>{
 const h=harness({maxResponseChars:8}),out=[];
 h.lifecycle.request('https://synthetic.invalid:8443/api?token=fictional',error=>out.push(error));
 const large=ok('{"larger":true}');
 h.calls[0].fetch.resolve(large.response);
 await Promise.resolve();
 assert.equal(h.lifecycle.activeCount(),1);
 h.lifecycle.request('https://synthetic.invalid:8443/second',error=>out.push(error));
 assert.deepEqual(out,[{code:'XTREAM_FETCH_BUSY'}]);
 assert.equal(h.lifecycle.activeCount(),1);
 large.finish();
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out,[{code:'XTREAM_FETCH_BUSY'},{code:'XTREAM_FETCH_TOO_LARGE'}]);
 assert.equal(h.lifecycle.activeCount(),0);
 assert(!JSON.stringify(out).includes('fictional'));
});

test('response budget counts UTF-16 code units after text completion while Content-Length is compared as bytes',async()=>{
 const text=JSON.stringify('😀'.repeat(49));
 assert.equal(text.length,100);
 assert.equal(Buffer.byteLength(text,'utf8'),198);

 const withoutHeader=harness({maxResponseChars:100}),accepted=[];
 withoutHeader.lifecycle.request('https://synthetic.invalid:8443/api',(error,data)=>accepted.push([error,data]));
 const acceptedBody=ok(text);
 withoutHeader.calls[0].fetch.resolve(response(acceptedBody.body));
 await Promise.resolve();
 acceptedBody.finish();
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(accepted,[[null,'😀'.repeat(49)]]);
 assert.equal(withoutHeader.lifecycle.activeCount(),0);

 const withByteHeader=harness({maxResponseChars:100}),rejected=[];
 withByteHeader.lifecycle.request('https://synthetic.invalid:8443/api',error=>rejected.push(error));
 const rejectedBody=ok(text);
 withByteHeader.calls[0].fetch.resolve(response(rejectedBody.body,200,{'content-length':'198'}));
 await Promise.resolve();
 rejectedBody.finish();
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(rejected,[{code:'XTREAM_FETCH_TOO_LARGE'}]);
 assert.equal(withByteHeader.lifecycle.activeCount(),0);
});

test('default response budget is exactly 2 Mi UTF-16 code units',async()=>{
 const h=harness(),out=[],limit=2097152;
 const exact=JSON.stringify('a'.repeat(limit-2));
 assert.equal(exact.length,limit);
 h.lifecycle.request('https://synthetic.invalid:8443/api',(error,data)=>out.push([error,data]));
 const exactBody=ok(exact);
 h.calls[0].fetch.resolve(response(exactBody.body));
 await Promise.resolve();
 exactBody.finish();
 await Promise.resolve();await Promise.resolve();
 assert.equal(out[0][0],null);
 assert.equal(out[0][1].length,limit-2);

 h.lifecycle.request('https://synthetic.invalid:8443/api',error=>out.push(error));
 const over=ok(JSON.stringify('a'.repeat(limit-1)));
 h.calls[1].fetch.resolve(response(over.body));
 await Promise.resolve();
 over.finish();
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(out[1],{code:'XTREAM_FETCH_TOO_LARGE'});
 assert.equal(h.lifecycle.activeCount(),0);
});

test('URL scheme, authority, origin, and explicit HTTP consent are validated before fetch',()=>{
 const h=harness(),out=[];
 for(const url of [
  'http://synthetic.invalid:8443/api',
  'https://user@synthetic.invalid:8443/api',
  'https://synthetic.invalid:9443/api',
  'https://elsewhere.invalid:8443/api',
  'file:///etc/passwd',
  'https://synthetic.invalid:8443/api#fragment'
 ])h.lifecycle.request(url,error=>out.push(error));
 assert.equal(h.calls.length,0);
 assert(out.every(error=>error.code==='XTREAM_FETCH_URL'));
 const http=harness({baseUrl:'http://127.0.0.1:8123/api',allowHttp:true});
 http.lifecycle.request('http://127.0.0.1:8123/api?user=fictional',()=>{});
 assert.equal(http.calls.length,1);
 assert.equal(http.calls[0].url,'http://127.0.0.1:8123/api?user=fictional');
});
