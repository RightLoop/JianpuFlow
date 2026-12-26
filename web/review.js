// Recognition warnings persist in older projects as strings. Keep them intact
// and track their position and disposition independently from live beat checks.
const ScoreReview=(()=>{
  function init(score){
    if(!Array.isArray(score.warnings))score.warnings=[];
    const saved=score.reviews;
    score.reviews=score.warnings.map((message,index)=>{
      const match=/^第 \d+ 页第 (\d+) 小节 · 右手第 (\d+) 个音/.exec(message);
      const item=saved?.[index];
      const bar=match?Number(match[1])-1:null;
      const k=item&&Number.isInteger(item.k)?item.k:match?Number(match[2])-1:null;
      const state=['done','flagged'].includes(item?.state)?item.state:'pending';
      return {bar,k:score.bars[bar]?.hands[0][k]?k:-1,state};
    });
  }
  function track(score){
    // Follow the actual note through insertions. Editing its contents reopens
    // an accepted result, while unrelated changes leave it alone.
    const before=score.reviews.map(({bar,k})=>{
      const row=score.bars[bar]?.hands[0],note=row?.[k];
      return {row,note,value:JSON.stringify(note)};
    });
    return ()=>{
      before.forEach(({row,note,value},index)=>{
        if(!note)return;
        const item=score.reviews[index];
        item.k=row.indexOf(note);
        if(item.k<0||JSON.stringify(note)!==value)item.state='flagged';
      });
    };
  }
  function groups(score){
    const entries=[];
    score.reviews.forEach(({bar,k,state},index)=>{
      // Several reasons referring to the same glyph need only one decision.
      const label=score.warnings[index].replace(/^第 \d+ 页第 \d+ 小节 · 右手第 \d+ 个音，/,'').replace(/，请核对$/,'');
      let group=k>=0&&entries.find(e=>e.bar===bar&&e.k===k);
      if(!group){
        group={bar,k,state,ids:[],reasons:[]};
        entries.push(group);
      }
      group.ids.push(index);
      group.reasons.push(label);
    });
    return entries;
  }
  return {init,track,groups};
})();
if(typeof module!=='undefined')module.exports=ScoreReview;
