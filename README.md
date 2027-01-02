# 随手译（chrome-translator）

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg) ![Chrome](https://img.shields.io/badge/Chrome-138%2B-blue) ![Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen) ![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

**一款注重隐私的 Chrome 翻译与英语学习扩展：翻译、查词、句子精读、单词本、发音训练，全部本地完成，零依赖、无构建步骤。**

- 默认使用本机 **CTranslate2 INT8 量化离线中英翻译**，免下载、免 API；不使用在线引擎时，扩展没有任何对外请求。
- 不接入任何自建服务端，不上传、不收集任何用户数据。
- 扩展本体为纯原生 JS（无 npm 依赖、无打包流程），`extension/` 目录仅 ~0.42 MB，Chrome 加载秒开。

## ✨ 功能特性

| 模块 | 能力 |
|---|---|
| **翻译引擎** | 默认本机 CTranslate2 INT8 离线中英（Opus-MT，可选 NLLB-200-600M）；可选 Google 在线翻译，瞬时失败自动降级（`web → ct2`），降级不改写用户偏好 |
| **划词翻译** | 选中即译 / 右键 / Alt+T / 双击离线查词 / Alt 悬停查词；浮窗用 closed shadow root 承载，不向页面 DOM 写入扩展标识 |
| **整页双语阅读** | 视口懒加载（IntersectionObserver），双语/原文/译文切换，最多 400 段 / 180000 字符，`<code>` 等行内元素占位保护 |
| **句子精读** | 主谓宾标注、词性标记、时态语态与从句分析（本地规则推测，不作语法判分依据） |
| **离线词典** | CSV / MDX 2.x 导入（≤64 MiB）、前缀候选、词形还原与拼写纠错、多库对照、自定义术语表 |
| **智能单词本** | 语境收藏与原句练习、间隔复习（今日计划）、随机复习、听写/例句填空、主题分类、JSON/Markdown 明文备份 |
| **学习统计** | 每日学习首页、7/30 天柱形图、连续打卡、周报月报、84 天复习热力图 |
| **语法训练** | 64 道内置分级题（主谓宾/词性/变形/时态）、错题本、个人语法报告与薄弱点强化 |
| **发音训练** | 44 个音标学习、自然拼读、音节拆分与三步跟读、16 组易混词辨析 |
| **离线语音** | KittenTTS 英文朗读（8 个美式音色，下一句预合成）；中文回退系统语音 |
| **英文写作助手** | Chrome 原生 Proofreader / Rewriter（纠错与润色，逐条采纳） |
| **Chrome 侧边栏** | `sidePanel` 常驻右侧查词、翻译与精读 |
| **便携分发** | 一键打包 `extension/` + `runtime/` 便携包，拷贝到其他 Windows 电脑双击注册即用 |

## 📦 安装

**环境要求**：桌面 Chrome 138+；本机离线功能（离线翻译、KittenTTS、增强查词）需要 Windows。

### 1. 加载扩展

1. 打开 `chrome://extensions/`，开启右上角「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择仓库中的 `extension/` 目录（含 `manifest.json`）。
3. 更新版本后点击「重新加载」，并刷新已打开的网页。

### 2.（可选）启用本机离线引擎

扩展不附运行时与模型，按需获取：

```text
# 方式 A：便携包（推荐新电脑）
runtime/python/python.exe scripts/package-portable.py   # 生成 dist/suishouyi-portable/
# 方式 B：源码目录直接补齐
runtime/python/python.exe scripts/provision-quantized-host.py   # 下载 NLLB / 词性模型
```

然后双击根目录的 **「一键注册本机服务.cmd」**（或运行 `runtime/register.cmd --auto`）注册本机宿主，最后在「设置 → 常规设置」用「检测本机离线服务」自检。

模型目录可在「设置 → 常规设置 → 本地模型目录」指定，或写入 `runtime/config.json` / 环境变量 `SUISHOUYI_MODELS_DIR`；默认使用 `models/en_zh`、`models/zh_en`（Opus-MT INT8），可选 `models/nllb-600m`。

## 🚀 使用

- 弹窗顶部可切换 Google 在线与本地引擎。Ctrl+Enter 翻译。独立窗口在宽屏下采用双栏；默认不保留会话，打开独立窗口不会自动转移文本。
- 在线翻译会将原文作为查询参数发送给 Google，非公开接口可能发生变化。敏感资料请选本地。语音只选择本机语音包。
- 划词：普通网页上可右键翻译或使用 Alt+T（冲突时在 `chrome://extensions/shortcuts` 修改）。常驻按钮需在弹窗授权本站后刷新，在线模式还需授权 Google。卡片可固定，Esc 关闭。关闭可中止后续请求，无法撤回已经发出的文字。
- 设置 → 网页划词：排除名单优先于本地限定名单。域名含子域名，仅影响划词，不影响手动输入。选中即翻译默认关闭。设置 → 隐私与权限可撤销授权。
- 设置 → 翻译记录：选择专用目录并测试写入。每日 Markdown 明文保存，默认按原文和翻译方向去重。冲突或授权失效时请检查目录，再点授权并补写。不要同时用其他程序修改当天文件，版本检查不能完全避免外部写入竞争。

## 📁 目录结构

```text
├── extension/              ← Chrome 直接加载此目录（~0.42 MB 秒开）
│   ├── manifest.json       (固定扩展 ID: kcdlpbbchopepcblgljkocpafmnapkgn)
│   ├── assets/             (图标)
│   ├── pages/              (popup / settings / book 及对应 UI 模块)
│   ├── background/         (sw.js 及各后台 worker)
│   ├── content/            (selection.js, page-reader.js)
│   ├── engines/            (翻译、Q4 写作、语音、收藏、单词本引擎)
│   ├── dictionary/         (离线词典 CSV/MDX 解析与渲染)
│   └── shared/             (语言工具、偏好、语法精读、音标、题库、主题)
├── runtime/                ← 本机宿主脚本与轻量运行环境（Python / CTranslate2 / ONNX / llama.cpp）
├── models/                 ← 量化模型统一目录（en_zh, zh_en, kitten, syntax-int8, nllb-600m, writing-q4）
├── scripts/                ← 模型下载与便携打包脚本
├── tests/                  ← 自动化测试
└── 一键注册本机服务.cmd     ← 双击自动注册本机服务
```

## 🧪 开发与测试

在仓库根目录使用 Node.js 24 运行：

```bash
node --test tests/regression.cjs     # 回归测试
node tests/layout.cjs                # 布局测试（默认 Windows Chrome，可用 CHROME_BIN 指定）
node tests/dictionary.cjs            # 词典 Worker 导入与查询（临时 Chrome 配置，仅监听本机回环地址）
```

如已配置本机 `runtime/` 与模型，可额外运行 `node tests/ct2.cjs`、`node tests/kitten.cjs` 和 `runtime/python/python.exe tests/offline-tools.py` 验证离线翻译、语音合成与增强查词；`node tests/benchmark.cjs`（支持 `--json`、`--model=<opus-mt|nllb-600m>`、`--compare`）可输出离线翻译 chrF / 术语命中 / 延迟对比与句子理解解析率 / 准确率基线。

发布前在真实扩展中验证首次授权、划词及取消、模型下载与复用、语音播放、Markdown 目录重授权与去重。布局测试不能替代这些步骤。

## 🔒 隐私承诺

- 翻译、查词、精读、发音练习、词汇复习全部在本地完成，不接入任何自建服务端，不上传、不收集任何用户数据。
- 唯一的联网出口是可选的 Google 网页翻译：仅当你主动选择「Google 在线」引擎并授权相应网站时，选中的文字才会作为查询参数发送给 Google。不使用 Google 在线引擎时，扩展本身没有任何对外请求。
- 本机宿主（`runtime/`）纯本地运行，不监听外网、不上传数据；离线模型下载仅发生在你主动运行 `scripts/provision-quantized-host.py` 或 `scripts/provision-writing-model.py` 时，来自 Hugging Face 等上游公开地址。扩展运行期间不会自动联网下载任何模型。
- 复习记录、词典库、语法成绩、原句语境等全部数据仅存于本机 IndexedDB 和你指定的备份目录，卸载扩展即丢失，请按需自行备份。

## ⚖️ 第三方内容与边界

- 本项目不附带任何词典数据。CSV / MDX 词库须由用户自行提供并确认有权使用；扩展只做本地解析，不校验来源合法性。
- Proofreader / Rewriter（英文纠错与润色）依赖浏览器内置 AI API（Chrome 138+），由 Chrome 按其自身条款下载和运行模型，本项目只做调用；Chrome 内置 `Translator` 引擎已移除，离线翻译统一由本机 CTranslate2 INT8 模型提供。
- Google 网页翻译走的是非公开接口，可能随 Google 调整而失效，不作为承诺功能。
- 内置语法题、音标表、拼读规律和易混词为作者手工整理的练习素材，随项目按 MIT 协议提供，不构成教学承诺。

### 本机运行时与模型的第三方组件（可选，不随 Git 分发）

`runtime/` 相关运行时与模型不纳入 Git 仓库，由用户通过脚本或便携分发包自行获取。本仓库代码以 MIT 开源；以下第三方组件按其各自许可证分发，本项目仅为便利调用与打包，不修改其权利义务：

| 组件 | 来源 | 许可证 |
|---|---|---|
| CTranslate2 推理运行时 | OpenNMT/CTranslate2 | MIT |
| Opus-MT 中英 INT8 模型 | Helsinki-NLP `opus-mt-en-zh` / `opus-mt-zh-en` | Apache-2.0 |
| NLLB 离线翻译（可选） | `facebook/nllb-200-distilled-600M` 的 CT2 INT8 转换（`JustFrederik/nllb-200-distilled-600M-ct2-int8`） | 上游权重为 **CC-BY-NC 4.0（仅限非商业用途）**，转换沿用同一限制 |
| 词性标注模型（语法） | `codewithkyrian/bert-english-uncased-finetuned-pos`（ONNX int8） | 以模型页标注为准 |
| KittenTTS 离线英文朗读 | KittenML `kitten-tts-nano-0.8` + onnxruntime + espeak-ng 相关组件 | Apache-2.0；依赖组件以各自许可证为准 |
| 便携分发包 runtime | CPython 3.11 及上述依赖的 wheel | CPython 为 PSF License，其余以各自许可证为准 |

- 下载地址均为公开上游仓库；使用 NLLB 等 CC-BY-NC 组件时，请自行确保用途符合非商业限制。
- 便携分发包仅将上述组件重组打包以便离线安装，许可证文本随各组件保留；如组件许可证要求附带源码或声明，以原项目要求为准。

## ⚠️ 免责声明

- 句子精读、词性标注、时态推测均为本地规则启发式分析，存在误判，不作为语法判分或教学依据；发音、音节拆分为保守推测，系统合成语音可能与词典音标不一致。
- 网页划词和高亮标记可能被目标网页察觉，请勿在敏感页面开启在线模式；因使用本工具导致的任何后果由使用者自行承担。

## 🤝 贡献与反馈

- 欢迎提 Issue 和 Pull Request。扩展本体保持零依赖纯原生 JS（无构建步骤、无 npm 依赖），改动请维持这一取向；`runtime/` 及其脚本为可选本机 Python 组件，不引入扩展构建流程，其运行时与模型不进 Git。
- 提交前请运行 `node --test tests/regression.cjs` 与 `node tests/layout.cjs`。
- 使用问题请优先对照 [CHANGELOG.md](CHANGELOG.md) 各版本说明中的「限制」段落，多数疑问已有明确答案。

## 📜 更新历史

全部版本变更说明见 **[CHANGELOG.md](CHANGELOG.md)**（当前版本 4.13.0）。

## 📄 许可证

本项目以 [MIT License](LICENSE) 开源，可自由使用、修改、二次分发，包括商业用途；请保留版权声明。
