const languages = { zh:'简体中文', en:'英语', ja:'日语', ko:'韩语', fr:'法语', de:'德语', es:'西班牙语', pt:'葡萄牙语', 'zh-Hant':'繁体中文' };
const targetFor = (from, target) => target === 'auto' ? (from.startsWith('zh') ? 'en' : 'zh') : target;

// 优先沿句子或空白切分；没有配额接口时仍限制每段大小。
function splitText(text) {
  const chars = Array.from(text);
  if (chars.length < 2) throw new DOMException('Input too large', 'QuotaExceededError');
  let cut = Math.floor(chars.length / 2);
  for (let i = cut; i > cut / 2; i--) {
    if (/[。！？.!?\s]/u.test(chars[i - 1])) { cut = i; break; }
  }
  return [chars.slice(0, cut).join(''), chars.slice(cut).join('')];
}

function readingSegments(text) {
  if (text.length>12000) throw new Error('每次双语阅读最多 12000 个字符。');
  const segments=[];
  function add(part) {
    if (part.length>800) {
      const [left,right]=splitText(part);
      add(left);add(right);
    } else if (part.trim()) segments.push(part.trim());
  }
  for (const line of text.split(/\r?\n/)) add(line);
  if (segments.length>40) throw new Error('分段超过 40 段，请减少选区。');
  return segments;
}
