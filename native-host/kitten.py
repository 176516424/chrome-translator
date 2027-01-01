"""Offline English speech for the framed native host. No downloads or audio files."""
import base64
import io
import json
import os
from pathlib import Path
import re
import sys
import wave
from functools import lru_cache

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'speech-packages'))
MODEL = ROOT / 'models' / 'kitten-tts-nano-0.8'
CONFIG = json.loads((MODEL / 'config.json').read_text(encoding='utf8'))
# Kitten Nano 0.8 phoneme vocabulary, indexed in model order.
SYMBOLS = ('$;:,.!?¡¿—…\"«»“” ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
           "ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'̩'ᵻ")
IDS = {s: i for i, s in enumerate(SYMBOLS)}


def _ascii_espeak_data(src):
    """espeak-ng cannot open data under a non-ASCII path; mirror it once to an ASCII cache."""
    if str(src).isascii():
        return str(src)
    import shutil
    src = Path(src)
    candidates = [
        os.environ.get('LOCALAPPDATA'),
        os.environ.get('PROGRAMDATA'),
        os.environ.get('PUBLIC'),
        os.environ.get('TEMP'),
        os.environ.get('TMP'),
        (os.environ.get('SystemDrive') or 'C:') + '\\',
    ]
    dst = next((Path(base) / 'suishouyi-espeak-data' for base in candidates
                if base and str(Path(base) / 'suishouyi-espeak-data').isascii()), None)
    if dst is None:
        raise RuntimeError('No ASCII cache directory available for espeak-ng data.')
    stamp = dst / '.source'
    if not stamp.is_file() or stamp.read_text(encoding='utf-8') != str(src):
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(src, dst)
        stamp.write_text(str(src), encoding='utf-8')
    return str(dst)


@lru_cache(maxsize=1)
def runtime():
    import numpy as np
    import onnxruntime as ort
    import espeakng_loader as loader
    from phonemizer.backend import EspeakBackend
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    data = _ascii_espeak_data(loader.get_data_path())
    os.environ['ESPEAK_DATA_PATH'] = data
    EspeakWrapper.set_library(loader.get_library_path())
    if hasattr(EspeakWrapper, 'set_data_path'):
        EspeakWrapper.set_data_path(data)
    phones = EspeakBackend('en-us', with_stress=True, preserve_punctuation=True)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(MODEL / CONFIG['model_file']), opts,
                                   providers=['CPUExecutionProvider'])
    return phones, session, np.load(MODEL / CONFIG['voices'], allow_pickle=False)


def speak(data):
    text, alias = data.get('text'), data.get('voice')
    if not isinstance(text, str) or not 0 < len(text) <= 150 or alias not in CONFIG['voice_aliases']:
        return {'error': '无效的朗读文本或音色。'}
    import numpy as np
    phones, session, voices = runtime()
    ipa = phones.phonemize([' '.join(text.split())])[0]
    symbols = ' '.join(re.findall(r'\w+|[^\w\s]', ipa))
    ids = [IDS[s] for s in symbols if s in IDS]
    if not ids or len(ids) > 300:
        return {'error': '请缩短英文朗读片段。'}
    key = CONFIG['voice_aliases'][alias]
    styles = voices[key]
    style = styles[min(len(text), len(styles)-1)].reshape(1,-1)
    audio = session.run(None, {
        'input_ids': np.array([[0, *ids, 10, 0]], dtype=np.int64),
        'style': style.astype(np.float32),
        'speed': np.array([CONFIG['speed_priors'][key]], dtype=np.float32)
    })[0].flatten()
    if len(audio) > 6000:
        audio = audio[:-5000]
    if not 0 < len(audio) <= 380000 or not np.isfinite(audio).all():
        return {'error': '音频过长或无效，请缩短朗读片段。'}
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setparams((1, 2, 24000, 0, 'NONE', ''))
        wav.writeframes((np.clip(audio, -1, 1)*32767).astype('<i2').tobytes())
    return {'wav': base64.b64encode(buf.getvalue()).decode('ascii')}
