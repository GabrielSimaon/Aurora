const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/css');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  const context=await browser.newContext(),errors=[];
  await context.addInitScript(()=>{window.__resets=0;window.__commands=[];window.__dockCalls=[];window.__messages=[];window.desktop={getState:async()=>({ready:true,devices:[],status:'Test'}),onStatus(){},reset(){__resets++;},send(m){__messages.push(...m);},sendLong(){},timeline(request){__commands.push({kind:request.kind,position:request.position,speed:request.speed});},setCompact(){},setTheme(){},setDocked(value){__dockCalls.push(value);},onTheme(){},onPanelLayout(){},onPanelsReady(){},onWindowState(){},onPanelAction(){},onShutdown(){},onChordAction(){},panelFrame(){},karaokeFrame(){},chordFrame(){}};});
  const page=await context.newPage();page.on('pageerror',e=>{console.error(e.stack);errors.push(e.message);});await page.setViewportSize({width:1366,height:768});await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');await page.waitForFunction(()=>window.auroraSessionReady&&dockWorkspace.active);
  await page.evaluate(()=>{config.scan=false;config.autoplay=false;window.__player=player;window.__song=player.song;window.__frames=[...document.querySelectorAll('#dockCanvas iframe')];});
  await page.locator('#play').focus();await page.keyboard.press('Space');await page.waitForFunction(()=>player.playing&&player.nativeTimelineRunning);await page.keyboard.press('Space');await page.waitForFunction(()=>!player.playing);await page.keyboard.press('Space');await page.waitForFunction(()=>player.playing);
  for(const id of ['controls','mixer','playlist','karaoke','chords']){
   await page.evaluate(id=>{if(!DockLayout.leaves(dockWorkspace.getLayout()).includes(id))dockWorkspace.toggle(id);},id);
   const frameLocator=page.frameLocator('.dock-tile[data-panel="'+id+'"] iframe');await frameLocator.locator('body').waitFor();
   const frame=page.frames().find(f=>id==='karaoke'?new URL(f.url()).pathname.endsWith('/stage.html'):id==='chords'?new URL(f.url()).pathname.endsWith('/chord-stage.html'):f.url().includes('type='+id));
   await frame.evaluate(()=>document.body.focus());await frameLocator.locator('body').press('Space');await page.waitForFunction(()=>!player.playing);await frameLocator.locator('body').press('Space');await page.waitForFunction(()=>player.playing);
   await frame.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',repeat:true,bubbles:true})));assert(await page.evaluate(()=>player.playing),'holding Space in '+id+' toggles only once');
  }
  const before=await page.evaluate(()=>({resets:__resets,commands:__commands.length,position:player.position,layout:JSON.stringify(dockWorkspace.getLayout()),dockCalls:__dockCalls.length}));
  await page.locator('#compactPrefs').click();assert(await page.locator('#settings').evaluate(e=>e.open&&e.matches(':modal')),'settings must be a foreground dialog');
  const box=await page.locator('#settings').boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=1366&&box.y+box.height<=768,'settings must fit the dock');
  await page.locator('#fontSize').fill('44');await page.locator('#fontSize').dispatchEvent('input');await page.locator('#themeSelect').selectOption('light');await page.locator('#encoding').selectOption('windows-1252');
  assert(await page.evaluate(()=>player===__player&&player.song===__song&&player.playing&&player.nativeTimelineRunning),'settings must preserve the same running transport');
  assert.equal(await page.evaluate(()=>__resets),before.resets,'settings and visual changes must not reset MIDI');assert.equal(await page.evaluate(()=>__commands.length),before.commands,'visual settings must not restart the native timeline');
  assert.equal(await page.evaluate(()=>JSON.stringify(dockWorkspace.getLayout())),before.layout);assert.equal(await page.evaluate(()=>__dockCalls.length),before.dockCalls,'settings must never detach panels');
  await page.locator('#fontSize').focus();await page.keyboard.press('Space');await page.waitForFunction(()=>!player.playing);await page.keyboard.press('Space');await page.waitForFunction(()=>player.playing);
  await page.keyboard.press('Escape');assert(!await page.locator('#settings').evaluate(e=>e.open));assert(await page.evaluate(()=>dockWorkspace.active&&player.playing),'closing settings keeps dock and music');
  // A long renderer stall advances the display to the native clock and never
  // bursts its already queued attacks into the output a second time.
  const stall=await page.evaluate(()=>{const sent=__messages.length,position=player.position;const until=performance.now()+1300;while(performance.now()<until){}player.tick();return {advance:player.position-position,sent:__messages.length-sent,running:player.nativeTimelineRunning};});
  assert(stall.advance>1.25&&stall.running);assert.equal(stall.sent,0);
  // Mix/tempo slider bursts must not compile the song on the renderer thread.
  await page.evaluate(()=>{
   window.__compile=player.compileNativeTimeline;player.compileNativeTimeline=()=>{throw Error('Live slider rebuilt the song on the UI thread');};
   window.__beforeMix=__commands.length;
   for(let i=0;i<30;i++){player.setVolume(.5+i/100);player.setSpeed(.8+i/100);}
  });
  await page.waitForFunction(()=>__commands.slice(__beforeMix).some(c=>c.kind==='replace'));
  assert.equal(await page.evaluate(()=>__commands.slice(__beforeMix).filter(c=>c.kind==='replace').length),1,'mix bursts should produce one worker update');
  assert.equal(await page.evaluate(()=>__commands.at(-1).speed),1.09);
  // Completing a worker job after pause must never restart or replace playback.
  await page.evaluate(()=>{
   window.__prepareMix=player.prepareNativeTimelineUpdate;window.__plan=__compile.call(player);
   player.prepareNativeTimelineUpdate=()=>new Promise(resolve=>window.__finishMix=resolve);player.setVolume(.8);
  });
  await page.waitForFunction(()=>!!window.__finishMix);
  const canceled=await page.evaluate(async()=>{player.pause();const count=__commands.length;__finishMix(__plan);await new Promise(r=>setTimeout(r,80));return {count,after:__commands.length,running:player.nativeTimelineRunning};});
  assert.equal(canceled.count,canceled.after);assert(!canceled.running);
  await page.evaluate(()=>{player.compileNativeTimeline=__compile;player.prepareNativeTimelineUpdate=__prepareMix;});
  const invalidImport=await page.evaluate(async()=>{
   const source=player.song,entry=songs[0],count=songs.length;entry.demo=true;await player.play();const resets=__resets;
   await addFiles([{name:'Broken.mid',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}]);
   return {retained:songs.length===count&&songs[0]===entry,same:player.song===source,playing:player.playing,resets:__resets-resets};
  });
  assert(invalidImport.retained&&invalidImport.same&&invalidImport.playing);assert.equal(invalidImport.resets,0);
  // Imported files must be parsed by the worker while the current song plays.
  const imported=await page.evaluate(async()=>{
   songs[0].demo=false;await player.play();const source=player.song,resets=__resets,parse=MidiCore.parse,bytes=MidiCore.demo();
   MidiCore.parse=()=>{throw Error('Import blocked the renderer with synchronous parsing');};
   try{await addFiles([{name:'Worker-import.mid',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]);}
   finally{MidiCore.parse=parse;}
   return {found:songs.some(s=>s.name==='Worker-import.mid'&&s.parsed),same:player.song===source,playing:player.playing,resets:__resets-resets};
  });
  assert(imported.found&&imported.same&&imported.playing);assert.equal(imported.resets,0);
  // A newly opened panel can receive a position-only frame before its metadata.
  for(const type of ['mixer','playlist']){
   const panel=await context.newPage();panel.on('pageerror',e=>errors.push(e.message));
   await panel.addInitScript(()=>{window.desktop.onPanelFrame=callback=>window.__receivePanel=callback;});
   await panel.goto('http://127.0.0.1:'+server.address().port+'/panel-stage.html?type='+type);
   await panel.evaluate(()=>__receivePanel({title:'Waiting for metadata',player:{playing:true,position:1,duration:10}}));
   if(type==='mixer')await panel.evaluate(()=>{
    __receivePanel({channels:[{id:0,name:'Piano',originalProgram:0,program:-1,volume:1}],mix:{original:true,hasSaved:false,saved:false},notes:[]});
    __receivePanel({activity:[]});
   });
   await panel.close();
  }
  assert.deepEqual(errors,[]);await page.evaluate(()=>player.stop());
  console.log('PASS keyboard and settings continuity, blocked renderer catch-up, coalesced worker mix updates, tempo without recompilation, canceled async updates, worker imports during playback and partial panel initialization');
 }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
