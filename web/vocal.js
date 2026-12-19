const vocal=(()=>{
  const dsp=VocalDSP, srLabel=v=>v>0?'+'+v:String(v);
  const pitchName=k=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][k%12]+(Math.floor(k/12)-1);
  const cents=v=>v==null?'—':srLabel(v)+' ¢';
  const inStudio=()=>!$('tuner').hidden;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const tickText=n=>'第 '+(n.i+1)+' 小节 · '+(n.word||'—')+' · '+pitchName(n.key)+' · '+(n.k+1);
  let notes=[],signature='',worker,source,channels,sr,analysis,revision=0,dirty=false;
  let elapsed=0,windowStart=0,zoom=9,index=0,wet=false,ready=false;
  let playback,animation,viewLen=9,live=-1,playBuffer;
  let transcript,recognizing=false,alignmentHint='';
  let beforeDemo;
  const localStudio=location.protocol==='http:'&&location.hostname==='127.0.0.1';
  $('vAuto').disabled=!localStudio;
  $('vAuto').checked=localStudio;
  if(!localStudio)$('vAutoLabel').textContent='自动识别新歌词请从 Start.cmd 启动';
  const length=()=>source?source.length/sr:0;
  const status=(text,error=false)=>{
    $('vState').classList.toggle('error',error);
    $('vState').classList.toggle('busy',!error&&text.startsWith('正在'));
    $('vState').textContent=text;
  };
  function enable(){
    $('vDownload').disabled=$('vWet').disabled=!ready||dirty;
    $('vSeek').disabled=$('vPlay').disabled=!source;
    $('vAlign').disabled=!source;
    $('vMatch').disabled=!source||recognizing;
    $('vListen').disabled=$('vApply').disabled=!ready||dirty;
  }
  function pause(){
    if(playback){playback.onended=null;playback.stop();playback.disconnect();playback=null}
    cancelAnimationFrame(animation);$('vPlay').ariaPressed='false';$('vPlay').ariaLabel='播放录音';
  }
  function clearAnalysis(){
    transcript=null;recognizing=false;alignmentHint='';
    if(!source)channels=null;
    $('vExportLabel').textContent=channels?.length===2?'导出双声道 WAV':'导出修音 WAV';
    worker?.terminate();worker=null;pause();analysis=null;playBuffer=null;ready=false;wet=false;dirty=false;
    $('vWelcome').hidden=!!source;$('vEdit').hidden=true;$('vList').replaceChildren();
    $('vStats').textContent=source?'正在处理…':'等待录音';
    elapsed=windowStart=index=0;live=-1;
    $('vTotal').textContent=fmtTime(length());$('vSeek').max=length()||1;
    switchMix(false);enable();redraw();
  }
  function reset(){
    revision++;source=null;signature='';clearAnalysis();document.body.classList.remove('tuning');
    $('tuner').hidden=true;$('scoreTab').classList.add('on');$('vocalTab').classList.remove('on');
  }
  function show(active){
    stop();pause();$('tuner').hidden=!active;
    document.body.classList.toggle('tuning',active);
    document.querySelector('main').hidden=document.querySelector('footer').hidden=active;
    $('scoreTab').classList.toggle('on',!active);$('vocalTab').classList.toggle('on',active);
    window.scrollTo(0,0);
    if(!active){drawPaper();editor();return}
    const rate=ticksPerSec();
    notes=data.events.filter(e=>e.vocal).map(e=>({
      i:e.i,k:e.k,key:e.key,start:e.t/rate,end:e.end/rate,word:score.bars[e.i].hands[0][e.k].lyric
    }));
    const sig=JSON.stringify(notes);
    if(signature===sig){redraw();return}
    signature=sig;beforeDemo=null;
    const list=notes.map((n,i)=>[i,tickText(n)]);
    const first=Math.max(0,notes.findIndex(n=>n.word));
    const last=notes.findLastIndex(n=>n.word);
    const saved=score.recording;
    const matches=saved?.signature===sig&&Array.isArray(saved.ranges);
    options($('vFirst'),list,matches?saved.first:first);
    options($('vLast'),list,matches?saved.last:last<0?notes.length-1:last);
    $('vShift').value=matches?saved.shift:'auto';
    $('vWarp').checked=matches?saved.elastic:true;
    $('vBegin').value=matches?saved.begin:'';
    $('vEnd').value=matches?saved.end:'';
    $('vStrength').value=matches?saved.strength:70;
    $('vPct').textContent=$('vStrength').value+'%';
    source=null;clearAnalysis();
    $('vTrack').textContent=score.title+'　·　'+notes.length+' 个演唱参考音';
    status('只唱了一段？请先选好首尾音。保存工程会包含导入的录音。');
    if(saved){
      try{
        const bytes=Uint8Array.from(atob(saved.audio),c=>c.charCodeAt(0));
        decode(bytes.buffer,saved.name,matches?saved.ranges:null,!matches);
      }catch{status('工程音频无法读取，请重新导入干声',true)}
    }
  }
  $('scoreTab').onclick=()=>{if(score)show(false)};
  $('vocalTab').onclick=()=>show(true);
  options($('vShift'),[['auto','自动（歌词对齐可跨调）'],...Array.from({length:49},(_,i)=>[i-24,i===24?'原谱音高':srLabel(i-24)+' 个半音'])],'auto');

  function toBase64(bytes){
    let text='';
    for(let j=0;j<bytes.length;j+=16384)text+=String.fromCharCode(...bytes.subarray(j,j+16384));
    return btoa(text);
  }
  function persist(){
    if(!score.recording)return;
    const r=score.recording;
    Object.assign(r,{signature,first:+$('vFirst').value,last:+$('vLast').value,
      shift:$('vShift').value,elastic:$('vWarp').checked,begin:$('vBegin').value,end:$('vEnd').value,
      strength:+$('vStrength').value,ranges:ready&&!dirty?analysis.notes:null});
  }
  function run(ranges=null,words=null){
    if(!source)return;
    const selected=notes.slice(+$('vFirst').value,+$('vLast').value+1);
    if(!selected.length){status('请检查首尾音顺序及右手演唱音设置',true);return}
    const limits=id=>$(id).value===''?null:+$(id).value;
    const opts={words,shift:$('vShift').value==='auto'?null:+$('vShift').value,elastic:$('vWarp').checked,
      begin:limits('vBegin'),end:limits('vEnd')};
    if(ranges && (!Array.isArray(ranges)||ranges.length!==selected.length||
        ranges.some((n,i)=>!(n.start>=0&&n.end>n.start&&n.end<=length()+.011&&
        Number.isFinite(n.key)&&Math.abs(n.key-selected[i].key)<=24&&n.i===selected[i].i&&n.k===selected[i].k)))){
      ranges=null;
    }
    pause();ready=false;dirty=false;enable();
    status('正在对齐音高与节奏…');
    const task={notes:selected,ranges,options:opts,strength:+$('vStrength').value/100};
    if(!worker){
      const url=URL.createObjectURL(new Blob([$('dsp').textContent,'\n',$('matching').textContent,'\n',$('task').textContent],{type:'text/javascript'}));
      worker=new Worker(url);URL.revokeObjectURL(url);
      task.channels=channels;task.sr=sr;
    }
    const currentRevision=++revision;
    task.id=currentRevision;
    worker.onerror=()=>{status('音频分析失败，请重新导入干声',true);worker.terminate();worker=null;enable()};
    worker.onmessage=({data:r})=>{
      if(currentRevision!==revision||r.id!==currentRevision)return;
      if(r.error){$('vStats').textContent='请检查录音';status(r.error,true);enable();return}
      analysis=r;ready=true;dirty=false;playBuffer=null;
      const changed=r.notes.filter(n=>n.safe&&!n.bypass&&Number.isFinite(n.after));
      const skipped=r.notes.filter(n=>(!n.safe||n.restored)&&!n.bypass).length;
      const marked=r.notes.filter(n=>n.match&&n.word);
      $('vInfo').textContent=marked.length?
        '普通话歌词对齐 · '+marked.filter(n=>n.match==='exact').length+' / '+marked.length+
        ' 字相符。星号表示识别字不同或缺失，保留谱上原词。伴奏过门不修音。':
        alignmentHint+'按音高与节奏对齐。点击歌词定位，“待核对”的音保留原声。';
      const diff=arr=>arr.length?Math.round(dsp.median(arr.map(Math.abs)))+' ¢':'—';
      $('vStats').textContent='音高偏差中位数　'+diff(changed.map(n=>n.cents))+' → '+diff(changed.map(n=>n.after).filter(Number.isFinite));
      const shift=r.notes[0].key-selected[0].key;
      const ratio=(r.notes.at(-1).end-r.notes[0].start)/(selected.at(-1).end-selected[0].start);
      const warning=ratio<.65||ratio>1.5||skipped>r.notes.length*.35;
      const result=(shift?'移调 '+srLabel(shift)+' 半音，':'')+'已对齐 '+r.notes.length+' 个音。';
      status(result+(skipped?skipped+' 个音已保留原声，请核对。':'')+
        (warning?'请检查录音与演唱范围是否一致。':''),warning);
      if(!ranges||elapsed===0&&index===0){index=0;elapsed=Math.max(0,r.notes[0].start-.35);windowStart=elapsed}
      enable();switchMix(true);persist();drawList();selectNote(index,false);
    };
    worker.postMessage(task);
  }

  async function decode(buffer,name,ranges=null,stale=false,imported=false){
    const token=++revision;
    pause();status('正在读取录音…');
    try{
      // Preserve the duration. Use the source sample rate for standard PCM WAV.
      const head=new DataView(buffer);
      const original=buffer.byteLength>=44&&head.getUint32(0)===0x52494646?head.getUint32(24,true):44100;
      const rate=[16000,22050,24000,32000,44100,48000,88200,96000].includes(original)?original:44100;
      const decoded=await new OfflineAudioContext(2,1,rate).decodeAudioData(buffer.slice(0));
      if(token!==revision)return;
      if(decoded.duration>600||decoded.duration<.15)throw Error('请使用 0.15 秒至 10 分钟的录音');
      sr=decoded.sampleRate;
      if(decoded.numberOfChannels<=2){
        channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
      }else{
        // Preserve the previous mono fallback for surround recordings.
        const mono=new Float32Array(decoded.length);
        for(let c=0;c<decoded.numberOfChannels;c++){
          const plane=decoded.getChannelData(c);
          for(let i=0;i<plane.length;i++)mono[i]+=plane[i]/decoded.numberOfChannels;
        }
        channels=[mono];
      }
      source=dsp.reference(channels);
      clearAnalysis();
      if(!stale)score.recording={name,audio:toBase64(new Uint8Array(buffer))};
      const layout=channels.length===2?'双声道立体声':decoded.numberOfChannels>2?'多声道已合为单声道':'单声道';
      $('vTrack').textContent=name+'　·　'+length().toFixed(2)+' 秒　·　'+(sr/1000)+' kHz　·　'+layout;
      if(stale){
        $('vStats').textContent='等待重新对齐';
        status('请确认演唱范围，再重新对齐录音。',true);
        return;
      }
      const selected=notes.slice(+$('vFirst').value,+$('vLast').value+1);
      const mandarin=selected.some(n=>/\p{Script=Han}/u.test(n.word));
      if(imported&&mandarin&&$('vAuto').checked){
        matchLyrics(true);
      }else{
        if(imported&&mandarin&&!localStudio)alignmentHint='离线页面未识别新歌词，请从 Start.cmd 启动。';
        run(ranges);
      }
    }catch(e){if(token===revision)status('无法导入，建议使用单人干声 WAV。'+e.message,true)}
  }
  async function load(file){
    if(!inStudio())show(true);
    if(!file)return;
    if(file.size>72*1024*1024)return status('文件超过 72 MB，请选择较短的录音',true);
    const token=++revision;
    const buf=await file.arrayBuffer();
    if(token===revision){
      if(beforeDemo){
        for(const [id,value] of Object.entries(beforeDemo))$(id).value=value;
        beforeDemo=null;
      }
      decode(buf,file.name,null,false,true);
    }
  }
  $('vImport').onclick=()=>$('vFile').click();
  $('vFile').onchange=e=>{load(e.target.files[0]);e.target.value=''};
  $('vDemo').onclick=$('vTry').onclick=()=>{
    if(!notes.length)return status('请先在乐谱中选择右手演唱音',true);
    if(score.recording&&!confirm('示例将替换当前工程中的录音。原始文件不会被修改，是否继续？'))return;
    const start=Math.max(0,notes.findIndex(n=>n.word));
    const segment=notes.slice(start,start+18).filter(n=>n.end-notes[start].start<45);
    if(!segment.length)return status('演唱范围过长，无法生成示例',true);
    beforeDemo??=Object.fromEntries(['vFirst','vLast','vShift','vBegin','vEnd'].map(id=>[id,$(id).value]));
    $('vFirst').value=start;$('vLast').value=start+segment.length-1;
    $('vShift').value='auto';$('vBegin').value=$('vEnd').value='';$('vWarp').checked=true;
    decode(dsp.wav(dsp.demo(segment),32000),'合成示例 · 带音高偏差的旋律');
  };
  function requireAlign(){
    beforeDemo=null;
    if(!source)return;
    revision++;pause();dirty=true;switchMix(false);enable();
    status('演唱设置已修改，请重新对齐后试听。');
  }
  $('vFrom').onclick=()=>{
    const i=notes.findIndex(n=>n.i>pos[0]||(n.i===pos[0]&&n.k>=pos[2]));
    if(i<0)return status('选中点之后没有可用的演唱音',true);
    $('vFirst').value=i;if(i>+$('vLast').value)$('vLast').value=notes.length-1;
    requireAlign();
  };
  for(const id of ['vFirst','vLast','vBegin','vEnd','vShift','vWarp'])$(id).onchange=requireAlign;
  $('vAlign').onclick=()=>{alignmentHint='';run()};
  async function matchLyrics(automatic){
    if(!localStudio)return status('识别新歌词请从 Start.cmd 启动，离线工程可以直接试听已保存的对齐结果。',true);
    if(transcript)return run(null,transcript);
    pause();
    const id=++revision;
    const pcm=source;
    recognizing=true;enable();
    if(automatic)$('vStats').textContent='正在本机识别普通话歌词…';
    status('正在识别歌词，完成后自动对齐…');
    try{
      const response=await fetch('/lyrics',{method:'POST',body:source,
        headers:{'X-JianpuFlow':'1','X-Sample-Rate':String(sr)}});
      if(!response.ok)throw Error(await response.text());
      const words=await response.json();
      if(pcm===source)transcript=words;
      if(id===revision)run(null,words);
    }catch(err){
      if(id!==revision)return;
      if(automatic){
        alignmentHint='普通话识别不可用（'+err.message+'），已改为';
        run();
      }else status(err.message,true);
    }finally{
      if(pcm===source){recognizing=false;enable()}
    }
  }
  $('vMatch').onclick=()=>matchLyrics(false);
  $('vStrength').oninput=()=>$('vPct').textContent=$('vStrength').value+'%';
  $('vStrength').onchange=()=>{if(analysis&&!dirty)run(analysis.notes)};
  $('vDownload').onclick=()=>saveFile('-修音.wav',dsp.wavChannels(analysis.channels,sr),'audio/wav');

  function drawList(){
    $('vList').replaceChildren(...analysis.notes.map((n,i)=>{
      const el=document.createElement('button');
      const uncertain=n.match==='missing'||n.match==='different';
      el.textContent=(n.word||'—')+(uncertain?'*':'');el.title=tickText(n);
      const value=document.createElement('small');
      value.textContent=n.bypass?'原声':n.restored?'已还原':n.safe?cents(n.cents):'待核对';
      el.append(value);el.classList.toggle('uncertain',!n.safe||n.restored);
      el.onclick=()=>selectNote(i,true);
      return el;
    }));
  }
  function selectNote(i,seek){
    const n=analysis.notes[i];if(!n)return;
    index=i;
    $('vList').querySelector('.on')?.classList.remove('on');
    const el=$('vList').children[i];el.classList.add('on');
    $('vList').scrollTo({left:el.offsetLeft-$('vList').children[0].offsetLeft-($('vList').clientWidth-el.offsetWidth)/2,
      behavior:seek&&!reducedMotion()?'smooth':'instant'});
    $('vEdit').hidden=false;$('vSelected').textContent=tickText(n);
    $('vDiff').textContent=cents(n.cents)+' → '+cents(n.after);
    $('vIn').value=n.start.toFixed(3);$('vOut').value=n.end.toFixed(3);$('vBypass').checked=!!n.bypass;
    if(seek){pause();elapsed=n.start;windowStart=Math.max(0,elapsed-zoom*.33)}
    redraw();
  }
  $('vApply').onclick=()=>{
    const start=+$('vIn').value,end=+$('vOut').value;
    const ranges=structuredClone(analysis.notes);
    const prev=ranges[index-1],next=ranges[index+1],n=ranges[index];
    if(start<0||end-start<.04||end>length()||(prev&&start<prev.start+.04)||(next&&end>next.end-.04))
      return status('音符边界超出录音或与相邻音符冲突',true);
    if(prev&&(prev.end>start||Math.abs(prev.end-n.start)<.001))prev.end=start;
    if(next&&(next.start<end||Math.abs(next.start-n.end)<.001))next.start=end;
    Object.assign(n,{start,end,bypass:$('vBypass').checked});run(ranges);
  };

  function switchMix(isWet){
    const active=!!playback,until=playback?.until;
    wet=isWet;$('vDry').classList.toggle('on',!wet);$('vWet').classList.toggle('on',wet);
    $('vDry').ariaPressed=String(!wet);$('vWet').ariaPressed=String(wet);
    if(active)listen(elapsed,until);
  }
  function listen(from,to=length()){
    pause();if(!source)return;
    resumeAudio();
    elapsed=from>=to-.001?0:from;
    const start=elapsed,at=ctx.currentTime,pcm=wet&&analysis?analysis.channels:channels;
    if(playBuffer?.pcm!==pcm){
      const buff=ctx.createBuffer(pcm.length,pcm[0].length,sr);
      pcm.forEach((plane,i)=>buff.copyToChannel(plane,i));
      playBuffer={pcm,buff};
    }
    const node=ctx.createBufferSource();playback=node;node.buffer=playBuffer.buff;node.until=to;
    node.connect(ctx.destination);
    node.onended=()=>{
      if(playback!==node)return;
      playback=null;cancelAnimationFrame(animation);elapsed=to>=length()?0:from;
      $('vPlay').ariaPressed='false';$('vPlay').ariaLabel='播放录音';redraw();
    };
    node.start(0,start,to-start);$('vPlay').ariaPressed='true';$('vPlay').ariaLabel='暂停录音';
    const update=()=>{
      elapsed=Math.min(to,start+ctx.currentTime-at);redraw();
      animation=requestAnimationFrame(update);
    };
    update();
  }
  $('vPlay').onclick=()=>playback?pause():listen(elapsed);
  $('vDry').onclick=()=>switchMix(false);$('vWet').onclick=()=>switchMix(true);
  $('vSeek').oninput=e=>{pause();elapsed=+e.target.value;redraw()};
  $('vListen').onclick=()=>{
    const n=analysis.notes[index];listen(Math.max(0,n.start-.04),Math.min(length(),n.end+.04));
  };
  $('vMore').onclick=()=>{zoom=Math.max(1.5,zoom/1.5);redraw()};
  $('vLess').onclick=()=>{zoom=Math.min(45,zoom*1.5);redraw()};
  $('vCanvas').onclick=e=>{
    if(!source)return;
    const t=clamp(windowStart+(e.offsetX-48)/($('vCanvas').clientWidth-58)*viewLen,0,length());
    const i=analysis?.notes.findIndex(n=>n.start<=t&&n.end>t);
    if(i>=0)selectNote(i,false);
    pause();elapsed=t;redraw();
  };
  function redraw(){
    if(!inStudio())return;
    $('vSeek').value=elapsed;$('vClock').textContent=fmtTime(elapsed);
    const canvas=$('vCanvas'),w=canvas.clientWidth,h=canvas.clientHeight;
    const ratio=Math.min(2,devicePixelRatio);
    if(w<60)return;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const g=canvas.getContext('2d');
    g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);
    viewLen=Math.min(zoom*Math.min(1,Math.max(.36,(w-58)/820)),length()||zoom);
    if(playback&&!reducedMotion()&&elapsed>windowStart+viewLen*.76)windowStart=elapsed-viewLen*.76;
    if(elapsed<windowStart||elapsed>=windowStart+viewLen)windowStart=elapsed-viewLen*.12;
    windowStart=clamp(windowStart,0,Math.max(0,length()-viewLen));
    const end=windowStart+viewLen;
    const x=t=>48+(t-windowStart)*(w-58)/viewLen;
    const visible=analysis?.notes.filter(n=>n.start<end&&n.end>windowStart)||[];
    const lower=Math.min(...visible.map(n=>n.key)),upper=Math.max(...visible.map(n=>n.key));
    const low=visible.length?lower-3:55,high=visible.length?Math.max(upper+3,low+12):69;
    const dy=(h-104)/(high-low),y=p=>h-75-(p-low)*dy;
    const line=(a,b,c,d,color)=>{
      g.strokeStyle=color;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke();
    };
    g.font='11px Segoe UI';g.fillStyle='#71807b';
    for(let k=low;k<=high;k++){
      line(48,y(k),w-10,y(k),'#e5eae8');
      if(source&&(k%12===0||k%2===0&&dy>9))g.fillText(pitchName(k),11,y(k)+4);
    }
    const step=viewLen>25?5:viewLen>10?2:viewLen>4?1:.5;
    for(let t=Math.ceil(windowStart/step)*step;t<end;t+=step){
      line(x(t),22,x(t),h-22,'#e0e9e5');
      if(source)g.fillText(t+'s',x(t)+3,h-7);
    }
    if(!source)return;
    g.save();g.beginPath();g.rect(48,0,w-58,h);g.clip();
    g.fillStyle='#88a9a0';
    for(let px=0;px<w-58;px++){
      const t=windowStart+px*viewLen/(w-58);
      const a=Math.floor(t*sr),b=Math.min(source.length,Math.ceil((t+viewLen/(w-58))*sr));
      let peak=0;
      for(let j=a;j<b;j+=Math.max(1,Math.floor((b-a)/60)))peak=Math.max(peak,Math.abs(source[j]));
      g.fillRect(48+px,h-43-peak*19,1,1+peak*38);
    }
    if(analysis){
      g.textAlign='center';g.font='bold 15px Microsoft YaHei';
      let labelEnd=46;
      for(const n of visible){
        const active=n===analysis.notes[index];
        g.fillStyle=active?'#86c9ad':'#c3e5d6';
        g.fillRect(x(n.start),y(n.key)-dy*.44,Math.max(2,x(n.end)-x(n.start)-1),dy*.88);
        const label=n.word||'–',center=x((n.start+n.end)/2),half=g.measureText(label).width/2;
        if(center-half>labelEnd&&center+half<w-6){
          g.fillStyle=n.safe?'#235c4f':'#9f571a';g.fillText(label,center,17);
          labelEnd=center+half+2;
        }
      }
      g.lineWidth=2;
      for(const [curve,color] of [[analysis.pitches,'#de7438'],[analysis.after,'#2268c8']]){
        g.beginPath();g.strokeStyle=color;let prev=0;
        for(let i=Math.floor(windowStart/dsp.hop);i<Math.min(curve.length,end/dsp.hop+1);i++){
          const p=curve[i];
          if(p>low-1&&p<high+1) {
            if(Math.abs(prev-p)<2)g.lineTo(x(i*dsp.hop),y(p));else g.moveTo(x(i*dsp.hop),y(p));
            prev=p;
          }else prev=0;
        }
        g.stroke();
      }
      const current=analysis.notes.findIndex(n=>n.start<=elapsed&&n.end>elapsed);
      if(current!==live){
        $('vList').children[live]?.classList.remove('live');
        const el=$('vList').children[current];
        el?.classList.add('live');live=current;
        if(el&&playback){
          const list=$('vList'),x=el.offsetLeft-list.children[0].offsetLeft;
          if(x<list.scrollLeft||x+el.offsetWidth>list.scrollLeft+list.clientWidth)
            list.scrollTo({left:x-list.clientWidth*.25,behavior:reducedMotion()?'instant':'smooth'});
        }
      }
    }
    g.lineWidth=1.5;line(x(elapsed),25,x(elapsed),h-19,'#174b41');g.restore();
  }
  window.addEventListener('resize',redraw);
  return {reset,load,pause};
})();

function vocalPreview(){
  $('vocalTab').click();
  if(!score.recording)$('vDemo').click();
}
