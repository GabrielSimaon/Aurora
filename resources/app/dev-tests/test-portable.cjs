const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {build} = require('../dev-tools/build-portable.cjs');

(async () => {
  assert(process.argv[2], 'Informe a pasta do pacote portatil.');
  const root = path.resolve(process.argv[2]);
  const appRoot = path.join(root, 'resources/app');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package-manifest.json'), 'utf8'));
  let bytes = fs.statSync(path.join(root, 'package-manifest.json')).size;
  for (const entry of manifest.files) {
    const data = fs.readFileSync(path.join(root, entry.file));
    assert.equal(data.length, entry.bytes, entry.file);
    assert.equal(crypto.createHash('sha256').update(data).digest('hex'), entry.sha256, entry.file);
    bytes += data.length;
  }
  assert(bytes < 500_000_000, 'Pacote descompactado deve ficar abaixo de 500 MB.');
  for (const excluded of ['.git', '.work', 'Backups_Atualizacao', 'resources/app/dev-tests',
      'resources/app/dev-tools', 'resources/app/node_modules', 'resources/default_app.asar']) {
    assert(!fs.existsSync(path.join(root, excluded)), excluded);
  }
  assert.deepEqual(fs.readdirSync(path.join(root, 'locales')).sort(), ['en-US.pak', 'pt-BR.pak', 'pt-PT.pak']);
  assert.throws(() => build(path.resolve(__dirname, '..')), /fontes/);
  assert.throws(() => build(root), /ja existe/);

  // All local styles/scripts/images  must survive packaging.
  function walk(dir) {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap(e =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  }
  for (const file of walk(appRoot).filter(file => file.endsWith('.html'))) {
    const html = fs.readFileSync(file, 'utf8');
    for (const match of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
      const ref = match[1].split(/[?#]/)[0];
      if (!ref || /^(?:[a-z]+:|\/\/)/i.test(ref)) continue;
      const target = path.resolve(path.dirname(file), ref);
      assert(fs.existsSync(target), file + ' references missing ' + ref);
    }
  }
  assert(!manifest.files.some(({file})=>/cifra-dog|live-keyboard|midi-input|native-midi-client|left-hand/.test(file)));
  const core = require(path.join(appRoot, 'midi-core.js'));
  const song = core.parse(core.demo());
  assert(song.notes.length > 0);
  console.log('PASS production manifest hashes, <500 MB, builder path protection, local assets and removed modules absent');
  if (process.argv.includes('--static')) return;

  const {_electron} = require('playwright');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-portable-test-'));
  let electron;
  try {
    electron = await _electron.launch({
      executablePath: path.join(root, 'AuroraMIDI.exe'),
      args: ['--user-data-dir=' + profile],
      timeout: 30000
    });
    const page = await electron.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => window.auroraSessionReady && dockWorkspace.active);
    await page.waitForFunction(() => player.native && nativeState.ready, null, {timeout: 20000}).catch(async error=>{console.error(await page.evaluate(()=>desktop.getState()));throw error;});
    const state = await page.evaluate(async () => {
      // Keep the real user library and playback preferences untouched.
      const song = MidiCore.parse(MidiCore.demo());
      player.load(song);
      await player.play();
      return {notes: song.notes.length, playing: player.playing,
        frames: document.querySelectorAll('.dock-tile iframe').length,
        native: await window.desktop.getState()};
    });
    assert(state.playing);
    assert(state.native.ready, state.native.status);
    assert(await page.evaluate(()=>player.native && !player.forcePreview && player.nativeTimelineRunning));
    assert(state.notes > 0);
    assert(state.frames >= 4, 'Embedded workspace panels must load.');
    await page.waitForTimeout(800);
    assert(await page.evaluate(() => player.position > 0), 'Transport must advance.');
    const live=await page.evaluate(async()=>{
      const song=player.song, before=player.position, recovery=nativeState.transportRecovery;
      for(let i=0;i<80;i++)player.setVolume(.5+(i%30)/100);
      player.setProgram(song.channels[0].id,24);
      player.setSpeed(1.1);
      const until=performance.now()+1700;
      while(performance.now()<until){}
      await new Promise(resolve=>setTimeout(resolve,350));
      return player.liveMix&&player.song===song&&player.nativeTimelineRunning&&player.native&&player.position>before+1.8&&
        nativeState.transportRecovery===recovery&&nativeState.timelineAvailable;
    });
    assert(live,'the native queue must stay active across mixer changes and a blocked renderer');
    const switched=await page.evaluate(async()=>{
      const old=player.song;
      const next=MidiCore.parse(MidiCore.demo());
      let released=false;
      const finished=new Promise(resolve=>{
        const ok=player.startFill(()=>{
          released=player.activeNotes.size===0&&player.inTransition;
          player.load(next,{}, {deferSeek:true,preservePlaying:true,transition:true});
          player.play({transition:true,firstNote:true}).then(resolve);
        },{plan:{duration:.35,hits:[{at:0,note:38,velocity:60}]}});
        if(!ok)resolve();
      });
      await Promise.race([finished,new Promise(resolve=>setTimeout(resolve,2000))]);
      await new Promise(resolve=>setTimeout(resolve,250));
      return released&&old!==player.song&&next===player.song&&player.playing&&player.position>0&&player.nativeTimelineRunning;
    });
    assert(switched,'the native queue must resume after releasing all voices at the transition');
    console.log('PASS packaged native player releases old notes and advances the next song after a fill');
    const removed = await page.evaluate(() => {
      player.pause();
      return !player.playing && !desktop.openLiveKeyboard && !desktop.openCifraDog &&
        !desktop.getMidiInputState && !DockLayout.ids.includes('piano') &&
        !document.querySelector('#openCifraDog,#openLeftHand,#openLiveKeyboard,#roll,#chordPiano,#pianoView');
    });
    assert(removed);
    assert.deepEqual(errors, []);
    console.log('PASS packaged Electron starts, docked panels load, demo plays/advances/pauses and unused tools are absent');
    console.log(JSON.stringify({bytes, MB: +(bytes / 1e6).toFixed(2), nativeReady: state.native.ready, lowSpec: state.native.lowSpec}));
  } finally {
    await electron?.close();
    // Profile is temporary and isolated by --user-data-dir.
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
