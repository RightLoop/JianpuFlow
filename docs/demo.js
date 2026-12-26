// Paper Kite, the same four bars as examples/paper-kite.json.
// Beat lengths in eighth notes. No recording, network request or audio file.
const bars=[
  ['135653','211211','风筝越过屋顶','1535'],
  ['35652','11222','追一阵春风','2525'],
  ['643245','211211','我把小小心愿','4141'],
  ['3211','1124','寄给天空','5515']
];
const $=s=>document.querySelector(s);
const beat=60/96, duration=bars.length*4*beat;
const events=[],notes=[];
bars.forEach(([melody,rhythm,words,bass],i)=>{
  const bar=document.createElement('div');
  bar.className='bar';
  bar.style.setProperty('--count',melody.length+(rhythm.includes('4')?1:0));
  let at=i*beat*4;
  for(const [k,n] of [...melody].entries()){
    const length=Number(rhythm[k])*beat/2;
    const button=document.createElement('button');
    button.className='note'+(length<beat?' short':'');
    button.innerHTML='<b>'+n+'</b><span>'+words[k]+'</span>';
    button.ariaLabel='从“'+words[k]+'”开始播放';
    const note={at,length,n,button};
    button.onclick=()=>play(note.at);
    bar.append(button);
    if(length>beat)bar.insertAdjacentHTML('beforeend','<span class="tail">–</span>');
    notes.push(note);events.push(note);
    at+=length;
  }
  [...bass].forEach((n,k)=>events.push({n,at:(4*i+k)*beat,length:beat,bass:true}));
  $('#bars').append(bar);
});
let context,bus,frame,epoch,elapsed=0,active;
const controls=document.querySelectorAll('[data-play]');
function display(){
  const current=notes.find(n=>elapsed>=n.at&&elapsed<n.at+n.length);
  if(active!==current){
    active?.button.classList.remove('active');
    current?.button.classList.add('active');
    active=current;
  }
  $('#time').textContent='0:'+String(Math.floor(elapsed)).padStart(2,'0');
  $('#paper').style.setProperty('--fraction',elapsed/duration);
}
function transport(){
  const label=bus?'暂停试听':elapsed>0&&elapsed<duration?'继续试听':'试听示例';
  controls.forEach(button=>{
    button.ariaLabel=label+'《纸风筝》';
    button.querySelector('use').setAttribute('href',bus?'#pause':'#play');
  });
  $('.listen span').textContent=label;
  display();
}
function stop(time){
  cancelAnimationFrame(frame);
  if(bus){
    const old=bus;
    old.gain.setTargetAtTime(0,context.currentTime,.008);
    setTimeout(()=>old.disconnect(),70);
    bus=null;
  }
  elapsed=Math.max(0,Math.min(time,duration));
  transport();
}
function update(){
  elapsed=Math.max(0,context.currentTime-epoch);
  if(elapsed>=duration)return stop(duration);
  display();frame=requestAnimationFrame(update);
}
function play(position){
  stopTake();
  stop(position);
  try{
    context??=new AudioContext();
    context.resume().catch(()=>{stop(0);$('#audio-msg').textContent='请允许浏览器播放声音后重试。'});
    bus=context.createGain();bus.connect(context.destination);
    epoch=context.currentTime+.035-position;
    for(const {at,length,n,bass} of events){
      if(at+length<=position)continue;
      const start=epoch+Math.max(at,position),end=epoch+at+length;
      const hz=261.6256*2**([0,0,2,4,5,7,9,11][n]/12)/(bass?2:1);
      for(const [harmonic,volume] of [[1,1],[2,.26],[3,.09],[4,.035]]){
        const o=context.createOscillator(),g=context.createGain();
        o.frequency.value=hz*harmonic;
        const peak=volume*(bass ? .085 : .17);
        g.gain.setValueAtTime(0,start);
        g.gain.linearRampToValueAtTime(peak,start+.008);
        g.gain.exponentialRampToValueAtTime(peak*.22,Math.max(start+.015,end));
        g.gain.exponentialRampToValueAtTime(.00001,end+.32);
        o.connect(g).connect(bus);o.start(start);o.stop(end+.34);
      }
    }
    transport();update();
  }catch{
    stop(0);$('#audio-msg').textContent='此浏览器无法播放示例，请在工作室里试听。';
  }
}
controls.forEach(b=>b.onclick=()=>bus?stop(context.currentTime-epoch):play(elapsed>=duration?0:elapsed));
$('#rewind').onclick=()=>stop(0);
window.addEventListener('pagehide',()=>stop(0));
transport();

// The two clips share the playback position of each lyric in the score.
const takeButtons=document.querySelectorAll('[data-take]');
const phraseLength=beat*8;
const words=notes.filter(n=>n.at<phraseLength).map(note=>{
  const label=document.createElement('span');
  label.textContent=note.button.querySelector('span').textContent;
  label.style.width=100*note.length/phraseLength+'%';
  $('#syllables').append(label);
  return {...note,label};
});
let take,progressFrame;
function showTake(){
  const t=take.currentTime;
  $('#cursor').style.left=Math.min(100,100*t/phraseLength)+'%';
  words.forEach(({at,length,label})=>label.classList.toggle('singing',t>=at&&t<at+length));
  progressFrame=requestAnimationFrame(showTake);
}
function stopTake(){
  if(!take)return;
  cancelAnimationFrame(progressFrame);
  take.pause();
  take.currentTime=0;
  take=null;
  $('#cursor').hidden=true;
  words.forEach(({label})=>label.classList.remove('singing'));
  takeButtons.forEach(button=>{
    button.setAttribute('aria-pressed','false');
    button.querySelector('use').setAttribute('href','#play');
  });
}
for(const button of takeButtons){
  const clip=$('#'+button.dataset.take);
  clip.onended=()=>{if(take===clip)stopTake()};
  button.onclick=async()=>{
    const playing=take===clip;
    stopTake();
    if(playing)return;
    if(bus)stop(context.currentTime-epoch);
    $('#take-error').textContent='';
    take=clip;
    button.setAttribute('aria-pressed','true');
    button.querySelector('use').setAttribute('href','#stop');
    try{
      await clip.play();
      if(take!==clip)return;
      $('#cursor').hidden=false;
      showTake();
    }catch(error){
      if(take!==clip||error.name==='AbortError')return;
      stopTake();
      $('#take-error').textContent='无法播放，请检查示例音频是否完整，或在工作室里试听。';
    }
  };
}
window.addEventListener('pagehide',stopTake);

const toggle=$('#toggle');
toggle.onclick=()=>toggle.ariaExpanded=String(toggle.ariaExpanded!=='true');
$('#nav').onclick=()=>toggle.ariaExpanded='false';
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle.ariaExpanded='false'});
const previews=document.querySelectorAll('[data-preview]');
previews.forEach(b=>b.onclick=()=>{
  previews.forEach(item=>item.ariaPressed=String(item===b));
  const pitch=b.dataset.preview==='pitch';
  const image=$('#preview');
  image.src='./'+b.dataset.preview+'-editor.png';
  image.height=pitch?1060:872;
  image.alt=pitch?'合成音与修后音高对照':'纸风筝双手简谱与原图对照';
  $('#caption').textContent=pitch?'《纸风筝》 · 由乐谱合成的修音示例':'《纸风筝》 · 四小节原创示例';
});
