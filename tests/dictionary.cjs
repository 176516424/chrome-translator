// A loopback-only fixture for testing the real Chrome worker and IndexedDB.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sui-lookup-'));
// Two synthetic entries, a split HTML record and an alias.
function fixture(encrypted=false) {
  const join=(...parts)=>Buffer.concat(parts);
  const num=(n,size=8,little=false)=>{
    const b=Buffer.alloc(size);
    if (size===8) b.writeBigUInt64BE(BigInt(n));
    else if (little) b.writeUIntLE(n,0,size); else b.writeUIntBE(n,0,size);
    return b;
  };
  const sum=(data,little=false)=>{
    let a=1,b=0;
    for (const v of data) {a=(a+v)%65521;b=(a+b)%65521;}
    return num(b*65536+a,4,little);
  };
  const block=data=>join(num(2,4,true),sum(data),require('node:zlib').deflateSync(data));
  const header=Buffer.from(`<Dictionary GeneratedByEngineVersion="2.0" Encoding="UTF-8" Encrypted="${Number(encrypted)}"/>\0`,'utf16le');
  const first=Buffer.from('<script>bad()</script><b>测试</b>&amp;OK\0');
  const keys=join(num(0),Buffer.from('test\0'),num(first.length),Buffer.from('tests\0'));
  const kb=block(keys);
  const info=join(num(2),num(4,2),Buffer.from('test\0'),num(5,2),Buffer.from('tests\0'),num(kb.length),num(keys.length));
  const ib=block(info), numbers=join(num(1),num(2),num(info.length),num(ib.length),num(kb.length));
  const records=[first.subarray(0,9),join(first.subarray(9),Buffer.from('@@@LINK=test\0'))];
  const blocks=records.map(block), body=join(...blocks);
  return [...join(num(header.length,4),header,sum(header,true),numbers,sum(numbers),ib,kb,num(2),num(2),num(32),num(body.length),
    ...blocks.map((b,i)=>join(num(b.length),num(records[i].length))),body)];
}
const page=`<!doctype html><meta charset="utf-8"><script src="/database.js"></script><script src="/grammar.js"></script>
<body><script>
function load(text,mode='replace',target) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('/importer.js');
    worker.onerror=()=>reject(Error('worker error'));
    worker.onmessage=({data})=>{
      if (data.progress!==undefined) return;
      worker.terminate();
      data.done?resolve():reject(Error(data.error));
    };
    worker.postMessage({file:new File([text],typeof text==='string'?'fixture.csv':'fixture.mdx'),mode,target});
  });
}
async function check(){
  const header='word,definition\\n';
  await saveTerms('Word0 = 自定义\\nservice account = 服务账号');
  if ((await queryDictionary('SERVICE   ACCOUNT')).result!=='服务账号') throw Error('standalone glossary');
  await load(header+Array.from({length:1600},(_,i)=>'word'+i+',value'+i).join('\\n')+'\\nWORD0,extra');
  if ((await queryDictionary('word0')).result!=='自定义' || (await compareDefinitions('word0')).length!==2) throw Error('glossary priority');
  await saveTerms('');
  if ((await dictionaryInfo()).words!==1600 || !(await queryDictionary(' Word0 ')).result.includes('extra')) throw Error('batch');
  try {await load('bad,csv');throw Error('invalid accepted');} catch(e){if(!e.message.includes('UTF-8'))throw e;}
  if (!(await queryDictionary('word1599'))) throw Error('preservation');
  await load(header+'certificate,证书\\ncertify,认证\\nrun,跑\\nwent,去了\\ngo,去\\nsecure,安全证书\\ninvestigate,调查');
  if (!(await prefixWords('CERT')).includes('certificate')) throw Error('prefix');
  if ((await queryDictionary('went')).headword!=='went') throw Error('exact first');
  if ((await queryDictionary('running')).headword!=='run') throw Error('stem');
  if ((await queryDictionary('investigating')).headword!=='investigate') throw Error('stem e');
  if ((await queryDictionary('certifcate')).choices[0]!=='certificate') throw Error('spelling');
  if ((await queryDictionary('证书')).choices.join(',')!=='certificate,secure') throw Error('reverse');
  await toggleDictionary();
  try {await queryDictionary('word0');throw Error('disabled lookup');} catch(e){if(!e.message.includes('停用'))throw e;}
  await load(header+'new,entry');
  if (await queryDictionary('word0') || (await queryDictionary('new')).brief!=='entry') throw Error('replacement');
  const first=(await dictionaryInfo()).prefix;
  await load(header+'new,第二库\\nnewer,新','add');
  const second=(await dictionaryCatalog()).items[1].prefix;
  const comparison=await compareDefinitions(' NEW ');
  if (comparison.length!==2 || !comparison[0].primary || comparison[0].result!=='entry' || comparison[1].result!=='第二库') throw Error('compare');
  if ((await queryDictionary('new')).brief!=='entry') throw Error('default changed');
  await updateLibrary('select',second);
  if ((await queryDictionary('new')).brief!=='第二库' || !(await prefixWords('ne')).includes('newer')) throw Error('switch');
  await load(header+'old,旧','replace',first);
  if ((await queryDictionary('new')).brief!=='第二库') throw Error('inactive replacement');
  await toggleDictionary(second);
  if ((await compareDefinitions('new')).length!==1) throw Error('disabled comparison');
  if ((await queryDictionary('old')).brief!=='旧' || await queryDictionary('new')) throw Error('fallback');
  await updateLibrary('remove',second);
  await updateLibrary('remove',first);
  if (await dictionaryInfo()) throw Error('clear');
  await dictionaryTransaction('readwrite',s=>{
    s.delete('catalog');
    s.put({name:'legacy',enabled:true,at:1},'meta');
    s.put(['原词库'],'word:legacy');
  });
  await load(header+'new,新','add');
  if ((await queryDictionary('legacy')).brief!=='原词库') throw Error('legacy');
  await updateLibrary('remove','');
  if ((await queryDictionary('new')).brief!=='新') throw Error('legacy removal');
  await load(header+'robot,noun 机器人\\ninspect,verb 检查\\nvalve,noun 阀门');
  const index=await grammarIndex(['robot','inspects','valves']);
  const analysis=analyzeEnglish('The robot inspects valves.',index);
  if (analysis.pattern!=='S + V + O' || analysis.tokens[2].lemma!=='inspect' || analysis.tokens[3].pos!=='名词') throw Error('grammar index');
  const mdx=new Uint8Array(${JSON.stringify(fixture())});
  await load(mdx);
  if ((await exactDictionary('tests'))?.brief!=='测试&OK') throw Error('MDX alias');
  mdx[0]=255;
  for (const invalid of [mdx,new Uint8Array(${JSON.stringify(fixture(true))})]) {
    let rejected=false;
    try {await load(invalid);} catch(e){rejected=e.message.includes('MDX');}
    if (!rejected || (await exactDictionary('test'))?.brief!=='测试&OK') throw Error('MDX preservation');
  }
  if (${process.argv.includes('--benchmark')}) {
    const lines=Array.from({length:92667},(_,i)=>'word'+(i%68584)+',"'+('example '.repeat(34))+(i<40784?'\\n':' ')+(i<67357?'中文释义':'description')+'"');
    const text=header+'certificate,证书\\n'+lines.slice(1).join('\\n');
    const stats={bytes:new Blob([text]).size};
    async function measure(name,fn) {
      const start=performance.now(), value=await fn();
      stats[name]=Math.round(performance.now()-start);
      return value;
    }
    await measure('importMs',()=>load(text));
    const info=await dictionaryInfo();
    if (info.count!==92667 || info.words!==68585) throw Error('benchmark count');
    if (!(await measure('exactMs',()=>queryDictionary('certificate')))?.brief) throw Error('exact');
    if (!(await measure('prefixMs',()=>prefixWords('cert'))).length) throw Error('prefix');
    if (!(await measure('spellingMs',()=>queryDictionary('certifcate')))?.choices) throw Error('spelling');
    if (!(await measure('reverseMs',()=>queryDictionary('证书')))?.choices) throw Error('reverse');
    await fetch('/stats?'+encodeURIComponent(JSON.stringify(stats)));
  }
}
check().then(()=>fetch('/pass'),error=>fetch('/fail?'+encodeURIComponent(error.message)));
</script><img src="/wait">`;
let waiting,report;
function finish(){if(waiting && report)waiting.end();}
const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/stats?')) {console.log(decodeURIComponent(req.url.slice(7)));return res.end();}
  if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(page);}
  if(req.url==='/wait'){waiting=res;return finish();}
  if(req.url==='/pass'||req.url.startsWith('/fail?')){
    report=decodeURIComponent(req.url);res.end();return finish();
  }
  if(req.url==='/grammar.js'){
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(fs.readFileSync(path.join(__dirname,'../extension/shared/grammar.js')));
  }
  if(['/database.js','/csv.js','/mdx.js','/importer.js'].includes(req.url)){
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(fs.readFileSync(path.join(__dirname,'../extension/dictionary',req.url.slice(1))));
  }
  res.writeHead(404).end();
});
server.listen(0,'127.0.0.1',()=>{
  execFile(chrome,['--headless','--no-first-run','--disable-background-networking','--disable-sync','--user-data-dir='+temp,'--dump-dom',`http://127.0.0.1:${server.address().port}/`],{timeout:90000},error=>{
    server.close();server.closeAllConnections();
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});
    console.log('Chrome Worker + IndexedDB:',report || error?.code || 'no result');
    if (error || report!=='/pass') process.exitCode=1;
  });
});