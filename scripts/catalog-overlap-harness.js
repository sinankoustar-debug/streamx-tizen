'use strict';
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StreamXCatalogOverlap=factory();
}(typeof self==='object'?self:this,function(){
 function run(db,count){
  return new Promise(function(resolve,reject){
   var events=[],writerTerminal=false,readerTerminal=false,writerCount=0,readerValue=null,settled=false;
   function event(name,details){var item={name:name,writerTerminal:writerTerminal,writerRequestsCompleted:writerCount};if(details)item.value=details;events.push(item);}
   function finish(error){
    if(settled||!writerTerminal||!readerTerminal)return;
    settled=true;
    if(error){reject(error);return;}
    resolve({events:events,writerRequestsCompleted:writerCount,readerValue:readerValue,
     readIssuedWhileWriterOpen:events.some(function(item){return item.name==='read.request-issued'&&!item.writerTerminal;}),
     readResultWhileWriterOpen:events.some(function(item){return item.name==='read.result-delivered'&&!item.writerTerminal;})});
   }
   function fail(){if(settled)return;settled=true;reject(new Error('OVERLAP_PROBE_FAILED'));}
   var writer;
   try{writer=db.transaction(['writer'],'readwrite');}catch(ignore){fail();return;}
   writer.oncomplete=function(){writerTerminal=true;event('write.transaction.complete');finish();};
   writer.onabort=writer.onerror=function(){writerTerminal=true;event('write.transaction.abort');fail();};
   var next=0;
   function writeNext(){
    if(next>=count)return;
    var index=next++,request;
    try{request=writer.objectStore('writer').put({id:index,value:'synthetic'});}catch(ignore){fail();return;}
    if(index===0)event('write.request-issued');
    request.onerror=fail;
    request.onsuccess=function(){
     writerCount+=1;
     if(index===0){
      event('write.first-result-delivered');
      var reader,read;
      try{
       reader=db.transaction(['reader'],'readonly');
       reader.oncomplete=function(){readerTerminal=true;event('read.transaction.complete');finish();};
       reader.onabort=reader.onerror=function(){readerTerminal=true;event('read.transaction.abort');fail();};
       read=reader.objectStore('reader').get('seed');
      }catch(ignore){fail();return;}
      event('read.request-issued');
      read.onerror=fail;
      read.onsuccess=function(){readerValue=read.result&&read.result.value;event('read.result-delivered');};
     }
     writeNext();
    };
   }
   writeNext();
  });
 }
 return {run:run};
}));
