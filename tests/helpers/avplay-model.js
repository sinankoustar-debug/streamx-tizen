'use strict';
// Native state/operation model. Optional synchronous completion keeps legacy DOM
// dispatch assertions synchronous; delayed/manual mode is used for native races.
const assert=require('node:assert/strict');
function avplayModel(view={},options={}){
 let state='NONE',pending=null,listener={},url='',position=0,duration=options.duration||60000;
 const calls=[],callbacks=[];
 function check(name,states){assert.equal(pending,null,'AVPLAY_PARALLEL_'+name);if(states)assert(states.includes(state),'AVPLAY_STATE_'+name+'_'+state);calls.push(name);}
 function complete(error){const operation=pending;assert(operation);pending=null;if(operation.kind==='prepare'&&!error)state='READY';if(operation.kind==='seek'&&!error){position=operation.target;if(view)view.currentTime=position/1000;}
  if(error)operation.fail(error);else operation.ok();}
 const api={
  getState(){check('getState');return state;},
  open(value){check('open',['NONE']);if(options.openError)throw Object.assign(Error('synthetic-sensitive'),{name:options.openError});state='IDLE';url=value;view.src=value;view.currentTime=0;position=0;},
  close(){check('close');if(options.closeError)throw Error('synthetic-sensitive');if(options.closeNoop)return;state='NONE';url='';view.src='';view.paused=true;view.loadCalls=(view.loadCalls||0)+1;},
  setDisplayRect(...rect){check('setDisplayRect',['IDLE','READY','PLAYING','PAUSED']);assert.deepEqual(rect,[0,0,1920,1080]);},
  setListener(value){check('setListener');listener=value;},
  prepareAsync(ok,fail){check('prepareAsync',['IDLE']);pending={kind:'prepare',ok,fail};callbacks.push(pending);if(!options.manual)complete(options.prepareError);},
  play(){check('play',['READY','PLAYING','PAUSED']);if(options.playError)throw Error('synthetic-sensitive');state='PLAYING';view.playCalls=(view.playCalls||0)+1;view.paused=false;},
  pause(){check('pause',['PLAYING','PAUSED']);state='PAUSED';view.pauseCalls=(view.pauseCalls||0)+1;view.paused=true;},
  seekTo(target,ok,fail){check('seekTo',['PLAYING','PAUSED']);pending={kind:'seek',target,ok,fail};callbacks.push(pending);if(!options.manual)complete(options.seekError);},
  getDuration(){check('getDuration',['PLAYING','PAUSED']);return options.useView?(typeof view.duration==='number'?view.duration*1000:view.seekable&&view.seekable.length?view.seekable.end(view.seekable.length-1)*1000:0):duration;},
  getCurrentTime(){check('getCurrentTime',['PLAYING','PAUSED']);return options.useView?(view.currentTime||0)*1000:position;},
  getCurrentStreamInfo(){check('getCurrentStreamInfo',['PLAYING','PAUSED']);return options.tracks||(view.videoWidth>0?[{type:'VIDEO',index:0,extra_info:JSON.stringify({Width:view.videoWidth,Height:view.videoHeight})}]:[]);},
  getStreamingProperty(name){check('getStreamingProperty',['PLAYING','PAUSED']);assert.equal(name,'IS_LIVE');return options.live?'TRUE':'FALSE';},
  getTotalTrackInfo(){check('getTotalTrackInfo',['PLAYING','PAUSED']);if(options.trackError)throw Error('synthetic-sensitive');return options.totalTracks||[];},
  setSelectTrack(type,index){check('setSelectTrack',type==='AUDIO'?['PLAYING']:['PLAYING','PAUSED']);if(options.trackError)throw Error('synthetic-sensitive');view.selectedTrack={type,index};},
  setSilentSubtitle(silent){check('setSilentSubtitle',['PLAYING','PAUSED']);if(options.trackError)throw Error('synthetic-sensitive');view.subtitlesSilent=silent;},
  setDisplayMethod(mode){check('setDisplayMethod',['IDLE','READY','PLAYING','PAUSED']);if(options.displayError)throw Error('synthetic-sensitive');view.displayMode=mode;}
 };
 return{api,view,calls,callbacks,options,complete,get listener(){return listener;},get busy(){return !!pending;},get state(){return state;},get url(){return url;},time(ms){position=ms;view.currentTime=ms/1000;if(listener.oncurrentplaytime)listener.oncurrentplaytime(ms);},error(code){if(listener.onerror)listener.onerror(code);},ended(){if(listener.onstreamcompleted)listener.onstreamcompleted();}};
}
module.exports={avplayModel};
