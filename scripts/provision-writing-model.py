"""Download portable llama.cpp (CPU x64) and Qwen2.5-1.5B-Instruct Q4_K_M GGUF for offline writing.

Targets:
  llama -> native-host/llama/llama-server.exe + *.dll (~27 MB zip)
  model -> native-host/models/writing-q4/qwen2.5-1.5b-instruct-q4_k_m.gguf (~1.06 GB)

Usage:
  native-host\\python\\python.exe scripts\\provision-writing-model.py [--only=all|llama|model] [--force]
"""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent.parent
LLAMA_DIR = ROOT / 'native-host' / 'llama'
MODEL_DIR = ROOT / 'native-host' / 'models' / 'writing-q4'

LLAMA_URL = 'https://github.com/ggml-org/llama.cpp/releases/download/b13914/llama-b13914-bin-win-cpu-x64.zip'
MODEL_URL = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
MODEL_FILE = MODEL_DIR / 'qwen2.5-1.5b-instruct-q4_k_m.gguf'


def download(url, dest, force=False):
    if dest.is_file() and dest.stat().st_size > 0 and not force:
        print(f'[skip] {dest.relative_to(ROOT)} ({dest.stat().st_size / 1048576:.2f} MB)')
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + '.part')
    curl = shutil.which('curl.exe') or shutil.which('curl')
    if not curl:
        raise RuntimeError('curl is required for resumable downloads.')
    cmd = [curl, '-fL', '-C', '-', '--retry', '3', '--retry-delay', '2']
    proxy = urllib.request.getproxies().get('https') or urllib.request.getproxies().get('http')
    if proxy:
        cmd.extend(['--proxy', proxy])
    cmd.extend(['-o', str(part), url])
    print(f'[download] {url} -> {dest.relative_to(ROOT)}', flush=True)
    res = subprocess.run(cmd)
    if res.returncode != 0:
        raise RuntimeError(f'Download failed (exit {res.returncode}): {url}')
    if not part.is_file() or part.stat().st_size == 0:
        raise RuntimeError(f'Downloaded file is empty: {url}')
    part.replace(dest)
    print(f'[done] {dest.relative_to(ROOT)} ({dest.stat().st_size / 1048576:.2f} MB)', flush=True)


def provision_llama(force=False):
    server = LLAMA_DIR / 'llama-server.exe'
    if server.is_file() and not force:
        print(f'[skip] {server.relative_to(ROOT)} already present')
        return
    zip_path = LLAMA_DIR / 'llama-cpu.zip'
    download(LLAMA_URL, zip_path, force=force)
    LLAMA_DIR.mkdir(parents=True, exist_ok=True)
    extracted = []
    with zipfile.ZipFile(zip_path, 'r') as zf:
        for info in zf.infolist():
            name = Path(info.filename).name
            if not name or info.is_dir():
                continue
            if name.lower() == 'llama-server.exe' or name.lower().endswith('.dll'):
                target = LLAMA_DIR / name
                with zf.open(info) as src, open(target, 'wb') as dst:
                    shutil.copyfileobj(src, dst)
                extracted.append(name)
    zip_path.unlink(missing_ok=True)
    if not server.is_file():
        raise RuntimeError('llama-server.exe was not found in downloaded archive.')
    print(f'[extracted] {len(extracted)} binaries into {LLAMA_DIR.relative_to(ROOT)}', flush=True)


def main():
    parser = argparse.ArgumentParser(description='Provision portable llama.cpp and Qwen2.5-1.5B Q4 writing model.')
    parser.add_argument('--only', choices=('all', 'llama', 'model'), default='all')
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()

    if args.only in ('all', 'llama'):
        print('=== Provisioning llama.cpp (CPU x64) ===', flush=True)
        provision_llama(force=args.force)
    if args.only in ('all', 'model'):
        print('=== Provisioning Qwen2.5-1.5B-Instruct Q4_K_M ===', flush=True)
        download(MODEL_URL, MODEL_FILE, force=args.force)
    print('Writing model provisioning complete.', flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        sys.exit(1)
