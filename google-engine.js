const webOrigin = { origins:['https://translate.googleapis.com/*'] };
const webCode = code => code === 'zh' ? 'zh-CN' : code === 'zh-Hant' ? 'zh-TW' : code;

async function webRequest(text, from, to, signal) {
  const params = new URLSearchParams({ client:'gtx', sl:webCode(from), tl:webCode(to), dt:'t', q:text });
  const timeout = AbortSignal.timeout(25000);
  let response, data;
  try {
    response = await fetch(`https://translate.googleapis.com/translate_a/single?${params}`, {
      credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal, timeout])
    });
    if (response.ok) data = await response.json();
  } catch {
    signal.throwIfAborted();
    const err = new Error(timeout.aborted ? '网页翻译超时，请稍后重试。' : '无法读取 Google 网页翻译响应，请检查网络或切换本地翻译。');
    err.transient = true;
    throw err;
  }
  if (response.status === 429) {
    const err = new Error('Google 暂时限制了请求频率，请稍后再试。');
    err.transient = true;
    throw err;
  }
  if (!response.ok) {
    const err = new Error(`网页翻译失败 (${response.status})，可在设置中切换本地翻译。`);
    err.transient = true;
    throw err;
  }
  const rows = data?.[0];
  if (!Array.isArray(rows) || !rows.length || rows.some(row => typeof row?.[0] !== 'string')) {
    const err = new Error('网页翻译未返回预期格式，请切换本地翻译。');
    err.transient = true;
    throw err;
  }
  const code = data[2];
  const detected = /^zh-(TW|Hant|HK)$/i.test(code) ? 'zh-Hant' : /^zh\b/i.test(code) ? 'zh' : code;
  return { detected, text:rows.map(row => row[0]).join('') };
}

async function translateWeb(text, source, target, ui) {
  const { signal } = ui;
  signal.throwIfAborted();
  // 请求权限必须直接由提交事件触发，不在打开弹窗时联网。
  const granted = ui.background ? await chrome.permissions.contains(webOrigin) : await chrome.permissions.request(webOrigin);
  if (!granted) throw new Error('请在随手译弹窗中授权 Google 翻译，或切换本地翻译。');
  signal.throwIfAborted();
  let from = source;
  let to = targetFor(from, target);
  let result = '';
  const parts = [text];
  while (parts.length) {
    signal.throwIfAborted();
    const part = parts.pop();
    if (!part.trim()) { result += part; continue; }
    if (part.length > 1500 || new URLSearchParams({q:part}).toString().length > 5500) {
      const [left, right] = splitText(part);
      parts.push(right, left);
      continue;
    }
    ui.status('正在通过 Google 网页翻译…');
    let translated;
    if (from !== to) {
      const reply = await webRequest(part.trim(), from, to, signal);
      translated = reply.text;
      if (from === 'auto') {
        from = reply.detected;
        if (typeof from !== 'string' || !from || from === 'und') throw new Error('请手动选择原文语言。');
        const resolved = targetFor(from, target);
        if (resolved !== to) translated = (await webRequest(part.trim(), from, resolved, signal)).text;
        to = resolved;
      }
    }
    if (from === to) { result = text; break; }
    result += part.match(/^\s*/u)[0] + translated + part.match(/\s*$/u)[0];
    ui.render(result);
  }
  return { from, to, pair:`${languages[from] || from} → ${languages[to] || to}`, result };
}