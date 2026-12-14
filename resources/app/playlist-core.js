(function(root){'use strict';
const canPlay=s=>!!(s&&(s.parsed||!s.missing&&(s.bytes||s.bytesKey||s.midiPaths?.length)));
const collator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
const SIGNATURE="vanBasco's MIDI Player playlist file";
function fold(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');}
function fields(line){let out=[],s='',quoted=false;for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){s+='"';i++;}else quoted=!quoted;}else if(c===';'&&!quoted){out.push(s);s='';}else s+=c;}if(quoted)throw Error('Aspas incompletas no VPL.');out.push(s);return out;}
function decode(b){
 if(typeof b==='string')return b.replace(/^\uFEFF/,'');
 const bytes=b instanceof Uint8Array?b:new Uint8Array(b);
 if(bytes[0]===255&&bytes[1]===254||bytes[1]===0&&bytes[3]===0)return new TextDecoder('utf-16le').decode(bytes);
 if(bytes[0]===254&&bytes[1]===255||bytes[0]===0&&bytes[2]===0)return new TextDecoder('utf-16be').decode(bytes);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
 catch{return new TextDecoder('windows-1252').decode(bytes);}
}
function parseVpl(bytes,{tolerant=false}={}){
 const lines=decode(bytes).replace(/[\0\x1a]+(?=\s*$)/g,'').split(/\r\n?|\n/);
 let cursor=0;
 const skip=()=>{while(cursor<lines.length&&!lines[cursor].trim())cursor++;};
 skip();
 if(lines[cursor++]?.trim().toLowerCase()!==SIGNATURE.toLowerCase())throw Error('Cabeçalho VPL não reconhecido.');
 skip();
 const head=fields(lines[cursor++]||'');
 if(head.length<4)throw Error('Configuração da playlist incompleta.');
 const entries=[],issues=[];
 const number=(v,d)=>v?.trim()&&Number.isFinite(Number(v.replace(',','.')))?Number(v.replace(',','.')):d;
 for(;cursor<lines.length;cursor++){
  if(!lines[cursor].trim())continue;
  try{
   const f=fields(lines[cursor]);
   const sourcePath=f[1]?.trim()||f[0]?.trim();
   if(!sourcePath||!/\.(mid|midi|kar|rmi)$/i.test(sourcePath)||sourcePath.includes('\0'))throw Error('Caminho MIDI inválido ou tipo não suportado');
   const mute=number(f[3],0)&65535,reduce=number(f[4],0)&65535,channels={};
   for(let ch=0;ch<16;ch++)if((mute|reduce)&(1<<ch))channels[ch]={mute:!!(mute&(1<<ch)),volume:reduce&(1<<ch)?.25:1,pan:null,program:-1,solo:false};
   entries.push({title:f[0].trim(),sourcePath,vplLine:cursor+1,customRank:number(f[2],entries.length),
    prefs:{speed:Math.max(.25,Math.min(2,number(f[5],1))),transpose:Math.round(Math.max(-12,Math.min(12,number(f[6],0)))),
     gain:Math.max(0,Math.min(255,number(f[7],128)))/128,channels},vplFields:f.slice(8),reduceMask:reduce});
  }catch(error){
   if(!tolerant)throw Error(error.message+' na linha '+(cursor+1)+'.');
   issues.push({line:cursor+1,error:error.message});
  }
 }
 if(!entries.length&&issues.length)throw Error('Nenhum caminho MIDI válido. Confira a linha '+issues[0].line+' do VPL.');
 return {name:head[0]||'Playlist',headerFields:head.slice(1),entries,issues};
}
function ansi(text){const decoder=new TextDecoder('windows-1252');let map=new Map();for(let i=0;i<256;i++)map.set(decoder.decode(Uint8Array.of(i)),i);let out=[];for(const c of text){if(!map.has(c))throw Error('O formato ANSI do VanBasco não aceita o caractere “'+c+'”. Renomeie a playlist ou exporte no formato Aurora.');out.push(map.get(c));}return Uint8Array.from(out);}
const quote=s=>'"'+String(s||'').replace(/[\r\n]/g,' ').replace(/"/g,"'")+'"';
function writeVpl(name,entries){let lines=[SIGNATURE,quote(name)+';0;0;'+entries.length+';1'];entries.forEach((e,i)=>{if(!e.sourcePath)throw Error('Uma música ainda não tem caminho de arquivo.');const p=e.prefs||{},channels=p.channels||{},solo=Object.values(channels).some(c=>c.solo);let mute=0,reduce=0;for(let ch=0;ch<16;ch++){let c=channels[ch]||{};if(c.mute||(solo&&!c.solo))mute|=1<<ch;if(c.volume!=null&&c.volume<=.3)reduce|=1<<ch;}lines.push([quote(e.title||e.name),quote(e.sourcePath),i,mute,reduce,(p.speed||1).toFixed(3),p.transpose||0,Math.max(0,Math.min(255,Math.round((p.gain??1)*128))),...(e.vplFields||[])].join(';'));});return ansi(lines.join('\r\n')+'\r\n');}
function ordered(songs,mode='custom'){let out=songs.map((s,i)=>({s,i}));out.sort((a,b)=>{const an=a.s.title||a.s.name,bn=b.s.title||b.s.name,ai=a.s.parsed||a.s.meta,bi=b.s.parsed||b.s.meta;return mode==='alpha'?collator.compare(an,bn)||a.i-b.i:mode==='alpha-desc'?collator.compare(bn,an)||a.i-b.i:mode==='bpm'?(ai?.bpm||0)-(bi?.bpm||0)||a.i-b.i:mode==='duration'?(ai?.duration||0)-(bi?.duration||0)||a.i-b.i:(a.s.customRank??a.i)-(b.s.customRank??b.i)||a.i-b.i;});return out.map(x=>x.i);}
function visible(s,query='',type='all'){const has=canPlay(s),lyrics=s.parsed?s.parsed.lines.length>0:!!s.meta?.hasLyrics;return (!query||fold((s.title||'')+' '+s.name+' '+(s.sourcePath||'')).includes(fold(query)))&&(type==='all'||type==='lyrics'&&lyrics||type==='instrumental'&&has&&!lyrics||type==='missing'&&!has);}
function move(songs,index,to){if(index===to||index<0||to<0||index>=songs.length||to>=songs.length)return songs;const sorted=ordered(songs,'custom').map(i=>songs[i]),item=songs[index],target=songs[to];let a=sorted.indexOf(item),b=sorted.indexOf(target);sorted.splice(a,1);sorted.splice(b,0,item);sorted.forEach((s,i)=>s.customRank=i);return songs;}
const api={SIGNATURE,parseVpl,writeVpl,decode,fields,fold,ordered,visible,move,canPlay};if(typeof module!=='undefined')module.exports=api;root.PlaylistCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
