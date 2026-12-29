const languages = { zh:'简体中文', en:'英语', ja:'日语', ko:'韩语', fr:'法语', de:'德语', es:'西班牙语', pt:'葡萄牙语', 'zh-Hant':'繁体中文' };
const models = new Map();
const targetFor = (from, target) => target === 'auto' ? (from.startsWith('zh') ? 'en' : 'zh') : target;

async function loadModel(api, options, label, ui) {
  const key = JSON.stringify(options);
  if (models.has(key)) return models.get(key);
  if (!api) throw new Error(`此环境不支持${label}。请检查桌面 Chrome 版本或手动选择原文语言。`);
  const state = await api.availability(options);
  ui.signal.throwIfAborted();
  if (state === 'unavailable') throw new Error(`${label}不可用。请检查语言组合、设备支持和浏览器策略。`);
  function create() {
    ui.status(`正在准备${label}模型，请保持窗口打开…`);
    const loading = new AbortController();
    const abort = () => loading.abort();
    ui.signal.addEventListener('abort',abort,{once:true});
    return api.create({ ...options, signal:loading.signal, monitor(monitor) {
      monitor.addEventListener('downloadprogress', event => {
        if (!ui.signal.aborted) ui.status(`${label}模型下载 ${Math.round(event.loaded * 100)}%`);
      });
    }}).finally(() => ui.signal.removeEventListener('abort',abort));
  }
  // 在确认按钮的点击事件内直接调用 create，保留用户激活状态。
  const model = await (state === 'downloadable' ? ui.confirm(label, create) : create());
  if (ui.signal.aborted) {
    model.destroy();
    ui.signal.throwIfAborted();
  }
  if (models.size >= 3) {
    const oldest = models.keys().next().value;
    models.get(oldest).destroy();
    models.delete(oldest);
  }
  models.set(key, model);
  return model;
}

async function detect(text, ui) {
  const detector = await loadModel(globalThis.LanguageDetector, {}, '语言识别', ui);
  ui.status('正在识别语言…');
  const [best, next] = await detector.detect(text.trim().slice(0, 1500), { signal:ui.signal });
  const short = text.trim().length < 12;
  if (!best || best.detectedLanguage === 'und' || best.confidence < (short ? .8 : .55) ||
      best.confidence - (next?.confidence || 0) < .15) {
    throw new Error('原文较短或语言不明确，请手动选择原文语言再翻译。');
  }
  return best.detectedLanguage === 'zh-Hans' ? 'zh' : best.detectedLanguage;
}

// 优先沿句子或空白切分；没有配额接口时仍限制每段大小。
function splitText(text) {
  const chars = Array.from(text);
  if (chars.length < 2) throw new DOMException('Input too large', 'QuotaExceededError');
  let cut = Math.floor(chars.length / 2);
  for (let i = cut; i > cut / 2; i--) {
    if (/[。！？.!?\s]/u.test(chars[i - 1])) { cut = i; break; }
  }
  return [chars.slice(0, cut).join(''), chars.slice(cut).join('')];
}

function readingSegments(text) {
  if (text.length>12000) throw new Error('每次双语阅读最多 12000 个字符。');
  const segments=[];
  function add(part) {
    if (part.length>800) {
      const [left,right]=splitText(part);
      add(left);add(right);
    } else if (part.trim()) segments.push(part.trim());
  }
  for (const line of text.split(/\r?\n/)) add(line);
  if (segments.length>40) throw new Error('分段超过 40 段，请减少选区。');
  return segments;
}
async function translatePart(model, text, ui) {
  const { signal } = ui;
  signal.throwIfAborted();
  if (!text.trim()) return text;
  const start = text.match(/^\s*/u)[0];
  const end = text.match(/\s*$/u)[0];
  const body = text.trim();
  const divide = async () => {
    const [left, right] = splitText(body);
    const a = await translatePart(model, left, ui);
    const b = await translatePart(model, right, ui);
    return start + a + b + end;
  };
  if (body.length > 1800) return divide();
  let result = '';
  try {
    if (model.measureInputUsage && Number.isFinite(model.inputQuota) &&
        await model.measureInputUsage(body, { signal }) > model.inputQuota) return divide();
    if (model.translateStreaming) {
      for await (const chunk of model.translateStreaming(body, { signal })) {
        signal.throwIfAborted();
        result += chunk;
        ui.append(chunk);
      }
    } else result = await model.translate(body, { signal });
  } catch (error) {
    if (error.name === 'QuotaExceededError' && !result) return divide();
    throw error;
  }
  return start + result + end;
}

async function translateNative(text, source, target, ui) {
  try { return await nativeTask(text,source,target,ui); }
  catch (error) {
    if (error.name !== 'InvalidStateError' || ui.signal.aborted) throw error;
    for (const model of models.values()) model.destroy();
    models.clear();
    ui.render('');
    return nativeTask(text,source,target,ui);
  }
}
async function nativeTask(text, source, target, ui) {
  const from = source === 'auto' ? await detect(text, ui) : source;
  ui.signal.throwIfAborted();
  const to = targetFor(from, target);
  const pair = `${languages[from] || from} → ${languages[to] || to}`;
  if (from === to) return { from, to, pair, result:text };
  const model = await loadModel(globalThis.Translator, {sourceLanguage:from, targetLanguage:to}, pair, ui);
  ui.status(`${pair} · 正在翻译…`);
  let result = '';
  for (const part of text.split(/(\n+)/)) {
    result += await translatePart(model, part, ui);
    ui.render(result);
  }
  return { from, to, pair, result };
}