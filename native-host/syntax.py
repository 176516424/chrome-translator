"""Optional offline ONNX INT8 POS/syntax tagger for the framed native host.

Expects user-provisioned model artifacts under native-host/models/syntax-int8/:
  - model.onnx   (INT8 quantized token-classification model)
  - config.json  (must contain "id2label" mapping string index -> tag label)
  - vocab.txt    (standard WordPiece vocabulary)
When absent, returns available=False so the extension stays on shared/grammar.js rules.
"""
import importlib.util
import json
from functools import lru_cache
from pathlib import Path
import re

from paths import resolve_models_dir

ROOT = Path(__file__).resolve().parent


def syntax_available(models_dir=None):
    if importlib.util.find_spec('onnxruntime') is None or importlib.util.find_spec('numpy') is None:
        return False
    try:
        base = models_dir if models_dir is not None else resolve_models_dir()
    except (ValueError, FileNotFoundError):
        return False
    model_dir = base / 'syntax-int8'
    return all((model_dir / name).is_file() for name in ('model.onnx', 'config.json', 'vocab.txt'))


def _wordpiece(word, vocab, unk_id, max_chars=100):
    if len(word) > max_chars:
        return [unk_id]
    tokens = []
    start = 0
    while start < len(word):
        end = len(word)
        cur = None
        while start < end:
            sub = word[start:end] if start == 0 else '##' + word[start:end]
            if sub in vocab:
                cur = vocab[sub]
                break
            end -= 1
        if cur is None:
            return [unk_id]
        tokens.append(cur)
        start = end
    return tokens


@lru_cache(maxsize=2)
def _runtime(models_dir_str):
    import onnxruntime as ort
    model_dir = Path(models_dir_str) / 'syntax-int8'
    config = json.loads((model_dir / 'config.json').read_text(encoding='utf-8'))
    lines = (model_dir / 'vocab.txt').read_text(encoding='utf-8').splitlines()
    vocab = {tok: idx for idx, tok in enumerate(lines)}
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(model_dir / 'model.onnx'), opts, providers=['CPUExecutionProvider'])
    return session, config, vocab


def analyze_syntax(data):
    text = data.get('text')
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 2000:
        return {'available': False, 'error': '请输入不超过 2000 字符的英文句子。'}
    try:
        models_dir = resolve_models_dir(data.get('modelDir'))
    except (ValueError, FileNotFoundError) as exc:
        return {'available': False, 'error': str(exc)}
    if not syntax_available(models_dir):
        return {'available': False, 'error': f'在目录 {models_dir} 中未安装可选 ONNX INT8 句法模型（syntax-int8/）。'}
    import numpy as np
    session, config, vocab = _runtime(str(models_dir))
    id2label = config.get('id2label') or {}
    cls_id = vocab.get('[CLS]', 101)
    sep_id = vocab.get('[SEP]', 102)
    unk_id = vocab.get('[UNK]', 100)
    uncased = bool(config.get('do_lower_case', True))
    words = re.findall(r"[A-Za-z]+(?:[-'’][A-Za-z]+)*|\d+|[^\s\w]", text)
    if not words:
        return {'available': True, 'model': config.get('name', 'syntax-int8'), 'tokens': []}
    input_ids = [cls_id]
    word_starts = []
    for word in words:
        piece = word.lower() if uncased else word
        ids = _wordpiece(piece, vocab, unk_id)
        if len(input_ids) + len(ids) >= 255:
            break
        word_starts.append(len(input_ids))
        input_ids.extend(ids)
    input_ids.append(sep_id)
    arr = np.array([input_ids], dtype=np.int64)
    mask = np.ones_like(arr)
    feeds = {'input_ids': arr, 'attention_mask': mask}
    input_names = {inp.name for inp in session.get_inputs()}
    if 'token_type_ids' in input_names:
        feeds['token_type_ids'] = np.zeros_like(arr)
    feeds = {k: v for k, v in feeds.items() if k in input_names}
    logits = session.run(None, feeds)[0][0]
    preds = np.argmax(logits, axis=-1)
    tokens = []
    for word, pos in zip(words, word_starts):
        label = id2label.get(str(int(preds[pos])), 'X')
        tokens.append({'text': word, 'tag': label})
    return {'available': True, 'model': config.get('name', 'syntax-int8'), 'tokens': tokens}
