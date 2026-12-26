const piano=(()=>{
  const names={salamander:'Salamander · Yamaha C5',kawai:'Kawai · 立式钢琴',ydp:'Yamaha · Disklavier Pro',basic:'基础合成音'};
  const sizes={salamander:'296 MB',kawai:'28 MB',ydp:'35 MB'};
  const ranges={
    feel:['演奏表现力',0,100],right:['右手音量',0,120],left:['左手音量',0,120],
    wet:['混响强度',0,65],decay:['混响时间',.3,5,.1,' 秒'],width:['立体声宽度',0,130],
    bass:['低频',-9,9,1,' dB'],mid:['中频',-9,9,1,' dB'],treble:['高频',-9,9,1,' dB'],
    compression:['动态压缩',0,100]
  };
  const rooms={none:'无混响',room:'小琴房',studio:'录音棚',hall:'音乐厅',dream:'梦幻空间'};
  const times={room:.8,studio:1.2,hall:2.5,dream:3.8};
  const pedals={off:'关闭',auto:'自动换踏板',soft:'柔和延音'};
  const installed=new Set(['basic']);
  let cfg=Piano.preset('natural'),custom,personal,worker,run,counter=0,installing;
  const post=(path,value)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-JianpuFlow':'1'},body:JSON.stringify(value)});
  const enabled=()=>installed.has(cfg.bank)&&cfg.bank!=='basic';
  function valid(raw){
    const c=Piano.preset('natural');
    if(!raw)return c;
    for(const key of Object.keys(ranges)){
      const [,min,max]=ranges[key];
      if(Number.isFinite(raw[key]))c[key]=Math.max(min,Math.min(max,raw[key]));
    }
    for(const [key,choices] of [['room',rooms],['pedal',pedals],['bank',names]])
      if(Object.hasOwn(choices,raw[key]))c[key]=raw[key];
    if(raw.bank==='custom'&&raw.filename){
      c.bank='custom';c.filename=String(raw.filename);
    }
    c.name=String(raw.name||'自定义');
    return c;
  }
  function available(){
    return enabled()&&(cfg.bank!=='custom'||cfg.filename===custom?.name);
  }
  function open(project){
    cfg=valid(project.piano||personal);
    if(!project.piano&&!personal&&!installed.has('salamander')){
      cfg.bank=['kawai','ydp','salamander'].find(k=>installed.has(k))||'salamander';
    }
    badge();
  }
  function badge(){
    $('soundPanel').title='音色与音效 · '+(available()?names[cfg.bank]||cfg.filename:'基础合成音');
  }
  if(onDevice)fetch('/pianos').then(r=>r.json()).then(result=>{
    result.banks.forEach(k=>installed.add(k));
    if(result.preset)personal=valid(JSON.parse(result.preset));
    if(score&&!score.piano)open(score);
    badge();
    if($('bankChoice'))showValues();
  }).catch(()=>{});
  function cancel(){
    if(run){
      worker?.postMessage({id:run.id,cmd:'stop'});
      clearTimeout(run.timer);
      if(run.loading){clearTimeout(noticeTimer);$('notice').hidden=true}
      run=null;
    }
    if($('audition'))$('audition').textContent='试听乐谱';
  }
  function error(reason){
    if(!run)return;
    const fail=run.fail;
    cancel();
    fail(reason);
  }
  function launch(params,sr,bits,dry,fail,receive){
    const notes=Piano.plan(data.events,cfg,params.mode,params.span,params.rate,params.from,params.end);
    const id=++counter;
    run={id,fail,receive,finish:Infinity};
    try{
      if(!worker){
        const url=URL.createObjectURL(new Blob([$('pianoTask').textContent],{type:'text/javascript'}));
        worker=new Worker(url);URL.revokeObjectURL(url);
        worker.onerror=e=>{worker?.terminate();worker=null;error(e.message||'无法启动钢琴音源')};
        worker.onmessage=({data:msg})=>{
          if(msg.id!==run?.id)return;
          if(msg.error)error(msg.error);
          else run.receive(msg);
        };
      }
      worker.postMessage({cmd:'start',id,notes,sr,bits,dry,options:cfg,loop:!bits&&looping,
        origin:location.origin,custom:cfg.bank==='custom'?custom:null,duration:(params.end-params.from)/params.rate});
    }catch(err){queueMicrotask(()=>{if(run?.id===id)error(err.message)})}
  }
  function start(params,fallback){
    const sr=ctx.sampleRate;
    launch(params,sr,0,false,reason=>{
      fallback();notify('已切回基础音色。'+reason);
    },msg=>{
      if(run.loading){$('notice').hidden=true;run.loading=false}
      const size=msg.filled-msg.at,buf=ctx.createBuffer(2,size,sr);
      msg.buffers.forEach((b,k)=>buf.copyToChannel(new Float32Array(b),k));
      const node=ctx.createBufferSource();node.buffer=buf;node.connect(bus);
      if(!msg.at)startTime=ctx.currentTime+.055;
      const when=Math.max(ctx.currentTime,startTime+msg.at/sr);
      node.start(when);
      if(msg.done)run.finish=when+size/sr;
      else run.timer=setTimeout(()=>{
        if(run?.id===msg.id)worker.postMessage({id:msg.id,cmd:'pull'});
      },Math.max(0,(when+size/sr-ctx.currentTime-(document.hidden?2:.35))*1000));
    });
    run.timer=setTimeout(()=>{
      if(run&&startTime===Infinity){run.loading=true;notify('正在载入钢琴采样…',true)}
    },450);
    if($('audition'))$('audition').textContent='暂停试听';
  }
  function range(key){
    const [title,min,max,step=1]=ranges[key];
    return '<label class="tone-line">'+title+'<input id="p-'+key+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"><output id="out-'+key+'"></output></label>';
  }
  function showValues(){
    if(!$('bankChoice'))return;
    const banks=Object.entries(names).map(([k,v])=>[k,v+(installed.has(k)?'':' · 未安装')]);
    if(custom||cfg.bank==='custom')banks.push(['custom',custom?.name||cfg.filename]);
    options($('bankChoice'),banks,cfg.bank);
    const list=Object.entries(Piano.presets).map(([k,v])=>[k,v[0]]);
    if(personal)list.push(['mine','我的预设']);
    list.push(['edited','自定义']);
    options($('toneStyle'),list,list.find(pair=>pair[1]===cfg.name)?.[0]||'edited');
    options($('toneRoom'),Object.entries(rooms),cfg.room);
    options($('pedal'),Object.entries(pedals),cfg.pedal);
    for(const [key,def] of Object.entries(ranges)){
      $('p-'+key).value=cfg[key];$('out-'+key).textContent=cfg[key]+(def[4]||'%');
    }
    const missing=!available()&&cfg.bank!=='basic';
    $('installPiano').hidden=!missing||!onDevice||cfg.bank==='custom';
    $('installPiano').disabled=!!installing;
    $('installPiano').textContent=installing?'下载并解压中…':'下载到本机 · '+sizes[cfg.bank];
    $('toneHint').textContent=missing?(cfg.bank==='custom'?'请重新选择本地 SF2 文件。':
      onDevice?'安装前使用基础合成音。音色只需下载一次。':'离线页面可选择本地 SF2，或从 Start.cmd 启动使用已安装音色。'):
      cfg.bank==='basic'?'原版合成音仅用于对照。选择采样钢琴后可调节音效和导出。':
      cfg.bank==='salamander'?'FreePats SF2 · Alexander Holm / Roberto · CC BY 3.0':
      cfg.bank==='ydp'?'FreePats · Zenph Studios / Roberto · CC BY 3.0':
      cfg.bank==='kawai'?'FreePats · Upright Piano KW · CC0':'使用本机文件，工程仅记录文件名。';
    $('toneControls').disabled=!available();
    $('toneRender').disabled=!available();
    $('audition').textContent=playing?'暂停试听':'试听乐谱';
    $('p-decay').disabled=$('p-wet').disabled=cfg.room==='none';
  }
  function changed(restart,style=false){
    if(!style)cfg.name='自定义';
    score.piano={...cfg};
    badge();
    if(playing&&restart){stop();play()}
    else if(run)worker.postMessage({cmd:'mix',id:run.id,options:cfg});
    showValues();
  }
  function panel(){
    modal('音色与音效');
    $('body').innerHTML='<div class="tone-panel">'+
      '<div class="tone-grid"><label>钢琴音色<select id="bankChoice"></select></label><label>声音预设<select id="toneStyle"></select></label></div>'+
      '<div class="tone-files"><button class="outline" id="installPiano"></button><button id="localPiano">打开本地 SF2</button><input type="file" id="sf" accept=".sf2" hidden></div>'+
      '<small id="toneHint" role="status"></small><fieldset id="toneControls">'+
      range('feel')+'<div class="tone-grid"><label>延音踏板<select id="pedal"></select></label><label>混响空间<select id="toneRoom"></select></label></div>'+
      ['wet','right','left','width'].map(range).join('')+
      '<details><summary>高级设置</summary>'+['decay','bass','mid','treble','compression'].map(range).join('')+'</details></fieldset>'+
      '<div class="tone-bottom"><button id="keepTone">保存为我的预设</button><button class="outline" id="toneRender">导出 WAV</button><button id="audition" class="green"></button></div></div>';
    showValues();
    $('audition').onclick=()=>{play();showValues()};
    $('toneRender').onclick=()=>{$('modal').close();exportDialog()};
    $('bankChoice').onchange=e=>{
      cfg.bank=e.target.value;
      if(cfg.bank==='custom')cfg.filename=custom?.name||cfg.filename;
      else delete cfg.filename;
      changed(true);
    };
    $('toneStyle').onchange=e=>{
      const k=e.target.value;
      if(k==='edited'){changed(false);return}
      cfg=k==='mine'?{...personal}:Piano.preset(k);
      changed(true,true);
    };
    $('toneRoom').onchange=e=>{
      cfg.room=e.target.value;cfg.decay=times[cfg.room]||cfg.decay;
      if(!cfg.wet&&cfg.room!=='none')cfg.wet=15;
      changed(false);
    };
    $('pedal').onchange=e=>{cfg.pedal=e.target.value;changed(true)};
    for(const key of Object.keys(ranges)){
      $('p-'+key).oninput=e=>{
        cfg[key]=+e.target.value;
        if(key==='feel')$('out-feel').textContent=cfg.feel+'%';
        else changed(false);
      };
    }
    $('p-feel').onchange=()=>changed(true);
    $('localPiano').onclick=()=>$('sf').click();
    $('sf').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      const header=new TextDecoder().decode(await file.slice(0,12).arrayBuffer());
      if(!header.startsWith('RIFF')||!header.endsWith('sfbk')){
        if($('toneHint'))$('toneHint').textContent='请选择标准 SF2 文件。';
        return;
      }
      custom=file;installed.add('custom');cfg.bank='custom';cfg.filename=file.name;
      changed(true);
    };
    $('installPiano').onclick=async()=>{
      if(installing)return;
      const bank=cfg.bank;
      installing=bank;showValues();
      let failure;
      try{
        const r=await post('/piano-install',{bank});
        if(!r.ok)throw Error(await r.text());
        installed.add(bank);
        if(cfg.bank===bank)changed(true,true);
        notify('钢琴音色已安装');
      }catch(err){failure='安装失败，'+err.message;notify(failure)}
      finally{
        installing=null;showValues();
        if(failure&&cfg.bank===bank&&$('toneHint'))$('toneHint').textContent=failure;
      }
    };
    $('keepTone').onclick=async()=>{
      const value={...cfg,name:'我的预设'};
      try{
        if(onDevice){
          const r=await post('/piano-preset',value);
          if(!r.ok)throw Error(await r.text());
        }else localStorage.setItem('jianpuflow-tone',JSON.stringify(value));
        personal=value;cfg={...value};changed(false,true);
        if($('toneHint'))$('toneHint').textContent='已保存，下次打开新乐谱时自动使用。';
      }catch(err){if($('toneHint'))$('toneHint').textContent='预设保存失败。'+err.message}
    };
  }
  if(!onDevice)try{const val=localStorage.getItem('jianpuflow-tone');if(val)personal=valid(JSON.parse(val))}catch{}
  $('soundPanel').onclick=panel;
  function exportDialog(){
    stop();
    modal('导出钢琴 WAV');
    if(!available()){
      $('body').textContent='请先选择已安装的钢琴音色，或打开本地 SF2 文件。';
      action('音色与音效',panel);return;
    }
    $('body').innerHTML='<div class="tone-panel"><strong id="renderName"></strong>'+
      '<p>导出完整乐谱，包含结尾余音。只渲染乐谱中的演奏，不录入麦克风或人声。</p>'+
      '<div class="tone-grid"><label>声部<select id="wavMode"><option value="both">双手合奏</option><option value="left">左手伴奏</option><option value="right">右手旋律</option><option value="vocal">演唱参考音</option></select></label>'+
      '<label>音效<select id="wavFX"><option value="wet">当前试听效果</option><option value="dry">纯净音色</option></select></label>'+
      '<label>采样率<select id="wavRate"><option value="48000">48 kHz</option><option value="44100">44.1 kHz</option></select></label>'+
      '<label>立体声 PCM<select id="wavBits"><option value="24">24 bit</option><option value="16">16 bit</option></select></label></div>'+
      '<p id="wavStatus" role="status"></p><div class="tone-bottom"><button id="cancelWav" class="outline">取消</button><button id="saveWav" class="green">导出 WAV</button></div></div>';
    $('renderName').textContent=names[cfg.bank]||cfg.filename;
    $('wavMode').value=$('mode').value;
    $('cancelWav').onclick=()=>$('modal').close();
    $('saveWav').onclick=()=>{
      const sr=+$('wavRate').value,bits=+$('wavBits').value,mode=$('wavMode').value;
      const name=$('wavMode').selectedOptions[0].textContent;
      if(!data.events.some(e=>mode==='both'||(mode==='vocal'?e.vocal:e.h===(mode==='left'?1:0)))){
        $('wavStatus').textContent='该声部没有音符，请选择其他声部。';return;
      }
      const parts=[],params={mode,from:0,end:data.length,span:barTicks(score),rate:ticksPerSec()};
      const lock=flag=>document.querySelectorAll('.tone-panel select,#saveWav').forEach(el=>el.disabled=flag);
      lock(true);$('wavStatus').textContent='准备音色…';
      const abort=()=>{cancel();lock(false)};
      $('modal').addEventListener('close',abort,{once:true});
      launch(params,sr,bits,$('wavFX').value==='dry',reason=>{
        $('modal').removeEventListener('close',abort);lock(false);$('wavStatus').textContent=reason;
      },msg=>{
        if(!parts.length)parts.push(Piano.header(msg.total,sr,bits));
        parts.push(msg.buffers[0]);
        $('wavStatus').textContent='正在导出 '+Math.floor(100*msg.filled/msg.total)+'%';
        if(msg.done){
          saveFile('-'+name+'.wav',new Blob(parts,{type:'audio/wav'}),'audio/wav');
          $('modal').removeEventListener('close',abort);
          cancel();$('modal').close();notify('已生成立体声 WAV');
        }
      });
    };
  }
  return {open,start,cancel,enabled:available,finished:()=>!run||ctx.currentTime>=run.finish,exportDialog};
})();
