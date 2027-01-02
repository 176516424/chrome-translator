"""Register the offline host for Chrome extension(s), current user only."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import winreg

root = Path(__file__).resolve().parent
name = 'com.suishouyi.ct2'
key = r'Software\Google\Chrome\NativeMessagingHosts' + '\\' + name
manifest = root / 'host.json'
config_file = root / 'config.json'
launcher = root / 'launch.cmd'
_EXT_ID_RE = re.compile(r'^[a-p]{32}$')
_ORIGIN_RE = re.compile(r'^chrome-extension://([a-p]{32})/$')


def extension_id_from_key(key_b64):
    digest = hashlib.sha256(base64.b64decode(key_b64)).digest()[:16]
    return ''.join(chr(ord('a') + nibble) for b in digest for nibble in (b >> 4, b & 0x0F))


def detect_manifest_id():
    for candidate in (root.parent / 'extension' / 'manifest.json', root.parent / 'manifest.json'):
        if not candidate.is_file():
            continue
        try:
            data = json.loads(candidate.read_text(encoding='utf-8'))
            key_b64 = data.get('key')
            if isinstance(key_b64, str) and key_b64.strip():
                return extension_id_from_key(key_b64.strip())
        except (OSError, json.JSONDecodeError, ValueError):
            continue
    return None


def _existing_origins():
    if not manifest.is_file():
        return []
    try:
        data = json.loads(manifest.read_text(encoding='utf-8'))
        raw = data.get('allowed_origins') or []
        return [o for o in raw if isinstance(o, str) and _ORIGIN_RE.fullmatch(o)]
    except (OSError, json.JSONDecodeError, ValueError):
        return []


def write_models_config(models_dir):
    cleaned = models_dir.strip().strip('"\'').strip()
    if cleaned.startswith('\\\\') or cleaned.startswith('//'):
        raise ValueError('本地模型目录仅支持本机磁盘路径，不支持网络共享 UNC 路径。')
    resolved = str(Path(cleaned).expanduser().resolve())
    if not Path(resolved).is_dir():
        raise FileNotFoundError(f'Models directory does not exist: {resolved}')
    current = {}
    if config_file.is_file():
        try:
            loaded = json.loads(config_file.read_text(encoding='utf-8'))
            if isinstance(loaded, dict):
                current = loaded
        except (OSError, json.JSONDecodeError, ValueError):
            current = {}
    current['models_dir'] = resolved
    tmp = config_file.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(current, indent=2, ensure_ascii=False), encoding='utf-8')
    tmp.replace(config_file)
    print('Saved default models_dir:', resolved)


def register(extension_ids, replace_origins=False):
    if not launcher.is_file() or not (root / 'host.py').is_file():
        raise FileNotFoundError('Missing launch.cmd or host.py')
    valid_ids = []
    for ext_id in extension_ids:
        ext_id = ext_id.strip()
        if not _EXT_ID_RE.fullmatch(ext_id):
            raise ValueError(f'Invalid extension ID ({ext_id}): expected 32 letters a-p.')
        if ext_id not in valid_ids:
            valid_ids.append(ext_id)
    if not valid_ids:
        raise ValueError('No valid extension ID provided.')
    origins = [] if replace_origins else _existing_origins()
    for ext_id in valid_ids:
        origin = f'chrome-extension://{ext_id}/'
        if origin not in origins:
            origins.append(origin)
    data = {
        'name': name,
        'description': 'Offline translation',
        'type': 'stdio',
        'path': str(launcher),
        'allowed_origins': origins,
    }
    temp = manifest.with_suffix('.json.tmp')
    temp.write_text(json.dumps(data, indent=2), encoding='utf-8')
    temp.replace(manifest)
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, key, 0,
                            winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE) as handle:
        winreg.SetValueEx(handle, '', 0, winreg.REG_SZ, str(manifest))
        if winreg.QueryValueEx(handle, '') != (str(manifest), winreg.REG_SZ):
            raise OSError('Registry verification failed')
    if json.loads(manifest.read_text(encoding='utf-8')) != data:
        raise OSError('Manifest verification failed')
    print('Registered and verified:', manifest)
    print('Allowed origins:', ', '.join(origins))


def main():
    parser = argparse.ArgumentParser(description='Register Suishouyi offline native host.')
    parser.add_argument('--auto', action='store_true', help='Auto-detect fixed extension ID from manifest.json key.')
    parser.add_argument('--id', dest='ids', action='append', default=[], help='Chrome extension ID (32 letters a-p). Repeatable.')
    parser.add_argument('--models-dir', dest='models_dir', default=None, help='Optional default local models directory written to config.json.')
    parser.add_argument('--replace-origins', action='store_true', help='Replace existing allowed_origins instead of merging.')
    args = parser.parse_args()

    ids = list(args.ids)
    fixed_id = detect_manifest_id()
    if args.auto:
        if fixed_id:
            ids.insert(0, fixed_id)
        elif not ids:
            raise ValueError('Could not detect fixed extension ID from manifest.json key.')
    elif not ids:
        if fixed_id:
            entered = input(f'Press Enter to register fixed ID [{fixed_id}], or paste custom 32-letter ID: ').strip()
            ids.append(entered or fixed_id)
        else:
            ids.append(input('Paste Chrome extension ID (32 letters): ').strip())

    register(ids, replace_origins=args.replace_origins)
    if args.models_dir:
        write_models_config(args.models_dir)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, EOFError) as exc:
        raise SystemExit(str(exc))
