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


@lru_cache(maxsize=2)
def model(pair):
    import ctranslate2
    import sentencepiece
    path = ROOT / 'models' / pair
    # Load the SentencePiece model from bytes: its C++ reader cannot open non-ASCII Windows paths.
    sp = sentencepiece.SentencePieceProcessor(model_proto=(path / 'sentencepiece.model').read_bytes())
    return (ctranslate2.Translator(str(path / 'model'), device='cpu', compute_type='int8'), sp)


def health():
    import importlib.util
    def has(*modules):
        return all(importlib.util.find_spec(name) is not None for name in modules)
    models = ROOT / 'models'
    ct2_ok = has('ctranslate2', 'sentencepiece') and all(
        (models / pair / name).exists()
        for pair in ('en_zh', 'zh_en')
        for name in ('model', 'sentencepiece.model')
    )
    kitten_ok = has('onnxruntime', 'phonemizer', 'espeakng_loader') and (
        models / 'kitten-tts-nano-0.8' / 'config.json'
    ).is_file()
    words_ok = has('simplemma', 'symspellpy', 'rapidfuzz')
    return {'ok': True, 'ct2': ct2_ok, 'kitten': kitten_ok, 'words': words_ok}


def translate(data):
    pair = data.get('pair')
    text = data.get('text')
    if pair not in ('en_zh', 'zh_en') or not isinstance(text, str) or not 0 < len(text) <= 12000:
        return {'error': '仅支持中英互译，每次最多 12000 字符。'}
    tr, sp = model(pair)

    def segment(body):
        tokens = sp.encode(body, out_type=str)
        if not tokens:
            return body
        if len(tokens) > 200:
            mid = len(body) // 2
            cut = max([i+1 for i,c in enumerate(body[:mid]) if c in ' ，,。！？.!?'] or [mid])
            if cut < mid // 2:
                cut = mid
            return segment(body[:cut]) + (' ' if pair == 'zh_en' else '') + segment(body[cut:])
        # Opus-MT expects the Simplified Chinese target token and a closing </s>; without
        # them the decoder loops on a few tokens instead of producing a real translation.
        if pair == 'en_zh':
            tokens = ['>>cmn_Hans<<'] + tokens
        result = tr.translate_batch([tokens + ['</s>']], beam_size=4, max_decoding_length=512)[0]
        return ''.join(result.hypotheses[0]).replace('▁', ' ').strip()

    return {'result': re.sub(r'\S(?:[^\r\n]*\S)?', lambda m: segment(m[0]), text)}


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
                reply = health()
            elif data.get('action') == 'words':
                from offline_tools import words
                reply = words(data)
            elif data.get('action') == 'speech':
                from kitten import speak
                reply = speak(data)
            else:
                reply = translate(data)
        except Exception as exc:
            reply = {'error': '离线模型运行失败：' + type(exc).__name__}
        raw = json.dumps(reply, ensure_ascii=False).encode('utf-8')
        dst.write(struct.pack('<I', len(raw)) + raw)
        dst.flush()


if __name__ == '__main__':
    main()
