// Offline, single-singer DSP. Time values are seconds, pitch is fractional MIDI.
const VocalDSP=(()=>{
  const hop=.01, hz=m=>440*2**((m-69)/12);
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  function median(values){
    if(!values.length)return null;
    values.sort((a,b)=>a-b);
    const i=values.length>>1;
    return values.length%2?values[i]:(values[i-1]+values[i])/2;
  }

  // YIN difference function on a low-pass, decimated copy. Retain the original
  // samples for synthesis. A zero frame denotes silence or uncertain voicing.
  function detect(input,sr){
    const step=Math.max(1,Math.round(sr/10000)),rate=sr/step;
    const size=Math.floor(input.length/step);
    const signal=new Float32Array(size);
    for(let i=0;i<size;i++){
      let v=0;
      for(let k=0;k<step;k++)v+=input[i*step+k];
      signal[i]=v/step;
    }
    const lo=Math.floor(rate/1050),hi=Math.ceil(rate/67),window=hi+20;
    const diff=new Float64Array(hi+2);
    const f0=new Float32Array(Math.ceil(input.length/sr/hop));
    for(let frame=0;frame<f0.length;frame++){
      const start=Math.round(frame*hop*rate)-hi;
      if(start<0||start+window+hi+1>=size)continue;
      let energy=0;
      for(let j=start;j<start+window;j++)energy+=signal[j]**2;
      if(energy/window<.000004)continue;
      let sum=0,lag=0;
      for(let d=1;d<=hi+1;d++){
        let value=0;
        for(let j=start;j<start+window;j++)value+=(signal[j]-signal[j+d])**2;
        sum+=value;
        diff[d]=sum>0?value*d/sum:1;
        if(d>lo && diff[d-1]<.245 && diff[d-1]<diff[d-2] && diff[d-1]<=diff[d]){
          lag=d-1;
          break;
        }
      }
      if(!lag)continue;
      const left=diff[lag-1],right=diff[lag+1],mid=diff[lag];
      const period=lag+.5*(left-right)/(left+right-2*mid||1);
      f0[frame]=69+12*Math.log2(rate/period/440);
    }
    const clean=f0.slice();
    for(let i=1;i<f0.length-1;i++){
      if(f0[i] && Math.abs(f0[i]-f0[i-1])>4 && Math.abs(f0[i]-f0[i+1])>4)clean[i]=0;
      if(!f0[i] && f0[i-1]&&Math.abs(f0[i-1]-f0[i+1])<.6)clean[i]=(f0[i-1]+f0[i+1])/2;
    }
    return clean;
  }

  // Find a monotonic path between the expected melody and observed pitch,
  // constrained by endpoints. Limit local stretch to 0.5–2 and charge for drift.
  function warp(f0,first,last,notes,shift) {
    const N=last-first;
    const duration=notes.at(-1).end-notes[0].start;
    if(N<4)return Array.from({length:N+1},(_,i)=>i);
    const expected=new Float32Array(N+1);
    for(const n of notes){
      const begin=Math.round(N*(n.start-notes[0].start)/duration);
      const end=Math.round(N*(n.end-notes[0].start)/duration);
      expected.fill(n.key+shift,begin,end);
    }
    expected[N]=expected[N-1];
    const band=Math.min(260,Math.ceil(N*.12)+5), W=2*band+1;
    const moves=new Uint8Array((N+1)*W);
    let a=new Float64Array(W).fill(Infinity), b=a.slice(), c=a.slice();
    b[band]=0;
    const cost=(i,j)=>{
      const p=f0[first+j],q=expected[i];
      if(!p||!q)return p===q?0:1.05;
      return Math.min(2.5,Math.abs(p-q)*.75);
    };
    for(let i=1;i<=N;i++){
      c.fill(Infinity);
      for(let j=Math.max(1,i-band);j<=Math.min(i+band,N);j++){
        const k=j-i+band;
        let best=b[k],move=0;
        if(i>=2 && k<W-1 && a[k+1]<best){
          const fast=a[k+1]+.26+cost(i-1,j)*.5;
          if(fast<best){best=fast;move=1}
        }
        if(j>=2 && k && b[k-1]<best){
          const slow=b[k-1]+.26+cost(i,j-1)*.5;
          if(slow<best){best=slow;move=2}
        }
        c[k]=best+cost(i,j)+Math.abs(i-j)*.001;
        moves[i*W+k]=move;
      }
      [a,b,c]=[b,c,a];
    }
    const map=new Float32Array(N+1);
    let i=N,j=N;
    while(i>0){
      map[i]=j;
      const m=moves[i*W+j-i+band];
      if(m===1)map[i-1]=j-.5;
      i-=m===1?2:1;
      j-=m===2?2:1;
    }
    return map;
  }
  function align(f0,notes,opts){
    const first=f0.findIndex(p=>p>0);
    let last=f0.length-1;
    while(last>=0&&!f0[last]) last--;
    if(first<0||last-first<5)throw Error('没有检测到稳定音高，请使用音量清晰的单人干声');
    if(!notes.length)throw Error('选区内没有可演唱的右手音符');
    const t0=notes[0].start, duration=notes.at(-1).end-t0;
    const begin=opts.begin??Math.max(0,(first-1)*hop);
    const end=opts.end??Math.min(f0.length*hop,(last+2)*hop);
    if(!(end>begin+.04&&end<=f0.length*hop+.001&&begin>=0))throw Error('请检查录音起止时间');
    const a=Math.round(begin/hop),b=Math.min(f0.length-1,Math.round(end/hop));
    const centers=Array.from(f0.subarray(a,b)).filter(Boolean);
    if(centers.length<4)throw Error('选区内缺少稳定的歌声');
    const suggestion=12*clamp(Math.round((median(centers)-median(notes.map(n=>n.key)))/12),-2,2);
    const shift=opts.shift??suggestion;
    const map=opts.elastic?warp(f0,a,b,notes,shift):null;
    const transform=t=>{
      const x=(t-t0)/duration;
      return map?(a+map[Math.round(clamp(x,0,1)*(b-a))])*hop:begin+x*(end-begin);
    };
    const ranges=notes.map(n=>({...n,start:transform(n.start),end:transform(n.end),key:n.key+shift}));
    return {ranges,shift,begin,end};
  }
  function measure(f0,n){
    const len=n.end-n.start;
    const trim=Math.min(.055,len*.15);
    const frames=f0.subarray(Math.ceil((n.start+trim)/hop),Math.ceil((n.end-trim)/hop));
    let voiced=Array.from(frames).filter(Boolean);
    // Drop isolated falsetto/subharmonic estimates from the pitch centre.
    // Do not fold octaves onto the target: a real register change must survive.
    if(n.match && voiced.length>=6){
      const center=median([...voiced]);
      voiced=voiced.filter(v=>Math.abs(v-center)<2.5);
    }
    const actual=median(voiced);
    const cents=actual===null?null:Math.round((actual-n.key)*100);
    const spread=median(voiced.map(p=>Math.abs(p-actual)));
    const anchored=n.match==='exact'||n.match==='different';
    const stable=anchored?voiced.length>=6&&voiced.length>=Math.min(22,frames.length*.32):
      voiced.length>=4&&voiced.length>=frames.length*.45;
    const safe=stable&&Math.abs(cents)<=(anchored&&spread<.56?490:195)&&spread<.7&&n.match!=='instrumental';
    return {cents,safe};
  }

  function checkChannels(channels){
    if(channels.length<1||channels.length>2||channels.some(c=>c.length!==channels[0].length))
      throw Error('需要单声道或等长的左右声道');
  }
  // One vocal, recorded through one or two channels. Only analysis needs a
  // single waveform. Avoid losing the voice when the channels cancel.
  function reference(channels){
    checkChannels(channels);
    const [left,right]=channels;
    if(!right)return left;
    const mid=new Float32Array(left.length);
    let l=0,r=0,m=0;
    for(let i=0;i<mid.length;i++){
      const a=left[i],b=right[i];
      mid[i]=(a+b)*.5;
      l+=a*a;r+=b*b;m+=mid[i]*mid[i];
    }
    if(m<.05*(l+r)||Math.min(l,r)<.01*Math.max(l,r))return l>=r?left:right;
    return mid;
  }

  // Pitch synchronous overlap-add. The reference chooses the cycle grid.
  // All channels use identical source positions, windows and crossfades.
  function render(channels,input,sr,f0,notes,strength){
    const out=channels.map(c=>c.slice()),correction=new Float32Array(f0.length);
    if(!strength)return out;
    for(const n of notes){
      if(!n.safe||n.bypass||Math.abs(n.cents)<5)continue;
      const from=Math.ceil(n.start/hop),to=Math.ceil(n.end/hop);
      const amount=clamp(-n.cents*.01*strength,-3.5,3.5);
      for(let j=from;j<to;j++){
        const distance=Math.abs(f0[j]-n.key-n.cents/100);
        // Keep the slide and don't retune unrelated pitches at a syllable edge.
        if(f0[j]&&distance<2.5)correction[j]=amount*clamp((2.5-distance)/1.35,0,1);
      }
    }
    let start=0;
    while(start<f0.length){
      if(!correction[start]){start++;continue}
      let stop=start+1;
      while(stop<correction.length && correction[stop] && Math.abs(f0[stop]-f0[stop-1])<1.4)stop++;
      const left=Math.round(start*sr*hop),right=Math.min(input.length,Math.round(stop*sr*hop));
      const len=right-left;
      if(len<.035*sr){start=stop;continue}
      const sums=channels.map(()=>new Float32Array(len)),weights=new Float32Array(len);
      const frame=t=>clamp(Math.round(t/sr/hop),start,stop-1);
      const period=t=>sr/hz(f0[frame(t)]);
      let peak=left;
      for(let j=left;j<Math.min(right,left+period(left));j++)if(input[j]>input[peak])peak=j;
      let source=peak;
      for(let dest=peak;dest<right;){
        while(source+period(source)/2<dest)source+=period(source);
        const radius=Math.round(period(source));
        const s=Math.round(source),d=Math.round(dest);
        for(let k=Math.max(-radius,left-d,left-s);k<Math.min(radius,right-d,right-s);k++){
          const w=.5+.5*Math.cos(Math.PI*k/radius);
          for(let c=0;c<channels.length;c++)sums[c][d+k-left]+=channels[c][s+k]*w;
          weights[d+k-left]+=w;
        }
        const idx=frame(dest);
        const semi=(correction[Math.max(start,idx-1)]+2*correction[idx]+correction[Math.min(stop-1,idx+1)])/4;
        dest+=period(dest)*2**(-semi/12);
      }
      for(let k=0;k<len;k++)if(weights[k]>.02){
        const mix=Math.min(1,k/(.009*sr),(len-1-k)/(.009*sr));
        for(let c=0;c<channels.length;c++)
          out[c][left+k]+=mix*(sums[c][k]/weights[k]-channels[c][left+k]);
      }
      start=stop;
    }
    return out;
  }
  function tuneChannels(channels,sr,f0,ranges,strength,input=reference(channels)){
    const notes=ranges.map(n=>({...n,...measure(f0,n)}));
    const output=render(channels,input,sr,f0,notes,strength);
    let after=strength?detect(reference(output),sr):f0;
    let restored=false;
    for(const n of notes){
      const check=measure(after,n).cents;
      n.restored=false;
      if(!n.safe||n.bypass||!strength||Math.abs(n.cents)<5)continue;
      if(check!=null&&Math.abs(check)<=Math.abs(n.cents)+10)continue;
      // A pitch detector can change octave or latch on to a slide after
      // resynthesis. Fail closed and crossfade back into the unedited take.
      const a=Math.max(0,Math.round(n.start*sr)),b=Math.min(input.length,Math.round(n.end*sr));
      for(let k=a;k<b;k++){
        const mix=Math.min(1,(k-a)/(.006*sr),(b-1-k)/(.006*sr));
        for(let c=0;c<channels.length;c++)output[c][k]+=mix*(channels[c][k]-output[c][k]);
      }
      n.restored=restored=true;
    }
    if(restored)after=detect(reference(output),sr);
    for(const n of notes)n.after=measure(after,n).cents;
    return {channels:output,notes,after};
  }
  function tune(input,sr,f0,ranges,strength){
    const {channels,notes,after}=tuneChannels([input],sr,f0,ranges,strength);
    return {samples:channels[0],notes,after};
  }

  function wav(samples,sr){
    return wavChannels([samples],sr);
  }
  function wavChannels(channels,sr){
    checkChannels(channels);
    const count=channels.length,frameBytes=2*count,frames=channels[0].length;
    const buffer=new ArrayBuffer(44+frameBytes*frames),view=new DataView(buffer);
    const put=(i,s)=>{for(const c of s)view.setUint8(i++,c.charCodeAt(0))};
    put(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);put(8,'WAVEfmt ');
    for(const [at,v] of [[16,16],[24,sr],[28,sr*frameBytes],[40,frameBytes*frames]])view.setUint32(at,v,true);
    for(const [at,v] of [[20,1],[22,count],[32,frameBytes],[34,16]])view.setUint16(at,v,true);
    put(36,'data');
    for(let i=0;i<frames;i++)for(let c=0;c<count;c++)
      view.setInt16(44+i*frameBytes+c*2,Math.round(clamp(channels[c][i],-1,1)*32767),true);
    return buffer;
  }
  function demo(notes,sr=32000){
    const samples=new Float32Array(Math.ceil((notes.at(-1).end-notes[0].start+.8)*sr));
    notes.forEach((n,i)=>{
      let phase=0;
      const at=Math.round((.35+n.start-notes[0].start)*sr),len=Math.round((n.end-n.start)*sr);
      for(let j=0;j<len;j++){
        const t=j/sr;
        const key=n.key+[.66,-.55,.38,.03,-.77,.49,-.42][i%7]+.105*Math.sin(2*Math.PI*5.4*t);
        phase+=2*Math.PI*hz(key)/sr;
        const envelope=clamp(Math.min(t,(len-j)/sr)/.022,0,1);
        samples[at+j]=.32*envelope*(Math.sin(phase)+.52*Math.sin(phase*2)+.29*Math.sin(phase*3)+.15*Math.sin(phase*5));
      }
    });
    return samples;
  }
  return {detect,align,measure,reference,tune,tuneChannels,wav,wavChannels,demo,median,hop};
})();
if(typeof module!=='undefined')module.exports=VocalDSP;
