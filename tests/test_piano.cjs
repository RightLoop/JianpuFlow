const test=require('node:test');
const assert=require('node:assert/strict');
const {plan,preset,header,pcm}=require('../web/piano.js');

const events=[
  {h:0,key:60,t:0,end:240,vocal:true},
  {h:0,key:64,t:0,end:240},
  {h:1,key:36,t:0,end:480},
  {h:0,key:60,t:360,end:480},
  {h:1,key:41,t:960,end:1200}
];
const notes=(style,mode='both',from=0,end=1920)=>
  plan(events,preset(style),mode,1920,480,from,end);

test('presets are independent and accents preserve the upper note of a chord',()=>{
  const original=structuredClone(events);
  const opts=preset('natural');
  opts.right=0;
  assert.equal(preset('natural').bank,'salamander');
  assert.ok(preset('natural').right>0);
  const full=notes('natural');
  assert.deepEqual(full,notes('natural'));
  assert.ok(full[0].velocity>full[1].velocity);
  assert.ok(full[0].velocity>full[2].velocity);
  assert.deepEqual(events,original);
});

test('pedal respects repeat attacks, changing bass and the playback boundary',()=>{
  assert.equal(notes('check')[0].off,.5);
  const full=notes('ballad');
  assert.equal(full[1].off,.75);
  assert.equal(full[2].off,2);
  assert.equal(full[3].off,2);
  assert.equal(notes('ballad','both',0,600)[3].off,1.25);
  assert.equal(notes('ballad','vocal')[0].off,.5);
});

test('seeking into a held note starts at zero and respects the selected hand',()=>{
  const left=notes('check','left',240);
  assert.deepEqual(left.map(n=>[n.key,n.at,n.off]),[[36,0,.5],[41,1.5,2]]);
  assert.deepEqual(notes('check','right',240).map(n=>n.key),[60]);
  assert.equal(notes('check','vocal',240).length,0);
});

test('stereo WAV header and signed little endian interleaving at both bit depths',()=>{
  for(const [sr,bits] of [[44100,16],[48000,24]]){
    const data=Buffer.from(pcm([1.1,0],[-1.1,.5],bits));
    const h=Buffer.from(header(2,sr,bits));
    assert.equal(h.toString('ascii',0,4),'RIFF');
    assert.equal(h.readUInt32LE(4),36+data.length);
    assert.equal(h.readUInt16LE(22),2);
    assert.equal(h.readUInt32LE(24),sr);
    assert.equal(h.readUInt16LE(34),bits);
    assert.equal(h.readUInt32LE(40),data.length);
    const peak=2**(bits-1)-1;
    assert.deepEqual([0,1,2,3].map(i=>data.readIntLE(i*bits/8,bits/8)),[peak,-peak,0,(peak+1)/2]);
  }
  assert.throws(()=>header(1e9,48000,24),/太长/);
});
