// Serialize requests on one native port, independent of translation. Memory only.
(() => {
  let port, idle, idleMs = 30000, queue = Promise.resolve();
  const cache = new Map();
  async function getCustomModelDir() {
    const getter = globalThis.chrome?.storage?.local?.get;
    if (typeof getter !== 'function') return '';
    try {
      const saved = await getter({ ct2ModelDir: '' });
      return typeof saved?.ct2ModelDir === 'string' ? saved.ct2ModelDir.trim().replace(/^["']+|["']+$/g, '') : '';
    } catch {
      return '';
    }
  }
  function requestNative(payload, timeoutMs = 25000, useCache = true, keepWarmMs = 30000) {
    const key = useCache ? JSON.stringify(payload) : null;
    if (key && cache.has(key)) return cache.get(key);
    clearTimeout(idle);
    idleMs = Math.max(idleMs, keepWarmMs);
    return new Promise((resolve,reject)=>{
      if (!port) {
        port = chrome.runtime.connectNative('com.suishouyi.ct2');
        const opened = port;
        opened.onDisconnect.addListener(()=>{
          void chrome.runtime.lastError;
          if (port === opened) port = null;
        });
      }
      const active = port;
      const timer = setTimeout(fail,timeoutMs);
      function cleanup() {
        clearTimeout(timer);
        active.onMessage.removeListener(receive);
        active.onDisconnect.removeListener(fail);
      }
      function fail() {
        cleanup();
        if (port === active) { port = null; active.disconnect(); }
        reject(new Error('本机语音连接失败或超时，请检查离线中英注册。'));
      }
      function receive(reply) {
        cleanup();
        idle = setTimeout(()=>{
          if (port === active) { port = null; active.disconnect(); }
          idleMs = 30000;
          cache.clear();
        },idleMs);
        if (useCache) {
          if (!reply?.wav) return reject(new Error(reply?.error || '语音合成失败。'));
          if (cache.size >= 12) cache.delete(cache.keys().next().value);
          cache.set(key,reply);
        } else if (reply?.error) {
          return reject(new Error(reply.error));
        }
        resolve(reply);
      }
      active.onMessage.addListener(receive);
      active.onDisconnect.addListener(fail);
      try { active.postMessage(payload); } catch { fail(); }
    });
  }
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (sender.id !== chrome.runtime.id || !msg?.type) return;
    const isExtPage = Boolean(sender.url?.startsWith(chrome.runtime.getURL('')));
    if (msg.type === 'voicestudio-profiles') {
      if (!isExtPage) return;
      const url = typeof msg.url === 'string' && msg.url.length <= 120 ? msg.url : '';
      queue = queue.then(async()=>{
        const modelDir = await getCustomModelDir();
        return requestNative({action:'voicestudio_profiles',url,...(modelDir ? {modelDir} : {})},8000,false);
      }).then(reply,err=>reply({error:err.message})).catch(()=>{});
      return true;
    }
    if (msg.type === 'voicestudio-speech') {
      if (typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 300 ||
          typeof msg.profileId !== 'string' || !msg.profileId.trim() || msg.profileId.length > 128) return;
      const url = typeof msg.url === 'string' && msg.url.length <= 120 ? msg.url : '';
      const speed = typeof msg.speed === 'string' || typeof msg.speed === 'number' ? Number(msg.speed) || 1 : 1;
      queue = queue.then(async()=>{
        if (!isExtPage) {
          if (!sender.tab || sender.frameId !== 0) throw Error('无效的朗读请求。');
          const prefs = await selectionConfig(sender.url);
          if (!prefs?.speechEnabled || prefs.speechEngine !== 'voicestudio') throw Error('朗读设置已改变。');
        }
        const modelDir = await getCustomModelDir();
        return requestNative({action:'voicestudio',text:msg.text,profileId:msg.profileId,url,speed,...(modelDir ? {modelDir} : {})},180000,true,120000);
      }).then(reply,err=>reply({error:err.message})).catch(()=>{});
      return true;
    }
    if (msg.type !== 'kitten-speech') return;
    if (typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 150 ||
        typeof msg.voice !== 'string' || msg.voice.length > 16) return;
    queue = queue.then(async()=>{
      if (!isExtPage) {
        if (!sender.tab || sender.frameId !== 0) throw Error('无效的朗读请求。');
        const prefs = await selectionConfig(sender.url);
        if (!prefs?.speechEnabled || prefs.speechEngine !== 'kitten') throw Error('朗读设置已改变。');
      }
      const modelDir = await getCustomModelDir();
      return requestNative({action:'speech',text:msg.text,voice:msg.voice,...(modelDir ? {modelDir} : {})},25000,true);
    }).then(reply,err=>reply({error:err.message})).catch(()=>{});
    return true;
  });
})();
