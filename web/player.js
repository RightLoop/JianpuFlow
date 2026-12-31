function clock(){
  $('clock').textContent=fmtTime(time/ticksPerSec());$('progress').value=time;
}
function stop(){
  if(typeof piano!=='undefined')piano.cancel();
  if(bus){bus.disconnect();bus=null}
  cancelAnimationFrame(frame);playing=false;$('play').ariaPressed='false';$('play').ariaLabel='播放';
  document.querySelectorAll('.playing').forEach(n=>n.classList.remove('playing'));
}
function sound(e,when,duration){
  const gain=ctx.createGain(),o=ctx.createOscillator();
  o.frequency.value=440*Math.pow(2,(e.key-69)/12);
  o.setPeriodicWave(ctx.wave);
  gain.gain.setValueAtTime(0,when);
  gain.gain.linearRampToValueAtTime(e.h?.093:.155,when+.007);
  gain.gain.exponentialRampToValueAtTime(.015,when+Math.max(.02,duration));
  gain.gain.linearRampToValueAtTime(0,when+duration+.06);
  o.connect(gain);gain.connect(bus);o.start(when);o.stop(when+duration+.07);
}
function resumeAudio(){
  if(!ctx||ctx.state==='closed')ctx=new AudioContext();
  ctx.resume();
}
function play(basic=false){
  if(playing){stop();return}
  resumeAudio();
  if(typeof piano!=='undefined')piano.cancel();
  // Vocal playback may already have created the shared context without a synth.
  ctx.wave??=ctx.createPeriodicWave(new Float32Array(7),Float32Array.from([0,1,.39,.16,.105,.055,.027]));
  bus=ctx.createGain();bus.connect(ctx.destination);
  const mode=$('mode').value,span=barTicks(score),end=looping?(pos[0]+1)*span:data.length;
  if(looping) time=pos[0]*span;
  if(time>=end) time=0;
  const from=time,rate=ticksPerSec();
  const sampled=basic!==true&&typeof piano!=='undefined'&&piano.enabled();
  const seq=data.events.filter(e=>e.end>from&&e.t<end&&(mode==='both'||(mode==='vocal'?e.vocal:e.h===(mode==='left'?1:0)))).sort((a,b)=>a.t-b.t);
  let next=0,bar=-1;
  playing=true;$('play').ariaPressed='true';$('play').ariaLabel='暂停';startTime=ctx.currentTime+.055;
  if(sampled){
    startTime=Infinity;
    piano.start({from,end,mode,rate,span},()=>{stop();play(true)});
  }
  function step(){
    time=Math.max(from,from+(ctx.currentTime-startTime)*rate);
    if(time>=end){
      if(!sampled||looping||piano.finished()){
        stop();time=looping?pos[0]*span:0;clock();if(looping) play();return;
      }
      time=end;clock();frame=requestAnimationFrame(step);return;
    }
    while(!sampled&&next<seq.length && seq[next].t<time+rate*.45){
      const e=seq[next++],begin=Math.max(e.t,from,time);
      if(e.end>begin)sound(e,startTime+(begin-from)/rate,(Math.min(end,e.end)-begin)/rate);
    }
    const i=Math.floor(time/span);
    if(i!==bar){
      bar=i;
      if(page!==score.bars[i].page){page=score.bars[i].page;drawPaper()}
      const rect=$('m'+i).getBoundingClientRect();
      const paper=$('paper').getBoundingClientRect();
      if(rect.bottom>Math.min(innerHeight-72,paper.bottom)||rect.top<Math.max(68,paper.top))
        $('m'+i).scrollIntoView({block:'center',behavior:reducedMotion()?'instant':'smooth'});
    }
    const ids=[];
    score.bars[i].hands.forEach((row,h)=>{
      let at=i*span;
      for(const [k,n] of row.entries()){
        if(time>=at&&time<at+n.ticks)ids.push('n'+[i,h,k].join('-'));
        at+=n.ticks;
      }
    });
    if(lastMark!==ids.join()){
      document.querySelectorAll('.playing').forEach(n=>n.classList.remove('playing'));
      ids.forEach(id=>$(id)?.classList.add('playing'));lastMark=ids.join();
    }
    clock();frame=requestAnimationFrame(step);
  }
  lastMark=null;step();
}
function setLooping(enabled){
  looping=enabled;
  const button=$('loop');
  button.classList.toggle('on',enabled);
  button.setAttribute('aria-pressed',String(enabled));
}
$('play').onclick=play;
$('reset').onclick=()=>{
  setLooping(false);
  select([0,0,0],true);
};
$('mode').onchange=()=>{if(playing){stop();play()}};
$('loop').onclick=()=>{stop();setLooping(!looping)};
$('progress').oninput=e=>{stop();time=+e.target.value;clock()};
$('progress').onchange=()=>{
  const i=Math.min(score.bars.length-1,Math.floor(time/barTicks(score)));
  page=score.bars[i].page;pos=[i,0,0];drawPaper();editor();$('m'+i).scrollIntoView({block:'center'});
};
window.onkeydown=e=>{
  if(exiting||!score||$('modal').open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(!$('tuner').hidden){
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('vPlay').click()}
    return;
  }
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)play()}
  else if(e.ctrlKey&&['z','y'].includes(e.key)){e.preventDefault();$(e.key==='z'?'undo':'redo').click()}
  else if(/^[0-7]$/.test(e.key)&&current()){$('pitches').value=e.key;$('pitches').dispatchEvent(new Event('change'))}
};
const initial=JSON.parse($('data').textContent);
if(initial)openScore(initial);
else for(const id of ['export','save'])$(id).disabled=true;
