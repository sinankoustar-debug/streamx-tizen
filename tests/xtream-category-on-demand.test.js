'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Lifecycle=require('../js/xtream-fetch-lifecycle.js');
const Cache=require('../js/xtream-category-ram-cache.js');
const OnDemand=require('../js/xtream-category-on-demand.js');
const ROOT=require('node:path').resolve(__dirname,'..');

const TOTALS={live:[20530,175],movies:[10977,41],series:[2692,27]};

function fixture(){
 const result={};
 for(const [scope,shape] of Object.entries(TOTALS)){
  const [total,categoryCount]=shape,key=scope==='series'?'series_id':'stream_id';
  const categories=Array.from({length:categoryCount},(_,index)=>({
   category_id:String(index+1),category_name:scope+' group '+(index+1)
  }));
  const firstSize=Math.floor(total/4),remaining=total-firstSize;
  const sizes=categories.map((_,index)=>index===0?firstSize:
   Math.floor(remaining/(categoryCount-1)));
  let assigned=sizes.reduce((sum,size)=>sum+size,0);
  sizes[sizes.length-1]+=total-assigned;
  let nextId=0;
  const titles=[];
  sizes.forEach((size,index)=>{
   for(let i=0;i<size;i++){
    nextId++;
    titles.push({
     [key]:scope+'-'+nextId,category_id:categories[index].category_id,
     name:scope+' synthetic title '+nextId,stream_icon:'https://synthetic.invalid/icon.png',
     rating:4.2,custom_sid:'synthetic'
    });
   }
  });
  result[scope]={categories,titles};
 }
 return result;
}

function provider(data,options={}){
 const calls=[],timers=[],pending=[];
 const lifecycle=Lifecycle.create({
  baseUrl:'https://synthetic.invalid',URL,maxRequests:1,timeoutMs:10000,
  setTimeout(fn){const timer={fn};timers.push(timer);return timer;},
  clearTimeout(timer){timer.cleared=true;},
  fetch(url,init){
   const parsed=new URL(url),scope=parsed.searchParams.get('scope');
   const kind=parsed.searchParams.get('kind'),category=parsed.searchParams.get('category_id');
   calls.push({scope,kind,category,init});
   let items=kind==='categories'?data[scope].categories:
    data[scope].titles.filter(item=>item.category_id===category);
   if(options.response)items=options.response({scope,kind,category,items:items.slice(),call:calls.length});
   if(options.fail&&options.fail({scope,kind,category,call:calls.length}))
    return Promise.reject(new Error('synthetic failure'));
   const body=JSON.stringify(items);
   return Promise.resolve({status:200,headers:{get(){return null;}},text(){
    if(options.hold&&options.hold({scope,kind,category,call:calls.length}))
     return new Promise(resolve=>pending.push(()=>resolve(body)));
    return Promise.resolve(body);
   }});
  }
 });
 return {lifecycle,calls,timers,pending,release(){pending.splice(0).forEach(release=>release());}};
}

function createAdapter(data,settings={}){
 const service=provider(data,settings.provider||{});
 const cache=Cache.create({
  maxEntries:settings.maxEntries===undefined?16:settings.maxEntries,
  maxLogicalBytes:settings.maxLogicalBytes===undefined?8*1024*1024:settings.maxLogicalBytes
 });
 const urls=[];
 const adapter=OnDemand.create({
  lifecycle:service.lifecycle,cache,URL,baseUrl:'https://synthetic.invalid',
  sourceId:settings.sourceId||'synthetic-source-a',generation:settings.generation||1,
  maxCategoryItems:100000,maxCategories:1000,
  buildUrl(scope,categoryId,kind){
   let url;
   if(settings.httpUrl)url='http://synthetic.invalid/player_api.php';
   else {
    const query=new URLSearchParams({scope,kind});
    if(categoryId!==null)query.set('category_id',categoryId);
    url='https://synthetic.invalid/player_api.php?'+query.toString();
   }
   urls.push(url);
   return url;
  }
 });
 return {adapter,cache,service,urls};
}

function finalResult(adapter,method,...args){
 const force=typeof args[args.length-1]==='boolean'?args.pop():false;
 return new Promise(resolve=>{
  let lastLoading;
  adapter[method](...args,result=>{
   if(result.status==='loading'){lastLoading=result;return;}
   resolve({result,loading:lastLoading});
  },force);
 });
}

test('34,199 uneven synthetic titles and 243 categories load on demand only',async()=>{
 const data=fixture();
 assert.equal(Object.values(data).reduce((sum,scope)=>sum+scope.titles.length,0),34199);
 assert.equal(Object.values(data).reduce((sum,scope)=>sum+scope.categories.length,0),243);
 assert(data.live.titles.filter(item=>item.category_id==='1').length>
  data.live.titles.filter(item=>item.category_id==='2').length);
 const h=createAdapter(data);
 for(const scope of ['live','movies','series']){
  const loaded=await finalResult(h.adapter,'loadCategories',scope);
  assert.equal(loaded.result.status,'partial');
  assert.equal(loaded.result.complete,false);
  assert.equal(loaded.result.items.length,TOTALS[scope][1]);
 }
 assert.equal(h.service.calls.length,3);
 assert(h.service.calls.every(call=>call.kind==='categories'));
 for(const [scope,category] of [['live','1'],['movies','1'],['series','1']]){
  const loaded=await finalResult(h.adapter,'loadCategory',scope,category);
  assert.equal(loaded.result.status,'partial');
  assert.equal(loaded.result.complete,false);
  assert(loaded.result.items.length>0);
 }
 assert.equal(h.service.calls.length,6);
 assert(h.service.calls.every(call=>call.init.credentials==='omit'&&call.init.redirect==='error'));
 assert(h.urls.every(url=>url.indexOf('https://')===0));
}
);

test('category results are deduplicated but never marked complete',async()=>{
 const data=fixture();
 data.live.titles=[data.live.titles[0],{...data.live.titles[0]}];
 const h=createAdapter(data);
 const loaded=await finalResult(h.adapter,'loadCategory','live','1');
 assert.equal(loaded.result.status,'partial');
 assert.equal(loaded.result.complete,false);
 assert.equal(loaded.result.deduplicated,true);
 assert.equal(loaded.result.items.length,1);
 assert.equal(loaded.result.items[0].password,undefined);
 assert.equal(loaded.result.items[0].direct_source,undefined);
}
);

test('cache keys are stable and partitioned by source, scope, category and generation',()=>{
 const h=createAdapter(fixture());
 const liveOne=h.adapter.cacheKey('live','1','titles');
 assert.equal(h.adapter.cacheKey('live','1','titles'),liveOne);
 assert.notEqual(h.adapter.cacheKey('live','2','titles'),liveOne);
 assert.notEqual(h.adapter.cacheKey('movies','1','titles'),liveOne);
 assert.notEqual(h.adapter.cacheKey('live',null,'categories'),liveOne);
 h.adapter.setContext('synthetic-source-b',1);
 const otherSource=h.adapter.cacheKey('live','1','titles');
 assert.notEqual(otherSource,liveOne);
 h.adapter.setContext('synthetic-source-b',2);
 assert.notEqual(h.adapter.cacheKey('live','1','titles'),otherSource);
 assert(!liveOne.includes('https://'));
}
);

test('ignored category filters and the sampled Series 196/199 mismatch fail without publishing',async()=>{
 const small={
  live:{categories:[{category_id:'1',category_name:'One'},{category_id:'2',category_name:'Two'}],
   titles:[{stream_id:'live-1',category_id:'1',name:'One'},{stream_id:'live-2',category_id:'2',name:'Two'}]},
  movies:{categories:[],titles:[]},
  series:{categories:[{category_id:'1',category_name:'One'},{category_id:'2',category_name:'Two'}],
   titles:Array.from({length:199},(_,index)=>({
    series_id:'series-'+index,category_id:index<196?'1':'2',name:'Series '+index
   }))}
 };
 const ignoredAdapter=createAdapter(small,{provider:{response({scope,kind,items}){
  return kind==='titles'&&scope==='live'?small.live.titles:items;
 }}});
 const ignored=await finalResult(ignoredAdapter.adapter,'loadCategory','live','1');
 assert.equal(ignored.result.status,'error');
 assert.equal(ignored.result.complete,false);
 const h=createAdapter(small,{provider:{response({scope,kind,items}){
  return kind==='titles'&&scope==='series'?small.series.titles:items;
 }}});
 const mismatch=await finalResult(h.adapter,'loadCategory','series','1');
 assert.equal(small.series.titles.filter(item=>item.category_id==='1').length,196);
 assert.equal(mismatch.result.items.length,0);
 assert.equal(mismatch.result.status,'error');
 assert.equal(mismatch.result.complete,false);
 assert.equal(h.cache.get(h.adapter.cacheKey('series','1','titles')),null);
}
);

test('an oversized single category fails closed while preserving old cached rows as stale',async()=>{
 const data=fixture();
 const h=createAdapter(data);
 const first=await finalResult(h.adapter,'loadCategory','movies','1');
 const before=first.result.items;
 const replacement={};
 Object.keys(data).forEach(scope=>{
  replacement[scope]={categories:data[scope].categories,titles:data[scope].titles.slice()};
 });
 replacement.movies.titles[0]={...replacement.movies.titles[0],name:'x'.repeat(2097153)};
 const service=provider(replacement);
 const cache=h.cache;
 const adapter=OnDemand.create({
  lifecycle:service.lifecycle,cache,URL,baseUrl:'https://synthetic.invalid',
  sourceId:'synthetic-source-a',generation:1,maxCategoryItems:100000,maxCategories:1000,
  buildUrl(hScope,categoryId,kind){
   return 'https://synthetic.invalid/player_api.php?scope='+hScope+'&kind='+kind+
    (categoryId===null?'':'&category_id='+categoryId);
  }
 });
 const failed=await finalResult(adapter,'loadCategory','movies','1',true);
 assert.equal(failed.result.status,'oversize');
 assert.equal(failed.result.cacheState,'stale');
 assert.deepEqual(failed.result.items,before);
 assert.equal(cache.get(adapter.cacheKey('movies','1','titles')).status,'stale');
}
);

test('refresh failure keeps the prior category atomically and marks it stale',async()=>{
 const data=fixture();
 let fail=false;
 const h=createAdapter(data,{provider:{fail:()=>fail}});
 const first=await finalResult(h.adapter,'loadCategory','live','1');
 const before=first.result.items;
 fail=true;
 const failed=await finalResult(h.adapter,'loadCategory','live','1',true);
 assert.equal(failed.result.status,'error');
 assert.equal(failed.result.cacheState,'stale');
 assert.deepEqual(failed.result.items,before);
 assert.equal(h.cache.get(h.adapter.cacheKey('live','1','titles')).status,'stale');
}
);

test('LRU eviction respects the selected category and entry/byte budgets',async()=>{
 const data=fixture();
 const h=createAdapter(data,{maxEntries:2,maxLogicalBytes:2*1024*1024});
 await finalResult(h.adapter,'loadCategory','movies','1');
 await finalResult(h.adapter,'loadCategory','movies','2');
 h.adapter.select('movies','1');
 const first=h.adapter.cacheKey('movies','1','titles');
 const second=h.adapter.cacheKey('movies','2','titles');
 const third=h.adapter.cacheKey('movies','3','titles');
 const inserted=h.cache.put(third,{status:'partial',items:[{
  stream_id:'movie-three',category_id:'3',name:'Movie three'
 }]});
 assert.equal(inserted.stored,true);
 assert(h.cache.get(first));
 assert.equal(h.cache.get(second),null);
 assert(h.cache.get(third));
 assert(h.cache.stats().entries<=2);
 assert(h.cache.stats().logicalBytes<=2*1024*1024);
}
);

test('cache refuses an oversized replacement without evicting or corrupting prior entries',()=>{
 const cache=Cache.create({maxEntries:2,maxLogicalBytes:100});
 assert.equal(cache.put('old',{status:'partial',items:[{name:'ok'}]}).stored,true);
 const before=cache.get('old');
 const rejected=cache.put('large',{status:'partial',items:[{name:'x'.repeat(100)}]});
 assert.equal(rejected.stored,false);
 assert.equal(cache.stats().entries,1);
 assert.deepEqual(cache.get('old'),before);
}
);

test('invalid active keys cannot unprotect the selected entry for eviction',()=>{
 const cache=Cache.create({maxEntries:1,maxLogicalBytes:1024});
 assert.equal(cache.put('selected',{status:'partial',items:[{name:'selected'}]}).stored,true);
 assert.equal(cache.setActive('selected'),true);
 assert.equal(cache.setActive(''),false);
 assert.equal(cache.put('other',{status:'partial',items:[{name:'other'}]}).stored,false);
 assert(cache.get('selected'));
}
);

test('same-category callers share one Fetch but receive isolated partial snapshots',async()=>{
 const data=fixture();
 const h=createAdapter(data,{provider:{hold:({kind})=>kind==='titles'}});
 const results=[[],[]];
 h.adapter.loadCategory('series','1',value=>{
  if(value.status!=='loading'){results[0].push(value);if(value.items.length)value.items[0].name='caller mutation';}
 });
 h.adapter.loadCategory('series','1',value=>{
  if(value.status!=='loading')results[1].push(value);
 });
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(h.service.calls.length,1);
 assert.equal(h.service.pending.length,1);
 h.service.release();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(results[0].length,1);assert.equal(results[1].length,1);
 assert.equal(results[0][0].complete,false);assert.equal(results[1][0].complete,false);
 assert.equal(results[0][0].items[0].name,'caller mutation');
 assert.notEqual(results[1][0].items[0].name,'caller mutation');
 assert.equal(h.cache.stats().entries,1);
}
);

test('source/generation fencing and logout retain slots until body termination without retry',async()=>{
 const data=fixture();
 const h=createAdapter(data,{provider:{hold:({kind,call})=>kind==='titles'&&call===1}});
 const results=[];
 h.adapter.loadCategory('series','1',value=>results.push(value));
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(h.service.calls.length,1);
 assert.equal(h.service.pending.length,1);
 assert.equal(h.service.lifecycle.activeCount(),1);
 assert.equal(h.adapter.setContext('synthetic-source-b',2),true);
 assert.equal(results.at(-1).status,'cancelled');
 assert.equal(h.service.lifecycle.activeCount(),1);
 const blocked=await finalResult(h.adapter,'loadCategory','series','1');
 assert.equal(blocked.result.status,'error');
 assert.equal(blocked.result.errorCode,'XTREAM_FETCH_BUSY');
 assert.equal(h.service.calls.length,1);
 h.service.release();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(h.service.lifecycle.activeCount(),0);
 assert.equal(h.cache.get(h.adapter.cacheKey('series','1','titles')),null);
 const loaded=await finalResult(h.adapter,'loadCategory','series','1');
 assert.equal(loaded.result.status,'partial');
 h.adapter.logout();
 assert.equal(h.cache.stats().entries,0);
 const afterLogout=await finalResult(h.adapter,'loadCategories','live');
 assert.equal(afterLogout.result.status,'error');
}
);

test('Fetch timeout marks old rows stale and keeps the slot until the body terminates',async()=>{
 const data=fixture();
 const h=createAdapter(data);
 const first=await finalResult(h.adapter,'loadCategory','live','2');
 const before=first.result.items;
 const held=provider(data,{hold:({kind})=>kind==='titles'});
 const adapter=OnDemand.create({
  lifecycle:held.lifecycle,cache:h.cache,URL,baseUrl:'https://synthetic.invalid',
  sourceId:'synthetic-source-a',generation:1,maxCategoryItems:100000,maxCategories:1000,
  buildUrl(scope,categoryId,kind){
   return 'https://synthetic.invalid/player_api.php?scope='+scope+'&kind='+kind+
    (categoryId===null?'':'&category_id='+categoryId);
  }
 });
 const results=[];
 adapter.loadCategory('live','2',value=>results.push(value),true);
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(held.lifecycle.activeCount(),1);
 held.timers[0].fn();
 assert.equal(results.at(-1).status,'error');
 assert.equal(results.at(-1).errorCode,'XTREAM_FETCH_TIMEOUT');
 assert.equal(results.at(-1).cacheState,'stale');
 assert.deepEqual(results.at(-1).items,before);
 assert.equal(held.lifecycle.activeCount(),1);
 held.release();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(held.lifecycle.activeCount(),0);
 assert.equal(results.length,2);
}
);

test('HTTP URL is rejected before Fetch and never used as downgrade fallback',async()=>{
 const h=createAdapter(fixture(),{httpUrl:true});
 const failed=await finalResult(h.adapter,'loadCategories','live');
 assert.equal(failed.result.status,'error');
 assert.equal(failed.result.errorCode,'XTREAM_FETCH_URL');
 assert.equal(h.service.calls.length,0);
}
);

test('isolated modules expose browser globals without CommonJS or App activation',()=>{
 const context={};
 vm.createContext(context);
 for(const path of ['js/xtream-category-ram-cache.js','js/xtream-category-on-demand.js'])
  vm.runInContext(fs.readFileSync(require('node:path').join(ROOT,path),'utf8'),context);
 assert.equal(typeof context.StreamXXtreamCategoryRamCache.create,'function');
 assert.equal(typeof context.StreamXXtreamCategoryOnDemand.create,'function');
 assert.equal(context.StreamX,undefined);
}
);
