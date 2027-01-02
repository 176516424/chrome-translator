const bookDefaults = { favorites:true, selectionStar:true, ignoreCase:true, backupMd:true,
  backupJson:true, keepOrigin:false, keepContext:false, initialLevel:'未掌握', dailyGoal:'20', quizGoal:'8', reviewBadge:true };
const bookLevels = ['未掌握','学习中','已掌握'];
const reviewIntervals = [1,2,4,7,15,30,60,90];
function reviewDay(at=Date.now(),days=0) {
  const d = new Date(at);
  return new Date(d.getFullYear(),d.getMonth(),d.getDate()+days).getTime();
}
function dayKey(at) {
  const d = new Date(at);
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
}
function historyDays(item) {
  const days = new Set(Array.isArray(item.reviewDays) ? item.reviewDays : []);
  if (!days.size && item.reviewed) days.add(dayKey(item.reviewed));
  return days;
}
function studyStats(items, span=7, now=Date.now()) {
  const counts = new Map();
  const levels = [0,0,0];
  const today = dayKey(now);
  for (const item of items) {
    const index = bookLevels.indexOf(item.level);
    if (index>=0) levels[index]++;
    for (const key of historyDays(item)) {
      if (key<=today) counts.set(key,(counts.get(key)||0)+1);
    }
  }
  const keyAt = offset=>dayKey(reviewDay(now,offset));
  let streak=0;
  const start=counts.has(today)?0:-1;
  while (counts.has(keyAt(start-streak))) streak++;
  const series = Array.from({length:span},(_,i)=>{
    const day=keyAt(i+1-span);
    return {day,count:counts.get(day)||0};
  });
  return {streak,levels,series,active:series.filter(x=>x.count).length,
    total:series.reduce((sum,x)=>sum+x.count,0),
    mastery:items.length ? Math.round(1000*levels[2]/items.length)/10 : null};
}
function reviewGap(item) {
  return reviewIntervals.includes(item.interval) ? item.interval : [1,2,4][bookLevels.indexOf(item.level)] || 1;
}
function dueDate(item) {
  return item.reviewed ? reviewDay(item.reviewed,reviewGap(item)) : reviewDay(item.created);
}
function gradeCard(item,level,now=Date.now()) {
  const grade = bookLevels.includes(level) ? level : item.level;
  const previous = item.reviewed ? reviewIntervals.indexOf(reviewGap(item)) : -1;
  const advance = item.reviewed && now >= dueDate(item) ? 1 : 0;
  const step = grade==='未掌握' ? 0 : grade==='学习中' ? 1 : Math.max(2,previous+advance);
  item.interval = reviewIntervals[Math.min(step,reviewIntervals.length-1)];
  item.level = grade;
  const days=historyDays(item);
  days.add(dayKey(now));
  item.reviewDays=Array.from(days).sort();
  item.reviewed = now;
}
function dailyPlan(items,goal,now=Date.now()) {
  const today = reviewDay(now);
  const target = Math.min(200,Math.max(1,Math.trunc(Number(goal))||20));
  const key=dayKey(today);
  const completed = items.filter(x=>x.reviewDays?.length ? x.reviewDays.includes(key) : x.reviewed && reviewDay(x.reviewed)===today).length;
  const due = items.filter(x=>dueDate(x)<=today).sort((a,b)=>
    Number(!!b.reviewed)-Number(!!a.reviewed) || dueDate(a)-dueDate(b) || a.created-b.created);
  const queue = due.slice(0,Math.max(0,target-completed));
  return {today,target,completed,due,queue};
}
function learningWords(items,level) {
  const words=new Set();
  for (const item of items) {
    if ((!level || item.level===level) && item.level!=='已掌握' && /^en(-|$)/i.test(item.from) && /^[a-z]+(?:['’-][a-z]+)*$/i.test(item.text))
      words.add(item.text.toLowerCase());
  }
  return [...words];
}
function drillCard(item,mode,random=Math.random) {
  if (mode==='contextListen' || mode==='contextBlank') {
    if (!item.contexts?.length) return;
    const ctx=item.contexts[Math.floor(random()*item.contexts.length)];
    const {sentence,offset,word}=ctx;
    const listen=mode==='contextListen';
    return {prompt:listen?'听写收藏原句':sentence.slice(0,offset)+'_____'+sentence.slice(offset+word.length),
      expected:listen?sentence:word,sentence,meaning:ctx.meaning};
  }
  if (!/^en(-|$)/i.test(item.from) || item.text.length>500) return;
  const words=Array.from(item.text.matchAll(/\b[a-z]+(?:['’-][a-z]+)*\b/gi));
  if (!words.length) return;
  if (mode==='dictation') return {prompt:'听音写出英文',expected:item.text};
  if (mode!=='cloze' || words.length<2) return;
  const longer=words.filter(match=>match[0].length>=4);
  const pool=longer.length?longer:words;
  const match=pool[Math.floor(random()*pool.length)];
  return {prompt:item.text.slice(0,match.index)+' _____ '+item.text.slice(match.index+match[0].length),expected:match[0]};
}
function drillMatches(actual,expected) {
  const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/’/g,"'").replace(/[.,!?;:，。！？；：]+/g,' ').trim().replace(/\s+/g,' ');
  return normalize(actual)===normalize(expected);
}
function shuffleCards(entries, random = Math.random) {
  const deck = entries.slice();
  for (let i=deck.length-1; i>0; i--) {
    const j = Math.floor(random()*(i+1));
    [deck[i],deck[j]] = [deck[j],deck[i]];
  }
  return deck;
}
const bookFormat = 'sui-vocabulary-1';

function bookKey(item,prefs) {
  let text = item.text.trim().normalize('NFC').replace(/\s+/gu,' ');
  if (prefs.ignoreCase && /^en(?:-|$)/i.test(item.from)) text = text.toLowerCase();
  return JSON.stringify([item.from,item.to,text]);
}
function bookField(value,max=100000) {
  if (typeof value !== 'string' || value.length > max) throw new Error('条目格式错误或文本超长。');
  return value.trim();
}
const topicDefaults={
  工作英语:'work,office,team,colleague,manager,task,project,deadline,report,review,approve,approval,follow up,同事,项目,截止日期',
  技术英语:'software,hardware,developer,system,code,application,api,configuration,deploy,deployment,install,upgrade,软件,配置,部署',
  商务英语:'business,contract,invoice,price,quote,budget,revenue,customer,client,sales,profit,order,payment,合同,发票,预算,收入,付款',
  日常英语:'breakfast,lunch,dinner,coffee,friend,family,home,travel,shopping,weather,hotel,ticket,school,早餐,朋友,旅行,天气',
  证书认证:'certificate,certification,authentication,authorize,authorization,renewal,issuer,credential,tls,ssl,ca,证书,身份验证,认证',
  网络通信:'network,connection,endpoint,router,protocol,http,https,dns,server,port,timeout,网络,端口,协议,服务器',
  数据库:'database,sql,mongodb,collection,query,index,table,schema,transaction,数据库,查询,索引,事务',
  问题排查:'investigate,investigation,troubleshoot,troubleshooting,debug,diagnose,root cause,incident,error,failure,exception,故障,排查,根因,异常',
  邮件沟通:'email,mail,reply,attachment,confirm,clarify,regards,邮件,附件,回复',
  会议交流:'meeting,conference,agenda,discuss,discussion,propose,presentation,会议,议程,讨论'
};
const topicParent={证书认证:'技术英语',网络通信:'技术英语',数据库:'技术英语',问题排查:'技术英语',邮件沟通:'工作英语',会议交流:'工作英语'};
function topicNames(text) {
  const names=[...new Set(text.split(/[,，、]/).map(v=>v.trim()).filter(Boolean))];
  if (names.length>50 || names.some(v=>v.length>24 || /[\n=]/.test(v) || ['全部主题','未归类'].includes(v))) throw new Error('主题名限 24 字，不能使用保留名称、换行或等号。');
  return names;
}
function topicRules(text='') {
  const rules=new Map(Object.entries(topicDefaults).map(([name,words])=>[name,words.split(',')]));
  if (typeof text!=='string' || text.length>10000) throw new Error('主题规则最多 10000 字符。');
  let count=0;
  for (const [i,line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    const [name,values,...extra]=line.split('=').map(s=>s.trim());
    const words=values?.toLowerCase().split(/[,，、]/).map(v=>v.trim().replace(/\s+/g,' ')).filter(Boolean);
    if (extra.length || topicNames(name)[0]!==name || !words?.length || words.some(v=>v.length>64)) throw new Error(`第 ${i+1} 行应为：主题 = 关键词, 短语`);
    count+=words.length;
    rules.set(name,[...new Set([...(rules.get(name)||[]),...words])]);
    if (count>300 || rules.size>50) throw new Error('最多 40 个自定义主题、300 个自定义关键词。');
  }
  return rules;
}
function inferTopics(item,rules) {
  const parts=[item.text,item.lemma,item.result,...(item.contexts||[]).flatMap(c=>[c.sentence,c.meaning])];
  const text=parts.filter(Boolean).map(v=>v.toLowerCase().replace(/\s+/g,' ')).join('\n');
  const matches=word=>{
    if (/\p{Script=Han}/u.test(word)) return text.includes(word);
    for (let i=text.indexOf(word);i>=0;i=text.indexOf(word,i+1)) {
      if (!/[a-z0-9_]/.test(text.charAt(i-1)+text.charAt(i+word.length))) return true;
    }
    return false;
  };
  const topics=new Set();
  for (const [name,words] of rules) if (words.some(matches)) {
    if (Object.hasOwn(topicParent,name)) topics.add(topicParent[name]);
    topics.add(name);
  }
  return [...topics];
}
const bookPOS=['名词','动词','形容词','副词','代词','冠词','限定词','介词','连词','情态动词','数词'];
function cleanClassification(item) {
  const data={};
  if (['单词','短语','句子','其他'].includes(item.wordType)) data.wordType=item.wordType;
  if (typeof item.lemma==='string' && item.lemma.length<=512) data.lemma=item.lemma;
  if (Array.isArray(item.partsOfSpeech)) data.partsOfSpeech=bookPOS.filter(pos=>item.partsOfSpeech.includes(pos));
  if (Array.isArray(item.dictionaryPOS)) data.dictionaryPOS=bookPOS.filter(pos=>item.dictionaryPOS.includes(pos));
  if (item.manualPOS===true) data.manualPOS=true;
  if (Array.isArray(item.topics)) data.topics=topicNames(item.topics.map(name=>bookField(name,24)).join(','));
  if (item.manualTopics===true) data.manualTopics=true;
  return data;
}
function cleanContext(value) {
  const sentence=bookField(value.sentence,500),word=bookField(value.word,100),offset=value.offset;
  if (!/^[a-z]+(?:[-’'][a-z]+)*$/i.test(word) || !Number.isInteger(offset) || offset<0 ||
      sentence.slice(offset,offset+word.length)!==word || sentence===word) throw new Error('原句与所选单词不匹配。');
  return {sentence,word,offset,meaning:bookField(value.meaning??'',240),
    pos:bookPOS.includes(value.pos)?value.pos:'待确认',role:bookField(value.role??'待确认',30)};
}
function sameContext(a,b) {return a.sentence===b.sentence && a.offset===b.offset;}
function bookEntry(item,prefs) {
  const text = bookField(item.text), result = bookField(item.result);
  const from = bookField(item.from,35), to = bookField(item.to,35);
  if (!text || !result || ![from,to].every(code=>/^[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*$/.test(code))) throw new Error('请检查原文、译文和语言。');
  const date = n => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000;
  const reviewed=date(item.reviewed) ? item.reviewed : null;
  const reviewDays=Array.from(historyDays({reviewed,reviewDays:item.reviewDays}));
  if (reviewDays.some(day=>typeof day!=='string' || !/^\d{4}-\d\d-\d\d$/.test(day) || dayKey(day+'T12:00:00')!==day)) {
    throw new Error('复习日期无效，请检查导入文件。');
  }
  let origin = '';
  if (prefs.keepOrigin && item.origin) {
    const url = new URL(item.origin);
    if (['http:','https:'].includes(url.protocol)) origin = url.origin + url.pathname;
  }
  if (item.contexts!==undefined && (!Array.isArray(item.contexts)||item.contexts.length>20)) throw new Error('原句列表格式错误或超过 20 条。');
  return {id:crypto.randomUUID(), text,result,from,to,origin,...cleanClassification(item),contexts:(item.contexts||[]).map(cleanContext),
    tags:bookField(item.tags ?? '',300), note:bookField(item.note ?? '',4000),
    level:bookLevels.includes(item.level) ? item.level : prefs.initialLevel,
    created:date(item.created) ? item.created : Date.now(), reviewed, reviewDays:reviewDays.sort(),
    interval:date(item.reviewed) ? reviewGap(item) : null,
    count:Number.isSafeInteger(item.count) && item.count>0 ? item.count : 1};
}
function mergeBook(existing, incoming, prefs) {
  if (!Array.isArray(incoming)) throw new Error('单词本格式错误。');
  const keys = new Set(existing.map(item=>bookKey(item,prefs)));
  const merged = existing.slice();
  for (const raw of incoming) {
    const item = bookEntry(raw,prefs);
    const key = bookKey(item,prefs);
    if (!keys.has(key)) { keys.add(key); merged.push(item); }
  }
  return merged;
}
function detectWordlistDelimiter(text) {
  let tabs = 0, commas = 0, inQuotes = false, started = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') { i++; continue; }
      inQuotes = !inQuotes;
      started = true;
      continue;
    }
    if (inQuotes) continue;
    if (ch === '\n') { if (started) break; continue; }
    if (ch === '\r') continue;
    if (ch === '\t') { tabs++; started = true; }
    else if (ch === ',') { commas++; started = true; }
    else if (!/\s/.test(ch)) started = true;
  }
  return tabs && tabs >= commas ? '\t' : ',';
}
function parseCsvRows(text, delimiter) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        cell += '\n';
      } else cell += ch;
      continue;
    }
    if (ch === '"' && !cell) { inQuotes = true; continue; }
    if (ch === delimiter) { endCell(); continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      continue;
    }
    cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}
function parseWordlist(raw, defaults = {}) {
  if (typeof raw !== 'string') throw new Error('文件内容无效。');
  let defaultTopics = [];
  const source = typeof defaults === 'string' ? defaults
    : defaults?.defaultTopics ?? defaults?.defaultTopic ?? defaults?.topics ?? defaults?.topic ?? '';
  if (Array.isArray(source)) defaultTopics = topicNames(source.join(','));
  else if (typeof source === 'string' && source.trim()) defaultTopics = topicNames(source);
  const text = raw.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/).find(line => line.trim()) || '';
  if (!firstLine) throw new Error('未找到可导入的词条。');
  const rows = parseCsvRows(text, detectWordlistDelimiter(text));
  const patterns = {
    word: /^(word|term|front|english|原文|单词|词头)$/i,
    result: /^(definition|meaning|translation|back|chinese|译文|释义|中文)$/i,
    tags: /^(tags?|标签)$/i,
    note: /^(notes?|remarks?|备注)$/i,
    lemma: /^(lemma|base|原形|词元)$/i,
    topics: /^(topics?|主题)$/i,
  };
  let columns = { word:0, result:1, tags:2, note:3, lemma:4, topics:-1 };
  let start = 0;
  const first = rows[0] || [];
  if (patterns.word.test((first[0] || '').trim()) && first.some(cell => patterns.result.test(cell.trim()))) {
    start = 1;
    columns = Object.fromEntries(Object.keys(patterns).map(key => [key, -1]));
    for (const [key, pattern] of Object.entries(patterns)) {
      const index = first.findIndex(cell => pattern.test(cell.trim()));
      if (index >= 0) columns[key] = index;
    }
    if (columns.word < 0) columns.word = 0;
    if (columns.result < 0) columns.result = 1;
  }
  const cellOf = (row, key) => columns[key] >= 0 ? (row[columns[key]] || '').trim() : '';
  const items = [];
  for (const row of rows.slice(start)) {
    if (items.length >= 10000) break;
    const word = cellOf(row, 'word');
    const def = cellOf(row, 'result');
    if (!word || !def) continue;
    const isEn = /[a-z]/i.test(word);
    const item = {
      text: word,
      result: def,
      from: isEn ? 'en' : 'zh',
      to: isEn ? 'zh' : 'en',
      tags: cellOf(row, 'tags'),
      note: cellOf(row, 'note'),
    };
    const lemma = cellOf(row, 'lemma');
    if (lemma) item.lemma = lemma;
    const rowTopics = cellOf(row, 'topics') ? topicNames(cellOf(row, 'topics').replace(/[;；]/g, ',')) : [];
    const topics = [...new Set([...defaultTopics, ...rowTopics])];
    if (topics.length) { item.topics = topics; item.manualTopics = true; }
    items.push(item);
  }
  if (!items.length) throw new Error('未解析到有效词条，请检查是否为 CSV/TSV 格式（至少包含原文与释义两列）。');
  return { format: bookFormat, items };
}
function bookSnapshot(items,ext) {
  if (ext === 'json') return JSON.stringify({format:bookFormat,items},null,2)+'\n';
  if (ext === 'anki') {
    const clean = v => String(v ?? '').replace(/\t/g,' ').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g,'<br>');
    const lines = ['#separator:tab','#html:true','#tags column:3'];
    for (const item of items) {
      const front = clean(item.text);
      const backParts = [clean(item.result)];
      if (item.lemma) backParts.push(`原形：${clean(item.lemma)}`);
      if (item.note) backParts.push(`备注：${clean(item.note)}`);
      if (item.partsOfSpeech?.length) backParts.push(`词性：${clean(item.partsOfSpeech.join('、'))}`);
      for (const ctx of (item.contexts||[]).slice(0,3)) {
        backParts.push(`例句：${clean(ctx.sentence)}${ctx.meaning?' — '+clean(ctx.meaning):''}`);
      }
      const tagSet = new Set();
      for (const t of item.topics||[]) if (t.trim()) tagSet.add(t.trim().replace(/\s+/g,'_'));
      for (const t of String(item.tags||'').split(/[,，、\s]+/)) if (t.trim()) tagSet.add(t.trim());
      if (item.level) tagSet.add(item.level.replace(/\s+/g,'_'));
      lines.push(`${front}\t${backParts.join('<br>')}\t${[...tagSet].join(' ')}`);
    }
    return lines.join('\n')+'\n';
  }
  const block = value => String(value).split(/\r?\n/).map(s=>'    '+s).join('\n');
  return '# 随手译 · 我的单词本\n\n> 自动生成，请在扩展中编辑。\n\n'+items.map(item=>{
    const info = [`${item.from} → ${item.to}`,item.level,new Date(item.created).toLocaleDateString('zh-CN'),`收藏 ${item.count} 次`];
    const details = [['原文',item.text],['译文',item.result],['标签',item.tags],['备注',item.note],['来源',item.origin],['最近复习',item.reviewed && new Date(item.reviewed).toLocaleString('zh-CN')]];
    details.push(['类型',item.wordType],['原形',item.lemma],['词性',item.partsOfSpeech?.join('、')]);
    details.push(['主题',item.topics?.join('、')]);
    for (const ctx of item.contexts||[]) details.push([`原句 · ${ctx.pos}`,`${ctx.sentence}\n${ctx.word} · ${ctx.role} · ${ctx.meaning}`]);
    details.push(['下次复习',item.reviewed ? new Date(dueDate(item)).toLocaleDateString('zh-CN') : '待首次复习']);
    return `## ${info.join(' · ')}\n\n`+details.filter(([,v])=>v).map(([label,v])=>`**${label}**\n\n${block(v)}\n\n`).join('');
  }).join('---\n\n');
}