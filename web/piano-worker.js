// One renderer for live playback and export. Pull blocks for playback; push
// interleaved PCM for export. No microphone, vocals or score images enter here.
PianoCore.SpessaLog.setLogLevel(false,false,false);
let current,cache,request;
async function load(job){
  const {options,notes,custom,origin}=job;
  const bank=options.bank;
  const keys=new Set(notes.map(n=>n.key*128+n.velocity));
  if(cache?.bank===bank&&cache.file===custom?.name&&cache.modified===custom?.lastModified&&
    (bank!=='salamander'||[...keys].every(k=>cache.keys.has(k))))return cache.sf;
  cache=null;
  let bytes;
  if(bank==='custom')bytes=await custom.arrayBuffer();
  else{
    request=new AbortController();
    const pairs=bank==='salamander'?[...keys].map(k=>[k>>7,k%128]):[];
    const response=await fetch(origin+'/piano',{method:'POST',signal:request.signal,
      headers:{'X-JianpuFlow':'1','Content-Type':'application/json'},body:JSON.stringify({bank,pairs})});
    if(!response.ok)throw Error('本机没有可用的音色包，请在“音色与音效”中安装。');
    bytes=await response.arrayBuffer();
  }
  if(job!==current)return;
  const sf=PianoCore.SoundBankLoader.fromArrayBuffer(bytes,{copySampleData:false});
  if(!sf.presets.length)throw Error('音色文件里没有乐器。');
  cache={bank,keys,sf,file:custom?.name,modified:custom?.lastModified};
  return sf;
}

function channelEQ(sr){
  let low=0,below=0;
  const l=1-Math.exp(-2*Math.PI*200/sr),h=1-Math.exp(-2*Math.PI*3600/sr);
  return (x,b,m,t)=>{
    low+=(x-low)*l;below+=(x-below)*h;
    return low*b+(below-low)*m+(x-below)*t;
  };
}
// Eight delay lines with orthogonal feedback, shelving damping and decorrelated
// stereo outputs. Feedback attenuation reaches -60 dB in the requested time.
function room(sr,name,side){
  const scale=({room:.69,studio:.91,hall:1.35,dream:1.74})[name]||1;
  const delays=[25.3,29.7,33.1,37.9,41.3,43.7,47.9,53.1].map(ms=>
    new Float32Array(Math.round(sr*.001*(ms*scale+side*1.17))));
  const pos=new Uint32Array(8),lp=new Float32Array(8);
  const damp=1-Math.exp(-2*Math.PI*(name==='dream'?2900:5500)/sr);
  return (buffer,wet,time)=>{
    const gains=delays.map(d=>Math.pow(.001,d.length/(sr*time)));
    for(let i=0;i<buffer.length;i++){
      let sum=0,out=0;
      for(let j=0;j<8;j++){
        const v=delays[j][pos[j]];
        lp[j]+=(v-lp[j])*damp;
        sum+=lp[j];out+=j%2?v:-v;
      }
      for(let j=0;j<8;j++){
        const d=delays[j];
        d[pos[j]]=buffer[i]*.32+(lp[j]-sum*.25)*gains[j];
        if(++pos[j]===d.length)pos[j]=0;
      }
      buffer[i]+=out*wet*.88;
    }
  };
}
function mixer(sr){
  const eq=[channelEQ(sr),channelEQ(sr)];
  const attack=1-Math.exp(-1/(.004*sr)),release=1-Math.exp(-1/(.12*sr));
  const limit=x=>Math.abs(x)<=.76?x:Math.sign(x)*(.76+.215*Math.tanh((Math.abs(x)-.76)/.215));
  let space,rooms,env=0,volumes;
  return (hands,o,dry)=>{
    const [left,right]=hands[0];
    const gain=({salamander:3.6,kawai:2.8,ydp:3.4,custom:2})[o.bank]||1;
    const levels=[gain*o.right/100,gain*o.left/100];
    volumes??=levels.slice();
    const [b,m,t]=[o.bass,o.mid,o.treble].map(v=>10**(v/20));
    for(let i=0;i<left.length;i++){
      for(let h=0;h<2;h++)volumes[h]+=(levels[h]-volumes[h])*.004;
      const a=left[i]*volumes[0]+hands[1][0][i]*volumes[1];
      const z=right[i]*volumes[0]+hands[1][1][i]*volumes[1];
      const mid=(a+z)*.5,side=(a-z)*o.width*.005;
      left[i]=dry?a:eq[0](mid+side,b,m,t);
      right[i]=dry?z:eq[1](mid-side,b,m,t);
    }
    if(!dry&&o.room!=='none'&&o.wet){
      if(space!==o.room){space=o.room;rooms=[room(sr,space,0),room(sr,space,1)]}
      rooms[0](left,o.wet/100,o.decay);rooms[1](right,o.wet/100,o.decay);
    }else rooms=space=null;
    for(let i=0;i<left.length;i++){
      const peak=Math.max(Math.abs(left[i]),Math.abs(right[i]));
      env+=(peak-env)*(peak>env?attack:release);
      const factor=dry||env<.22?1:Math.pow(.22/env,o.compression*.0075);
      left[i]=limit(left[i]*factor);right[i]=limit(right[i]*factor);
    }
    return [left,right];
  };
}
async function prepare(job){
  const {notes,sr,duration,options,dry,loop}=job;
  const sf=await load(job);
  if(current!==job)return;
  const synth=new PianoCore.SpessaSynthProcessor(sr,{eventsEnabled:false,effectsEnabled:false,
    decodedSampleBudget:96*1024*1024});
  synth.soundBankManager.addSoundBank(sf,'main');
  await synth.ready;
  if(current!==job)return;
  const patch=sf.presets.find(p=>!p.isGMGSDrum&&p.program===0&&p.bankMSB===0)||sf.presets[0];
  for(const h of [0,1]){
    synth.controllerChange(h,0,patch.bankMSB);
    synth.controllerChange(h,32,patch.bankLSB);
    synth.programChange(h,patch.program);
  }
  const events=notes.flatMap(n=>[[Math.round(n.at*sr),n.h,n.key,n.velocity],[Math.round(n.off*sr),n.h,n.key,0]])
    .sort((a,b)=>a[0]-b[0]||a[3]-b[3]);
  const total=Math.ceil((duration+(loop?0:1.3+(dry||!options.wet||options.room==='none'?0:options.decay)))*sr);
  if(job.bits)Piano.header(total,sr,job.bits); // Check the RIFF length before rendering.
  const mix=mixer(sr);
  let index=0,filled=0;
  job.render=()=>{
    if(filled>=total)return;
    const size=Math.min(total-filled,Math.round(sr*(job.bits?1:.18)));
    const pair=()=>[new Float32Array(size),new Float32Array(size)];
    const hands=[pair(),pair()],main=pair();
    let offset=0;
    while(offset<size){
      while(index<events.length&&events[index][0]<=filled+offset){
        const [,ch,key,velocity]=events[index++];
        if(velocity)synth.noteOn(ch,key,velocity);
        else synth.noteOff(ch,key);
      }
      const block=Math.min(128,size-offset,(events[index]?.[0]??total)-filled-offset);
      synth.process(main[0],main[1],offset,block,hands);
      offset+=block;
    }
    const channels=mix(hands,job.options,dry);
    const fade=Math.round(sr*(loop?.005:.075));
    for(let i=Math.max(0,total-filled-fade);i<size;i++){
      const factor=(total-filled-i-1)/fade;
      channels[0][i]*=factor;channels[1][i]*=factor;
    }
    const at=filled;
    filled+=size;
    const buffers=job.bits?[Piano.pcm(...channels,job.bits)]:channels.map(c=>c.buffer);
    postMessage({id:job.id,buffers,at,total,filled,done:filled===total},buffers);
    if(job.bits&&filled<total)setTimeout(()=>{if(current===job)pull(job)},0);
  };
  pull(job);
}
function fail(job,err){
  if(current!==job)return;
  current=null;
  postMessage({id:job.id,error:err.message||'无法读取音色文件'});
}
function pull(job){
  try{job.render?.()}catch(err){fail(job,err)}
}
onmessage=({data})=>{
  if(data.cmd==='start'){
    request?.abort();
    current=data;
    prepare(data).catch(err=>fail(data,err));
  }else if(current&&current.id===data.id){
    if(data.cmd==='stop'){request?.abort();current=null}
    else if(data.cmd==='mix')current.options=data.options;
    else if(data.cmd==='pull')pull(current);
  }
};
