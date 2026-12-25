'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Release=require('../scripts/prepare-release');
function workspace(t){const base=fs.mkdtempSync(path.join(os.tmpdir(),'streamx-release-test-'));
 t.after(()=>{const resolved=fs.realpathSync(base);assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));assert(path.basename(resolved).startsWith('streamx-release-test-'));fs.rmSync(resolved,{recursive:true,force:true});});return base;}
test('release: only production sources and a generated non-private config slot are staged',t=>{
 const base=workspace(t),dest=path.join(base,'project');Release.stage(dest);assert.equal(Release.verify(dest).length,32);
 for(const name of ['js/xtream-fetch-lifecycle.js','js/xtream-fetch-api-transport.js'])assert(fs.existsSync(path.join(dest,name)));
 assert(fs.readFileSync(path.join(dest,'playlist-config.js'),'utf8').includes('No embedded playlist seed'));
 for(const name of ['tests','docs','scripts','.git','.vscode','README.md','Debug','playlist-config.example.js'])assert(!fs.existsSync(path.join(dest,name)));
});
test('release: existing targets and targets inside the repository are rejected without overwrite',t=>{
 const base=workspace(t);assert.throws(()=>Release.stage(base),/RELEASE_TARGET_EXISTS/);assert.throws(()=>Release.stage(path.resolve('release-target-never-created')),/RELEASE_TARGET_INSIDE_REPOSITORY/);
});
test('release: opt-in copy uses only a synthetic stand-in, never the real local config',t=>{
 const base=workspace(t),standin=path.join(base,'synthetic-config.js'),dest=path.join(base,'project');fs.writeFileSync(standin,'/* Synthetic opaque configuration fixture. */');Release.stage(dest,{privateConfigPath:standin});
 assert.equal(fs.readFileSync(path.join(dest,'playlist-config.js'),'utf8'),'/* Synthetic opaque configuration fixture. */');assert.equal(Release.verify(dest).length,32);
});
test('release: extra files and changed public module contents fail verification',t=>{
 const base=workspace(t),dest=path.join(base,'project');Release.stage(dest);fs.writeFileSync(path.join(dest,'test-data.txt'),'Synthetic');assert.throws(()=>Release.verify(dest),/RELEASE_FILESET_INVALID/);
 fs.unlinkSync(path.join(dest,'test-data.txt'));fs.appendFileSync(path.join(dest,'app.js'),'\n/* changed */');assert.throws(()=>Release.verify(dest),/RELEASE_PUBLIC_CONTENT_MISMATCH/);
});
test('release: expected signature slots are checked by name without inspecting signature data',t=>{
 const base=workspace(t),dest=path.join(base,'project');Release.stage(dest);fs.writeFileSync(path.join(dest,'author-signature.xml'),'synthetic stand-in');fs.writeFileSync(path.join(dest,'signature1.xml'),'synthetic stand-in');assert.equal(Release.verify(dest,{signed:true}).length,34);
 assert.throws(()=>Release.verify(dest),/RELEASE_FILESET_INVALID/);
});
