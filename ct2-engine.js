// A port belongs to one translation; reuse it briefly between successive paragraphs.
let idleCT2;
async function translateCT2(text, source, target, ui) {
  const {signal} = ui;
  signal.throwIfAborted();
  const from = source === 'auto' ? (/[ぁ-ヿ가-힣]/u.test(text) ? '' : /\p{Script=Han}/u.test(text) ? 'zh' : /[a-z]/i.test(text) ? 'en' : '') : source;
  const to = targetFor(from,target);
  if (!['en','zh'].includes(from) || !['en','zh'].includes(to)) throw new Error('离线模型仅支持英语和简体中文，请检查语言选择。');
  if (text.length > 12000) throw new Error('请分段翻译，每次最多 12000 字符。');
  const pair = `${languages[from]} → ${languages[to]}`;
  if (from === to) return {from,to,pair,result:text};
  ui.status('CTranslate2 · 正在本机翻译…');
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
      fail(new Error('本机翻译连接失败。请运行 native-host/register.cmd 并输入当前扩展 ID。'));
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
      resolve({from,to,pair,result:reply.result});
    }
    port.onDisconnect.addListener(disconnected);
    port.onMessage.addListener(done);
    signal.addEventListener('abort',abort,{once:true});
    try { port.postMessage({pair:`${from}_${to}`,text}); } catch { disconnected(); }
  });
}
