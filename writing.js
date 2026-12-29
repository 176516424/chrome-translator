// No network fallback. Chrome exposes these APIs independently in each window.
function writingSpec(mode, style) {
  const common = { expectedInputLanguages:['en'] };
  if (mode === 'proof') return { api:globalThis.Proofreader, name:'Proofreader', options:common };
  const options = { ...common, outputLanguage:'en', format:'plain-text' };
  if (['shorter','longer'].includes(style)) options.length = style;
  else options.tone = style;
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

async function writeEnglish(input, mode, style, ui) {
  const spec = writingSpec(mode,style);
  const state = await writingState(spec);
  const {signal} = ui;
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