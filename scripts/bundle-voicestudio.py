"""Bundle local VoiceStudio/OmniVoice runtime, dependencies, models, and voices into native-host/voicestudio/.

Copies:
  - Standalone CPython 3.11 runtime -> native-host/voicestudio/python/
  - Site-packages dependencies      -> native-host/voicestudio/site-packages/
  - omnivoice inference package     -> native-host/voicestudio/omnivoice/
  - OmniVoice + Higgs tokenizer     -> native-host/voicestudio/cache/
  - Cloned voice profiles + WAVs    -> native-host/voicestudio/voices/

Usage:
  native-host\\python\\python.exe scripts\\bundle-voicestudio.py [--force]
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys

ROOT = Path(__file__).resolve().parent.parent
DST = ROOT / 'native-host' / 'voicestudio'

SRC_PYTHON = Path(os.environ.get('VOICESTUDIO_PYTHON_HOME') or
                  r'C:\Users\Administrator\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none')
SRC_SITE_PACKAGES = Path(os.environ.get('VOICESTUDIO_SITE_PACKAGES') or
                         r'E:\LLM\VoiceStudio\venv\Lib\site-packages')
SRC_OMNIVOICE = Path(os.environ.get('VOICESTUDIO_OMNIVOICE') or r'G:\code\VoiceStudio\omnivoice')
SRC_CACHE = Path(os.environ.get('VOICESTUDIO_CACHE') or r'E:\LLM\VoiceStudio\cache')
SRC_DATA = Path(os.environ.get('VOICESTUDIO_DATA') or r'E:\LLM\VoiceStudio\data')

INFERENCE_MODELS = (
    'models--k2-fsa--OmniVoice',
    'models--eustlb--higgs-audio-v2-tokenizer',
)


def copy_tree(src, dst, ignore_dirs=(), skip_file=None, force=False):
    if not src.exists():
        raise FileNotFoundError(f'Missing source: {src}')
    if force and dst.exists():
        shutil.rmtree(dst)
    copied = 0
    for cur_root, dirs, files in os.walk(src):
        rel_root = Path(cur_root).relative_to(src)
        dirs[:] = [d for d in dirs if d != '__pycache__' and d not in ignore_dirs]
        target_dir = dst / rel_root
        target_dir.mkdir(parents=True, exist_ok=True)
        for fname in files:
            if fname.endswith(('.pyc', '.pyo')):
                continue
            src_file = Path(cur_root) / fname
            if skip_file and skip_file(rel_root, fname):
                continue
            dst_file = target_dir / fname
            if dst_file.is_file() and not force and dst_file.stat().st_size == src_file.stat().st_size:
                continue
            shutil.copy2(src_file, dst_file)
            copied += 1
    return copied


def export_profiles():
    db_path = SRC_DATA / 'omnivoice.db'
    voices_src = SRC_DATA / 'voices'
    voices_dst = DST / 'voices'
    voices_dst.mkdir(parents=True, exist_ok=True)
    if not db_path.is_file():
        raise FileNotFoundError(f'Missing database: {db_path}')

    conn = sqlite3.connect(str(db_path))
    try:
        rows = conn.execute(
            'SELECT id, name, ref_audio_path, ref_text, language, kind, is_demo '
            'FROM voice_profiles ORDER BY is_demo ASC, created_at DESC'
        ).fetchall()
    finally:
        conn.close()

    profiles = []
    for pid, name, ref_audio, ref_text, language, kind, is_demo in rows:
        if not pid or not ref_audio:
            continue
        wav_name = Path(ref_audio).name
        src_wav = voices_src / wav_name
        if not src_wav.is_file():
            print(f'[warn] Missing voice wav for {pid}: {src_wav}')
            continue
        dst_wav = voices_dst / wav_name
        raw_head = src_wav.read_bytes()[:4]
        if raw_head != b'RIFF':
            ff_candidates = list((SRC_DATA / 'media_tools').rglob('ffmpeg.exe')) if (SRC_DATA / 'media_tools').is_dir() else []
            ff = next((p for p in ff_candidates if p.stat().st_size > 1_000_000), None)
            if ff is None:
                found = shutil.which('ffmpeg.exe') or shutil.which('ffmpeg')
                ff = Path(found) if found else None
            if ff is not None:
                import subprocess
                tmp_wav = dst_wav.with_suffix('.pcm.wav')
                res = subprocess.run([str(ff), '-y', '-i', str(src_wav), '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', str(tmp_wav)],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                if res.returncode == 0 and tmp_wav.is_file():
                    tmp_wav.replace(dst_wav)
                else:
                    shutil.copy2(src_wav, dst_wav)
            else:
                shutil.copy2(src_wav, dst_wav)
        else:
            shutil.copy2(src_wav, dst_wav)
        profiles.append({
            'id': str(pid),
            'name': str(name or pid),
            'file': wav_name,
            'ref_text': str(ref_text or ''),
            'language': str(language or 'Auto'),
            'kind': str(kind or 'clone'),
            'is_demo': bool(is_demo),
        })

    manifest = voices_dst / 'profiles.json'
    manifest.write_text(json.dumps(profiles, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return profiles


def main():
    parser = argparse.ArgumentParser(description='Bundle local VoiceStudio runtime into chrome-translator.')
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()

    print('1/5 Copying standalone CPython 3.11 runtime...')
    n = copy_tree(SRC_PYTHON, DST / 'python', force=args.force)
    print(f'    copied {n} files -> native-host/voicestudio/python/')

    print('2/5 Copying VoiceStudio site-packages (skipping external editable stubs)...')
    def skip_pkg(rel_root, fname):
        low = fname.lower()
        if rel_root == Path('.') and low.endswith('.pth'):
            return True
        if rel_root == Path('.') and low.startswith('_editable_impl_'):
            return True
        if rel_root.parts and rel_root.parts[0].lower().startswith('omnivoice') and rel_root.parts[0].endswith('.dist-info'):
            return True
        return False

    n = copy_tree(SRC_SITE_PACKAGES, DST / 'site-packages', skip_file=skip_pkg, force=args.force)
    print(f'    copied {n} files -> native-host/voicestudio/site-packages/')

    print('3/5 Copying omnivoice inference package...')
    n = copy_tree(SRC_OMNIVOICE, DST / 'omnivoice', ignore_dirs=('training', 'eval'), force=args.force)
    print(f'    copied {n} files -> native-host/voicestudio/omnivoice/')

    print('4/5 Copying inference models (OmniVoice + Higgs tokenizer; skipping Whisper)...')
    for model_dir in INFERENCE_MODELS:
        n = copy_tree(SRC_CACHE / model_dir, DST / 'cache' / model_dir, force=args.force)
        print(f'    copied {n} files -> native-host/voicestudio/cache/{model_dir}')

    print('5/5 Exporting voice profiles and reference WAVs...')
    profiles = export_profiles()
    print(f'    exported {len(profiles)} profiles: {[p["name"] for p in profiles]}')
    print('Done. Self-contained VoiceStudio bundle is ready at native-host/voicestudio/.')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        sys.exit(1)
