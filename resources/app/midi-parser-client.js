'use strict';
// One outstanding MIDI per worker response keeps large libraries from blocking
// the transport with a single batch of parsed events.
let midiParserWorker=null,midiParserJob=0,midiParserIdleTimer=null;
const midiParserJobs=new Map();
function scheduleMidiParserCleanup(){clearTimeout(midiParserIdleTimer);if(midiParserJobs.size||!midiParserWorker)return;midiParserIdleTimer=setTimeout(()=>{if(!midiParserJobs.size&&midiParserWorker){midiParserWorker.terminate();midiParserWorker=null;}},30000);midiParserIdleTimer.unref?.();}
function parseMidiAsync(bytes,encoding,metadataOnly=false){
 if(typeof Worker==='undefined')return new Promise((resolve,reject)=>setTimeout(()=>{try{const song=MidiCore.parse(bytes,encoding);resolve(metadataOnly?{duration:song.duration,bpm:song.bpm,hasLyrics:song.lines.length>0}:song);}catch(error){reject(error);}},0));
 clearTimeout(midiParserIdleTimer);
 if(!midiParserWorker){
  midiParserWorker=new Worker('midi-parser.worker.js');
  midiParserWorker.onmessage=({data})=>{const job=midiParserJobs.get(data.id);if(!job)return;midiParserJobs.delete(data.id);data.error?job.reject(Error(data.error)):job.resolve(data.song);scheduleMidiParserCleanup();};
  midiParserWorker.onerror=()=>{for(const job of midiParserJobs.values())job.reject(Error('Falha ao analisar MIDI.'));midiParserJobs.clear();midiParserWorker.terminate();midiParserWorker=null;};
 }
 return new Promise((resolve,reject)=>{const id=++midiParserJob;midiParserJobs.set(id,{resolve,reject});midiParserWorker.postMessage({id,bytes,encoding,metadataOnly});});
}
