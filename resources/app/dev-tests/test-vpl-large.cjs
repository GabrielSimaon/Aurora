'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const P=require('../playlist-core.js'),F=require('../playlist-files.cjs'),M=require('../midi-core.js');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aurora-vpl-test-'));
 try{
  const entries=Array.from({length:1201},(_,i)=>({title:'Canção; '+(i+1),sourcePath:'ensaio.mid',prefs:{transpose:i%12}}));
  await fs.writeFile(path.join(dir,'ensaio.mid'),M.demo());
  const original=P.writeVpl('Relação',entries);
  const text=P.decode(original);
  for(const data of [original,Buffer.from(text),Buffer.from(text,'utf16le'),Buffer.from('\uFEFF'+text,'utf16le').swap16()]){
   const doc=P.parseVpl(data);
   assert.equal(doc.entries.length,1201);
   assert.equal(doc.entries[1200].title,'Canção; 1201');
   assert.equal(doc.entries[509].prefs.transpose,5);
  }
  const lines=text.trim().split(/\r?\n/);
  lines.splice(501,0,'"linha truncada','"Outro";"nao-midi.exe";1');
  const file=path.join(dir,'Show.vpl');
  await fs.writeFile(file,lines.join('\r')+'\x1a');
  const d=await F.readVplReferences(file);
  assert.deepEqual(d.issues.map(i=>i.line),[502,503]);
  assert.equal(d.entries.length,1201);
  assert(d.entries.every(e=>!e.bytes&&e.midiPaths.includes(path.join(dir,'ensaio.mid'))));
  const out=await F.saveVpl(path.join(dir,'Nova.vpl'),d.name,d.entries);
  assert.equal((await F.readVplReferences(out.filePath)).entries.length,1201);
  const library=path.join(dir,'biblioteca'),deep=path.join(library,'1','2','3','4','5','6','7');
  for(const album of ['Show','Estúdio']){
   await fs.mkdir(path.join(deep,album),{recursive:true});
   await fs.writeFile(path.join(deep,album,'Mesmo.kar'),M.demo());
  }
  const list=path.join(deep,'Movida.vpl');
  await fs.writeFile(list,P.writeVpl('Antiga',[{sourcePath:'Z:\\Antiga\\Show\\Mesmo.kar'},{sourcePath:'Z:\\Outra\\Mesmo.kar'}]));
  const refs=await F.readVplReferences(list,library);
  assert.equal(refs.entries[0].sourcePath,path.join(deep,'Show','Mesmo.kar'));
  assert(M.parse((await F.readReferencedMidi(refs.entries[0].midiPaths)).bytes).notes.length);
  await assert.rejects(F.readReferencedMidi(refs.entries[1].midiPaths),/Localizar MIDIs/);
  assert.equal((await F.listVplFiles(dir)).length,3);
  console.log('PASS VPL 1201 tracks, repeats, encodings, incomplete lines, save/reopen and deep folder relinking with duplicate names');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
