function dictionaryKey(text) {
  return text.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
}

// A separate database keeps dictionary replacement independent of personal data.
function dictionaryTransaction(mode, operation) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('sui-offline-dictionary',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('dictionary');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      let tx, failure, result;
      try {
        tx=db.transaction('dictionary',mode);
        tx.oncomplete=()=>resolve(result?.result);
        tx.onabort=()=>reject(failure || tx.error || new Error('操作已取消。'));
        const abort=error=>{ failure=error; tx.abort(); };
        try { result=operation(tx.objectStore('dictionary'),abort); }
        catch (error) { abort(error); }
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
function dictionaryInfo() {
  return dictionaryTransaction('readonly',store=>store.get('meta'));
}
// Older imports use the empty namespace. Keep their keys in place.
function dictionaryCatalog() {
  return dictionaryTransaction('readonly',store=>{
    const catalog=store.get('catalog'), meta=store.get('meta'), answer={};
    meta.onsuccess=()=>{
      answer.result={items:catalog.result || (meta.result?[meta.result]:[]), current:meta.result};
    };
    return answer;
  });
}
function libraryPrefix(item) { return item?.prefix || ''; }
function clearLibrary(store,prefix) {
  for (const type of ['word:','zh:','pages:']) {
    const start=prefix+type;
    store.delete(IDBKeyRange.bound(start,start+'\uffff'));
  }
}
function updateLibrary(action,prefix) {
  return dictionaryTransaction('readwrite',(store,abort)=>{
    const catalog=store.get('catalog'), req=store.get('meta');
    req.onsuccess=()=>{
      if (!req.result) return abort(new Error('请先导入词库。'));
      const items=catalog.result || [req.result];
      const item=items.find(x=>libraryPrefix(x)===(prefix??libraryPrefix(req.result)));
      if (!item) return abort(new Error('词库已变更。'));
      if (action==='remove') {
        clearLibrary(store,libraryPrefix(item));
        items.splice(items.indexOf(item),1);
      } else if (action==='toggle') item.enabled=!item.enabled;
      else if (action==='select') item.enabled=true;
      const selected=action==='select'?item:items.find(x=>libraryPrefix(x)===libraryPrefix(req.result));
      const next=selected?.enabled?selected:items.find(x=>x.enabled)||selected||items[0];
      if (next) store.put(next,'meta'); else store.delete('meta');
      store.put(items,'catalog');
    };
  });
}
function toggleDictionary(prefix) { return updateLibrary('toggle',prefix); }
function wordLike(text) {
  const value=text.trim().replace(/[ \t]+/g,' ');
  return value.length<=100 && (/^[a-z]+(?:[-'’ ][a-z]+)*$/i.test(value) && value.split(' ').length<=4 || /^\p{Script=Han}{1,6}$/u.test(value));
}
function parseTerms(text) {
  const terms=new Map();
  if (text.length>100000) throw new Error('术语文本过长。');
  for (const [index,line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    const at=line.indexOf('='), key=dictionaryKey(line.slice(0,at)), value=line.slice(at+1).trim();
    if (at<=0 || !key || key.length>512 || !value || terms.has(key)) throw new Error(`第 ${index+1} 行格式错误或术语重复。`);
    terms.set(key,value);
    if (terms.size>1000) throw new Error('最多保存 1000 条术语。');
  }
  return terms;
}
function saveTerms(text) {
  const terms=parseTerms(text);
  return dictionaryTransaction('readwrite',store=>{
    store.delete(IDBKeyRange.bound('term:','term:\uffff'));
    for (const [key,value] of terms) store.put(value,'term:'+key);
    store.put(text,'terms');
  });
}
function exactDictionary(text) {
  const key=dictionaryKey(text);
  if (!key || key.length>512) throw new Error('请输入单词或短语（不超过 512 个字符）。');
  return dictionaryTransaction('readonly',(store,abort)=>{
    const term=store.get('term:'+key), meta=store.get('meta');
    const answer={};
    meta.onsuccess=()=>{
      if (term.result) {
        answer.result={from:'en',to:'zh',headword:key,pair:'本地专业术语',result:term.result,brief:term.result.slice(0,240)};
        return;
      }
      if (!meta.result) return abort(new Error('尚未导入词库，请前往设置 → 离线词典。'));
      if (!meta.result.enabled) return abort(new Error('词库已停用，请在设置中启用。'));
      const rows=store.get(libraryPrefix(meta.result)+'word:'+key);
      rows.onsuccess=()=>{
        if (!rows.result) return;
        const definitions=rows.result;
        const result=definitions.map((value,i)=>definitions.length>1?`${i+1}. ${value}`:value).join('\n\n');
        answer.result={from:'en',to:'zh',headword:key,pair:`离线词典 · ${definitions.length} 条释义`,result,
          brief:definitions[0].split('\n')[0].slice(0,240)};
      };
    };
    return answer;
  });
}

// Compare enabled libraries in one snapshot without changing the default.
function compareDefinitions(text) {
  const key=dictionaryKey(text);
  if (!key || key.length>512) throw new Error('请输入单词或短语。');
  return dictionaryTransaction('readonly',store=>{
    const term=store.get('term:'+key), catalog=store.get('catalog'), meta=store.get('meta'), answer={result:[]};
    term.onsuccess=()=>{if (term.result) answer.result.push({name:'专业术语',result:term.result});};
    meta.onsuccess=()=>{
      const items=catalog.result || (meta.result?[meta.result]:[]);
      for (const item of items.filter(x=>x.enabled)) {
        const entry={name:item.name,primary:libraryPrefix(item)===libraryPrefix(meta.result)};
        answer.result.push(entry);
        const rows=store.get(libraryPrefix(item)+'word:'+key);
        rows.onsuccess=()=>{entry.result=rows.result?.join('\n\n');};
      }
    };
    return answer;
  });
}

function baseForms(word) {
  if (!/^[a-z]+$/.test(word)) return [];
  const irregular=new Map(Object.entries({went:'go',gone:'go',did:'do',done:'do',was:'be',were:'be',been:'be',is:'be',are:'be',had:'have',has:'have',children:'child',men:'man',women:'woman',feet:'foot',teeth:'tooth',mice:'mouse',bought:'buy',brought:'bring',took:'take',taken:'take',saw:'see',seen:'see',wrote:'write',written:'write',ran:'run',made:'make',better:'good',best:'good'}));
  const forms=new Set([irregular.get(word)]);
  if (/i(es|ed)$/.test(word)) forms.add(word.slice(0,-3)+'y');
  if (/(ches|shes|sses|xes|zes|oes)$/.test(word)) forms.add(word.slice(0,-2));
  if (word.endsWith('s') && !word.endsWith('ss')) forms.add(word.slice(0,-1));
  const stem=word.replace(/(ing|ed|er|est)$/,'');
  if (stem!==word) {
    if (/([^aeiou])\1$/.test(stem)) forms.add(stem.slice(0,-1));
    if (stem.endsWith('i')) forms.add(stem.slice(0,-1)+'y');
    forms.add(stem);
    forms.add(stem+'e');
  }
  return [...forms].filter(value=>value && value.length>1);
}

function prefixWords(text) {
  const key=dictionaryKey(text);
  if (!key || key.length>512 || !/^[a-z]/.test(key)) return Promise.resolve([]);
  return dictionaryTransaction('readonly',store=>{
    const meta=store.get('meta'), answer={};
    meta.onsuccess=()=>{
      if (!meta.result?.enabled) { answer.result=[]; return; }
      const prefix=libraryPrefix(meta.result)+'word:', start=prefix+key;
      const words=store.getAllKeys(IDBKeyRange.bound(start,start+'\uffff'),9);
      words.onsuccess=()=>{
        answer.result=words.result.map(x=>x.slice(prefix.length)).filter(x=>x!==key).slice(0,8);
      };
    };
    return answer;
  });
}

// Bounded edit distance, including adjacent transpositions.
function spellingDistance(a,b,limit) {
  if (Math.abs(a.length-b.length)>limit) return limit+1;
  let prev=Array.from({length:b.length+1},(_,i)=>i), older;
  for(let i=1;i<=a.length;i++) {
    const row=[i];
    let min=i;
    for(let j=1;j<=b.length;j++) {
      let cost=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) cost=Math.min(cost,older[j-2]+1);
      row.push(cost);
      min=Math.min(min,cost);
    }
    if(min>limit) return limit+1;
    older=prev; prev=row;
  }
  return prev[b.length];
}
function spellingMatches(key,words) {
  const limit=key.length<6?1:2;
  const hits=[];
  for (const word of words) {
    if (Math.abs(word.length-key.length)>limit) continue;
    const distance=spellingDistance(key,word,limit);
    if (distance<=limit) hits.push({word,distance});
  }
  return hits.sort((a,b)=>a.distance-b.distance || Number(b.word[0]===key[0])-Number(a.word[0]===key[0]) || a.word.localeCompare(b.word)).slice(0,6).map(x=>x.word);
}

// Read packed strings instead of materializing a separate IDB record per word.
async function packedCandidates(info,key,zh,signal) {
  const prefix=libraryPrefix(info)+'pages:';
  const limit=key.length<6?1:2;
  const lengths=Array.from({length:2*limit+1},(_,i)=>key.length-limit+i);
  const pages=await dictionaryTransaction('readonly',(store,abort)=>{
    const meta=store.get('meta');
    const requests=zh?[store.getAll(IDBKeyRange.bound(prefix+'zh:',prefix+'zh:\uffff'))]:
      lengths.map(n=>store.get(prefix+n));
    const answer={};
    requests.at(-1).onsuccess=()=>{
      if (!meta.result?.enabled || meta.result.at!==info.at || libraryPrefix(meta.result)!==libraryPrefix(info))
        return abort(new Error('词库已变更，请重新查询。'));
      answer.result=zh?requests[0].result:requests.map(r=>r.result).filter(Boolean);
    };
    return answer;
  });
  signal?.throwIfAborted();
  if (!zh) return spellingMatches(key,pages.flatMap(page=>JSON.parse(page)));
  const hits=[];
  for (const page of pages) {
    if (!page.includes(key)) continue;
    for (const [word,content] of JSON.parse(page)) {
      const pos=content.indexOf(key);
      if (pos>=0) hits.push({word,pos,rank:content===key?0:pos===0?1:2});
    }
  }
  return rankChinese(hits);
}
function rankChinese(hits) {
  return hits.sort((a,b)=>a.rank-b.rank || a.pos-b.pos || a.word.length-b.word.length || (a.word<b.word?-1:a.word>b.word?1:0)).slice(0,20).map(x=>x.word);
}
// Legacy dictionaries work without reimporting.
async function dictionaryCandidates(key,zh,signal) {
  const hits=[];
  const info=await dictionaryInfo();
  if (info?.packed) return packedCandidates(info,key,zh,signal);
  const indexed=zh && info?.searchIndex;
  const prefix=libraryPrefix(info)+(indexed?'zh:':'word:');
  let after='';
  do {
    signal?.throwIfAborted();
    const page=await dictionaryTransaction('readonly',(store,abort)=>{
      const meta=store.get('meta');
      const range=IDBKeyRange.bound(after||prefix,prefix+'\uffff',!!after);
      const keys=store.getAllKeys(range,zh?1000:8000);
      const values=zh?store.getAll(range,1000):null;
      const answer={};
      (values||keys).onsuccess=()=>{
        if(!meta.result?.enabled || meta.result.at!==info?.at || libraryPrefix(meta.result)!==libraryPrefix(info)) return abort(new Error('词库已变更，请重新查询。'));
        answer.result={keys:keys.result,values:values?.result};
      };
      return answer;
    });
    if(!page.keys.length) break;
    after=page.keys.at(-1);
    if(!zh) { for(const k of page.keys) hits.push(k.slice(prefix.length)); continue; }
    page.keys.forEach((k,i)=>{
      const content=indexed?page.values[i]:page.values[i].join('\n');
      const pos=content.indexOf(key);
      if(pos<0) return;
      const word=k.slice(prefix.length);
      const rank=content===key?0:pos===0?1:2;
      hits.push({word,rank,pos});
    });
  } while(after);
  if(!zh) return spellingMatches(key,hits);
  return rankChinese(hits);
}
// Optional local helper. Keep normal lookup usable on machines without a host.
let wordQueue=Promise.resolve(), wordPort, wordIdle, wordDrop;
function nativeWords(word,signal) {
  const call=()=>new Promise(resolve=>{
    if(signal?.aborted)return resolve(null);
    clearTimeout(wordIdle);
    if(wordDrop && wordPort){wordPort.onDisconnect.removeListener(wordDrop);wordDrop=null;}
    const port=wordPort ||= chrome.runtime.connectNative('com.suishouyi.ct2');
    const timeout=setTimeout(fail,12000);
    function fail(){ void chrome.runtime.lastError; finish(null); }
    function finish(reply){
      clearTimeout(timeout);
      port.onMessage.removeListener(finish);
      port.onDisconnect.removeListener(fail);
      signal?.removeEventListener('abort',fail);
      if(!reply || reply.error){wordPort=null;wordDrop=null;port.disconnect();resolve(null);return;}
      wordDrop=()=>{void chrome.runtime.lastError;if(wordPort===port){clearTimeout(wordIdle);wordPort=null;wordDrop=null;}};
      port.onDisconnect.addListener(wordDrop);
      wordIdle=setTimeout(()=>{port.onDisconnect.removeListener(wordDrop);if(wordPort===port){wordPort=null;wordDrop=null;}port.disconnect();},30000);
      resolve(reply);
    }
    port.onMessage.addListener(finish);
    port.onDisconnect.addListener(fail);
    signal?.addEventListener('abort',fail,{once:true});
    try {port.postMessage({action:'words',word});} catch {fail();}
  });
  wordQueue=wordQueue.then(call).catch(()=>null);
  return wordQueue;
}
async function queryDictionary(text,signal) {
  const key=dictionaryKey(text);
  const exact=await exactDictionary(key);
  if(exact) return exact;
  let assist;
  if (/^[a-z]{2,32}$/.test(key) && globalThis.chrome?.runtime?.connectNative &&
      (await chrome.storage.local.get({wordAssist:false})).wordAssist) {
    assist=await nativeWords(key,signal);
    signal?.throwIfAborted();
  }
  const forms=new Set(baseForms(key));
  if(assist?.lemma && assist.lemma!==key)forms.add(assist.lemma);
  for(const candidate of forms) {
    signal?.throwIfAborted();
    const found=await exactDictionary(candidate);
    if(found) return {...found,pair:`词形还原 → ${candidate}`};
  }
  const reverse=/\p{Script=Han}/u.test(key);
  if(!reverse && !/^[a-z]{3,32}$/.test(key)) return;
  const choices=await dictionaryCandidates(key,reverse,signal);
  for(const word of assist?.suggestions || []) {
    signal?.throwIfAborted();
    if(choices.length>=10)break;
    if(!choices.includes(word) && await exactDictionary(word))choices.push(word);
  }
  if(choices.length) return {choices,reverse,pair:reverse?'中文反查 · 最多 20 项':'未命中 · 你是不是想查'};
}