'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFile}=require('node:child_process');

function extractCSharpFromPs1(ps1Text){
 const match=String(ps1Text||'').match(/@'\r?\n([\s\S]*?)\r?\n'@/);
 if(!match)throw Error('Código C# não encontrado no script.');
 return match[1];
}

function findCsc(){
 const winDir=process.env.WINDIR||'C:\\Windows';
 const candidates=[
  path.join(winDir,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
  path.join(winDir,'Microsoft.NET','Framework','v4.0.30319','csc.exe')
 ];
 for(const candidate of candidates)if(fs.existsSync(candidate))return candidate;
 return null;
}

function execFileAsync(file,args,options){
 return new Promise((resolve,reject)=>{
  execFile(file,args,options,(error,stdout,stderr)=>{
   if(error){error.stdout=stdout;error.stderr=stderr;reject(error);}
   else resolve({stdout,stderr});
  });
 });
}

async function resolveBridgeCommand({name,ps1Path,extraCsPaths=[],entryCall,cacheDir}){
 const fallback={command:'powershell.exe',args:['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',ps1Path],fallback:true};
 if(process.platform!=='win32'||!cacheDir)return fallback;
 let tmpCs=null,tmpExe=null;
 try{
  const ps1Text=await fs.promises.readFile(ps1Path,'utf8');
  const parts=[extractCSharpFromPs1(ps1Text)];
  for(const extra of extraCsPaths)parts.push(await fs.promises.readFile(extra,'utf8'));
  parts.push('public static class AuroraBridgeEntry { public static void Main() { '+entryCall+' } }');
  const source=parts.join('\n');
  const hash=crypto.createHash('sha256').update(source).digest('hex').slice(0,12);
  const targetName=name+'-'+hash+'.exe';
  const targetExe=path.join(cacheDir,targetName);
  if(fs.existsSync(targetExe))return {command:targetExe,args:[],fallback:false,cached:true};
  const csc=findCsc();
  if(!csc)return fallback;
  await fs.promises.mkdir(cacheDir,{recursive:true});
  const suffix=process.pid+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
  tmpCs=path.join(cacheDir,name+'-'+suffix+'.cs');
  tmpExe=path.join(cacheDir,name+'-'+suffix+'.exe');
  await fs.promises.writeFile(tmpCs,source,'utf8');
  await execFileAsync(csc,['/nologo','/optimize+','/target:exe','/out:'+tmpExe,tmpCs],{windowsHide:true,timeout:15000});
  try{
   await fs.promises.rename(tmpExe,targetExe);
  }catch(renameErr){
   if(!fs.existsSync(targetExe))throw renameErr;
  }
  try{
   const prefix=name+'-';
   for(const entry of await fs.promises.readdir(cacheDir)){
    if(entry.startsWith(prefix)&&entry.endsWith('.exe')&&entry!==targetName){
     await fs.promises.unlink(path.join(cacheDir,entry)).catch(()=>{});
    }
   }
  }catch{}
  return {command:targetExe,args:[],fallback:false,cached:false};
 }catch{
  return fallback;
 }finally{
  if(tmpCs)fs.promises.unlink(tmpCs).catch(()=>{});
  if(tmpExe&&fs.existsSync(tmpExe))fs.promises.unlink(tmpExe).catch(()=>{});
 }
}

module.exports={findCsc,resolveBridgeCommand,extractCSharpFromPs1};
