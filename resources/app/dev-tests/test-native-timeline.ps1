$ErrorActionPreference='Stop'
Add-Type -TypeDefinition ((Get-Content -LiteralPath (Join-Path $PSScriptRoot '../midi-timeline.cs') -Raw) + @'

public static class TimelineRegression {
 static string Plan(int count,double step,int note,bool releases=false){using(var stream=new System.IO.MemoryStream()){using(var writer=new System.IO.BinaryWriter(stream)){writer.Write(count);for(int i=0;i<count;i++){writer.Write(i*step);writer.Write(3);writer.Write(new byte[]{(byte)(releases&&i%2==1?128:144),(byte)note,(byte)(i%127+1)});}return System.Convert.ToBase64String(stream.ToArray());}}}
 static void Check(bool condition,string message){if(!condition)throw new System.Exception(message);}
 public static void Run(){
  var messages=new System.Collections.Generic.List<int>();var statuses=new System.Collections.Generic.List<int>();var times=new System.Collections.Generic.List<double>();var timer=System.Diagnostics.Stopwatch.StartNew();
  using(var timeline=new AuroraTimeline(delegate(byte[] data){lock(messages){messages.Add(data[1]);statuses.Add(data[0]);times.Add(timer.Elapsed.TotalSeconds);}})){
   timeline.Start(Plan(81,.01,60),0,1,1);System.Threading.Thread.Sleep(1000);
   lock(messages){Check(messages.Count==81,"Native clock lost notes while its caller was blocked for a full second");Check(times[80]-times[0]>.72&&times[80]-times[0]<.9,"Native event timing drifted");messages.Clear();times.Clear();}
   timeline.Start(Plan(100,.01,61),0,1,2);System.Threading.Thread.Sleep(90);timeline.Stop();int stopped;lock(messages){stopped=messages.Count;}System.Threading.Thread.Sleep(150);lock(messages){Check(messages.Count==stopped,"Notes leaked after pause");messages.Clear();}
   timeline.Start(Plan(100,.01,62),0,1,2);System.Threading.Thread.Sleep(90);timeline.Replace(Plan(100,.01,64),2,.6);System.Threading.Thread.Sleep(400);timeline.Stop();
   lock(messages){Check(messages.Contains(62)&&messages.Contains(64),"Live replacement failed");Check(messages.Count>=53&&messages.Count<=63,"Replacement replayed old notes or lost future events");messages.Clear();}
   timeline.Start(Plan(100,.01,65),0,1,2);System.Threading.Thread.Sleep(40);timeline.Stop();lock(messages){messages.Clear();}timeline.Start(Plan(4,.02,67),0,1,.1);System.Threading.Thread.Sleep(130);
   lock(messages){Check(messages.Count==4&&messages.TrueForAll(n=>n==67),"Seek played stale queued notes");messages.Clear();}
   timeline.Start(Plan(10,.02,69),0,1,.05);System.Threading.Thread.Sleep(150);lock(messages){Check(messages.Count==3,"End boundary leaked notes");messages.Clear();}
   // Replacement must deliver due events before skipping over the old queue.
   timeline.Start(Plan(6,.02,71,true),0,1,1);
   timeline.Immediate(delegate {System.Threading.Thread.Sleep(140);timeline.Replace(Plan(6,.02,71,true),1,1);});
   System.Threading.Thread.Sleep(50);timeline.Stop();
   lock(messages){Check(messages.Count==6&&statuses[statuses.Count-1]==128,"Replacing the queue discarded due MIDI events (including note-offs)");messages.Clear();}
   timeline.Start(Plan(10,.02,72),0,1,.05);System.Threading.Thread.Sleep(100);
   timeline.Configure(1,.5);System.Threading.Thread.Sleep(150);timeline.Stop();
   lock(messages){Check(messages.Count==10,"Disabling a loop or extending the end left the native queue frozen");messages.Clear();}
   timeline.Start(Plan(20,.02,74),0,1,1);System.Threading.Thread.Sleep(50);
   timeline.Configure(2,1);System.Threading.Thread.Sleep(250);timeline.Stop();
   lock(messages){Check(messages.Count==20,"Tempo update discarded or duplicated events");messages.Clear();}
  }
  // A note starts on the native clock while the UI is busy. Changing key must
  // release that actual sounding pitch, including sustain, without UI snapshots.
  var sounding=new System.Collections.Generic.HashSet<int>();var pedal=new bool[16];var released=new System.Collections.Generic.HashSet<int>();var sent=new System.Collections.Generic.List<int>();
  using(var timeline=new AuroraTimeline(delegate(byte[] data){lock(sounding){int ch=data[0]&15,kind=data[0]>>4,key=ch*128+data[1];sent.Add(data[0]*256+data[1]);if(kind==9&&data[2]>0){sounding.Add(key);released.Remove(key);}else if(kind==8||kind==9){if(pedal[ch])released.Add(key);else sounding.Remove(key);}else if(kind==11&&data[1]==64){pedal[ch]=data[2]>=64;if(!pedal[ch]){foreach(int n in released)if(n/128==ch)sounding.Remove(n);released.RemoveWhere(n=>n/128==ch);}}}})){
   string plan;using(var stream=new System.IO.MemoryStream()){using(var writer=new System.IO.BinaryWriter(stream)){writer.Write(6);double[] at={0,.01,.05,.12,.16,.18};byte[][] data={new byte[]{176,64,127},new byte[]{144,60,100},new byte[]{128,60,0},new byte[]{176,64,0},new byte[]{153,36,100},new byte[]{137,36,0}};for(int i=0;i<at.Length;i++){writer.Write(at[i]);writer.Write(3);writer.Write(data[i]);}plan=System.Convert.ToBase64String(stream.ToArray());}}
   timeline.Start(plan,0,1,1);System.Threading.Thread.Sleep(35);timeline.Transpose(2);System.Threading.Thread.Sleep(40);timeline.Transpose(-2);System.Threading.Thread.Sleep(180);
   lock(sounding){Check(sounding.Count==0,"Changing key left a note stuck until pause");Check(sent.Contains(144*256+62)&&sent.Contains(144*256+58),"Sustained voices did not follow the native key");Check(sent.Contains(153*256+36)&&!sent.Contains(153*256+34),"Key changes transposed drums");}
   timeline.ClearVoices();timeline.Start(Plan(2,.1,127,true),0,1,1,2);System.Threading.Thread.Sleep(40);timeline.Transpose(-2);System.Threading.Thread.Sleep(150);
   lock(sounding){Check(sounding.Count==0&&sent.Contains(144*256+125),"Out-of-range note did not recover and release after a key change");}
   timeline.ClearVoices();timeline.SetKey(2);timeline.Message(new byte[]{144,62,100},false);timeline.Message(new byte[]{176,121,0},false);timeline.Transpose(-2);timeline.Message(new byte[]{128,58,0},false);
   lock(sounding){Check(sounding.Count==0,"Held note was lost from key tracking after reset controllers");}
  }
  // Stress the real native timer with 200 mix changes and a blocked caller.
  var liveTimes=new System.Collections.Generic.List<double>();
  var liveNotes=new System.Collections.Generic.List<int>();
  string[] rows=new string[16];for(int i=0;i<16;i++)rows[i]="1,1,-1,-1,100,127,64,0,0,0";
  string original=string.Join(",",rows);
  rows[0]="1,0.45,-1,-1,100,127,64,0,0,0";
  string quiet=string.Join(",",rows);
  using(var timeline=new AuroraTimeline(delegate(byte[] data){
   lock(liveNotes){if(data[0]==144||data[0]==128){liveNotes.Add(data[2]);liveTimes.Add(timer.Elapsed.TotalSeconds);}}
  })){
   timeline.Start(Plan(200,.01,60,true),0,1,3,0,original);
   for(int i=0;i<200;i++){timeline.SetMix(i%2==0?quiet:original);System.Threading.Thread.Sleep(2);}
   System.Threading.Thread.Sleep(1800);
   timeline.Stop();
   lock(liveNotes){
    Check(liveNotes.Count==200,"Mixer dropped or duplicated a MIDI event");
    double maxGap=0;
    for(int i=0;i<200;i++){
     Check(liveNotes[i]==i%127+1,"Event order changed");
     if(i>0)maxGap=System.Math.Max(maxGap,liveTimes[i]-liveTimes[i-1]);
    }
    Check(maxGap<.15,"Audio gap during mixer stress test");
    System.Console.WriteLine("PASS 200 timed events with 200 live volume changes, largest interval (ms) "+(maxGap*1000).ToString("F1"));
   }
  }
  var controls=new System.Collections.Generic.List<string>();
  using(var timeline=new AuroraTimeline(delegate(byte[] data){lock(controls)controls.Add(System.BitConverter.ToString(data));})){
   rows[0]="0,0.5,24,32,100,127,64,0,0,0";
   timeline.Start(Plan(8,.08,60,true),0,1,1,0,string.Join(",",rows));
   System.Threading.Thread.Sleep(110);timeline.SetMix(original);System.Threading.Thread.Sleep(570);timeline.Stop();
   lock(controls){
    Check(!controls.Contains("90-3C-01")&&controls.Contains("90-3C-03"),"Mute or unmute damaged queued attacks");
    Check(controls.Contains("80-3C-02")&&controls.Contains("80-3C-08"),"Release lost during mute");
    Check(controls.Contains("B0-07-64")&&controls.Contains("C0-00")&&controls.Contains("B0-0A-40"),"Channel restore lost volume, program or pan");
   }
  }
  System.Console.WriteLine("PASS native clock timing, cancellation, due-event preservation, atomic key changes with sustain and unchanged percussion");
 }
}
'@)
[TimelineRegression]::Run()
