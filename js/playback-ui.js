try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("playback-ui"); } catch (streamxTraceIgnored) {}
/* ES5 playback/overlay state. Source changes occur only through o.play. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXPlayback=factory();}(this,function(){
 'use strict';
 function create(o){
  var playing=null,fullscreen=false,overlay=null,selectedGroup=null,revision=0,reading=false,pending=null,zapping=false,zapPending=null,zapRevision=0,infoTimer=null,infoRevision=0,previous=null,destroyed=false;
  var rows=[],groups=[],after=null,before=null,next=null,done=true,previousDone=true,groupAfter=null,groupNext=null,groupDone=true,groupPreviousDone=true,pageError=false,activeRead=null;
  var entryContext=null,groupContext=null,positioning=false,positionPending=null,failedRead=null;
  var doc=o.doc,els=o.elements,video=o.video,player=o.player,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout;
  function mark(b,e){b.classList.toggle('selected',!!playing&&playing.entry.stableId===e.stableId);}
  var items=o.virtual.create({root:els.items,document:doc,maxRows:40,create:function(){var b=o.item();b.addEventListener('click',function(){activate(b.streamxRecord);});return b;},bind:o.bindItem,mark:mark,key:function(e){return e.stableId;},release:o.releaseLogo});
  var groupList=o.virtual.create({root:els.groups,document:doc,maxRows:24,create:function(){var b=doc.createElement('button');b.className='category';b.addEventListener('click',function(){choose(b.streamxRecord);});return b;},bind:function(b,g,i){o.bindGroup(b,g,i);b.classList.toggle('active',!!playing&&g.id===playing.groupId);},key:function(g){return g.id;}});
  function measure(phase,start,values,error){if(o.metrics)o.metrics.end(start,error?'error':'ok',values);}
  function foreground(){return !o.modalActive||!o.modalActive();}
  function focusClaim(allowRows){return {element:doc.activeElement,key:doc.activeElement&&doc.activeElement.streamxKey,allowRows:allowRows!==false};}
  function begin(phase){return o.metrics&&o.metrics.begin(phase);}
  function stopInfo(){infoRevision+=1;positionPending=null;if(o.cancelPosition)o.cancelPosition();if(infoTimer!==null)cancel(infoTimer);infoTimer=null;els.info.classList.add('hidden');}
  function changed(){revision+=1;zapRevision+=1;zapPending=null;pending=null;pageError=false;failedRead=null;stopInfo();if(o.clearLogos)o.clearLogos();}
  function clearEntries(){rows=[];entryContext=null;after=null;before=null;next=null;done=true;previousDone=true;items.setWindow([]);}
  function clearGroups(){groups=[];groupContext=null;groupAfter=null;groupNext=null;groupDone=true;groupPreviousDone=true;groupList.setWindow([]);}
  function updateState(){
   if(!els.playing)return;
   var s=player.snapshot(),entry=player.entry(),same=playing&&entry&&playing.entry.stableId===entry.stableId&&playing.entry.url===entry.url;
   var label=same?(s.state==='PLAYING'&&!s.pending?'Läuft: ':s.state==='PAUSED'?'Pausiert: ':s.state==='RETRY_WAIT'?'Verbindung wird erneut aufgebaut: ':s.state==='PREPARING'||s.state==='RETIRING'?'Wiedergabe wird vorbereitet: ':''):s.state==='ERROR'?'Wiedergabe fehlgeschlagen: ':'';
   var text=label&&playing&&playing.entry.name?label+playing.entry.name:'';
   if(els.playing.textContent!==text)els.playing.textContent=text;
  }
  function layout(){
   els.root.classList.toggle('hidden',!overlay||overlay==='info');els.sender.classList.toggle('hidden',overlay!=='senders');els.group.classList.toggle('hidden',overlay!=='groups');
   els.panel.classList.toggle('hidden',!fullscreen);els.app.classList.toggle('playing-fullscreen',fullscreen);els.label.textContent=overlay==='groups'?'Gruppen':'Sender';
   updateState();
   els.prev.disabled=(overlay==='groups'?groupPreviousDone:previousDone)&&pageError!=='prev';els.next.disabled=(overlay==='groups'?groupDone:done)&&pageError!=='next';
  }
  function read(request){
   if(reading){pending=request;return;}reading=true;activeRead=request;var token=revision,h=begin('overlay.build'),answered=false,saved=request.claim||focusClaim();
   o.read(request,function(e,p){if(answered)return;answered=true;reading=false;activeRead=null;
    if(token!==revision||!overlay||!fullscreen){measure('overlay.build',h,{records:0});if(pending){var latest=pending;pending=null;read(latest);}return;}
    if(pending){var latest=pending;pending=null;measure('overlay.build',h,{records:0});read(latest);return;}
    if(request.cancelled){measure('overlay.build',h,{records:p&&p.scanned||0});return;}
    var owns=foreground()&&saved.allowRows!==false&&saved.element===doc.activeElement&&saved.key===(doc.activeElement&&doc.activeElement.streamxKey),targetRoot=request.kind==='groups'?els.groups:els.items;
    if(request.paging&&!owns&&doc.activeElement&&doc.activeElement.parentNode===targetRoot){measure('overlay.build',h,{records:p&&p.scanned||0});return;}
    if(e){pageError=request.direction;failedRead=request;els.status.textContent=e&&e.code==='REPO_ACTIVE_MISSING'?'Kein lokaler Katalog. Senderliste erst nach erneuter Synchronisierung verfügbar.':'Laden fehlgeschlagen. Pager mit OK erneut versuchen.';layout();measure('overlay.build',h,{records:0},true);if(owns){var keep=request.kind==='groups'?groupList:items;if(!keep.focusKey(saved.key))els.close.focus();}return;}
    pageError=false;failedRead=null;
    var context=request.kind==='groups'?groupContext:entryContext,same=context&&context.catalogId===(p.catalogId||null)&&(request.kind==='groups'||context.groupId===request.groupId);
    if(request.paging&&same&&!p.items.length&&p.done&&(request.kind==='groups'?groups.length:rows.length)){if(request.kind==='groups'){if(request.direction==='prev')groupPreviousDone=true;else groupDone=true;}else if(request.direction==='prev')previousDone=true;else done=true;layout();if(owns){var retained=request.kind==='groups'?groupList:items;if(request.direction==='prev')els.close.focus();else if(!retained.focusKey(saved.key))retained.focus(retained.stats().index);}measure('overlay.build',h,{records:p.scanned||0});return;}
    if(request.resetEmpty&&!p.items.length&&p.done&&request.anchor!==null){request.anchor=null;request.resetEmpty=false;measure('overlay.build',h,{records:p.scanned||0});read(request);return;}
    if(request.kind==='groups'){groupContext={catalogId:p.catalogId||null};groups=p.items;groupAfter=request.anchor;groupNext=request.direction==='prev'&&groups.length?groups[groups.length-1].firstSequence:p.nextAnchor;groupDone=request.direction==='prev'?false:p.done;groupPreviousDone=request.direction==='prev'?p.done:request.anchor===null;groupList.setWindow(groups);if(owns){if(request.focus){if(!groupList.focusKey(request.focus))groupList.focus(0);}else groupList.focus(request.direction==='prev'?groups.length-1:0);}}
    else {rows=p.items;before=rows.length?rows[0].sequence:null;after=request.direction==='prev'&&rows.length?rows[0].sequence-1:request.anchor;next=request.direction==='prev'&&rows.length?rows[rows.length-1].sequence:p.nextAnchor;done=request.direction==='prev'?false:p.done;previousDone=request.direction==='prev'?p.done:request.anchor===null;
     entryContext={catalogId:p.catalogId||null,groupId:request.groupId};items.setWindow(rows);if(owns&&!items.focusKey(request.focus))items.focus(request.direction==='prev'?rows.length-1:0);}
    els.status.textContent=p.items.length?'Pfeile: Fokus / OK: bestätigen':'Keine Einträge in diesem Abschnitt.';layout();if(foreground()&&(!p.items.length&&owns||doc.activeElement&&doc.activeElement.disabled))els.close.focus();measure('overlay.build',h,{records:p.scanned||p.items.length,rows:items.stats().nodes,groups:groupList.stats().nodes});
   });
  }
  function senders(group,anchor,focus,direction,resetEmpty,claim){pageError=false;overlay='senders';selectedGroup=group;changed();clearEntries();layout();if(foreground()&&(!claim||!doc.activeElement||doc.activeElement.disabled)){els.close.focus();if(claim)claim=focusClaim();}read({kind:'entries',groupId:group,anchor:anchor,direction:direction||'next',focus:focus,resetEmpty:!!resetEmpty,claim:claim||focusClaim()});}
  function openSenders(){if(!playing||playing.type!=='live')return;previous=null;changed();var token=revision;selectedGroup=selectedGroup||playing.groupId;overlay='senders';layout();if(foreground())els.close.focus();var claim=focusClaim();
   if(selectedGroup!==playing.groupId){senders(selectedGroup,null,null);return;}
   o.lookup(playing.entry,function(e,entry){if(token!==revision||!fullscreen)return;if(e||!entry||entry.groupId!==playing.groupId){senders(selectedGroup,null,null,'next',false,claim);return;}senders(selectedGroup,entry.sequence-1,entry.stableId,'next',false,claim);});
  }
  function openGroups(claim){if(!playing||playing.type!=='live')return;var preferred=claim&&claim.key||(overlay==='senders'&&selectedGroup)||playing.groupId;previous=overlay==='senders'?{groupId:selectedGroup,anchor:after,focus:doc.activeElement&&doc.activeElement.streamxKey}:null;overlay='groups';changed();clearGroups();layout();if(foreground()&&(!claim||!doc.activeElement||doc.activeElement.disabled)){els.close.focus();if(claim)claim=focusClaim();}var token=revision;claim=claim||focusClaim();
   o.group(preferred,function(e,g){if(overlay!=='groups'||token!==revision)return;read({kind:'groups',anchor:!e&&g?g.firstSequence-1:null,direction:'next',focus:preferred,claim:claim});});
  }
  function choose(g){if(!g||overlay!=='groups')return;selectedGroup=g.id;if(o.chooseGroup)o.chooseGroup(g.id);previous=null;senders(g.id,null,null);}
  function closeOverlay(){changed();overlay=null;layout();video.focus();}
  function back(){if(overlay==='groups'&&previous){var saved=previous;previous=null;senders(saved.groupId,saved.anchor,saved.focus);return;}if(overlay){closeOverlay();return;}
   fullscreen=false;changed();if(player.hide)player.hide();layout();o.leave(playing,selectedGroup);}
  function activate(entry){if(!entry||overlay!=='senders'||rows.indexOf(entry)<0)return;setPlaying(entry,o.describe(entry));}
  function setPlaying(entry,descriptor,resumeAt){
   if(destroyed)return;
   changed();playing={entry:entry,type:descriptor.type,groupId:descriptor.groupId,catalogId:descriptor.catalogId,session:descriptor.session};selectedGroup=descriptor.groupId;fullscreen=true;overlay=null;previous=null;layout();
   var h=begin('channel.change');o.play(entry,resumeAt);if(foreground())video.focus();measure('channel.change',h,{records:1});
   els.details.textContent=entry.name+' | '+entry.group;els.info.classList.remove('hidden');var token=infoRevision;
   infoTimer=later(function(){infoTimer=null;if(token===infoRevision)els.info.classList.add('hidden');},2000);
  }
  function zap(direction){
   if(!playing||playing.type!=='live')return;if(selectedGroup!==playing.groupId){openSenders();return;}
   if(zapping){zapPending=direction;return;}zapping=true;var token=zapRevision,anchor=playing,h=begin('channel.query'),answered=false;
   o.adjacent(anchor,direction,function(e,p){if(answered)return;answered=true;zapping=false;measure('channel.query',h,{records:p&&p.item?1:0},!!e||token!==zapRevision);if(token!==zapRevision||!fullscreen||overlay||anchor!==playing){zapPending=null;return;}
    var demand=zapPending;zapPending=null;if(e){o.message('Senderanker derzeit nicht verfügbar. Sender bitte bewusst auswählen.');openSenders();return;}
    if(!p||!p.item){o.message(direction==='next'?'Gruppenende erreicht.':'Gruppenanfang erreicht.');return;}
    setPlaying(p.item,o.describe(p.item));if(demand)zap(demand);
   });
  }
  function readPosition(request){if(request.token!==infoRevision||overlay!=='info'||destroyed)return;if(positioning){positionPending=request;return;}positioning=true;var answered=false;
   function complete(e,p){if(answered)return;answered=true;positioning=false;request.callback(e,p);var nextRequest=positionPending;positionPending=null;if(nextRequest)readPosition(nextRequest);}
   try{o.position(request.playing,complete,function(){return request.token===infoRevision&&overlay==='info'&&!destroyed;});}catch(ignore){complete({code:'REPO_READ_FAILED'});}
  }
  function info(){if(!playing)return;overlay='info';changed();layout();els.info.classList.remove('hidden');video.focus();var token=infoRevision;
   var parts=[playing.entry.name,playing.entry.group];els.details.textContent=parts.join(' | ')+' | Position unbekannt';
   var media=player.getInfo();if(media.width>0&&media.height>0)parts.push(media.width+' × '+media.height);
   if(playing.type!=='live'&&media.durationMs>0)parts.push(Math.floor((media.positionMs||0)/1000)+' / '+Math.floor(media.durationMs/1000)+' s');
   readPosition({playing:playing,token:token,callback:function(e,p){if(token!==infoRevision||overlay!=='info')return;els.details.textContent=parts.join(' | ')+' | '+(!e&&p?p.position+' / '+p.total:'Position unbekannt');}});
   infoTimer=later(function(){infoTimer=null;if(token!==infoRevision)return;closeOverlay();},4000);
  }
  function seek(delta){if(!player.seekBy(delta*1000))o.message('Dieser Stream ist nicht seekbar.');}
  function toggle(){if(player.snapshot().paused)player.play();else player.pause();}
  function page(direction,manual){if(reading||pending)return;if(manual&&failedRead&&pageError===direction){var retry=failedRead;changed();retry.claim=focusClaim();retry.cancelled=false;read(retry);return;}if(pageError&&!manual)return;var group=overlay==='groups';if(direction==='next'&&(group?groupDone:done)||direction==='prev'&&(group?groupPreviousDone:previousDone))return;
   if(group){changed();read({kind:'groups',anchor:direction==='prev'&&groups.length?groups[0].firstSequence:groupNext,direction:direction,paging:true});}
   else {changed();read({kind:'entries',groupId:selectedGroup,anchor:direction==='prev'?before:next,direction:direction,paging:true});}
  }
  function warm(delta){var group=overlay==='groups',list=group?groupList:items,s=list.stats();if(!o.prefetch||reading||pageError||(delta>0?(group?groupDone:done):group?groupPreviousDone:previousDone)||(delta>0?s.index<s.records-8:s.index>7))return;
   o.prefetch({kind:group?'groups':'entries',groupId:group?undefined:selectedGroup,anchor:delta>0?(group?groupNext:next):group?groups[0].firstSequence:before,direction:delta>0?'next':'prev'});
  }
  function navigate(key){if(key==='Back'){back();return;}if(overlay==='info'){closeOverlay();return;}
   if(overlay==='groups'||overlay==='senders'){
    var list=overlay==='groups'?groupList:items,current=doc.activeElement;
    if(current===els.close||current===els.settings){if(key==='ArrowDown'){if(!list.focus(list.stats().index)&&failedRead)(pageError==='prev'?els.prev:els.next).focus();}else if(key==='ArrowRight'&&els.settings)els.settings.focus();else if(key==='ArrowLeft')els.close.focus();return;}
    if(current===els.prev||current===els.next){if(key==='ArrowUp')list.focus(list.stats().records-1);else if(key==='ArrowLeft'&&!els.prev.disabled)els.prev.focus();else if(key==='ArrowRight'&&!els.next.disabled)els.next.focus();else if(key==='ArrowDown')els.close.focus();return;}
    if(key==='ArrowUp'||key==='ArrowDown'){var delta=key==='ArrowUp'?-1:1;if(reading&&activeRead&&activeRead.paging&&(activeRead.cancelled||activeRead.direction!==(delta>0?'next':'prev'))){activeRead.cancelled=true;list.move(delta);return;}if(!reading){if(list.move(delta))warm(delta);else if(delta<0&&(overlay==='groups'?groupPreviousDone:previousDone)||delta>0&&(overlay==='groups'?groupDone:done))els.close.focus();else page(delta>0?'next':'prev');}return;}
    if(key==='ArrowRight'&&(pageError||list.stats().index===list.stats().records-1)){if(pageError==='prev'&&!els.prev.disabled)els.prev.focus();else if(!els.next.disabled)els.next.focus();else if(!els.prev.disabled)els.prev.focus();else els.close.focus();return;}
    if(key==='ArrowLeft'&&overlay==='senders'){openGroups();return;}if(key==='ArrowRight'&&overlay==='groups'){if(previous){var saved=previous;previous=null;senders(saved.groupId,saved.anchor,saved.focus);}return;}return;
   }
   if(playing.type==='live'){if(key==='ArrowUp'||key==='ArrowDown')zap(key==='ArrowUp'?'prev':'next');else if(key==='ArrowLeft')openGroups();else if(key==='ArrowRight')info();}
   else {if(key==='ArrowLeft'||key==='ArrowRight')seek(key==='ArrowLeft'?-15:15);else if(key==='ArrowUp'||key==='ArrowDown')info();}
  }
  function previousPage(){page('prev',true);}function nextPage(){page('next',true);}
  els.close.addEventListener('click',back);els.prev.addEventListener('click',previousPage);els.next.addEventListener('click',nextPage);
  if(els.settings)els.settings.addEventListener('click',o.settings);
  return {start:setPlaying,navigate:navigate,ok:function(){if(overlay==='info'){closeOverlay();return true;}if(overlay)return false;if(playing&&playing.type==='live')openSenders();else toggle();return true;},
   context:function(){return !fullscreen?null:overlay?overlay==='senders'?'sender-overlay':overlay==='groups'?'group-overlay':'info-overlay':playing&&playing.type==='live'?'live-fullscreen':'vod-fullscreen';},
   media:function(name){if(!playing)return false;if(name==='ChannelUp'||name==='ChannelDown'){if(playing.type!=='live'||overlay||!fullscreen)return false;zap(name==='ChannelUp'?'next':'prev');return true;}if(name==='MediaPlayPause')toggle();else if(name==='MediaPause')player.pause();else if(name==='MediaPlay'){if(player.snapshot().paused)toggle();}else if(name==='MediaStop'){player.stop();overlay=null;back();playing=null;}else if(name==='MediaRewind'||name==='MediaFastForward'){if(playing.type!=='live')seek(name==='MediaRewind'?-15:15);}else return false;return true;},
   updateState:updateState,
   refresh:function(){var mode=overlay,anchor=after,focused=doc.activeElement&&doc.activeElement.streamxKey,claim=focusClaim(false);clearEntries();clearGroups();previous=null;if(mode==='senders')senders(selectedGroup,anchor,focused,'next',true,claim);else if(mode==='groups')openGroups(claim);else if(mode==='info'){changed();overlay=null;layout();if(foreground())video.focus();}},
   restoreFocus:function(key){if(overlay==='senders'){if(!items.focusKey(key)&&!items.focus(0))els.close.focus();}else if(overlay==='groups'){if(!groupList.focusKey(key)&&!groupList.focus(0))els.close.focus();}else video.focus();},
   returnTo:function(){if(!playing||!player.valid||!player.valid()||!player.show())return false;changed();fullscreen=true;overlay=null;previous=null;layout();if(foreground())video.focus();return true;},
   reset:function(){fullscreen=false;overlay=null;playing=null;selectedGroup=null;previous=null;changed();rows=[];groups=[];items.setWindow([]);groupList.setWindow([]);layout();},exit:function(){overlay=null;back();},
   suspend:function(){if(overlay==='info')closeOverlay();else stopInfo();},stats:function(){return {reading:reading,pending:!!pending,zapping:zapping,items:items.stats(),groups:groupList.stats(),context:this.context()};},
   destroy:function(){if(destroyed)return;destroyed=true;fullscreen=false;overlay=null;playing=null;rows=[];groups=[];changed();els.close.removeEventListener('click',back);els.prev.removeEventListener('click',previousPage);els.next.removeEventListener('click',nextPage);if(els.settings)els.settings.removeEventListener('click',o.settings);items.destroy();groupList.destroy();},current:function(){return playing;}};
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("playback-ui"); } catch (streamxTraceIgnored) {}
