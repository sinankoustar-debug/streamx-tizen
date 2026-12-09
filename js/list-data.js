/* ES5 small LRU of immutable generation-bound pages. No full catalog copies. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXListData=factory();}(this,function(){
 'use strict';
 function create(source){
  var pages=[],hits=0;
  function read(method,options,callback){
   var key=method+JSON.stringify(options),found=null,i;
   for(i=0;i<pages.length;i+=1)if(pages[i].key===key){found=pages.splice(i,1)[0];pages.push(found);break;}
   if(found&&source.getMetadata){source.getMetadata(function(e,m){if(e||!m||m.catalogId!==found.value.catalogId){callback(e||{code:'REPO_STALE_PAGE'});return;}hits+=1;var cached={};Object.keys(found.value).forEach(function(k){cached[k]=found.value[k];});cached.scanned=0;cached.cacheHit=true;callback(null,cached);});return;}
   source[method](options,function(e,p){
    if(!e){var group=method==='getGroups'||options.kind==='groups';pages.push({key:key,value:p,group:group});var count=0;
     for(i=pages.length-1;i>=0;i-=1)if(pages[i].group===group){count+=1;if(count>3)pages.splice(i,1);}}
    callback(e,p);
   });
  }
  return {query:function(o,cb){read('query',o,cb);},getGroups:function(o,cb){read('getGroups',o,cb);},readWindow:function(o,cb){read('readWindow',o,cb);},
   getGroup:function(o,cb){source.getGroup(o,cb);},getById:function(o,cb){source.getById(o,cb);},
   clear:function(){pages=[];},stats:function(){var entries=0,groups=0;pages.forEach(function(p){if(p.group)groups+=p.value.items.length;else entries+=p.value.items.length;});return {entries:entries,groups:groups,hits:hits};}};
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
 return {create:create,session:session};
}));
