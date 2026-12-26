"""Round-trip the public score through the JS exporter and an independent MIDI reader."""
import io
import json
from pathlib import Path
import shutil
import subprocess
import unittest

import mido


ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / 'examples' / 'paper-kite.json'


@unittest.skipUnless(shutil.which('node'), 'Node.js required for MIDI export')
class PaperKiteMidiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.score = json.loads(SAMPLE.read_text(encoding='utf8'))
        data = subprocess.check_output([
            'node', '-e',
            "const fs = require('node:fs'); "
            "const {midi} = require('./web/score.js'); "
            "const score = JSON.parse(fs.readFileSync('examples/paper-kite.json', 'utf8')); "
            "process.stdout.write(Buffer.from(midi(score, 'both')));"
        ], cwd=ROOT)
        cls.mid = mido.MidiFile(file=io.BytesIO(data), charset='utf8')

    def test_track_layout(self):
        self.assertEqual(self.mid.type, 1)
        self.assertEqual(self.mid.ticks_per_beat, 480)
        self.assertEqual(len(self.mid.tracks), 3)
        self.assertEqual([track.name for track in self.mid.tracks],
                         [self.score['title'], 'Piano RH', 'Piano LH'])
        global_track = self.mid.tracks[0]
        self.assertTrue(all(msg.is_meta for msg in global_track))
        self.assertEqual([msg.tempo for msg in global_track if msg.type == 'set_tempo'],
                         [mido.bpm2tempo(96)])
        self.assertEqual([(msg.numerator, msg.denominator) for msg in global_track
                          if msg.type == 'time_signature'], [(4, 4)])

    def test_hand_notes_and_lyrics(self):
        self.assertEqual(len(self.mid.tracks), 3)
        for hand, count in enumerate((21, 16)):
            with self.subTest(hand=hand):
                expected_lyrics = []
                for bar_index, bar in enumerate(self.score['bars']):
                    tick = bar_index * 1920
                    for note in bar['hands'][hand]:
                        if note['lyric']:
                            expected_lyrics.append((tick, note['lyric']))
                        tick += note['ticks']
                    self.assertEqual(tick, (bar_index + 1) * 1920)

                track = self.mid.tracks[hand + 1]
                tick = started = 0
                lyrics = []
                active = set()
                for msg in track:
                    tick += msg.time
                    if not msg.is_meta:
                        self.assertEqual(msg.channel, hand)
                    if msg.type == 'lyrics':
                        lyrics.append((tick, msg.text))
                    elif msg.type == 'note_on' and msg.velocity > 0:
                        self.assertNotIn(msg.note, active)
                        active.add(msg.note)
                        started += 1
                    elif msg.type in ('note_off', 'note_on'):
                        self.assertIn(msg.note, active)
                        active.remove(msg.note)
                self.assertFalse(active)
                self.assertEqual(started, count)
                self.assertEqual(lyrics, expected_lyrics)
                self.assertEqual(len(lyrics), 21 if hand == 0 else 0)
                self.assertEqual(track[-1].type, 'end_of_track')
                self.assertEqual(tick, 7680)
                self.assertEqual([msg.program for msg in track if msg.type == 'program_change'],
                                 [0])
