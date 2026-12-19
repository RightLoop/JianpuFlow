const {test}=require('node:test');
const assert=require('node:assert/strict');
const {midi,timeline,musicXML,pitch,validate}=require('../web/score');
const note=(d,ticks,lyric='',tie=false)=>({pitches:d.map(v=>[v,0,0]),ticks,lyric,tie,voice:0});
function fixture() {
  return {version:1,title:'A & B',key:'C',meter:'4/4',bpm:90,pages:['data:image/png;base64,'],
    bars:[
      {page:0,hands:[Array.from({length:8},(_,i)=>note([1],240,i===0?'风':'')),[note([1,3,5],1920)]]},
      {page:0,hands:[[note([1],960,'',true),note([],480),note([2],480,'来')],[note([4],1920)]]}
    ]};
}
test('independent hands, chord and cross-bar tie',()=>{
  const s=validate(fixture());
  const {events,lyrics,length,issues}=timeline(s);
  assert.equal(length,3840);
  assert.deepEqual(issues,[]);
  assert.equal(events.filter(n=>n.t===0).length,4);
  assert.equal(events.find(n=>n.t===1680).end,2880);
  assert.deepEqual(lyrics.map(l=>l.t),[0,3360]);
  assert.deepEqual(events.filter(n=>n.h===1).map(n=>n.key),[60,64,67,65]);
  assert.equal(pitch({...s,key:'bB'},[1,-1,1]),59);
});
test('short bar flagged without shifting the next bar',()=>{
  const s=fixture();s.bars[0].hands[1][0].ticks=480;
  const t=timeline(s);
  assert.equal(t.issues.length,1);
  assert.equal(t.events.find(n=>n.key===65).t,1920);
});
test('UTF-8 lyric, track separation, MusicXML escaping and ties',()=>{
  const s=fixture();
  assert.equal(Buffer.from(midi(s)).readUInt16BE(10),3);
  assert.equal(Buffer.from(midi(s,'left')).readUInt16BE(10),2);
  assert.ok(Buffer.from(midi(s,'right')).includes(Buffer.from('风')));
  assert.ok(!Buffer.from(midi(s,'left')).includes(Buffer.from('风')));
  assert.match(musicXML(s),/A &amp; B/);
  assert.match(musicXML(s),/<tie type="start"/);
  assert.equal(musicXML(s).match(/<chord\/>/g).length,2);
});
test('invalid durations and non-image page sources rejected',()=>{
  const s=fixture();s.bars[0].hands[0][0].ticks=-1;
  assert.throws(()=>validate(s));
  assert.throws(()=>validate({...fixture(),pages:['https://example.org/']}));
});
