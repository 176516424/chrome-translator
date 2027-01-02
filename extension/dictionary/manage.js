(() => {
  const get=id=>document.getElementById(id);
  const file=get('dictFile'), progress=get('dictProgress'), status=get('dictStatus');
  const list=get('dictList');
  const terms=get('terms'), save=get('saveTerms'), notice=get('termsNotice');
  terms.disabled=true;
  dictionaryTransaction('readonly',store=>store.get('terms')).then(value=>{
    terms.value=value||'';
    terms.disabled=save.disabled=false;
  }).catch(()=>{notice.textContent='无法读取术语。';});
  terms.oninput=()=>{notice.textContent='有未保存的术语';};
  save.onclick=async()=>{
    save.disabled=terms.disabled=true;
    try {
      await saveTerms(terms.value);
      notice.textContent='已保存。';
    } catch (error) {notice.textContent=error.message;}
    finally {save.disabled=terms.disabled=false;}
  };
  let current, busy=false, mode, snapshot, selected;
  function lock(value) {
    busy=value;
    get('dictAdd').disabled=busy;
    list.disabled=get('dictImport').disabled=busy || !current;
    get('dictDefault').disabled=busy || !current?.enabled || libraryPrefix(current)===selected;
    get('dictRemove').disabled=get('dictToggle').disabled=busy || !current;
  }
  async function refresh(preferred) {
    try {
      const catalog=await dictionaryCatalog();
      snapshot=JSON.stringify(catalog);
      selected=libraryPrefix(catalog.current);
      current=catalog.items.find(item=>libraryPrefix(item)===preferred) || catalog.current;
      list.replaceChildren(...catalog.items.map((item,i)=>new Option(
        `${i+1}. ${item.name}${!item.enabled?'（停用）':libraryPrefix(item)===selected?'（默认）':''}`,libraryPrefix(item))));
      list.value=libraryPrefix(current);
      get('dictInfo').textContent=current ? `${current.name} · ${current.enabled?'已启用':'已停用'} · ${current.count.toLocaleString()} 条 · ${current.words.toLocaleString()} 个词头 · ${(current.bytes/1048576).toFixed(1)} MiB · 跳过 ${current.skipped} 条` : '尚未导入词库';
      get('dictToggle').textContent=current?.enabled?'停用':'启用';
    } catch { status.textContent='无法读取浏览器词库，请检查本地存储。'; }
    finally { lock(false); }
  }
  async function run(operation) {
    if (busy) return;
    lock(true);
    status.textContent='处理中…';
    try {
      await navigator.locks.request('sui-dictionary-management',{ifAvailable:true},async token=>{
        if (!token) throw new Error('其他窗口正在管理词库。');
        if (JSON.stringify(await dictionaryCatalog())!==snapshot) throw new Error('词库已变更，请确认后重试。');
        await operation();
      });
      status.textContent='操作完成。';
    } catch (error) { status.textContent=error.message; }
    finally { progress.hidden=true; await refresh(list.value); }
  }
  list.onchange=()=>{ lock(true); refresh(list.value); };
  get('dictAdd').onclick=()=>{ mode='add'; file.click(); };
  get('dictImport').onclick=()=>{ mode='replace'; file.click(); };
  file.onchange=()=>{
    const source=file.files[0];
    file.value='';
    if (!source || (mode==='replace' && !confirm(`成功导入后会替换 ${current.name}，继续吗？`))) return;
    run(()=>new Promise((resolve,reject)=>{
      const worker=new Worker(globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL('dictionary/importer.js') : '../dictionary/importer.js');
      progress.hidden=false;
      progress.value=0;
      worker.onerror=()=>{ worker.terminate(); reject(new Error('导入进程异常，请检查文件。')); };
      worker.onmessage=({data})=>{
        if (data.progress!==undefined) {
          progress.value=data.progress;
          status.textContent=`${data.progress<60?'读取词条':'建立索引'} · ${data.progress}%`;
          return;
        }
        worker.terminate();
        if (data.done) resolve(); else reject(new Error(data.error));
      };
      worker.postMessage({file:source,mode,target:list.value});
    }));
  };
  get('dictDefault').onclick=()=>run(()=>updateLibrary('select',list.value));
  get('dictToggle').onclick=()=>run(()=>toggleDictionary(list.value));
  get('dictRemove').onclick=()=>{
    if (confirm(`移除 ${current.name}？原文件和收藏不受影响。`)) run(()=>updateLibrary('remove',list.value));
  };
  window.addEventListener('beforeunload',event=>{ if (busy) {event.preventDefault();event.returnValue=true;} });
  lock(true);
  refresh();
})();