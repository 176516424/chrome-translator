"""Download optional INT8 quantized models for native-host (user-invoked only).

Targets:
  nllb   -> native-host/models/nllb-600m/   (JustFrederik/nllb-200-distilled-600M-ct2-int8, ~601 MB)
  syntax -> native-host/models/syntax-int8/ (codewithkyrian/bert-english-uncased-finetuned-pos, ~105 MB)

Uses curl.exe -fL -C - with .part temp files for resumable downloads.
Usage:
  native-host\\python\\python.exe scripts\\provision-quantized-host.py [--only=all|nllb|syntax] [--force]
"""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / 'native-host' / 'models'

TARGETS = {
    'nllb': {
        'base': 'https://huggingface.co/JustFrederik/nllb-200-distilled-600M-ct2-int8/resolve/main',
        'dest': MODELS / 'nllb-600m',
        'files': [
            ('config.json', 'model/config.json'),
            ('model.bin', 'model/model.bin'),
            ('shared_vocabulary.txt', 'model/shared_vocabulary.txt'),
            ('sentencepiece.bpe.model', 'sentencepiece.model'),
        ],
    },
    'syntax': {
        'base': 'https://huggingface.co/codewithkyrian/bert-english-uncased-finetuned-pos/resolve/main',
        'dest': MODELS / 'syntax-int8',
        'files': [
            ('onnx/model_quantized.onnx', 'model.onnx'),
            ('config.json', 'config.json'),
            ('vocab.txt', 'vocab.txt'),
        ],
    },
}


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
    print(f'[download] {url} -> {dest.relative_to(ROOT)}')
    res = subprocess.run(cmd)
    if res.returncode != 0:
        raise RuntimeError(f'Download failed (exit {res.returncode}): {url}')
    if not part.is_file() or part.stat().st_size == 0:
        raise RuntimeError(f'Downloaded file is empty: {url}')
    part.replace(dest)
    print(f'[done] {dest.relative_to(ROOT)} ({dest.stat().st_size / 1048576:.2f} MB)')


def main():
    parser = argparse.ArgumentParser(description='Provision optional INT8 models for native-host.')
    parser.add_argument('--only', choices=('all', 'nllb', 'syntax'), default='all')
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()

    selected = ['nllb', 'syntax'] if args.only == 'all' else [args.only]
    for name in selected:
        spec = TARGETS[name]
        print(f'=== Provisioning {name} ===')
        for src_rel, dst_rel in spec['files']:
            download(f"{spec['base']}/{src_rel}", spec['dest'] / dst_rel, force=args.force)
    print('All requested models are ready.')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        sys.exit(1)
