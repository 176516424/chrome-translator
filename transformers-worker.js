// Dedicated module worker for Transformers.js local AI translation (WebGPU + WASM fallback).
// Runtime and ONNX weights are provisioned by scripts/provision-transformers.mjs into vendor/:
//   vendor/transformers/{transformers.min.js, ort-wasm-simd-threaded.jsep.{wasm,mjs}}
//   vendor/models/Xenova/{opus-mt-en-zh,opus-mt-zh-en}/...
// Message protocol (see transformers-engine.js):
//   in : { id, text, from, to, src_lang, tgt_lang, modelPreset, device }
//   in : { id, action: 'warmup', modelPreset, device }  (idle preload, no inference)
//   out: { id, status: 'initiate'|'progress'|'ready'|'update'|'complete'|'error', ... }

const NLLB_MODEL_ID = 'Xenova/nllb-200-distilled-600M';
const OPUS_MODELS = {
  'en->zh': 'Xenova/opus-mt-en-zh',
  'zh->en': 'Xenova/opus-mt-zh-en',
};

// Per-device precision. Keep in sync with ONNX_FILES in scripts/provision-transformers.mjs.
// WebGPU: fp32 (verified: fp16 crashes ORT-web on MarianMT and q8 decodes to garbage on WebGPU).
// WASM: q8 keeps CPU inference small and fast (verified end-to-end).
const DTYPE_BY_DEVICE = { webgpu: 'fp32', wasm: 'q8' };

const PROVISION_HINT = '请在扩展目录运行 node scripts/provision-transformers.mjs 补齐 vendor/ 资源后重试。';

const translatorPromises = new Map();
let transformersMod = null;

async function loadRuntime() {
  if (transformersMod) return transformersMod;
  try {
    const mod = await import('./vendor/transformers/transformers.min.js');
    if (mod.env) {
      mod.env.allowLocalModels = true;
      mod.env.allowRemoteModels = false;
      mod.env.localModelPath = './vendor/models/';
      const wasm = mod.env.backends?.onnx?.wasm;
      if (wasm) {
        // ORT resolves wasmPaths relative to the imported transformers.min.js (vendor/transformers/),
        // so pass the absolute runtime directory instead of a worker-relative './vendor/...' path.
        wasm.wasmPaths = new URL('./vendor/transformers/', import.meta.url).href;
        // Extension pages are not crossOriginIsolated (no SharedArrayBuffer); single-thread WASM is the safe default.
        wasm.numThreads = 1;
      }
    }
    transformersMod = mod;
    return mod;
  } catch {
    throw new Error(`未找到本地 Transformers.js 运行库（vendor/transformers/transformers.min.js）。${PROVISION_HINT}`);
  }
}

function explainModelError(error, modelId, device) {
  const detail = error?.message || String(error || '');
  if (/Could not locate file|not found|404|Failed to fetch|Unable to load|No such file|ENOENT/i.test(detail)) {
    return new Error(
      `缺少本地模型文件（${modelId} · ${DTYPE_BY_DEVICE[device] || device}）。${PROVISION_HINT}原始错误：${detail}`
    );
  }
  return error;
}

async function hasWebGPU() {
  try {
    if (!globalThis.navigator?.gpu) return false;
    const adapter = await globalThis.navigator.gpu.requestAdapter();
    return !!adapter;
  } catch {
    return false;
  }
}

async function resolveDeviceOrder(preferredDevice) {
  if (preferredDevice === 'wasm') return ['wasm'];
  if (preferredDevice === 'webgpu') {
    if (await hasWebGPU()) return ['webgpu'];
    throw new Error('当前浏览器或显卡环境不支持 WebGPU。');
  }
  // 'auto' prefers WASM q8: measured ~2 s cold load vs ~11 s for WebGPU fp32 on the same machine,
  // with identical output. WebGPU (fp32) stays available as an explicit option and as fallback.
  return (await hasWebGPU()) ? ['wasm', 'webgpu'] : ['wasm'];
}

async function createPipelineWithFallback(modelId, preferredDevice, progressCallback) {
  const { pipeline } = await loadRuntime();
  const tryDevices = await resolveDeviceOrder(preferredDevice);

  let lastErr = null;
  for (const device of tryDevices) {
    const dtype = DTYPE_BY_DEVICE[device];
    const cacheKey = `${modelId}:${device}:${dtype}`;
    if (!translatorPromises.has(cacheKey)) {
      const p = pipeline('translation', modelId, {
        progress_callback: progressCallback,
        device,
        dtype,
      }).catch((err) => {
        translatorPromises.delete(cacheKey);
        throw err;
      });
      translatorPromises.set(cacheKey, p);
    }
    try {
      const translator = await translatorPromises.get(cacheKey);
      return { translator, device };
    } catch (err) {
      lastErr = err;
    }
  }
  throw explainModelError(lastErr || new Error('Transformers.js 模型加载失败。'), modelId, tryDevices.at(-1) || preferredDevice);
}

function resolveModelId(modelPreset, from, to) {
  if (modelPreset === 'opus-mt') {
    const key = `${from}->${to}`;
    const id = OPUS_MODELS[key];
    if (!id) throw new Error(`OPUS-MT 仅支持中英互译（${key} 不可用）。`);
    return id;
  }
  return NLLB_MODEL_ID;
}

self.addEventListener('message', async (event) => {
  const { id, action, text, from, to, src_lang, tgt_lang, modelPreset = 'opus-mt', device = 'auto' } = event.data || {};
  try {
    // Warm-up loads the local runtime + ONNX pipeline into translatorPromises without running inference.
    const warmup = action === 'warmup';
    const modelId = resolveModelId(modelPreset, warmup ? 'en' : from, warmup ? 'zh' : to);
    const { translator, device: activeDevice } = await createPipelineWithFallback(
      modelId,
      device,
      (progress) => {
        // Forward only file-level progress; transformers.js also emits status:'ready'/'done' per file,
        // which would collide with this worker's own 'ready' handshake in transformers-engine.js.
        if (progress?.status === 'initiate' || progress?.status === 'progress') self.postMessage({ id, ...progress });
      }
    );
    self.postMessage({ id, status: 'ready', backend: activeDevice, model: modelId });
    if (warmup) return;

    const { TextStreamer } = await loadRuntime();
    const streamer = new TextStreamer(translator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function(chunk) {
        self.postMessage({ id, status: 'update', output: chunk });
      },
    });
    const options = modelPreset === 'opus-mt' ? { streamer } : { src_lang, tgt_lang, streamer };
    const output = await translator(text, options);
    const resultText = Array.isArray(output) ? output[0]?.translation_text || '' : '';
    self.postMessage({ id, status: 'complete', output: resultText, backend: activeDevice });
  } catch (error) {
    const detail = error?.message || error?.cause?.message || (typeof error === 'object' ? '' : String(error)) || '';
    self.postMessage({
      id,
      status: 'error',
      message: detail || 'Transformers.js 本地推理失败。',
    });
  }
});
