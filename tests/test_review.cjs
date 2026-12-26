const test=require('node:test');
const assert=require('node:assert/strict');
const Review=require('../web/review');

function project(){
  const label='第 1 页第 1 小节 · 右手第 2 个音，';
  const score={
    warnings:[label+'延音下有歌词，请核对',label+'已按原图逐字补读，请核对','第 2 页需检查'],
    bars:[{hands:[[{lyric:'山'},{lyric:'林'}],[]]}]
  };
  Review.init(score);
  return score;
}
test('old recognition messages are grouped by note and general warnings remain reviewable',()=>{
  const score=project();
  const groups=Review.groups(score);
  assert.equal(groups.length,2);
  assert.deepEqual(groups[0].ids,[0,1]);
  assert.equal(groups[1].k,-1);
  assert.equal(groups[0].state,'pending');
});
test('review persists through save and load, unrelated changes and note insertion',()=>{
  const score=project();
  score.reviews.forEach(item=>item.state='done');
  const finish=Review.track(score);
  score.bars[0].hands[0].unshift({lyric:''});
  finish();
  const copy=JSON.parse(JSON.stringify(score));
  Review.init(copy);
  assert.equal(Review.groups(copy)[0].k,2);
  assert.ok(copy.reviews.every(r=>r.state==='done'));
  const changed=Review.track(copy);
  copy.bars[0].hands[0][2].lyric='川';
  changed();
  assert.deepEqual(copy.reviews.map(r=>r.state),['flagged','flagged','done']);
});
test('deleting the reviewed note never transfers acceptance to its neighbor',()=>{
  const score=project();
  score.reviews[0].state='done';
  const finish=Review.track(score);
  score.bars[0].hands[0].splice(1,1,{lyric:'雨'});
  finish();
  Review.init(score);
  assert.equal(score.reviews[0].k,-1);
  assert.equal(score.reviews[0].state,'flagged');
});
