// Map recognized Mandarin syllables to score notes. Timestamps constrain
// positions only. The score owns the lyrics and the sung target pitches.
const WordMatch=(()=>{
  const clean=t=>String(t??'').replace(/[\s\p{P}]/gu,'');
  function match(notes,words){
    const rows=notes.flatMap((n,i)=>clean(n.word)?[i]:[]);
    const m=rows.length,n=words.length;
    if(!m||!n||m*n>8000000)throw Error('请检查歌词、演唱选区和录音长度');
    const edit=Array.from({length:m+1},()=>new Uint16Array(n+1));
    for(let i=0;i<=m;i++)edit[i][0]=i;
    for(let j=0;j<=n;j++)edit[0][j]=j;
    const equal=(i,j)=>clean(notes[rows[i-1]].word)===clean(words[j-1].word);
    for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)
      edit[i][j]=Math.min(edit[i-1][j-1]+(equal(i,j)?0:1),1+Math.min(edit[i-1][j],edit[i][j-1]));
    const hits=[];
    let i=m,j=n,exact=0;
    while(i||j){
      if(i&&j&&edit[i][j]===edit[i-1][j-1]+(equal(i,j)?0:1)){
        const same=equal(i,j);
        if(same)exact++;
        hits.unshift({i:rows[i-1],at:words[j-1].time,match:same?'exact':'different'});
        i--;j--;
      }else if(i&&edit[i][j]===edit[i-1][j]+1){
        hits.unshift({i:rows[--i],match:'missing'});
      }else j--;
    }
    if(exact/Math.max(m,n)<.55)throw Error('歌词匹配较少，请确认首尾字、录音范围和段落');
    return {hits,exact,total:m};
  }
  function align(dsp,f0,notes,opts){
    const {hop,median}=dsp, endTime=f0.length*hop;
    const {hits,exact,total}=match(notes,opts.words.filter(w=>w.time>=(opts.begin??0)-.12&&w.time<(opts.end??endTime)));
    if(hits[0].i!==0)throw Error('请选择有歌词的起始音');
    const first=hits.find(h=>h.at!=null),last=hits.findLast(h=>h.at!=null);
    const scale=(last.at-first.at)/(notes[last.i].start-notes[first.i].start)||1;
    // Interpolate isolated dropped syllables. Don't bridge instrumental breaks.
    for(let k=0;k<hits.length;k++){
      const h=hits[k];if(h.at!=null)continue;
      const prev=hits[k-1],next=hits.slice(k+1).find(hit=>hit.at!=null);
      if(prev&&next){
        h.at=prev.at+(next.at-prev.at)*(notes[h.i].start-notes[prev.i].start)/
          (notes[next.i].start-notes[prev.i].start);
      }else{
        const near=prev||next;
        h.at=near.at+scale*(notes[h.i].start-notes[near.i].start);
      }
    }
    // The decoder marks acoustic tokens slightly before the stable vowel.
    const boundaries=hits.map(h=>Math.max(0,h.at+.09));
    const ranges=notes.map(n=>({...n,match:'instrumental'}));
    for(let k=0;k<hits.length;k++){
      const hit=hits[k],from=hit.i,to=hits[k+1]?.i??notes.length;
      const start=boundaries[k],next=boundaries[k+1]??Math.min(endTime,opts.end??endTime);
      const empty=to-from-1;
      // One lyric may span several notes. Long unlabelled keyboard patterns
      // between phrases are accompaniment and may not become voice targets.
      const voiceEnd=empty>=4?from+1:to;
      const nominal=(notes[voiceEnd-1].end-notes[from].start)*scale;
      const finish=Math.min(next,start+Math.max(.18,nominal*1.45+.12));
      let stop=finish;
      while(stop>start+.10 && !f0[Math.floor(stop/hop)-1])stop-=hop;
      stop=Math.min(finish,stop+.045);
      for(let j=from;j<to;j++){
        const active=j<voiceEnd;
        const left=active?start:stop,right=active?stop:next;
        const lo=active?from:voiceEnd,hi=active?voiceEnd:to;
        const span=notes[hi-1].end-notes[lo].start;
        const project=t=>left+(t-notes[lo].start)/span*(right-left);
        Object.assign(ranges[j],{start:project(notes[j].start),end:project(notes[j].end),
          match:!active?'instrumental':j===from?hit.match:'melisma',bypass:!active});
      }
    }
    if(ranges.some(n=>n.start<0||n.end<=n.start||n.end>endTime+.001))
      throw Error('找不到可靠的音符边界，请检查录音首尾和选区');
    const offsets=ranges.filter(n=>!n.bypass).map(n=>{
      const voiced=Array.from(f0.subarray(Math.round(n.start/hop),Math.round(n.end/hop))).filter(Boolean);
      return voiced.length>=5?median(voiced)-n.key:null;
    }).filter(Number.isFinite);
    if(offsets.length<1)throw Error('匹配段落中未找到歌声');
    // Find the densest semitone cluster; isolated missed high notes should
    // not move every other phrase into another key.
    let shift=0,best=-1;
    for(let k=-24;k<=24;k++){
      const vote=offsets.reduce((v,d)=>v+Math.exp(-((d-k)**2)/.85),0);
      if(vote>best){best=vote;shift=k}
    }
    shift=opts.shift??shift;
    for(const n of ranges)n.key+=shift;
    return {ranges,shift,exact,total,begin:ranges[0].start,end:ranges.at(-1).end};
  }
  return {align,match};
})();
if(typeof module!=='undefined')module.exports=WordMatch;
