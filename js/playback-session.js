try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("playback-session"); } catch (streamxTraceIgnored) {}
/* ES5 session intent, independent of library navigation and catalog publication. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXSession=factory();}(this,function(){
 'use strict';
 function create(o){
  var native=o.player,history=o.history,entry=null,menu=false,background=false,resumeOnReturn=false,wantsPlay=false,disposed=false,token=0,timer=null,last=null,lastSave=0;
  var now=o.now||Date.now,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout;
  function tell(){if(o.onChange)o.onChange();}
  function valid(){var s=native.snapshot();return !!entry&&['IDLE','ERROR','ENDED','SUSPENDED','RETIRING','BLOCKED'].indexOf(s.state)<0;}
  function save(force){if(!entry||entry.type==='live')return;var s=native.snapshot();if(!s.busy&&s.positionMs!==null&&s.durationMs>0)last=s;if(last&&(force||now()-lastSave>=30000)){history.save(entry,last.positionMs,last.durationMs);lastSave=now();}}
  function cancelTick(){if(timer!==null)cancel(timer);timer=null;}
  function tick(){cancelTick();if(disposed||background||!entry)return;save(false);tell();timer=later(tick,1000);}
  function select(e,cb,initialPause,resumeAt){
   if(disposed||background)return false;
   if(!e||typeof e.url!=='string'||e.url.length>8192||!/^https?:\/\/[^\s\x00-\x1f]+$/i.test(e.url))return native.select(e,cb);
   if(entry&&entry.stableId&&entry.stableId===e.stableId&&entry.url===e.url&&valid()){show();if(cb)cb(null);return true;}
   save(true);token++;var revision=token;entry=e;last=null;lastSave=now();menu=false;resumeOnReturn=false;wantsPlay=initialPause!==true;cancelTick();
   var result=native.select(e,function(error){if(revision!==token||disposed)return;if(!error&&resumeAt>0){var s=native.snapshot();native.seekBy(resumeAt-(s.positionMs||0));if(valid()&&!menu&&wantsPlay)native.play();}if(cb)cb(error);tell();},initialPause===true||resumeAt>0);
   tick();return result;
  }
  function hide(){if(menu)return;save(true);menu=true;if(entry&&entry.type!=='live'&&!background){resumeOnReturn=wantsPlay;native.pause();}tell();}
  function show(){if(!valid()||background)return false;menu=false;if(resumeOnReturn){resumeOnReturn=false;native.play();}tell();return true;}
  function pause(){wantsPlay=false;resumeOnReturn=false;save(true);return native.pause();}
  function play(){if(background||menu&&entry&&entry.type!=='live')return false;wantsPlay=true;resumeOnReturn=false;return native.play();}
  function stop(){save(true);token++;entry=null;last=null;resumeOnReturn=false;cancelTick();var result=native.stop();tell();return result;}
  return {select:select,play:play,pause:pause,stop:stop,seekBy:function(ms){return !background&&native.seekBy(ms);},snapshot:native.snapshot,getInfo:native.getInfo,
   tracks:native.tracks,capabilities:function(){return native.capabilities?native.capabilities():{tracks:true,subtitlesOff:true,display:true};},selectTrack:native.selectTrack,subtitlesOff:native.subtitlesOff,display:native.display,
   hide:hide,show:show,valid:valid,entry:function(){return entry;},offer:function(e){return history.get(e);},forget:function(e){return history.remove(e);},clearHistory:function(){return history.clear();},
   observe:function(s){if(s.state==='ENDED'){if(entry)history.remove(entry);entry=null;last=null;cancelTick();}else if(s.state==='ERROR'||s.state==='IDLE'){save(true);entry=null;last=null;cancelTick();}tell();},
   suspend:function(){if(background)return;save(true);background=true;resumeOnReturn=false;cancelTick();native.suspend();tell();},
   foreground:function(){background=false;tell();},resume:function(){return false;},
   destroy:function(){if(disposed)return;save(true);disposed=true;token++;cancelTick();entry=null;native.destroy();},
   status:function(){return {valid:valid(),menu:menu,background:background,autoResume:resumeOnReturn};}};
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("playback-session"); } catch (streamxTraceIgnored) {}
