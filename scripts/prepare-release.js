#!/usr/bin/env node
'use strict';
// Copies an allow-list only. Never invokes Tizen, signs, installs or modifies config.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..');
const PUBLIC=Object.freeze(['js/startup-trace.js','js/series-browser.js','config.xml','index.html','styles.css','app.js','js/m3u-parser.js','js/catalog.js','js/idb-store.js','js/catalog-repository.js','js/catalog-browser.js','js/performance-metrics.js','js/list-data.js','js/logo-loader.js','js/remote-controller.js','js/player-avplay.js','js/resume-store.js','js/playback-session.js','js/vod-controls.js','js/playback-ui.js','js/virtual-list.js','js/credential-session.js','js/xtream-source-adapter.js','js/xtream-page-bridge.js','js/xtream-play-resolver.js','js/xtream-transport-lifecycle.js','js/xtream-fetch-lifecycle.js','js/xtream-fetch-api-transport.js','js/xtream-source-controller.js','js/xtream-live-test-view.js','icon.png']);
const ICON_SHA256='4edc7cd10600ddd9faae827395cf8eb453f9499eaaaacd290fe114d38a10e027';
const CONFIG='playlist-config.js';
function fail(code){throw new Error(code);}
function files(dir,prefix=''){
 const result=[];
 for(const name of fs.readdirSync(dir)){
  const p=path.join(dir,name),s=fs.lstatSync(p);if(s.isSymbolicLink())fail('RELEASE_LINK_REJECTED');
  if(s.isDirectory())result.push(...files(p,prefix+name+'/'));else if(s.isFile())result.push(prefix+name);else fail('RELEASE_FILE_INVALID');
 }return result.sort();
}
function check(){
 for(const name of PUBLIC){const s=fs.lstatSync(path.join(ROOT,name));if(!s.isFile()||s.isSymbolicLink())fail('RELEASE_SOURCE_INVALID');}
 const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
 const refs=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(v=>v[1]);
 if(refs.some(v=>!PUBLIC.includes(v)&&v!==CONFIG&&v!=='$WEBAPIS/webapis/webapis.js'))fail('RELEASE_REFERENCE_NOT_ALLOWED');
 const manifest=fs.readFileSync(path.join(ROOT,'config.xml'),'utf8');
 if(!manifest.includes('version="1.4.3"')||!manifest.includes('StrmX2026A.StreamX')||!manifest.includes('package="StrmX2026A"'))fail('RELEASE_IDENTITY_INVALID');
 if((manifest.match(/<icon\b[^>]*>/g)||[]).join()!=='<icon src="icon.png"/>')fail('RELEASE_ICON_MANIFEST_INVALID');
 if(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'icon.png'))).digest('hex')!==ICON_SHA256)fail('RELEASE_ICON_HASH_INVALID');
 return [...PUBLIC,CONFIG];
}
function verify(directory,{signed=false}={}){
 const allowed=check().concat(signed?['author-signature.xml','signature1.xml']:[]).sort();
 const actual=files(directory);if(JSON.stringify(actual)!==JSON.stringify(allowed))fail('RELEASE_FILESET_INVALID');
 // Do not open the private config or signature files, even for verification.
 for(const name of PUBLIC)if(!fs.readFileSync(path.join(ROOT,name)).equals(fs.readFileSync(path.join(directory,name))))fail('RELEASE_PUBLIC_CONTENT_MISMATCH');
 return actual;
}
function stage(directory,{privateConfigPath}={}){
 check();if(!path.isAbsolute(directory))fail('RELEASE_ABSOLUTE_TARGET_REQUIRED');
 const target=path.resolve(directory),parent=fs.realpathSync(path.dirname(target));
 const resolved=path.join(parent,path.basename(target));const root=fs.realpathSync(ROOT);
 const fold=s=>process.platform==='win32'?s.toLowerCase():s;
 if(fold(resolved)===fold(root)||fold(resolved).startsWith(fold(root)+path.sep)||fold(root).startsWith(fold(resolved)+path.sep))fail('RELEASE_TARGET_INSIDE_REPOSITORY');
 if(fs.existsSync(resolved))fail('RELEASE_TARGET_EXISTS');
 if(privateConfigPath&&fs.existsSync(privateConfigPath)){const st=fs.lstatSync(privateConfigPath);if(!st.isFile()||st.isSymbolicLink())fail('RELEASE_CONFIG_INVALID');}
 fs.mkdirSync(resolved);fs.mkdirSync(path.join(resolved,'js'));
 for(const name of PUBLIC)fs.copyFileSync(path.join(ROOT,name),path.join(resolved,name));
 // Only an explicit later build copies an existing local config as opaque bytes.
 // D.1 check mode and synthetic tests never access the real configuration file.
 if(privateConfigPath&&fs.existsSync(privateConfigPath))fs.copyFileSync(privateConfigPath,path.join(resolved,CONFIG));
 else fs.writeFileSync(path.join(resolved,CONFIG),'/* No embedded playlist seed. Existing device settings remain authoritative. */\n');
 verify(resolved);return resolved;
}
function main(args){
 if(args.length===0||args.length===1&&args[0]==='--check'){check();console.log('PASS release allow-list: '+PUBLIC.length+' public files + local-config slot; local config not accessed.');return;}
 if(args[0]==='--stage'&&(args.length===2||args.length===3&&args[2]==='--include-local-config')){const dir=stage(args[1],{privateConfigPath:args.length===3?path.join(ROOT,CONFIG):undefined});console.log('Release sources prepared: '+dir);return;}
 if(args[0]==='--verify'&&(args.length===2||args.length===3&&args[2]==='--signed')){verify(args[1],{signed:args.length===3});console.log('PASS release file set and public sources; private config/signatures not opened.');return;}
 fail('RELEASE_ARGUMENTS_INVALID');
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(/^RELEASE_[A-Z_]+$/.test(e.message)?e.message:'RELEASE_PREPARATION_FAILED');process.exitCode=1;}}
module.exports={PUBLIC,ICON_SHA256,check,verify,stage};
