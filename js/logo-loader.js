try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("logo-loader"); } catch (streamxTraceIgnored) {}
/* ES5: bounded Image jobs. A timeout is NOT a network cancellation. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXLogos=factory();}(this,function(){
 'use strict';
 function create(o){
  o=o||{};var queue=[],active=[],cache=[],dead=false,hits=0,misses=0,timeouts=0,clock=o.now||Date.now;
  var later=o.setTimeout||setTimeout,cancel=o.clearTimeout||clearTimeout,metrics=o.metrics;
  function report(phase,values){try{if(metrics){var h=metrics.begin(phase);metrics.end(h,'ok',values);}}catch(ignore){}}
  function find(list,url){for(var i=0;i<list.length;i+=1)if(list[i].url===url)return list[i];return null;}
  function notify(job,ok){var wait=job.wait;job.wait=[];wait.forEach(function(w){try{w.cb(ok?job.image:null);}catch(ignore){}});}
  function remember(job,ok){cache.push({url:job.url,image:ok?job.image:null,ok:ok,at:clock()});if(cache.length>64)cache.shift();}
  function finish(job,ok){var at=active.indexOf(job);if(at<0)return;active.splice(at,1);cancel(job.timer);if(job.image){job.image.onload=null;job.image.onerror=null;}
   if(!dead){remember(job,ok);notify(job,ok);report('logo.load',{active:active.length,queued:queue.length,cache:cache.length});pump();}}
  function pump(){if(dead)return;while(active.length<3&&queue.length){var job=queue.shift();if(!job.wait.length)continue;
   active.push(job);try{job.image=o.image?o.image():new Image();job.image.onload=function(j){return function(){finish(j,true);};}(job);job.image.onerror=function(j){return function(){finish(j,false);};}(job);
    job.timer=later(function(j){return function(){if(active.indexOf(j)<0)return;j.timedOut=true;timeouts+=1;notify(j,false);report('logo.load',{timeouts:timeouts,active:active.length});};}(job),o.timeout||8000);job.image.src=job.url;
   }catch(ignore){finish(job,false);}}
  }
  function release(binding){[queue,active].forEach(function(list){list.forEach(function(job){job.wait=job.wait.filter(function(w){return w.binding!==binding;});});});queue=queue.filter(function(j){return j.wait.length;});}
  return {request:function(key,url,binding,cb){
   release(binding);if(dead||!url){cb(null);return;}var cached=find(cache,url),job;
   if(cached){cache.splice(cache.indexOf(cached),1);cache.push(cached);hits+=1;report('logo.cache',{hits:1,cache:cache.length});cb(cached.ok?cached.image:null);return;}
   job=find(active,url)||find(queue,url);if(job){if(job.timedOut)cb(null);else job.wait.push({binding:binding,cb:cb});return;}
   if(queue.length>=40){cb(null);return;}misses+=1;queue.push({url:url,wait:[{binding:binding,cb:cb}],image:null,timer:null});report('logo.queue',{queued:queue.length,active:active.length,misses:1});pump();
  },release:release,clearContext:function(){queue=[];active.forEach(function(j){j.wait=[];});},
   stats:function(){return {active:active.length,queued:queue.length,cache:cache.length,hits:hits,misses:misses,timeouts:timeouts};},
   destroy:function(){dead=true;queue=[];cache=[];active.forEach(function(j){cancel(j.timer);j.wait=[];j.image.onload=null;j.image.onerror=null;});active=[];}};
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("logo-loader"); } catch (streamxTraceIgnored) {}
