const $ = id => document.getElementById(id);
let items = [], shown = [], filter = '全部', limit = 40, editing, voicePrefs = speechDefaults;
function message(text,error=false) {
  $('status').textContent = text;
  $('status').classList.toggle('error',error);
}
const reader = createReader(message);
$('dismissDefinition').onclick=()=>$('definition').close();
let lookupTask;
$('definition').onclose=()=>lookupTask?.abort();
async function lookupBook(word) {
  lookupTask?.abort();
  lookupTask=new AbortController();
  const {signal}=lookupTask;
  $('headword').textContent=word;
  $('meaning').textContent='正在查询…';
  if (!$('definition').open) $('definition').showModal();
  try {
    const result=await queryDictionary(word,signal);
    if(signal.aborted) return;
    if(!result) { $('meaning').textContent='词库未命中。'; return; }
    $('headword').textContent=`${word} · ${result.pair}`;
    renderDefinition($('meaning'),result,lookupBook);
  } catch(error){ if(!signal.aborted) $('meaning').textContent=error.message; }
}
window.addEventListener('pagehide',reader.stop);
function node(parent,tag,text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function action(parent,label,fn) {
  const button = node(parent,'button',label);
  button.onclick = async () => {
    button.disabled = true;
    try { await fn(button); } catch (error) { message(error.message,true); }
    finally { button.disabled = false; }
  };
}
let plan;
let statsSpan=7;
function renderStats() {
  const stats=studyStats(items,statsSpan);
  $('streak').textContent=`${stats.streak} 天`;
  $('mastery').textContent=stats.mastery===null?'—':`${stats.mastery}%`;
  $('activeDays').textContent=`${stats.active} / ${statsSpan} 天`;
  $('volume').textContent=`${stats.total} 条次`;
  const heat=studyStats(items,84).series;
  const max=Math.max(1,...heat.map(x=>x.count));
  $('heatmap').replaceChildren();
  for (const {day,count} of heat) {
    const cell=node($('heatmap'),'button','');
    cell.title=`${day} · ${count} 条`;
    cell.setAttribute('aria-label',cell.title);
    cell.style.setProperty('--intensity',`${count?25+75*count/max:0}%`);
    cell.onfocus=cell.onmouseenter=cell.onclick=()=>{ $('heatDetail').textContent=cell.title; };
  }
  const peak=Math.max(1,...stats.series.map(x=>x.count));
  $('trend').replaceChildren();
  $('firstDay').textContent=stats.series[0].day.slice(5);
  for (const {day,count} of stats.series) {
    const button=node($('trend'),'button','');
    const description=`${day} · ${count} 条`;
    button.title=description;
    button.setAttribute('aria-label',description);
    button.classList.toggle('empty',count===0);
    const bar=node(button,'span','');
    bar.style.height=count ? `${Math.max(4,100*count/peak)}%` : '2px';
    button.onfocus=button.onmouseenter=button.onclick=()=>{ $('dayDetail').textContent=description; };
  }
  $('dayDetail').textContent=stats.total ? `今日 ${stats.series.at(-1).count} 条` : '这段时间暂无复习记录';
  $('distribution').replaceChildren();
  $('legend').replaceChildren();
  stats.levels.forEach((count,index)=>{
    const tone=['#94a3b8','#e9a23b','#16a37a'][index];
    const block=node($('distribution'),'span','');
    block.style.flex=String(count);
    const label=node($('legend'),'small',`${bookLevels[index]} ${count} 条`);
    for (const el of [block,label]) el.style.setProperty('--tone',tone);
  });
}
for (const button of $('period').children) button.onclick=()=>{
  statsSpan=Number(button.dataset.days);
  for (const option of $('period').children) option.setAttribute('aria-pressed',String(option===button));
  renderStats();
};
function renderPlan() {
  if (!plan || plan.today!==reviewDay()) renderStats();
  plan=dailyPlan(items,voicePrefs.dailyGoal);
  const {target,completed,due,queue}=plan;
  $('dailyCount').textContent=`已复习 ${completed} / 目标 ${target} 条`;
  $('dailyProgress').max=target;
  $('dailyProgress').value=Math.min(completed,target);
  const fresh=queue.filter(item=>!item.reviewed).length;
  $('dailyHint').textContent=queue.length ? `全部收藏中安排 ${queue.length-fresh} 条到期词、${fresh} 条新词` :
    completed>=target ? `目标已完成 · 另有 ${due.length} 条待复习` : items.length?'今天没有待复习的词了。':'收藏后即可开始复习。';
  $('dailyStart').disabled=!queue.length;
  $('dailyStart').textContent=queue.length?`开始今日计划 · ${queue.length}`:'今日暂无任务';
  window.dispatchEvent(new Event('study-plan-changed'));
}
for (const value of ['全部','待复习',...bookLevels,'今日新增']) {
  action($('filters'),value,()=>{ filter=value; limit=40; render(); });
}
const posInputs=bookPOS.map(pos=>{
  $('posFilter').add(new Option(pos,pos));
  const label=node($('posEdit'),'label',pos);
  const checkbox=document.createElement('input');
  checkbox.type='checkbox';checkbox.value=pos;label.prepend(checkbox);
  return checkbox;
});
$('posFilter').onchange=$('kind').onchange=()=>{limit=40;render();};
function classificationLabel(item) {
  return [item.wordType||'未分类',item.lemma && item.lemma!==item.text.toLowerCase()?'原形 '+item.lemma:'',
    item.partsOfSpeech?.join(' / ') || (item.wordType==='单词'?'词性待确认':''),item.manualPOS?'手动':''].filter(Boolean).join(' · ');
}
let changes=[],topicFilter='',savedRules='',previewRules=null;
function renderTopics() {
  const counts=new Map([...topicRules(savedRules).keys()].map(name=>[name,0]));
  let empty=0;
  for (const row of items) {
    if (!row.topics?.length) empty++;
    for (const name of row.topics||[]) counts.set(name,(counts.get(name)||0)+1);
  }
  if (topicFilter && topicFilter!=='未归类' && !counts.has(topicFilter)) topicFilter='';
  $('topicList').replaceChildren();
  for (const [name,count] of [['',items.length],...counts,['未归类',empty]]) {
    const button=node($('topicList'),'button',name||'全部主题');
    node(button,'small',String(count));
    button.setAttribute('aria-pressed',String(name===topicFilter));
    button.onclick=()=>{
      topicFilter=name;limit=40;
      for (const other of $('topicList').children) other.setAttribute('aria-pressed',String(other===button));
      render();
    };
  }
}
for (const [name,keywords] of Object.entries(topicDefaults)) node($('builtinRules'),'p',`${name}：${keywords}`);
$('rulesOpen').onclick=()=>{
  $('topicRulesText').value=savedRules;
  $('ruleNotice').textContent='规则仅保存在本机。保存后，已有收藏需批量归类预览并确认。';
  $('rulesDialog').showModal();
};
$('rulesCancel').onclick=()=>$('rulesDialog').close();
$('rulesSave').onclick=async()=>{
  $('rulesSave').disabled=true;
  try {
    const rules=$('topicRulesText').value.trim();
    topicRules(rules);
    await bookRequest('topicRules',{rules,previous:savedRules});
    savedRules=rules;renderTopics();render();
    $('rulesDialog').close();message('规则已保存。点击「批量归类预览」更新已有收藏。');
  } catch (error) {$('ruleNotice').textContent=error.message;}
  finally {$('rulesSave').disabled=false;}
};
$('topicPreview').onclick=()=>{
  if ($('classify').disabled) return message('请等待词性预览完成。');
  previewRules=savedRules;
  const rules=topicRules(savedRules);
  changes=[];
  $('classList').replaceChildren();
  for (const row of items) {
    if (row.manualTopics) continue;
    const topics=inferTopics(row,rules);
    if (JSON.stringify(topics)===JSON.stringify(row.topics||[])) continue;
    changes.push({id:row.id,topics});
    node($('classList'),'p',`${row.text.slice(0,80)}：${row.topics?.join('、')||'未归类'} → ${topics.join('、')||'未归类'}`);
  }
  if (!changes.length) return message('没有需更新的主题，手动主题已跳过。');
  $('classCount').textContent=`全部收藏中 ${changes.length} 条主题将更新，跳过手动主题。标签、备注和学习进度不变。`;
  $('previewClass').showModal();
};
$('classify').onclick=async()=>{
  previewRules=null;
  const pending=items.filter(item=>!item.wordType && !item.manualPOS);
  if (!pending.length) return message('没有待分类的历史收藏。');
  $('classify').disabled=true;
  changes=[];
  $('classList').replaceChildren();
  try {
    for (let i=0;i<pending.length;i+=80) {
      const batch=pending.slice(i,i+80);
      const keys=batch.map(x=>dictionaryKey(x.text)).filter(k=>/^[a-z'-]{1,100}$/.test(k));
      const index=await grammarIndex(keys);
      for (const item of batch) {
        const change={id:item.id,...classifyEntry(item,index)};
        changes.push(change);
        node($('classList'),'p',`${item.text.slice(0,80)} → ${classificationLabel({...change,text:item.text})}`);
      }
      message(`正在预览 ${changes.length}/${pending.length}`);
    }
    $('classCount').textContent=`仅更新 ${changes.length} 条未分类收藏，不更改标签、备注和复习进度。`;
    $('previewClass').showModal();
  } catch (error) {message(error.message,true);}
  finally {$('classify').disabled=false;}
};
$('skipClass').onclick=()=>{$('previewClass').close();message('已取消，未修改收藏。');};
$('applyClass').onclick=async()=>{
  $('applyClass').disabled=true;
  try {await update(previewRules===null?'classify':'applyTopics',{changes,rules:previewRules});$('previewClass').close();}
  catch(error){$('classCount').textContent=error.message;}
  finally {$('applyClass').disabled=false;}
};
function render() {
  reader.stop();
  renderPlan();
  for (const button of $('filters').children) button.setAttribute('aria-pressed',String(button.textContent===filter));
  const query = $('search').value.trim().toLowerCase();
  const today = new Date().toDateString();
  shown = (filter==='待复习'?plan.due:items).filter(item=>(filter==='全部' || filter==='待复习' || item.level===filter ||
    (filter==='今日新增' && new Date(item.created).toDateString()===today)) &&
    (!$('kind').value || item.wordType===$('kind').value) &&
    (!topicFilter || (topicFilter==='未归类'?!item.topics?.length:item.topics?.includes(topicFilter))) &&
    (!$('posFilter').value || ($('posFilter').value==='待确认'?!item.partsOfSpeech?.length && (!item.wordType || item.wordType==='单词'):item.partsOfSpeech?.includes($('posFilter').value))) &&
    [item.text,item.result,item.tags,item.note,classificationLabel(item),...(item.topics||[]),...(item.contexts||[]).flatMap(c=>[c.sentence,c.meaning])].some(v=>v.toLowerCase().includes(query)));
  $('total').textContent = `${shown.length} / ${items.length} 条`;
  $('start').disabled = !shown.length;
  for (const [mode,name] of Object.entries({dictation:'英文听写',cloze:'例句填空',contextListen:'原句听写',contextBlank:'原句填空'})) {
    const count=shown.filter(item=>drillCard(item,mode)).length;
    $(mode).disabled=!count || (['dictation','contextListen'].includes(mode) && !voicePrefs.speechEnabled);
    $(mode).textContent=`${name} · ${count}`;
  }
  $('start').textContent = `${topicFilter?'主题复习':'随机复习'} · ${shown.length} 条`;
  $('list').replaceChildren();
  $('more').hidden = shown.length<=limit;
  if (!shown.length) node($('list'),'p',items.length?'没有匹配的收藏。':'还没有收藏。翻译后点击「☆ 收藏」即可加入。');
  for (const item of shown.slice(0,limit)) {
    const card = node($('list'),'section','');
    node(card,'small',`${item.level} · ${item.from} → ${item.to} · ${new Date(item.created).toLocaleDateString()} · 收藏 ${item.count} 次`).className='level';
    node(card,'strong',item.text).dir='auto';
    node(card,'small',classificationLabel(item)).className='classification';
    for (const topic of item.topics||[]) node(card,'span',topic).className='topicBadge';
    const answer = node(card,'p',item.result);
    answer.dir='auto';
    answer.hidden=$('conceal').checked;
    if (answer.hidden) action(card,'显示释义',button=>{
      answer.hidden=!answer.hidden;
      button.textContent=answer.hidden?'显示释义':'隐藏释义';
    });
    if (item.tags) node(card,'small','标签：'+item.tags);
    if (item.dictionaryPOS?.length) node(card,'small','候选词性：'+item.dictionaryPOS.join(' / '));
    if (item.contexts?.length) {
      const group=node(card,'details','');
      node(group,'summary',`收藏语境 · ${item.contexts.length}`);
      for (const context of item.contexts) {
        const {sentence,word,offset,meaning,pos,role}=context;
        const line=node(group,'p',sentence.slice(0,offset));
        node(line,'mark',word);line.append(sentence.slice(offset+word.length));
        node(group,'small',`${pos} · ${role} · ${meaning||'释义待补充'}`);
        const actions=node(group,'div','');actions.className='actions';
        if (voicePrefs.speechEnabled) action(actions,'朗读原句',button=>reader.play([{button,text:sentence,code:'en'}],voicePrefs));
        action(actions,'修改词义',()=>{
          const value=prompt('当前语境下的词义（最多 240 字符）',meaning);
          if (value!==null) return update('changeContext',{id:item.id,context,meaning:value});
        });
        action(actions,'移除原句',()=>{
          if (confirm('仅删除这条原句和对应词义？单词与复习进度将保留。')) return update('changeContext',{id:item.id,context,remove:true});
        });
      }
    }
    if (item.note) node(card,'small','备注：'+item.note);
    if (item.origin) node(card,'small','来源：'+item.origin);
    if (item.reviewed) node(card,'small','最近复习：'+new Date(item.reviewed).toLocaleString());
    const due=dueDate(item);
    const next = !item.reviewed ? '新词 · 待首次复习' : `${due<plan.today?'已逾期':due===plan.today?'今日到期':'下次复习'} · ${new Date(due).toLocaleDateString()}`;
    node(card,'small',next).classList.toggle('due',due<=plan.today);
    const actions = node(card,'div','');
    actions.className='actions';
    if (voicePrefs.speechEnabled) action(actions,'朗读',button=>reader.play([{text:item.text,code:item.from,button}],voicePrefs));
    action(actions,'编辑',()=>{
      editing=item.id;
      $('topicText').value=(item.topics||[]).join('、');
      $('autoTopics').checked=!item.manualTopics;
      for (const input of posInputs) input.checked=!!item.partsOfSpeech?.includes(input.value);
      $('word').textContent=item.text;
      for (const key of ['level','tags','note']) $(key).value=item[key];
      $('editor').showModal();
    });
    action(actions,'离线查词',()=>lookupBook(item.text));
    if (/^en(-|$)/i.test(item.from) && /^[a-z]+(?:-[a-z]+)*$/i.test(item.text.trim())) {
      action(actions,'发音拆解',()=>globalThis.inspectPronunciation?.(item.text,item.result));
    }
    action(actions,'标记复习',()=>update('review',{id:item.id}));
    action(actions,'再次收藏',()=>update('again',{id:item.id}));
    action(actions,'取消收藏',()=>{
      if (confirm('取消收藏并移除该条目及其备注？')) return update('delete',{id:item.id});
    });
  }
}
async function loadBook() {
  const data = await bookRequest('list');
  items = data.items.sort((a,b)=>b.created-a.created);
  savedRules=data.rules||'';
  renderTopics();
  plan=undefined;
  $('backup').textContent = data.sync ? '上次备份状态：'+data.sync : '收藏保存在当前浏览器。可在设置中授权本地备份目录。';
  render();
}
async function update(action,payload) {
  const reply = await bookRequest(action,payload);
  await loadBook();
  message(action==='import'?`已导入 ${reply.added} 条，重复项已跳过。`:reply.sync || '已更新');
}
$('cancel').onclick=()=>$('editor').close();
$('topicText').oninput=()=>{$('autoTopics').checked=false;};
$('edit').onsubmit=async event=>{
  event.preventDefault();
  const item={level:$('level').value,tags:$('tags').value,note:$('note').value};
  item.topicText=$('topicText').value;item.autoTopics=$('autoTopics').checked;
  item.partsOfSpeech=posInputs.filter(el=>el.checked).map(el=>el.value);
  try { await update('edit',{id:editing,item}); $('editor').close(); }
  catch (error) { alert(error.message); }
};
$('search').oninput=()=>{limit=40;render();};
$('more').onclick=()=>{limit+=40;render();};
$('settings').onclick=()=>chrome.runtime.openOptionsPage();
$('sync').onclick=()=>update('sync').catch(error=>message(error.message,true));
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const file = $('file').files[0];
  if (!file) return;
  try {
    if (file.size>20*1024*1024) throw new Error('请选择不超过 20 MB 的文件。');
    const data=JSON.parse(await file.text());
    if (data.format!==bookFormat || !Array.isArray(data.items)) throw new Error('请选择随手译导出的 JSON 单词本。');
    if (confirm(`合并 ${data.items.length} 条收藏？已有条目将保留，重复项跳过。`)) await update('import',{data});
  } catch (error) { message(error instanceof SyntaxError?'JSON 格式错误。':error.message,true); }
  finally { $('file').value=''; }
};
for (const ext of ['json','md']) $(ext).onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([bookSnapshot(items,ext)],{type:ext==='json'?'application/json':'text/markdown;charset=utf-8'}));
  link.download='vocabulary.'+ext;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
async function refresh() {
  if ($('editor').open || $('practice').open || $('previewClass').open || $('rulesDialog').open) return;
  try {
    voicePrefs=await chrome.storage.local.get({...speechDefaults,theme:'system',dailyGoal:bookDefaults.dailyGoal,quizGoal:bookDefaults.quizGoal});
    applyTheme(voicePrefs.theme);
    await loadBook();
  } catch (error) { message(error.message,true); }
}
window.addEventListener('focus',refresh);
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area!=='local' || (!changes.dailyGoal && !changes.quizGoal)) return;
  for (const key of ['dailyGoal','quizGoal']) if (changes[key]) voicePrefs[key]=changes[key].newValue??bookDefaults[key];
  renderPlan();
});
refresh();
$('conceal').onchange=render;
const practice=$('practice');
const narrator=createReader(text=>$('practiceStatus').textContent=text);
let deck=[], position=0, saving=false, planned=false;
let drill='', challenge;
function begin(entries,daily=false,mode='') {
  if (!entries.length || saving) return;
  reader.stop();
  planned=daily;
  drill=mode;
  deck=daily?entries.slice():shuffleCards(entries);
  position=0;
  if (!practice.open) practice.showModal();
  showCard();
}
function showCard() {
  narrator.stop();
  const item=deck[position];
  challenge=item && drill?drillCard(item,drill):null;
  $('attempt').hidden=!challenge;
  $('attempt').value='';
  $('attempt').readOnly=false;
  $('flip').textContent=challenge?'核对答案':'显示释义';
  $('progress').max=deck.length;
  $('progress').value=position;
  $('answer').hidden=true;
  $('answer').textContent='';
  $('grade').hidden=true;
  $('repeat').hidden=!!item;
  $('flip').hidden=!item;
  $('speak').hidden=!item || !voicePrefs.speechEnabled;
  $('face').scrollTop=0;
  if (!item) {
    $('progressLabel').textContent='本轮完成';
    $('direction').textContent=`已复习 ${deck.length} 条`;
    $('prompt').textContent=bookLevels.map(level=>`${level} ${deck.filter(x=>x.level===level).length}`).join(' · ');
    $('retry').disabled=deck.every(x=>x.level==='已掌握');
    $('practiceStatus').textContent='本轮评级已保存。';
    $('again').focus();
    return;
  }
  const title=({dictation:'英文听写',cloze:'例句填空',contextListen:'原句听写',contextBlank:'原句填空'})[drill] || (planned?'今日计划':topicFilter?`主题复习 · ${topicFilter}`:'随机复习');
  $('progressLabel').textContent=`${title} · ${position+1} / ${deck.length}`;
  $('direction').textContent=`${item.from} → ${item.to}`;
  if (challenge) {
    $('prompt').textContent=challenge.prompt;
    $('practiceStatus').textContent=['dictation','contextListen'].includes(drill)?'点击朗读原文后输入听到的英文。':'填写空缺单词，可朗读原文获取提示。';
    $('attempt').focus();
    return;
  }
  $('prompt').textContent=item.text;
  $('practiceStatus').textContent='先回想含义，再显示释义。';
  $('flip').focus();
}
$('start').onclick=()=>begin(shown);
for (const mode of ['dictation','cloze','contextListen','contextBlank']) $(mode).onclick=()=>begin(shown.filter(item=>drillCard(item,mode)),false,mode);
$('attempt').onkeydown=event=>{
  if (event.key==='Enter' && !event.isComposing && !$('flip').hidden) $('flip').click();
};
$('dailyStart').onclick=()=>{ renderPlan(); begin(plan.queue,true); };
setInterval(()=>{
  if (plan && plan.today!==reviewDay() && !document.hidden && !practice.open && !$('editor').open) render();
},30000);
$('again').onclick=()=>begin(deck,false,drill);
$('retry').onclick=()=>begin(deck.filter(item=>item.level!=='已掌握'),false,drill);
$('leave').onclick=()=>practice.close();
practice.oncancel=event=>{ if (saving) event.preventDefault(); };
practice.onclose=()=>{ narrator.stop(); deck=[]; refresh(); };
window.addEventListener('pagehide',narrator.stop);
$('speak').onclick=()=>{
  const item=deck[position];
  narrator.play([{button:$('speak'),text:challenge?.sentence||item.text,code:item.from}],voicePrefs);
};
$('flip').onclick=()=>{
  $('answer').textContent=deck[position].result;
  $('answer').hidden=false;
  $('flip').hidden=true;
  $('grade').hidden=false;
  $('practiceStatus').textContent='选择掌握程度后自动保存并进入下一张。';
  if (challenge) {
    $('attempt').readOnly=true;
    const correct=drillMatches($('attempt').value,challenge.expected);
    $('answer').textContent=`${correct?'回答正确':'参考答案：'+challenge.expected}\n${challenge.sentence||deck[position].text}\n${challenge.meaning||deck[position].result}`;
  }
  $('answer').scrollIntoView({block:'nearest'});
  $('grade').firstElementChild.focus();
};
for (const level of bookLevels) {
  const button=node($('grade'),'button',level);
  button.onclick=async()=>{
    if (saving || $('grade').hidden) return;
    saving=true;
    narrator.stop();
    $('practiceStatus').textContent='正在保存…';
    const buttons=[$('leave'),$('speak'),...$('grade').children];
    for (const control of buttons) control.disabled=true;
    try {
      const item=deck[position];
      const reply=await bookRequest('review',{id:item.id,level});
      item.level=level;
      $('backup').textContent='上次备份状态：'+reply.sync;
      position++;
      showCard();
    } catch (error) { $('practiceStatus').textContent=error.message; }
    finally {
      saving=false;
      for (const control of buttons) control.disabled=false;
    }
  };
}