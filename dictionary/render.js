// All imported strings are text, never HTML. Keep the original for copying.
function renderDefinition(el,record,choose,tools) {
  el.replaceChildren();
  if (record.choices) {
    for (const word of record.choices) {
      const button=document.createElement('button');
      button.textContent=word;
      button.type='button';
      button.style.margin='3px';
      button.onclick=()=>choose(word);
      el.append(button);
    }
    return;
  }
  if (record.result.length>60000) { el.textContent=record.result; return; }
  if (tools) return renderReading(el,record.result,choose,tools);
  const lines=record.result.split('\n');
  const pattern=/(\/[^/\n]{1,100}\/|\b(?:noun|verb|adjective|adverb|preposition|pronoun|conjunction|interjection)\b|\b(?:n|v|adj|adv|prep|pron)\.)/gi;
  lines.forEach((line,i)=>{
    if(i) el.append('\n');
    if(/^\s*[◆◇►♦]/u.test(line)) {
      const sample=document.createElement('span');
      sample.style.cssText='font-size:.93em;opacity:.86;font-style:italic';
      sample.textContent=line;
      el.append(sample);
      return;
    }
    for (const [index,part] of line.split(pattern).entries()) {
      if(index%2===0) { el.append(part); continue; }
      const label=document.createElement('span');
      label.style.cssText=part.startsWith('/')?'color:var(--accent,#5385e6);font-size:.94em':'background:#608ada27;border-radius:4px;font-weight:650';
      label.textContent=part;
      el.append(label);
    }
  });
}

function exampleParts(line,next='') {
  const marker=/^\s*(?:[◆◇►•▶♦]|e\.g\.|例句[：:])/i;
  if (!marker.test(line)) return;
  const body=line.replace(marker,'').trim();
  if (!/[a-z]/i.test(body)) return;
  const at=body.search(/\p{Script=Han}/u);
  const paired=at<0 && /^\s*\p{Script=Han}/u.test(next);
  const en=(at<0?body:body.slice(0,at)).trim();
  if (!en) return;
  return {en,zh:paired?next.trim():at<0?'':body.slice(at),paired};
}

function renderReading(el,text,choose,tools) {
  function add(parent,tag,cls,value='') {
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=value;
    if (tag==='button') node.type='button';
    parent.append(node);
    return node;
  }
  let links=0, samples=0;
  function words(parent,value) {
    let offset=0;
    for (const match of value.matchAll(/[a-z]+(?:[-'’][a-z]+)*/gi)) {
      if (links>=300) break;
      parent.append(value.slice(offset,match.index));
      const button=add(parent,'button','entryWord',match[0]);
      button.title='离线查词：'+match[0];
      button.onclick=()=>choose(match[0]);
      links++;
      offset=match.index+match[0].length;
    }
    parent.append(value.slice(offset));
  }
  const lines=text.split('\n');
  if (lines.length>1500) {el.textContent=text;return;}
  const labels=/(\/[^/\n]{1,100}\/|\b(?:noun|verb|adjective|adverb|preposition|pronoun|conjunction|interjection)\b|\b(?:n|v|adj|adv|prep|pron)\.)/gi;
  // Definitions are stored as "1. ...\n\n2. ..." (database.js). Group by blank lines, but only
  // start a new bordered section on a numbered first line, so blank lines inside a multi-line
  // definition keep its sub-lines attached instead of mimicking separate definitions.
  const blocks=[];
  let spacer=false;
  for (const line of lines) {
    if (!line.trim()) { spacer=true; continue; }
    if (!blocks.length || spacer) blocks.push({spacer,lines:[]});
    blocks.at(-1).lines.push(line);
    spacer=false;
  }
  const numbered=/^\d{1,3}\.\s/m.test(text);
  for (const [bi,block] of blocks.entries()) {
    let header = bi===0 || (numbered && /^\d{1,3}\.\s/.test(block.lines[0]));
    for (let i=0;i<block.lines.length;i++) {
      const line=block.lines[i];
      const sample=exampleParts(line,block.lines[i+1]);
      if (sample) {
        if (sample.paired) i++;
        const box=add(el,'div','entryExample');
        words(box,sample.en);
        if (sample.zh) add(box,'div','entryZh',sample.zh);
        if (++samples<=12) tools.example(box,sample);
        header=false;
        continue;
      }
      const part=add(el,'div',header?'entryPart':'entrySub');
      header=false;
      for (const [index,value] of line.split(labels).entries()) {
        if (index%2) add(part,'span',value.startsWith('/')?'entryAudio':'entryPos',value);
        else words(part,value);
      }
    }
  }
}