const selectionFiles = ['native-engine.js','speech.js','writing.js','favorite.js','dictionary/render.js','selection.js','page-reader.js'];
const menuId = 'translate-selection';
const scriptId = 'selection-bubble';
function excluded(host, list) {
  return list.toLowerCase().split(/[\s,，]+/).some(name => name && (host === name || host.endsWith('.'+name)));
}
async function selectionConfig(url) {
  const page = new URL(url);
  const prefs = await chrome.storage.local.get({...selectionDefaults,keepContext:false});
  if (!prefs.selection || !['https:','http:'].includes(page.protocol) || excluded(page.hostname,prefs.exclusions)) return null;
  const origin = `${page.protocol}//${page.hostname}/*`;
  const granted = (await chrome.permissions.getAll()).origins.includes(origin);
  const isLocalLlm = prefs.engine === 'llm' && /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\b/i.test(prefs.llmEndpoint || '');
  const siteLocalOnly = excluded(page.hostname, prefs.localSites);
  const local = siteLocalOnly || prefs.engine !== 'web';
  delete prefs.localSites;
  delete prefs.exclusions;
  if (prefs.doubleLookup) prefs.instant=false;
  const resolvedEngine = ['ct2','minidict'].includes(prefs.engine)
    ? 'ct2'
    : prefs.engine === 'llm'
      ? (!siteLocalOnly || isLocalLlm ? 'llm' : 'native')
      : local ? 'native' : 'web';
  return { ...prefs, engine:resolvedEngine, granted };
}
async function syncSelection() {
  const prefs = await chrome.storage.local.get(selectionDefaults);
  const matches = (await chrome.permissions.getAll()).origins.filter(pattern =>
    /^https?:\/\/[^*/]+\/\*$/.test(pattern) && !webOrigin.origins.includes(pattern) && !excluded(new URL(pattern).hostname,prefs.exclusions));
  const [old] = await chrome.scripting.getRegisteredContentScripts({ids:[scriptId]});
  if (prefs.selection && matches.length) {
    const scripts = [{ id:scriptId, matches, js:selectionFiles, runAt:'document_idle' }];
    if (old) await chrome.scripting.updateContentScripts(scripts);
    else await chrome.scripting.registerContentScripts(scripts);
  } else if (old) await chrome.scripting.unregisterContentScripts({ids:[scriptId]});
  await chrome.contextMenus.removeAll();
  if (prefs.selection && prefs.menu) chrome.contextMenus.create({ id:menuId, title:`随手译 · ${prefs.engine === 'web' ? 'Google 翻译（限定站点使用本地）' : prefs.engine === 'llm' ? '本地/自定义 AI' : '本地翻译'}`,
    contexts:['selection'], documentUrlPatterns:['http://*/*','https://*/*'] });
}
let syncing = Promise.resolve();
function refreshSelection() {
  syncing = syncing.then(syncSelection).catch(() => console.warn('随手译：无法刷新网页菜单或划词脚本。'));
}
chrome.runtime.onInstalled.addListener(refreshSelection);
chrome.runtime.onStartup.addListener(refreshSelection);
chrome.permissions.onAdded.addListener(refreshSelection);
chrome.permissions.onRemoved.addListener(refreshSelection);
chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'local' && Object.keys(changes).some(k => k in selectionDefaults)) refreshSelection();
});

async function trigger(tab, mode) {
  if (!tab?.id || !tab.url) return;
  const prefs = await selectionConfig(tab.url);
  if (!prefs || !prefs[mode]) return;
  const send = () => chrome.tabs.sendMessage(tab.id,{type:'selection-trigger',mode},{frameId:0});
  try { await send(); }
  catch {
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:selectionFiles});
    await send();
  }
}
chrome.commands.onCommand.addListener((command,tab) => {
  if (command === menuId) trigger(tab,'hotkey').catch(() => {});
});
chrome.contextMenus.onClicked.addListener((info,tab) => {
  if (info.menuItemId === menuId && !info.frameId && !info.editable) trigger(tab,'menu').catch(() => {});
});
const requests = new Map();
chrome.runtime.onMessage.addListener((msg,sender,reply) => {
  if (!['selection-config','selection-ct2','selection-llm','selection-web','selection-cancel','selection-dictionary','selection-words'].includes(msg.type) || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return;
  const key = `${sender.tab.id}:${sender.documentId}:${msg.requestId}`;
  if (msg.type === 'selection-cancel') {
    requests.get(key)?.abort();
    reply(true);
    return;
  }
  const task = new AbortController();
  if (msg.type !== 'selection-config') requests.set(key,task);
  (async () => {
    const prefs = await selectionConfig(sender.url);
    if (msg.type === 'selection-config') return prefs;
    if (msg.type === 'selection-words') {
      if (!prefs?.granted || !prefs.markVocabulary) return [];
      const items=await bookStore('get','items') || [];
      return {fresh:learningWords(items,'未掌握'),studying:learningWords(items,'学习中')};
    }
    if (msg.type === 'selection-dictionary') {
      if (!prefs?.granted || !(prefs.bubble || prefs.doubleLookup || prefs.hoverLookup)) throw new Error('请先授权本站划词。');
      return {record:await queryDictionary(msg.text,task.signal)};
    }
    const expectedEngine = msg.type === 'selection-ct2' ? 'ct2' : msg.type === 'selection-llm' ? 'llm' : 'web';
    if (!prefs || prefs.engine !== expectedEngine || (msg.page && (!prefs.granted || prefs.source!==msg.source || prefs.target!==msg.target)) ||
        (msg.instant && (!prefs.granted || !prefs.instant)) ||
        (msg.reading && (!prefs.granted || !prefs.bubble || prefs.instant))) throw new Error('设置已更改，请重新选择。');
    if (typeof msg.text !== 'string' || msg.text.length > 12000) throw new Error('请分段选择文字。');
    const timeout = prefs.engine === 'llm' ? 45000 : 28000;
    const ui = {
      background:true,signal:AbortSignal.any([task.signal,AbortSignal.timeout(timeout)]),status(){},render(){}
    };
    let record, usedEngine = prefs.engine;
    if (prefs.engine === 'ct2') {
      record = await translateCT2(msg.text,prefs.source,prefs.target,ui);
    } else if (prefs.engine === 'llm') {
      record = await translateLlm(msg.text,prefs.source,prefs.target,ui);
    } else {
      try { record = await translateWeb(msg.text,prefs.source,prefs.target,ui); }
      catch (error) {
        ui.signal.throwIfAborted();
        if (!error?.transient) throw error;
        for (const candidate of ['native','ct2']) {
          ui.signal.throwIfAborted();
          try {
            record = await (candidate === 'native' ? translateNative : translateCT2)(msg.text,prefs.source,prefs.target,ui);
            usedEngine = candidate;
            break;
          } catch { ui.signal.throwIfAborted(); }
        }
        if (usedEngine === 'web') throw error;
      }
    }
    return { record:{ ...record, usedEngine } };
  })().then(reply,error => reply({error:error.name === 'TimeoutError' ? '翻译超时，请稍后重试。' : error.message}))
    .finally(() => requests.delete(key));
  return true;
});