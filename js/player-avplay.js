try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("player-avplay"); } catch (streamxTraceIgnored) {}
/* StreamX native-only Samsung AVPlay owner. ES5, no storage/DOM/network helpers.
   A JS timeout never releases an unresolved native prepare/seek operation. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXAVPlay=factory();}(this,function(){
 'use strict';
 var lease=null;
 function create(o){
  o=o||{};var now=o.now||Date.now,later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout;
  var active=null,latest=null,resumeSource=null,destroyed=false,suspended=false,state='IDLE',failure=null,sequence=0,events=[],retryTimer=null,retryToken=0,retryDemand=null,displayMode='PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO';
  var messages={UNAVAILABLE:'Samsung AVPlay ist nicht verfügbar. App auf dem unterstützten TV erneut öffnen.',SOURCE:'Diese Medienadresse wird nicht unterstützt.',
   PREPARE:'Wiedergabe konnte nicht vorbereitet werden. Verbindung und Medienformat prüfen.',PLAY:'Wiedergabe konnte nicht gestartet werden.',
   NETWORK:'Verbindung zur Quelle unterbrochen. Bitte später erneut auswählen.',FORMAT:'Dieses Medienformat wird vom TV nicht unterstützt.',
   TIMEOUT:'Die Quelle antwortet nicht rechtzeitig. Sender erneut auswählen.',BLOCKED:'Der TV-Player wartet noch auf einen nativen Abschluss. Bitte warten; bei dauerhaftem Stillstand App neu starten.',
   RELEASE:'Der TV-Player konnte nicht sicher freigegeben werden. App neu starten.',SEEK:'Zeitnavigation ist für dieses Medium nicht verfügbar.',PAUSE:'Wiedergabesteuerung derzeit nicht verfügbar.'};
  function notify(fn,value){if(typeof fn==='function')try{fn(value);}catch(ignore){}}
  function record(code,value){var row={code:code,run:active?active.id:sequence,ms:now()};if(typeof value==='number'&&isFinite(value))row.value=value;events.push(row);if(events.length>128)events.shift();}
  function change(next){state=next;record(next);notify(o.onState,{state:state,code:failure});}
  function report(code){failure=code;record(code);notify(o.onError,{code:code,message:messages[code]||messages.PREPARE});}
  function clearWatch(s){s.watchToken++;if(s.timer!==null)cancel(s.timer);s.timer=null;}
  function clearRetry(){retryToken++;if(retryTimer!==null)cancel(retryTimer);retryTimer=null;settle(retryDemand,'CANCELLED');retryDemand=null;}
  function settle(d,code){if(!d||!d.callback)return;var cb=d.callback;d.callback=null;notify(cb,code?{code:code}:null);}
  function valid(entry){return entry&&typeof entry.url==='string'&&entry.url.length<=8192&&/^https?:\/\/[^\s\x00-\x1f]+$/i.test(entry.url);}
  function classify(e){var code;try{code=typeof e==='string'?e:e&&e.name;}catch(ignore){code=null;}
   if(code==='PLAYER_ERROR_CONNECTION_FAILED'||code==='InvalidAccessError'||code==='NetworkError')return 'NETWORK';
   if(code==='NotSupportedError'||code==='PLAYER_ERROR_NOT_SUPPORTED_FILE'||code==='PLAYER_ERROR_NOT_SUPPORTED_FORMAT')return 'FORMAT';
   return 'PREPARE';
  }
  function current(s){return active===s&&!s.closed;}
  function ready(s){return current(s)&&!s.busy&&!s.retire;}
  function drain(){if(destroyed||suspended||active||!latest)return;var demand=latest;latest=null;open(demand);}
  function release(s){
   if(!current(s)||s.busy)return false;
   s.retire=true;clearWatch(s);
   try{if(!s.opened&&s.api.getState()!=='NONE')throw new Error('unowned');s.api.close();if(s.api.getState()!=='NONE')throw new Error('state');}
   catch(ignore){change('BLOCKED');report('RELEASE');return false;}
   s.closed=true;active=null;if(lease===s)lease=null;record('RELEASED');return true;
  }
  function retire(s){s.retire=true;s.ended=false;s.pendingSeek=null;settle(s.demand,'CANCELLED');if(s.busy){change('RETIRING');return false;}return release(s);}
  function scheduleRetry(demand){
   var token=++retryToken;retryDemand=demand;change('RETRY_WAIT');if(token!==retryToken||destroyed||suspended)return;
   retryTimer=later(function(){if(token!==retryToken||destroyed||suspended||active||latest)return;retryTimer=null;retryDemand=null;latest=demand;drain();},demand.attempt*1000);
  }
  function fail(s,code,reconnect){
   if(!current(s)||s.retire)return;
   s.retire=true;s.pendingSeek=null;s.retry=reconnect&&!s.paused&&s.demand.attempt<2&&!latest&&!destroyed&&!suspended;
   s.reason=code;
   if(s.busy){change('RETIRING');return;}
   completeRetirement(s);
  }
  function completeRetirement(s){
   var retry=s.retry,demand=s.demand,reason=s.reason;
   if(!release(s))return;
   if(latest){settle(demand,'CANCELLED');drain();return;}
   if(retry&&!destroyed&&!suspended){demand.attempt++;scheduleRetry(demand);return;}
   settle(demand,s.ended?'ENDED':reason||'CANCELLED');change(suspended?'SUSPENDED':s.ended?'ENDED':reason?'ERROR':'IDLE');if(reason)report(reason);
  }
  function arm(s,delay,operation){
   clearWatch(s);var token=s.watchToken;
   s.timer=later(function(){if(!current(s)||token!==s.watchToken)return;s.timer=null;record('TIMEOUT');
    if(s.busy){s.retire=true;s.ended=false;s.retry=false;s.reason='TIMEOUT';settle(s.demand,'TIMEOUT');change('BLOCKED');report('BLOCKED');}
    else fail(s,'TIMEOUT',operation==='progress');
   },delay);
  }
  function readInfo(s){
   if(!ready(s))return;
   function get(name){if(!ready(s))return null;try{return typeof s.api[name]==='function'?s.api[name]():null;}catch(ignore){return null;}}
   var duration=get('getDuration'),position=get('getCurrentTime'),tracks=get('getCurrentStreamInfo');
   if(typeof duration==='number'&&isFinite(duration)&&duration>0)s.duration=duration;
   if(typeof position==='number'&&isFinite(position)&&position>=0)s.position=position;
   if(typeof s.api.getStreamingProperty==='function')try{var live=s.api.getStreamingProperty('IS_LIVE');if(live===true||live==='TRUE'||live==='true')s.linear=true;}catch(ignore){}
   s.width=null;s.height=null;s.videoCodec='UNKNOWN';s.audioCodec='UNKNOWN';
   if(tracks&&typeof tracks.length==='number')for(var i=0;i<Math.min(tracks.length,16);i++){
    var t=tracks[i],meta={};if(t&&typeof t.extra_info==='string'&&t.extra_info.length<=8192)try{meta=JSON.parse(t.extra_info)||{};}catch(ignore){}
    function dim(value){if(typeof value!=='number'&&(typeof value!=='string'||!/^\d{1,5}$/.test(value)))return null;var n=Number(value);return n>0&&n<=16384&&Math.floor(n)===n?n:null;}
    var codec=typeof meta.fourCC==='string'?meta.fourCC.toUpperCase():'';
    if(['H264','AVC1','HEVC','H265','HVC1','HEV1','MPG2','VP9','AACL','AAC','AC3','EAC3','MP3','PCM'].indexOf(codec)<0)codec='UNKNOWN';
    if(t&&t.type==='VIDEO'){s.width=dim(meta.Width);s.height=dim(meta.Height);s.videoCodec=codec;}else if(t&&t.type==='AUDIO')s.audioCodec=codec;
   }
  }
  function transport(s){
   if(!ready(s))return;
   try{if(s.paused){s.api.pause();if(!ready(s))return;clearWatch(s);change('PAUSED');}else{s.api.play();if(!ready(s))return;change('PLAYING');if(ready(s))arm(s,o.stallTimeout||30000,'progress');}}
   catch(e){fail(s,classify(e)==='NETWORK'?'NETWORK':'PLAY',classify(e)==='NETWORK');}
  }
  function seekNative(s,target){
   if(!ready(s))return;s.seekTarget=target;s.pendingSeek=null;change('SEEKING');if(!ready(s))return;s.busy=true;arm(s,o.seekTimeout||8000,'seek');var completed=false;
   function done(error){if(!current(s)||completed)return;completed=true;s.busy=false;clearWatch(s);
    if(s.retire){completeRetirement(s);return;}if(error){fail(s,'SEEK',false);return;}
    s.position=target;record('SEEK_OK',target);
    if(s.pendingSeek!==null){seekNative(s,s.pendingSeek);return;}
    try{var nativeState=s.api.getState();if(s.paused&&nativeState!=='PAUSED')s.api.pause();else if(!s.paused&&nativeState!=='PLAYING')s.api.play();}
    catch(ignore){fail(s,'PAUSE',false);return;}
    if(!ready(s))return;change(s.paused?'PAUSED':'PLAYING');if(ready(s)&&!s.paused)arm(s,o.stallTimeout||30000,'progress');
   }
   try{s.api.seekTo(target,function(){done(null);},function(){done(true);});}catch(ignore){done(true);}
  }
  function open(demand){
   if(destroyed||suspended){settle(demand,'CANCELLED');return;}
   var api;try{api=typeof o.api==='function'?o.api():o.api;var required=['getState','open','close','setListener','setDisplayRect','prepareAsync','play','pause','seekTo'];for(var n=0;n<required.length;n++)if(!api||typeof api[required[n]]!=='function')throw new Error('missing');}
   catch(ignore){change('ERROR');report('UNAVAILABLE');settle(demand,'UNAVAILABLE');return;}
   if(lease){change('BLOCKED');report('BLOCKED');settle(demand,'BLOCKED');return;}
   var s={id:++sequence,api:api,demand:demand,opened:false,closed:false,busy:false,retire:false,ended:false,retry:false,reason:null,timer:null,watchToken:0,paused:demand.paused,
    pendingSeek:null,position:null,duration:null,width:null,height:null,videoCodec:'UNKNOWN',audioCodec:'UNKNOWN',buffering:false,started:now(),prepareMs:null,firstProgressMs:null};
   active=s;lease=s;failure=null;change('PREPARING');var completed=false;
   function done(error){if(!current(s)||completed)return;completed=true;s.busy=false;clearWatch(s);
    if(s.retire){completeRetirement(s);return;}
    if(error){var kind=classify(error);
     // A completed, transient live prepare can be retried once. Never overlap native calls.
     var transient=error==='UnknownError'||error.name==='UnknownError'||error==='PLAYER_ERROR_CONNECTION_TIMEOUT';
     fail(s,kind,kind==='NETWORK'||(transient&&demand.type==='live'&&demand.attempt===0));return;}
    s.prepareMs=now()-s.started;record('PREPARED',s.prepareMs);
    // READY -> play first: track info after async prepare is read in PLAYING.
    try{s.api.play();if(!ready(s))return;if(s.paused)s.api.pause();}catch(e){fail(s,'PLAY',false);return;}
    if(!ready(s))return;change(s.paused?'PAUSED':'PLAYING');readInfo(s);if(ready(s)&&typeof s.api.setDisplayMethod==='function')try{s.api.setDisplayMethod(displayMode);}catch(ignore){}if(ready(s)&&!s.paused)arm(s,o.stallTimeout||30000,'progress');if(ready(s))settle(demand,null);
   }
   try{
    if(!current(s)||s.retire)return;
    if(api.getState()!=='NONE')throw new Error('occupied');
    api.open(demand.url);s.opened=true;api.setDisplayRect(0,0,1920,1080);
    api.setListener({
     oncurrentplaytime:function(ms){if(!ready(s)||typeof ms!=='number'||!isFinite(ms)||ms<0)return;if(ms!==s.position&&!s.paused)arm(s,o.stallTimeout||30000,'progress');s.position=ms;if(ms>0&&s.firstProgressMs===null){s.firstProgressMs=now()-s.started;record('FIRST_PROGRESS',s.firstProgressMs);}},
     onbufferingstart:function(){if(ready(s)){s.buffering=true;record('BUFFER_START');}},onbufferingcomplete:function(){if(ready(s)){s.buffering=false;record('BUFFER_END');}},
     onerror:function(e){if(!current(s)||s.retire)return;var code=classify(e);fail(s,code,code==='NETWORK');},
     onstreamcompleted:function(){if(!current(s)||s.retire)return;if(s.busy){s.reason=null;s.retire=true;s.ended=true;s.retry=false;return;}if(release(s)){settle(demand,'ENDED');change('ENDED');}}
    });
    if(!ready(s))return;s.busy=true;arm(s,o.prepareTimeout||20000,'prepare');api.prepareAsync(function(){done(null);},function(e){done(e||'UnknownError');});
   }catch(e){done(e);}
  }
  function select(entry,callback,initialPause){
   if(destroyed){notify(callback,{code:'DESTROYED'});return false;}
   if(!valid(entry)){report('SOURCE');notify(callback,{code:'SOURCE'});return false;}
   suspended=false;resumeSource=null;clearRetry();if(latest)settle(latest,'CANCELLED');
   latest={url:entry.url,type:entry.type==='live'?'live':'vod',paused:initialPause===true,attempt:0,callback:callback||null};
   if(active){if(active.retire&&state==='BLOCKED'){return true;}if(!retire(active))return true;}
   drain();return true;
  }
  function stop(preserveResume){if(preserveResume!==true)resumeSource=null;clearRetry();if(latest)settle(latest,'CANCELLED');latest=null;if(active){active.retry=false;active.reason=null;if(!retire(active))return false;}change(suspended?'SUSPENDED':'IDLE');return true;}
  function pause(){if(latest)latest.paused=true;if(retryDemand)retryDemand.paused=true;var s=active;if(s)s.demand.paused=true;if(!s||s.retire)return !!(latest||retryDemand||s&&s.retry);s.paused=true;if(s.busy)return true;transport(s);return true;}
  function play(){if(latest)latest.paused=false;if(retryDemand)retryDemand.paused=false;var s=active;if(s)s.demand.paused=false;if(!s||s.retire)return !!(latest||retryDemand||s&&s.retry);s.paused=false;if(s.busy)return true;transport(s);return true;}
  function seekBy(ms){var s=active;if(!s||s.retire||s.demand.type==='live'||typeof ms!=='number'||!isFinite(ms))return false;
   if(!s.busy)readInfo(s);if(s.linear||s.duration===null||s.duration<=2000||s.position===null){notify(o.onMessage,messages.SEEK);return false;}
   var target=Math.max(1000,Math.min(s.duration-1000,(s.pendingSeek!==null?s.pendingSeek:s.busy?s.seekTarget:s.position)+ms));
   if(s.busy){if(state!=='SEEKING')return false;s.pendingSeek=target;return true;}seekNative(s,target);return true;
  }
  function snapshot(){var s=active;return {engine:'AVPLAY',state:state,code:failure,run:s?s.id:sequence,busy:!!(s&&s.busy),pending:!!latest,attempt:s?s.demand.attempt:0,
   paused:!s||s.paused,seekable:!!(s&&!s.linear&&s.demand.type!=='live'&&s.duration>2000&&s.position!==null),positionMs:s?s.position:null,durationMs:s?s.duration:null,width:s?s.width:null,height:s?s.height:null,videoCodec:s?s.videoCodec:'UNKNOWN',audioCodec:s?s.audioCodec:'UNKNOWN',buffering:!!(s&&s.buffering),prepareMs:s?s.prepareMs:null,firstProgressMs:s?s.firstProgressMs:null,events:events.slice()};}
  function tracks(){var s=active,result={audio:[],text:[],available:false};if(!s||!ready(s)||typeof s.api.getTotalTrackInfo!=='function')return result;
   try{var all=s.api.getTotalTrackInfo();if(!all||typeof all.length!=='number')return result;result.available=true;
    for(var i=0;i<Math.min(all.length,64);i++){var t=all[i],meta={};if(!t||(t.type!=='AUDIO'&&t.type!=='TEXT')||typeof t.index!=='number'||t.index<0||Math.floor(t.index)!==t.index)continue;
     if(typeof t.extra_info==='string'&&t.extra_info.length<=8192)try{meta=JSON.parse(t.extra_info)||{};}catch(ignore){}
     var language=typeof meta.language==='string'?meta.language:meta.track_lang;
     if(typeof language!=='string'||!/^([a-z]{2,3})(-[a-z]{2,4})?$/i.test(language))language='unbekannt';
     (t.type==='AUDIO'?result.audio:result.text).push({index:t.index,language:language});
    }
   }catch(ignore){}return result;
  }
  function selectTrack(type,index){var s=active;if(!s||!ready(s)||typeof s.api.setSelectTrack!=='function'||(type!=='AUDIO'&&type!=='TEXT')||type==='AUDIO'&&s.paused)return false;
   var list=tracks(),rows=type==='AUDIO'?list.audio:list.text,found=false;for(var i=0;i<rows.length;i++)if(rows[i].index===index)found=true;if(!found)return false;
   try{s.api.setSelectTrack(type,index);if(type==='TEXT'&&typeof s.api.setSilentSubtitle==='function')s.api.setSilentSubtitle(false);return true;}catch(ignore){return false;}
  }
  function subtitlesOff(){var s=active;if(!s||!ready(s)||typeof s.api.setSilentSubtitle!=='function')return false;try{s.api.setSilentSubtitle(true);return true;}catch(ignore){return false;}}
  function display(mode){var s=active;if(!s||!ready(s)||typeof s.api.setDisplayMethod!=='function'||['PLAYER_DISPLAY_MODE_LETTER_BOX','PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO','PLAYER_DISPLAY_MODE_FULL_SCREEN'].indexOf(mode)<0)return false;
   try{s.api.setDisplayMethod(mode);displayMode=mode;return true;}catch(ignore){return false;}
  }
  // Read-only feature probe (typeof only, no native call) for Phase 3D control visibility.
  function capabilities(){var s=active,a=s&&current(s)&&!s.retire?s.api:null;return {tracks:!!a&&typeof a.getTotalTrackInfo==='function'&&typeof a.setSelectTrack==='function',subtitlesOff:!!a&&typeof a.setSilentSubtitle==='function',display:!!a&&typeof a.setDisplayMethod==='function'};}
  return {select:select,play:play,pause:pause,stop:stop,seekBy:seekBy,snapshot:snapshot,tracks:tracks,capabilities:capabilities,selectTrack:selectTrack,subtitlesOff:subtitlesOff,display:display,
   getInfo:function(){if(active)readInfo(active);return snapshot();},
   suspend:function(){if(suspended||destroyed)return;var s=active;resumeSource=latest?{url:latest.url,type:latest.type,paused:latest.paused}:s?{url:s.demand.url,type:s.demand.type,paused:s.paused}:null;suspended=true;stop(true);},
   resume:function(){if(!resumeSource||destroyed)return false;var saved=resumeSource;resumeSource=null;suspended=false;select({url:saved.url,type:saved.type==='live'?'live':'movies'},null,saved.paused);return true;},
   destroy:function(){if(destroyed)return;destroyed=true;resumeSource=null;stop();}
  };
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("player-avplay"); } catch (streamxTraceIgnored) {}
