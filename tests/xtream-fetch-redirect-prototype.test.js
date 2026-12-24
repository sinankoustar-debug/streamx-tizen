'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const FetchPrototype=require('./helpers/xtream-fetch-redirect-prototype.js');

function listen(server) {
 return new Promise(function(resolve,reject){
  server.once('error',reject);
  server.listen(0,'127.0.0.1',function(){
   server.removeListener('error',reject);
   resolve('http://127.0.0.1:'+server.address().port);
  });
 });
}

function close(server) {
 return new Promise(function(resolve){server.close(resolve);});
}

test('isolated Fetch redirect policy rejects same- and cross-origin redirects before target requests',async function(t){
 let targetHits=0,sameOriginHits=0;
 const target=http.createServer(function(req,res){
  targetHits++;
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end('{"followed":true}');
 });
 const targetOrigin=await listen(target);
 t.after(function(){return close(target);});

 const originalRequests=[];
 const original=http.createServer(function(req,res){
  originalRequests.push(req.url);
  if(req.url.indexOf('/target')===0){
   sameOriginHits++;
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end('{"followed":true}');
   return;
  }
  if(req.url.indexOf('/ok')===0){
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end('{"ok":true}');
   return;
  }
  const status=Number(req.url.slice(req.url.indexOf('-')+1,req.url.indexOf('-')+4));
  const crossOrigin=req.url.indexOf('/cross-')===0;
  const location=crossOrigin?targetOrigin+'/target':'/target';
  res.writeHead(status,{Location:location});
  res.end();
 });
 const originalOrigin=await listen(original);
 t.after(function(){return close(original);});

 let options;
 function fetchWithPolicy(url,init) {
  options=init;
  return fetch(url,init);
 }
 const success=await FetchPrototype.request(fetchWithPolicy,originalOrigin+'/ok');
 assert.deepEqual(await success.json(),{ok:true});
 assert.deepEqual(options,{method:'GET',credentials:'omit',redirect:'error'});

 for(const path of ['/same-301','/same-302','/same-303','/cross-307','/cross-308']){
  await assert.rejects(FetchPrototype.request(
   fetchWithPolicy,
   originalOrigin+'/'+path+'?user=fictional&pass=fictional'
  ));
 }
 assert.equal(originalRequests.length,6);
 assert(originalRequests.slice(1).every(function(url){
  return url.indexOf('user=fictional&pass=fictional')>=0;
 }));
 assert.equal(sameOriginHits,0);
 assert.equal(targetHits,0);
});
