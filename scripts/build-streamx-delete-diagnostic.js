#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const Release=require('./prepare-release');
const ROOT=fs.realpathSync(path.resolve(__dirname,'..'));
const FILES=[
  ['config.xml','config.xml'],
  ['icon.png','icon.png'],
  ['tests/tizen4-delete-diagnostic/index.html','index.html'],
  ['js/idb-store.js','js/idb-store.js'],
  ['tests/tizen4-delete-diagnostic/controller.js','tests/tizen4-delete-diagnostic/controller.js'],
  ['tests/tizen4-delete-diagnostic/diagnostic.js','tests/tizen4-delete-diagnostic/diagnostic.js']
];
function fail(code){throw new Error(code);}
function checkedSource(relative,sourceRoot){
  const base=path.resolve(sourceRoot||ROOT),source=path.resolve(base,relative);
  const inside=path.relative(base,source);
  if(!inside||inside==='..'||inside.indexOf('..'+path.sep)===0||path.isAbsolute(inside))fail('DIAGNOSTIC_SOURCE_INVALID');
  let baseInfo,realBase,realSource;
  try{
    baseInfo=fs.lstatSync(base);
    if(!baseInfo.isDirectory()||baseInfo.isSymbolicLink())fail('DIAGNOSTIC_SOURCE_INVALID');
    realBase=fs.realpathSync(base);
    if(realBase!==base)fail('DIAGNOSTIC_SOURCE_INVALID');
    let current=base;
    const parts=inside.split(path.sep);
    parts.forEach(function(part,index){
      current=path.join(current,part);
      const info=fs.lstatSync(current);
      if(info.isSymbolicLink()||(index<parts.length-1?!info.isDirectory():!info.isFile()))
        fail('DIAGNOSTIC_SOURCE_INVALID');
    });
    realSource=fs.realpathSync(source);
  }catch(error){
    if(error&&error.message==='DIAGNOSTIC_SOURCE_INVALID')throw error;
    fail('DIAGNOSTIC_SOURCE_INVALID');
  }
  const resolvedRelative=path.relative(realBase,realSource);
  if(!resolvedRelative||resolvedRelative==='..'||resolvedRelative.indexOf('..'+path.sep)===0||path.isAbsolute(resolvedRelative))
    fail('DIAGNOSTIC_SOURCE_INVALID');
  return source;
}
function stage(target){
  if(typeof target!=='string'||!path.isAbsolute(target))fail('DIAGNOSTIC_ABSOLUTE_TARGET_REQUIRED');
  Release.check();
  const resolved=path.resolve(target),parent=fs.realpathSync(path.dirname(resolved)),root=fs.realpathSync(ROOT);
  const destination=path.join(parent,path.basename(resolved));
  if(destination===root||destination.startsWith(root+path.sep)||root.startsWith(destination+path.sep))fail('DIAGNOSTIC_TARGET_INSIDE_REPOSITORY');
  if(fs.existsSync(destination))fail('DIAGNOSTIC_TARGET_EXISTS');
  fs.mkdirSync(destination);
  FILES.forEach(function(pair){
    const output=path.join(destination,pair[1]);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.copyFileSync(checkedSource(pair[0]),output);
  });
  return destination;
}
if(require.main===module){
  try{
    if(process.argv.length!==4||process.argv[2]!=='--stage')fail('DIAGNOSTIC_ARGUMENTS_INVALID');
    console.log('Experimental diagnostic sources staged (unsigned): '+stage(process.argv[3]));
    console.log('No private playlist configuration copied. No WGT built or signed.');
  }catch(error){
    console.error(/^DIAGNOSTIC_[A-Z_]+$/.test(error.message)?error.message:'DIAGNOSTIC_STAGE_FAILED');
    process.exitCode=1;
  }
}
module.exports={FILES:FILES,stage:stage,checkedSource:checkedSource};
