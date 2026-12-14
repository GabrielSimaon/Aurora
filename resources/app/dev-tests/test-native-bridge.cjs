'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawn}=require('node:child_process');
const {resolveBridgeCommand}=require('../native-bridge.cjs');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const command=await resolveBridgeCommand({name:'aurora-midi-bridge-test',ps1Path:path.join(root,'midi-bridge.ps1'),extraCsPaths:[path.join(root,'midi-timeline.cs')],entryCall:'AuroraMidi.Run();',cacheDir:path.resolve(root,'../../.work/native-bridge-regression')});
 assert(!command.fallback,'The native bridge must compile successfully');
 const child=spawn(command.command,command.args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
 let output='',stderr='';
 child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>stderr+=data);
 const empty=Buffer.alloc(4).toString('base64');
 const mix=Array.from({length:16},()=>[1,.8,-1,-1,100,127,64,0,0,0]).flat().join(',');
 child.stdin.end('TIMELINE start 0 1 10 0 '+empty+' '+mix+'\nTIMELINE mix '+mix+'\nTIMELINE configure 1.25 20\nTIMELINE replace 1 10 '+empty+'\nTIMELINE transpose 2\nTIMELINE key -2\nTIMELINE status\nTIMELINE stop\nQUIT\n');
 const timer=setTimeout(()=>child.kill(),15000);
 const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);}).finally(()=>clearTimeout(timer));
 assert.equal(code,0,stderr);assert.match(output,/READY/,'Windows MIDI output did not open');assert(!output.includes('TIMELINE_ERROR'),output);assert.match(output,/TIMELINE_STATE [01] 0 0 /,'Native health status was not returned');
 console.log('PASS compiled Windows MIDI bridge: opens the output and accepts start/configure/replace/stop without protocol errors');
})().catch(error=>{console.error(error);process.exitCode=1;});
