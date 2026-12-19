const {test}=require('node:test');
const assert=require('node:assert/strict');
const dsp=require('../web/dsp');
const sr=24000;
const tune=[60,62,64,65,67,62,60].map((key,i)=>({key,start:i*.5,end:i*.5+.45}));
const samples=dsp.demo(tune,sr);
const f0=dsp.detect(samples,sr);

test('pitch tracker follows independent fixed sine and excludes silence',()=>{
  const x=Float32Array.from({length:sr},(_,i)=>i<sr/2?0:.3*Math.sin(2*Math.PI*220*i/sr));
  const f=dsp.detect(x,sr);
  assert.ok(f.slice(0,45).every(p=>!p));
  assert.ok(f.slice(55,95).every(p=>Math.abs(p-57)<.05));
  assert.throws(()=>dsp.align(new Float32Array(20),tune,{}),/稳定音高/);
});
test('voiced trim and octave matching tolerate pre-roll and transposition',()=>{
  const up=tune.map(n=>({...n,key:n.key+12}));
  const result=dsp.align(f0,up,{elastic:true});
  assert.equal(result.shift,-12);
  assert.ok(Math.abs(result.begin-.35)<.04);
  for(let i=0;i<tune.length;i++){
    assert.ok(Math.abs(result.ranges[i].start-.35-tune[i].start)<.06);
    assert.equal(result.ranges[i].key,tune[i].key);
  }
});
test('time warping finds an early note change, with section boundaries retained',()=>{
  const frames=Float32Array.from({length:101},(_,i)=>i<36?60:65);
  const targets=[{start:0,end:.5,key:60},{start:.5,end:1,key:65}];
  const result=dsp.align(frames,targets,{begin:0,end:1,shift:0,elastic:true});
  assert.ok(Math.abs(result.ranges[1].start-.36)<.03);
  assert.equal(result.ranges[0].end,result.ranges[1].start);
  assert.throws(()=>dsp.align(frames,targets,{begin:.8,end:.4}),/时间/);
});
test('measured output moves towards score, preserves samples outside selected voiced runs',()=>{
  const before=samples.slice();
  const {ranges}=dsp.align(f0,tune,{elastic:true});
  ranges[1].bypass=true;
  const r=dsp.tune(samples,sr,f0,ranges,.8);
  assert.deepEqual(before,samples);
  assert.equal(r.samples.length,samples.length);
  assert.deepEqual(r.samples.subarray(0,7000),samples.subarray(0,7000));
  assert.deepEqual(r.samples.subarray(sr*.9,sr*1.26),samples.subarray(sr*.9,sr*1.26));
  for(const n of r.notes.filter(n=>!n.bypass&&Math.abs(n.cents)>20)){
    assert.ok(n.safe);assert.ok(Number.isFinite(n.after));
    assert.ok(Math.abs(n.after)<Math.abs(n.cents)/2);
  }
});
test('zero strength, wrong target and low confidence retain original audio',()=>{
  const {ranges}=dsp.align(f0,tune,{elastic:false});
  assert.deepEqual(dsp.tune(samples,sr,f0,ranges,0).samples,samples);
  const wrong=ranges.map(n=>({...n,key:n.key+5}));
  assert.deepEqual(dsp.tune(samples,sr,f0,wrong,1).samples,samples);
  assert.equal(dsp.measure(new Float32Array(13),{start:0,end:.12,key:62}).safe,false);
});
test('mono PCM export includes correct rate, frame count, and bounded samples',()=>{
  const buf=dsp.wav([2,-2,0,.5],sr);
  assert.equal(buf.byteLength,52);
  const header=new DataView(buf);
  assert.equal(header.getUint32(24,true),sr);
  assert.equal(header.getUint32(40,true),8);
  assert.equal(header.getInt16(44,true),32767);
  assert.equal(header.getInt16(46,true),-32767);
});
test('stereo WAV uses frame sizes, little-endian interleaving and distinct channels',()=>{
  const left=Float32Array.of(1,0,-.25),right=Float32Array.of(-1,.5,0);
  const v=new DataView(dsp.wavChannels([left,right],48000));
  assert.equal(v.byteLength,56);
  assert.equal(v.getUint32(4,true),48);
  assert.equal(v.getUint16(22,true),2);
  assert.equal(v.getUint32(28,true),192000);
  assert.equal(v.getUint16(32,true),4);
  assert.equal(v.getUint32(40,true),12);
  assert.deepEqual(Array.from({length:6},(_,i)=>v.getInt16(44+i*2,true)),[32767,-32767,0,16384,-8192,0]);
  assert.throws(()=>dsp.wavChannels([left,right.slice(1)],sr),/等长/);
});
test('stereo pitch correction preserves balance, bypass and original channel data',()=>{
  const left=samples.slice(),right=left.map(x=>x*.5);
  const {ranges}=dsp.align(f0,tune,{elastic:true});
  ranges[1].bypass=true;
  const dry=dsp.tuneChannels([left,right],sr,f0,ranges,0);
  assert.deepEqual(dry.channels,[left,right]);
  const {channels:[l,r],notes}=dsp.tuneChannels([left,right],sr,f0,ranges,.7);
  assert.notDeepEqual(l,left);
  assert.deepEqual(r,l.map(x=>x*.5));
  assert.deepEqual(l.slice(.9*sr,1.26*sr),left.slice(.9*sr,1.26*sr));
  assert.deepEqual(left,samples);
  assert.deepEqual(right,samples.map(x=>x*.5));
  assert.ok(Math.abs(notes[0].after)<Math.abs(notes[0].cents));
});
test('opposite polarity and single-sided recordings remain audible without crosstalk',()=>{
  const silent=new Float32Array(samples.length);
  const inverse=samples.map(x=>-x);
  const {ranges}=dsp.align(f0,tune,{elastic:true});
  for(const input of [[samples,inverse],[silent,samples]]){
    const guide=dsp.reference(input);
    assert.equal(guide,samples);
    const {channels:[l,r]}=dsp.tuneChannels(input,sr,f0,ranges,.7);
    assert.notDeepEqual(r,input[1]);
    if(input[0]===silent)assert.deepEqual(l,silent);
    else assert.ok(l.every((v,i)=>v===-r[i]));
  }
});
test('different stereo waveforms follow one pitch grid and still sum to the mono render',()=>{
  const side=i=>.06*Math.sin(2*Math.PI*117*i/sr);
  const input=[samples.map((v,i)=>v+side(i)),samples.map((v,i)=>v-side(i))];
  const guide=dsp.reference(input);
  const {ranges}=dsp.align(f0,tune,{elastic:true});
  const stereo=dsp.tuneChannels(input,sr,f0,ranges,.7);
  const mono=dsp.tune(guide,sr,f0,ranges,.7);
  const [l,r]=stereo.channels;
  assert.notDeepEqual(l,r);
  assert.notDeepEqual(l,input[0]);
  assert.notDeepEqual(r,input[1]);
  assert.ok(mono.samples.every((v,i)=>Math.abs(v-(l[i]+r[i])/2)<1e-6));
});
