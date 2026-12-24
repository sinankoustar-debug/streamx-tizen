/* Earliest public script, before styles/platform/config. ES5 bounded timing only.
   No URL/title/resource-entry enumeration, persistence or additional I/O. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else{var navigationStart=null;try{navigationStart=root.performance&&root.performance.timing&&root.performance.timing.navigationStart;}catch(ignore){}root.StreamXBoot=factory().create({navigationStart:navigationStart});}}(this,function(){
 'use strict';
 var allowed=['platform','seed','performance-metrics','m3u-parser','catalog','idb-store','catalog-repository','list-data','series-browser','virtual-list','xtream-page-bridge','credential-session','xtream-source-adapter','xtream-play-resolver','xtream-transport-lifecycle','xtream-fetch-lifecycle','xtream-fetch-api-transport','xtream-source-controller','xtream-live-test-view','catalog-browser','logo-loader','remote-controller','player-avplay','resume-store','playback-session','vod-controls','playback-ui','app'];
 function create(o){o=o||{};var clock=o.now||Date.now,start=clock(),rows=[],ready=null,input=null;
  function delta(a,b){var d=b-a;return typeof a==='number'&&typeof b==='number'&&isFinite(d)&&d>=0?d:null;}
  function row(id){if(allowed.indexOf(id)<0)return null;for(var i=0;i<rows.length;i++)if(rows[i].module===id)return rows[i];var r={module:id,load:null,enter:null,end:null,combined:false};rows.push(r);return r;}
  return {load:function(id){var r=row(id);if(r&&r.load===null)r.load=clock();},enter:function(id){var r=row(id);if(r&&r.enter===null)r.enter=clock();},leave:function(id){var r=row(id);if(r&&r.end===null)r.end=clock();},
   finish:function(id){var r=row(id);if(r&&r.end===null){r.combined=true;r.end=clock();}},ready:function(){if(ready===null)ready=clock();},input:function(){if(ready!==null&&input===null)input=clock();},
   describe:function(){return describe(this.snapshot());},snapshot:function(){return {clock:'Date.now',preMarkerMs:delta(o.navigationStart,start),readyFromJsMs:ready===null?null:delta(start,ready),firstInputFromJsMs:input===null?null:delta(start,input),firstInputAfterReadyMs:input===null?null:delta(ready,input),modules:rows.map(function(r){return {module:r.module,startFromJsMs:r.load===null?null:delta(start,r.load),loadAndParseMs:r.combined||r.load===null||r.enter===null?null:delta(r.load,r.enter),executeMs:r.combined||r.enter===null||r.end===null?null:delta(r.enter,r.end),combinedMs:r.load===null||r.end===null?null:delta(r.load,r.end)};})};}};
 }
 function describe(s){function n(v){return typeof v==='number'&&isFinite(v)&&v>=0?String(v):'unbekannt';}
  var lines=['STARTUP / Clock: '+s.clock,'Navigation bis erstem JS-Marker (falls unterstützt): '+n(s.preMarkerMs)+' ms','TV-Launch vor Navigation: unbekannt','JS-Marker bis Listenbereitschaft: '+n(s.readyFromJsMs)+' ms','Erste verarbeitete Remote-Eingabe ab JS / ab bereit: '+n(s.firstInputFromJsMs)+' / '+n(s.firstInputAfterReadyMs)+' ms'];
  s.modules.forEach(function(r){lines.push(r.module+': Start '+n(r.startFromJsMs)+' / Laden+Parse '+n(r.loadAndParseMs)+' / Ausführen '+n(r.executeMs)+' / gesamt '+n(r.combinedMs)+' ms');});
  lines.push('Plattform/Seed: nur Gesamtzeit messbar. Eigener erster Script-Load vor Marker unbekannt.');lines.push('Listenbereitschaft ist ein JS-/Layoutindikator, kein Paint-/TV-Launch-Beweis.');return lines.join('\n');
 }
 return {create:create,describe:describe};
}));
