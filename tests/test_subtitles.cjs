const test=require('node:test');
const assert=require('node:assert/strict');
const st=require('../web/subtitles');
const note=(lyric='',extras={})=>({lyric,ticks:480,pitches:[[3,0,0]],voice:0,...extras});
const slots=notes=>st.targets({bars:[{hands:[notes,[]]}]},480*notes.length,480);
const cue=(line,start,end)=>st.parse('1\n00:00:'+start+',000 --> 00:00:'+end+',000\n'+line);

test('subtitle encoding, multiline, punctuation, tags and timestamp validation',()=>{
  const s='\uFEFF1\r\n00:00:02.25 --> 00:00:03,500\r\n<i>山，</i>\r\n河！\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\n轻声';
  const rows=st.parse(st.decode(Buffer.from(s,'utf16le')));
  assert.equal(rows[0].start,2.25);
  assert.deepEqual(rows[0].words,['山','河']);
  assert.deepEqual(rows[1].words,['轻','声']);
  assert.throws(()=>st.parse('invalid'),/检查/);
  assert.throws(()=>cue('山','05','04'),/结束/);
  assert.throws(()=>cue('♪','05','06'),/没有/);
});

test('malformed block errors count skipped symbol-only blocks and missing cue numbers',()=>{
  const bad='00:00:00,000 --> 00:00:01,000\n♪\n\nbad\n示例';
  assert.throws(()=>st.parse(bad),/第 2 段/);
  assert.throws(()=>st.parse('1\n00:00:00,000 --> 00:00:01,000\n♪\n\n5\nbad\n示例'),/第 2 段/);
  assert.throws(()=>st.parse('bad\n示例'),/第 1 段/);
});

test('repeated spaces and tabs in SRT separators do not create empty blocks',()=>{
  const symbol='1\n00:00:00,000 --> 00:00:01,000\n♪';
  const text='2\n00:00:01,000 --> 00:00:02,000\n示例\n第二行';
  const bad='3\nbad\n示例';
  const expected=[{start:1,end:2,line:'示例 第二行',words:['示','例','第','二','行']}];
  for(const separator of ['\n \n \n \n','\n\t\n\t\n\t\n','\n \t\n\t \n  \n','\n\n \n\t\n']){
    for(const eol of ['\n','\r\n']){
      const input=symbol+separator+text;
      assert.deepEqual(st.parse(input.replace(/\n/g,eol)),expected);
      assert.throws(()=>st.parse((input+'\n\n'+bad).replace(/\n/g,eol)),/第 3 段/);
    }
  }
});

test('time mode skips a rest, unvoiced note, tie and the left hand',()=>{
  const notes=[note('前'),note('',{pitches:[]}),note('',{voice:-1}),note(),note('',{tie:true}),note()];
  const positions=slots(notes);
  const {rows}=st.align(cue('山河','03','06'),positions,{mode:'time'});
  assert.deepEqual(rows[0].hits.map(h=>h.slot.k),[3,5]);
  assert.equal(notes[3].lyric,'');
  st.apply(rows);
  assert.deepEqual(notes.map(n=>n.lyric),['前','','','山','','河']);
});

test('auto corrects an error even when the recording has a different intro',()=>{
  const notes=[...('白云飘动山错清风')].map(c=>note(c));
  const {rows,offset}=st.align(cue('山河清风','15','19'),slots(notes));
  assert.equal(offset,-11);
  assert.equal(rows[0].changes.length,1);
  st.apply(rows);
  assert.equal(notes[5].lyric,'河');
});
test('time separates repeated lines and selected mode anchors only the requested passage',()=>{
  const notes=Array.from('山河山河',c=>note(c));
  const positions=slots(notes);
  assert.equal(st.align(cue('山河','02','04'),positions).rows[0].hits[0].slot.k,2);
  const {rows}=st.align(cue('日月星','07','10'),positions,{mode:'selected',from:2});
  assert.equal(rows[0].hits[0].slot.k,2);
  assert.equal(rows[0].missing,1);
});
test('printed positions win over passing notes, multiple syllables remain grouped',()=>{
  const printed=()=>note('',{lyricBox:[10,15,30,30]});
  const notes=[printed(),note(),printed(),note('风雪')];
  const {rows}=st.align(cue('山河风雨','00','04'),slots(notes));
  st.apply(rows);
  assert.deepEqual(notes.map(n=>n.lyric),['山','','河','风雨']);
});
test('no match beyond the end, no accidental change to a tie',()=>{
  const notes=[note(),note('原',{tie:true})];
  const {rows}=st.align(cue('月','20','21'),slots(notes),{mode:'time'});
  assert.equal(rows[0].missing,1);
  st.apply(rows);
  assert.equal(notes[1].lyric,'原');
  assert.equal(st.align(cue('原','20','21'),slots(notes)).rows[0].missing,1);
});

test('separated phrase anchors recover both an offset and clock drift',()=>{
  const notes=Array.from({length:92},()=>note());
  const cues=['晨风','山花','晴空','云朵'].map((line,i)=>{
    notes[i*30].lyric=line[0];
    notes[i*30+1].lyric=i===2?'错':line[1];
    const start=7+31.2*i;
    return {words:[...line],start,end:start+2.08};
  });
  const plan=st.align(cues,slots(notes));
  assert.ok(Math.abs(plan.tempo-1/1.04)<1e-6);
  assert.deepEqual(plan.rows.map(row=>row.hits[1].slot.k),[1,31,61,91]);
  st.apply(plan.rows);
  assert.equal(notes[61].lyric,'空');
});
