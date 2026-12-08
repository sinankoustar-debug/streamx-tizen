(function(){
'use strict';
var state={entries:[],catalog:null,view:'live',category:'Alle',groupId:null,selected:null,episodeList:null,xtream:null,local:false,activeUrl:null};
var loadGeneration=0,episodeGeneration=0,navRevision=0,readGeneration=0,viewLoading=false,liveGroup=null,pageAfter=-1,groupAfter=-1,pageHistory=[],groupHistory=[];
var syncRun=null,startupBusy=true,xtreamBusy=false,localSnapshot=null,settingsReturnFocus=null;
var $=function(id){return document.getElementById(id);};
var video=$('video');
function toast(message){var el=$('toast');el.textContent=message;el.classList.add('show');setTimeout(function(){el.classList.remove('show');},2600);}
function beginLoad(){loadGeneration+=1;return loadGeneration;}
function requireCurrentLoad(generation){if(generation!==loadGeneration)throw new Error('PLAYLIST_CANCELLED');}
var repository=window.StreamXRepository.create({mirror:{
 getItem:function(key){return localStorage.getItem(key);},setItem:function(key,value){localStorage.setItem(key,value);}
}});
function status(message){$('settings-status').textContent=message;$('sync-status').textContent=message;}
function lastSync(){var stamp=state.catalog&&state.catalog.syncedAt;$('last-sync').textContent=stamp?'Letzter erfolgreicher Abgleich: '+new Date(stamp).toLocaleString():'Noch kein lokaler Katalog.';}
function syncControls(busy){
 var cancel=$('settings').classList.contains('hidden')?$('sync-cancel'):$('settings-cancel'),focused=document.activeElement;
 ['sync-cancel','settings-cancel'].forEach(function(id){$(id).classList.toggle('hidden',!syncRun);$(id).disabled=!syncRun;});
 if(busy&&syncRun&&(focused===$('load-playlist')||focused===$('load-xtream')))cancel.focus();
 $('load-playlist').disabled=busy;$('load-xtream').disabled=busy;
 if(!busy&&(focused===$('sync-cancel')||focused===$('settings-cancel'))){if(!$('settings').classList.contains('hidden'))$('load-playlist').focus();else $('settings-btn').focus();}
}
function failure(error){
 var code=error&&error.code;
 var message=code==='REPO_CANCELLED'?'Synchronisierung abgebrochen.':code==='REPO_QUOTA'?'Nicht genug Speicher für den neuen Katalog.':
  code==='REPO_SYNC_BUSY'?'Ein anderer Speichervorgang läuft. Bitte erneut versuchen.':
  code==='REPO_IDB_UNAVAILABLE'||code==='REPO_OPEN_FAILED'||code==='REPO_OPEN_BLOCKED'||code==='REPO_OPEN_TIMEOUT'||code==='REPO_OPEN_PENDING'?'Lokaler Speicher ist derzeit nicht verfügbar.':
  code==='REPO_DOWNLOAD_FAILED'||code==='REPO_DOWNLOAD_TIMEOUT'?'Download fehlgeschlagen. Netzwerk und Anbieterzugriff prüfen.':
  'Katalog konnte nicht vollständig geprüft oder gespeichert werden.';
 status(message+(state.catalog?' Der bisherige Katalog bleibt verfügbar.':' Bitte über PLAYLIST ausdrücklich synchronisieren.'));
}
function progress(p){
 var labels={downloading:'Playlist wird heruntergeladen…',parsing:'Playlist wird verarbeitet…',staging:'Verarbeiten und Speichern: '+p.entries+' Einträge',validating:'Gespeicherte Einträge werden geprüft: '+p.entries,preparing:'Neue Ansicht wird vorbereitet…',publishing:'Geprüfter Katalog wird aktiviert…'};
 status(labels[p.phase]||'Lokaler Katalog wird vorbereitet…');
}
function focusSnapshot(){
 var el=document.activeElement;
 return {element:el,key:el&&el.streamxKey,kind:el&&el.streamxKind,index:el&&el.streamxIndex||0};
}
function restoreFocus(saved){
 var current=document.activeElement;
 if(saved.element&&document.documentElement.contains(saved.element)&&!saved.element.disabled&&(saved.element.offsetWidth||saved.element.offsetHeight))return;
 if(current&&current!==document.body&&document.documentElement.contains(current)&&!current.disabled&&current!==saved.element&&(current.offsetWidth||current.offsetHeight))return;
 var children=Array.prototype.slice.call(saved.kind==='group'?$('category-list').children:$('items').children).filter(function(b){return b.tagName==='BUTTON'&&!b.disabled;}),i,target=null;
 if(saved.kind)for(i=0;i<children.length;i+=1)if(children[i].streamxKey===saved.key){target=children[i];break;}
 if(!target&&saved.kind)target=children[Math.min(saved.index,children.length-1)];
 if(!target&&saved.element&&/^groups-/.test(saved.element.id))target=$('category-list').children[0];
 if(!target&&saved.element&&/^page-/.test(saved.element.id))target=children[0];
 (target||document.querySelector('.nav-btn.active')||$('settings-btn')).focus();
}
function itemButton(entry,index){
 var b=document.createElement('button'),logo=document.createElement('span'),copy=document.createElement('span'),title=document.createElement('span'),group=document.createElement('span');
 b.className='item'+(state.selected&&state.selected.stableId===entry.stableId?' selected':'');b.streamxKey=entry.stableId;b.streamxKind='item';b.streamxIndex=index;
 logo.className='logo';if(entry.logo){var img=document.createElement('img');img.streamxSource=entry.logo;img.onerror=function(){logo.textContent=(entry.name||'?').charAt(0).toUpperCase();};logo.appendChild(img);}else logo.textContent=(entry.name||'?').charAt(0).toUpperCase();
 copy.className='item-copy';title.className='item-title';title.textContent=entry.name;group.className='item-group';group.textContent=entry.group;copy.appendChild(title);copy.appendChild(group);b.appendChild(logo);b.appendChild(copy);
 b.addEventListener('click',function(){if(entry.type==='series')openSeries(entry);else play(entry);});return b;
}
function groupButton(group,index){
 var b=document.createElement('button');b.className='category';b.textContent=group?group.name:'Alle';b.streamxKey=group?group.id:null;b.streamxKind='group';b.streamxIndex=index;
 b.addEventListener('click',function(){
  state.groupId=group?group.id:null;state.category=group?group.name:'Alle';pageAfter=-1;pageHistory=[];navRevision+=1;
  if(state.view==='live'&&group){liveGroup=group.id;repository.setLiveGroup(group.id,function(e){if(e)status('Gruppenauswahl konnte nicht gespeichert werden.');});}
  render();
 });return b;
}
function prepareNodes(snapshot){
 snapshot.itemNodes=snapshot.rows.map(itemButton);snapshot.groupNodes=[groupButton(null,0)];
 snapshot.groups.forEach(function(g,i){snapshot.groupNodes.push(groupButton(g,i+1));});
 return snapshot;
}
function requestView(reconcile){
 var focused=focusSnapshot();return {type:state.view,catalogId:state.catalog&&state.catalog.catalogId,groupId:state.groupId,search:$('search').value,after:pageAfter,groupAfter:groupAfter,
  reconcile:!!reconcile,ensureGroup:!!reconcile,preferFirst:!state.catalog&&state.view==='live',selectedId:state.selected&&state.selected.stableId,focusId:focused.kind==='item'?focused.key:null};
}
function currentIntent(snapshot){var request=requestView(true);return snapshot.revision===navRevision&&snapshot.selectedId===request.selectedId&&snapshot.focusId===request.focusId;}
function applySnapshot(snapshot){
 var focus=focusSnapshot(),items=$('items'),groups=$('category-list');
 if(localSnapshot&&localSnapshot.catalogId!==snapshot.catalogId){pageHistory=[];groupHistory=[];}
 state.groupId=snapshot.groupId;state.category=snapshot.group?snapshot.group.name:'Alle';pageAfter=snapshot.after;groupAfter=snapshot.groupAfter;localSnapshot=snapshot;
 if(state.view==='live'&&state.groupId)liveGroup=state.groupId;
 if(snapshot.selectedMatch&&state.selected&&state.selected.stableId===snapshot.selectedMatch.stableId)state.selected=snapshot.selectedMatch;
 items.innerHTML='';groups.innerHTML='';snapshot.groupNodes.forEach(function(b){b.classList.toggle('active',b.streamxKey===state.groupId);groups.appendChild(b);});
 snapshot.itemNodes.forEach(function(b){b.classList.toggle('selected',!!(state.selected&&state.selected.stableId===b.streamxKey));items.appendChild(b);var img=b.querySelector('img');if(img)img.src=img.streamxSource;});
 if(!snapshot.rows.length){var empty=document.createElement('div');empty.className='empty';empty.textContent=snapshot.done?'Keine Einträge gefunden.':'Noch keine Treffer in diesem Suchabschnitt. Mit Weiter fortsetzen.';items.appendChild(empty);}
 $('view-title').textContent=state.view==='live'?'Live TV':state.view==='movies'?'Filme':'Serien';
 $('item-count').textContent=snapshot.rows.length+' angezeigt · '+state.catalog.counts[state.view]+' im Bereich';
 $('page-prev').disabled=!pageHistory.length&&pageAfter===-1;$('page-next').disabled=snapshot.done;
 $('groups-prev').disabled=!groupHistory.length&&groupAfter===-1;$('groups-next').disabled=snapshot.groupsDone;
 $('catalog-pages').classList.remove('hidden');$('group-pages').classList.remove('hidden');
 restoreFocus(focus);
}
function renderLocal(reconcile,done){
 var generation=++readGeneration,revision=navRevision;
 viewLoading=true;
 window.StreamXCatalogBrowser.load(repository,requestView(reconcile),function(e,snapshot){
  if(generation!==readGeneration)return;viewLoading=false;
  if(revision!==navRevision||!state.local||state.episodeList)return;
  if(e){if(e.code!=='REPO_STALE_PAGE'||!syncRun)failure(e);if(done)done(e);return;}
  try{applySnapshot(prepareNodes(snapshot));if(done)done(null);}catch(ignore){status('Ansicht konnte nicht geladen werden. Katalog bleibt gespeichert.');if(done)done({code:'REPO_PREPARE_FAILED'});}
 });
}
function render(){if(state.local&&!state.episodeList){renderLocal(false);return;}viewLoading=false;readGeneration+=1;$('catalog-pages').classList.add('hidden');$('group-pages').classList.add('hidden');renderMemory();}
function maintenance(){setTimeout(function(){if(!syncRun&&!xtreamBusy)repository.cleanup(function(e){if(e&&e.code!=='REPO_SYNC_BUSY')$('last-sync').textContent+=' · Speicherpflege später erneut versuchen.';});},0);}
function activeItems(){if(state.episodeList)return state.episodeList;return state.entries.filter(function(e){return state.view==='live'?e.type==='live':e.type===state.view;});}
function renderMemory(){
 var catalog=state.episodeList?null:state.catalog,list=catalog?null:activeItems(),q=$('search').value.toLowerCase();
 $('view-title').textContent=state.episodeList?'Serienepisoden':state.view==='live'?'Live TV':state.view==='movies'?'Filme':'Serien';
 var groups=['Alle'];if(catalog){catalog.getGroups(state.view).forEach(function(g){if(g.name!=='Alle')groups.push(g.name);});}else list.forEach(function(e){if(groups.indexOf(e.group)<0)groups.push(e.group);});
 if(groups.indexOf(state.category)<0)state.category='Alle';
 $('category-list').innerHTML='';
 if(state.episodeList){var back=document.createElement('button');back.className='category';back.textContent='← Zurück zu Serien';back.addEventListener('click',function(){state.episodeList=null;state.category='Alle';render();});$('category-list').appendChild(back);}
 groups.forEach(function(g){var b=document.createElement('button');b.className='category'+(state.category===g?' active':'');b.textContent=g;b.addEventListener('click',function(){state.category=g;render();});$('category-list').appendChild(b);});
 var shown=catalog?catalog.query({type:state.view,groupId:state.category==='Alle'?null:catalog.getGroupId(state.view,state.category),search:q,limit:catalog.count({type:state.view})}).items:list.filter(function(e){return(state.category==='Alle'||e.group===state.category)&&(!q||e.name.toLowerCase().indexOf(q)>=0||e.group.toLowerCase().indexOf(q)>=0);});
 $('item-count').textContent=shown.length+' Einträge';
 var root=$('items');root.innerHTML='';
 if(!shown.length){root.innerHTML='<div class="empty">Keine Einträge gefunden.</div>';return;}
 shown.forEach(function(e){var b=document.createElement('button');b.className='item'+(state.selected===e?' selected':'');var logo=document.createElement('span');logo.className='logo';if(e.logo){var img=document.createElement('img');img.src=e.logo;img.onerror=function(){logo.textContent=(e.name||'?').charAt(0).toUpperCase();};logo.appendChild(img);}else logo.textContent=(e.name||'?').charAt(0).toUpperCase();var copy=document.createElement('span');copy.className='item-copy';var title=document.createElement('span');title.className='item-title';title.textContent=e.name;var group=document.createElement('span');group.className='item-group';group.textContent=e.group;copy.appendChild(title);copy.appendChild(group);b.appendChild(logo);b.appendChild(copy);b.addEventListener('click',function(){if(e.type==='series')openSeries(e);else play(e);});root.appendChild(b);});
}
function play(entry){state.selected=entry;$('player-placeholder').classList.add('hidden');$('now-title').textContent=entry.name;$('now-group').textContent=entry.group;video.src=entry.url;var playing=video.play();if(playing&&playing.catch)playing.catch(function(){toast('Wiedergabe nicht möglich. Stream-Format prüfen.');});if(state.local&&!state.episodeList){Array.prototype.forEach.call($('items').children,function(b){b.classList.toggle('selected',b.streamxKey===entry.stableId);});}else render();}
function setView(view){episodeGeneration+=1;state.view=view;state.episodeList=null;state.category='Alle';state.groupId=view==='live'?liveGroup:null;pageAfter=-1;groupAfter=-1;pageHistory=[];groupHistory=[];navRevision+=1;document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-view')===view);});render();}
function openSettings(){if(!$('settings').classList.contains('hidden'))return;settingsReturnFocus=focusSnapshot();$('settings').classList.remove('hidden');$('playlist-url').focus();}
function closeSettings(){$('settings').classList.add('hidden');var saved=settingsReturnFocus;if(saved&&saved.element&&document.documentElement.contains(saved.element)&&!saved.element.disabled&&(saved.element.offsetWidth||saved.element.offsetHeight))saved.element.focus();else if(saved)restoreFocus(saved);else $('settings-btn').focus();}
function loadPlaylist(){
 if(startupBusy||syncRun||xtreamBusy){status('Ein Ladevorgang läuft bereits.');return;}
 var url=$('playlist-url').value.trim();if(!url){status('Bitte eine Playlist-URL eingeben.');return;}
 var owner={url:url,cancelled:false,job:null};syncRun=owner;syncControls(true);status('Synchronisierung wird vorbereitet…');
 owner.job=repository.sync({sourceUrl:url,load:function(done){
  fetch(url).then(function(r){if(owner!==syncRun||owner.cancelled)return;if(!r.ok)throw new Error('DOWNLOAD_FAILED');return r.text();}).then(function(text){if(owner===syncRun&&!owner.cancelled)done(null,text);}).catch(function(){if(owner===syncRun&&!owner.cancelled)done({code:'REPO_DOWNLOAD_FAILED'});});
 },onProgress:function(p){if(owner===syncRun)progress(p);},prepare:function(preview,ready){
  function attempt(){
   if(owner!==syncRun||owner.cancelled)return;
   var revision=navRevision,request=requestView(true);
   window.StreamXCatalogBrowser.load(preview,request,function(e,snapshot){
    if(owner!==syncRun||owner.cancelled)return;
    if(e){ready(e);return;}snapshot.revision=revision;snapshot.selectedId=request.selectedId;snapshot.focusId=request.focusId;
    if(!currentIntent(snapshot)){setTimeout(attempt,0);return;}
    try{ready(null,prepareNodes(snapshot));}catch(ignore){ready({code:'REPO_PREPARE_FAILED'});}
   });
  }attempt();
 }},function(e,result){
  if(syncRun!==owner)return;syncRun=null;syncControls(false);
  if(e){failure(e);maintenance();return;}
  state.activeUrl=url;state.catalog=result.catalog;state.entries=[];state.local=true;readGeneration+=1;
  if($('playlist-url').value.trim()===url)$('playlist-url').value=state.activeUrl;
  lastSync();status('Synchronisiert: '+result.catalog.count+' Einträge.'+(result.warning?' Katalog gespeichert; Einstellungsspiegel oder Speicherpflege bitte später prüfen.':''));
  function rememberGroup(error){if(!error&&state.view==='live'&&state.groupId){liveGroup=state.groupId;repository.setLiveGroup(liveGroup,function(prefError){if(prefError)status('Katalog gespeichert; Gruppenauswahl konnte nicht gespeichert werden.');});}}
  try{if(!state.episodeList&&result.prepared&&currentIntent(result.prepared)){applySnapshot(result.prepared);rememberGroup(null);}else if(!state.episodeList)renderLocal(true,rememberGroup);}catch(ignore){status('Katalog gespeichert; Ansicht bitte über die Bereichsauswahl erneut öffnen.');}
  maintenance();
 });
}
function cancelSync(){if(!syncRun)return;syncRun.cancelled=true;status('Abbruch wird abgeschlossen…');if(syncRun.job)syncRun.job.cancel();}
function initialize(){
 status('Lokaler Katalog wird geprüft…');syncControls(true);
 repository.init(function(openError,info){
  if(openError){startupBusy=false;syncControls(false);failure(openError);openSettings();return;}
  repository.getActive(function(activeError,active){
   if(activeError){startupBusy=false;syncControls(false);failure(activeError);openSettings();return;}
   repository.getConfiguration({},function(configError,config){
    if(configError){startupBusy=false;syncControls(false);failure(configError);openSettings();return;}
    state.activeUrl=config.activeUrl;$('playlist-url').value=config.activeUrl||config.seedUrl||'';
    if(active){
     state.catalog=active.catalog;state.local=true;
     repository.getLiveGroup(function(groupError,id){
      startupBusy=false;syncControls(false);if(groupError){failure(groupError);return;}liveGroup=id;state.view='live';state.groupId=id;
      document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-view')==='live');});
      status('Lokaler Katalog bereit.'+(config.warning||active.warning?' Einstellungsspiegel später prüfen.':''));lastSync();renderLocal(true,function(e){if(!e)maintenance();});
     });return;
    }
    if(!info.fresh||!config.seedUrl){startupBusy=false;syncControls(false);status('Kein lokaler Katalog. Bitte über PLAYLIST synchronisieren.');openSettings();return;}
    repository.claimBootstrap(function(claimError,claimed){
     startupBusy=false;syncControls(false);if(claimError){failure(claimError);openSettings();return;}
     if(claimed)loadPlaylist();else{status('Kein lokaler Katalog. Bitte ausdrücklich synchronisieren.');openSettings();}
    });
   });
  });
 });
}
function xtreamRequest(action,extra){
 var x=state.xtream,params=new URLSearchParams();params.set('username',x.user);params.set('password',x.pass);params.set('action',action);
 if(extra)Object.keys(extra).forEach(function(k){params.set(k,extra[k]);});
 return fetch(x.host+'/player_api.php?'+params.toString()).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}).then(function(data){if(data&&data.user_info&&data.user_info.auth===0)throw new Error('Zugangsdaten abgelehnt');return data;});
}
function loadXtream(){
 if(startupBusy||syncRun||xtreamBusy){status('Ein Ladevorgang läuft bereits.');return;}
 var host=$('xtream-host').value.trim().replace(/\/+$/,''),user=$('xtream-user').value.trim(),pass=$('xtream-pass').value;
 if(!/^https?:\/\//i.test(host)||!user||!pass){$('settings-status').textContent='Bitte Server-URL, Benutzername und Passwort vollständig eingeben.';return;}
 var generation=beginLoad();xtreamBusy=true;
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
  xtreamBusy=false;state.entries=all;state.catalog=null;state.local=false;state.episodeList=null;state.selected=null;video.pause();video.removeAttribute('src');video.load();$('player-placeholder').classList.remove('hidden');$('settings-status').textContent=all.length+' Inhalte geladen. Zugangsdaten bleiben nur bis zum Schließen der App im Arbeitsspeicher.';setView('live');closeSettings();toast('Xtream verbunden: '+all.length+' Inhalte');
 }).catch(function(){if(generation!==loadGeneration)return;xtreamBusy=false;state.xtream=null;status('Xtream-Verbindung fehlgeschlagen. Netzwerk und Eingaben prüfen.');});
}
function openSeries(series){
 if(!state.xtream||state.local&&!state.episodeList){toast('Serienepisoden sind über M3U noch nicht einzeln auflösbar.');return;}
 var generation=loadGeneration,episodeRequest=++episodeGeneration,view=state.view;
 $('item-count').textContent='Episoden werden geladen…';
 xtreamRequest('get_series_info',{series_id:series.id}).then(function(data){
  if(generation!==loadGeneration||episodeRequest!==episodeGeneration||view!==state.view||state.local)return;
  var episodes=data&&data.episodes?data.episodes:{},list=[];
  Object.keys(episodes).forEach(function(season){(episodes[season]||[]).forEach(function(ep){var ext=ep.container_extension||'mp4',id=ep.id;list.push({name:ep.title||ep.info&&ep.info.name||('Episode '+id),group:'Staffel '+season,logo:series.logo,id:String(id),type:'episode',url:state.xtream.host+'/series/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.'+ext});});});
  if(!list.length)throw new Error('Keine Episoden gefunden.');
  state.episodeList=list;state.category='Alle';render();toast(list.length+' Episoden geladen');
 }).catch(function(){if(episodeRequest!==episodeGeneration||generation!==loadGeneration||state.local)return;toast('Serienepisoden konnten nicht geladen werden.');render();});
}
document.querySelectorAll('.nav-btn').forEach(function(b){b.addEventListener('click',function(){setView(b.getAttribute('data-view'));});});
$('settings-btn').addEventListener('click',openSettings);$('close-settings').addEventListener('click',closeSettings);$('load-playlist').addEventListener('click',loadPlaylist);$('load-xtream').addEventListener('click',loadXtream);$('sync-cancel').addEventListener('click',cancelSync);$('settings-cancel').addEventListener('click',cancelSync);
$('search').addEventListener('input',function(){pageAfter=-1;pageHistory=[];navRevision+=1;render();});
$('page-next').addEventListener('click',function(){if(viewLoading||!localSnapshot||localSnapshot.done)return;pageHistory.push(pageAfter);pageAfter=localSnapshot.nextAfter;navRevision+=1;render();});
$('page-prev').addEventListener('click',function(){if(viewLoading)return;pageAfter=pageHistory.length?pageHistory.pop():-1;navRevision+=1;render();});
$('groups-next').addEventListener('click',function(){if(viewLoading||!localSnapshot||localSnapshot.groupsDone)return;groupHistory.push(groupAfter);groupAfter=localSnapshot.nextGroupAfter;navRevision+=1;render();});
$('groups-prev').addEventListener('click',function(){if(viewLoading)return;groupAfter=groupHistory.length?groupHistory.pop():-1;navRevision+=1;render();});
if(window.tizen&&tizen.tvinputdevice){try{['MediaPlayPause','MediaStop','MediaPlay','MediaPause','MediaRewind','MediaFastForward','ColorF0Red','ColorF1Green','ColorF2Yellow','ColorF3Blue'].forEach(function(k){try{tizen.tvinputdevice.registerKey(k);}catch(ignore){}});}catch(e){}}
function focusables(){var root=$('settings').classList.contains('hidden')?document:$('settings');return Array.prototype.slice.call(root.querySelectorAll('button:not([disabled]),input:not([disabled]),video')).filter(function(el){return el.offsetWidth||el.offsetHeight;});}
function moveFocus(direction){
 var els=focusables(),current=document.activeElement;if(els.indexOf(current)<0){if(els.length)els[0].focus();return;}
 var a=current.getBoundingClientRect(),cx=a.left+a.width/2,cy=a.top+a.height/2,best=null,bestScore=Infinity;
 els.forEach(function(el){if(el===current)return;var r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,dx=x-cx,dy=y-cy,primary,secondary;
  if(direction==='ArrowLeft'){if(dx>=-1)return;primary=-dx;secondary=Math.abs(dy);}
  else if(direction==='ArrowRight'){if(dx<=1)return;primary=dx;secondary=Math.abs(dy);}
  else if(direction==='ArrowUp'){if(dy>=-1)return;primary=-dy;secondary=Math.abs(dx);}
  else{if(dy<=1)return;primary=dy;secondary=Math.abs(dx);}
  var score=primary+secondary*2.2;if(score<bestScore){bestScore=score;best=el;}
 });
 if(best)best.focus();
}
var okDown=false,okLast=0,clickGuard=0,dispatchingOK=false;
document.addEventListener('click',function(e){
 if(dispatchingOK)return;
 // Remote-generated mouse sequences cannot reliably be distinguished from a
 // genuine pointer immediately after OK. Conservatively suppress both briefly.
 if(Date.now()<clickGuard){e.preventDefault();e.stopPropagation();}
},true);
document.addEventListener('keyup',function(e){if((e.keyCode===13||e.key==='Enter')&&okDown){okDown=false;clickGuard=Date.now()+500;e.preventDefault();}});
document.addEventListener('keydown',function(e){
 var direction={37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'}[e.keyCode];
 if(e.key==='Escape'||e.keyCode===27||e.keyCode===10009||e.keyCode===8&&(!document.activeElement||document.activeElement.tagName!=='INPUT')){e.preventDefault();if(!$('settings').classList.contains('hidden'))closeSettings();else if(state.episodeList){state.episodeList=null;state.category='Alle';render();}else if(!video.paused)video.pause();return;}
 if(direction||e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){if(document.activeElement===video)return;e.preventDefault();moveFocus(direction||e.key);return;}
 if((e.keyCode===13||e.key==='Enter')&&document.activeElement&&document.activeElement.tagName==='BUTTON'){
  e.preventDefault();var now=Date.now(),target=document.activeElement,repeat=e.repeat||okDown&&now-okLast<1200;okLast=now;okDown=true;clickGuard=now+1200;
  if(repeat||target.disabled)return;dispatchingOK=true;try{target.click();}finally{dispatchingOK=false;}return;
 }
 if(e.keyCode===415||e.key==='MediaPlay'){video.play().catch(function(){});}
 if(e.keyCode===10252||e.key==='MediaPlayPause'){if(video.paused){var pendingPlay=video.play();if(pendingPlay&&pendingPlay.catch)pendingPlay.catch(function(){});}else video.pause();}
 if(e.keyCode===19||e.key==='MediaPause'){video.pause();}
 if(e.keyCode===413||e.key==='MediaStop'){video.pause();video.currentTime=0;}
 if(e.keyCode===403){setView('live');}
 if(e.keyCode===404){setView('movies');}
 if(e.keyCode===405){setView('series');}
 if(e.keyCode===406){openSettings();}
});
render();
var initialFocus=document.querySelector('.nav-btn.active')||$('settings-btn');
if(initialFocus)initialFocus.focus();
initialize();
})();
