// MDX 2.x, UTF-8. Never insert dictionary markup into a document.
function mdxCheck(ok) {
  if (!ok) throw new Error('MDX 数据损坏、校验失败或超过导入限制。');
}
function mdxSum(bytes) {
  let a=1,b=0;
  for (const byte of bytes) { a=(a+byte)%65521; b=(b+a)%65521; }
  return b*65536+a;
}
function mdxCursor(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  let pos=0;
  function take(n) {
    mdxCheck(Number.isSafeInteger(n) && n>=0 && pos+n<=bytes.length);
    pos+=n;
    return bytes.subarray(pos-n,pos);
  }
  return {
    take, left:()=>bytes.length-pos,
    u16(){take(2);return view.getUint16(pos-2);},
    u32(le=false){take(4);return view.getUint32(pos-4,le);},
    num(){take(8);const n=Number(view.getBigUint64(pos-8));mdxCheck(Number.isSafeInteger(n));return n;},
    term(){const end=bytes.indexOf(0,pos);mdxCheck(end>=pos);return take(end-pos+1).subarray(0,-1);}
  };
}
async function mdxBlock(input,size) {
  mdxCheck(size<=32*1024*1024);
  const block=mdxCursor(input), type=block.u32(true), sum=block.u32();
  let data=block.take(block.left());
  if (type===2) {
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    data=new Uint8Array(size);
    let offset=0;
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      if (offset+value.length>size) {await reader.cancel();mdxCheck(false);}
      data.set(value,offset);offset+=value.length;
    }
    mdxCheck(offset===size);
  } else if (type!==0) throw new Error('MDX 仅支持 zlib 或无压缩块，不支持 LZO。');
  mdxCheck(data.length===size && mdxSum(data)===sum);
  return data;
}
function mdxText(html) {
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”'};
  const blockTag=/<\/?(?:br|p|div|li|tr|hr|h[1-6]|dt|dd|blockquote|section|article|entry|top-g|h-g|p-g|sn-gs|sn-g|sd-g|x-gs|x-g|xr-gs|xr-g|id-gs|id-g|pv-gs|pv-g|ifs-g|un|collapse|sense|example|idiom|phrase|note|gram-g|res-g)\b[^>]*>/gi;
  const inlinePair=/([A-Za-z0-9\p{Script=Han}])<\/(?:span|a|b|strong|i|em|cl|xh|xt|xr|eb|ei|x|d|chn|g|gl|ndv|pos|font|small)\s*><(?:span|a|b|strong|i|em|cl|xh|xt|xr|eb|ei|x|d|chn|g|gl|ndv|pos|font|small)\b[^>]*>([A-Za-z0-9\p{Script=Han}])/gu;
  const inlineEdge=/([A-Za-z0-9\p{Script=Han}])<\/?(?:span|a|cl|xh|xt|xr|eb|ei|x|d|chn|g|gl|ndv|pos|font|small)\b[^>]*>([A-Za-z0-9\p{Script=Han}])/gu;
  let s=html.replace(/\0/g,'')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
    .replace(/<!--[\s\S]*?-->/g,'')
    // HTML source line breaks and tabs are layout whitespace, not real line breaks.
    .replace(/[\r\n\t]+/g,' ')
    .replace(/<\/t[dh]\s*><t[dh]\b[^>]*>/gi,' ')
    .replace(blockTag,'\n')
    .replace(inlinePair,'$1 $2')
    .replace(inlinePair,'$1 $2')
    .replace(inlineEdge,'$1 $2')
    .replace(inlineEdge,'$1 $2')
    .replace(/<[^>]+>/g,'')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|ndash|mdash|lsquo|rsquo|ldquo|rdquo);/gi,(raw,name)=>{
      if (name[0]!=='#') return entities[name.toLowerCase()];
      const n=Number(name.slice(1).replace(/^x/i,'0x'));
      return n>0 && n<=0x10ffff?String.fromCodePoint(n):raw;
    })
    .replace(/([)\]])([A-Za-z])/g,'$1 $2')
    .replace(/([^\n])\s*([♦◆►☞])/g,'$1\n$2')
    .replace(/([^\n])\s+(\d{1,2}\s*[★☆])/g,'$1\n$2')
    .replace(/[ \t\u00a0]+/g,' ')
    .replace(/\s*\n\s*/g,'\n')
    .trim();
  if (!s) return '';
  const rawLines=s.split('\n').map(l=>l.trim()).filter(Boolean);
  const merged=[];
  const soloOpen=/^[(\[]$/;
  const soloClose=/^[)\]]$/;
  const soloMarker=/^(?:[♦◆◇►•▶☞★☆→]|\d{1,2}\.?)(?:\s+(?:[♦◆◇►•▶☞★☆→]|\d{1,2}\.?))*$/;
  for (let i=0;i<rawLines.length;i++) {
    let cur=rawLines[i];
    if (soloClose.test(cur) && merged.length) {
      merged[merged.length-1]+=cur;
      continue;
    }
    if ((soloOpen.test(cur) || soloMarker.test(cur)) && i+1<rawLines.length) {
      const sep=soloOpen.test(cur)?'':' ';
      rawLines[i+1]=cur+sep+rawLines[i+1];
      continue;
    }
    merged.push(cur);
  }
  return merged
    .map(l=>l.replace(/\(\s+/g,'(').replace(/\s+\)/g,')').replace(/\[\s+/g,'[').replace(/\s+\]/g,']').replace(/\s+([,.;:!?])/g,'$1').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}
async function readMdx(file) {
  const src=mdxCursor(new Uint8Array(await file.arrayBuffer()));
  const header=src.take(src.u32());
  mdxCheck(header.length<=1048576 && mdxSum(header)===src.u32(true));
  const xml=new TextDecoder('utf-16le').decode(header);
  const attr=name=>xml.match(new RegExp(`\\b${name}="([^"]*)"`,'i'))?.[1];
  if (!/^(0|no)$/i.test(attr('Encrypted')??'0')) throw new Error('不支持加密 MDX。');
  if (!/^2\./.test(attr('GeneratedByEngineVersion')) || !/^utf-?8$/i.test(attr('Encoding')))
    throw new Error('仅支持 UTF-8 MDX 2.x。');
  const numbers=src.take(40), index=mdxCursor(numbers);
  mdxCheck(mdxSum(numbers)===src.u32());
  const blocks=index.num(), total=index.num(), size=index.num();
  mdxCheck(blocks<=65536 && total>0 && total<=500000);
  const info=mdxCursor(await mdxBlock(src.take(index.num()),size));
  const keys=mdxCursor(src.take(index.num()));
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const rows=[];
  let keyBytes=0;
  for (let i=0;i<blocks;i++) {
    const n=info.num();
    info.take(info.u16()+1);info.take(info.u16()+1);
    const compressed=info.num(), length=info.num();
    keyBytes+=length;
    mdxCheck(keyBytes<=64*1024*1024 && rows.length+n<=total);
    const block=mdxCursor(await mdxBlock(keys.take(compressed),length));
    for (let j=0;j<n;j++) {
      const offset=block.num(), word=dictionaryKey(decoder.decode(block.term()));
      mdxCheck(offset>=(rows.at(-1)?.offset??0) && word.length<=512);
      rows.push({offset,word});
    }
    mdxCheck(!block.left());
  }
  mdxCheck(!keys.left() && !info.left() && rows.length===total);
  const records=src.num();
  mdxCheck(records>0 && records<=65536 && src.num()===total && src.num()===records*16);
  const payload=src.num(), table=mdxCursor(src.take(records*16));
  mdxCheck(src.left()===payload);
  const entries=new Map(), links=[];
  let start=0, pending=new Uint8Array(), row=0, count=0, expanded=0;
  // Retain only an incomplete record between decompressed blocks.
  for (let i=0;i<records;i++) {
    const compressed=table.num(), length=table.num();
    expanded+=length;
    mdxCheck(expanded<=384*1024*1024);
    const part=await mdxBlock(src.take(compressed),length);
    const data=new Uint8Array(pending.length+part.length);
    data.set(pending);data.set(part,pending.length);
    while (row<total) {
      let next=row+1;
      while (next<total && rows[next].offset===rows[row].offset) next++;
      const end=rows[next]?.offset??(i===records-1?expanded:Infinity);
      if (end>expanded) break;
      mdxCheck(end-rows[row].offset<=2*1024*1024);
      const text=mdxText(decoder.decode(data.subarray(rows[row].offset-start,end-start)));
      for (;row<next;row++) {
        const {word}=rows[row];
        if (!word || !text) continue;
        if (text.startsWith('@@@LINK=')) { links.push([word,dictionaryKey(text.slice(8))]);continue; }
        if (!entries.has(word)) entries.set(word,[]);
        entries.get(word).push(text);count++;
      }
    }
    start=Math.min(rows[row]?.offset??expanded,expanded);
    pending=data.slice(start-(expanded-data.length));
    mdxCheck(pending.length<=2*1024*1024);
    if (i%32===0) postMessage({progress:Math.floor(60*i/records)});
  }
  mdxCheck(row===total && !src.left() && count);
  const aliases=new Map(links);
  for (const [word,target] of links) {
    let key=target;
    for (let i=0;i<16 && !entries.has(key) && aliases.has(key);i++) key=aliases.get(key);
    if (entries.has(key) && !entries.has(word)) {entries.set(word,entries.get(key));count++;}
  }
  return {entries,count,skipped:total-count};
}