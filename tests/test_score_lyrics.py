import unittest
from unittest.mock import patch

import numpy as np

from recognize import event, parse123
from score_lyrics import assign_lines, lyric_cells, melody_lines


class PrintedLyricsTest(unittest.TestCase):
    def test_verse_markers_and_empty_rows(self):
        text = "V:1\n1 2 | $\nV:2\n3 4 |\nw:干扰\nV:1\n1 2 3 |\nw:<2> 花 / 开"
        self.assertEqual(melody_lines(text), ['', '花/开'])
        self.assertEqual([n['lyric'] for n in parse123(text, 0)[1]['hands'][0]], ['花', '', '开'])

    @patch('score_lyrics.read_cells', return_value=['雨', ''])
    def test_missing_text_never_consumes_next_row(self, read):
        rows = []
        for i in range(2):
            notes = [event([[1, 0, 0]], 480, x) for x in [50, 100]]
            rows.append(({id(n):(i+1,k+1) for k,n in enumerate(notes)}, [(n, None, 1) for n in notes], notes))
        warnings = []
        assign_lines(rows, ['', '花开'], 0, warnings)
        self.assertEqual([n['lyric'] for _, _, notes in rows for n in notes], ['雨', '', '花', '开'])
        self.assertEqual(len(warnings), 1)

    def test_caption_position_and_tied_word(self):
        image = np.full((250, 360, 3), 255, np.uint8)
        notes = [event([[1, 0, 0]], 480, x) for x in (45, 120, 195, 270)]
        notes[-1]['tie'] = True
        for x in (45, 195, 270):
            image[122:154, x-9:x+24] = [40, 100, 245]
        cells = lyric_cells(image, 0, 34, notes, False)
        warnings = []
        positions = {id(n):(1,k+1) for k,n in enumerate(notes)}
        assign_lines([(positions, cells, notes)], ['山/河风'], 0, warnings)
        self.assertEqual([n['lyric'] for n in notes], ['山', '', '河', '风'])
        self.assertEqual(notes[-1]['lyricBox'], [261, 122, 33, 32])
        self.assertTrue(notes[-1]['tie'])
        self.assertIn('延音', warnings[0])
