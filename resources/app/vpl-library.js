'use strict';
// A folder is an index of relative names. Only opened playlists have song records.
let vplScanGeneration=0;
async function refreshVplFolder(showStatus=false){
 if(!window.desktop?.listVplFolder||vplScanning)return;
 const generation=++vplScanGeneration;
 const result=await window.desktop.listVplFolder(vplFolderRoot);
 if(generation!==vplScanGeneration)return;
 if(result?.error){if(showStatus)toast(result.error);return;}
 const files=result?.files||[];
 if(vplFolderRoot){
  // An unplugged drive or a partial scan must not remove previous references.
  const seen=new Set(files.map(item=>vplPathKey(item.path)));
  files.push(...vplFolderFiles.filter(item=>!seen.has(vplPathKey(item.path))));
  persist();
 }
 vplFolderFiles=files;
 renderLibrary();sendPanelFrame(true);
 if(showStatus)toast(files.length+' VPLs na lista. Abra um deles para ver as músicas.');
}
function applyVplChange(change){
 vplArchive=change.archive;
 if(change.files){vplFolderRoot=change.folder;vplFolderFiles=change.files;}
 if(change.lists)libraryLists=change.lists;
 if(change.target){
  ++listSwitchGeneration;
  cancelSongSelection();
  showList(change.target,false);
 }
}
function listFromFolder(doc,file){
 return {
  id:'vpl-'+crypto.randomUUID(),name:file.name,sortMode:'custom',vplFilePath:doc.filePath,
  songs:doc.entries.map((entry,index)=>({...entry,prefs:safePrefs(entry.prefs),customRank:entry.customRank??index}))
 };
}
function planVplFolder(folder,files,first){
 captureList();
 const paths=new Set(files.map(file=>vplPathKey(file.path)));
 const loaded=new Set(),lists=[],writes=[],added=[];
 const date=Date.now();
 for(const list of libraryLists){
  const path=vplPathKey(list.vplFilePath);
  if(path)loaded.add(path);
  // Manual lists and VPLs already in the selected folder retain their edits.
  if(!path||paths.has(path)){lists.push(list);continue;}
  const key='vpl-archive-'+crypto.randomUUID();
  added.push({key,date,name:list.name,path:list.vplFilePath,count:list.songs.length});
  writes.push({key,list});
 }
 // Keep unopened entries lightweight, including those from the default folder.
 const indexed=new Set(vplArchive.filter(item=>item.file).map(item=>vplPathKey(item.path)));
 for(const item of vplFolderFiles){
  const path=vplPathKey(item.path);
  if(!path||paths.has(path)||loaded.has(path)||indexed.has(path))continue;
  added.push({...item,date,folder:vplFolderRoot,key:'vpl-link-'+crypto.randomUUID()});
  indexed.add(path);
 }
 const existing=lists.find(list=>list.id===first.id);
 if(!existing)lists.push(first);
 return {folder,files,lists,writes,target:existing||first,archive:added.concat(vplArchive)};
}
async function chooseVplFolder(){
 if(vplScanning)return;
 if(!window.desktop?.chooseVplFolder){toast('Abra o Aurora no Windows para escolher uma pasta de VPLs.');return;}
 if(!db){toast('Armazenamento local indisponível. As playlists foram mantidas.');return;}
 vplScanning=true;
 ++vplScanGeneration;
 sendPanelFrame(true);
 try{
  const result=await window.desktop.chooseVplFolder();
  if(!result)return;
  if(result.error)throw Error(result.error);
  const {folder,files}=result;
  if(!folder||!files?.length){toast('Nenhum VPL encontrado. As playlists foram mantidas.');return;}
  const byPath=new Map(libraryLists.filter(l=>l.vplFilePath).map(l=>[vplPathKey(l.vplFilePath),l]));
  let first=null,invalid=0,issues=0;
  // Read just enough to show a usable list. Never replace a library with an unreadable folder.
  for(const file of files){
   first=byPath.get(vplPathKey(file.path));
   if(first)break;
   const opened=await window.desktop.openFolderVpl(file.file,folder);
   if(opened?.doc){first=listFromFolder(opened.doc,file);issues=opened.doc.issues?.length||0;break;}
   invalid++;
  }
  if(!first){toast('Não foi possível abrir nenhum VPL. As playlists foram mantidas.');return;}
  const change=planVplFolder(folder,files,first);
  const archived=change.archive.length-vplArchive.length;
  await saveSessionNow(change);
  toast((files.length===1?'1 VPL encontrado. ':files.length+' VPLs encontrados. ')+(archived?archived+' em ⋯ Opções → Arquivos. ':'')+
   (invalid?'Alguns VPLs não abriram. ':'')+(issues?issues+' linha(s) inválida(s) na lista aberta.':''));
 }catch(error){toast('Não foi possível importar a pasta. '+error.message);}
 finally{vplScanning=false;sendPanelFrame(true);}
}

async function restoreArchivedVpl(item){
 let list;
 if(item.file){
  const result=await window.desktop.openFolderVpl(item.file,item.folder);
  if(!result?.doc)throw Error('O VPL original está indisponível. Verifique a pasta e tente novamente.');
  list=listFromFolder(result.doc,item);
 }else{
  list=await dbGet(item.key);
  if(!list)throw Error('Não foi possível ler a playlist arquivada.');
 }
 captureList();
 if(libraryLists.some(l=>l.id===list.id))list.id='vpl-'+crypto.randomUUID();
 if(libraryLists.some(l=>l.name===list.name))list.name+=' (restaurada)';
 await saveSessionNow({lists:[...libraryLists,list],target:list,archive:vplArchive.filter(a=>a!==item),removeKey:item.key});
}
function openVplArchives(){
 if($('#vplArchives'))return;
 const dialog=document.createElement('dialog');
 dialog.id='vplArchives';
 dialog.setAttribute('aria-labelledby','archiveTitle');
 dialog.innerHTML='<header><div><small>PLAYLISTS</small><h2 id="archiveTitle">Arquivos</h2></div><button class="button small" id="closeArchive">Fechar</button></header>'+
  '<p>Restaure uma playlist para usá-la de novo. Apagar remove só a cópia ou referência do Aurora. Os VPLs e MIDIs no disco ficam intactos.</p>'+
  '<input type="search" placeholder="Buscar playlist ou pasta" aria-label="Buscar playlist ou pasta">'+
  '<div class="archive-list"></div><div class="archive-footer"><span role="status"></span><button class="button small" id="archivePrev">Anterior</button><button class="button small" id="archiveNext">Próxima</button></div>';
 document.body.append(dialog);
 const search=dialog.querySelector('input'),rows=dialog.querySelector('.archive-list'),status=dialog.querySelector('[role=status]');
 const prev=$('#archivePrev'),next=$('#archiveNext'),size=30;
 let page=0,busy=false;
 function render(){
  const query=PlaylistCore.fold(search.value.trim());
  const found=query?vplArchive.filter(item=>PlaylistCore.fold(item.name+' '+item.path).includes(query)):vplArchive;
  page=Math.max(0,Math.min(page,Math.ceil(found.length/size)-1));
  const start=page*size;
  prev.hidden=next.hidden=found.length<=size;
  prev.disabled=!page;next.disabled=start+size>=found.length;
  status.textContent=found.length?(start+1)+'–'+Math.min(start+size,found.length)+' de '+found.length:'';
  rows.replaceChildren();
  if(!found.length)rows.textContent=query?'Nenhuma playlist encontrada.':'Ainda não há playlists arquivadas.';
  for(const item of found.slice(start,start+size)){
   const row=document.createElement('div');
   row.className='archive-row';
   row.innerHTML='<div><strong></strong><small></small><small></small></div><button class="button small">Restaurar</button><button class="text-button">Apagar</button>';
   row.querySelector('strong').textContent=item.name;
   const [detail,path]=row.querySelectorAll('small');
   detail.textContent=new Date(item.date).toLocaleString('pt-BR')+' · '+(item.file?'Referência ao VPL':item.count===1?'1 música':item.count+' músicas');
   path.textContent=path.title=item.path;
   const [restore,remove]=row.querySelectorAll('button');
   restore.onclick=()=>act(item,true);
   remove.onclick=()=>act(item,false);
   rows.append(row);
  }
 }
 async function act(item,restore){
  if(busy||vplScanning)return;
  if(!restore&&!confirm('Apagar “'+item.name+'” dos Arquivos do Aurora? Os arquivos VPL e MIDI no disco serão preservados.'))return;
  busy=true;
  status.textContent=restore?'Restaurando…':'Apagando…';
  try{
   if(restore){
    await restoreArchivedVpl(item);
    dialog.close();
    toast('Playlist restaurada. '+playlistName+' está disponível para tocar.');
   }else{
    await saveSessionNow({archive:vplArchive.filter(a=>a!==item),removeKey:item.key});
    render();
   }
  }catch(error){status.textContent=error.message;}
  finally{busy=false;}
 }
 search.oninput=()=>{page=0;render();};
 prev.onclick=()=>{page--;render();rows.scrollTop=0;};
 next.onclick=()=>{page++;render();rows.scrollTop=0;};
 $('#closeArchive').onclick=()=>{if(!busy)dialog.close();};
 dialog.oncancel=e=>{if(busy)e.preventDefault();};
 dialog.onclose=()=>dialog.remove();
 render();dialog.showModal();
}
