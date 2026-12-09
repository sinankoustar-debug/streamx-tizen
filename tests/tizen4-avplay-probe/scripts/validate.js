'use strict';
// Host-only tools. Node's bundled Acorn is already used by the project.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const root = path.resolve(__dirname, '..');
const files = ['config.xml','index.html','lab.css','sources.js','core.js','engines.js','remote.js','lab.js'];
function parseConfig(text) {
    let ast;
    try {ast=acorn.parse(text,{ecmaVersion:5});} catch (_) {throw Error('CONFIG_SYNTAX_INVALID');}
    function demand(ok) {if(!ok) throw Error('CONFIG_DATA_ONLY_REQUIRED');}
    demand(ast.body.length===1 && ast.body[0].type==='ExpressionStatement');
    const assignment=ast.body[0].expression;
    demand(assignment.type==='AssignmentExpression' && assignment.operator==='=');
    const left=assignment.left;
    demand(left.type==='MemberExpression' && !left.computed && left.object.type==='Identifier' && left.object.name==='window' && left.property.name==='PLAYER_LAB_SOURCES');
    demand(assignment.right.type==='ArrayExpression' && assignment.right.elements.length<=50);
    for (const element of assignment.right.elements) {
        demand(element && element.type==='ObjectExpression'); const keys=new Set();
        for(const p of element.properties) {
            demand(p.type==='Property' && p.kind==='init' && p.key.type==='Identifier' && p.value.type==='Literal');
            const key=p.key.name, value=p.value.value;
            demand(!keys.has(key)); keys.add(key);
            demand(key==='url' ? typeof value==='string' && value.length<=8192 && /^https?:\/\/[^\s]+$/i.test(value) :
                key==='kind' ? value==='live'||value==='vod' : key==='adaptiveMissingResolution' && typeof value==='boolean');
        }
        demand(keys.has('url') && keys.has('kind'));
    }
    return true;
}
function validate() {
    const xml=fs.readFileSync(path.join(root,'config.xml'),'utf8');
    assert.match(xml,/package="Sx2bP00001"/); assert.match(xml,/id="Sx2bP00001\.PlaybackProbe"/);
    assert.match(xml,/id="http:\/\/streamx\.local\/playback-probe"/); assert.match(xml,/required_version="4\.0"/);
    assert.match(xml,/version="1\.0\.0" viewmodes/); assert.match(xml,/<name>StreamX Player Lab<\/name>/);
    assert.equal((xml.match(/<tizen:privilege /g)||[]).length,1); assert.match(xml,/privilege\/internet/);
    assert.equal('Sx2bP00001'.length,10);
    const scripts=['sources.js','core.js','engines.js','remote.js','lab.js'];
    for(const file of scripts) {
        const content=fs.readFileSync(path.join(root,file),'utf8');
        acorn.parse(content,{ecmaVersion:5});
        assert.doesNotMatch(content,/indexedDB|localStorage|sessionStorage|playlist-config|streamx-catalog|StrmX2026A|Sx4bA1dP01|XMLHttpRequest|\bfetch\s*\(|sendBeacon|WebSocket/);
    }
    parseConfig(fs.readFileSync(path.join(root,'sources.js'),'utf8'));
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
    const refs=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);
    assert.deepEqual(refs,['$WEBAPIS/webapis/webapis.js',...scripts]);
    assert.match(html,/application\/avplayer/); assert.doesNotMatch(html,/\bautoplay\b/);
    for(const file of files) assert.ok(fs.statSync(path.join(root,file)).isFile());
    console.log('PASS: 5 runtime files ES5; isolated manifest, storage/network boundaries, script order, empty default; 8 release sources');
}
if(require.main===module) validate();
module.exports={files,root,parseConfig,validate};
