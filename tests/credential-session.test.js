'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Session=require('../js/credential-session.js');
const Repo=require('../js/catalog-repository.js'),{model}=require('./helpers/idb-model.js');
const make=require('../scripts/generate-synthetic-playlist.js').makePlaylist;
const fixture=()=>({host:'synthetic-host.invalid',user:'fictional-user',pass:'fictional-value'});
const call=(r,m,...args)=>new Promise((resolve,reject)=>r[m](...args,(e,v)=>e?reject(e):resolve(v)));
function clock(){let id=0;const tasks=new Map();return {setTimeout(fn){tasks.set(++id,fn);return id;},clearTimeout(i){tasks.delete(i);},tick(){const list=[...tasks.values()];tasks.clear();list.forEach(fn=>fn());},count(){return tasks.size;}};}

test('session capability and consent are explicit; persistent storage is always unavailable',()=>{
 const s=Session.create(),events=[];
 assert.deepEqual(s.capability(),{session:true,persistent:false});
 s.requestPersistence((code,value)=>events.push([code,value]));
 s.write(fixture(),false,code=>events.push([code]));
 assert.equal(s.read(),null);
 s.write(fixture(),true,(code,scope)=>events.push([code,scope]));
 assert.deepEqual(events,[['CREDENTIAL_PERSISTENCE_UNAVAILABLE',undefined],['CREDENTIAL_CONSENT_REQUIRED'],[null,'session']]);
 const value=s.read();assert.deepEqual(value,fixture());value.pass='changed';
 assert.deepEqual(s.read(),fixture());s.logout();assert.equal(s.read(),null);
 assert.equal(Session.create().read(),null);
});

test('missing, locked, unknown and failing simulated capabilities never enable persistence',()=>{
 for(const [gate,expected] of [
  [null,'unavailable'],[{},'unavailable'],[{probe:done=>done('locked')},'locked'],
  [{probe:done=>done('available')},'available'],[{probe:done=>done('private message')},'unknown']
 ]){
  const s=Session.create({gate});let status,code;
  s.probe((e,v)=>{code=e;status=v;});assert.equal(code,null);assert.equal(status,expected);
  assert.equal(s.capability().persistent,false);
  s.requestPersistence(e=>{code=e;});assert.equal(code,'CREDENTIAL_PERSISTENCE_UNAVAILABLE');
 }
 const s=Session.create({gate:{probe(){throw new Error('fictional-private-error');}}});let error;
 s.probe(e=>{error=e;});assert.equal(error,'CREDENTIAL_FAILED');
 const t=Session.create({gate:{get probe(){throw new Error('fictional-private-error');}}});
 t.probe(e=>{error=e;});assert.equal(error,'CREDENTIAL_FAILED');
});

test('write failure and thrown errors are sanitized, old session remains intact',()=>{
 let answer;const s=Session.create({gate:{confirm:done=>{answer=done;}}});
 s.write(fixture(),true,()=>{});answer(true);let code;
 s.write({host:'other.invalid',user:'other',pass:'value'},true,e=>{code=e;});answer(false);
 assert.equal(code,'CREDENTIAL_FAILED');assert.deepEqual(s.read(),fixture());
 const t=Session.create({gate:{confirm(){throw new Error('fictional-private-error');}}});
 t.write(fixture(),true,e=>{code=e;});assert.equal(code,'CREDENTIAL_FAILED');assert.equal(t.read(),null);
 const u=Session.create({gate:{get confirm(){throw new Error('fictional-private-error');}}});
 u.write(fixture(),true,e=>{code=e;});assert.equal(code,'CREDENTIAL_FAILED');assert.equal(u.read(),null);
});

test('logout and cancel fence stale and duplicate confirmations and do not send secrets to mocks',()=>{
 const callbacks=[],s=Session.create({gate:{confirm(...args){assert.equal(args.length,1);callbacks.push(args[0]);}}});
 const results=[];
 s.write(fixture(),true,(e,v)=>results.push([e,v]));s.logout();
 callbacks[0](true);callbacks[0](false);assert.equal(s.read(),null);
 assert.deepEqual(results,[['CREDENTIAL_CANCELLED',undefined]]);
 s.write(fixture(),true,(e,v)=>results.push([e,v]));s.cancel();callbacks[1](true);
 assert.equal(s.read(),null);assert.deepEqual(results[1],['CREDENTIAL_CANCELLED',undefined]);
 s.write(fixture(),true,(e,v)=>results.push([e,v]));callbacks[0](true);assert.equal(s.read(),null);
 callbacks[2](true);callbacks[2](true);assert.deepEqual(s.read(),fixture());assert.equal(results.length,3);
 s.logout();assert.equal(s.read(),null);
});

test('timeout, concurrent operations and reentrant callbacks fail safely',()=>{
 const timer=clock();let reply;const results=[];
 const s=Session.create({...timer,gate:{confirm(done){reply=done;}}});
 s.write(fixture(),true,e=>{results.push(e);s.write(fixture(),true,busy=>results.push(busy));});
 s.probe(e=>results.push(e));timer.tick();reply(true);
 assert.deepEqual(results,['CREDENTIAL_BUSY','CREDENTIAL_TIMEOUT','CREDENTIAL_BUSY']);
 assert.equal(s.read(),null);assert.equal(timer.count(),0);
});

test('pending probes are cancelled on logout and cannot revive state',()=>{
 let reply;const results=[],s=Session.create({gate:{probe(done){reply=done;}}});
 s.probe((e,v)=>results.push([e,v]));s.logout();reply('available');reply('locked');
 assert.deepEqual(results,[['CREDENTIAL_CANCELLED',undefined]]);assert.equal(s.read(),null);
});

test('timer failures are sanitized and synchronous expiry never calls a stale gate',()=>{
 let invoked=0;const results=[];
 const failed=Session.create({setTimeout(){throw new Error('fictional-private-error');}});
 failed.write(fixture(),true,e=>results.push(e));
 failed.probe(e=>results.push(e));
 assert.deepEqual(results,['CREDENTIAL_FAILED','CREDENTIAL_FAILED']);assert.equal(failed.read(),null);
 const immediate=Session.create({setTimeout(fn){fn();return 1;},clearTimeout(){throw new Error('fictional-private-error');},
  gate:{confirm(){invoked++;}}});
 immediate.write(fixture(),true,e=>results.push(e));
 assert.equal(results[2],'CREDENTIAL_TIMEOUT');assert.equal(invoked,0);assert.equal(immediate.read(),null);
});

test('invalid inputs never leak supplied exceptions',()=>{
 const s=Session.create(),codes=[];
 s.write({get host(){throw new Error('fictional-private-error');}},true,e=>codes.push(e));
 s.write({host:'',user:'x',pass:'x'},true,e=>codes.push(e));
 s.write({host:'x',user:'x',pass:'x'.repeat(4097)},true,e=>codes.push(e));
 assert.deepEqual(codes,['CREDENTIAL_INVALID','CREDENTIAL_INVALID','CREDENTIAL_INVALID']);
});

test('browser loading and session operations never touch storage or platform APIs',()=>{
 let touches=0;const context={setTimeout,clearTimeout};
 for(const name of ['indexedDB','localStorage','tizen','webapis','console'])
  Object.defineProperty(context,name,{get(){touches++;throw new Error('unexpected access');}});
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/credential-session.js'),'utf8'),context);
 const s=context.StreamXCredentialSession.create();s.write(fixture(),true,()=>{});s.logout();
 assert.equal(touches,0);
});

test('isolated credential operations leave M3U catalog and canonical source unchanged',async t=>{
 const db=model(),r=Repo.create({indexedDB:db,keyRange:db.keyRange});t.after(()=>r.close());
 const url='https://streamx-test.invalid/credential-isolation';
 await call(r,'sync',{sourceUrl:url,text:make(20)});
 const before=['appState','catalogMeta','catalogEntries'].map(name=>db.inspect(Repo.DATABASE_NAME,name));
 const s=Session.create({gate:{probe(done){done('locked');},confirm(done){done(false);}}});
 s.probe(()=>{});s.requestPersistence(()=>{});s.write(fixture(),true,()=>{});s.cancel();s.logout();
 assert.deepEqual(['appState','catalogMeta','catalogEntries'].map(name=>db.inspect(Repo.DATABASE_NAME,name)),before);
 assert.equal((await call(r,'getConfiguration',{})).activeUrl,url);
 assert.equal((await call(r,'getActive')).catalog.count,20);
});
