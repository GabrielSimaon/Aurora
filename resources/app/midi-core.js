/* Aurora MIDI — parser and writer, no third-party runtime dependencies. */
(function(root){
'use strict';
const GM=('Piano acústico|Piano brilhante|Piano elétrico de cauda|Honky-tonk|Piano elétrico 1|Piano elétrico 2|Cravo|Clavinete|Celesta|Glockenspiel|Caixa de música|Vibrafone|Marimba|Xilofone|Sinos tubulares|Dulcimer|Órgão de barras|Órgão percussivo|Órgão rock|Órgão de igreja|Órgão de palhetas|Sanfona|Harmônica|Bandoneon|Violão nylon|Violão aço|Guitarra jazz|Guitarra limpa|Guitarra abafada|Guitarra overdrive|Guitarra distorcida|Harmônicos de guitarra|Baixo acústico|Baixo elétrico finger|Baixo elétrico palheta|Baixo fretless|Slap bass 1|Slap bass 2|Baixo sintetizado 1|Baixo sintetizado 2|Violino|Viola|Violoncelo|Contrabaixo|Cordas trêmulas|Cordas pizzicato|Harpa|Tímpano|Conjunto de cordas 1|Conjunto de cordas 2|Cordas sintetizadas 1|Cordas sintetizadas 2|Coro Aah|Voz Ooh|Coro sintetizado|Batida de orquestra|Trompete|Trombone|Tuba|Trompete com surdina|Trompa|Metais|Metais sintetizados 1|Metais sintetizados 2|Sax soprano|Sax alto|Sax tenor|Sax barítono|Oboé|Corne inglês|Fagote|Clarinete|Flautim|Flauta|Flauta doce|Flauta de Pã|Garrafa soprada|Shakuhachi|Assobio|Ocarina|Lead quadrado|Lead dente de serra|Lead calliope|Lead chiff|Lead charang|Lead voz|Lead quintas|Lead baixo|Pad new age|Pad quente|Pad polissintetizador|Pad coro|Pad arqueado|Pad metálico|Pad halo|Pad sweep|FX chuva|FX trilha sonora|FX cristais|FX atmosfera|FX brilho|FX goblins|FX ecos|FX ficção científica|Sitar|Banjo|Shamisen|Koto|Kalimba|Gaita de foles|Rabeca|Shanai|Sino|Agogô|Steel drums|Woodblock|Taiko|Tom melódico|Bateria sintetizada|Prato reverso|Traste de guitarra|Respiração|Costa do mar|Pássaros|Telefone|Helicóptero|Aplausos|Tiro').split('|');
const decoders=new Map();
const getDecoder=(enc,fatal=false)=>{const k=enc+(fatal?'!':'');let d=decoders.get(k);if(!d){d=new TextDecoder(enc,fatal?{fatal:true}:undefined);decoders.set(k,d);}return d;};
const decode=(b,enc='auto')=>{if(enc!=='auto')return getDecoder(enc).decode(b);try{return getDecoder('utf-8',true).decode(b);}catch{return getDecoder('windows-1252').decode(b);}};
function parse(input,encoding='auto'){
 let b=input instanceof Uint8Array?input:new Uint8Array(input);const asc=(p,n)=>String.fromCharCode(...b.slice(p,p+n));
 if(asc(0,4)==='RIFF') {if(asc(8,4)!=='RMID')throw Error('Este arquivo RIFF não é um MIDI RMI.');let p=12,found=false;while(p+8<=b.length){let n=new DataView(b.buffer,b.byteOffset+p+4,4).getUint32(0,true);if(p+8+n>b.length)throw Error('Arquivo RMI incompleto.');if(asc(p,4)==='data'){b=b.slice(p+8,p+8+n);found=true;break;}p+=8+n+(n%2);}if(!found)throw Error('MIDI não encontrado dentro do RMI.');}
 let p=0;const need=n=>{if(p+n>b.length)throw Error('Arquivo MIDI incompleto ou corrompido.');};const u8=()=>{need(1);return b[p++]};const u16=()=>u8()*256+u8();const u32=()=>u16()*65536+u16();const tag=()=>String.fromCharCode(u8(),u8(),u8(),u8());const vlq=()=>{let n=0;for(let i=0;i<4;i++){let a=u8();n=n*128+(a&127);if(!(a&128))return n;}throw Error('Delta MIDI inválido.');};
 if(tag()!=='MThd')throw Error('O arquivo não contém um cabeçalho MIDI válido.');let len=u32();if(len<6)throw Error('Cabeçalho MIDI inválido.');need(len);const format=u16(),trackCount=u16(),division=u16();p+=len-6;if(format>1)throw Error('MIDI formato 2 contém sequências independentes e ainda não é suportado.');if(!trackCount||!division)throw Error('Divisão ou número de faixas inválido.');
 const tracks=[],events=[];let seq=0;
 for(let t=0;t<trackCount;t++){
  if(tag()!=='MTrk')throw Error('Bloco de faixa MIDI inválido.');let size=u32();need(size);let end=p+size,tick=0,running=0,te=[];
  while(p<end){tick+=vlq();let s=u8(),data;
   if(s<128){if(!running)throw Error('Running status sem mensagem anterior.');p--;s=running;}
   if(s===255){running=0;let meta=u8(),n=vlq();need(n);data=b.subarray(p,p+n);p+=n;te.push({tick,type:'meta',meta,data,track:t,seq:seq++});}
   else if(s===240||s===247){running=0;let n=vlq();need(n);data=b.subarray(p,p+n);p+=n;te.push({tick,type:'sysex',status:s,data,track:t,seq:seq++});}
   else if(s>=128&&s<240){running=s;let n=((s&240)===192||(s&240)===208)?1:2;data=[];for(let j=0;j<n;j++){let v=u8();if(v>127)throw Error('Dado de canal MIDI inválido.');data.push(v);}te.push({tick,type:'channel',status:s,ch:s&15,kind:s>>4,data,track:t,seq:seq++});}
   else throw Error('Evento MIDI não suportado ou arquivo corrompido.');
   if(p>end)throw Error('Evento excedeu o tamanho da faixa.');
  }
  const names=te.filter(e=>e.type==='meta'&&e.meta===3);tracks.push({name:names.length?decode(names[0].data,encoding):'Faixa '+(t+1),events:te});for(let i=0;i<te.length;i++)events.push(te[i]);
 }
 events.sort((a,b)=>a.tick-b.tick||a.seq-b.seq);
 let tempo=500000,sec=0,last=0;const smpte=!!(division&32768),fps=smpte?256-(division>>8):0,rate=fps===29?30000/1001:fps;if(smpte&&(![24,25,29,30].includes(fps)||!(division&255)))throw Error('Divisão SMPTE inválida.');
 for(const e of events){sec+=(e.tick-last)*(smpte?1/(rate*(division&255)):tempo/1000000/division);e.sec=sec;last=e.tick;if(e.type==='meta'&&e.meta===81&&e.data.length===3)tempo=e.data[0]*65536+e.data[1]*256+e.data[2];}
 const duration=sec;let chans=Array.from({length:16},(_,id)=>({id,used:false,count:0,program:0,name:id===9?'Bateria / percussão':GM[0]}));
 const notes=[],states=chans.map(()=>({program:0,keys:new Map(),pedal:false,sustained:[]}));
 // Resolve releases in event order, including pedal and resets at the same tick.
 // This is also the voice list used to resume playback after a seek.
 function endNote(s,start,e){
  const n={ch:start.ch,note:start.data[0],velocity:start.data[1],start:start.sec,end:e.sec,
   startTick:start.tick,endTick:e.tick,program:start.program,track:start.track,sustainEnd:e.sec,sustainTick:e.tick};
  notes.push(n);
  if(s.pedal)s.sustained.push(n);
 }
 function damp(s,e){
  for(const n of s.sustained){n.sustainEnd=e.sec;n.sustainTick=e.tick;}
  s.sustained.length=0;
 }
 function releaseKeys(s,e){
  for(const q of s.keys.values())for(const start of q)endNote(s,start,e);
  s.keys.clear();
 }
 function silence(s,e){
  releaseKeys(s,e);
  damp(s,e);
 }
 for(const e of events){
  if(isResetSysex(e)){
   for(const s of states){silence(s,e);s.program=0;s.pedal=false;}
   continue;
  }
  if(e.type!=='channel')continue;
  const c=chans[e.ch],s=states[e.ch],key=e.data[0],value=e.data[1];
  if(e.kind===12)s.program=key;
  else if(e.kind===9&&value>0){
   if(!c.used)c.program=s.program;
   e.program=s.program;c.used=true;c.count++;
   if(!s.keys.has(key))s.keys.set(key,[]);
   s.keys.get(key).push(e);
  }else if(e.kind===8||e.kind===9){
   const start=s.keys.get(key)?.shift();
   if(start)endNote(s,start,e);
  }else if(e.kind===11){
   if(key===64||key===121){
    s.pedal=key===64&&value>=64;
    if(!s.pedal)damp(s,e);
   }else if(key===120)silence(s,e);
   else if(key===123)releaseKeys(s,e);
  }
 }
 for(const s of states)silence(s,{sec:duration,tick:last});
 chans.forEach(c=>{c.name=c.id===9?'Bateria / percussão':GM[c.program];});
 let lyricEvents=events.filter(e=>e.type==='meta'&&e.meta===5&&e.data.length);if(!lyricEvents.some(e=>!decode(e.data,encoding).startsWith('@')))lyricEvents=events.filter(e=>e.type==='meta'&&e.meta===1&&e.data.length);
 const grouped=new Map();for(const e of lyricEvents){if(!grouped.has(e.track))grouped.set(e.track,[]);grouped.get(e.track).push(e);}let lyrics=[];for(const g of grouped.values()){if(g.length>lyrics.length)lyrics=g;}
 let lines=[],parts=[];const flush=()=>{if(parts.length){lines.push({start:parts[0].sec,end:parts[parts.length-1].sec,parts});parts=[];}};
 for(const e of lyrics){let s=decode(e.data,encoding);if(s.startsWith('@'))continue;const chunks=s.split(/([\r\n/\\])/);for(const x of chunks){if(/[\r\n/\\]/.test(x))flush();else if(x)parts.push({text:x,sec:e.sec,tick:e.tick});}}flush();
 let metadata=events.filter(e=>e.type==='meta'&&[1,2,3].includes(e.meta)).map(e=>decode(e.data,encoding)).filter(s=>s.startsWith('@T')).map(s=>s.slice(2));
 let tempoEvent=events.find(e=>e.type==='meta'&&e.meta===81&&e.data.length===3);const bpm=tempoEvent?60000000/(tempoEvent.data[0]*65536+tempoEvent.data[1]*256+tempoEvent.data[2]):120;
 const markers=events.filter(e=>e.type==='meta'&&[6,7].includes(e.meta)).map(e=>({sec:e.sec,text:decode(e.data,encoding)}));
 const tempoMap=[{tick:0,sec:0,tempo:500000}];if(!smpte)for(const e of events)if(e.type==='meta'&&e.meta===81&&e.data.length===3)tempoMap.push({tick:e.tick,sec:e.sec,tempo:e.data[0]*65536+e.data[1]*256+e.data[2]});
 return {format,division,smpte,tempoMap,tracks,events,notes,channels:chans.filter(c=>c.used),lines,duration,bpm,metadata,markers};
}
function vlq(n){if(!Number.isInteger(n)||n<0||n>0xfffffff)throw Error('Delta MIDI fora do limite.');let a=[n&127];while((n=Math.floor(n/128)))a.unshift((n&127)|128);return a;}
const word=n=>[(n>>8)&255,n&255],dword=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];
function isResetSysex(e){if(e.type!=='sysex'||e.status!==240)return false;const d=e.data;return d[0]===126&&d[2]===9&&[1,2,3].includes(d[3])||d[0]===67&&(d[1]&240)===16&&d[2]===76&&d[3]===0&&d[4]===0&&d[5]===126&&d[6]===0||d[0]===65&&d[2]===66&&d[3]===18&&d[4]===64&&d[5]===0&&d[6]===127&&d[7]===0;}
function write(song,opts={}){
 let speed=opts.speed||1,transpose=opts.transpose||0;const state=opts.channels||{};const anySolo=Object.values(state).some(c=>c.solo);const enabled=ch=>!state[ch]?.mute&&(!anySolo||state[ch]?.solo);
 const beforeNote=new Map(),volumeAtNote=new Map(),rawVolume=Array(16).fill(100),rawPan=Array(16).fill(64),affected=(song.channels||[]).map(c=>c.id).filter(ch=>state[ch]?.program>=0||(state[ch]?.volume??1)!==1||state[ch]?.pan!=null||(opts.volume??1)!==1);let pending=new Set(affected);
 for(const e of song.events||[]){if(isResetSysex(e)){rawVolume.fill(100);rawPan.fill(64);pending=new Set(affected);}if(e.type!=='channel')continue;if(e.kind===11){if(e.data[0]===7)rawVolume[e.ch]=e.data[1];if(e.data[0]===10)rawPan[e.ch]=e.data[1];}if(e.kind===9&&e.data[1]>0){if(e.seq!=null)volumeAtNote.set(e.seq,rawVolume[e.ch]);if(pending.has(e.ch)){pending.delete(e.ch);const c=state[e.ch]||{},list=[];if(c.program>=0)list.push([176|e.ch,0,0],[176|e.ch,32,0],[192|e.ch,c.program]);if((c.volume??1)!==1||(opts.volume??1)!==1)list.push([176|e.ch,7,Math.max(0,Math.min(127,Math.round(rawVolume[e.ch]*(c.volume??1)*(opts.volume??1))))]);if(c.pan!=null)list.push([176|e.ch,10,c.pan]);if(e.seq!=null)beforeNote.set(e.seq,list);}}}
 let out=[77,84,104,100,0,0,0,6,...word(song.format),...word(song.tracks.length),...word(song.smpte?((song.division&65280)|Math.max(1,Math.min(255,Math.round((song.division&255)*speed)))):song.division)];
 song.tracks.forEach((track,ti)=>{let te=track.events.filter(e=>!(e.type==='meta'&&e.meta===47)).map(e=>({...e,data:Array.from(e.data)}));
 if(!song.smpte){if(ti===0&&!song.events.some(e=>e.type==='meta'&&e.meta===81&&e.tick===0))te.unshift({tick:0,type:'meta',meta:81,data:[7,161,32]});for(const e of te)if(e.type==='meta'&&e.meta===81&&e.data.length===3){let n=Math.max(1,Math.min(16777215,Math.round((e.data[0]*65536+e.data[1]*256+e.data[2])/speed)));e.data=[n>>16,(n>>8)&255,n&255];}}
 te=te.filter(e=>{if(e.type!=='channel')return true;if(!enabled(e.ch))return false;if(e.ch!==9&&[8,9,10].includes(e.kind)&&(e.data[0]+transpose<0||e.data[0]+transpose>127))return false;return true;});for(const e of te)if(e.type==='channel'){
 const c=state[e.ch]||{};if(e.ch!==9&&[8,9,10].includes(e.kind))e.data[0]+=transpose;if(e.kind===12&&c.program!=null&&c.program>=0)e.data[0]=c.program;if(e.kind===11&&[0,32].includes(e.data[0])&&c.program>=0)e.data[1]=0;
 if(e.kind===11&&e.data[0]===7)e.data[1]=Math.max(0,Math.min(127,Math.round(e.data[1]*(c.volume??1)*(opts.volume??1))));if(e.kind===9&&e.data[1]>0){const requested=(c.volume??1)*(opts.volume??1),raw=Math.max(1,volumeAtNote.get(e.seq)??100),controllerScale=Math.min(requested,127/raw);if(requested>controllerScale)e.data[1]=Math.min(127,Math.round(e.data[1]*requested/controllerScale));}if(e.kind===11&&e.data[0]===10&&c.pan!=null)e.data[1]=c.pan;
 }
 if(ti===0)for(const c of song.channels){if(!enabled(c.id))continue;const st=state[c.id]||{};const init=[{status:176|c.id,kind:11,data:[7,Math.max(0,Math.min(127,Math.round(100*(st.volume??1)*(opts.volume??1))))]},{status:176|c.id,kind:11,data:[10,st.pan??64]}];if(st.program!=null&&st.program>=0)init.push({status:176|c.id,kind:11,data:[0,0]},{status:176|c.id,kind:11,data:[32,0]},{status:192|c.id,kind:12,data:[st.program]});te.unshift(...init.map(e=>({...e,ch:c.id,tick:0,type:'channel'})));}
 te=te.flatMap(e=>{const list=beforeNote.get(e.seq);if(e.type==='channel'&&e.kind===9&&e.data[1]>0&&list?.length)return [...list.map(m=>({tick:e.tick,type:'channel',status:m[0],kind:m[0]>>4,ch:e.ch,data:m.slice(1)})),e];return [e];});te.sort((a,b)=>a.tick-b.tick);let bytes=[],prev=0;for(const e of te){bytes.push(...vlq(e.tick-prev));prev=e.tick;if(e.type==='meta'){bytes.push(255,e.meta,...vlq(e.data.length));for(const v of e.data)bytes.push(v);}else if(e.type==='sysex'){bytes.push(e.status,...vlq(e.data.length));for(const v of e.data)bytes.push(v);}else bytes.push(e.status,...e.data);}
 const end=track.events.reduce((n,e)=>Math.max(n,e.tick),prev);bytes.push(...vlq(Math.max(0,end-prev)),255,47,0);out.push(77,84,114,107,...dword(bytes.length));for(const v of bytes)out.push(v);
 });return new Uint8Array(out);
}
function demo(){
 const division=480,track=[{tick:0,type:'meta',meta:3,data:Array.from(new TextEncoder().encode('Aurora • Pequeno ensaio'))},{tick:0,type:'meta',meta:81,data:[7,161,32]}];
 for(const [ch,p] of [[0,0],[1,33],[2,21]])track.push({tick:0,type:'channel',status:192|ch,kind:12,ch,data:[p]});
 const melody=[60,64,67,72,71,67,64,62,60,64,69,67,65,64,62,60];
 for(let i=0;i<32;i++){let tick=i*240,n=melody[i%16];for(const [ch,note,dur,v] of [[0,n,210,95],[1,36+[0,0,5,7][Math.floor(i/8)%4],230,85],[9,i%4===2?38:36,55,90],[9,42,40,65]])track.push({tick,type:'channel',ch,kind:9,status:144|ch,data:[note,v]},{tick:tick+dur,type:'channel',ch,kind:8,status:128|ch,data:[note,0]});if(i%4===0)for(const note of [60,64,67])track.push({tick,type:'channel',ch:2,kind:9,status:146,data:[note,55]},{tick:tick+850,type:'channel',ch:2,kind:8,status:130,data:[note,0]});}
 ['Bem-vindo ao seu novo palco','Solte a voz, sinta a música','Cada nota tem seu lugar','Aurora: a música é sua'].forEach((s,i)=>s.split(' ').forEach((w,j,a)=>track.push({tick:i*1920+j*1920/a.length,type:'meta',meta:5,data:Array.from(new TextEncoder().encode((j===0?'\r':'')+w+' '))})));track.forEach(e=>e.tick=Math.round(e.tick));track.sort((a,b)=>a.tick-b.tick);track.push({tick:8160,type:'meta',meta:47,data:[]});
 return write({format:0,division,smpte:false,tracks:[{events:track}],events:track,channels:[]});
}
function secToTick(song,sec){if(song.smpte){let fps=256-(song.division>>8);return sec*(fps===29?30000/1001:fps)*(song.division&255);}const map=song.tempoMap;let lo=0,hi=map.length;while(lo<hi){let m=(lo+hi)>>1;if(map[m].sec<=sec)lo=m+1;else hi=m;}const t=map[Math.max(0,lo-1)];return t.tick+(sec-t.sec)*1000000*song.division/t.tempo;}
 function tickToSec(song,tick){if(song.smpte){let fps=256-(song.division>>8);return tick/((fps===29?30000/1001:fps)*(song.division&255));}const map=song.tempoMap;let lo=0,hi=map.length;while(lo<hi){let m=(lo+hi)>>1;if(map[m].tick<=tick)lo=m+1;else hi=m;}const t=map[Math.max(0,lo-1)];return t.sec+(tick-t.tick)*t.tempo/1000000/song.division;}
 const api={parse,write,demo,GM,decode,secToTick,tickToSec,isResetSysex};if(typeof module!=='undefined')module.exports=api;root.MidiCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
