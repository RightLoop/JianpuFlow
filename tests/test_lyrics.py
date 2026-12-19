import unittest

import numpy as np

from lyrics import decode, features


class LyricsTest(unittest.TestCase):
    def test_ctc_repeats_and_partial_tokens(self):
        tokens = {1: '▁ƎĽĥ', 2: '▁Ǝ', 3: 'Ľĥ'}
        self.assertEqual(decode([0, 1, 1, 0, 2, 3], tokens),
                         [{'time': .04, 'word': '的'}, {'time': .16, 'word': '的'}])
        self.assertEqual(decode([0, 0], tokens), [])

    def test_silent_frames_are_finite(self):
        matrix = features(np.zeros(16000, dtype='f'))
        self.assertEqual(matrix.shape, (100, 80))
        self.assertTrue(np.isfinite(matrix).all())
