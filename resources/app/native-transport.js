'use strict';
// Compile a neutral timeline once per song when the device supports live mixing. No UI callbacks are
// needed to deliver its notes, controllers, or SysEx at their original times.
(function(){
 const proto=AuroraPlayer.prototype;
 proto.nativeBoundary=function(){return Math.min(this.song?.duration||0,this.endAt??this.song?.duration??0,this.loop&&this.loopA!=null&&this.loopB>this.loopA?this.loopB:Infinity);};
 proto.configureNativeTimeline=function(){if(!this.nativeTimelineRunning)return;this.nativeTimelineEnd=this.nativeBoundary();window.desktop.timeline({kind:'configure',speed:this.speed,end:this.nativeTimelineEnd});};
 proto.compileNativeTimeline=function(fromIndex=0,withOffsets=false){
  const shadow=Object.create(proto);Object.assign(shadow,{song:this.song,channels:this.channels,volume:this.volume,gainFactor:this.gainFactor,transpose:0,native:true,forcePreview:false});shadow.resetRuntime();
  const entries=[],pending=new Set();
  const add=(sec,data,index,long=false)=>{if(index>=fromIndex&&data.length)entries.push({sec,data,long,index});};
  for(let i=0;i<this.song.events.length;i++){
   const e=this.song.events[i];
   if(e.type==='sysex'){
    if(MidiCore.isResetSysex(e)){shadow.resetRuntime();pending.clear();for(const c of this.song.channels)pending.add(c.id);}
    add(e.sec,e.status===240?[240,...e.data]:Array.from(e.data),i,true);continue;
   }
   if(e.type!=='channel')continue;shadow.updateRuntime(e);
   if(e.kind===9&&e.data[1]>0&&pending.has(e.ch)){pending.delete(e.ch);for(const msg of shadow.overrideMessages(e.ch))add(e.sec,msg,i);}
   const msg=shadow.transform(e);if(msg)add(e.sec,msg,i);
  }
  const bytes=new Uint8Array(4+entries.reduce((n,e)=>n+12+e.data.length,0)),view=new DataView(bytes.buffer);view.setInt32(0,entries.length,true);let at=4;
  const offsets=withOffsets?new Uint32Array(entries.length):null,sources=withOffsets?new Uint32Array(entries.length):null;let record=0;
  for(const e of entries){if(withOffsets){offsets[record]=at;sources[record++]=e.index;}view.setFloat64(at,e.sec,true);view.setInt32(at+8,e.long?-e.data.length:e.data.length,true);bytes.set(e.data,at+12);at+=12+e.data.length;}
  return withOffsets?{data:bytes,offsets,sources}:bytes;
 };
 // Fixed-size state for 16 channels. Source controllers seed the clock on seek.
 proto.nativeMixState=function(starting=false){
  const mix=[];
  for(let ch=0;ch<16;ch++){
   const c=this.channels[ch]||{},r=this.runtime[ch];
   mix.push(this.enabled(ch)?1:0,(c.volume??1)*this.volume*this.gainFactor,c.program??-1,c.pan??-1,
    r.volume,r.expression,r.pan,r.program,r.bankMsb,r.bankLsb);
   if(starting)mix.push(r.activeMsb,r.activeLsb);
  }
  return mix;
 };
 proto.startNativeTimeline=function(){
  if(this.nativeOversizeSong===this.song||this.nativeTimelineAvailable===false||this.preparingNative||this.nativeTimelineRunning||!this.playing||!this.song||!this.native||this.forcePreview||this.fill||!window.desktop?.timeline)return;
  this.liveMix=window.desktop.nativeMix===true;
  const source=this.liveMix?Object.assign(Object.create(this),{channels:{},gainFactor:1,volume:1}):this;
  const data=source.preparedNativeTimeline?.(this.index)||source.compileNativeTimeline(this.index);
  if(data.byteLength>64*1024*1024||new DataView(data.buffer,data.byteOffset).getInt32(0,true)>2000000){
   this.nativeOversizeSong=this.song;
   return;
  }
  this.nativeTimelineRunning=true;
  this.nativeTimelineEnd=this.nativeBoundary();window.desktop.timeline({kind:'start',data,mix:this.liveMix?this.nativeMixState(true):undefined,position:this.position,speed:this.speed,end:this.nativeTimelineEnd,transpose:this.transpose});
  this.last=performance.now();
  this.syncTimer?.();
 };
 proto.updateNativeTimeline=function(){
  if(!this.nativeTimelineRunning)return;
  // Collapse slider bursts and compile mix changes in the worker while the old
  // native queue keeps playing. Tokens prevent stale work after pause/seek/load.
  if(this.prepareNativeTimelineUpdate){
   this.nativeUpdateVersion=(this.nativeUpdateVersion||0)+1;
   if(this.nativeUpdateTimer!=null)return;
   this.nativeUpdateTimer=setTimeout(async()=>{
    this.nativeUpdateTimer=null;const version=this.nativeUpdateVersion,song=this.song;
    let data;try{data=await this.prepareNativeTimelineUpdate();}catch{}
    if(version!==this.nativeUpdateVersion||song!==this.song||!this.nativeTimelineRunning)return;
    this.replaceNativeTimeline(data||this.compileNativeTimeline());
   },40);return;
  }
  this.replaceNativeTimeline(this.compileNativeTimeline());
 };
 proto.replaceNativeTimeline=function(data){
  this.nativeTimelineEnd=this.nativeBoundary();window.desktop.timeline({kind:'replace',data,speed:this.speed,end:this.nativeTimelineEnd});
 };
 proto.stopNativeTimeline=function(){this.nativeUpdateVersion=(this.nativeUpdateVersion||0)+1;if(this.nativeUpdateTimer!=null){clearTimeout(this.nativeUpdateTimer);this.nativeUpdateTimer=null;}if(!this.nativeTimelineRunning)return;this.nativeTimelineRunning=false;window.desktop?.timeline?.({kind:'stop'});this.trackNativeOverrun();this.syncTimer?.();};
 // The native clock may already have played attacks past the UI cursor; track only attacks/sustain-on so active voices are never dropped early.
 proto.trackNativeOverrun=function(){if(!this.song)return;const horizon=this.position+(Math.max(0,performance.now()-this.last)/1000+.08)*this.speed;for(let i=this.index;i<this.song.events.length&&this.song.events[i].sec<=horizon;i++){const e=this.song.events[i];if(e.type!=='channel')continue;if(e.kind===11&&e.data[0]===64&&e.data[1]>=64){this.runtime[e.ch].sustain=true;continue;}if(e.kind!==9||!e.data[1])continue;const m=this.transform(e);if(m)this.track(e,m);}};
 const play=proto.play;proto.play=async function(options){this.preparingNative=true;try{await play.call(this,options);}finally{this.preparingNative=false;}this.startNativeTimeline();};
 const silence=proto.silence;proto.silence=function(){this.stopNativeTimeline();return silence.call(this);};
 const seek=proto.seek;proto.seek=function(sec,options){this.stopNativeTimeline();const result=seek.call(this,sec,options);this.startNativeTimeline();return result;};
 const load=proto.load;proto.load=function(...args){this.nativeOversizeSong=null;this.stopNativeTimeline();return load.apply(this,args);};
 const fill=proto.startFill;proto.startFill=function(...args){if(this.playing&&!this.fill)this.tick();this.stopNativeTimeline();return fill.apply(this,args);};
 const tick=proto.tick;proto.tick=function(){
  // Queue the very first attack with its release. Compiling a long song
  // between these two messages would stretch short notes at the start.
  if(this.preparingNative&&window.desktop?.nativeMix===true&&this.native&&!this.forcePreview){
   this.preparingNative=false;
   this.startNativeTimeline();
  }
  if(this.nativeTimelineRunning&&this.nativeTimelineEnd!==this.nativeBoundary())this.configureNativeTimeline();
  const result=tick.call(this);
  this.startNativeTimeline();
  return result;
 };
 const setSpeed=proto.setSpeed;proto.setSpeed=function(...args){const result=setSpeed.apply(this,args);this.configureNativeTimeline();return result;};
 proto.prepareNativeKey=function(){if(this.native&&!this.forcePreview&&window.desktop?.timeline)window.desktop.timeline({kind:'key',transpose:this.transpose});};
 const setTranspose=proto.setTranspose;proto.setTranspose=function(value){
  const next=Math.max(-12,Math.min(12,Math.round(Number(value))));if(!Number.isFinite(next)||next===this.transpose)return;
  if(!this.nativeTimelineRunning){const result=setTranspose.call(this,next);this.prepareNativeKey();return result;}
  this.transpose=next;for(const voice of this.activeNotes.values())if(voice.ch!==9){const note=voice.raw+next;voice.note=note>=0&&note<=127?note:null;}
  window.desktop.timeline({kind:'transpose',transpose:next});this.emit('settings');this.emit('position');
 };
 for(const name of ['refresh','setProgram','setVolume']){
  const original=proto[name];
  proto[name]=function(...args){
   if(!this.nativeTimelineRunning||!this.liveMix){
    const result=original.apply(this,args);
    this.updateNativeTimeline();
    return result;
   }
   if(name==='setVolume')this.volume=Math.max(0,Math.min(1,args[0]));
   if(name==='setProgram'){
    const [ch,program]=args;
    if(!this.channels[ch]||!Number.isInteger(program)||program< -1||program>127)return;
    this.channels[ch].program=program;
   }
   window.desktop.timeline({kind:'mix',mix:this.nativeMixState()});
   if(name!=='setVolume')this.emit('settings');
  };
 }
})();
