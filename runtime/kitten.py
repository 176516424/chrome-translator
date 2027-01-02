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
from paths import resolve_models_dir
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


@lru_cache(maxsize=4)
def _config(models_dir_str):
    return json.loads((Path(models_dir_str) / 'kitten-tts-nano-0.8' / 'config.json').read_text(encoding='utf8'))


@lru_cache(maxsize=2)
def runtime(models_dir_str):
    import numpy as np
    import onnxruntime as ort
    import espeakng_loader as loader
    from phonemizer.backend import EspeakBackend
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    model_dir = Path(models_dir_str) / 'kitten-tts-nano-0.8'
    config = _config(models_dir_str)
    data = _ascii_espeak_data(loader.get_data_path())
    os.environ['ESPEAK_DATA_PATH'] = data
    EspeakWrapper.set_library(loader.get_library_path())
    if hasattr(EspeakWrapper, 'set_data_path'):
        EspeakWrapper.set_data_path(data)
    phones = EspeakBackend('en-us', with_stress=True, preserve_punctuation=True)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(model_dir / config['model_file']), opts,
                                   providers=['CPUExecutionProvider'])
    return phones, session, np.load(model_dir / config['voices'], allow_pickle=False)


def speak(data):
    try:
        models_dir = resolve_models_dir(data.get('modelDir'))
    except (ValueError, FileNotFoundError) as exc:
        return {'error': str(exc)}
    cfg_path = models_dir / 'kitten-tts-nano-0.8' / 'config.json'
    if not cfg_path.is_file():
        return {'error': f'在目录 {models_dir} 中未找到 KittenTTS 模型（kitten-tts-nano-0.8）。'}
    models_dir_str = str(models_dir)
    config = _config(models_dir_str)
    text, alias = data.get('text'), data.get('voice')
    if not isinstance(text, str) or not 0 < len(text) <= 150 or alias not in config['voice_aliases']:
        return {'error': '无效的朗读文本或音色。'}
    import numpy as np
    phones, session, voices = runtime(models_dir_str)
    ipa = phones.phonemize([' '.join(text.split())])[0]
    symbols = ' '.join(re.findall(r'\w+|[^\w\s]', ipa))
    ids = [IDS[s] for s in symbols if s in IDS]
    if not ids or len(ids) > 300:
        return {'error': '请缩短英文朗读片段。'}
    key = config['voice_aliases'][alias]
    styles = voices[key]
    style = styles[min(len(text), len(styles)-1)].reshape(1,-1)
    audio = session.run(None, {
        'input_ids': np.array([[0, *ids, 10, 0]], dtype=np.int64),
        'style': style.astype(np.float32),
        'speed': np.array([config['speed_priors'][key]], dtype=np.float32)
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
