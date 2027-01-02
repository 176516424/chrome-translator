const journalLock = task => navigator.locks.request('daily-markdown', task);
const journalPermission = { mode:'readwrite' };
const journalDefaults = { enabled:true, unique:true, time:true, showEngine:true };

function journalStore(store, operation, ...args) {
  return localDatabase('daily-markdown',store,operation,...args);
}
function localDatabase(name,store,operation,...args) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      if (name === 'vocabulary') {
        open.result.createObjectStore('book');
        return;
      }
      open.result.createObjectStore('settings');
      open.result.createObjectStore('pending', { autoIncrement:true });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(store, ['get','count','getAllKeys'].includes(operation) ? 'readonly' : 'readwrite');
        const request = tx.objectStore(store)[operation](...args);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
async function journalConfig() {
  return { ...journalDefaults, ...await journalStore('settings','get','config') };
}
function journalDate(at) {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n => String(n).padStart(2,'0')).join('-');
}
function journalBlock(value) {
  return value.replace(/\r\n?/g,'\n').split('\n').map(line => '    ' + line).join('\n');
}
async function appendJournal(dir, entry, id) {
  const { text, result, from, to, at } = entry;
  const day = entry.day || journalDate(at);
  const normalized = text.replace(/\r\n?/g,'\n').trim();
  const key = JSON.stringify([from, to, normalized]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  const marker = `<!-- 随手译:${hash} `;
  const tag = `${marker}${at}-${id} -->`;
  const handle = await dir.getFileHandle(`${day}.md`, { create:true });
  const file = await handle.getFile();
  const existing = await file.text();
  if (existing.split(/\r?\n/).some(line => line === tag || (entry.unique && line.startsWith(marker)))) return false;
  const title = [entry.time && entry.clock, entry.pair,
    entry.showEngine && (entry.engine === 'web' ? 'Google 网页翻译' : entry.engine === 'ct2' ? 'CTranslate2 离线中英' : entry.engine === 'transformers' ? 'Transformers.js 本地 AI' : entry.engine === 'llm' ? '本地/自定义 AI' : 'Chrome 本地翻译')].filter(Boolean).join(' | ');
  const prefix = file.size ? '\n\n' : `# 翻译记录 · ${day}\n\n`;
  const content = `${prefix}## ${title.replace(/[\r\n<>]/g,' ')}\n\n**原文**\n\n${journalBlock(text)}\n\n**译文**\n\n${journalBlock(result)}\n\n${tag}\n\n---\n`;
  const stream = await handle.createWritable({ keepExistingData:true, mode:'exclusive' });
  try {
    async function checkVersion() {
      const latest = await handle.getFile();
      if (latest.size !== file.size || latest.lastModified !== file.lastModified || await latest.text() !== existing) {
        throw new Error('文件已被其他编辑器修改，记录保留至下次补写。');
      }
    }
    await checkVersion();
    await stream.seek(file.size);
    await stream.write(content);
    await checkVersion();
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
  return true;
}
async function flushJournal(dir, current) {
  const ids = await journalStore('pending','getAllKeys');
  if (!ids.length) return;
  if (await dir.queryPermission(journalPermission) !== 'granted') throw new Error('请重新授权目录。');
  let written;
  for (const id of ids) {
    const entry = await journalStore('pending','get',id);
    const added = await appendJournal(dir, entry, id);
    if (id === current) written = added;
    await journalStore('pending','delete',id);
  }
  return written;
}