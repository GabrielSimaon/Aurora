'use strict';
(function(root){
 const midi=root.MidiCore||(typeof require==='function'?require('./midi-core.js'):null);
 function cue(song,line,position){
  const start=line.parts.find(part=>part.text.trim())?.sec??line.start;
  if(position>=start)return -1;
  let remaining;
  if(!song.smpte&&song.division>0)remaining=(midi.secToTick(song,start)-midi.secToTick(song,position))/song.division;
  else remaining=(start-position)/(60/(song.bpm||120));
  return remaining>3?0:Math.min(3,Math.max(1,4-Math.ceil(remaining-1e-9)));
 }
 const api={cue};root.KaraokeCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
