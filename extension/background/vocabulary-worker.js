const bookStore = (op,...args) => localDatabase('vocabulary','book',op,...args);
const bookLock = fn => navigator.locks.request('vocabulary-write',fn);
async function snapshotHash(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).join('-');
}
async function backupBook(items,prefs) {
  if (!prefs.backupMd && !prefs.backupJson) return '自动备份已关闭';
  try {
    const {dir} = await journalConfig();
    if (!dir) return '仅存浏览器 · 请在翻译记录中选择目录';
    if (await dir.queryPermission(journalPermission) !== 'granted') return '仅存浏览器 · 请重新授权目录';
    const folder = await dir.getDirectoryHandle('vocabulary',{create:true});
    for (const ext of ['json','md']) {
      if (!(ext === 'md' ? prefs.backupMd : prefs.backupJson)) continue;
      const name = 'vocabulary.'+ext;
      const handle = await folder.getFileHandle(name,{create:true});
      const stream = await handle.createWritable({mode:'exclusive'});
      try {
        const before = await handle.getFile();
        const content = bookSnapshot(items,ext);
        const hash = await snapshotHash(content);
        const previous = await bookStore('get',name);
        const current = await snapshotHash(await before.text());
        if (before.size && current !== hash && current !== previous) {
          await stream.abort();
          return `${name} 已存在或被修改，未覆盖。请先导入或移走原文件。`;
        }
        await stream.write(content);
        const latest = await handle.getFile();
        if (latest.size !== before.size || latest.lastModified !== before.lastModified) throw new Error('文件变化');
        await stream.close();
        await bookStore('put',hash,name);
      } catch (error) { await stream.abort().catch(()=>{}); throw error; }
    }
    return '已同步至 vocabulary 目录';
  } catch { return '收藏已存本地，备份未完成，请检查权限后重试。'; }
}
async function processBook(msg,sender) {
  const prefs = await chrome.storage.local.get(bookDefaults);
  const external = !sender.url?.startsWith(chrome.runtime.getURL(''));
  const site=external?await selectionConfig(sender.url):null;
  if (external && (!['lookup','add','remove'].includes(msg.action) || !prefs.selectionStar || !site)) return {hidden:true};
  if (msg.action==='quizStats' || msg.action==='quizAnswer') {
    const scores=await bookStore('get','grammarQuiz') || {};
    if (msg.action==='quizStats') return {scores};
    const correct=scoreQuiz(scores,msg.question,msg.choice);
    await bookStore('put',scores,'grammarQuiz');
    return {scores,correct};
  }
  if (['lookup','add','remove'].includes(msg.action) && !prefs.favorites && !(msg.action==='add' && msg.manual)) return {hidden:true};
  let items = await bookStore('get','items') || [];
  const rulesText=async()=>await bookStore('get','topicRules')||'';
  const retag=async row=>{
    if (!row.manualTopics) row.topics=inferTopics(row,topicRules(await rulesText()));
  };
  const item = msg.item;
  const find = key => items.find(x=>bookKey(x,prefs)===key);
  let match, added = 0, contextAdded=false;
  if (['lookup','add','remove'].includes(msg.action)) {
    const key = bookKey(item,prefs);
    match = find(key);
    const context=prefs.keepContext && (!external || site.granted) && item.context && /^en(-|$)/i.test(item.from)?cleanContext(item.context):null;
    const canAppend=!!(context && match && !match.contexts?.some(c=>sameContext(c,context)));
    if (msg.action === 'lookup') return {id:match?.id,canAppend,withContext:!!context};
    if (msg.action === 'add') {
      if (msg.id && (!match || match.id!==msg.id || !context)) throw new Error('收藏或原句设置已变更，请重新查词。');
      if (match && !canAppend) return {id:match.id};
      if (!match) {
        match = bookEntry({...item,contexts:[],origin:external ? sender.url : ''},prefs);
        const index=await grammarIndex([dictionaryKey(match.text)].filter(key=>key.length<=100)).catch(()=>new Map());
        Object.assign(match,classifyEntry(match,index));
        match.dictionaryPOS=match.partsOfSpeech.slice();
        if (!external && match.wordType==='单词' && bookPOS.includes(item.contextPOS)) match.partsOfSpeech=[item.contextPOS];
        delete match.manualPOS;
        delete match.manualTopics;
        items.unshift(match);
      }
      if (context) {
        match.contexts??=[];
        if (match.contexts.length>=20) throw new Error('已有 20 条原句，请先在单词本移除一条。');
        if (external) {
          const words=context.sentence.match(/[a-z]+(?:[-’'][a-z]+)*|\d+/gi)||[];
          const index=await grammarIndex(words.map(w=>w.toLowerCase())).catch(()=>new Map());
          const n=(context.sentence.slice(0,context.offset).match(/[a-z]+(?:[-’'][a-z]+)*|\d+/gi)||[]).length;
          const token=analyzeEnglish(context.sentence,index).tokens[n];
          context.pos=token?.role!=='待确认' && bookPOS.includes(token?.pos)?token.pos:'待确认';
          context.role=token?.role||'待确认';
        }
        if (bookPOS.includes(context.pos) && !match.manualPOS) {
          match.partsOfSpeech=[...new Set([...(canAppend?match.partsOfSpeech||[]:[]),context.pos])];
        }
        match.contexts.push(context);
        if (canAppend) match.count++;
        contextAdded=true;
      }
      await retag(match);
    } else {
      if (!match || match.id !== msg.id) return {id:match?.id};
      items = items.filter(x=>x.id!==match.id);
      match = null;
    }
  } else if (msg.action === 'list') {
    return {items,sync:await bookStore('get','sync'),rules:await rulesText()};
  } else if (msg.action==='topicRules') {
    topicRules(msg.rules);
    if (msg.previous!==await rulesText()) throw new Error('规则已在其他窗口修改，请重新加载。');
    await bookStore('put',msg.rules,'topicRules');
    return {saved:true};
  } else if (msg.action==='applyTopics') {
    if (msg.rules!==await rulesText()) throw new Error('规则已变更，请重新预览。');
    const rules=topicRules(msg.rules),byId=new Map(items.map(row=>[row.id,row]));
    for (const change of msg.changes) {
      const row=byId.get(change.id);
      if (!row || row.manualTopics) continue;
      const topics=inferTopics(row,rules);
      if (JSON.stringify(topics)!==JSON.stringify(change.topics)) throw new Error('收藏已变更，请重新预览。');
      row.topics=topics;
      added++;
    }
  } else if (msg.action === 'import') {
    if (msg.data?.format !== bookFormat) throw new Error('请使用随手译导出的 JSON 文件。');
    const initial = items.length;
    items = mergeBook(items,msg.data.items,prefs);
    added = items.length - initial;
  } else if (msg.action==='classify') {
    const byId=new Map(items.map(row=>[row.id,row]));
    for (const change of msg.changes) {
      const row=byId.get(change.id);
      if (!row || row.manualPOS || row.wordType) continue;
      Object.assign(row,cleanClassification(change));
      added++;
    }
  } else if (msg.action === 'batch') {
    if (!Array.isArray(msg.ids) || !msg.ids.length) throw new Error('请先勾选要操作的词条。');
    const idSet = new Set(msg.ids);
    if (msg.op === 'delete') {
      const before = items.length;
      items = items.filter(x => !idSet.has(x.id));
      added = before - items.length;
    } else if (msg.op === 'level') {
      if (!bookLevels.includes(msg.level)) throw new Error('无效的掌握程度。');
      for (const row of items) {
        if (!idSet.has(row.id)) continue;
        row.level = msg.level;
        row.interval = null;
        added++;
      }
    } else if (msg.op === 'tags') {
      const extraTags = typeof msg.tags === 'string' && msg.tags.trim() ? bookField(msg.tags, 300) : '';
      const extraTopics = typeof msg.topicText === 'string' && msg.topicText.trim() ? topicNames(msg.topicText) : [];
      if (!extraTags && !extraTopics.length) throw new Error('请输入要添加的标签或主题。');
      const tagTokens = extraTags ? extraTags.split(/[,，、]+/).map(s => s.trim()).filter(Boolean) : [];
      for (const row of items) {
        if (!idSet.has(row.id)) continue;
        if (tagTokens.length) {
          const mergedTags = [...new Set([...String(row.tags || '').split(/[,，、]+/).map(s => s.trim()).filter(Boolean), ...tagTokens])].join('、');
          row.tags = bookField(mergedTags, 300);
        }
        if (extraTopics.length) {
          row.topics = topicNames([...new Set([...(row.topics || []), ...extraTopics])].join(','));
          row.manualTopics = true;
        }
        added++;
      }
    } else {
      throw new Error('不支持的批量操作。');
    }
  } else if (['edit','delete','review','again','changeContext'].includes(msg.action)) {
    const row = items.find(x=>x.id===msg.id);
    if (!row) throw new Error('收藏已变化，请刷新单词本。');
    if (msg.action==='changeContext') {
      const index=row.contexts?.findIndex(c=>sameContext(c,msg.context));
      if (!(index>=0)) throw new Error('原句已变化，请刷新。');
      if (msg.remove) row.contexts.splice(index,1);
      else row.contexts[index].meaning=bookField(msg.meaning,240);
      await retag(row);
    }
    if (msg.action === 'delete') items = items.filter(x=>x!==row);
    if (msg.action === 'review') {
      gradeCard(row,msg.level);
    }
    if (msg.action === 'again') row.count++;
    if (msg.action === 'edit') {
      if (typeof item.topicText==='string') {
        if (item.autoTopics) {delete row.manualTopics;await retag(row);}
        else {row.topics=topicNames(item.topicText);row.manualTopics=true;}
      }
      row.tags = bookField(item.tags,300);
      if (Array.isArray(item.partsOfSpeech)) {
        const next=cleanClassification(item).partsOfSpeech;
        if (next.join()!==(row.partsOfSpeech||[]).join()) {
          row.partsOfSpeech=next;
          row.manualPOS=true;
          row.wordType??=classifyEntry(row).wordType;
        }
      }
      row.note = bookField(item.note,4000);
      if (bookLevels.includes(item.level) && item.level!==row.level) {
        row.level = item.level;
        row.interval = null;
      }
    }
  } else if (msg.action !== 'sync') throw new Error('不支持的操作。');
  if (msg.action !== 'sync') {
    await bookStore('put',items,'items');
    if (chrome.action) await updateReviewBadge(items,prefs).catch(()=>{});
  }
  if (!items.length && msg.action==='sync' && !await bookStore('get','items')) return {sync:'暂无收藏'};
  const sync = await backupBook(items,prefs);
  await bookStore('put',sync,'sync');
  return {id:match?.id,added,sync,contextAdded};
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (sender.id!==chrome.runtime.id || msg.type!=='vocabulary') return;
  bookLock(()=>processBook(msg,sender)).then(reply,error=>reply({error:error.message}));
  return true;
});
chrome.runtime.onStartup.addListener(()=>bookLock(()=>processBook({action:'sync'},{url:chrome.runtime.getURL('')})).catch(()=>{}));