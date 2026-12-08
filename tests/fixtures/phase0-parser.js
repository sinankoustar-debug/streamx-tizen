/* Unchanged parser snapshot from app.js before Package A. Offline oracle only. */
'use strict';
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
module.exports = { parse: parseM3U };
