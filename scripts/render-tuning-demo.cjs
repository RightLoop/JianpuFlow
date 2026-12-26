// Run with node scripts/render-tuning-demo.cjs. Only the public score is used.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dsp = require('../web/dsp');
const {timeline, validate} = require('../web/score');
const score = validate(require('../examples/paper-kite.json'));
const docs = path.resolve(__dirname, '../docs');
const ticksPerSec = score.bpm * 480 / 60;
const notes = timeline(score).events.filter(e => e.vocal && e.i < 2).map(e => ({
  key: e.key, start: e.t / ticksPerSec, end: e.end / ticksPerSec,
  word: score.bars[e.i].hands[0][e.k].lyric
}));
assert.equal(notes.map(n => n.word).join(''), '风筝越过屋顶追一阵春风');

const sr = 32000;
const source = dsp.demo(notes, sr);
const pitches = dsp.detect(source, sr);
const {ranges} = dsp.align(pitches, notes, {elastic: true});
const tuned = dsp.tune(source, sr, pitches, ranges, 0.70);
// Guard the example quoted on the page if the algorithm or score changes.
assert.equal(tuned.notes[0].cents, 66);
assert.equal(tuned.notes[0].after, 20);
const lead = ranges[0].start;
const duration = notes.at(-1).end;
for (const [name, pcm] of [['before', source], ['after', tuned.samples]]) {
  const segment = pcm.slice(Math.round(lead * sr), Math.round((lead + duration) * sr));
  fs.writeFileSync(path.join(docs, 'paper-kite-' + name + '.wav'), Buffer.from(dsp.wav(segment, sr)));
}

// The horizontal reference is the target pitch for each syllable. Show the
// measured pitch in cents relative to it, leaving note transitions unconnected.
function curve(frames, color) {
  const segments = notes.map(n => {
    const points = [];
    for (let i = 0; i < frames.length; i++) {
      const t = i * dsp.hop - lead;
      if (!frames[i] || t < n.start + .025 || t > n.end - .025) continue;
      const cents = (frames[i] - n.key) * 100;
      assert.ok(Math.abs(cents) < 100);
      points.push((640 * t / duration).toFixed(1) + ',' + (100 - cents).toFixed(1));
    }
    return '<polyline vector-effect="non-scaling-stroke" points="' + points.join(' ') + '"/>';
  });
  return '<g stroke="' + color + '">\n' + segments.join('\n') + '\n</g>';
}
const chart = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" preserveAspectRatio="none" fill="none" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round">',
  curve(pitches, '#c46429'), curve(tuned.after, '#286da3'), '</svg>'
];
fs.writeFileSync(path.join(docs, 'intonation.svg'), chart.join('\n') + '\n');
