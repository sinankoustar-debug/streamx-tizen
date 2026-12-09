/* ES5 playback/overlay state. Source changes occur only through o.play. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXPlayback=factory();}(this,function(){
 'use strict';
 function create(o){
  var playing=null,fullscreen=false,overlay=null,selectedGroup=null,revision=0,reading=false,pending=null,zapping=false,zapPending=null,zapRevision=0,infoTimer=null,infoRevision=0,previous=null,destroyed=false;
  var rows=[],groups=[],after=null,before=null,next=null,done=true,previousDone=true,groupAfter=null,groupNext=null,groupDone=true,groupPreviousDone=true;
  var doc=o.doc,els=o.elements,video=o.video,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout;
  function mark(b,e){b.classList.toggle('selected',!!playing&&playing.entry.stableId===e.stableId);}
  var items=o.virtual.create({root:els.items,document:doc,maxRows:40,create:function(){var b=o.item();b.addEventListener('click',function(){activate(b.streamxRecord);});return b;},bind:o.bindItem,mark:mark,key:function(e){return e.stableId;},release:o.releaseLogo});
  var groupList=o.virtual.create({root:els.groups,document:doc,maxRows:24,create:function(){var b=doc.createElement('button');b.className='category';b.addEventListener('click',function(){choose(b.streamxRecord);});return b;},bind:function(b,g,i){o.bindGroup(b,g,i);b.classList.toggle('active',!!playing&&g.id===playing.groupId);},key:function(g){return g.id;}});
  function measure(phase,start,values,error){if(o.metrics)o.metrics.end(start,error?'error':'ok',values);}
  function foreground(){return !o.modalActive||!o.modalActive();}
  function begin(phase){return o.metrics&&o.metrics.begin(phase);}
  function stopInfo(){infoRevision+=1;if(infoTimer!==null)cancel(infoTimer);infoTimer=null;els.info.classList.add('hidden');}
  function changed(){revision+=1;zapRevision+=1;zapPending=null;pending=null;stopInfo();if(o.clearLogos)o.clearLogos();}
  function layout(){
   els.root.classList.toggle('hidden',!overlay||overlay==='info');els.sender.classList.toggle('hidden',overlay!=='senders');els.group.classList.toggle('hidden',overlay!=='groups');
   els.panel.classList.toggle('hidden',!fullscreen);els.app.classList.toggle('playing-fullscreen',fullscreen);els.label.textContent=overlay==='groups'?'Gruppen':'Sender';
   els.prev.disabled=overlay==='groups'?groupPreviousDone:previousDone;els.next.disabled=overlay==='groups'?groupDone:done;
  }
  function read(request){
   if(reading){pending=request;return;}reading=true;var token=revision,h=begin('overlay.build'),answered=false;
   o.read(request,function(e,p){if(answered)return;answered=true;reading=false;
    if(token!==revision||!overlay||!fullscreen){measure('overlay.build',h,{records:0});if(pending){var latest=pending;pending=null;read(latest);}return;}
    if(pending){var latest=pending;pending=null;measure('overlay.build',h,{records:0});read(latest);return;}
    if(e){els.status.textContent='Liste derzeit nicht verfügbar.';measure('overlay.build',h,{records:0},true);if(foreground())els.close.focus();return;}
    if(!p.items.length&&p.done&&request.direction==='prev'&&(request.kind==='groups'?groups.length:rows.length)){if(request.kind==='groups')groupPreviousDone=true;else previousDone=true;layout();if(foreground())els.close.focus();measure('overlay.build',h,{records:p.scanned||0});return;}
    if(request.kind==='groups'){groups=p.items;groupAfter=request.anchor;groupNext=request.direction==='prev'&&groups.length?groups[groups.length-1].firstSequence:p.nextAnchor;groupDone=request.direction==='prev'?false:p.done;groupPreviousDone=request.direction==='prev'?p.done:request.anchor===null;groupList.setWindow(groups);if(foreground()){if(request.focus){if(!groupList.focusKey(request.focus))groupList.focus(0);}else groupList.focus(request.direction==='prev'?groups.length-1:0);}}
    else {rows=p.items;before=rows.length?rows[0].sequence:null;after=request.direction==='prev'&&rows.length?rows[0].sequence-1:request.anchor;next=request.direction==='prev'&&rows.length?rows[rows.length-1].sequence:p.nextAnchor;done=request.direction==='prev'?false:p.done;previousDone=request.direction==='prev'?p.done:request.anchor===null;
     items.setWindow(rows);if(foreground()&&!items.focusKey(request.focus))items.focus(request.direction==='prev'?rows.length-1:0);}
    els.status.textContent=p.items.length?'Pfeile: Fokus / OK: bestätigen':'Keine Einträge in diesem Abschnitt.';layout();if(!p.items.length&&foreground())els.close.focus();measure('overlay.build',h,{records:p.scanned||p.items.length,rows:items.stats().nodes,groups:groupList.stats().nodes});
   });
  }
  function senders(group,anchor,focus,direction){overlay='senders';selectedGroup=group;changed();layout();if(foreground())els.close.focus();read({kind:'entries',groupId:group,anchor:anchor,direction:direction||'next',focus:focus});}
  function openSenders(){if(!playing||playing.type!=='live')return;previous=null;changed();var token=revision;selectedGroup=selectedGroup||playing.groupId;overlay='senders';layout();if(foreground())els.close.focus();
   if(selectedGroup!==playing.groupId){senders(selectedGroup,null,null);return;}
   o.lookup(playing.entry,function(e,entry){if(token!==revision||!fullscreen)return;if(e||!entry||entry.groupId!==playing.groupId){senders(selectedGroup,null,null);return;}senders(selectedGroup,entry.sequence-1,entry.stableId);});
  }
  function openGroups(){if(!playing||playing.type!=='live')return;previous=overlay==='senders'?{groupId:selectedGroup,anchor:after,focus:doc.activeElement&&doc.activeElement.streamxKey}:null;overlay='groups';changed();layout();if(foreground())els.close.focus();var token=revision;
   o.group(playing.groupId,function(e,g){if(overlay!=='groups'||token!==revision)return;read({kind:'groups',anchor:!e&&g?g.firstSequence-1:null,direction:'next',focus:playing.groupId});});
  }
  function choose(g){if(!g||overlay!=='groups')return;selectedGroup=g.id;if(o.chooseGroup)o.chooseGroup(g.id);previous=null;senders(g.id,null,null);}
  function closeOverlay(){changed();overlay=null;layout();video.focus();}
  function back(){if(overlay==='groups'&&previous){var saved=previous;previous=null;senders(saved.groupId,saved.anchor,saved.focus);return;}if(overlay){closeOverlay();return;}
   fullscreen=false;changed();layout();o.leave(playing,selectedGroup);}
  function activate(entry){if(!entry||overlay!=='senders')return;setPlaying(entry,o.describe(entry));}
  function setPlaying(entry,descriptor){
   if(destroyed)return;
   changed();playing={entry:entry,type:descriptor.type,groupId:descriptor.groupId,catalogId:descriptor.catalogId,session:descriptor.session};selectedGroup=descriptor.groupId;fullscreen=true;overlay=null;previous=null;layout();
   var h=begin('channel.change');o.play(entry);video.focus();measure('channel.change',h,{records:1});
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
  function info(){if(!playing)return;overlay='info';changed();layout();els.info.classList.remove('hidden');video.focus();var token=infoRevision;
   var parts=[playing.entry.name,playing.entry.group];els.details.textContent=parts.join(' | ')+' | Position unbekannt';
   if(video.videoWidth>0&&video.videoHeight>0)parts.push(video.videoWidth+' × '+video.videoHeight);
   if(playing.type!=='live'&&isFinite(video.duration)&&video.duration>0)parts.push(Math.floor(video.currentTime||0)+' / '+Math.floor(video.duration)+' s');
   o.position(playing,function(e,p){if(token!==infoRevision||overlay!=='info')return;els.details.textContent=parts.join(' | ')+' | '+(!e&&p?p.position+' / '+p.total:'Position unbekannt');});
   infoTimer=later(function(){infoTimer=null;if(token!==infoRevision)return;closeOverlay();},4000);
  }
  function seek(delta){try{var ranges=video.seekable,t=video.currentTime;if(!ranges||!ranges.length||!isFinite(t)){o.message('Dieser Stream ist nicht seekbar.');return;}for(var i=0;i<ranges.length;i+=1)if(t>=ranges.start(i)&&t<=ranges.end(i)){video.currentTime=Math.max(ranges.start(i),Math.min(ranges.end(i),t+delta));return;}o.message('Dieser Stream ist nicht seekbar.');}catch(ignore){o.message('Zeitnavigation derzeit nicht verfügbar.');}}
  function toggle(){if(video.paused){var p=video.play();if(p&&p.catch)p.catch(function(){o.message('Wiedergabe nicht möglich.');});}else video.pause();}
  function page(direction,kind){if(reading||pending)return;var group=overlay==='groups';if(direction==='next'&&(group?groupDone:done)||direction==='prev'&&(group?groupPreviousDone:previousDone))return;
   if(group){changed();read({kind:'groups',anchor:direction==='prev'&&groups.length?groups[0].firstSequence:groupNext,direction:direction});}
   else senders(selectedGroup,direction==='prev'?before:next,null,direction);
  }
  function navigate(key){if(key==='Back'){back();return;}if(overlay==='info'){closeOverlay();return;}
   if(overlay==='groups'||overlay==='senders'){
    var list=overlay==='groups'?groupList:items,current=doc.activeElement;
    if(current===els.close||current===els.settings){if(key==='ArrowDown')list.focus(list.stats().index);else if(key==='ArrowRight'&&els.settings)els.settings.focus();else if(key==='ArrowLeft')els.close.focus();return;}
    if(current===els.prev||current===els.next){if(key==='ArrowUp')list.focus(list.stats().records-1);else if(key==='ArrowLeft'&&!els.prev.disabled)els.prev.focus();else if(key==='ArrowRight'&&!els.next.disabled)els.next.focus();else if(key==='ArrowDown')els.close.focus();return;}
    if(key==='ArrowUp'||key==='ArrowDown'){var delta=key==='ArrowUp'?-1:1;if(!reading&&!list.move(delta)){if(delta<0&&(overlay==='groups'?groupPreviousDone:previousDone)||delta>0&&(overlay==='groups'?groupDone:done))els.close.focus();else page(delta>0?'next':'prev');}return;}
    if(key==='ArrowLeft'&&overlay==='senders'){openGroups();return;}if(key==='ArrowRight'&&overlay==='groups'){if(previous){var saved=previous;previous=null;senders(saved.groupId,saved.anchor,saved.focus);}return;}return;
   }
   if(playing.type==='live'){if(key==='ArrowUp'||key==='ArrowDown')zap(key==='ArrowUp'?'prev':'next');else if(key==='ArrowLeft')openGroups();else if(key==='ArrowRight')info();}
   else {if(key==='ArrowLeft'||key==='ArrowRight')seek(key==='ArrowLeft'?-15:15);else if(key==='ArrowUp'||key==='ArrowDown')info();}
  }
  function previousPage(){page('prev');}function nextPage(){page('next');}
  els.close.addEventListener('click',back);els.prev.addEventListener('click',previousPage);els.next.addEventListener('click',nextPage);
  if(els.settings)els.settings.addEventListener('click',o.settings);
  return {start:setPlaying,navigate:navigate,ok:function(){if(overlay==='info'){closeOverlay();return true;}if(overlay)return false;if(playing&&playing.type==='live')openSenders();else toggle();return true;},
   context:function(){return !fullscreen?null:overlay?overlay==='senders'?'sender-overlay':overlay==='groups'?'group-overlay':'info-overlay':playing&&playing.type==='live'?'live-fullscreen':'vod-fullscreen';},
   media:function(name){if(!playing)return false;if(name==='ChannelUp'||name==='ChannelDown'){if(playing.type!=='live'||overlay)return false;zap(name==='ChannelUp'?'next':'prev');return true;}if(name==='MediaPlayPause')toggle();else if(name==='MediaPause')video.pause();else if(name==='MediaPlay'){if(video.paused)toggle();}else if(name==='MediaStop'){video.pause();back();}else if(name==='MediaRewind'||name==='MediaFastForward'){if(playing.type!=='live')seek(name==='MediaRewind'?-15:15);}else return false;return true;},
   refresh:function(){if(overlay==='senders'){var focused=doc.activeElement&&doc.activeElement.streamxKey;senders(selectedGroup,after,focused);}else if(overlay==='groups')openGroups();},
   restoreFocus:function(key){if(overlay==='senders'){if(!items.focusKey(key))items.focus(0);}else if(overlay==='groups'){if(!groupList.focusKey(key))groupList.focus(0);}else video.focus();},
   reset:function(){fullscreen=false;overlay=null;playing=null;selectedGroup=null;previous=null;changed();rows=[];groups=[];items.setWindow([]);groupList.setWindow([]);layout();},exit:function(){overlay=null;back();},
   suspend:function(){if(overlay==='info')closeOverlay();else stopInfo();},stats:function(){return {reading:reading,pending:!!pending,zapping:zapping,items:items.stats(),groups:groupList.stats(),context:this.context()};},
   destroy:function(){if(destroyed)return;destroyed=true;fullscreen=false;overlay=null;playing=null;rows=[];groups=[];changed();els.close.removeEventListener('click',back);els.prev.removeEventListener('click',previousPage);els.next.removeEventListener('click',nextPage);if(els.settings)els.settings.removeEventListener('click',o.settings);items.destroy();groupList.destroy();},current:function(){return playing;}};
 }
 return {create:create};
}));
