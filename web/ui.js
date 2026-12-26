// Small line icons are embedded so saved pages work without a network.
const icons={undo:'undo',redo:'redo',bulk:'lyrics',prev:'prev',next:'next',expand:'expand',
  add:'plus',del:'delete',reset:'reset',loop:'loop',close:'close',play:'play',vPlay:'play',
  vImport:'upload',vLess:'minus',vMore:'plus',vDownload:'download',vListen:'play'};
for(const el of document.querySelectorAll('button')){
  const name=el.dataset.icon||icons[el.id];
  if(!name)continue;
  const icon=id=>'<svg aria-hidden="true" class="icon '+id+'"><use href="#i-'+id+'"/></svg>';
  el.insertAdjacentHTML('afterbegin',icon(name)+(['play','vPlay'].includes(el.id)?icon('pause'):''));
}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const onDevice=location.hostname==='127.0.0.1'&&location.protocol==='http:';
$('quit').hidden=!onDevice;
$('pick').onclick=()=>$('upload').click();
$('openSaved').onclick=()=>$('load').click();
$('lastSave').onclick=()=>$('save').click();

let exiting=false;
$('quit').onclick=()=>{
  stop();vocal.pause();
  modal('退出工作室？');
  const text=document.createElement('p');
  text.textContent=score?'退出会停止本机工作室。请先保存需要保留的修改，其他打开的页面也会断开。':
    '这会停止本机工作室，其他打开的页面也会断开。';
  const actions=document.createElement('div');
  actions.className='confirm';
  actions.innerHTML='<button id="cancelQuit">取消</button>'+
    (score?'<button class="outline" id="saveFirst">保存工程</button>':'')+
    '<button id="confirmQuit" class="green">确认退出</button>';
  $('body').append(text,actions);
  $('cancelQuit').onclick=()=>$('modal').close();
  if(score)$('saveFirst').onclick=()=>{
    $('save').click();
    text.textContent='已请求下载。请确认工程已保存，再退出工作室。';
  };
  $('confirmQuit').onclick=async()=>{
    if(exiting)return;
    exiting=true;
    $('confirmQuit').disabled=$('cancelQuit').disabled=$('close').disabled=true;
    $('confirmQuit').textContent='正在退出…';
    try{
      const response=await fetch('/shutdown',{method:'POST',headers:{'X-JianpuFlow':'1'}});
      if(!response.ok)throw Error(await response.text());
      vocal.reset();
      if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
      document.body.classList.add('closed');
      $('finished').hidden=false;$('lastSave').hidden=!score;
      $('notice').hidden=true;
      $('modal').close();window.scrollTo(0,0);
    }catch(e){
      text.textContent=e instanceof TypeError?'无法连接工作室。请保存本页工程后再关闭页面。':e.message;
      $('confirmQuit').disabled=$('cancelQuit').disabled=$('close').disabled=false;
      $('confirmQuit').textContent='重试退出';
      exiting=false;
    }
  };
  $('cancelQuit').focus();
};
$('modal').oncancel=e=>{if(exiting)e.preventDefault()};

window.addEventListener('dragover',e=>{
  if(exiting||$('modal').open||!e.dataTransfer.types.includes('Files'))return;
  const audio=[...e.dataTransfer.items].some(item=>item.type.startsWith('audio/'));
  $('dropHint').textContent=audio?(score?'松开以导入录音':'请先打开乐谱'):
    score&&$('tuner').hidden?'松开以导入简谱图片或 SRT 歌词':'松开以导入简谱图片';
  $('dropHint').hidden=false;
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dropHint').hidden=true});
window.addEventListener('drop',()=>$('dropHint').hidden=true);
