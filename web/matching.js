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
  // CTC can place a consonant inside the preceding vowel. Search neighbouring
  // boundaries jointly so two syllables cannot claim the same voiced frames.
  function refine(dsp,f0,ranges,begin,end){
    const {hop,measure}=dsp;
    const frame=t=>Math.round(t/hop);
    const cost=(note,start,stop)=>{
      const duration=stop-start;
      if(duration<Math.min(.15,note.end-note.start-.0001))return Infinity;
      const {safe,cents}=measure(f0,{...note,start,end:stop});
      let count=0,outliers=0;
      for(let j=frame(start);j<frame(stop);j++)if(f0[j]){
        count++;
        if(Math.abs(f0[j]-note.key-cents/100)>1.65)outliers++;
      }
      // Prefer continuous vowels and plausible pitch, without pulling an
      // entire syllable over to a better in-tune neighbour.
      return (safe?0:1.15)+Math.min(1.8,Math.abs(cents??500)/240)+
        Math.min(2,outliers*.15)+Math.max(0,12-count)*.1+Math.max(0,.22-duration)*6;
    };
    const active=ranges.map(n=>n.match==='exact'||n.match==='different'||n.match==='missing');
    const shaky=ranges.map((n,i)=>{
      const m=measure(f0,n);
      return active[i]&&(!m.safe||Math.abs(m.cents)>250||n.end-n.start<.2||n.match==='missing');
    });
    let layer=[{sum:0,at:begin}];
    for(let i=0;i<ranges.length;i++){
      const note=ranges[i],prev=ranges[i-1];
      const joined=prev&&Math.abs(prev.end-note.start)<.055;
      const movable=active[i]&&(shaky[i]||shaky[i-1])&&(!prev||active[i-1]);
      const candidates=[];
      for(let k=movable?-14:0;k<=(movable?14:0);k++){
        const at=note.start+k*.02;
        if(at<begin||at>=end||(!joined&&prev&&at<prev.end))continue;
        const j=frame(at);
        const cut=f0[j-1]&&f0[j]&&Math.abs(f0[j]-f0[j-1])<.75 ? .6 : 0;
        let best=Infinity,parent;
        for(const p of layer){
          const score=p.sum+(joined&&active[i-1]?cost(prev,p.at,at):0);
          if(score<best){best=score;parent=p}
        }
        const tail=active[i]&&(!ranges[i+1]||ranges[i+1].start-note.end>=.055)?
          cost(note,at,note.end):0;
        if(Number.isFinite(best+tail))candidates.push({at,parent,sum:best+tail+cut+(k/10)**2,joined});
      }
      if(!candidates.length)return;
      layer=candidates;
    }
    let best=layer.reduce((a,b)=>a.sum<=b.sum?a:b);
    for(let i=ranges.length-1;i>=0;i--,best=best.parent){
      if(ranges[i].start===best.at)continue;
      ranges[i].start=best.at;
      if(best.joined)ranges[i-1].end=best.at;
    }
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
    const boundaries=hits.map(h=>Math.max(opts.begin??0,h.at+.09));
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
    const coarse=ranges.map(n=>dsp.measure(f0,n));
    refine(dsp,f0,ranges,opts.begin??0,opts.end??endTime);
    // A held final vowel can continue into the printed accompaniment.
    // Stop at the first gap or pitch break, never cross the next lyric.
    for(let i=1;i<ranges.length;i++){
      const n=ranges[i],prev=ranges[i-1];
      if(n.match==='instrumental'&&prev.match!=='instrumental'){
        let j=Math.round(prev.end/hop);
        const pitch=f0[j-1];
        if(!pitch||Math.abs(pitch-prev.key)>2)continue;
        let limit=i+1;
        while(ranges[limit]?.match==='instrumental')limit++;
        const end=ranges[limit-1].end;
        while(j*hop<end-.1&&f0[j]&&Math.abs(f0[j]-pitch)<2)j++;
        if(j*hop<prev.end+.1)continue;
        const old=prev.end;
        prev.end=j*hop;
        const remap=t=>prev.end+(t-old)*(end-prev.end)/(end-old);
        for(let k=i;k<limit;k++){
          ranges[k].start=remap(ranges[k].start);
          ranges[k].end=remap(ranges[k].end);
        }
      }else if(n.match==='melisma'&&n.key===prev.key&&ranges[i+1]?.match==='melisma'){
        // A breath between identical pitches often starts the following note.
        const next=ranges[i+1];
        let j=Math.round(n.start/hop);
        const left=Math.max(prev.start+.1,n.start-.8);
        while(j*hop>left&&f0[j])j--;
        const right=j;
        while(j*hop>left&&!f0[j])j--;
        let resume=right;
        while(resume*hop<n.end-.06&&!f0[resume])resume++;
        if((resume-j)*hop>.1&&f0[resume]&&Math.abs(f0[resume]-next.key)<1.5){
          prev.end=n.start=(j+1)*hop;
          n.end=next.start=resume*hop;
        }
      }
    }
    // If moving a boundary rescued an unstable pitch, require a continuous
    // vowel before making a large correction. A transient on its own can
    // otherwise look like a very short, stable note in the wrong register.
    ranges.forEach((n,i)=>{
      if(n.bypass||!n.word)return;
      const {safe,cents}=dsp.measure(f0,n);
      if(!safe||Math.abs(cents)<180)return;
      const frames=f0.subarray(Math.round(n.start/hop),Math.round(n.end/hop));
      const voiced=frames.filter(Boolean);
      const support=voiced.filter(p=>Math.abs(p-n.key-cents/100)<1.5).length;
      if(support<voiced.length*.45||(!coarse[i].safe&&
        (support<10||Math.abs(coarse[i].cents-cents)>350)))n.bypass=true;
    });
    return {ranges,shift,exact,total,begin:ranges[0].start,end:ranges.at(-1).end};
  }
  return {align,match};
})();
if(typeof module!=='undefined')module.exports=WordMatch;
