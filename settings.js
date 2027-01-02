const $ = id => document.getElementById(id);
document.getElementById('ct2Id').textContent = chrome.runtime.id || '';
const local = chrome.storage.local, session = chrome.storage.session;
let directory, dirty = false, journalReady = false;
const sections = Array.from(document.querySelectorAll('#panel > section'));
const pages = { '常规设置':[0,1], '离线词典':[9], '语音朗读':[3], '网页划词':[4], '我的单词本':[8], '翻译记录':[5], '隐私与权限':[2,6], '关于与重置':[7] };
function displayPage(name) {
  $('heading').textContent = name;
  sections.forEach((section,i) => section.hidden = !pages[name].includes(i));
  for (const item of document.querySelectorAll('nav button')) item.setAttribute('aria-current',String(item.textContent === name));
  window.scrollTo(0,0);
}
for (const name of Object.keys(pages)) {
  const item = document.createElement('button');
  item.textContent = name;
  item.onclick = () => displayPage(name);
  document.querySelector('nav').append(item);
}
displayPage(location.hash==='#dictionary'?'离线词典':location.hash==='#learning'?'我的单词本':'常规设置');
async function showPermissions() {
  const {origins} = await chrome.permissions.getAll();
  $('origins').replaceChildren();
  if (!origins.length) $('origins').textContent = '暂无网站授权';
  for (const origin of origins) {
    const row = document.createElement('div');
    row.className = 'row';
    row.textContent = origin;
    const revoke = document.createElement('button');
    revoke.textContent = '撤销';
    revoke.onclick = async () => {
      try {
        if (!await chrome.permissions.remove({origins:[origin]})) throw new Error('请在 Chrome 扩展管理页面检查权限。');
        await showPermissions();
        message('已撤销，请刷新已打开的网站。');
      } catch (error) { message(error.message,true); }
    };
    row.append(revoke);
    $('origins').append(row);
  }
}
$('panel').addEventListener('input',event => {
  if (event.target.id==='wordAssist' || !event.target.closest('#dictionaryPanel')) { dirty = true; message('有未保存的更改'); }
});
window.addEventListener('beforeunload',event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
});
async function showDirectory() {
  const config = await journalConfig();
  directory = config.dir;
  const count = await journalStore('pending','count');
  const granted = directory && await directory.queryPermission(journalPermission) === 'granted';
  $('directory').textContent = (directory ? `当前目录：${directory.name}（${granted ? '已授权' : '需授权'}）` : '尚未选择目录，不会记录') + ` · 待写 ${count} 条`;
  $('testWrite').disabled = $('retry').disabled = !directory;
  return config;
}
const defaults = {...selectionDefaults,...bookDefaults};
function formPrefs() {
  return Object.fromEntries(Object.keys(defaults).map(id => [id, typeof defaults[id] === 'boolean' ? $(id).checked : $(id).value]));
}
const preview = createReader(text => $('voiceMessage').textContent = text);
window.addEventListener('pagehide',preview.stop);
function voiceOptions(prefs) {
  for (const [id,language,label] of [['englishVoice','en','自动（按所选口音）'],['chineseVoice','zh','自动（优先普通话）']]) {
    const select = $(id);
    const previous = prefs?.[id] || select.value;
    select.replaceChildren(new Option(label,''));
    for (const voice of localVoices().filter(v => v.lang.split(/[-_]/)[0] === language)) {
      select.add(new Option(`${voice.name} · ${voice.lang}`,voice.voiceURI));
    }
    if (previous && !Array.from(select.options).some(option => option.value === previous)) select.add(new Option('已选语音暂不可用',previous));
    select.value = previous;
  }
}
globalThis.speechSynthesis?.addEventListener('voiceschanged',() => voiceOptions());
function levels() {
  $('rateValue').textContent = `${$('speechRate').value}×`;
  $('volumeValue').textContent = `${$('speechVolume').value}%`;
}
$('speechRate').oninput = $('speechVolume').oninput = levels;
for (const [id,code,text] of [['previewEn','en','Hello, welcome to the translator.'],['previewZh','zh','你好，欢迎使用随手译。']]) {
  $(id).onclick = () => preview.play([{button:$(id),text,code}],{...formPrefs(),speechEnabled:true});
}
chrome.commands.getAll().then(commands => {
  $('binding').textContent = commands.find(c => c.name === 'translate-selection')?.shortcut || '未绑定，请在扩展快捷键设置中分配';
});
$('version').textContent = `v${chrome.runtime.getManifest().version}`;
for (const [code, label] of Object.entries(languages)) {
  $('source').add(new Option(label, code));
  $('target').add(new Option(label, code));
}
function message(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}
$('theme').onchange = () => applyTheme($('theme').value);
async function loadJournal() {
  journalReady = false;
  sections[5].inert = true;
  $('directory').textContent = '正在载入记录目录…';
  try {
    const config = await showDirectory();
    for (const id of Object.keys(journalDefaults)) $(id).checked = config[id];
    journalReady = true;
  } catch {
    $('directory').textContent = '记录数据库暂不可用，请刷新页面重试。其他设置仍可修改。';
  }
  sections[5].inert = !journalReady;
}
function renderVoiceStudioProfiles(profiles, selected = '') {
  const select = $('voiceStudioProfile');
  select.replaceChildren();
  if (!profiles.length && !selected) {
    select.add(new Option('请先刷新音色列表', ''));
    return;
  }
  if (!profiles.length && selected) {
    select.add(new Option(`已选音色（${selected}）`, selected));
    select.value = selected;
    return;
  }
  for (const profile of profiles) {
    select.add(new Option(`${profile.name} · ${profile.kind} (${profile.language})`, profile.id));
  }
  if (selected && !profiles.some(p => p.id === selected)) {
    select.add(new Option(`已选音色（${selected}）`, selected));
  }
  select.value = selected && Array.from(select.options).some(o => o.value === selected) ? selected : profiles[0].id;
}
$('refreshVoiceStudio').onclick = async () => {
  const note = $('voiceStudioStatus');
  note.textContent = '正在读取音色列表…';
  try {
    const reply = await chrome.runtime.sendMessage({ type: 'voicestudio-profiles', url: $('voiceStudioUrl').value });
    if (!reply?.ok) throw new Error(reply?.error || '未收到音色列表。');
    const prev = $('voiceStudioProfile').value;
    renderVoiceStudioProfiles(reply.profiles, prev);
    if (reply.profiles.length && prev !== $('voiceStudioProfile').value) {
      dirty = true;
      message('有未保存的更改');
    }
    note.textContent = reply.profiles.length ? `已加载 ${reply.profiles.length} 个音色` : '未找到可用克隆音色，请先在 VoiceStudio 中创建。';
  } catch (error) {
    note.textContent = error.message;
  }
};
async function load() {
  const prefs = await local.get(defaults);
  const state = await session.get('remember');
  prefs.engine = selectedEngine(prefs.engine);
  preview.stop();
  voiceOptions(prefs);
  renderVoiceStudioProfiles([], prefs.voiceStudioProfile);
  for (const id of Object.keys(defaults)) $(id)[typeof defaults[id] === 'boolean' ? 'checked' : 'value'] = prefs[id];
  levels();
  $('remember').checked = !!state.remember;
  applyTheme(prefs.theme);
  dirty = false;
  await showPermissions().catch(() => $('origins').textContent = '网站授权列表暂不可用');
  void loadJournal();
}
async function purge() {
  await session.set({ remember:false });
  await session.remove('draft');
  $('remember').checked = false;
}
function action(id, operation) {
  $(id).onclick = async () => {
    $('panel').disabled = true;
    message('处理中…');
    try { message(await operation()); }
    catch (error) { message(error.message, true); }
    finally { $('panel').disabled = false; }
  };
}
action('choose', async () => {
  const dir = await window.showDirectoryPicker({ id:'translations', startIn:'documents', mode:'readwrite' });
  await journalLock(async () => {
    const config = await journalConfig();
    if (await journalStore('pending','count') && config.dir && !await dir.isSameEntry(config.dir)) {
      throw new Error('请先补写或删除原目录的待写记录，再更换目录。');
    }
    await journalStore('settings','put',{ ...config, dir },'config');
    if (config.enabled) await flushJournal(dir);
  });
  await showDirectory();
  const {sync} = await bookRequest('sync');
  return `已选择目录。单词本：${sync}`;
});
async function authorizeDirectory() {
  if (await directory.requestPermission(journalPermission) !== 'granted') throw new Error('未获得目录写入权限。');
}
action('retry', async () => {
  await authorizeDirectory();
  await journalLock(async () => {
    const config = await journalConfig();
    if (!config.enabled) throw new Error('请先开启自动记录并保存设置。');
    if (!config.dir || !await directory.isSameEntry(config.dir)) throw new Error('目录已变更，请刷新设置。');
    await flushJournal(directory);
  });
  await showDirectory();
  const {sync} = await bookRequest('sync');
  return `已处理待写记录。单词本：${sync}`;
});
action('testWrite', async () => {
  await authorizeDirectory();
  const name = `translation-test-${crypto.randomUUID()}.tmp`;
  const file = await directory.getFileHandle(name, { create:true });
  try {
    const writer = await file.createWritable();
    await writer.write('test');
    await writer.close();
    if (await (await file.getFile()).text() !== 'test') throw new Error('写入校验失败。');
  } finally { await directory.removeEntry(name); }
  await showDirectory();
  return '测试写入成功，已移除临时文件。';
});
action('discard', async () => {
  if (!window.confirm('永久删除全部待写记录？不会更改已保存的 Markdown。')) return '已取消。';
  await journalLock(() => journalStore('pending','clear'));
  await showDirectory();
  return '待写记录已删除。';
});
action('undo',async () => { await load(); return '已重新载入保存的设置。'; });
action('save', async () => {
  preview.stop();
  const prefs = formPrefs();
  if (prefs.doubleLookup && prefs.instant) {
    displayPage('网页划词');
    throw new Error('双击离线查词与选中即翻译只能开启一个。');
  }
  if (!$('quizGoal').validity.valid) {
    displayPage('我的单词本');
    throw new Error('每日语法目标请输入 1 到 64 的整数。');
  }
  if (!$('dailyGoal').validity.valid) {
    displayPage('我的单词本');
    throw new Error('每日目标请输入 1 到 200 的整数。');
  }
  for (const key of ['exclusions','localSites']) prefs[key] = prefs[key].trim().toLowerCase().split(/[\s,，]+/).filter(Boolean).map(name => {
    if (/[\/:*?#@]/.test(name)) throw new Error('请只填写域名，例如 example.org。');
    return new URL('https://' + name).hostname;
  }).join('\n');
  prefs.ct2ModelDir = (prefs.ct2ModelDir || '').trim().replace(/^["']+|["']+$/g, '');
  if (/^(\\\\|\/\/)/.test(prefs.ct2ModelDir)) {
    displayPage('常规设置');
    throw new Error('本地模型目录仅支持本机磁盘路径，不支持网络共享 UNC 路径。');
  }
  $('ct2ModelDir').value = prefs.ct2ModelDir;
  if (prefs.instant && prefs.engine === 'web' && !window.confirm('在所有已授权且未排除的网站，选中文字会自动发送给 Google。确认开启？')) return '已取消保存。';
  const previous = await local.get(defaults);
  const patch = Object.fromEntries(Object.entries(prefs).filter(([key,value]) => previous[key] !== value));
  try {
    if (journalReady) await journalLock(async () => {
      const config = await journalConfig();
      for (const id of Object.keys(journalDefaults)) config[id] = $(id).checked;
      await journalStore('settings','put',config,'config');
    });
    if ($('remember').checked) await session.set({ remember:true });
    else await purge();
    await local.set(patch);
  } catch { throw new Error('部分设置可能已保存，请重新载入并核对。'); }
  dirty = false;
  if (!journalReady) return '已保存常规设置，记录设置尚未就绪。';
  if ('backupMd' in patch || 'backupJson' in patch) return '已保存。单词本：'+(await bookRequest('sync')).sync;
  return prefs.engine === 'web' ? '已保存。使用 Google 网页翻译。' : '已保存。使用本机量化离线中英翻译。';
});
$('testNativeHost').onclick = () => {
  const note = $('nativeHostStatus');
  note.textContent = '正在检测本机宿主…';
  if (!chrome.runtime?.connectNative) {
    note.textContent = '当前环境不支持 Native Messaging。';
    return;
  }
  const port = chrome.runtime.connectNative('com.suishouyi.ct2');
  let settled = false;
  const finish = (text) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    port.onMessage.removeListener(onMessage);
    port.onDisconnect.removeListener(onDisconnect);
    try { port.disconnect(); } catch {}
    note.textContent = text;
  };
  const onDisconnect = () => {
    void chrome.runtime.lastError;
    finish(`本机宿主未连接：请运行 native-host/register.cmd 并输入扩展 ID ${chrome.runtime.id || ''}。`);
  };
  const onMessage = (reply) => {
    if (!reply?.ok) return onDisconnect();
    if (reply.dir_error) {
      return finish(`本机宿主已连接 · 模型目录无效：${reply.dir_error}`);
    }
    const ct2Label = reply.ct2 ? `就绪（${(reply.ct2_models || ['opus-mt']).join(' / ')}）` : '缺少模型或依赖';
    const syntaxLabel = reply.syntax ? '就绪' : '未安装（可选）';
    const cloneLabel = reply.voicestudio ? '已内置' : '未内置（需外部 3900 后端）';
    finish(`本机宿主已连接 · 模型目录：${reply.models_dir || '默认'} · 离线中英：${ct2Label} · 英文写作 Q4：${reply.writing ? '就绪' : '未安装（可选）'} · KittenTTS：${reply.kitten ? '就绪' : '缺少模型或依赖'} · 克隆音色：${cloneLabel} · 增强查词：${reply.words ? '就绪' : '缺少依赖'} · ONNX 句法：${syntaxLabel}`);
  };
  const timer = setTimeout(onDisconnect, 10000);
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener(onDisconnect);
  const modelDir = $('ct2ModelDir').value.trim().replace(/^["']+|["']+$/g, '');
  try { port.postMessage({ action: 'health', ...(modelDir ? { modelDir } : {}) }); } catch { onDisconnect(); }
};
action('purge', async () => { await purge(); return '已清除会话缓存。已打开窗口中的文本仍可手动清空。'; });
action('reset', async () => {
  if (!window.confirm('恢复默认设置、断开目录并删除待写记录和会话缓存？已有 Markdown 文件不变。')) return '已取消。';
  await journalLock(async () => {
    await journalStore('pending','clear');
    await journalStore('settings','clear');
  });
  await purge();
  await local.set(defaults);
  await load();
  return '已恢复默认设置。';
});
load().then(() => { $('panel').disabled = false; }).catch(() => message('读取设置失败，请重新打开页面。', true));