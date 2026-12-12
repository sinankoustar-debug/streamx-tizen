try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("virtual-list"); } catch (streamxTraceIgnored) {}
/* ES5 recycled fixed-height rows within a bounded keyset data page. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXVirtualList=factory();}(this,function(){
 'use strict';
 function create(options){
  var root=options.root,doc=root.ownerDocument||options.document,rows=[],pool=[],spacer=null,first=0,index=0,binding=0;
  var height=options.rowHeight||52,max=options.maxRows||40,buffer=3;
  function visible(){return Math.max(1,Math.min(max-2*buffer,Math.floor((root.clientHeight||520)/height)));}
  function focusRow(b){
   var same=doc.activeElement===b;b.focus();
   // Rebinding an already focused button does not dispatch a native focus event.
   if(same&&options.onFocus)options.onFocus(b.streamxRecord);
  }
  function paint(preserve){
   var focused=doc.activeElement,owned=preserve!==false&&focused&&focused.parentNode===root,oldIndex=owned?focused.streamxIndex:0;
   var size=Math.min(rows.length,visible()+2*buffer,max),start=Math.max(0,Math.min(rows.length-size,Math.floor((root.scrollTop||0)/height)-buffer)),i;
   if(!spacer){spacer=doc.createElement('div');spacer.className='list-spacer';root.appendChild(spacer);}
   spacer.style.height=(rows.length*height)+'px';
   for(i=0;i<size;i+=1){var b=pool[i];if(!b){b=options.create();b.style.position='absolute';root.appendChild(b);pool.push(b);}var record=rows[start+i];
    if(b.streamxRecord!==record){if(options.release)options.release(b);b.streamxBinding=++binding;options.bind(b,record,start+i);b.streamxRecord=record;}
    if(options.mark)options.mark(b,record);b.style.top=((start+i)*height)+'px';b.style.height=height+'px';b.classList.remove('hidden');b.disabled=false;}
   for(i=size;i<pool.length;i+=1){if(options.release)options.release(pool[i]);pool[i].classList.add('hidden');pool[i].disabled=true;pool[i].streamxRecord=null;}
   first=start;
   if(owned&&size){index=oldIndex>=start&&oldIndex<start+size?oldIndex:Math.max(start,Math.min(start+size-1,Math.floor((root.scrollTop||0)/height)));focusRow(pool[index-start]);}
  }
  function focus(at){
   if(!rows.length)return false;index=Math.max(0,Math.min(rows.length-1,at));
   var top=root.scrollTop||0;if(index*height<top)root.scrollTop=index*height;else if((index+1)*height>top+visible()*height)root.scrollTop=(index-visible()+1)*height;
   if(top!==(root.scrollTop||0)||!pool[index-first]||pool[index-first].streamxRecord!==rows[index])paint(false);var b=pool[index-first];if(b)focusRow(b);return true;
  }
  function scroll(){paint();}
  root.addEventListener('scroll',scroll);
  return {setWindow:function(next,preferred){
    var active=doc.activeElement,oldIndex=active&&active.parentNode===root?active.streamxIndex:index,key=rows[oldIndex]&&options.key(rows[oldIndex]),top=root.scrollTop||0,same=rows.length&&next.length&&options.key(rows[0])===options.key(next[0]),found=false;
    rows=next;index=preferred||0;
    if(preferred===undefined&&key!==undefined)for(var i=0;i<rows.length;i+=1)if(options.key(rows[i])===key){index=i;found=true;break;}
    root.scrollTop=found&&same?Math.max(0,Math.min(top,Math.max(0,(rows.length-visible())*height))):Math.max(0,(index-visible()+1)*height);paint(false);
   },
   move:function(delta){var active=doc.activeElement;if(active&&active.parentNode===root&&active.streamxRecord)index=active.streamxIndex;var at=index+delta;if(at<0||at>=rows.length)return false;return focus(at);},
   focus:focus,focusKey:function(key){for(var i=0;i<rows.length;i+=1)if(options.key(rows[i])===key)return focus(i);return false;},
   // Measured geometry change: keep the first visible logical row and the focused record.
   setRowHeight:function(next){next=Math.round(next);if(!(next>0)||next===height)return false;
    var active=doc.activeElement,owned=active&&active.parentNode===root&&active.streamxRecord,at=owned?active.streamxIndex:index,topRow=Math.floor((root.scrollTop||0)/height);
    height=next;root.scrollTop=topRow*height;paint(false);if(owned)focus(at);return true;},
   rowHeight:function(){return height;},
   refresh:paint,resize:function(){var active=doc.activeElement,owned=active&&active.parentNode===root;if(owned)index=active.streamxIndex;paint();if(owned)focus(index);},stats:function(){return {records:rows.length,nodes:pool.length,first:first,index:index,rowHeight:height};},
   destroy:function(){root.removeEventListener('scroll',scroll);if(options.release)pool.forEach(options.release);root.innerHTML='';pool=[];rows=[];spacer=null;}};
 }
 return {create:create};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("virtual-list"); } catch (streamxTraceIgnored) {}
