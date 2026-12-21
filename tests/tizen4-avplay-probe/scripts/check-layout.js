'use strict';
// Optional modern host browser geometry check. No media or external scripts.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {withoutScriptElements,parseEncodedEvidence}=require('../../../scripts/html-fixtures');
const browser=process.argv[2];
if(!browser || !path.isAbsolute(browser) || !fs.existsSync(browser)) throw Error('EXPLICIT_BROWSER_REQUIRED');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'player-lab-layout-'));
try {
    let html=withoutScriptElements(fs.readFileSync(path.join(root,'index.html'),'utf8'));
    html=html.replace('<link rel="stylesheet" href="lab.css">','<style>'+fs.readFileSync(path.join(root,'lab.css'),'utf8')+'</style>');
    const fixture=`var tracks=[];for(var i=0;i<32;i++)tracks.push({type:'VIDEO',index:i,codec:'H264',width:3840,height:2160});
window.PlayerLabCore={create:function(){return{snapshot:function(){return{state:'PLAYING',error:'NONE',run:'LAB-9999999999999-9999',engine:'AVPLAY',source:'S50',image:'VIDEO_CONFIRMED',elapsedMs:99999,events:[{run:'LAB-9999999999999-9999',ms:9999999999999,code:'SEEK_COMPLETED_MS',value:99999999}],metadata:{tracks:tracks,currentTracks:tracks.slice(0,2),codec:'UNKNOWN',nativeState:'PLAYING',version:'4.0.0'}};}};}};`;
    const measure=`setTimeout(function(){var panel=document.getElementById('panel'),events=document.getElementById('events'),r=panel.getBoundingClientRect();var ok=true;var buttons=panel.querySelectorAll('button');for(var i=0;i<buttons.length;i++){buttons[i].focus();var b=buttons[i].getBoundingClientRect();if(b.bottom>r.bottom||b.right>r.right||b.left<r.left)ok=false;}var e={width:innerWidth,height:innerHeight,buttons:buttons.length,controlsInside:ok,eventsBottom:events.getBoundingClientRect().bottom,panelBottom:r.bottom,overflow:document.body.scrollWidth>innerWidth||document.body.scrollHeight>innerHeight};var pre=document.createElement('pre');pre.id='evidence';pre.textContent=encodeURIComponent(JSON.stringify(e));document.body.appendChild(pre);},50);`;
    html=html.replace('</body>','<script>'+fixture+'\n'+fs.readFileSync(path.join(root,'remote.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'lab.js'),'utf8')+'\n'+measure+'</script></body>');
    const file=path.join(temp,'geometry.html');fs.writeFileSync(file,html);
    for(const [w,h] of [[1920,1080],[1280,720]]) {
        let result,outerW=w,outerH=h;
        for(let attempt=0;attempt<3;attempt++) {
            const output=cp.execFileSync(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-extensions','--no-default-browser-check','--force-device-scale-factor=1','--window-size='+outerW+','+outerH,'--user-data-dir='+path.join(temp,'profile-'+w+'-'+attempt),'--virtual-time-budget=1000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:2*1024*1024,stdio:['ignore','pipe','pipe']});
            const match=output.match(/<pre id="evidence">([^<]+)<\/pre>/);assert.ok(match,'LAYOUT_EVIDENCE_MISSING');
            result=parseEncodedEvidence(match[1]);
            if(result.width===w&&result.height===h) break;
            outerW+=w-result.width;outerH+=h-result.height;
        }
        assert.equal(result.width,w);assert.equal(result.height,h);assert.ok(result.controlsInside);
        assert.ok(result.eventsBottom<=result.panelBottom,JSON.stringify(result));assert.equal(result.overflow,false);
        console.log('PASS host geometry '+JSON.stringify(result));
    }
} finally {
    const resolved=fs.realpathSync(temp);assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('player-lab-layout-'));
    try {fs.rmSync(resolved,{recursive:true,force:true,maxRetries:3,retryDelay:200});} catch (_) {console.log('Synthetic temporary browser profile retained.');}
}
