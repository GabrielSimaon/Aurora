'use strict';
(function(){
 const names={player:'Player',playlist:'Playlist',controls:'Controles',karaoke:'Karaokê',mixer:'Mixer',chords:'Acordes'};
 const storageKey='aurora-dock-layout-v1',tiles=new Map(),lastFrames=new Map();let tree=DockLayout.defaults(),locked=false,active=false,maximized=null,anchors=[],previousCompact=true,knownWindows={},hasSaved=false;
 try{const saved=JSON.parse(localStorage.getItem(storageKey));if(saved){hasSaved=true;tree=DockLayout.sanitize(saved.tree);locked=!!saved.locked;}}catch{}
 const shell=document.createElement('section');shell.id='dockWorkspace';shell.setAttribute('aria-label','Área de trabalho com painéis encaixados');
 shell.innerHTML='<div id="dockToolbar"><strong>AURORA · PAINÉIS</strong><details id="dockPanels"><summary>Painéis</summary><div id="dockPanelChoices"></div></details><button class="button small" id="dockLock">Travar layout</button><button class="button small" id="dockSave">Salvar layout</button><button class="button small" id="dockReset">Layout padrão</button><span id="dockHelp">Arraste um título para encaixar; arraste as divisórias para ajustar.</span><span id="dockSaved" role="status"></span><button class="button small" id="dockQuit" title="Encerrar o Aurora e fechar todos os painéis">Encerrar ×</button></div><div id="dockCanvas"></div>';
 document.body.append(shell);const canvas=shell.querySelector('#dockCanvas'),choices=shell.querySelector('#dockPanelChoices');

 function save(explicit=false){try{localStorage.setItem(storageKey,JSON.stringify({version:1,tree,locked}));hasSaved=true;$('#dockSaved').textContent=explicit?'Layout salvo':'Salvo automaticamente';}catch{$('#dockSaved').textContent='Não foi possível salvar o layout';}}
 function post(frame,kind,value){frame.contentWindow?.postMessage({source:'aurora-workspace',kind,value},'*');}
 const panelFrames=new Map();
 const panelFields={mixer:['channels','activity','mix','preferences'],playlist:['playlist','queue'],controls:[]};
 function sendPanelUpdates(value){
  const {channels,activity,mix,preferences,playlist,queue,...common}=value;
  for(const [id,fields] of Object.entries(panelFields)){
   if(maximized && maximized!==id)continue;
   // Playback ticks carry meters only. Transport changes send a full frame.
   if(id==='playlist'&&!playlist || id==='controls'&&!value.player)continue;
   const frame=tiles.get(id)?.querySelector('iframe');
   if(!frame?.isConnected)continue;
   const update={...common};
   for(const field of fields)if(field in value)update[field]=value[field];
   panelFrames.set(id,{...panelFrames.get(id),...update});
   post(frame,'panel-frame',update);
  }
 }
 function broadcast(kind,value){
  if(kind==='panel-frame'){if(active)sendPanelUpdates(value);return;}
  const previous=lastFrames.get(kind);
  lastFrames.set(kind,value);
  // Keep a full snapshot for a new iframe, but send the image only when it changes.
  if(kind==='karaoke-frame'&&previous&&previous.background===value.background){
   const {background,...text}=value;
   value=text;
  }
  if(!active)return;
  for(const [id,tile] of tiles){
   const frame=tile.querySelector('iframe');
   if(frame?.isConnected&&(!maximized||maximized===id)&&(kind==='theme-state'||kind==='panel-layout'||kind==='karaoke-frame'&&id==='karaoke'||kind==='chord-frame'&&id==='chords'))post(frame,kind,value);
  }
 }
 function refresh(){if(!active)return;remotePanels=true;sendPanelFrame(true);if(isVisible('karaoke')){renderLyrics();pushKaraoke();}if(isVisible('chords')){remoteChords=true;if(typeof ensureChordsReady==='function')ensureChordsReady();renderChords(true);}broadcast('theme-state',config.theme||'mint');broadcast('panel-layout',{compact:true,lowSpec:!!player.lowSpec});}
 function updateChoices(){const visible=DockLayout.leaves(tree);for(const input of choices.querySelectorAll('input'))input.checked=visible.includes(input.value);for(const dock of $$('#windowDock button')){const open=visible.includes(dock.dataset.window);dock.classList.toggle('active',open);dock.setAttribute('aria-pressed',String(open));}}
 function maximize(id){maximized=maximized===id?null:id;canvas.classList.toggle('dock-has-max',!!maximized);for(const [key,tile]of tiles){tile.classList.toggle('dock-maximized',key===maximized);const btn=tile.querySelector('.dock-max');btn.textContent=key===maximized?'↙':'↗';btn.title=key===maximized?'Voltar ao layout':'Ampliar este painel';}refresh();}
 function toggle(id){if(!DockLayout.ids.includes(id)||id==='player')return;if(maximized)maximize(maximized);tree=DockLayout.toggle(tree,id);render();save();refresh();}
 for(const id of DockLayout.ids){if(id==='player')continue;const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=id;input.onchange=()=>toggle(id);label.append(input,document.createTextNode(names[id]));choices.append(label);}
 function tileFor(id){if(tiles.has(id))return tiles.get(id);const tile=document.createElement('section');tile.className='dock-tile';tile.dataset.panel=id;tile.setAttribute('aria-label',names[id]);if(id==='player')tile.id='dockPlayer';
 const header=document.createElement('div');header.className='dock-title';header.innerHTML='<span class="dock-grip" aria-hidden="true">⠿</span><strong>'+names[id]+'</strong>';header.title='Arraste para uma borda de outro painel; solte no centro para trocar posições';
 const moveLabel=document.createElement('button');moveLabel.className='dock-move';moveLabel.textContent='↔';moveLabel.title='Mover painel com o teclado';moveLabel.setAttribute('aria-label','Mover '+names[id]+' com o teclado');moveLabel.onclick=()=>openMoveMenu(id,moveLabel);header.append(moveLabel);
 const max=document.createElement('button');max.className='dock-max';max.textContent='↗';max.title='Ampliar este painel';max.onclick=()=>maximize(id);header.append(max);
 if(id!=='player'){const close=document.createElement('button');close.textContent='×';close.title='Ocultar '+names[id];close.onclick=()=>toggle(id);header.append(close);}
 tile.append(header);const preview=document.createElement('div');preview.className='dock-drop-preview';tile.append(preview);
 if(id==='player'){const content=document.createElement('div');content.className='dock-player-content';tile.append(content);}else{const frame=document.createElement('iframe');frame.title=names[id]+' — painel compacto';frame.src=id==='karaoke'?'stage.html':id==='chords'?'chord-stage.html':'panel-stage.html?type='+id;tile.append(frame);}
 header.onpointerdown=e=>startDrag(e,id,header);tiles.set(id,tile);return tile;}
 function openMoveMenu(id,anchor){if(locked){toast('Destrave o layout para mover os painéis.');return;}const menu=document.createElement('dialog');menu.className='dock-move-dialog';const title=document.createElement('h3');title.textContent='Mover '+names[id];const target=document.createElement('select');target.setAttribute('aria-label','Painel de destino');for(const other of DockLayout.leaves(tree).filter(x=>x!==id)){const o=document.createElement('option');o.value=other;o.textContent=names[other];target.append(o);}const edge=document.createElement('select');edge.setAttribute('aria-label','Posição no destino');for(const [value,text]of [['left','À esquerda'],['right','À direita'],['top','Acima'],['bottom','Abaixo'],['center','Trocar posições']]){const o=document.createElement('option');o.value=value;o.textContent=text;edge.append(o);}const move=document.createElement('button');move.className='button primary';move.textContent='Mover';move.onclick=()=>{tree=DockLayout.move(tree,id,target.value,edge.value);menu.close();render();save();refresh();};const cancel=document.createElement('button');cancel.className='button';cancel.textContent='Cancelar';cancel.onclick=()=>menu.close();menu.append(title,target,edge,move,cancel);menu.addEventListener('close',()=>{menu.remove();anchor.focus();},{once:true});document.body.append(menu);menu.showModal();}
 function renderNode(node){if(node.id)return tileFor(node.id);const split=document.createElement('div');split.className='dock-split '+node.axis;const a=document.createElement('div'),b=document.createElement('div'),divider=document.createElement('div');a.className=b.className='dock-slot';a.style.flex=node.ratio+' 1 0';b.style.flex=(1-node.ratio)+' 1 0';a.append(renderNode(node.a));b.append(renderNode(node.b));divider.className='dock-divider';divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-orientation',node.axis==='row'?'vertical':'horizontal');divider.setAttribute('aria-label','Redimensionar painéis');divider.setAttribute('aria-valuemin','12');divider.setAttribute('aria-valuemax','88');
 const ratio=value=>{const bounds=split.getBoundingClientRect(),dimension=node.axis==='row'?0:1,total=(dimension===0?bounds.width:bounds.height)-5,ma=DockLayout.minimum(node.a)[dimension],mb=DockLayout.minimum(node.b)[dimension];const low=total>=ma+mb?ma/total:.12,high=total>=ma+mb?1-mb/total:.88;node.ratio=Math.max(low,Math.min(high,value));a.style.flex=node.ratio+' 1 0';b.style.flex=(1-node.ratio)+' 1 0';divider.setAttribute('aria-valuenow',String(Math.round(node.ratio*100)));};split.dockFit=()=>ratio(node.ratio);ratio(node.ratio);
 divider.onkeydown=e=>{if(locked||maximized)return;const backwards=node.axis==='row'?'ArrowLeft':'ArrowUp',forwards=node.axis==='row'?'ArrowRight':'ArrowDown';if(e.key!==backwards&&e.key!==forwards)return;e.preventDefault();ratio(node.ratio+(e.key===forwards?.02:-.02));save();};
 divider.onpointerdown=e=>{if(locked||maximized||e.button!==0)return;e.preventDefault();divider.setPointerCapture(e.pointerId);document.body.classList.add('dock-interacting');const bounds=split.getBoundingClientRect();const update=event=>{const value=node.axis==='row'?(event.clientX-bounds.left)/bounds.width:(event.clientY-bounds.top)/bounds.height;ratio(value);};const end=()=>{document.body.classList.remove('dock-interacting');divider.removeEventListener('pointermove',update);divider.removeEventListener('pointerup',end);divider.removeEventListener('pointercancel',end);save();};divider.addEventListener('pointermove',update);divider.addEventListener('pointerup',end);divider.addEventListener('pointercancel',end);};
 split.append(a,divider,b);return split;}
 function render(){maximized=null;
  const visible=DockLayout.leaves(tree);
  for(const id of tiles.keys())if(!visible.includes(id)){
   tiles.delete(id);
   panelFrames.delete(id);
   if(id==='karaoke'||id==='chords')lastFrames.delete(id==='karaoke'?'karaoke-frame':'chord-frame');
  }
  canvas.classList.remove('dock-has-max');for(const tile of tiles.values())tile.classList.remove('dock-maximized');canvas.replaceChildren(renderNode(tree));shell.classList.toggle('dock-locked',locked);$('#dockLock').textContent=locked?'Destravar layout':'Travar layout';$('#dockLock').setAttribute('aria-pressed',String(locked));updateChoices();requestAnimationFrame(()=>{for(const split of canvas.querySelectorAll('.dock-split'))split.dockFit?.();});}
 const resizeObserver=new ResizeObserver(()=>{if(!active||maximized)return;for(const split of canvas.querySelectorAll('.dock-split'))split.dockFit?.();});resizeObserver.observe(canvas);
 function clearDrops(){for(const tile of tiles.values())delete tile.dataset.drop;}
 function startDrag(e,id,header){if(locked||maximized||e.button!==0||e.target.closest('button'))return;e.preventDefault();header.setPointerCapture(e.pointerId);let moved=false,destination=null,edge='center';const x=e.clientX,y=e.clientY;
 const update=event=>{if(!moved&&Math.hypot(event.clientX-x,event.clientY-y)<6)return;moved=true;document.body.classList.add('dock-interacting','dock-dragging');clearDrops();const tile=document.elementFromPoint(event.clientX,event.clientY)?.closest('.dock-tile');destination=tile&&tile.dataset.panel!==id?tile.dataset.panel:null;if(!destination)return;const r=tile.getBoundingClientRect(),px=(event.clientX-r.left)/r.width,py=(event.clientY-r.top)/r.height;const distances=[['left',px],['right',1-px],['top',py],['bottom',1-py]].sort((a,b)=>a[1]-b[1]);edge=distances[0][1]<.27?distances[0][0]:'center';tile.dataset.drop=edge;};
 const end=event=>{header.removeEventListener('pointermove',update);header.removeEventListener('pointerup',end);header.removeEventListener('pointercancel',end);document.body.classList.remove('dock-interacting','dock-dragging');clearDrops();if(event.type!=='pointercancel'&&moved&&destination){tree=DockLayout.move(tree,id,destination,edge);render();save();refresh();}};header.addEventListener('pointermove',update);header.addEventListener('pointerup',end);header.addEventListener('pointercancel',end);}
 async function enter(){if(active)return;if(!hasSaved){tree=DockLayout.defaults();for(const [id,visible]of Object.entries(knownWindows))if(DockLayout.ids.includes(id)&&id!=='player'&&DockLayout.leaves(tree).includes(id)!==!!visible)tree=DockLayout.toggle(tree,id);}previousCompact=document.body.classList.contains('compact-player');active=true;document.body.classList.add('compact-player','docked-workspace');anchors=[$('#compactHeader'),$('.transport'),$('#windowDock')].map(node=>{const anchor=document.createComment('dock-player-home');node.before(anchor);return {node,anchor};});render();const content=tiles.get('player').querySelector('.dock-player-content');for(const {node}of anchors)content.append(node);window.desktop?.setDocked?.(true);if(!window.desktop?.setDocked)try{await document.documentElement.requestFullscreen();}catch{}refresh();}

 window.addEventListener('message',e=>{if(!active||e.data?.source!=='aurora-panel')return;let id=null,frame=null;for(const [key,tile]of tiles){const f=tile.querySelector('iframe');if(f?.isConnected&&e.source===f.contentWindow){id=key;frame=f;break;}}if(!id)return;const {kind,value}=e.data;if(kind==='ready'){const snapshot=panelFrames.get(id);if(snapshot)post(frame,'panel-frame',snapshot);for(const [kind,value] of lastFrames){if(kind==='karaoke-frame'&&id==='karaoke'||kind==='chord-frame'&&id==='chords')post(frame,kind,value);}post(frame,'theme-state',config.theme||'mint');post(frame,'panel-layout',{compact:true,lowSpec:!!player.lowSpec});}else if(kind==='panel-action'&&(['mixer','controls','playlist'].includes(id)||value?.kind==='play')&&value&&typeof value==='object'){dispatchPanelAction(value).catch(err=>toast(err.message));}else if(kind==='chord-action'&&id==='chords'){if(value==='freeze')toggleFreeze();if(value==='capo')toggleCapo();if(value==='copy')copyHarmony();if(value==='compact')toggleRibbon();}else if(kind==='maximize')maximize(id);else if(kind==='escape'){if(maximized)maximize(maximized);}});
 $('#dockQuit').onclick=()=>window.desktop?.quit?.();$('#dockSave').onclick=()=>save(true);$('#dockReset').onclick=()=>{tree=DockLayout.defaults();render();save();refresh();};$('#dockLock').onclick=()=>{locked=!locked;shell.classList.toggle('dock-locked',locked);$('#dockLock').textContent=locked?'Destravar layout':'Travar layout';$('#dockLock').setAttribute('aria-pressed',String(locked));save();};
 window.addEventListener('keydown',e=>{if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;return;}if(active&&e.key==='Escape'&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;if(maximized)maximize(maximized);}},true);
 window.desktop?.onDockPanelOpen?.(id=>{if(!DockLayout.ids.includes(id))return;if(!DockLayout.leaves(tree).includes(id))toggle(id);});window.desktop?.onDockPanelToggle?.(toggle);window.desktop?.onWindowState?.(state=>{if(!active)knownWindows=state;if(!active)for(const b of $$('#windowDock button')){b.classList.toggle('active',!!state[b.dataset.window]);b.setAttribute('aria-pressed',String(!!state[b.dataset.window]));}});
 let launched=false;function startOnLaunch(){if(launched)return;launched=true;enter();}window.addEventListener('aurora-ready',startOnLaunch,{once:true});
 function isVisible(id){return (!maximized||maximized===id)&&!!tiles.get(id)?.isConnected;}
 window.dockWorkspace={isVisible,get active(){return active;},openPanels:()=>new Set(maximized?[maximized]:DockLayout.leaves(tree)),isOpen:id=>DockLayout.leaves(tree).includes(id),startOnLaunch,enter,toggle,maximize,broadcast,getLayout:()=>structuredClone(tree),setLayout:raw=>{tree=DockLayout.sanitize(raw);if(active){render();refresh();}save();}};
if(window.auroraSessionReady)startOnLaunch();
})();
