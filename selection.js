function selectionTitle(prefs, proof) {
  if (proof) return '英文纠错 · 本地';
  if (prefs.engine === 'web') return '随手译 · Google 网页翻译';
  return '随手译 · 本地翻译';
}
function selectionActions(text, prefs = {}) {
  const trimmed = String(text || '').trim();
  const shortWord = !/[\r\n]/.test(trimmed) && trimmed.length <= 48 &&
    /^[a-z]+(?:['’-][a-z]+)*(?:\s+[a-z]+(?:['’-][a-z]+)*){0,2}$/i.test(trimmed);
  const longOrMulti = /[\r\n]/.test(trimmed) || trimmed.length > 120;
  const actions = shortWord
    ? [{ id:'dict', label:'查词', primary:true }, { id:'translate', label:'翻译', primary:false }]
    : [{ id:'translate', label:'翻译', primary:true }];
  if (!shortWord && longOrMulti) actions.push({ id:'parallel', label:'双语阅读', primary:false });
  if (prefs.speechEnabled && trimmed && trimmed.length <= 300) {
    actions.push({ id:'speak', label:'🔊', title:'朗读', primary:false });
  }
  return actions;
}
(() => {
  if (globalThis.__suiSelection) return;
  globalThis.__suiSelection = true;
  let panel, task, timer, hoverTimer, version = 0;
  let pinned = false, reposition;
  const send = message => chrome.runtime.sendMessage(message);
  function close() {
    version++;
    clearTimeout(timer);
    clearTimeout(hoverTimer);
    task?.abort();
    panel?.remove();
    panel = null;
    pinned = false;
    reposition = null;
  }
  function readSelection() {
    const sel = window.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return;
    const editable = el => el?.isContentEditable || el?.closest('input,textarea,[role="textbox"],select');
    if (editable(document.activeElement) || editable(sel.anchorNode?.parentElement) || editable(sel.focusNode?.parentElement)) return;
    const text = sel.toString().trim();
    const range = sel.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    if (text && rect.height && rect.bottom > 0 && rect.top < innerHeight) return {text,range};
  }
  function selectedContext(range,word,record) {
    const node=range.startContainer;
    if (node!==range.endContainer || node.nodeType!==Node.TEXT_NODE || node.length>20000 ||
        !/^[a-z]+(?:[-’'][a-z]+)*$/i.test(word) || word.length>100 || range.toString().trim()!==word ||
        node.parentElement?.closest('input,textarea,[contenteditable],[role="textbox"],[hidden]')) return;
    const start=range.startOffset+range.toString().indexOf(word);
    const part=new Intl.Segmenter('en',{granularity:'sentence'}).segment(node.data).containing(start);
    if (!part) return;
    const sentence=part.segment.trim();
    const offset=start-part.index-part.segment.indexOf(sentence);
    if (sentence.length>500 || sentence===word || sentence.slice(offset,offset+word.length)!==word ||
        /[a-z]/i.test(sentence.charAt(offset-1)+sentence.charAt(offset+word.length))) return;
    return {sentence,word,offset,meaning:(record.brief||record.result).slice(0,240)};
  }
  function hoverWord(x,y) {
    const caret=document.caretPositionFromPoint(x,y);
    const node=caret?.offsetNode, el=node?.parentElement;
    if (node?.nodeType!==Node.TEXT_NODE || !el || el.isContentEditable || el.closest('input,textarea,select,[role="textbox"],[hidden]')) return;
    const start=Math.max(0,caret.offset-100);
    const text=node.data.slice(start,caret.offset+100);
    for (const match of text.matchAll(/\b[a-z]+(?:['’-][a-z]+)*\b/gi)) {
      const from=start+match.index, to=from+match[0].length;
      if (from>caret.offset || to<caret.offset || match[0].length>96) continue;
      const range=new Range();
      range.setStart(node,from);range.setEnd(node,to);
      if ([...range.getClientRects()].some(r=>x>=r.left && x<=r.right && y>=r.top && y<=r.bottom)) return {text:match[0],range};
    }
  }
  async function display(mode,hover) {
    close();
    const current = version;
    const selected = hover || readSelection();
    if (!selected) return;
    const {text,range} = selected;
    const prefs = await send({type:'selection-config'}).catch(() => null);
    if (!prefs || prefs.error || current !== version || text !== (hover?range.toString():readSelection()?.text)) return;
    const double=mode==='double' && prefs.doubleLookup && /^[a-z]+(?:['’-][a-z]+)*$/i.test(text);
    const passive = mode === 'passive' || mode==='double';
    if (hover ? !prefs.granted || !prefs.hoverLookup : passive ? !prefs.granted || !(double || prefs.bubble || prefs.instant) : !prefs[mode]) return;
    const web = prefs.engine === 'web';
    const host = document.createElement('div');
    panel = host;
    const shadow = host.attachShadow({mode:'closed'});
    const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    function node(tag, label = '', parent = shadow) {
      const el = document.createElement(tag);
      el.textContent = label;
      parent.append(el);
      return el;
    }
    const hostStyle = node('style');
    const placeHost = (left, top) => {
      hostStyle.textContent = ':host{all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important' +
        (left === undefined ? '' : `;left:${left}px!important;top:${top}px!important`) + '}';
    };
    placeHost();
    node('style', `section{font:14px/1.55 system-ui,sans-serif;direction:ltr;text-align:left;color:${dark?'#edf2ff':'#1b2944'};background:${dark?'#202a3a':'#fff'};border:1px solid #889bc477;box-shadow:0 5px 24px #0b1b4440;border-radius:13px;padding:5px;max-width:calc(100vw - 42px);max-height:70vh;overflow:auto;overflow-wrap:anywhere}
      section.card{padding:12px;width:330px}header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}button{font:inherit;cursor:pointer;color:white;background:#3956c8;border:none;border-radius:8px;padding:4px 10px}button:disabled{opacity:.5}p{margin:9px 0;white-space:pre-wrap;max-height:16vh;overflow:auto;opacity:.75}article{white-space:pre-wrap;font-size:16px;margin:10px 0;max-height:29vh;overflow:auto}small{font-size:12px}`);
    node('style',`section.bar{display:flex;align-items:center;gap:5px;padding:4px;border-radius:12px}section.card{padding:16px;border-radius:16px;box-shadow:0 12px 40px #0f172a26}header{justify-content:flex-start}header b{margin-right:auto}button{background:#2563eb;font-size:13px;padding:6px 10px;white-space:nowrap}button:hover{filter:brightness(1.06)}button.ghost,header button{background:transparent;color:inherit;border:1px solid #94a3b866}button.ghost:hover{background:#94a3b822;filter:none}button[aria-pressed=true]{background:#1d4ed8;color:white}article{border-top:1px solid #94a3b855;padding:12px 0;font-size:17px}footer{margin-top:8px}small{overflow-wrap:anywhere}button:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}`);
    const box = node('section');
    box.setAttribute('role','region');
    box.setAttribute('aria-label','随手译');
    document.documentElement.append(host);
    const place = () => {
      if (current !== version) return;
      const rect = pinned ? host.getBoundingClientRect() : range.getBoundingClientRect();
      if (!pinned && (rect.bottom < 0 || rect.top > innerHeight)) return close();
      const {width,height} = box.getBoundingClientRect();
      const y = pinned ? rect.top : rect.bottom + height + 10 < innerHeight ? rect.bottom + 7 : rect.top - height - 7;
      placeHost(Math.max(6,Math.min(rect.left,innerWidth-width-8)),Math.max(6,Math.min(y,innerHeight-height-8)));
    };
    reposition = place;
    const observer = new ResizeObserver(place);
    observer.observe(box);
    task = new AbortController();
    const {signal} = task;
    signal.addEventListener('abort',() => observer.disconnect(),{once:true});
    function button(parent, label, action) {
      const el = node('button',label,parent);
      el.onclick = event => { if (event.isTrusted) action(); };
      return el;
    }
    async function readParallel() {
      box.replaceChildren();
      box.className='card';
      box.style.width='min(560px,calc(100vw - 72px))';
      const header=node('header','',box);
      node('b',web?'Google 双语阅读':'本地双语阅读',header);
      const mode=node('select','',header);
      mode.setAttribute('aria-label','显示模式');
      for (const name of ['双语','原文','译文']) mode.add(new Option(name));
      button(header,'关闭',close);
      const area=node('div','',box);
      area.style.cssText='max-height:50vh;overflow:auto;white-space:pre-wrap;user-select:text';
      const footer=node('footer','',box), note=node('small','',footer);
      note.setAttribute('role','status');
      const rows=[];
      mode.onchange=()=>{
        for (const {original,translation} of rows) {
          original.hidden=mode.value==='译文';
          translation.hidden=mode.value==='原文';
        }
        place();
      };
      try {
        const parts=readingSegments(text);
        for (const part of parts) {
          const row=node('div','',area);
          row.style.cssText='padding:10px 0;border-bottom:1px solid #94a3b866';
          const original=node('div',part,row), translation=node('div','等待翻译…',row);
          original.dir=translation.dir='auto';
          translation.style.cssText=`margin-top:6px;color:${dark?'#a9caff':'#1d4ed8'}`;
          rows.push({original,translation});
        }
        place();
        for (const [index,part] of parts.entries()) {
          signal.throwIfAborted();
          const label=`${index+1} / ${parts.length}`;
          const target=rows[index].translation;
          note.textContent=`翻译中 · ${label}`;
          const requestId=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
          const abort=()=>send({type:'selection-cancel',requestId}).catch(()=>{});
          signal.addEventListener('abort',abort,{once:true});
          const reply=await send({type:web?'selection-web':'selection-ct2',reading:true,text:part,requestId})
            .finally(()=>signal.removeEventListener('abort',abort));
          if (!reply?.record) throw new Error(reply?.error || '翻译失败。');
          target.textContent=reply.record.result;
        }
        note.textContent=`完成 · ${parts.length} 段 · 未写入翻译记录`;
      } catch (error) {
        for (const row of rows) if (row.translation.textContent==='等待翻译…') row.translation.textContent='未翻译';
        if (!signal.aborted) note.textContent=error.message;
      }
      place();
    }
    async function run(instant = false, proof = false, dictionary = false, query = text) {
      box.replaceChildren();
      box.className = 'card';
      const header = node('header','',box);
      const title = node('b',selectionTitle(prefs,proof),header);
      if (dictionary) title.textContent='离线词典';
      const pin = button(header,'固定',() => {
        pinned = !pinned;
        pin.textContent = pinned ? '取消固定' : '固定';
        pin.setAttribute('aria-pressed',String(pinned));
        place();
      });
      button(header,'关闭',close);
      node('p',query,box).dir = 'auto';
      const output = node('article','',box);
      output.dir = 'auto';
      const footer = node('footer','',box);
      const note = node('small','翻译中…',footer);
      note.setAttribute('role','status');
      place();
      try {
        if (text.length > 12000) throw new Error('请分段选择，每次不超过 12000 个字符。');
        let record;
        if (dictionary) {
          note.textContent='正在本地查询…';
          const requestId=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
          const abort=()=>send({type:'selection-cancel',requestId}).catch(()=>{});
          signal.addEventListener('abort',abort,{once:true});
          const reply=await send({type:'selection-dictionary',text:query,requestId})
            .finally(()=>signal.removeEventListener('abort',abort));
          signal.throwIfAborted();
          if (reply?.error) throw new Error(reply.error);
          if (!reply?.record) {
            note.textContent='未命中 · 未联网';
            button(footer,web?'用 Google 翻译':'本地翻译',()=>run());
            return;
          }
          record=reply.record;
        } else if (!proof) {
          const requestId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
          const abort = () => send({type:'selection-cancel',requestId}).catch(() => {});
          signal.addEventListener('abort',abort,{once:true});
          const response = await send({type:web?'selection-web':'selection-ct2',text,instant,requestId})
            .finally(() => signal.removeEventListener('abort',abort));
          if (!response?.record) throw new Error(response?.error || '翻译失败，请稍后再试。');
          record = response.record;
        } else {
          const localUI = {
            signal,status:s => note.textContent=s,append:s => output.append(s),render:s => output.textContent=s,
            confirm(label,create) {
              note.textContent = `${label}需下载模型`;
              return new Promise((resolve,reject) => {
                signal.addEventListener('abort',() => reject(signal.reason),{once:true});
                const download = button(footer,'下载',() => {
                  download.remove();
                  try { resolve(create()); } catch (error) { reject(error); }
                });
              });
            }
          };
          record = await writeEnglish(text,'proof',null,localUI);
        }
        signal.throwIfAborted();
        title.textContent = record.pair;
        if (dictionary) {
          renderDefinition(output,record,word=>run(false,false,true,word));
          if (record.choices) {
            note.textContent='点击候选词查看释义';
            return;
          }
        } else output.textContent = record.result;
        if (prefs.speechEnabled) {
          const row = node('footer','',box);
          const original = node('button','🔊 原文',row);
          const translated = node('button',proof ? '朗读建议' : '🔊 译文',row);
          const speechNote = node('small','',box);
          speechNote.setAttribute('role','status');
          const reader = createReader(text => speechNote.textContent = text);
          signal.addEventListener('abort',reader.stop,{once:true});
          if (dictionary) translated.textContent='朗读释义';
          bindSpeech(reader,prefs,original,translated,query,record,!dictionary);
        }
        note.textContent = proof ? (record.result === text ? '未发现需修改内容' : '本地建议 · 不改动网页') : web ? 'Google 网页翻译' : '离线量化翻译';
        if (dictionary) note.textContent='离线查词';
        if (!proof && canFavoriteWord(record.headword || query)) {
          const star = node('button','',footer);
          star.style.whiteSpace = 'nowrap';
          const context=prefs.keepContext && prefs.granted && query===text && record.from==='en'?selectedContext(range,query,record):null;
          bindFavorite(star,record.headword || query,{...record,context},message => note.textContent=message);
        }
        button(footer,'复制',async () => {
          try { await navigator.clipboard.writeText(record.result); note.textContent='已复制'; }
          catch { note.textContent='请手动选择译文复制'; }
        });
        if (!dictionary && prefs.logSelection && record.from !== record.to && record.result.trim()) {
          const reply = await send({type:'journal',entry:{...record,text,engine:prefs.engine,at:Date.now()}}).catch(() => null);
          if (!reply || reply.warning) note.textContent = reply?.message || '记录保存失败';
        }
      } catch (error) { if (!signal.aborted) note.textContent = error.message; }
    }
    if (double || hover) return run(false,false,true);
    if (passive && !prefs.instant) {
      box.className = 'bar';
      const reader = prefs.speechEnabled ? createReader(() => {}) : null;
      if (reader) signal.addEventListener('abort', reader.stop, { once:true });
      for (const item of selectionActions(text, prefs)) {
        const el = button(box, item.label, () => {
          if (item.id === 'dict') return run(false, false, true);
          if (item.id === 'translate') return run();
          if (item.id === 'parallel') return readParallel();
          if (item.id === 'speak' && reader) {
            reader.play([{ button:el, text, code:/\p{Script=Han}/u.test(text) ? 'zh' : 'en' }], prefs);
          }
        });
        if (!item.primary) el.className = 'ghost';
        if (item.title) el.title = item.title;
      }
      place();
    } else run(passive);
  }
  chrome.runtime.onMessage.addListener((msg,sender,reply) => {
    if (msg.type === 'selection-trigger') { reply(true); display(msg.mode); }
  });
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area === 'local') { close(); refreshMarks(); }
  });
  const outside = event => !panel || !event.composedPath().includes(panel);
  document.addEventListener('pointermove',event=>{
    clearTimeout(hoverTimer);
    if (!event.altKey || event.buttons || pinned || !event.isTrusted || !outside(event) || !chrome.runtime?.id) return;
    const {clientX:x,clientY:y}=event;
    hoverTimer=setTimeout(async()=>{
      const current=version;
      const prefs=await send({type:'selection-config'}).catch(()=>null);
      if (current!==version || !prefs?.granted || !prefs.hoverLookup) return;
      const word=hoverWord(x,y);
      if (word && !pinned) display('hoverLookup',word);
    },450);
  },true);
  document.addEventListener('keyup',event=>{if (event.key==='Alt') clearTimeout(hoverTimer);},true);
  document.addEventListener('pointerdown',event => { if (!pinned && outside(event)) close(); },true);
  function schedule(event) {
    if (pinned || !event.isTrusted || !outside(event) || !chrome.runtime?.id) return;
    clearTimeout(timer);
    timer = setTimeout(() => display('passive'),240);
  }
  document.addEventListener('pointerup',event => { if (event.button === 0) schedule(event); },true);
  document.addEventListener('dblclick',event=>{
    if (event.isTrusted && event.button===0 && !pinned && outside(event)) display('double');
  },true);
  document.addEventListener('keyup',event => { if (event.key === 'Shift') schedule(event); },true);
  document.addEventListener('keydown',event => { if (event.key === 'Escape') close(); },true);
  function reflow() { if (reposition) requestAnimationFrame(reposition); }
  window.addEventListener('scroll',reflow,true);
  window.addEventListener('resize',reflow);
  const [markName,studyMarkName]=Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>'h'+n.toString(36));
  let markStyle,markVersion=0;
  function clearMarks() {
    markVersion++;
    CSS.highlights?.delete(markName);
    CSS.highlights?.delete(studyMarkName);
    markStyle?.remove();
    markStyle=null;
  }
  async function refreshMarks() {
    clearMarks();
    if (!CSS.highlights || !document.body || !chrome.runtime?.id) return;
    const token=markVersion;
    const words=await send({type:'selection-words'}).catch(()=>null);
    if (token!==markVersion || !words?.fresh || !words.studying || !(words.fresh.length || words.studying.length)) return;
    const wanted=new Set(words.fresh), studying=new Set(words.studying), marks=new Highlight(), blue=new Highlight();
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    let node,remaining=500000, nodes=20000;
    while (remaining>0 && nodes-- && marks.size+blue.size<1500 && (node=walker.nextNode())) {
      const el=node.parentElement;
      if (!el || el.isContentEditable || el.closest('script,style,textarea,select,code,pre,[role="textbox"],[hidden]')) continue;
      const text=node.data.slice(0,remaining);
      remaining-=text.length;
      for (const match of text.matchAll(/\b[a-z]+(?:['’-][a-z]+)*\b/gi)) {
        const word=match[0].toLowerCase();
        const group=wanted.has(word)?marks:studying.has(word)?blue:null;
        if (!group) continue;
        const range=new Range();
        range.setStart(node,match.index);range.setEnd(node,match.index+match[0].length);
        group.add(range);
        if (marks.size+blue.size>=1500) break;
      }
    }
    if (!marks.size && !blue.size) return;
    markStyle=document.createElement('style');
    markStyle.textContent=`::highlight(${markName}){background-color:#fbbf2466;text-decoration:underline #d97706}
      ::highlight(${studyMarkName}){background-color:#60a5fa55;text-decoration:underline #2563eb}`;
    document.documentElement.append(markStyle);
    CSS.highlights.set(markName,marks);
    CSS.highlights.set(studyMarkName,blue);
  }
  refreshMarks();
  window.addEventListener('focus',refreshMarks);
  window.addEventListener('pageshow',event=>{if(event.persisted) refreshMarks();});
  window.addEventListener('pagehide',()=>{close();clearMarks();});
})();