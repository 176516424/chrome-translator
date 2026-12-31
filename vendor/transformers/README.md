# Transformers.js 本地 WebGPU / WASM 运行库目录

将 `@huggingface/transformers`（v3.x）浏览器构建产物放入本目录即可离线启用浏览器内 WebGPU / WASM 推理：

- `transformers.min.js`
- `ort-wasm-simd-threaded.wasm`（及同目录 `ort-wasm*` 文件，用于 WASM 回退）

如需完全离线不访问 Hugging Face 下载模型，可将 ONNX 模型目录放入 `vendor/models/Xenova/opus-mt-en-zh/` 和 `vendor/models/Xenova/opus-mt-zh-en/`。
