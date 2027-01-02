// A port belongs to one translation; reuse it briefly between successive paragraphs.
let idleCT2;
async function getCT2Prefs() {
  const getter = globalThis.chrome?.storage?.local?.get;
  if (typeof getter !== 'function') return { ct2Model: 'opus-mt', ct2ModelDir: '' };
  try {
    const saved = await getter({ ct2Model: 'opus-mt', ct2ModelDir: '' });
    const ct2Model = ['auto', 'opus-mt', 'nllb-600m'].includes(saved?.ct2Model) ? saved.ct2Model : 'opus-mt';
    const ct2ModelDir = typeof saved?.ct2ModelDir === 'string' ? saved.ct2ModelDir.trim().replace(/^["']+|["']+$/g, '') : '';
    return { ct2Model, ct2ModelDir };
  } catch {
    return { ct2Model: 'opus-mt', ct2ModelDir: '' };
  }
}
async function translateCT2(text, source, target, ui) {
  const {signal} = ui;
  signal.throwIfAborted();
  const from = source === 'auto' ? (/[ぁ-ヿ가-힣]/u.test(text) ? '' : /\p{Script=Han}/u.test(text) ? 'zh' : /[a-z]/i.test(text) ? 'en' : '') : source;
  const to = targetFor(from,target);
  if (!['en','zh'].includes(from) || !['en','zh'].includes(to)) throw new Error('离线模型仅支持英语和简体中文，请检查语言选择。');
  if (text.length > 12000) throw new Error('请分段翻译，每次最多 12000 字符。');
  const pair = `${languages[from]} → ${languages[to]}`;
  if (from === to) return {from,to,pair,result:text};
  const { ct2Model, ct2ModelDir } = await getCT2Prefs();
  signal.throwIfAborted();
  ui.status(`CTranslate2 (${ct2Model === 'auto' ? 'INT8 自动' : ct2Model}) · 正在本机翻译…`);
  return new Promise((resolve,reject) => {
    const port = idleCT2?.port || chrome.runtime.connectNative('com.suishouyi.ct2');
    clearTimeout(idleCT2?.timer);
    if (idleCT2) port.onDisconnect.removeListener(idleCT2.drop);
    idleCT2 = null;
    const timeout = setTimeout(()=>fail(new Error('本机翻译超时，请缩短原文。')),60000);
    function cleanup() {
      clearTimeout(timeout);
      signal.removeEventListener('abort',abort);
      port.onDisconnect.removeListener(disconnected);
      port.onMessage.removeListener(done);
    }
    function fail(error) { cleanup(); port.disconnect(); reject(error); }
    function abort() { fail(signal.reason); }
    function disconnected() {
      void chrome.runtime.lastError;
      fail(new Error('本机翻译连接失败。请运行根目录 一键注册本机服务.cmd 或 runtime/register.cmd。'));
    }
    function done(reply) {
      if (typeof reply?.result !== 'string') return fail(new Error(reply?.error || '本机翻译响应无效。'));
      cleanup();
      idleCT2?.port.disconnect();
      clearTimeout(idleCT2?.timer);
      function drop() {
        void chrome.runtime.lastError;
        if (idleCT2?.port === port) idleCT2 = null;
      }
      port.onDisconnect.addListener(drop);
      idleCT2 = {port,drop,timer:setTimeout(()=>{drop(); port.disconnect();},30000)};
      resolve({from,to,pair,result:reply.result,model:reply.model});
    }
    port.onDisconnect.addListener(disconnected);
    port.onMessage.addListener(done);
    signal.addEventListener('abort',abort,{once:true});
    try {
      const payload = {pair:`${from}_${to}`,text,model:ct2Model};
      if (ct2ModelDir) payload.modelDir = ct2ModelDir;
      port.postMessage(payload);
    } catch { disconnected(); }
  });
}
async function analyzeSyntaxLocal(text, signal) {
  if (typeof globalThis.chrome?.runtime?.connectNative !== 'function') return null;
  if (!text || text.length > 2000 || signal?.aborted) return null;
  const { ct2ModelDir } = await getCT2Prefs();
  if (signal?.aborted) return null;
  return new Promise(resolve => {
    let port, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (port) {
        port.onDisconnect.removeListener(onFail);
        port.onMessage.removeListener(onMessage);
        try { port.disconnect(); } catch {}
      }
      resolve(value);
    };
    const onFail = () => { void chrome.runtime.lastError; finish(null); };
    const onAbort = () => finish(null);
    const onMessage = reply => finish(reply?.available && Array.isArray(reply.tokens) ? reply.tokens : null);
    const timer = setTimeout(() => finish(null), 8000);
    try {
      port = chrome.runtime.connectNative('com.suishouyi.ct2');
      port.onDisconnect.addListener(onFail);
      port.onMessage.addListener(onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      const payload = { action: 'syntax', text };
      if (ct2ModelDir) payload.modelDir = ct2ModelDir;
      port.postMessage(payload);
    } catch { finish(null); }
  });
}
async function proofreadSpellingLocal(text, signal) {
  if (typeof globalThis.chrome?.runtime?.connectNative !== 'function') return [];
  if (!text || text.length > 4000 || signal?.aborted) return [];
  return new Promise(resolve => {
    let port, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (port) {
        port.onDisconnect.removeListener(onFail);
        port.onMessage.removeListener(onMessage);
        try { port.disconnect(); } catch {}
      }
      resolve(value);
    };
    const onFail = () => { void chrome.runtime.lastError; finish([]); };
    const onAbort = () => finish([]);
    const onMessage = reply => finish(Array.isArray(reply?.corrections) ? reply.corrections : []);
    const timer = setTimeout(() => finish([]), 6000);
    try {
      port = chrome.runtime.connectNative('com.suishouyi.ct2');
      port.onDisconnect.addListener(onFail);
      port.onMessage.addListener(onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      port.postMessage({ action: 'proofread', text });
    } catch { finish([]); }
  });
}
async function checkWritingLocal(signal) {
  if (typeof globalThis.chrome?.runtime?.connectNative !== 'function' || signal?.aborted) return false;
  const { ct2ModelDir } = await getCT2Prefs();
  if (signal?.aborted) return false;
  return new Promise(resolve => {
    let port, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (port) {
        port.onDisconnect.removeListener(onFail);
        port.onMessage.removeListener(onMessage);
        try { port.disconnect(); } catch {}
      }
      resolve(Boolean(value));
    };
    const onFail = () => { void chrome.runtime.lastError; finish(false); };
    const onAbort = () => finish(false);
    const onMessage = reply => finish(Boolean(reply?.writing));
    const timer = setTimeout(() => finish(false), 5000);
    try {
      port = chrome.runtime.connectNative('com.suishouyi.ct2');
      port.onDisconnect.addListener(onFail);
      port.onMessage.addListener(onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      const payload = { action: 'health' };
      if (ct2ModelDir) payload.modelDir = ct2ModelDir;
      port.postMessage(payload);
    } catch { finish(false); }
  });
}
async function writeEnglishLocal(text, mode, style, signal) {
  if (typeof globalThis.chrome?.runtime?.connectNative !== 'function') return null;
  if (!text || text.length > 2000 || signal?.aborted) return null;
  const { ct2ModelDir } = await getCT2Prefs();
  if (signal?.aborted) return null;
  return new Promise(resolve => {
    let port, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (port) {
        port.onDisconnect.removeListener(onFail);
        port.onMessage.removeListener(onMessage);
        try { port.disconnect(); } catch {}
      }
      resolve(value);
    };
    const onFail = () => { void chrome.runtime.lastError; finish(null); };
    const onAbort = () => finish(null);
    const onMessage = reply => finish(reply?.ok && typeof reply.result === 'string' ? reply : null);
    const timer = setTimeout(() => finish(null), 60000);
    try {
      port = chrome.runtime.connectNative('com.suishouyi.ct2');
      port.onDisconnect.addListener(onFail);
      port.onMessage.addListener(onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      const payload = { action: 'write', text, mode, style };
      if (ct2ModelDir) payload.modelDir = ct2ModelDir;
      port.postMessage(payload);
    } catch { finish(null); }
  });
}
