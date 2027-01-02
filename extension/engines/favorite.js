async function bookRequest(action,data={}) {
  const reply = await chrome.runtime.sendMessage({type:'vocabulary',action,...data});
  if (!reply || reply.error) throw new Error(reply?.error || '单词本暂不可用。');
  return reply;
}
function canFavoriteWord(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return false;
  if (/[.!?。！？;；:：,，]/.test(trimmed)) return false;
  if (/\p{Script=Han}/u.test(trimmed)) return Array.from(trimmed).length <= 8;
  if (trimmed.length > 48) return false;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 4;
}
function bindFavorite(button,text,record,notify) {
  const token = Symbol();
  button.bookToken = token;
  button.hidden = true;
  button.onclick = null;
  if (!record?.result?.trim() || !text.trim() || (!record.allowSentence && !canFavoriteWord(text))) return;
  const item = {text,from:record.from,to:record.to,result:record.brief || record.result};
  if (record.contextPOS) item.contextPOS=record.contextPOS;
  if (record.context) item.context=record.context;
  async function update(action,id) {
    button.disabled = true;
    try {
      const reply = await bookRequest(action,{item,id});
      if (button.bookToken!==token || reply.hidden) return;
      button.hidden = false;
      button.textContent = reply.canAppend?'＋ 追加原句':reply.id ? '★ 已收藏' : reply.withContext?'☆ 收藏含原句':'☆ 收藏';
      button.setAttribute('aria-pressed',String(!!reply.id));
      button.title = reply.canAppend?'保留原收藏并追加当前语境':reply.id ? '取消收藏并删除该条备注和原句' : '收藏到我的单词本';
      button.onclick = event => {
        if (!event.isTrusted || button.disabled) return;
        if (reply.canAppend) return update('add',reply.id);
        if (reply.id && !window.confirm('取消收藏？该条目的原句、备注和学习进度也将删除。')) return;
        update(reply.id?'remove':'add',reply.id);
      };
      if (action!=='lookup') {
        const label = reply.contextAdded?'已收藏并保存原句':reply.id ? '已收藏' : '已取消收藏';
        notify(reply.sync && /未覆盖|未完成|重新授权/.test(reply.sync) ? `${label} · ${reply.sync}` : label);
      }
    } catch (error) { if (action!=='lookup' && button.bookToken===token) notify(error.message); }
    finally { if (button.bookToken===token) button.disabled=false; }
  }
  update('lookup');
}