try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("app"); } catch (streamxTraceIgnored) {}
(function(){
'use strict';
function startupMaintenanceSafe(){
 try{
  var old=localStorage.getItem('streamx_delete_diagnostic_v1');
  var source=localStorage.getItem('streamx_source_diagnostic_v1');
  var maintenance=localStorage.getItem('streamx_maintenance_v1');
  return (old===null||old==='complete')&&(source===null||source==='complete')&&(maintenance===null||maintenance==='complete');
 }catch(ignore){return false;}
}
if(!startupMaintenanceSafe()){
 document.getElementById('app').classList.add('hidden');
 document.getElementById('startup-blocked').classList.remove('hidden');
 return;
}
var state={entries:[],catalog:null,view:'live',category:'',groupId:null,selected:null,episodeList:null,xtream:null,local:false,activeUrl:null};
var loadGeneration=0,episodeGeneration=0,navRevision=0,readGeneration=0,viewLoading=false,liveGroup=null,pageAfter=-1,groupAfter=-1,pageHistory=[],groupHistory=[];
var syncRun=null,startupBusy=true,xtreamBusy=false,localSnapshot=null,settingsReturnFocus=null;
var activeScreen='library',searchReturn=null,lastLibraryFocus=null,focusRevision=0;
var $=function(id){return document.getElementById(id);};
var video=$('video'),metrics=window.StreamXMetrics.session,appMeasurement=window.StreamXMetrics.start,firstList=metrics.begin('list.ready');
var pendingFocus=null,pageBackward=false,pageBefore=null,groupsBackward=false,groupsBefore=null;
var reading=null,pendingLocal=null,groupMeasurement=null,sessionIndex=null,sessionEntries=null,sessionType=null,sessionRows=[],layoutTimer=null,layoutFrame=null;
var dataSource,seriesView,seriesParents=[],toastTimer=null,searchTimer=null,searchYieldTimer=null,searchPrepTimer=null,searchPrep=null,auditRetryTimer=null,auditAttempts=0,episodeReturn=null,restoreEpisode=null,playIntent=0;
var confirmedSearch='',searchResultsCache=null,searchWork=null,searchComposing=false,searchFocusGroupId=null;
var publishedView=null,publishedGroups=null,viewFocus=null,viewReadFailed=false,seriesIndexRecovery=false,viewStatus=null,statusIssue=false;
var movieDetail=null,detailReading=false;
var selectionTimer=null,selectionPending=null,selectionKey=null,restoringSelection=false,selectionWriting=false,rememberOnRender=false,searchHierarchyPending=null,lastUserActivity=0,blockedCatalogId=null;
var readBudget=window.StreamXListData.budget(),paging=null,pageError=null,pagingTimer=null;
function cancelSearch(){if(searchTimer!==null)clearTimeout(searchTimer);if(searchYieldTimer!==null)clearTimeout(searchYieldTimer);searchTimer=null;searchYieldTimer=null;}
function cancelGlobalSearchPreparation(){if(searchPrepTimer!==null)clearTimeout(searchPrepTimer);searchPrepTimer=null;searchPrep=null;}
function resetPaging(preserveSeries,preservePages){paging=null;pageError=null;pendingFocus=null;if(pagingTimer!==null)clearTimeout(pagingTimer);pagingTimer=null;if(!reading)viewLoading=false;if(dataSource&&!preservePages)dataSource.clear();if(seriesView&&!preserveSeries)seriesView.cancel();}
var logos=window.StreamXLogos.create({metrics:metrics}),playback,remote,vod,errorFocus=null,logoContext=0,lastPlayingKey=null,lastSessionAvailable=null;
var playerInit=metrics.begin('avplay.controller');
var nativePlayer=window.StreamXAVPlay.create({api:function(){return window.webapis&&window.webapis.avplay;},onState:function(p){$('player-status').textContent=p.state==='PREPARING'||p.state==='RETIRING'?'Wiedergabe wird vorbereitet…':p.state==='RETRY_WAIT'?'Verbindung wird erneut aufgebaut…':p.state==='SUSPENDED'?'Wiedergabe angehalten. Medium erneut auswählen.':'';if(player&&player.observe)player.observe(p);if(['IDLE','NONE','ERROR','ENDED'].indexOf(p.state)>=0)scheduleGlobalSearchPreparation(0);},onError:playerError,onMessage:toast});
var resumeHistory=window.StreamXResume.create({storage:{getItem:function(k){return localStorage.getItem(k);},setItem:function(k,v){localStorage.setItem(k,v);}}});
var player=window.StreamXSession.create({player:nativePlayer,history:resumeHistory,onChange:sessionChanged});
metrics.end(playerInit,'ok');
function activePlayback(){var s=player.snapshot();return s.state==='PLAYING'&&!s.pending&&player.valid()?player.entry():null;}
function sessionChanged(){if(!player)return;var available=player.valid(),b=$('return-playback'),entry=activePlayback(),key=entry?entry.stableId:null;if(available!==lastSessionAvailable){lastSessionAvailable=available;b.classList.toggle('hidden',!available);b.tabIndex=available?0:-1;if(!available&&document.activeElement===b)$('settings-btn').focus();}if(lastPlayingKey!==key){lastPlayingKey=key;['items','overlay-items'].forEach(function(id){Array.prototype.forEach.call($(id).children,function(row){row.classList.toggle('now-playing-entry',!!key&&row.streamxKey===key);});});}updateLiveInfo();if(playback)playback.updateState();if(vod)vod.update();}
function clearLogoContext(){logoContext+=1;logos.clearContext();}
function releaseLogo(b){if(b.logoTimer){clearTimeout(b.logoTimer);b.logoTimer=null;}logos.release(b);}
function measuredReady(){
 if(layoutTimer!==null){clearTimeout(layoutTimer);metrics.end(layoutFrame,'error');}var h=metrics.begin('layout.probe'),r=$('items').getBoundingClientRect();metrics.end(h,'ok',{width:r.width,height:r.height});
 var frame=metrics.begin('render.ready');layoutFrame=frame;layoutTimer=setTimeout(function(){layoutTimer=null;layoutFrame=null;metrics.end(frame,'timer');if(state.catalog||state.entries.length){metrics.end(firstList,'ok',{rows:itemList.stats().nodes,nodes:document.querySelectorAll('*').length});metrics.end(appMeasurement,'ok');metrics.freezeStartup();try{if(window.StreamXBoot)window.StreamXBoot.ready();}catch(ignore){}}if(groupMeasurement){metrics.end(groupMeasurement,'ok');groupMeasurement=null;}},0);
}
function toast(message){var el=$('toast');el.textContent=message;el.classList.add('show');if(toastTimer!==null)clearTimeout(toastTimer);toastTimer=setTimeout(function(){toastTimer=null;el.classList.remove('show');},2600);}
function beginLoad(){loadGeneration+=1;return loadGeneration;}
function requireCurrentLoad(generation){if(generation!==loadGeneration)throw new Error('PLAYLIST_CANCELLED');}
var repository=window.StreamXRepository.create({confirmRetirement:true,atomicRecheck:true,metrics:metrics,digest:window.StreamXResume.digest,seriesInfo:window.StreamXSeries.episode,onReconciled:function(e,r){storageReconciled(e,r);},mirror:{
 getItem:function(key){return localStorage.getItem(key);},setItem:function(key,value){localStorage.setItem(key,value);}
}});
dataSource=window.StreamXListData.create(repository,readBudget);
seriesView=window.StreamXSeries.create({source:dataSource,digest:window.StreamXResume.digest,metrics:metrics,onIndex:function(kind,detail){seriesIndexChanged(kind,detail);}});
function flushSelection(){if(selectionTimer!==null)clearTimeout(selectionTimer);selectionTimer=null;if(fullResetActive){selectionPending=null;return;}if(selectionWriting)return;var value=selectionPending;selectionPending=null;if(value){selectionWriting=true;repository.setSelection(value,function(){selectionWriting=false;if(selectionPending&&!fullResetActive)selectionTimer=setTimeout(flushSelection,0);});}}
function rememberSelection(row,confirmed){
 if(activeScreen==='search'&&!confirmed){
  selectionKey=row&&row.stableId||null;
  Array.prototype.forEach.call($('items').children,function(button){if(button.streamxKind==='item')button.classList.toggle('selected',!!selectionKey&&button.streamxKey===selectionKey);});
  return;
 }
 if(!state.local||!state.catalog||restoringSelection)return;
 if(row&&row.catalogId&&row.catalogId!==state.catalog.catalogId)return;
 var ref=row&&state.view==='series'?seriesView.reference(row):{sequence:row?row.sequence:null,level:'entry',season:null};
 var group=row&&row.groupId||state.groupId;if(!group)return;
 var info=row&&window.StreamXSeries.episode(row);
 selectionPending={catalogId:state.catalog.catalogId,type:state.view,groupId:group,sequence:ref.sequence,level:ref.level,season:ref.season,episode:info?info.episode:null};
 selectionKey=row&&row.stableId||null;
 Array.prototype.forEach.call($('items').children,function(b){if(b.streamxKind==='item')b.classList.toggle('selected',!!selectionKey&&b.streamxKey===selectionKey);});
 if(selectionTimer!==null)clearTimeout(selectionTimer);selectionTimer=setTimeout(flushSelection,80);
}
function status(message){
 statusIssue=false;
 if(viewStatus){viewStatus.settings=message;viewStatus.sync=message;viewStatus.issue=false;viewStatus.showBase=!!message;refreshViewStatus();}
 else{$('settings-status').textContent=message;$('sync-status').textContent=message;}
}
function refreshViewStatus(){
 var saved=viewStatus,old=saved.message,parts=saved.showBase?[saved.sync]:[];
 saved.items.forEach(function(item){parts.push(item.message);});
 saved.message=parts.join(' · ');
 if($('settings-status').textContent===old)$('settings-status').textContent=saved.message;
 if($('sync-status').textContent===old)$('sync-status').textContent=saved.message;
}
function clearRecoveredViewStatus(view){
 if(!viewStatus)return;
 var saved=viewStatus,found=-1; saved.items.some(function(item,i){if(sameView(item.view,view)){found=i;return true;}return false;});
 if(found<0)return;saved.items.splice(found,1);
 if(saved.items.length){refreshViewStatus();return;}
 viewStatus=null;statusIssue=saved.issue;
 if($('settings-status').textContent===saved.message)$('settings-status').textContent=saved.settings;
 if($('sync-status').textContent===saved.message)$('sync-status').textContent=saved.sync;
}
function searchKey(){var term=confirmedSearch.trim();return term?(state.catalog?state.catalog.catalogId:'session')+'|'+term.toLowerCase():null;}
function endSearchWork(outcome){if(!searchWork)return;Object.keys(searchWork.first).forEach(function(type){metrics.end(searchWork.first[type],outcome||'error',{aborted:1});});Object.keys(searchWork.complete).forEach(function(type){metrics.end(searchWork.complete[type],outcome||'error',{aborted:1});});searchWork=null;}
function clearSearchResults(outcome){cancelGlobalSearchPreparation();endSearchWork(outcome);searchResultsCache=null;}
function beginSearchArea(type){var key=searchKey();if(!key)return;if(!searchWork||searchWork.key!==key){endSearchWork('cancelled');searchWork={key:key,first:{},complete:{},seen:{},scanned:{}};}
 if(!searchWork.first[type]&&!searchWork.seen[type]){var miss=metrics.begin('search.cache');metrics.end(miss,'ok',{misses:1});searchWork.first[type]=metrics.begin('search.'+type+'.first');searchWork.complete[type]=metrics.begin('search.'+type+'.complete');searchWork.scanned[type]=0;searchWork.seen[type]=true;}}
function recordSearchResult(type,snapshot){if(!searchKey()||!searchWork||searchWork.key!==searchKey())return;
 var scanned=snapshot.scanned||0;searchWork.scanned[type]=(searchWork.scanned[type]||0)+scanned;if(searchWork.first[type]){metrics.end(searchWork.first[type],'ok',{records:searchWork.scanned[type]});delete searchWork.first[type];}
 if(snapshot.done&&searchWork.complete[type]){metrics.end(searchWork.complete[type],'ok',{records:searchWork.scanned[type]});delete searchWork.complete[type];}}
function finishAreaError(type){
 if(!searchWork)return;
 if(searchWork.first[type])metrics.end(searchWork.first[type],'error');
 if(searchWork.complete[type])metrics.end(searchWork.complete[type],'error');
 delete searchWork.first[type];delete searchWork.complete[type];delete searchWork.seen[type];
}
function searchAreaLabel(type){return type==='live'?'Live TV':type==='movies'?'Filme':'Serien';}
function updateSearchScope(){['live','movies','series'].forEach(function(type){var button=$('search-scope-'+type),active=state.view===type;button.classList.toggle('active',active);button.setAttribute('aria-pressed',active?'true':'false');});}
function updatePrimaryNavigation(){
 var selected=!$('settings').classList.contains('hidden')?'settings':activeScreen==='search'?'search':'library';
 document.querySelectorAll('.nav-btn').forEach(function(button){
  var active=button.getAttribute('data-screen')===selected&&(selected!=='library'||button.getAttribute('data-view')===state.view);
  button.classList.toggle('active',active);
 });
 updateSearchScope();
}
// Presentation only: the status text stays authoritative; kind is pending|partial|complete|empty|error.
function searchContext(){var term=confirmedSearch.trim(),scope=$('search-context');
 if(term){scope.textContent=searchAreaLabel(state.view)+' \u00b7 \u201e'+term+'\u201c';scope.classList.remove('hidden');}else{scope.textContent='';scope.classList.add('hidden');}
 $('search-focus').parentNode.classList.toggle('search-active',!!term);$('search-clear').classList.toggle('hidden',!term);updateSearchScope();}
function setSearchStatus(text,kind){var el=$('search-status');el.textContent=text||'';el.className='status'+(text&&kind?' search-'+kind:'');searchContext();}
function searchStatus(snapshot){var text=confirmedSearch.trim();if(!text){setSearchStatus('');return;}
 if(!snapshot||!snapshot.rows.length&&!snapshot.done)setSearchStatus('Suche läuft …','pending');
 else if(snapshot.done)setSearchStatus(snapshot.rows.length?'Suchbereich abgeschlossen. '+snapshot.rows.length+' Treffer auf dieser Seite.':snapshot.after===-1?'Keine Treffer in diesem Suchbereich.':'Keine Treffer auf dieser Seite.',snapshot.rows.length?'complete':'empty');
 else setSearchStatus('Erste Treffer verfügbar: '+snapshot.rows.length+' Treffer auf dieser Seite; weitere Ergebnisse werden beim Navigieren geladen.','partial');}
function listState(text,kind){var el=$('list-state');el.textContent=text||'';el.className='list-state'+(text?' list-'+(kind||'info'):' hidden');}
// Only a completed read may claim an empty result; an unfinished window says so.
function snapshotListState(snapshot){var term=confirmedSearch.trim();
 if(snapshot.rows.length){listState('');return;}
 if(snapshot.done)listState(term?'Keine Treffer f\u00fcr \u201e'+term+'\u201c in '+searchAreaLabel(state.view)+'.':'Keine Eintr\u00e4ge in diesem Bereich.','empty');
 else listState(term?'Noch keine Treffer in diesem Abschnitt; Weiter: Suche fortsetzen.':'Noch keine Eintr\u00e4ge in diesem Abschnitt; Weiter: fortsetzen.','partial');}
function viewIdentity(after,groupAnchor){
 return {catalogId:state.catalog&&state.catalog.catalogId,entries:state.entries,episodes:state.episodeList,type:state.view,term:confirmedSearch.trim().toLowerCase(),
  group:state.groupId,depth:state.local?seriesView.depth():0,after:after,groupAfter:groupAnchor};
}
function sameArea(a,b){return a&&a.catalogId===b.catalogId&&a.entries===b.entries&&a.episodes===b.episodes&&a.type===b.type&&a.term===b.term;}
function sameView(a,b){return sameArea(a,b)&&a.group===b.group&&a.depth===b.depth&&a.after===b.after&&a.groupAfter===b.groupAfter;}
// Page navigation alone may keep its coherent source page until the read settles.
function hasPublishedView(){return !!localSnapshot&&sameView(publishedView,viewIdentity(paging?paging.after:pageAfter,paging?paging.groupAfter:groupAfter));}
function viewRow(entry){return !resetInProgress&&entry&&hasPublishedView()&&localSnapshot.rows.indexOf(entry)>=0;}
function hasPublishedGroups(){
 var after=paging?paging.groupAfter:groupAfter;return publishedGroups&&sameArea(publishedGroups.view,viewIdentity(pageAfter,after))&&publishedGroups.view.groupAfter===after;
}
function viewOriginFocus(){return viewFocus&&ownsFocus(viewFocus.fallback)?viewFocus.saved:focusSnapshot();}
function handoffViewFocus(keepGroups){
 var saved=focusSnapshot(),el=saved.element;
 if(keepGroups&&el&&el.parentNode===$('category-list'))return;
 if(!el||el.parentNode!==$('items')&&el.parentNode!==$('category-list')&&['page-prev','page-next','groups-prev','groups-next','series-back','view-retry'].indexOf(el.id)<0)return;
 var fallback=activeScreen==='search'?$('search-focus'):$('search-btn');if(fallback.classList.contains('hidden'))fallback=document.querySelector('.nav-btn.active')||$('settings-btn');
 fallback.focus();viewFocus={saved:saved,fallback:focusSnapshot()};
}
function clearViewRetry(){if(document.activeElement===$('view-retry'))handoffViewFocus();viewReadFailed=false;$('view-retry').classList.add('hidden');}
function discardPublishedView(invalidateGroups){
 closeMovieDetail(false);
 var keepGroups=!invalidateGroups&&hasPublishedGroups();handoffViewFocus(keepGroups);localSnapshot=null;publishedView=null;highlightSearchGroup(null);
 itemList.setWindow([]);if(!keepGroups){publishedGroups=null;groupList.setWindow([]);}else groupList.refresh();
 ['page-prev','page-next','groups-prev','groups-next'].forEach(function(id){$(id).disabled=true;});
}
function showViewTitle(){$('view-title').textContent=state.episodeList?'Serienepisoden':state.view==='series'?seriesView.title():searchAreaLabel(state.view);}
function prepareLocalView(){
 clearViewRetry();
 if(hasPublishedView())return;
 discardPublishedView();syncArea();showViewTitle();$('item-count').textContent='';setListHint('');
 $('series-back').classList.toggle('hidden',state.view!=='series'||!seriesView.depth());
 listState(confirmedSearch.trim()?'Suche l\u00e4uft \u2026':'Liste wird geladen \u2026','pending');updateLiveInfo();
}
function showViewReadError(){
 viewReadFailed=true;$('catalog-pages').classList.remove('hidden');$('view-retry').classList.remove('hidden');
 $('item-count').textContent='';setListHint('');listState('Liste konnte nicht geladen werden. Bitte erneut versuchen.','error');updateLiveInfo();
}
function retryView(){if(viewReadFailed&&!resetInProgress){seriesIndexRecovery=false;renderLocal(false);}}
function liveArea(){return state.view==='live'&&!state.episodeList;}
function setListHint(text){
 $('list-hint').textContent=text;
 $('app').classList.toggle('live-hint-redundant',liveArea()&&activeScreen==='library'&&!confirmedSearch.trim()&&text==='Pfeile: navigieren / OK: auswählen');
}
function measuredRowHeight(){var probe=$('row-metric'),value=probe&&window.getComputedStyle?parseFloat(window.getComputedStyle(probe).height):NaN;return value>=24&&value<=128?Math.round(value):52;}
function posterLibrary(){return state.view==='movies'||state.view==='series'&&!state.episodeList&&!seriesView.depth();}
var geometryPending=false,posterWidth=0;
function libraryHidden(){var items=$('items');return $('app').classList.contains('detail-open')||!(items.clientWidth||items.getBoundingClientRect().width);}
function syncArea(){var app=$('app'),grid=posterLibrary();app.classList.toggle('area-live',liveArea());app.classList.toggle('area-series',state.view==='series');app.classList.toggle('poster-library',grid);
 if(!grid){geometryPending=false;itemList.setGeometry({columns:1,rowHeight:measuredRowHeight()});return;}
 // A hidden library has no content width; keep the last real geometry until it is revealed.
 if(libraryHidden()){geometryPending=true;return;}
 geometryPending=false;
 var metric=$('poster-metric'),css=window.getComputedStyle&&window.getComputedStyle(metric),height=css&&parseFloat(css.height)||440,min=css&&parseFloat(css.width)||220,gutter=css&&parseFloat(css.marginRight)||16;
 var width=posterWidth=$('items').clientWidth||$('items').getBoundingClientRect().width,columns=Math.max(1,Math.min(5,Math.floor((width+gutter)/(min+gutter))));
 itemList.setGeometry({columns:columns,rowHeight:height,width:Math.max(1,(width-(columns-1)*gutter)/columns),gutter:gutter});
}
var infoEntry,infoFocused,infoCurrent,infoImage;
function updateLiveInfo(){
 if(!liveArea())return;
 var items=$('items'),active=document.activeElement,row=active&&active.parentNode===items&&active.streamxKind==='item'&&!active.disabled&&active.streamxRecord?active:null,focused=!!row,i;
 if(!row)for(i=0;i<items.children.length;i+=1){var child=items.children[i];if(child.streamxKind==='item'&&!child.disabled&&child.streamxRecord&&child.classList.contains('selected')){row=child;break;}}
 if(!row||!viewRow(row.streamxRecord)){row=null;focused=false;}
 var entry=row?row.streamxRecord:null,current=activePlayback(),image=row&&row.logoPart&&row.logoPart.querySelector('img');
 var same=!!(entry&&current&&current.stableId&&current.stableId===entry.stableId);
 if(entry===infoEntry&&focused===infoFocused&&current===infoCurrent&&image===infoImage)return;
 var card=$('info-candidate'),logo=$('info-logo');card.classList.toggle('info-empty',!entry);card.classList.toggle('info-is-playing',same);
 $('info-candidate-label').textContent=focused?'Fokus':entry?'Auswahl':'Fokus';
 $('info-name').textContent=entry?entry.name||'Unbenannter Sender':'Kein Sender ausgew\u00e4hlt';$('info-group').textContent=entry?entry.group||'':'';
 if(image!==infoImage||!image&&entry!==infoEntry){logo.textContent='';if(image)logo.appendChild(image.cloneNode(false));else logo.textContent=entry?(entry.name||'?').charAt(0):'';}
 infoEntry=entry;infoFocused=focused;infoCurrent=current;infoImage=image;
 $('info-relation').textContent=!entry?'':same?'Dieser Sender l\u00e4uft gerade.':current?'Nicht die aktuelle Wiedergabe.':'';
 var playing=$('info-playing');playing.classList.toggle('info-empty',!current);
 $('info-playing-name').textContent=current?current.name||'Unbenannt':'Keine Wiedergabe';
 $('info-playing-group').textContent=current?(current.type==='live'?'':current.type==='movies'?'Film \u00b7 ':'Serie \u00b7 ')+(current.group||''):'';
 $('info-hint').textContent=!entry?'Pfeile: bl\u00e4ttern':same?'Pfeile: bl\u00e4ttern \u00b7 OK: zur laufenden Wiedergabe':'Pfeile: bl\u00e4ttern \u00b7 OK: Sender abspielen';
}
function searchPageCache(type){return searchResultsCache&&searchResultsCache.key===searchKey()&&searchResultsCache.views[type]||null;}
function cacheSearchArea(type,snapshot,parents,focusKey){
 var key=searchKey();if(!key||!state.local||state.episodeList||type==='series'&&type===state.view&&seriesView.depth())return;
 if(!searchResultsCache||searchResultsCache.key!==key)searchResultsCache={key:key,views:{}};
 var area=searchResultsCache.views[type]||(searchResultsCache.views[type]={pages:[]}),anchor=snapshot.requestAfter===undefined?snapshot.after:snapshot.requestAfter;
 var found=null,i;for(i=0;i<area.pages.length;i++)if(area.pages[i].anchor===anchor){found=area.pages[i];break;}
 var first=!area.pages.some(function(page){return page.first;});
 var page={anchor:anchor,first:found?found.first:first,snapshot:snapshot,parents:parents?parents.slice():[],focusKey:focusKey||snapshot.rows[0]&&snapshot.rows[0].stableId||null,used:Date.now()};
 if(found)area.pages.splice(area.pages.indexOf(found),1);area.pages.push(page);
 while(area.pages.length>3){var remove=-1;for(i=0;i<area.pages.length;i++)if(!area.pages[i].first){remove=i;break;}if(remove<0)break;area.pages.splice(remove,1);}
}
function cacheSearchSnapshot(snapshot){
 var focusKey=document.activeElement&&document.activeElement.streamxKind==='item'?document.activeElement.streamxKey:null;
 cacheSearchArea(state.view,snapshot,seriesParents,focusKey);
}
function cachedSearchSnapshot(view){
 var area=searchPageCache(view);if(!area||view==='series'&&seriesView.depth())return null;
 for(var i=0;i<area.pages.length;i++)if(area.pages[i].first)return area.pages[i];return null;
}
function activateCachedSearch(view){var cached=cachedSearchSnapshot(view);if(!cached)return false;
 if(cached.snapshot.catalogId!==state.catalog.catalogId)return false;
 var hit=metrics.begin('search.cache');metrics.end(hit,'ok',{hits:1});seriesParents=cached.parents.slice();state.groupId=cached.snapshot.groupId;
 if(viewOriginFocus().kind==='item')pendingFocus={kind:'item',last:false,key:cached.focusKey};
 applySnapshot(cached.snapshot,null,true);return true;}
function scheduleGlobalSearchPreparation(delay){
 if(!confirmedSearch.trim()||!state.local||!state.catalog||viewReadFailed)return;
 var key=searchKey();if(!searchPrep||searchPrep.key!==key)searchPrep={key:key,type:null,after:-1,busy:false};
 if(searchPrepTimer!==null||searchPrep.busy)return;
 searchPrepTimer=setTimeout(prepareNextSearchArea,delay===undefined?0:delay);
}
function searchPreparationBlockedByPlayback(){
 var playerState=player&&player.snapshot?player.snapshot().state:'IDLE';
 return document.hidden||['PLAYING','PAUSED','PREPARING','RETIRING','SEEKING','BLOCKED','RETRY_WAIT'].indexOf(playerState)>=0;
}
function prepareNextSearchArea(){
 searchPrepTimer=null;var prep=searchPrep;if(!prep||prep.key!==searchKey()||!state.local||!state.catalog||resetInProgress||syncRun||xtreamBusy)return;
 if(searchPreparationBlockedByPlayback())return;
 if(reading||viewLoading||paging||Date.now()-lastUserActivity<180){scheduleGlobalSearchPreparation(120);return;}
 var types=[state.view,'live','movies','series'],type=null,i,seen={};
 for(i=0;i<types.length;i++){var candidate=types[i];if(seen[candidate])continue;seen[candidate]=true;var area=searchPageCache(candidate);
  if(!(area&&area.pages.some(function(page){return page.first;}))){type=candidate;break;}}
 if(!type){searchPrep=null;var currentStatus=$('search-status').textContent;if(hasPublishedView()&&currentStatus.indexOf('übrigen Medienbereichen vorbereitet')<0)$('search-status').textContent=currentStatus+' Suche in den übrigen Medienbereichen vorbereitet.';return;}
 if(prep.type!==type){prep.type=type;prep.after=-1;}
 prep.busy=true;beginSearchArea(type);
 var after=prep.after,term=confirmedSearch.trim(),catalogId=state.catalog.catalogId,source=type==='series'?seriesView:dataSource;
 var request={type:type,catalogId:catalogId,groupId:null,search:term,searchAll:true,after:after,groupAfter:-1,backward:false,
  groupsBackward:false,reconcile:false,ensureGroup:false,preferFirst:true,metrics:metrics};
 request.current=function(){return searchPrep===prep&&prep.key===searchKey()&&state.local&&state.catalog&&state.catalog.catalogId===catalogId;};
 window.StreamXCatalogBrowser.load(source,request,function(error,snapshot){
  if(searchPrep!==prep)return;prep.busy=false;
  if(prep.key!==searchKey()||!state.local||!state.catalog||state.catalog.catalogId!==catalogId)return;
  if(error){finishAreaError(type);if(state.view===type&&hasPublishedView()&&!reading&&!viewLoading)setSearchStatus('Suche in '+searchAreaLabel(type)+' konnte nicht vorbereitet werden.','error');searchPrep=null;return;}
  if(!snapshot.rows.length&&!snapshot.done&&snapshot.nextAfter>after){prep.after=snapshot.nextAfter;if(!searchPreparationBlockedByPlayback())scheduleGlobalSearchPreparation(0);return;}
  snapshot.requestAfter=after;recordSearchResult(type,snapshot);
  cacheSearchArea(type,snapshot,[],snapshot.rows[0]&&snapshot.rows[0].stableId);
  prep.type=null;prep.after=-1;if(!searchPreparationBlockedByPlayback())scheduleGlobalSearchPreparation(0);
 });
}
function commitSearch(value){
 var next=typeof value==='string'?value.trim():'',oldKey=confirmedSearch.trim().toLowerCase(),newKey=next.toLowerCase();
 $('search').value=next;$('search-focus').textContent=next||'Suchbegriff eingeben';
 if(oldKey===newKey){confirmedSearch=next;if(activeScreen==='search'&&!next){showSearchEntry();return;}searchContext();retryView();return;}
 closeMovieDetail(false);
 navRevision++;readGeneration++;reading=null;pendingLocal=null;cancelSearch();clearSearchResults('cancelled');confirmedSearch=next;highlightSearchGroup(null);resetPaging(true,true);if(dataSource)dataSource.clearSearch();if(seriesView)seriesView.clearPath();seriesParents=[];selectionKey=null;pageAfter=-1;pageBackward=false;pageHistory=[];
 if(next){beginSearchArea(state.view);if(activeScreen==='search')showSearchResults();render();}else if(activeScreen==='search')showSearchEntry();else render();
}
function lastSync(){var stamp=state.catalog&&state.catalog.syncedAt,message=stamp?'Letzter erfolgreicher Abgleich: '+new Date(stamp).toLocaleString():'Noch kein lokaler Katalog.';$('last-sync').textContent=message;$('last-sync-settings').textContent=message;}
function syncControls(busy){
 var cancel=$('settings').classList.contains('hidden')?$('sync-cancel'):$('settings-cancel'),focused=document.activeElement;
 ['sync-cancel','settings-cancel'].forEach(function(id){$(id).classList.toggle('hidden',!syncRun);$(id).disabled=!syncRun;});
 if(busy&&syncRun&&(focused===$('load-playlist')||focused===$('load-xtream')))(settingsUsable(cancel)?cancel:settingsFallback()).focus();
 var refocus=busy?interruptCredentialEdit('playlist-url'):null;$('load-playlist').disabled=busy;$('load-xtream').disabled=busy;$('playlist-url').disabled=busy;$('playlist-url-focus').disabled=busy;remaskCredentials(false);
 if(refocus&&remoteContext()==='settings'&&$('reset-dialog').classList.contains('hidden'))(settingsUsable(refocus)?refocus:settingsFallback()).focus();
 if(!busy&&(focused===$('sync-cancel')||focused===$('settings-cancel'))){if(!$('settings').classList.contains('hidden'))(settingsUsable($('load-playlist'))?$('load-playlist'):settingsFallback()).focus();else $('settings-btn').focus();}
}
function errorDetail(error){
 var parts=[],code=error&&error.code;if(!/^(REPO|CATALOG)_[A-Z_]+$/.test(code||''))return '';parts.push(code);
 if(/^[A-Za-z]{1,40}Error$/.test(error.nativeName||''))parts.push(error.nativeName);
 if(/^[a-z][a-z-]{0,39}$/.test(error.subphase||''))parts.push(error.subphase);
 return ' ('+parts.join(' / ')+')';
}
function failure(error,view){
 var code=error&&error.code;
 if(error&&error.outcome==='uncertain')storageRecovery=true;
 // Uncertainty takes precedence over the first cause (for example an uncertain REPO_QUOTA).
 var message=code==='REPO_STORAGE_UNCERTAIN'||error&&error.outcome==='uncertain'?'Ergebnis eines Speichervorgangs ist unbestätigt; Änderungen bleiben bis zur Klärung gesperrt.':
  code==='REPO_CANCELLED'?'Synchronisierung abgebrochen.':code==='REPO_QUOTA'?'Der Speicher hat einen Schreibvorgang abgelehnt (Quote). Freier Speicher ist nicht messbar.':
  code==='REPO_CLEANUP_CHANGED'?'Bereinigung gestoppt. Katalogdaten fehlen oder haben sich geändert.':
  code==='REPO_CATALOG_NOT_EMPTY'?'Katalog nicht leer. Bitte zuerst „Katalog löschen“ bestätigen und danach erneut synchronisieren.':
  code==='REPO_PLAYER_STOP_FAILED'?'Wiedergabe konnte nicht sicher beendet werden. Der Katalog bleibt erhalten.':
  code==='REPO_SYNC_BUSY'?'Ein anderer Speichervorgang läuft. Bitte erneut versuchen.':
  code==='REPO_IDB_UNAVAILABLE'||code==='REPO_OPEN_FAILED'||code==='REPO_OPEN_BLOCKED'||code==='REPO_OPEN_TIMEOUT'||code==='REPO_OPEN_PENDING'?'Lokaler Speicher ist derzeit nicht verfügbar.':
  code==='REPO_DOWNLOAD_FAILED'||code==='REPO_DOWNLOAD_TIMEOUT'?'Download fehlgeschlagen. Netzwerk und Anbieterzugriff prüfen.':
  'Katalog konnte nicht vollständig geprüft oder gespeichert werden.';
 message+=(recoveryPending()?' Der gespeicherte Zustand wird geprüft; die Anzeige kann bis dahin veraltet sein.':state.catalog?' Der bisherige Katalog bleibt verfügbar.':' Bitte über PLAYLIST ausdrücklich synchronisieren.')+errorDetail(error);
 if(view){
  if(!viewStatus)viewStatus={settings:$('settings-status').textContent,sync:$('sync-status').textContent,issue:statusIssue,showBase:statusIssue,items:[],message:$('sync-status').textContent};
  var found=false;viewStatus.items.forEach(function(item){if(sameView(item.view,view)){item.message=message;found=true;}});
  if(!found)viewStatus.items.push({view:view,message:message});
  refreshViewStatus();
 }else status(message);
 statusIssue=true;if(!view&&viewStatus)viewStatus.issue=true;
 if(!state.catalog&&!state.entries.length&&!startupBusy)listState('Katalog konnte nicht geladen werden. Details in Einstellungen.','error');
}
// Late native outcomes: the repository re-reads and validates the persisted
// state and reports it here. A late publication is adopted through the normal
// sync-success path (no playback restart); a late reset clears browsing
// without stopping playback or reloading. Unverifiable state stays fenced.
var storageRecovery=false,recoveryKind=null;
function recoveryPending(){var d=repository.getStorageDiagnostics&&repository.getStorageDiagnostics();return storageRecovery||!!(d&&(d.recoveryRequired||d.uncertainTransactions));}
function recoveryRefused(){if(!recoveryPending())return false;status('Ein Speichervorgang ist noch unbestätigt. Änderungen bleiben bis zur Prüfung des gespeicherten Zustands gesperrt.');return true;}
function clearBrowsing(){
 clearSearchResults('cancelled');navRevision++;readGeneration++;playIntent++;cancelSearch();resetPaging();seriesView.reset();seriesParents=[];
 state.catalog=null;state.local=false;state.entries=[];state.selected=null;state.episodeList=null;renderMemory();lastSync();
}
function storageReconciled(error,result){
 if(startupBusy||syncRun||resetInProgress){setTimeout(function(){storageReconciled(error,result);},100);return;}
 var was=storageRecovery,kind=recoveryKind;storageRecovery=false;recoveryKind=null;
 if(error){
  if(integrityProblem(error)){invalidateActiveCatalog(error);return;}
  storageRecovery=true;recoveryKind=kind;status('Gespeicherter Zustand konnte nicht bestätigt werden; Änderungen bleiben gesperrt. Bitte die App neu starten.'+errorDetail(error));return;
 }
 var current=state.catalog?state.catalog.catalogId:null,persisted=result.catalog?result.catalog.catalogId:null;
 if(!state.local&&!state.catalog&&state.entries.length){if(was)status('Gespeicherter Zustand geprüft. Die aktuelle Xtream-Sitzung bleibt unverändert.');return;}
 if(persisted&&persisted!==current){
  adoptCatalog(result.catalog,result.activeUrl,null,kind==='reset'?'Kataloglöschung wurde nicht übernommen; der gespeicherte Katalog bleibt erhalten.':'Speichervorgang nachträglich bestätigt: '+result.catalog.count+' Einträge aktiv.'+(result.warning?' Einstellungsspiegel bitte später prüfen.':''));
  maintenance();return;
 }
 if(!persisted&&(current||kind==='reset')){clearBrowsing();status('Kataloglöschung bestätigt. Playlist-Adresse und Einstellungen bleiben erhalten; bitte ausdrücklich synchronisieren.');
  // Running playback is kept (no stop, restart or reload); the overlay drops deleted rows.
  if(playback&&playback.context()&&!sessionMode()){playback.refresh();toast(CATALOG_GONE);}
  return;}
 if(was)status(result.outcome==='committed'?'Gespeicherter Zustand geprüft; der angezeigte Katalog ist aktuell.':'Speichervorgang wurde nicht übernommen; der bisherige Katalog bleibt aktiv.');
}
function integrityProblem(error){return !!(error&&error.code==='REPO_ACTIVE_INVALID');}
function invalidateActiveCatalog(error){
 var invalidId=state.catalog&&state.catalog.catalogId;if(invalidId)blockedCatalogId=invalidId;
 clearSearchResults('cancelled');navRevision++;readGeneration++;playIntent++;cancelSearch();resetPaging();seriesView.reset();
 state.catalog=null;state.local=false;state.entries=[];state.selected=null;
 player.stop();playback.reset();renderMemory();openSettings();failure(error);
 repository.getActive(function(recoveryError,recovered){if(!recoveryError&&recovered)reloadAfterRecovery();});
}
function reloadAfterRecovery(){
 var stopStarted=Date.now();
 function check(){
  var snapshot=player.snapshot();
  if(snapshot.state==='BLOCKED'||Date.now()-stopStarted>=30000){failure({code:'REPO_PLAYER_STOP_FAILED'});return;}
  if(snapshot.busy||snapshot.pending||['RETIRING','PREPARING','SEEKING'].indexOf(snapshot.state)>=0){setTimeout(check,50);return;}
  if(['IDLE','ERROR','SUSPENDED'].indexOf(snapshot.state)<0){failure({code:'REPO_PLAYER_STOP_FAILED'});return;}
  window.location.reload();
 }
 check();
}
function progress(p){
 var labels={downloading:'Playlist wird heruntergeladen…',parsing:'Playlist wird verarbeitet…',staging:'Verarbeiten und Speichern: '+p.entries+' Einträge',validating:'Gespeicherte Einträge werden geprüft: '+p.entries,preparing:'Neue Ansicht wird vorbereitet…',publishing:'Geprüfter Katalog wird aktiviert…'};
 status(labels[p.phase]||'Lokaler Katalog wird vorbereitet…');
}
function focusSnapshot(){
 var el=document.activeElement;
 return {element:el,key:el&&el.streamxKey,type:el&&el.streamxRecord&&el.streamxRecord.type,kind:el&&el.streamxKind,index:el&&el.streamxIndex||0,context:remote&&remote.context()};
}
function ownsFocus(saved){var current=focusSnapshot();return saved&&saved.element===current.element&&saved.key===current.key&&saved.context===current.context;}
function restoreFocus(saved){
 var current=document.activeElement;
 if(current&&current.tagName==='INPUT'&&editingField===current||!$('operation-dialog').classList.contains('hidden'))return;
 var modal=!$('playback-error').classList.contains('hidden')?$('playback-error'):!$('settings').classList.contains('hidden')?$('settings'):!$('vod-resume').classList.contains('hidden')?$('vod-resume'):null;
 if(modal){if(modal===$('settings')&&!$('reset-dialog').classList.contains('hidden')){if(!current||!$('reset-dialog').contains(current)||!settingsUsable(current))$('reset-no').focus();return;}if(!current||!modal.contains(current)||(modal===$('settings')?!settingsUsable(current):current.disabled))(modal===$('settings')?settingsFallback():modal===$('vod-resume')?$('vod-continue'):$('dismiss-error')).focus();return;}
 if(vod&&vod.visible()&&current&&$('vod-controls').contains(current)&&!current.disabled)return;
 if(playback&&playback.context()&&(current===video||current&&$('playback-overlay').contains(current)&&!current.disabled))return;
 if(saved.element&&($('playback-overlay').contains(saved.element)||saved.element===video||$('settings').contains(saved.element))&&document.documentElement.contains(saved.element)&&!saved.element.disabled&&(saved.element.offsetWidth||saved.element.offsetHeight))return;
 if(saved.kind&&(saved.kind==='group'?groupList:itemList).focusKey(saved.key))return;
 if(saved.element&&(!saved.kind||saved.element.streamxKey===saved.key)&&document.documentElement.contains(saved.element)&&!saved.element.disabled&&(saved.element.offsetWidth||saved.element.offsetHeight))return;
 if(current&&current!==document.body&&document.documentElement.contains(current)&&!current.disabled&&current!==saved.element&&
  !(viewFocus&&saved===viewFocus.saved&&ownsFocus(viewFocus.fallback))&&(current.offsetWidth||current.offsetHeight))return;
 if(saved.kind&&(saved.kind==='group'?groupList:itemList).focus(saved.index))return;
 var children=Array.prototype.slice.call(saved.kind==='group'?$('category-list').children:$('items').children).filter(function(b){return b.tagName==='BUTTON'&&!b.disabled;}),i,target=null;
 if(saved.kind)for(i=0;i<children.length;i+=1)if(children[i].streamxKey===saved.key){target=children[i];break;}
 if(!target&&saved.kind)target=children[Math.min(saved.index,children.length-1)];
 if(!target&&saved.element&&/^groups-/.test(saved.element.id)&&groupList.focus(groupList.stats().index))return;
 if(!target&&saved.element&&/^page-/.test(saved.element.id))target=children[0];
 (target||document.querySelector('.nav-btn.active')||$('settings-btn')).focus();
}
function dropOffscreenLogo(b){
 if(!posterLibrary()||b.logoContext===-1||b.logoPart.children.length)return;
 var root=$('items'),top=parseFloat(b.style.top)||0,height=parseFloat(b.style.height)||0;
 if(libraryHidden()||top>=root.scrollTop+root.clientHeight||top+height<=root.scrollTop){releaseLogo(b);b.logoContext=-1;}
}
function remeasureLibrary(){if(!geometryPending||!localSnapshot||libraryHidden())return;syncArea();itemList.resize();confirmGeometry();}
// A newly painted window can add a vertical scrollbar and narrow the content box; fit tiles to the actual width.
function confirmGeometry(){if(posterLibrary()&&!libraryHidden()&&$('items').clientWidth&&$('items').clientWidth!==posterWidth)syncArea();fitListRows();}
function fitListRows(){
 var root=$('items'),old=root.style.maxHeight,step=itemList.rowHeight(),rows,border,limit;
 if(libraryHidden()||!step)return;
 root.style.maxHeight='';
 rows=Math.floor(root.clientHeight/step);border=root.offsetHeight-root.clientHeight;
 limit=rows>0?(rows*step+border)+'px':'';
 if(old===limit){root.style.maxHeight=old;return;}
 root.style.maxHeight=limit;itemList.resize();
}
function bindItem(b,entry,index,defer){
 releaseLogo(b);
 b.streamxKey=entry.stableId||('session-'+index);b.streamxKind='item';b.streamxIndex=index;b.streamxRecord=entry;
 b.titlePart.textContent=entry.name;b.groupPart.textContent=entry.group;b.logoPart.innerHTML='';
 b.logoPart.textContent=(entry.name||'?').charAt(0);
 b.logoContext=-1;if(!defer)requestLogo(b,entry,index);
 b.classList.toggle('selected',selectionKey?selectionKey===entry.stableId:!!(state.selected&&(state.selected.stableId?state.selected.stableId===entry.stableId:state.selected===entry)));
 var active=activePlayback();b.classList.toggle('now-playing-entry',!!(active&&active.stableId===entry.stableId));
}
function requestLogo(b,entry,index){
 if(!entry.logo||b.logoContext===logoContext||b.logoPart.children.length)return;
 var poster=b.parentNode===$('items')&&posterLibrary();
 function visible(){var parent=b.parentNode,top=parent&&parent.scrollTop||0,row=parseFloat(b.style.top);
  if(!poster)row=index*(parseFloat(b.style.height)||52);else if(libraryHidden())return false;
  return row<top+(parent&&parent.clientHeight||520)&&row+(parseFloat(b.style.height)||52)>top;}
 if(poster&&!visible())return;
 var key=b.streamxKey,binding=b.streamxBinding,context=logoContext;b.logoContext=context;
 var inView=visible();if(b.logoTimer)clearTimeout(b.logoTimer);
 b.logoTimer=setTimeout(function(){b.logoTimer=null;
  if(poster&&!visible()){b.logoContext=-1;return;}
  if(context!==logoContext||b.streamxKey!==key||b.streamxBinding!==binding||b.disabled||!document.documentElement.contains(b))return;
  // Not displayed now: allow a later paint in the same context to request it again.
  if(!(b.offsetWidth||b.offsetHeight)||!$('player-panel').classList.contains('hidden')&&!$('playback-overlay').contains(b)){b.logoContext=-1;return;}
  logos.request(key,entry.logo,b,function(image){if(!image||context!==logoContext||b.streamxKey!==key||b.streamxBinding!==binding||b.disabled||!document.documentElement.contains(b))return;b.logoPart.innerHTML='';b.logoPart.appendChild(image.cloneNode(false));if(b===document.activeElement||b.classList.contains('selected'))updateLiveInfo();});
 },inView?40:100);
}
function highlightSearchGroup(groupId,groupName){
 searchFocusGroupId=confirmedSearch.trim()?groupId||null:null;
 var marker=$('search-group-highlight');if(searchFocusGroupId){marker.textContent='Suchtreffer-Gruppe: '+(groupName||'Unbekannte Gruppe');marker.classList.remove('hidden');}
 else{marker.textContent='';marker.classList.add('hidden');}
 Array.prototype.forEach.call($('category-list').children,function(button){
  if(button.streamxKind==='group')button.classList.toggle('search-result-group',!!searchFocusGroupId&&button.streamxKey===searchFocusGroupId);
 });
}
function focusItem(entry){if(viewRow(entry)){rememberSelection(entry);highlightSearchGroup(entry.groupId||entry.group,entry.group);updateLiveInfo();}}
function itemButton(entry,index,overlayOnly){
 var h=metrics.begin('dom.create'),b=document.createElement('button'),copy=document.createElement('span');b.className='item';b.streamxKind='item';b.logoPart=document.createElement('span');b.logoPart.className='logo';copy.className='item-copy';b.titlePart=document.createElement('span');b.titlePart.className='item-title';b.groupPart=document.createElement('span');b.groupPart.className='item-group';copy.appendChild(b.titlePart);copy.appendChild(b.groupPart);b.appendChild(b.logoPart);b.appendChild(copy);
 if(!overlayOnly){b.addEventListener('focus',function(){if(!b.disabled)focusItem(b.streamxRecord);});b.addEventListener('click',function(){var e=b.streamxRecord;if(b.disabled||!viewRow(e)||movieDetail)return;rememberSelection(e,true);flushSelection();if(e.type==='series'&&!e.uiEpisode)openSeries(e);else if(e.type==='movies')openMovieDetail(b);else play(e);});}if(entry)bindItem(b,entry,index,true);metrics.end(h,'ok',{nodes:5});return b;
}
function bindGroup(b,g,index){b.textContent=g.name+' ('+g.count+')';b.streamxKey=g.id;b.streamxKind='group';b.streamxIndex=index;b.streamxRecord=g;b.classList.toggle('active',g.id===state.groupId);b.classList.toggle('search-result-group',!!searchFocusGroupId&&g.id===searchFocusGroupId);}
function groupButton(group,index){var b=document.createElement('button');b.className='category';b.addEventListener('click',function(){var g=b.streamxRecord;if(resetInProgress||b.disabled||!g||!hasPublishedGroups()||publishedGroups.rows.indexOf(g)<0)return;
 if(paging)groupAfter=paging.groupAfter;
 resetPaging(true,true);rememberOnRender=true;if(seriesView&&state.local&&state.view==='series'&&!confirmedSearch.trim()){seriesView.clearPath();seriesParents=[];}if(groupMeasurement)metrics.end(groupMeasurement,'error');groupMeasurement=metrics.begin('group.change');pageBackward=false;groupsBackward=false;state.groupId=g.id;state.category=g.name;pageAfter=-1;pageHistory=[];navRevision+=1;
 clearLogoContext();
 if(state.local&&state.view==='live'&&!confirmedSearch.trim()){liveGroup=g.id;repository.setLiveGroup(g.id,function(e){if(e)status('Gruppenauswahl konnte nicht gespeichert werden.');});}render();
 });if(group)bindGroup(b,group,index);return b;}
var itemList=window.StreamXVirtualList.create({root:$('items'),document:document,maxRows:40,create:function(){return itemButton(null,0);},bind:function(b,e,i){bindItem(b,e,i,true);},onFocus:focusItem,release:releaseLogo,mark:function(b,e){dropOffscreenLogo(b);requestLogo(b,e,b.streamxIndex);b.classList.toggle('selected',selectionKey?selectionKey===e.stableId:!!state.selected&&state.selected.stableId===e.stableId);},key:function(e){return e.stableId;}});
var groupList=window.StreamXVirtualList.create({root:$('category-list'),document:document,maxRows:24,create:function(){return groupButton(null,0);},bind:bindGroup,mark:function(b,g){b.classList.toggle('active',g.id===state.groupId);},key:function(g){return g.id;}});
function prepareNodes(snapshot){snapshot.itemNodes=snapshot.rows.slice(0,40).map(itemButton);snapshot.groupNodes=snapshot.groups.slice(0,24).map(groupButton);return snapshot;}
function requestView(reconcile){
 var focused=viewOriginFocus();if(reconcile&&!$('settings').classList.contains('hidden')&&settingsReturnFocus&&settingsReturnFocus.kind==='item')focused=settingsReturnFocus;return {type:state.view,catalogId:state.catalog&&state.catalog.catalogId,groupId:state.groupId,search:confirmedSearch.trim(),searchAll:!!confirmedSearch.trim(),after:pageAfter,groupAfter:groupAfter,
  backward:!reconcile&&pageBackward,before:pageBefore,groupsBackward:!reconcile&&groupsBackward,groupsBefore:groupsBefore,reconcile:!!reconcile,ensureGroup:!!reconcile,preferFirst:true,metrics:metrics,selectedId:state.selected&&state.selected.stableId,focusId:focused.kind==='item'&&focused.type===state.view?focused.key:null};
}
function currentIntent(snapshot){var request=requestView(true);return snapshot.revision===navRevision&&snapshot.selectedId===request.selectedId&&snapshot.focusId===request.focusId;}
function applySnapshot(snapshot,expectedFocus,fromCache){
 cancelSearch();
 var h=metrics.begin('dom.update'),saveSelection=rememberOnRender||!!pendingFocus;rememberOnRender=false;
 if(expectedFocus&&!ownsFocus(expectedFocus))pendingFocus=null;
 var active=document.activeElement;
 if(active&&(active.parentNode===$('items')&&!snapshot.rows.length||active.parentNode===$('category-list')&&!snapshot.groups.length))handoffViewFocus();
 var focus=viewOriginFocus();
 if(localSnapshot&&localSnapshot.catalogId&&localSnapshot.catalogId!==snapshot.catalogId){pageHistory=[];groupHistory=[];}
 state.groupId=snapshot.groupId;state.category=snapshot.group?snapshot.group.name:'';pageAfter=snapshot.after;groupAfter=snapshot.groupAfter;localSnapshot=snapshot;
 if(state.view==='live'&&state.groupId&&(!playback||!playback.context()))liveGroup=state.groupId;
 if(snapshot.selectedMatch&&state.selected&&state.selected.stableId===snapshot.selectedMatch.stableId)state.selected=snapshot.selectedMatch;
 publishedView=null;syncArea();groupList.setWindow(snapshot.groups);itemList.setWindow(snapshot.rows);confirmGeometry();snapshot.itemNodes=null;snapshot.groupNodes=null;
 publishView();rebindMovieDetail();showViewTitle();
 seriesSettle(snapshot);itemCount(snapshot);
 setListHint(snapshot.rows.length?'Pfeile: navigieren / OK: ausw\u00e4hlen':snapshot.done?'Keine Treffer in diesem Suchbereich.':'Suchabschnitt ohne Treffer; mit Weiter fortsetzen.');
 snapshotListState(snapshot);searchStatus(snapshot);seriesFailureText(snapshot);if(!fromCache){recordSearchResult(state.view,snapshot);cacheSearchSnapshot(snapshot);}
 if(state.view==='series'&&seriesView.stats().limited)setListHint('Indexgrenze: Einträge einzeln abspielbar. Pfeile / OK wie gewohnt.');
 $('page-prev').disabled=!!snapshot.previousDone;$('page-next').disabled=snapshot.done;
 $('groups-prev').disabled=!!snapshot.groupsPreviousDone;$('groups-next').disabled=snapshot.groupsDone;
 $('catalog-pages').classList.remove('hidden');$('group-pages').classList.remove('hidden');$('series-back').classList.toggle('hidden',state.view!=='series'||!seriesView.depth());fitListRows();
 finishPaging(focus);viewFocus=null;if(searchHierarchyPending!==null){if(searchHierarchyPending===navRevision&&activeScreen==='search'&&snapshot.rows.length){rememberSelection(snapshot.rows[0],true);flushSelection();}searchHierarchyPending=null;}if(!restoringSelection&&saveSelection)rememberSelection(document.activeElement&&document.activeElement.parentNode===$('items')?document.activeElement.streamxRecord:snapshot.rows[0]||null);updateLiveInfo();metrics.end(h,'ok',{rows:itemList.stats().nodes,groups:groupList.stats().nodes});measuredReady();if(confirmedSearch.trim()&&state.local)scheduleGlobalSearchPreparation(0);
}
function publishView(){publishedView=viewIdentity(pageAfter,groupAfter);publishedGroups={view:publishedView,rows:localSnapshot.groups};clearViewRetry();}
function itemCount(snapshot){
 var depth=state.view==='series'?seriesView.depth():0,total=depth?seriesView.hierarchyCount():null;
 var text=total===null?snapshot.rows.length+' auf dieser Seite':total+' '+(depth===1?(total===1?'Staffel':'Staffeln'):(total===1?'Episode':'Episoden'))+(total>snapshot.rows.length?' · '+snapshot.rows.length+' auf dieser Seite':'');
 $('item-count').textContent=text+(state.view!=='series'?'':snapshot.provisional&&seriesView.stats().building?' · vorläufig, Serienindex wird aufgebaut …':snapshot.indexFailed?' · Serienindex unvollständig':'');
}
// A provisional Series title page outlived its scan: either the index completed
// (exact end known) or it failed (rows stay valid, end unknown, Weiter retries).
function seriesSettle(snapshot){
 if(!snapshot||!snapshot.provisional||state.view!=='series'||seriesView.depth()||seriesView.stats().building)return false;
 var total=state.catalog?seriesView.titleCount({catalogId:state.catalog.catalogId,search:confirmedSearch,groupId:snapshot.groupId}):null;
 snapshot.provisional=false;if(total===null)snapshot.indexFailed=true;else if(snapshot.nextAfter+1>=total)snapshot.done=true;return true;
}
function seriesFailureText(snapshot){if(!snapshot.indexFailed||state.view!=='series')return;setListHint('Serienindex unvollständig. Weiter: erneut versuchen.');if(confirmedSearch.trim())setSearchStatus('Suche in Serien unvollständig; Weiter: erneut versuchen.','error');}
function seriesSettleShown(){
 if(!hasPublishedView()||!seriesSettle(localSnapshot))return;var s=localSnapshot,next=$('page-next');itemCount(s);snapshotListState(s);searchStatus(s);seriesFailureText(s);if(s.done)recordSearchResult('series',{scanned:0,done:true});
 if(s.done&&document.activeElement===next){if(!$('page-prev').disabled)$('page-prev').focus();else itemList.focus(itemList.stats().index);}
 next.disabled=s.done;
}
function renderLocal(reconcile,done,staleRetried){
 if(resetInProgress){pendingLocal=null;if(done)done({code:'REPO_RESET_IN_PROGRESS'});return;}
 if(activeScreen==='search'&&confirmedSearch.trim())showSearchResults();
 if(confirmedSearch.trim()){beginSearchArea(state.view);setSearchStatus('Suche läuft …','pending');}else setSearchStatus('');
 prepareLocalView();
 if(reading){pendingLocal={reconcile:reconcile,done:done};return;}
 var requestedAfter=pageAfter,owner={generation:++readGeneration,revision:navRevision,focus:focusSnapshot(),view:viewIdentity(pageAfter,groupAfter)};reading=owner;viewLoading=true;
 if(state.view==='series')$('item-count').textContent=confirmedSearch.trim()?'Serientitel werden durchsucht…':'Serien werden lokal geordnet…';
 var titleStart=state.view==='series'&&!seriesView.depth()&&pageAfter===-1?Date.now():null;
 var request=requestView(reconcile);
 request.current=function(){return reading===owner&&owner.revision===navRevision&&owner.generation===readGeneration&&state.local&&!state.episodeList&&sameView(owner.view,viewIdentity(pageAfter,groupAfter));};
 function loaded(e,snapshot){
  if(reading!==owner)return;reading=null;viewLoading=false;
  if(pendingLocal||owner.revision!==navRevision||owner.generation!==readGeneration){var next=pendingLocal;pendingLocal=null;if(searchTimer!==null)return;if(state.local&&!state.episodeList)renderLocal(next?next.reconcile:true,next&&next.done);return;}
  if(!state.local||state.episodeList)return;
  if(paging&&paging.cancelled){paging=null;pendingFocus=null;settlePageStatus();return;}
  if(!sameView(owner.view,viewIdentity(pageAfter,groupAfter))||!e&&snapshot.catalogId!==state.catalog.catalogId)e={code:'REPO_STALE_PAGE'};
  if(e&&e.code==='REPO_STALE_PAGE'&&!staleRetried&&$('settings').classList.contains('hidden')){
   staleRetried=true;reading=owner;viewLoading=true;
   repository.getMetadata(function(bad,metadata){
    if(reading!==owner)return;
    if(bad||!metadata||metadata.catalogId!==owner.view.catalogId){loaded(bad||{code:'REPO_STALE_PAGE'});return;}
    if(!request.current()||pendingLocal||!$('settings').classList.contains('hidden')){loaded({code:'REPO_STALE_PAGE'});return;}
    reading=null;viewLoading=false;renderLocal(reconcile,done,true);
   });return;
  }
  if(e){
   if(integrityProblem(e)){invalidateActiveCatalog(e);if(done)done(e);return;}
   cancelGlobalSearchPreparation();
   if(confirmedSearch.trim()){finishAreaError(state.view);setSearchStatus('Suche in '+searchAreaLabel(state.view)+' fehlgeschlagen.','error');}
   if(paging&&paging.revision===navRevision){var failed=paging;pageAfter=failed.after;groupAfter=failed.groupAfter;pageBackward=failed.backward;pageBefore=failed.before;groupsBackward=failed.groupsBackward;groupsBefore=failed.groupsBefore;paging=null;pendingFocus=null;pageError=failed;
    if(hasPublishedView()&&e.code!=='REPO_STALE_PAGE'){restoreFocus(ownsFocus(failed.focus)?failed.focus:focusSnapshot());setListHint('Laden fehlgeschlagen. Rechts zum Pager, OK: erneut versuchen.');}
    else{pageAfter=-1;groupAfter=-1;pageBackward=false;groupsBackward=false;pageError=null;discardPublishedView(e.code==='REPO_STALE_PAGE');}}
   else if(e.code==='REPO_STALE_PAGE'){pageAfter=-1;groupAfter=-1;pageBackward=false;groupsBackward=false;discardPublishedView(true);}
   if(!hasPublishedView())showViewReadError();
   if(e.code!=='REPO_STALE_PAGE')failure(e,owner.view);if(done)done(e);return;}
  if(confirmedSearch.trim()&&!paging&&!pageBackward&&!snapshot.rows.length&&!snapshot.done&&snapshot.nextAfter>pageAfter){
   pageAfter=snapshot.nextAfter;
   var searchRevision=navRevision;
   searchYieldTimer=setTimeout(function(){searchYieldTimer=null;if(searchRevision===navRevision)renderLocal(false,done);},0);return;
  }
  if(paging&&pendingFocus&&pendingFocus.kind==='item'&&!snapshot.rows.length){
   var terminal=pageBackward?snapshot.previousDone:snapshot.done,anchor=pageBackward?snapshot.previousAnchor:snapshot.nextAfter,oldAnchor=pageBackward?pageBefore:pageAfter;
   if(!terminal&&anchor!==undefined&&anchor!==oldAnchor){if(pageBackward)pageBefore=anchor;else pageAfter=anchor;viewLoading=true;var revision=navRevision;pagingTimer=setTimeout(function(){pagingTimer=null;if(revision===navRevision)renderLocal(false,done);},0);return;}
   if(terminal&&localSnapshot&&localSnapshot.rows.length){if(pageBackward)localSnapshot.previousDone=true;else localSnapshot.done=true;snapshot=localSnapshot;pendingFocus=null;}
  }
  try{snapshot.requestAfter=requestedAfter;applySnapshot(snapshot,owner.focus);
  if(titleStart!==null&&snapshot.rows.length&&state.view==='series'){
   var titleEnd=metrics.begin('series.dom');metrics.end(titleEnd,'ok',{rows:snapshot.rows.length,elapsed:Math.max(0,Date.now()-titleStart)});
  }
  clearRecoveredViewStatus(owner.view);if(done)done(null);}catch(ignore){status('Ansicht konnte nicht geladen werden. Katalog bleibt gespeichert.');if(done)done({code:'REPO_PREPARE_FAILED'});}
 }
 window.StreamXCatalogBrowser.load(state.view==='series'?seriesView:dataSource,request,loaded);
}
function render(){if(state.local&&!state.episodeList){renderLocal(false);return;}viewLoading=false;readGeneration+=1;renderMemory();}
function maintenance(){setTimeout(function(){if(!resetInProgress&&!syncRun&&!xtreamBusy&&!recoveryPending()){var h=metrics.begin('startup.background');repository.cleanup(function(e){metrics.end(h,e?'error':'ok');if(e&&e.code!=='REPO_SYNC_BUSY')$('last-sync').textContent+=' · Speicherpflege später erneut versuchen.';});}},0);}
function renderMemory(){
 if(activeScreen==='search'&&confirmedSearch.trim())showSearchResults();
 if(movieDetail&&!sameArea(movieDetail.view,viewIdentity(pageAfter,groupAfter)))closeMovieDetail(false);
 var focus=focusSnapshot(),h=metrics.begin('dom.update'),entries=state.episodeList||state.entries;
 if(entries!==sessionEntries||sessionType!==state.view){sessionEntries=entries;sessionType=state.view;sessionRows=state.episodeList||entries.filter(function(e){return e.type===state.view;});sessionIndex=window.StreamXListData.session(sessionRows);state.groupId=null;pageAfter=-1;groupAfter=-1;}
 if(restoreEpisode){state.groupId=restoreEpisode.groupId;pageAfter=restoreEpisode.after;groupAfter=restoreEpisode.groupAfter;focus=restoreEpisode.focus;restoreEpisode=null;}
 var groups=sessionIndex.groups,g=null;groups.some(function(v){if(v.id===state.groupId){g=v;return true;}return false;});if(!g)g=groups[0]||null;state.groupId=g&&g.id;state.category=g?g.name:'';
 var text=confirmedSearch.trim(),answer=sessionIndex.query(text?null:state.groupId,text,pageBackward?pageBefore:pageAfter===-1?null:pageAfter,pageBackward?'prev':'next',text?50:100),rows=answer.items.map(function(v){var entry=Object.create(v.entry);entry.stableId='session-'+(state.episodeList?'episode':state.view)+'-'+v.sequence;entry.sequence=v.sequence;return entry;});
 if(paging&&pendingFocus&&pendingFocus.kind==='item'&&!rows.length){
  if(!answer.done){if(pageBackward)pageBefore=answer.after;else pageAfter=answer.after;viewLoading=true;var revision=navRevision;pagingTimer=setTimeout(function(){pagingTimer=null;if(revision===navRevision){viewLoading=false;renderMemory();}},0);metrics.end(h,'ok',{rows:0,groups:0});return;}
  if(localSnapshot&&localSnapshot.rows.length){if(pageBackward)localSnapshot.previousDone=true;else localSnapshot.done=true;pageAfter=paging.after;pendingFocus=null;$('page-prev').disabled=localSnapshot.previousDone;$('page-next').disabled=localSnapshot.done;finishPaging(focus);metrics.end(h,'ok',{rows:0,groups:0});return;}
 }
 var shownGroups=groups.slice(groupAfter+1,groupAfter+51),active=document.activeElement;
 if(active&&(active.parentNode===$('items')&&!rows.length||active.parentNode===$('category-list')&&!shownGroups.length))handoffViewFocus();
 publishedView=null;syncArea();groupList.setWindow(shownGroups);itemList.setWindow(rows);confirmGeometry();
 showViewTitle();$('item-count').textContent=startupBusy&&!entries.length?'':rows.length+' auf dieser Seite';
 if(text)setSearchStatus(answer.done?(rows.length?'Suche abgeschlossen.':'Keine Suchergebnisse gefunden.'):'Treffer verfügbar; weitere Ergebnisse beim Navigieren.',answer.done?(rows.length?'complete':'empty'):'partial');else setSearchStatus('');
 if(pageBackward)pageAfter=rows.length?rows[0].sequence-1:-1;
 localSnapshot={rows:rows,previousDone:pageBackward?answer.done:pageAfter===-1,previousAnchor:pageBackward?answer.after:undefined,groups:shownGroups,nextAfter:pageBackward&&rows.length?rows[rows.length-1].sequence:answer.after,done:pageBackward?false:answer.done,nextGroupAfter:groupAfter+50,groupsDone:groupAfter+51>=groups.length};
 publishView();rebindMovieDetail();
 $('page-prev').disabled=localSnapshot.previousDone;$('page-next').disabled=localSnapshot.done;$('groups-prev').disabled=groupAfter===-1;$('groups-next').disabled=localSnapshot.groupsDone;
 $('catalog-pages').classList.remove('hidden');$('group-pages').classList.remove('hidden');$('series-back').classList.toggle('hidden',!state.episodeList);fitListRows();if(startupBusy&&!entries.length)listState('Katalog wird geprüft …','pending');else snapshotListState(localSnapshot);finishPaging(focus);viewFocus=null;updateLiveInfo();metrics.end(h,'ok',{rows:itemList.stats().nodes,groups:groupList.stats().nodes});measuredReady();
}
function describe(entry){return {type:entry.type,groupId:entry.groupId||entry.group||state.groupId,catalogId:entry.catalogId||null,session:!entry.catalogId};}
function openMovieDetail(button){
 var entry=button.streamxRecord;if(!viewRow(entry)||entry.type!=='movies')return;
 movieDetail={entry:entry,view:publishedView,revision:navRevision,focus:focusSnapshot()};detailReading=false;
 detailText(entry);
 $('detail-status').textContent='';var cover=$('detail-cover'),image=button.logoPart.querySelector('img');cover.textContent=(entry.name||'?').charAt(0);if(image){cover.textContent='';cover.appendChild(image.cloneNode(false));}
 $('detail-play').disabled=false;$('movie-detail').classList.remove('hidden');$('detail-play').focus();$('app').classList.add('detail-open');clearLogoContext();
}
function closeMovieDetail(restore){
 if(!movieDetail)return;var old=movieDetail,active=document.activeElement,owned=$('movie-detail').contains(active);movieDetail=null;detailReading=false;playIntent++;
 // Hide the detail and remeasure the revealed library before any focus restoration.
 $('movie-detail').classList.add('hidden');$('app').classList.remove('detail-open');remeasureLibrary();
 if(owned){if(restore&&sameView(old.view,publishedView)&&hasPublishedView())restoreFocus(old.focus);else (activeScreen==='search'?$('search-focus'):$('search-btn')).focus();}
$('detail-cover').textContent='';$('detail-title').textContent='';$('detail-group').textContent='';$('detail-format').textContent='';$('detail-status').textContent='';$('detail-play').disabled=false;
 if(restore)itemList.refresh(false);
}
function playMovieDetail(){
 var own=movieDetail;if(!own||detailReading||remoteContext()!=='movie-detail')return;
 if(own.stale||!viewRow(own.entry)||!sameView(own.view,publishedView)){retireMovieDetail();return;}
 own.revision=navRevision;
 var focus=focusSnapshot();detailReading=true;$('detail-status').textContent='Medium wird geprüft …';
 function current(){return movieDetail===own&&own.revision===navRevision&&sameView(own.view,publishedView)&&viewRow(own.entry)&&ownsFocus(focus);}
 function ready(error,entry){
  if(movieDetail!==own)return;detailReading=false;
  if(!current()){$('detail-status').textContent='Auswahl geändert. Bitte erneut abspielen.';return;}
  if(error||!entry){if(error&&integrityProblem(error)){invalidateActiveCatalog(error);return;}$('detail-status').textContent='Medium nicht verfügbar. Bitte zur Bibliothek zurückkehren und erneut auswählen.';return;}
  $('detail-status').textContent='';play(entry);
 }
 if(own.entry.catalogId)dataSource.getById({stableId:own.entry.stableId,catalogId:own.entry.catalogId},ready);else ready(null,own.entry);
}
function detailText(entry){$('detail-title').textContent=entry.name;$('detail-group').textContent=entry.group||'';
 $('detail-format').textContent=typeof entry.container==='string'&&/^[a-z0-9]{1,12}$/i.test(entry.container)?entry.container.toUpperCase():'';}
function retireMovieDetail(){
 var own=movieDetail;if(!own)return;own.stale=true;detailReading=false;playIntent++;
 if(document.activeElement===$('detail-play'))$('detail-back').focus();$('detail-play').disabled=true;
 $('detail-status').textContent='Dieser Titel ist in der aktuellen Ansicht nicht mehr verfügbar. Bitte mit Zurück zur Bibliothek wechseln.';
}
// A same-view publication replaces row objects; keep the detail only for the verified current record.
function rebindMovieDetail(){
 var own=movieDetail;if(!own||own.stale)return;if(!hasPublishedView()){retireMovieDetail();return;}
 var rows=localSnapshot.rows,match=null,i;
 for(i=0;i<rows.length;i+=1)if(rows[i].type==='movies'&&rows[i].stableId===own.entry.stableId&&rows[i].catalogId===own.entry.catalogId){match=rows[i];break;}
 if(!match){retireMovieDetail();return;}
 if(match===own.entry&&sameView(own.view,publishedView))return;
 var reading=detailReading;detailReading=false;if(reading)playIntent++;
 movieDetail={entry:match,view:publishedView,revision:navRevision,focus:own.focus};detailText(match);
 $('detail-status').textContent=reading?'Ansicht aktualisiert. Bitte erneut abspielen.':'';
}
$('detail-play').addEventListener('click',playMovieDetail);
$('detail-back').addEventListener('click',function(){closeMovieDetail(true);});
function leavePlayback(current,group){
 clearLogoContext();itemList.refresh();
 if(movieDetail){($('detail-play').disabled?$('detail-back'):$('detail-play')).focus();return;}
 if(!current||current.type!=='live'||state.view!=='live'){if(!itemList.focusKey(state.selected&&state.selected.stableId))itemList.focus(0);return;}
 if(group===state.groupId&&itemList.focusKey(current.entry.stableId))return;
 pageBackward=false;groupsBackward=false;state.groupId=group;pageAfter=-1;groupAfter=-1;navRevision+=1;var revision=navRevision;
 pendingFocus={kind:'item',last:false};
 if(state.local){prepareLocalView();dataSource.getById({stableId:current.entry.stableId},function(e,entry){if(revision!==navRevision||state.view!=='live'||playback.context())return;if(!e&&entry&&entry.groupId===group)pageAfter=entry.sequence-1;renderLocal(false);});}
 else {if(current.groupId===group)pageAfter=current.entry.sequence-1;renderMemory();}
}
function saveLibraryFocus(){
 var saved=focusSnapshot(),el=saved.element;
 if(saved.kind==='item'||saved.kind==='group'||el&&/^(page|groups)-/.test(el.id))lastLibraryFocus=saved;
}
document.addEventListener('focus',function(e){focusRevision++;if(activeScreen==='library')saveLibraryFocus();},true);
function captureSearchReturn(){
 var focus=lastLibraryFocus&&lastLibraryFocus.type===state.view?lastLibraryFocus:focusSnapshot();
 if(focus.kind!=='item'&&focus.kind!=='group'&&!(focus.element&&/^(page|groups)-/.test(focus.element.id))){
  var key=selectionKey||state.selected&&state.selected.stableId||null;
  focus={element:null,key:key,type:state.view,kind:key?'item':null,index:itemList.stats().index,context:'items'};
 }
 return {catalogId:state.catalog&&state.catalog.catalogId,view:state.view,groupId:state.groupId,category:state.category,selected:state.selected,
  episodeList:state.episodeList,pageAfter:pageAfter,groupAfter:groupAfter,pageBackward:pageBackward,pageBefore:pageBefore,groupsBackward:groupsBackward,groupsBefore:groupsBefore,
  pageHistory:pageHistory.slice(),groupHistory:groupHistory.slice(),seriesParents:seriesParents.slice(),seriesPath:seriesView.snapshotPath(),
  selectionKey:selectionKey,search:confirmedSearch,focus:focus,itemScroll:$('items').scrollTop,groupScroll:$('category-list').scrollTop};
}
function setSearchScreenVisible(){
 $('app').classList.add('search-screen');$('search-head').classList.remove('hidden');$('search-line').classList.remove('hidden');
 $('library-head').classList.add('hidden');$('app').classList.remove('search-entry');$('tv-layout').classList.remove('hidden');
}
function showSearchResults(){
 $('app').classList.remove('search-entry');$('tv-layout').classList.remove('hidden');$('catalog-pages').classList.remove('hidden');$('group-pages').classList.remove('hidden');
 $('search-head').classList.remove('hidden');$('search-line').classList.remove('hidden');$('library-head').classList.add('hidden');
}
function showSearchEntry(){
 if(activeScreen!=='search')return;
 $('app').classList.add('search-entry');$('tv-layout').classList.add('hidden');
 $('movie-detail').classList.add('hidden');$('catalog-pages').classList.add('hidden');$('group-pages').classList.add('hidden');
 itemList.setWindow([]);groupList.setWindow([]);localSnapshot=null;publishedView=null;publishedGroups=null;
 $('page-prev').disabled=true;$('page-next').disabled=true;$('groups-prev').disabled=true;$('groups-next').disabled=true;
 $('view-retry').classList.add('hidden');listState('');highlightSearchGroup(null);
 setSearchStatus('Suchbegriff eingeben und Suchbereich wählen.','entry');updatePrimaryNavigation();
}
function enterSearch(){
 if(resetInProgress||activeScreen==='search'||!$('settings').classList.contains('hidden'))return;
 if(movieDetail)closeMovieDetail(false);
 flushSelection();searchReturn=captureSearchReturn();activeScreen='search';
 navRevision++;readGeneration++;reading=null;pendingLocal=null;cancelSearch();cancelGlobalSearchPreparation();clearSearchResults('cancelled');
 resetPaging(true,true);pageBackward=false;groupsBackward=false;pageAfter=-1;groupAfter=-1;pageHistory=[];groupHistory=[];
 if(state.view==='series'&&seriesView.depth())seriesView.detach();
 seriesView.clearPath();seriesParents=[];state.episodeList=null;sessionEntries=null;
 state.groupId=null;state.category='';selectionKey=null;
 setSearchScreenVisible();$('search').value=confirmedSearch;$('search-focus').textContent=confirmedSearch||'Suchbegriff eingeben';
 if(confirmedSearch.trim())render();else showSearchEntry();
 updatePrimaryNavigation();$('search-focus').focus();
}
function restoreSearchFocus(saved){
 if(saved.focus.kind==='item'&&!saved.focus.key&&itemList.focus(saved.focus.index))return;
 if(saved.focus.kind&&saved.focus.kind==='item'&&itemList.focusKey(saved.focus.key))return;
 if(saved.focus.kind&&saved.focus.kind==='group'&&groupList.focusKey(saved.focus.key))return;
 restoreFocus(saved.focus);
}
function leaveSearch(nextArea){
 if(activeScreen!=='search'||!searchReturn)return;
 var saved=searchReturn;searchReturn=null;
 navRevision++;readGeneration++;reading=null;pendingLocal=null;cancelSearch();cancelGlobalSearchPreparation();clearSearchResults('cancelled');
 if(dataSource)dataSource.clearSearch();activeScreen='library';$('app').classList.remove('search-screen','search-entry');
 $('search-head').classList.add('hidden');$('search-line').classList.add('hidden');$('library-head').classList.remove('hidden');$('tv-layout').classList.remove('hidden');
 if(saved.catalogId!==(state.catalog&&state.catalog.catalogId)){
  saved.groupId=null;saved.category='';saved.selected=null;saved.episodeList=null;saved.pageAfter=-1;saved.groupAfter=-1;
  saved.pageBackward=false;saved.pageBefore=null;saved.groupsBackward=false;saved.groupsBefore=null;saved.pageHistory=[];saved.groupHistory=[];
  saved.seriesPath=null;saved.seriesParents=[];saved.selectionKey=null;saved.search='';saved.itemScroll=0;saved.groupScroll=0;
  saved.focus={element:null,key:null,type:saved.view,kind:'item',index:0,context:'items'};
  liveGroup=null;$('items').scrollTop=0;$('category-list').scrollTop=0;
 }
 state.view=saved.view;state.groupId=saved.groupId;state.category=saved.category;state.selected=saved.selected;
 state.episodeList=saved.episodeList;pageAfter=saved.pageAfter;groupAfter=saved.groupAfter;pageBackward=saved.pageBackward;pageBefore=saved.pageBefore;
 groupsBackward=saved.groupsBackward;groupsBefore=saved.groupsBefore;pageHistory=saved.pageHistory.slice();groupHistory=saved.groupHistory.slice();
 seriesParents=saved.seriesParents.slice();seriesView.restorePath(saved.seriesPath,saved.search);selectionKey=saved.selectionKey;confirmedSearch=saved.search;
 $('search').value=confirmedSearch;$('search-focus').textContent=confirmedSearch||'Suchbegriff eingeben';
 lastLibraryFocus=saved.focus;viewFocus=null;
 updatePrimaryNavigation();
 if(nextArea){confirmedSearch='';$('search').value='';$('search-focus').textContent='Suchbegriff eingeben';setView(nextArea);(document.querySelector('.nav-btn.active')||$('settings-btn')).focus();return;}
 (document.querySelector('.nav-btn.active')||$('settings-btn')).focus();
 var owner=focusSnapshot(),revision=navRevision,focusOwner=focusRevision,catalogId=state.catalog&&state.catalog.catalogId;
 function restore(error){
  if(error||revision!==navRevision||focusOwner!==focusRevision||activeScreen!=='library'||catalogId!==(state.catalog&&state.catalog.catalogId)||!ownsFocus(owner))return;
  $('items').scrollTop=saved.itemScroll;$('category-list').scrollTop=saved.groupScroll;restoreSearchFocus(saved);
 }
 if(state.local){pendingFocus=null;rememberOnRender=false;renderLocal(false,restore);}
 else {renderMemory();restore();}
}
function setSearchScope(view){
 if(activeScreen!=='search'||resetInProgress||['live','movies','series'].indexOf(view)<0||state.view===view)return;
 closeMovieDetail(false);cancelGlobalSearchPreparation();navRevision++;readGeneration++;reading=null;pendingLocal=null;cancelSearch();
 resetPaging(true,true);rememberOnRender=false;selectionKey=null;pageBackward=false;groupsBackward=false;state.view=view;state.episodeList=null;state.category='';state.groupId=null;
 pageAfter=-1;groupAfter=-1;pageHistory=[];groupHistory=[];seriesParents=[];seriesView.clearPath();if(view==='series'&&confirmedSearch.trim())seriesView.restorePath(null,confirmedSearch);episodeGeneration++;
 updateSearchScope();
 if(confirmedSearch.trim()){beginSearchArea(state.view);if(!activateCachedSearch(view))render();scheduleGlobalSearchPreparation(0);}else showSearchEntry();
}
function navigateToArea(view){if(activeScreen==='search'){leaveSearch(view);return;}setView(view);}
function startVideo(entry,resumeAt){state.selected=entry;if(state.catalog&&entry.type===state.view&&entry.catalogId===state.catalog.catalogId)rememberSelection(entry,true);$('player-placeholder').classList.add('hidden');$('now-title').textContent=entry.name;$('now-group').textContent=entry.group;player.select(entry,null,false,resumeAt);Array.prototype.forEach.call($('items').children,function(b){b.classList.toggle('selected',b.streamxKey===entry.stableId);});}
function play(entry){if(resetInProgress||blockedCatalogId&&entry.catalogId===blockedCatalogId)return;clearLogoContext();var intent=++playIntent;if(entry.catalogId&&state.catalog&&entry.catalogId!==state.catalog.catalogId){var staleFocus=focusSnapshot();dataSource.getById({stableId:entry.stableId},function(error,current){if(intent!==playIntent||!ownsFocus(staleFocus))return;if(error||!current){toast('Medium nicht mehr im aktiven Katalog. Bitte erneut auswählen.');return;}play(current);});return;}if(entry.type!=='live'&&(!player.valid()||!player.entry()||player.entry().stableId!==entry.stableId)){vod.request(entry,function(position,confirmed){if(confirmed&&entry.catalogId){var focus=focusSnapshot();dataSource.getById({stableId:entry.stableId},function(error,current){if(intent!==playIntent||!ownsFocus(focus))return;if(error||!current){toast('Medium nicht mehr im aktiven Katalog. Bitte erneut auswählen.');return;}playback.start(current,describe(current),position);});return;}playback.start(entry,describe(entry),position);});return;}playback.start(entry,describe(entry));}
function setView(view){
 if(resetInProgress||['live','movies','series'].indexOf(view)<0)return;
 if(activeScreen==='search'){setSearchScope(view);return;}
 closeMovieDetail(false);
 var searching=!!confirmedSearch.trim();searchFocusGroupId=null;highlightSearchGroup(null);resetPaging(true,true);readGeneration++;reading=null;pendingLocal=null;rememberOnRender=true;if(!searching){seriesView.clearPath();seriesParents=[];}cancelSearch();episodeReturn=null;restoreEpisode=null;clearLogoContext();selectionKey=null;pageBackward=false;groupsBackward=false;episodeGeneration+=1;state.view=view;state.episodeList=null;state.category='';state.groupId=view==='live'?liveGroup:null;pageAfter=-1;groupAfter=-1;pageHistory=[];groupHistory=[];navRevision+=1;
 updatePrimaryNavigation();if(searching&&state.local&&activateCachedSearch(view))return;render();
}
var editingField=null,resetInProgress=false,afterExplicitReset=false;
// Phase 3D: credential-bearing values are never mirrored into visible or accessible text.
// One in-memory draft per explicit edit: Enter/IME Done commit to the form value
// (persistence still happens only after a successful sync); Back/Escape/IME Cancel
// and system interruptions (close, dialog, sync, background, pagehide) restore the
// pre-edit value, including empty. An ordinary element blur commits like before; a
// window-level blur (focus stays on the field) does not end the edit.
var credentialIds=['playlist-url','xtream-host','xtream-user','xtream-pass'],credentialMasked='•••••••• (hinterlegt)',credentialLabels={},credentialNames={'playlist-url':'Playlist-URL','xtream-host':'Xtream-Server-URL','xtream-user':'Xtream-Benutzername','xtream-pass':'Xtream-Passwort'},editDraft=null;
function usable(node){return !!node&&!node.disabled&&!node.classList.contains('hidden');}
function settingsUsable(node){if(!usable(node)||!document.documentElement.contains(node))return false;while(node&&node.classList){if(node.classList.contains('hidden'))return false;node=node.parentNode;}return true;}
function activeSettingsCategory(){var categories=$('settings').querySelectorAll('[data-settings-category]'),active=null;Array.prototype.forEach.call(categories,function(button){if(button.getAttribute('aria-pressed')==='true')active=button;});return active;}
function settingsPanelControls(){var panels=$('settings').querySelectorAll('[data-settings-panel]'),panel=null;Array.prototype.forEach.call(panels,function(el){if(!el.classList.contains('hidden'))panel=el;});return panel?Array.prototype.slice.call(panel.querySelectorAll('button:not([disabled]),input:not([disabled]),#storage-status,#metrics-panel')).filter(function(el){var r=el.getBoundingClientRect();return settingsUsable(el)&&r.width>0&&r.height>0&&(!window.getComputedStyle||window.getComputedStyle(el).visibility!=='hidden')&&(el.id!=='storage-status'||!!el.textContent);}):[];}
function settingsFallback(){var controls=settingsPanelControls();return controls[0]||activeSettingsCategory()||$('close-settings');}
function maskCredential(id){if(!credentialLabels)return;var field=$(id),button=$(id+'-focus');if(!field||!button||editingField===field)return;var text=field.value?credentialMasked:credentialLabels[id];if(button.textContent!==text)button.textContent=text;var name=credentialNames[id]+(field.value?', hinterlegt':', leer');if(button.getAttribute('aria-label')!==name)button.setAttribute('aria-label',name);}
// Delayed writers (startup configuration, sync adoption) never overwrite an active
// edit: they replace the value Cancel would restore instead.
function setCredentialValue(id,value){var field=$(id);if(editDraft&&editDraft.field===field&&editingField===field){editDraft.previous=value;return;}field.value=value;maskCredential(id);}
// Ends an active credential edit (restoring the pre-edit value) without moving focus;
// returns the proxy that should regain focus if the editor owned it, else null.
function interruptCredentialEdit(only){var field=editingField;if(!field||!credentialIds||credentialIds.indexOf(field.id)<0||!field.streamxInterrupt||only&&field.id!==only)return null;var owned=document.activeElement===field;field.streamxInterrupt(false);return owned?$(field.id+'-focus'):null;}
function remaskCredentials(endEdit){
 if(!credentialIds)return;
 if(endEdit&&editingField&&credentialIds.indexOf(editingField.id)>=0&&editingField.streamxInterrupt)editingField.streamxInterrupt();
 credentialIds.forEach(maskCredential);
}
['search','playlist-url','xtream-host','xtream-user','xtream-pass'].forEach(function(id){
 var field=$(id), button=$(id+'-focus'), label=button.textContent, credential=id!=='search';if(credential)credentialLabels[id]=label;
 // mode: 'submit' | 'cancel' | 'blur' | 'interrupt'
 function finish(returnFocus,mode){
  if(editingField!==field)return;
  var draft=editDraft;editDraft=null;editingField=null;
  if(id==='search'){
   if(mode==='submit')commitSearch(field.value);
   else field.value=confirmedSearch;
  }else if((mode==='cancel'||mode==='interrupt')&&draft&&draft.field===field)field.value=draft.previous;
  field.classList.add('hidden');
  button.classList.remove('hidden');
  if(credential)$('credential-warning').classList.add('hidden');
  if(id==='search')button.textContent=confirmedSearch||label;else maskCredential(id);
  if(returnFocus){if(credential?settingsUsable(button):usable(button))button.focus();else if(credential&&!$('settings').classList.contains('hidden'))settingsFallback().focus();}
 }
 button.addEventListener('click',function(){
  if(button.disabled)return;
  if(editingField&&editingField!==field&&editingField.streamxEnd)editingField.streamxEnd();
  editDraft={field:field,previous:field.value};
  button.classList.add('hidden');field.classList.remove('hidden');editingField=field;
  if(credential)$('credential-warning').classList.remove('hidden');
  field.focus();
 });
 field.addEventListener('input',function(){lastUserActivity=Date.now();});
 field.addEventListener('blur',function(){if(credential&&document.activeElement===field)return;finish(false,'blur');});
 field.addEventListener('compositionstart',function(){if(id==='search')searchComposing=true;});
 field.addEventListener('compositionend',function(){if(id==='search')searchComposing=false;});
 field.streamxFinish=function(submit){
  if(id==='search'&&searchComposing)return;
  finish(true,submit?'submit':'cancel');
 };
 field.streamxEnd=function(){finish(false,'blur');};
 if(credential)field.streamxInterrupt=function(returnFocus){var focused=document.activeElement===field;finish(returnFocus===false?false:focused&&!$('settings').classList.contains('hidden'),'interrupt');};
});
function dismissReset(){
 $('reset-dialog').classList.add('hidden');$('catalog-reset').focus();
}
$('catalog-reset').addEventListener('click',function(){
 remaskCredentials(true);$('reset-dialog').classList.remove('hidden');$('reset-no').focus();
});
$('reset-no').addEventListener('click',dismissReset);
$('reset-yes').addEventListener('click',function(){
 if($('reset-dialog').classList.contains('hidden')||resetInProgress)return;
 dismissReset();
 if(startupBusy||syncRun||xtreamBusy){status('Bitte nach Abschluss der Synchronisierung erneut versuchen. Der Katalog bleibt erhalten.');return;}
 if(recoveryRefused())return;
 resetInProgress=true;cancelStorageInfo();
 remaskCredentials(true);$('operation-dialog').classList.remove('hidden');$('operation-message').textContent='Wiedergabe wird sicher beendet …';$('operation-message').focus();
 cancelGlobalSearchPreparation();endSearchWork('cancelled');cancelSearch();navRevision++;readGeneration++;episodeGeneration++;playIntent++;pendingLocal=null;reading=null;resetPaging();seriesView.reset();readBudget.purge();
 vod.suspend();var stopStarted=Date.now();
 function failReset(code,error){resetInProgress=false;$('operation-dialog').classList.add('hidden');var uncertain=!!(error&&error.outcome==='uncertain');var message=code==='REPO_PLAYER_STOP_FAILED'?'Wiedergabe konnte nicht sicher beendet werden; der Katalog bleibt erhalten.':code==='REPO_SYNC_BUSY'?'Ein anderer Speichervorgang läuft; der Katalog wurde nicht gelöscht.':uncertain?'Ergebnis der Kataloglöschung ist unbestätigt; die Kataloganzeige bleibt bis zur Prüfung leer und Änderungen bleiben gesperrt.':code==='REPO_STORAGE_UNCERTAIN'?'Ein Speichervorgang ist noch unbestätigt; der Katalog wurde nicht gelöscht.':'Kataloglöschung fehlgeschlagen; vorhandene Daten und Einstellungen bleiben erhalten.';
  // The catalog may already be deleted: never show possibly removed rows as available.
  if(uncertain){storageRecovery=true;recoveryKind='reset';clearBrowsing();}
  status(message+(error?errorDetail(error):' ('+code+')'));toast(message);if(state.local)renderLocal(true);}
 function clearCatalog(){
  if(!resetInProgress)return;
  var snapshot=player.snapshot();
  if(snapshot.state==='BLOCKED'){failReset('REPO_PLAYER_STOP_FAILED');return;}
  if(snapshot.busy||snapshot.pending||snapshot.state==='RETIRING'||snapshot.state==='PREPARING'||snapshot.state==='SEEKING'){
   if(Date.now()-stopStarted>=30000){failReset('REPO_PLAYER_STOP_FAILED');return;}
   setTimeout(clearCatalog,50);return;
  }
  if(['IDLE','ERROR','SUSPENDED'].indexOf(snapshot.state)<0){failReset('REPO_PLAYER_STOP_FAILED');return;}
  $('operation-message').textContent='Katalogdaten werden entfernt …';
  playback.reset();state.selected=null;
  repository.resetCatalog(function(error){
   if(error){failReset(error.code||'REPO_STORAGE_FAILED',error.code?error:null);return;}
   clearSearchResults('cancelled');
   window.location.reload();
  },function(phase){$('operation-message').textContent=phase==='verifying'?'Löschabschluss wird überprüft …':'Katalogdaten werden entfernt …';});
 }
 player.stop();clearCatalog();
});
var fullResetController=null,fullResetActive=false;
function dismissFullReset(){$('full-reset-dialog').classList.add('hidden');$('full-reset').focus();}
$('full-reset').addEventListener('click',function(){
 if(resetInProgress||!$('reset-dialog').classList.contains('hidden'))return;
 remaskCredentials(true);$('full-reset-dialog').classList.remove('hidden');$('full-reset-no').focus();
});
$('full-reset-no').addEventListener('click',dismissFullReset);
$('full-reset-restart').addEventListener('click',function(){
 if(!fullResetActive||!fullResetController)return;
 var resetStatus=fullResetController.status();
 if(resetStatus.returnSafe===true){
  fullResetActive=false;resetInProgress=false;fullResetController=null;
  $('operation-dialog').classList.add('hidden');
  status('Ein anderer Speichervorgang läuft. Die Datenbank wurde nicht geändert; bitte später erneut versuchen.');
  $('full-reset').focus();return;
 }
 if(resetStatus.restartSafe===true)window.location.reload();
});
document.addEventListener('click',function(event){
 if(fullResetActive&&event.target!==$('full-reset-restart')){event.preventDefault();event.stopPropagation();}
 else if(!$('full-reset-dialog').classList.contains('hidden')&&!$('full-reset-dialog').contains(event.target)){event.preventDefault();event.stopPropagation();}
},true);
$('full-reset-yes').addEventListener('click',function(){
 if($('full-reset-dialog').classList.contains('hidden')||resetInProgress)return;
 dismissFullReset();
 if(startupBusy||syncRun||xtreamBusy){status('Bitte nach Abschluss der Synchronisierung erneut versuchen. Die Datenbank bleibt erhalten.');return;}
 if(recoveryRefused())return;
 resetInProgress=true;fullResetActive=true;if(selectionTimer!==null)clearTimeout(selectionTimer);selectionTimer=null;selectionPending=null;cancelStorageInfo();remaskCredentials(true);
 $('operation-dialog').classList.remove('hidden');$('operation-message').textContent='Wiedergabe wird sicher beendet …';$('operation-message').focus();
 $('full-reset-restart').classList.add('hidden');$('full-reset-restart').textContent='App neu starten';
 cancelGlobalSearchPreparation();endSearchWork('cancelled');cancelSearch();navRevision++;readGeneration++;episodeGeneration++;playIntent++;pendingLocal=null;reading=null;resetPaging();seriesView.reset();readBudget.purge();
 vod.suspend();var stopStarted=Date.now();
 function updateFullReset(info){
  if(info.returnSafe===true){
   $('operation-message').textContent='Ein anderer Speichervorgang läuft. Die Datenbank wurde nicht geändert. Kehren Sie zur App zurück und versuchen Sie es später erneut.';
   $('full-reset-restart').textContent='Zur App zurückkehren';$('full-reset-restart').classList.remove('hidden');$('full-reset-restart').focus();
  }else if(info.restartSafe===true){
   $('operation-message').textContent=info.phase==='complete'?'Datenbank gelöscht. Die App kann jetzt ausdrücklich neu gestartet werden. Ein Import erfolgt nicht automatisch.':'Die Löschung wurde nicht begonnen. Die App kann ausdrücklich neu gestartet werden.';
   $('full-reset-restart').classList.remove('hidden');$('full-reset-restart').focus();
  }else if(info.phase==='failed'){
   $('operation-message').textContent='Ergebnis unbestätigt. Datenbankzugriffe und Neustart bleiben gesperrt.';
  }else if(info.phase==='pending')$('operation-message').textContent='Datenbanklöschung läuft; Abschluss wird überprüft …';
  else $('operation-message').textContent='Speicher wird für die Löschung vorbereitet …';
 }
 function stopped(){
  if(!fullResetActive)return;
  var snapshot=player.snapshot();
  if(snapshot.state==='BLOCKED'||Date.now()-stopStarted>=30000){
   fullResetActive=false;resetInProgress=false;$('operation-dialog').classList.add('hidden');
   status('Wiedergabe konnte nicht sicher beendet werden; die Datenbank bleibt erhalten.');$('full-reset').focus();return;
  }
  if(snapshot.busy||snapshot.pending||['RETIRING','PREPARING','SEEKING'].indexOf(snapshot.state)>=0){setTimeout(stopped,50);return;}
  if(['IDLE','ERROR','SUSPENDED'].indexOf(snapshot.state)<0){
   fullResetActive=false;resetInProgress=false;$('operation-dialog').classList.add('hidden');
   status('Wiedergabe konnte nicht sicher beendet werden; die Datenbank bleibt erhalten.');$('full-reset').focus();return;
  }
  playback.reset();state.selected=null;
  fullResetController=window.StreamXMaintenanceController.create({
   enterMaintenance:function(cb){repository.enterMaintenance(cb);},
   preflight:window.StreamXMaintenanceSource.create({indexedDB:window.indexedDB,keyRange:window.IDBKeyRange}),
   storage:window.localStorage,indexedDB:window.indexedDB,onState:updateFullReset
  });
  fullResetController.start(true,function(){updateFullReset(fullResetController.status());});
 }
 player.stop();stopped();
});
// Storage information: immediate pending text in a dedicated status line,
// one request at a time, an independent UI deadline and stale-result fencing.
var storageInfoRun=null,storageInfoToken=0;
function storageStatus(message){$('storage-status').textContent=message;}
function storageDetails(){return storageSummary().replace('Speicher: ','Letzte Speicheroperation: ').replace(/ \/ (?=Fehlerphase:|Fehler:|Bereinigungsfehler:|Lease-Freigabe:|entfernte Generationen:|entfernte Datensaetze:|Bereinigung offen:|unbestätigte Transaktionen:|Reset-Terminal:)/g,'\n');}
function storageInfoPhaseSummary(phases){return phases?'\nLesephasen ms (Läufe): Metadaten '+phases.metadataMs+' ('+phases.metadataRuns+'), Einträge '+phases.entryMs+' ('+phases.entryRuns+'), Abschlussprüfung '+phases.verifyMs+' ('+phases.verifyRuns+'), aktiv '+(phases.active||'keine')+' '+(phases.active?phases.activeMs+' ms':''):'';}
function cancelStorageInfo(){storageInfoToken++;var run=storageInfoRun;storageInfoRun=null;if(!run)return;clearTimeout(run.timer);$('storage-status').textContent='Speicherinformationen abgebrochen.';if(run.handle&&run.handle.cancel)run.handle.cancel();}
$('storage-info').addEventListener('click',function(){
 if(storageInfoRun){storageStatus('Speicherinformationen werden noch ermittelt …');return;}
 var token=++storageInfoToken,run={timer:null,handle:null};storageInfoRun=run;
 storageStatus('Speicherinformationen werden ermittelt …');
 run.timer=setTimeout(function(){if(storageInfoRun!==run)return;cancelStorageInfo();storageStatus('Speicherinformationen: Zeitlimit erreicht. Bitte später erneut versuchen. '+storageSummary());},25000);
 run.handle=repository.storageInfo(function(e,v){
  if(storageInfoRun!==run||token!==storageInfoToken)return;
  clearTimeout(run.timer);storageInfoRun=null;
  if(e){storageStatus('Speicherinformationen fehlgeschlagen'+errorDetail(e)+'\n'+storageDetails());return;}
  var scope=v.complete?' (vollständig gelesen; keine garantierte Momentaufnahme)':' (unvollständig: '+(v.status==='interrupted'?'Katalog wurde währenddessen geändert':v.status==='deadline'?'Zeitlimit':'abgebrochen')+')';
  storageStatus('Aktiver Katalog: '+(state.catalog?state.catalog.count:'–')+' / Gesamtbestand zu Messbeginn: '+(typeof v.totalEntries==='number'?v.totalEntries:'offen')+'\nGezählte Einträge: '+v.entries+'\nGenerationen: '+v.generations+' / Gruppen: '+v.groups+'\nLogische Größe (Schätzung): '+v.bytes+' Bytes'+scope+storageInfoPhaseSummary(v.phases)+'\n'+storageDetails());
 });
});
function settingsCategory(name){var categories=$('settings').querySelectorAll('[data-settings-category]'),panels=$('settings').querySelectorAll('[data-settings-panel]');Array.prototype.forEach.call(categories,function(button){var active=button.getAttribute('data-settings-category')===name;button.classList.toggle('active',active);button.setAttribute('aria-pressed',active?'true':'false');});Array.prototype.forEach.call(panels,function(panel){panel.classList.toggle('hidden',panel.getAttribute('data-settings-panel')!==name);});}
function renderAbout(){var version='nicht verfügbar',platform='nicht verfügbar';try{var appInfo=window.tizen&&window.tizen.application&&window.tizen.application.getCurrentApplication().appInfo;if(appInfo&&appInfo.version)version=appInfo.version;}catch(ignore){}try{var info=window.tizen&&window.tizen.systeminfo;if(info&&info.getCapability)platform=info.getCapability('http://tizen.org/feature/platform.version')||platform;}catch(ignore){}if(platform==='nicht verfügbar'&&window.navigator&&navigator.userAgent)platform=navigator.userAgent;$('about-version').textContent='Version: '+version;$('about-platform').textContent='Plattform: '+platform;}
Array.prototype.forEach.call($('settings').querySelectorAll('[data-settings-category]'),function(button){var select=function(){settingsCategory(button.getAttribute('data-settings-category'));};button.addEventListener('focus',select);button.addEventListener('click',select);});
function openSettings(){if(!$('settings').classList.contains('hidden'))return;remaskCredentials(true);settingsReturnFocus=focusSnapshot();if(playback)playback.suspend();renderAbout();$('app').classList.add('settings-active');$('settings').classList.remove('hidden');updatePrimaryNavigation();settingsFallback().focus();}
function closePlayer(){if(playback&&playback.context())playback.navigate('Back');}
function closeSettings(){clearSyncApproval();if(resetInProgress)return;cancelStorageInfo();remaskCredentials(true);$('settings').classList.add('hidden');$('app').classList.remove('settings-active');updatePrimaryNavigation();var saved=settingsReturnFocus;if(vod&&vod.visible()){if(saved&&saved.element&&$('vod-controls').contains(saved.element)&&!saved.element.disabled)saved.element.focus();else $('vod-play').focus();return;}if(playback&&playback.context()){if(saved&&!saved.kind&&saved.element&&$('playback-overlay').contains(saved.element)&&!saved.element.disabled)saved.element.focus();else playback.restoreFocus(saved&&saved.key);return;}if(saved&&saved.element&&(!saved.kind||saved.element.streamxKey===saved.key)&&document.documentElement.contains(saved.element)&&!saved.element.disabled&&(saved.element.offsetWidth||saved.element.offsetHeight))saved.element.focus();else if(saved)restoreFocus(saved);else $('settings-btn').focus();}
function refocusSettings(node){if(node&&remoteContext()==='settings'&&$('reset-dialog').classList.contains('hidden')&&document.activeElement!==node&&!(document.activeElement&&settingsUsable(document.activeElement)&&$('settings').contains(document.activeElement)))(settingsUsable(node)?node:settingsFallback()).focus();}
// Sync/Connect never read an uncommitted draft: an edit of a field the operation reads
// (playlist URL for Sync, any field for Connect) is interrupted, restoring its pre-edit
// value, before values are captured. Unrelated edits stay active.
var syncApproval=null,approvalTimer=null;
function clearSyncApproval(){
 if(approvalTimer!==null){clearTimeout(approvalTimer);approvalTimer=null;}
 syncApproval=null;
 if(repository.discardRetirement)repository.discardRetirement();
}
$('load-playlist').addEventListener('blur',function(){if(syncApproval)clearSyncApproval();});
function loadPlaylist(){var refocus=interruptCredentialEdit('playlist-url');startPlaylist();refocusSettings(refocus);}
function startPlaylist(){
 if(resetInProgress||startupBusy||syncRun||xtreamBusy){status('Ein Ladevorgang läuft bereits.');return;}
 if(recoveryRefused())return;
 var url=$('playlist-url').value.trim();if(!url){status('Bitte eine Playlist-URL eingeben.');return;}
 flushSelection();
 var owner={url:url,cancelled:false,job:null,approval:syncApproval};
 syncApproval=null;
 if(approvalTimer!==null){clearTimeout(approvalTimer);approvalTimer=null;}
 cancelStorageInfo();syncRun=owner;syncControls(true);status('Synchronisierung wird vorbereitet…');
 var approval=owner.approval;
 owner.job=repository.sync({sourceUrl:url,approval:approval,singleCatalog:true,load:function(done){
  var downloadMeasure=metrics.begin('playlist.request');metrics.end(downloadMeasure,'ok',{requests:1});
  fetch(url).then(function(r){if(owner!==syncRun||owner.cancelled)return;if(!r.ok)throw new Error('DOWNLOAD_FAILED');return r.text();}).then(function(text){if(owner===syncRun&&!owner.cancelled)done(null,text);}).catch(function(){if(owner===syncRun&&!owner.cancelled)done({code:'REPO_DOWNLOAD_FAILED'});});
 },onProgress:function(p){if(owner===syncRun)progress(p);},prepare:function(preview,ready){
  function attempt(){
   if(owner!==syncRun||owner.cancelled)return;
   var revision=navRevision,request=requestView(true);
   window.StreamXCatalogBrowser.load(window.StreamXListData.create(preview,readBudget,function(){return owner===syncRun&&!owner.cancelled;}),request,function(e,snapshot){
    if(owner!==syncRun||owner.cancelled)return;
    if(e){ready(e);return;}snapshot.revision=revision;snapshot.selectedId=request.selectedId;snapshot.focusId=request.focusId;
    if(!currentIntent(snapshot)){setTimeout(attempt,0);return;}
    try{ready(null,prepareNodes(snapshot));}catch(ignore){ready({code:'REPO_PREPARE_FAILED'});}
   });
  }attempt();
 }},function(e,result){
  if(syncRun!==owner)return;syncRun=null;syncControls(false);
  if(e&&e.code==='REPO_RETIRE_CONFIRM'&&result&&result.approval){
   if($('settings').classList.contains('hidden')||remoteContext()!=='settings'||!settingsUsable($('load-playlist'))){
    clearSyncApproval();status('Abgleich pausiert. In Einstellungen erneut starten.');return;
   }
   $('load-playlist').focus();
   syncApproval=result.approval;
   approvalTimer=setTimeout(function(){clearSyncApproval();},60000);
   status('Ältere Sicherung entfernen und synchronisieren? Aktueller Katalog bleibt. Innerhalb 60 s erneut OK drücken. Fokuswechsel bricht ab.');
   return;
  }
  if(e){if(e.outcome==='uncertain')recoveryKind='sync';if(integrityProblem(e))invalidateActiveCatalog(e);else failure(e);if(e.code!=='REPO_CATALOG_NOT_EMPTY')maintenance();return;}
  adoptCatalog(result.catalog,url,result.prepared,'Synchronisiert: '+result.catalog.count+' Einträge.'+(result.warning?' Katalog gespeichert; Einstellungsspiegel oder Speicherpflege bitte später prüfen.':''));
  maintenance();
 });
}
// Shared by sync success and late-commit reconciliation: clears search and the
// derived series index, keeps playback running (refresh only) and reconciles
// navigation, selection and focus against the newly active catalog.
function adoptCatalog(catalog,url,prepared,message){
  closeMovieDetail(false);
  clearSearchResults('cancelled');seriesView.reset();seriesParents=[];
  blockedCatalogId=null;
  afterExplicitReset=false;
  state.activeUrl=url;state.catalog=catalog;state.entries=[];sessionEntries=null;sessionRows=[];sessionIndex=null;sessionType=null;resetPaging();state.local=true;readGeneration+=1;
  var shownUrl=editDraft&&editDraft.field===$('playlist-url')?editDraft.previous:$('playlist-url').value;if(shownUrl.trim()===url)setCredentialValue('playlist-url',state.activeUrl);
  maskCredential('playlist-url');
  lastSync();status(message);
  if(playback)playback.refresh();
  function rememberGroup(error){if(!error&&state.view==='live'&&state.groupId&&(!playback.context()||liveGroup===state.groupId)){liveGroup=state.groupId;repository.setLiveGroup(liveGroup,function(prefError){if(prefError)status('Katalog gespeichert; Gruppenauswahl konnte nicht gespeichert werden.');});}}
  try{if(state.view==='series'&&!state.episodeList){prepareLocalView();restoreSeriesAfterSync(rememberGroup);}else if(!state.episodeList&&prepared&&prepared.catalogId===catalog.catalogId&&currentIntent(prepared)){applySnapshot(prepared);rememberGroup(null);}else if(!state.episodeList)renderLocal(true,rememberGroup);}catch(ignore){status('Katalog gespeichert; Ansicht bitte über die Bereichsauswahl erneut öffnen.');}
}
function restoreSeriesAfterSync(done){
 var revision=navRevision,id=state.catalog.catalogId,claim=focusSnapshot(),origin=viewOriginFocus();seriesView.reset();seriesParents=[];
 function current(){return revision===navRevision&&state.local&&state.view==='series'&&state.catalog&&state.catalog.catalogId===id;}
 readBudget.run(function(cb){repository.getSelection(cb);},function(error,saved){
  if(!current())return;if(error||!saved||saved.type!=='series'||!saved.entry&&!saved.seriesDigest){renderLocal(true,done);return;}
  var global=!!confirmedSearch.trim(),request={catalogId:id,type:'series',groupId:global?null:saved.groupId,search:confirmedSearch.trim()};
  seriesView.restore(request,saved,function(bad,position){if(!current())return;if(bad||!position||!ownsFocus(claim)){renderLocal(true,done);return;}
   state.groupId=saved.groupId;groupAfter=saved.groupFirst-1;pageAfter=position.after;pageBackward=false;selectionKey=position.focusId;
   seriesParents=(position.parents||[]).map(function(parent){return {after:parent.after,groupAfter:groupAfter,focus:{key:parent.key,kind:'item'}};});
   if(ownsFocus(claim)&&origin.kind==='item')pendingFocus={kind:'item',last:false,key:position.focusId};
   if(!$('settings').classList.contains('hidden')&&settingsReturnFocus&&settingsReturnFocus.kind==='item'){settingsReturnFocus.key=position.focusId;settingsReturnFocus.index=0;}
   renderLocal(false,done);
  });
 },current);
}
function cancelSync(){if(!syncRun)return;syncRun.cancelled=true;readBudget.purge();status('Abbruch wird abgeschlossen…');if(syncRun.job)syncRun.job.cancel();}
function initialize(){
 var initialRevision=navRevision;
 status('Lokaler Katalog wird geprüft…');syncControls(true);
 repository.init(function(openError,info){
  if(openError){startupBusy=false;syncControls(false);failure(openError);openSettings();return;}
  var activeTime=metrics.begin('catalog.active');(repository.startup||repository.getActive)(function(activeError,active){metrics.end(activeTime,activeError?'error':'ok');
   if(activeError){startupBusy=false;syncControls(false);failure(activeError);openSettings();return;}
   var configTime=metrics.begin('app.configuration');repository.getConfiguration({},function(configError,config){metrics.end(configTime,configError?'error':'ok');
    if(configError){startupBusy=false;syncControls(false);failure(configError);openSettings();return;}
    afterExplicitReset=config.source==='reset';state.activeUrl=config.activeUrl;setCredentialValue('playlist-url',config.activeUrl||config.seedUrl||'');
    if(active){
     state.catalog=active.catalog;state.local=true;
     var preferenceTime=metrics.begin('app.preference');repository.getSelection(function(selectionError,saved){
      function ready(){startupBusy=false;syncControls(false);restoringSelection=false;metrics.end(preferenceTime,selectionError?'error':'ok');updatePrimaryNavigation();status('Lokaler Katalog bereit.'+(config.warning||active.warning?' Einstellungsspiegel später prüfen.':''));lastSync();
       var started=false,auditStatus=null;
       function checkAfterRender(){
       if(started||resetInProgress)return;
       started=true;
       if(!active.provisional){maintenance();return;}
       function runAudit(){
        if(resetInProgress||!state.catalog||state.catalog.catalogId!==active.catalog.catalogId)return;
        auditAttempts+=1;
        var auditTime=metrics.begin('startup.audit');
        repository.auditStartup(function(problem,outcome){
         metrics.end(auditTime,problem?'error':'ok');
         if(resetInProgress)return;
         outcome=outcome||{status:problem?'storage-error':'complete'};
         if(outcome.status==='complete'){
          if(auditStatus){
           if(viewStatus&&viewStatus.sync===auditStatus.message){viewStatus.settings=auditStatus.settings;viewStatus.sync=auditStatus.sync;viewStatus.issue=auditStatus.issue;viewStatus.showBase=auditStatus.showBase;refreshViewStatus();}
           else{if($('settings-status').textContent===auditStatus.message)$('settings-status').textContent=auditStatus.settings;if($('sync-status').textContent===auditStatus.message){$('sync-status').textContent=auditStatus.sync;statusIssue=auditStatus.issue;}}
           auditStatus=null;
          }
          maintenance();return;
         }
         if(outcome.status==='cancelled'||outcome.status==='stale')return;
         if(outcome.status==='corrupt'){
          if(state.catalog&&state.catalog.catalogId===active.catalog.catalogId)invalidateActiveCatalog(problem);
          return;
         }
         if(!state.catalog||state.catalog.catalogId!==active.catalog.catalogId)return;
         var code=problem&&problem.code||'REPO_STORAGE_FAILED',retry=outcome.retryable&&auditAttempts<3;
         if(!/^(REPO|CATALOG)_[A-Z_]+$/.test(code))code='REPO_STORAGE_FAILED';
         if(!auditStatus||viewStatus&&viewStatus.sync===auditStatus.message||$('settings-status').textContent===auditStatus.message&&$('sync-status').textContent===auditStatus.message){
          if(!auditStatus)auditStatus=viewStatus?{settings:viewStatus.settings,sync:viewStatus.sync,issue:viewStatus.issue,showBase:viewStatus.showBase}:{settings:$('settings-status').textContent,sync:$('sync-status').textContent,issue:statusIssue,showBase:statusIssue};
          auditStatus.message='Katalog vorläufig verfügbar; vollständige Prüfung '+(retry?'wird erneut versucht.':'konnte nicht abgeschlossen werden.')+' Einzelne gelesene Einträge werden weiterhin geprüft. ('+code+')';
          if(auditStatus.issue)auditStatus.message=auditStatus.sync+' · '+auditStatus.message;
          if(viewStatus){viewStatus.settings=auditStatus.message;viewStatus.sync=auditStatus.message;viewStatus.issue=true;viewStatus.showBase=true;refreshViewStatus();}
          else status(auditStatus.message);
          statusIssue=true;
         }
         if(retry){
          var delay=auditAttempts===1?500:2000;
          auditRetryTimer=setTimeout(function(){auditRetryTimer=null;runAudit();},delay);
         }
        },function(){
         var playerState=player.snapshot().state;
         return !!(reading||viewLoading||syncRun||resetInProgress||['PLAYING','PAUSED','PREPARING','RETIRING','SEEKING','BLOCKED'].indexOf(playerState)>=0||
           playback&&playback.stats().reading||lastUserActivity&&Date.now()-lastUserActivity<160);
        });
       }
       runAudit();
       }
       renderLocal(false,function(){setTimeout(checkAfterRender,0);});
       // Also audit when a newer navigation supersedes the first render callback.
       setTimeout(checkAfterRender,250);
      }
      if(initialRevision!==navRevision){ready();return;}
      if(!selectionError&&saved){state.view=saved.type;state.groupId=saved.groupId;groupAfter=saved.groupId?saved.groupFirst-1:-1;
       pendingFocus={kind:'item',last:false,key:saved.entry&&saved.entry.stableId};selectionKey=saved.entry&&saved.entry.stableId;
       if((saved.entry||saved.seriesDigest)&&state.view==='series'){restoringSelection=true;seriesView.restore({catalogId:state.catalog.catalogId,type:'series',groupId:state.groupId,search:''},saved,function(e,position){if(initialRevision!==navRevision){restoringSelection=false;ready();return;}
        if(!e&&position){pageAfter=position.after;pendingFocus={kind:'item',last:false,key:position.focusId};selectionKey=position.focusId;seriesParents=(position.parents||[]).map(function(parent){return {after:parent.after,groupAfter:groupAfter,focus:{key:parent.key,kind:'item'}};});}else seriesView.reset();ready();});return;}
       if(saved.entry)pageAfter=saved.entry.sequence-1;ready();return;
      }
      repository.getLiveGroup(function(groupError,id){if(initialRevision===navRevision){liveGroup=!groupError?id:null;state.view='live';state.groupId=liveGroup;}ready();});
     });return;
    }
    startupBusy=false;syncControls(false);listState('Kein lokaler Katalog.','empty');status(config.source==='reset'?'Lokaler Katalog erfolgreich gelöscht. Deine Playlist-Adresse und Einstellungen wurden beibehalten. Du kannst jetzt manuell synchronisieren.':'Kein lokaler Katalog. Bitte über PLAYLIST ausdrücklich synchronisieren.');openSettings();
   });
  });
 });
}
function xtreamRequest(action,extra){
 var x=state.xtream,params=new URLSearchParams();params.set('username',x.user);params.set('password',x.pass);params.set('action',action);
 if(extra)Object.keys(extra).forEach(function(k){params.set(k,extra[k]);});
 return fetch(x.host+'/player_api.php?'+params.toString()).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}).then(function(data){if(data&&data.user_info&&data.user_info.auth===0)throw new Error('Zugangsdaten abgelehnt');return data;});
}
function loadXtream(){var refocus=interruptCredentialEdit();startXtream();refocusSettings(refocus);}
function startXtream(){
 if(resetInProgress||startupBusy||syncRun||xtreamBusy){status('Ein Ladevorgang läuft bereits.');return;}
 var host=$('xtream-host').value.trim().replace(/\/+$/,''),user=$('xtream-user').value.trim(),pass=$('xtream-pass').value;
 if(!/^https?:\/\//i.test(host)||!user||!pass){$('settings-status').textContent='Bitte Server-URL, Benutzername und Passwort vollständig eingeben.';return;}
 remaskCredentials(true);var generation=beginLoad();xtreamBusy=true;
 state.xtream={host:host,user:user,pass:pass};$('settings-status').textContent='Verbindung wird geprüft…';
 xtreamRequest('').then(function(info){requireCurrentLoad(generation);if(info&&info.user_info&&info.user_info.auth===0)throw new Error('Zugangsdaten ungültig');return Promise.all([
  xtreamRequest('get_live_categories'),xtreamRequest('get_live_streams'),
  xtreamRequest('get_vod_categories'),xtreamRequest('get_vod_streams'),
  xtreamRequest('get_series_categories'),xtreamRequest('get_series')
 ]);}).then(function(data){
  requireCurrentLoad(generation);
  var all=[];
  function mapItems(cats,streams,type,kind){var names={};(Array.isArray(cats)?cats:[]).forEach(function(c){names[String(c.category_id)]=c.category_name||'Ohne Kategorie';});(Array.isArray(streams)?streams:[]).forEach(function(s){var id=s.stream_id||s.series_id;if(!id)return;var ext=s.container_extension||'mp4';var url=kind==='live'?state.xtream.host+'/live/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.ts':kind==='movie'?state.xtream.host+'/movie/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.'+ext:null;all.push({name:s.name||'Unbenannt',group:names[String(s.category_id)]||'Ohne Kategorie',logo:s.stream_icon||s.cover||'',id:String(id),type:type,url:url,container:ext});});}
  mapItems(data[0],data[1],'live','live');mapItems(data[2],data[3],'movies','movie');
  var seriesNames={};(Array.isArray(data[4])?data[4]:[]).forEach(function(c){seriesNames[String(c.category_id)]=c.category_name||'Ohne Kategorie';});
  (Array.isArray(data[5])?data[5]:[]).forEach(function(s){all.push({name:s.name||'Unbenannt',group:seriesNames[String(s.category_id)]||'Ohne Kategorie',logo:s.cover||'',id:String(s.series_id),type:'series'});});
  if(!all.length)throw new Error('Der Anbieter hat keine Inhalte zurückgegeben.');
  playback.reset();playbackSession=null;$('player-panel').classList.add('hidden');xtreamBusy=false;state.entries=all;state.catalog=null;state.local=false;state.episodeList=null;state.selected=null;player.stop();$('player-placeholder').classList.remove('hidden');$('settings-status').textContent=all.length+' Inhalte geladen. Zugangsdaten bleiben nur bis zum Schließen der App im Arbeitsspeicher.';var editing=editingField&&editingField===document.activeElement;setView('live');if(!editing)closeSettings();toast('Xtream verbunden: '+all.length+' Inhalte');
 }).catch(function(){if(generation!==loadGeneration)return;xtreamBusy=false;state.xtream=null;remaskCredentials(false);status('Xtream-Verbindung fehlgeschlagen. Netzwerk und Eingaben prüfen.');});
}
// Provisional Series title pages end in 'complete' (settle exact end), 'failed'
// (keep rows, offer retry; stale generation reloads) or 'replaced' (index limit:
// title-position anchors are invalid, reload). An active read settles itself.
function seriesIndexChanged(kind,detail){
 if(kind!=='complete'&&searchResultsCache&&searchResultsCache.views)delete searchResultsCache.views.series;
 if(kind==='complete')seriesIndexRecovery=false;
 if(!state.local||state.episodeList||resetInProgress||state.view!=='series')return;
 var stale=kind==='replaced'||kind==='failed'&&detail&&detail.code==='REPO_STALE_PAGE';
 if(!stale){if(!reading)seriesSettleShown();return;}
 if(seriesView.depth()||reading)return;
 if(kind==='failed'&&seriesIndexRecovery){discardPublishedView(true);showViewReadError();return;}
 if(kind==='failed')seriesIndexRecovery=true;
 resetPaging(true,true);seriesView.clearPath();seriesParents=[];pageAfter=-1;pageBackward=false;pageHistory=[];navRevision++;renderLocal(false);
}
function openSeries(series){
 if(state.local){if(series.uiSeries||series.uiSeason){cancelGlobalSearchPreparation();var parent={after:pageAfter,groupAfter:groupAfter,focus:focusSnapshot()};resetPaging(true);seriesView.detach();seriesParents.push(parent);seriesParents=seriesParents.slice(-2);seriesView.open(series);pageAfter=-1;pageBackward=false;navRevision++;searchHierarchyPending=activeScreen==='search'?navRevision:null;pendingFocus={kind:'item',last:false};renderLocal(false);return;}play(series);return;}
 if(!state.xtream){if(series.url)play(series);else toast('Dieser Eintrag enthält keine einzeln auflösbaren Episoden.');return;}
 var generation=loadGeneration,episodeRequest=++episodeGeneration,view=state.view,parent={groupId:state.groupId,after:pageAfter,groupAfter:groupAfter,focus:focusSnapshot()};
 $('item-count').textContent='Episoden werden geladen…';
 xtreamRequest('get_series_info',{series_id:series.id}).then(function(data){
  if(generation!==loadGeneration||episodeRequest!==episodeGeneration||view!==state.view||state.local)return;
  var episodes=data&&data.episodes?data.episodes:{},list=[];
  Object.keys(episodes).forEach(function(season){(episodes[season]||[]).forEach(function(ep){var ext=ep.container_extension||'mp4',id=ep.id;list.push({name:ep.title||ep.info&&ep.info.name||('Episode '+id),group:'Staffel '+season,logo:series.logo,id:String(id),type:'episode',url:state.xtream.host+'/series/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.'+ext});});});
  if(!list.length)throw new Error('Keine Episoden gefunden.');
  resetPaging();navRevision+=1;episodeReturn=parent;state.episodeList=list;state.category='';pageBackward=false;render();toast(list.length+' Episoden geladen');
 }).catch(function(){if(episodeRequest!==episodeGeneration||generation!==loadGeneration||state.local)return;toast('Serienepisoden konnten nicht geladen werden.');render();});
}
document.querySelectorAll('.nav-btn').forEach(function(b){b.addEventListener('click',function(){
 var target=b.getAttribute('data-screen');
 if(target==='search'){enterSearch();return;}
 if(target==='settings'){openSettings();return;}
 navigateToArea(b.getAttribute('data-view'));
});});
['live','movies','series'].forEach(function(type){$('search-scope-'+type).addEventListener('click',function(){setSearchScope(type);});});
$('close-settings').addEventListener('click',closeSettings);$('load-playlist').addEventListener('click',loadPlaylist);$('load-xtream').addEventListener('click',loadXtream);$('sync-cancel').addEventListener('click',cancelSync);$('settings-cancel').addEventListener('click',cancelSync);
$('search-clear').addEventListener('click',function(){if(resetInProgress)return;commitSearch('');$('search-focus').focus();});
$('close-player').addEventListener('click',closePlayer);
$('view-retry').addEventListener('click',retryView);
$('app').addEventListener('focus',function(){if(viewFocus&&!ownsFocus(viewFocus.fallback))viewFocus=null;updateLiveInfo();},true);
window.addEventListener('resize',function(){if(!localSnapshot)return;if(libraryHidden()){geometryPending=true;return;}syncArea();itemList.resize();confirmGeometry();});
function leaveEpisodes(){if(state.local&&state.view==='series'&&seriesView.depth()){var parent=seriesParents.pop();resetPaging(true);seriesView.detach();seriesView.back();navRevision++;pageBackward=false;pageAfter=parent?parent.after:-1;groupAfter=parent?parent.groupAfter:-1;pendingFocus={kind:'item',last:false,key:parent&&parent.focus.key};renderLocal(false,function(){if(!seriesView.depth())scheduleGlobalSearchPreparation(0);});return;}resetPaging();navRevision+=1;state.episodeList=null;sessionEntries=null;restoreEpisode=episodeReturn;episodeReturn=null;pageBackward=false;render();}
$('series-back').addEventListener('click',leaveEpisodes);
function failureText(f){return f?f.code+(f.nativeName?' / '+f.nativeName:'')+(f.subphase?' / '+f.subphase:'')+(f.store?' / '+f.store:'')+(f.elapsedMs!==null&&f.elapsedMs!==undefined?' / '+f.elapsedMs+' ms':'')+(f.outcome?' / '+f.outcome:''):'–';}
function acquisitionSummary(a){if(!a)return '';function ms(value){return typeof value==='number'?value+' ms':'–';}function problem(e){return e?e.code+(e.nativeName?' / '+e.nativeName:'')+(e.store?' / '+e.store:''):'–';}var openError=a.openError?' / '+problem(a.openError):'',request=a.requestError?' / Request '+(a.requestError.operation||'')+' '+problem(a.requestError)+' '+ms(a.requestError.elapsedMs):'',transaction=a.transactionError?' / Transaktion '+problem(a.transactionError)+' '+ms(a.transactionError.elapsedMs):'',terminal=a.nativeTerminal?' / Native '+a.nativeTerminal.kind+' '+ms(a.nativeTerminal.elapsedMs)+(a.nativeTerminal.error?' / '+problem(a.nativeTerminal.error):'')+(a.nativeTerminal.late?' late':'')+(a.nativeTerminal.timedOut?' timeout':''):'';return '\nAcquire: open '+a.open+' '+ms(a.openMs)+openError+' / Lease-Read '+a.read+' '+ms(a.readMs)+' / Lease-Put '+a.put+' '+ms(a.putMs)+request+transaction+terminal;}
function storageSummary(){var d=repository.getStorageDiagnostics?repository.getStorageDiagnostics():null;return d?(d.lastSync?'Letzter Abgleich: '+d.lastSync.code+' / '+failureText(d.lastSync.failure)+' / Bereinigung: '+failureText(d.lastSync.cleanupFailure)+' / entfernt: '+d.lastSync.removedRecords+acquisitionSummary(d.lastSync.acquire)+'\n':'')+'Speicher: '+d.phase+' / '+d.code+' / Schreibblock: '+d.nextWriteBatch+' / Fehlerphase: '+(d.failurePhase||'–')+' / Fehler: '+failureText(d.failure)+' / Bereinigungsfehler: '+failureText(d.cleanupFailure)+' / Lease-Freigabe: '+(d.leaseReleased===null||d.leaseReleased===undefined?'–':d.leaseReleased?'ok':'fehlgeschlagen '+failureText(d.releaseFailure))+' / entfernte Generationen: '+d.removedGenerations+' / entfernte Datensaetze: '+d.removedRecords+' / Bereinigung offen: '+d.cleanupIncomplete+(d.lastRemoval?' / Letzte Bereinigung: '+d.lastRemoval.rows+' Datensätze in '+d.lastRemoval.batches+' Blöcken, '+d.lastRemoval.ms+' ms':'')+(d.uncertainTransactions?' / unbestätigte Transaktionen: '+d.uncertainTransactions:'')+(d.resetTerminal?' / Reset-Terminal: '+d.resetTerminal.terminal+(d.resetTerminal.elapsedMs===null?'':' nach '+d.resetTerminal.elapsedMs+' ms')+' / Timeout ausgelöst: '+d.resetTerminal.timedOut:'')+acquisitionSummary(d.acquire)+'\nNative Quote / physische Belegung / Flash / RAM: unbekannt / unbekannt / unbekannt / unbekannt':'Speicherdiagnose: unbekannt';}
function renderMetrics(){var p=playback.stats(),media=player.getInfo();$('metrics-panel').textContent=window.StreamXMetrics.describe(metrics.snapshot(),logos.stats(),{nodes:document.querySelectorAll('*').length,rows:itemList.stats().nodes+p.items.nodes,groups:groupList.stats().nodes+p.groups.nodes})+'\n'+window.StreamXBoot.describe()+'\nAVPlay: '+media.state+' / '+(media.code||'OK')+' / Lauf '+media.run+' / Versuch '+(media.attempt+1)+'\nPrepare / erster Fortschritt (ms, kein Bildnachweis): '+media.prepareMs+' / '+media.firstProgressMs+'\nPosition / Dauer (ms, null=unbekannt): '+media.positionMs+' / '+media.durationMs+'\nVideo / Audio: '+media.videoCodec+' / '+media.audioCodec+' / '+media.width+' x '+media.height+'\nNative Operation offen: '+media.busy+' / neueste Auswahl wartet: '+media.pending+'\n'+storageSummary();}
$('metrics-btn').addEventListener('click',function(){$('metrics-panel').classList.toggle('hidden');if(!$('metrics-panel').classList.contains('hidden')){renderMetrics();$('metrics-panel').focus();}});
$('search').addEventListener('input',function(){lastUserActivity=Date.now();});
function pagerFor(kind,delta){return $(kind==='group'?(delta>0?'groups-next':'groups-prev'):(delta>0?'page-next':'page-prev'));}
function settlePageStatus(){if(hasPublishedView()){snapshotListState(localSnapshot);searchStatus(localSnapshot);seriesSettleShown();}}
function cancelPageIntent(){
 var old=paging;old.cancelled=true;pendingFocus=null;pageAfter=old.after;groupAfter=old.groupAfter;pageBackward=old.backward;pageBefore=old.before;groupsBackward=old.groupsBackward;groupsBefore=old.groupsBefore;
 if(pagingTimer!==null){clearTimeout(pagingTimer);pagingTimer=null;viewLoading=false;paging=null;settlePageStatus();}
 setListHint('Pfeile: navigieren / OK: auswählen');
}
function finishPaging(focus){
 var intent=pendingFocus;paging=null;pageError=null;pageBackward=false;groupsBackward=false;
 if(editingField&&editingField===document.activeElement||!$('operation-dialog').classList.contains('hidden')||!$('playback-error').classList.contains('hidden')||!$('settings').classList.contains('hidden')||playback&&playback.context()){pendingFocus=null;restoreFocus(focus);return;}
 if(!intent){restoreFocus(focus);return;}
 var list=intent.kind==='group'?groupList:itemList,delta=intent.last?-1:1,button=pagerFor(intent.kind,delta);
 pendingFocus=null;
 if(intent.key&&list.focusKey(intent.key))return;
 var geometry=list.stats(),at=intent.last?geometry.records-1:0;
 if(intent.column!==undefined){at=intent.last?Math.floor(at/geometry.columns)*geometry.columns+Math.min(intent.column,at%geometry.columns):Math.min(intent.column,geometry.records-1);}
 if(list.focus(at))return;
 // Empty search scans are not the end of the search. Yield between bounded reads.
 if(!button.disabled){button.focus();var revision=navRevision;if(pagingTimer!==null)clearTimeout(pagingTimer);pagingTimer=setTimeout(function(){pagingTimer=null;if(revision===navRevision&&document.activeElement===button){pendingFocus=intent;navigatePage(intent.kind,delta,true);}},0);}
 else {var other=pagerFor(intent.kind,-delta);if(!other.disabled)other.focus();else (document.querySelector('.nav-btn.active')||$('settings-btn')).focus();}
}
function navigatePage(kind,delta,automatic){
 var button=pagerFor(kind,delta);if(resetInProgress||viewLoading||!hasPublishedView()||button.disabled)return;
 if(automatic&&pageError&&pageError.revision===navRevision)return;
 var retry=pageError&&pageError.kind===kind&&pageError.delta===delta&&pageError.revision===navRevision;automatic=automatic||!!(retry&&pageError.automatic);
 paging={kind:kind,delta:delta,automatic:automatic,after:pageAfter,groupAfter:groupAfter,backward:pageBackward,before:pageBefore,groupsBackward:groupsBackward,groupsBefore:groupsBefore,focus:focusSnapshot()};pageError=null;
 if(kind==='item'){
  pageBackward=delta<0;
  if(delta>0){pageHistory.push(pageAfter);if(pageHistory.length>32)pageHistory.shift();pageAfter=localSnapshot.nextAfter;}
  else pageBefore=localSnapshot.previousAnchor!==undefined?localSnapshot.previousAnchor:localSnapshot.rows.length?localSnapshot.rows[0].sequence:pageAfter;
 }else if(delta>0){groupsBackward=false;groupHistory.push(groupAfter);if(groupHistory.length>32)groupHistory.shift();groupAfter=localSnapshot.nextGroupAfter;}
 else if(state.local&&!state.episodeList){groupsBackward=true;groupsBefore=localSnapshot.groups.length?localSnapshot.groups[0].firstSequence:groupAfter;}
 else groupAfter=Math.max(-1,groupAfter-50);
 if(automatic)pendingFocus={kind:kind,last:delta<0,column:kind==='item'&&posterLibrary()?itemList.stats().index%itemList.stats().columns:undefined};
 navRevision+=1;paging.revision=navRevision;setListHint('Listenabschnitt wird geladen…');render();
}
function warmPage(kind,delta){
 if(!state.local||state.view==='series'||state.episodeList||viewLoading||syncRun||!hasPublishedView()||pagerFor(kind,delta).disabled)return;
 var list=kind==='group'?groupList:itemList,s=list.stats(),edge=Math.max(8,2*s.columns);if(delta>0?s.index<s.records-edge:s.index>=edge)return;
 var r=requestView(false),o,method;
 if(kind==='group'){
  if(delta>0){method='getGroups';o={type:r.type,catalogId:r.catalogId,afterSequence:localSnapshot.nextGroupAfter,limit:50};}
  else {method='readWindow';o={kind:'groups',catalogId:r.catalogId,type:r.type,direction:'prev',anchorSequence:localSnapshot.groups[0].firstSequence,limit:50};}
 }else{
  method=delta>0?'query':'readWindow';o={type:r.type,catalogId:r.catalogId,groupId:r.search&&r.searchAll?null:state.groupId,search:r.search||'',afterSequence:localSnapshot.nextAfter,limit:r.search?50:100,scanLimit:1000};
  if(delta<0){o.kind='entries';o.direction='prev';o.anchorSequence=localSnapshot.previousAnchor!==undefined?localSnapshot.previousAnchor:localSnapshot.rows[0].sequence;o.globalSearch=!!(r.search&&r.searchAll);}
 }
 dataSource.prefetch(method,o);
}
$('page-next').addEventListener('click',function(){navigatePage('item',1,false);});
$('page-prev').addEventListener('click',function(){navigatePage('item',-1,false);});
$('groups-next').addEventListener('click',function(){navigatePage('group',1,false);});
$('groups-prev').addEventListener('click',function(){navigatePage('group',-1,false);});
function moveFocus(direction){
 var current=document.activeElement,kind=current&&current.streamxKind,searchTarget=activeScreen==='search'?$('search-focus'):$('search-btn');
 if(resetInProgress)return;
 if($('settings').classList.contains('hidden')&&(kind==='group'?hasPublishedGroups():kind==='item'&&hasPublishedView())){
  if(kind==='item'&&posterLibrary()){
   var delta=direction==='ArrowUp'?-1:1;
   if(viewLoading&&paging&&paging.kind==='item'){if((direction==='ArrowUp'||direction==='ArrowDown')&&delta!==paging.delta){cancelPageIntent();itemList.moveGrid(direction);}return;}
   if(itemList.moveGrid(direction)){warmPage(kind,direction==='ArrowUp'||direction==='ArrowLeft'?-1:1);return;}
   if(direction==='ArrowLeft'){if(activeScreen!=='search'&&!groupList.focus(groupList.stats().index))searchTarget.focus();}
   else if(direction==='ArrowRight'){var gp=pagerFor('item',pageError&&pageError.kind==='item'?pageError.delta:1);if(!gp.disabled)gp.focus();else if(activeScreen!=='search')searchTarget.focus();}
   else {var page=pagerFor('item',delta);if(!page.disabled)navigatePage('item',delta,true);else if(delta<0)(activeScreen==='search'?$('search-scope-'+state.view):(document.querySelector('.nav-btn.active')||$('settings-btn'))).focus();}
   return;
  }
  if(direction==='ArrowUp'||direction==='ArrowDown'){var delta=direction==='ArrowUp'?-1:1,list=kind==='group'?groupList:itemList;if(viewLoading&&paging&&kind===paging.kind){if(paging.cancelled||delta!==paging.delta){cancelPageIntent();list.move(delta);}return;}if(list.move(delta)){warmPage(kind,delta);return;}
   var pager=pagerFor(kind,delta);if(!pager.disabled)navigatePage(kind,delta,true);else if(delta<0)(activeScreen==='search'&&kind==='item'?$('search-scope-'+state.view):(document.querySelector('.nav-btn.active')||$('settings-btn'))).focus();return;}
  if(paging)pendingFocus=null;
  if(direction==='ArrowLeft'){if(kind==='item'){if(activeScreen!=='search')groupList.focus(groupList.stats().index);}else {var gs=groupList.stats(),gp=pagerFor('group',pageError&&pageError.kind==='group'?pageError.delta:gs.index===0?-1:1);if(pageError&&pageError.kind==='group'&&!gp.disabled)gp.focus();else {var sections=document.querySelectorAll('.nav-btn');for(var i=0;i<sections.length;i++)if(sections[i].getAttribute('data-view')===state.view){sections[i].focus();break;}}}return;}
  if(direction==='ArrowRight'){if(kind==='group'){if(!itemList.focus(itemList.stats().index))searchTarget.focus();return;}var stats=itemList.stats(),fallback=pagerFor(kind,pageError&&pageError.kind===kind?pageError.delta:stats.index===0?-1:1);
   if((pageError&&pageError.kind===kind||stats.index===stats.records-1||stats.index===0)&&!fallback.disabled)fallback.focus();else if(activeScreen!=='search')searchTarget.focus();return;}
 }
 var tabs=Array.prototype.slice.call(document.querySelectorAll('.nav-btn'));
 if(current&&current.classList.contains('nav-btn')){
  var at=tabs.indexOf(current);
  if(direction==='ArrowDown'){if(activeScreen==='search'&&current===$('search-btn'))$('search-focus').focus();else if(!groupList.focus(groupList.stats().index)){if(viewReadFailed)$('view-retry').focus();else searchTarget.focus();}return;}
  if(direction==='ArrowLeft'||direction==='ArrowRight'){tabs[Math.max(0,Math.min(tabs.length-1,at+(direction==='ArrowRight'?1:-1)))].focus();return;}
  if(direction==='ArrowUp'&&$('return-playback').classList.contains('hidden')===false&&current===tabs[0])$('return-playback').focus();
  return;
 }
 if(activeScreen==='search'&&current&&current.getAttribute&&current.getAttribute('data-search-scope')){
  var scopes=Array.prototype.slice.call(document.querySelectorAll('[data-search-scope]')),scopeAt=scopes.indexOf(current);
  if(direction==='ArrowLeft'||direction==='ArrowRight')scopes[Math.max(0,Math.min(scopes.length-1,scopeAt+(direction==='ArrowRight'?1:-1)))].focus();
  else if(direction==='ArrowUp')$('search-focus').focus();else if(direction==='ArrowDown'&&!itemList.focus(itemList.stats().index)){if(viewReadFailed)$('view-retry').focus();else if(!$('page-next').disabled)$('page-next').focus();}
  return;
 }
 if(current===$('view-retry')){searchTarget.focus();return;}
 if(current===$('search-focus')||current===$('search')){
  if(direction==='ArrowUp')(activeScreen==='search'?$('search-btn'):$('search-scope-'+state.view)).focus();
  else if(direction==='ArrowRight'&&current===$('search-focus')&&!$('search-clear').classList.contains('hidden'))$('search-clear').focus();
  else if(direction==='ArrowDown'){if(activeScreen==='search')$('search-scope-'+state.view).focus();else if(!itemList.focus(itemList.stats().index)){if(viewReadFailed)$('view-retry').focus();else if(!$('page-next').disabled)$('page-next').focus();else groupList.focus(groupList.stats().index);}}
  return;
 }
 if(current===$('search-clear')){if(direction==='ArrowLeft')$('search-focus').focus();else if(direction==='ArrowDown')$('search-scope-'+state.view).focus();else if(direction==='ArrowUp')$('search-btn').focus();return;}
 if(current&&/^groups-/.test(current.id)){if(direction==='ArrowUp')groupList.focus(groupList.stats().index);else if(direction==='ArrowRight'){var other=current===$('groups-prev')?$('groups-next'):null;if(other&&!other.disabled)other.focus();else if(!itemList.focus(itemList.stats().index))searchTarget.focus();}else if(direction==='ArrowLeft'){if(current===$('groups-next')&&!$('groups-prev').disabled)$('groups-prev').focus();else groupList.focus(groupList.stats().index);}return;}
 if(current&&/^page-/.test(current.id)){if(direction==='ArrowUp')itemList.focus(itemList.stats().index);else if(direction==='ArrowLeft'&&current===$('page-next')&&!$('page-prev').disabled)$('page-prev').focus();else if(direction==='ArrowRight'&&current===$('page-prev')&&!$('page-next').disabled)$('page-next').focus();return;}
 if(direction==='ArrowDown')itemList.focus(0);else $('settings-btn').focus();

}

function remoteContext(){
 if(!$('operation-dialog').classList.contains('hidden'))return 'operation';
 if(!$('playback-error').classList.contains('hidden'))return 'error-dialog';
 if(!$('full-reset-dialog').classList.contains('hidden'))return 'settings';
 if(!$('settings').classList.contains('hidden'))return !$('reset-dialog').classList.contains('hidden')?'settings':document.activeElement===$('metrics-panel')?'performance':document.activeElement===$('storage-status')?'storage-status':'settings';
 if(vod&&vod.context())return vod.context();
 var mode=playback.context();if(mode)return mode;
 if(movieDetail)return 'movie-detail';
 var el=document.activeElement;if(el&&el.tagName==='INPUT')return 'input';
 if(el&&el.streamxKind)return el.streamxKind==='group'?'groups':'items';
 return 'tabs';
}
function modalMove(direction){
 if(!$('full-reset-dialog').classList.contains('hidden')){var fullChoice=direction==='ArrowLeft'?$('full-reset-no'):direction==='ArrowRight'?$('full-reset-yes'):null;if(fullChoice&&settingsUsable(fullChoice))fullChoice.focus();return;}
 if(!$('reset-dialog').classList.contains('hidden')){var choice=direction==='ArrowLeft'?$('reset-no'):direction==='ArrowRight'?$('reset-yes'):null;if(choice&&settingsUsable(choice))choice.focus();return;}
 var current=document.activeElement,categories=Array.prototype.slice.call($('settings').querySelectorAll('[data-settings-category]')),category=activeSettingsCategory(),index=categories.indexOf(current),controls=settingsPanelControls(),target;
 if(index>=0){if(direction==='ArrowUp'||direction==='ArrowDown')target=categories[Math.max(0,Math.min(categories.length-1,index+(direction==='ArrowUp'?-1:1)))];else if(direction==='ArrowRight')target=controls[0]||$('close-settings');}
 else {
  controls.unshift($('close-settings'));
  if(controls.indexOf(current)<0){target=controls[1]||category;}
  else {
   var rect=current.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2,bestRow=Infinity,bestColumn=Infinity,bestRect=null;
   controls.forEach(function(node){
    if(node===current||!settingsUsable(node))return;
    var r=node.getBoundingClientRect();if(!r.width||!r.height)return;
    var x=r.left+r.width/2,y=r.top+r.height/2,dx=x-cx,dy=y-cy,overlap=Math.min(rect.top+rect.height,r.top+r.height)-Math.max(rect.top,r.top);
    var sameRow=overlap>=Math.min(rect.height,r.height)/2,row,column;
    if(direction==='ArrowLeft'||direction==='ArrowRight'){
     if(!sameRow||(direction==='ArrowLeft'?dx>=0:dx<=0))return;
     row=0;column=Math.abs(dx);
    }else{
     if(sameRow||(direction==='ArrowUp'?dy>=0:dy<=0))return;
     row=Math.abs(dy);column=Math.abs(dx);
    }
    var sameTargetRow=bestRect&&Math.min(bestRect.top+bestRect.height,r.top+r.height)-Math.max(bestRect.top,r.top)>=Math.min(bestRect.height,r.height)/2;
    if(!target||((direction==='ArrowUp'||direction==='ArrowDown')&&sameTargetRow?column<bestColumn:row<bestRow||(row===bestRow&&column<bestColumn))){bestRow=row;bestColumn=column;bestRect=r;target=node;}
   });
   if(!target&&direction==='ArrowLeft')target=category;
  }
 }
 if(target&&settingsUsable(target))target.focus();
}
var playbackSession=null,CATALOG_GONE='Kein lokaler Katalog. Die laufende Wiedergabe bleibt aktiv; Senderliste erst nach erneuter Synchronisierung.';
// After a confirmed late reset, catalog-backed overlay reads must not touch the deleted catalog.
function catalogGone(){return !sessionMode()&&!state.catalog;}
function goneError(){return {code:'REPO_ACTIVE_MISSING'};}
function sessionEntry(v){var e=Object.create(v.entry);e.sequence=v.sequence;e.stableId='session-live-'+v.sequence;e.groupId=v.entry.group||'Ohne Kategorie';return e;}
function sessionMode(){var current=playback&&playback.current();return current&&current.session;}
function readPlayback(request,cb){
 clearLogoContext();var anchor=request.anchor!==null&&request.anchor<0?null:request.anchor;
 if(sessionMode()){
  if(!playbackSession){cb({code:'REPO_ANCHOR_INVALID'});return;}
  if(request.kind==='groups')cb(null,playbackSession.index.groupWindow(anchor,request.direction,50));
  else {var page=playbackSession.index.query(request.groupId,'',anchor,request.direction,100);cb(null,{items:page.items.map(sessionEntry),nextAnchor:page.after,done:page.done,scanned:page.scanned});}return;
 }
 if(catalogGone()){cb(goneError());return;}
 dataSource.readWindow(playbackWindow(request),cb);
}
function playbackWindow(request){return {kind:request.kind,type:'live',catalogId:state.catalog&&state.catalog.catalogId,groupId:request.groupId,anchorSequence:request.anchor!==null&&request.anchor<0?null:request.anchor,direction:request.direction,limit:request.kind==='groups'?50:100,scanLimit:1000};}
playback=window.StreamXPlayback.create({doc:document,video:video,player:player,virtual:window.StreamXVirtualList,metrics:metrics,
 elements:{app:$('app'),panel:$('player-panel'),root:$('playback-overlay'),sender:$('overlay-sender'),group:$('overlay-group'),items:$('overlay-items'),groups:$('overlay-groups'),label:$('overlay-label'),playing:$('overlay-playing'),status:$('overlay-status'),close:$('overlay-close'),settings:$('overlay-settings'),prev:$('overlay-prev'),next:$('overlay-next'),info:$('playback-info'),details:$('playback-details')},
 settings:openSettings,modalActive:function(){return !$('settings').classList.contains('hidden')||!$('playback-error').classList.contains('hidden');},
 item:function(){return itemButton(null,0,true);},bindItem:bindItem,bindGroup:bindGroup,releaseLogo:releaseLogo,clearLogos:clearLogoContext,describe:describe,message:toast,
 play:function(entry,resumeAt){if(entry.catalogId&&!state.catalog){toast(CATALOG_GONE);return;}if(vod)vod.suspend();if(entry.catalogId||entry.type!=='live')playbackSession=null;else if(!playbackSession&&state.view==='live'&&sessionIndex)playbackSession={index:sessionIndex,rows:sessionRows};startVideo(entry,resumeAt);},
 leave:leavePlayback,read:readPlayback,prefetch:function(request){if(!sessionMode()&&!syncRun&&!catalogGone())dataSource.prefetch('readWindow',playbackWindow(request));},
 chooseGroup:function(id){if(!sessionMode()&&state.catalog){liveGroup=id;repository.setLiveGroup(id,function(e){if(e)status('Gruppenauswahl konnte nicht gespeichert werden.');});selectionPending={catalogId:state.catalog.catalogId,type:'live',groupId:id,sequence:null,level:'entry',season:null};flushSelection();}},
 group:function(id,cb){if(sessionMode())cb(null,playbackSession&&playbackSession.index.getGroup(id));else if(catalogGone())cb(goneError());else dataSource.getGroup({type:'live',groupId:id},cb);},
 lookup:function(entry,cb){if(sessionMode()){var e=playbackSession&&playbackSession.rows[entry.sequence];cb(null,e&&e.url===entry.url?sessionEntry({entry:e,sequence:entry.sequence}):null);}else if(catalogGone())cb(goneError());else dataSource.getById({stableId:entry.stableId},cb);},
 adjacent:function(current,direction,cb){if(current.session){if(!playbackSession){cb({code:'REPO_ANCHOR_INVALID'});return;}var page=playbackSession.index.query(current.groupId,'',current.entry.sequence,direction,1);cb(null,{item:page.items.length?sessionEntry(page.items[0]):null});}else if(catalogGone())cb(goneError());else dataSource.getAdjacent({type:'live',groupId:current.groupId,stableId:current.entry.stableId,direction:direction},cb);},
  position:function(current,cb,need){if(current.session)cb(null,playbackSession&&playbackSession.index.position(current.groupId,current.entry.sequence));else if(catalogGone())cb(goneError());else dataSource.getPosition({type:current.type,groupId:current.groupId,stableId:current.entry.stableId},cb,need);},
  cancelPosition:function(){readBudget.purge();}
});
vod=window.StreamXVod.create({doc:document,player:player,surface:video,message:toast,settings:openSettings,
 modalActive:function(){return !$('settings').classList.contains('hidden')||!$('playback-error').classList.contains('hidden');},
 elements:{root:$('vod-controls'),title:$('vod-title'),time:$('vod-time'),progress:$('vod-progress'),fill:$('vod-fill'),play:$('vod-play'),rewind:$('vod-rewind'),forward:$('vod-forward'),audio:$('vod-audio'),text:$('vod-text'),off:$('vod-off'),format:$('vod-format'),menu:$('vod-menu'),stop:$('vod-stop'),settings:$('vod-settings'),trackStatus:$('vod-track-status'),resume:$('vod-resume'),resumeText:$('vod-resume-text'),continueButton:$('vod-continue'),restart:$('vod-restart'),cancel:$('vod-cancel')},
 menu:function(){playback.exit();},stop:function(){state.selected=null;playback.reset();leavePlayback(null,null);}
});
$('return-playback').addEventListener('click',function(){if(playback.returnTo())vod.open();});
$('clear-resume').addEventListener('click',function(){toast(player.clearHistory()?'Gespeicherte Filmpositionen gelöscht.':'Filmpositionen konnten nicht gelöscht werden.');});
remote=window.StreamXRemote.create({doc:document,metrics:metrics,onInput:function(){lastUserActivity=Date.now();if(window.StreamXBoot)window.StreamXBoot.input();var focused=document.activeElement;if(remoteContext()==='items'&&focused&&focused.streamxRecord)rememberSelection(focused.streamxRecord);},context:remoteContext,keys:window.StreamXRemote.register(window.tizen&&window.tizen.tvinputdevice),
  ok:function(context,el){if(fullResetActive&&el===$('full-reset-restart')&&fullResetController){var resetStatus=fullResetController.status();if(resetStatus.restartSafe===true||resetStatus.returnSafe===true)return false;}if(resetInProgress)return true;if(!$('full-reset-dialog').classList.contains('hidden')&&!$('full-reset-dialog').contains(el))return true;if(!$('reset-dialog').classList.contains('hidden')&&!$('reset-dialog').contains(el))return true;if(context==='performance'){renderMetrics();return true;}if(context==='settings'&&!$('settings').contains(el)){settingsFallback().focus();return true;}if(context==='error-dialog'&&!$('playback-error').contains(el)){$('dismiss-error').focus();return true;}if(context==='resume-dialog'&&!$('vod-resume').contains(el)){$('vod-continue').focus();return true;}if(context==='vod-controls'&&!$('vod-controls').contains(el)){$('vod-play').focus();return true;}if(el&&el.tagName==='BUTTON')return false;if(context==='vod-fullscreen')return vod.open();if(context==='live-fullscreen'||context==='info-overlay')return playback.ok();return false;},
 navigate:function(key,context){if(context==='operation')return;if(context==='performance'){if(key==='Back'){$('metrics-panel').classList.add('hidden');$('metrics-btn').focus();}else $('metrics-panel').scrollTop+=key==='ArrowUp'?-40:key==='ArrowDown'?40:key==='ArrowLeft'?-200:200;return;}if(context==='storage-status'){var scroller=$('settings').querySelector('.settings-scroll');if(key==='Back')$('storage-info').focus();else if(key==='ArrowLeft')activeSettingsCategory().focus();else if(key==='ArrowUp'&&scroller.scrollTop<=0)modalMove(key);else if(key==='ArrowUp'||key==='ArrowDown')scroller.scrollTop+=key==='ArrowUp'?-80:80;return;}if(context==='error-dialog'){if(key==='Back')dismissError();else $('dismiss-error').focus();return;}if(context==='settings'){if(resetInProgress)return;if(key==='Back'&&!$('full-reset-dialog').classList.contains('hidden'))dismissFullReset();else if(key==='Back'&&!$('reset-dialog').classList.contains('hidden'))dismissReset();else if(key==='Back')closeSettings();else modalMove(key);return;}
  if(context==='resume-dialog'||context==='vod-controls'){vod.navigate(key);return;}
  if(context==='movie-detail'){if(key==='Back')closeMovieDetail(true);else if(key==='ArrowLeft'&&!$('detail-play').disabled)$('detail-play').focus();else if(key==='ArrowRight')$('detail-back').focus();return;}
  if(context==='info-overlay'&&key==='ArrowUp'){playback.navigate('Back');vod.open();return;}
  if(context==='vod-fullscreen'&&key!=='Back'){vod.navigate(key);return;}
  if(playback.context()){playback.navigate(key);return;}
  if(key==='Back'){if(context==='input'){var input=document.activeElement;if(input&&input.streamxFinish)input.streamxFinish(false);else itemList.focus(0);return;}if(activeScreen==='search'&&state.local&&state.view==='series'&&seriesView.depth()){leaveEpisodes();return;}if(activeScreen==='search'){var focused=document.activeElement;if(confirmedSearch.trim()&&(context==='items'&&focused&&focused.parentNode===$('items')||focused===$('page-prev')||focused===$('page-next')||focused===$('view-retry'))){$('search-scope-'+state.view).focus();return;}leaveSearch();return;}if(state.episodeList||state.local&&state.view==='series'&&seriesView.depth()){leaveEpisodes();return;}if(player.valid())playback.returnTo();return;}
  if(document.activeElement===$('return-playback')){if(key==='ArrowDown')itemList.focus(itemList.stats().index);else if(key==='ArrowLeft')$('settings-btn').focus();return;}
  if(document.activeElement===$('settings-btn')&&key==='ArrowRight'&&player.valid()){$('return-playback').focus();return;}
  moveFocus(key);
 },
 media:function(name,context){if(context==='operation'||context==='settings'||context==='performance'||context==='storage-status'||context==='input'||context==='error-dialog'||context==='resume-dialog')return false;if(name==='ColorF0Red'||name==='ColorF1Green'||name==='ColorF2Yellow'){vod.hide();if(playback.context())playback.exit();navigateToArea(name==='ColorF0Red'?'live':name==='ColorF1Green'?'movies':'series');}else if(name==='ColorF3Blue')openSettings();else if(player.entry()&&player.entry().type!=='live'){if(!playback.context()&&name!=='MediaStop'){if(name==='MediaPause'){player.pause();return true;}return false;}return vod.media(name);}else return playback.media(name);return true;}
});
function dismissError(){$('playback-error').classList.add('hidden');if(!$('settings').classList.contains('hidden')){if(!$('reset-dialog').classList.contains('hidden'))$('reset-no').focus();else if(errorFocus&&errorFocus.element&&$('settings').contains(errorFocus.element)&&settingsUsable(errorFocus.element))errorFocus.element.focus();else settingsFallback().focus();}else if(playback.context())playback.restoreFocus(errorFocus&&errorFocus.key);else if(errorFocus&&errorFocus.element)errorFocus.element.focus();else $('settings-btn').focus();errorFocus=null;}
$('dismiss-error').addEventListener('click',dismissError);
function playerError(p){$('player-status').textContent=p.message;toast(p.message);if(!state.selected||!playback||!playback.context()||!$('settings').classList.contains('hidden'))return;$('playback-error-message').textContent=p.message;if(!$('playback-error').classList.contains('hidden'))return;errorFocus=focusSnapshot();playback.suspend();$('playback-error').classList.remove('hidden');$('dismiss-error').focus();}
function visibilityChanged(){if(document.hidden){remaskCredentials(true);flushSelection();vod.suspend();player.suspend();}else{player.foreground();scheduleGlobalSearchPreparation(0);}}
document.addEventListener('visibilitychange',visibilityChanged);
window.addEventListener('pagehide',function(){remaskCredentials(true);vod.suspend();player.suspend();});
window.addEventListener('unload',function(){vod.destroy();player.destroy();document.removeEventListener('visibilitychange',visibilityChanged);});

render();
var initialFocus=document.querySelector('.nav-btn.active')||$('settings-btn');
if(initialFocus)initialFocus.focus();
initialize();
try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("app"); } catch (streamxTraceIgnored) {}
})();
