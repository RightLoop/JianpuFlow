// Time is stored as integer ticks. Each measure starts on the shared beat grid.
const PPQ = 480;
const keys = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const scale = [0,0,2,4,5,7,9,11];
const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function tonic(s) {
  const k = s.key.replace('♭','b').replace('♯','#').replace(/^([b#])([A-G])$/,'$2$1');
  const offset = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[k[0]] ?? 0;
  return (offset + (k[1]==='#'?1:k[1]==='b'?-1:0)+12)%12;
}
function pitch(s,[d,o,a]) {
  return 60 + tonic(s) + scale[d] + o*12 + a;
}
function barTicks(s) {
  const [a,b] = s.meter.split('/').map(Number);
  return PPQ*4*a/b;
}
function validate(s) {
  if (s?.version!==1 || !Array.isArray(s.pages) || !s.bars?.length ||
      !/^\d{1,2}\/(2|4|8|16)$/.test(s.meter) || !(barTicks(s)>0) ||
      !Number.isFinite(s.bpm) || s.bpm<20 || s.bpm>320 ||
      typeof s.title!=='string' || typeof s.key!=='string' ||
      !s.pages.every(p=>/^data:image\/(png|jpeg);base64,/.test(p))) throw Error('无法读取工程信息');
  for(const b of s.bars) {
    if (!Array.isArray(b.hands)||b.hands.length!==2||!s.pages[b.page]) throw Error('工程缺少谱面');
    for(const row of b.hands) for(const n of row) {
      if (!Number.isInteger(n.ticks)||n.ticks<=0||n.ticks>PPQ*32||typeof n.lyric!=='string'||
          !Array.isArray(n.pitches)||!n.pitches.every(p=>p.length===3&&p.every(Number.isInteger)&&
          p[0]>=1&&p[0]<=7&&Math.abs(p[1])<=3&&Math.abs(p[2])<=1)) throw Error('音符数据有误');
    }
  }
  return s;
}
function timeline(s) {
  const span = barTicks(s);
  const events = [], lyrics = [], issues = [];
  for (let h=0; h<2; h++) {
    let previous = [];
    s.bars.forEach((b,i)=>{
      let t=i*span;
      const limit=t+span;
      for (const [k,n] of b.hands[h].entries()) {
        const end=Math.min(limit,t+n.ticks);
        if(n.lyric && t<limit) lyrics.push({t,text:n.lyric,h});
        const active=[];
        for(const [j,p] of n.pitches.entries()){
          const key=pitch(s,p);
          if(t>=limit||active.some(e=>e.key===key)) continue;
          const last=previous.find(e=>e.key===key && e.end===t);
          if(n.tie && last) {
            last.end=end;
            active.push(last);
          } else {
            if(n.tie) issues.push([i,h,'延音与前音不符']);
            const e={h,i,k,key,t,end,vocal:h===0 && j===n.voice};
            events.push(e);
            active.push(e);
          }
        }
        previous=active;
        t+=n.ticks;
      }
      if(t!==limit && (b.hands[h].length||b.box))
        issues.push([i,h,((t-i*span)/PPQ).toFixed(2)+' 拍']);
    });
  }
  return {events,lyrics,issues,length:s.bars.length*span};
}
function midi(s,mode='both') {
  const {events,lyrics,length}=timeline(s);
  const ascii=str=>Array.from(new TextEncoder().encode(str));
  const be=(v,n)=>Array.from({length:n},(_,i)=>(v>>>(8*(n-1-i)))&255);
  const variable=v=>{
    const arr=[v&127];
    while((v>>>=7)) arr.unshift(128|(v&127));
    return arr;
  };
  function meta(type,value) {
    const buf=ascii(value);
    return [255,type,...variable(buf.length),...buf];
  }
  const tracks=[];
  function track(name,rows) {
    const bytes=[0,...meta(3,name)];
    let t=0;
    for(const [tick,priority,data] of rows.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
      bytes.push(...variable(tick-t),...data);
      t=tick;
    }
    bytes.push(...variable(length-t),255,47,0);
    tracks.push([...ascii('MTrk'),...be(bytes.length,4),...bytes]);
  }
  const [num,den]=s.meter.split('/').map(Number);
  track(s.title,[[0,0,[255,81,3,...be(Math.round(60000000/s.bpm),3)]],
    [0,1,[255,88,4,num,Math.log2(den),24,8]]]);
  for(const h of mode==='both'?[0,1]:[mode==='left'?1:0]){
    const rows=[[0,-1,[192+h,0]]];
    for(const e of events.filter(e=>e.h===h && (mode!=='vocal'||e.vocal))){
      rows.push([e.t,2,[144+h,e.key,h?66:88]],[e.end,0,[128+h,e.key,0]]);
    }
    for(const l of lyrics.filter(l=>l.h===h)) rows.push([l.t,1,meta(5,l.text)]);
    track(mode==='vocal'?'Vocal':h?'Piano LH':'Piano RH',rows);
  }
  return Uint8Array.from([...ascii('MThd'),0,0,0,6,0,1,...be(tracks.length,2),...be(PPQ,2),...tracks.flat()]);
}

function musicXML(s) {
  const [beats,unit]=s.meter.split('/');
  const names=['Piano RH','Piano LH'];
  const parts=names.map((name,h)=>{
    let html='<part id="P'+h+'">';
    const seq=s.bars.flatMap(b=>b.hands[h]);
    let ix=0;
    s.bars.forEach((b,i)=>{
      html+='<measure number="'+(i+1)+'">';
      if(i===0) {
        html+='<attributes><divisions>480</divisions><time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time><clef>'+
          (h?'<sign>F</sign><line>4</line>':'<sign>G</sign><line>2</line>')+'</clef></attributes><sound tempo="'+s.bpm+'"/>';
      }
      if (!b.hands[h].length) html+='<note><rest measure="yes"/><duration>'+barTicks(s)+'</duration></note>';
      for(const n of b.hands[h]) {
        const chord=n.pitches.length?n.pitches:[null];
        chord.forEach((p,j)=>{
          let name='<rest/>', ties=[];
          if(p) {
            const key=pitch(s,p);
            const pc=key%12, step='CCDDEFFGGAAB'[pc];
            name='<pitch><step>'+step+'</step><alter>'+([1,3,6,8,10].includes(pc)?1:0)+'</alter><octave>'+(Math.floor(key/12)-1)+'</octave></pitch>';
            const same=a=>a?.pitches.some(v=>pitch(s,v)===key);
            if(n.tie&&same(seq[ix-1])) ties.push('stop');
            if(seq[ix+1]?.tie&&same(seq[ix+1])) ties.push('start');
          }
          html+='<note>'+(j?'<chord/>':'')+name+'<duration>'+n.ticks+'</duration>';
          html+=ties.map(t=>'<tie type="'+t+'"/>').join('');
          if(n.ticks===160) html+='<type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
          if(ties.length) html+='<notations>'+ties.map(t=>'<tied type="'+t+'"/>').join('')+'</notations>';
          if(n.lyric&&j===n.voice) html+='<lyric><text>'+escapeText(n.lyric)+'</text></lyric>';
          html+='</note>';
        });
        ix++;
      }
      html+='</measure>';
    });
    return html+'</part>';
  });
  return '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>'+escapeText(s.title)+'</work-title></work><part-list>'+
    names.map((n,h)=>'<score-part id="P'+h+'"><part-name>'+n+'</part-name></score-part>').join('')+'</part-list>'+parts.join('')+'</score-partwise>';
}
if(typeof module!=='undefined') module.exports={validate,timeline,midi,musicXML,pitch,barTicks};
