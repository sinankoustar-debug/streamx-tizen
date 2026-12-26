'use strict';
// Host DOM/events + IndexedDB API model. Not a browser, TV or network implementation.
const fs=require('node:fs');
const vm=require('node:vm');
const {model}=require('./idb-model');
const {avplayModel}=require('./avplay-model');
const makePlaylist=require('../../scripts/generate-synthetic-playlist').makePlaylist;
const tick=()=>new Promise(resolve=>setTimeout(resolve,1));
async function until(predicate,timeout=30000){const start=Date.now();while(!predicate()){if(Date.now()-start>timeout)throw new Error('HOST_MODEL_WAIT_TIMEOUT');await tick();}}
// Synthetic deletion swaps the entire backing model only after every connection closes.
function deletableModel(initial){
 let current=initial;
 return new Proxy({},{
  get(_target,key){
   if(key==='deleteDatabase')return name=>{
    const request={};
    queueMicrotask(()=>{
     if(current.connections(name)){if(request.onblocked)request.onblocked();return;}
     current=model();if(request.onsuccess)request.onsuccess();
    });
    return request;
   };
   return current[key];
  },
  set(_target,key,value){current[key]=value;return true;}
 });
}
function trackExactlyOnce(calls,method,callback,onCall){
 let pending=true;
 return function(...result){if(pending){pending=false;calls.pending--;calls.completed=calls.completed||{};calls.completed[method]=(calls.completed[method]||0)+1;}else calls.duplicates.push(method);if(onCall)onCall(method,result[0],result[1]);callback(...result);};
}
function harness(options={}){
 const db=options.db||model(),store=options.store||new Map(options.saved?[['streamx_playlist_url',options.saved]]:[]);
 const images=[],requests=[],writes=[],timers=new Set(),calls={pending:0,methods:{},completed:{},duplicates:[],assertExactlyOnce(){if(calls.duplicates.length)throw Error('HARNESS_DUPLICATE_CALLBACK: '+calls.duplicates.join(','));}};let offset=0,closed=false;
 let document,firstView=false;
 function matches(el,selector){
  if(selector==='*')return true;
  if(selector.includes(','))return selector.split(',').some(s=>matches(el,s.trim()));
  let disabled=selector.includes(':not([disabled])');selector=selector.replace(':not([disabled])','');if(disabled&&el.disabled)return false;
  const attribute=selector.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);if(attribute){const value=el.getAttribute(attribute[1]);return value!==null&&value!==undefined&&(attribute[2]===undefined||value===attribute[2]);}
  if(selector[0]==='#')return el.id===selector.slice(1);
  if(selector[0]==='.')return selector.slice(1).split('.').every(c=>el.classList.contains(c));
  return el.tagName===selector.toUpperCase();
 }
 function element(tag='div'){
  const classes=new Set(),listeners=[];let text='',source='',scroll=0,scrollQueued=false;
  const el={tagName:tag.toUpperCase(),children:[],parentNode:null,style:{},clientWidth:(options.width||1920)>=1451?1398:930,clientHeight:options.height?options.height-260:520,scrollTop:0,id:'',value:'',disabled:false,paused:true,currentTime:0,pauseCalls:0,playCalls:0,loadCalls:0,srcWrites:0,
   classList:{add(v){classes.add(v);},remove(v){classes.delete(v);},contains(v){return classes.has(v);},toggle(v,on){if(on===undefined)on=!classes.has(v);if(on)classes.add(v);else classes.delete(v);}},
   listeners,addEventListener(type,fn,capture=false){listeners.push({type,fn,capture});},removeEventListener(type,fn){const i=listeners.findIndex(l=>l.type===type&&l.fn===fn);if(i>=0)listeners.splice(i,1);},
   emit(type,extra={}){return dispatch(el,type,extra);},click(){if(!el.disabled)dispatch(el,'click',{detail:0});},
   appendChild(child){if(child.parentNode){const siblings=child.parentNode.children;siblings.splice(siblings.indexOf(child),1);}child.parentNode=el;el.children.push(child);if(el.id==='items'&&child.streamxKind==='item'&&!firstView){firstView=true;if(options.onFirstView)options.onFirstView(calls);}return child;},
   contains(node){for(let n=node;n;n=n.parentNode)if(n===el)return true;return false;},
   setAttribute(key,v){if(key==='class')el.className=v;else el[key]=v;},getAttribute(key){return key==='class'?el.className:el[key];},removeAttribute(key){if(key==='src')el.src='';else delete el[key];},
   querySelectorAll(selector){const result=[];function visit(n){for(const c of n.children){if(matches(c,selector))result.push(c);visit(c);}}visit(el);return result;},
   querySelector(selector){return el.querySelectorAll(selector)[0]||null;},
   focus(){if(!el.disabled&&document.documentElement.contains(el)&&document.activeElement!==el){document.activeElement=el;dispatch(el,'focus',{});}}
   ,cloneNode(){const clone=element(tag);clone.src=el.src;return clone;},
   pause(){el.pauseCalls++;el.paused=true;},play(){el.playCalls++;el.paused=false;return Promise.resolve();},load(){el.loadCalls++;},
   getBoundingClientRect(){const i=el.streamxIndex||0;return el.rect||{left:el.streamxKind==='item'?300:0,top:100+i*100,width:100,height:60};}
  };
  function clear(){if(document&&el.contains(document.activeElement)&&document.activeElement!==el)document.activeElement=document.body;for(const c of el.children)c.parentNode=null;el.children=[];}
  Object.defineProperties(el,{
   scrollTop:{get(){return scroll;},set(v){const spacer=el.children.find(c=>c.className==='list-spacer'),max=spacer?Math.max(0,parseFloat(spacer.style.height)-el.clientHeight):Infinity;const next=options.nativeScroll?Math.max(0,Math.min(max,v)):v;if(next===scroll)return;scroll=next;if(options.nativeScroll&&!scrollQueued){scrollQueued=true;queueMicrotask(()=>{scrollQueued=false;if(!closed)dispatch(el,'scroll',{});});}}},
   className:{get(){return [...classes].join(' ');},set(v){classes.clear();String(v).split(/\s+/).filter(Boolean).forEach(c=>classes.add(c));}},
   textContent:{get(){return text+el.children.map(c=>c.textContent).join('');},set(v){clear();text=String(v);}},
   innerHTML:{get(){return text;},set(v){clear();text='';if(v){const c=element('div');c.textContent=v.replace(/<[^>]*>/g,'');el.appendChild(c);}}},
   src:{get(){return source;},set(v){source=v;el.srcWrites++;}},
   offsetWidth:{get(){for(let n=el;n;n=n.parentNode)if(n.classList.contains('hidden'))return 0;return document.documentElement.contains(el)?100:0;}},
   offsetHeight:{get(){return el.offsetWidth?60:0;}}
  });return el;
 }
 function dispatch(target,type,extra){
  const e={type,target,keyCode:0,key:'',repeat:false,detail:0,defaultPrevented:false,stopped:false,
   preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...extra};
  const path=[];for(let n=target;n;n=n.parentNode)path.push(n);if(!path.includes(document))path.push(document);
  for(const n of [...path].reverse()){for(const l of n.listeners)if(l.type===type&&l.capture)l.fn(e);if(e.stopped)return e;}
  for(const n of path){for(const l of n.listeners)if(l.type===type&&!l.capture)l.fn(e);if(e.stopped)break;}return e;
 }
 const docRoot=element('html'),body=element('body');docRoot.appendChild(body);
 document={listeners:[],documentElement:docRoot,body,activeElement:body,createElement:element,
  getElementById(id){return docRoot.querySelector('#'+id);},querySelectorAll:s=>docRoot.querySelectorAll(s),querySelector:s=>docRoot.querySelector(s),
  addEventListener(type,fn,capture=false){this.listeners.push({type,fn,capture});},removeEventListener(type,fn){const at=this.listeners.findIndex(l=>l.type===type&&l.fn===fn);if(at>=0)this.listeners.splice(at,1);}};
 // Parse only public HTML; scripts are never executed from markup.
 const html=fs.readFileSync('index.html','utf8'),stack=[body];let skip=false;
 for(const m of html.matchAll(/<!--[^]*?-->|<\/?[a-zA-Z][^>]*>/g)){
  const token=m[0];if(token.startsWith('<!--'))continue;const close=token.startsWith('</'),tag=token.match(/^<\/?([\w-]+)/)[1].toLowerCase();
  if(tag==='body'){skip=close;continue;}if(['head','html','meta','link','title','script'].includes(tag))continue;if(skip)continue;
  if(close){if(stack.length>1)stack.pop();continue;}
  const el=element(tag);for(const a of token.matchAll(/([\w-]+)="([^"]*)"/g))el.setAttribute(a[1],a[2]);if(/\sdisabled[\s>]/.test(token))el.disabled=true;
  stack[stack.length-1].appendChild(el);if(!['input','img','br','hr'].includes(tag))stack.push(el);
 }
 // The simplified parser deliberately ignores text: behavior assertions use actual
 // text produced by app.js and public IDs/attributes, not a layout/browser claim.
 const mirror={failRead:false,failWrite:false,getItem(k){if(mirror.failRead)throw Error('synthetic-sensitive-error');return store.has(k)?store.get(k):null;},setItem(k,v){if(mirror.failWrite)throw Error('synthetic-sensitive-error');writes.push([k,v]);store.set(k,v);},removeItem(k){if(mirror.failWrite)throw Error('synthetic-sensitive-error');store.delete(k);}};
 const location={reloaded:false,reload(){location.reloaded=true;if(options.onReload)options.onReload();}};
 const context=vm.createContext({document,window:null,location,Promise,URLSearchParams,indexedDB:db,IDBKeyRange:db.keyRange,localStorage:mirror,
  Image:function(){const img=element('img');images.push(img);if(!options.manualImages)queueMicrotask(()=>{if(img.onload)img.onload();});return img;},
  Date:class extends Date{static now(){return Date.now()+offset;}},
  fetch(url){requests.push(url);return options.fetch?options.fetch(url):Promise.resolve({ok:true,text:async()=>makePlaylist(10)});},
  setTimeout(fn,delay){const timer=setTimeout(()=>{timers.delete(timer);if(!closed)fn();},delay);timers.add(timer);return timer;},
  clearTimeout(timer){timers.delete(timer);clearTimeout(timer);}});
 context.window=context;
 context.addEventListener=(name,fn)=>document.addEventListener(name,fn);context.removeEventListener=(name,fn)=>document.removeEventListener(name,fn);
 const nativeView=document.getElementById('video'),native=avplayModel(nativeView,{useView:true,...options.avplay});
 // Legacy observation fields describe native calls, NOT a working HTML5 player.
 nativeView.play=nativeView.pause=nativeView.load=()=>{throw Error('HTML5_FALLBACK_FORBIDDEN');};
 const originalEmit=nativeView.emit;nativeView.emit=(type,extra)=>type==='error'?native.error('PLAYER_ERROR_NOT_SUPPORTED_FORMAT'):originalEmit(type,extra);
 context.webapis=options.noAVPlay?undefined:{avplay:native.api};
 for(const name of ['startup-trace','performance-metrics','m3u-parser','catalog','idb-store','maintenance-source','maintenance-controller','catalog-repository','list-data','series-browser','virtual-list','catalog-browser','logo-loader','remote-controller','player-avplay','resume-store','playback-session','vod-controls','playback-ui'])vm.runInContext(fs.readFileSync('js/'+name+'.js','utf8'),context);
 // Paired benchmarks may inject a published repository implementation in RAM.
 // Production/default tests still execute the actual browser module above.
 if(options.repositoryCreate)context.StreamXRepository.create=options.repositoryCreate;
 const create=context.StreamXRepository.create;
 context.StreamXRepository.create=function(input){const repo=create({...input,...options.repoOptions});
  // Published comparison repositories predate optional selection persistence.
  // Only that explicit benchmark injection gets a no-state compatibility shim.
  if(options.repositoryCreate){if(!repo.startup)repo.startup=repo.getActive;if(!repo.auditStartup)repo.auditStartup=cb=>cb(null);if(!repo.getSelection)repo.getSelection=cb=>cb(null,null);if(!repo.setSelection)repo.setSelection=(o,cb)=>cb(null);}
  for(const method of ['init','sync','getActive','startup','auditStartup','resetCatalog','storageInfo','getMetadata','getConfiguration','claimBootstrap','getGroups','getGroup','query','readWindow','getAdjacent','getPosition','getById','getEntries','getLiveGroup','setLiveGroup','getSelection','setSelection','cleanup']){
   const original=repo[method];if(typeof original!=='function')continue;repo[method]=function(...args){
    calls.pending++;calls.methods[method]=(calls.methods[method]||0)+1;
    if(options.onMethodStart)options.onMethodStart(method);
    if(method==='auditStartup'||method==='resetCatalog'){const cb=args.shift();return original(trackExactlyOnce(calls,method,cb,options.onCall),...args);}
    const cb=args.pop();return original(...args,trackExactlyOnce(calls,method,cb,options.onCall));
   };
  }return repo;
 };
 if(options.beforeStart)options.beforeStart(context);
 // Explicit allow-list; no private config file is read or executed.
 const source=fs.readFileSync('app.js','utf8').replace(/\}\)\(\);\s*$/,'window.__testState=state;window.__testRepo=repository;window.__testAPI={player:player,vod:vod,seriesView:seriesView,resumeHistory:resumeHistory,setView:setView,setSearchScope:setSearchScope,enterSearch:enterSearch,leaveSearch:leaveSearch,screen:function(){return activeScreen;},render:render,cancel:cancelSync,busy:function(){return startupBusy||(typeof resetInProgress!==\"undefined\"&&resetInProgress)||!!syncRun||xtreamBusy||searchTimer!==null||searchYieldTimer!==null||searchPrepTimer!==null||!!searchPrep||pagingTimer!==null||!!reading||!!pendingLocal||!!(playback&&playback.stats().reading)||!!(playback&&playback.stats().pending)||!!(playback&&playback.stats().zapping);},view:function(){return localSnapshot;},lists:{items:itemList,groups:groupList},playback:playback,remote:remote,logos:logos,cache:function(){return dataSource.stats();},searchCache:function(){return searchResultsCache;},source:function(){return dataSource;}};\n})();');
 vm.runInContext(source,context);
 const api={db,store,mirror,images,requests,writes,timers,context,document,calls,native,state:context.__testState,repo:context.__testRepo,
  el:id=>document.getElementById(id),items:()=>document.getElementById('items').children.filter(e=>e.tagName==='BUTTON'&&!e.disabled),groups:()=>document.getElementById('category-list').children.filter(e=>e.tagName==='BUTTON'&&!e.disabled),
  // An explicitly separate manual test action, outside a prior OK's click tail.
  start(url){offset+=1300;document.getElementById('playlist-url').value=url;document.getElementById('load-playlist').click();},
  key(code,extra={}){return dispatch(document.activeElement,'keydown',{keyCode:code,...extra});},
  up(code=13,extra={}){return dispatch(document.activeElement,'keyup',{keyCode:code,...extra});},
  pointer(el){const down=dispatch(el,'mousedown',{detail:1});if(!down.defaultPrevented&&el.focus)el.focus();return dispatch(el,'click',{detail:1});},
  search(value,confirm=true){const field=document.getElementById('search'),proxy=document.getElementById('search-focus');if(context.__testAPI.screen()!=='search'){offset+=1300;api.pointer(document.getElementById('search-btn'));}if(field.classList.contains('hidden')){offset+=1300;api.pointer(proxy);}field.value=value;field.emit('input');if(confirm)field.streamxFinish(true);},
  nativeClick(el){return dispatch(el,'click',{detail:0});},advance(ms){offset+=ms;},
  respond(fn){options.fetch=fn;},
  async settle(){let stable=0;await until(()=>{if(!context.__testAPI.busy()&&calls.pending===0){stable++;return stable>=3;}stable=0;return false;},options.waitMs||30000);calls.assertExactlyOnce();},
  async settleForeground(){let stable=0;await until(()=>{const auditPending=(calls.methods.auditStartup||0)-(calls.completed.auditStartup||0);if(!context.__testAPI.busy()&&calls.pending===auditPending){stable++;return stable>=3;}stable=0;return false;},options.waitMs||30000);calls.assertExactlyOnce();},
  async awaitStartupAudit(){await until(()=>{const phase=context.StreamXMetrics.session.snapshot().totals['startup.audit'];return !!(phase&&phase.runs);},options.waitMs||30000);},
  close(){if(context.__testAPI){context.__testAPI.seriesView.reset();context.__testAPI.vod.destroy();context.__testAPI.player.destroy();if(native.busy)native.complete();context.__testAPI.remote.destroy();context.__testAPI.playback.destroy();context.__testAPI.logos.destroy();context.__testRepo.close();}closed=true;for(const timer of timers)clearTimeout(timer);timers.clear();calls.assertExactlyOnce();}
 };return api;
}
module.exports={harness,until,tick,trackExactlyOnce,deletableModel};
