(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-fetch-lifecycle'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.StreamXXtreamFetchLifecycle = factory();
}(this, function () {
'use strict';

function create(options) {
 options=options||{};
 var fetchImpl=options.fetch,Url=options.URL, schedule=options.setTimeout,unschedule=options.clearTimeout;
 var timeout=options.timeoutMs===undefined?10000:options.timeoutMs;
 var limit=options.maxRequests===undefined?6:options.maxRequests;
 var maxResponseChars=options.maxResponseChars===undefined?2097152:options.maxResponseChars;
 var allowHttp=options.allowHttp===true,active=[],base=null,valid=false;

 function integer(value,min,max) {
  return typeof value==='number'&&isFinite(value)&&Math.floor(value)===value&&value>=min&&value<=max;
 }
 function notify(callback,code,data) {
  if(typeof callback!=='function')return;
  try { callback(code?{code:code}:null,data); } catch(ignore) {}
 }
 function clearTimer(op) {
  if(op.timer===null)return;
  try { unschedule(op.timer); } catch(ignore) {}
  op.timer=null;
 }
 function release(op,code,data) {
  if(op.terminal)return;
  op.terminal=true;
  clearTimer(op);
  var index=active.indexOf(op);
  if(index>=0)active.splice(index,1);
  if(!op.notified) {
   op.notified=true;
   var callback=op.callback;
   op.callback=null;
   notify(callback,code,data);
  }
 }
 function callerResult(op,code) {
  if(op.notified)return;
  op.notified=true;
  clearTimer(op);
  var callback=op.callback;
  op.callback=null;
  notify(callback,code);
 }
 function parseUrl(value) {
  if(!valid||typeof value!=='string'||!value||value.length>8192)return null;
  try {
   var parsed=new Url(value,base.href);
   if(parsed.username||parsed.password||parsed.hash||
      (parsed.protocol!=='https:'&&parsed.protocol!=='http:')||
      parsed.origin!==base.origin||
      (parsed.protocol==='http:'&&!allowHttp))return null;
   if(parsed.port&&(!/^[0-9]+$/.test(parsed.port)||Number(parsed.port)<1||Number(parsed.port)>65535))return null;
   return parsed.href;
  } catch(ignore) { return null; }
 }
 function terminalError(op,code) {
  if(op.terminal)return;
  release(op,code);
 }
 function consumeBody(op,response) {
  var body;
  try {
   if(!response||typeof response.text!=='function') {
    callerResult(op,'XTREAM_FETCH_RESPONSE');
    return;
   }
   body=response.text();
   if(!body||typeof body.then!=='function') {
    callerResult(op,'XTREAM_FETCH_RESPONSE');
    return;
   }
   body.then(function(text) {
    if(op.terminal)return;
    var code=null,data;
    try {
     var status=response.status;
     var lengthHeader=response.headers&&typeof response.headers.get==='function'?
       response.headers.get('content-length'):null;
     var length=lengthHeader===null||lengthHeader===undefined?null:Number(lengthHeader);
     if(typeof status!=='number'||!isFinite(status)||status<200||status>=300)code='XTREAM_FETCH_HTTP';
     else if(length!==null&&(!isFinite(length)||length<0||length>maxResponseChars))code='XTREAM_FETCH_TOO_LARGE';
     else if(typeof text!=='string'||text.length>maxResponseChars)code='XTREAM_FETCH_TOO_LARGE';
     else {
      try { data=JSON.parse(text); }
      catch(ignore) { code='XTREAM_FETCH_RESPONSE'; }
     }
    } catch(ignore) { code='XTREAM_FETCH_RESPONSE'; }
    release(op,code,code?undefined:data);
   },function() { terminalError(op,'XTREAM_FETCH_FAILED'); });
  } catch(ignore) {
   callerResult(op,'XTREAM_FETCH_RESPONSE');
  }
 }
 function request(url,callback) {
  if(!valid) {
   notify(callback,'XTREAM_FETCH_UNAVAILABLE');
   return {cancel:function(){}};
  }
  var target=parseUrl(url);
  if(!target) {
   notify(callback,'XTREAM_FETCH_URL');
   return {cancel:function(){}};
  }
  if(active.length>=limit) {
   notify(callback,'XTREAM_FETCH_BUSY');
   return {cancel:function(){}};
  }
  var op={callback:callback,notified:false,terminal:false,timer:null,started:false};
  var handle={cancel:function(){stop('XTREAM_FETCH_CANCELLED');}};
  active.push(op);
  function stop(reason) {
   if(op.terminal||op.notified)return;
   callerResult(op,reason);
   if(!op.started)release(op,reason);
  }
  try {
   op.timer=schedule(function(){stop('XTREAM_FETCH_TIMEOUT');},timeout);
  } catch(ignore) {
   release(op,'XTREAM_FETCH_UNAVAILABLE');
   return handle;
  }
  if(op.notified||op.terminal) {
   clearTimer(op);
   return handle;
  }
  var pending;
  try {
   op.started=true;
   pending=fetchImpl(target,{method:'GET',credentials:'omit',redirect:'error'});
   if(!pending||typeof pending.then!=='function') {
    callerResult(op,'XTREAM_FETCH_RESPONSE');
    return handle;
   }
   pending.then(function(response){consumeBody(op,response);},
    function(){terminalError(op,'XTREAM_FETCH_FAILED');});
  } catch(ignore) {
   release(op,'XTREAM_FETCH_FAILED');
  }
  return handle;
 }

 try {
  if(typeof fetchImpl==='function'&&typeof Url==='function'&&
     typeof schedule==='function'&&typeof unschedule==='function'&&
     integer(timeout,1,60000)&&integer(limit,1,6)&&integer(maxResponseChars,1,16777216)) {
   base=new Url(options.baseUrl);
   valid=!base.username&&!base.password&&!base.search&&!base.hash&&
    (base.protocol==='https:'||(base.protocol==='http:'&&allowHttp))&&!!base.hostname;
   if(base.port&&(!/^[0-9]+$/.test(base.port)||Number(base.port)<1||Number(base.port)>65535))valid=false;
  }
 } catch(ignore) { valid=false; }
 return {request:request,activeCount:function(){return active.length;}};
}

return {create:create};
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-fetch-lifecycle'); } catch (streamxTraceIgnored) {} }());
