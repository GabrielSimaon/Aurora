// The device clock and queued notes live outside Chromium's UI thread.
// This class also accepts an injected sink for timing/cancellation regression tests.
public sealed class AuroraTimeline : System.IDisposable {
 [System.Runtime.InteropServices.DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint milliseconds);
 [System.Runtime.InteropServices.DllImport("winmm.dll")] static extern uint timeEndPeriod(uint milliseconds);
 sealed class Item { public double At; public byte[] Data; public bool Long; }
 sealed class Voice { public int Ch,Note,Velocity; public bool Held=true; }
 readonly System.Collections.Generic.List<Voice> voices=new System.Collections.Generic.List<Voice>();
 readonly bool[] sustain=new bool[16];int transpose;
 readonly object gate=new object();
 readonly System.Diagnostics.Stopwatch clock=System.Diagnostics.Stopwatch.StartNew();
 readonly System.Threading.AutoResetEvent wake=new System.Threading.AutoResetEvent(false);
 readonly System.Action<byte[],bool> output;
 readonly System.Threading.Thread thread;
 Item[] items=new Item[0]; int index; double origin,offset,speed=1,end;
 bool running,disposed,preciseTimer;
 public AuroraTimeline(System.Action<byte[]> sink):this(delegate(byte[] data,bool isLong){sink(data);}){}
 public AuroraTimeline(System.Action<byte[],bool> sink){output=sink;if(System.Environment.OSVersion.Platform==System.PlatformID.Win32NT){try{preciseTimer=timeBeginPeriod(1)==0;}catch{}}thread=new System.Threading.Thread(Run);thread.IsBackground=true;thread.Name="Aurora MIDI clock";try{thread.Priority=System.Threading.ThreadPriority.AboveNormal;}catch{}thread.Start();}
 static Item[] Decode(string data){
  byte[] bytes=System.Convert.FromBase64String(data);
  using(var reader=new System.IO.BinaryReader(new System.IO.MemoryStream(bytes))){
   int count=reader.ReadInt32();if(count<0||count>2000000)throw new System.IO.InvalidDataException();
   var result=new Item[count];double previous=-1;
   for(int i=0;i<count;i++){double at=reader.ReadDouble();int encodedLength=reader.ReadInt32();if(encodedLength==int.MinValue)throw new System.IO.InvalidDataException();int length=System.Math.Abs(encodedLength);if(double.IsNaN(at)||double.IsInfinity(at)||at<previous||length<1||length>1048576||length>reader.BaseStream.Length-reader.BaseStream.Position)throw new System.IO.InvalidDataException();result[i]=new Item{At=at,Data=reader.ReadBytes(length),Long=encodedLength<0};previous=at;}
   if(reader.BaseStream.Position!=reader.BaseStream.Length)throw new System.IO.InvalidDataException();return result;
  }
 }
 double Position(){return offset+(clock.Elapsed.TotalSeconds-origin)*speed;}
 void Track(byte[] data){
  if(data.Length<2)return;int ch=data[0]&15,kind=data[0]>>4,note=data[1],value=data.Length>2?data[2]:0;
  if(kind==9&&value>0)voices.Add(new Voice{Ch=ch,Note=note,Velocity=value});
  else if(kind==8||kind==9){for(int i=0;i<voices.Count;i++)if(voices[i].Ch==ch&&voices[i].Note==note&&voices[i].Held){voices[i].Held=false;if(!sustain[ch])voices.RemoveAt(i);break;}}
  else if(kind==11){if(note==64){sustain[ch]=value>=64;if(!sustain[ch])voices.RemoveAll(v=>v.Ch==ch&&!v.Held);}else if(note==120){voices.RemoveAll(v=>v.Ch==ch);}else if(note==121){sustain[ch]=false;voices.RemoveAll(v=>v.Ch==ch&&!v.Held);}else if(note==123){if(sustain[ch]){foreach(var v in voices)if(v.Ch==ch)v.Held=false;}else voices.RemoveAll(v=>v.Ch==ch);}}
 }
 // The event queue is immutable during live mix changes. Only the native clock
 // maintains the source controllers after playback starts, including during UI stalls.
 sealed class Channel {
  public bool Enabled;
  public double Level;
  public int Patch,Pan,Volume,Expression,SourcePan,Program,Msb,Lsb,ActiveMsb,ActiveLsb;
  public byte OutputVolume(){return Enabled?(byte)System.Math.Min(127,System.Math.Floor(Volume*Level+0.5)):(byte)0;}
  public byte Boost(int value){
   double factor=System.Math.Max(1,Level*System.Math.Max(1,Volume)/127.0);
   return (byte)System.Math.Min(127,System.Math.Floor(value*factor+0.5));
  }
  public void Reset(){Volume=100;Expression=127;SourcePan=64;Program=Msb=Lsb=ActiveMsb=ActiveLsb=0;}
 }
 Channel[] mix;
 static Channel[] ParseMix(string text){
  if(text==null)return null;
  var fields=text.Split(',');
  // Start also carries the bank of the sounding program. Slider updates keep the old size.
  if(fields.Length!=160&&fields.Length!=192)throw new System.IO.InvalidDataException();
  var result=new Channel[16];
  for(int ch=0;ch<16;ch++){
   int stride=fields.Length/16,i=ch*stride;
   double level=double.Parse(fields[i+1],System.Globalization.CultureInfo.InvariantCulture);
   if(double.IsNaN(level)||level<0||level>4)throw new System.IO.InvalidDataException();
   var c=new Channel{Enabled=fields[i]=="1",Level=level,Patch=int.Parse(fields[i+2]),Pan=int.Parse(fields[i+3]),
    Volume=byte.Parse(fields[i+4]),Expression=byte.Parse(fields[i+5]),SourcePan=byte.Parse(fields[i+6]),
    Program=byte.Parse(fields[i+7]),Msb=byte.Parse(fields[i+8]),Lsb=byte.Parse(fields[i+9])};
   c.ActiveMsb=stride==12?byte.Parse(fields[i+10]):c.Msb;
   c.ActiveLsb=stride==12?byte.Parse(fields[i+11]):c.Lsb;
   if(c.Patch< -1||c.Patch>127||c.Pan< -1||c.Pan>127)throw new System.IO.InvalidDataException();
   result[ch]=c;
  }
  return result;
 }
 void Control(int ch,int number,int value){output(new byte[]{(byte)(176|ch),(byte)number,(byte)value},false);}
 void ChangePatch(int ch,Channel c){
  // Retimbre only voices that are really sounding on the selected channel.
  bool sounding=ch!=9&&voices.Exists(v=>v.Ch==ch);
  if(sounding){
   Control(ch,64,0);
   foreach(var v in voices)if(v.Ch==ch&&v.Note+transpose>=0&&v.Note+transpose<=127)
    output(new byte[]{(byte)(128|ch),(byte)(v.Note+transpose),0},false);
  }
  Control(ch,0,c.Patch<0?c.ActiveMsb:0);Control(ch,32,c.Patch<0?c.ActiveLsb:0);
  output(new byte[]{(byte)(192|ch),(byte)(c.Patch<0?c.Program:c.Patch)},false);
  if(c.Patch<0){
   if(c.Msb!=c.ActiveMsb)Control(ch,0,c.Msb);
   if(c.Lsb!=c.ActiveLsb)Control(ch,32,c.Lsb);
  }
  if(!sounding)return;
  if(sustain[ch])Control(ch,64,127);
  foreach(var v in voices)if(v.Ch==ch&&v.Note+transpose>=0&&v.Note+transpose<=127){
   output(new byte[]{(byte)(144|ch),(byte)(v.Note+transpose),(byte)v.Velocity},false);
   if(!v.Held)output(new byte[]{(byte)(128|ch),(byte)(v.Note+transpose),0},false);
  }
 }
 public void SetMix(string text){
  var next=ParseMix(text);
  lock(gate){
   if(mix==null||next==null)return;
   if(running)DeliverDue();
   for(int ch=0;ch<16;ch++){
    Channel c=mix[ch],n=next[ch];
    byte volume=c.OutputVolume(),expression=c.Boost(c.Expression);
    c.Enabled=n.Enabled;c.Level=n.Level;
    if(c.Patch!=n.Patch){c.Patch=n.Patch;ChangePatch(ch,c);}
    if(volume!=c.OutputVolume())Control(ch,7,c.OutputVolume());
    if(expression!=c.Boost(c.Expression))Control(ch,11,c.Boost(c.Expression));
    if(c.Pan!=n.Pan){c.Pan=n.Pan;Control(ch,10,c.Pan<0?c.SourcePan:c.Pan);}
   }
  }
 }
 byte[] ApplyMix(byte[] data){
  int kind=data[0]>>4;
  Channel c=mix[data[0]&15];
  if((kind==9&&data[2]>0||kind==10)&&!c.Enabled)return null;
  if(kind==9&&data[2]>0){
   byte velocity=c.Boost(data[2]);
   if(velocity!=data[2])return new byte[]{data[0],data[1],velocity};
  }else if(kind==12){
   c.Program=data[1];c.ActiveMsb=c.Msb;c.ActiveLsb=c.Lsb;
   if(c.Patch>=0)return new byte[]{data[0],(byte)c.Patch};
  }else if(kind==11){
   int value=data[2];
   switch(data[1]){
    case 0:c.Msb=value;if(c.Patch>=0)value=0;break;
    case 32:c.Lsb=value;if(c.Patch>=0)value=0;break;
    case 7:c.Volume=value;value=c.OutputVolume();break;
    case 11:c.Expression=value;value=c.Boost(value);break;
    case 10:c.SourcePan=value;if(c.Pan>=0)value=c.Pan;break;
    case 121:c.Expression=127;break;
   }
   if(value!=data[2])return new byte[]{data[0],data[1],(byte)value};
  }
  return data;
 }
 static bool IsReset(byte[] d){
  if(d.Length<5||d[0]!=240)return false;
  return d[1]==126&&d[3]==9&&d[4]>=1&&d[4]<=3
   ||d.Length>=8&&d[1]==67&&(d[2]&240)==16&&d[3]==76&&d[4]==0&&d[5]==0&&d[6]==126&&d[7]==0
   ||d.Length>=9&&d[1]==65&&d[3]==66&&d[4]==18&&d[5]==64&&d[6]==0&&d[7]==127&&d[8]==0;
 }
 void ResetSource(){
  ClearVoices();
  if(mix==null)return;
  // The incoming file owns the patch unless the user picked an override.
  for(int ch=0;ch<16;ch++){
   Channel c=mix[ch];c.Reset();
   if(c.Patch>=0)ChangePatch(ch,c);
   if(c.OutputVolume()!=100)Control(ch,7,c.OutputVolume());
   if(c.Pan>=0)Control(ch,10,c.Pan);
  }
 }
 void Scheduled(byte[] data,bool isLong){
  if(isLong){output(data,true);if(IsReset(data))ResetSource();return;}
  if(mix!=null){data=ApplyMix(data);if(data==null)return;}
  Track(data);int ch=data[0]&15,kind=data[0]>>4;
  if(transpose!=0&&ch!=9&&(kind==8||kind==9||kind==10)){int note=data[1]+transpose;if(note<0||note>127)return;var shifted=(byte[])data.Clone();shifted[1]=(byte)note;output(shifted,false);}else output(data,false);
 }
 double DeliverDue(){double pos=Position();while(index<items.Length&&items[index].At<=pos&&items[index].At<=end){var item=items[index++];Scheduled(item.Data,item.Long);pos=Position();}return pos;}
 public void ClearVoices(){lock(gate){voices.Clear();System.Array.Clear(sustain,0,sustain.Length);}}
 public void SetKey(int next){if(next< -12||next>12)throw new System.IO.InvalidDataException();lock(gate){foreach(var v in voices)if(v.Ch!=9)v.Note+=transpose-next;transpose=next;}}
 // Immediate messages already contain output pitches. Keep their bookkeeping
 // in source pitches so the scheduler owns every note during a key change.
 public void Message(byte[] data,bool isLong){lock(gate){output(data,isLong);if(!isLong){var raw=(byte[])data.Clone();int kind=raw[0]>>4;if((raw[0]&15)!=9&&(kind==8||kind==9||kind==10)){int note=raw[1]-transpose;if(note<0||note>127)return;raw[1]=(byte)note;}Track(raw);}}}
 public void Transpose(int next){
  if(next< -12||next>12)throw new System.IO.InvalidDataException();
  lock(gate){if(next==transpose)return;if(running)DeliverDue();
   for(int ch=0;ch<16;ch++){if(ch==9||!voices.Exists(v=>v.Ch==ch))continue;
    output(new byte[]{(byte)(176|ch),64,0},false);
    foreach(var v in voices)if(v.Ch==ch&&v.Note+transpose>=0&&v.Note+transpose<=127)output(new byte[]{(byte)(128|ch),(byte)(v.Note+transpose),0},false);
    if(sustain[ch])output(new byte[]{(byte)(176|ch),64,127},false);
    foreach(var v in voices)if(v.Ch==ch&&v.Note+next>=0&&v.Note+next<=127){output(new byte[]{(byte)(144|ch),(byte)(v.Note+next),(byte)v.Velocity},false);if(!v.Held)output(new byte[]{(byte)(128|ch),(byte)(v.Note+next),0},false);}
   }transpose=next;
  }
 }
 public void Start(string data,double position,double rate,double boundary){
  Start(data,position,rate,boundary,0);
 }
 public void Start(string data,double position,double rate,double boundary,int key){
  Start(data,position,rate,boundary,key,null);
 }
 public void Start(string data,double position,double rate,double boundary,int key,string mixText){
  var settings=ParseMix(mixText);
  var next=Decode(data);if(position<0||rate<.25||rate>2||double.IsNaN(position)||double.IsNaN(rate)||double.IsNaN(boundary))throw new System.IO.InvalidDataException();
  if(key< -12||key>12)throw new System.IO.InvalidDataException();
  lock(gate){mix=settings;items=next;index=0;offset=position;speed=rate;end=boundary;transpose=key;origin=clock.Elapsed.TotalSeconds;running=true;}wake.Set();
 }
 public void Replace(string data,double rate,double boundary){
  var next=Decode(data);if(rate<.25||rate>2||double.IsNaN(rate)||double.IsNaN(boundary))throw new System.IO.InvalidDataException();
  lock(gate){double pos=running?DeliverDue():Position();items=next;index=0;while(index<items.Length&&items[index].At<=pos)index++;offset=pos;origin=clock.Elapsed.TotalSeconds;speed=rate;end=boundary;running=index<items.Length&&pos<end;}wake.Set();
 }
 // Tempo and loop/end changes reuse the existing event queue.
 public void Configure(double rate,double boundary){
  if(rate<.25||rate>2||double.IsNaN(rate)||double.IsNaN(boundary))throw new System.IO.InvalidDataException();
  lock(gate){end=System.Math.Min(end,boundary);double pos=running?DeliverDue():Position();offset=pos;origin=clock.Elapsed.TotalSeconds;speed=rate;end=boundary;running=index<items.Length&&pos<end;}wake.Set();
 }
 public void Stop(){lock(gate){running=false;mix=null;items=new Item[0];index=0;}wake.Set();}
 // Serialize immediate controls with note delivery, including long MIDI buffers.
 public void Immediate(System.Action action){lock(gate){action();}}
 public string State(){lock(gate){return "TIMELINE_STATE "+(running?1:0)+" "+index+" "+items.Length+" "+Position().ToString("R",System.Globalization.CultureInfo.InvariantCulture)+" "+end.ToString("R",System.Globalization.CultureInfo.InvariantCulture);}}
 void Run(){while(true){int wait=System.Threading.Timeout.Infinite;lock(gate){if(disposed)return;if(running){double pos=DeliverDue();if(index==items.Length||pos>=end)running=false;else wait=System.Math.Max(1,System.Math.Min(1000,(int)System.Math.Ceiling((System.Math.Min(items[index].At,end)-pos)/speed*1000)));}}wake.WaitOne(wait);}}
 public void Dispose(){Stop();lock(gate){disposed=true;}wake.Set();thread.Join();wake.Dispose();if(preciseTimer){timeEndPeriod(1);preciseTimer=false;}}
}
