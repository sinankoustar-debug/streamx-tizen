try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("series-browser"); } catch (streamxTraceIgnored) {}
/* ES5 derived M3U series metadata. One cancellable context; no persisted index,
   URL/identity copies or catalog migration. All I/O uses the shared read gate. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXSeries=factory();}(this,function(){
 'use strict';
 function episode(entry){
  var name=entry&&entry.name;if(typeof name!=='string')return null;
  var pattern=/(?:^|[\s._-])(?:S(\d{1,3})\s*E(\d{1,4})|(\d{1,3})x(\d{1,4}))(?=$|[\s._-])/ig,m=pattern.exec(name);
  if(!m||pattern.exec(name)||/^(?:E\d|\s*[-+]\s*E?\d)/i.test(name.slice(m.index+m[0].length)))return null;
  var title=name.slice(0,m.index).replace(/[\s._-]+$/,'').trim(),season=Number(m[1]||m[3]),number=Number(m[2]||m[4]);
  if(!title||!number)return null;return {title:title,key:title.toLowerCase().replace(/\s+/g,' '),season:season,episode:number};
 }
 function create(o){var source=o.source,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout,index=null,job=null,path=null,lastSearch=null,requestSerial=0;
  var maxEntries=o.maxEntries||250000,maxSeries=o.maxSeries||25000,pageRowsMax=100,firstRows=o.progressiveRows||50,patience=o.progressiveReads||4;
  function notify(kind,detail){try{if(typeof o.onIndex==='function')o.onIndex(kind,detail);}catch(ignore){}}
  function titleDigest(key){try{return typeof o.digest==='function'?o.digest(key):null;}catch(ignore){return null;}}
  function abort(){if(!job)return;var old=job;job=null;if(old.timer!==null)cancel(old.timer);later(function(){old.callbacks.forEach(function(cb){cb({code:'REPO_STALE_PAGE'});});},0);}
  function build(request,cb){var key=JSON.stringify([request.catalogId]);
    if(index&&index.key===key){cb(null,index);return;}
    if(job&&job.key===key){job.callbacks.push(cb);return;}
    abort();index=null;
    var own={key:key,callbacks:[cb],waiters:[],published:false,filters:[],timer:null,after:-1,count:0,logicalBytes:0,series:[],byName:Object.create(null),measure:o.metrics&&o.metrics.begin('series.index'),first:o.metrics&&o.metrics.begin('series.first')};job=own;
    function finish(error){if(job!==own)return;job=null;own.waiters=[];if(o.metrics){o.metrics.end(own.measure,error?'error':'ok',{records:own.count,rows:own.series.length});o.metrics.end(own.first,error?'error':'ok',{records:own.count,rows:own.series.length});}var callbacks=own.callbacks.slice();
     if(error){if(error.code==='SERIES_INDEX_LIMIT'){path=null;index={key:key,limited:true,count:0,series:[]};
       // Provisional title pages used title positions as anchors; never reinterpret
       // them as catalog sequences. Invalidate them and let the owner reload.
       if(own.published){requestSerial++;notify('replaced');callbacks.forEach(function(done){done({code:'REPO_STALE_PAGE'});});return;}
       callbacks.forEach(function(done){done(null,index);});}else{callbacks.forEach(function(done){done(error);});
       // Delivered provisional pages have no pending request to carry this error.
       if(own.published)notify('failed',error);}return;}
     index=own;own.callbacks=null;own.byName=null;own.filters.forEach(function(f){if(f.at===own.series.length)f.seen=null;});callbacks.forEach(function(done){done(null,own);});if(own.published)notify('complete');}
    function read(){if(job!==own)return;(source.queryUncached||source.query).call(source,{catalogId:request.catalogId,type:'series',groupId:null,search:'',afterSequence:own.after,limit:250,scanLimit:1000},function(error,page){
    if(job!==own)return;if(error){finish(error);return;}if(page.catalogId!==request.catalogId){finish({code:'REPO_STALE_PAGE'});return;}
    for(var i=0;i<page.items.length;i++){var e=page.items[i],info=episode(e),name=info?e.groupId+'|'+info.key:'direct:'+e.sequence,s=own.byName[name];
     if(++own.count>maxEntries||!s&&own.series.length>=maxSeries){finish({code:'SERIES_INDEX_LIMIT'});return;}
     if(!s){s={key:name,digest:info?titleDigest(name):null,name:info?info.title:e.name,group:e.group,groupId:e.groupId,first:e.sequence,cover:null,direct:!info,seasons:[],bySeason:Object.create(null),seasonsSorted:false};own.byName[name]=s;own.series.push(s);
      own.logicalBytes+=JSON.stringify({key:s.key,digest:s.digest,name:s.name,group:s.group,groupId:s.groupId,first:s.first,cover:s.cover,direct:s.direct,seasons:[]}).length*2;}
     if(s.cover===null&&e.logo){s.cover=e.sequence;own.logicalBytes+=(String(e.sequence).length-4)*2;}
     if(info){var season=s.bySeason[info.season];if(!season){season={number:info.season,rows:[],sorted:false};s.bySeason[info.season]=season;s.seasons.push(season);own.logicalBytes+=JSON.stringify([info.season,[]]).length*2;}season.rows.push([info.episode,e.sequence]);own.logicalBytes+=(String(info.episode).length+String(e.sequence).length+3+(season.rows.length>1?1:0))*2;}
    }
    if(!page.done){if(page.afterSequence<=own.after){finish({code:'REPO_STALE_PAGE'});return;}own.after=page.afterSequence;
     if(own.waiters.length){var waiting=own.waiters;own.waiters=[];for(var w=0;w<waiting.length;w++)if(!waiting[w].check())own.waiters.push(waiting[w]);if(job!==own)return;}
     own.timer=later(read,0);return;}
    own.series.forEach(function(s){s.bySeason=null;});
    finish(null);
   });}
   read();
  }
  // Titles are appended in first-occurrence order and never move, so every
  // prefix of the (search/group) filtered title list is final once scanned.
  function filtered(data,search,groupKey){var key=search+'|'+groupKey,f=null,i;
   for(i=0;i<data.filters.length;i++)if(data.filters[i].key===key){f=data.filters[i];break;}
   if(!f){f={key:key,rows:[],at:0,seen:Object.create(null)};data.filters.unshift(f);if(data.filters.length>2)data.filters.pop();}
   for(;f.at<data.series.length;f.at++){var s=data.series[f.at],title=s.name.toLowerCase(),titleKey=s.groupId+'|'+title;
    if(search){if(title.indexOf(search)<0||f.seen[titleKey])continue;f.seen[titleKey]=true;}
    if(!groupKey||s.groupId===groupKey)f.rows.push(s);}
   if(index===data)f.seen=null;return f.rows;}
  function flush(){if(!job||!job.waiters.length)return;var own=job,waiting=own.waiters;own.waiters=[];for(var i=0;i<waiting.length;i++)if(!waiting[i].check())own.waiters.push(waiting[i]);}
  // Answer once: from the completed index, or earlier from the running scan when
  // ready() proves the requested window is final. Superseded requests settle stale.
  function watch(request,ready,cb){var serial=requestSerial,settled=false,waits=0;
   function once(error,data){if(settled)return;settled=true;cb(error,data);}
   build(request,once);if(settled||!job)return;var own=job;
   var waiter={check:function(){if(settled||job!==own)return true;
    if(serial!==requestSerial){settled=true;later(function(){cb({code:'REPO_STALE_PAGE'});},0);return true;}
    if(!ready||!ready(own,waits++))return false;
    if(!own.published&&o.metrics)o.metrics.end(own.first,'ok',{records:own.count,rows:own.series.length});own.published=true;once(null,own);return true;}};
   if(!waiter.check())own.waiters.push(waiter);
  }
  function sortRows(rows,compare,done){
   if(rows.length<2){done();return;}
   var width=1,sourceRows=rows.slice(),targetRows=new Array(rows.length),start=0,left=0,right=0,middle=0,end=0,steps=0,merging=false;
   function run(){
    steps=0;
    while(width<rows.length&&steps<2048){
     if(!merging){if(start>=rows.length){var swap=sourceRows;sourceRows=targetRows;targetRows=swap;width*=2;start=0;continue;}
      left=start;middle=Math.min(left+width,rows.length);right=middle;end=Math.min(middle+width,rows.length);merging=true;}
     if(left<middle||right<end){if(right>=end||left<middle&&compare(sourceRows[left],sourceRows[right])<=0)targetRows[start++]=sourceRows[left++];
      else targetRows[start++]=sourceRows[right++];steps++;}
     else merging=false;
    }
    if(width>=rows.length){for(var i=0;i<rows.length;i++)rows[i]=sourceRows[i];done();return;}
    later(run,0);
   }
   run();
  }
  function query(request,cb){var serial=++requestSerial,search=(request.search||'').trim().toLowerCase();if(lastSearch!==search){path=null;lastSearch=search;}flush();
   var groupKey=search?'':request.groupId||'',back=request.direction==='prev',pageSize=search?50:100;
   // Search, season/episode views and restore require the completed index.
   var ready=path||search?null:function(own,waits){var rows=filtered(own,search,groupKey),anchor=back?request.anchorSequence:request.afterSequence;
    if(back)return typeof anchor==='number'&&anchor<=rows.length;
    if(typeof anchor!=='number')anchor=-1;var available=rows.length-anchor-1;
    return available>=pageRowsMax||available>=firstRows||available>0&&waits>=patience;};
   watch(request,ready,function(error,data){if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}if(error){cb(error);return;}
   if(data.limited){source[request.direction==='prev'?'readWindow':'query'](request,function(bad,p){if(!bad)p.items=p.items.map(function(e){var row=Object.create(e);row.uiEpisode=true;return row;});cb(bad,p);});return;}
   var selected=null,season=null,i;for(i=0;path&&i<data.series.length;i++)if(data.series[i].key===path.key)selected=data.series[i];
   if(path&&!selected)path=null;if(selected&&path.season!==null){for(i=0;i<selected.seasons.length;i++)if(selected.seasons[i].number===path.season)season=selected.seasons[i];if(!season)path.season=null;}
   // Search complete series titles after aggregation, never a partial set of
   // episodes. Retain one scoped numeric index and one bounded title result list.
   var list=season?season.rows:selected?selected.seasons:filtered(data,search,groupKey);
   function pageRows(){
    if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}
    var anchor=back?request.anchorSequence:request.afterSequence;
   if(anchor===undefined||anchor===null)anchor=back?list.length:-1;
   var last=back?Math.max(0,Math.min(list.length,anchor)):Math.min(list.length,anchor+pageSize+1),first=back?Math.max(0,last-pageSize):Math.max(0,anchor+1),slice=list.slice(first,last),seq=[],covers=[];
   slice.forEach(function(row,offset){covers[offset]=!selected&&row.cover!==null;if(season)seq.push(row[1]);else if(!selected&&row.direct)seq.push(row.first);else if(covers[offset])seq.push(row.cover);});
   function deliver(actual){if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}var at=0,rows=slice.map(function(row,offset){if(season||!selected&&row.direct){var record=Object.create(actual[at++]);record.uiEpisode=true;return record;}
     var cover=covers[offset]?actual[at++].logo:'';
     return {name:selected?'Staffel '+row.number:row.name,group:selected?selected.name:row.group,groupId:selected?selected.groupId:row.groupId,catalogId:request.catalogId,
      type:'series',stableId:'series-view:'+request.catalogId+':'+(selected?selected.first+':season:'+row.number:row.first),sequence:first+offset,logo:cover,url:'',uiSeries:!selected,uiSeason:!!selected,seriesKey:selected?selected.key:row.key,seasonNumber:selected?row.number:null,uiReference:selected?selected.first:row.first};});
    var complete=index===data;cb(null,{catalogId:request.catalogId,items:rows,scanned:actual.length,afterSequence:last-1,nextAnchor:last-1,done:complete&&last===list.length,provisional:!complete,previousDone:first===0,previousAnchor:first,viewOrdered:true,viewStart:first-1});
   }
   if(!seq.length){deliver([]);return;}source.getEntries({catalogId:request.catalogId,type:'series',groupId:selected?selected.groupId:request.groupId||null,sequences:seq},function(bad,p){if(serial!==requestSerial||index!==data&&job!==data)cb({code:'REPO_STALE_PAGE'});else if(bad)cb(bad);else deliver(p.items);});
   }
   if(season&&!season.sorted)sortRows(season.rows,function(a,b){return a[0]-b[0]||a[1]-b[1];},function(){season.sorted=true;pageRows();});
   else if(selected&&!season&&!selected.seasonsSorted)sortRows(selected.seasons,function(a,b){return a.number-b.number;},function(){selected.seasonsSorted=true;pageRows();});
   else pageRows();
  });}
  return {ordered:true,query:query,readWindow:function(request,cb){if(request.kind==='groups')source.readWindow(request,cb);else query(request,cb);},getGroups:source.getGroups,getGroup:source.getGroup,getById:source.getById,
   open:function(row){if(row.uiSeries)path={key:row.seriesKey,season:null};else if(row.uiSeason)path={key:row.seriesKey,season:row.seasonNumber};},
   back:function(){if(!path)return false;if(path.season!==null)path.season=null;else path=null;return true;},depth:function(){return path?path.season===null?1:2:0;},
   reference:function(row){return {sequence:row.uiReference===undefined?row.sequence:row.uiReference,level:row.uiSeries?'series':row.uiSeason?'season':row.uiEpisode||episode(row)?'episode':'entry',season:row.uiSeason?row.seasonNumber:path&&path.season!==null?path.season:(episode(row)||{}).season};},
   restore:function(request,saved,cb){var serial=++requestSerial;lastSearch=(request.search||'').trim().toLowerCase();path=null;build(request,function(error,data){if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}if(error){cb(error);return;}
    var entry=saved.entry,info=episode(entry),name=entry?info?entry.groupId+'|'+info.key:'direct:'+entry.sequence:null,found=null,seriesAt=0,i;
    for(i=0;i<data.series.length;i++){if(name?data.series[i].key===name:saved.seriesDigest&&data.series[i].digest===saved.seriesDigest){found=data.series[i];break;}
     if(!lastSearch&&(!request.groupId||data.series[i].groupId===request.groupId))seriesAt++;}
    if(!found){cb(null,null);return;}
    if(lastSearch)seriesAt=filtered(data,lastSearch,'').indexOf(found);
    else if(request.groupId&&found.groupId!==request.groupId)seriesAt=-1;
    var focus='series-view:'+request.catalogId+':'+found.first,parents=[];
    if(seriesAt<0){cb(null,null);return;}
    function finishRestore(){
     if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}
     if(found.direct){focus=entry.stableId;cb(null,{after:seriesAt-1,focusId:focus,parents:parents});return;}
     if(saved.level!=='season'&&saved.level!=='episode'){cb(null,{after:seriesAt-1,focusId:focus,parents:parents});return;}
     path={key:found.key,season:null};parents.push({after:seriesAt-1,key:focus});
     var seasonIndex=-1;
     for(var j=0;j<found.seasons.length;j++)if(found.seasons[j].number===saved.season){seasonIndex=j;break;}
     if(seasonIndex<0){path=null;cb(null,null);return;}
     var season=found.seasons[seasonIndex];focus='series-view:'+request.catalogId+':'+found.first+':season:'+season.number;
     if(saved.level!=='episode'||!entry){cb(null,{after:seasonIndex-1,focusId:focus,parents:parents});return;}
     parents.push({after:seasonIndex-1,key:focus});path.season=season.number;
     function finishEpisodeRestore(){
      if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}
      var episodeIndex=-1;
      for(var k=0;k<season.rows.length;k++)if(season.rows[k][1]===entry.sequence){episodeIndex=k;break;}
      if(episodeIndex<0){path=null;cb(null,null);return;}
      cb(null,{after:episodeIndex-1,focusId:entry.stableId,parents:parents});
     }
     if(!season.sorted){sortRows(season.rows,function(a,b){return a[0]-b[0]||a[1]-b[1];},function(){season.sorted=true;finishEpisodeRestore();});}
     else finishEpisodeRestore();
    }
    if((saved.level==='season'||saved.level==='episode')&&!found.direct&&!found.seasonsSorted){
     sortRows(found.seasons,function(a,b){return a.number-b.number;},function(){found.seasonsSorted=true;finishRestore();});
    }else finishRestore();
   });},
   // Final title count of the completed index for this catalog; null while building, failed or limited.
   titleCount:function(request){if(!index||index.limited||index.key!==JSON.stringify([request.catalogId]))return null;var search=(request.search||'').trim().toLowerCase();return filtered(index,search,search?'':request.groupId||'').length;},
   hierarchyCount:function(){if(!index||index.limited||!path)return null;for(var i=0;i<index.series.length;i++){var s=index.series[i];if(s.key!==path.key)continue;if(path.season===null)return s.seasons.length;for(var j=0;j<s.seasons.length;j++)if(s.seasons[j].number===path.season)return s.seasons[j].rows.length;}return null;},
   title:function(){return path?path.season===null?'Staffeln':'Episoden':'Serien';},
   snapshotPath:function(){return path?{key:path.key,season:path.season}:null;},
   restorePath:function(saved,search){requestSerial++;path=saved?{key:saved.key,season:saved.season}:null;lastSearch=(search||'').trim().toLowerCase();flush();},
   clearPath:function(){requestSerial++;path=null;lastSearch=null;flush();},
   // Supersede pending answers but keep the shared generation scan running.
   detach:function(){requestSerial++;flush();},reset:function(){requestSerial++;abort();index=null;path=null;lastSearch=null;},cancel:function(){requestSerial++;abort();},
   stats:function(){return {building:!!job,provisional:!!(job&&job.published),limited:!!(index&&index.limited),records:index?index.count:job?job.count:0,series:index?index.series.length:job?job.series.length:0,
    logicalBytes:index?index.logicalBytes||0:job?job.logicalBytes:0,maxRecords:maxEntries,maxSeries:maxSeries};}};
 }
 return {episode:episode,create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("series-browser"); } catch (streamxTraceIgnored) {}
