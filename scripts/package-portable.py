"""Build a portable Windows distribution of Suishouyi (extension separated from runtime).

Usage:
  native-host\\python\\python.exe scripts\\package-portable.py [options]

Options:
  --out <dir>        Output directory (default: dist/suishouyi-portable)
  --copy             Always copy files instead of using same-drive hardlinks
  --no-nllb          Exclude models/nllb-600m to save ~601 MB
  --no-voicestudio   Exclude voicestudio/ cloned voice bundle to save ~4.2 GB
  --models-dir <dir> External models directory (skips copying models/ and writes runtime/config.json)
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent.parent
NATIVE = ROOT / 'native-host'
DEFAULT_OUT = ROOT / 'dist' / 'suishouyi-portable'

EXT_ROOT_EXTS = {'.html', '.css', '.js'}
EXT_FIXED_FILES = ('manifest.json', 'LICENSE', 'README.md')
EXT_SUBDIRS = ('shared', 'dictionary')

RUNTIME_DIRS = ('python', 'packages', 'tools-packages', 'speech-packages')
BASE_MODEL_DIRS = ('en_zh', 'zh_en', 'kitten-tts-nano-0.8', 'syntax-int8')
SKIP_DIR_NAMES = {'__pycache__'}
SKIP_FILE_NAMES = {'host.json', 'config.json'}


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
                # Keep .pyc inside voicestudio site-packages to avoid slow cold imports
                if 'voicestudio' not in cur_path.parts:
                    continue
            sp = cur_path / fname
            dp = out_root / fname
            _transfer_file(sp, dp, force_copy=force_copy)
            count += 1
            total_bytes += sp.stat().st_size
    return count, total_bytes


def _write_launcher_and_readme(out_dir, models_external=None, include_nllb=True, include_vs=True, include_writing=True):
    cmd = """@echo off
chcp 65001 >nul
setlocal
echo ============================================
echo   随手译 便携离线版 - 一键注册本机服务
echo ============================================
echo.
set "CT2_NO_PAUSE=1"
call "%~dp0runtime\\register.cmd" --auto
set "rc=%errorlevel%"
echo.
if not "%rc%"=="0" (
  echo [失败] 注册未完成，请检查目录是否完整且位于本机磁盘。
  pause
  exit /b %rc%
)
echo [完成] 已自动绑定固定扩展 ID，无需手动输入。
echo.
echo 下一步（只需操作一次）：
echo   1. 在 Chrome 地址栏打开 chrome://extensions/
echo   2. 开启右上角「开发者模式」
echo   3. 点击「加载已解压的扩展程序」，选择本目录下的 extension 文件夹：
echo      %~dp0extension
echo.
pause
exit /b 0
"""
    (out_dir / '一键注册本机服务.cmd').write_text(cmd, encoding='utf-8')

    models_note = (
        f'已配置外部模型目录：{models_external}（若移动了该目录，请重新设置）。'
        if models_external
        else '默认模型已内置在 runtime\\models\\（含 en_zh、zh_en、kitten-tts-nano-0.8、syntax-int8'
             + ('、nllb-600m' if include_nllb else '')
             + ('、writing-q4' if include_writing else '')
             + '）。'
    )
    vs_note = (
        '已内置 VoiceStudio 克隆音色（runtime\\voicestudio\\）。'
        if include_vs
        else '未打包 VoiceStudio 克隆音色（如需使用请复制 voicestudio\\ 目录或连接本机 3900 服务）。'
    )
    readme = f"""随手译 · 便携离线量化版使用说明
====================================

特点：
- 默认使用本机 INT8 量化离线中英模型（免下载、免 API、开箱即用）。
- 扩展目录（extension\\）与大体积运行时（runtime\\）分离，Chrome 加载秒开。
- manifest.json 已固定扩展 ID，拷到其他 Windows 电脑无需手动粘贴扩展 ID。

两步启用：
1. 将整个 suishouyi-portable 文件夹复制到任意 Windows 电脑本机磁盘（如 D:\\suishouyi-portable）。
2. 双击运行「一键注册本机服务.cmd」。
3. 在 Chrome 打开 chrome://extensions/，开启右上角「开发者模式」，
   点击「加载已解压的扩展程序」，选择本目录下的 extension 文件夹。

模型目录说明：
- {models_note}
- {vs_note}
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
    parser.add_argument('--no-voicestudio', action='store_true', help='Exclude voicestudio bundle.')
    parser.add_argument('--no-writing', action='store_true', help='Exclude llama.cpp and writing-q4 model.')
    parser.add_argument('--models-dir', default=None, help='Use external models dir instead of bundling models/.')
    args = parser.parse_args()

    out_dir = Path(args.out).resolve()
    ext_dir = out_dir / 'extension'
    rt_dir = out_dir / 'runtime'

    if out_dir.exists():
        shutil.rmtree(out_dir)
    ext_dir.mkdir(parents=True, exist_ok=True)
    rt_dir.mkdir(parents=True, exist_ok=True)

    # 1. Clean extension/
    ext_count = 0
    ext_bytes = 0
    for item in ROOT.iterdir():
        if not item.is_file():
            continue
        if (item.name in EXT_FIXED_FILES
                or item.suffix.lower() in EXT_ROOT_EXTS
                or (item.name.startswith('icon') and item.suffix.lower() == '.png')):
            shutil.copy2(item, ext_dir / item.name)
            ext_count += 1
            ext_bytes += item.stat().st_size
    for sub in EXT_SUBDIRS:
        src_sub = ROOT / sub
        if src_sub.is_dir():
            c, b = _transfer_tree(src_sub, ext_dir / sub, force_copy=True)
            ext_count += c
            ext_bytes += b

    # Sanity check: extension/ must not contain runtime/dev folders.
    for forbidden in ('native-host', 'tests', 'scripts', '.git', 'dist', 'vendor'):
        if (ext_dir / forbidden).exists():
            raise RuntimeError(f'Forbidden path found in extension/: {forbidden}')

    # 2. runtime/
    rt_count = 0
    rt_bytes = 0
    for item in NATIVE.iterdir():
        if not item.is_file():
            continue
        if item.name in SKIP_FILE_NAMES:
            continue
        if item.suffix.lower() == '.py' or item.name in ('launch.cmd', 'register.cmd'):
            _transfer_file(item, rt_dir / item.name, force_copy=args.copy)
            rt_count += 1
            rt_bytes += item.stat().st_size

    for dname in RUNTIME_DIRS:
        src = NATIVE / dname
        if src.is_dir():
            c, b = _transfer_tree(src, rt_dir / dname, force_copy=args.copy)
            rt_count += c
            rt_bytes += b

    if not args.no_writing and (NATIVE / 'llama').is_dir():
        c, b = _transfer_tree(NATIVE / 'llama', rt_dir / 'llama', force_copy=args.copy)
        rt_count += c
        rt_bytes += b

    if args.models_dir:
        models_external = str(Path(args.models_dir).expanduser().resolve())
        (rt_dir / 'config.json').write_text(
            json.dumps({'models_dir': models_external}, indent=2, ensure_ascii=False),
            encoding='utf-8',
        )
    else:
        models_external = None
        model_names = list(BASE_MODEL_DIRS)
        if not args.no_nllb:
            model_names.append('nllb-600m')
        if not args.no_writing:
            model_names.append('writing-q4')
        for mname in model_names:
            src = NATIVE / 'models' / mname
            if src.is_dir():
                c, b = _transfer_tree(src, rt_dir / 'models' / mname, force_copy=args.copy)
                rt_count += c
                rt_bytes += b

    if not args.no_voicestudio and (NATIVE / 'voicestudio').is_dir():
        c, b = _transfer_tree(NATIVE / 'voicestudio', rt_dir / 'voicestudio', force_copy=args.copy)
        rt_count += c
        rt_bytes += b

    _write_launcher_and_readme(
        out_dir,
        models_external=models_external,
        include_nllb=not args.no_nllb,
        include_vs=not args.no_voicestudio and (NATIVE / 'voicestudio').is_dir(),
        include_writing=not args.no_writing and (NATIVE / 'llama').is_dir() and (NATIVE / 'models' / 'writing-q4').is_dir(),
    )

    print(f'Portable package ready: {out_dir}')
    print(f'  extension/: {ext_count} files, {ext_bytes / (1024 * 1024):.2f} MB')
    print(f'  runtime/:   {rt_count} files, {rt_bytes / (1024 * 1024):.1f} MB')


if __name__ == '__main__':
    main()
