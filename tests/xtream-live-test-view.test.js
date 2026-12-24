'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const View=require('../js/xtream-live-test-view'),Bridge=require('../js/xtream-page-bridge');
const {harness,until}=require('./helpers/app-model');
const fs=require('node:fs'),vm=require('node:vm');

function fixture(count,groups=2){
 const s={sourceId:'synthetic',epoch:1,generation:1,status:'complete',ready:true,delayed:false,pending:[]};
 s.groups=Array.from({length:groups},(_,i)=>({id:'synthetic:live:category:'+i,type:'live',name:'Group '+i}));
 s.titles=Array.from({length:count},(_,i)=>({id:'synthetic:live:'+i,sourceId:'synthetic',type:'live',name:'Title '+i,groupId:s.groups[0].id}));
 s.movieGroups=Array.from({length:groups},(_,i)=>({id:'synthetic:movies:category:'+i,type:'movies',name:'Movie Group '+i}));
 s.movies=Array.from({length:count},(_,i)=>({id:'synthetic:movies:'+i,sourceId:'synthetic',type:'movies',name:'Movie '+i,groupId:s.movieGroups[0].id}));
 s.snapshot=()=>({sourceId:s.sourceId,epoch:s.epoch,generation:s.generation,status:s.status,ready:s.ready});
 function respond(items,opts,cb){
  const page={...s.snapshot(),complete:s.status==='complete',items:items.slice(opts.offset,opts.offset+opts.limit),
   offset:opts.offset,limit:opts.limit,total:items.length,hasMore:opts.offset+opts.limit<items.length};
  if(s.delayed)s.pending.push(()=>cb(page));else cb(page);
 }
 s.listCategories=(type,opts,cb)=>respond(type==='movies'?s.movieGroups:s.groups,opts,cb);
 s.listTitles=(type,opts,cb)=>respond(type==='movies'?s.movies:s.titles,opts,cb);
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
function openTestView(h){
 const open=h.el('xtream-live-test-open');open.focus();open.click();
 const login=h.el('xtream-live-test-login');
 if(!login.classList.contains('hidden')){
  assert.equal(h.context.__testAPI.xtreamCredentials.capability().persistent,false);
  h.el('xtream-live-test-host').value='http://example.invalid';
  h.el('xtream-live-test-user').value='fixture_user_84f';
  h.el('xtream-live-test-pass').value='fixture_pass_84f';
  h.el('xtream-live-test-login-button').click();
  assert.equal(h.context.__testAPI.xtreamCredentials.read().pass,'fixture_pass_84f');
 }
 return h.context.__testAPI.xtreamLiveTest;
}
function rows(root){return root.children.filter(node=>node.tagName==='BUTTON'&&!node.disabled);}

for(const count of [49,50,51,76080])test('global title search is bounded across groups and Back restores its category: '+count,async t=>{
 const source=fixture(count);
 source.titles.forEach((item,i)=>{item.groupId=source.groups[i%2].id;});
 const h=harness({beforeStart(context){
  context.__STREAMX_LIVE_TEST_SWITCH__={enabled:true,source,
   bridge:context.StreamXXtreamPageBridge.create(source,{pageSize:50,groupPageSize:50})};
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 openTestView(h);
 const view=h.context.__testAPI.xtreamLiveTest,input=h.el('xtream-live-test-query');
 const before=h.native.calls.slice();input.value='Title';h.el('xtream-live-test-search').focus();h.el('xtream-live-test-search').click();
 assert.equal(view.snapshot().total,count);assert.equal(view.snapshot().rows.length,Math.min(count,50));
 assert.equal(new Set(view.snapshot().rows.slice(0,2).map(row=>row.groupId)).size,2);
 if(count>50){assert(view.next());assert.equal(view.snapshot().rows.length,Math.min(count-50,50));assert(view.previous());}
 h.key(10009);h.up(10009);
 assert.equal(view.snapshot(),null);assert.equal(h.document.activeElement,h.el('xtream-live-test-live'));
 assert.equal(input.value,'Title');assert.equal(view.active(),true);assert.deepEqual(h.native.calls,before);
 h.el('xtream-live-test-live').click();assert.equal(view.snapshot().total,count);
 h.key(10009);h.up(10009);h.key(10009);h.up(10009);
 assert.equal(view.active(),false);
});

test('search reports empty, partial and stale without exposing old results',async t=>{
 const source=fixture(2);
 const h=harness({beforeStart(context){
  context.__STREAMX_LIVE_TEST_SWITCH__={enabled:true,source,
   bridge:context.StreamXXtreamPageBridge.create(source,{pageSize:50})};
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 openTestView(h);
 const view=h.context.__testAPI.xtreamLiveTest,input=h.el('xtream-live-test-query'),status=h.el('xtream-live-test-status');
 input.value='missing';h.el('xtream-live-test-search').click();
 assert.equal(view.snapshot().rows.length,0);assert.match(status.textContent,/keine Titel/);
 input.focus();input.value='Title';input.emit('input');
 assert.equal(h.document.activeElement,input);assert.equal(view.snapshot(),null);
 source.status='partial';source.generation++;
 h.el('xtream-live-test-search').click();assert.match(status.textContent,/unvollständige Daten/);
 assert.equal(view.snapshot().scopeComplete,false);
 source.epoch++;assert.equal(view.snapshot(),null);assert.match(status.textContent,/Quelle geändert/);
});

test('controller search keeps playback on refresh and restores series search after on-demand details',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,fixture=h.context.__xtreamFixture;
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 const input=h.el('xtream-live-test-query'),list=h.el('xtream-live-test-items');
 input.value='Synthetic';h.el('xtream-live-test-search').focus();h.el('xtream-live-test-search').click();
 let row=rows(list)[0];row.focus();row.click();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:live:0');
 const opens=h.native.calls.filter(call=>call==='open').length;
 fixture.update();h.el('xtream-live-test-refresh').click();
 await until(()=>view.snapshot()&&view.snapshot().generation>1,3000);
 assert.equal(view.snapshot().total,0);
 assert.equal(h.native.calls.filter(call=>call==='open').length,opens);
 input.focus();input.value='Synthetic';input.emit('input');
 h.el('xtream-live-test-series').click();
 assert.equal(view.snapshot().total,53);assert.equal(view.snapshot().rows[0].type,'series');
 const requests=fixture.count();row=rows(list)[0];row.focus();row.click();
 await until(()=>view.snapshot()&&view.snapshot().rows[0].type==='episode',3000);
 assert.equal(fixture.count(),requests+1);
 assert(!h.el('xtream-live-test-group-navigation').classList.contains('hidden'));
 row=rows(list)[0];row.focus();row.click();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:episode:0:1:0');
 assert(view.resumeAfterPlayback());
 const episodeOpens=h.native.calls.filter(call=>call==='open').length;
 assert(view.back());assert.equal(h.document.activeElement.streamxRecord.type,'series');
 assert(h.el('xtream-live-test-group-navigation').classList.contains('hidden'));
 assert(view.back());assert.equal(h.document.activeElement,h.el('xtream-live-test-series'));
 assert.equal(input.value,'Synthetic');assert.equal(h.native.calls.filter(call=>call==='open').length,episodeOpens);
 h.el('xtream-live-test-movies').click();assert.equal(view.snapshot().total,53);
 row=rows(list)[0];row.focus();row.click();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:movies:0');
 assert.equal(fixture.leaked(),false);
});

test('pending searches cannot repaint after cancel, source change or logout',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 const open=h.el('xtream-live-test-open'),input=h.el('xtream-live-test-query'),button=h.el('xtream-live-test-search');
 async function enter(){openTestView(h);await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);}
 await enter();
 const load=controller.load,delayed=[];
 controller.load=(request,callback)=>load(request,(error,result)=>delayed.push(()=>callback(error,result)));
 input.value='Synthetic';button.click();
 assert.match(h.el('xtream-live-test-status').textContent,/lädt/);assert.equal(view.snapshot(),null);
 h.el('xtream-live-test-cancel').click();delayed.shift()();assert.equal(view.snapshot(),null);
 view.back();controller.load=load;await enter();
 controller.load=(request,callback)=>load(request,(error,result)=>delayed.push(()=>callback(error,result)));
 button.click();controller.setSource('other');delayed.shift()();
 assert.equal(view.snapshot(),null);assert.match(h.el('xtream-live-test-status').textContent,/Quelle geändert/);
 view.back();controller.setSource('host-test');controller.load=load;await enter();
 controller.load=(request,callback)=>load(request,(error,result)=>delayed.push(()=>callback(error,result)));
 button.click();h.el('xtream-live-test-logout').click();delayed.shift()();
 assert.equal(view.snapshot(),null);assert.match(h.el('xtream-live-test-status').textContent,/abgemeldet/);
});

test('default-off host login is explicit RAM-only and logout never restores it',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,credentials=h.context.__testAPI.xtreamCredentials;
 const fixture=h.context.__xtreamFixture;
 assert.equal(view.active(),false);assert.equal(credentials.read(),null);
 assert.equal(credentials.capability().persistent,false);assert.equal(fixture.count(),0);
 h.el('xtream-live-test-open').click();
 assert(!h.el('xtream-live-test-login').classList.contains('hidden'));
 assert(h.el('xtream-live-test-content').classList.contains('hidden'));
 assert.equal(h.document.activeElement.id,'xtream-live-test-host');assert.equal(fixture.count(),0);
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 assert.equal(credentials.capability().persistent,false);
 assert.equal(h.el('xtream-live-test-pass').value,'');
 assert.equal(fixture.leaked(),false);assert.equal(fixture.count()>0,true);
 h.el('xtream-live-test-logout').click();
 assert.equal(credentials.read(),null);
 assert(!h.el('xtream-live-test-login').classList.contains('hidden'));
 assert(h.el('xtream-live-test-content').classList.contains('hidden'));
 const requests=fixture.count();
 h.key(10009);h.up(10009);h.el('xtream-live-test-open').click();
 assert.equal(credentials.read(),null);assert.equal(fixture.count(),requests);
 assert(!h.el('xtream-live-test-login').classList.contains('hidden'));
 assert.equal(fixture.leaked(),false);
});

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
 openTestView(h);assert(!h.el('xtream-live-test-view').classList.contains('hidden'));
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
 const open=h.el('xtream-live-test-open');openTestView(h);
 assert.equal(h.context.__testAPI.xtreamLiveTest.active(),true);
 assert.equal(source.pending.length,1);
 h.key(10009);h.up(10009);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
 assert.equal(h.document.activeElement,open);
 source.pending.shift()();
 assert.equal(h.context.__testAPI.xtreamLiveTest.snapshot(),null);
 assert(h.el('xtream-live-test-view').classList.contains('hidden'));
});

test('app controller uses only injected XHR and preserves current page on refresh failure and timeout',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const fixture=h.context.__xtreamFixture,view=h.context.__testAPI.xtreamLiveTest;
 assert.equal(fixture.count(),0);
 assert.equal(fixture.fetchCount(),0);
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 assert.equal(view.snapshot().rows[0].name,'Synthetic Title 0');
 fixture.hold(true);const start=fixture.count();
 h.el('xtream-live-test-refresh').click();
 h.el('xtream-live-test-next').click();
 assert.equal(view.snapshot().rows[0].name,'Synthetic Title 50');
 fixture.completeFrom(start,true);
 assert.match(h.el('xtream-live-test-status').textContent,/bisherige Daten bleiben/);
 assert.equal(view.snapshot().rows[0].name,'Synthetic Title 50');
 h.el('xtream-live-test-refresh').click();
 await until(()=>/bisherige Daten bleiben/.test(h.el('xtream-live-test-status').textContent),3000);
 assert.equal(view.snapshot().rows[0].name,'Synthetic Title 50');
 fixture.hold(false);fixture.update();
 h.el('xtream-live-test-refresh').click();
 await until(()=>view.snapshot()&&view.snapshot().rows[0].name==='Updated Title 50',3000);
 fixture.hold(true);fixture.deferAbort(true);
 const old=fixture.count();
 h.el('xtream-live-test-refresh').click();h.el('xtream-live-test-cancel').click();
 assert.equal(view.snapshot(),null);
 assert.match(h.el('xtream-live-test-status').textContent,/abgebrochen/);
 fixture.completeFrom(old,false);
 assert.equal(view.snapshot(),null);
 h.key(10009);h.up(10009);
 assert.equal(view.active(),false);
});

test('app controller is not constructed without injected XHR factory',async t=>{
 const h=harness({beforeStart(context){
  context.__STREAMX_LIVE_TEST_SWITCH__={enabled:true,transport:{credentials:{}}};
 }});
 t.after(()=>h.close());await h.settle();
 assert(h.el('xtream-live-test-open').classList.contains('hidden'));
 assert.equal(h.context.__testAPI.xtreamLiveTest,null);
});

test('explicit synthetic play uses the existing player and fences delayed resolves',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 const open=h.el('xtream-live-test-open');openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 const items=h.el('xtream-live-test-items'),first=rows(items)[0],selected=h.state.selected;
 const resolve=controller.resolvePlay,delayed=[];
 controller.resolvePlay=(ref,cb)=>resolve(ref,(error,result)=>delayed.push(()=>cb(error,result)));
 first.focus();first.click();assert.equal(h.native.calls.filter(x=>x==='open').length,0);
 h.el('xtream-live-test-next').click();delayed.shift()();
 assert.equal(h.native.calls.filter(x=>x==='open').length,0);
 h.el('xtream-live-test-prev').click();
 const row=rows(items)[0];row.focus();row.click();delayed.shift()();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:live:0');
 assert.equal(h.state.selected,selected);
 assert.equal(h.document.activeElement,row);
 const opened=h.native.calls.filter(x=>x==='open').length;
 h.el('xtream-live-test-refresh').click();
 await until(()=>view.snapshot()&&view.snapshot().generation>1,3000);
 assert.equal(h.native.calls.filter(x=>x==='open').length,opened);
 const second=rows(items)[1];second.focus();second.click();delayed.shift()();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:live:1');
 assert.equal(h.native.calls.filter(x=>x==='open').length,opened+1);
 const third=rows(items)[2];third.focus();third.click();
 controller.setSource('other');delayed.shift()();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:live:1');
 h.el('xtream-live-test-logout').click();
 assert.equal(h.context.__testAPI.player.entry(),null);
 assert.equal(h.state.selected,selected);
});

test('playback failures are sanitized and late play after logout or Back is ignored',async t=>{
 const h=harness({avplay:{openError:'NotSupportedError'},beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 const open=h.el('xtream-live-test-open');openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 const items=h.el('xtream-live-test-items'),row=rows(items)[0];
 row.focus();row.click();
 assert.match(h.el('xtream-live-test-status').textContent,/Wiedergabe nicht verfügbar/);
 assert(!h.document.body.textContent.includes('fixture_pass_84f'));
 const resolve=controller.resolvePlay,delayed=[];
 controller.resolvePlay=(ref,cb)=>resolve(ref,(error,result)=>delayed.push(()=>cb(error,result)));
 row.focus();row.click();
 const calls=h.native.calls.filter(x=>x==='open').length;
 view.back();delayed.shift()();
 assert.equal(h.native.calls.filter(x=>x==='open').length,calls);
 openTestView(h);await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 const again=rows(items)[0];again.focus();again.click();
 h.el('xtream-live-test-logout').click();delayed.shift()();
 assert.equal(h.native.calls.filter(x=>x==='open').length,calls);
});

test('partial Live scope never invokes the play resolver',async t=>{
 const source=fixture(1);source.status='partial';
 const {h,root,status,bridge}=await setup(t,source);
 let resolves=0,plays=0;
 const controller={connect(cb){cb({status:'partial'});},cancel(){},resolvePlay(){resolves++;}};
 const view=View.create({enabled:true,bridge,source,controller,document:h.document,root,status,
  virtualList:h.context.StreamXVirtualList,play(){plays++;}});
 h.el('search-btn').focus();view.enter();
 const row=rows(root)[0];row.focus();row.click();
 assert.equal(resolves,0);assert.equal(plays,0);assert.match(status.textContent,/gesperrt/);
});

test('movies use bounded bridge pages, explicit VOD lookup and validated format with isolated focus return',async t=>{
 const source=fixture(51,51),{h,root,status,bridge}=await setup(t,source);
 const liveButton=h.document.createElement('button'),moviesButton=h.document.createElement('button');
 const heading=h.document.createElement('h2'),calls=[],played=[];
 const controller={
  connect(cb){cb({status:'complete'});},cancel(){},
  resolvePlay(ref,cb){calls.push(ref);cb(null,{type:ref.type,stableId:ref.stableId,format:'mkv',url:'https://synthetic.invalid/movie/fictional'});},
  refresh(type,cb){calls.push({refresh:type});cb(null,{status:'complete'});}
 };
 const view=View.create({enabled:true,bridge,source,controller,document:h.document,root,status,heading,
  liveButton,moviesButton,virtualList:h.context.StreamXVirtualList,play(row,result){played.push({row,result});view.suspendForPlayback();}});
 h.el('search-btn').focus();view.enter();
 assert.equal(view.snapshot().type,'live');
 assert.equal(view.selectType('movies'),true);
 assert.equal(view.snapshot().type,'movies');assert.equal(view.snapshot().rows.length,50);
 assert.equal(view.snapshot().groups.length,50);assert.equal(heading.textContent,'Xtream Filme – Hosttest');
 assert.equal(moviesButton.getAttribute('aria-pressed'),'true');
 assert.equal(view.next(),true);assert.equal(view.snapshot().rows.length,1);
 assert.equal(h.document.activeElement.streamxRecord.name,'Movie 50');
 view.previous();const row=rows(root)[0];
 assert.equal(row.streamxRecord.type,'movies');assert.equal(view.snapshot().rows.indexOf(row.streamxRecord),0);
 assert(row.listeners.some(listener=>listener.type==='click'));
 row.focus();assert.equal(h.document.activeElement,row);row.listeners.find(listener=>listener.type==='click').fn({target:row});
 assert.equal(calls.length,1,status.textContent+' / '+JSON.stringify(view.snapshot()));
 assert.equal(calls[0].type,'movies');assert.equal(played[0].row.type,'movies');assert.equal(played[0].result.format,'mkv');
 assert.equal(view.visible(),false);assert.equal(root.classList.contains('hidden'),true);
 assert.equal(view.resumeAfterPlayback(),true);assert.equal(view.visible(),true);assert.equal(h.document.activeElement.streamxRecord.stableId,'synthetic:movies:0');
 const successfulPlays=played.length;
 controller.resolvePlay=(ref,cb)=>cb(null,{type:ref.type,stableId:ref.stableId,format:'exe',url:'https://synthetic.invalid/movie/fictional'});
 const invalidRow=rows(root)[0];invalidRow.focus();
 invalidRow.listeners.find(listener=>listener.type==='click').fn({target:invalidRow});
 assert.equal(played.length,successfulPlays);assert.match(status.textContent,/Wiedergabe nicht verfügbar/);
});

test('host credential leak probe parses complete URL origin and credential path components',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 const probe=h.context.__xtreamFixture.probe;
 assert.equal(probe('https://example.invalid.evil/movie/no-secrets/1.mkv'),false);
 assert.equal(probe('https://example.invalid.evil/movie/fixture_user_84f/fixture_pass_84f/1.mkv'),true);
 assert.equal(probe('http://example.invalid/movie/fixture_user_84f/fixture_pass_84f/1.mkv'),true);
 assert.equal(probe('{"pass":"fixture_pass_84f"}'),true);
});

test('series details load on demand with bounded seasons and episodes, explicit play and Back restore',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,fixture=h.context.__xtreamFixture;
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 const requests=fixture.count();
 assert(view.selectType('series'));assert.equal(view.snapshot().rows[0].name,'Synthetic Series 0');
 assert.equal(fixture.count(),requests);
 const list=h.el('xtream-live-test-items');
 let row=rows(list)[0];row.focus();row.click();
 await until(()=>view.snapshot()&&view.snapshot().rows[0]&&view.snapshot().rows[0].type==='episode',3000);
 assert.equal(fixture.count(),requests+1);
 assert.equal(view.snapshot().groups.length,2);assert.equal(view.snapshot().rows.length,50);
 assert.equal(view.snapshot().groups[0].id,'host-test:season:0:1');
 assert.equal(view.snapshot().rows[0].stableId,'host-test:episode:0:1:0');
 assert(view.next());assert.equal(view.snapshot().rows.length,1);
 assert.equal(h.document.activeElement.streamxRecord.name,'Synthetic Episode 50');
 assert(view.previous());assert(view.selectGroup('host-test:season:0:2'));
 row=rows(list)[0];assert.equal(row.streamxRecord.name,'Synthetic Episode 51');row.focus();row.click();
 assert.equal(h.context.__testAPI.player.entry().stableId,'host-test:episode:0:2:51');
 assert.equal(h.context.__testAPI.player.entry().format,'mkv');
 assert.equal(view.visible(),false);
 assert(view.resumeAfterPlayback());assert.equal(h.document.activeElement.streamxRecord.stableId,'host-test:episode:0:2:51');
 assert(view.back());assert.equal(view.snapshot().rows[0].name,'Synthetic Series 0');
 assert.equal(h.document.activeElement.streamxRecord.stableId,'host-test:series:0');
 assert.equal(fixture.leaked(),false);
});

test('series detail Back, partial data, source change and cancel fence stale callbacks',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 view.selectType('series');
 const list=h.el('xtream-live-test-items'),original=controller.listEpisodes,pending=[];
 controller.listEpisodes=(id,cb)=>pending.push(cb);
 let row=rows(list)[0];row.focus();row.click();assert(view.back());
 pending.shift()({status:'complete',complete:true,...controller.snapshot(),seasons:[],items:[]});
 assert.equal(view.snapshot().rows[0].name,'Synthetic Series 0');
 row=rows(list)[0];row.focus();row.click();
 pending.shift()({...controller.snapshot(),status:'partial',complete:false,seasons:[],items:[]});
 assert.match(h.el('xtream-live-test-status').textContent,/unvollständige/);
 row.focus();row.click();controller.setSource('other');
 pending.shift()({status:'complete',complete:true,seasons:[],items:[]});
 assert.equal(view.snapshot(),null);
 controller.listEpisodes=original;
});

test('season windows are capped at 50 and delayed episode play is fenced on area change',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 view.selectType('series');
 const seriesId='host-test:series:0',scope=controller.snapshot();
 const seasons=Array.from({length:51},(_,i)=>({id:'host-test:season:0:'+i,seriesId,name:'Season '+i}));
 const episodes=seasons.map((season,i)=>({id:'host-test:episode:0:'+i+':'+i,sourceId:'host-test',
  type:'episode',seriesId,seasonId:season.id,name:'Episode '+i}));
 controller.listEpisodes=(id,cb)=>cb({...scope,status:'complete',complete:true,seasons,items:episodes});
 let row=rows(h.el('xtream-live-test-items'))[0];row.focus();row.click();
 assert.equal(view.snapshot().groups.length,50);assert(view.groupsNext());assert.equal(view.snapshot().groups.length,1);
 assert(view.selectGroup(seasons[50].id));assert.equal(view.snapshot().rows[0].name,'Episode 50');
 const pending=[];
 controller.resolvePlay=(ref,cb)=>pending.push(()=>cb(null,{type:'episode',stableId:ref.stableId,format:'mp4',url:'https://synthetic.invalid/episode'}));
 row=rows(h.el('xtream-live-test-items'))[0];row.focus();row.click();
 const before=h.native.calls.filter(call=>call==='open').length;
 assert(view.selectType('movies'));pending.shift()();
 assert.equal(h.native.calls.filter(call=>call==='open').length,before);
});

test('cancel aborts a pending series detail and late transport completion cannot restore the hierarchy',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const view=h.context.__testAPI.xtreamLiveTest,fixture=h.context.__xtreamFixture,controller=h.context.__testAPI.xtreamController;
 openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 view.selectType('series');fixture.hold(true);fixture.deferAbort(true);
 const start=fixture.count(),row=rows(h.el('xtream-live-test-items'))[0];row.focus();row.click();
 assert.equal(controller.activeTransportRequests(),1);
 h.el('xtream-live-test-cancel').click();assert.equal(view.snapshot(),null);
 assert.equal(controller.activeTransportRequests(),1);
 fixture.completeFrom(start,false);assert.equal(controller.activeTransportRequests(),0);
 assert.equal(view.snapshot(),null);
});

test('duplicate logout waits for the first result and remains fenced across Back and re-entry',async t=>{
 const source=fixture(1),{h,root,status,bridge}=await setup(t,source);
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const controls=h.document.createElement('div'),items=h.document.createElement('div');
 const refresh=h.document.createElement('button'),cancel=h.document.createElement('button'),logout=h.document.createElement('button');
 controls.appendChild(refresh);controls.appendChild(cancel);controls.appendChild(logout);
 root.appendChild(controls);root.appendChild(items);
 let pending,attempts=0;
 const controller={
  connect(cb){cb({status:'complete'});},cancel(){},
  logout(cb){attempts++;if(attempts===1||attempts===2)pending=cb;else if(attempts===3)throw Error('synthetic');else cb({status:'error'});}
 };
 const view=View.create({enabled:true,bridge,source,controller,document:h.document,root,listRoot:items,status,
  refreshButton:refresh,cancelButton:cancel,logoutButton:logout,virtualList:h.context.StreamXVirtualList});
 h.el('search-btn').focus();view.enter();
 logout.click();logout.click();
 assert.equal(attempts,1);
 assert.match(status.textContent,/meldet ab/);
 pending({loggedOut:true});pending({loggedOut:false});
 assert.match(status.textContent,/abgemeldet/);
 logout.click();assert.equal(attempts,2);
 view.back();view.enter();logout.click();
 assert.equal(attempts,2);
 const before=status.textContent;
 pending({loggedOut:true});
 assert.equal(status.textContent,before);
 logout.click();assert.equal(attempts,3);
 assert.match(status.textContent,/Abmeldung fehlgeschlagen/);
 logout.click();assert.equal(attempts,4);
 assert.match(status.textContent,/Abmeldung fehlgeschlagen/);
});

test('controller Back and logout fence late replies across re-entry and retain terminal transport slots',async t=>{
 const h=harness({beforeStart(context){
  vm.runInContext(fs.readFileSync('scripts/xtream-live-controller-fixture.js','utf8'),context);
 }});
 t.after(()=>h.close());await h.settle();
 if(!h.el('settings').classList.contains('hidden')){h.key(10009);h.up(10009);}
 const fixture=h.context.__xtreamFixture,view=h.context.__testAPI.xtreamLiveTest,controller=h.context.__testAPI.xtreamController;
 const open=h.el('xtream-live-test-open');openTestView(h);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 fixture.hold(true);fixture.deferAbort(true);const old=fixture.count();
 h.el('xtream-live-test-refresh').click();
 h.el('xtream-live-test-refresh').click();
 assert.equal(fixture.count(),old+2,'repeated refresh must not replace active operation');
 h.key(10009);h.up(10009);
 assert.equal(controller.activeTransportRequests(),2);
 openTestView(h);
 assert.equal(h.document.activeElement.id,'xtream-live-test-view');
 h.key(40);h.up(40);assert.equal(h.document.activeElement.id,'xtream-live-test-cancel');
 h.key(37);h.up(37);assert.equal(h.document.activeElement.id,'xtream-live-test-refresh');
 h.key(38);h.up(38);assert.equal(h.document.activeElement.id,'xtream-live-test-close');
 fixture.completeRange(old,old+2,false);
 assert.equal(controller.activeTransportRequests(),1);
 fixture.hold(false);fixture.deferAbort(false);
 fixture.completeRange(old+2,old+3,false);
 await until(()=>view.snapshot()&&view.snapshot().rows.length===50,3000);
 assert.equal(h.document.activeElement.id,'xtream-live-test-close');
 fixture.hold(true);fixture.deferAbort(true);const pending=fixture.count();
 h.el('xtream-live-test-refresh').click();h.el('xtream-live-test-logout').click();
 assert.match(h.el('xtream-live-test-status').textContent,/abgemeldet/);
 assert.equal(controller.activeTransportRequests(),2);
 h.key(10009);h.up(10009);open.focus();open.click();
 assert(!h.el('xtream-live-test-login').classList.contains('hidden'));
 assert.equal(h.context.__testAPI.xtreamCredentials.read(),null);
 assert.match(h.el('xtream-live-test-status').textContent,/RAM-Sitzung/);
 fixture.completeFrom(pending,false);
 assert.equal(controller.activeTransportRequests(),0);
 assert.equal(view.snapshot(),null);
});
