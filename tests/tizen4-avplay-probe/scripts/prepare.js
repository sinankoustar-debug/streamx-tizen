'use strict';
// Preparation only. No Tizen CLI, certificate, signing, build or device command.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {files,root,parseConfig}=require('./validate');
const repo=path.resolve(root,'../..');
function inside(parent,child) {const relative=path.relative(parent,child); return relative==='' || (!relative.startsWith('..'+path.sep) && relative!=='..' && !path.isAbsolute(relative));}
function prepare(configFile) {
    const temp=fs.realpathSync(os.tmpdir());
    if(inside(repo,temp)) throw Error('TEMP_MUST_BE_OUTSIDE_REPOSITORY');
    let config=null;
    if(configFile) {
        config=fs.realpathSync(configFile);
        if(inside(repo,config) || path.basename(config).toLowerCase()==='playlist-config.js') throw Error('USE_SEPARATE_EXTERNAL_LAB_CONFIG');
        if(fs.statSync(config).size>500000) throw Error('CONFIG_TOO_LARGE');
        // Never execute the input, never output parser exceptions or its content.
        parseConfig(fs.readFileSync(config,'utf8'));
    }
    const dest=fs.mkdtempSync(path.join(temp,'streamx-player-lab-'));
    for(const file of files) fs.copyFileSync(file==='sources.js'&&config ? config : path.join(root,file),path.join(dest,file));
    return dest;
}
if(require.main===module) {
    try {
        const args=process.argv.slice(2);
        if(args.length && (args.length!==2 || args[0]!=='--config')) throw Error('ARGUMENTS_INVALID');
        console.log(prepare(args[1]));
    } catch(error) {
        const codes=['TEMP_MUST_BE_OUTSIDE_REPOSITORY','USE_SEPARATE_EXTERNAL_LAB_CONFIG','CONFIG_TOO_LARGE','CONFIG_SYNTAX_INVALID','CONFIG_DATA_ONLY_REQUIRED','ARGUMENTS_INVALID'];
        console.error(codes.includes(error.message)?error.message:'PREPARATION_FAILED'); process.exitCode=1;
    }
}
module.exports={prepare,inside};
