// Local Ollama / OpenAI-compatible chat completions translation engine.
const llmDefaults = {
  llmEndpoint: 'http://127.0.0.1:11434/v1',
  llmModel: 'qwen2.5:3b',
  llmApiKey: '',
};

function normalizeLlmEndpoint(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw new Error('请填写有效的 http(s) 模型接口地址，例如 http://127.0.0.1:11434/v1。');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('请填写有效的 http(s) 模型接口地址，例如 http://127.0.0.1:11434/v1。');
  }
  const pathname = url.pathname.replace(/\/+$/, '');
  return {
    base: `${url.origin}${pathname}`,
    origin: `${url.protocol}//${url.hostname}/*`,
    host: url.hostname,
  };
}

function detectLlmLanguage(text) {
  const sample = String(text || '').trim();
  if (!sample) throw new Error('请输入要翻译的文字。');
  if (/[\u3040-\u30ff]/u.test(sample)) return 'ja';
  if (/[\uac00-\ud7af]/u.test(sample)) return 'ko';
  if (/\p{Script=Han}/u.test(sample)) return 'zh';
  if (/[a-z]/i.test(sample)) return 'en';
  throw new Error('无法自动识别原文语言，请手动选择原文语言。');
}

function llmHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  const key = String(apiKey || '').trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
}

async function getLlmPrefs() {
  const getter = globalThis.chrome?.storage?.local?.get;
  if (typeof getter !== 'function') return { ...llmDefaults };
  try {
    const saved = await getter({ ...llmDefaults });
    return {
      llmEndpoint: typeof saved?.llmEndpoint === 'string' && saved.llmEndpoint.trim() ? saved.llmEndpoint.trim() : llmDefaults.llmEndpoint,
      llmModel: typeof saved?.llmModel === 'string' ? saved.llmModel.trim() : llmDefaults.llmModel,
      llmApiKey: typeof saved?.llmApiKey === 'string' ? saved.llmApiKey : '',
    };
  } catch {
    return { ...llmDefaults };
  }
}

async function llmRequest(text, from, to, config, signal) {
  const { base } = normalizeLlmEndpoint(config.llmEndpoint);
  const model = String(config.llmModel || '').trim();
  const srcName = (typeof languages !== 'undefined' && languages[from]) || from;
  const tgtName = (typeof languages !== 'undefined' && languages[to]) || to;
  const timeout = AbortSignal.timeout(45000);
  let response, data;
  try {
    response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: llmHeaders(config.llmApiKey),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, timeout]),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: `You are a concise, accurate translator. Translate the user's text from ${srcName} to ${tgtName}. Output only the translation without explanations, notes, or quotes. Preserve placeholders like [[CODE0]] verbatim.`,
          },
          { role: 'user', content: text },
        ],
      }),
    });
    if (response.ok) data = await response.json();
  } catch {
    signal.throwIfAborted();
    throw new Error(timeout.aborted ? '模型接口响应超时，请稍后重试。' : '无法连接模型服务，请确认 Ollama 或接口服务已启动并允许跨域访问。');
  }
  if (response.status === 401 || response.status === 403) throw new Error('API Key 无效或无权限。');
  if (response.status === 404) throw new Error(`接口或模型 ${model} 不存在，请检查模型名称与地址。`);
  if (response.status === 429) throw new Error('接口请求过于频繁，请稍后重试。');
  if (!response.ok) throw new Error(`模型接口返回错误 (${response.status})。`);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('模型未返回有效译文，请检查模型配置。');
  }
  return content.trim();
}

async function translateLlm(text, source, target, ui) {
  const { signal } = ui;
  signal.throwIfAborted();
  const prefs = await getLlmPrefs();
  const { origin, host } = normalizeLlmEndpoint(prefs.llmEndpoint);
  const model = prefs.llmModel.trim();
  if (!model) throw new Error('请先在设置中填写模型名称（例如 qwen2.5:3b）。');

  const granted = ui.background
    ? await chrome.permissions.contains({ origins: [origin] })
    : await chrome.permissions.request({ origins: [origin] });
  if (!granted) throw new Error('请先在弹窗或设置页授权访问该模型接口地址。');
  signal.throwIfAborted();

  const from = source === 'auto' ? detectLlmLanguage(text) : source;
  const to = targetFor(from, target);
  const pair = `${languages[from] || from} → ${languages[to] || to}`;
  if (from === to) return { from, to, pair, result: text };

  ui.status(`正在通过 ${host} (${model}) 翻译…`);
  let result = '';
  const pieces = text.split(/(\n+)/);
  for (const piece of pieces) {
    signal.throwIfAborted();
    if (!piece.trim()) { result += piece; continue; }
    const stack = [piece];
    while (stack.length) {
      signal.throwIfAborted();
      const part = stack.pop();
      if (!part.trim()) { result += part; continue; }
      if (part.length > 3000) {
        const [left, right] = splitText(part);
        stack.push(right, left);
        continue;
      }
      const translated = await llmRequest(part.trim(), from, to, prefs, signal);
      result += part.match(/^\s*/u)[0] + translated + part.match(/\s*$/u)[0];
      ui.render(result);
    }
  }
  return { from, to, pair, result };
}

async function testLlmConnection(rawConfig) {
  const config = {
    llmEndpoint: rawConfig?.llmEndpoint || llmDefaults.llmEndpoint,
    llmModel: String(rawConfig?.llmModel || '').trim(),
    llmApiKey: String(rawConfig?.llmApiKey || ''),
  };
  const { base, origin, host } = normalizeLlmEndpoint(config.llmEndpoint);
  if (!config.llmModel) throw new Error('请先填写模型名称。');
  if (globalThis.chrome?.permissions?.request) {
    const granted = await chrome.permissions.request({ origins: [origin] });
    if (!granted) throw new Error('未获得访问该模型接口地址的权限。');
  }
  const signal = AbortSignal.timeout(10000);
  let response;
  try {
    response = await fetch(`${base}/models`, {
      method: 'GET',
      headers: llmHeaders(config.llmApiKey),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    });
  } catch {
    throw new Error('无法连接模型服务，请确认服务已启动并允许跨域访问。');
  }
  if (response.status === 401 || response.status === 403) throw new Error('API Key 无效或无权限。');
  if (response.ok) {
    const data = await response.json().catch(() => null);
    if (Array.isArray(data?.data)) {
      const found = data.data.some(item => item?.id === config.llmModel);
      return `已连接（${host}）· 模型 ${config.llmModel} ${found ? '已就绪' : '未在 /models 列表中，请核对名称'}`;
    }
    return `已连接（${host}）· 接口可用`;
  }
  if (response.status === 404 || response.status === 405) {
    const ping = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: llmHeaders(config.llmApiKey),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model: config.llmModel,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    });
    if (ping.status === 401 || ping.status === 403) throw new Error('API Key 无效或无权限。');
    if (ping.status === 404) throw new Error(`接口或模型 ${config.llmModel} 不存在，请检查模型名称与地址。`);
    if (!ping.ok) throw new Error(`模型接口返回错误 (${ping.status})。`);
    return `已连接（${host}）· 模型 ${config.llmModel} 可响应`;
  }
  throw new Error(`模型接口返回错误 (${response.status})。`);
}
