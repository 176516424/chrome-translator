"""Self-contained VoiceStudio/OmniVoice voice cloning bridge with optional loopback HTTP fallback."""
import base64
import json
import os
from pathlib import Path
import struct
import subprocess
import threading
import uuid
import urllib.error
import urllib.parse
import urllib.request

from paths import is_voicestudio_bundle, resolve_voicestudio_dir

ROOT = Path(__file__).resolve().parent
BUNDLED_WORKER = ROOT / 'voicestudio_worker.py'

DEFAULT_URL = 'http://127.0.0.1:3900'
_LOOPBACK = {'127.0.0.1', 'localhost', '::1'}
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_CREATE_NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

_worker_proc = None
_worker_bundle = None
_worker_lock = threading.Lock()


def bundled_available(raw_dir=None):
    return BUNDLED_WORKER.is_file() and is_voicestudio_bundle(resolve_voicestudio_dir(raw_dir))


def _is_default_url(raw):
    if not raw or not isinstance(raw, str) or not raw.strip():
        return True
    try:
        base = _validate_base(raw)
        return base == DEFAULT_URL
    except ValueError:
        return False


def _validate_base(raw):
    text = (raw or DEFAULT_URL).strip() if isinstance(raw, str) else DEFAULT_URL
    parsed = urllib.parse.urlparse(text)
    host = (parsed.hostname or '').lower()
    if parsed.scheme != 'http' or host not in _LOOPBACK or parsed.username or parsed.password:
        raise ValueError('VoiceStudio 仅允许连接本机回环地址（127.0.0.1 / localhost）。')
    port = f':{parsed.port}' if parsed.port else ''
    host_out = f'[{host}]' if ':' in host else host
    path = parsed.path.rstrip('/')
    return f'http://{host_out}{port}{path}'


def _fix_mojibake(value):
    if not value:
        return value
    try:
        return value.encode('latin-1').decode('utf-8')
    except UnicodeError:
        return value


def _build_multipart(fields):
    boundary = f'----SuishouyiVoiceStudio{uuid.uuid4().hex}'
    chunks = []
    for key, val in fields:
        chunks.append(
            (
                f'--{boundary}\r\n'
                f'Content-Disposition: form-data; name="{key}"\r\n\r\n'
                f'{val}\r\n'
            ).encode('utf-8')
        )
    chunks.append(f'--{boundary}--\r\n'.encode('utf-8'))
    return b''.join(chunks), f'multipart/form-data; boundary={boundary}'


def _detect_mime(raw):
    if raw[:4] == b'RIFF':
        return 'audio/wav'
    if raw[:3] == b'ID3' or raw[:2] in (b'\xff\xfb', b'\xff\xf3', b'\xff\xf2'):
        return 'audio/mpeg'
    if raw[:4] == b'OggS':
        return 'audio/ogg'
    return 'audio/wav'


def _read_exact(stream, size):
    chunks = []
    remaining = size
    while remaining > 0:
        piece = stream.read(remaining)
        if not piece:
            return b''
        chunks.append(piece)
        remaining -= len(piece)
    return b''.join(chunks)


def _call_bundled(payload, bundle_dir):
    global _worker_proc, _worker_bundle
    with _worker_lock:
        if _worker_proc is not None and (_worker_proc.poll() is not None or _worker_bundle != bundle_dir):
            try:
                _worker_proc.kill()
            except Exception:
                pass
            _worker_proc = None
            _worker_bundle = None
        if _worker_proc is None:
            env = {**os.environ, 'SUISHOUYI_VOICESTUDIO_DIR': str(bundle_dir)}
            _worker_proc = subprocess.Popen(
                [str(bundle_dir / 'python' / 'python.exe'), '-I', str(BUNDLED_WORKER)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                env=env,
                creationflags=_CREATE_NO_WINDOW,
            )
            _worker_bundle = bundle_dir
        proc = _worker_proc
        try:
            raw = json.dumps(payload, ensure_ascii=False).encode('utf-8')
            proc.stdin.write(struct.pack('<I', len(raw)) + raw)
            proc.stdin.flush()
            header = _read_exact(proc.stdout, 4)
            if len(header) != 4:
                raise RuntimeError('worker exited unexpectedly')
            size, = struct.unpack('<I', header)
            body = _read_exact(proc.stdout, size)
            if len(body) != size:
                raise RuntimeError('incomplete reply from worker')
            return json.loads(body.decode('utf-8'))
        except Exception as exc:
            try:
                proc.kill()
            except Exception:
                pass
            _worker_proc = None
            _worker_bundle = None
            return {'error': f'内置克隆音色 worker 调用失败：{type(exc).__name__}'}


def list_profiles(data):
    raw_url = data.get('url')
    raw_dir = data.get('modelDir')
    # Reject explicit non-loopback URLs even when bundled runtime exists.
    if isinstance(raw_url, str) and raw_url.strip():
        try:
            base = _validate_base(raw_url)
        except ValueError as exc:
            return {'error': str(exc)}
    else:
        base = DEFAULT_URL

    bundle_dir = resolve_voicestudio_dir(raw_dir)
    if BUNDLED_WORKER.is_file() and is_voicestudio_bundle(bundle_dir) and base == DEFAULT_URL:
        try:
            items = json.loads((bundle_dir / 'voices' / 'profiles.json').read_text(encoding='utf-8'))
            profiles = [
                {
                    'id': str(item['id']),
                    'name': str(item.get('name') or item['id']),
                    'kind': str(item.get('kind') or 'clone'),
                    'language': str(item.get('language') or 'Auto'),
                }
                for item in items
                if isinstance(item, dict) and item.get('id')
            ]
            return {'ok': True, 'profiles': profiles, 'bundled': True}
        except (OSError, json.JSONDecodeError, ValueError):
            pass

    try:
        with _opener.open(f'{base}/profiles', timeout=5) as resp:
            payload = json.loads(resp.read().decode('utf-8', errors='replace'))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError):
        return {'error': 'VoiceStudio 后端未运行或无法连接，请先启动本地服务（默认端口 3900）。'}
    if not isinstance(payload, list):
        return {'error': 'VoiceStudio 返回的音色列表格式无效。'}
    profiles = []
    for item in payload:
        if not isinstance(item, dict):
            continue
        pid = str(item.get('id') or '').strip()
        if not pid:
            continue
        profiles.append({
            'id': pid,
            'name': _fix_mojibake(str(item.get('name') or pid)),
            'kind': str(item.get('kind') or 'clone'),
            'language': str(item.get('language') or 'Auto'),
        })
    return {'ok': True, 'profiles': profiles, 'bundled': False}


def speak_voicestudio(data):
    text = data.get('text')
    profile_id = data.get('profileId')
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 300:
        return {'error': '无效的朗读文本（限 1–300 字符）。'}
    if (not isinstance(profile_id, str) or not 0 < len(profile_id.strip()) <= 128
            or '/' in profile_id or '\\' in profile_id or '..' in profile_id):
        return {'error': '请先在设置中选择有效的克隆音色。'}
    try:
        base = _validate_base(data.get('url'))
    except ValueError as exc:
        return {'error': str(exc)}
    try:
        speed = float(data.get('speed', 1.0))
    except (TypeError, ValueError):
        speed = 1.0
    speed = max(0.5, min(2.0, speed))

    bundle_dir = resolve_voicestudio_dir(data.get('modelDir'))
    if BUNDLED_WORKER.is_file() and is_voicestudio_bundle(bundle_dir) and base == DEFAULT_URL:
        return _call_bundled({
            'action': 'speak',
            'text': ' '.join(text.split()),
            'profileId': profile_id.strip(),
            'speed': speed,
        }, bundle_dir)

    body, ctype = _build_multipart([
        ('text', ' '.join(text.split())),
        ('profile_id', profile_id.strip()),
        ('speed', f'{speed:.2f}'),
    ])
    req = urllib.request.Request(
        f'{base}/generate',
        data=body,
        headers={'Content-Type': ctype},
        method='POST',
    )
    try:
        with _opener.open(req, timeout=90) as resp:
            raw = resp.read()
            resp_ct = (resp.headers.get('Content-Type') or '').lower()
        if 'json' in resp_ct:
            info = json.loads(raw.decode('utf-8', errors='replace'))
            audio_url = info.get('audio_url') or info.get('url') or ''
            if not isinstance(audio_url, str) or not audio_url:
                return {'error': 'VoiceStudio 未返回有效音频。'}
            full_url = urllib.parse.urljoin(base + '/', audio_url)
            parsed_audio = urllib.parse.urlparse(full_url)
            parsed_base = urllib.parse.urlparse(base)
            if (parsed_audio.scheme != 'http'
                    or parsed_audio.hostname != parsed_base.hostname
                    or parsed_audio.port != parsed_base.port):
                return {'error': '拒绝跟随非本机音频地址。'}
            with _opener.open(full_url, timeout=30) as audio_resp:
                raw = audio_resp.read()
    except urllib.error.HTTPError as exc:
        return {'error': f'VoiceStudio 合成失败（HTTP {exc.code}）。'}
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError):
        return {'error': 'VoiceStudio 后端未运行或合成超时。'}
    if not 0 < len(raw) <= 6_000_000:
        return {'error': '音频过长或为空，请缩短朗读片段。'}
    return {'wav': base64.b64encode(raw).decode('ascii'), 'mime': _detect_mime(raw)}
