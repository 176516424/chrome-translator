// Dedicated module worker for Transformers.js local AI translation (WebGPU + WASM fallback).
// Requires @huggingface/transformers browser bundle placed at vendor/transformers/transformers.min.js.

const NLLB_MODEL_ID = 'Xenova/nllb-200-distilled-600M';
const OPUS_MODELS = {
  'en->zh': 'Xenova/opus-mt-en-zh',
  'zh->en': 'Xenova/opus-mt-zh-en',
};

const translatorPromises = new Map();
let transformersMod = null;

async function loadRuntime() {
  if (transformersMod) return transformersMod;
  try {
    transformersMod = await import('./vendor/transformers/transformers.min.js');
    if (transformersMod.env) {
      transformersMod.env.allowLocalModels = true;
      transformersMod.env.localModelPath = './vendor/models/';
      if (transformersMod.env.backends?.onnx?.wasm) {
        transformersMod.env.backends.onnx.wasm.wasmPaths = './vendor/transformers/';
      }
    }
    return transformersMod;
  } catch {
    throw new Error(
      '未找到本地 Transformers.js 运行库（vendor/transformers/transformers.min.js）。请将 @huggingface/transformers 构建产物放入 vendor/transformers/ 目录。'
    );
  }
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

async function createPipelineWithFallback(modelId, preferredDevice, progressCallback) {
  const { pipeline } = await loadRuntime();
  const tryDevices =
    preferredDevice === 'wasm'
      ? ['wasm']
      : preferredDevice === 'webgpu'
        ? ((await hasWebGPU()) ? ['webgpu'] : (() => { throw new Error('当前浏览器或显卡环境不支持 WebGPU。'); })())
        : ((await hasWebGPU()) ? ['webgpu', 'wasm'] : ['wasm']);

  let lastErr = null;
  for (const device of tryDevices) {
    const cacheKey = `${modelId}:${device}`;
    if (!translatorPromises.has(cacheKey)) {
      const dtype = device === 'webgpu' ? 'fp32' : 'q8';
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
  throw lastErr || new Error('Transformers.js 模型加载失败。');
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
  const { id, text, from, to, src_lang, tgt_lang, modelPreset = 'opus-mt', device = 'auto' } = event.data || {};
  try {
    const modelId = resolveModelId(modelPreset, from, to);
    const { translator, device: activeDevice } = await createPipelineWithFallback(
      modelId,
      device,
      (progress) => {
        self.postMessage({ id, ...progress });
      }
    );
    self.postMessage({ id, status: 'ready', backend: activeDevice, model: modelId });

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
    self.postMessage({
      id,
      status: 'error',
      message: error?.message || 'Transformers.js 本地推理失败。',
    });
  }
});
