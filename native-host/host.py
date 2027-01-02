import json
import os
import msvcrt
from pathlib import Path
import re
import struct
import sys
from functools import lru_cache

ROOT = Path(__file__).resolve().parent
sys.path[:0] = [str(ROOT / name) for name in ('', 'packages', 'tools-packages', 'speech-packages')]
for stream in (sys.stdin, sys.stdout):
    msvcrt.setmode(stream.fileno(), os.O_BINARY)


from paths import resolve_models_dir

NLLB_CODES = {'en': 'eng_Latn', 'zh': 'zho_Hans'}


def available_ct2_models(models_dir=None):
    models = models_dir if models_dir is not None else resolve_models_dir()
    avail = []
    if all((models / pair / name).exists() for pair in ('en_zh', 'zh_en') for name in ('model', 'sentencepiece.model')):
        avail.append('opus-mt')
    if (models / 'nllb-600m' / 'model').exists() and (models / 'nllb-600m' / 'sentencepiece.model').is_file():
        avail.append('nllb-600m')
    return avail


def resolve_ct2_model(requested='auto', models_dir=None):
    if requested not in ('auto', 'opus-mt', 'nllb-600m'):
        raise ValueError('不支持的离线模型选项。')
    models = models_dir if models_dir is not None else resolve_models_dir()
    avail = available_ct2_models(models)
    if requested == 'auto':
        if 'opus-mt' in avail:
            return 'opus-mt'
        if 'nllb-600m' in avail:
            return 'nllb-600m'
        raise FileNotFoundError(f'在目录 {models} 中未检测到可用的 CTranslate2 离线模型。')
    if requested not in avail:
        raise FileNotFoundError(f'在目录 {models} 中未安装离线模型：{requested}')
    return requested


@lru_cache(maxsize=6)
def model(models_dir_str, model_name, pair):
    import ctranslate2
    import sentencepiece
    path = Path(models_dir_str) / ('nllb-600m' if model_name == 'nllb-600m' else pair)
    # Load the SentencePiece model from bytes: its C++ reader cannot open non-ASCII Windows paths.
    sp = sentencepiece.SentencePieceProcessor(model_proto=(path / 'sentencepiece.model').read_bytes())
    return (ctranslate2.Translator(str(path / 'model'), device='cpu', compute_type='int8'), sp)


def health(data=None):
    data = data or {}
    import importlib.util
    def has(*modules):
        return all(importlib.util.find_spec(name) is not None for name in modules)
    words_ok = has('simplemma', 'symspellpy', 'rapidfuzz')
    from syntax import syntax_available
    from voicestudio import bundled_available
    from writing_llm import writing_available
    raw_dir = data.get('modelDir')
    try:
        models = resolve_models_dir(raw_dir)
    except (ValueError, FileNotFoundError) as exc:
        return {
            'ok': True,
            'dir_error': str(exc),
            'models_dir': '',
            'ct2': False,
            'ct2_models': [],
            'kitten': False,
            'words': words_ok,
            'syntax': False,
            'writing': False,
            'voicestudio': bundled_available(raw_dir),
        }
    ct2_models = available_ct2_models(models) if has('ctranslate2', 'sentencepiece') else []
    ct2_ok = bool(ct2_models)
    kitten_ok = has('onnxruntime', 'phonemizer', 'espeakng_loader') and (
        models / 'kitten-tts-nano-0.8' / 'config.json'
    ).is_file()
    return {
        'ok': True,
        'models_dir': str(models),
        'ct2': ct2_ok,
        'ct2_models': ct2_models,
        'kitten': kitten_ok,
        'words': words_ok,
        'syntax': syntax_available(models),
        'writing': writing_available(models),
        'voicestudio': bundled_available(raw_dir),
    }


def translate(data):
    pair = data.get('pair')
    text = data.get('text')
    requested = data.get('model') or 'auto'
    if pair not in ('en_zh', 'zh_en') or not isinstance(text, str) or not 0 < len(text) <= 12000:
        return {'error': '仅支持中英互译，每次最多 12000 字符。'}
    try:
        models_dir = resolve_models_dir(data.get('modelDir'))
        selected = resolve_ct2_model(requested, models_dir)
    except (ValueError, FileNotFoundError) as exc:
        return {'error': str(exc)}
    models_dir_str = str(models_dir)
    avail = available_ct2_models(models_dir)
    src_lang, tgt_lang = pair.split('_')
    has_cjk = re.compile(r'[\u4e00-\u9fff]')

    def _decode_opus(body, cur_pair):
        o_tr, o_sp = model(models_dir_str, 'opus-mt', cur_pair)
        o_tokens = o_sp.encode(body, out_type=str)
        if not o_tokens:
            return body
        if len(o_tokens) > 200:
            mid = len(body) // 2
            cut = max([i + 1 for i, c in enumerate(body[:mid]) if c in ' ，,。！？.!?'] or [mid])
            if cut < mid // 2:
                cut = mid
            return _decode_opus(body[:cut], cur_pair) + (' ' if cur_pair == 'zh_en' else '') + _decode_opus(body[cut:], cur_pair)
        # Opus-MT expects the Simplified Chinese target token and a closing </s>; without
        # them the decoder loops on a few tokens instead of producing a real translation.
        if cur_pair == 'en_zh':
            o_tokens = ['>>cmn_Hans<<'] + o_tokens
        o_result = o_tr.translate_batch([o_tokens + ['</s>']], beam_size=4, max_decoding_length=512)[0]
        return ''.join(o_result.hypotheses[0]).replace('▁', ' ').strip()

    def _decode_nllb(body, cur_src, cur_tgt):
        n_tr, n_sp = model(models_dir_str, 'nllb-600m', pair)
        n_tokens = n_sp.encode(body, out_type=str)
        if not n_tokens:
            return body
        if len(n_tokens) > 200:
            mid = len(body) // 2
            cut = max([i + 1 for i, c in enumerate(body[:mid]) if c in ' ，,。！？.!?'] or [mid])
            if cut < mid // 2:
                cut = mid
            return _decode_nllb(body[:cut], cur_src, cur_tgt) + (' ' if pair == 'zh_en' else '') + _decode_nllb(body[cut:], cur_src, cur_tgt)
        src_code = NLLB_CODES[cur_src]
        tgt_code = NLLB_CODES[cur_tgt]
        n_result = n_tr.translate_batch(
            [[src_code] + n_tokens + ['</s>']],
            target_prefix=[[tgt_code]],
            beam_size=4,
            max_decoding_length=512,
        )[0]
        hyp = list(n_result.hypotheses[0])
        if hyp and hyp[0] == tgt_code:
            hyp = hyp[1:]
        if hyp and hyp[-1] == '</s>':
            hyp = hyp[:-1]
        return ''.join(hyp).replace('▁', ' ').strip()

    def segment(body):
        if selected == 'nllb-600m':
            out = _decode_nllb(body, src_lang, tgt_lang)
            if '<unk>' in out and 'opus-mt' in avail:
                out = _decode_opus(body, pair)
        else:
            out = _decode_opus(body, pair)
        if pair == 'en_zh' and body.rstrip().endswith('.') and out.endswith('.') and has_cjk.search(out):
            out = out[:-1] + '。'
        return out

    return {'result': re.sub(r'\S(?:[^\r\n]*\S)?', lambda m: segment(m[0]), text), 'model': selected}


def main():
    src, dst = sys.stdin.buffer, sys.stdout.buffer
    while True:
        header = src.read(4)
        if len(header) != 4:
            return
        size, = struct.unpack('<I', header)
        if not 0 < size <= 8500000:
            return
        payload = src.read(size)
        if len(payload) != size:
            return
        try:
            data = json.loads(payload.decode('utf-8'))
            if data.get('action') == 'health':
                reply = health(data)
            elif data.get('action') == 'words':
                from offline_tools import words
                reply = words(data)
            elif data.get('action') == 'proofread':
                from offline_tools import proofread
                reply = proofread(data)
            elif data.get('action') == 'speech':
                from kitten import speak
                reply = speak(data)
            elif data.get('action') == 'voicestudio_profiles':
                from voicestudio import list_profiles
                reply = list_profiles(data)
            elif data.get('action') == 'voicestudio':
                from voicestudio import speak_voicestudio
                reply = speak_voicestudio(data)
            elif data.get('action') == 'syntax':
                from syntax import analyze_syntax
                reply = analyze_syntax(data)
            elif data.get('action') == 'write':
                from writing_llm import write_english
                reply = write_english(data)
            else:
                reply = translate(data)
        except Exception as exc:
            reply = {'error': '离线模型运行失败：' + type(exc).__name__}
        raw = json.dumps(reply, ensure_ascii=False).encode('utf-8')
        dst.write(struct.pack('<I', len(raw)) + raw)
        dst.flush()


if __name__ == '__main__':
    main()
