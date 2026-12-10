try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("remote-controller"); } catch (streamxTraceIgnored) {}
/* ES5 single activation owner. Semantic gesture targets never follow new focus. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXRemote=factory();}(this,function(){
 'use strict';
 function create(o){
  var doc=o.doc,clock=o.now||Date.now,held=false,last=0,guard=0,internal=false,composing=false,gesture=null,serial=0;
  function stop(e){e.preventDefault();e.stopPropagation();}
  function processed(){if(o.onInput)try{o.onInput();}catch(ignore){}}
  function target(el){while(el&&el!==doc){if(el.tagName==='BUTTON'||el.tagName==='INPUT'||el.id==='video')return el;el=el.parentNode;}return null;}
  function capture(el){return {element:el,key:el&&el.streamxKey,binding:el&&el.streamxBinding,context:o.context(),token:++serial};}
  function activate(g){var el=g.element;if(g.context!==o.context()||el&&el.disabled||el&&el.streamxBinding!==g.binding||el&&el.streamxKey!==g.key)return;
   if(o.ok&&o.ok(g.context,el))return;
   if(el&&el.tagName==='BUTTON'){internal=true;try{el.click();}finally{internal=false;}}
  }
  function click(e){if(internal)return;var el=target(e.target);if(!el||el.tagName!=='BUTTON')return;stop(e);if(clock()<guard)return;activate(capture(el));}
  function down(e){
   var el=target(doc.activeElement),input=el&&el.tagName==='INPUT',code=e.keyCode,key=e.key,now=clock(),h;
   if(composing||e.isComposing||code===229)return;
   if(input&&el.streamxFinish){
    if(code===13||key==='Enter'||code===10009||code===27||code===65376||code===65385){
     stop(e);
     if((code===13||key==='Enter')&&(e.repeat||held&&now-last<1200)){last=now;return;}
     if(code===13||key==='Enter'){held=true;last=now;guard=now+1200;}
     el.streamxFinish(code===13||key==='Enter'||code===65376);return;
    }
    return;
   }
   if(code===13||key==='Enter'){
    if(input)return;stop(e);var repeat=e.repeat||held&&now-last<1200;last=now;held=true;guard=now+1200;if(repeat)return;
    gesture=capture(el);h=o.metrics&&o.metrics.begin('remote.response');activate(gesture);if(o.metrics)o.metrics.end(h,'ok',{requests:1});processed();return;
   }
   var arrow={37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'}[code]||(/^Arrow(Left|Right|Up|Down)$/.test(key||'')?key:null);
   if(input&&(arrow==='ArrowLeft'||arrow==='ArrowRight'||code===8))return;
   var back=code===10009||code===27||key==='Escape'||code===8&&!input;
   if(arrow||back){stop(e);h=o.metrics&&o.metrics.begin('remote.response');o.navigate(back?'Back':arrow,o.context(),el);if(o.metrics)o.metrics.end(h,'ok',{requests:1});processed();return;}
   var optional=o.keys&&o.keys[code];if(optional&&o.media(optional,o.context()))stop(e);
  }
  function up(e){if((e.keyCode===13||e.key==='Enter')&&held){held=false;guard=clock()+500;e.preventDefault();}}
  function begin(){composing=true;}function end(){composing=false;}
  doc.addEventListener('keydown',down,true);doc.addEventListener('keyup',up,true);doc.addEventListener('click',click,true);doc.addEventListener('compositionstart',begin,true);doc.addEventListener('compositionend',end,true);
  return {context:o.context,gesture:function(){return gesture;},destroy:function(){doc.removeEventListener('keydown',down,true);doc.removeEventListener('keyup',up,true);doc.removeEventListener('click',click,true);doc.removeEventListener('compositionstart',begin,true);doc.removeEventListener('compositionend',end,true);}};
 }
 function register(device){var keys={},allowed=['ChannelUp','ChannelDown','MediaPlayPause','MediaPlay','MediaPause','MediaStop','MediaRewind','MediaFastForward','ColorF0Red','ColorF1Green','ColorF2Yellow','ColorF3Blue'];
  if(device&&typeof device.getSupportedKeys==='function')try{device.getSupportedKeys().forEach(function(k){if(allowed.indexOf(k.name)<0)return;try{device.registerKey(k.name);keys[k.code]=k.name;}catch(ignore){}});}catch(ignore){}return keys;
 }
 return {create:create,register:register};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("remote-controller"); } catch (streamxTraceIgnored) {}
