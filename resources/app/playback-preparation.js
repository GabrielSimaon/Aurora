'use strict';
(function(){
 if(typeof Worker==='undefined')return;
 let worker=null,workerSong=null,id=0,pending=null,queue=[],timer,cache=[],bytes=0;
 const isLowSpec=()=>!!player?.lowSpec||(typeof navigator!=='undefined'&&((navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=2)||(navigator.deviceMemory>0&&navigator.deviceMemory<=4)));
 function settings(song,prefs={},volume=config.volume){if(window.desktop?.nativeMix)return {channels:{},volume:1,gainFactor:1};const channels={};for(const c of song.channels)channels[c.id]={...(prefs.channels?.[c.id]||{volume:1,pan:null,mute:false,solo:false,program:-1})};return {channels,volume,gainFactor:prefs.gain??1,transpose:prefs.transpose||0};}
 function key(value){return JSON.stringify([value.volume,value.gainFactor,Array.from({length:16},(_,ch)=>{const c=value.channels[ch]||{};return [c.volume??1,c.pan??null,!!c.mute,!!c.solo,c.program??-1];})]);}
 function find(song,signature){return cache.find(entry=>entry.song===song&&entry.key===signature);}
 function pump(){if(pending||!queue.length)return;const job=queue.shift();pending=job;try{
  if(!worker){workerSong=null;worker=new Worker('native-prepare.worker.js');worker.onmessage=({data})=>{const current=pending;if(!current||data.id!==current.id)return;pending=null;if(data.plan){const size=data.plan.data.byteLength+data.plan.offsets.byteLength+data.plan.sources.byteLength,maxEntries=isLowSpec()?2:8,maxBytes=(isLowSpec()?4:16)*1024*1024;if(size<=maxBytes){while(cache.length&&(cache.length>=maxEntries||bytes+size>maxBytes)){const removed=cache.shift();bytes-=removed.size;}cache.push({...current,plan:data.plan,size});bytes+=size;}}current.resolve(data.plan||null);pump();};worker.onerror=event=>{event.preventDefault?.();worker.terminate();worker=null;const active=pending;pending=null;active?.resolve(null);for(const item of queue)item.resolve(null);queue=[];};}
  // Mix sliders reuse the song already held by this worker instead of cloning
  // every event across threads for each adjustment.
  const song=workerSong===job.song?null:{events:job.song.events,channels:job.song.channels};
  worker.postMessage({id:job.id,song,settings:job.settings});workerSong=job.song;
 }catch{pending=null;job.resolve(false);pump();}}
 function prepareValue(song,value){const signature=key(value),cached=find(song,signature);if(cached)return Promise.resolve(cached.plan);const existing=[pending,...queue].find(job=>job?.song===song&&job.key===signature);if(existing)return existing.promise;
  if(queue.length>=3){const discarded=queue.pop();discarded.resolve(null);}let resolve;const promise=new Promise(done=>resolve=done);queue.push({id:++id,song,key:signature,settings:value,promise,resolve});pump();return promise;
 }
 function prepare(entry){return entry?.parsed?prepareValue(entry.parsed,settings(entry.parsed,entry.prefs)).then(Boolean):Promise.resolve(false);}
 AuroraPlayer.prototype.prepareNativeTimelineUpdate=function(){return prepareValue(this.song,settings(this.song,this.prefs(),this.volume)).then(plan=>plan?.data||null);};
 AuroraPlayer.prototype.preparedNativeTimeline=function(fromIndex){const entry=find(this.song,key(this));if(!entry)return null;const {data,offsets,sources}=entry.plan;let lo=0,hi=sources.length;while(lo<hi){const mid=(lo+hi)>>>1;if(sources[mid]<fromIndex)lo=mid+1;else hi=mid;}const offset=offsets[lo]??data.length,output=new Uint8Array(4+data.length-offset);new DataView(output.buffer).setInt32(0,sources.length-lo,true);output.set(data.subarray(offset),4);return output;};
 async function warm(){
 const current=currentSongEntry(),following=player.playing?transitionTarget():null;
 for(const entry of new Set([current,following])){
  if(!PlaylistCore.canPlay(entry))continue;
  try{if(entry===following)await preparePlaylistSong(entry);await prepare(entry);}catch{}
 }
}
 function schedule(){clearTimeout(timer);timer=setTimeout(warm,isLowSpec()?1500:250);}
 player.addEventListener('state',schedule);window.addEventListener('aurora-ready',schedule,{once:true});window.preparedMidi={prepare,schedule};
 if(window.auroraSessionReady)schedule();
})();
