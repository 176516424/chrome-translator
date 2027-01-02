"""Offline quantized English proofreading & rewriting via portable llama-server.exe (GGUF Q4)."""
import atexit
import difflib
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request

from paths import resolve_models_dir

ROOT = Path(__file__).resolve().parent
LLAMA_SERVER = ROOT / 'llama' / 'llama-server.exe'
DEFAULT_GGUF = 'qwen2.5-1.5b-instruct-q4_k_m.gguf'

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_CREATE_NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

_proc = None
_port = None
_active_model = None
_lock = threading.Lock()

_SYSTEM_PROMPTS = {
    'proof': (
        'You are an English copy editor. Fix grammar, spelling, punctuation, and awkward phrasing '
        'while preserving the original meaning and tone. Output ONLY the corrected English text, '
        'with no explanations, no quotes, and no preamble.'
    ),
    'more-formal': (
        'Rewrite the user text in a polite, clear, professional, and formal English tone while '
        'preserving the exact meaning. Output ONLY the rewritten English text, with no explanations, '
        'no quotes, and no preamble.'
    ),
    'more-casual': (
        'Rewrite the user text in a natural, friendly, casual English tone while preserving the '
        'exact meaning. Output ONLY the rewritten English text, with no explanations, no quotes, '
        'and no preamble.'
    ),
    'shorter': (
        'Rewrite the user text in clear, concise English that is shorter than the original while '
        'preserving the key meaning. Output ONLY the rewritten English text, with no explanations, '
        'no quotes, and no preamble.'
    ),
    'longer': (
        'Expand the user text slightly into clearer, more detailed and fluent English while staying '
        'faithful to the original meaning. Output ONLY the rewritten English text, with no explanations, '
        'no quotes, and no preamble.'
    ),
    'hk-english': (
        'Rewrite the user text in natural Hong Kong English. Use British English spelling conventions '
        '(e.g. colour, organise, programme, centre, favour) and authentic Hong Kong workplace or everyday '
        'English phrasing where natural, while keeping the text clear and preserving the exact meaning. '
        'Output ONLY the rewritten English text, with no explanations, no quotes, and no preamble.'
    ),
}


def find_writing_model(models_dir):
    folder = Path(models_dir) / 'writing-q4'
    if not folder.is_dir():
        return None
    preferred = folder / DEFAULT_GGUF
    if preferred.is_file() and preferred.stat().st_size > 0:
        return preferred
    for item in sorted(folder.glob('*.gguf')):
        if item.is_file() and item.stat().st_size > 0:
            return item
    return None


def writing_available(models_dir=None):
    if not LLAMA_SERVER.is_file():
        return False
    try:
        base = models_dir if models_dir is not None else resolve_models_dir()
    except (ValueError, FileNotFoundError):
        return False
    return find_writing_model(base) is not None


def _free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def _stop_server():
    global _proc, _port, _active_model
    if _proc is not None:
        try:
            _proc.terminate()
            _proc.wait(timeout=3)
        except Exception:
            try:
                _proc.kill()
            except Exception:
                pass
    _proc = None
    _port = None
    _active_model = None


atexit.register(_stop_server)


def _ensure_server(model_path):
    global _proc, _port, _active_model
    with _lock:
        if _proc is not None and _proc.poll() is None and _active_model == model_path:
            return _port
        _stop_server()
        port = _free_port()
        threads = str(min(6, max(2, os.cpu_count() or 4)))
        cmd = [
            str(LLAMA_SERVER),
            '--host', '127.0.0.1',
            '--port', str(port),
            '--model', str(model_path),
            '--ctx-size', '2048',
            '--threads', threads,
            '--no-webui',
        ]
        _proc = subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=_CREATE_NO_WINDOW,
        )
        _port = port
        _active_model = model_path
        deadline = time.monotonic() + 30.0
        while time.monotonic() < deadline:
            if _proc.poll() is not None:
                _stop_server()
                raise RuntimeError('本机 Q4 写作服务启动失败。')
            try:
                with _opener.open(f'http://127.0.0.1:{port}/health', timeout=1.0) as resp:
                    if resp.status == 200:
                        body = json.loads(resp.read().decode('utf-8', errors='replace'))
                        if body.get('status') == 'ok':
                            return port
            except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError):
                pass
            time.sleep(0.25)
        _stop_server()
        raise TimeoutError('本机 Q4 写作服务启动超时。')


def _clean_output(original, raw):
    text = (raw or '').strip()
    text = re.sub(
        r'^(?:here(?:\'s| is)\s+(?:the\s+)?(?:corrected|revised|rewritten|improved|polished|expanded|shortened)[^:\n]*:\s*|'
        r'(?:corrected|revised|rewritten|improved|polished|output)(?:\s+text|\s+version)?\s*:\s*)',
        '',
        text,
        flags=re.IGNORECASE,
    ).strip()
    # Strip matching wrapping quotes if the original input was not wrapped in them.
    orig_stripped = original.strip()
    for lq, rq in (('"', '"'), ("'", "'"), ('“', '”')):
        if (len(text) >= 2 and text.startswith(lq) and text.endswith(rq)
                and not (orig_stripped.startswith(lq) and orig_stripped.endswith(rq))):
            text = text[1:-1].strip()
    return text


def _apply_edits(original, edits):
    out = original
    for item in reversed(edits):
        out = out[:item['startIndex']] + item['correction'] + out[item['endIndex']:]
    return out


def _compute_corrections(original, corrected):
    if original == corrected:
        return []
    orig_parts = [(m.group(0), m.start(), m.end()) for m in re.finditer(r'\S+|\s+', original)]
    corr_parts = [m.group(0) for m in re.finditer(r'\S+|\s+', corrected)]
    orig_tokens = [p[0] for p in orig_parts]
    sm = difflib.SequenceMatcher(None, orig_tokens, corr_parts, autojunk=False)
    edits = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            continue
        start = orig_parts[i1][1] if i1 < len(orig_parts) else len(original)
        stop = orig_parts[i2 - 1][2] if i2 > i1 else start
        replacement = ''.join(corr_parts[j1:j2])
        if start == stop and not replacement:
            continue
        edits.append({'startIndex': start, 'endIndex': stop, 'correction': replacement})
    try:
        if _apply_edits(original, edits) != corrected:
            return []
    except Exception:
        return []
    return edits


def write_english(data):
    text = data.get('text')
    mode = data.get('mode') or 'proof'
    style = data.get('style') or 'more-formal'
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 2000:
        return {'available': False, 'error': '请输入不超过 2000 字符的英文文本。'}
    if mode not in ('proof', 'rewrite'):
        return {'available': False, 'error': '不支持的写作模式。'}
    prompt_key = 'proof' if mode == 'proof' else (style if style in _SYSTEM_PROMPTS else 'more-formal')
    if not LLAMA_SERVER.is_file():
        return {'available': False, 'error': '未安装本机 llama-server.exe。'}
    try:
        models_dir = resolve_models_dir(data.get('modelDir'))
    except (ValueError, FileNotFoundError) as exc:
        return {'available': False, 'error': str(exc)}
    model_path = find_writing_model(models_dir)
    if model_path is None:
        return {'available': False, 'error': f'在目录 {models_dir} 中未安装本机 Q4 英文写作模型（writing-q4/）。'}

    try:
        port = _ensure_server(model_path)
    except Exception as exc:
        return {'available': True, 'error': str(exc)}

    payload = {
        'messages': [
            {'role': 'system', 'content': _SYSTEM_PROMPTS[prompt_key]},
            {'role': 'user', 'content': text},
        ],
        'temperature': 0.0,
        'top_p': 0.9,
        'max_tokens': min(768, max(128, len(text) * 2)),
        'stream': False,
    }
    req = urllib.request.Request(
        f'http://127.0.0.1:{port}/v1/chat/completions',
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with _opener.open(req, timeout=45) as resp:
            body = json.loads(resp.read().decode('utf-8', errors='replace'))
        raw_out = body['choices'][0]['message']['content']
    except Exception as exc:
        return {'available': True, 'error': f'本机 Q4 写作推理失败：{type(exc).__name__}'}

    cleaned = _clean_output(text, raw_out)
    if not cleaned:
        return {'available': True, 'error': '模型未返回有效英文文本。'}
    corrections = _compute_corrections(text, cleaned) if mode == 'proof' else []
    return {
        'ok': True,
        'available': True,
        'result': cleaned,
        'corrections': corrections,
        'model': model_path.stem,
    }
