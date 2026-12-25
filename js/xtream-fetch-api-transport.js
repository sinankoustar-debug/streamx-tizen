(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-fetch-api-transport'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.StreamXXtreamFetchApiTransport = factory();
}(this, function () {
'use strict';

function create(options) {
 options=options||{};
 var Url=options.URL,lifecycle=options.lifecycle,base=null,valid=false;
 var allowHttp=options.allowHttp===true;
 var actions={
  '':true,get_live_categories:true,get_live_streams:true,
  get_vod_categories:true,get_vod_streams:true,
  get_series_categories:true,get_series:true,get_series_info:true
 };

 function syntheticHost(hostname) {
  return hostname==='localhost'||hostname==='127.0.0.1'||hostname==='[::1]'||
   hostname.slice(-8)==='.invalid';
 }
 function notify(callback,code) {
  if(typeof callback!=='function')return;
  try { callback({code:code}); } catch(ignore) {}
 }
 function parseOrigin(value) {
  if(!valid||typeof value!=='string'||!value||value.length>4096)return null;
  try {
   var parsed=new Url(value);
   if(parsed.username||parsed.password||parsed.search||parsed.hash||
      (parsed.protocol!=='https:'&&parsed.protocol!=='http:')||
      (parsed.protocol==='http:'&&!allowHttp)||
      !syntheticHost(parsed.hostname)||
      (parsed.pathname&&parsed.pathname!=='/'))return null;
   if(parsed.port&&(!/^[0-9]+$/.test(parsed.port)||Number(parsed.port)<1||Number(parsed.port)>65535))return null;
   return parsed;
  } catch(ignore) { return null; }
 }
 function encode(value) {
  return encodeURIComponent(String(value));
 }
 function request(action,params,secret,callback) {
  if(!valid||typeof action!=='string'||!Object.prototype.hasOwnProperty.call(actions,action)||
     !secret||typeof secret.host!=='string'||
     typeof secret.user!=='string'||typeof secret.pass!=='string'||
     !secret.user||!secret.pass||secret.user.length>4096||secret.pass.length>4096) {
   notify(callback,'XTREAM_FETCH_URL');
   return {cancel:function(){}};
  }
  var source=parseOrigin(secret.host);
  if(!source||source.origin!==base.origin) {
   notify(callback,'XTREAM_FETCH_URL');
   return {cancel:function(){}};
  }
  params=params||{};
  var query;
  try {
   var paramKeys=Object.keys(params);
   if(action==='get_series_info') {
    if(paramKeys.length!==1||typeof params.series_id!=='string'||!params.series_id)
     throw new Error('invalid');
   } else if(paramKeys.length)throw new Error('invalid');
   var pairs=['username='+encode(secret.user),'password='+encode(secret.pass)];
   if(action)pairs.push('action='+encode(action));
   Object.keys(params).sort().forEach(function(key) {
    if(key!=='series_id')throw new Error('invalid');
    pairs.push(encode(key)+'='+encode(params[key]));
   });
   query=pairs.join('&');
  } catch(ignore) {
   notify(callback,'XTREAM_FETCH_REQUEST');
   return {cancel:function(){}};
  }
  var url=base.origin+'/player_api.php?'+query;
  return lifecycle.request(url,function(error,data) {
   if(typeof callback!=='function')return;
   try { callback(error,data); } catch(ignore) {}
  });
 }
 try {
  valid=!!(lifecycle&&typeof lifecycle.request==='function'&&typeof Url==='function');
  if(valid) {
   base=parseOrigin(options.baseUrl);
   valid=!!base;
  }
 } catch(ignore) { valid=false; }
 return {
  request:request,
  cancelAll:function() {
   try { if(lifecycle&&typeof lifecycle.cancelAll==='function')lifecycle.cancelAll(); } catch(ignore) {}
  },
  activeCount:function() {
   try { return lifecycle&&typeof lifecycle.activeCount==='function'?lifecycle.activeCount():0; }
   catch(ignore) { return 0; }
  }
 };
}

return {create:create};
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-fetch-api-transport'); } catch (streamxTraceIgnored) {} }());
