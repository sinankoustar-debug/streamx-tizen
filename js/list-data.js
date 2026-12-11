try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("list-data"); } catch (streamxTraceIgnored) {}
/* ES5 small LRU of immutable generation-bound pages. No full catalog copies. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXListData=factory();}(this,function(){
 'use strict';
 function budget(){
  var active=0,peak=0,queue=[],pumping=false,queueLimit=4,peakQueued=0;
  function valid(job){return !job.cancelled&&(!job.current||job.current());}
  function purge(){var removed=[];for(var i=queue.length-1;i>=0;i-=1)if(!valid(queue[i]))removed.push(queue.splice(i,1)[0]);removed.forEach(function(job){job.cb({code:'REPO_STALE_PAGE'});});}
  function start(job){var answered=false;active+=1;peak=Math.max(peak,active);
   function done(e,p){if(answered)return;answered=true;active-=1;try{job.cb(e,p);}finally{pump();}}
   try{job.work(done);}catch(ignore){if(!answered)done({code:'REPO_READ_FAILED'});}
  }
  function pump(){if(pumping)return;pumping=true;try{purge();while(active<2&&queue.length){var job=queue.shift();if(valid(job))start(job);else job.cb({code:'REPO_STALE_PAGE'});}}finally{pumping=false;}}
  return {run:function(work,cb,current){purge();if(queue.length>=queueLimit){cb({code:'REPO_READ_BUSY'});return;}
    queue.push({work:work,cb:cb,current:current,cancelled:false});peakQueued=Math.max(peakQueued,queue.length);pump();},purge:purge,
   stats:function(){return {active:active,queued:queue.length,peak:peak,queueLimit:queueLimit,peakQueued:peakQueued};}};
 }
 function create(source,sharedBudget,current){
  var pages=[],hits=0,epoch=0,inflight=[],warming=false,gate=sharedBudget||budget();
  function envelope(value){var copy={};Object.keys(value).forEach(function(k){copy[k]=value[k];});return copy;}
  function keyFor(method,options){var normalized={};Object.keys(options).sort().forEach(function(k){if(method==='readWindow'&&k==='afterSequence')return;normalized[k]=options[k];});return method+JSON.stringify(normalized);}
  function invoke(method,options,cb,need){var token=epoch;function valid(){return token===epoch&&(!current||current())&&(!need||need());}
   gate.run(function(done){if(options===null)source[method](done);else source[method](options,done);},function(e,p){if(!valid()){cb({code:'REPO_STALE_PAGE'});return;}cb(e,p);},valid);
  }
  function read(method,options,callback){
   var key=keyFor(method,options),found=null,i,token=epoch;
   for(i=0;i<pages.length;i+=1)if(pages[i].key===key){found=pages.splice(i,1)[0];pages.push(found);break;}
   if(found&&source.getMetadata){invoke('getMetadata',null,function(e,m){if(e||token!==epoch||!m||m.catalogId!==found.value.catalogId){callback(e||{code:'REPO_STALE_PAGE'});return;}hits+=1;var cached=envelope(found.value);cached.scanned=0;cached.cacheHit=true;callback(null,cached);});return;}
   for(i=0;i<inflight.length;i+=1)if(inflight[i].key===key&&inflight[i].epoch===token){inflight[i].callbacks.push(callback);return;}
   var job={key:key,epoch:token,callbacks:[callback],search:!!(options&&options.search),discard:false};inflight.push(job);
   invoke(method,options,function(e,p){
    var at=inflight.indexOf(job);if(at>=0)inflight.splice(at,1);
    if(token!==epoch)e={code:'REPO_STALE_PAGE'};
    if(!e&&!job.discard){var group=method==='getGroups'||options.kind==='groups';pages.push({key:key,value:envelope(p),group:group,search:job.search});var count=0;
     // One shared group page plus the two mounted 50-row windows: <=150 metadata records.
     for(i=pages.length-1;i>=0;i-=1)if(pages[i].group===group){count+=1;if(count>(group?1:3))pages.splice(i,1);}}
    job.callbacks.forEach(function(cb){cb(e,e?p:envelope(p));});job.callbacks=[];
   });
  }
  return {  metadata:source.metadata,query:function(o,cb){read('query',o,cb);},queryUncached:function(o,cb){invoke('query',o,cb);},getGroups:function(o,cb){read('getGroups',o,cb);},readWindow:function(o,cb){read('readWindow',o,cb);},
   getGroup:function(o,cb){invoke('getGroup',o,cb);},getById:function(o,cb){invoke('getById',o,cb);},
   getEntries:function(o,cb){invoke('getEntries',o,cb);},
   getAdjacent:function(o,cb){invoke('getAdjacent',o,cb);},getPosition:function(o,cb,need){invoke('getPosition',o,cb,need);},
   prefetch:function(method,o){if(warming||pages.some(function(p){return p.key===keyFor(method,o);}))return;warming=true;read(method,o,function(){warming=false;});},
   clearSearch:function(){pages=pages.filter(function(p){return !p.search;});inflight.forEach(function(job){if(job.search)job.discard=true;});},
   clear:function(){pages=[];epoch+=1;gate.purge();},stats:function(){var entries=0,groups=0;pages.forEach(function(p){if(p.group)groups+=p.value.items.length;else entries+=p.value.items.length;});return {entries:entries,groups:groups,hits:hits,warming:warming,inflight:inflight.length,reads:gate.stats()};}};
 }
 function session(entries){
  var groups=[],byGroup=Object.create(null),all=[];
  entries.forEach(function(e,i){var id=e.group||'Ohne Kategorie';if(!byGroup[id]){byGroup[id]={id:id,name:id,count:0,firstSequence:i,positions:[]};groups.push(byGroup[id]);}byGroup[id].count+=1;byGroup[id].positions.push(i);all.push(i);});
  return {groups:groups,getGroup:function(id){return byGroup[id]||null;},
   groupWindow:function(anchor,direction,limit){var lo=0,hi=groups.length,back=direction==='prev';if(anchor!==null){while(lo<hi){var mid=Math.floor((lo+hi)/2);if(groups[mid].firstSequence<=anchor)lo=mid+1;else hi=mid;}if(back&&lo>0&&groups[lo-1].firstSequence===anchor)lo-=1;}else lo=back?groups.length:0;
    var first=back?Math.max(0,lo-limit):lo,last=back?lo:Math.min(groups.length,lo+limit),items=groups.slice(first,last);return {items:items,nextAnchor:items.length?items[back?0:items.length-1].firstSequence:anchor,done:back?first===0:last===groups.length,scanned:items.length};},
   position:function(group,sequence){var g=byGroup[group];if(!g)return null;var lo=0,hi=g.positions.length;while(lo<hi){var mid=Math.floor((lo+hi)/2);if(g.positions[mid]<sequence)lo=mid+1;else hi=mid;}return g.positions[lo]===sequence?{position:lo+1,total:g.count}:null;},
   query:function(group,search,after,direction,limit){
   var positions=group&&byGroup[group]?byGroup[group].positions:group===null&&search?all:[],items=[],q=(search||'').toLowerCase(),step=direction==='prev'?-1:1,at=step===1?0:positions.length-1,scanned=0,last=after,done=true;
   // Binary seek inside the one-time session index; never filter/copy all records per key.
   if(after!==null){var lo=0,hi=positions.length;while(lo<hi){var mid=Math.floor((lo+hi)/2);if(positions[mid]<=after)lo=mid+1;else hi=mid;}at=step===1?lo:lo-1;if(step===-1&&positions[at]===after)at-=1;}
   for(;at>=0&&at<positions.length;at+=step){if(items.length===limit||scanned===1000){done=false;break;}var pos=positions[at],e=entries[pos];last=pos;scanned+=1;if(!q||(e.name||'').toLowerCase().indexOf(q)>=0||(e.group||'').toLowerCase().indexOf(q)>=0)items.push({entry:e,sequence:pos});}
   if(step===-1)items.reverse();return {items:items,after:last,done:done,scanned:scanned};
  }};
 }
 return {create:create,session:session,budget:budget};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("list-data"); } catch (streamxTraceIgnored) {}
