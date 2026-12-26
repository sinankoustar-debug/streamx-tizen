'use strict';
// Design-only state model; no browser storage, real credentials or production recovery.
const test=require('node:test'),assert=require('node:assert/strict');

function prepare(state) {
  if (!state.lockHeld || state.foreignLease || state.syncActive ||
      !state.mirror || state.mirror!==state.source || !state.snapshotKnown ||
      state.journalWriteFails || state.journalReadbackFails) return false;
  state.journal={phase:'prepared',preferences:state.preferences};
  return true;
}
function requestDelete(state) {
  assert.equal(state.journal.phase,'prepared');
  state.journal.phase='pending';
}
function terminal(state,event) {
  assert.equal(state.journal.phase,'pending');
  if(event==='success') state.journal.phase='deleted';
  else if(event==='error') state.journal.phase='failed';
  else assert.equal(event,'blocked');
}
function recover(state) {
  if(state.journal.phase!=='deleted' || state.restoreFails ||
     state.probeFails || state.mirror!==state.source) return false;
  state.restored={source:state.mirror,preferences:state.journal.preferences};
  state.journal.phase='verified';
  return true;
}
function initial() {
  return {lockHeld:true,foreignLease:false,syncActive:false,source:'source-A',
    mirror:'source-A',snapshotKnown:true,preferences:7};
}

test('model refuses missing or stale mirror, unknown snapshot and failed journal persistence',()=>{
  for(const change of [
    {mirror:null},{mirror:'source-B'},{snapshotKnown:false},
    {journalWriteFails:true},{journalReadbackFails:true},
    {lockHeld:false},{foreignLease:true},{syncActive:true}
  ]) {
    const state=Object.assign(initial(),change);
    assert.equal(prepare(state),false);
    assert.equal(state.journal,undefined);
  }
});

test('model journal contains only approved non-source fields',()=>{
  const state=initial();
  assert.equal(prepare(state),true);
  assert.deepEqual(state.journal,{phase:'prepared',preferences:7});
  assert.equal(JSON.stringify(state.journal).includes(state.source),false);
});

test('model blocked and restart remain fenced until a hypothetical confirmed success',()=>{
  const state=initial();prepare(state);requestDelete(state);
  terminal(state,'blocked');
  const restarted=Object.assign({},state,{journal:Object.assign({},state.journal)});
  assert.equal(recover(restarted),false);
  terminal(restarted,'success');
  assert.equal(recover(restarted),true);
  assert.deepEqual(restarted.restored,{source:'source-A',preferences:7});
  assert.equal(restarted.journal.phase,'verified');
});

test('model fails closed on terminal error, restore quota, probe quota or changed mirror',()=>{
  const failed=initial();prepare(failed);requestDelete(failed);terminal(failed,'error');
  assert.equal(recover(failed),false);
  for(const change of [{restoreFails:true},{probeFails:true},{mirror:'source-B'}]) {
    const state=initial();prepare(state);requestDelete(state);terminal(state,'success');
    Object.assign(state,change);
    assert.equal(recover(state),false);
    assert.equal(state.journal.phase,'deleted');
  }
});

test('model illustrates why read then write is not an exclusive localStorage lock',()=>{
  let lock=null;
  const aObserved=lock,bObserved=lock;
  assert.equal(aObserved,null);assert.equal(bObserved,null);
  if(aObserved===null) lock='A';
  const aBelievesHeld=lock==='A';
  if(bObserved===null) lock='B';
  const bBelievesHeld=lock==='B';
  assert.equal(aBelievesHeld && bBelievesHeld,true);
});

test('model shows lost durable journal makes a pending delete indistinguishable from normal startup',()=>{
  const state=initial();prepare(state);requestDelete(state);
  const restarted={journal:undefined};
  assert.equal(restarted.journal,undefined);
  assert.equal(state.journal.phase,'pending');
});
