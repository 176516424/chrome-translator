const $ = id => document.getElementById(id);
const form = $('form'), input = $('input'), output = $('output');
const source = $('source'), target = $('target');
let remember = false, googleGranted = false;
const notice = $('status'), confirmButton = $('confirm');
const session = chrome.storage.session;
const hint = '智能中英：中文译成英语，其他语言译成简体中文。';
let last = null, active = null;
$('book').onclick = () => chrome.tabs.create({url:chrome.runtime.getURL('pages/book.html')});
function refreshFavorite() {
  bindFavorite($('favorite'),last?.headword || input.value,['translate','dictionary'].includes(workMode)?last:null,status);
}
window.addEventListener('focus',refreshFavorite);
let workMode = 'translate', probe = 0;
const writingAction = () => $('style').value === 'proof' ? 'proof' : 'rewrite';
const taskButtons = document.querySelectorAll('[data-task]');
async function switchTask(mode) {
  if (active) return;
  workMode = mode;
  const dictionary = mode==='dictionary';
  const grammar=mode==='grammar';
  document.body.classList.toggle('grammar',grammar);
  const writing = mode==='writing';
  const action = writingAction();
  const id = ++probe;
  for (const button of taskButtons) button.setAttribute('aria-pressed',String(button.dataset.task === mode));
  document.body.classList.toggle('writing',writing);
  document.body.classList.toggle('dictionary',dictionary);
  $('mode').hidden = $('languageRow').hidden = writing || dictionary || grammar;
  $('dictRow').hidden = !dictionary;
  $('smartLabel').hidden = mode!=='translate';
  $('submitKey').textContent = dictionary ? 'Enter ↵' : 'Ctrl ↵';
  $('writingRow').hidden = !writing;
  $('style').hidden = !writing;
  $('submitLabel').textContent = dictionary ? '离线查词' : writing ? action === 'proof' ? '检查英文' : '润色英文' : '翻译';
  input.placeholder = dictionary ? '英文单词、短语或中文释义…' : writing ? '输入英文句子…' : '输入或粘贴文字…';
  if (grammar) {
    $('submitLabel').textContent='分析英文句子';
    input.placeholder='例如：The system sends a new certificate.';
  }
  reader.stop();
  $('readTarget').textContent = dictionary ? '朗读释义' : writing ? '朗读建议' : '朗读译文';
  changed();
  input.focus();
  if (grammar && input.value.trim()) form.requestSubmit();
  if (!writing) return;
  $('capability').textContent = '检查本机支持情况…';
  if (typeof checkWritingLocal === 'function') {
    try {
      if (await checkWritingLocal()) {
        if (id === probe) $('capability').textContent = '本机 Q4 量化模型就绪（免下载）';
        return;
      }
    } catch {}
  }
  try {
    const state = await writingState(writingSpec(action,$('style').value));
    if (id === probe) $('capability').textContent = {available:'Chrome 模型就绪',downloadable:'首次需下载 Chrome 模型',downloading:'Chrome 模型下载中'}[state];
  } catch {
    if (id === probe) $('capability').textContent = action === 'proof'
      ? '离线基础纠错就绪（免下载）'
      : '当前 Chrome 未开放润色，可切至「语法纠错」';
  }
}
for (const button of taskButtons) button.onclick = () => switchTask(button.dataset.task);
$('manageDict').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('pages/settings.html#dictionary')});
let bypassDictionary=false;
function preferDictionary() {
  if (!$('smart').checked || bypassDictionary || !wordLike(input.value)) return false;
  const chinese=/\p{Script=Han}/u.test(input.value);
  return ['auto',chinese?'zh':'en'].includes(source.value) && ['auto',chinese?'en':'zh'].includes(target.value);
}
$('smart').onchange=()=>{
  changed();
  chrome.storage.local.set({dictionaryFirst:$('smart').checked}).catch(storageError);
};
$('manualTranslate').onclick=()=>{
  switchTask('translate');
  bypassDictionary=true;
  $('submitLabel').textContent='翻译';
  status(engine==='web'?'点击翻译后将发送原文至 Google。':'点击翻译后使用本地引擎。');
};
$('style').onchange = () => switchTask('writing');
function showSuggestions(record) {
  const area = $('suggestions');
  area.replaceChildren();
  const writing = workMode === 'writing' && !!record;
  $('writingActions').hidden = !writing;
  area.hidden = !writing || !record.changes.length;
  if (!writing) return;
  $('accept').disabled = record.result === input.value;
  const original = input.value;
  const changes = record.changes;
  for (const change of changes) {
    const line = document.createElement('div');
    line.className = 'row';
    const label = document.createElement('span');
    const mark = document.createElement('mark');
    mark.textContent = original.slice(change.start,change.stop) || '插入';
    label.append(mark,` → ${change.correction || '删除'}`);
    const take = document.createElement('button');
    take.textContent = '采纳';
    take.onclick = () => {
      const offset = change.correction.length - (change.stop-change.start);
      input.value = applyChanges(original,[change]);
      const remaining = changes.map((c,i)=>i>changes.indexOf(change) ? {...c,start:c.start+offset,stop:c.stop+offset} : c).filter(c=>c!==change);
      render({...record,changes:remaining});
      status(remaining.length ? `剩余 ${remaining.length} 条建议` : '已全部采纳。');
    };
    line.append(label,take);
    area.append(line);
  }
}
$('accept').onclick = () => {
  if (!last) return;
  input.value = last.result;
  render({...last,changes:[]});
  status('已采纳，原文已更新。');
};
$('useTranslation').onclick = () => {
  if (!last) return;
  input.value = last.result;
  source.value = 'en';
  target.value = 'auto';
  switchTask('translate');
  status('已带入建议，点击翻译后才会提交。');
};
let engine = 'ct2';
$('settings').onclick = () => chrome.runtime.openOptionsPage();
function setEngine(value) {
  engine = selectedEngine(value);
  $('mode').value = engine;
  $('googleAccess').hidden = engine !== 'web' || googleGranted;
  document.body.dataset.engine = engine;
}
$('mode').onchange = async () => {
  const next = $('mode').value;
  const {instant} = await chrome.storage.local.get({instant:false});
  if (next === 'web' && instant && !confirm('选中即翻译已开启。非排除、非本地限定的授权网站将自动发送选区给 Google，继续吗？')) return setEngine(engine);
  try { await chrome.storage.local.set({engine:next}); }
  catch { setEngine(engine); storageError(); }
};

for (const [code, label] of Object.entries(languages)) {
  source.add(new Option(label, code));
  target.add(new Option(label, code));
}

function status(message, error = false) {
  notice.textContent = message;
  notice.classList.toggle('error', error);
}
let voicePrefs = {...speechDefaults};
const reader = createReader(text => $('speechNote').textContent = text);
window.addEventListener('pagehide',reader.stop);
function updateReader(auto = false) {
  reader.stop();
  $('speechNote').textContent = '';
  $('readSource').hidden = $('readTarget').hidden = !voicePrefs.speechEnabled;
  bindSpeech(reader,voicePrefs,$('readSource'),$('readTarget'),input.value,
    last || {from:workMode==='dictionary'?'auto':source.value,to:target.value,result:''},auto);
}
const trail=[];
let position=-1, comparing=false, readingVersion=0;
function rememberLookup(text) {
  if (trail[position]===text) return;
  trail.splice(position+1,Infinity,text);
  if (trail.length>50) trail.shift();
  position=trail.length-1;
  const history=$('dictHistory');
  history.replaceChildren(new Option('历史',''));
  trail.forEach((value,i)=>history.add(new Option(value,String(i))));
  history.add(new Option('清空历史','clear'));
}
function revisit(index) {
  if (active || !trail[index]) return;
  position=index;
  chooseWord(trail[index]);
}
$('dictBack').onclick=()=>revisit(position-1);
$('dictNext').onclick=()=>revisit(position+1);
$('dictHistory').onchange=event=>{
  const value=event.target.value;
  event.target.value='';
  if (value==='clear') {
    trail.length=0;position=-1;
    event.target.replaceChildren(new Option('历史',''));
    controls(false);
  } else if (value!=='') revisit(Number(value));
};
const readingTools={
  example(box,{en,zh}) {
    if (voicePrefs.speechEnabled) {
      const play=document.createElement('button');
      play.type='button';play.textContent='朗读例句';
      play.onclick=event=>{
        if (event.isTrusted) reader.play([{button:play,text:en,code:'en'}],voicePrefs);
      };
      box.append(play);
    }
    const star=document.createElement('button');
    star.type='button';box.append(star);
    bindFavorite(star,en,{from:'en',to:'zh',result:zh || `例句 · ${input.value.trim()}（无译文）`},status);
  }
};
$('compareDict').onclick=async()=>{
  if (active || workMode!=='dictionary') return;
  if (comparing) {form.requestSubmit();return;}
  const version=++readingVersion;
  const key=last?.headword || input.value.trim();
  try {
    const records=await compareDefinitions(key);
    if (version!==readingVersion) return;
    if (!records.length) return status('请先在设置中启用词库。');
    rememberLookup(input.value.trim());
    render(null);
    comparing=true;
    $('compareDict').textContent='返回';
    $('pair').textContent=`词库对照 · ${key}`;
    for (const item of records) {
      const group=document.createElement('details'), title=document.createElement('summary');
      title.textContent=(item.primary?'默认 · ':'')+item.name+(item.result?'':' · 未命中');
      group.append(title);output.append(group);
      if (!item.result) continue;
      const body=document.createElement('div');
      group.append(body);
      renderDefinition(body,item,chooseWord,readingTools);
      group.open=true;
    }
    status(`精确匹配 ${records.filter(item=>item.result).length}/${records.length} 个已启用词库。`);
  } catch (error) {if (version===readingVersion) status(error.message,true);}
};
function controls(locked) {
  for (const button of taskButtons) button.disabled = locked;
  for (const control of form.elements) control.disabled = locked;
  $('dictBack').disabled=locked || position<=0;
  $('dictNext').disabled=locked || position>=trail.length-1;
  $('dictHistory').disabled=locked || !trail.length;
  $('compareDict').disabled=locked || !input.value.trim();
  $('open').disabled = locked;
  $('mode').disabled = locked;
  document.body.classList.toggle('busy',!!active);
  $('cancel').hidden = !active;
  form.querySelector('[type=submit]').hidden = !!active;
  $('copy').disabled = !last || locked;
  $('readSource').disabled = locked || !input.value.trim();
  $('readTarget').disabled = locked || !last;
  if (!locked) $('swap').disabled = !last && source.value === 'auto';
}
function render(record, auto = false) {
  readingVersion++;
  comparing=false;
  $('compareDict').textContent='对照';
  $('manualTranslate').hidden=true;
  dismissPrefixes();
  reader.stop();
  last = record;
  refreshFavorite();
  showSuggestions(record);
  $('journalNote').textContent = '';
  $('copy').querySelector('span').textContent = '复制';
  updateReader(auto);
  $('pair').textContent = last?.pair || (workMode === 'dictionary' ? '词典释义' : workMode === 'translate' ? '译文' : '建议');
  if (last && workMode==='dictionary') renderDefinition(output,last,chooseWord,readingTools);
  else output.textContent = last?.result || '';
  output.scrollTop=0;
  $('count').textContent = `${Array.from(input.value).length} 字`;
  controls(!!active);
}
function storageError() { status('无法保存设置或会话，请检查扩展存储空间。', true); }
function save() {
  if (!remember || workMode !== 'translate') return;
  session.set({ draft:{ text:input.value, source:source.value, target:target.value, engine, last } }).catch(storageError);
}
function changed() {
  bypassDictionary=false;
  render(null);
  if (workMode==='grammar') {
    $('pair').textContent='主谓宾 · 逐词分析';
    return status('仅支持完整英文句子，单词或短语请用「词典」。');
  }
  if (workMode==='dictionary') return status('仅查本地词库，未命中不会联网。');
  if (workMode !== 'translate') return status('仅在本机处理，不写入翻译记录。');
  $('submitLabel').textContent=preferDictionary()?'离线查词':'翻译';
  if (preferDictionary()) return status('短词优先查本地词库，未命中不会联网。');
  status(engine === 'web' ? '提交时将发送原文至 Google。' : '本机离线量化中英 · CTranslate2 INT8（免下载）');
  save();
}
function preferences() {
  chrome.storage.local.set({ source:source.value, target:target.value }).catch(storageError);
  changed();
}
source.onchange = target.onchange = preferences;
const prefixes=$('prefixList');
let prefixTimer, prefixVersion=0, highlight=-1;
function dismissPrefixes() {
  clearTimeout(prefixTimer);
  prefixVersion++;
  highlight=-1;
  prefixes.hidden=true;
  prefixes.replaceChildren();
  input.removeAttribute('aria-activedescendant');
}
function chooseWord(word) {
  if (active || workMode!=='dictionary') return;
  input.value=word;
  input.focus();
  form.requestSubmit();
}
let grammarTimer;
input.oninput=event=>{
  clearTimeout(grammarTimer);
  changed();
  if (workMode==='grammar' && !event.isComposing && input.value.trim()) {
    const version=readingVersion;
    grammarTimer=setTimeout(()=>{
      if (!active && version===readingVersion && workMode==='grammar') form.requestSubmit();
    },600);
  }
  if (workMode!=='dictionary' || event.isComposing || !input.value.trim()) return;
  const version=prefixVersion;
  prefixTimer=setTimeout(async()=>{
    const words=await prefixWords(input.value).catch(()=>[]);
    if (version!==prefixVersion || !words.length || document.activeElement!==input) return;
    words.forEach((word,i)=>{
      const button=document.createElement('button');
      button.type='button'; button.id=`prefix-${i}`;
      button.setAttribute('role','option');
      button.textContent=word;
      button.onmousedown=e=>e.preventDefault();
      button.onclick=()=>chooseWord(word);
      prefixes.append(button);
    });
    prefixes.hidden=false;
  },120);
};
document.addEventListener('pointerdown',e=>{ if(e.target!==input && !prefixes.contains(e.target)) dismissPrefixes(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.keys(speechDefaults).some(key => changes[key])) {
    for (const key of Object.keys(speechDefaults)) if (changes[key]) voicePrefs[key] = changes[key].newValue ?? speechDefaults[key];
    updateReader();
  }
  if (area === 'session' && changes.remember) remember = !!changes.remember.newValue;
  if (area !== 'local') return;
  if (changes.theme) applyTheme(changes.theme.newValue);
  if (changes.engine || (changes.source && source.value !== changes.source.newValue) || (changes.target && target.value !== changes.target.newValue)) {
    active?.abort();
    if (changes.engine) setEngine(changes.engine.newValue);
    if (changes.source) source.value = changes.source.newValue || 'auto';
    if (changes.target) target.value = changes.target.newValue || 'auto';
    changed();
  }
});
form.onreset = event => {
  event.preventDefault();
  input.value = '';
  changed();
  input.focus();
};
$('swap').onclick = () => {
  const from = last?.from || source.value;
  const to = last?.to || targetFor(from, target.value);
  if (!languages[from]) return status('识别到的语言不在手动选择列表中。', true);
  if (last) input.value = last.result;
  source.value = to;
  target.value = from;
  preferences();
};
input.onkeydown = event => {
  if (!event.isComposing && !prefixes.hidden) {
    if(event.key==='Escape') { event.preventDefault(); dismissPrefixes(); return; }
    if(event.key==='ArrowDown' || event.key==='ArrowUp') {
      event.preventDefault();
      const n=prefixes.children.length;
      highlight=event.key==='ArrowDown'?(highlight+1)%n:highlight<1?n-1:highlight-1;
      Array.from(prefixes.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===highlight)));
      const selected=prefixes.children[highlight];
      input.setAttribute('aria-activedescendant',selected.id);
      selected.scrollIntoView({block:'nearest'});
      return;
    }
    if(event.key==='Enter' && highlight>=0) {event.preventDefault();chooseWord(prefixes.children[highlight].textContent);return;}
  }
  if (!event.isComposing && event.key === 'Enter' && (event.ctrlKey || event.metaKey || workMode==='dictionary')) {
    event.preventDefault();
    form.requestSubmit();
  }
};

function confirmDownload(label, create) {
  const { signal } = active;
  status(`${label}需要联网下载模型。翻译在本机进行。`);
  confirmButton.hidden = false;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once:true });
    confirmButton.onclick = () => {
      signal.removeEventListener('abort', abort);
      confirmButton.hidden = true;
      try { resolve(create()); } catch (error) { reject(error); }
    };
  });
}
const errors = {
  NotAllowedError:'请再次点击翻译以授权下载，或检查浏览器策略。',
  NotSupportedError:'当前语言组合不可用，请切换语言或检查浏览器策略。',
  NetworkError:'模型下载失败，请检查网络后重试。',
  QuotaExceededError:'超过模型配额，请缩短原文或检查可用空间。',
  InvalidStateError:'模型会话不可用，请重试。',
  NotReadableError:'模型加载失败，请检查可用空间后重试。'
};
async function readGrammar(text,signal) {
  const sentences=readingSentences(text);
  const keys=[...new Set(text.toLowerCase().match(/[a-z]+(?:[-’'][a-z]+)*/g)||[])];
  const [index,{keepContext},onnxList]=await Promise.all([
    grammarIndex(keys).catch(()=>new Map()),
    chrome.storage.local.get({keepContext:false}),
    typeof analyzeSyntaxLocal==='function'
      ? Promise.all(sentences.map(s=>analyzeSyntaxLocal(s,signal).catch(()=>null)))
      : Promise.resolve(sentences.map(()=>null)),
  ]);
  signal.throwIfAborted();
  checkReadingSentences(sentences,index);
  const version=readingVersion;
  const usedOnnx=onnxList.some(Boolean);
  const colors={主语:'#3b82f6',谓语:'#ef4444',宾语:'#16a34a',间接宾语:'#059669',状语:'#a855f7',表语:'#f59e0b',宾补:'#d97706',介词短语:'#0d9488',独立语:'#64748b'};
  const info=document.createElement('div');
  info.className='wordInfo';info.textContent='点击单词查看原形、释义与收藏。';
  output.replaceChildren(info);
  const canTranslate=typeof translateCT2==='function' && typeof globalThis.chrome?.runtime?.connectNative==='function';
  const transTasks=[];
  let selected;
  for (const [sentIdx,sentence] of sentences.entries()) {
    const analysis=analyzeEnglish(sentence,index,onnxList[sentIdx]);
    const {tokens,pattern,clause}=analysis;
    const heading=document.createElement('b');heading.textContent=(clause?'主句 · ':'')+pattern;output.append(heading);
    if (canTranslate) {
      const transEl=document.createElement('div');
      transEl.className='grammarTrans';
      transEl.textContent='离线译文生成中…';
      output.append(transEl);
      const chunks=typeof grammarChunks==='function'?grammarChunks(analysis):[];
      let chunkBox=null;
      if (chunks.length>=2) {
        chunkBox=document.createElement('div');
        chunkBox.className='grammarChunks';
        output.append(chunkBox);
      }
      transTasks.push({sentence,transEl,chunks,chunkBox});
    }
    function explain(part,title) {
      const details=document.createElement('details');
      details.className='grammarNote';
      const summary=document.createElement('summary');
      summary.textContent=`${title}${part.tense} · ${part.voice}`;
      const reason=document.createElement('p');
      reason.textContent=(part.note||'')+part.explanation;
      details.append(summary,reason);output.append(details);
    }
    if (analysis.tense) explain(analysis,'');
    if (clause) explain(clause,`${clause.type} · ${clause.pattern} · `);
    if (analysis.core && (clause || tokens.length>=6)) {
      const coreEl=document.createElement('div');
      coreEl.className='grammarCore';
      coreEl.textContent=`主干：${analysis.core.subject} / ${analysis.core.predicate}${analysis.core.complement?' / '+analysis.core.complement:''}`;
      output.append(coreEl);
    }
    if (analysis.phrases?.length) {
      const phraseEl=document.createElement('div');
      phraseEl.className='grammarPhrases';
      phraseEl.textContent=`搭配：${analysis.phrases.map(p=>`${p.phrase}（${p.meaning}）`).join(' · ')}`;
      output.append(phraseEl);
    }
    const line=document.createElement('div');output.append(line);
    let group;
    const offsets=Array.from(sentence.matchAll(/[a-z]+(?:[-’'][a-z]+)*|\d+/gi),m=>m.index);
    for (const [i,token] of tokens.entries()) {
      const button=document.createElement('button');button.type='button';button.className='wordChip';
      button.style.setProperty('--tone',colors[token.role]||'#94a3b8');
      const label=document.createElement('small');label.textContent=`${token.pos} · ${token.role}`;
      button.append(token.text,label);
      if (token.clause && !group) {
        group=document.createElement('div');group.className='grammarClause';
        const name=document.createElement('small');name.textContent=token.clause;
        group.append(name);line.append(group);
      }
      (token.clause?group:line).append(button);
      button.onclick=async()=>{
        selected?.setAttribute('aria-pressed','false');
        selected=button;button.setAttribute('aria-pressed','true');
        const word=token.lemma;
        const detail=document.createElement('small');detail.textContent='正在离线查词…';
        const star=document.createElement('button');star.hidden=true;
        info.replaceChildren(`${token.text} → ${word} · ${token.pos} · ${token.role}`,star,detail);
        let entry;
        try {entry=await exactDictionary(word);}
        catch { /* A grammar card can still be saved without a dictionary. */ }
        if (version!==readingVersion || button!==selected) return;
        detail.textContent=entry?.brief || '暂无本地释义，可先收藏词性。';
        const result=entry?.brief || `${token.pos}（暂无释义）`;
        const contextPOS=token.role==='待确认'?'':token.pos;
        const context=keepContext && tokens.length>1 && sentence.length<=500 && /^[a-z]+(?:[-’'][a-z]+)*$/i.test(token.text) && token.text.length<=100
          ? {sentence,word:token.text,offset:offsets[i],pos:contextPOS,role:token.role,meaning:entry?.brief||''}:null;
        if (context) {
          const meaning=document.createElement('input');
          meaning.type='text';meaning.maxLength=240;meaning.value=context.meaning;
          meaning.placeholder='补充句中词义（可选）';meaning.setAttribute('aria-label','本次收藏的句中词义');
          meaning.oninput=()=>{context.meaning=meaning.value.trim();};
          info.append(meaning);
        }
        bindFavorite(star,word,{from:'en',to:'zh',result,contextPOS,context},status);
      };
    }
  }
  $('pair').textContent=`精读 · ${sentences.length} 句 · ${usedOnnx?'ONNX INT8 + 规则':'本地规则'}`;
  status('点击单词查释义与收藏；点击时态看中文解释。');
  if (transTasks.length) {
    const silentUI={signal,status(){},render(){},append(){}};
    (async()=>{
      for (const task of transTasks) {
        if (version!==readingVersion || signal.aborted) return;
        try {
          const full=await translateCT2(task.sentence,'en','zh',silentUI);
          if (version!==readingVersion || signal.aborted) return;
          task.transEl.textContent=`译文：${full.result}`;
        } catch {
          if (version===readingVersion) task.transEl.remove();
          continue;
        }
        if (task.chunkBox) {
          for (const chunk of task.chunks) {
            if (version!==readingVersion || signal.aborted) return;
            try {
              const part=await translateCT2(chunk.text,'en','zh',silentUI);
              if (version!==readingVersion || signal.aborted) return;
              const row=document.createElement('div');
              row.className='grammarChunk';
              const tag=document.createElement('b');tag.textContent=`[${chunk.label}]`;
              row.append(tag,`${chunk.text} → ${part.result}`);
              task.chunkBox.append(row);
            } catch { /* Skip chunk translation failure cleanly. */ }
          }
        }
      }
    })();
  }
}
$('cancel').onclick = () => active?.abort();
form.onsubmit = async event => {
  event.preventDefault();
  if (active) return;
  if (!input.value.trim()) return status('请输入文字。', true);
  if (workMode==='translate' && preferDictionary()) switchTask('dictionary');
  active = new AbortController();
  const { signal } = active;
  render(null);
  save();
  try {
    if (workMode==='grammar') {
      await readGrammar(input.value,signal);
      return;
    }
    if (workMode==='dictionary') {
      status('正在本地查询…');
      const record=await queryDictionary(input.value,signal);
      signal.throwIfAborted();
      rememberLookup(input.value.trim());
      if(record?.choices) {
        $('manualTranslate').hidden=false;
        $('pair').textContent=record.pair;
        renderDefinition(output,record,chooseWord);
        status('点击候选词查看完整释义。');
        return;
      }
      render(record);
      $('manualTranslate').hidden=!!record;
      status(record ? '收藏时仅保存首条释义的首行（最多 240 字符）。' : '未命中。可点击「带入翻译」后手动提交。');
      return;
    }
    if (workMode === 'writing') {
      const record = await writeEnglish(input.value,writingAction(),$('style').value,{signal,status,confirm:confirmDownload});
      signal.throwIfAborted();
      render(record);
      status(record.localModel
        ? (record.result === input.value ? '本机 Q4 模型检查未发现需要修改的内容。' : '本机 Q4 量化模型生成完成，请核对原意。')
        : record.offline
          ? (record.changes.length ? '本机离线检查完成（规则 + 拼写），可逐条采纳。' : '本机离线检查未发现明显拼写或基础语法问题。')
          : (record.result === input.value ? '未发现需要修改的内容。' : '建议仅供参考，请确认原意。'));
      return;
    }
    const record = await translateText(input.value, source.value, target.value, {
      signal, status, confirm:confirmDownload,
      append(chunk) { output.append(chunk); },
      render(text) { output.textContent = text; }
    }, engine);
    signal.throwIfAborted();
    const usedEngine = record.usedEngine || engine;
    const entry = { ...record, text:input.value, engine:usedEngine, at:Date.now() };
    const delivery = record.from !== record.to && record.result.trim()
      ? chrome.runtime.sendMessage({ type:'journal', entry }).catch(() => null) : undefined;
    render(record,true);
    status(record.from === record.to ? '原文与目标语言相同，已保留原文。' : usedEngine !== engine
      ? `翻译完成 · 已自动切换 ${fallbackEngineLabels[usedEngine] || usedEngine} 本地引擎` : '翻译完成');
    save();
    if (delivery) {
      delivery.then(reply => {
        if (last !== record) return;
        $('journalNote').textContent = reply ? (reply.message || '') : '无法确认记录状态';
        $('journalNote').classList.toggle('error',!reply || !!reply.warning);
      });
    }
  } catch (error) {
    render(null);
    if (!signal.aborted && workMode==='dictionary') $('manualTranslate').hidden=false;
    status(signal.aborted ? '已取消' : ['dictionary','grammar'].includes(workMode) ? error.message : workMode !== 'translate' ? `写作助手：${error.message}` : errors[error.name] || error.message, !signal.aborted);
  } finally {
    active = null;
    confirmButton.hidden = true;
    confirmButton.onclick = null;
    controls(false);
  }
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(workMode==='dictionary'?last.result:output.textContent);
    const label = $('copy').querySelector('span');
    label.textContent = '已复制';
    setTimeout(() => label.textContent = '复制',1600);
  } catch { status('请选中译文手动复制。', true); }
};
const isSidePanel = location.search === '?sidepanel';
const isWindow = location.search === '?window';
if (isWindow) {
  document.body.classList.add('window');
  $('open').hidden = true;
}
if (isSidePanel) {
  document.body.classList.add('sidepanel');
  $('sidePanel').hidden = true;
}
if (!globalThis.chrome?.sidePanel?.open) $('sidePanel').hidden = true;
$('sidePanel').onclick = async () => {
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    if (!isWindow && !isSidePanel) window.close();
  } catch { status('无法打开侧边栏，请检查 Chrome 版本。', true); }
};
$('open').onclick = async () => {
  if (input.value && !remember && !window.confirm('未开启会话保留，独立窗口将以空白原文打开。继续吗？')) return;
  try {
    await chrome.windows.create({ url:chrome.runtime.getURL('pages/popup.html?window'), type:'popup', width:940, height:640 });
  } catch { status('无法打开独立窗口。', true); }
};

async function init() {
  controls(true);
  try {
    const [prefs, { draft, remember:keep }] = await Promise.all([chrome.storage.local.get(['source','target','engine','theme','dictionaryFirst']), session.get(['draft','remember'])]);
    $('smart').checked=prefs.dictionaryFirst ?? !!(await dictionaryInfo().catch(()=>null))?.enabled;
    voicePrefs = await chrome.storage.local.get(speechDefaults);
    applyTheme(prefs.theme);
    setEngine(prefs.engine);
    source.value = prefs.source || 'auto';
    target.value = prefs.target || 'auto';
    remember = keep ?? !!draft;
    input.value = draft?.text || '';
    render(draft?.source === source.value && draft?.target === target.value && selectedEngine(draft?.engine) === engine ? draft.last : null);
    if (preferDictionary()) { $('submitLabel').textContent='离线查词'; status('短词优先查本地词库，未命中不会联网。'); }
    else if (engine === 'web') status('网页翻译：提交时将发送原文至 Google。');
    else status('本机离线量化中英 · CTranslate2 INT8（免下载）');
  } catch {
    setEngine('ct2');
    status('无法读取设置，已临时使用本机离线量化翻译。', true);
  }
  finally { controls(false); input.focus(); }
}
init();

$('googleAccess').onclick = async () => {
  try {
    if (!await chrome.permissions.request(webOrigin)) return status('未获得 Google 翻译授权。',true);
    googleGranted = true;
    $('googleAccess').hidden = true;
    status('已授权 Google 翻译。');
  } catch { status('无法授权，请重试。',true); }
};
async function prepareSite() {
  googleGranted = await chrome.permissions.contains(webOrigin);
  $('googleAccess').hidden = googleGranted || engine !== 'web';
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.url || !/^https?:\/\//.test(tab.url)) return;
  const url = new URL(tab.url);
  if (['chromewebstore.google.com','translate.googleapis.com'].includes(url.hostname)) return;
  const origin = `${url.protocol}//${url.hostname}/*`;
  const granted = (await chrome.permissions.getAll()).origins.includes(origin);
  const site = $('site');
  const enabled=(await chrome.storage.local.get({selection:true})).selection;
  site.hidden = granted || !enabled;
  $('pageReader').hidden=!granted || !enabled;
  $('pageReader').onclick=async()=>{
    try {
      const reply=await chrome.tabs.sendMessage(tab.id,{type:'page-reader',origin:url.origin},{frameId:0});
      if (!reply?.opened) return status('请检查本站授权、排除域名及划词设置。',true);
      if (!isSidePanel && !isWindow) window.close();
    } catch { status('请刷新网页后重试，并检查本站是否已排除。',true); }
  };
  site.title = url.hostname;
  site.textContent = granted ? '撤销本站划词授权' : '在本站启用划词';
  site.onclick = async () => {
    try {
      const changed = granted ? await chrome.permissions.remove({origins:[origin]}) : await chrome.permissions.request({origins:[origin]});
      if (!changed) return status('未更改本站授权。');
      status(granted ? '已撤销本站授权，请刷新网页。' : '已授权，请刷新网页后选中文字。');
      await prepareSite();
    } catch { status('此网页无法授权。',true); }
  };
}
prepareSite().catch(() => {});
