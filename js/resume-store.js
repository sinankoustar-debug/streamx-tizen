try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("resume-store"); } catch (streamxTraceIgnored) {}
/* ES5, bounded optional VOD history. Catalog identities remain private in RAM.
   Only a SHA-256 digest and numeric progress are persisted in a separate slot. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StreamXResume=factory();}(this,function(){
 'use strict';
 function digest(value){
  var text=unescape(encodeURIComponent(value)),words=[],h=[],k=[],prime=2,i,j,n,bit=text.length*8,w=[],a,b,c,d,e,f,g,q,t1,t2;
  function rotate(x,n){return x>>>n|x<<(32-n);}
  while(k.length<64){var yes=true;for(j=2;j*j<=prime;j++)if(prime%j===0){yes=false;break;}if(yes){if(h.length<8)h.push((Math.sqrt(prime)%1*4294967296)|0);k.push((Math.pow(prime,1/3)%1*4294967296)|0);}prime++;}
  for(i=0;i<text.length;i++)words[i>>2]=(words[i>>2]||0)|text.charCodeAt(i)<<(24-i%4*8);
  words[bit>>5]=(words[bit>>5]||0)|128<<(24-bit%32);words[((bit+64>>9)<<4)+15]=bit;
  for(n=0;n<words.length;n+=16){a=h[0];b=h[1];c=h[2];d=h[3];e=h[4];f=h[5];g=h[6];q=h[7];
   for(i=0;i<64;i++){if(i<16)w[i]=words[n+i]|0;else{var x=w[i-15],y=w[i-2];w[i]=((rotate(x,7)^rotate(x,18)^x>>>3)+w[i-16]+(rotate(y,17)^rotate(y,19)^y>>>10)+w[i-7])|0;}
    t1=(q+(rotate(e,6)^rotate(e,11)^rotate(e,25))+(e&f^~e&g)+k[i]+w[i])|0;t2=((rotate(a,2)^rotate(a,13)^rotate(a,22))+(a&b^a&c^b&c))|0;q=g;g=f;f=e;e=d+t1|0;d=c;c=b;b=a;a=t1+t2|0;}
   h=[h[0]+a|0,h[1]+b|0,h[2]+c|0,h[3]+d|0,h[4]+e|0,h[5]+f|0,h[6]+g|0,h[7]+q|0];
  }
  return h.map(function(x){return ('00000000'+(x>>>0).toString(16)).slice(-8);}).join('');
 }
 function key(entry){if(!entry||entry.type==='live')return null;var id=entry.stableId;
  // Session-only IDs are not globally stable. Hash the existing catalog identity
  // contract for ephemeral/Xtream entries; never persist its private input.
  if(!id||/^session-/.test(id))id='vod:'+entry.type+':'+(entry.id||'')+':'+entry.url+':'+entry.name;
  if(typeof id!=='string'||id.length>65536)return null;try{return digest(id);}catch(ignore){return null;}
 }
 function create(o){o=o||{};var storage=o.storage,now=o.now||Date.now,slot='streamx_resume_v1',rows=[],loaded=false,ok=true;
  function number(n){return typeof n==='number'&&isFinite(n)&&n>=0;}
  function incomplete(p,d){return number(p)&&number(d)&&d>2000&&p>=10000&&p<d-Math.min(30000,d*.05);}
  function load(){if(loaded)return;loaded=true;try{var raw=storage.getItem(slot);if(!raw||raw.length>32768)return;var data=JSON.parse(raw);if(!data||data.version!==1||!Array.isArray(data.items))return;
   var seen={};rows=data.items.slice(0,100).filter(function(r){if(!r||!/^([a-f0-9]{64})$/.test(r.key)||seen[r.key]||!incomplete(r.position,r.duration)||!number(r.updated)||r.updated>now()||now()-r.updated>15552000000)return false;seen[r.key]=true;return true;}).map(function(r){return {key:r.key,position:r.position,duration:r.duration,updated:r.updated};});
  }catch(ignore){ok=false;}}
  function write(){try{storage.setItem(slot,JSON.stringify({version:1,items:rows}));ok=true;return true;}catch(ignore){ok=false;return false;}}
  function remove(id){rows=rows.filter(function(r){return r.key!==id;});}
  return {key:key,get:function(entry){load();var id=key(entry);for(var i=0;i<rows.length;i++)if(rows[i].key===id)return {position:rows[i].position,duration:rows[i].duration};return null;},
   save:function(entry,p,d){load();var id=key(entry);if(!id)return false;remove(id);if(incomplete(p,d))rows.unshift({key:id,position:Math.floor(p),duration:Math.floor(d),updated:now()});rows=rows.slice(0,100);return write();},
   remove:function(entry){load();var id=key(entry);if(!id)return false;remove(id);return write();},clear:function(){loaded=true;rows=[];return write();},stats:function(){load();return {count:rows.length,available:ok,limit:100};}};
 }
 return {create:create,key:key,digest:digest};
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("resume-store"); } catch (streamxTraceIgnored) {}
