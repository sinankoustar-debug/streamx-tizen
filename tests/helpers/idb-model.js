'use strict';
// Dependency-free IDB-1 API model, NOT a browser database or crash simulator.
// Transactions serialize conservatively, requests clone values, aborted overlays
// never commit, and new requests are allowed only at creation/request callbacks.
const clone = value => value === undefined ? undefined : structuredClone(value);
const key = value => JSON.stringify(value);
function cmp(a,b) {
  const rank = v => typeof v === 'number' ? 0 : v instanceof Date ? 1 :
    typeof v === 'string' ? 2 : Array.isArray(v) ? 4 : 3;
  const difference=rank(a)-rank(b);if(difference)return difference;
  if (Array.isArray(a)) { for(let i=0;i<Math.min(a.length,b.length);i++){const c=cmp(a[i],b[i]);if(c)return c;} return a.length-b.length; }
  return a < b ? -1 : a > b ? 1 : 0;
}
function getPath(value,p) { if(Array.isArray(p)){const a=p.map(k=>value[k]);return a.some(k=>k===undefined)?undefined:a;}return value[p]; }
function named(name) { return Object.assign(new Error('synthetic IDB model error'),{name}); }
const keyRange = {
  bound(lower,upper,lowerOpen=false,upperOpen=false){if(cmp(lower,upper)>0||(cmp(lower,upper)===0&&(lowerOpen||upperOpen)))throw named('DataError');return {lower,upper,lowerOpen,upperOpen};},
  only(value){return this.bound(value,value);},
  lowerBound(lower,lowerOpen=false){return {lower,upper:undefined,lowerOpen,upperOpen:false};}
};
function includes(r,k){return !r || ((cmp(k,r.lower)>0 || (!r.lowerOpen && cmp(k,r.lower)===0)) && (r.upper===undefined || cmp(k,r.upper)<0 || (!r.upperOpen && cmp(k,r.upper)===0)));}
function names(values){return Object.assign(values,{contains(v){return this.indexOf(v)>=0;}});}
function model(options={}) {
  const databases=new Map(), queue=[]; let busy=false;
  const metrics={transactions:0,commits:0,aborts:0,requests:0,maxWriteRecords:0,cursorVisits:0,cursorVisitsByStore:{},readObjectsByStore:{catalogMeta:0,catalogEntries:0,appState:0},serializedBytes:0,bulkRequests:0,bulkRecords:0,maxBulkRecords:0};
  const factory={keyRange,metrics,onRequest:null,delayRequest:null,beforeCommit:null,afterCommit:null,openFault:null,blocked:false};
  function pump(){if(busy||!queue.length)return;busy=true;const tx=queue.shift();tx.started=true;tx.pump();}
  function transaction(db,storeNames,mode,upgrade,done){
    const tx={db,mode,error:null,started:false,finished:false,allowed:true,pending:[],changes:new Map(),unique:new Map(),oncomplete:null,onabort:null,onerror:null};
    metrics.transactions++;
    queueMicrotask(()=>{tx.allowed=false;});
    function changes(name){if(!tx.changes.has(name))tx.changes.set(name,new Map());return tx.changes.get(name);}
    function read(name,k){const overlay=changes(name),s=db.stores.get(name);return overlay.has(key(k))?overlay.get(key(k)):s.rows.get(key(k));}
    function rows(name){const result=new Map(db.stores.get(name).rows);for(const [k,v]of changes(name)){if(v===undefined)result.delete(k);else result.set(k,v);}return result;}
    function finish(aborted){
      if(tx.finished)return;tx.finished=true;
      const queued=queue.indexOf(tx);if(queued>=0)queue.splice(queued,1);
      queueMicrotask(()=>{
       if(aborted){metrics.aborts++;if(tx.onabort)tx.onabort({target:tx});}
       else {metrics.commits++;if(tx.oncomplete)tx.oncomplete({target:tx});}
       if(tx.started)busy=false;if(done)done(aborted);pump();
      });
    }
    function updateIdentity(s,record,delta){
      if(!s.identityCounts||!record)return;
      const prefix=record.stableId.slice(0,record.stableId.lastIndexOf(':')+1),k=key([record.catalogId,prefix]);
      const n=(s.identityCounts.get(k)||0)+delta;if(n)s.identityCounts.set(k,n);else s.identityCounts.delete(k);
    }
    tx.commit=()=>{
      if(tx.finished)return;
      const fault=factory.beforeCommit&&factory.beforeCommit(tx);
      if(fault){tx.error=named(fault);finish(true);return;}
      let written=0;
      for(const [name,overlay]of tx.changes){
        const s=db.stores.get(name);
        for(const [k,v]of overlay){
          const prior=s.rows.get(k);updateIdentity(s,prior,-1);updateIdentity(s,v,1);
          for(const [indexName,index]of s.indexes){if(!index.unique)continue;const map=s.unique.get(indexName);if(prior){const p=getPath(prior,index.keyPath);if(p!==undefined)map.delete(key(p));}if(v){const next=getPath(v,index.keyPath);if(next!==undefined)map.set(key(next),getPath(v,s.keyPath));}}
          if(v===undefined)s.rows.delete(k);else s.rows.set(k,v);
          s.cache.clear();
          if(name==='catalogEntries'&&v)written++;
        }
      }
      metrics.maxWriteRecords=Math.max(metrics.maxWriteRecords,written);
      tx.committed=true;
      if(factory.afterCommit)factory.afterCommit(tx);
      finish(false);
    };
    tx.abort=()=>{if(tx.finished||tx.committed)throw named('InvalidStateError');tx.error=tx.error||named('AbortError');finish(true);};
    function enqueue(work,request){
      if(tx.finished||!tx.allowed)throw named('TransactionInactiveError');
      const req=request||{onsuccess:null,onerror:null,result:undefined,error:null};
      tx.pending.push({work,req});if(tx.started)queueMicrotask(tx.pump);return req;
    }
    tx.pump=()=>{
      if(tx.finished||tx.dispatching)return;
      if(!tx.pending.length){if(!tx.commitQueued){tx.commitQueued=true;queueMicrotask(()=>{tx.commitQueued=false;if(!tx.finished&&!tx.pending.length)tx.commit();else tx.pump();});}return;}
      if(tx.dispatching)return;tx.dispatching=true;
      const {work,req}=tx.pending.shift();
      const dispatch=()=>{
        if(tx.finished){tx.dispatching=false;return;}
        tx.allowed=true;
        try {metrics.requests++;req.result=work();if(req.onsuccess)req.onsuccess({target:req});}
        catch(e){req.error=e;if(req.onerror)req.onerror({target:req});if(!tx.finished&&tx.onerror)tx.onerror({target:req});tx.error=e;if(!tx.finished)tx.abort();}
        finally{tx.allowed=false;tx.dispatching=false;if(!tx.finished)tx.pump();}
      };
      const delay=factory.delayRequest&&factory.delayRequest(req);
      if(delay>0)setTimeout(dispatch,delay);else queueMicrotask(dispatch);
    };
    function source(name,indexName){
      const schema=db.stores.get(name),spec=indexName&&schema.indexes.get(indexName);
      if(indexName&&!spec)throw named('NotFoundError');
      function recordKey(v){return spec?getPath(v,spec.keyPath):getPath(v,schema.keyPath);}
      function list(r){
        const cacheKey=indexName||'primary';let result=!changes(name).size&&schema.cache.get(cacheKey);
        if(!result){
          result=[];
          const values=changes(name).size?rows(name).values():schema.rows.values();
          for(const value of values){if(value===undefined)continue;const k=recordKey(value);if(k!==undefined)result.push({k,pk:getPath(value,schema.keyPath)});}
          result.sort((a,b)=>cmp(a.k,b.k)||cmp(a.pk,b.pk));
          if(!changes(name).size)schema.cache.set(cacheKey,result);
        }
        function bound(value,open,upper){let lo=0,hi=result.length;while(lo<hi){const mid=(lo+hi)>>1,c=cmp(result[mid].k,value);if(c<0||(c===0&&(upper?!open:open)))lo=mid+1;else hi=mid;}return lo;}
        return {all:result,start:r?bound(r.lower,!!r.lowerOpen,false):0,end:r&&r.upper!==undefined?bound(r.upper,!!r.upperOpen,true):result.length};
      }
      function fault(method,k,value){const f=factory.onRequest&&factory.onRequest({store:name,method,key:clone(k),value:clone(value)},tx);if(f)throw named(f);}
      const store={keyPath:spec?spec.keyPath:schema.keyPath,unique:spec?spec.unique:undefined,indexNames:names([...schema.indexes.keys()]),
        createIndex(n,p,o){schema.indexes.set(n,{keyPath:p,unique:!!o.unique});if(o.unique)schema.unique.set(n,new Map());if(n==='byIdentity')schema.identityCounts=new Map();return source(name,n);},
        index(n){return source(name,n);},
        get(k){return enqueue(()=>{fault('get',k);let value;if(!spec)value=clone(read(name,k));else{const view=list(keyRange.only(k)),found=view.all[view.start];value=view.start<view.end?clone(read(name,found.pk)):undefined;}if(value!==undefined)metrics.readObjectsByStore[name]=(metrics.readObjectsByStore[name]||0)+1;return value;});},
        count(r){return enqueue(()=>{
          fault('count',r);
          if(r!==undefined && (!r || r.lower===undefined))r=keyRange.only(r);
          if(indexName==='byIdentity'&&r&&r.lower[0]===r.upper[0]&&r.upper[1]===r.lower[1]+'\uffff'){
            const [id,prefix]=r.lower;let n=schema.identityCounts.get(key([id,prefix]))||0;
            for(const [k,v]of changes(name)){const old=schema.rows.get(k);if(old&&old.catalogId===id&&old.stableId.startsWith(prefix))n--;if(v&&v.catalogId===id&&v.stableId.startsWith(prefix))n++;}
            return n;
          }
          const view=list(r);return view.end-view.start;
        });},
        clear(){return enqueue(()=>{if(mode!=='readwrite')throw named('ReadOnlyError');fault('clear');for(const k of rows(name).keys())changes(name).set(k,undefined);});},
        add(v){return write(v,true);},put(v){return write(v,false);},
        delete(k){return enqueue(()=>{if(mode!=='readwrite'&&!upgrade)throw named('ReadOnlyError');fault('delete',k);
          if(options.rangeKeys && k && k.lower!==undefined){
            const view=list(k);
            for(let i=view.start;i<view.end;i++)changes(name).set(key(view.all[i].pk),undefined);
          }else changes(name).set(key(k),undefined);});},
        openCursor(r,direction){
          const req={onsuccess:null,onerror:null,result:undefined,error:null};let selected=null,position=0;
          function step(){
            fault('openCursor',r);if(selected===null){selected=list(r);position=direction==='prev'?selected.end-1:selected.start;}
            if(position>=selected.end||position<selected.start)return null;
            const item=selected.all[position];position+=direction==='prev'?-1:1;metrics.cursorVisits++;metrics.cursorVisitsByStore[name]=(metrics.cursorVisitsByStore[name]||0)+1;
            metrics.readObjectsByStore[name]=(metrics.readObjectsByStore[name]||0)+1;
            return {key:clone(item.k),primaryKey:clone(item.pk),value:clone(read(name,item.pk)),
              continue(){enqueue(step,req);},delete(){return storeForPrimary().delete(item.pk);}};
          }
          function storeForPrimary(){return source(name);}
          return enqueue(step,req);
        }
      };
      // Opt-in IDB-2 read model. Existing IDB-1 fault/transaction tests retain
      // their original cursor path. Like native IDB, results arrive only inside
      // a request callback, as independent structured clones in primary order.
      if(options.rangeKeys&&!spec)store.getAllKeys=function(r,count){
        if(options.rangeThrow)throw named(options.rangeThrow);
        return enqueue(()=>{
          fault('getAllKeys',r,count);
          const view=list(r);
          const result=view.all.slice(view.start,Math.min(view.end,view.start+count)).map(t=>clone(t.pk));
          return options.rangeResult?options.rangeResult(result):result;
        });
      };
      if(options.bulk)store.getAll=function(r,count){
        if(options.bulkThrow)throw named(options.bulkThrow);
        if(!Number.isInteger(count)||count<0||count>4294967295)throw new TypeError('synthetic count invalid');
        return enqueue(()=>{fault('getAll',r,count);const view=list(r),result=[];
          for(let i=view.start;i<Math.min(view.end,view.start+count);i++)result.push(clone(read(name,view.all[i].pk)));
          metrics.bulkRequests++;metrics.bulkRecords+=result.length;metrics.maxBulkRecords=Math.max(metrics.maxBulkRecords,result.length);          metrics.readObjectsByStore[name]=(metrics.readObjectsByStore[name]||0)+result.length;
          return options.bulkResult?options.bulkResult(result):result;
        });
      };
      function write(value,add){
        const v=clone(value),k=getPath(v,schema.keyPath);
        return enqueue(()=>{
          if(mode!=='readwrite'&&!upgrade)throw named('ReadOnlyError');fault(add?'add':'put',k,v);
          if(add&&read(name,k)!==undefined)throw named('ConstraintError');
          for(const [n,s]of schema.indexes){if(!s.unique)continue;const ik=getPath(v,s.keyPath);if(ik===undefined)continue;
            const nameKey=name+':'+n;if(!tx.unique.has(nameKey))tx.unique.set(nameKey,new Map());
            const pending=tx.unique.get(nameKey),pk=pending.get(key(ik))||schema.unique.get(n).get(key(ik));
            if(pk!==undefined&&key(pk)!==key(k)){const prior=read(name,pk);if(prior&&key(getPath(prior,s.keyPath))===key(ik))throw named('ConstraintError');}
            pending.set(key(ik),k);
          }
          changes(name).set(key(k),v);return clone(k);
        });
      }
      // Like native requests, expose the store/index that issued them.
      const origin=indexName?{name:indexName,objectStore:{name}}:{name};
      for(const method of ['get','count','clear','add','put','delete','openCursor']){const call=store[method];store[method]=function(...args){const req=call.apply(this,args);req.source=origin;req.testMethod=method;return req;};}
      return store;
    }
    tx.objectStore=name=>{if(!db.stores.has(name)||(!upgrade&&!storeNames.includes(name)))throw named('NotFoundError');return source(name);};
    tx.read=read;
    queue.push(tx);queueMicrotask(pump);return tx;
  }
  function connection(data){
    const db={version:data.version,objectStoreNames:names([...data.stores.keys()]),onversionchange:null,closed:false,
      transaction(storeNames,mode){if(db.closed)throw named('InvalidStateError');for(const n of storeNames)if(!data.stores.has(n))throw named('NotFoundError');return transaction(data,storeNames,mode,false);},
      createObjectStore(name,o){data.stores.set(name,{keyPath:o.keyPath,rows:new Map(),indexes:new Map(),unique:new Map(),cache:new Map()});db.objectStoreNames=names([...data.stores.keys()]);return db.upgradeTx.objectStore(name);},
      close(){db.closed=true;data.connections.delete(db);}};
    data.connections.add(db);return db;
  }
  factory.open=(name,version)=>{
    const req={onsuccess:null,onerror:null,onblocked:null,onupgradeneeded:null,result:null,error:null,transaction:null};
    function fire(){
      if(factory.hang){factory.resumeOpen=()=>{factory.hang=false;queueMicrotask(fire);};return;}
      if(factory.openFault){req.error=named(factory.openFault);if(req.onerror)req.onerror();return;}
      if(factory.blocked){if(req.onblocked)req.onblocked();factory.resumeOpen=()=>{factory.blocked=false;queueMicrotask(fire);};return;}
      let data=databases.get(name);if(data&&data.version>version){req.error=named('VersionError');if(req.onerror)req.onerror();return;}
      if(data){req.result=connection(data);if(req.onsuccess)req.onsuccess();return;}
      data={version,stores:new Map(),connections:new Set()};const db=connection(data);req.result=db;
      const tx=transaction(data,[], 'readwrite',true,aborted=>{
        if(aborted){db.close();req.error=tx.error;if(req.onerror)req.onerror();}
        else {databases.set(name,data);delete db.upgradeTx;if(req.onsuccess)req.onsuccess();}
      });
      req.transaction=tx;db.upgradeTx=tx;
      tx.allowed=true;
      if(req.onupgradeneeded)req.onupgradeneeded();
    }
    queueMicrotask(fire);return req;
  };
  factory.inspect=(name,store)=>[...databases.get(name).stores.get(store).rows.values()].map(clone);
  factory.corrupt=(name,store,k,fn)=>{const s=databases.get(name).stores.get(store),v=clone(s.rows.get(key(k)));const changed=fn(v);if(changed===undefined)s.rows.delete(key(k));else s.rows.set(key(k),changed);s.cache.clear();};
  factory.versionchange=name=>{for(const db of [...databases.get(name).connections])if(db.onversionchange)db.onversionchange();};
  factory.setVersion=(name,version)=>{databases.get(name).version=version;};
  factory.connections=name=>databases.has(name)?databases.get(name).connections.size:0;
  factory.storageBytes=name=>{let bytes=0;for(const s of databases.get(name).stores.values())for(const v of s.rows.values())bytes+=Buffer.byteLength(JSON.stringify(v));return bytes;};
  return factory;
}
module.exports={model,keyRange,cmp,named};
