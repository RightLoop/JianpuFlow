"""Optional local Mandarin CTC inference. No recording or transcript is written."""
from pathlib import Path
import unicodedata

import numpy as np

MODEL = 'sherpa-onnx-zipformer-ctc-small-zh-int8-2025-07-16'
FOLDER = Path(__file__).resolve().parent / '.local' / MODEL


def features(samples):
    """16 kHz PCM to 80 log Mel bands at 10 ms intervals."""
    signal = np.pad(samples, (120, 200), mode='reflect')
    frames = np.lib.stride_tricks.sliding_window_view(signal, 400)[::160]
    frames = frames - frames.mean(axis=1, keepdims=True)
    frames -= .97 * np.pad(frames, ((0, 0), (1, 0)), mode='edge')[:, :-1]
    frames *= np.hanning(400) ** .85
    bins = np.log1p(np.arange(257) * 16000 / 512 / 700)
    edges = np.linspace(np.log1p(20/700), np.log1p(8000/700), 82)
    filters = np.maximum(0, 1 - abs(bins[:, None]-edges[1:-1])/(edges[1]-edges[0]))
    power = abs(np.fft.rfft(frames, n=512))**2
    return np.log(np.maximum(power @ filters, 1e-10)).astype('f')


def decode(ids, tokens):
    # Inverse of the icefall BBPE printable alphabet. A boundary marks the
    # first byte of a syllable. Invalid or partial UTF-8 retains its time slot.
    alphabet = [chr(c) for c in [*range(256, 288), *range(32, 127), *range(288, 423)]
                if unicodedata.normalize('NFKC', chr(c)) == chr(c)]
    table = {ch: i for i, ch in enumerate(alphabet)}
    groups = []
    for i, token_id in enumerate(ids):
        if not token_id or (i and ids[i-1] == token_id):
            continue
        token = tokens[token_id]
        if not groups or token.startswith('▁'):
            groups.append((round(i*.04, 2), bytearray()))
        groups[-1][1].extend(table[ch] for ch in token if ch in table)
    return [dict(time=t, word=b.decode('utf8', 'replace')) for t, b in groups if b]


def transcribe(samples, rate):
    if not (FOLDER/'model.int8.onnx').is_file():
        raise ValueError('请先运行 setup-lyrics.ps1 安装普通话模型')
    try:
        import onnxruntime as ort
    except ImportError as exc:
        raise ValueError('请先运行 setup-lyrics.ps1 安装语音组件') from exc
    if not 8000 <= rate <= 96000 or not .15 <= len(samples)/rate <= 600:
        raise ValueError('请使用 0.15 秒至 10 分钟的录音')
    if rate % 16000 == 0:
        k = rate // 16000
        samples = samples[:len(samples)//k*k].reshape(-1, k).mean(axis=1)
    else:
        import cv2
        samples = cv2.resize(samples.reshape(1, -1), (round(len(samples)*16000/rate), 1),
                             interpolation=cv2.INTER_AREA).ravel()
    tokens = {int(line.split()[-1]): line.split()[0]
              for line in (FOLDER/'tokens.txt').read_text(encoding='utf8').splitlines()}
    opts = ort.SessionOptions()
    opts.log_severity_level = 3
    opts.intra_op_num_threads = 4
    model = ort.InferenceSession(str(FOLDER/'model.int8.onnx'), sess_options=opts,
                                 providers=['CPUExecutionProvider'])
    ids = []
    for i in range(0, len(samples), 16000*16):
        start = max(0, i-32000)
        f = features(samples[start:i+18*16000])
        probs = model.run(None, {'x': f[None], 'x_lens': np.array([len(f)], np.int64)})[0][0]
        offset = (i-start)//640
        ids.extend(probs[offset:offset+400].argmax(axis=1))
    return decode(ids, tokens)
