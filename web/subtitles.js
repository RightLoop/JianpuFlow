// Cue times guide assignment. Never change note duration, pitch or performance timing.
const Subtitles=(()=>{
  function decode(buffer){
    const b=new Uint8Array(buffer);
    const encoding=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
    try{return new TextDecoder(encoding,{fatal:true}).decode(b)}
    catch{return new TextDecoder('gb18030',{fatal:true}).decode(b)}
  }
  function tokens(text){
    return text.normalize('NFC').match(/[a-zA-Z]+(?:['’][a-zA-Z]+)*|[\p{L}\p{N}]\p{M}*/gu)||[];
  }
  function parse(text){
    const time=/^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/;
    function seconds(value){
      const m=time.exec(value);
      if(!m)throw Error('无法读取字幕时间，请检查 SRT 的时、分、秒和毫秒。');
      return +m[1]*3600 + +m[2]*60 + +m[3] + Number('0.'+m[4]);
    }
    const cues=[];
    for(const [index,block] of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n(?:[ \t]*\n)+/).entries()){
      const rows=block.trim().split('\n');
      if(/^\d+$/.test(rows[0].trim()))rows.shift();
      const m=rows.shift()?.trim().match(/^(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/);
      if(!m||rows.some(r=>r.includes('-->')))throw Error('无法读取第 '+(index+1)+' 段字幕，请检查 SRT 的时间行和空行。');
      const start=seconds(m[1]),end=seconds(m[2]);
      if(end<=start)throw Error('字幕结束时间必须晚于开始时间。');
      const line=rows.join(' ').replace(/<[^>]*>|\{\\[^}]*\}|&(?:nbsp|amp|lt|gt|quot);/gi,'').trim();
      const words=tokens(line);
      if(words.length)cues.push({start,end,line,words});
    }
    if(!cues.length)throw Error('字幕里没有可用的歌词。');
    return cues.sort((a,b)=>a.start-b.start);
  }

  function targets(score,span,rate){
    const list=[];
    score.bars.forEach((b,i)=>{
      let tick=0;
      for(const [k,note] of b.hands[0].entries()){
        if(tick<span&&note.pitches.length&&note.voice>=0&&(!note.tie||note.lyric)){
          const old=tokens(note.lyric);
          // Preserve an existing one-note/multiple-character grouping.
          for(let part=0;part<Math.max(1,old.length);part++){
            list.push({i,k,note,part,old:old[part]||'',at:(i*span+tick)/rate});
          }
        }
        tick+=note.ticks;
      }
    });
    return list;
  }

  // A monotone sequence match can skip unvoiced notes, missing text and whole
  // instrumental breaks. Long jumps need strong lyric evidence in auto mode.
  function align(cues,slots,{mode='auto',offset=0,from=0}={}){
    if(mode==='selected')slots=slots.slice(from);
    if(!slots.length)throw Error('没有可填的右手演唱音，请检查选中位置和“不唱”设置。');
    const chars=cues.flatMap((c,row)=>c.words.map((word,j)=>({
      word,row,first:j===0,start:c.start,end:c.end,at:c.start+(c.end-c.start)*j/c.words.length
    })));
    const m=chars.length,n=slots.length;
    if(!m||m>6000||m*n>8000000)throw Error('谱子或字幕太长，请分段导入。');
    if(!Number.isFinite(offset))throw Error('请输入有效的时间偏移。');
    const useText=mode==='auto'&&slots.some(s=>s.old);
    if(mode==='selected')offset=slots[0].at-chars[0].start;
    let tempo=1;
    const trace=new Uint8Array((m+1)*(n+1));
    function match(shift,findAnchors=false){
      let prev=new Float64Array(n+1),curr=prev.slice();
      for(let i=1;i<=m;i++){
        const c=chars[i-1],base=i*(n+1);
        curr[0]=3*i;
        for(let j=1;j<=n;j++){
          const slot=slots[j-1],t=(slot.at-shift)/tempo;
          // An SRT line specifies a phrase window, not equally spaced notes.
          // Favor its onset and allow rests and held notes inside the phrase.
          const outside=Math.max(c.start-t,t-c.end+.055,0);
          const timing=Math.min(1,Math.abs(t-c.at)*(c.first?1:.09))+outside*8;
          const equal=useText&&slot.old===c.word;
          let cost=equal?(findAnchors?Math.min(2.6,timing):timing)-4:timing;
          if(useText&&!equal)cost+=slot.old ? .65 : .85;
          if(mode==='auto'&&slot.note.lyricBox)cost-=.55;
          if(mode==='selected'&&i===1)cost=j===1?-10:Infinity;
          // A printed lyric on a tie can serve as an anchor, never a new onset.
          if(slot.note.tie&&!equal)cost=Infinity;
          const pair=prev[j-1]+cost,skip=curr[j-1],miss=prev[j]+3;
          const best=curr[j]=Math.min(pair,skip,miss);
          trace[base+j]=best===skip?1:best===pair?2:3;
        }
        [prev,curr]=[curr,prev];
      }
      const matched=Array(m).fill(null);
      for(let i=m,j=n;i>0&&j>0;){
        const step=trace[i*(n+1)+j];
        if(step===1)j--;
        else if(step===2)matched[--i]=slots[--j];
        else i--;
      }
      return matched;
    }
    let matched=match(offset,useText);
    if(useText){
      const anchors=[],onsets=[];
      matched.forEach((s,i)=>{
        if(s?.old===chars[i].word){
          const pair={score:s.at,sub:chars[i].at};
          anchors.push(pair);
          if(chars[i].first)onsets.push(pair);
        }
      });
      if(anchors.length>=3&&anchors.length>=m*.35){
        const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
        // Different recordings often drift over the song. Fit a clock ratio
        // from separated phrase onsets so one long held note cannot skew it.
        if(onsets.length>=4){
          const step=Math.ceil(onsets.length/64),ratios=[];
          for(let a=0;a<onsets.length;a+=step)for(let b=a+step;b<onsets.length;b+=step){
            const elapsed=onsets[b].sub-onsets[a].sub;
            if(elapsed>=5)ratios.push((onsets[b].score-onsets[a].score)/elapsed);
          }
          const ratio=median(ratios);
          if(ratio>=.65&&ratio<=1.5)tempo=ratio;
        }
        const times=onsets.length?onsets:anchors;
        offset=median(times.map(pair=>pair.score-pair.sub*tempo));
      }
      // Reapply the time constraint after calibration. An isolated common
      // character should never pull the lyric into a distant verse.
      matched=match(offset);
    }
    const rows=cues.map(c=>({...c,hits:[],changes:[],missing:0}));
    chars.forEach((c,i)=>{
      const slot=matched[i],row=rows[c.row];
      row.hits.push({word:c.word,slot});
      if(!slot)row.missing++;
      else if(slot.old!==c.word)row.changes.push({slot,word:c.word});
    });
    return {rows,offset,tempo};
  }
  function apply(rows){
    const edits=new Map();
    for(const row of rows)for(const {slot,word} of row.changes){
      if(!edits.has(slot.note))edits.set(slot.note,tokens(slot.note.lyric));
      edits.get(slot.note)[slot.part]=word;
    }
    for(const [note,parts] of edits)note.lyric=parts.join('');
  }
  return {decode,parse,targets,align,apply};
})();
if(typeof module!=='undefined')module.exports=Subtitles;
