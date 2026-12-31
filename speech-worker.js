// Serialize requests on one native port, independent of translation. Memory only.
(() => {
  let port, idle, queue = Promise.resolve();
  const cache = new Map();
  function synthesize(text,voice) {
    const key = JSON.stringify([voice,text]);
    if (cache.has(key)) return cache.get(key);
    clearTimeout(idle);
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
      const timer = setTimeout(fail,25000);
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
          cache.clear();
        },30000);
        if (!reply?.wav) return reject(new Error(reply?.error || '语音合成失败。'));
        if (cache.size >= 12) cache.delete(cache.keys().next().value);
        cache.set(key,reply);
        resolve(reply);
      }
      active.onMessage.addListener(receive);
      active.onDisconnect.addListener(fail);
      try { active.postMessage({action:'speech',text,voice}); } catch { fail(); }
    });
  }
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (msg?.type !== 'kitten-speech' || sender.id !== chrome.runtime.id) return;
    if (typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 150 ||
        typeof msg.voice !== 'string' || msg.voice.length > 16) return;
    queue = queue.then(async()=>{
      if (!sender.url?.startsWith(chrome.runtime.getURL(''))) {
        if (!sender.tab || sender.frameId !== 0) throw Error('无效的朗读请求。');
        const prefs = await selectionConfig(sender.url);
        if (!prefs?.speechEnabled || prefs.speechEngine !== 'kitten') throw Error('朗读设置已改变。');
      }
      return synthesize(msg.text,msg.voice);
    }).then(reply,err=>reply({error:err.message})).catch(()=>{});
    return true;
  });
})();
