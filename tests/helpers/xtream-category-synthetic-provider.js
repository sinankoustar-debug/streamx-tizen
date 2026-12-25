'use strict';
const Lifecycle=require('../../js/xtream-fetch-lifecycle.js');

function create(options) {
 const calls=[],timers=[],pending=[];
 const metrics={bodyCopies:0,totalCodeUnits:0,totalUtf8Bytes:0,maxCodeUnits:0,perScope:{}};
 const lifecycle=Lifecycle.create({baseUrl:'https://synthetic.invalid',URL,maxRequests:1,timeoutMs:10000,
  setTimeout:options.setTimeout||function(fn){const timer={fn};timers.push(timer);return timer;},
  clearTimeout:options.clearTimeout||function(timer){timer.cleared=true;},
  fetch(url,init){
   const parsed=new URL(url),scope=parsed.searchParams.get('scope'),kind=parsed.searchParams.get('kind');
   const category=parsed.searchParams.get('category_id'),data=options.data[scope];
   calls.push({scope,kind,category,init});
   let items=kind==='categories'?data.categories:data.titles.filter(item=>item.category_id===category);
   let revision='synthetic-revision-1';
   if(options.mutate)({items,revision}=options.mutate({scope,kind,category,items:items.slice(),revision,call:calls.length}));
   const text=JSON.stringify({revision,items});
   metrics.bodyCopies++;metrics.totalCodeUnits+=text.length;
   metrics.totalUtf8Bytes+=Buffer.byteLength(text,'utf8');
   metrics.maxCodeUnits=Math.max(metrics.maxCodeUnits,text.length);
   const stats=metrics.perScope[scope]||(metrics.perScope[scope]={requests:0,totalCodeUnits:0,totalUtf8Bytes:0,maxCodeUnits:0});
   stats.requests++;stats.totalCodeUnits+=text.length;stats.totalUtf8Bytes+=Buffer.byteLength(text,'utf8');
   stats.maxCodeUnits=Math.max(stats.maxCodeUnits,text.length);
   return Promise.resolve({status:200,headers:{get(){return null;}},text(){
    if(options.hold && options.hold({scope,kind,category,call:calls.length}))
     return new Promise(resolve=>pending.push(()=>resolve(text)));
    return Promise.resolve(text);
   }});
  }});
 return {lifecycle,calls,timers,metrics,pending,release(){pending.splice(0).forEach(f=>f());}};
}
module.exports={create};
