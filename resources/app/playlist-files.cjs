const fs=require('node:fs/promises'),path=require('node:path'),P=require('./playlist-core.js');
const isMidi=p=>typeof p==='string'&&/\.(mid|midi|kar|rmi)$/i.test(p),base=p=>path.basename(p.replace(/\\/g,'/'));
async function readMidi(p){if(!isMidi(p))throw Error('Selecione um arquivo MIDI, KAR ou RMI.');const s=await fs.stat(p);if(!s.isFile()||s.size>50*1024*1024)throw Error('Arquivo inválido ou maior que 50 MB.');return {name:base(p),sourcePath:p,bytes:new Uint8Array(await fs.readFile(p))};}
// Walk only user-selected trees. Do not follow links back into other directories.
async function* walk(root){
 const pending=[root];
 while(pending.length){
  const dir=pending.pop();
  let entries;
  try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{continue;}
  for(const entry of entries){
   if(entry.isSymbolicLink())continue;
   const file=path.join(dir,entry.name);
   if(entry.isDirectory())pending.push(file);
   else if(entry.isFile())yield file;
  }
 }
}
async function findFiles(dir,max=Infinity){
 const files=[];
 for await(const file of walk(dir))if(isMidi(file)){
  files.push(file);
  if(files.length>=max)break;
 }
 return files;
}
async function listVplFiles(directory){
 const files=[];
 for await(const file of walk(directory)){
  if(!/\.vpl$/i.test(file))continue;
  const relative=path.relative(directory,file);
  files.push({name:relative.slice(0,-4),file:relative,path:file});
 }
 return files.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{numeric:true}));
}
const parts=p=>p.split(/[\\/]+/).filter(Boolean);
function bestMatch(original,candidates){
 if(!candidates?.length)return null;
 const source=parts(original).map(P.fold);
 let best=0,match=null;
 for(const candidate of candidates){
  const names=parts(candidate).map(P.fold);
  let depth=0;
  while(depth<Math.min(source.length,names.length)&&source.at(-1-depth)===names.at(-1-depth))depth++;
  const score=depth*2+Number(base(candidate).toLowerCase()===base(original).toLowerCase());
  if(score>best){best=score;match=candidate;}
  else if(score===best)match=null;
 }
 return match;
}
async function readVplReferences(file,relocation){
 const stat=await fs.stat(file);
 if(!stat.isFile()||stat.size>16*1024*1024)throw Error('VPL inválido ou maior que 16 MB.');
 const doc=P.parseVpl(new Uint8Array(await fs.readFile(file)),{tolerant:true});
 const directory=path.dirname(file),companion=path.basename(file,path.extname(file))+'_MIDIs';
 const matches=new Map(doc.entries.map(e=>[P.fold(base(e.sourcePath)),[]]));
 if(relocation){
  for await(const p of walk(relocation))if(isMidi(p))matches.get(P.fold(base(p)))?.push(p);
 }
 const entries=doc.entries.map(entry=>{
  const name=base(entry.sourcePath);
  const original=entry.sourcePath.replace(/[\\/]/g,path.sep);
  const direct=path.resolve(directory,original);
  const match=bestMatch(original,matches.get(P.fold(name)));
  const paths=new Set();
  if(match)paths.add(match);
  paths.add(direct);
  // Same folder structure on a different drive, or a folder moved with its list.
  const root=path.parse(original).root;
  if(/^[a-z]:[\\/]/i.test(root)){
   paths.add(path.join(path.parse(directory).root,original.slice(root.length)));
   const folders=parts(original.slice(root.length)).slice(0,-1);
   for(let depth=Math.min(8,folders.length);depth>0;depth--){
    const tail=folders.slice(-depth);
    if(!tail.includes('..'))paths.add(path.join(directory,...tail,name));
   }
  }
  paths.add(path.join(directory,name));
  paths.add(path.join(directory,companion,name));
  const midiPaths=[...paths];
  return {...entry,name,sourcePath:midiPaths[0],vplSourcePath:entry.sourcePath,midiPaths};
 });
 return {...doc,filePath:file,entries};
}
async function readReferencedMidi(paths){
 if(!Array.isArray(paths)||paths.length>16)throw Error('Caminho MIDI inválido.');
 let failure;
 for(const file of paths){
  if(!isMidi(file))continue;
  try{return await readMidi(file);}
  catch(error){if(!['ENOENT','ENOTDIR'].includes(error.code))failure??=error;}
 }
 if(failure)throw failure;
 throw Error('Arquivo MIDI não encontrado. Use Localizar MIDIs para indicar a pasta.');
}
async function loadVpl(file,relocation){
 const doc=await readVplReferences(file,relocation);
 let missing=0;
 for(const entry of doc.entries){
  try{Object.assign(entry,await readReferencedMidi(entry.midiPaths));}
  catch{entry.missing=true;entry.bytes=null;missing++;}
 }
 return {...doc,missing};
}
async function saveVpl(file,name,entries){if(!Array.isArray(entries))throw Error('Lista de músicas inválida.');const exported=[];let copied=0;const dir=path.join(path.dirname(file),path.basename(file,path.extname(file))+'_MIDIs');for(let i=0;i<entries.length;i++){const e=entries[i];let sourcePath=e.sourcePath;let exists=false;if(isMidi(sourcePath))try{exists=(await fs.stat(sourcePath)).isFile();}catch{}if(!exists&&Array.isArray(e.midiPaths)){
 for(const candidate of e.midiPaths.slice(0,16)){
  if(!isMidi(candidate))continue;
  try{if((await fs.stat(candidate)).isFile()){sourcePath=candidate;exists=true;break;}}catch{}
 }
}
if(!exists&&e.bytes){await fs.mkdir(dir,{recursive:true});const filename=String(i+1).padStart(3,'0')+'_'+base(e.name||'Musica.mid').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');const bytes=Buffer.from(e.bytes);let p=path.join(dir,filename),j=1;while(true){try{await fs.writeFile(p,bytes,{flag:'wx'});break;}catch(err){if(err.code!=='EEXIST')throw err;const current=await fs.readFile(p);if(current.equals(bytes))break;p=path.join(dir,path.basename(filename,path.extname(filename))+'_'+j+++path.extname(filename));}}sourcePath=p;copied++;}if(!sourcePath)throw Error('Não foi possível salvar o caminho de '+e.name);exported.push({...e,sourcePath});}const bytes=P.writeVpl(name,exported);await fs.writeFile(file,bytes);return {filePath:file,copied,paths:exported.map(e=>e.sourcePath)};}
function vplFilename(name){
 const base=String(name||'').trim().replace(/\.vpl$/i,'')
  .replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100).replace(/[. ]+$/,'');
 const safeName=/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(base)?'_'+base:base;
 return (safeName||'Playlist')+'.vpl';
}
module.exports={readMidi,loadVpl,saveVpl,findFiles,isMidi,vplFilename,listVplFiles,readVplReferences,readReferencedMidi};
