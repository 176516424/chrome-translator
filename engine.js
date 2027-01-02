const darkMedia = matchMedia('(prefers-color-scheme: dark)');
let themeChoice = 'system';
function applyTheme(theme = 'system') {
  themeChoice = theme;
  document.documentElement.dataset.theme = theme === 'system' ? (darkMedia.matches ? 'dark' : 'light') : theme;
}
darkMedia.addEventListener('change', () => applyTheme(themeChoice));
applyTheme();

function selectedEngine(value) {
  if (value === 'minidict' || value === 'ct2') return 'ct2';
  return value === 'native' || value === 'transformers' || value === 'llm' ? value : 'web';
}

const fallbackEngineLabels = { native:'浏览器原生翻译', transformers:'Transformers.js', ct2:'CTranslate2' };

function callEngine(mode, text, source, target, ui) {
  if (mode === 'ct2') return translateCT2(text,source,target,ui);
  if (mode === 'native') return translateNative(text, source, target, ui);
  if (mode === 'transformers') return translateTransformers(text, source, target, ui);
  if (mode === 'llm') return translateLlm(text, source, target, ui);
  return translateWeb(text, source, target, ui);
}
function fallbackSupported(mode, source, target) {
  if (mode === 'llm') return false;
  if (mode === 'native') return !!globalThis.Translator;
  if (typeof translateTransformers !== 'function') return false;
  const from = source === 'auto' ? '' : source;
  const to = targetFor(from || 'en', target);
  return (!from || ['en','zh'].includes(from)) && ['en','zh'].includes(to);
}
async function translateText(text, source, target, ui, engine = 'web') {
  const mode = selectedEngine(engine);
  // 本地引擎失败绝不回落到在线引擎，保护本地模式零对外请求。
  if (mode !== 'web') return { ...await callEngine(mode, text, source, target, ui), usedEngine: mode };
  let error;
  try { return { ...await translateWeb(text, source, target, ui), usedEngine:'web' }; }
  catch (caught) { error = caught; }
  if (!error?.transient || ui.signal.aborted) throw error;
  for (const candidate of ['native','transformers','ct2']) {
    if (ui.signal.aborted) throw ui.signal.reason || error;
    if (!fallbackSupported(candidate, source, target)) continue;
    try {
      const result = await callEngine(candidate, text, source, target, ui);
      ui.status(`Google 翻译失败，已自动切换 ${fallbackEngineLabels[candidate]} 本地引擎`);
      return { ...result, usedEngine: candidate };
    } catch {
      ui.signal.throwIfAborted();
    }
  }
  throw error;
}
