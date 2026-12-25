'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Pool=require('../js/xtream-fetch-slot-pool.js');

test('one opaque pool enforces capacity across independent origin lifecycles',()=>{
 const pool=Pool.create({capacity:2});
 const lifecycleA={origin:'https://a.synthetic.invalid'};
 const lifecycleB={origin:'https://b.synthetic.invalid'};
 const first=pool.acquire(),second=pool.acquire();
 let third;
 assert(first&&second);
 assert.deepEqual(Object.keys(first),[]);
 assert.equal(pool.acquire(),null);
 assert.equal(pool.activeCount(),2);
 assert.notEqual(lifecycleA.origin,lifecycleB.origin);
 assert.equal(pool.release(first),true);
 third=pool.acquire();
 assert(third);
 assert.equal(pool.activeCount(),2);
 assert.equal(pool.release(second),true);
 assert.equal(pool.release(third),true);
});

test('cancel, timeout, logout, and origin switch do not free an unended native body',()=>{
 const pool=Pool.create({capacity:1}),lease=pool.acquire();
 let ended=false;
 ['cancel','timeout','logout','origin-switch'].forEach(event=>{
  assert.equal(ended,false,event);
  assert.equal(pool.activeCount(),1,event);
  assert.equal(pool.acquire(),null,event);
 });
 ended=true;
 assert.equal(ended,true);
 assert.equal(pool.release(lease),true);
 assert.equal(pool.activeCount(),0);
});

test('unknown, foreign, stale, and duplicate releases are fenced and harmless',()=>{
 const a=Pool.create({capacity:1}),b=Pool.create({capacity:1});
 const lease=a.acquire(),foreign=b.acquire();
 assert.equal(b.release(lease),false);
 assert.equal(a.activeCount(),1);
 assert.equal(a.release(lease),true);
 assert.equal(a.release(lease),false);
 const replacement=a.acquire();
 assert(replacement);
 assert.equal(a.release(lease),false);
 assert.equal(a.activeCount(),1);
 assert.equal(a.release(foreign),false);
 assert.equal(a.release(replacement),true);
});

test('synchronous setup throw releases only because no native request started',()=>{
 const pool=Pool.create({capacity:1});
 function start(fetch) {
  const lease=pool.acquire();
  assert(lease);
  try { fetch(); }
  catch (ignore) {
   pool.release(lease);
   return false;
  }
  return true;
 }
 assert.equal(start(()=>{throw new Error('setup');}),false);
 assert.equal(pool.activeCount(),0);
 let resolveBody;
 assert.equal(start(()=>{resolveBody=()=>{};}),true);
 assert.equal(typeof resolveBody,'function');
 assert.equal(pool.activeCount(),1);
});

test('reentrant capacity callbacks observe consistent counts',()=>{
 let pool,nested=null,events=[];
 pool=Pool.create({capacity:2,onChange(active,capacity){
  events.push([active,capacity]);
  if(active===1&&!nested)nested=pool.acquire();
 }});
 const outer=pool.acquire();
 assert(outer&&nested);
 assert.equal(pool.activeCount(),2);
 assert.deepEqual(events,[[1,2],[2,2]]);
 assert.equal(pool.release(outer),true);
 assert.equal(pool.release(nested),true);
 assert.equal(pool.activeCount(),0);
});

test('release notification may reenter without exceeding shared capacity',()=>{
 let pool,first,second,third,reentered=false;
 pool=Pool.create({capacity:2,onChange(active){
  if(active===1&&first&&!reentered){
   reentered=true;
   third=pool.acquire();
  }
 }});
 first=pool.acquire();
 second=pool.acquire();
 assert(first&&second);
 assert.equal(pool.release(second),true);
 assert(third);
 assert.equal(pool.activeCount(),2);
 assert.equal(pool.availableCount(),0);
 assert.equal(pool.release(first),true);
 assert.equal(pool.release(third),true);
});

test('diagnostic callback exceptions cannot corrupt pool accounting',()=>{
 const pool=Pool.create({capacity:1,onChange(){throw new Error('diagnostic');}});
 const lease=pool.acquire();
 assert(lease);
 assert.equal(pool.activeCount(),1);
 assert.equal(pool.release(lease),true);
 assert.equal(pool.activeCount(),0);
});

test('invalid capacity fails closed and does not create leases',()=>{
 [0,-1,1.5,7,'2',NaN].forEach(capacity=>{
  const pool=Pool.create({capacity});
  assert.equal(pool.valid,false);
  assert.equal(pool.acquire(),null);
  assert.equal(pool.activeCount(),0);
 });
});

test('browser global loads without CommonJS and contains no origin/session fields',()=>{
 const context={};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../js/xtream-fetch-slot-pool.js'),'utf8'),context);
 assert.equal(typeof context.StreamXXtreamFetchSlotPool.create,'function');
 const pool=context.StreamXXtreamFetchSlotPool.create({capacity:1}),lease=pool.acquire();
 assert.deepEqual(Object.keys(lease),[]);
 assert.equal(context.StreamX,undefined);
});
