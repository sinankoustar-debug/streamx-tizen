(function(){
'use strict';
var state={entries:[],view:'live',category:'Alle',selected:null};
var $=function(id){return document.getElementById(id);};
var video=$('video');
function toast(message){var el=$('toast');el.textContent=message;el.classList.add('show');setTimeout(function(){el.classList.remove('show');},2600);}
function parseAttributes(line){var attrs={};var re=/([\\w-]+)\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s,]*))/g;var m;while((m=re.exec(line))!==null)attrs[m[1].toLowerCase()]=m[2]||m[3]||m[4]||'';return attrs;}
function parseM3U(text){
 var lines=text.replace(/^\\uFEFF/,'').split(/\\r?\\n/),items=[],pending=null;
 lines.forEach(function(raw){var line=raw.trim();if(!line)return;
  if(line.indexOf('#EXTINF:')===0){var comma=line.indexOf(','),meta=comma>=0?line.slice(0,comma):line;var attrs=parseAttributes(meta);pending={name:comma>=0?line.slice(comma+1).trim():'Unbekannt',group:attrs['group-title']||'Ohne Kategorie',logo:attrs['tvg-logo']||'',id:attrs['tvg-id']||'',type:'live'};return;}
  if(line.indexOf('#EXTGRP:')===0){if(pending)pending.group=line.slice(8).trim();return;}
  if(line.charAt(0)==='#')return;
  if(pending){pending.url=line;var g=pending.group.toLowerCase();if(/series|serie|tv show|staffel/.test(g))pending.type='series';else if(/movie|film|vod|kino/.test(g))pending.type='movies';items.push(pending);pending=null;}
 });
 return items;
}
function activeItems(){return state.entries.filter(function(e){if(state.view==='live')return e.type==='live';return e.type===state.view;});}
function render(){
 var list=activeItems(),q=$('search').value.toLowerCase();
 $('view-title').textContent=state.view==='live'?'Live TV':state.view==='movies'?'Filme':'Serien';
 var groups=['Alle'];list.forEach(function(e){if(groups.indexOf(e.group)<0)groups.push(e.group);});
 if(groups.indexOf(state.category)<0)state.category='Alle';
 $('category-list').innerHTML='';
 groups.forEach(function(g){var b=document.createElement('button');b.className='category'+(state.category===g?' active':'');b.textContent=g;b.addEventListener('click',function(){state.category=g;render();});$('category-list').appendChild(b);});
 var shown=list.filter(function(e){return(state.category==='Alle'||e.group===state.category)&&(!q||e.name.toLowerCase().indexOf(q)>=0||e.group.toLowerCase().indexOf(q)>=0);});
 $('item-count').textContent=shown.length+' Einträge';
 var root=$('items');root.innerHTML='';
 if(!shown.length){root.innerHTML='<div class="empty">Keine Einträge gefunden.</div>';return;}
 shown.forEach(function(e){var b=document.createElement('button');b.className='item'+(state.selected===e?' selected':'');var logo=document.createElement('span');logo.className='logo';if(e.logo){var img=document.createElement('img');img.src=e.logo;img.onerror=function(){logo.textContent=(e.name||'?').charAt(0).toUpperCase();};logo.appendChild(img);}else logo.textContent=(e.name||'?').charAt(0).toUpperCase();var copy=document.createElement('span');copy.className='item-copy';var title=document.createElement('span');title.className='item-title';title.textContent=e.name;var group=document.createElement('span');group.className='item-group';group.textContent=e.group;copy.appendChild(title);copy.appendChild(group);b.appendChild(logo);b.appendChild(copy);b.addEventListener('click',function(){play(e);});root.appendChild(b);});
}
function play(entry){state.selected=entry;$('player-placeholder').classList.add('hidden');$('now-title').textContent=entry.name;$('now-group').textContent=entry.group;video.src=entry.url;video.play().catch(function(){toast('Wiedergabe nicht möglich. Stream-Format prüfen.');});render();}
function setView(view){state.view=view;state.category='Alle';document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-view')===view);});render();}
function openSettings(){$('settings').classList.remove('hidden');}
function closeSettings(){$('settings').classList.add('hidden');}
function loadPlaylist(){
 var url=$('playlist-url').value.trim();if(!url){$('settings-status').textContent='Bitte eine Playlist-URL eingeben.';return;}
 $('settings-status').textContent='Playlist wird geladen…';
 fetch(url).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text();}).then(function(text){var parsed=parseM3U(text);if(!parsed.length)throw new Error('Keine gültigen M3U-Einträge gefunden.');state.entries=parsed;state.selected=null;video.pause();video.removeAttribute('src');video.load();$('player-placeholder').classList.remove('hidden');localStorage.setItem('streamx_playlist_url',url);$('settings-status').textContent=parsed.length+' Einträge geladen.';setView('live');closeSettings();toast(parsed.length+' Einträge geladen');}).catch(function(err){$('settings-status').textContent='Fehler: '+err.message+' (Der Anbieter muss ggf. CORS-Zugriff erlauben.)';});
}
document.querySelectorAll('.nav-btn').forEach(function(b){b.addEventListener('click',function(){setView(b.getAttribute('data-view'));});});
$('settings-btn').addEventListener('click',openSettings);$('close-settings').addEventListener('click',closeSettings);$('load-playlist').addEventListener('click',loadPlaylist);$('search').addEventListener('input',render);
$('playlist-url').value=localStorage.getItem('streamx_playlist_url')||'';
if(window.tizen&&tizen.tvinputdevice){try{tizen.tvinputdevice.registerKey('MediaPlayPause');tizen.tvinputdevice.registerKey('MediaStop');}catch(e){}}
document.addEventListener('keydown',function(e){if(e.key==='Escape'||e.keyCode===10009){if(!$('settings').classList.contains('hidden'))closeSettings();else if(!video.paused)video.pause();}});
render();
if($('playlist-url').value)toast('Playlist-URL gespeichert – Einstellungen zum Laden öffnen.');
})();