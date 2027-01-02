// Top-frame, user-started reading session. Keep page text in memory only.
(() => {
  if (globalThis.__suiPageReader) return;
  globalThis.__suiPageReader=true;
  const send=message=>chrome.runtime.sendMessage(message);
  const prefKey='readerMode:'+location.origin;
  const modes=['双语','原文','译文'];
  const selector='p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,dd,dt,article,div';
  const skip='nav,header,footer,aside,form,button,textarea,input,select,script,style,noscript,pre,code,kbd,samp,svg,math,iframe,dialog,[role="navigation"],[role="menu"],[role="textbox"],[role="button"],[contenteditable],[hidden],[aria-hidden="true"],[translate="no"],.notranslate';
  const blockSkip='nav,header,footer,aside,form,button,textarea,input,select,script,style,noscript,pre,svg,math,iframe,dialog,[role="navigation"],[role="menu"],[role="textbox"],[role="button"],[contenteditable],[hidden],[aria-hidden="true"],[translate="no"],.notranslate';
  let session,epoch=0;
  const cache=new Map();
  function extractProtected(el) {
    if (!el.querySelector('code,kbd,samp')) return {sourceText:el.innerText.trim(),codeTokens:[]};
    const codeTokens=[];
    let buf='';
    const walk=node=>{
      if (node.nodeType===3) {buf+=node.nodeValue;return;}
      if (node.nodeType!==1) return;
      if (node.matches('code,kbd,samp')) {
        const raw=node.textContent;
        if (raw) {buf+=`[[CODE${codeTokens.length}]]`;codeTokens.push(raw);}
        return;
      }
      if (node.tagName==='BR') {buf+='\n';return;}
      for (const child of node.childNodes) walk(child);
    };
    walk(el);
    return {sourceText:buf.replace(/\r/g,'').replace(/[ \t]+/g,' ').trim(),codeTokens};
  }
  function restoreProtected(text,tokens) {
    if (!tokens.length) return text;
    return text.replace(/\[\[\s*CODE\s*(\d+)\s*\]\]/gi,(_,idx)=>tokens[Number(idx)] ?? '');
  }
  function collect() {
    const rows=[];
    let chars=0,scanned=0,limited=false;
    for (const el of document.body.querySelectorAll(selector)) {
      if (++scanned>10000 || rows.length>=400) {limited=true;break;}
      if (!(el instanceof HTMLElement) || el.isContentEditable || el.closest(skip+',a') || el.shadowRoot ||
          el.querySelector(selector+','+blockSkip+',video,audio,canvas,table,ul,ol,section') ||
          !el.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
      const text=el.innerText.trim();
      if (!/\p{L}/u.test(text) || (el.matches('div') && text.length<24)) continue;
      if (text.length>12000 || chars+text.length>180000) {limited=true;continue;}
      if (el.querySelector('a')?.innerText.trim()===text) continue;
      const {sourceText,codeTokens}=extractProtected(el);
      chars+=text.length;
      rows.push({el,text,sourceText,codeTokens,index:rows.length});
    }
    return {rows,chars,limited};
  }
  function restore(row) {
    if (!row.hiddenByUs) return;
    if (row.el.style.display==='none') {
      if (row.display) row.el.style.setProperty('display',row.display,row.priority);
      else row.el.style.removeProperty('display');
    }
    row.hiddenByUs=false;
  }
  function paint(row,mode) {
    if (!row.host) return;
    row.host.style.setProperty('display',mode==='原文'?'none':'block','important');
    if (mode!=='译文') restore(row);
    else if (!row.hiddenByUs && row.host.isConnected) {
      row.display=row.el.style.display;
      row.priority=row.el.style.getPropertyPriority('display');
      row.el.style.setProperty('display','none','important');
      row.hiddenByUs=true;
    }
  }
  function close() {
    epoch++;
    if (!session) return;
    session.controller.abort();
    session.observer.disconnect();
    session.viewportObserver?.disconnect();
    for (const row of session.rows) {restore(row);row.host?.remove();}
    session.toolbar.remove();
    session=null;
  }
  function insert(row,result,mode) {
    if (!result.trim() || result.trim()===row.text || !row.el.isConnected || row.el.innerText.trim()!==row.text) return;
    const host=document.createElement('span');
    host.setAttribute('translate','no');
    host.style.cssText='all:initial!important;display:block!important;margin:5px 0 14px!important';
    const text=document.createElement('div');
    text.dir='auto';
    text.style.cssText='font:16px/1.75 system-ui,sans-serif;color:#163c58;background:#eef7fc;border-inline-start:3px solid #0d9488;padding:7px 12px;border-radius:5px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text';
    text.textContent=result;
    host.attachShadow({mode:'closed'}).append(text);
    row.el.after(host);
    row.host=host;
    paint(row,mode);
  }
  async function translate(text,prefs,ui) {
    const key=JSON.stringify([prefs.engine,prefs.source,prefs.target,text]);
    if (cache.has(key)) return cache.get(key);
    const {signal}=ui;
    signal.throwIfAborted();
    let result;
    if (prefs.engine==='web' || prefs.engine==='ct2' || prefs.engine==='llm') {
      const requestId=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      const abort=()=>send({type:'selection-cancel',requestId}).catch(()=>{});
      signal.addEventListener('abort',abort,{once:true});
      try {
        const reply=await send({type:prefs.engine==='ct2'?'selection-ct2':prefs.engine==='llm'?'selection-llm':'selection-web',page:true,text,requestId,source:prefs.source,target:prefs.target});
        if (!reply?.record) throw new Error(reply?.error || '网页翻译失败。');
        result=reply.record.result;
      } finally {signal.removeEventListener('abort',abort);}
    } else result=(await translateNative(text,prefs.source,prefs.target,ui)).result;
    signal.throwIfAborted();
    if (cache.size>=200) cache.delete(cache.keys().next().value);
    cache.set(key,result);
    return result;
  }
  async function open() {
    if (session) return true;
    const token=++epoch;
    const [prefs,saved]=await Promise.all([send({type:'selection-config'}),chrome.storage.local.get(prefKey)]);
    if (token!==epoch || !prefs?.granted || !document.body || document.designMode==='on') return false;
    const {rows,chars,limited}=collect();
    const controller=new AbortController(), {signal}=controller;
    const toolbar=document.createElement('div');
    toolbar.style.cssText='all:initial!important;position:fixed!important;display:block!important;bottom:18px!important;right:16px!important;z-index:2147483647!important';
    const root=toolbar.attachShadow({mode:'closed'});
    function add(tag,value='') {
      const el=document.createElement(tag);el.textContent=value;root.append(el);return el;
    }
    add('style',`section{font:14px/1.5 system-ui,sans-serif;color:#e2e8f0;background:#13243b;padding:12px;border:1px solid #64748b;border-radius:16px;box-shadow:0 8px 32px #02061742;width:min(400px,calc(100vw - 65px));display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      b{color:#99f6e4;margin-right:auto}small{width:100%;overflow-wrap:anywhere}button{font:inherit;cursor:pointer;border:none;padding:6px 9px;border-radius:8px;color:white;background:#334155}button[aria-pressed=true],button.start{background:#0f766e}button:disabled{opacity:.5}[hidden]{display:none}`);
    const bar=add('section');bar.setAttribute('aria-label','随手译整页阅读');
    function control(tag,label) {const el=document.createElement(tag);el.textContent=label;bar.append(el);return el;}
    function button(label,action) {
      const el=control('button',label);
      el.onclick=event=>{if (event.isTrusted) return action();};
      return el;
    }
    control('b','随手译 · 整页阅读');
    let mode=modes.includes(saved[prefKey])?saved[prefKey]:'双语';
    const options=modes.map(value=>button(value,()=>{
      mode=value;
      options.forEach(el=>el.setAttribute('aria-pressed',String(el.textContent===mode)));
      for (const row of rows) paint(row,mode);
      chrome.storage.local.set({[prefKey]:mode}).catch(()=>{note.textContent='本站显示偏好未保存。';});
    }));
    options.forEach(el=>el.setAttribute('aria-pressed',String(el.textContent===mode)));
    button('关闭',close);
    const note=control('small',`${rows.length} 段 · ${chars} 字符${limited?' · 已限制范围':''}。`+
      (prefs.engine==='web'?'开始会将正文分段发送至 Google。':prefs.engine==='ct2'?'使用本机离线中英模型。':prefs.engine==='llm'?'使用已配置的本地/自定义 AI 接口。':'仅使用 Chrome 本地翻译。'));
    note.setAttribute('role','status');
    const ui={signal,status:s=>note.textContent=s,append(){},render(){},confirm(name,create){
      note.textContent=`${name}需要下载模型`;
      return new Promise((resolve,reject)=>{
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
        const download=button('下载并继续',()=>{download.remove();try {resolve(create());}catch(error){reject(error);}});
      });
    }};
    const start=button(prefs.engine==='web'?'发送至 Google 并翻译':'开始本地翻译',async()=>{
      start.disabled=true;
      const rowMap=new Map(rows.map(r=>[r.el,r]));
      const pending=[];
      let draining=false,done=0;
      const enqueue=row=>{
        if (!row || row.queued || row.done || !row.el.isConnected) return;
        row.queued=true;
        pending.push(row);
        pending.sort((a,b)=>a.index-b.index);
      };
      const drain=async()=>{
        if (draining) return;
        draining=true;
        try {
          while (pending.length) {
            signal.throwIfAborted();
            const row=pending.shift();
            if (!row.el.isConnected || row.el.innerText.trim()!==row.text) continue;
            note.textContent=`翻译中 · 已完成 ${done} / 共 ${rows.length} 段`;
            const rawResult=await translate(row.sourceText,prefs,ui);
            signal.throwIfAborted();
            insert(row,restoreProtected(rawResult,row.codeTokens),mode);
            row.done=true;
            done++;
          }
          note.textContent=done<rows.length
            ? `已翻译当前视野 ${done} / ${rows.length} 段 · 向下滚动自动继续`
            : `已处理 ${done} / ${rows.length} 段${limited?' · 页面较长，部分内容已跳过':''}`;
        } catch (error) {if (!signal.aborted) note.textContent=`已处理 ${done} 段 · ${error.message}`;}
        finally {draining=false;}
      };
      try {
        const live=await send({type:'selection-config'});
        if (!live?.granted || ['engine','source','target'].some(k=>live[k]!==prefs[k])) throw new Error('设置已变化，请关闭后重开。');
        const margin=400;
        const viewportObserver=typeof IntersectionObserver==='function'
          ? new IntersectionObserver(entries=>{
              if (signal.aborted) return;
              let added=false;
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const row=rowMap.get(entry.target);
                viewportObserver.unobserve(entry.target);
                if (row && !row.queued && !row.done) {enqueue(row);added=true;}
              }
              if (added) void drain();
            },{rootMargin:`${margin}px 0px`})
          : null;
        if (session) session.viewportObserver=viewportObserver;
        const scanVisible=(startDrain=true)=>{
          if (signal.aborted) return;
          const viewHeight=window.innerHeight||800;
          let added=false;
          for (const row of rows) {
            if (row.queued || row.done || !row.el.isConnected) continue;
            const rect=row.el.getBoundingClientRect();
            if (!viewportObserver || (rect.bottom>=-margin && rect.top<=viewHeight+margin)) {
              viewportObserver?.unobserve(row.el);
              enqueue(row);
              added=true;
            }
          }
          if (added && startDrain) void drain();
        };
        scanVisible(false);
        if (viewportObserver) for (const row of rows) if (!row.queued && !row.done) viewportObserver.observe(row.el);
        window.addEventListener('scroll',()=>scanVisible(true),{passive:true,signal});
        window.addEventListener('resize',()=>scanVisible(true),{passive:true,signal});
        await drain();
      } catch (error) {if (!signal.aborted) note.textContent=`已处理 ${done} 段 · ${error.message}`;}
      finally {start.hidden=true;}
    });
    start.className='start';start.disabled=!rows.length;
    document.documentElement.append(toolbar);
    const observer=new MutationObserver(()=>{
      if (signal.aborted) return;
      if (!toolbar.isConnected) return close();
      for (const row of rows) if (row.host && (!row.host.isConnected || !row.el.isConnected || row.host.previousElementSibling!==row.el || row.el.textContent!==row.content)) {
        restore(row);row.host.remove();row.host=null;
      }
    });
    for (const row of rows) row.content=row.el.textContent;
    observer.observe(document.documentElement,{childList:true,characterData:true,subtree:true});
    session={toolbar,controller,rows,observer,viewportObserver:null};
    return true;
  }
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if (msg.type!=='page-reader' || sender.id!==chrome.runtime.id || msg.origin!==location.origin) return;
    open().then(opened=>reply({opened}),()=>reply({opened:false}));
    return true;
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && ['selection','source','target','engine','exclusions','localSites'].some(k=>k in changes)) {close();cache.clear();}
  });
  window.addEventListener('pagehide',()=>{close();cache.clear();});
})();