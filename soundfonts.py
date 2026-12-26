"""Install only pinned FreePats piano banks. No private score data is sent."""
import hashlib
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parent / '.local'
FONTS = ROOT / 'soundfonts'
CACHE = ROOT / 'piano'
URL = 'https://freepats.zenvoid.org/Piano/'
BANKS = {
    'salamander': ('SalamanderGrandPiano/SalamanderGrandPiano-SF2-V3+20200602.tar.xz',
                   'SalamanderGrandPiano-V3+20200602.sf2',
                   '15edb061d7ba60d58332f72dba8f8ce40988048cc703f935e6320f37d650e213'),
    'kawai': ('UprightPianoKW/UprightPianoKW-SF2-20220221.7z',
              'UprightPianoKW-20220221.sf2',
              '17c084c6e4205233dc49b34e4bc44a9b2d7c7a2c02b04729ecda77079b07c826'),
    'ydp': ('YDP-GrandPiano/YDP-GrandPiano-SF2-20160804.tar.bz2',
            'YDP-GrandPiano-20160804.sf2',
            'd243dc3e182a60df2a16e92828c1821cf3eb5748b45e2e2bdcfa9cf7af056026'),
}


def installed():
    return [key for key in BANKS if (FONTS / (key + '.sf2')).is_file()]


def piano_parts(bank, pairs):
    """Stream a view of the pinned Salamander SF2. Keep its stereo links,
    tuning and zones, substituting a short silent sample for unused layers.
    The full bank exceeds 1 GiB. The other, much smaller banks stay intact.
    """
    if bank not in BANKS:
        raise ValueError('未知音源')
    path = FONTS / (bank + '.sf2')
    if bank != 'salamander':
        return [(0, path.stat().st_size)]
    velocities = [set() for _ in range(128)]
    for key, velocity in pairs:
        if not (0 <= key < 128 and 1 <= velocity <= 127):
            raise ValueError('Invalid key')
        velocities[key].add(velocity)
    with path.open('rb') as src:
        header = bytearray(src.read(92))
        if header[84:88] != b'smpl':
            raise ValueError('Unexpected Salamander version')
        src.seek(struct.unpack_from('<I', header, 88)[0], 1)
        meta = bytearray(src.read(128*1024))
    # The checked FreePats V3 SF2 contains one instrument and one global
    # preset. Read its key/velocity generators and keep both channels.
    gen = meta.index(b'igen')
    shdr = meta.index(b'shdr') + 8
    selected = set()
    lo, hi, low, high = 0, 127, 1, 127
    for op, a, b in struct.iter_unpack('<HBB', meta[gen+8:shdr-8]):
        if op == 43:
            lo, hi = a, b
        elif op == 44:
            low, high = a, b
        elif op == 53:
            if any(low <= v <= high for row in velocities[lo:hi+1] for v in row):
                selected.add(a+256*b)
            lo, hi, low, high = 0, 127, 1, 127
    parts = [header, bytes(256)]
    cursor = 128
    for ix, at in enumerate(range(shdr, len(meta)-46, 46)):
        start, end, loop_a, loop_b = struct.unpack_from('<4I', meta, at+20)
        if ix in selected:
            frames = end-start+46
            parts.append((92+start*2, frames*2))
            delta = cursor-start
            struct.pack_into('<4I', meta, at+20, cursor, end+delta, loop_a+delta, loop_b+delta)
            cursor += frames
        else:
            struct.pack_into('<4I', meta, at+20, 0, 64, 8, 56)
    struct.pack_into('<I', header, 4, 84+cursor*2+len(meta))
    struct.pack_into('<I', header, 76, 12+cursor*2)
    struct.pack_into('<I', header, 88, cursor*2)
    return [*parts, meta]


def verify(path, digest):
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
            raise ValueError('音源包校验失败，请重新下载。')


def install(key):
    path, name, digest = BANKS[key]
    dest = FONTS / (key + '.sf2')
    if dest.is_file():
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    FONTS.mkdir(parents=True, exist_ok=True)
    archive = CACHE / Path(path).name
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        temp = Path(folder)
        cached = archive.exists()
        if cached:
            try:
                verify(archive, digest)
            except ValueError:
                cached = False
        if not cached:
            staged = temp / archive.name
            with urllib.request.urlopen(URL + path, timeout=100) as src, staged.open('wb') as out:
                shutil.copyfileobj(src, out, length=1024*1024)
            verify(staged, digest)
            os.replace(staged, archive)
        # Windows' bundled bsdtar handles both the tar archives and 7z.
        subprocess.run(['tar', '-xf', str(archive), '-C', folder],
                       check=True, timeout=240, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        sf = next(temp.rglob(name))
        with sf.open('rb') as stream:
            header = stream.read(12)
            if header[:4] != b'RIFF' or header[8:] != b'sfbk':
                raise ValueError('音源格式不正确')
        os.replace(sf, dest)


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('banks', nargs='+', choices=list(BANKS))
    for bank in ap.parse_args().banks:
        print('Installing', bank, flush=True)
        install(bank)
        print('Ready:', bank, flush=True)
