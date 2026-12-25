'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Provider=require('./helpers/xtream-category-synthetic-provider.js');
const Probe=require('./helpers/xtream-category-capability-prototype.js');

function data(){
 const out={};
 for(const type of ['live','movies','series']){
  const key=type==='series'?'series_id':'stream_id';
  out[type]={categories:[{category_id:'1',category_name:'One'},{category_id:'2',category_name:'Two'}],
   titles:[{[key]:'a',category_id:'1',name:'A'},{[key]:'b',category_id:'2',name:'B'}]};
 }
 return out;
}
async function settle(){for(let i=0;i<8;i++)await Promise.resolve();}
async function run(type,config={},ref=true){
 const expected=data(),provider=Provider.create({data:expected,...config});
 const probe=Probe.create({lifecycle:provider.lifecycle,reference:ref?expected:null,generation:7,oldGeneration:{live:[{name:'Old live'}]}});
 const result=new Promise(resolve=>probe.probe(type,resolve));
 return {result:await result,probe,provider};
}

test('supported filter matches only synthetic reference for each scope and never claims global completeness',async()=>{
 for(const type of ['live','movies','series']){
  const h=await run(type);
  assert.equal(h.result.status,'synthetic-reference-match');assert.equal(h.result.complete,false);
  assert.deepEqual(h.probe.snapshot(),{generation:7,complete:false});
  assert.deepEqual(h.probe.oldNames('live'),['Old live']);
  assert.equal(h.provider.calls.length,3);
  assert(h.provider.calls.every(c=>c.init.redirect==='error'&&c.init.credentials==='omit'));
  const noReference=await run(type,{},false);
  assert.equal(noReference.result.status,'unproven');assert.equal(noReference.result.complete,false);
 }
});

test('ignored filter, wrong category, duplicate category or overlapping title fail closed',async()=>{
 for(const mode of ['ignored','wrong','duplicate-category','overlap']){
  const expected=data(),type='live';
  const h=await run(type,{mutate({kind,category,items,revision}){
   if(mode==='ignored'&&kind==='titles')items=expected.live.titles.slice();
   if(mode==='wrong'&&kind==='titles'&&category==='1')items=[{...items[0],category_id:'2'}];
   if(mode==='duplicate-category'&&kind==='categories')items.push(items[0]);
   if(mode==='overlap'&&kind==='titles'&&category==='2')items=[{...expected.live.titles[0],category_id:'2'}];
   return {items,revision};
  }});
  assert.equal(h.result.status,'invalid',mode);assert.equal(h.result.complete,false);
  assert.equal(h.probe.snapshot().generation,7);
  assert.deepEqual(h.probe.oldNames('live'),['Old live']);
 }
});

test('missing categories, missing titles, silent mutation and unclassified titles are not complete',async()=>{
 for(const mode of ['missing-category','missing-title','unclassified','silent-mutation']){
  const expected=data();
  if(mode==='unclassified')expected.live.titles.push({stream_id:'u',name:'Unclassified',category_id:''});
  const provider=Provider.create({data:expected,mutate({kind,category,items,revision}){
   if(mode==='missing-category'&&kind==='categories')items=items.slice(0,1);
   if(mode==='missing-title'&&kind==='titles'&&category==='2')items=[];
   if(mode==='silent-mutation'&&kind==='titles'&&category==='2')items=[{...items[0],name:'Changed'}];
   return {items,revision};
  }});
  const probe=Probe.create({lifecycle:provider.lifecycle,reference:expected,generation:7,oldGeneration:{live:[{name:'Old live'}]}});
  const result=await new Promise(resolve=>probe.probe('live',resolve));
  assert.equal(result.status,'unproven',mode);assert.equal(result.complete,false);
  assert.equal(probe.snapshot().generation,7);
  assert.deepEqual(probe.oldNames('live'),['Old live']);
 }
});

test('oversized category count is bounded and does not request titles',async()=>{
 const h=await run('live',{mutate({kind,items,revision}){
  if(kind==='categories')items=Array.from({length:101},(_,i)=>({category_id:String(i),category_name:'Group'}));
  return {items,revision};
 }});
 assert.equal(h.result.status,'limit');assert.equal(h.provider.calls.length,1);
 assert.deepEqual(h.probe.oldNames('live'),['Old live']);
});

test('changing synthetic revision and oversized category fail without replacing old generation',async()=>{
 for(const mode of ['changed','oversize']){
  const h=await run('movies',{mutate({kind,items,revision}){
   if(mode==='changed'&&kind==='titles')revision='synthetic-revision-2';
   if(mode==='oversize'&&kind==='titles')items=[{stream_id:'1',category_id:'1',name:'x'.repeat(2097153)}];
   return {items,revision};
  }});
  assert.equal(h.result.status,mode==='changed'?'changed':'oversize');
  assert.equal(h.probe.snapshot().generation,7);
  assert.deepEqual(h.probe.oldNames('live'),['Old live']);
  assert.equal(h.result.complete,false);
 }
});

test('cancel, logout and timeout retain slot until late category body terminates',async()=>{
 for(const mode of ['cancel','logout','timeout']){
  const expected=data(),provider=Provider.create({data:expected,hold:({kind})=>kind==='titles'});
  const probe=Probe.create({lifecycle:provider.lifecycle,reference:expected,generation:7,oldGeneration:{live:[{name:'Old live'}]}}),results=[];
  probe.probe('series',x=>results.push(x));await settle();
  assert.equal(provider.pending.length,1);assert.equal(provider.lifecycle.activeCount(),1);
  if(mode==='timeout')provider.timers[1].fn();else probe[mode]();
  assert.equal(results[0].status,mode==='cancel'?'cancelled':mode);
  assert.equal(provider.lifecycle.activeCount(),1);
  probe.probe('series',x=>results.push(x));
  assert.equal(results[1].status,mode==='logout'?'unavailable':'busy');
  provider.release();await settle();
  assert.equal(provider.lifecycle.activeCount(),0);assert.equal(provider.calls.length,2);
  assert.deepEqual(probe.snapshot(),{generation:7,complete:false});
  assert.deepEqual(probe.oldNames('live'),['Old live']);
  assert.equal(results.length,2);
 }
});
