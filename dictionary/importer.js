importScripts('database.js','csv.js','mdx.js');

async function readCsv(file) {
  const csv=dictionaryParser();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0;
  for await (const chunk of file.stream()) {
    csv.push(decoder.decode(chunk,{stream:true}));
    bytes+=chunk.length;
    postMessage({progress:Math.floor(60*bytes/file.size)});
  }
  csv.push(decoder.decode());
  return csv.finish();
}
async function importDictionary(file,mode='replace',target) {
  if (!file.size || file.size>64*1024*1024) throw new Error('请选择不超过 64 MiB 的非空 CSV 或 MDX 文件。');
  const {entries,count,skipped}=await (/\.mdx$/i.test(file.name)?readMdx(file):readCsv(file));
  const meta={name:file.name,bytes:file.size,count,skipped,words:entries.size,enabled:true,at:Date.now(),packed:true};
  const lengths=new Map();
  // Queue batches from IDB callbacks, keeping the entire replacement atomic.
  await dictionaryTransaction('readwrite',(store,abort)=>{
    const catalog=store.get('catalog'), current=store.get('meta');
    const iterator=entries.entries();
    let items;
    let written=0;
    function batch() {
      try {
        let request;
        const page=[];
        for (let i=0;i<750;i++) {
          const next=iterator.next();
          if (next.done) break;
          const [key,definitions]=next.value;
          const chinese=definitions.join('\n').match(/\p{Script=Han}+/gu);
          if (chinese) page.push([key,chinese.join('\n')]);
          if (key.length<=34) {
            if (!lengths.has(key.length)) lengths.set(key.length,[]);
            lengths.get(key.length).push(key);
          }
          request=store.put(definitions,meta.prefix+'word:'+key);
          written++;
        }
        if (page.length) store.put(JSON.stringify(page),meta.prefix+'pages:zh:'+written);
        if (written===meta.words) {
          for (const [n,words] of lengths) store.put(JSON.stringify(words.sort()),meta.prefix+'pages:'+n);
          store.put(items,'catalog');
          if (!current.result?.enabled || libraryPrefix(current.result)===meta.prefix) store.put(meta,'meta');
          return;
        }
        postMessage({progress:60+Math.floor(39*written/meta.words)});
        request.onsuccess=batch;
      } catch (error) { abort(error); }
    }
    current.onsuccess=()=>{
      items=catalog.result || (current.result?[current.result]:[]);
      if (mode==='add' || !items.length) {
        meta.prefix=crypto.randomUUID()+':';
        items.push(meta);
      } else {
        meta.prefix=target??libraryPrefix(current.result);
        const index=items.findIndex(item=>libraryPrefix(item)===meta.prefix);
        if (index<0) return abort(new Error('词库已变更，请重试。'));
        clearLibrary(store,meta.prefix);
        items[index]=meta;
      }
      batch();
    };
  });
  postMessage({done:true});
}
self.onmessage=({data})=>importDictionary(data.file??data,data.mode,data.target).catch(error=>postMessage({error:
  error.name==='QuotaExceededError'?'浏览器本地存储空间不足。':error.message}));