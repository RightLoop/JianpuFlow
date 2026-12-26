// Shared by the editor, rendering worker and deterministic regression tests.
const Piano=(()=>{
  const presets={
    check:['校谱','kawai',0,'off','none',0,.8,100,100,100,0,0,0,0],
    natural:['自然钢琴','salamander',55,'auto','room',12,.8,90,74,95,0,0,0,12],
    pop:['流行伴奏','ydp',60,'auto','studio',15,1.2,65,75,90,0,-2,1,24],
    ballad:['抒情弹唱','salamander',75,'soft','studio',25,1.8,75,65,86,1,-1,-1,18],
    hall:['音乐厅','salamander',80,'auto','hall',32,2.5,95,80,100,0,-1,1,16]
  };
  const fields=['name','bank','feel','pedal','room','wet','decay','right','left','width','bass','mid','treble','compression'];
  const preset=id=>Object.fromEntries(fields.map((f,i)=>[f,presets[id][i]]));
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  function plan(events,options,mode,span,rate,from,end){
    const notes=events.filter(e=>e.end>from&&e.t<end&&(mode==='both'||(mode==='vocal'?e.vocal:e.h===(mode==='left'?1:0))))
      .sort((a,b)=>a.t-b.t||a.h-b.h||b.key-a.key);
    const result=[],peaks=new Map(),counts=new Map(),bass=new Map();
    for(const e of notes){
      const id=e.t*2+e.h;
      peaks.set(id,Math.max(peaks.get(id)??0,e.key));
      counts.set(e.t,(counts.get(e.t)||0)+1);
      if(e.h)bass.set(e.t,Math.min(bass.get(e.t)??128,e.key));
    }
    const changes=new Set();
    if(options.pedal!=='off'){
      let last=-Infinity,previous;
      for(const [t,key] of bass){
        if(t%span===0||key!==previous&&t-last>=Math.min(960,span/2)){
          changes.add(t);last=t;previous=key;
        }
      }
      for(let t=Math.floor(from/span)*span;t<end;t+=span)changes.add(t);
    }
    const boundaries=[...changes,end].sort((a,b)=>a-b);
    const following=new Map();
    for(let i=notes.length-1;i>=0;i--){
      const e=notes[i],id=e.t*2+e.h,tag=e.h*128+e.key;
      const accent=e.t%span===0?7:e.t%480===0?2:-4;
      const chord=counts.get(e.t);
      const delta=accent+(peaks.get(id)===e.key?2:-7)-Math.min(9,2*(chord-1))
        +3*Math.sin(e.t*.0019+e.key*.31)+(e.end===end?-5:0);
      const velocity=clamp(Math.round((e.h?74:84)+delta*options.feel/100),25,118);
      const start=Math.max(e.t,from);
      let release=e.end;
      // Sustain only to the next bass/harmony boundary, avoiding repeated-key overlap.
      if(options.pedal!=='off'&&mode!=='vocal'){
        const maxHold=options.pedal==='soft'?1.28:.64;
        const edge=boundaries.find(t=>t>=e.end)??end;
        if(e.end!==edge)release=Math.min(edge,e.end+maxHold*rate);
      }
      const finish=Math.min(end,release,following.get(tag)??end);
      following.set(tag,start);
      if(finish>start)result.push({key:e.key,h:e.h,velocity,at:(start-from)/rate,off:(finish-from)/rate});
    }
    return result.reverse();
  }
  function header(frames,sr,bits){
    const block=2*bits/8,bytes=block*frames;
    if(bytes>0xffffffff-36)throw Error('音频太长，请分段导出。');
    const a=new ArrayBuffer(44),d=new DataView(a);
    for(const [at,str] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
      [...str].forEach((c,i)=>d.setUint8(at+i,c.charCodeAt(0)));
    for(const [at,x] of [[4,bytes+36],[16,16],[24,sr],[28,sr*block],[40,bytes]])d.setUint32(at,x,true);
    for(const [at,x] of [[20,1],[22,2],[32,block],[34,bits]])d.setUint16(at,x,true);
    return a;
  }
  function pcm(left,right,bits){
    const n=bits/8,buf=new ArrayBuffer(left.length*2*n),d=new DataView(buf),peak=2**(bits-1)-1;
    let p=0;
    for(let i=0;i<left.length;i++)for(let c=0;c<2;c++){
      const x=Math.round(clamp(c?right[i]:left[i],-1,1)*peak);
      d.setInt16(p,x,true);if(n===3)d.setInt8(p+2,x>>16);p+=n;
    }
    return buf;
  }
  return {presets,preset,plan,header,pcm};
})();
if(typeof module!=='undefined')module.exports=Piano;
