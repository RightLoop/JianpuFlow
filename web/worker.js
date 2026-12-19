let source,channels,rate,pitches;
self.onmessage=({data})=>{
  try {
    if(data.channels){
      channels=data.channels;
      source=VocalDSP.reference(channels);
      rate=data.sr;
      pitches=VocalDSP.detect(source,rate);
    }
    const match=data.ranges?{ranges:data.ranges}:data.options.words?
      WordMatch.align(VocalDSP,pitches,data.notes,data.options):VocalDSP.align(pitches,data.notes,data.options);
    const result=VocalDSP.tuneChannels(channels,rate,pitches,match.ranges,data.strength,source);
    const transfer=result.channels.map(c=>c.buffer);
    if(result.after!==pitches)transfer.push(result.after.buffer);
    self.postMessage({id:data.id,...result,pitches,shift:match.shift,begin:match.begin,end:match.end},transfer);
  } catch(err){self.postMessage({id:data.id,error:err.message})}
};
