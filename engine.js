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
  return value === 'native' || value === 'transformers' ? value : 'web';
}

async function translateText(text, source, target, ui, engine = 'web') {
  const mode = selectedEngine(engine);
  if (mode === 'ct2') return translateCT2(text,source,target,ui);
  if (mode === 'native') return translateNative(text, source, target, ui);
  if (mode === 'transformers') return translateTransformers(text, source, target, ui);
  return translateWeb(text, source, target, ui);
}
