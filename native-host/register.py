"""Register the offline host for a single Chrome extension, current user only."""
import json
from pathlib import Path
import re
import winreg

root = Path(__file__).resolve().parent
name = 'com.suishouyi.ct2'
key = r'Software\Google\Chrome\NativeMessagingHosts' + '\\' + name
manifest = root / 'host.json'
launcher = root / 'launch.cmd'


def register(extension_id):
    if not re.fullmatch('[a-p]{32}', extension_id):
        raise ValueError('Invalid extension ID: expected 32 letters a-p.')
    if not launcher.is_file() or not (root / 'host.py').is_file():
        raise FileNotFoundError('Missing launch.cmd or host.py')
    data = {'name': name, 'description': 'Offline translation', 'type': 'stdio',
            'path': str(launcher), 'allowed_origins': [f'chrome-extension://{extension_id}/']}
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
    print('Registered and verified:', manifest, extension_id)


if __name__ == '__main__':
    try:
        register(input('Paste Chrome extension ID (32 letters): ').strip())
    except (ValueError, OSError, EOFError) as exc:
        raise SystemExit(str(exc))
