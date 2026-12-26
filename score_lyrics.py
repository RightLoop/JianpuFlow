"""Match Dolce text to printed positions without carrying errors into another row."""
import re
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np


def clean_line(text):
    # A stanza index is metadata. A slash consumes a sung-note position.
    return re.sub(r'\s+', '', re.sub(r'^\s*<\s*\d+\s*>', '', text))


def melody_lines(text):
    rows = []
    voice = '1'
    current = None
    for line in text.splitlines():
        line = line.strip()
        if line.startswith('V:'):
            voice = line[2:].strip()
            current = None
        elif voice == '1' and line.startswith('w:'):
            if current is not None and not rows[current]:
                rows[current] = clean_line(line[2:])
        elif voice == '1' and line and not line.startswith('%') and ':' not in line[:2]:
            current = len(rows)
            rows.append('')
    return rows


def lyric_cells(image, top, unit, notes, allow_gray):
    """Find ink below each note, even when a syllable appears on a tied note."""
    y = round(top + 3.28*unit)
    band = image[y:round(top + 5.03*unit)]
    if not band.size or not notes:
        return []
    mask = band[:, :, 2].astype(np.int16) - band[:, :, 0] > 55
    if not mask.any() and allow_gray:
        mask = band.max(axis=2) < 186
    if not mask.any():
        return []
    # Text on these scores is anchored just right of the digit centre. Clip
    # each window at its neighbours, so the next glyph cannot fill a blank.
    centers = [n['x'] + .23*unit for n in notes]
    cells = []
    radius = round(.70*unit)
    for i, (n, cx) in enumerate(zip(notes, centers)):
        left = max(0, round(cx-radius), round((centers[i-1]+cx)/2) if i else 0)
        right = min(mask.shape[1], round(cx+radius),
                    round((cx+centers[i+1])/2) if i+1 < len(notes) else mask.shape[1])
        region = mask[:, left:right]
        yy, xx = np.nonzero(region)
        if not n['pitches'] or len(xx) < .045*unit**2:
            continue
        if abs((int(xx.min())+int(xx.max()))/2 + left - cx) > .44*unit:
            continue
        if max(np.ptp(xx), np.ptp(yy)) < .48*unit:
            continue
        # Some publishers fit a second character in the space before the
        # next digit. Keep both on this note instead of shifting the rest.
        limit = round((centers[i+1]-radius) if i+1 < len(notes) else right)
        extra = mask[:, right:limit] if limit > right else mask[:, :0]
        wide = extra[:, :round(unit)].sum() > .12*unit**2
        if wide:
            region = mask[:, left:min(limit, right+round(unit))]
        yy, xx = np.nonzero(region)
        n['lyricBox'] = [left+int(xx.min()), y+int(yy.min()), int(np.ptp(xx))+1, int(np.ptp(yy))+1]
        cells.append((n, region, 2 if wide else 1))
    return cells


@lru_cache(maxsize=1)
def _reader():
    # Reuse the recognition model distributed with the installed Dolce CLI.
    import onnxruntime as ort
    models = Path(__file__).parent/'.local/dolce/dolce-cli-0.9.1-win32-x64/models'
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    model = models/'ch_PP-OCRv6_small_rec_infer.onnx'
    if not model.is_file():
        raise FileNotFoundError(model)
    session = ort.InferenceSession(str(model), options,
                                   providers=['CPUExecutionProvider'])
    alphabet = [''] + (models/'ppocrv6_dict.txt').read_text(encoding='utf8').splitlines() + [' ']
    return session, alphabet


def read_cells(cells):
    """Recover a missing / incomplete line using isolated glyphs, not inferred text."""
    try:
        session, alphabet = _reader()
        result = []
        for note, mask, count in cells:
            xs = np.flatnonzero(mask.any(0))
            region = mask[:, xs[0]:xs[-1]+1]
            w = 48*count
            resized = cv2.resize((~region).astype('uint8')*255, (w-6, 48), interpolation=cv2.INTER_AREA)
            padded = np.pad(resized, ((0, 0), (3, 3)), constant_values=255)
            batch = np.repeat(padded[None, None], 3, axis=1).astype('float32')/127.5 - 1
            output = session.run(None, {'x': batch})[0][0]
            ids = output.argmax(1)
            symbols = [alphabet[j] for i, j in enumerate(ids)
                       if j and (not i or ids[i-1] != j) and output[i, j] >= .55]
            result.append(''.join(symbols).strip() if len(symbols) == count else '')
        return result
    except Exception as exc:
        # ONNX runtime has backend-specific error types. Allow a machine with
        # an older installation to keep the rest of the recognized score.
        if not isinstance(exc, (ImportError, OSError, RuntimeError, ValueError, IndexError)) and \
                not type(exc).__module__.startswith('onnxruntime'):
            raise
        return None


def assign_lines(rows, lines, page, warnings):
    # A blank melody row and a lyric on voice 2 must never consume the next
    # melody line. Dolce can also split a single system into several voices.
    active = [(i, row) for i, row in enumerate(rows) if row[1]]
    words = [line for line in lines if line.strip('/')]
    same_grid = len(rows) == len(lines)
    same_count = len(words) == len(active)
    for index, (i, (positions, cells, notes)) in enumerate(active):
        def location(n):
            bar, k = positions[id(n)]
            return f'第 {page+1} 页第 {bar} 小节 · 右手第 {k} 个音'
        line = lines[i] if same_grid else (words[index] if same_count else '')
        text = line.replace('/', '')
        slots = sum(c[2] for c in cells)
        if len(text) == slots:
            offset = 0
            for note, _, count in cells:
                note['lyric'] = text[offset:offset+count]
                offset += count
        else:
            # Use placeholders only with a complete note grid. When one glyph
            # is missing, leave its own slot empty rather than shifting others.
            indexed = {id(n): c for n, c in zip(notes, line) if c != '/'} if len(line) == len(notes) else {}
            recovered = read_cells(cells)
            for k, (note, _, count) in enumerate(cells):
                fallback = recovered[k] if recovered else ''
                note['lyric'] = indexed.get(id(note), fallback) if count == 1 else fallback
            missing = slots-sum(len(n['lyric']) for n, _, _ in cells)
            detail = '已按原图逐字补读' if not missing else f'还有 {missing} 个字待补'
            if recovered is None:
                detail += '，请检查本地 OCR 模型和 ONNX Runtime'
            first = next((n for n, _, _ in cells if not n['lyric']), cells[0][0])
            warnings.append(f'{location(first)}，{detail}，请核对')
        for note, _, count in cells:
            if count > 1 or note['tie']:
                reason = '同一音下有多个字' if count > 1 else '延音下有歌词'
                warnings.append(f'{location(note)}，{reason}，请核对')
    if len(words) > len(active) or (same_grid and any(
            line.strip('/') and not row[1] for row, line in zip(rows, lines))):
        warnings.append(f'第 {page+1} 页有歌词未找到谱面位置，请对照原图核对')
