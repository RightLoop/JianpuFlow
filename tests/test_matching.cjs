const {test}=require('node:test');
const assert=require('node:assert/strict');
const dsp=require('../web/dsp');
const {align,match}=require('../web/matching');
const score=s=>Array.from(s,(ch,i)=>({word:ch.trim(),key:64,start:i,end:i+1}));
const words=s=>Array.from(s,(word,i)=>({word,time:i+.2}));

test('aligns substitutions and insertions without rewriting lyrics',()=>{
  const notes=score('甲乙 丙丁戊');
  const r=match(notes,words('甲啊乙丙定戊'));
  assert.equal(r.exact,4);
  assert.equal(r.total,5);
  assert.deepEqual(r.hits.map(h=>h.i),[0,1,3,4,5]);
  assert.equal(r.hits[3].match,'different');
  assert.equal(notes[4].word,'丁');
});
test('interpolates missing words and preserves a melisma',()=>{
  const notes=score('甲 乙丙丁');
  const observed=words('甲乙丙丁');
  observed.splice(1,1);
  const f=new Float32Array(550).fill(55);
  const r=align(dsp,f,notes,{words:observed});
  assert.equal(r.ranges[1].match,'melisma');
  assert.equal(r.ranges[2].match,'missing');
  assert.ok(r.ranges[2].start>r.ranges[1].start&&r.ranges[2].start<r.ranges[3].start);
  assert.equal(r.shift,-9);
  assert.equal(align(dsp,f,notes,{words:observed,shift:0}).shift,0);
});
test('bypasses an extended instrumental passage and follows the next entry',()=>{
  const observed=words('甲乙丙');
  observed[2].time=16;
  const f=new Float32Array(1800).fill(55);
  const r=align(dsp,f,score('甲乙    丙'),{words:observed});
  assert.ok(r.ranges.slice(2,6).every(n=>n.bypass));
  assert.ok(Math.abs(r.ranges[6].start-16.09)<.001);
});
test('refuses unrelated text and mismatched starting selection',()=>{
  assert.throws(()=>match(score('甲乙丙'),words('丁戊己')),/歌词匹配较少/);
  assert.throws(()=>align(dsp,new Float32Array(500),score(' 甲乙'),{words:words('甲乙')}),/起始音/);
});
test('late recognition of a short syllable does not steal the following vowel',()=>{
  const notes=score('甲乙丙');
  notes[1].key=69;
  const f=new Float32Array(180).fill(64);
  f.fill(0,46,49);f.fill(69,49,68);f.fill(0,68,71);
  const observed=[.01,.4,.81].map((time,i)=>({word:notes[i].word,time}));
  const {ranges}=align(dsp,f,notes,{words:observed,shift:0,begin:.06,end:1.6});
  assert.ok(ranges[1].end<.79);
  assert.equal(dsp.measure(f,ranges[1]).cents,0);
  assert.ok(ranges.every((n,i)=>n.start>=(ranges[i-1]?.end??.06)-1e-6&&n.end>n.start&&n.end<=1.6));
});
test('sustain into an instrumental gap ends at the first break in voicing',()=>{
  const f=new Float32Array(900).fill(64);
  f.fill(0,350,600);
  const observed=words('甲乙');observed[1].time=6;
  const {ranges}=align(dsp,f,score('甲    乙'),{words:observed});
  assert.equal(ranges[0].end,3.5);
  assert.equal(ranges[1].start,3.5);
  assert.ok(ranges.slice(1,5).every(n=>n.bypass));
});
