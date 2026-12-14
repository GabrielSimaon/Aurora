'use strict';
class NativeHealth {
 constructor({ping,recover,alive=()=>true,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}){Object.assign(this,{ping,recover,alive,now,schedule,cancel});this.timer=null;this.active=false;}
 start(){this.stop();this.active=true;this.reply();this.arm();}
 reply(){this.lastReply=this.now();this.missed=0;}
 arm(){this.timer=this.schedule(()=>{this.timer=null;if(!this.active||!this.alive()){this.stop();return;}// A blocked main process can run this timer before reading a healthy reply.
  // Count actual unanswered probes, never elapsed time alone.
  if(this.missed>=3&&this.now()-this.lastReply>3500){this.stop();this.recover();return;}this.missed++;this.ping();if(this.active)this.arm();},1000);this.timer?.unref?.();}
 stop(){this.active=false;if(this.timer!=null)this.cancel(this.timer);this.timer=null;}
}
module.exports=NativeHealth;
