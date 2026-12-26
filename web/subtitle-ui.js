$('srt').onclick=()=>$('subtitleFile').click();
$('subtitleFile').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(file)loadSubtitles(file);
};
async function loadSubtitles(file){
  if(!score||!$('tuner').hidden)return notify('请先在乐谱编辑页打开要填词的乐谱。');
  if(!/\.srt$/i.test(file.name)||file.size>2*1024*1024)return notify('请选择 2 MB 以内的 SRT 字幕。');
  const project=score;
  try{
    const cues=Subtitles.parse(Subtitles.decode(await file.arrayBuffer()));
    if(project!==score||$('modal').open||!$('tuner').hidden)return;
    const slots=Subtitles.targets(score,barTicks(score),ticksPerSec());
    if(!slots.length)throw Error('这份谱里没有可填的右手演唱音。');
    stop();
    modal('导入 SRT 歌词',true);
    $('body').innerHTML='<section class="subtitles">'+
      '<div class="srt-settings"><label>匹配方式 <select id="srtMode">'+
      '<option value="auto">自动 · 参考歌词和时间</option><option value="time">按字幕时间</option>'+
      '<option value="selected">首字对准选中的右手音</option></select></label>'+
      '<label id="srtOffsetBox" hidden>时间偏移（秒） <input id="srtOffset" type="number" step="0.1" value="0"></label></div>'+
      '<p id="srtHelp"></p><div id="srtList" class="srt-list"></div>'+
      '<div class="confirm"><span id="srtSummary" role="status"></span><div class="space"></div>'+
      '<button id="srtCancel" class="outline">取消</button><button id="srtApply" class="green">应用所选歌词</button></div></section>';
    const mode=$('srtMode'),offset=$('srtOffset'),list=$('srtList'),submit=$('srtApply');
    const from=slots.findIndex(s=>s.i===pos[0]&&s.k===pos[2]);
    mode.lastElementChild.disabled=pos[1]!==0||from<0||slots[from].note.tie;
    const selected=new Set();
    let rows=[];
    const summary=()=>{
      let hits=0,missing=0,changes=0;
      for(const row of rows){
        hits+=row.hits.length-row.missing;
        missing+=row.missing;
        if(selected.has(row))changes+=row.changes.length;
      }
      $('srtSummary').textContent='匹配 '+hits+' 字 · 未匹配 '+missing+' 字 · 将修改 '+changes+' 处';
      submit.disabled=!changes;
    };
    function preview(){
      list.replaceChildren();selected.clear();submit.disabled=true;
      $('srtOffsetBox').hidden=mode.value!=='time';
      try{
        const plan=Subtitles.align(cues,slots,{mode:mode.value,from,offset:mode.value==='time'?offset.valueAsNumber:0});
        rows=plan.rows;
        const hint=mode.value==='time'?'正数让歌词往后移，负数往前移。':
          mode.value==='selected'?'首字从第 '+(pos[0]+1)+' 小节右手第 '+(pos[2]+1)+' 个音开始。':
          '按 '+score.bpm+' BPM 匹配，时间偏移 '+plan.offset.toFixed(2)+' 秒'+
          (Math.abs(plan.tempo-1)>.001?'，字幕时间按 '+(plan.tempo*100).toFixed(1)+'% 换算':'')+'。';
        $('srtHelp').textContent=hint+' 每个字下方是对应的简谱音。跳过休止、延音和“不唱”的音，未匹配的字不会写入。可撤销。';
        rows.forEach(row=>{
          const el=document.createElement('label');
          el.className='srt-row';
          const check=document.createElement('input');
          check.type='checkbox';check.disabled=!row.changes.length;
          check.checked=!check.disabled&&!row.missing;
          if(check.checked)selected.add(row);
          check.onchange=()=>{if(check.checked)selected.add(row);else selected.delete(row);summary()};
          const info=document.createElement('span');
          info.className='srt-info';
          const first=row.hits.find(h=>h.slot)?.slot;
          info.textContent=fmtTime(row.start)+'　'+(first?'第 '+(first.i+1)+' 小节':'未匹配');
          const text=document.createElement('span');
          text.className='srt-words';
          for(const {word,slot} of row.hits){
            const chip=document.createElement('span'),pitch=document.createElement('small');
            chip.textContent=word;
            pitch.textContent=slot?label(slot.note.pitches[slot.note.voice]):'—';
            if(!slot)chip.className='missing';
            else{
              chip.title='第 '+(slot.i+1)+' 小节 · 右手第 '+(slot.k+1)+' 个音';
              if(slot.old!==word){
                chip.className='changed';
                if(slot.old){
                  const before=document.createElement('del');
                  before.textContent=slot.old;
                  chip.prepend(before);
                }
              }
            }
            chip.append(pitch);text.append(chip);
          }
          const status=document.createElement('span');
          status.className='srt-info';
          status.textContent=row.missing?'缺 '+row.missing+' 字，请核对':row.changes.length?'修改 '+row.changes.length+' 处':'一致';
          el.append(check,info,text,status);list.append(el);
        });
        list.scrollTop=0;summary();
      }catch(err){$('srtSummary').textContent=err.message}
    }
    mode.onchange=offset.oninput=preview;
    $('srtCancel').onclick=()=>$('modal').close();
    submit.onclick=()=>{
      if(project!==score||submit.disabled)return;
      const first=[...selected][0].changes[0].slot;
      $('modal').close();
      change(()=>Subtitles.apply(selected));
      select([first.i,0,first.k],true);
      notify('已应用所选歌词，可撤销。'+(score.recording?'请重新对齐录音。':''));
    };
    preview();
  }catch(err){notify(err.message)}
}
