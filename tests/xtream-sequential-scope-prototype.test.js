'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');
const Api=require('../js/xtream-fetch-api-transport.js');
const Prototype=require('./helpers/xtream-sequential-scope-prototype.js');
const base='https://synthetic.invalid', secret={host:base,user:'fictional',pass:'fictional'};
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function scope(type,name){
 return {categories:[{category_id:'1',category_name:'Group'}],
  titles:[{[type==='series'?'series_id':'stream_id']:'1',category_id:'1',name}]};
}
function harness(initial){
 const calls=[],timers=[];
 const lifecycle=Lifecycle.create({baseUrl:base,URL,maxRequests:1,timeoutMs:100,
  setTimeout(fn){const t={fn};timers.push(t);return t;},clearTimeout(t){t.cleared=true;},
  fetch(url,init){const fetch=deferred(),body=deferred();calls.push({action:new URL(url).searchParams.get('action'),fetch,body,init});return fetch.promise;}});
 const transport=Api.create({baseUrl:base,URL,lifecycle});
 const model=Prototype.create({transport,secret,initial});
 function resolveFetch(i){calls[i].fetch.resolve({status:200,headers:{get(){return null;}},text(){return calls[i].body.promise;}});}
 function resolveBody(i,payload){calls[i].body.resolve(JSON.stringify(payload));}
 async function settle(){for(let i=0;i<5;i++)await Promise.resolve();}
 return {calls,timers,lifecycle,model,resolveFetch,resolveBody,settle};
}
function initial(){return {live:scope('live','Old live'),movies:scope('movies','Old movie'),series:scope('series','Old series')};}

test('one scope publishes atomically only after each terminal body, preserving old search meanwhile',async()=>{
 for(const [type,categoryAction,titleAction] of [['live','get_live_categories','get_live_streams'],
  ['movies','get_vod_categories','get_vod_streams'],['series','get_series_categories','get_series']]){
  const h=harness(initial()),out=[];h.model.refresh(type,r=>out.push(r));
  assert.deepEqual(h.calls.map(x=>x.action),[categoryAction]);
  h.resolveFetch(0);await h.settle();
  assert.equal(h.lifecycle.activeCount(),1);assert.equal(h.calls.length,1);
  assert.equal(h.model.search('Old').items.length,3);
  h.resolveBody(0,scope(type,'New').categories);await h.settle();
  assert.deepEqual(h.calls.map(x=>x.action),[categoryAction,titleAction]);
  assert.equal(h.model.snapshot().generation,0);assert.equal(h.model.search('Old').items.length,3);
  h.resolveFetch(1);await h.settle();assert.equal(h.lifecycle.activeCount(),1);
  h.resolveBody(1,scope(type,'New').titles);await h.settle();
  assert.deepEqual(out,[{status:'complete',generation:1}]);
  assert.equal(h.model.search('Old').items.length,2);assert.equal(h.model.search('New').items.length,1);
  assert.equal(h.model.search('New').complete,true);
  assert(h.calls.every(x=>x.init.redirect==='error'&&x.init.credentials==='omit'));
 }
});

test('missing or invalid scopes never imply complete search and invalid replacement preserves old data',async()=>{
 const h=harness({live:scope('live','Old')});assert.equal(h.model.search('Old').complete,false);
 const out=[];h.model.refresh('live',r=>out.push(r));
 h.resolveFetch(0);await h.settle();h.resolveBody(0,scope('live','New').categories);await h.settle();
 h.resolveFetch(1);await h.settle();h.resolveBody(1,[{stream_id:'1',name:'New',category_id:'unknown'}]);await h.settle();
 assert.deepEqual(out,[{status:'error',code:'INVALID'}]);assert.equal(h.model.snapshot().generation,0);
 assert.deepEqual(h.model.search('Old').items,['Old']);assert.equal(h.model.search('Old').complete,false);
});

test('cancel, logout and timeout fence late responses and hold slots until body end',async()=>{
 for(const transition of ['cancel','logout','timeout']){
  const h=harness(initial()),out=[];h.model.refresh('live',r=>out.push(r));
  h.resolveFetch(0);await h.settle();
  if(transition==='timeout')h.timers[0].fn();else h.model[transition]();
  assert.equal(h.lifecycle.activeCount(),1);assert.equal(h.calls.length,1);
  if(transition!=='logout'){
   h.model.refresh('live',r=>out.push(r));assert.equal(out[1].code,'BUSY');
   assert.equal(h.model.search('Old').items.length,3);
  }else assert.equal(h.model.search('Old').complete,false);
  h.resolveBody(0,scope('live','New').categories);await h.settle();
  assert.equal(h.lifecycle.activeCount(),0);assert.equal(h.calls.length,1);
  assert.equal(out[0].code,transition==='timeout'?'XTREAM_FETCH_TIMEOUT':transition==='cancel'?'CANCELLED':'LOGOUT');
  assert.equal(h.model.search('New').items.length,0);
 }
});

test('oversize and rejected bodies do not publish or start the next request',async()=>{
 for(const mode of ['oversize','reject']){
  const h=harness(initial()),out=[];h.model.refresh('live',r=>out.push(r));
  h.resolveFetch(0);await h.settle();
  if(mode==='oversize')h.calls[0].body.resolve('x'.repeat(2097153));
  else h.calls[0].body.reject(new Error('synthetic secret'));
  await h.settle();
  assert.equal(out[0].code,mode==='oversize'?'XTREAM_FETCH_TOO_LARGE':'FETCH_ERROR');
  assert.equal(h.calls.length,1);assert.equal(h.model.snapshot().generation,0);
  assert.equal(h.model.search('Old').items.length,3);
  assert(!JSON.stringify(out).includes('secret'));
 }
});

test('timeout on pending fetch or cancel on title body fences late settlement and permits explicit retry',async()=>{
 for(const phase of ['fetch','title']){
  const h=harness(initial()),out=[];h.model.refresh('series',r=>out.push(r));
  if(phase==='title'){
   h.resolveFetch(0);await h.settle();h.resolveBody(0,scope('series','New').categories);await h.settle();
   h.resolveFetch(1);await h.settle();h.model.cancel();
   h.resolveBody(1,scope('series','New').titles);
  }else{
   h.timers[0].fn();h.resolveFetch(0);await h.settle();
   assert.equal(h.lifecycle.activeCount(),1);
   h.resolveBody(0,scope('series','New').categories);
  }
  await h.settle();
  assert.equal(h.lifecycle.activeCount(),0);assert.equal(h.model.snapshot().generation,0);
  assert.equal(h.model.search('Old').items.length,3);assert.equal(out.length,1);
  const count=h.calls.length;h.model.refresh('series',r=>out.push(r));
  assert.equal(h.calls.length,count+1);assert.equal(h.calls[count].action,'get_series_categories');
  h.model.cancel();
 }
});
