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
  var maxEntries=o.maxEntries||250000,maxSeries=o.maxSeries||25000;
  function titleDigest(key){try{return typeof o.digest==='function'?o.digest(key):null;}catch(ignore){return null;}}
  function abort(){if(!job)return;var old=job;job=null;if(old.timer!==null)cancel(old.timer);later(function(){old.callbacks.forEach(function(cb){cb({code:'REPO_STALE_PAGE'});});},0);}
  function build(request,cb){var key=JSON.stringify([request.catalogId]);
    if(index&&index.key===key){cb(null,index);return;}
    if(job&&job.key===key){job.callbacks.push(cb);return;}
    abort();index=null;
    var own={key:key,callbacks:[cb],timer:null,after:-1,count:0,logicalBytes:0,series:[],byName:Object.create(null),measure:o.metrics&&o.metrics.begin('series.index')};job=own;
    function finish(error){if(job!==own)return;job=null;if(o.metrics)o.metrics.end(own.measure,error?'error':'ok',{records:own.count,rows:own.series.length});var callbacks=own.callbacks.slice();if(error){if(error.code==='SERIES_INDEX_LIMIT'){path=null;index={key:key,limited:true,count:0,series:[]};callbacks.forEach(function(done){done(null,index);});}else callbacks.forEach(function(done){done(error);});return;}index=own;own.callbacks=null;own.byName=null;callbacks.forEach(function(done){done(null,own);});}
    function read(){if(job!==own)return;(source.queryUncached||source.query).call(source,{catalogId:request.catalogId,type:'series',groupId:null,search:'',afterSequence:own.after,limit:250,scanLimit:1000},function(error,page){
    if(job!==own)return;if(error){finish(error);return;}if(page.catalogId!==request.catalogId){finish({code:'REPO_STALE_PAGE'});return;}
    for(var i=0;i<page.items.length;i++){var e=page.items[i],info=episode(e),name=info?e.groupId+'|'+info.key:'direct:'+e.sequence,s=own.byName[name];
     if(++own.count>maxEntries||!s&&own.series.length>=maxSeries){finish({code:'SERIES_INDEX_LIMIT'});return;}
     if(!s){s={key:name,digest:info?titleDigest(name):null,name:info?info.title:e.name,group:e.group,groupId:e.groupId,first:e.sequence,direct:!info,seasons:[],bySeason:Object.create(null),seasonsSorted:false};own.byName[name]=s;own.series.push(s);
      own.logicalBytes+=JSON.stringify({key:s.key,digest:s.digest,name:s.name,group:s.group,groupId:s.groupId,first:s.first,direct:s.direct,seasons:[]}).length*2;}
     if(info){var season=s.bySeason[info.season];if(!season){season={number:info.season,rows:[],sorted:false};s.bySeason[info.season]=season;s.seasons.push(season);own.logicalBytes+=JSON.stringify([info.season,[]]).length*2;}season.rows.push([info.episode,e.sequence]);own.logicalBytes+=(String(info.episode).length+String(e.sequence).length+3+(season.rows.length>1?1:0))*2;}
    }
    if(!page.done){if(page.afterSequence<=own.after){finish({code:'REPO_STALE_PAGE'});return;}own.after=page.afterSequence;own.timer=later(read,0);return;}
    own.series.forEach(function(s){s.bySeason=null;});
    finish(null);
   });}
   read();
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
  function query(request,cb){var serial=++requestSerial,search=(request.search||'').trim().toLowerCase();if(lastSearch!==search){path=null;lastSearch=search;}build(request,function(error,data){if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}if(error){cb(error);return;}
   if(data.limited){source[request.direction==='prev'?'readWindow':'query'](request,function(bad,p){if(!bad)p.items=p.items.map(function(e){var row=Object.create(e);row.uiEpisode=true;return row;});cb(bad,p);});return;}
   var selected=null,season=null,i;for(i=0;path&&i<data.series.length;i++)if(data.series[i].key===path.key)selected=data.series[i];
   if(path&&!selected)path=null;if(selected&&path.season!==null){for(i=0;i<selected.seasons.length;i++)if(selected.seasons[i].number===path.season)season=selected.seasons[i];if(!season)path.season=null;}
   // Search complete series titles after aggregation, never a partial set of
   // episodes. Retain one scoped numeric index and one bounded title result list.
   var groupKey=search?'':request.groupId||'',filterKey=search+'|'+groupKey;
   if(!data.filtered||data.filtered.key!==filterKey){var seenTitles=Object.create(null);data.filtered={key:filterKey,rows:data.series.filter(function(s){var title=s.name.toLowerCase(),titleKey=s.groupId+'|'+title;if(search){if(title.indexOf(search)<0||seenTitles[titleKey])return false;seenTitles[titleKey]=true;}return !groupKey||s.groupId===groupKey;})};}
   var list=season?season.rows:selected?selected.seasons:data.filtered.rows;
   function pageRows(){
    if(serial!==requestSerial)return;
    var back=request.direction==='prev',anchor=back?request.anchorSequence:request.afterSequence;
   if(anchor===undefined||anchor===null)anchor=back?list.length:-1;
   var last=back?Math.max(0,Math.min(list.length,anchor)):Math.min(list.length,anchor+101),first=back?Math.max(0,last-100):Math.max(0,anchor+1),slice=list.slice(first,last),seq=[];
   slice.forEach(function(row){if(season)seq.push(row[1]);else if(!selected&&row.direct)seq.push(row.first);});
   function deliver(actual){if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}var at=0,rows=slice.map(function(row,offset){if(season||!selected&&row.direct){var record=Object.create(actual[at++]);record.uiEpisode=true;return record;}
     return {name:selected?'Staffel '+row.number:row.name,group:selected?selected.name:row.group,groupId:selected?selected.groupId:row.groupId,catalogId:request.catalogId,
      type:'series',stableId:'series-view:'+request.catalogId+':'+(selected?selected.first+':season:'+row.number:row.first),sequence:first+offset,logo:'',url:'',uiSeries:!selected,uiSeason:!!selected,seriesKey:selected?selected.key:row.key,seasonNumber:selected?row.number:null,uiReference:selected?selected.first:row.first};});
    cb(null,{catalogId:request.catalogId,items:rows,scanned:actual.length,afterSequence:last-1,nextAnchor:last-1,done:last===list.length,previousDone:first===0,previousAnchor:first,viewOrdered:true,viewStart:first-1});
   }
   if(!seq.length){deliver([]);return;}source.getEntries({catalogId:request.catalogId,type:'series',groupId:selected?selected.groupId:request.groupId||null,sequences:seq},function(bad,p){if(bad)cb(bad);else if(index!==data)cb({code:'REPO_STALE_PAGE'});else deliver(p.items);});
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
    var entry=saved.entry,info=episode(entry),name=entry?info?entry.groupId+'|'+info.key:'direct:'+entry.sequence:null,found=null,at=-1,i;
    for(i=0;i<data.series.length;i++)if(name?data.series[i].key===name:saved.seriesDigest&&data.series[i].digest===saved.seriesDigest){found=data.series[i];at=i;break;}
    if(!found){cb(null,null);return;}
    var focus='series-view:'+request.catalogId+':'+found.first,parents=[],seriesAt=at;
    function finishRestore(){
     if(serial!==requestSerial){cb({code:'REPO_STALE_PAGE'});return;}
     if(found.direct){focus=entry.stableId;cb(null,{after:at-1,focusId:focus,parents:parents});return;}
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
   title:function(){return path?path.season===null?'Staffeln':'Episoden':'Serien';},clearPath:function(){requestSerial++;path=null;lastSearch=null;},reset:function(){requestSerial++;abort();index=null;path=null;lastSearch=null;},cancel:function(){requestSerial++;abort();},
   stats:function(){return {building:!!job,limited:!!(index&&index.limited),records:index?index.count:job?job.count:0,series:index?index.series.length:job?job.series.length:0,
    logicalBytes:index?index.logicalBytes||0:job?job.logicalBytes:0,maxRecords:maxEntries,maxSeries:maxSeries};}};
 }
 return {episode:episode,create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("series-browser"); } catch (streamxTraceIgnored) {}
