const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,process.argv[2]||'..');
(async()=>{
 const server=http.createServer((req,res)=>{const filename=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!filename.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',filename.endsWith('.js')?'application/javascript':filename.endsWith('.html')?'text/html':'text/css');res.end(fs.readFileSync(filename));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});const context=await browser.newContext(),errors=[];
  await context.addInitScript(()=>{window.__resets=0;window.desktop={getState:async()=>({ready:true,devices:[],status:'Test'}),onStatus(){},reset(){__resets++;},send(){},sendLong(){},timeline(){},setCompact(){},setTheme(){},setDocked(){},onTheme(){},onPanelLayout(){},onPanelsReady(){},onWindowState(){},onPanelAction(){},onShutdown(){},onChordAction(){},onDockPanelOpen(){},panelFrame(){},karaokeFrame(){},chordFrame(){}};});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:1366,height:900});await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');await page.waitForFunction(()=>window.auroraSessionReady&&dockWorkspace.active);
  const karaoke=page.frameLocator('.dock-tile[data-panel=karaoke] iframe'),mixer=page.frameLocator('.dock-tile[data-panel=mixer] iframe');await karaoke.locator('.lyric-line.current').waitFor();await mixer.locator('#mixerActivity').waitFor();
const baseline=!!process.argv[2];
  const stats=await page.evaluate(async()=>{
    player.lowSpec=true;
    const bytes=MidiCore.demo();
    await addFiles(Array.from({length:40},(_,i)=>({name:'Teste'+i+'.mid',size:bytes.length,arrayBuffer:async()=>bytes.buffer})));
    const song=MidiCore.parse(bytes);
    song.channels=Array.from({length:16},(_,id)=>({id,program:0,name:'Canal '+id,count:1}));
    player.load(song);
    renderSong();
    sendPanelFrame(true);
    await new Promise(r=>setTimeout(r,200));
    const panels=Array.from(document.querySelectorAll('#dockCanvas iframe'));
    const options=panels.find(p=>p.src.includes('type=mixer')).contentDocument.querySelectorAll('select.program option').length;
    const messages={};
    for(const frame of panels)frame.contentWindow.addEventListener('message',e=>{
      if(e.data?.kind==='panel-frame'){
        const id=frame.closest('.dock-tile').dataset.panel;
        messages[id]=(messages[id]||0)+1;
      }
    });
    for(let i=0;i<50;i++){lastPanelPaint=-Infinity;sendPanelFrame();}
    await new Promise(r=>setTimeout(r,250));
    return {messages,options,tracks:songs.length,decoded:songs.filter(s=>s.parsed).length};
  });
  console.log(require(path.join(root,'package.json')).version,stats);
  assert.deepEqual(errors,[]);
  if(baseline)return;
  assert.equal(stats.tracks,40);
  assert(await page.evaluate(()=>songs.every(s=>s.meta?.duration>0&&s.meta.hasLyrics&&s.meta.bpm>0)));
  assert(stats.decoded<=3);
  assert(stats.options<100);
  assert.deepEqual(stats.messages,{mixer:50});
  assert.equal(await page.locator('#pianoView,#chordPiano,#openCifraDog,#openLeftHand,#openLiveKeyboard,[data-window=piano]').count(),0);
  assert(await page.evaluate(()=>chordWorker===null));
  await mixer.locator('#mixerDetails>summary').click();
  const program=mixer.locator('.program').first();
  await program.focus();
  assert.equal(await program.locator('option').count(),129);
  await program.selectOption('4');
  await page.waitForFunction(()=>player.channels[0].program===4);
  await page.evaluate(async()=>{
    for(const i of [39,15,10,8,7,39])await selectSong(i,false);
    if(songs.filter(s=>s.parsed).length>3||!songs.every(s=>PlaylistCore.canPlay(s))||selected!==39||!player.song.notes.length)throw Error('Song cache eviction');
    player.seek(2);
  });
  await page.locator('#forwardMusic').click();
  await page.waitForFunction(()=>Math.abs(player.position-7)<.01);
  await page.evaluate(()=>dockWorkspace.toggle('chords'));
  await page.waitForFunction(()=>chordWorker&&!analysisPending);
  await page.evaluate(()=>dockWorkspace.toggle('chords'));
  const hidden=await page.evaluate(()=>{
    let draws=0;
    const draw=renderChords;
    renderChords=()=>{draws++;};
    player.emit('position');
    renderChords=draw;
    return draws;
  });
  assert.equal(hidden,0);
  const rebuilds=await page.evaluate(async()=>{
    await new Promise(r=>setTimeout(r,80));
    let count=0;
    const original=PlaylistCore.ordered;
    PlaylistCore.ordered=(...args)=>{count++;return original(...args);};
    try{
      for(let i=0;i<25;i++)await dispatchPanelAction({kind:'volume',ch:0,value:.5+i*.02});
      await Promise.resolve();
      return count;
    }finally{PlaylistCore.ordered=original;}
  });
  assert.equal(rebuilds,0,'mixer controls must not sort or resend the playlist');
  await page.evaluate(async()=>{
    $('#search').value='busca antiga';filterType='missing';
    const entries=Array.from({length:1201},(_,i)=>({name:'Teste.mid',title:'Faixa '+(i+1),midiPaths:['Teste.mid'],prefs:{}}));
    window.desktop.readPlaylistMidi=async()=>({bytes:MidiCore.demo(),sourcePath:'Teste.mid'});
    await acceptVpl({kind:'vpl',doc:{entries,filePath:'Grande.vpl',name:'Grande'}});
  });
  const playlist=page.frameLocator('.dock-tile[data-panel=playlist] iframe');
  await playlist.locator('#count').filter({hasText:'1201 de 1201'}).waitFor({timeout:5000});
  assert(await playlist.locator('.remote-song').count()<100);
  await playlist.locator('#songs').evaluate(el=>el.scrollTop=el.scrollHeight);
  await playlist.locator('.remote-song[data-index="1200"] strong').click({timeout:5000});
  await page.waitForFunction(()=>selected===1200&&player.playing,null,{timeout:5000});
  await page.evaluate(async()=>{
   player.stop();
   await saveSessionNow();
   if((await dbGet('session')).songs.length!==1201)throw Error('Incomplete session');
  });
  console.log('PASS VPL 1201 tracks, clear old filters, scroll and play last song, persist full playlist');
  assert.deepEqual(errors,[]);
  console.log('PASS compact import, cached tracks, panel messages, instrument options, relative seek and dormant chords');
 }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
