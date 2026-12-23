'use strict';
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StreamXSyntheticPlaylist=factory();
}(typeof self==='object'?self:this,function(){
 function makePlaylist(count){
  var lines=['#EXTM3U'];
  for(var i=1;i<=count;i+=1){
   var kind=i%10<7?'live':(i%10<9?'movies':'series');
   var groupNumber=Math.floor((i-1)/50)%40+1;
   var group=kind==='live'?'Synthetic Live '+groupNumber:(kind==='movies'?'Synthetic Movies '+groupNumber:'Synthetic Series '+groupNumber);
   var name=(kind==='live'?'Fictional Channel ':kind==='movies'?'Imaginary Film, Vol. ':'Made Up Series ')+i;
   lines.push('#EXTINF:-1 tvg-id="synthetic.'+i+'.invalid" tvg-name="'+name+'" tvg-logo="https://images.streamx-test.invalid/logo/'+i+'.png" group-title="'+group+'",'+name);
   if(i%3===0)lines.push('#EXTGRP:'+group);
   lines.push('https://streamx-test.invalid/'+kind+'/'+i+'/index.m3u8');
  }
  return lines.join('\n')+'\n';
 }
 return {makePlaylist:makePlaylist};
}));
