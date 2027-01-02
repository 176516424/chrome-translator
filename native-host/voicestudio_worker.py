"""Isolated offline OmniVoice / VoiceStudio worker running from native-host/voicestudio/."""
import base64
import contextlib
import io
import json
import msvcrt
import os
from pathlib import Path
import struct
import sys
import wave

ROOT = Path(__file__).resolve().parent
BUNDLE = Path(os.environ.get('SUISHOUYI_VOICESTUDIO_DIR') or (ROOT / 'voicestudio')).resolve()
CACHE = BUNDLE / 'cache'
VOICES = BUNDLE / 'voices'

# Keep all imports and caches strictly inside native-host/voicestudio/.
sys.path[:0] = [str(BUNDLE), str(BUNDLE / 'site-packages')]
os.environ['HF_HOME'] = str(CACHE)
os.environ['HF_HUB_CACHE'] = str(CACHE)
os.environ['HUGGINGFACE_HUB_CACHE'] = str(CACHE)
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['TORCH_HOME'] = str(CACHE / 'torch')

for _stream in (sys.stdin, sys.stdout):
    msvcrt.setmode(_stream.fileno(), os.O_BINARY)

_model = None
_prompts = {}


def _snapshot_dir(repo_folder):
    snaps = CACHE / repo_folder / 'snapshots'
    if not snaps.is_dir():
        raise FileNotFoundError(f'Missing snapshots dir: {snaps}')
    subdirs = [d for d in snaps.iterdir() if d.is_dir()]
    if not subdirs:
        raise FileNotFoundError(f'Empty snapshots dir: {snaps}')
    return subdirs[0]


def _load_profiles():
    manifest = VOICES / 'profiles.json'
    if not manifest.is_file():
        return []
    data = json.loads(manifest.read_text(encoding='utf-8'))
    return data if isinstance(data, list) else []


def _get_model():
    global _model
    if _model is not None:
        return _model
    with contextlib.redirect_stdout(sys.stderr):
        import torch
        from omnivoice import OmniVoice
        _model = OmniVoice.from_pretrained(
            'k2-fsa/OmniVoice',
            local_files_only=True,
            dtype=torch.float32,
        )
        _model.eval()
    return _model


def _load_ref_audio(wav_path):
    """Load PCM WAV via stdlib wave to avoid requiring ffmpeg at runtime."""
    with wave.open(str(wav_path), 'rb') as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    import numpy as np
    import torch
    if sw == 2:
        data = np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype='<i4').astype(np.float32) / 2147483648.0
    elif sw == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        raise ValueError(f'Unsupported WAV sample width: {sw}')
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    return (torch.from_numpy(data.copy()).unsqueeze(0), sr)


def _get_prompt(model, profile):
    pid = profile['id']
    if pid in _prompts:
        return _prompts[pid]
    wav_path = VOICES / profile['file']
    if not wav_path.is_file():
        raise FileNotFoundError(f'Missing reference wav: {wav_path}')
    with contextlib.redirect_stdout(sys.stderr):
        ref = _load_ref_audio(wav_path)
        prompt = model.create_voice_clone_prompt(
            ref_audio=ref,
            ref_text=profile.get('ref_text') or None,
        )
    _prompts[pid] = prompt
    return prompt


def _handle_profiles():
    out = []
    for p in _load_profiles():
        out.append({
            'id': p['id'],
            'name': p['name'],
            'kind': p.get('kind', 'clone'),
            'language': p.get('language', 'Auto'),
        })
    return {'ok': True, 'profiles': out}


def _handle_speak(data):
    text = (data.get('text') or '').strip()
    profile_id = (data.get('profileId') or '').strip()
    if not 0 < len(text) <= 300:
        return {'error': '无效的朗读文本（限 1–300 字符）。'}
    profiles = _load_profiles()
    profile = next((p for p in profiles if p.get('id') == profile_id), None)
    if not profile:
        return {'error': f'内置克隆音色不存在：{profile_id}'}
    try:
        speed = max(0.5, min(2.0, float(data.get('speed', 1.0))))
    except (TypeError, ValueError):
        speed = 1.0
    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np
        import torch
        model = _get_model()
        prompt = _get_prompt(model, profile)
        audio_list = model.generate(
            text=' '.join(text.split()),
            voice_clone_prompt=prompt,
            speed=speed,
        )
        wav_tensor = audio_list[0] if isinstance(audio_list, (list, tuple)) else audio_list
        if isinstance(wav_tensor, torch.Tensor):
            audio = wav_tensor.detach().float().cpu().numpy().reshape(-1)
        else:
            audio = np.asarray(wav_tensor, dtype=np.float32).reshape(-1)
        sr = int(getattr(model, 'sampling_rate', 24000) or 24000)
    if audio.size == 0 or not np.isfinite(audio).all():
        return {'error': '克隆音频生成失败或无效。'}
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wf:
        wf.setparams((1, 2, sr, 0, 'NONE', ''))
        wf.writeframes((np.clip(audio, -1.0, 1.0) * 32767.0).astype('<i2').tobytes())
    return {'wav': base64.b64encode(buf.getvalue()).decode('ascii'), 'mime': 'audio/wav'}


def main():
    src, dst = sys.stdin.buffer, sys.stdout.buffer
    while True:
        header = src.read(4)
        if len(header) != 4:
            return
        size, = struct.unpack('<I', header)
        if not 0 < size <= 2_000_000:
            return
        payload = src.read(size)
        if len(payload) != size:
            return
        try:
            data = json.loads(payload.decode('utf-8'))
            action = data.get('action')
            if action == 'profiles':
                reply = _handle_profiles()
            elif action == 'speak':
                reply = _handle_speak(data)
            else:
                reply = {'error': '未知的 VoiceStudio worker 操作。'}
        except Exception as exc:
            reply = {'error': f'内置克隆音色运行失败：{type(exc).__name__}: {exc}'}
        raw = json.dumps(reply, ensure_ascii=False).encode('utf-8')
        dst.write(struct.pack('<I', len(raw)) + raw)
        dst.flush()


if __name__ == '__main__':
    main()
