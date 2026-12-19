let source,rate,pitches;
self.onmessage=({data})=>{
  try {
    if(data.source){
      source=data.source;
      rate=data.sr;
      pitches=VocalDSP.detect(source,rate);
    }
    const match=data.ranges?{ranges:data.ranges}:data.options.words?
      WordMatch.align(VocalDSP,pitches,data.notes,data.options):VocalDSP.align(pitches,data.notes,data.options);
    const {samples,notes,after}=VocalDSP.tune(source,rate,pitches,match.ranges,data.strength);
    self.postMessage({id:data.id,samples,notes,after,pitches,shift:match.shift,begin:match.begin,end:match.end},
      [samples.buffer,after.buffer].filter((buf,i)=>!i||buf!==pitches.buffer));
  } catch(err){self.postMessage({id:data.id,error:err.message})}
};
