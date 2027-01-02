"""Centralized resolution of local models paths."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG_FILE = ROOT / 'config.json'
_MODEL_SUBDIRS = ('en_zh', 'zh_en', 'nllb-600m', 'kitten-tts-nano-0.8', 'syntax-int8', 'writing-q4')


def _read_config():
    if not CONFIG_FILE.is_file():
        return {}
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError, ValueError):
        return {}


def _clean_local_path(raw):
    if not isinstance(raw, str):
        raise ValueError('本地模型目录路径必须是字符串。')
    cleaned = raw.strip().strip('"\'').strip()
    if '\x00' in cleaned:
        raise ValueError('路径包含非法字符。')
    if cleaned.startswith('\\\\') or cleaned.startswith('//'):
        raise ValueError('本地模型目录仅支持本机磁盘路径，不支持网络共享 UNC 路径。')
    candidate = Path(cleaned).expanduser()
    if not candidate.is_absolute():
        candidate = ROOT / candidate
    return candidate.resolve()


def resolve_models_dir(raw_dir=None):
    override = None
    if isinstance(raw_dir, str) and raw_dir.strip().strip('"\'').strip():
        override = raw_dir
    elif os.environ.get('SUISHOUYI_MODELS_DIR', '').strip():
        override = os.environ['SUISHOUYI_MODELS_DIR']
    else:
        cfg_val = _read_config().get('models_dir')
        if isinstance(cfg_val, str) and cfg_val.strip():
            override = cfg_val
    if override is not None:
        candidate = _clean_local_path(override)
        if not candidate.is_dir():
            raise FileNotFoundError(f'指定的本地模型目录不存在：{override.strip().strip(chr(34) + chr(39))}')
        if any((candidate / sub).exists() for sub in _MODEL_SUBDIRS):
            return candidate
        if (candidate / 'models').is_dir():
            return (candidate / 'models').resolve()
        if (candidate / 'runtime' / 'models').is_dir():
            return (candidate / 'runtime' / 'models').resolve()
        if (candidate / 'native-host' / 'models').is_dir():
            return (candidate / 'native-host' / 'models').resolve()
        return candidate
    if (ROOT.parent / 'models').is_dir():
        return (ROOT.parent / 'models').resolve()
    return (ROOT / 'models').resolve()
