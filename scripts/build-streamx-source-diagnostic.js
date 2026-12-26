#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const Release=require('./prepare-release'),Old=require('./build-streamx-delete-diagnostic');
const ROOT=fs.realpathSync(path.resolve(__dirname,'..'));
const FILES=[
  ['config.xml','config.xml'],
  ['icon.png','icon.png'],
  ['tests/tizen4-source-diagnostic/index.html','index.html'],
  ['tests/helpers/diagnostic-source-mirror.js','tests/helpers/diagnostic-source-mirror.js'],
  ['tests/tizen4-source-diagnostic/preflight.js','tests/tizen4-source-diagnostic/preflight.js'],
  ['tests/tizen4-source-diagnostic/controller.js','tests/tizen4-source-diagnostic/controller.js'],
  ['tests/tizen4-source-diagnostic/diagnostic.js','tests/tizen4-source-diagnostic/diagnostic.js']
];
function stage(target){
  if(typeof target!=='string'||!path.isAbsolute(target))throw new Error('DIAGNOSTIC_ABSOLUTE_TARGET_REQUIRED');
  Release.check();
  const resolved=path.resolve(target),parent=fs.realpathSync(path.dirname(resolved));
  const destination=path.join(parent,path.basename(resolved));
  if(destination===ROOT||destination.startsWith(ROOT+path.sep)||ROOT.startsWith(destination+path.sep))
    throw new Error('DIAGNOSTIC_TARGET_INSIDE_REPOSITORY');
  if(fs.existsSync(destination))throw new Error('DIAGNOSTIC_TARGET_EXISTS');
  const sources=FILES.map(pair=>Old.checkedSource(pair[0]));
  fs.mkdirSync(destination);
  FILES.forEach(function(pair,i){
    const output=path.join(destination,pair[1]);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.copyFileSync(sources[i],output);
  });
  return destination;
}
if(require.main===module){
  try{
    if(process.argv.length!==4||process.argv[2]!=='--stage')throw new Error('DIAGNOSTIC_ARGUMENTS_INVALID');
    console.log('Experimental source-retention diagnostic staged (unsigned): '+stage(process.argv[3]));
    console.log('No private playlist configuration copied. No WGT built or signed.');
  }catch(error){
    console.error(/^DIAGNOSTIC_[A-Z_]+$/.test(error.message)?error.message:'DIAGNOSTIC_STAGE_FAILED');
    process.exitCode=1;
  }
}
module.exports={FILES:FILES,stage:stage};
