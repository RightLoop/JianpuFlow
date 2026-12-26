import hashlib
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import soundfonts as sf


class SoundFontTest(unittest.TestCase):
    def test_only_catalog_banks(self):
        with self.assertRaises(ValueError):
            sf.piano_parts('../custom', [])
        with self.assertRaises(KeyError):
            sf.install('other')
        with self.assertRaises(ValueError):
            sf.piano_parts('salamander', [(60, 128)])

    def test_invalid_download_never_installs(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            bad = root/'download'
            bad.write_bytes(b'incomplete')
            sf.verify(bad, hashlib.sha256(b'incomplete').hexdigest())
            with patch.object(sf, 'CACHE', root/'cache'), patch.object(sf, 'FONTS', root/'fonts'), \
                    patch('urllib.request.urlopen', return_value=bad.open('rb')), \
                    patch('subprocess.run') as extract:
                with self.assertRaisesRegex(ValueError, '校验失败'):
                    sf.install('salamander')
                extract.assert_not_called()
                self.assertEqual(sf.installed(), [])
                self.assertFalse(any(sf.CACHE.iterdir()))

    @unittest.skipUnless('salamander' in sf.installed(), 'Requires the optional local FreePats bank')
    def test_subset_keeps_stereo_and_velocity_layers(self):
        pair = (60, 84)
        parts = sf.piano_parts('salamander', [pair, pair])
        self.assertEqual(len(parts[2:-1]), 2)
        self.assertEqual(len(sf.piano_parts('salamander', [pair, (60, 20)])[2:-1]), 4)
        head, silence, left, right, meta = parts
        self.assertEqual(left[1], right[1])
        self.assertNotEqual(left[0], right[0])
        size = len(silence) + left[1] + right[1]
        self.assertEqual(struct.unpack_from('<I', head, 88)[0], size)
        self.assertEqual(struct.unpack_from('<I', head, 4)[0], len(head)+size+len(meta)-8)
        first = meta.index(b'shdr') + 8
        records = [struct.unpack_from('<II', meta, offset+20)
                   for offset in range(first, len(meta)-46, 46)]
        self.assertEqual(sum(start != 0 for start, _ in records), 2)
        self.assertTrue(all(0 <= start < end <= size//2 for start, end in records))
