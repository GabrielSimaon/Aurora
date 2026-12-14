'use strict';
importScripts('midi-core.js');
self.onmessage=({data})=>{
 const {id,bytes,encoding,metadataOnly}=data;
 try{
  const parsed=MidiCore.parse(bytes,encoding);
  // Avoid copying every event and note to the player when only the playlist needs the result.
  const song=metadataOnly
   ? {duration:parsed.duration,bpm:parsed.bpm,hasLyrics:parsed.lines.length>0}
   : parsed;
  self.postMessage({id,song});
 }catch(error){self.postMessage({id,error:error.message});}
};
