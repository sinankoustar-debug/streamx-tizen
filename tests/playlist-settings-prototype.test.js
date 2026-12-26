'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const prototype=require('./helpers/playlist-settings-prototype');
const old='https://streamx-test.invalid/old',current='https://streamx-test.invalid/current';
function memory(){let value=null;return {read(){return value;},write(v){value=v;},raw(){return value;},set(v){value=v;}};}

test('prototype parses as ES5',()=>{
 const filename=require.resolve('./helpers/playlist-settings-prototype');
 const result=cp.spawnSync(process.execPath,['--expose-internals','-e',"require('internal/deps/acorn/acorn/dist/acorn').parse(require('fs').readFileSync(process.argv[1],'utf8'),{ecmaVersion:5})",filename]);
 assert.equal(result.status,0,String(result.stderr));
});
test('absence, authoritative committed migration, removal and restart remain distinct',()=>{
 const store=memory(),first=prototype.create(store);
 assert.deepEqual(first.read(),{state:'absent'});
 store.set('{"version":1,"state":"absent"}');assert.deepEqual(first.read(),{state:'absent'});
 assert.deepEqual(first.committed(current),{ok:true});
 assert.deepEqual(prototype.create(store).read(),{state:'committed',url:current});
 assert.deepEqual(first.removed(),{ok:true});
 assert.deepEqual(prototype.create(store).read(),{state:'removed'});
 assert.deepEqual(JSON.parse(store.raw()),{version:1,state:'removed'});
});
test('migration uses only caller-supplied committed source, never stale mirror or failed candidate',()=>{
 const store=memory(),settings=prototype.create(store);
 store.set(JSON.stringify({version:1,state:'committed',url:old}));
 const authoritative=current,failedCandidate='https://streamx-test.invalid/failed';
 function afterImport(committed,source){if(committed)settings.committed(source);}
 afterImport(false,failedCandidate);
 assert.deepEqual(settings.read(),{state:'committed',url:old});
 assert.deepEqual(settings.committed(authoritative),{ok:true});
 assert.deepEqual(settings.read(),{state:'committed',url:current});
 assert.deepEqual(JSON.parse(store.raw()),{version:1,state:'committed',url:current});
});
test('invalid input or records fail closed without writes',()=>{
 const store=memory(),settings=prototype.create(store);
 for(const raw of ['','{','null','[]','{"version":2,"state":"removed"}','{"version":1,"state":"absent","url":"x"}','{"version":1,"state":"removed","url":"x"}','{"version":1,"state":"committed","url":""}','{"version":1,"state":"committed","url":"a\\nb"}']){
  store.set(raw);assert.deepEqual(settings.read(),{error:'INVALID_RECORD'});
 }
 store.set(null);
 for(const value of [null,'','  ','a\nb',3])assert.deepEqual(settings.committed(value),{error:'INVALID_SOURCE'});
 assert.equal(store.raw(),null);
});
test('storage failures report fixed errors without exception text or secrets',()=>{
 const secret='synthetic-sensitive-error',settings=prototype.create({read(){throw Error(secret);},write(){throw Error(secret);}});
 assert.deepEqual(settings.read(),{error:'READ_FAILED'});
 assert.deepEqual(settings.committed(current),{error:'WRITE_FAILED'});
 assert.deepEqual(settings.removed(),{error:'WRITE_FAILED'});
});
test('a write exception cannot prove that the adapter did not change',()=>{
 const store=memory(),settings=prototype.create({read:store.read,write(v){store.write(v);throw Error('synthetic-sensitive-error');}});
 assert.deepEqual(settings.committed(current),{error:'WRITE_FAILED'});
 assert.deepEqual(settings.read(),{state:'committed',url:current});
});
test('conflicting writers demonstrate last write wins, not ordering or lock',()=>{
 const store=memory(),a=prototype.create(store),b=prototype.create(store);
 assert.deepEqual(a.committed(current),{ok:true});assert.deepEqual(b.removed(),{ok:true});
 assert.deepEqual(prototype.create(store).read(),{state:'removed'});
 assert.deepEqual(a.committed(old),{ok:true});
 assert.deepEqual(prototype.create(store).read(),{state:'committed',url:old});
});
