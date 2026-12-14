'use strict';
const assert=require('node:assert/strict'),NativeHealth=require('../native-health.cjs');
let now=0,id=0,pings=0,recoveries=0;const pending=new Map();
const health=new NativeHealth({ping:()=>pings++,recover:()=>recoveries++,now:()=>now,schedule:callback=>{pending.set(++id,callback);return id;},cancel:key=>pending.delete(key)});
function step(reply=false){now+=1000;if(reply)health.reply();const callbacks=[...pending.values()];pending.clear();for(const callback of callbacks)callback();}
health.start();now+=12000;step();
assert.equal(recoveries,0,'one delayed timer must not tear down a working output');
health.reply();health.stop();pings=0;
health.start();for(let i=0;i<20;i++)step(true);assert.equal(recoveries,0,'healthy output must not restart');assert.equal(pings,20);
for(let i=0;i<4;i++)step();assert.equal(recoveries,1,'unresponsive output must reconnect');assert.equal(pending.size,0);
health.start();step();health.stop();for(let i=0;i<5;i++)step();assert.equal(recoveries,1,'pause must cancel recovery');
health.start();step(true);assert.equal(recoveries,1);health.stop();
console.log('PASS MIDI health: healthy output stays running, lost replies trigger one recovery, pause cancels and playback can resume');
