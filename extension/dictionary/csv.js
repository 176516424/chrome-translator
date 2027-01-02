// Streaming CSV parser: quotes, escaped quotes and CRLF may straddle chunks.
function dictionaryParser() {
  const entries=new Map();
  let row=[], field='', quoted=false, afterQuote=false, cr=false, header=false, count=0, skipped=0;
  function finishField() {
    row.push(field.trim());
    field=''; afterQuote=false;
    if (row.length>2) throw new Error(`第 ${count+skipped+2} 条附近列数过多，请检查 CSV 引号。`);
  }
  function finishRow() {
    finishField();
    const fields=row;
    row=[];
    if (fields.length===1 && !fields[0]) return;
    if (!header) {
      if (fields.map(x=>x.toLowerCase()).join(',')!=='word,definition' || fields.length!==2) throw new Error('请使用 UTF-8 CSV，首行应为 word,definition。');
      header=true;
      return;
    }
    if (fields.length!==2) throw new Error(`第 ${count+skipped+2} 条附近缺少释义列。`);
    const key=dictionaryKey(fields[0]);
    if (!key || !fields[1]) { skipped++; return; }
    if (key.length>512) throw new Error('存在超过 512 个字符的词头。');
    if (!entries.has(key)) entries.set(key,[]);
    entries.get(key).push(fields[1]);
    count++;
  }
  function push(chunk) {
    for (const ch of chunk) {
      if (cr) { cr=false; if (ch==='\n') continue; }
      if (ch==='\r') cr=true;
      if (quoted) {
        if (ch==='"') { quoted=false; afterQuote=true; }
        else field+=cr?'\n':ch;
      } else if (ch===',') finishField();
      else if (cr || ch==='\n') finishRow();
      else if (ch==='"' && afterQuote) { field+='"'; quoted=true; afterQuote=false; }
      else if (ch==='"' && !field) quoted=true;
      else if (afterQuote || ch==='"') throw new Error('CSV 引号格式错误。');
      else field+=ch;
      if (field.length>1000000) throw new Error('单个字段过长，请检查 CSV 格式。');
    }
  }
  return {push,finish(){
    if (quoted) throw new Error('CSV 引号未闭合。');
    if (row.length || field || afterQuote) finishRow();
    if (!count) throw new Error('未找到有效词条。');
    return {entries,count,skipped};
  }};
}