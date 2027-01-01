// Local AI translation engine backed by Transformers.js (OPUS-MT / NLLB-200) with WebGPU + WASM fallback.

const floresLanguages = {
  zh: 'zho_Hans',
  'zh-Hant': 'zho_Hant',
  en: 'eng_Latn',
  ja: 'jpn_Jpan',
  ko: 'kor_Hang',
  fr: 'fra_Latn',
  de: 'deu_Latn',
  es: 'spa_Latn',
  pt: 'por_Latn',
};

let transformersWorker = null;
let transformersReady = false;
let transformersBackend = '';
let transformersTaskSeq = 0;

function releaseTransformersModel() {
  if (transformersWorker) {
    transformersWorker.terminate();
    transformersWorker = null;
    transformersReady = false;
    transformersBackend = '';
  }
}

function getTransformersPrefs(cb) {
  const fallback = { modelPreset: 'opus-mt', device: 'auto' };
  const area = globalThis.chrome?.storage?.local;
  if (typeof area?.get !== 'function') return cb(fallback);
  // Call as a method: chrome.storage.local.get throws "Illegal invocation" when invoked detached.
  return Promise.resolve()
    .then(() => area.get({ transformersModel: 'opus-mt', transformersDevice: 'auto' }))
    .catch(() => fallback)
    .then((prefs) => cb({
      modelPreset: prefs?.transformersModel === 'nllb-200' ? 'nllb-200' : 'opus-mt',
      device: ['auto', 'webgpu', 'wasm'].includes(prefs?.transformersDevice)
        ? prefs.transformersDevice
        : 'auto',
    }));
}

function detectTransformersLanguage(text) {
  const sample = text.trim();
  if (!sample) throw new Error('请输入要翻译的文字。');
  if (/[\u3040-\u30ff]/u.test(sample)) return 'ja';
  if (/[\uac00-\ud7af]/u.test(sample)) return 'ko';
  if (/\p{Script=Han}/u.test(sample)) return 'zh';
  if (/[a-z]/i.test(sample)) return 'en';
  throw new Error('无法自动识别原文语言，请手动选择原文语言。');
}

function runTransformersWorker(payload, ui) {
  const { signal } = ui;
  signal.throwIfAborted();
  const id = ++transformersTaskSeq;

  return new Promise((resolve, reject) => {
    if (!transformersWorker) {
      transformersWorker = new Worker(
        chrome.runtime?.getURL ? chrome.runtime.getURL('transformers-worker.js') : 'transformers-worker.js',
        { type: 'module' }
      );
    }
    const worker = transformersWorker;
    let streamed = '';
    let lastStatus = '';
    const status = (text) => {
      if (text === lastStatus) return;
      lastStatus = text;
      ui.status(text);
    };

    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      releaseTransformersModel();
      reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    };

    const onError = (err) => {
      cleanup();
      releaseTransformersModel();
      reject(new Error(err?.message || 'Transformers.js Worker 启动失败。'));
    };

    const onMessage = (event) => {
      const msg = event.data;
      if (!msg || msg.id !== id) return;
      if (msg.status === 'initiate') {
        status(`正在准备 AI 模型文件：${msg.file || ''}…`);
      } else if (msg.status === 'progress') {
        const pct = typeof msg.progress === 'number' ? ` ${Math.round(msg.progress)}%` : '';
        status(`AI 模型读取中${pct}…`);
      } else if (msg.status === 'ready') {
        transformersReady = true;
        transformersBackend = msg.backend || '';
        const backendLabel = msg.backend === 'webgpu' ? 'WebGPU' : msg.backend === 'wasm' ? 'WASM' : '本地';
        status(`Transformers.js (${backendLabel}) 模型就绪，正在翻译…`);
      } else if (msg.status === 'update') {
        streamed += msg.output || '';
        ui.append(msg.output || '');
      } else if (msg.status === 'complete') {
        transformersReady = true;
        if (msg.backend) transformersBackend = msg.backend;
        cleanup();
        resolve(msg.output || streamed);
      } else if (msg.status === 'error') {
        cleanup();
        reject(new Error(msg.message || 'Transformers.js 翻译失败。'));
      }
    };

    signal.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, ...payload });
  });
}

function translateTransformers(text, source, target, ui) {
  const { signal } = ui;
  signal.throwIfAborted();

  return getTransformersPrefs(({ modelPreset, device }) => {
    signal.throwIfAborted();

    const rawFrom = source === 'auto' ? detectTransformersLanguage(text) : source;
    const rawTo = targetFor(rawFrom, target);
    const from = modelPreset === 'opus-mt' && rawFrom === 'zh-Hant' ? 'zh' : rawFrom;
    const to = modelPreset === 'opus-mt' && rawTo === 'zh-Hant' ? 'zh' : rawTo;

    if (modelPreset === 'opus-mt' && (!['en', 'zh'].includes(from) || !['en', 'zh'].includes(to))) {
      throw new Error(`OPUS-MT 仅支持中英互译（不支持 ${from} → ${to}），可在设置中切换为 NLLB-200 多语言模型。`);
    }

    const srcCode = floresLanguages[from];
    const tgtCode = floresLanguages[to];
    if (modelPreset === 'nllb-200' && (!srcCode || !tgtCode)) {
      throw new Error(`Transformers.js 暂不支持该语言组合（${from} → ${to}）。`);
    }

    const pair = `${languages[from] || from} → ${languages[to] || to}`;
    if (from === to) return { from, to, pair, result: text };

    const execute = async () => {
      const tag = transformersBackend ? ` (${transformersBackend.toUpperCase()})` : '';
      ui.status(`${pair} · 正在使用 Transformers.js${tag} 翻译…`);
      let result = '';
      for (const part of text.split(/(\n+)/)) {
        signal.throwIfAborted();
        if (!part.trim()) {
          result += part;
          continue;
        }
        const start = part.match(/^\s*/u)[0];
        const end = part.match(/\s*$/u)[0];
        const translated = await runTransformersWorker(
          {
            text: part.trim(),
            from,
            to,
            src_lang: srcCode,
            tgt_lang: tgtCode,
            modelPreset,
            device,
          },
          ui
        );
        result += start + translated + end;
        ui.render(result);
      }
      return { from, to, pair, result };
    };

    if (!transformersReady && typeof ui.confirm === 'function') {
      return ui.confirm('Transformers.js 本地 AI', execute);
    }
    return execute();
  });
}
