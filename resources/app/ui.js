'use strict';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const preferencesDialog=$('#settings');preferencesDialog.classList.add('settings-window');if(!document.querySelector('link[href="mixer-enhancements.css"]')){const mixerStyle=document.createElement('link');mixerStyle.rel='stylesheet';mixerStyle.href='mixer-enhancements.css';document.head.append(mixerStyle);}
const icons={window:'M3 3h18v18H3zM3 8h18M6 5.5h.01m3 0h.01',mic:'M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8',sliders:'M5 3v6m0 6v6m7-18v12m0 5v1m7-18v2m0 6v10M2 9h6M9 15h6m1-10h6',file:'M14 2H5v20h14V7ZM14 2v6h5M8 12h8m-8 4h8',folder:'M3 6V4h6l3 3h9v13H3ZM3 10h18',library:'M4 3v18m5-18v18m5-17 5-1 3 18-5 1z',save:'M4 3h13l4 4v14H3V3Zm3 0v7h10V3M7 21v-7h10v7',list:'M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1',settings:'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9 8a3 3 0 0 1 6 0c0 3-3 2-3 5m0 4h.01',plus:'M12 5v14M5 12h14',shield:'M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6ZM8 12h8',download:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',music:'M9 18V5l11-2v13M9 8l11-2M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0m11-2a3 2 0 1 1-6 0 3 2 0 0 1 6 0',type:'M4 4h16M12 4v16M8 20h8',expand:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',sparkles:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5ZM20 2v4m-2-2h4',gauge:'M4 19a10 10 0 1 1 16 0M12 13l5-6m-5 6h.01',repeat:'M3 8h16l-4-4m4 4-4 4M21 16H5l4 4m-4-4 4-4',close:'m6 6 12 12M6 18 18 6',search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14m5-2 6 6',shuffle:'M3 5h3c5 0 7 14 12 14h3m-4-4 4 4-4 4M3 19h3c2 0 4-3 5-5m3-6c1-2 3-3 4-3h3m-4-4 4 4-4 4',prev:'M5 5v14m14-14-10 7 10 7z',next:'M19 5v14M5 5l10 7-10 7z',stop:'M6 6h12v12H6z',play:'M7 4v16l13-8z',pause:'M7 5h3v14H7zM14 5h3v14h-3z',volume:'M11 4 5 9H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8m3-19a10 10 0 0 1 0 22',image:'M3 3h18v18H3ZM3 17l5-5 5 5 3-3 5 5M16 7h.01'};
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(icons[name]||icons.music)+'"/></svg>';}
function hydrate(root=document){root.querySelectorAll('i[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));}
hydrate();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=s=>{s=Math.max(0,Math.floor(s||0));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
let toastTimer;function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);}
const player=new AuroraPlayer();window.player=player;let songs=[],selected=-1,repeat=false,shuffle=false,view='karaoke',nativeState={ready:false,devices:[]},outputInitialized=false,lastLyric='',lastPaint=0,saveTimer,db;
let config={compact:true,theme:'mint',fontSize:38,font:'Segoe UI',color:'#8df0cc',lineCount:3,offset:0,encoding:'auto',output:'native',volume:.8,autoplay:true,scan:false,repeatAll:false,fastTransitions:true,background:null};
function connectDB(){return new Promise((resolve,reject)=>{let r=indexedDB.open('aurora-midi',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbGet(key){return new Promise((resolve,reject)=>{let r=db.transaction('state').objectStore('state').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbSet(key,value){return new Promise((resolve,reject)=>{let tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
let playbackEntry=null,playbackListId=null;
function currentSongEntry(){return playbackEntry?.parsed===player.song?playbackEntry:songs[selected];}
function prefsCurrent(){const entry=currentSongEntry();if(entry)entry.prefs=structuredClone(player.prefs());}
const storedMidiKeys=new WeakMap();let sessionSave=Promise.resolve();
// Commit archive records and the visible library in the same IndexedDB transaction.
function saveSessionNow(change=null){
 clearTimeout(saveTimer);
 const run=async()=>{
  if(!db)throw Error('Banco local indisponível');
  const current=snapshotLists();
  const lists=change?.lists??current;
  const target=change?.target;
  const metadata={
   selected:target?target.songs.indexOf(currentSongEntry()):selected,config:structuredClone(config),repeat,shuffle,
   activeListId:target?.id??activeListId,playlistName:target?.name??playlistName,
   sortMode:target?.sortMode??sortMode,vplFilePath:target?target.vplFilePath:vplFilePath,
   vplFolderRoot:change?.folder??vplFolderRoot,vplFolderFiles:change?.files??vplFolderFiles,
   vplArchive:change?.archive??vplArchive
  };
  const pendingByBytes=new Map();
  const encode=entry=>{
   const record=serializeSong(entry);
   delete record.bytes;
   if(entry.bytes&&!entry.midiPaths){
    let key=storedMidiKeys.get(entry.bytes)||pendingByBytes.get(entry.bytes);
    if(!key){key='midi-'+crypto.randomUUID();pendingByBytes.set(entry.bytes,key);}
    record.bytesKey=key;
   }
   return record;
  };
  const encodeList=list=>({...list,songs:list.songs.map(encode)});
  const savedLists=lists.map(encodeList);
  const active=savedLists.find(l=>l.id===metadata.activeListId);
  const archived=(change?.writes||[]).map(({key,list})=>({key,record:encodeList(list)}));
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error);
   tx.onabort=()=>reject(tx.error);
   try{
    for(const [bytes,key] of pendingByBytes)store.put(bytes,key);
    for(const {key,record} of archived)store.put(record,key);
    if(change?.removeKey)store.delete(change.removeKey);
    store.put({...metadata,songs:active?.songs||[],lists:savedLists},'session');
   }catch(error){tx.abort();reject(error);}
  });
  for(const [bytes,key] of pendingByBytes)storedMidiKeys.set(bytes,key);
  if(change)applyVplChange(change);
 };
 sessionSave=sessionSave.catch(()=>{}).then(run);
 return sessionSave;
}
async function loadPlaylistBytes(entry){
 if(entry.bytes)return entry.bytes;
 if(entry.bytesKey&&db){
  const stored=await dbGet(entry.bytesKey);
  if(stored){
   entry.bytes=stored instanceof Uint8Array?stored:new Uint8Array(stored);
   storedMidiKeys.set(entry.bytes,entry.bytesKey);
   return entry.bytes;
  }
 }
 if(entry.midiPaths?.length&&window.desktop?.readPlaylistMidi){
  const result=await window.desktop.readPlaylistMidi(entry.midiPaths);
  if(!result||result.error)throw Error(result?.error||'Não foi possível abrir o MIDI.');
  entry.sourcePath=result.sourcePath;
  return (result.bytes instanceof Uint8Array?result.bytes:new Uint8Array(result.bytes));
 }
 throw Error('Arquivo MIDI ausente.');
}
const pendingSongLoads=new WeakMap(),recentSongLoads=new Map();
function rememberDecoded(entry){
 recentSongLoads.delete(entry);
 recentSongLoads.set(entry,true);
 for(const cached of recentSongLoads.keys()){
  if(recentSongLoads.size<=(player.lowSpec?3:6))break;
  if(cached===entry||cached===playbackEntry)continue;
  cached.parsed=null;
  // Drop bytes only if a reload source exists. Imported files may still be unsaved.
  if(cached.midiPaths?.length||cached.bytesKey)cached.bytes=null;
  recentSongLoads.delete(cached);
 }
}
function preparePlaylistSong(entry){
 if(entry.parsed)return Promise.resolve(entry.parsed);
 const pending=pendingSongLoads.get(entry);
 if(pending)return pending;
 const encoding=config.encoding;
 const job=(async()=>{
  const bytes=await loadPlaylistBytes(entry);
  entry.parsed=await parseMidiAsync(bytes,encoding);
  entry.parsedEncoding=encoding===config.encoding?encoding:null;
  entry.missing=false;delete entry.loadError;
  entry.meta={duration:entry.parsed.duration,bpm:entry.parsed.bpm,hasLyrics:entry.parsed.lines.length>0};
  entry.bytes=bytes;
  rememberDecoded(entry);
  return entry.parsed;
 })().finally(()=>pendingSongLoads.delete(entry));
 pendingSongLoads.set(entry,job);
 return job;
}
function persist(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveSessionNow().catch(()=>toast('Não foi possível salvar automaticamente. Exporte um backup Aurora.')),1000);}
async function addFiles(files){let count=0,first=songs.length,rank=nextCustomRank();for(const f of files){if(!/\.(mid|midi|kar|rmi)$/i.test(f.name))continue;if(f.size>50*1024*1024){toast(f.name+': limite de 50 MB por MIDI.');continue;}try{const bytes=new Uint8Array(await f.arrayBuffer());const keep=count<(player.lowSpec?2:6);
 const parsed=await parseMidiAsync(bytes,config.encoding,!keep);
 const meta=keep?{duration:parsed.duration,bpm:parsed.bpm,hasLyrics:parsed.lines.length>0}:parsed;
 songs.push({name:f.name,title:f.name.replace(/\.(mid|midi|kar|rmi)$/i,''),sourcePath:f.sourcePath||'',bytes,parsed:keep?parsed:null,meta,prefs:{},demo:false,customRank:rank++});if(keep)rememberDecoded(songs.at(-1));count++;}catch(e){toast(f.name+': '+e.message);}}if(count){if(!player.playing&&((selected<0&&!player.song)||songs[selected]?.demo))selectSong(first);renderQueue();persist();toast(count+' música'+(count>1?'s adicionadas.':' adicionada.'));}else if(!files.length)toast('Nenhum arquivo selecionado.');}
let selectionPaintJob=0,selectionRequest=0,pendingSelectionRequest=0;
function cancelSongSelection(){selectionRequest++;}
function selectSong(i,play=false,playOptions={}){
 const s=songs[i],listId=activeListId,request=++selectionRequest;
 if(!s)return;
 if(!s.parsed){
  if(!PlaylistCore.canPlay(s)&&!s.midiPaths?.length){if(play)toast('Arquivo ausente. Use Localizar MIDIs para indicar a pasta.');return;}
  const shouldPlay=play||player.playing;
  pendingSelectionRequest=request;
  return preparePlaylistSong(s).then(()=>{
   const index=songs.indexOf(s);
   if(request===selectionRequest&&listId===activeListId&&index>=0)selectSong(index,shouldPlay,playOptions);
  }).catch(error=>{
   if(request!==selectionRequest||listId!==activeListId||!songs.includes(s))return;
   s.missing=true;s.loadError=error.message;renderQueue();sendPanelFrame(true);toast(error.message);
   if(playOptions.advanceOnMissing){
    const order=PlaylistCore.ordered(songs,sortMode),position=order.indexOf(songs.indexOf(s));
    const next=order.slice(position+1).find(index=>PlaylistCore.canPlay(songs[index]))
     ??(config.repeatAll?order.find(index=>PlaylistCore.canPlay(songs[index])):undefined);
    if(next!==undefined)selectSong(next,true,playOptions);
    else if(!player.playing){playlistPlaying=false;renderPlaylistState();sendPanelFrame(true);}
   }
  }).finally(()=>{if(pendingSelectionRequest===request)pendingSelectionRequest=0;});
 }
 const shouldPlay=play||player.playing;prefsCurrent();selected=i;selectedRow=i;playbackEntry=s;playbackListId=activeListId;
 // Nothing visual belongs between selecting the song and its first MIDI attack.
 player.deferVisualEvents=shouldPlay;
 try{player.load(s.parsed,s.prefs,{deferSeek:shouldPlay,preservePlaying:shouldPlay,transition:!!playOptions.transition});setQuickEnd();if(shouldPlay)player.play({fast:config.fastTransitions!==false,...playOptions});}finally{player.deferVisualEvents=false;}
 const job=++selectionPaintJob;const paintSelection=()=>{if(job!==selectionPaintJob||currentSongEntry()!==s)return;if(s.parsedEncoding===null)refreshSongText(s);lastLyric='';renderSong();renderQueue();renderMixer();renderInspector();updateControls();if(typeof prepareChords==='function')prepareChords();paint(true);const events=player.deferredVisualEvents;player.deferredVisualEvents=null;for(const name of events||[])player.emit(name);persist();};
 if(shouldPlay)setTimeout(paintSelection,0);else paintSelection();
}

function renderSong(){let s=currentSongEntry(),p=player.song;const title=s?(s.title||s.name.replace(/\.(mid|midi|kar|rmi)$/i,'')):'Abra sua primeira música';$('#songTitle').textContent=title;$('#compactTitle').textContent=title;$('#songLabel').textContent=s?.demo?'DEMONSTRAÇÃO ORIGINAL':'PRONTO PARA O SEU PALCO';$('#songSubtitle').textContent=p?(p.metadata.join(' · ')||s.name):'MIDI, KAR e RMI · Seus arquivos, seu som.';$('#bpmBadge').textContent=Math.round(p?.bpm||120)+' BPM';$('#channelBadge').textContent=(p?.channels.length||0)+' canais';$('#formatBadge').textContent=p?'MIDI '+p.format:'MIDI';$('#lyricsBadge').textContent=p?.lines.length?'Letra sincronizada':'Sem letra embutida';$('#transportTitle').textContent=title;$('#transportSub').textContent=s?.demo?'Aurora MIDI · Demonstração':p?(p.channels.length+' canais · '+p.notes.length.toLocaleString('pt-BR')+' notas'):'Adicione músicas para começar';$('#duration').textContent=time(p?.duration);$('#exportMidi').disabled=!p;$('#seek').disabled=!p;$('#play').disabled=!p;}
function renderQueue(){const term=$('#search').value.toLocaleLowerCase('pt-BR');$('#queueCount').textContent=songs.length;$('#totalDuration').textContent=time(songs.reduce((n,s)=>n+s.parsed.duration,0))+' no total';let rows='';songs.forEach((s,i)=>{if(!s.name.toLocaleLowerCase('pt-BR').includes(term))return;rows+='<div class="queue-item '+(i===selected?'selected':'')+'" data-index="'+i+'" tabindex="0" role="button" aria-label="Selecionar '+esc(s.name)+'"><span class="queue-number">'+(i===selected?icon('music'):String(i+1).padStart(2,'0'))+'</span><div><strong>'+esc(s.name.replace(/\.(mid|midi|kar|rmi)$/i,''))+'</strong><small>'+(s.demo?'Demonstração · ':'.'+s.name.split('.').pop().toUpperCase()+' · ')+Math.round(s.parsed.bpm)+' BPM</small></div><time>'+time(s.parsed.duration)+'</time><button class="delete-song" title="Remover música" aria-label="Remover '+esc(s.name)+'">−</button></div>';});$('#queueList').innerHTML=rows||'<p class="hint">'+(term?'Nenhuma música encontrada.':'Sua playlist está vazia.')+'</p>';
 $$('#queueList .queue-item').forEach(row=>{row.onclick=e=>{if(e.target.closest('.delete-song'))return;selectSong(Number(row.dataset.index));};row.ondblclick=e=>{if(!e.target.closest('.delete-song'))player.play();};row.onkeydown=e=>{if(e.target===row&&e.key==='Enter'){selectSong(Number(row.dataset.index),true);}};row.querySelector('.delete-song').onclick=()=>removeSong(Number(row.dataset.index));});}
function removeSong(i){let was=player.playing;const deleting=i===selected;prefsCurrent();if(deleting)player.stop();songs.splice(i,1);if(!songs.length){selected=-1;player.song=null;player.position=0;renderSong();renderMixer();renderInspector();paint(true);}else if(deleting){selected=-1;selectSong(Math.min(i,songs.length-1),was);}else if(i<selected)selected--;renderQueue();persist();}
function nextSong(direction=1,auto=false){if(!songs.length)return;if(auto&&repeat&&!config.scan){player.seek(0);player.play();return;}let next=selected+direction;if(shuffle&&songs.length>1){do{next=Math.floor(Math.random()*songs.length);}while(next===selected);}if(next<0)next=songs.length-1;if(next>=songs.length){if(auto&&!config.repeatAll)return;next=0;}selectSong(next,auto||player.playing);}
const viewNames={chords:['Acordes e violão','A harmonia, à sua frente.','Acorde atual, próxima troca e formas para acompanhar.'],library:['Minhas playlists','O repertório no seu ritmo.','Crie listas, organize a sequência e encontre suas músicas.'],karaoke:['Karaokê','Seu próximo palco.','Dê o play. Encontre seu tom. Solte a voz.'],mixer:['Mixer de canais','Cada instrumento, no seu lugar.','Ouça os detalhes e encontre o equilíbrio do seu arranjo.'],inspector:['Detalhes do MIDI','Conheça seu arranjo.','Faixas, notas e marcadores. Tudo à vista.']};
function showView(v){view=v;const n=viewNames[v];$('#viewCrumb').textContent=n[0];$('#viewHeading').textContent=n[1];$('#viewDescription').textContent=n[2];$$('.nav[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===v);const dot=b.querySelector('.nav-dot');if(dot)dot.remove();if(b.dataset.view===v){let d=document.createElement('span');d.className='nav-dot';b.append(d);}});Object.keys(viewNames).forEach(k=>$('#'+k+'View').classList.toggle('hidden',k!==v));}
function updateControls(){$('#speed').value=Math.round(player.speed*100);$('#speedText').innerHTML=Math.round(player.speed*100)+'<span>%</span>';$('#effectiveBpm').textContent=Math.round((player.song?.bpm||120)*player.speed)+' BPM';$('#keyText').textContent=player.transpose>0?'+'+player.transpose:player.transpose;$('#keyHint').textContent=player.transpose===0?'Tom original':player.transpose>0?'Mais agudo':'Mais grave';$('#setA').innerHTML='A <span>'+(player.loopA==null?'—:—':time(player.loopA))+'</span>';$('#setB').innerHTML='B <span>'+(player.loopB==null?'—:—':time(player.loopB))+'</span>';$('#loopAB').classList.toggle('active',player.loop);if($('#transposeSlider'))$('#transposeSlider').value=player.transpose;if($('#songGain'))$('#songGain').value=Math.round(player.gainFactor*128);if($('#songGainText'))$('#songGainText').textContent=Math.round(player.gainFactor*128);}
function renderMixer(){if(!player.song){$('#mixer').innerHTML='<p class="hint">Adicione um MIDI para visualizar os canais.</p>';return;}let rows='';for(const ch of player.song.channels){const c=player.channels[ch.id];rows+='<div class="channel-row" data-channel="'+ch.id+'"><span class="channel-number">'+String(ch.id+1).padStart(2,'0')+'</span><select class="instrument" aria-label="Instrumento do canal '+(ch.id+1)+'" '+(ch.id===9?'disabled':'')+'><option value="-1">'+(ch.id===9?'Bateria / percussão':'Original · '+esc(ch.name))+'</option>'+MidiCore.GM.map((n,i)=>'<option value="'+i+'" '+(c.program===i?'selected':'')+'>'+String(i+1).padStart(3,'0')+' · '+esc(n)+'</option>').join('')+'</select><button class="small-toggle mute '+(c.mute?'muted':'')+'" title="Silenciar canal" aria-pressed="'+c.mute+'">M</button><button class="small-toggle solo '+(c.solo?'soloed':'')+'" title="Ouvir só este canal" aria-pressed="'+c.solo+'">S</button><input class="volume" type="range" min="0" max="100" value="'+Math.round(c.volume*100)+'" aria-label="Volume do canal '+(ch.id+1)+'"><span class="channel-volume">'+Math.round(c.volume*100)+'%</span><div class="channel-details"><span>'+ch.count.toLocaleString('pt-BR')+' notas</span><span class="channel-meter"><span></span></span><span>Pan</span><input class="pan" type="range" min="0" max="127" value="'+(c.pan??64)+'" aria-label="Panorâmica do canal '+(ch.id+1)+'"><span class="pan-text">'+panText(c.pan??64)+'</span></div></div>';}
 $('#mixer').innerHTML=rows;$$('.channel-row').forEach(row=>{const id=Number(row.dataset.channel),c=player.channels[id];row.querySelector('.mute').onclick=()=>{c.mute=!c.mute;player.refresh();renderMixer();persist();};row.querySelector('.solo').onclick=()=>{c.solo=!c.solo;player.refresh();renderMixer();persist();};row.querySelector('.instrument').onchange=e=>{c.program=Number(e.target.value);player.refresh();persist();};row.querySelector('.volume').oninput=e=>{c.volume=Number(e.target.value)/100;row.querySelector('.channel-volume').textContent=e.target.value+'%';player.setVolume(player.volume);persist();};row.querySelector('.pan').oninput=e=>{c.pan=Number(e.target.value);row.querySelector('.pan-text').textContent=panText(c.pan);player.setVolume(player.volume);persist();};});}
function panText(v){return v===64?'Centro':v<64?Math.round((64-v)/64*100)+'% E':Math.round((v-64)/63*100)+'% D';}
function renderInspector(){if(window.dockWorkspace&&!$('#inspectorView').closest('dialog'))return;let p=player.song;if(!p){$('#inspector').innerHTML='<p>Abra um arquivo para visualizar os detalhes.</p>';return;}$('#inspector').innerHTML='<div class="facts"><div class="fact"><span>DURAÇÃO ORIGINAL</span><strong>'+time(p.duration)+'</strong></div><div class="fact"><span>NOTAS</span><strong>'+p.notes.length.toLocaleString('pt-BR')+'</strong></div><div class="fact"><span>RESOLUÇÃO</span><strong>'+(p.smpte?'SMPTE':p.division+' PPQ')+'</strong></div></div><table><thead><tr><th>Faixa</th><th>Nome</th><th>Eventos</th></tr></thead><tbody>'+p.tracks.map((t,i)=>'<tr><td>'+String(i+1).padStart(2,'0')+'</td><td>'+esc(t.name)+'</td><td>'+t.events.length+'</td></tr>').join('')+'</tbody></table>'+(p.markers.length?'<h3 style="margin:20px 0 8px">Marcadores</h3>'+p.markers.map(m=>'<button class="button small marker" data-sec="'+m.sec+'">'+time(m.sec)+' · '+esc(m.text)+'</button>').join(' '):'')+'<p class="hint">Formato '+p.format+' · '+p.events.length.toLocaleString('pt-BR')+' eventos · '+p.lines.length+' linhas de letra</p>';$$('.marker').forEach(b=>b.onclick=()=>player.seek(Number(b.dataset.sec)));}
function pushKaraoke(html=$('#lyrics').innerHTML){const frame={html,title:$('#songTitle').textContent,progress:$('#lyricProgress').textContent,font:config.font,size:config.fontSize,color:config.color,background:config.background};if(window.dockWorkspace?.active)window.dockWorkspace.broadcast('karaoke-frame',frame);else window.desktop?.karaokeFrame?.(frame);}
function renderLyrics(){let p=player.song;if(!p||!p.lines.length){const key=p?'no-lyrics':'no-song';if(lastLyric===key)return;lastLyric=key;$('#lyrics').innerHTML='<div class="lyric-line current empty">'+(p?'Cada nota conta uma história.':'Seu palco está pronto.')+'</div><div class="lyric-note">'+(p?'Este arquivo não tem letras de karaokê embutidas.':'Adicione um MIDI ou KAR para começar.')+'</div>';$('#lyricProgress').textContent=p?'Música instrumental':'Aguardando sua música';pushKaraoke();return;}
 const pos=player.position-config.offset/1000;let lo=0,hi=p.lines.length;while(lo<hi){const m=(lo+hi)>>1;if(p.lines[m].start<=pos)lo=m+1;else hi=m;}const idx=Math.max(0,lo-1);let done=0;for(const part of p.lines[idx].parts)if(part.sec<=pos)done++;const cues=[idx-1,idx,idx+1,idx+2].map(i=>p.lines[i]?KaraokeCore.cue(p,p.lines[i],pos):-1);let key=idx+':'+done+':'+config.lineCount+':'+(pos<0)+':'+cues.join(',');if(key===lastLyric)return;lastLyric=key;let indices=config.lineCount===2?[idx,idx+1]:config.lineCount===4?[idx-1,idx,idx+1,idx+2]:[idx-1,idx,idx+1];let html='';for(const i of indices){if(!p.lines[i]){html+='<div class="lyric-line '+(i<idx?'past':'future')+'">&nbsp;</div>';continue;}const line=p.lines[i],cue=cues[i-idx+1];html+='<div class="lyric-line '+(i<idx?'past':i>idx?'future':'current')+'" data-line="'+i+'"><span class="lyric-cue'+(cue<0?' entered':'')+'" aria-hidden="true" data-step="'+Math.max(0,cue)+'">'+[1,2,3].map(dot=>'<i class="'+(dot<=cue?'lit':'')+'"></i>').join('')+'</span>'+line.parts.map(a=>'<span class="'+(i===idx&&a.sec<=pos?'sung':'')+'">'+esc(a.text)+'</span>').join('')+'</div>';}
 $('#lyrics').innerHTML=html;$('#lyricProgress').textContent='Linha '+(idx+1)+' de '+p.lines.length;pushKaraoke(html);}
let lastElapsedText='',lastSeekVal=-1;
function paint(force=false){if(!force&&document.hidden)return;const now=performance.now(),paintGap=player.lowSpec?66:40;if(!force&&now-lastPaint<paintGap)return;lastPaint=now;const elapsedText=time(player.position);if(force||elapsedText!==lastElapsedText){lastElapsedText=elapsedText;$('#elapsed').textContent=elapsedText;}const seekVal=player.song?.duration?Math.round(player.position/player.song.duration*1000):0;if(force||seekVal!==lastSeekVal){lastSeekVal=seekVal;$('#seek').value=seekVal;}const docked=!!window.dockWorkspace?.active;if(!docked||window.dockWorkspace.isVisible('karaoke'))renderLyrics();if(!docked&&view==='mixer')$$('.channel-row').forEach(row=>{let max=0;for(const a of player.activeNotes.values())if(a.ch===Number(row.dataset.channel))max=Math.max(max,a.velocity);row.querySelector('.channel-meter>span').style.width=max/127*100+'%';});}
async function saveFile(name,bytes){if(window.desktop){return window.desktop.save(name,bytes);}const a=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes]));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;}
function b64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
async function exportList(){prefsCurrent();const snapshot=songs.slice();let doc={type:'aurora-playlist',version:1,name:playlistName,sortMode,config,repeat,shuffle,songs:[]};for(const s of snapshot){let bytes=null;if(PlaylistCore.canPlay(s))try{bytes=await loadPlaylistBytes(s);}catch{}doc.songs.push({name:s.name,midi:bytes?b64(bytes):null,prefs:s.prefs,demo:s.demo,title:s.title,sourcePath:s.sourcePath,customRank:s.customRank,savedMix:s.savedMix});}const ok=await saveFile('Minha_playlist.aurora',new TextEncoder().encode(JSON.stringify(doc)));if(ok)toast('Playlist salva com os arquivos e os ajustes.');}
async function importList(file){if(!file)return;try{if(file.size>250*1024*1024)throw Error('Playlist excede o limite de 250 MB.');let data=JSON.parse(await file.text());if(data.type!=='aurora-playlist'||data.version!==1||!Array.isArray(data.songs))throw Error('Formato de playlist não reconhecido.');if(data.songs.length>500)throw Error('Limite de 500 músicas por playlist.');const incomingConfig=safeConfig(data.config);let fresh=data.songs.map(s=>{let raw=s.midi?atob(s.midi):null;let bytes=raw?Uint8Array.from(raw,c=>c.charCodeAt(0)):null;return {name:String(s.name),title:String(s.title||s.name),sourcePath:s.sourcePath||'',customRank:s.customRank,savedMix:s.savedMix?MixerCore.snapshot(s.savedMix.channels,s.savedMix.gain):null,bytes,parsed:bytes?MidiCore.parse(bytes,incomingConfig.encoding):null,prefs:safePrefs(s.prefs),demo:!!s.demo};});if(player.playing){
  // Open a backup as another list. Applying its global settings would change the live output.
  captureList();
  const list={id:'import-'+crypto.randomUUID(),name:data.name||'Playlist importada',sortMode:data.sortMode||'custom',songs:fresh};
  libraryLists.push(list);switchListSync(list.id);
  toast('Playlist aberta em outra lista. Mantive a música e os ajustes em uso.');
  return;
 }if(songs.some(s=>!s.demo)&&!confirm('Substituir a playlist atual? Salve a playlist atual antes de continuar se quiser guardá-la.'))return;player.stop();playlistName=data.name||playlistName;sortMode=data.sortMode||'custom';config=incomingConfig;if(typeof loadChordPrefs==='function')loadChordPrefs(config.chords);repeat=!!data.repeat;shuffle=!!data.shuffle;$('#repeat').classList.toggle('active',repeat);$('#shuffle').classList.toggle('active',shuffle);selected=-1;songs=fresh;if(songs.length)selectSong(0);else{player.song=null;renderSong();renderQueue();paint(true);}applyConfig();persist();toast('Playlist importada.');}catch(e){toast('Não foi possível importar: '+e.message);}}
function safeConfig(raw){const c=raw||{},n=(v,a,b,d)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):d;return {...config,compact:c.compact!==false,chords:c.chords||config.chords,theme:['mint','blue','violet','light'].includes(c.theme)?c.theme:'mint',fontSize:n(c.fontSize,24,72,38),font:['Segoe UI','Arial','Georgia','Verdana'].includes(c.font)?c.font:'Segoe UI',color:/^#[0-9a-f]{6}$/i.test(c.color||'')?c.color:'#8df0cc',lineCount:[2,3,4].includes(c.lineCount)?c.lineCount:3,offset:n(c.offset,-10000,10000,0),encoding:['auto','utf-8','windows-1252','shift_jis'].includes(c.encoding)?c.encoding:'auto',volume:n(c.volume,0,1,.8),fastTransitions:c.fastTransitions!==false,autoplay:c.autoplay!==false,scan:!!c.scan,repeatAll:!!c.repeatAll,background:typeof c.background==='string'&&c.background.length<7500000&&/^data:image\/(png|jpeg|webp|gif|bmp);base64,[a-z0-9+/=]+$/i.test(c.background)?c.background:null};}
function safePrefs(p={}){p=p||{};const n=(v,min,max,d)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;const channels={};for(let ch=0;ch<16;ch++){let c=p.channels?.[ch];if(c)channels[ch]={drum:!!c.drum,volume:n(c.volume,0,2,1),pan:c.pan==null?null:Math.round(n(c.pan,0,127,64)),program:Math.round(n(c.program,-1,127,-1)),mute:!!c.mute,solo:!!c.solo};}return {transitionEntry:p.transitionEntry==null?null:n(p.transitionEntry,0,86400,0),gain:n(p.gain,0,255/128,1),speed:n(p.speed,.25,2,1),transpose:Math.round(n(p.transpose,-12,12,0)),channels,loopA:p.loopA==null?null:n(p.loopA,0,86400,0),loopB:p.loopB==null?null:n(p.loopB,0,86400,0),loop:!!p.loop};}
function applyConfig(){applyWindowMode();window.dockWorkspace?.broadcast('theme-state',config.theme||'mint');window.desktop?.setTheme?.(config.theme||'mint');document.documentElement.dataset.theme=config.theme||'mint';if($('#themeSelect'))$('#themeSelect').value=config.theme||'mint';document.documentElement.style.setProperty('--lyric-size',config.fontSize+'px');document.documentElement.style.setProperty('--lyric',config.color);document.documentElement.style.setProperty('--lyric-font',config.font);$('#stage').style.backgroundImage=config.background?'linear-gradient(#10101970,#10101970),url("'+config.background+'")':'';$('#fontSize').value=config.fontSize;$('#lyricColor').value=config.color;$('#lyricFont').value=config.font;$('#lineCount').value=config.lineCount;$('#lyricOffset').value=config.offset;$('#encoding').value=config.encoding;$('#audioOutput').value=config.output;$('#autoplay').checked=config.autoplay;$('#fastTransitions').checked=config.fastTransitions!==false;$('#scan').checked=!!config.scan;$('#repeatAll').checked=!!config.repeatAll;$('#masterVolume').value=Math.round(config.volume*100);$('#volumeText').textContent=Math.round(config.volume*100)+'%';if(player.volume!==config.volume)player.setVolume(config.volume);lastLyric='';paint(true);if(typeof requestPanelRefresh==='function')requestPanelRefresh(false);}
let activeAudioOutput='native';function updateAudio(s){if(typeof s.lowSpec==='boolean'){player.lowSpec=s.lowSpec;player.syncTimer?.();document.documentElement.classList.toggle('low-spec',s.lowSpec);}if(s.timelineAvailable===false){player.stopNativeTimeline?.();player.nativeTimelineAvailable=false;}if(s.timelineAvailable===true)player.nativeTimelineAvailable=true;const previousNative=player.native,previousPreview=player.forcePreview,outputChanged=activeAudioOutput!==config.output;const recovered=Number(s.transportRecovery||0)!==Number(nativeState.transportRecovery||0);activeAudioOutput=config.output;nativeState=s;player.native=!!s.ready;player.forcePreview=config.output==='preview';$('#engineStatus').innerHTML='<span></span>'+esc(player.forcePreview?'Sintetizador de prévia':s.status);$('#engineStatus').title=s.status;let current=$('#audioOutput').value;$('#audioOutput').innerHTML='<option value="native">MIDI do Windows (padrão)</option>'+(s.devices||[]).map(d=>'<option value="'+d.id+'">'+esc(d.name)+'</option>').join('')+'<option value="preview">Sintetizador de prévia (básico)</option>';$('#audioOutput').value=current||config.output;if(s.ready&&!outputInitialized){outputInitialized=true;if(config.output!=='native'&&config.output!=='preview')window.desktop?.open(Number(config.output));}if(player.song&&!player.fill&&(recovered||outputChanged||previousNative!==player.native||previousPreview!==player.forcePreview))player.seek(player.position,{transportResume:player.playing});if(player.playing&&(!player.native||player.forcePreview))player.audio();if(typeof requestPanelRefresh==='function')requestPanelRefresh(false);}
function setPoint(which){if(!player.song)return;if(which==='A'){player.loopA=player.position;if(player.loopB!=null&&player.loopB<=player.loopA){player.loopB=null;player.loop=false;}}else{if(player.loopA==null)player.loopA=0;if(player.position<=player.loopA){toast('Marque B depois do ponto A.');return;}player.loopB=player.position;player.loop=true;}updateControls();persist();}
$('#fileInput').onchange=e=>{addFiles(Array.from(e.target.files));e.target.value='';};$('#folderInput').onchange=e=>{addFiles(Array.from(e.target.files));e.target.value='';};['openSide','openTop','addQueue','dropzone'].forEach(id=>$('#'+id).onclick=()=>$('#fileInput').click());$('#openFolder').onclick=()=>$('#folderInput').click();$('#search').oninput=renderQueue;$$('.nav[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));$('#play').onclick=()=>{cancelSongSelection();return player.playing?player.pause():player.play();};$('#stop').onclick=()=>{cancelSongSelection();player.stop();};$('#panicBtn').onclick=()=>{cancelSongSelection();player.pause();toast('Todas as notas foram interrompidas.');};$('#prev').onclick=()=>{if(player.position>3)player.seek(0);else nextSong(-1);};$('#next').onclick=()=>nextSong(1);$('#seek').oninput=e=>{player.seek(Number(e.target.value)/1000*(player.song?.duration||0));paint(true);};$('#speed').oninput=e=>player.setSpeed(Number(e.target.value)/100);$('#resetSpeed').onclick=()=>player.setSpeed(1);$('#keyDown').onclick=()=>player.setTranspose(player.transpose-1);$('#keyUp').onclick=()=>player.setTranspose(player.transpose+1);$('#resetKey').onclick=()=>player.setTranspose(0);$('#shuffle').onclick=()=>{shuffle=!shuffle;$('#shuffle').classList.toggle('active',shuffle);persist();};$('#repeat').onclick=()=>{repeat=!repeat;$('#repeat').classList.toggle('active',repeat);persist();};$('#scan').onchange=e=>{config.scan=e.target.checked;persist();};$('#repeatAll').onchange=e=>{config.repeatAll=e.target.checked;persist();};$('#autoplay').onchange=e=>{config.autoplay=e.target.checked;persist();};$('#masterVolume').oninput=e=>{config.volume=Number(e.target.value)/100;player.setVolume(config.volume);$('#volumeText').textContent=e.target.value+'%';persist();};let previousVolume=.8;$('#masterMute').onclick=()=>{if(config.volume>0){previousVolume=config.volume;config.volume=0;}else config.volume=previousVolume||.8;applyConfig();persist();};$('#saveList').onclick=exportList;$('#loadList').onclick=()=>$('#listInput').click();$('#listInput').onchange=e=>{importList(e.target.files[0]);e.target.value='';};$('#clearQueue').onclick=()=>{if(!songs.length)return;if(!confirm('Limpar a playlist? Os arquivos originais não serão apagados.'))return;player.stop();songs=[];selected=-1;player.song=null;renderSong();renderQueue();renderMixer();renderInspector();lastLyric='';paint(true);persist();};$('#resetMix').onclick=()=>{for(const ch of player.song?.channels||[])player.channels[ch.id]={volume:1,pan:null,mute:false,solo:false,program:-1};player.refresh();renderMixer();persist();toast('Canais restaurados.');};$('#setA').onclick=()=>setPoint('A');$('#setB').onclick=()=>setPoint('B');$('#loopAB').onclick=()=>{if(player.loopA==null||player.loopB==null){toast('Marque os pontos A e B primeiro.');return;}player.loop=!player.loop;updateControls();persist();};$('#clearAB').onclick=()=>{player.loop=false;player.loopA=player.loopB=null;updateControls();persist();};
$('#exportMidi').onclick=async()=>{if(!player.song)return;try{const bytes=MidiCore.write(player.song,{...player.prefs(),volume:player.volume*player.gainFactor});let name=songs[selected].name.replace(/\.(mid|midi|kar|rmi)$/i,'')+'_Ajustado.'+(player.song.lines.length?'kar':'mid');const ok=await saveFile(name,bytes);if(ok)toast('Arquivo exportado com tom, velocidade e mixer aplicados.');}catch(e){toast('Erro na exportação: '+e.message);}};
function openSettings(){const settings=$('#settings');if(!settings.open)settings.showModal();}$('#settingsBtn').onclick=openSettings;$('#lyricStyle').onclick=openSettings;$('#helpBtn').onclick=()=>$('#help').showModal();$$('.close-dialog').forEach(b=>b.onclick=()=>{const dialog=b.closest('dialog');if(dialog)dialog.close();else{$('#settings').open=false;showView('karaoke');}});$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$('#fontSize').oninput=e=>{config.fontSize=Number(e.target.value);applyConfig();persist();};$('#lyricColor').oninput=e=>{config.color=e.target.value;applyConfig();persist();};$('#lyricFont').onchange=e=>{config.font=e.target.value;applyConfig();persist();};$('#lineCount').onchange=e=>{config.lineCount=Number(e.target.value);applyConfig();persist();};$('#lyricOffset').onchange=e=>{config.offset=Math.max(-10000,Math.min(10000,Number(e.target.value)||0));applyConfig();persist();};$('#encoding').onchange=e=>{config.encoding=e.target.value;try{songs.forEach(s=>s.parsed=MidiCore.parse(s.bytes,config.encoding));const pos=player.position,was=player.playing;if(selected>=0){selectSong(selected);player.seek(pos);if(was)player.play();}persist();}catch(err){toast(err.message);}};$('#audioOutput').onchange=async e=>{config.output=e.target.value;player.silence();player.forcePreview=config.output==='preview';if(config.output!=='preview'){window.desktop?.open(config.output==='native'?-1:Number(config.output));}else{await player.audio();$('#engineStatus').innerHTML='<span></span>Sintetizador de prévia';player.seek(player.position);}persist();};$('#chooseBackground').onclick=()=>$('#backgroundInput').click();$('#backgroundInput').onchange=e=>{const f=e.target.files[0];if(!f)return;if(f.size>5*1024*1024){toast('Escolha uma imagem de até 5 MB.');return;}const r=new FileReader();r.onload=()=>{config.background=r.result;applyConfig();persist();};r.readAsDataURL(f);e.target.value='';};$('#clearBackground').onclick=()=>{config.background=null;applyConfig();persist();};async function fullscreen(){if(window.dockWorkspace?.active){window.dockWorkspace.maximize('karaoke');return;}try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#stage').requestFullscreen();}catch{toast('Não foi possível abrir em tela cheia.');}}$('#fullscreenBtn').onclick=fullscreen;$('#detachStage').onclick=()=>{if(window.desktop){pushKaraoke();window.desktop.openKaraoke();}else toast('A janela separada está disponível no programa para Windows.');};
window.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key.toLowerCase()==='o'){e.preventDefault();pickMidis();return;}if(/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)||e.target.isContentEditable||document.querySelector('dialog[open]'))return;if(e.key==='ArrowRight'){e.preventDefault();player.seek(player.position+5);}if(e.key==='ArrowLeft'){e.preventDefault();player.seek(player.position-5);}if(e.key.toLowerCase()==='f')fullscreen();if(e.key.toLowerCase()==='a')setPoint('A');if(e.key.toLowerCase()==='b')setPoint('B');});
let dragDepth=0;window.addEventListener('dragenter',e=>{if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;e.preventDefault();dragDepth++;document.body.classList.add('dragging');});window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('dragleave',e=>{e.preventDefault();if(--dragDepth<=0){dragDepth=0;document.body.classList.remove('dragging');}});window.addEventListener('drop',e=>{if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;e.preventDefault();dragDepth=0;document.body.classList.remove('dragging');addFiles(Array.from(e.dataTransfer.files));});
player.addEventListener('position',()=>{paint();if(!player.fill&&config.scan&&player.playing&&player.position>=10){const before=selected;nextSong(1,true);if(selected===before&&player.position>=10)player.pause();}});player.addEventListener('settings',()=>{updateControls();persist();});player.addEventListener('error',e=>toast(e.detail));player.addEventListener('state',()=>{document.body.classList.toggle('playing',player.playing);$('#play').innerHTML=icon(player.playing?'pause':'play');$('#play').setAttribute('aria-label',player.playing?'Pausar':'Reproduzir');$('#songState').textContent=player.playing?'TOCANDO AGORA':player.position?'EM PAUSA':'PRONTO PARA TOCAR';paint(true);});player.addEventListener('ended',()=>{if(pendingSelectionRequest&&pendingSelectionRequest===selectionRequest)return;if(playlistPlaying||repeat||config.autoplay||config.scan||(typeof queueSnapshot==='function'&&queueSnapshot().length))nextSong(1,true);});


document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 paint(true);
 requestPanelRefresh();
 if(typeof isChordsVisible==='function'&&isChordsVisible())renderChords(true);
});
async function init(){document.documentElement.classList.toggle('low-spec',!!player.lowSpec);try{db=await connectDB();const session=await dbGet('session');restoreLibraryMetadata(session);if(session){config={...config,...session.config};if(typeof loadChordPrefs==='function')loadChordPrefs(config.chords);repeat=!!session.repeat;shuffle=!!session.shuffle;const sessionSongs=session.songs||[];
 songs=sessionSongs.map(s=>({...s,prefs:safePrefs(s.prefs)}));
 selected=-1;
 if(songs.length&&session.selected>=0)selectSong(Math.min(session.selected,songs.length-1));}else{const bytes=MidiCore.demo();songs.push({name:'Pequeno ensaio.mid',bytes,parsed:MidiCore.parse(bytes),prefs:{},demo:true});selectSong(0);}}catch(e){toast('O salvamento automático está indisponível. Use Salvar playlist.');}
 if(!songs.length||selected<0){renderSong();renderQueue();renderMixer();renderInspector();paint(true);}config.compact=true;applyConfig();renderLibrary();$('#repeat').classList.toggle('active',repeat);$('#shuffle').classList.toggle('active',shuffle);if(window.desktop){window.desktop.onStatus(updateAudio);updateAudio(await window.desktop.getState());}else $('#engineStatus').innerHTML='<span></span>Sintetizador de prévia';if(window.desktop?.getLaunchFiles)await openLaunchFiles();window.auroraSessionReady=true;window.dispatchEvent(new Event('aurora-ready'));}

