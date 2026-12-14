'use strict';
class AuroraPlayer extends EventTarget {
 constructor(){super();this.song=null;this.playing=false;this.position=0;this.speed=1;this.transpose=0;this.volume=.8;this.channels={};this.index=0;this.native=false;this.forcePreview=false;this.activeNotes=new Map();this.voiceId=0;this.activity=[];this.activitySerial=0;this.previewSustain=Array(16).fill(false);this.gainFactor=1;this.endAt=null;this.transitionEntry=null;this.inTransition=false;this.previewVoices=new Map();this.previewOscillators=new Set();this.context=null;this.loopA=null;this.loopB=null;this.loop=false;this.last=performance.now();this.resetRuntime();this.interval=null;this._intervalMs=0;this.lowSpec=typeof navigator!=='undefined'&&((navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=2)||(navigator.deviceMemory>0&&navigator.deviceMemory<=4));}
 syncTimer(){
  const desired=(!this.playing&&!this.fill)?0:(this.fill||!this.nativeTimelineRunning||this.loop)?(this.lowSpec?12:8):(this.lowSpec?50:33);
  if(desired===this._intervalMs)return;
  if(this.interval){clearInterval(this.interval);this.interval=null;}
  this._intervalMs=desired;
  if(desired>0)this.interval=setInterval(()=>this.tick(),desired);
 }
 emit(name,detail){if(this.deferVisualEvents&&['state','position'].includes(name)){(this.deferredVisualEvents??=new Set()).add(name);return;}this.dispatchEvent(new CustomEvent(name,{detail}));}
 async audio(){if(!this.context){this.context=new AudioContext();this.gain=this.context.createGain();this.gain.gain.value=.2;this.compressor=this.context.createDynamicsCompressor();this.gain.connect(this.compressor);this.compressor.connect(this.context.destination);}await this.context.resume();}
 enabled(ch){const c=this.channels[ch];if(c?.mute)return false;for(const k in this.channels)if(this.channels[k]?.solo)return !!c?.solo;return true;}
 load(song,prefs={},options={}){this.cancelFill();this.needsSeek=!!options.deferSeek;if(!options.preservePlaying)this.playing=false;this.song=song;this.speed=prefs.speed||1;this.transpose=prefs.transpose||0;this.gainFactor=prefs.gain??1;this.endAt=null;this.channels=prefs.channels||{};this.loopA=prefs.loopA??null;this.loopB=prefs.loopB??null;this.loop=!!prefs.loop;this.transitionEntry=Number.isFinite(prefs.transitionEntry)?prefs.transitionEntry:null;for(const c of song.channels)if(!this.channels[c.id])this.channels[c.id]={volume:1,pan:null,mute:false,solo:false,program:-1};if(!options.deferSeek)this.seek(0,options);else{this.position=0;this.index=0;this.resetRuntime();}this.syncTimer();this.emit('state');}
 prefs(){return {transitionEntry:this.transitionEntry,speed:this.speed,transpose:this.transpose,gain:this.gainFactor,channels:this.channels,loopA:this.loopA,loopB:this.loopB,loop:this.loop};}
 async play(options={}){if(!this.song)return;const wasTransition=!!(this.inTransition||options.transition);this.playing=true;try{if(!this.native||this.forcePreview)await this.audio();let pos=this.position>=this.song.duration?0:this.position;if(Number.isFinite(options.startAt)){pos=Math.max(0,Math.min(this.song.duration,options.startAt));}else if(options.firstNote&&this.song.notes.length){pos=Math.max(0,this.song.notes.reduce((v,n)=>Math.min(v,n.start),Infinity));}else if(options.fast&&pos===0&&this.song.notes.length)pos=Math.max(0,this.song.notes.reduce((v,n)=>Math.min(v,n.start),Infinity));if(this.needsSeek||pos>0||this.index>0||this.position!==pos||wasTransition)this.seek(pos,{transportResume:true,transition:wasTransition});else{this.position=pos;this.inTransition=false;}this.last=performance.now();this.syncTimer();this.tick();this.emit('state');}catch(e){this.playing=false;this.syncTimer();this.emit('state');this.emit('error','Não foi possível iniciar o áudio: '+e.message);}}
 pause(){this.cancelFill();this.playing=false;this.silence();this.syncTimer();this.emit('state');}
 stop(){this.pause();this.seek(0);this.emit('state');}
 silence(){this.inTransition=false;window.desktop?.reset();this.stopPreviewVoices();this.activeNotes.clear();this.activity=[];this.syncTimer();}
 stopPreviewVoices(){
  // Released notes and drum hits can still be fading after leaving the key map.
  for(const osc of this.previewOscillators){try{osc.stop();}catch{}}
  this.previewOscillators.clear();
  this.previewVoices.clear();
  this.previewSustain.fill(false);
 }
 // Release on the outgoing clock, before the callback can start another song.
 // Explicit Note Off covers devices that ignore channel mode controllers.
 releaseForTransition(){
  if(this.native&&!this.forcePreview){
   const batch=[];
   for(const v of this.activeNotes.values())if(Number.isInteger(v.note))batch.push([128|v.ch,v.note,0]);
   for(let ch=0;ch<16;ch++){
    const cc=176|ch;
    batch.push([cc,64,0],[cc,66,0],[cc,123,0],[cc,120,0]);
   }
   this.send(batch);
  }
  this.stopPreviewVoices();
  this.activeNotes.clear();
  this.activity=[];
 }
 resetRuntime(){this.lastGlobalReset=-1;this.runtime=Array.from({length:16},()=>({program:0,bankMsb:0,bankLsb:0,activeMsb:0,activeLsb:0,volume:100,expression:127,pan:64,bend:8192,sustain:false}));}
 seek(sec,options={}){
  this.needsSeek=false;
  this.cancelFill();
  if(!this.inTransition){
   if(options.transition)this.releaseForTransition();
   else this.silence();
  }
  this.prepareNativeKey?.();
  this.inTransition=false;
  this.position=Math.max(0,Math.min(this.song?.duration||0,Number(sec)||0));
  this.index=0;
  this.resetRuntime();

  // Initialize the device BEFORE the song. A program change after the file's
  // last bank select can switch patches even when the program number is unchanged.
  let batch=[];
  for(let ch=0;ch<16;ch++)batch.push([176|ch,64,0],[176|ch,123,0],[176|ch,121,0],[224|ch,0,64]);
  for(const channel of this.song?.channels||[])batch.push(...this.channelMessages(channel.id));

  // Chase the setup in file order. A SysEx reset invalidates earlier channel state.
  const events=this.song?.events||[];
  let prelude=true;
  while(this.index<events.length&&events[this.index].sec<this.position){
   const e=events[this.index++];
   if(e.type==='sysex'){
    this.send(batch);
    batch=[];
    this.handleSysex(e,false);
   }else if(e.type==='channel'){
    if(e.kind===9&&e.data[1]>0)prelude=false;
    // Preserve releases in a fast-start prelude, but never replay historical attacks on seek.
    if(!prelude&&e.kind<11)continue;
    this.updateRuntime(e);
    const msg=this.transform(e,false);
    if(msg)batch.push(msg);
   }
  }
  if(this.playing&&this.song&&this.position>0){
   for(const n of this.song.notes){
    if(n.start>=this.position||(n.sustainEnd??n.end)<=this.position||n.ch===9||n.start<this.lastGlobalReset)continue;
    const m=this.transform({type:'channel',status:144|n.ch,kind:9,ch:n.ch,data:[n.note,n.velocity]});
    if(!m)continue;
    batch.push(m);
    const held=n.end>this.position;
    this.activeNotes.set(++this.voiceId,{ch:n.ch,note:m[1],raw:n.note,velocity:n.velocity,outputVelocity:m[2],held});
    if(!held)batch.push([128|n.ch,m[1],0]);
   }
  }
  this.send(batch);
  this.last=performance.now();
  this.emit('position');
  if(!options.transportResume)this.emit('seek');
 }
 handleSysex(e,scheduled){
  const reset=MidiCore.isResetSysex(e);
  if(reset){
   this.resetRuntime();
   this.lastGlobalReset=e.sec;
   this.activeNotes.clear();
   if(!this.native||this.forcePreview)this.stopPreviewVoices();
  }
  if(this.native&&!this.forcePreview&&!scheduled){
   window.desktop?.sendLong(e.status===240?Uint8Array.from([240,...e.data]):Array.from(e.data));
  }
  if(reset&&!scheduled){
   const overrides=[];
   for(const c of this.song?.channels||[])overrides.push(...this.overrideMessages(c.id));
   this.send(overrides);
  }
 }
 // A file reset must not trigger a second copy of its program, bank and pan.
 overrideMessages(ch){
  const c=this.channels[ch]||{},messages=[];
  if(c.program>=0)messages.push([176|ch,0,0],[176|ch,32,0],[192|ch,c.program]);
  const level=this.enabled(ch)?(c.volume??1)*this.volume*this.gainFactor:0;
  if(level!==1)messages.push([176|ch,7,Math.min(127,Math.round(this.runtime[ch].volume*level))]);
  if(c.pan!=null)messages.push([176|ch,10,c.pan]);
  return messages;
 }
 updateRuntime(e){const r=this.runtime[e.ch];if(e.kind===12){r.program=e.data[0];r.activeMsb=r.bankMsb;r.activeLsb=r.bankLsb;}if(e.kind===14)r.bend=e.data[0]+e.data[1]*128;if(e.kind===11){if(e.data[0]===0)r.bankMsb=e.data[1];if(e.data[0]===32)r.bankLsb=e.data[1];if(e.data[0]===7)r.volume=e.data[1];if(e.data[0]===11)r.expression=e.data[1];if(e.data[0]===10)r.pan=e.data[1];if(e.data[0]===64)r.sustain=e.data[1]>=64;if(e.data[0]===121){r.expression=127;r.bend=8192;r.sustain=false;}}}
 // A later bank select only takes effect at the next program change.
 patchMessages(ch){
  const r=this.runtime[ch],program=this.channels[ch]?.program;
  if(program>=0)return [[176|ch,0,0],[176|ch,32,0],[192|ch,program]];
  const messages=[[176|ch,0,r.activeMsb],[176|ch,32,r.activeLsb],[192|ch,r.program]];
  if(r.bankMsb!==r.activeMsb)messages.push([176|ch,0,r.bankMsb]);
  if(r.bankLsb!==r.activeLsb)messages.push([176|ch,32,r.bankLsb]);
  return messages;
 }
 channelMessages(ch){let c=this.channels[ch]||{},r=this.runtime[ch],enabled=this.enabled(ch),requested=(c.volume??1)*this.volume*this.gainFactor,raw=Math.max(1,r.volume),controllerScale=Math.min(requested,127/raw),msgs=[...this.patchMessages(ch),[176|ch,7,Math.min(127,Math.round(r.volume*requested*(enabled?1:0)))],[176|ch,10,c.pan??r.pan]];if(enabled&&requested>controllerScale&&r.expression<127)msgs.push([176|ch,11,Math.min(127,Math.round(r.expression*requested/controllerScale))]);return msgs;}
 refresh(){if(!this.song)return;const batch=[];for(const channel of this.song.channels)batch.push(...this.channelMessages(channel.id));this.send(batch);this.emit('settings');}
 setProgram(ch,program){if(!this.channels[ch]||!Number.isInteger(program)||program< -1||program>127)return;const voices=Array.from(this.activeNotes.values()).filter(v=>v.ch===ch),r=this.runtime[ch],batch=[[176|ch,64,0]];for(const v of voices)if(Number.isInteger(v.note))batch.push([128|ch,v.note,0]);this.channels[ch].program=program;
 batch.push(...this.patchMessages(ch));if(r.sustain)batch.push([176|ch,64,127]);if(this.playing)for(const v of voices)if(Number.isInteger(v.note)){batch.push([144|ch,v.note,v.outputVelocity??v.velocity]);if(!v.held)batch.push([128|ch,v.note,0]);}this.send(batch);this.emit('settings');}
 restoreChannel(ch){if(!this.channels[ch])return;this.channels[ch]={...MixerCore.DEFAULT};this.refresh();}
 restoreMix(){this.channels=Object.fromEntries((this.song?.channels||[]).map(c=>[c.id,{...MixerCore.DEFAULT}]));this.gainFactor=1;this.refresh();}
 setSpeed(s){if(this.playing&&!this.fill)this.tick();this.speed=Math.max(.25,Math.min(2,s));this.last=performance.now();this.emit('settings');}
 setTranspose(n){n=Number(n);if(!Number.isFinite(n))return;n=Math.max(-12,Math.min(12,Math.round(n)));if(n===this.transpose)return;const notes=Array.from(this.activeNotes.values()).filter(v=>v.ch!==9),channels=[...new Set(notes.map(v=>v.ch))],batch=[];
 // Only retune melodic voices. Do not reset the device, clock, drums or controllers.
 for(const ch of channels)batch.push([176|ch,64,0]);for(const v of notes)if(Number.isInteger(v.note))batch.push([128|v.ch,v.note,0]);this.transpose=n;for(const ch of channels)if(this.runtime[ch].sustain)batch.push([176|ch,64,127]);for(const v of notes){v.note=v.raw+n;if(v.note<0||v.note>127){v.note=null;continue;}batch.push([144|v.ch,v.note,v.outputVelocity??v.velocity]);if(!v.held)batch.push([128|v.ch,v.note,0]);}this.send(batch);this.emit('settings');this.emit('position');}
 track(e,m){const ch=e.ch,kind=e.kind;if(kind===9&&e.data[1]>0&&m&&this.enabled(ch))this.activity[ch]={at:performance.now(),velocity:m[2],note:m[1],serial:++this.activitySerial};if(kind===9&&e.data[1]>0&&this.enabled(ch))this.activeNotes.set(++this.voiceId,{ch,note:m?m[1]:null,raw:e.data[0],velocity:e.data[1],outputVelocity:m?.[2]??e.data[1],held:true});else if(kind===8||kind===9){for(const [id,v]of this.activeNotes)if(v.ch===ch&&v.raw===e.data[0]&&v.held){v.held=false;if(!this.runtime[ch].sustain)this.activeNotes.delete(id);break;}}else if(kind===11){if(e.data[0]===64&&e.data[1]<64)for(const[id,v]of this.activeNotes)if(v.ch===ch&&!v.held)this.activeNotes.delete(id);if([120,123,121].includes(e.data[0]))for(const[id,v]of this.activeNotes)if(v.ch===ch){if(e.data[0]===121&&v.held)continue;if(e.data[0]===123&&this.runtime[ch].sustain)v.held=false;else this.activeNotes.delete(id);}}}
 setGain(v){this.gainFactor=Math.max(0,Math.min(255/128,Number(v)||0));this.setVolume(this.volume);this.emit('settings');}
 setVolume(v){this.volume=Math.max(0,Math.min(1,v));let batch=[];for(let ch=0;ch<16;ch++){const controllers=this.channelMessages(ch).filter(m=>(m[0]>>4)===11&&[7,11].includes(m[1]));if(!controllers.some(m=>m[1]===11))controllers.push([176|ch,11,this.runtime[ch].expression]);batch.push(...controllers);}this.send(batch);}
 transform(e,checkNotes=true){if(e.type!=='channel')return null;let d=e.data.slice(),c=this.channels[e.ch]||{};if([8,9,10].includes(e.kind)){if(checkNotes&&!this.enabled(e.ch)&&!(e.kind===8||e.kind===9&&!e.data[1]))return null;if(e.ch!==9){d[0]+=this.transpose;if(d[0]<0||d[0]>127)return null;}}if(e.kind===12&&c.program>=0)d[0]=c.program;if(e.kind===11&&[0,32].includes(d[0])&&c.program>=0)d[1]=0;if(e.kind===11&&d[0]===7)d[1]=Math.min(127,Math.round(d[1]*(c.volume??1)*this.volume*this.gainFactor*(this.enabled(e.ch)?1:0)));if(e.kind===11&&d[0]===11){const requested=(c.volume??1)*this.volume*this.gainFactor,raw=Math.max(1,this.runtime[e.ch]?.volume??100),controllerScale=Math.min(requested,127/raw);if(requested>controllerScale)d[1]=Math.min(127,Math.round(d[1]*requested/controllerScale));}if(this.native&&!this.forcePreview&&e.kind===9&&d[1]>0){const requested=(c.volume??1)*this.volume*this.gainFactor,raw=Math.max(1,this.runtime[e.ch]?.volume??100),controllerScale=Math.min(requested,127/raw);if(requested>controllerScale)d[1]=Math.min(127,Math.round(d[1]*requested/controllerScale));}if(e.kind===11&&d[0]===10&&c.pan!=null)d[1]=c.pan;return [e.status,...d];}
 send(messages){if(!messages.length)return;if(this.native&&!this.forcePreview){for(let i=0;i<messages.length;i+=1000)window.desktop?.send(messages.slice(i,i+1000));}else for(const m of messages)this.preview(m);}
 tick(){let now=performance.now();this.syncTimer();if(this.fill){this.tickFill(now);return;}if(!this.playing||!this.song){this.last=now;return;}if((!this.native||this.forcePreview)&&this.context?.state==='suspended')this.context.resume().catch(()=>{});let dt=(now-this.last)/1000;this.last=now;
 // Delayed UI ticks still count toward musical time, including compatibility output.
 this.position+=dt*this.speed;
 if(this.loop&&this.loopA!=null&&this.loopB>this.loopA&&this.position>=this.loopB){this.seek(this.loopA);return;}
 let batch=[];while(this.index<this.song.events.length&&this.song.events[this.index].sec<=this.position){let e=this.song.events[this.index++];if(e.type==='sysex'){if(!this.nativeTimelineRunning)this.send(batch);batch=[];this.handleSysex(e,this.nativeTimelineRunning);continue;}if(e.type!=='channel')continue;this.updateRuntime(e);let m=this.transform(e);if(m&&!this.nativeTimelineRunning)batch.push(m);if(m||[8,9].includes(e.kind))this.track(e,m);}
 if(!this.nativeTimelineRunning)this.send(batch);const paintGap=this.lowSpec?66:40;if(now-(this.lastPositionPaint??-Infinity)>=paintGap){this.lastPositionPaint=now;this.emit('position');}if(this.fill)return;if(this.position>=Math.min(this.song.duration,this.endAt??this.song.duration)){this.position=Math.min(this.song.duration,this.endAt??this.song.duration);const ending=new CustomEvent('before-ended',{cancelable:true});this.dispatchEvent(ending);if(ending.defaultPrevented)return;this.pause();this.emit('ended');}}
 // A fill freezes new attacks while the notes already sounding keep their original releases.
 startFill(done,options={}){if(this.fill||!this.playing||!this.song)return false;const origin=this.position;
 const tempo=[...(this.song.tempoMap||[])].reverse().find(e=>e.sec<=origin)?.tempo||60000000/(this.song.bpm||120);
 const meter=this.song.events.filter(e=>e.type==='meta'&&e.meta===88&&e.sec<=origin&&e.data.length>=2).at(-1);
 const beats=meter?meter.data[0]*4/Math.pow(2,meter.data[1]):4,beat=tempo/1000000/this.speed,duration=options.plan?.duration??beat*Math.max(.25,Math.min(32,beats));
 const events=[];for(let idx=this.index;idx<this.song.events.length;idx++){const e=this.song.events[idx];if(e.sec<origin)continue;if(e.sec>origin+duration*this.speed)break;if(e.type!=='channel'||e.ch===9)continue;if(e.kind===8||e.kind===9&&!e.data[1]||e.kind===11&&e.data[0]===64)events.push({at:(e.sec-origin)/this.speed,event:e});}
 const hits=[[0,36,95],[.25,38,85],[.5,45,88],[.625,47,91],[.75,48,96],[.8125,48,88],[.875,50,103],[.9375,38,108]];
 const strokes=options.plan?.hits||hits.map(([phase,note,velocity])=>({at:phase*duration,note,velocity}));for(const {at,note,velocity}of strokes){events.push({at,message:[153,note,velocity]},{at:Math.min(duration,at+([41,43].includes(note)?.16:[45,47,48,50].includes(note)?.1:.06)),message:[137,note,0]});}events.sort((a,b)=>a.at-b.at);
 const ch9Vol=this.channels[9]?.mute?1:(this.channels[9]?.volume??1);
 this.fill={start:performance.now(),origin,duration,speed:this.speed,events,index:0,done,plan:options.plan||null,drumNotes:[...new Set(strokes.map(h=>h.note))]};this.send([[185,11,127],[185,7,Math.min(127,Math.round(100*ch9Vol*this.volume*this.gainFactor))]]);this.syncTimer();this.emit('fill');return true;}
 cancelFill(){if(!this.fill)return;const notes=this.fill.drumNotes||[36,38,41,43,45,47,48,50];this.fill=null;for(const n of notes)this.send([[137,n,0]]);if(this.song)this.send(this.channelMessages(9));this.syncTimer();this.emit('fill');}
 tickFill(now){const f=this.fill,elapsed=(now-f.start)/1000;this.last=now;let batch=[];while(f.index<f.events.length&&f.events[f.index].at<=elapsed){const item=f.events[f.index++];if(item.message)batch.push(item.message);else{this.updateRuntime(item.event);const m=this.transform(item.event);if(m)batch.push(m);this.track(item.event,m);}}this.send(batch);this.position=Math.min(this.song.duration,f.origin+Math.min(elapsed,f.duration)*(f.speed??this.speed));this.emit('position');if(elapsed>=f.duration){this.releaseForTransition();this.inTransition=true;this.fill=null;this.syncTimer();this.emit('fill');f.done();}}
 preview(m){if(!this.context)return;const ch=m[0]&15,kind=m[0]>>4,key=ch+':'+m[1];
 if(kind===11){if(m[1]===64||m[1]===121){this.previewSustain[ch]=m[1]===64&&m[2]>=64;if(!this.previewSustain[ch])for(const[k,v]of this.previewVoices)if(k.startsWith(ch+':')&&v.released){v.gain.gain.setTargetAtTime(0,this.context.currentTime,.02);v.osc.stop(this.context.currentTime+.15);this.previewVoices.delete(k);}}if([120,123].includes(m[1]))for(const [k,v]of this.previewVoices)if(k.startsWith(ch+':')){try{v.osc.stop()}catch{}this.previewVoices.delete(k);}if(m[1]===7){const c=this.channels[ch]||{},r=this.runtime[ch],enabled=this.enabled(ch),scale=enabled?(r.volume/127)*(c.volume??1)*this.volume*this.gainFactor:0;for(const [k,v]of this.previewVoices)if(k.startsWith(ch+':'))v.gain.gain.setTargetAtTime(v.level*(m[2]>0?Math.max(m[2]/127,scale):0),this.context.currentTime,.02);}return;}
 if(kind===14){const bend=(m[1]+m[2]*128-8192)/8192*200;for(const[k,v]of this.previewVoices)if(k.startsWith(ch+':')&&v.osc.detune)v.osc.detune.setTargetAtTime(bend,this.context.currentTime,.01);return;}
 if(kind===9&&m[2]){
 if(this.previewVoices.has(key)){try{this.previewVoices.get(key).osc.stop()}catch{}}
 else{const maxVoices=this.lowSpec?20:40;if(this.previewVoices.size>=maxVoices){const oldestKey=this.previewVoices.keys().next().value,oldest=this.previewVoices.get(oldestKey);if(oldest){try{oldest.osc.stop();}catch{}this.previewVoices.delete(oldestKey);}}}
 const t=this.context.currentTime,r=this.runtime[ch],c=this.channels[ch]||{},program=c.program>=0?c.program:r.program,panValue=c.pan??r.pan;
 const osc=this.context.createOscillator(),gain=this.context.createGain(),pan=panValue===64?null:this.context.createStereoPanner();let level=m[2]/127*.18;osc.frequency.value=440*Math.pow(2,(m[1]-69)/12);osc.detune.value=(r.bend-8192)/8192*200;osc.type=program>=32&&program<40?'triangle':program>=16&&program<24?'sawtooth':program>=80&&program<88?'square':'sine';gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level*(r.volume/127)*(c.volume??1)*this.volume*this.gainFactor,t+.006);gain.gain.setTargetAtTime(level*.65*(r.volume/127)*(c.volume??1)*this.volume*this.gainFactor,t+.02,.18);osc.connect(gain);if(pan){pan.pan.value=(panValue-64)/64;gain.connect(pan);pan.connect(this.gain);}else gain.connect(this.gain);this.previewOscillators.add(osc);const disconnect=()=>{this.previewOscillators.delete(osc);osc.disconnect?.();gain.disconnect?.();pan?.disconnect?.();};osc.onended=disconnect;
 if(ch===9){const tom={41:76,43:92,45:112,47:138,48:164,50:195}[m[1]],kick=[35,36].includes(m[1]),freq=tom|| (kick?125:420),decay=tom?(m[1]<=43?.28:.2):kick?.2:.12;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(tom?freq*.55:kick?38:150,t+decay*.8);gain.gain.setValueAtTime(level*(c.volume??1)*this.volume*this.gainFactor,t);gain.gain.exponentialRampToValueAtTime(.0001,t+decay);osc.type=tom||kick?'sine':'square';osc.start();osc.stop(t+decay+.01);return;}
 osc.start();this.previewVoices.set(key,{osc,gain,level});osc.onended=()=>{disconnect();if(this.previewVoices.get(key)?.osc===osc)this.previewVoices.delete(key);};
 }else if(kind===8||kind===9){const v=this.previewVoices.get(key);if(v){if(this.previewSustain[ch]){v.released=true;return;}v.gain.gain.setTargetAtTime(0,this.context.currentTime,.045);v.osc.stop(this.context.currentTime+.3);this.previewVoices.delete(key);}}}
}
window.AuroraPlayer=AuroraPlayer;
