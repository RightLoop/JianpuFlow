import json
import unittest
import xml.etree.ElementTree as ET

import mido

from recognize import ROOT, parse123, classify
import numpy as np


class RecognitionTests(unittest.TestCase):
    def test_melody(self):
        result=parse123("V:1\n0 3_ 4_ 5- | 1'--- |\nw:小/河流\nV:2\n0 0 0 0 |",0)
        row=result[0]['hands'][0]
        self.assertEqual([n['ticks'] for n in row],[480,240,240,960])
        self.assertEqual([n['lyric'] for n in row],['','小','','河'])
        self.assertEqual(result[1]['hands'][0][0]['pitches'],[[1,1,0]])

    def test_digit(self):
        self.assertEqual(classify(np.ones((34,10),np.uint8)),1)

    def test_triplet(self):
        result=parse123("V:1\n(3:3_ 4_ 5_) 6-- |",0)
        self.assertEqual([n['ticks'] for n in result[0]['hands'][0]],[160,160,160,1440])


OUT=ROOT/'output'
PROJECT=OUT/'score.jianpuflow'
if not PROJECT.exists():
    PROJECT=OUT/'score.sim2midi'


@unittest.skipUnless(PROJECT.exists() and all((OUT/('score.'+ext)).exists() for ext in ('mid','musicxml')),
                     'Local five-page fixture and exports not present')
class LocalRoundTrip(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.score=json.loads(PROJECT.read_text(encoding='utf8'))
        cls.mid=mido.MidiFile(OUT/'score.mid',charset='utf8')
        cls.xml=ET.parse(OUT/'score.musicxml')

    def test_local_score(self):
        s=self.score
        self.assertEqual(len(s['pages']),5)
        self.assertEqual((s['meter'],s['key'],s['bpm']),('4/4','C',63))
        self.assertEqual(len(s['bars']),68)
        self.assertFalse(s['warnings'])
        for b in s['bars']:
            for row in b['hands']:
                self.assertEqual(sum(n['ticks'] for n in row),1920)
        self.assertEqual(len(s['bars'][5]['hands'][1][0]['pitches']),4)
        self.assertEqual([n['ticks'] for n in s['bars'][28]['hands'][0]],[160]*12)
        self.assertEqual(len(s['bars'][-1]['hands'][0][-1]['pitches']),4)

    def test_midi_roundtrip(self):
        self.assertEqual(len(self.mid.tracks),3)
        self.assertEqual(self.mid.ticks_per_beat,480)
        for i,track in enumerate(self.mid.tracks[1:]):
            tick=0
            lyrics=[]
            active=set()
            started=[]
            for msg in track:
                tick+=msg.time
                if msg.type=='lyrics':
                    lyrics.append((tick,msg.text))
                if msg.type=='note_on':
                    self.assertEqual(msg.channel,i)
                    self.assertNotIn(msg.note,active)
                    active.add(msg.note)
                    started.append((tick,msg.note))
                if msg.type=='note_off':
                    active.remove(msg.note)
            self.assertFalse(active)
            self.assertEqual(tick,68*1920)
            expected=[]
            for j,b in enumerate(self.score['bars']):
                tick=j*1920
                for n in b['hands'][i]:
                    if n['lyric']:
                        expected.append((tick,n['lyric']))
                    tick+=n['ticks']
            self.assertEqual(lyrics,expected)
            if i==0:
                self.assertEqual(len(lyrics),333)
                # Five measures of intro and one eighth rest.
                self.assertEqual(lyrics[0][0],5*1920+240)
                self.assertNotIn((1920,72),started)
            else:
                self.assertEqual(len([t for t,p in started if t==9600]),4)

    def test_musicxml(self):
        self.assertEqual(len(self.xml.findall('part')),2)
        self.assertEqual(len(self.xml.findall('.//lyric')),333)
        measures=self.xml.findall('.//measure')
        self.assertEqual(len(measures),136)
        for measure in measures:
            self.assertEqual(sum(int(n.findtext('duration')) for n in measure.findall('note')
                                 if n.find('chord') is None),1920)
