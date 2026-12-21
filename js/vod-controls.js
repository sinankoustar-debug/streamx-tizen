try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("vod-controls"); } catch (streamxTraceIgnored) {}
/* ES5 fixed-node transport overlay and explicit resume dialog. No media URLs. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXVod=factory();}(this,function(){
 'use strict';
 function create(o){var doc=o.doc,p=o.player,el=o.elements,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout,now=o.now||Date.now;
  var visible=false,prompt=null,timer=null,seekTimer=null,seekDelta=0,stamp=0,revision=0,disposed=false,trackKind=null,trackRows=[],trackAt=0,format=0;
  var buttons=[el.play,el.rewind,el.forward,el.progress,el.audio,el.text,el.off,el.format,el.menu,el.stop,el.settings],row=[el.rewind,el.play,el.forward,el.audio,el.text,el.off,el.format,el.menu,el.stop,el.settings],capsKey=null,caps={tracks:true,subtitlesOff:true,display:true},formats=['PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO','PLAYER_DISPLAY_MODE_LETTER_BOX','PLAYER_DISPLAY_MODE_FULL_SCREEN'],labels=['Original','Anpassen','Ausfüllen'];
  function seconds(ms){if(typeof ms!=='number'||!isFinite(ms)||ms<0)return 'unbekannt';var s=Math.floor(ms/1000);return Math.floor(s/3600)+':'+('0'+Math.floor(s/60)%60).slice(-2)+':'+('0'+s%60).slice(-2);}
  function setText(node,value){if(node.textContent!==value)node.textContent=value;}
  // Phase 3D: unsupported or unknown actions are hidden AND disabled so Remote focus skips them.
  function shown(node,on){if(node.classList.contains('hidden')===!on)return;node.classList.toggle('hidden',!on);if(!on)node.disabled=true;}
  function capabilities(s){var key=s.run+':'+s.state;if(key===capsKey)return caps;capsKey=key;var c=typeof p.capabilities==='function'?p.capabilities():null;caps={tracks:!c||c.tracks!==false,subtitlesOff:!c||c.subtitlesOff!==false,display:!c||c.display!==false};return caps;}
  function foreground(){return !o.modalActive||!o.modalActive();}
  function usable(node){return !node.disabled&&!node.classList.contains('hidden');}
  // Fallback target: Play, else menu/stop/settings, else any visible enabled control.
  function target(){var order=[el.play,el.menu,el.stop,el.settings].concat(row);for(var i=0;i<order.length;i++)if(usable(order[i]))return order[i];return null;}
  function focus(){var t;if(visible&&foreground()&&(t=target()))t.focus();}
  // Real DOM can blur a node as soon as it is hidden or disabled, so ownership is
  // captured before update() changes state; body/null after our own focus also counts.
  var owned=null;function owner(){var a=doc.activeElement;if(a&&el.root.contains(a))return a;return owned&&(!a||a===doc.body)?owned:null;}
  function hide(){if(timer!==null)cancel(timer);timer=null;owned=null;if(!visible)return;visible=false;el.root.classList.add('hidden');buttons.forEach(function(b){b.tabIndex=-1;});if(doc.activeElement&&el.root.contains(doc.activeElement)&&foreground())o.surface.focus();}
  function schedule(){if(timer!==null)cancel(timer);timer=null;if(!visible)return;var s=p.snapshot();if(s.paused||s.busy||seekTimer!==null||trackKind||!foreground())return;
   var token=revision;timer=later(function(){timer=null;if(token!==revision)return;var current=p.snapshot();if(!current.paused&&!current.busy&&!trackKind&&foreground())hide();},5000);
  }
  function update(){if(disposed)return;var s=p.snapshot();if(!p.valid()){hide();return;}if(!visible)return;
   var mine=owner(),entry=p.entry(),vod=entry&&entry.type!=='live',known=vod&&s.durationMs>2000&&isFinite(s.durationMs),canSeek=known&&s.positionMs!==null&&s.seekable!==false;
   setText(el.title,entry?entry.name:'Wiedergabe');setText(el.play,s.paused?'Fortsetzen':'Pause');
   var fraction=known?Math.max(0,Math.min(100,(s.positionMs||0)/s.durationMs*100)):0;el.fill.style.width=fraction+'%';
   var hasPosition=typeof s.positionMs==='number'&&isFinite(s.positionMs)&&s.positionMs>=0;
   setText(el.time,!vod?'Live TV':known&&hasPosition?seconds(s.positionMs)+' / '+seconds(s.durationMs)+' | Rest: '+seconds(Math.max(0,s.durationMs-s.positionMs)):hasPosition?seconds(s.positionMs):'');
   el.progress.setAttribute('aria-valuenow',known?Math.floor(fraction):0);el.progress.setAttribute('aria-valuetext',el.time.textContent||'Position unbekannt');
   shown(el.progress,known);shown(el.rewind,vod);shown(el.forward,vod);
   el.rewind.disabled=el.forward.disabled=el.progress.disabled=!canSeek;el.play.disabled=s.state==='BLOCKED';
   var c=capabilities(s);shown(el.audio,c.tracks);shown(el.text,c.tracks);shown(el.off,c.subtitlesOff);shown(el.format,c.display);
   el.audio.disabled=el.text.disabled=!c.tracks;el.off.disabled=!c.subtitlesOff;el.format.disabled=!c.display;
   if(mine&&!usable(mine)&&foreground())focus();else if(mine&&doc.activeElement!==mine&&foreground())mine.focus();
   if(timer===null&&seekTimer===null)schedule();
  }
  function open(){if(!p.valid())return false;p.getInfo();visible=true;el.root.classList.remove('hidden');buttons.forEach(function(b){b.tabIndex=0;});update();focus();touch();return true;}
  function touch(){stamp=now();revision++;schedule();}
  function toggle(){if(p.snapshot().paused)p.play();else p.pause();update();touch();}
  function flushSeek(){seekTimer=null;var amount=seekDelta;seekDelta=0;if(!disposed&&p.valid()&&!p.seekBy(amount))o.message('Zeitnavigation nicht verfügbar.');update();touch();}
  function seek(ms){if(!p.valid())return;if(!visible)open();else p.getInfo();if(!p.snapshot().durationMs||p.snapshot().seekable===false){o.message('Zeitnavigation nicht verfügbar.');return;}
   seekDelta=Math.max(-86400000,Math.min(86400000,seekDelta+ms));if(seekTimer!==null)cancel(seekTimer);seekTimer=later(flushSeek,180);touch();}
  function cancelSeek(){if(seekTimer!==null)cancel(seekTimer);seekTimer=null;seekDelta=0;}
  function transportStop(){cancelSeek();hide();p.stop();o.stop();}
  function menu(){cancelSeek();hide();o.menu();}
  function listTracks(kind){trackKind=kind;var data=p.tracks();trackRows=kind==='AUDIO'?data.audio:data.text;trackAt=-1;
   setText(el.trackStatus,trackRows.length?trackRows.map(function(t){return (t.index+1)+': '+t.language;}).join(' | '):'Nicht verfügbar');
   // Each deliberate activation selects the next track, retaining a bounded list.
   if(trackRows.length){var b=kind==='AUDIO'?el.audio:el.text,previous=b.streamxTrackIndex,next=0;for(var i=0;i<trackRows.length;i++)if(trackRows[i].index===previous)next=(i+1)%trackRows.length;
    var t=trackRows[next];if(p.selectTrack(kind,t.index)){b.streamxTrackIndex=t.index;setText(el.trackStatus,(kind==='AUDIO'?'Audio: ':'Untertitel: ')+(t.index+1)+' '+t.language);}else setText(el.trackStatus,'Nicht verfügbar (Zustand oder Medienformat).');}
   trackKind=null;touch();
  }
  function tracked(e){owned=visible&&e.target!==el.root&&el.root.contains(e.target)?e.target:owned;}el.root.addEventListener('focus',tracked,true);
  var handlers=[];function listen(node,fn){var guarded=function(){if(!foreground()||el.root.contains(node)&&!visible||el.resume.contains(node)&&!prompt)return;fn();};node.addEventListener('click',guarded);handlers.push([node,guarded]);}
  listen(el.play,toggle);listen(el.progress,toggle);listen(el.rewind,function(){seek(-15000);});listen(el.forward,function(){seek(15000);});
  listen(el.audio,function(){listTracks('AUDIO');});listen(el.text,function(){listTracks('TEXT');});listen(el.off,function(){setText(el.trackStatus,p.subtitlesOff()?'Untertitel aus':'Untertitelsteuerung nicht verfügbar.');touch();});
  listen(el.format,function(){var next=(format+1)%3;if(p.display(formats[next])){format=next;setText(el.format,'Bild: '+labels[format]);}else o.message('Bildformat derzeit nicht verfügbar.');touch();});
  listen(el.menu,menu);listen(el.stop,transportStop);
  listen(el.settings,function(){cancelSeek();o.settings();});
  function closePrompt(){prompt=null;el.resume.classList.add('hidden');el.continueButton.tabIndex=el.restart.tabIndex=el.cancel.tabIndex=-1;}
  function accept(resume){if(!prompt)return;var pending=prompt;closePrompt();if(pending.focus&&pending.focus.offsetWidth)pending.focus.focus();if(!resume)p.forget(pending.entry);pending.start(resume?pending.position:0,true);}
  listen(el.continueButton,function(){accept(true);});listen(el.restart,function(){accept(false);});listen(el.cancel,function(){var old=prompt;closePrompt();if(old&&foreground()&&old.focus&&old.focus.offsetWidth)old.focus.focus();});
  return {open:open,hide:hide,update:update,visible:function(){return visible;},prompting:function(){return !!prompt;},
   request:function(entry,start){cancelSeek();var saved=p.offer(entry);if(!saved){start(0);return;}prompt={entry:entry,start:start,position:saved.position,focus:doc.activeElement};hide();el.resume.classList.remove('hidden');el.continueButton.tabIndex=el.restart.tabIndex=el.cancel.tabIndex=0;setText(el.resumeText,'Bei '+seconds(saved.position)+' fortsetzen?');el.continueButton.focus();},
   cancelPrompt:function(){var old=prompt;closePrompt();if(old&&foreground()&&old.focus&&old.focus.offsetWidth)old.focus.focus();},
   navigate:function(key){if(prompt){if(key==='Back'){this.cancelPrompt();return;}if(key!=='ArrowLeft'&&key!=='ArrowRight')return;var choices=[el.continueButton,el.restart,el.cancel].filter(usable),at=choices.indexOf(doc.activeElement),step=key==='ArrowLeft'?-1:1;if(choices.length)choices[Math.max(0,Math.min(choices.length-1,at+step))].focus();return;}
    if(!visible){if(key==='Back')o.menu();else if(key==='ArrowLeft'||key==='ArrowRight')seek(key==='ArrowLeft'?-15000:15000);else open();return;}
    touch();if(key==='Back'){hide();return;}if(doc.activeElement===el.progress&&(key==='ArrowLeft'||key==='ArrowRight')){seek(key==='ArrowLeft'?-15000:15000);el.progress.focus();return;}
    // Two rows: Up/Down moves between the timeline and the button row, Left/Right walks the visible row.
    var active=row.filter(usable),focused=doc.activeElement,index=active.indexOf(focused);
    if(key==='ArrowUp'){if(focused!==el.progress&&usable(el.progress))el.progress.focus();else if(index<0&&active.length)active[0].focus();return;}
    if(key==='ArrowDown'){if(focused===el.progress||index<0){var t=target();if(t)t.focus();}return;}
    if(!active.length)return;if(index<0){target().focus();return;}
    active[Math.max(0,Math.min(active.length-1,index+(key==='ArrowLeft'?-1:1)))].focus();
   },
   media:function(name){if(name==='MediaStop'){transportStop();return true;}if(name==='MediaRewind'||name==='MediaFastForward'){seek(name==='MediaRewind'?-15000:15000);return true;}if(name==='MediaPlayPause')toggle();else if(name==='MediaPause'){p.pause();}else if(name==='MediaPlay'){p.play();}else return false;open();return true;},
   context:function(){return prompt?'resume-dialog':visible?'vod-controls':null;},cancelSeek:cancelSeek,
   suspend:function(){cancelSeek();hide();closePrompt();},destroy:function(){disposed=true;this.suspend();el.root.removeEventListener('focus',tracked,true);handlers.forEach(function(h){h[0].removeEventListener('click',h[1]);});handlers=[];trackRows=[];},stats:function(){return {visible:visible,prompt:!!prompt,pendingSeek:seekTimer!==null,tracks:trackRows.length};}};
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("vod-controls"); } catch (streamxTraceIgnored) {}
