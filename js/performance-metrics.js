try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("performance-metrics"); } catch (streamxTraceIgnored) {}
/* ES5, bounded numeric-only instrumentation. No persistence or network. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else {root.StreamXMetrics=factory();root.StreamXMetrics.session=root.StreamXMetrics.create();root.StreamXMetrics.start=root.StreamXMetrics.session.begin('app.initialization');}
}(this,function(){
 'use strict';
 var phases=['app.initialization','avplay.controller','catalog.active','catalog.pointer','catalog.start.counts','catalog.consistency','app.configuration','app.preference','startup.audit','startup.background','db.open','db.schema','db.transaction','catalog.validation','catalog.entries','catalog.groups','catalog.bulk','catalog.cursor','groups.query','senders.query','dom.create','dom.update','layout.probe','render.ready','list.ready','group.change','logo.queue','logo.cache','logo.load','remote.response','overlay.build','channel.query','channel.change','playlist.request','series.index','series.first','series.dom','search.cache','search.live.first','search.live.complete','search.movies.first','search.movies.complete','search.series.first','search.series.complete'];
 var nativePhases=['db.native.readonly.complete','db.native.readonly.abort','db.native.readonly.error','db.native.readonly.late.complete','db.native.readonly.late.abort','db.native.readonly.late.error','db.native.readonly.timeout','db.native.readwrite.complete','db.native.readwrite.abort','db.native.readwrite.error','db.native.readwrite.late.complete','db.native.readwrite.late.abort','db.native.readwrite.late.error','db.native.readwrite.timeout'];
 var syncPhases=['sync.append','sync.candidate','sync.recheck'];
 phases=phases.concat(nativePhases,syncPhases);
 var counters=['elapsed','records','requests','nodes','rows','groups','width','height','queued','active','cache','hits','misses','timeouts','aborted','generations'];
 function create(options){
  options=options||{};var clock=options.now||Date.now,serial=0,events=[],totals={},live=[],startup=null;
  function begin(phase){if(phases.indexOf(phase)<0||live.length>=64)return null;var h={id:++serial,phase:phase,start:clock()};live.push(h);return h.id;}
  function record(h,elapsed,outcome,values){
   var e={id:h.id,phase:h.phase,ms:typeof elapsed==='number'&&elapsed>=0&&isFinite(elapsed)?elapsed:null,outcome:outcome==='cancelled'?'cancelled':outcome==='aborted'?'aborted':outcome==='error'?'error':outcome==='timer'?'timer':'ok',counts:{}};
   counters.forEach(function(k){var n=values&&values[k];if(typeof n==='number'&&isFinite(n)&&n>=0)e.counts[k]=n;});
   events.push(e);if(events.length>256)events.shift();
   var t=totals[h.phase]||(totals[h.phase]={runs:0,ms:0,invalid:0,cancelled:0,aborted:0,errors:0,counts:{},firstMs:e.ms,firstCounts:e.counts});t.runs+=1;t.lastMs=e.ms;t.lastCounts=e.counts;t.lastOutcome=e.outcome;t.lastId=e.id;if(e.outcome==='cancelled')t.cancelled+=1;if(e.outcome==='aborted')t.aborted+=1;if(e.outcome==='error')t.errors+=1;if(e.ms===null)t.invalid+=1;else t.ms+=e.ms;
   counters.forEach(function(k){if(e.counts[k]!==undefined)t.counts[k]=(t.counts[k]||0)+e.counts[k];});
  }
  function end(h,outcome,values){
   var at=-1;for(var i=0;i<live.length;i+=1)if(live[i].id===h){at=i;break;}if(at<0)return;h=live.splice(at,1)[0];
   record(h,clock()-h.start,outcome,values);
  }
  function observe(phase,elapsed,outcome){if(nativePhases.indexOf(phase)<0&&syncPhases.indexOf(phase)<0)return;record({id:++serial,phase:phase},elapsed,outcome==='error'?'error':/\.error$/.test(phase)?'error':/\.abort$/.test(phase)?'aborted':/\.timeout$/.test(phase)?'timer':'ok');}
  return {begin:begin,end:end,observe:observe,freezeStartup:function(){if(!startup)startup=JSON.parse(JSON.stringify(totals));},snapshot:function(){return JSON.parse(JSON.stringify({clock:options.clockName||'Date.now',runId:'session-1',events:events,totals:totals,startup:startup,pending:live.length}));},clear:function(){events=[];totals={};live=[];startup=null;}};
 }
 function describe(snapshot,logos,ui){
  var start=snapshot.startup||snapshot.totals||{},all=snapshot.totals||{},lines=['PERFORMANCE / ms / Clock: Date.now','TV-Launch vor JavaScript: unbekannt (extern messen)','Startwerte bleiben erhalten; letzte Aktionen separat.'];
  function number(n){return typeof n==='number'&&isFinite(n)&&n>=0?String(Math.round(n*10)/10):'unbekannt';}
  function phase(label,key,initial,sum){var t=(initial?start:all)[key],value=t?(sum?t.invalid?null:t.ms:initial?t.firstMs:t.lastMs):null;lines.push(label+': '+number(value)+(t&&key.indexOf('search.')===0?' / Lauf '+t.lastId+' '+t.lastOutcome+' / abgebrochen '+t.cancelled:'')+(t&&t.errors?' / Fehler: '+number(t.errors):''));}
  phase('JS-Start bis bereit','app.initialization',true);phase('IndexedDB offen','db.open',true);phase('Katalog-Konsistenzpruefung','catalog.consistency',true);phase('Vollstaendige Startpruefung','catalog.validation',true);
  phase('Eintraege vollstaendig geprueft','catalog.entries',true);phase('Gruppenintegritaet','catalog.groups',true);
  phase('AVPlay Controller (lazy, kein nativer Open)','avplay.controller',true);phase('Aktiver Generationszeiger','catalog.pointer',true);phase('Aktive Generation inkl. Pruefung','catalog.active',true);phase('Konfiguration aus lokalem Paar','app.configuration',true);phase('Live-Gruppenpraeferenz','app.preference',true);phase('Vollpruefung zuletzt (auch Hintergrund)','catalog.validation');phase('Hintergrund-Audit zuletzt','startup.audit');phase('Hintergrundpflege zuletzt','startup.background');
  phase('Gruppen erste Abfrage/Lookup','groups.query',true);phase('Sender erste Abfrage','senders.query',true);phase('Sender-DOM-Erstellung gesamt','dom.create',true,true);phase('DOM-Aktualisierung gesamt','dom.update',true,true);phase('Layoutprobe (kein Paint)','layout.probe',true,true);phase('Render-Timer (kein Paint)','render.ready',true);phase('Erste bedienbare Liste (JS)','list.ready',true);
  phase('Gruppenwechsel zuletzt','group.change');phase('Remote-Handler zuletzt','remote.response');phase('Overlay Query+DOM zuletzt','overlay.build');phase('Sender-Nachbarquery zuletzt','channel.query');phase('Sender Quell-Dispatch zuletzt','channel.change');
  var titles=all['series.dom'];if(titles)lines.push('Serien bis erste DOM-Liste (ms): '+number(titles.lastCounts.elapsed));
  phase('Start Indexzählungen inkl. Wartezeit','catalog.start.counts');phase('Serien erste Titelseite zuletzt','series.first');phase('Serienindex zuletzt','series.index');phase('Suche bis erster Treffer Live TV','search.live.first');phase('Suche abgeschlossen Live TV','search.live.complete');
  phase('Suche bis erster Treffer Filme','search.movies.first');phase('Suche abgeschlossen Filme','search.movies.complete');
  phase('Suche bis erster Treffer Serien','search.series.first');phase('Suche abgeschlossen Serien','search.series.complete');phase('Suchcache zuletzt','search.cache');
  var validation=start['catalog.validation'],query=start['senders.query'],requests=all['db.transaction'];
  lines.push('Start-Pruefrecords: '+number(validation&&validation.firstCounts.records)+' / erste Senderrecords: '+number(query&&query.firstCounts.records));
  lines.push('Start-Validierungsbatches Bulk / Cursor: '+number(start['catalog.bulk']?start['catalog.bulk'].runs:0)+' / '+number(start['catalog.cursor']?start['catalog.cursor'].runs:0));
  lines.push('Playlist-Downloadstarts (App): '+number(all['playlist.request']?all['playlist.request'].counts.requests:0));
  lines.push('IDB-Requests Sitzung: '+number(requests&&requests.counts.requests));logos=logos||{};ui=ui||{};
  lines.push('IDB-interne Queuezeit: unbekannt');
  phase('IDB Readwrite complete zuletzt (Erstellung bis Ereignis)','db.native.readwrite.complete');
  phase('IDB Readwrite abort zuletzt (Erstellung bis Ereignis)','db.native.readwrite.abort');
  phase('IDB Readwrite error zuletzt (nicht terminal)','db.native.readwrite.error');
  phase('IDB Readwrite Timeout zuletzt','db.native.readwrite.timeout');
  phase('IDB Readwrite spaetes complete zuletzt','db.native.readwrite.late.complete');
  phase('IDB Readwrite spaetes abort zuletzt','db.native.readwrite.late.abort');
  lines.push('Logos aktiv/Queue/Cache: '+number(logos.active)+' / '+number(logos.queued)+' / '+number(logos.cache));
  lines.push('Logos Treffer/Starts/Timeouts: '+number(logos.hits)+' / '+number(logos.misses)+' / '+number(logos.timeouts));
  lines.push('DOM Elemente aktuell: '+number(ui.nodes)+' / Listenbuttons: '+number(ui.rows)+' / Gruppenbuttons: '+number(ui.groups));
  lines.push('Sender-Zeilenknoten erstellt: '+number(all['dom.create']&&all['dom.create'].counts.nodes));
  lines.push('RAM / freier Speicher / Video-First-Frame: unbekannt');lines.push('Spans ueberlappen; Summen sind keine Gesamtstartzeit.');return lines.join('\n');
 }
 return {create:create,describe:describe};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("performance-metrics"); } catch (streamxTraceIgnored) {}
