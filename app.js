(function(){
'use strict';
var state={entries:[],view:'live',category:'Alle',selected:null,episodeList:null,xtream:null};
var $=function(id){return document.getElementById(id);};
var video=$('video');
function toast(message){var el=$('toast');el.textContent=message;el.classList.add('show');setTimeout(function(){el.classList.remove('show');},2600);}
function parseAttributes(line){var attrs={};var re=/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]*))/g;var m;while((m=re.exec(line))!==null)attrs[m[1].toLowerCase()]=m[2]||m[3]||m[4]||'';return attrs;}
function parseM3U(text){
 var lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),items=[],pending=null;
 lines.forEach(function(raw){var line=raw.trim();if(!line)return;
  if(line.indexOf('#EXTINF:')===0){var comma=line.indexOf(','),meta=comma>=0?line.slice(0,comma):line;var attrs=parseAttributes(meta);pending={name:comma>=0?line.slice(comma+1).trim():'Unbekannt',group:attrs['group-title']||'Ohne Kategorie',logo:attrs['tvg-logo']||'',id:attrs['tvg-id']||'',type:'live'};return;}
  if(line.indexOf('#EXTGRP:')===0){if(pending)pending.group=line.slice(8).trim();return;}
  if(line.charAt(0)==='#')return;
  if(pending){pending.url=line;var g=pending.group.toLowerCase();if(/series|serie|tv show|staffel/.test(g))pending.type='series';else if(/movie|film|vod|kino/.test(g))pending.type='movies';items.push(pending);pending=null;}
 });
 return items;
}
function activeItems(){if(state.episodeList)return state.episodeList;return state.entries.filter(function(e){return state.view==='live'?e.type==='live':e.type===state.view;});}
function render(){
 var list=activeItems(),q=$('search').value.toLowerCase();
 $('view-title').textContent=state.episodeList?'Serienepisoden':state.view==='live'?'Live TV':state.view==='movies'?'Filme':'Serien';
 var groups=['Alle'];list.forEach(function(e){if(groups.indexOf(e.group)<0)groups.push(e.group);});
 if(groups.indexOf(state.category)<0)state.category='Alle';
 $('category-list').innerHTML='';
 if(state.episodeList){var back=document.createElement('button');back.className='category';back.textContent='← Zurück zu Serien';back.addEventListener('click',function(){state.episodeList=null;state.category='Alle';render();});$('category-list').appendChild(back);}
 groups.forEach(function(g){var b=document.createElement('button');b.className='category'+(state.category===g?' active':'');b.textContent=g;b.addEventListener('click',function(){state.category=g;render();});$('category-list').appendChild(b);});
 var shown=list.filter(function(e){return(state.category==='Alle'||e.group===state.category)&&(!q||e.name.toLowerCase().indexOf(q)>=0||e.group.toLowerCase().indexOf(q)>=0);});
 $('item-count').textContent=shown.length+' Einträge';
 var root=$('items');root.innerHTML='';
 if(!shown.length){root.innerHTML='<div class="empty">Keine Einträge gefunden.</div>';return;}
 shown.forEach(function(e){var b=document.createElement('button');b.className='item'+(state.selected===e?' selected':'');var logo=document.createElement('span');logo.className='logo';if(e.logo){var img=document.createElement('img');img.src=e.logo;img.onerror=function(){logo.textContent=(e.name||'?').charAt(0).toUpperCase();};logo.appendChild(img);}else logo.textContent=(e.name||'?').charAt(0).toUpperCase();var copy=document.createElement('span');copy.className='item-copy';var title=document.createElement('span');title.className='item-title';title.textContent=e.name;var group=document.createElement('span');group.className='item-group';group.textContent=e.group;copy.appendChild(title);copy.appendChild(group);b.appendChild(logo);b.appendChild(copy);b.addEventListener('click',function(){if(e.type==='series')openSeries(e);else play(e);});root.appendChild(b);});
}
function play(entry){state.selected=entry;$('player-placeholder').classList.add('hidden');$('now-title').textContent=entry.name;$('now-group').textContent=entry.group;video.src=entry.url;video.play().catch(function(){toast('Wiedergabe nicht möglich. Stream-Format prüfen.');});render();}
function setView(view){state.view=view;state.episodeList=null;state.category='Alle';document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-view')===view);});render();}
function openSettings(){$('settings').classList.remove('hidden');}
function closeSettings(){$('settings').classList.add('hidden');}
function loadPlaylist(isStartup){
 var url=$('playlist-url').value.trim();if(!url){$('settings-status').textContent='Bitte eine Playlist-URL eingeben.';return;}
 $('settings-status').textContent='M3U-Playlist wird geladen…';
 fetch(url).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text();}).then(function(text){var parsed=parseM3U(text);if(!parsed.length)throw new Error('Keine gültigen M3U-Einträge gefunden.');state.entries=parsed;state.xtream=null;state.episodeList=null;state.selected=null;video.pause();video.removeAttribute('src');video.load();$('player-placeholder').classList.remove('hidden');localStorage.setItem('streamx_playlist_url',url);$('settings-status').textContent=parsed.length+' Einträge geladen.';setView('live');closeSettings();toast(parsed.length+' Einträge geladen');}).catch(function(err){$('settings-status').textContent='Fehler: '+err.message+' (Der Anbieter muss ggf. CORS-Zugriff erlauben.)';if(isStartup){toast('Automatisches Laden fehlgeschlagen: '+err.message);openSettings();}});
}
function xtreamRequest(action,extra){
 var x=state.xtream,params=new URLSearchParams({username:x.user,password:x.pass,action:action});
 if(extra)Object.keys(extra).forEach(function(k){params.set(k,extra[k]);});
 return fetch(x.host+'/player_api.php?'+params.toString()).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}).then(function(data){if(data&&data.user_info&&data.user_info.auth===0)throw new Error('Zugangsdaten abgelehnt');return data;});
}
function loadXtream(){
 var host=$('xtream-host').value.trim().replace(/\/+$/,''),user=$('xtream-user').value.trim(),pass=$('xtream-pass').value;
 if(!/^https?:\/\//i.test(host)||!user||!pass){$('settings-status').textContent='Bitte Server-URL, Benutzername und Passwort vollständig eingeben.';return;}
 state.xtream={host:host,user:user,pass:pass};$('settings-status').textContent='Verbindung wird geprüft…';
 xtreamRequest('').then(function(info){if(info&&info.user_info&&info.user_info.auth===0)throw new Error('Zugangsdaten ungültig');return Promise.all([
  xtreamRequest('get_live_categories'),xtreamRequest('get_live_streams'),
  xtreamRequest('get_vod_categories'),xtreamRequest('get_vod_streams'),
  xtreamRequest('get_series_categories'),xtreamRequest('get_series')
 ]);}).then(function(data){
  var all=[];
  function mapItems(cats,streams,type,kind){var names={};(Array.isArray(cats)?cats:[]).forEach(function(c){names[String(c.category_id)]=c.category_name||'Ohne Kategorie';});(Array.isArray(streams)?streams:[]).forEach(function(s){var id=s.stream_id||s.series_id;if(!id)return;var ext=s.container_extension||'mp4';var url=kind==='live'?state.xtream.host+'/live/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.ts':kind==='movie'?state.xtream.host+'/movie/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.'+ext:null;all.push({name:s.name||'Unbenannt',group:names[String(s.category_id)]||'Ohne Kategorie',logo:s.stream_icon||s.cover||'',id:String(id),type:type,url:url,container:ext});});}
  mapItems(data[0],data[1],'live','live');mapItems(data[2],data[3],'movies','movie');
  var seriesNames={};(Array.isArray(data[4])?data[4]:[]).forEach(function(c){seriesNames[String(c.category_id)]=c.category_name||'Ohne Kategorie';});
  (Array.isArray(data[5])?data[5]:[]).forEach(function(s){all.push({name:s.name||'Unbenannt',group:seriesNames[String(s.category_id)]||'Ohne Kategorie',logo:s.cover||'',id:String(s.series_id),type:'series'});});
  if(!all.length)throw new Error('Der Anbieter hat keine Inhalte zurückgegeben.');
  state.entries=all;state.episodeList=null;state.selected=null;video.pause();video.removeAttribute('src');video.load();$('player-placeholder').classList.remove('hidden');$('settings-status').textContent=all.length+' Inhalte geladen. Zugangsdaten bleiben nur bis zum Schließen der App im Arbeitsspeicher.';setView('live');closeSettings();toast('Xtream verbunden: '+all.length+' Inhalte');
 }).catch(function(err){state.xtream=null;$('settings-status').textContent='Xtream-Fehler: '+err.message;});
}
function openSeries(series){
 if(!state.xtream){toast('Serienepisoden sind über M3U noch nicht einzeln auflösbar.');return;}
 $('item-count').textContent='Episoden werden geladen…';
 xtreamRequest('get_series_info',{series_id:series.id}).then(function(data){
  var episodes=data&&data.episodes?data.episodes:{},list=[];
  Object.keys(episodes).forEach(function(season){(episodes[season]||[]).forEach(function(ep){var ext=ep.container_extension||'mp4',id=ep.id;list.push({name:ep.title||ep.info&&ep.info.name||('Episode '+id),group:'Staffel '+season,logo:series.logo,id:String(id),type:'episode',url:state.xtream.host+'/series/'+encodeURIComponent(state.xtream.user)+'/'+encodeURIComponent(state.xtream.pass)+'/'+id+'.'+ext});});});
  if(!list.length)throw new Error('Keine Episoden gefunden.');
  state.episodeList=list;state.category='Alle';render();toast(list.length+' Episoden geladen');
 }).catch(function(err){toast('Serienfehler: '+err.message);render();});
}
document.querySelectorAll('.nav-btn').forEach(function(b){b.addEventListener('click',function(){setView(b.getAttribute('data-view'));});});
$('settings-btn').addEventListener('click',openSettings);$('close-settings').addEventListener('click',closeSettings);$('load-playlist').addEventListener('click',function(){loadPlaylist(false);});$('load-xtream').addEventListener('click',loadXtream);$('search').addEventListener('input',render);
$('playlist-url').value=localStorage.getItem('streamx_playlist_url')||'';
if(window.tizen&&tizen.tvinputdevice){try{['MediaPlayPause','MediaStop','MediaPlay','MediaPause','MediaRewind','MediaFastForward','ColorF0Red','ColorF1Green','ColorF2Yellow','ColorF3Blue'].forEach(function(k){try{tizen.tvinputdevice.registerKey(k);}catch(ignore){}});}catch(e){}}
function focusables(){return Array.prototype.slice.call(document.querySelectorAll('button:not([disabled]),input:not([disabled]),video')).filter(function(el){return el.offsetWidth||el.offsetHeight;});}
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
document.addEventListener('keydown',function(e){
 if(e.key==='Escape'||e.keyCode===10009||e.keyCode===8){if(!$('settings').classList.contains('hidden'))closeSettings();else if(state.episodeList){state.episodeList=null;state.category='Alle';render();}else if(!video.paused)video.pause();return;}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){if(document.activeElement===video)return;e.preventDefault();moveFocus(e.key);return;}
 if(e.key==='Enter'&&document.activeElement&&document.activeElement.tagName==='BUTTON'){document.activeElement.click();return;}
 if(e.keyCode===415||e.key==='MediaPlay'){video.play().catch(function(){});}
 if(e.keyCode===19||e.key==='MediaPause'){video.pause();}
 if(e.keyCode===413||e.key==='MediaStop'){video.pause();video.currentTime=0;}
 if(e.keyCode===403){setView('live');}
 if(e.keyCode===404){setView('movies');}
 if(e.keyCode===405){setView('series');}
 if(e.keyCode===406){openSettings();}
});
render();
var savedPlaylistUrl=$('playlist-url').value.trim();
if(savedPlaylistUrl){toast('Gespeicherte Playlist wird geladen…');loadPlaylist(true);}
else{var initialFocus=document.querySelector('.nav-btn.active')||$('settings-btn');if(initialFocus)initialFocus.focus();}
})();