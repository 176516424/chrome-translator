const darkMedia = matchMedia('(prefers-color-scheme: dark)');
let themeChoice = 'system';
function applyTheme(theme = 'system') {
  themeChoice = theme;
  document.documentElement.dataset.theme = theme === 'system' ? (darkMedia.matches ? 'dark' : 'light') : theme;
}
darkMedia.addEventListener('change', () => applyTheme(themeChoice));
applyTheme();

function selectedEngine(value) {
  return value === 'native' ? 'native' : 'web';
}

async function translateText(text, source, target, ui, engine = 'web') {
  if (selectedEngine(engine) === 'native') return translateNative(text, source, target, ui);
  return translateWeb(text, source, target, ui);
}
