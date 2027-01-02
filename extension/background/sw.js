importScripts('speech-worker.js', 'journal.js', '../shared/text.js', '../engines/google-engine.js', '../engines/ct2-engine.js', '../engines/speech.js', '../shared/preferences.js', 'selection-worker.js');
importScripts('../engines/vocabulary.js','../shared/quiz.js','vocabulary-worker.js','reminders.js');
importScripts('../dictionary/database.js','../shared/grammar.js');

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== 'journal' || sender.id !== chrome.runtime.id) return;
  journalLock(async () => {
    const config = await journalConfig();
    if (!config.enabled) return {};
    if (!config.dir) return { message:'翻译完成 · 在设置中选择目录后可自动记录。' };
    const entry = { ...message.entry, time:config.time, showEngine:config.showEngine, unique:config.unique };
    entry.day = journalDate(entry.at);
    entry.clock = new Date(entry.at).toTimeString().slice(0,8);
    const id = await journalStore('pending', 'add', entry);
    try {
      const written = await flushJournal(config.dir, id);
      return { message:written ? `已记录到 ${journalDate(entry.at)}.md` : '今日已记录，未重复写入。' };
    } catch {
      return { message:'记录已暂存，请在设置中重新授权并补写。', warning:true };
    }
  }).then(respond, () => respond({ message:'翻译完成，记录暂存失败，请检查存储空间。', warning:true }));
  return true;
});
chrome.runtime.onStartup.addListener(() => {
  journalLock(async () => {
    const config = await journalConfig();
    if (config.enabled && config.dir) await flushJournal(config.dir);
  }).catch(() => {}); // 保留待写记录，下一次翻译或授权时重试。
});