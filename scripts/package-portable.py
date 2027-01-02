"""Build a portable Windows distribution of Suishouyi mirroring the clean extension/runtime/models layout.

Usage:
  runtime\\python\\python.exe scripts\\package-portable.py [options]

Options:
  --out <dir>        Output directory (default: dist/suishouyi-portable)
  --copy             Always copy files instead of using same-drive hardlinks
  --no-nllb          Exclude models/nllb-600m to save ~601 MB
  --no-writing       Exclude runtime/llama and models/writing-q4 (~1.1 GB)
  --models-dir <dir> External models directory (skips copying models/ and writes runtime/config.json)
"""
import argparse
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
EXT_SRC = ROOT / 'extension'
RUNTIME_SRC = ROOT / 'runtime'
MODELS_SRC = ROOT / 'models'
DEFAULT_OUT = ROOT / 'dist' / 'suishouyi-portable'

RUNTIME_DIRS = ('python', 'packages', 'tools-packages', 'speech-packages')
BASE_MODEL_DIRS = ('en_zh', 'zh_en', 'kitten-tts-nano-0.8', 'syntax-int8')
SKIP_DIR_NAMES = {'__pycache__'}
SKIP_ROOT_FILES = {'host.json', 'config.json'}


def _transfer_file(src, dst, force_copy=False):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists():
        dst.unlink()
    if not force_copy:
        try:
            os.link(src, dst)
            return
        except OSError:
            pass
    shutil.copy2(src, dst)


def _transfer_tree(src_dir, dst_dir, force_copy=False):
    count = 0
    total_bytes = 0
    for cur_root, dirnames, filenames in os.walk(src_dir):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIR_NAMES]
        cur_path = Path(cur_root)
        rel = cur_path.relative_to(src_dir)
        out_root = dst_dir / rel
        out_root.mkdir(parents=True, exist_ok=True)
        for fname in filenames:
            if fname.endswith('.pyc'):
                continue
            sp = cur_path / fname
            dp = out_root / fname
            _transfer_file(sp, dp, force_copy=force_copy)
            count += 1
            total_bytes += sp.stat().st_size
    return count, total_bytes


def _write_launcher_and_readme(out_dir, models_external=None, include_nllb=True, include_writing=True):
    launcher = ROOT / '一键注册本机服务.cmd'
    if launcher.is_file():
        shutil.copy2(launcher, out_dir / '一键注册本机服务.cmd')

    models_note = (
        f'已配置外部模型目录：{models_external}（若移动了该目录，请重新设置）。'
        if models_external
        else '默认模型已内置在 models\\（含 en_zh、zh_en、kitten-tts-nano-0.8、syntax-int8'
             + ('、nllb-600m' if include_nllb else '')
             + ('、writing-q4' if include_writing else '')
             + '）。'
    )
    readme = f"""随手译 · 便携离线量化版使用说明
====================================

目录结构：
- extension\\   Chrome 扩展源码（轻量秒加载）
- runtime\\     本机离线宿主与推理程序（Python / CTranslate2 / ONNX / llama.cpp）
- models\\      全部本机量化模型（可独立迁移到其他磁盘）

两步启用：
1. 将整个 suishouyi-portable 文件夹复制到任意 Windows 电脑本机磁盘（如 D:\\suishouyi-portable）。
2. 双击运行「一键注册本机服务.cmd」（自动绑定固定扩展 ID，无需手动输入）。
3. 在 Chrome 打开 chrome://extensions/，开启右上角「开发者模式」，
   点击「加载已解压的扩展程序」，选择本目录下的 extension 文件夹。

模型目录说明：
- {models_note}
- 如需把模型移到其他磁盘目录（例如 D:\\suishouyi-models），有两种方式：
  方式 A：打开随手译设置 → 常规设置 → 「本地模型目录」，填入路径并保存，点击「检测本机离线服务」确认。
  方式 B：命令行执行：
    runtime\\register.cmd --auto --models-dir "D:\\suishouyi-models"

注意事项：
- 若移动了整个 suishouyi-portable 文件夹的位置，只需重新双击一次「一键注册本机服务.cmd」。
- 本地模型目录仅支持本机磁盘路径，不支持网络共享 UNC 路径（\\\\server\\share）。
- 仅在需要多语种或对照时才需切换到「Google 网页翻译（在线）」。
"""
    (out_dir / '使用说明.txt').write_text(readme, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description='Package portable Suishouyi distribution.')
    parser.add_argument('--out', default=str(DEFAULT_OUT), help='Output directory path.')
    parser.add_argument('--copy', action='store_true', help='Always copy files instead of hardlinking.')
    parser.add_argument('--no-nllb', action='store_true', help='Exclude nllb-600m model.')
    parser.add_argument('--no-writing', action='store_true', help='Exclude llama.cpp and writing-q4 model.')
    parser.add_argument('--models-dir', default=None, help='Use external models dir instead of bundling models/.')
    args = parser.parse_args()

    out_dir = Path(args.out).resolve()
    ext_dir = out_dir / 'extension'
    rt_dir = out_dir / 'runtime'
    mod_dir = out_dir / 'models'

    if out_dir.exists():
        shutil.rmtree(out_dir)
    ext_dir.mkdir(parents=True, exist_ok=True)
    rt_dir.mkdir(parents=True, exist_ok=True)

    # 1. Clean extension/
    ext_count, ext_bytes = _transfer_tree(EXT_SRC, ext_dir, force_copy=True)
    for meta in ('LICENSE', 'README.md'):
        if (ROOT / meta).is_file():
            shutil.copy2(ROOT / meta, ext_dir / meta)
            ext_count += 1
            ext_bytes += (ROOT / meta).stat().st_size

    # 2. runtime/
    rt_count = 0
    rt_bytes = 0
    for item in RUNTIME_SRC.iterdir():
        if not item.is_file() or item.name in SKIP_ROOT_FILES:
            continue
        if item.suffix.lower() == '.py' or item.name in ('launch.cmd', 'register.cmd'):
            _transfer_file(item, rt_dir / item.name, force_copy=args.copy)
            rt_count += 1
            rt_bytes += item.stat().st_size

    for dname in RUNTIME_DIRS:
        src = RUNTIME_SRC / dname
        if src.is_dir():
            c, b = _transfer_tree(src, rt_dir / dname, force_copy=args.copy)
            rt_count += c
            rt_bytes += b

    if not args.no_writing and (RUNTIME_SRC / 'llama').is_dir():
        c, b = _transfer_tree(RUNTIME_SRC / 'llama', rt_dir / 'llama', force_copy=args.copy)
        rt_count += c
        rt_bytes += b

    # 3. models/
    mod_count = 0
    mod_bytes = 0
    if args.models_dir:
        models_external = str(Path(args.models_dir).expanduser().resolve())
        (rt_dir / 'config.json').write_text(
            json.dumps({'models_dir': models_external}, indent=2, ensure_ascii=False),
            encoding='utf-8',
        )
    else:
        models_external = None
        mod_dir.mkdir(parents=True, exist_ok=True)
        model_names = list(BASE_MODEL_DIRS)
        if not args.no_nllb:
            model_names.append('nllb-600m')
        if not args.no_writing:
            model_names.append('writing-q4')
        for mname in model_names:
            src = MODELS_SRC / mname
            if src.is_dir():
                c, b = _transfer_tree(src, mod_dir / mname, force_copy=args.copy)
                mod_count += c
                mod_bytes += b

    _write_launcher_and_readme(
        out_dir,
        models_external=models_external,
        include_nllb=not args.no_nllb,
        include_writing=not args.no_writing and (RUNTIME_SRC / 'llama').is_dir() and (MODELS_SRC / 'writing-q4').is_dir(),
    )

    print(f'Portable package ready: {out_dir}')
    print(f'  extension/: {ext_count} files, {ext_bytes / (1024 * 1024):.2f} MB')
    print(f'  runtime/:   {rt_count} files, {rt_bytes / (1024 * 1024):.1f} MB')
    print(f'  models/:    {mod_count} files, {mod_bytes / (1024 * 1024):.1f} MB')


if __name__ == '__main__':
    main()
