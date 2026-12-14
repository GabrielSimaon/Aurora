'use strict';
function mountMixerActivity(frame){
 const rack=document.createElement('div');rack.id='mixerActivity';rack.className='mixer-activity';rack.setAttribute('aria-label','Atividade MIDI por canal');
 const details=document.createElement('details');details.id='mixerDetails';details.className='mixer-details';const summary=document.createElement('summary');summary.textContent='Timbres, volumes e mixagem';details.append(summary);
 const toolbar=document.querySelector('.remote-mix-toolbar');toolbar.after(rack,details);
 for(const node of [document.querySelector('.remote-mix-toolbar+p.hint'),document.querySelector('#panel>p.hint'),document.querySelector('#remoteChannels'),document.querySelector('#remotePrefs')])if(node)details.append(node);
 rack.innerHTML=frame.channels.map(c=>'<div class="midi-activity-row" data-channel="'+c.id+'"><span class="activity-channel">'+String(c.id+1).padStart(2,'0')+'</span><div class="activity-segments" role="meter" aria-label="Atividade do canal '+(c.id+1)+'" aria-valuemin="0" aria-valuemax="127" aria-valuenow="0">'+Array.from({length:20},(_,i)=>'<i class="'+(i<12?'green':i<17?'yellow':'red')+'"></i>').join('')+'</div><button class="activity-name" title="Abrir ajustes deste instrumento"></button><span class="activity-notes"></span><button class="activity-mute" title="Silenciar canal" aria-label="Silenciar canal '+(c.id+1)+'">M</button><button class="activity-solo" title="Solo" aria-label="Solo do canal '+(c.id+1)+'">S</button></div>').join('');
 const rows=new Map();
 for(const row of rack.querySelectorAll('.midi-activity-row')){
  const ch=Number(row.dataset.channel),meter=row.querySelector('.activity-segments'),muteBtn=row.querySelector('.activity-mute'),soloBtn=row.querySelector('.activity-solo'),name=row.querySelector('.activity-name'),notes=row.querySelector('.activity-notes');
  muteBtn.onclick=()=>send('mute',ch);soloBtn.onclick=()=>send('solo',ch);
  name.onclick=()=>{details.open=true;const select=document.querySelector('.remote-channel[data-id="'+ch+'"] .program');select?.focus();select?.scrollIntoView({block:'nearest'});};
  rows.set(ch,{row,meter,segments:Array.from(meter.children),name,notes,muteBtn,soloBtn,steps:0,level:-1,nameText:'',nameTitle:'',notesText:'',notesTitle:'',mute:null,solo:null,sounding:false,mutedClass:false,attacking:false,serial:''});
 }
 window._mixerActivityRows=rows;
}
const _actNoteNames=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function updateMixerActivity(frame){
 const rows=window._mixerActivityRows;if(!rows)return;
 const actByCh=Array(16);if(frame.activity)for(let i=0;i<frame.activity.length;i++)actByCh[frame.activity[i].ch]=frame.activity[i];
 let notesByCh=null;
 if(!frame.activity){notesByCh=Array.from({length:16},()=>[]);for(const n of frame.notes||[])if(Number.isInteger(n.note))notesByCh[n.ch].push(n);}
 for(const channel of frame.channels){
  const ref=rows.get(channel.id);if(!ref)continue;
  const activity=actByCh[channel.id],notes=activity?null:(notesByCh?.[channel.id]||[]);
  const level=activity?.level??notes.reduce((peak,n)=>Math.max(peak,n.velocity),0),steps=Math.ceil(level/127*20),program=channel.program>=0?channel.program:activity?.program??channel.originalProgram;
  const nameText=channel.id===9?'Bateria':MidiCore.GM[program]||channel.name||'Instrumento',nameTitle='Canal '+(channel.id+1)+' · '+nameText+' — clique para ajustar';
  if(nameText!==ref.nameText){ref.nameText=nameText;ref.name.textContent=nameText;}
  if(nameTitle!==ref.nameTitle){ref.nameTitle=nameTitle;ref.name.title=nameTitle;}
  const rawNotes=activity?.notes||notes.map(n=>n.note);let notesTitle='',notesText='';
  for(let i=0;i<rawNotes.length;i++){const n=rawNotes[i],lbl=_actNoteNames[n%12]+(Math.floor(n/12)-1);notesTitle=i?notesTitle+' '+lbl:lbl;if(i<3)notesText=notesTitle;}
  if(notesText!==ref.notesText){ref.notesText=notesText;ref.notes.textContent=notesText;}
  if(notesTitle!==ref.notesTitle){ref.notesTitle=notesTitle;ref.notes.title=notesTitle;}
  if(level!==ref.level){ref.level=level;ref.meter.setAttribute('aria-valuenow',String(level));}
  if(steps!==ref.steps){if(steps>ref.steps){for(let i=ref.steps;i<steps;i++)ref.segments[i].classList.add('lit');}else{for(let i=steps;i<ref.steps;i++)ref.segments[i].classList.remove('lit');}ref.steps=steps;}
  const sounding=level>0,muted=!!channel.mute,solo=!!channel.solo,serial=String(activity?.serial??0),attacking=serial!==ref.serial&&sounding;
  if(sounding!==ref.sounding){ref.sounding=sounding;ref.row.classList.toggle('sounding',sounding);}
  if(muted!==ref.mutedClass){ref.mutedClass=muted;ref.row.classList.toggle('channel-muted',muted);}
  if(attacking!==ref.attacking){ref.attacking=attacking;ref.row.classList.toggle('attacking',attacking);}
  ref.serial=serial;
  if(muted!==ref.mute){ref.mute=muted;ref.muteBtn.classList.toggle('active',muted);ref.muteBtn.setAttribute('aria-pressed',String(muted));}
  if(solo!==ref.solo){ref.solo=solo;ref.soloBtn.classList.toggle('active',solo);ref.soloBtn.setAttribute('aria-pressed',String(solo));}
 }
}
