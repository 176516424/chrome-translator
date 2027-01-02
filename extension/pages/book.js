const $ = id => document.getElementById(id);
let items = [], shown = [], filter = '全部', limit = 40, editing, voicePrefs = speechDefaults;
let batchMode = false;
const selectedIds = new Set();

function message(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}
const reader = createReader(message);
$('dismissDefinition').onclick = () => $('definition').close();
let lookupTask;
$('definition').onclose = () => lookupTask?.abort();
async function lookupBook(word) {
  lookupTask?.abort();
  lookupTask = new AbortController();
  const { signal } = lookupTask;
  $('headword').textContent = word;
  $('meaning').textContent = '正在查询…';
  if (!$('definition').open) $('definition').showModal();
  try {
    const result = await queryDictionary(word, signal);
    if (signal.aborted) return;
    if (!result) { $('meaning').textContent = '词库未命中。'; return; }
    $('headword').textContent = `${word} · ${result.pair}`;
    renderDefinition($('meaning'), result, lookupBook);
  } catch (error) { if (!signal.aborted) $('meaning').textContent = error.message; }
}
window.addEventListener('pagehide', reader.stop);

function node(parent, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function action(parent, label, fn) {
  const button = node(parent, 'button', label);
  button.type = 'button';
  button.onclick = async () => {
    button.disabled = true;
    try { await fn(button); } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  };
  return button;
}

const tabPanels = {
  words: $('tab-words'),
  stats: $('tab-stats'),
  pronunciation: $('tab-pronunciation'),
  quiz: $('tab-quiz'),
};
function switchBookTab(name) {
  if (!Object.hasOwn(tabPanels, name)) name = 'words';
  reader.stop();
  for (const [key, panel] of Object.entries(tabPanels)) {
    panel.hidden = key !== name;
  }
  for (const btn of $('bookTabs').children) {
    btn.setAttribute('aria-pressed', String(btn.dataset.tab === name));
  }
}
globalThis.switchBookTab = switchBookTab;
for (const btn of $('bookTabs').children) {
  btn.onclick = () => switchBookTab(btn.dataset.tab);
}

let plan;
let statsSpan = 7;
function renderStats() {
  const stats = studyStats(items, statsSpan);
  $('streak').textContent = `${stats.streak} 天`;
  $('mastery').textContent = stats.mastery === null ? '—' : `${stats.mastery}%`;
  $('activeDays').textContent = `${stats.active} / ${statsSpan} 天`;
  $('volume').textContent = `${stats.total} 条次`;
  const heat = studyStats(items, 84).series;
  const max = Math.max(1, ...heat.map(x => x.count));
  $('heatmap').replaceChildren();
  for (const { day, count } of heat) {
    const cell = node($('heatmap'), 'button', '');
    cell.title = `${day} · ${count} 条`;
    cell.setAttribute('aria-label', cell.title);
    cell.style.setProperty('--intensity', `${count ? 25 + 75 * count / max : 0}%`);
    cell.onfocus = cell.onmouseenter = cell.onclick = () => { $('heatDetail').textContent = cell.title; };
  }
  const peak = Math.max(1, ...stats.series.map(x => x.count));
  $('trend').replaceChildren();
  $('firstDay').textContent = stats.series[0].day.slice(5);
  for (const { day, count } of stats.series) {
    const button = node($('trend'), 'button', '');
    const description = `${day} · ${count} 条`;
    button.title = description;
    button.setAttribute('aria-label', description);
    button.classList.toggle('empty', count === 0);
    const bar = node(button, 'span', '');
    bar.style.height = count ? `${Math.max(4, 100 * count / peak)}%` : '2px';
    button.onfocus = button.onmouseenter = button.onclick = () => { $('dayDetail').textContent = description; };
  }
  $('dayDetail').textContent = stats.total ? `今日 ${stats.series.at(-1).count} 条` : '这段时间暂无复习记录';
  $('distribution').replaceChildren();
  $('legend').replaceChildren();
  stats.levels.forEach((count, index) => {
    const tone = ['#94a3b8', '#e9a23b', '#16a37a'][index];
    const block = node($('distribution'), 'span', '');
    block.style.flex = String(count);
    const label = node($('legend'), 'small', `${bookLevels[index]} ${count} 条`);
    for (const el of [block, label]) el.style.setProperty('--tone', tone);
  });
}
for (const button of $('period').children) button.onclick = () => {
  statsSpan = Number(button.dataset.days);
  for (const option of $('period').children) option.setAttribute('aria-pressed', String(option === button));
  renderStats();
};
function renderPlan() {
  if (!plan || plan.today !== reviewDay()) renderStats();
  plan = dailyPlan(items, voicePrefs.dailyGoal);
  const { target, completed, due, queue } = plan;
  $('dailyCount').textContent = `${completed} / ${target} 条`;
  $('dailyProgress').max = target;
  $('dailyProgress').value = Math.min(completed, target);
  const fresh = queue.filter(item => !item.reviewed).length;
  $('dailyHint').textContent = queue.length
    ? `安排 ${queue.length - fresh} 条到期词、${fresh} 条新词`
    : completed >= target
      ? `今日目标已完成 · 另有 ${due.length} 条待复习`
      : items.length ? '今天没有待复习的词了' : '收藏后即可开始复习';
  $('dailyStart').disabled = !queue.length;
  $('dailyStart').textContent = queue.length ? `开始今日复习 · ${queue.length}` : '今日暂无任务';
  window.dispatchEvent(new Event('study-plan-changed'));
}

for (const value of ['全部', '待复习', ...bookLevels, '今日新增']) {
  action($('filters'), value, () => { filter = value; limit = 40; render(); });
}
const posInputs = bookPOS.map(pos => {
  $('posFilter').add(new Option(pos, pos));
  const label = node($('posEdit'), 'label', pos);
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox'; checkbox.value = pos; label.prepend(checkbox);
  return checkbox;
});
$('posFilter').onchange = $('kind').onchange = $('sortBy').onchange = () => { limit = 40; render(); };

function classificationLabel(item) {
  return [
    item.wordType || '',
    item.lemma && item.lemma !== item.text.toLowerCase() ? '原形 ' + item.lemma : '',
    item.partsOfSpeech?.join(' / ') || (item.wordType === '单词' ? '词性待确认' : ''),
    item.manualPOS ? '手动' : '',
  ].filter(Boolean).join(' · ');
}

let changes = [], topicFilter = '', savedRules = '', previewRules = null;
function renderTopics() {
  const counts = new Map([...topicRules(savedRules).keys()].map(name => [name, 0]));
  let empty = 0;
  for (const row of items) {
    if (!row.topics?.length) empty++;
    for (const name of row.topics || []) counts.set(name, (counts.get(name) || 0) + 1);
  }
  if (topicFilter && topicFilter !== '未归类' && !counts.has(topicFilter)) topicFilter = '';
  $('topicList').replaceChildren();
  for (const [name, count] of [['', items.length], ...counts, ['未归类', empty]]) {
    const button = node($('topicList'), 'button', name || '全部主题');
    button.type = 'button';
    node(button, 'small', String(count));
    button.setAttribute('aria-pressed', String(name === topicFilter));
    button.onclick = () => {
      topicFilter = name; limit = 40;
      for (const other of $('topicList').children) other.setAttribute('aria-pressed', String(other === button));
      render();
    };
  }
}
for (const [name, keywords] of Object.entries(topicDefaults)) node($('builtinRules'), 'p', `${name}：${keywords}`);
$('rulesOpen').onclick = () => {
  $('topicRulesText').value = savedRules;
  $('ruleNotice').textContent = '规则仅保存在本机。保存后，已有收藏需批量归类预览并确认。';
  $('rulesDialog').showModal();
};
$('rulesCancel').onclick = () => $('rulesDialog').close();
$('rulesSave').onclick = async () => {
  $('rulesSave').disabled = true;
  try {
    const rules = $('topicRulesText').value.trim();
    topicRules(rules);
    await bookRequest('topicRules', { rules, previous: savedRules });
    savedRules = rules; renderTopics(); render();
    $('rulesDialog').close(); message('规则已保存。点击「批量归类预览」更新已有收藏。');
  } catch (error) { $('ruleNotice').textContent = error.message; }
  finally { $('rulesSave').disabled = false; }
};
$('topicPreview').onclick = () => {
  if ($('classify').disabled) return message('请等待词性预览完成。');
  previewRules = savedRules;
  const rules = topicRules(savedRules);
  changes = [];
  $('classList').replaceChildren();
  for (const row of items) {
    if (row.manualTopics) continue;
    const topics = inferTopics(row, rules);
    if (JSON.stringify(topics) === JSON.stringify(row.topics || [])) continue;
    changes.push({ id: row.id, topics });
    node($('classList'), 'p', `${row.text.slice(0, 80)}：${row.topics?.join('、') || '未归类'} → ${topics.join('、') || '未归类'}`);
  }
  if (!changes.length) return message('没有需更新的主题，手动主题已跳过。');
  $('classCount').textContent = `全部收藏中 ${changes.length} 条主题将更新，跳过手动主题。标签、备注和学习进度不变。`;
  $('previewClass').showModal();
};
$('classify').onclick = async () => {
  previewRules = null;
  const pending = items.filter(item => !item.wordType && !item.manualPOS);
  if (!pending.length) return message('没有待分类的历史收藏。');
  $('classify').disabled = true;
  changes = [];
  $('classList').replaceChildren();
  try {
    for (let i = 0; i < pending.length; i += 80) {
      const batch = pending.slice(i, i + 80);
      const keys = batch.map(x => dictionaryKey(x.text)).filter(k => /^[a-z'-]{1,100}$/.test(k));
      const index = await grammarIndex(keys);
      for (const item of batch) {
        const change = { id: item.id, ...classifyEntry(item, index) };
        changes.push(change);
        node($('classList'), 'p', `${item.text.slice(0, 80)} → ${classificationLabel({ ...change, text: item.text })}`);
      }
      message(`正在预览 ${changes.length}/${pending.length}`);
    }
    $('classCount').textContent = `仅更新 ${changes.length} 条未分类收藏，不更改标签、备注和复习进度。`;
    if ($('ioDialog').open) $('ioDialog').close();
    $('previewClass').showModal();
  } catch (error) { message(error.message, true); }
  finally { $('classify').disabled = false; }
};
$('skipClass').onclick = () => { $('previewClass').close(); message('已取消，未修改收藏。'); };
$('applyClass').onclick = async () => {
  $('applyClass').disabled = true;
  try { await update(previewRules === null ? 'classify' : 'applyTopics', { changes, rules: previewRules }); $('previewClass').close(); }
  catch (error) { $('classCount').textContent = error.message; }
  finally { $('applyClass').disabled = false; }
};

function updateBatchBar() {
  const validIds = new Set(items.map(x => x.id));
  for (const id of [...selectedIds]) if (!validIds.has(id)) selectedIds.delete(id);
  $('batchBar').hidden = !batchMode;
  $('batchToggle').setAttribute('aria-pressed', String(batchMode));
  $('batchToggle').textContent = batchMode ? '退出批量' : '批量管理';
  $('batchCount').textContent = `已选 ${selectedIds.size} 项`;
  const disabled = !selectedIds.size;
  for (const id of ['batchSetLevel', 'batchTag', 'batchDelete', 'batchNone']) $(id).disabled = disabled;
}

const practiceModeNames = {
  '': '随机复习',
  dictation: '英文听写',
  cloze: '例句填空',
  contextListen: '原句听写',
  contextBlank: '原句填空',
};
function syncPracticeButton() {
  const mode = $('practiceMode').value;
  const count = mode ? shown.filter(item => drillCard(item, mode)).length : shown.length;
  const needsSpeech = ['dictation', 'contextListen'].includes(mode);
  const label = !mode && topicFilter ? '主题复习' : practiceModeNames[mode];
  $('start').disabled = !count || (needsSpeech && !voicePrefs.speechEnabled);
  $('start').textContent = `${label} · ${count}`;
}
$('practiceMode').onchange = syncPracticeButton;

function sortEntries(list) {
  const mode = $('sortBy').value;
  const sorted = list.slice();
  if (mode === 'due') sorted.sort((a, b) => dueDate(a) - dueDate(b) || b.created - a.created);
  else if (mode === 'alpha') sorted.sort((a, b) => a.text.localeCompare(b.text, 'en', { sensitivity: 'base' }));
  else if (mode === 'count') sorted.sort((a, b) => (b.count || 1) - (a.count || 1) || b.created - a.created);
  else sorted.sort((a, b) => b.created - a.created);
  return sorted;
}

function render() {
  reader.stop();
  renderPlan();
  for (const button of $('filters').children) button.setAttribute('aria-pressed', String(button.textContent === filter));
  const query = $('search').value.trim().toLowerCase();
  const today = new Date().toDateString();
  const filtered = (filter === '待复习' ? plan.due : items).filter(item =>
    (filter === '全部' || filter === '待复习' || item.level === filter ||
      (filter === '今日新增' && new Date(item.created).toDateString() === today)) &&
    (!$('kind').value || item.wordType === $('kind').value) &&
    (!topicFilter || (topicFilter === '未归类' ? !item.topics?.length : item.topics?.includes(topicFilter))) &&
    (!$('posFilter').value || ($('posFilter').value === '待确认'
      ? !item.partsOfSpeech?.length && (!item.wordType || item.wordType === '单词')
      : item.partsOfSpeech?.includes($('posFilter').value))) &&
    (!query || [item.text, item.result, item.tags, item.note, classificationLabel(item), ...(item.topics || []),
      ...(item.contexts || []).flatMap(c => [c.sentence, c.meaning])].some(v => v.toLowerCase().includes(query)))
  );
  shown = sortEntries(filtered);
  $('total').textContent = `${shown.length} / ${items.length} 条`;

  for (const option of $('practiceMode').options) {
    const mode = option.value;
    const count = mode ? shown.filter(item => drillCard(item, mode)).length : shown.length;
    const name = !mode && topicFilter ? '主题复习' : practiceModeNames[mode];
    option.textContent = `${name} · ${count}`;
  }
  syncPracticeButton();
  updateBatchBar();

  $('list').replaceChildren();
  $('more').hidden = shown.length <= limit;
  if (!shown.length) node($('list'), 'p', items.length ? '没有匹配的收藏。' : '还没有收藏。点击右上角「+ 添加单词」或翻译后收藏即可加入。');
  for (const item of shown.slice(0, limit)) {
    const card = node($('list'), 'section', '');
    card.classList.toggle('selectedCard', batchMode && selectedIds.has(item.id));
    const head = node(card, 'div', '');
    head.className = 'cardHead';
    const left = node(head, 'div', '');
    left.className = 'cardHeadLeft';
    if (batchMode) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'batchCheck';
      box.checked = selectedIds.has(item.id);
      box.setAttribute('aria-label', `选择 ${item.text}`);
      box.onchange = () => {
        if (box.checked) selectedIds.add(item.id);
        else selectedIds.delete(item.id);
        card.classList.toggle('selectedCard', box.checked);
        updateBatchBar();
      };
      left.append(box);
    }
    const wordEl = node(left, 'strong', item.text);
    wordEl.dir = 'auto';
    const levelSelect = document.createElement('select');
    levelSelect.className = 'levelSelect';
    levelSelect.dataset.level = item.level;
    levelSelect.setAttribute('aria-label', `${item.text} 的掌握程度`);
    for (const lv of bookLevels) levelSelect.add(new Option(lv, lv));
    levelSelect.value = item.level;
    levelSelect.onchange = async () => {
      levelSelect.disabled = true;
      try { await update('review', { id: item.id, level: levelSelect.value }); }
      catch (error) { levelSelect.value = item.level; message(error.message, true); }
      finally { levelSelect.disabled = false; }
    };
    head.append(levelSelect);

    const metaParts = [classificationLabel(item), `${item.from} → ${item.to}`, new Date(item.created).toLocaleDateString()];
    if (item.count > 1) metaParts.push(`收藏 ${item.count} 次`);
    const due = dueDate(item);
    metaParts.push(!item.reviewed ? '待首次复习' : `${due < plan.today ? '已逾期' : due === plan.today ? '今日到期' : '下次复习'} ${new Date(due).toLocaleDateString()}`);
    const meta = node(card, 'small', metaParts.filter(Boolean).join(' · '));
    meta.className = 'cardMeta';
    meta.classList.toggle('due', due <= plan.today);

    const badges = node(card, 'div', '');
    badges.className = 'topicRow';
    for (const topic of item.topics || []) node(badges, 'span', topic).className = 'topicBadge';
    if (!badges.children.length) badges.remove();

    const answer = node(card, 'p', item.result);
    answer.dir = 'auto';
    answer.hidden = $('conceal').checked;
    if (answer.hidden) action(card, '显示释义', button => {
      answer.hidden = !answer.hidden;
      button.textContent = answer.hidden ? '显示释义' : '隐藏释义';
    });
    if (item.tags) node(card, 'small', '标签：' + item.tags);
    if (item.contexts?.length) {
      const group = node(card, 'details', '');
      group.className = 'contextGroup';
      node(group, 'summary', `收藏语境 · ${item.contexts.length}`);
      for (const context of item.contexts) {
        const { sentence, word, offset, meaning, pos, role } = context;
        const line = node(group, 'p', sentence.slice(0, offset));
        node(line, 'mark', word); line.append(sentence.slice(offset + word.length));
        node(group, 'small', `${pos} · ${role} · ${meaning || '释义待补充'}`);
        const ctxActions = node(group, 'div', ''); ctxActions.className = 'actions';
        if (voicePrefs.speechEnabled) action(ctxActions, '朗读原句', button => reader.play([{ button, text: sentence, code: 'en' }], voicePrefs));
        action(ctxActions, '修改词义', () => {
          const value = prompt('当前语境下的词义（最多 240 字符）', meaning);
          if (value !== null) return update('changeContext', { id: item.id, context, meaning: value });
        });
        action(ctxActions, '移除原句', () => {
          if (confirm('仅删除这条原句和对应词义？单词与复习进度将保留。')) return update('changeContext', { id: item.id, context, remove: true });
        });
      }
    }
    if (item.note) node(card, 'small', '备注：' + item.note);

    const actions = node(card, 'div', '');
    actions.className = 'actions';
    if (voicePrefs.speechEnabled) action(actions, '朗读', button => reader.play([{ text: item.text, code: item.from, button }], voicePrefs));
    action(actions, '查词', () => lookupBook(item.text));
    if (/^en(-|$)/i.test(item.from) && /^[a-z]+(?:-[a-z]+)*$/i.test(item.text.trim())) {
      action(actions, '发音', () => globalThis.inspectPronunciation?.(item.text, item.result));
    }
    action(actions, '编辑', () => {
      editing = item.id;
      $('topicText').value = (item.topics || []).join('、');
      $('autoTopics').checked = !item.manualTopics;
      for (const input of posInputs) input.checked = !!item.partsOfSpeech?.includes(input.value);
      $('word').textContent = item.text;
      for (const key of ['level', 'tags', 'note']) $(key).value = item[key];
      $('editor').showModal();
    });
    const delBtn = action(actions, '删除', () => {
      if (confirm('取消收藏并移除该条目及其备注？')) return update('delete', { id: item.id });
    });
    delBtn.className = 'dangerLink';
  }
}

async function loadBook() {
  const data = await bookRequest('list');
  items = data.items.sort((a, b) => b.created - a.created);
  savedRules = data.rules || '';
  renderTopics();
  plan = undefined;
  $('backup').textContent = data.sync ? '上次备份状态：' + data.sync : '收藏保存在当前浏览器。可在设置中授权本地备份目录。';
  render();
}
async function update(actionName, payload) {
  const reply = await bookRequest(actionName, payload);
  await loadBook();
  if (actionName === 'import') message(`已导入 ${reply.added} 条，重复项已跳过。`);
  else if (actionName === 'batch') message(`批量操作已完成，共处理 ${reply.added} 条。`);
  else if (actionName === 'add') message(reply.id ? '已加入单词本。' : (reply.sync || '已更新'));
  else message(reply.sync || '已更新');
  return reply;
}

$('batchToggle').onclick = () => {
  batchMode = !batchMode;
  if (!batchMode) selectedIds.clear();
  render();
};
$('batchAll').onclick = () => {
  for (const item of shown) selectedIds.add(item.id);
  render();
};
$('batchNone').onclick = () => {
  selectedIds.clear();
  render();
};
$('batchSetLevel').onclick = async () => {
  const ids = [...selectedIds];
  if (!ids.length) return;
  try {
    await update('batch', { ids, op: 'level', level: $('batchLevel').value });
    selectedIds.clear(); updateBatchBar();
  } catch (error) { message(error.message, true); }
};
$('batchTag').onclick = async () => {
  const ids = [...selectedIds];
  if (!ids.length) return;
  const tags = prompt('输入要追加的标签（逗号分隔，可留空）', '');
  if (tags === null) return;
  const topicText = prompt('输入要追加的主题（逗号分隔，可留空）', '');
  if (topicText === null) return;
  if (!tags.trim() && !topicText.trim()) return message('未填写标签或主题。');
  try {
    await update('batch', { ids, op: 'tags', tags, topicText });
    selectedIds.clear(); updateBatchBar();
  } catch (error) { message(error.message, true); }
};
$('batchDelete').onclick = async () => {
  const ids = [...selectedIds];
  if (!ids.length) return;
  if (!confirm(`确定删除选中的 ${ids.length} 条单词及其备注？此操作不可撤销。`)) return;
  try {
    await update('batch', { ids, op: 'delete' });
    selectedIds.clear(); updateBatchBar();
  } catch (error) { message(error.message, true); }
};

$('addWordBtn').onclick = () => {
  $('addForm').reset();
  $('addStatus').textContent = '';
  $('addDialog').showModal();
  $('addWord').focus();
};
$('addCancel').onclick = () => $('addDialog').close();
$('addLookup').onclick = async () => {
  const word = $('addWord').value.trim();
  if (!word) { $('addStatus').textContent = '请先输入单词或短语。'; $('addWord').focus(); return; }
  $('addLookup').disabled = true;
  $('addStatus').textContent = '正在查询本地词典…';
  try {
    const hit = await queryDictionary(word);
    if (!hit) { $('addStatus').textContent = '本地词典未命中，请手动填写释义。'; return; }
    $('addResult').value = (hit.brief || hit.result || '').trim().slice(0, 2000);
    $('addStatus').textContent = `已填充本地词典释义（${hit.pair || '词典'}）。`;
  } catch (error) { $('addStatus').textContent = error.message; }
  finally { $('addLookup').disabled = false; }
};
$('addForm').onsubmit = async event => {
  event.preventDefault();
  const text = $('addWord').value.trim();
  const result = $('addResult').value.trim();
  if (!text || !result) return;
  const isEn = /[a-z]/i.test(text);
  const submitBtn = $('addForm').querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    await update('add', {
      manual: true,
      item: {
        text, result,
        from: isEn ? 'en' : 'zh',
        to: isEn ? 'zh' : 'en',
        level: $('addLevel').value,
        tags: $('addTags').value.trim(),
        note: $('addNote').value.trim(),
      },
    });
    $('addDialog').close();
  } catch (error) { $('addStatus').textContent = error.message; }
  finally { submitBtn.disabled = false; }
};

$('ioOpen').onclick = () => $('ioDialog').showModal();
$('ioClose').onclick = () => $('ioDialog').close();

$('cancel').onclick = () => $('editor').close();
$('topicText').oninput = () => { $('autoTopics').checked = false; };
$('edit').onsubmit = async event => {
  event.preventDefault();
  const item = { level: $('level').value, tags: $('tags').value, note: $('note').value };
  item.topicText = $('topicText').value; item.autoTopics = $('autoTopics').checked;
  item.partsOfSpeech = posInputs.filter(el => el.checked).map(el => el.value);
  try { await update('edit', { id: editing, item }); $('editor').close(); }
  catch (error) { alert(error.message); }
};
$('search').oninput = () => { limit = 40; render(); };
$('more').onclick = () => { limit += 40; render(); };
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('sync').onclick = () => update('sync').catch(error => message(error.message, true));
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('请选择不超过 20 MB 的文件。');
    const raw = await file.text();
    const isJson = /\.json$/i.test(file.name) || raw.trimStart().startsWith('{');
    let data;
    if (isJson) {
      data = JSON.parse(raw);
      if (data.format !== bookFormat || !Array.isArray(data.items)) throw new Error('请选择随手译导出的 JSON 单词本。');
    } else {
      data = parseWordlist(raw);
    }
    if (confirm(`合并 ${data.items.length} 条收藏？已有条目将保留，重复项跳过。`)) {
      await update('import', { data });
      if ($('ioDialog').open) $('ioDialog').close();
    }
  } catch (error) { message(error instanceof SyntaxError ? 'JSON 格式错误。' : error.message, true); }
  finally { $('file').value = ''; }
};
for (const [id, ext, mime, filename] of [
  ['json', 'json', 'application/json', 'vocabulary.json'],
  ['md', 'md', 'text/markdown;charset=utf-8', 'vocabulary.md'],
  ['anki', 'anki', 'text/tab-separated-values;charset=utf-8', 'vocabulary-anki.tsv'],
]) {
  $(id).onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bookSnapshot(items, ext)], { type: mime }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
}

async function refresh() {
  if ($('editor').open || $('practice').open || $('previewClass').open || $('rulesDialog').open || $('addDialog').open || $('ioDialog').open) return;
  try {
    voicePrefs = await chrome.storage.local.get({ ...speechDefaults, theme: 'system', dailyGoal: bookDefaults.dailyGoal, quizGoal: bookDefaults.quizGoal });
    applyTheme(voicePrefs.theme);
    await loadBook();
  } catch (error) { message(error.message, true); }
}
window.addEventListener('focus', refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || (!changes.dailyGoal && !changes.quizGoal)) return;
  for (const key of ['dailyGoal', 'quizGoal']) if (changes[key]) voicePrefs[key] = changes[key].newValue ?? bookDefaults[key];
  renderPlan();
});
refresh();
$('conceal').onchange = render;

const practice = $('practice');
const narrator = createReader(text => $('practiceStatus').textContent = text);
let deck = [], position = 0, saving = false, planned = false;
let drill = '', challenge;
function begin(entries, daily = false, mode = '') {
  if (!entries.length || saving) return;
  reader.stop();
  planned = daily;
  drill = mode;
  deck = daily ? entries.slice() : shuffleCards(entries);
  position = 0;
  if (!practice.open) practice.showModal();
  showCard();
}
function showCard() {
  narrator.stop();
  const item = deck[position];
  challenge = item && drill ? drillCard(item, drill) : null;
  $('attempt').hidden = !challenge;
  $('attempt').value = '';
  $('attempt').readOnly = false;
  $('flip').textContent = challenge ? '核对答案' : '显示释义';
  $('progress').max = deck.length;
  $('progress').value = position;
  $('answer').hidden = true;
  $('answer').textContent = '';
  $('grade').hidden = true;
  $('repeat').hidden = !!item;
  $('flip').hidden = !item;
  $('speak').hidden = !item || !voicePrefs.speechEnabled;
  $('face').scrollTop = 0;
  if (!item) {
    $('progressLabel').textContent = '本轮完成';
    $('direction').textContent = `已复习 ${deck.length} 条`;
    $('prompt').textContent = bookLevels.map(level => `${level} ${deck.filter(x => x.level === level).length}`).join(' · ');
    $('retry').disabled = deck.every(x => x.level === '已掌握');
    $('practiceStatus').textContent = '本轮评级已保存。';
    $('again').focus();
    return;
  }
  const title = drill ? practiceModeNames[drill] : (planned ? '今日计划' : topicFilter ? `主题复习 · ${topicFilter}` : '随机复习');
  $('progressLabel').textContent = `${title} · ${position + 1} / ${deck.length}`;
  $('direction').textContent = `${item.from} → ${item.to}`;
  if (challenge) {
    $('prompt').textContent = challenge.prompt;
    $('practiceStatus').textContent = ['dictation', 'contextListen'].includes(drill)
      ? '点击朗读原文（或按 R）后输入英文，Enter 核对。'
      : '填写空缺单词，按 Enter 核对。';
    $('attempt').focus();
    return;
  }
  $('prompt').textContent = item.text;
  $('practiceStatus').textContent = '快捷键：Space 翻面 · 1/2/3 评级 · R 朗读';
  $('flip').focus();
}
$('start').onclick = () => {
  const mode = $('practiceMode').value;
  if (!mode) begin(shown);
  else begin(shown.filter(item => drillCard(item, mode)), false, mode);
};
$('attempt').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing && !$('flip').hidden) $('flip').click();
};
$('dailyStart').onclick = () => { renderPlan(); begin(plan.queue, true); };
setInterval(() => {
  if (plan && plan.today !== reviewDay() && !document.hidden && !practice.open && !$('editor').open) render();
}, 30000);
$('again').onclick = () => begin(deck, false, drill);
$('retry').onclick = () => begin(deck.filter(item => item.level !== '已掌握'), false, drill);
$('leave').onclick = () => practice.close();
practice.oncancel = event => { if (saving) event.preventDefault(); };
practice.onclose = () => { narrator.stop(); deck = []; refresh(); };
window.addEventListener('pagehide', narrator.stop);
$('speak').onclick = () => {
  const item = deck[position];
  narrator.play([{ button: $('speak'), text: challenge?.sentence || item.text, code: item.from }], voicePrefs);
};
$('flip').onclick = () => {
  $('answer').textContent = deck[position].result;
  $('answer').hidden = false;
  $('flip').hidden = true;
  $('grade').hidden = false;
  $('practiceStatus').textContent = '快捷键：1 未掌握 · 2 学习中 · 3 已掌握 · R 朗读';
  if (challenge) {
    $('attempt').readOnly = true;
    const correct = drillMatches($('attempt').value, challenge.expected);
    $('answer').textContent = `${correct ? '回答正确' : '参考答案：' + challenge.expected}\n${challenge.sentence || deck[position].text}\n${challenge.meaning || deck[position].result}`;
  }
  $('answer').scrollIntoView({ block: 'nearest' });
  $('grade').firstElementChild.focus();
};
for (const [idx, level] of bookLevels.entries()) {
  const button = node($('grade'), 'button', `${idx + 1} ${level}`);
  button.type = 'button';
  button.onclick = async () => {
    if (saving || $('grade').hidden) return;
    saving = true;
    narrator.stop();
    $('practiceStatus').textContent = '正在保存…';
    const buttons = [$('leave'), $('speak'), ...$('grade').children];
    for (const control of buttons) control.disabled = true;
    try {
      const item = deck[position];
      const reply = await bookRequest('review', { id: item.id, level });
      item.level = level;
      $('backup').textContent = '上次备份状态：' + reply.sync;
      position++;
      showCard();
    } catch (error) { $('practiceStatus').textContent = error.message; }
    finally {
      saving = false;
      for (const control of buttons) control.disabled = false;
    }
  };
}
window.addEventListener('keydown', event => {
  if (!practice.open || saving || event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.activeElement === $('attempt')) return;
  if (event.code === 'Space' && !$('flip').hidden) {
    event.preventDefault();
    $('flip').click();
  } else if (['1', '2', '3'].includes(event.key) && !$('grade').hidden) {
    event.preventDefault();
    $('grade').children[Number(event.key) - 1]?.click();
  } else if ((event.key === 'r' || event.key === 'R') && !$('speak').hidden) {
    event.preventDefault();
    $('speak').click();
  }
});
