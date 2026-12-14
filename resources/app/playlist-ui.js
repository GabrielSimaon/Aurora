'use strict';
let libraryLists=[],activeListId='default',playlistName='Minha playlist',sortMode='custom',filterType='all',playlistPlaying=false,vplFilePath=null,selectedRow=-1,folderCandidates=[],shuffleDeck=[];
Object.assign(icons,{guitar:'M13 3c4-1 7 3 5 6l-4 4c2 4-1 9-5 8s-5-6-3-9l4-3 3-6ZM10 14l4-4M6 17h.01',edit:'m4 15 11-11 5 5L9 20l-6 1ZM13 6l5 5',trash:'M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7',copy:'M9 8h12v13H9ZM15 8V3H3v13h6',book:'M12 5C8 2 3 3 3 3v16s5-1 9 2c4-3 9-2 9-2V3s-5-1-9 2ZM12 5v16',minimize:'M4 12h16'});hydrate();
function serializeSong(s){const {parsed,...rest}=s,meta=parsed?{duration:parsed.duration,bpm:parsed.bpm,hasLyrics:parsed.lines.length>0}:(s.meta||null);return {...rest,meta,prefs:structuredClone(s.prefs||{})};}
function nextCustomRank(){return songs.reduce((n,s)=>Math.max(n,s.customRank??-1),-1)+1;}
function captureList(){prefsCurrent();let current=libraryLists.find(s=>s.id===activeListId);if(!current){current={id:activeListId,name:playlistName,songs:[]};libraryLists.push(current);}Object.assign(current,{name:playlistName,songs:songs.slice(),sortMode,vplFilePath,shuffleDeck:shuffleDeck.slice()});}
function snapshotLists(){captureList();return libraryLists;}
function restoreLibraryMetadata(s){restoreVplLibrary(s);if(!s){libraryLists=[{id:'default',name:'Minha playlist',songs:[]}];return;}libraryLists=s.lists||[];activeListId=s.activeListId||'default';playlistName=s.playlistName||'Minha playlist';sortMode=s.sortMode||'custom';vplFilePath=s.vplFilePath||null;if(!libraryLists.length)libraryLists=[{id:activeListId,name:playlistName,songs:[]}];}
function renderLibrary(){if(!libraryLists.some(l=>l.id===activeListId))libraryLists.push({id:activeListId,name:playlistName,songs:[]});$('#playlistSelect').innerHTML=playlistChoices().map(l=>'<option value="'+esc(l.id)+'" '+(l.id===activeListId?'selected':'')+'>'+esc(l.id===activeListId?playlistName:l.name)+'</option>').join('');$('#sortMode').value=sortMode;$('#filterType').value=filterType;$('#savedLists').innerHTML=libraryLists.map(l=>'<button class="saved-list '+(l.id===activeListId?'active':'')+'" data-id="'+esc(l.id)+'"><span>'+esc(l.id===activeListId?playlistName:l.name)+'</span><small>'+(l.id===activeListId?songs.length:l.songs.length)+'</small></button>').join('');$$('.saved-list').forEach(b=>b.onclick=()=>switchList(b.dataset.id));renderPlaylistState();}
// Browsing a playlist does not alter the transport, active voices or pending fill.
let listSwitchGeneration=0,vplFolderFiles=[],vplFolderRoot=null,vplArchive=[],vplScanning=false;
const vplPathKey=path=>String(path||'').replaceAll('/','\\').toLowerCase();
function playlistChoices(){
 // Keep the folder's alphabetical order as its playlists are opened.
 const local=[],byPath=new Map();
 for(const list of libraryLists){
  const choice={id:list.id,name:list.id===activeListId?playlistName:list.name};
  if(!list.vplFilePath){local.push(choice);continue;}
  const key=vplPathKey(list.vplFilePath);
  if(!byPath.has(key))byPath.set(key,[]);
  byPath.get(key).push(choice);
 }
 for(const file of vplFolderFiles){
  const key=vplPathKey(file.path);
  if(byPath.has(key)){local.push(...byPath.get(key));byPath.delete(key);}
  else local.push({id:'folder:'+file.file,name:file.name,folder:true});
 }
 for(const choices of byPath.values())local.push(...choices);
 return local;
}
function restoreVplLibrary(session){
 vplFolderRoot=session?.vplFolderRoot||null;
 vplFolderFiles=session?.vplFolderFiles||[];
 vplArchive=session?.vplArchive||[];
}
window.addEventListener('aurora-ready',()=>{
 if(!vplFolderRoot&&typeof refreshVplFolder==='function')refreshVplFolder().catch(()=>{});
},{once:true});
function showList(list,save=true){
 $('#search').value='';filterType='all';$('#filterType').value='all';
 activeListId=list.id;playlistName=list.name;sortMode=list.sortMode||'custom';vplFilePath=list.vplFilePath||null;songs=list.songs;selected=songs.indexOf(currentSongEntry());selectedRow=-1;shuffleDeck=list.shuffleDeck||[];renderQueue();renderLibrary();sendPanelFrame(true);if(save)persist();}
async function switchList(id){
 const generation=++listSwitchGeneration;
 cancelSongSelection();
 if(id===activeListId)return;
 if(id.startsWith('folder:')&&window.desktop?.openFolderVpl){
  const name=id.slice(7);
  if(!vplFolderFiles.some(file=>file.file===name))return;
  const result=await window.desktop.openFolderVpl(name,vplFolderRoot);
  if(generation!==listSwitchGeneration)return;
  if(!result||result.error){renderLibrary();sendPanelFrame(true);if(result?.error)toast(result.error);return;}
  await acceptVpl(result,false,name);
  return;
 }
 switchListSync(id);
}
function switchListSync(id){if(id===activeListId)return;const list=libraryLists.find(item=>item.id===id);if(!list)return;++listSwitchGeneration;cancelSongSelection();captureList();showList(list);}

function askName(title,value=''){return new Promise(resolve=>{const d=$('#nameDialog');$('#nameDialogTitle').textContent=title;$('#playlistNameInput').value=value;d.returnValue='';d.addEventListener('close',()=>resolve(d.returnValue==='save'?$('#playlistNameInput').value.trim():null),{once:true});d.showModal();$('#playlistNameInput').focus();});}
async function newPlaylist(){const name=await askName('Nova playlist');if(!name)return;captureList();const id='list-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);libraryLists.push({id,name,songs:[],sortMode:'custom'});switchList(id);}
async function renamePlaylist(){const name=await askName('Renomear playlist',playlistName);if(!name)return;playlistName=name;captureList();renderQueue();renderLibrary();sendPanelFrame(true);persist();}
async function deletePlaylist(){if(!confirm('Excluir a playlist “'+playlistName+'” do programa? Os arquivos MIDI originais e os VPLs no disco não serão apagados.'))return;const old=activeListId;captureList();let rest=libraryLists.filter(l=>l.id!==old);if(!rest.length)rest=[{id:'list-'+Date.now(),name:'Minha playlist',songs:[],sortMode:'custom'}];libraryLists=rest;activeListId='removed';await switchList(rest[0].id);libraryLists=libraryLists.filter(l=>l.id!=='removed');persist();}
function playableOrder(){return PlaylistCore.ordered(songs,sortMode).filter(i=>PlaylistCore.canPlay(songs[i]));}
function setQuickEnd(){if(!player.song)return;player.endAt=playlistPlaying&&config.fastTransitions?Math.min(player.song.duration,player.song.notes.reduce((n,v)=>Math.max(n,v.sustainEnd??v.end),0)+.12):null;}
function renderPlaylistState(){const playing=playlistPlaying&&playbackListId===activeListId&&player.playing;$('#playPlaylist').innerHTML=icon(playing?'pause':'play')+'<span>'+(playing?'Pausar playlist':playlistPlaying&&playbackListId===activeListId?'Continuar playlist':'Tocar playlist')+'</span>';$('#playPlaylist').classList.toggle('active',playing);$('#playPlaylist').disabled=!songs.some(PlaylistCore.canPlay);}
async function playPlaylist(){if(playlistPlaying&&playbackListId===activeListId&&player.playing){cancelSongSelection();player.pause();renderPlaylistState();return;}const order=playableOrder();if(!order.length){toast('Adicione ou localize as músicas da playlist.');return;}const resuming=playlistPlaying&&playbackListId===activeListId;playlistPlaying=true;repeat=false;config.autoplay=true;config.scan=false;$('#repeat').classList.remove('active');$('#autoplay').checked=true;$('#scan').checked=false;shuffleDeck=[];if(resuming&&selected>=0){setQuickEnd();await player.play({fast:config.fastTransitions});}else selectSong(order[0],true,{advanceOnMissing:true});renderPlaylistState();persist();}
nextSong=function(direction=1,auto=false,playOptions={}){const order=playableOrder();if(!order.length){playlistPlaying=false;renderPlaylistState();return;}if(auto&&repeat&&!config.scan){player.seek(0);player.play(playOptions);return;}let pos=order.indexOf(selected),next=pos+direction;if(shuffle&&order.length>1){if(!shuffleDeck.length)shuffleDeck=order.filter(i=>i!==selected).sort(()=>Math.random()-.5);next=order.indexOf(shuffleDeck.shift());}if(next<0)next=order.length-1;if(next>=order.length){if(auto&&!config.repeatAll){playlistPlaying=false;renderPlaylistState();return;}next=0;}selectSong(order[next],auto||player.playing,{advanceOnMissing:auto,...playOptions});renderPlaylistState();};
function moveRow(index,direction){sortMode='custom';const order=PlaylistCore.ordered(songs,'custom'),n=order.indexOf(index),to=order[n+direction];if(to==null)return;PlaylistCore.move(songs,index,to);selectedRow=index;renderQueue();renderLibrary();persist();}
{
 const listEl=$('#queueList');
 listEl.onclick=e=>{
  if(e.target.closest('.delete-song')){const row=e.target.closest('.queue-item');if(row)removeSong(Number(row.dataset.index));return;}
  if(e.target.closest('.move-up')){const row=e.target.closest('.queue-item');if(row)moveRow(Number(row.dataset.index),-1);return;}
  if(e.target.closest('.move-down')){const row=e.target.closest('.queue-item');if(row)moveRow(Number(row.dataset.index),1);return;}
  const row=e.target.closest('.queue-item');if(!row||e.detail>1||e.target.closest('button'))return;
  const index=Number(row.dataset.index);selectedRow=index;selectSong(index,true);
 };
 listEl.onkeydown=e=>{const row=e.target.closest('.queue-item');if(!row||e.target!==row)return;const index=Number(row.dataset.index);if(e.altKey&&e.key==='ArrowUp'){e.preventDefault();moveRow(index,-1);}else if(e.altKey&&e.key==='ArrowDown'){e.preventDefault();moveRow(index,1);}else if(e.key==='Enter')selectSong(index,true);};
 listEl.ondragstart=e=>{const row=e.target.closest('.queue-item');if(!row)return;if(sortMode!=='custom'){e.preventDefault();return;}e.dataTransfer.setData('application/x-aurora-song',JSON.stringify({id:activeListId,index:Number(row.dataset.index)}));e.dataTransfer.effectAllowed='move';row.classList.add('dragging-row');};
 listEl.ondragend=e=>{const row=e.target.closest('.queue-item');if(row)row.classList.remove('dragging-row');};
 listEl.ondragover=e=>{const row=e.target.closest('.queue-item');if(row&&Array.from(e.dataTransfer.types).includes('application/x-aurora-song')){e.preventDefault();e.stopPropagation();row.classList.add('drag-over');}};
 listEl.ondragleave=e=>{const row=e.target.closest('.queue-item');if(row&&!row.contains(e.relatedTarget))row.classList.remove('drag-over');};
 listEl.ondrop=e=>{const row=e.target.closest('.queue-item');if(!row)return;row.classList.remove('drag-over');const raw=e.dataTransfer.getData('application/x-aurora-song');if(!raw)return;e.preventDefault();e.stopPropagation();try{const from=JSON.parse(raw);if(from.id===activeListId){PlaylistCore.move(songs,from.index,Number(row.dataset.index));sortMode='custom';renderQueue();renderLibrary();persist();}}catch{}};
}
renderQueue=function(){if(window.dockWorkspace){renderPlaylistState();return;}const term=$('#search').value;const order=PlaylistCore.ordered(songs,sortMode),orderPos=new Map();for(let idx=0;idx<order.length;idx++)orderPos.set(order[idx],idx);const visible=order.filter(i=>PlaylistCore.visible(songs[i],term,filterType));let totalSec=0;for(let idx=0;idx<songs.length;idx++)totalSec+=(songs[idx].parsed||songs[idx].meta)?.duration||0;$('#queueCount').textContent=songs.length;$('#totalDuration').textContent=time(totalSec)+' no total';$('.queue').classList.toggle('has-songs',songs.length>0);let rows='';const custom=sortMode==='custom';for(let k=0;k<visible.length;k++){const i=visible[k],s=songs[i],pos=orderPos.get(i),info=s.parsed||s.meta,missing=!PlaylistCore.canPlay(s);rows+='<div class="queue-item '+(i===selected?'selected':'')+' '+(missing?'missing':'')+'" data-index="'+i+'" tabindex="0" role="button" draggable="'+custom+'" aria-label="Selecionar '+esc(s.title||s.name)+'"><span class="queue-grip" title="Arraste para ordenar">'+(custom?'⠿':'')+'</span><span class="queue-number">'+(i===selected?icon('music'):String(pos+1).padStart(2,'0'))+'</span><div><strong>'+esc(s.title||s.name.replace(/\.(mid|midi|kar|rmi)$/i,''))+'</strong><small>'+(missing?'Arquivo não encontrado':(s.demo?'Demonstração · ':'')+Math.round(info?.bpm||120)+' BPM')+'</small></div><time>'+time(info?.duration)+'</time>'+(custom?'<div class="queue-controls"><button class="move-up" title="Mover para cima" '+(pos===0?'disabled':'')+'>▲</button><button class="move-down" title="Mover para baixo" '+(pos===order.length-1?'disabled':'')+'>▼</button></div>':'')+'<button class="delete-song" title="Remover música" aria-label="Remover '+esc(s.title||s.name)+'">'+icon('close')+'</button></div>';}
 $('#queueList').innerHTML=rows||'<p class="hint">'+(songs.length?'Nenhuma música corresponde aos filtros.':'Sua playlist está vazia.')+'</p>';renderPlaylistState();};
removeSong=function(i){const was=player.playing,current=i===selected;prefsCurrent();if(current&&!was)player.stop();songs.splice(i,1);
 if(current&&was){
  // The transport owns its entry until the end, even if its row is removed.
  selected=-1;selectedRow=-1;
 }else if(current){selected=-1;player.song=null;const order=playableOrder(),next=order.find(n=>n>=i)??order[0];if(next!=null)selectSong(next,was);else{if(was)player.pause();playlistPlaying=false;renderSong();renderMixer();renderInspector();lastLyric='';paint(true);}}else if(i<selected)selected--;renderQueue();captureList();renderLibrary();sendPanelFrame(true);persist();};
async function acceptRecords(records){const wrappers=records.map(f=>({name:f.name,size:f.bytes.length,sourcePath:f.sourcePath,arrayBuffer:async()=>new Uint8Array(f.bytes).buffer}));await addFiles(wrappers);renderLibrary();}
async function pickMidis(){if(!window.desktop?.pickMidis){$('#fileInput').click();return;}const r=await window.desktop.pickMidis();if(r.error){toast(r.error);return;}await acceptRecords(r.files||[]);if(r.errors?.length)toast(r.errors.join(' · '));}
async function browseFolder(add=false){if(!window.desktop?.pickFolder){$('#folderInput').click();return;}const r=await window.desktop.pickFolder();if(r.error){toast(r.error);return;}if(!r.folder)return;folderCandidates=r.files||[];$('#folderPath').textContent=r.folder;renderFolder();if(add)await acceptRecords(folderCandidates);else showView('library');}
function renderFolder(){const q=$('#folderSearch').value;$('#folderFiles').innerHTML=folderCandidates.map((f,i)=>({f,i})).filter(o=>PlaylistCore.fold(o.f.name).includes(PlaylistCore.fold(q))).map(({f,i})=>'<label class="folder-file"><input type="checkbox" value="'+i+'"><span>'+esc(f.name)+'</span><small>'+Math.ceil(f.bytes.length/1024)+' KB</small></label>').join('')||'<p class="hint">Nenhum arquivo encontrado.</p>';}
async function acceptVpl(result,replace=false,folderVpl=null){
 if(!result)return;
 if(result.error){toast(result.error);return;}
 if(result.kind==='aurora'){const bytes=new Uint8Array(result.bytes);await importList({size:bytes.length,text:async()=>new TextDecoder().decode(bytes)});renderLibrary();return;}
 const doc=result.doc;
 cancelSongSelection();captureList();
 const list=replace?libraryLists.find(item=>item.id===activeListId):{id:'vpl-'+crypto.randomUUID(),sortMode:'custom'};
 if(!list)return;
 if(!replace)libraryLists.push(list);
 if(!replace)list.name=folderVpl?folderVpl.slice(0,-4):doc.name;
 list.vplFilePath=doc.filePath;
 if(replace){
  const relocated=new Map(doc.entries.map(entry=>[entry.vplSourcePath,entry]));
  for(const song of list.songs){
   const entry=relocated.get(song.vplSourcePath||song.sourcePath);
   if(!entry?.midiPaths)continue;
   song.sourcePath=entry.sourcePath;
   song.midiPaths=entry.midiPaths;
   if(song.missing&&!song.parsed)song.bytes=null;
   song.missing=false;
   delete song.loadError;
  }
 }else list.songs=doc.entries.map((entry,index)=>({...entry,prefs:safePrefs(entry.prefs),customRank:entry.customRank??index}));
 showList(list);
 if(doc.issues?.length){
  const lines=doc.issues.slice(0,5).map(issue=>issue.line).join(', ');
  toast(list.songs.length+' músicas na lista. '+doc.issues.length+' linha(s) inválida(s) no VPL ('+lines+(doc.issues.length>5?'…':'')+').');
 }else if(!folderVpl)toast(replace?'Pasta vinculada. Os MIDIs serão conferidos ao tocar.':'VPL aberto com '+list.songs.length+' músicas.');
}
async function openVplFolder(){
 const result=await window.desktop?.openPlaylistFolder?.(vplFolderRoot);
 if(result?.error)toast(result.error);
}
async function relinkVpl(){
 if(!vplFilePath){toast('Abra um VPL para localizar os MIDIs.');return;}
 const id=activeListId,result=await window.desktop?.relinkPlaylist(vplFilePath);
 if(id===activeListId)await acceptVpl(result,true);
}
async function openVpl(){if(!window.desktop?.importPlaylist){$('#listInput').click();return;}await acceptVpl(await window.desktop.importPlaylist());}
let savingVplTone=false;
async function saveCurrentVplTone(){
 if(savingVplTone)return;
 if(!vplFilePath||!window.desktop?.saveVplTone){toast('Abra um VPL ou use Salvar VPL antes de salvar o tom.');return;}
 const entry=currentSongEntry();
 if(!entry||playbackListId!==activeListId||songs[selected]!==entry||player.song!==entry.parsed){
  toast('Selecione a música no VPL atual para salvar o tom.');return;
 }
 if(!entry.vplSourcePath){toast('Adicione esta faixa ao arquivo com Salvar VPL primeiro.');return;}
 const row={sourcePath:entry.vplSourcePath,title:entry.title,line:entry.vplLine};
 const tone=player.transpose,name=entry.title||entry.name;
 savingVplTone=true;
 try{
  const result=await window.desktop.saveVplTone(vplFilePath,row,tone);
  if(!result?.saved)throw Error(result?.error||'VPL indisponível.');
  persist();
  toast('Tom '+(tone>0?'+':'')+tone+' salvo no VPL para “'+name+'”.');
 }catch(error){toast('Não foi possível salvar o tom. '+error.message);}
 finally{savingVplTone=false;}
}
async function saveVpl(){
 prefsCurrent();
 const listId=activeListId,name=playlistName;
 const entries=PlaylistCore.ordered(songs,sortMode).map(index=>songs[index]);
 if(!entries.length){toast('Adicione músicas antes de salvar.');return;}
 try{
  if(!window.desktop?.saveVpl){await saveFile(name+'.vpl',PlaylistCore.writeVpl(name,entries));return;}
  const result=await window.desktop.saveVpl(name,entries.map(serializeSong));
  if(!result)return;
  if(result.error)throw Error(result.error);
  result.paths.forEach((filePath,index)=>{const entry=entries[index];entry.vplLine=index+3;entry.sourcePath=entry.vplSourcePath=filePath;if(entry.midiPaths)entry.midiPaths=[...new Set([filePath,...entry.midiPaths])].slice(0,16);});
  if(listId===activeListId){vplFilePath=result.filePath;captureList();}
  else{const list=libraryLists.find(item=>item.id===listId);if(list)list.vplFilePath=result.filePath;}
  persist();refreshVplFolder().catch(()=>{});
  toast('VPL salvo em '+result.filePath);
 }catch(error){toast(error.message);}
}
$('#playlistSelect').onchange=e=>switchList(e.target.value);$('#newPlaylist').onclick=newPlaylist;$('#newShelf').onclick=newPlaylist;$('#renamePlaylist').onclick=renamePlaylist;$('#deletePlaylist').onclick=deletePlaylist;$('#cancelPlaylistName').onclick=()=>$('#nameDialog').close('cancel');$('#sortMode').onchange=e=>{sortMode=e.target.value;shuffleDeck=[];renderQueue();persist();};$('#filterType').onchange=e=>{filterType=e.target.value;renderQueue();};$('#search').oninput=renderQueue;$('#playPlaylist').onclick=playPlaylist;$('#saveVpl').onclick=saveVpl;$('#openVpl').onclick=openVpl;$('#loadList').onclick=openVpl;$('#saveList').innerHTML=icon('save')+'Salvar backup Aurora';$('#saveList').title='Backup completo da playlist e dos arquivos MIDI';$('#relinkVpl').onclick=relinkVpl;['openSide','openTop','addQueue','dropzone'].forEach(id=>$('#'+id).onclick=pickMidis);$('#openFolder').onclick=()=>browseFolder(true);$('#browseFolder').onclick=()=>browseFolder(false);$('#folderSearch').oninput=renderFolder;$('#addSelectedFiles').onclick=()=>acceptRecords($$('#folderFiles input:checked').map(b=>folderCandidates[Number(b.value)]));$('#addAllFiles').onclick=()=>acceptRecords(folderCandidates);$('#transposeSlider').oninput=e=>player.setTranspose(Number(e.target.value));$('#songGain').oninput=e=>player.setGain(Number(e.target.value)/128);$('#fastTransitions').onchange=e=>{config.fastTransitions=e.target.checked;setQuickEnd();persist();};$('#stop').onclick=()=>{playlistPlaying=false;player.stop();renderPlaylistState();};$('#fileInput').onchange=async e=>{await addFiles(Array.from(e.target.files));e.target.value='';renderLibrary();};$('#listInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(/\.vpl$/i.test(f.name)){const doc=PlaylistCore.parseVpl(new Uint8Array(await f.arrayBuffer()),{tolerant:true});doc.entries=doc.entries.map(e=>({...e,missing:true,bytes:null}));doc.missing=doc.entries.length;await acceptVpl({kind:'vpl',doc});}else{await importList(f);renderLibrary();}}catch(err){toast(err.message);}e.target.value='';};player.addEventListener('state',renderPlaylistState);player.addEventListener('settings',()=>{if(typeof prepareChords==='function')prepareChords();});
const addFilesCore=addFiles;addFiles=async function(files){const demo=!player.playing&&files.length&&songs.length===1&&songs[0].demo?songs[0]:null;await addFilesCore(files);if(demo&&demo!==playbackEntry&&songs.length>1&&songs.includes(demo)){const index=songs.indexOf(demo);songs.splice(index,1);if(selected>index)selected--;else if(selected===index)selected=-1;playlistPlaying=false;renderQueue();}captureList();renderLibrary();sendPanelFrame(true);};
$('#clearQueue').onclick=()=>{if(!songs.length)return;if(!confirm('Esvaziar a playlist atual? Os arquivos no disco serão preservados.'))return;if(playbackListId===activeListId){playlistPlaying=false;if(!player.playing){player.stop();player.song=null;playbackEntry=null;}}songs=[];selected=-1;renderSong();renderQueue();renderMixer();renderInspector();lastLyric='';paint(true);captureList();renderLibrary();persist();};
// A song switch can emit state, settings and fill in the same turn.
let panelRefreshPending=false,playlistRefreshPending=false;
function requestPanelRefresh(includePlaylist=true){
 if(includePlaylist)playlistRefreshPending=true;
 if(panelRefreshPending)return;
 panelRefreshPending=true;
 Promise.resolve().then(()=>{if(panelRefreshPending)sendPanelFrame(true,playlistRefreshPending);});
}
let remotePanels=false,lastPanelPaint=0,panelEntryCache=null;
const panelMetadata=new WeakMap();
function sendPanelFrame(force=false,includePlaylist=true){if(force){includePlaylist=includePlaylist||playlistRefreshPending;panelRefreshPending=playlistRefreshPending=false;}if(!force&&document.hidden)return;if(!remotePanels||!window.desktop?.panelFrame)return;const now=performance.now(),minGap=player.lowSpec?110:50;if(!force&&now-lastPanelPaint<minGap)return;lastPanelPaint=now;const docked=!!window.dockWorkspace?.active,openPanels=docked?window.dockWorkspace.openPanels?.():null,needMixer=!openPanels||openPanels.has('mixer') ;
 if(!force&&!needMixer)return;
 let channelVoices=null;
 if(needMixer){
  channelVoices=Array(16);
  for(const v of player.activeNotes.values()){
   if(Number.isInteger(v.note))(channelVoices[v.ch]??=[]).push(v);
  }
 }
 let activity;if(needMixer){const songChannels=player.song?.channels||[];activity=new Array(songChannels.length);for(let idx=0;idx<songChannels.length;idx++){const c=songChannels[idx],chId=c.id,voices=channelVoices[chId]||[],hit=player.activity?.[chId],age=hit?now-hit.at:Infinity,peak=age<200?hit.velocity*(1-age/200):0,enabled=player.playing&&player.enabled(chId)&&(player.channels[chId]?.volume??1)>0&&player.volume>0&&player.gainFactor>0;let maxVel=peak;const noteSet=new Set();for(let j=0;j<voices.length;j++){const v=voices[j],vel=v.outputVelocity??v.velocity;if(vel>maxVel)maxVel=vel;noteSet.add(v.note);}if(age<200)noteSet.add(hit.note);activity[idx]={ch:chId,level:enabled?Math.round(maxVel):0,notes:Array.from(noteSet),serial:hit?.serial??0,program:player.runtime[chId].program};}}
 if(!force&&docked){
  window.dockWorkspace.broadcast('panel-frame',{activity});
  return;
 }
 const frame={theme:config.theme,transition:!!player.fill,fillArmed:!!window.fillConfirmation?.armed,fillPhase:window.fillConfirmation?.phase||'off',title:$('#songTitle').textContent,player:{hasSong:!!player.song,playing:player.playing,position:player.position,duration:player.song?.duration||0,speed:player.speed,transpose:player.transpose,gain:player.gainFactor,volume:player.volume}};
 if(activity)frame.activity=activity;
 if(force){let base=[];if(needMixer&&player.song){base=panelMetadata.get(player.song);if(!base){base=player.song.channels.map(c=>({...c,originalPrograms:MixerCore.originalPrograms(player.song,c.id),recommendations:MixerCore.recommendations(c)}));panelMetadata.set(player.song,base);}}if(!panelEntryCache||panelEntryCache.song!==player.song||panelEntryCache.entry!==player.transitionEntry){panelEntryCache={song:player.song,entry:player.transitionEntry,info:typeof TransitionCore!=='undefined'&&player.song?TransitionCore.findEntry(player.song,player.prefs()):null};}const entryInfo=panelEntryCache.info;if(includePlaylist&&(!openPanels||openPanels.has('playlist')))frame.queue=typeof queueSnapshot==='function'?queueSnapshot():[];frame.channels=base.map(c=>({...c,originalProgram:c.program,...player.channels[c.id]}));frame.mix={original:MixerCore.original(player.channels,player.gainFactor),hasSaved:!!currentSongEntry()?.savedMix,saved:!!currentSongEntry()?.savedMix&&MixerCore.equal(mixSnapshot(),currentSongEntry().savedMix)};frame.preferences={gain:Math.round(player.gainFactor*128),transitionEntryText:entryInfo?(time(entryInfo.sec)+' · '+entryInfo.reason):'Abra uma música.',output:config.output,devices:nativeState.devices||[],repeatAll:!!config.repeatAll,fastTransitions:config.fastTransitions!==false,autoplay:config.autoplay!==false,scan:!!config.scan,theme:config.theme||'mint',encoding:config.encoding||'auto',fontSize:config.fontSize||38,color:config.color||'#8df0cc',font:config.font||'Segoe UI',lineCount:config.lineCount||3,offset:config.offset||0,hasBackground:!!config.background};if(includePlaylist&&(!openPanels||openPanels.has('playlist')))frame.playlist={name:playlistName,id:activeListId,lists:playlistChoices(),scanning:vplScanning,usesVpl:!!vplFilePath,items:songs.map((song,index)=>{const info=song.parsed||song.meta;return {index,title:song.title||song.name.replace(/\.(mid|midi|kar|rmi)$/i,''),name:song.name,sourcePath:song.sourcePath||'',missing:!PlaylistCore.canPlay(song),loadError:song.loadError,hasLyrics:!!(song.parsed?song.parsed.lines.length:song.meta?.hasLyrics),bpm:info?.bpm||0,duration:info?.duration||0};}),order:PlaylistCore.ordered(songs,sortMode),selected,playing:playlistPlaying&&playbackListId===activeListId,sortMode,query:$('#search').value,filter:filterType};}
 if(window.dockWorkspace?.active)window.dockWorkspace.broadcast('panel-frame',frame);else window.desktop.panelFrame(frame);}

$('#detachMixer').onclick=()=>{if(window.desktop?.openPanel){remotePanels=true;sendPanelFrame(true);window.desktop.openPanel('mixer');}else toast('Abra o programa para Windows para destacar o mixer.');};
async function dispatchPanelAction(a){if(typeof handlePanelAction==='function'&&await handlePanelAction(a))return;const c=player.channels[a.ch];if(!c)return;if(a.kind==='reset-channel'){player.restoreChannel(a.ch);renderMixer();persist();return;}if(a.kind==='mute')c.mute=!c.mute;if(a.kind==='solo')c.solo=!c.solo;if(a.kind==='reduce')c.volume=c.volume<=.3?1:.25;if(a.kind==='volume')c.volume=Math.max(0,Math.min(2,Number(a.value)||0));if(a.kind==='program'){player.setProgram(a.ch,Math.max(-1,Math.min(127,Math.round(Number(a.value)||0))));}else if(['mute','solo'].includes(a.kind))player.refresh();else player.setVolume(player.volume);renderMixer();requestPanelRefresh(false);persist();}window.desktop?.onPanelAction?.(dispatchPanelAction);player.addEventListener('position',()=>sendPanelFrame());player.addEventListener('settings',()=>requestPanelRefresh(false));player.addEventListener('state',requestPanelRefresh);
$('#themeSelect').onchange=e=>{config.theme=e.target.value;config.color={mint:'#8df0cc',blue:'#8ccaff',violet:'#c5afff',light:'#087e64'}[config.theme];applyConfig();persist();};$('#restoreVisual').onclick=()=>{config={...config,theme:'mint',font:'Segoe UI',fontSize:38,lineCount:3,color:'#8df0cc',background:null,offset:0};applyConfig();persist();toast('Aparência padrão restaurada.');};

let launchDrain=null,launchAgain=false;
function openLaunchFiles(){if(!window.desktop?.getLaunchFiles)return Promise.resolve();if(launchDrain){launchAgain=true;return launchDrain;}launchDrain=(async()=>{let more;do{launchAgain=false;const result=await window.desktop.getLaunchFiles();more=!!result?.more;const records=result?.files||[],fresh=[];let lastPath=null;const key=p=>String(p||'').replaceAll('\\','/').toLowerCase();for(const record of records){try{const bytes=new Uint8Array(record.bytes),parsed=await parseMidiAsync(bytes,config.encoding),index=songs.findIndex(s=>s.sourcePath&&key(s.sourcePath)===key(record.sourcePath));if(index>=0){songs[index].bytes=bytes;songs[index].parsed=parsed;songs[index].missing=false;}else fresh.push(record);lastPath=record.sourcePath;}catch(err){toast(record.name+': '+err.message);}}if(fresh.length)await acceptRecords(fresh);if(lastPath){const index=songs.findIndex(s=>key(s.sourcePath)===key(lastPath));if(index>=0){playlistPlaying=false;selectSong(index,true);renderLibrary();persist();}}if(result?.errors?.length)toast(result.errors.join(' · '));}while(more||launchAgain);})().catch(err=>toast('Não foi possível abrir o MIDI escolhido: '+err.message)).finally(()=>{launchDrain=null;});return launchDrain;}
window.desktop?.onLaunchFilesAvailable?.(()=>openLaunchFiles());
