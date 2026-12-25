'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Bridge=require('../js/xtream-page-bridge');
const Adapter=require('../js/xtream-source-adapter');

function source(groupCount,titleCount,options){
 options=options||{};
 const data={sourceId:options.sourceId||'synthetic-source',epoch:options.epoch||1,generation:options.generation||1,
  status:options.status||'complete',ready:true,groups:[],titles:[],pending:[],refreshResult:null};
 const type=options.type||'live';
 for(let i=0;i<groupCount;i++)data.groups.push({id:data.sourceId+':'+type+':category:'+i,type:type,name:'Group '+i,providerId:String(i)});
 for(let i=0;i<titleCount;i++){
  const group=data.groups.length?data.groups[i%data.groups.length]:null;
  data.titles.push({id:data.sourceId+':'+type+':'+i,sourceId:data.sourceId,type:type,name:'Title '+i,
   group:group?group.name:'',groupId:group&&group.id});
 }
 function page(rows,offset,limit,callback){
  const size=Math.min(limit,options.sourcePageSize||100),items=rows.slice(offset,offset+size);
  const response={sourceId:data.sourceId,epoch:data.epoch,generation:data.generation,status:data.status,
   complete:data.status==='complete',items:items,total:rows.length,offset:offset,limit:size,hasMore:offset+items.length<rows.length};
  if(options.defer&&offset===0)data.pending.push(()=>callback(response));
  else {callback(response);if(options.duplicate)callback(response);}
 }
 data.snapshot=function(){return {sourceId:data.sourceId,epoch:data.epoch,generation:data.generation,status:data.status,ready:data.ready};};
 data.listCategories=function(view,opts,callback){page(data.groups,opts.offset,opts.limit,callback);};
 data.listTitles=function(view,opts,callback){page(data.titles,opts.offset,opts.limit,callback);};
 data.refresh=function(view,callback){
  if(data.refreshResult)data.refreshResult();
  callback({status:'complete',generation:data.generation,scope:view});
 };
 return data;
}

function load(bridge,request){
 return new Promise(resolve=>bridge.load(request,(error,result)=>resolve({error:error,result:result})));
}

test('group pages preserve stable IDs and exact 49/50/51 boundaries in both directions',async()=>{
 for(const count of [49,50,51]){
  const adapter=source(count,count),bridge=Bridge.create(adapter);
  const first=(await load(bridge,{type:'live'})).result;
  assert.equal(first.groups.length,Math.min(50,count));
  assert.equal(first.groups[0].id,'synthetic-source:live:category:0');
  assert.equal(first.groups[0].firstSequence,0);
  assert.equal(first.groupsDone,count<=50);
  if(count===51){
   const last=(await load(bridge,{type:'live',groupAfter:49,groupId:adapter.groups[50].id})).result;
   assert.deepEqual(last.groups.map(group=>group.providerId),['50']);
   assert.equal(last.groupsPreviousDone,false);
   const previous=(await load(bridge,{type:'live',groupsBackward:true,groupsBefore:50})).result;
   assert.equal(previous.groups.length,50);
   assert.equal(previous.groups[0].providerId,'0');
   assert.equal(previous.groups[49].providerId,'49');
   assert.equal(previous.groupsDone,false);
  }
 }
});

test('real adapter pages preserve distinct same-name provider groups through the bridge',async()=>{
 const credentials={read:function(){return {host:'https://synthetic.invalid',user:'synthetic-user',pass:'synthetic-pass'};}};
 const transport={request:function(action,params,secret,callback){
  const responses={
   '':{user_info:{auth:1}},
   get_live_categories:[{category_id:'one',category_name:'Same name'},{category_id:'two',category_name:'Same name'}],
   get_live_streams:[{stream_id:'a',name:'First',category_id:'one'},{stream_id:'b',name:'Second',category_id:'two'}],
   get_vod_categories:[],get_vod_streams:[],get_series_categories:[],get_series:[]
  };
  callback(null,responses[action]);
 }};
 const adapter=Adapter.create({credentials:credentials,transport:transport,sourceId:'host-A',pageSize:1});
 await new Promise(resolve=>adapter.connect(resolve));
 const result=(await load(Bridge.create(adapter),{type:'live'})).result;
 assert.equal(result.groups[0].name,result.groups[1].name);
 assert.notEqual(result.groups[0].id,result.groups[1].id);
 assert.equal(result.rows.length,1);
 const second=(await load(Bridge.create(adapter),{type:'live',groupId:result.groups[1].id})).result;
 assert.equal(second.rows[0].name,'Second');
 assert.equal(second.rows[0].groupId,result.groups[1].id);
});

test('bounded group rows retain anchor and focus identity through forward, backward and reconcile pages',async()=>{
 const adapter=source(1,251,{sourcePageSize:37}),bridge=Bridge.create(adapter,{pageSize:50});
 const first=(await load(bridge,{type:'live'})).result;
 assert.equal(first.rows.length,50);assert.equal(first.rows[0].sequence,0);assert.equal(first.rows[49].sequence,49);
 assert.equal(first.after,-1);assert.equal(first.nextAfter,49);assert.equal(first.done,false);assert.equal(first.previousDone,true);
 const second=(await load(bridge,{type:'live',groupId:first.groupId,after:first.nextAfter})).result;
 assert.equal(second.rows[0].sequence,50);assert.equal(second.nextAfter,99);assert.equal(second.previousAnchor,50);
 const backward=(await load(bridge,{type:'live',groupId:first.groupId,backward:true,before:second.previousAnchor})).result;
 assert.equal(backward.rows[0].sequence,0);assert.equal(backward.rows[49].sequence,49);
 assert.equal(backward.after,-1);assert.equal(backward.nextAfter,49);assert.equal(backward.previousDone,true);
 const focused=(await load(bridge,{type:'live',groupId:first.groupId,reconcile:true,focusId:adapter.titles[124].id})).result;
 assert.equal(focused.focusMatch.stableId,adapter.titles[124].id);
 assert.equal(focused.rows[0].stableId,adapter.titles[124].id);
 assert.equal(focused.rows.length,50);
 assert(focused.rows.every(row=>!Object.prototype.hasOwnProperty.call(row,'url')));
});

test('global title search uses stable cross-group anchors and scope completeness',async()=>{
 const adapter=source(7,70),bridge=Bridge.create(adapter,{pageSize:10});
 const first=(await load(bridge,{type:'live',search:'Title',searchAll:true})).result;
 assert.equal(first.rows.length,10);assert.equal(first.rows[0].sequence,0);assert.equal(first.rows[9].sequence,9);
 assert.equal(first.searchComplete,true);assert.equal(first.status,'complete');
 const next=(await load(bridge,{type:'live',search:'Title',searchAll:true,after:first.nextAfter})).result;
 assert.equal(next.rows[0].sequence,10);assert.equal(next.rows[9].sequence,19);
 const focused=(await load(bridge,{type:'live',search:'Title',searchAll:true,reconcile:true,
  focusId:adapter.titles[37].id})).result;
 assert.equal(focused.rows[0].stableId,adapter.titles[37].id);
 assert.equal(focused.rows[0].sequence,37);
});

test('empty scope is complete while partial provider data is explicit and bounded',async()=>{
 const empty=Bridge.create(source(0,0));
 const none=(await load(empty,{type:'live'})).result;
 assert.equal(none.status,'complete');assert.equal(none.scopeComplete,true);
 assert.equal(none.groups.length,0);assert.equal(none.rows.length,0);assert.equal(none.done,true);
 const partial=Bridge.create(source(1,4,{status:'partial'}));
 const page=(await load(partial,{type:'live'})).result;
 assert.equal(page.status,'partial');assert.equal(page.complete,false);assert.equal(page.scopeComplete,false);
 assert.equal(page.rows.length,4);assert.equal(page.done,true);
});

test('source generation change during a delayed page returns stale, never old rows',async()=>{
 const adapter=source(1,1,{defer:true}),bridge=Bridge.create(adapter);let delivered;
 bridge.load({type:'live'},(error,result)=>{delivered={error:error,result:result};});
 assert.equal(adapter.pending.length,1);
 adapter.sourceId='new-source';adapter.epoch+=1;adapter.generation+=1;
 adapter.pending[0]();
 assert.equal(delivered.error.code,'XTREAM_STALE');
 assert.equal(delivered.result.status,'stale');assert.equal(delivered.result.rows.length,0);
});

test('reentrant replacement load fences the older request and duplicate page callbacks',async()=>{
 const adapter=source(1,1,{defer:true,duplicate:true}),bridge=Bridge.create(adapter);
 let first,second,nested;
 bridge.load({type:'live'},(error,result)=>{
  first={error:error,result:result};
  if(error)bridge.load({type:'live'},(nestedError,nestedResult)=>{nested={error:nestedError,result:nestedResult};});
 });
 bridge.load({type:'live'},(error,result)=>{second={error:error,result:result};});
 assert.equal(first.error.code,'XTREAM_STALE');assert.equal(second.error.code,'XTREAM_STALE');
 assert.equal(adapter.pending.length,2);
 adapter.pending[1]();
 assert.equal(adapter.pending.length,3);
 adapter.pending[2]();
 assert.equal(nested.error,null);assert.equal(nested.result.status,'complete');
});

test('successful refresh invalidates old group/focus; source switch builds only new scoped IDs',async()=>{
 const adapter=source(2,4),bridge=Bridge.create(adapter);
 const before=(await load(bridge,{type:'live'})).result,oldGroup=before.groups[1].id;
 adapter.refreshResult=function(){
  adapter.sourceId='synthetic-source';adapter.generation+=1;adapter.status='complete';
  adapter.groups=[{id:'synthetic-source:live:category:new',type:'live',name:'Replacement group',providerId:'new'}];
  adapter.titles=[0,1].map(index=>({id:'synthetic-source:live:new-'+index,sourceId:adapter.sourceId,
   type:'live',name:'Replacement '+index,group:adapter.groups[0].name,groupId:adapter.groups[0].id}));
 };
 const refreshed=await new Promise(resolve=>bridge.refresh('live',(error,result)=>resolve({error:error,result:result})));
 assert.equal(refreshed.error,null);assert.equal(refreshed.result.status,'complete');
 const after=(await load(bridge,{type:'live',groupId:oldGroup,reconcile:true,focusId:before.rows[0].stableId})).result;
 assert.equal(after.generation,before.generation+1);assert.equal(after.group.id,adapter.groups[0].id);
 assert.equal(after.selectedMatch,null);assert.equal(after.focusMatch,null);
 adapter.sourceId='source-B';adapter.epoch+=1;adapter.generation+=1;
 adapter.groups=adapter.groups.map((group,index)=>({
  id:'source-B:live:category:'+index,type:'live',name:group.name,providerId:group.providerId
 }));
 adapter.titles=adapter.titles.map((item,index)=>({
  id:'source-B:live:'+index,sourceId:'source-B',type:'live',name:item.name,
  group:item.group,groupId:adapter.groups[index%adapter.groups.length].id
 }));
 const switched=(await load(bridge,{type:'live'})).result;
 assert.equal(switched.sourceId,'source-B');assert.equal(switched.status,'complete');
 assert(switched.groups.every(group=>group.id.indexOf('source-B:')===0));
});

test('failed refresh keeps the committed bridge generation and pages',async()=>{
 const adapter=source(2,4),bridge=Bridge.create(adapter);
 const first=(await load(bridge,{type:'live'})).result;
 adapter.refresh=function(type,callback){callback({status:'error',generation:adapter.generation,errorCode:'XTREAM_PROVIDER_ERROR'});};
 const refresh=await new Promise(resolve=>bridge.refresh('live',(error,result)=>resolve({error:error,result:result})));
 assert.equal(refresh.error.code,'XTREAM_PROVIDER_ERROR');
 const after=(await load(bridge,{type:'live',groupId:first.groupId})).result;
 assert.equal(after.generation,first.generation);
 assert.deepEqual(after.rows.map(row=>row.stableId),first.rows.map(row=>row.stableId));
});

test('76,080 synthetic titles stay generation-scoped with bounded pages and exact terminal anchor',async()=>{
 const adapter=source(1,76080,{sourcePageSize:100}),bridge=Bridge.create(adapter,{maxRecords:80000,pageSize:100});
 const page=(await load(bridge,{type:'live',after:75979,groupId:adapter.groups[0].id})).result;
 assert.equal(page.status,'complete');assert.equal(page.scopeComplete,true);
 assert.equal(page.rows.length,100);assert.equal(page.rows[0].sequence,75980);
 assert.equal(page.rows[99].sequence,76079);assert.equal(page.done,true);
 const last=(await load(bridge,{type:'live',after:76000,groupId:adapter.groups[0].id})).result;
 assert.equal(last.rows.length,79);assert.equal(last.rows[78].sequence,76079);assert.equal(last.done,true);
 assert.equal(last.rows.length<=100,true);
});

test('record cap fails closed without publishing a partial index',async()=>{
 const adapter=source(2,5),bridge=Bridge.create(adapter,{maxRecords:5});let response;
 bridge.load({type:'live'},(error,result)=>{response={error:error,result:result};});
 assert.equal(response.error.code,'XTREAM_LIMIT_EXCEEDED');
 assert.equal(response.result.status,'error');assert.equal(response.result.rows.length,0);
});
