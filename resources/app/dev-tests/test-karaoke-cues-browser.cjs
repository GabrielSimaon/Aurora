'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/css');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});const context=await browser.newContext(),errors=[];
  await context.addInitScript(()=>{window.__commands=[];window.desktop={getState:async()=>({ready:true,devices:[],status:'Test'}),onStatus(){},reset(){},send(){},sendLong(){},timeline:request=>__commands.push(request.kind),setCompact(){},setTheme(){},setDocked(){},onTheme(){},onPanelLayout(){},onPanelsReady(){},onWindowState(){},onPanelAction(){},onShutdown(){},onChordAction(){},panelFrame(){},karaokeFrame(){},chordFrame(){}};});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:1366,height:768});await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');await page.waitForFunction(()=>window.auroraSessionReady&&dockWorkspace.active);
  await page.evaluate(()=>{
   player.pause();config.scan=false;config.autoplay=false;config.offset=0;config.lineCount=3;
   const song=MidiCore.parse(MidiCore.demo());song.duration=25;song.lines=[5,8,12,16].map((start,i)=>({start,end:start+1,parts:[{sec:start,text:['Quando a música chegar','Deixe a voz acompanhar','Cada linha tem seu tempo','E a canção vai continuar'][i]}]}));
   songs[0].parsed=song;player.load(song);
  });
  for(let line=0;line<4;line++){
   for(let step=1;step<=3;step++){
    await page.evaluate(({line,step})=>{player.position=player.song.lines[line].start-2+step*.5;renderLyrics();},{line,step});
    const selector='#lyrics [data-line="'+line+'"] .lyric-cue';assert.equal(await page.locator(selector+' i').count(),3);assert.equal(await page.locator(selector+' i.lit').count(),step);
   }
   await page.evaluate(line=>{player.position=player.song.lines[line].start;renderLyrics();},line);
   assert(await page.locator('#lyrics [data-line="'+line+'"] .lyric-cue').evaluate(el=>getComputedStyle(el).visibility==='hidden'));
  }
  await page.evaluate(()=>{config.offset=250;player.position=4.25;renderLyrics();});
  assert.equal(await page.locator('#lyrics [data-line="0"] .lyric-cue i.lit').count(),2,'lyric offset must also offset the cue');
  await page.evaluate(()=>{config.offset=0;config.fontSize=38;applyConfig();player.position=7;renderLyrics();if(!dockWorkspace.isOpen('karaoke'))dockWorkspace.toggle('karaoke');dockWorkspace.maximize('karaoke');pushKaraoke();});
  const stage=page.frameLocator('.dock-tile[data-panel="karaoke"] iframe');await stage.locator('[data-line="1"] .lyric-cue i.lit').nth(1).waitFor();
  assert.equal(await stage.locator('[data-line="1"] .lyric-cue i').count(),3,'embedded karaoke receives the same cues');
  await page.screenshot({path:path.resolve(root,'../../.work/karaoke-cues-0.14.4.png')});
  const resumed=await page.evaluate(async()=>{
   await player.play();const source=player.song,position=player.position;const before=__commands.filter(kind=>kind==='start').length;
   updateAudio({ready:true,devices:[],status:'Test',transportRecovery:1});
   return {same:player.song===source,playing:player.playing,delta:Math.abs(player.position-position),restarts:__commands.filter(kind=>kind==='start').length-before};
  });
  assert(resumed.same&&resumed.playing&&resumed.delta<.1);assert.equal(resumed.restarts,1,'output recovery resumes the same song at its current position');
  await page.evaluate(()=>player.stop());assert.deepEqual(errors,[]);
  console.log('PASS cues on every lyric line, three beat steps, entry hiding, lyric offset, embedded stage and output recovery without rewinding');
 }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
