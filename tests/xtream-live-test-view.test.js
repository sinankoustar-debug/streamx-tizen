'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const View=require('../js/xtream-live-test-view'),Bridge=require('../js/xtream-page-bridge');
const {harness}=require('./helpers/app-model');

function fixture(count,groups=2){
 const s={sourceId:'synthetic',epoch:1,generation:1,status:'complete',ready:true,delayed:false,pending:[]};
 s.groups=Array.from({length:groups},(_,i)=>({id:'synthetic:live:category:'+i,type:'live',name:'Group '+i}));
 s.titles=Array.from({length:count},(_,i)=>({id:'synthetic:live:'+i,sourceId:'synthetic',type:'live',name:'Title '+i,groupId:s.groups[0].id}));
 s.snapshot=()=>({sourceId:s.sourceId,epoch:s.epoch,generation:s.generation,status:s.status,ready:s.ready});
 function respond(items,opts,cb){
  const page={...s.snapshot(),complete:s.status==='complete',items:items.slice(opts.offset,opts.offset+opts.limit),
   offset:opts.offset,limit:opts.limit,total:items.length,hasMore:opts.offset+opts.limit<items.length};
  if(s.delayed)s.pending.push(()=>cb(page));else cb(page);
 }
 s.listCategories=(type,opts,cb)=>respond(s.groups,opts,cb);
 s.listTitles=(type,opts,cb)=>respond(s.titles,opts,cb);
 return s;
}
async function setup(t,source,enabled=true){
 const h=harness();t.after(()=>h.close());await h.settle();
 const root=h.document.createElement('div'),status=h.document.createElement('div'),fallback=h.document.createElement('button');
 h.document.body.appendChild(root);h.document.body.appendChild(status);h.document.body.appendChild(fallback);
 const bridge=Bridge.create(source,{pageSize:50,groupPageSize:50});
 const options={enabled,bridge,source,document:h.document,root,status,
  fallback,virtualList:h.context.StreamXVirtualList};
 return {h,root,status,bridge,fallback,view:View.create(options)};
}
function rows(root){return root.children.filter(node=>node.tagName==='BUTTON'&&!node.disabled);}

test('default-off leaves legacy UI untouched; enabled entry, play block and Back preserve playback',async t=>{
 const source=fixture(2),{h,root,status,view}=await setup(t,source,false);
 h.state.local=false;h.state.view='live';h.state.entries=[{stableId:'legacy',type:'live',name:'Legacy',group:'G',url:'https://streamx-test.invalid/live.ts'}];
 h.context.__testAPI.render();h.context.__testAPI.playback.start(h.state.entries[0],{type:'live'});
 const calls=h.native.calls.slice(),player=h.context.__testAPI.player.snapshot().state;
 assert.equal(player,'PLAYING');
 assert.equal(view.enter(),false);assert.equal(root.children.length,0);
 const enabled=View.create({enabled:true,bridge:Bridge.create(source,{pageSize:50}),source,document:h.document,root,status,
  fallback:h.el('search-btn'),virtualList:h.context.StreamXVirtualList});
 const origin=h.document.createElement('button');h.document.body.appendChild(origin);origin.focus();
 assert.equal(enabled.enter(),true);assert.equal(rows(root).length,2);
 assert.equal(h.document.activeElement.streamxRecord.name,'Title 0');
 rows(root)[0].click();assert.match(status.textContent,/Wiedergabe gesperrt/);
 assert.deepEqual(h.native.calls,calls);assert.equal(h.context.__testAPI.player.snapshot().state,player);
 rows(root)[0].focus();
 assert.equal(enabled.back(),true);assert.equal(h.document.activeElement,origin);
 assert.deepEqual(h.native.calls,calls);assert.equal(enabled.back(),false);
});

for(const count of [49,50,51])test('bounded title pages and groups: '+count,async t=>{
 const source=fixture(count,51),{h,root,view}=await setup(t,source);
 h.el('search-btn').focus();assert(view.enter());
 assert.equal(view.snapshot().rows.length,Math.min(count,50));
 assert.equal(view.snapshot().groups.length,50);
 assert(view.groupsNext());assert.equal(view.snapshot().groups.length,1);
 assert(view.groupsPrevious());assert.equal(view.snapshot().groups.length,50);
 if(count===51){
  assert(view.next());assert.equal(view.snapshot().rows.length,1);
  assert.equal(h.document.activeElement.streamxRecord.name,'Title 50');
  assert(view.previous());assert.equal(view.snapshot().rows.length,50);
 }
 assert(view.selectGroup(source.groups[1].id));assert.equal(view.snapshot().rows.length,0);
 assert.equal(rows(root).length,0);assert.equal(h.document.activeElement,root);
});

test('late and duplicate responses cannot repaint after Back, scope change or newer request',async t=>{
 const source=fixture(2),{h,root,status,bridge,view}=await setup(t,source);
 source.delayed=true;h.el('search-btn').focus();view.enter();
 const old=source.pending.shift();view.back();old();old();
 assert.equal(root.children.length,0);assert.equal(view.snapshot(),null);
 view.enter();const stale=source.pending.shift();source.epoch++;stale();
 assert.equal(view.snapshot(),null);assert.match(status.textContent,/Quelle geändert/);
 assert.equal(rows(root).length,0);
 view.back();source.delayed=false;view.enter();
 const oldGroup=view.snapshot().groupId;
 const load=bridge.load,delayed=[];
 bridge.load=(request,callback)=>load(request,(error,result)=>delayed.push(()=>callback(error,result)));
 view.selectGroup(source.groups[1].id);
 assert.notEqual(view.snapshot().groupId,source.groups[1].id);
 view.selectGroup(oldGroup);
 delayed.pop()();delayed.pop()();
 assert.equal(view.snapshot().groupId,oldGroup);
});

test('focus is not stolen from another control, and Back falls back when origin is unavailable',async t=>{
 const source=fixture(1),{h,view,fallback}=await setup(t,source);
 const origin=h.document.createElement('button');h.document.body.appendChild(origin);origin.focus();
 source.delayed=true;view.enter();fallback.focus();
 while(source.pending.length)source.pending.shift()();
 assert.equal(h.document.activeElement,fallback);
 view.back();origin.focus();source.delayed=false;view.enter();
 origin.setAttribute('aria-hidden','true');view.back();assert.equal(h.document.activeElement,fallback);
});

test('invalid or failed bridge response is safe and never exposes provider errors',async t=>{
 const source=fixture(1),{h,root,status}=await setup(t,source);
 const bridge={load(request,callback){callback({code:'synthetic-secret-error'},null);}};
 const view=View.create({enabled:true,bridge,source,document:h.document,root,status,virtualList:h.context.StreamXVirtualList});
 view.enter();assert.match(status.textContent,/Daten nicht verfügbar/);
 assert.doesNotMatch(status.textContent,/synthetic-secret-error/);assert.equal(rows(root).length,0);
});

test('partial data stays visibly partial; missing callback and disable cannot resurrect view',async t=>{
 const source=fixture(1);source.status='partial';
 const {h,root,status,view}=await setup(t,source);
 view.enter();assert.match(status.textContent,/unvollständige Daten/);
 rows(root)[0].click();assert.match(status.textContent,/unvollständige Daten/);
 rows(root)[0].focus();
 source.epoch++;assert.equal(view.snapshot(),null);assert.equal(view.next(),false);assert.equal(h.document.activeElement,root);
 view.back();source.delayed=true;view.enter();
 const late=source.pending.shift();assert.equal(view.disable(),true);late();
 assert.equal(view.enter(),false);assert.equal(root.children.length,0);
});

test('oversized bridge window is rejected instead of reaching the renderer',async t=>{
 const source=fixture(1),{h,root,status}=await setup(t,source);
 const bridge={load(request,callback){callback(null,{...source.snapshot(),type:'live',status:'complete',
  scopeComplete:true,rows:Array(51).fill({stableId:'synthetic',name:'Synthetic'}),groups:[]});}};
 const view=View.create({enabled:true,bridge,source,document:h.document,root,status,virtualList:h.context.StreamXVirtualList});
 view.enter();assert.match(status.textContent,/Daten nicht verfügbar/);assert.equal(rows(root).length,0);
});

test('app integration is default-off and retains the legacy M3U renderer',async t=>{
 const {h}=await setup(t,fixture(1),false);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
 assert(h.el('xtream-live-test-open').classList.contains('hidden'));
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 h.start('https://streamx-test.invalid/legacy');await h.settle();
 assert(h.items().length>0);assert.equal(h.state.local,true);
});

test('enabled app host switch uses its own DOM, remote Back, pages and groups without retuning legacy playback',async t=>{
 const source=fixture(53,51);
 source.titles[51].groupId=source.groups[50].id;
 source.titles[52].groupId=source.groups[50].id;
 const h=harness({beforeStart(context){
  context.__STREAMX_LIVE_TEST_SWITCH__={enabled:true,source,
   bridge:context.StreamXXtreamPageBridge.create(source,{pageSize:50,groupPageSize:50})};
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 h.start('https://streamx-test.invalid/legacy-live');await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const legacy=h.items()[0].streamxRecord;
 h.context.__testAPI.playback.start(legacy,{type:'live',groupId:legacy.groupId});
 const video=h.el('video').src,pauses=h.el('video').pauseCalls,native=h.native.calls.slice();
 const open=h.el('xtream-live-test-open');assert(!open.classList.contains('hidden'));
 open.focus();
 open.click();assert(!h.el('xtream-live-test-view').classList.contains('hidden'));
 const testRows=()=>h.el('xtream-live-test-items').children.filter(node=>node.tagName==='BUTTON'&&!node.disabled);
 assert.equal(h.context.__testAPI.xtreamLiveTest.snapshot().rows.length,50);assert(testRows().length<=40);
 assert.equal(h.el('xtream-live-test-groups').children.length,50);
 h.key(38);h.up(38);assert.equal(h.document.activeElement.parentNode,h.el('xtream-live-test-groups'));
 h.key(40);h.up(40);assert(h.el('xtream-live-test-items').contains(h.document.activeElement));
 testRows()[0].click();assert.match(h.el('xtream-live-test-status').textContent,/Wiedergabe gesperrt/);
 assert.equal(h.el('video').src,video);assert.equal(h.el('video').pauseCalls,pauses);assert.deepEqual(h.native.calls,native);
 h.el('xtream-live-test-next').click();assert.equal(h.context.__testAPI.xtreamLiveTest.snapshot().rows.length,1);
 h.el('xtream-live-test-prev').click();assert.equal(h.context.__testAPI.xtreamLiveTest.snapshot().rows.length,50);
 h.el('xtream-live-test-groups-next').click();assert.equal(h.el('xtream-live-test-groups').children.length,1);
 h.el('xtream-live-test-groups').children[0].click();assert.equal(testRows().length,2);
 assert.match(testRows()[0].textContent,/Title 51/);assert.match(testRows()[1].textContent,/Title 52/);
 h.key(10009);h.up(10009);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
 assert.equal(h.document.activeElement,open);
 assert.equal(h.el('video').src,video);assert.equal(h.el('video').pauseCalls,pauses);assert.deepEqual(h.native.calls,native);
 assert(h.items().length>0);assert.equal(h.state.local,true);
});

test('remote Back exits the active app view while initial bridge response is pending',async t=>{
 const source=fixture(1);source.delayed=true;
 const h=harness({beforeStart(context){
  context.__STREAMX_LIVE_TEST_SWITCH__={enabled:true,source,
   bridge:context.StreamXXtreamPageBridge.create(source,{pageSize:50,groupPageSize:50})};
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const open=h.el('xtream-live-test-open');open.focus();open.click();
 assert.equal(h.context.__testAPI.xtreamLiveTest.active(),true);
 assert.equal(source.pending.length,1);
 h.key(10009);h.up(10009);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
 assert.equal(h.document.activeElement,open);
 source.pending.shift()();
 assert.equal(h.context.__testAPI.xtreamLiveTest.snapshot(),null);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
});
