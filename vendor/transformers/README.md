# Transformers.js 本地 WebGPU / WASM 运行库目录

本目录由脚本自动补齐，**不要手工提交大文件**（`.gitignore` 已忽略，除本 README 外）：

```bash
node scripts/provision-transformers.mjs                   # 默认：运行库 + 中英双向 q8 模型（约 240 MB）
node scripts/provision-transformers.mjs --dtypes=fp32     # 追加 WebGPU 所需的 fp32 权重（约 850 MB，可选）
node scripts/provision-transformers.mjs --only=runtime    # 仅运行库（约 22 MB）
```

脚本固定使用 `@huggingface/transformers@3.8.1`（v3 是最后一个在 `dist/` 内自带独立 ESM 构建与 ORT wasm 的版本；v4 的 dist 不再随包附带 wasm，会回退到 CDN，与本扩展的离线与 CSP 约束冲突）。补齐后本目录应包含：

| 文件 | 用途 | 约体积 |
|---|---|---|
| `transformers.min.js` | 自包含 ESM 浏览器构建（含 `pipeline` / `TextStreamer` / `env`） | 0.9 MB |
| `ort-wasm-simd-threaded.jsep.wasm` | ONNX Runtime Web 的 WASM / WebGPU(jsep) 内核 | 21 MB |
| `ort-wasm-simd-threaded.jsep.mjs` | 上述内核的 ESM 加载胶水 | 44 KB |

模型目录（`vendor/models/Xenova/opus-mt-en-zh/`、`vendor/models/Xenova/opus-mt-zh-en/`）结构与 Hugging Face 仓库一致，需包含 `config.json`、`generation_config.json`、`tokenizer.json`、`tokenizer_config.json`、`special_tokens_map.json`、`vocab.json`、`source.spm`、`target.spm`，以及 `onnx/` 下对应精度的权重：

| 运行设备 | dtype | ONNX 文件 | 每方向约体积 | 是否默认补齐 |
|---|---|---|---|---|
| WASM（默认 `auto` 首选） | `q8` | `onnx/encoder_model_quantized.onnx`、`onnx/decoder_model_merged_quantized.onnx` | 108 MB | 是 |
| WebGPU（手动选项 / 回退） | `fp32` | `onnx/encoder_model.onnx`、`onnx/decoder_model_merged.onnx` | 425 MB | 否，`--dtypes=fp32` |

精度取舍依据（本机 Edge 148 / ORT-web 实测）：WebGPU 下 `fp16` 会直接抛出 ORT 异常（MarianMT 不支持）、`q8` 会解码成重复乱码；只有 `fp32` 输出正确。WASM 下 `q8` 输出正确，且冷启动约 2 秒（WebGPU fp32 约 11 秒），输出质量相同，因此 `auto` 默认走 WASM q8；脚本不提供 fp16。

精度与设备的对应关系定义在 `transformers-worker.js` 的 `DTYPE_BY_DEVICE`，与 `scripts/provision-transformers.mjs` 的 `ONNX_FILES` 保持一致。全部下载完成后脚本会生成 `vendor/MANIFEST.json`（路径、字节数、sha256、来源 URL），可用于跨机器校验。NLLB-200 多语言模型（约 1 GB 以上）不在默认补齐范围内。
