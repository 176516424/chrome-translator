// No network fallback. Chrome exposes these APIs independently in each window.
function writingSpec(mode, style) {
  const common = { expectedInputLanguages:['en'] };
  if (mode === 'proof') return { api:globalThis.Proofreader, name:'Proofreader', options:common };
  const options = { ...common, outputLanguage:'en', format:'plain-text' };
  if (['shorter','longer'].includes(style)) options.length = style;
  else options.tone = style === 'hk-english' ? 'as-is' : style;
  return { api:globalThis.Rewriter, name:'Rewriter', options };
}

async function writingState(spec) {
  if (!spec.api?.availability || !spec.api.create) throw new Error(`当前环境未开放 ${spec.name}，请检查 Chrome 版本、设备和策略。`);
  const state = await spec.api.availability(spec.options);
  if (!['available','downloading','downloadable'].includes(state)) throw new Error(`${spec.name} 在此设备上不可用。`);
  return state;
}

function proofChanges(input, result) {
  const changes = [];
  let end = 0;
  for (const item of result.corrections || []) {
    const {startIndex:start,endIndex:stop,correction} = item;
    if (!Number.isInteger(start) || !Number.isInteger(stop) || start < end || stop < start || stop > input.length || typeof correction !== 'string') return [];
    changes.push({start,stop,correction});
    end = stop;
  }
  return applyChanges(input,changes) === result.correctedInput ? changes : [];
}
function applyChanges(input,changes) {
  let value = input;
  for (const {start,stop,correction} of changes.slice().reverse()) value = value.slice(0,start)+correction+value.slice(stop);
  return value;
}

function matchCase(source, target) {
  return source[0] === source[0]?.toUpperCase() && source[0] !== source[0]?.toLowerCase()
    ? target[0].toUpperCase() + target.slice(1) : target;
}

function offlineRuleChanges(input) {
  const edits = [];
  // Standalone lowercase pronoun "i" / "i'm" / "i've" / "i'll" / "i'd"
  for (const m of input.matchAll(/\bi(?=\b|'(?:m|ve|ll|d)\b|’(?:m|ve|ll|d)\b)/g)) {
    edits.push({ start: m.index, stop: m.index + 1, correction: 'I' });
  }
  // Sentence-start lowercase letter
  for (const m of input.matchAll(/(?:^|[.!?]\s+)([a-z])/g)) {
    const pos = m.index + m[0].length - 1;
    edits.push({ start: pos, stop: pos + 1, correction: m[1].toUpperCase() });
  }
  // Immediate duplicate word
  for (const m of input.matchAll(/\b([a-z]+)(\s+)\1\b/gi)) {
    edits.push({ start: m.index, stop: m.index + m[0].length, correction: m[1] });
  }
  // a / an mismatch
  for (const m of input.matchAll(/\b(a|an)(\s+)([a-z]+)\b/gi)) {
    const art = m[1], word = m[3];
    const isAn = art.toLowerCase() === 'an';
    const vowelSound = /^[aeio]/i.test(word) ||
      (/^u/i.test(word) && !/^(?:uni|use|user|usual|eu|one|once)/i.test(word)) ||
      /^(?:hour|honest|honor|heir)/i.test(word);
    if (!isAn && vowelSound && !/^(?:eu|one|once)/i.test(word)) {
      edits.push({ start: m.index, stop: m.index + art.length, correction: matchCase(art, 'an') });
    } else if (isAn && !vowelSound) {
      edits.push({ start: m.index, stop: m.index + art.length, correction: matchCase(art, 'a') });
    }
  }
  // Narrow high-precision subject-verb agreement (replace verb span only so sentence-start cap does not collide)
  const sgMap = { "don't":"doesn't", have:'has', are:'is', were:'was', do:'does', go:'goes' };
  const plMap = { "doesn't":"don't", is:'are', was:'were', has:'have' };
  const iMap = { "doesn't":"don't", is:'am', has:'have' };
  for (const m of input.matchAll(/\b(he|she|it)(\s+)(don't|have|are|were|do|go)\b/gi)) {
    const vStart = m.index + m[1].length + m[2].length;
    edits.push({ start: vStart, stop: vStart + m[3].length, correction: matchCase(m[3], sgMap[m[3].toLowerCase()]) });
  }
  for (const m of input.matchAll(/\b(you|we|they)(\s+)(doesn't|is|was|has)\b/gi)) {
    const vStart = m.index + m[1].length + m[2].length;
    edits.push({ start: vStart, stop: vStart + m[3].length, correction: matchCase(m[3], plMap[m[3].toLowerCase()]) });
  }
  for (const m of input.matchAll(/\b(i)(\s+)(doesn't|is|has)\b/gi)) {
    const vStart = m.index + m[1].length + m[2].length;
    edits.push({ start: vStart, stop: vStart + m[3].length, correction: matchCase(m[3], iMap[m[3].toLowerCase()]) });
  }
  // Space before punctuation & repeated horizontal spaces
  for (const m of input.matchAll(/ +([,.;:!?])/g)) {
    edits.push({ start: m.index, stop: m.index + m[0].length, correction: m[1] });
  }
  for (const m of input.matchAll(/[ \t]{2,}/g)) {
    edits.push({ start: m.index, stop: m.index + m[0].length, correction: ' ' });
  }
  return edits;
}

function mergeChanges(input, ruleEdits, spellEdits) {
  const all = [...ruleEdits, ...spellEdits]
    .filter(e => Number.isInteger(e.start) && Number.isInteger(e.stop) && e.start >= 0 && e.stop >= e.start && e.stop <= input.length && typeof e.correction === 'string')
    .filter(e => input.slice(e.start, e.stop) !== e.correction)
    .sort((a, b) => a.start - b.start || (b.stop - b.start) - (a.stop - a.start));
  const out = [];
  for (const edit of all) {
    if (out.length && edit.start < out[out.length - 1].stop) continue;
    out.push(edit);
  }
  return out;
}

async function offlineProofread(input, ui) {
  ui?.signal?.throwIfAborted();
  ui?.status?.('正在进行本机离线拼写与基础语法检查…');
  const ruleEdits = offlineRuleChanges(input);
  let spellEdits = [];
  if (typeof proofreadSpellingLocal === 'function') {
    const raw = await proofreadSpellingLocal(input, ui?.signal).catch(() => []);
    spellEdits = raw.map(c => ({ start: c.startIndex, stop: c.endIndex, correction: c.correction }));
  }
  ui?.signal?.throwIfAborted();
  const changes = mergeChanges(input, ruleEdits, spellEdits);
  const result = applyChanges(input, changes);
  return { from:'en', to:'en', pair:'纠错建议（本机离线）', result, changes, offline:true };
}

async function writeEnglish(input, mode, style, ui) {
  const {signal} = ui || {};
  signal?.throwIfAborted();
  if (typeof writeEnglishLocal === 'function') {
    ui?.status?.(mode === 'proof' ? '正在使用本机 Q4 量化模型纠错…' : '正在使用本机 Q4 量化模型润色…');
    const local = await writeEnglishLocal(input, mode, style, signal).catch(() => null);
    signal?.throwIfAborted();
    if (local?.ok && typeof local.result === 'string') {
      const proof = mode === 'proof';
      const changes = proof ? proofChanges(input, { correctedInput: local.result, corrections: local.corrections || [] }) : [];
      return {
        from:'en', to:'en',
        pair: proof ? '纠错建议（本机 Q4）' : '润色建议（本机 Q4）',
        result: local.result,
        changes,
        localModel: local.model || 'writing-q4',
      };
    }
  }
  const spec = writingSpec(mode,style);
  let state;
  try {
    state = await writingState(spec);
  } catch (error) {
    if (mode === 'proof') return offlineProofread(input, ui);
    throw error;
  }
  signal.throwIfAborted();
  function create() {
    ui.status('正在准备本地模型…');
    return spec.api.create({...spec.options,signal,monitor(m) {
      m.addEventListener('downloadprogress',e=>{if(!signal.aborted) ui.status(`下载模型 ${Math.round(e.loaded*100)}%`);});
    }});
  }
  const session = await (state === 'downloadable' ? ui.confirm(spec.name,create) : create());
  try {
    signal.throwIfAborted();
    ui.status('正在本机处理英文…');
    const proof = mode === 'proof';
    const answer = proof ? await session.proofread(input,{signal}) : await session.rewrite(input,{signal});
    signal.throwIfAborted();
    const result = proof ? answer?.correctedInput : answer;
    if (typeof result !== 'string' || !result.trim()) throw new Error('未返回有效文本，请缩短句子后重试。');
    return {from:'en',to:'en',pair:proof?'纠错建议':'润色建议',result,changes:proof?proofChanges(input,answer):[]};
  } finally { session.destroy?.(); }
}