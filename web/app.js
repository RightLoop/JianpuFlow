const $=id=>document.getElementById(id);
let score, pos=[0,0,0], page=0, time=0, data, undo=[], redo=[], noticeTimer;
let ctx, bus, playing=false, frame, startTime, lastMark, looping=false;
const fmtTime=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(Math.floor(v%60)).padStart(2,'0');
const durations={60:'三十二分',120:'十六分',160:'八分三连',180:'附点十六分',240:'八分',360:'附点八分',480:'四分',720:'附点四分',960:'二分',1440:'附点二分',1920:'全音符'};
function options(el, pairs, current) {
  el.replaceChildren(...pairs.map(([v,label])=>new Option(label,v,false,String(v)===String(current))));
}
function notify(msg,hold=false) {
  $('notice').classList.toggle('busy',hold);
  clearTimeout(noticeTimer); $('notice').textContent=msg; $('notice').hidden=false;
  if(!hold) noticeTimer=setTimeout(()=>$('notice').hidden=true,4100);
}
function modal(title,full=false) {
  $('heading').textContent=title; $('body').replaceChildren();
  $('modal').classList.toggle('full',full); $('modal').showModal();$('modal').scrollTop=0;
}
function action(label,fn){
  const el=document.createElement('button'); el.className='outline';el.textContent=label;
  el.onclick=()=>{$('modal').close();fn()};$('body').append(el);
}
$('close').onclick=()=>$('modal').close();
function saveFile(name,buf,type) {
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([buf],{type}));
  a.download=score.title+name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('save').onclick=()=>saveFile('.jianpuflow',JSON.stringify(score),'application/json');
$('export').onclick=()=>{
  modal('导出乐谱');
  if(data.issues.length) $('body').textContent='存在节拍或延音问题，超出小节的 MIDI 音符会截断。建议先校对。';
  action('钢琴伴奏 · 立体声 WAV',()=>piano.exportDialog());
  for(const [mode,label] of [['both','双手分轨'],['right','钢琴右手'],['left','钢琴左手'],['vocal','演唱参考']])
    action(label+' · MIDI',()=>saveFile('-'+mode+'.mid',midi(score,mode),'audio/midi'));
  action('可编辑乐谱 · MusicXML',()=>saveFile('.musicxml',musicXML(score),'application/xml'));
};
function openScore(s) {
  validate(s); stop(); vocal.reset(); score=s; pos=[0,0,0]; page=time=0; undo=[];redo=[];
  ScoreReview.init(score);
  piano.open(score);
  document.body.classList.add('loaded');
  looping=false;$('loop').classList.remove('on');
  $('vocalTab').disabled=false;
  $('export').disabled=$('save').disabled=false;
  $('empty').hidden=true; document.querySelector('main').hidden=document.querySelector('footer').hidden=false;
  render();window.scrollTo(0,0);
}
$('load').onclick=()=>$('project').click();
$('project').onchange=async e=>{
  try {openScore(JSON.parse(await e.target.files[0].text()))} catch(err){notify(err.message)}
  e.target.value='';
};
$('upload').onclick=()=>$('files').click();
async function importFiles(list) {
  const images=[...list].filter(f=>/^image\/(png|jpeg)$/.test(f.type)).sort((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true}));
  if(!images.length) return notify('请选择 PNG 或 JPG 图片');
  if(location.protocol==='file:') return notify('识别新图片请运行 Start.cmd，本页可以编辑、试听和导出工程');
  if(score && !confirm('将替换当前乐谱，请先保存未导出的修改。继续识别？')) return;
  stop(); notify('正在本机识别 '+images.length+' 页乐谱…',true);
  $('upload').disabled=true;
  try {
    const body=new FormData(); images.forEach(f=>body.append('image',f));
    const r=await fetch('/recognize',{method:'POST',body,headers:{'X-JianpuFlow':'1'}});
    if(!r.ok) throw Error(await r.text());
    openScore(await r.json());notify('识别完成，请对照原图核对');
  } catch(e){notify(e.message)} finally {$('upload').disabled=false}
}
$('files').onchange=e=>{importFiles(e.target.files);e.target.value=''};
window.ondragover=e=>e.preventDefault();
window.ondrop=e=>{
  e.preventDefault();
  if(exiting||$('modal').open)return;
  const file=e.dataTransfer.files[0];
  if(file&&/\.srt$/i.test(file.name))return loadSubtitles(file);
  if(file?.type.startsWith('audio/')) return score?vocal.load(file):notify('请先打开乐谱，再导入录音。');
  else importFiles(e.dataTransfer.files);
};
window.onpaste=e=>{if(!exiting&&!$('modal').open&&e.clipboardData.files.length) importFiles(e.clipboardData.files)};

const currentRow=()=>score.bars[pos[0]].hands[pos[1]];
const current=()=>currentRow()[pos[2]];
const ticksPerSec=()=>score.bpm*PPQ/60;
function snapshot(){return structuredClone({bars:score.bars,reviews:score.reviews,meter:score.meter,bpm:score.bpm,key:score.key,pos,page,time})}
function change(fn) {
  stop();undo.push(snapshot()); if(undo.length>50)undo.shift(); redo=[];
  const updateReviews=ScoreReview.track(score);
  fn();updateReviews();render();
}
function restore(from,to) {
  if(!from.length)return;
  stop(); to.push(snapshot());const {pos:p,page:g,time:t,...values}=from.pop();
  pos=p;page=g;time=t;Object.assign(score,values);render();
}
$('undo').onclick=()=>restore(undo,redo);$('redo').onclick=()=>restore(redo,undo);
function label([d,o,a]){return (a>0?'#':a<0?'b':'')+d+(o>0?"'".repeat(o):','.repeat(-o))}
function noteHTML(n,i,h,k,column) {
  const lines=n.ticks<=60?3:n.ticks<=120||n.ticks===180?2:n.ticks<480?1:0;
  const dotted=[180,360,720].includes(n.ticks);
  const pitches=n.pitches.length?n.pitches:[[0,0,0]];
  const tones=pitches.map(([d,o,a],j)=>{
    const last=j===pitches.length-1;
    const under=lines&&last?'<span class="under '+(lines===2?'double':lines===3?'triple':'')+'"></span>':'';
    return '<span class="tone" style="--gap:'+(last?lines*3+1:1)+'px">'+
      (a?'<i>'+(a>0?'♯':'♭')+'</i>':'')+d+(dotted?'<em>·</em>':'')+
      (o>0?'<sup>'+'•'.repeat(o)+'</sup>':o<0?'<sub>'+'•'.repeat(-o)+'</sub>':'')+under+'</span>';
  }).join('');
  const id=[i,h,k].join('-');
  const mark=n.ticks===160?'³':'';
  const ext=Array.from({length:Math.floor(n.ticks/480)-1},(_,j)=>'<span class="dash" data-at="'+id+'" style="grid-column:'+column((j+1)*480)+'">–</span>').join('');
  return '<button id="n'+id+'" data-at="'+id+'" title="'+escapeText((durations[n.ticks]||n.ticks+' ticks')+' '+n.lyric)+'" class="note '+(n.tie?'link ':'')+(pos.join('-')===id?'sel':'')+'" style="grid-column:'+column(0)+'"><span class="marker">'+mark+'</span><span class="stack">'+tones+'</span><span class="syl">'+escapeText(n.lyric)+'</span></button>'+ext;
}
function beatGrid(b) {
  const times = new Set([0]);
  const starts = b.hands.map(row=>{
    let t=0;
    return row.map(n=>{
      const start=t;
      for(let k=0;k<=n.ticks-480||k===0;k+=480) times.add(t+k);
      t+=n.ticks;
      return start;
    });
  });
  const points=[...times].sort((a,b)=>a-b);
  const widths=points.map((t,i)=>Math.sqrt(Math.max(60,(points[i+1]??barTicks(score))-t)/120)+'fr');
  return {starts,points,columns:widths.join(' ')};
}
function drawPaper() {
  const ids=score.bars.flatMap((b,i)=>b.page===page?[i]:[]);
  let html='';
  const count=$('paper').clientWidth<650?1:2;
  $('paper').dataset.columns=count;
  for(let offset=0;offset<ids.length;offset+=count){
    const group=ids.slice(offset,offset+count);
    const top=Math.max(82,...group.flatMap(i=>score.bars[i].hands[0].map(n=>n.pitches.length*30+45)));
    html+='<div class="system"><div class="hands"><span><b>RH</b>右手</span><span><b>LH</b>左手</span></div>';
    for(const i of group){
      const b=score.bars[i];
      const {starts,points,columns}=beatGrid(b);
      const minWidth=22*Math.max(9,points.length)+12;
      html+='<div id="m'+i+'" class="measure '+(pos[0]===i?'current ':'')+(data.issues.some(a=>a[0]===i)?'bad':'')+'" style="min-width:'+minWidth+'px"><span class="number" data-at="'+i+'-0-0">'+String(i+1).padStart(2,'0')+'</span>';
      for(const [h,row] of b.hands.entries()){
        html+='<div class="row '+(h?'left':'')+'" style="grid-template-columns:'+columns+';height:'+(h?Math.max(80,...group.flatMap(j=>score.bars[j].hands[1].map(n=>n.pitches.length*30+22))):top)+'px">'+
          (row.length?row.map((n,k)=>noteHTML(n,i,h,k,d=>points.indexOf(starts[h][k]+d)+1)).join(''):'<button data-at="'+i+'-'+h+'-0">补音</button>')+'</div>';
      }
      html+='</div>';
    }
    html+='</div>';
  }
  $('paper').innerHTML=html;$('page').value=page;
  $('prev').disabled=!page;$('next').disabled=page===score.pages.length-1;
}
$('paper').onclick=e=>{
  const target=e.target.closest('[data-at]');
  if(target) select(target.dataset.at.split('-').map(Number));
};
new ResizeObserver(()=>{
  const paper=$('paper');
  if(!paper.clientWidth||!score||+paper.dataset.columns===(paper.clientWidth<650?1:2))return;
  drawPaper();lastMark=null;
  $('m'+pos[0])?.scrollIntoView({block:'nearest'});
}).observe($('paper'));
function select(p,focus=false){
  const oldPage=page;
  stop();pos=p;page=score.bars[p[0]].page;
  time=p[0]*barTicks(score)+currentRow().slice(0,p[2]).reduce((a,n)=>a+n.ticks,0);
  if(page!==oldPage||!$('m'+p[0]))drawPaper();
  else{
    document.querySelector('.note.sel')?.classList.remove('sel');
    document.querySelector('.measure.current')?.classList.remove('current');
    $('n'+p.join('-'))?.classList.add('sel');
    $('m'+p[0]).classList.add('current');
  }
  editor();clock();
  if(focus) $('m'+pos[0]).scrollIntoView({block:'center'});
}
function showPage(p){select([score.bars.findIndex(b=>b.page===p),0,0]);window.scrollTo(0,0)}
$('page').onchange=e=>showPage(+e.target.value);
$('prev').onclick=()=>showPage(page-1);$('next').onclick=()=>showPage(page+1);
$('expand').onclick=$('crop').onclick=()=>{
  modal('原图 · 第 '+(score.bars[pos[0]].page+1)+' 页',true);
  const img=new Image();img.src=score.pages[score.bars[pos[0]].page];$('body').append(img);
};
function editor(){
  const b=score.bars[pos[0]], n=current(), img=new Image();
  showReview();
  img.onload=()=>{
    if(b!==score.bars[pos[0]]||current()!==n)return;
    const c=$('crop'), [x,y,x2,y2]=b.box||[0,0,img.width,img.height];
    const pad=b.box?Math.round(img.width*.016):0;
    const up=b.box?Math.min(y, Math.round(img.width*(b.hands[0].some(a=>a.pitches.length>1)?.096:.022))):0;
    c.width=x2-x+2*pad;c.height=y2-y+pad+up;
    const pen=c.getContext('2d');pen.drawImage(img,pad-x,up-y);
    if(n?.x) {
      pen.fillStyle='#00a47726';pen.fillRect(n.x-x+pad-17,0,34,c.height);
      if(!pos[1]&&Array.isArray(n.lyricBox)&&n.lyricBox.every(Number.isFinite)){
        const [lx,ly,w,h]=n.lyricBox;
        pen.strokeStyle='#08745f';pen.lineWidth=3;
        pen.strokeRect(lx-x+pad-4,ly-y+up-4,w+8,h+8);
      }
    }
  };
  img.src=score.pages[b.page];
  $('where').textContent='第 '+(pos[0]+1)+' 小节 · '+(pos[1]?'左手':'右手')+' '+(pos[2]+1);
  for(const id of ['pitches','length','word','tie','voice','del']) $(id).disabled=!n;
  $('pitches').value=n?.pitches.map(label).join(' ')||(n?'0':'');
  $('word').value=n?.lyric||'';$('tie').checked=!!n?.tie;
  const ds={...durations};if(n&&!ds[n.ticks]) ds[n.ticks]=n.ticks+' ticks';
  options($('length'),Object.entries(ds),n?.ticks);
  options($('voice'),(n?.pitches||[]).map((v,j)=>[j,label(v)]).concat([[-1,'不唱']]),n?.voice);
  $('voice').disabled=!n||!!pos[1]||!n.pitches.length;
}
function render(){
  data=timeline(score);time=Math.min(time,data.length);
  $('title').textContent=score.title;
  $('summary').textContent=score.pages.length+' 页原谱　/　'+score.bars.length+' 小节　/　'+data.lyrics.length+' 处歌词';
  reviews=ScoreReview.groups(score);
  const total=data.issues.length+reviews.filter(r=>r.state!=='done').length;
  $('check').textContent=total?total+' 处待核对':reviews.length?'核对完成 · '+reviews.length+' 处':'查看校对结果';
  $('check').classList.toggle('alert',!!total);
  options($('key'),keys.map(k=>[k,k]),keys[tonic(score)]);
  options($('meter'),[...new Set(['4/4','3/4','2/4','6/8',score.meter])].map(k=>[k,k]),score.meter);
  options($('page'),score.pages.map((p,i)=>[i,'第 '+(i+1)+' 页']),page);
  $('bpm').value=score.bpm;$('progress').max=data.length;
  $('total').textContent=fmtTime(data.length/ticksPerSec());
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  drawPaper();editor();clock();
}
let reviews=[];
const activeReview=()=>pos[1]===0&&reviews.find(r=>r.bar===pos[0]&&r.k===pos[2]);
function nextReview(){
  const at=reviews.indexOf(activeReview());
  return [...reviews.slice(at+1),...reviews.slice(0,at)].find(r=>r.k>=0&&r.state!=='done');
}
function visitReview(item){
  select([item.bar,0,item.k],true);
  $('review').closest('aside').scrollTop=0;
  if(matchMedia('(max-width:800px)').matches)$('crop').scrollIntoView({block:'center'});
}
function decide(item,state){
  change(()=>{for(const id of item.ids)score.reviews[id].state=state});
}
function showReview(){
  const item=activeReview();
  $('review').hidden=!item;
  if(!item)return;
  const done=item.state==='done',flagged=item.state==='flagged';
  $('review').dataset.state=item.state;
  $('reviewState').textContent=done?'已确认':flagged?'待修改或确认':'请核对这个音';
  $('reviewReason').textContent=(current().lyric?'“'+current().lyric+'”':'未填歌词')+' · '+item.reasons.join('、');
  $('reviewNext').hidden=!nextReview();
  $('acceptReview').textContent=done?'重新核对':flagged?'确认当前结果':'确认无误';
  $('flagReview').hidden=done;
  $('flagReview').textContent=flagged?'修改歌词':'有误，去修改';
}
$('acceptReview').onclick=()=>{
  const item=activeReview(),done=item.state==='done';
  decide(item,done?'pending':'done');
  if(!done)notify(reviews.every(r=>r.state==='done')?'识别提示已全部确认，请保存工程。':'已确认，可继续核对下一处。');
};
$('flagReview').onclick=()=>{
  const item=activeReview();
  if(item.state!=='flagged')decide(item,'flagged');
  $('word').focus();$('word').select();
};
$('reviewNext').onclick=()=>visitReview(nextReview());
function reviewList(){
  const body=$('body');
  body.replaceChildren();
  const completed=reviews.filter(r=>r.state==='done');
  if(reviews.length){
    const progress=document.createElement('p');
    progress.textContent='识别提示已确认 '+completed.length+' / '+reviews.length+' 处。保存工程后会保留核对进度。';
    body.append(progress);
  }else if(!data.issues.length)body.textContent='小节拍数相符。音高、歌词和演唱旋律仍需对照原图检查。';
  for(const item of [...reviews.filter(r=>r.state!=='done'),...completed]){
    const row=document.createElement('div'),locate=document.createElement('button'),accept=document.createElement('button');
    row.className='review-row';
    const done=item.state==='done';
    const word=score.bars[item.bar]?.hands[0][item.k]?.lyric;
    const place=item.k>=0?'第 '+(item.bar+1)+' 小节 · 右手第 '+(item.k+1)+' 个音'+(word?'　“'+word+'”':''):
      item.bar!==null?'第 '+(item.bar+1)+' 小节 · 原音符已删除':'';
    const title=document.createElement('strong'),detail=document.createElement('small');
    title.textContent=(done?'已确认　':item.state==='flagged'?'需修改　':'')+place;
    detail.textContent=item.reasons.join('、');
    locate.append(title,detail);
    locate.disabled=item.k<0;
    locate.onclick=()=>{$('modal').close();visitReview(item)};
    accept.className='outline';
    accept.textContent=done?'重新核对':item.state==='flagged'?'确认当前结果':'确认无误';
    accept.onclick=()=>{decide(item,done?'pending':'done');reviewList()};
    row.append(locate,accept);body.append(row);
  }
  if(data.issues.length){
    const hint=document.createElement('p');
    hint.textContent='以下拍数或延音问题会在修正后自动移除。';body.append(hint);
    for(const [i,h,msg] of data.issues)action('第 '+(i+1)+' 小节 · '+(h?'左手':'右手')+' · '+msg,()=>select([i,h,0],true));
  }
}
$('check').onclick=()=>{modal('校对清单');reviewList()};
for(const k of ['bpm','key','meter']) $(k).onchange=e=>change(()=>score[k]=k==='bpm'?Math.min(320,Math.max(20,+e.target.value)):e.target.value);
$('pitches').onchange=e=>{
  const str=e.target.value.trim();
  const values=str==='0'?[]:str.split(/\s+/).map(t=>/^([#b]?)([1-7])('{1,3}|,{1,3})?$/.exec(t));
  if(values.some(v=>!v)){notify("请输入 1 至 7，或 0 表示休止");editor();return}
  change(()=>{
    const n=current();
    n.pitches=values.map(m=>[+m[2],(m[3]||'').length*(m[3]?.startsWith(',')?-1:1),m[1]==='#'?1:m[1]?-1:0]);
    if(n.voice>=n.pitches.length)n.voice=0;
    if(!n.pitches.length){n.lyric='';n.tie=false}
  });
};
$('tie').onchange=e=>change(()=>current().tie=e.target.checked);
$('word').onchange=e=>change(()=>current().lyric=e.target.value);
$('length').onchange=e=>change(()=>current().ticks=+e.target.value);
$('voice').onchange=e=>change(()=>current().voice=+e.target.value);
$('add').onclick=()=>change(()=>{
  const row=currentRow();pos[2]=row.length?pos[2]+1:0;
  row.splice(pos[2],0,{ticks:480,pitches:[[1,0,0]],voice:0,tie:false,lyric:''});
});
$('del').onclick=()=>change(()=>{currentRow().splice(pos[2],1);pos[2]=Math.max(0,pos[2]-1)});
function targets() {
  return score.bars.flatMap((b,i)=>b.hands[0].flatMap((n,k)=>n.pitches.length&&!n.tie&&n.voice>=0&&(i>pos[0]||(i===pos[0]&&k>=pos[2]))?[[i,0,k]]:[]));
}
$('word').onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){
    $('word').blur();
    const next=targets().find(p=>p[0]>pos[0]||p[2]>pos[2]);
    if(next){select(next,true);$('word').focus();$('word').select()}
  }
};
$('bulk').onclick=()=>{
  modal('从选中位置填入右手歌词');
  $('body').innerHTML='<p>自动跳过休止、延音和标记为不唱的音。输入下划线 _ 表示一个字延续到下个音，标点跟随前字。将覆盖对应位置的原歌词。</p><textarea placeholder="输入或粘贴歌词"></textarea><p id="preview"></p>';
  const field=$('body').querySelector('textarea'), picks=targets();
  let words=[];
  field.oninput=()=>{
    words=[];
    for(const c of field.value.replace(/\s/g,'')){
      if(c==='_' )words.push('');
      else if(/\p{P}/u.test(c)&&words.length) words[words.length-1]+=c;
      else words.push(c);
    }
    $('preview').textContent='占用 '+words.length+' 个音，余下可填 '+picks.length+' 个音';
  };
  action('应用歌词',()=>{
    if(words.length>picks.length)return notify('歌词超出可填音符，请缩短后重试');
    change(()=>words.forEach((word,i)=>{const [b,h,k]=picks[i];score.bars[b].hands[h][k].lyric=word}));
  });
};
