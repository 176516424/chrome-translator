// Local, deliberately conservative English rules. No remote model or page context.
const grammarLexicon=new Map();
for (const [pos,words] of Object.entries({
  冠词:'a an the',限定词:'my your his her its our their this that these those every each some any all no another many much',
  代词:'i you he she it we they me him us them somebody someone everyone something nothing',
  介词:'to at of for on with by from in into through about after before over under during between without',
  连词:'and or but so yet because if although though while when unless',情态动词:'will would can could may might shall should must',
  动词:'be have do send renew issue work record need investigate expire reject crash find give take make see get go come run check confirm deploy provide update install use configure create fail pass read write learn study like love eat play buy solve open close finish receive start stop change keep look seem become help support test discuss review encounter restart process connect request report sign validate verify fix cause allow require generate revoke want understand translate enjoy watch visit drink build manage develop recover remain depend focus trigger block apply contain prevent clear store encrypt protect retry',
  名词:'work issue record system certificate request client server email month day time year week root cause problem configuration test report authentication connection deployment cat dog apple book student english teacher school team project file code computer user data error account service message meeting application software lesson job language token cache network response session memory database version feature stability window page storage encryption leak patch',
  形容词:'new old good bad important happy easy difficult available valid invalid incorrect successful ready quick beautiful small big red useful technical local',
  副词:'not very often always never already now yesterday tomorrow today here there well fast really just also'
})) for (const word of words.split(' ')) {
  if (!grammarLexicon.has(word)) grammarLexicon.set(word,[]);
  grammarLexicon.get(word).push(pos);
}
for (const word of 'say tell know think believe hope expect explain show notice discover agree assume suspect understand remember decide realize hear see prove promise ensure admit announce learn warn suggest inform indicate mean trust prefer ask wonder doubt understand predict finish repair arrive leave wait live sleep fly jump walk swim smile rain shine bark sit stand travel dance drive move turn call design develop complete approve break choose meet teach sing speak study describe resolve'.split(' ')) {
  if (!grammarLexicon.has(word)) grammarLexicon.set(word,['动词']);
}
for (const word of 'engineer manager colleague customer software developer company boy girl student man woman person people child car letter package document report problem task team project plan machine device password update'.split(' ')) {
  if (!grammarLexicon.has(word)) grammarLexicon.set(word,['名词']);
  else if (!grammarLexicon.get(word).includes('名词')) grammarLexicon.get(word).push('名词');
}
const grammarIrregular=new Map();
// Narrow closed lists for high-confusion words that suffix heuristics below misclassify.
const grammarWordOverrides=new Map([
  ['costly',['形容词']],['weekly',['形容词']],['daily',['形容词']],['monthly',['形容词']],
  ['friendly',['形容词']],['lonely',['形容词']],['likely',['形容词']],['timely',['形容词']],
  ['lovely',['形容词']],['elderly',['形容词']],['lively',['形容词']],['deadly',['形容词']],['silly',['形容词']],
  ['family',['名词']],['reply',['名词','动词']],['supply',['名词','动词']],['assembly',['名词']],['ally',['名词','动词']],
  ['question',['名词','动词']],['mention',['名词','动词']],['function',['名词','动词']],['position',['名词','动词']],
  ['comment',['名词','动词']],['document',['名词','动词']],['implement',['名词','动词']],['experiment',['名词','动词']],
  ['witness',['名词','动词']],['change',['动词','名词']],['cover',['动词','名词']],
  ['enable',['动词']],['disable',['动词']],['bug',['名词']]
]);
// Closed list of -ed participles not present in the dictionary/lexicon (passive after be).
const grammarBareParticiples=new Set('deleted removed restored disabled saved uploaded leaked locked ignored damaged corrupted'.split(' '));
for (const [base,forms] of Object.entries({say:'said',tell:'told',know:'knew known',think:'thought',hear:'heard',understand:'understood',mean:'meant',leave:'left',break:'broke broken',choose:'chose chosen',meet:'met',teach:'taught',sing:'sang sung',speak:'spoke spoken',agree:'agreed',see:'seeing'})) {
  for (const form of forms.split(' ')) grammarIrregular.set(form,base);
}
for (const [base,forms] of Object.entries({be:'am is are was were been being',have:'has had',do:'does did done',send:'sent',give:'gave given',find:'found',get:'got gotten',see:'saw seen',go:'went gone',take:'took taken',make:'made',eat:'ate eaten',buy:'bought',write:'wrote written',run:'ran',keep:'kept',come:'came',drink:'drank drunk',build:'built',child:'children',person:'people',man:'men',woman:'women'})) {
  for (const form of forms.split(' ')) grammarIrregular.set(form,base);
}
const grammarContractions = new Map([
  ["don't",{lemma:'do',pos:'动词',types:['动词'],neg:true}],
  ["doesn't",{lemma:'do',pos:'动词',types:['动词'],neg:true}],
  ["didn't",{lemma:'do',pos:'动词',types:['动词'],neg:true,past:true}],
  ["isn't",{lemma:'be',pos:'动词',types:['动词'],neg:true}],
  ["aren't",{lemma:'be',pos:'动词',types:['动词'],neg:true}],
  ["wasn't",{lemma:'be',pos:'动词',types:['动词'],neg:true,past:true}],
  ["weren't",{lemma:'be',pos:'动词',types:['动词'],neg:true,past:true}],
  ["haven't",{lemma:'have',pos:'动词',types:['动词'],neg:true}],
  ["hasn't",{lemma:'have',pos:'动词',types:['动词'],neg:true}],
  ["hadn't",{lemma:'have',pos:'动词',types:['动词'],neg:true,past:true}],
  ["won't",{lemma:'will',pos:'情态动词',types:['情态动词'],neg:true,future:true}],
  ["can't",{lemma:'can',pos:'情态动词',types:['情态动词'],neg:true}],
  ["couldn't",{lemma:'could',pos:'情态动词',types:['情态动词'],neg:true}],
  ["shouldn't",{lemma:'should',pos:'情态动词',types:['情态动词'],neg:true}],
  ["wouldn't",{lemma:'would',pos:'情态动词',types:['情态动词'],neg:true}],
  ["mustn't",{lemma:'must',pos:'情态动词',types:['情态动词'],neg:true}],
  ["mightn't",{lemma:'might',pos:'情态动词',types:['情态动词'],neg:true}],
]);
const grammarUdPosMap = {
  NOUN:'名词', PROPN:'专有名词', VERB:'动词', AUX:'动词', ADJ:'形容词', ADV:'副词',
  PRON:'代词', DET:'限定词', ADP:'介词', CCONJ:'连词', SCONJ:'连词', PART:'助词',
  NUM:'数词', INTJ:'感叹词',
};
function applyOnnxTags(tokens, onnxTags) {
  if (!Array.isArray(onnxTags) || !onnxTags.length) return;
  const norm = s => String(s || '').toLowerCase().replace(/’/g, "'");
  const clean = onnxTags.filter(item => item && item.tag !== 'PUNCT' && item.text);
  let cursor = 0;
  for (const token of tokens) {
    if (token.neg || token.pos === '情态动词') continue;
    const target = norm(token.key);
    let matchIdx = -1;
    for (let j = cursor; j < Math.min(clean.length, cursor + 4); j++) {
      if (norm(clean[j].text) === target) { matchIdx = j; break; }
    }
    if (matchIdx === -1) continue;
    cursor = matchIdx + 1;
    const mapped = grammarUdPosMap[clean[matchIdx].tag];
    if (!mapped) continue;
    if (token.pos === '待确认') {
      token.pos = mapped;
      token.types = [...new Set([mapped, ...(clean[matchIdx].tag === 'PROPN' ? ['名词'] : []), ...token.types])];
    } else if (token.types.includes(mapped) || (token.pos === '限定词' && mapped === '代词')) {
      token.types = [mapped, ...token.types.filter(t => t !== mapped)];
      token.pos = mapped;
    }
  }
}
function dictionaryPOS(definition='') {
  const names={noun:'名词',n:'名词',verb:'动词',v:'动词',vt:'动词',vi:'动词',adjective:'形容词',adj:'形容词',adverb:'副词',adv:'副词',pronoun:'代词',pron:'代词',preposition:'介词',prep:'介词',conjunction:'连词',conj:'连词',article:'冠词',determiner:'限定词',numeral:'数词'};
  const labels=definition.slice(0,200).toLowerCase().match(/\b(?:noun|verb|adjective|adverb|pronoun|preposition|conjunction|article|determiner|numeral)\b|\b(?:n|v|vt|vi|adj|adv|pron|prep|conj)\./g)||[];
  return [...new Set(labels.map(label=>names[label.replace('.','')]))];
}
function wordKeys(key) {
  return [...new Set([key,grammarIrregular.get(key),...baseForms(key)].filter(Boolean))];
}
// Read just the POS candidates for a batch in one IDB transaction.
async function grammarIndex(words) {
  const keys=new Set(words.flatMap(wordKeys));
  if (!keys.size || typeof indexedDB==='undefined') return new Map();
  return dictionaryTransaction('readonly',store=>{
    const meta=store.get('meta'), answer={result:new Map()};
    meta.onsuccess=()=>{
      if (!meta.result?.enabled) return;
      for (const key of keys) {
        const request=store.get(libraryPrefix(meta.result)+'word:'+key);
        request.onsuccess=()=>{
          if (request.result) answer.result.set(key,[...new Set(request.result.flatMap(dictionaryPOS))]);
        };
      }
    };
    return answer;
  });
}
function grammarWord(text,index=new Map()) {
  const key=text.toLowerCase();
  const contraction=grammarContractions.get(key.replace(/’/g,"'"));
  if (contraction) return {text,key,...contraction,types:[...contraction.types],role:'待确认'};
  const known=w=>grammarLexicon.has(w)||grammarWordOverrides.has(w)||index.get(w)?.length;
  const forms=wordKeys(key);
  let lemma=grammarIrregular.get(key)||key;
  if (lemma===key && !grammarLexicon.has(key) && !grammarWordOverrides.has(key) && /(?:ed|ing|s)$/.test(key)) {
    lemma=forms.slice(1).find(known)||key;
  }
  const baseCommon=grammarLexicon.get(lemma)||[];
  const override=grammarWordOverrides.get(lemma);
  const common=override?[...new Set([...baseCommon,...override])]:baseCommon;
  const closed=common.some(pos=>['代词','冠词','限定词','情态动词','连词','介词'].includes(pos));
  const types=new Set([...common,...(closed?[]:index.get(lemma)||[])]);
  if (!types.size && key.length>4 && key.endsWith('ly')) types.add('副词');
  if (!types.size && /(?:tion|ment|ness|ity)$/.test(key)) types.add('名词');
  if (!types.size && /(?:able|ible|ful|ous|ive|less)$/.test(key)) types.add('形容词');
  if (/^\d+$/.test(key)) types.add('数词');
  return {text,key,lemma,types:[...types],pos:[...types][0]||'待确认',role:'待确认'};
}
function classifyEntry(item,index=new Map()) {
  const key=dictionaryKey(item.text);
  if (!/^en(-|$)/i.test(item.from)) return {wordType:'其他',partsOfSpeech:[]};
  if (!/^[a-z]+(?:[-’'][a-z]+)*$/.test(key) || key.length>512) {
    const sentence=/[.!?]$/.test(key)||key.split(' ').length>5 || analyzeEnglish(key,index).tokens.some(t=>t.role==='谓语');
    return {wordType:sentence?'句子':'短语',partsOfSpeech:[]};
  }
  const word=grammarWord(key,index);
  const partsOfSpeech=word.types.length?word.types:dictionaryPOS(item.result);
  return {wordType:'单词',lemma:word.lemma,partsOfSpeech};
}
const grammarParticiple=t=>!!t && (/ed$/.test(t.key) || /^(been|done|gone|taken|given|seen|written|known|broken|chosen|spoken|sung|eaten|drunk|gotten|sent|made|built|found|kept|left|bought|said|told|thought|heard|understood|meant|met|taught|had|got|read|run)$/.test(t.key));
function predicateDetails(chain,passive,linking) {
  const first=chain[0], last=chain.at(-1);
  const future=first.key==='will' || !!first.future;
  const modal=!future && first.pos==='情态动词';
  const past=!!first.past || /ed$/.test(first.key)||/^(was|were|did|had|went|took|gave|saw|wrote|knew|broke|chose|spoke|sang|ate|drank|got|ran|came)$/.test(first.key) ||
    (grammarParticiple(first) && first.lemma!==first.key);
  const perfect=chain.some((t,i)=>t.lemma==='have' && grammarParticiple(chain[i+1]));
  const continuous=chain.some((t,i)=>t.lemma==='be' && chain[i+1]?.key.endsWith('ing'));
  const time=future?'将来':past?'过去':'现在';
  const aspect=perfect?(continuous?'完成进行':'完成'):continuous?'进行':'';
  const tense=modal?'情态动词'+(aspect?' + '+aspect+'式':''):
    !future && !past && ['read','put','cut'].includes(first.key)?'时态待确认':(aspect?'':'一般')+time+aspect+'时';
  const voice=passive?'疑似被动语态':linking?'系表结构':'主动语态';
  const reasons=[];
  if (future) reasons.push(first.future?'won\'t 表示将来否定':'will 表示将来');
  if (modal) reasons.push(`${first.text} 表达情态，不单独推断时间`);
  if (chain.some(t=>t.neg)) reasons.push('含否定缩写');
  if (perfect) reasons.push('have 的相应形式 + 过去分词，表示完成');
  if (continuous) reasons.push('be 的相应形式 + 现在分词，表示进行');
  if (passive) reasons.push('be + 过去分词，主语可能是动作承受者，也可能表示状态');
  if (linking) reasons.push('系动词连接主语和表语');
  if (!reasons.length) reasons.push(past?'谓语使用过去式':tense==='时态待确认'?'原形与过去式相同，需要上下文判断':'未识别到过去式或其他时态标记');
  return {tense,voice,verb:last.lemma,explanation:`${chain.map(t=>t.text).join(' ')}：${reasons.join('；')}。`};
}
function simpleClause(tokens) {
  const uncertain={tokens,pattern:'结构待确认'};
  const has=(t,pos)=>t?.types.includes(pos);
  const det=t=>['冠词','限定词'].includes(t?.pos);
  const verb=t=>has(t,'动词')||t?.pos==='情态动词';
  const aux=t=>t?.pos==='情态动词'||['be','have','do'].includes(t?.lemma);
  if (tokens.length<2 || tokens.some(t=>t.pos==='连词')) return uncertain;
  const v=tokens.findIndex((t,i)=>{
    if (!i || !verb(t) || det(tokens[i-1])) return false;
    if (aux(t)) return true;
    if (has(t,'名词') && (tokens[i-1].pos==='形容词' ||
        (grammarParticiple(tokens[i-1]) && tokens[i-1].pos!=='名词' && det(tokens[i-2])))) return false;
    if (grammarParticiple(t) &&
        (has(tokens[i-1],'名词') || (tokens[i-1].pos==='待确认' && det(tokens[i-2]))) &&
        (tokens[i+1]?.pos==='介词' || tokens[i+1]?.pos==='副词' || ['last','next'].includes(tokens[i+1]?.key)) &&
        tokens.slice(i+1).some(x=>aux(x) || verb(x))) return false;
    let next=i+1;
    while (tokens[next]?.pos==='副词') next++;
    if (has(t,'名词') && (aux(tokens[next]) || (verb(tokens[next]) && !/s$/.test(t.key) && !['代词','副词'].includes(tokens[i-1].pos)))) return false;
    return true;
  });
  if (v<1 || aux(tokens[0]) || tokens.slice(0,v).some(t=>t.pos==='介词')) return uncertain;
  if (tokens.slice(1,v).some((t,i)=>det(t) && has(tokens[i],'名词'))) return uncertain;
  let end=v;
  while (aux(tokens[end])) {
    let next=end+1;
    while (tokens[next]?.pos==='副词') next++;
    if (!verb(tokens[next]) && !(tokens[end].lemma==='be' && grammarBareParticiples.has(tokens[next]?.key))) break;
    if (tokens[end].lemma==='be' && !tokens[next].key.endsWith('ing') && !grammarParticiple(tokens[next])) break;
    if (tokens[end].lemma==='have' && !grammarParticiple(tokens[next])) break;
    end=next;
  }
  const predicate=tokens[end];
  const chain=tokens.slice(v,end+1).filter(t=>t.pos!=='副词');
  const passive=chain.at(-2)?.lemma==='be' && predicate.lemma!=='be' && grammarParticiple(predicate);
  const linking=['be','seem','become','look','remain'].includes(predicate.lemma);
  let tail=linking?'表语':passive?'待确认':'宾语';
  const roles=new Set();
  tokens.forEach((t,i)=>{
    if (t.pos==='副词') t.role='状语';
    else if (i<v) t.role='主语';
    else if (i<=end) {t.role='谓语';if(t.pos!=='情态动词') t.pos='动词';}
    else if (t.pos==='介词') {tail='介词短语';t.role=tail;}
    else if (['every','last','next'].includes(t.key) && /^(day|week|month|year)s?$/.test(tokens[i+1]?.key)) t.role=tail='状语';
    else if (tokens[i-1]?.key==='to' && verb(t)) {t.pos='动词';t.role=tail='不定式';}
    else if (tail==='宾语' && ['send','give'].includes(predicate.lemma) && i===end+1 && t.pos==='代词' && tokens[i+1] && tokens[i+1].pos!=='介词') t.role='间接宾语';
    else if (tail==='宾语' && roles.has('宾语') && ['find','make','keep'].includes(predicate.lemma) && has(t,'形容词') && !tokens[i+1]) t.role='宾补';
    else t.role=tail;
    if (['主语','宾语','介词短语','不定式'].includes(t.role) && has(t,'名词') && !det(t) && t.pos!=='代词' &&
        t.pos!=='介词' && !(has(t,'形容词') && has(tokens[i+1],'名词')) && tokens[i-1]?.key!=='to') t.pos='名词';
    if (['主语','宾语','表语','介词短语'].includes(t.role) && (t.key==='that' || t.key==='this') &&
        (!tokens[i+1] || ['介词','副词'].includes(tokens[i+1].pos) || verb(tokens[i+1]))) t.pos='代词';
    if (t.role==='表语' && has(t,'形容词')) t.pos='形容词';
    roles.add(t.role);
  });
  const pattern=roles.has('间接宾语')?'S + V + IO + DO':roles.has('宾补')?'S + V + O + C':roles.has('表语')?'S + V + C':roles.has('宾语')?'S + V + O':'S + V';
  return {tokens,pattern:passive?pattern+' · 疑似被动':pattern,...predicateDetails(chain,passive,linking)};
}

// Gate reading only: vocabulary classification also calls analyzeEnglish on phrases.
function readingSentences(text) {
  if (!text.trim() || text.length>2000) throw Error('请输入不超过 2000 字符的英文句子。');
  if (/[^a-z0-9\s.,?!:;“”‘’"'()\-–—…%$，。！？：；]/i.test(text) || /(?:https?:\/\/|www\.)/i.test(text)) {
    throw Error('仅支持英文句子，请移除其他语言、网址或特殊符号。');
  }
  const parts=new Intl.Segmenter('en',{granularity:'sentence'}).segment(text);
  return Array.from(parts,s=>s.segment.trim()).filter(Boolean);
}
function checkReadingSentence(sentence,index) {
  const words=(sentence.match(/[a-z]+(?:[-’'][a-z]+)*/gi)||[]).map(w=>grammarWord(w,index));
  const invalid=()=>{throw Error('未识别到完整英文句子。单词或短语请用「词典」。');};
  if (words.length<2) invalid();
  const subject=/^(i|you|we|they|he|she|it|this|that|there|who)$/;
  const finite=words.some(({key,lemma,types},i)=>{
    const prev=words[i-1];
    if (/^(?:i|you|we|they|he|she|it|that|there|who|what)[’'](?:m|re|s|ve|d|ll)$/.test(key) || /^(?:do|does|did|is|are|was|were|has|have|had|ca|wo|could|should|would|must)n[’']t$/.test(key)) return true;
    if (prev && ['冠词','限定词','介词'].includes(prev.pos) && !subject.test(prev.key)) return false;
    if (/^(am|is|are|was|were|has|have|had|do|does|did)$/.test(key) || types.includes('情态动词')) return true;
    if (/^(been|being)$/.test(key) || (key.endsWith('ing') && key!==lemma)) return false;
    if (!i) return types.includes('动词') && !types.includes('名词') && key===lemma;
    if (types.includes('动词')) return !types.includes('名词') || subject.test(prev.key) || key!==lemma;
    return !types.length && /(?:ed|s)$/.test(key) && (subject.test(prev.key) || prev.types.includes('名词'));
  });
  if (!finite) invalid();
}
function checkReadingSentences(sentences,index) {
  let firstError;
  for (const sentence of sentences) {
    try { checkReadingSentence(sentence,index); return true; }
    catch (error) { firstError ||= error; }
  }
  if (firstError) throw firstError;
}
const grammarPhrases = [
  ['in order to','为了'],['as soon as','一……就'],['as well as','以及'],['according to','根据'],
  ['instead of','而不是'],['due to','由于'],['based on','基于'],['subject to','受制于'],
  ['depend on','依赖'],['focus on','专注于'],['refer to','参考/指代'],['belong to','属于'],
  ['consist of','由……组成'],['deal with','处理'],['lead to','导致'],['result in','导致'],
  ['carry out','执行'],['find out','查明'],['set up','建立/配置'],['make sure','确保'],
  ['take place','发生'],['at least','至少'],['in addition','此外'],['for example','例如'],
  ['for instance','例如'],['in fact','事实上'],['in general','通常'],['on the other hand','另一方面'],
  ['as a result','结果'],['even though','尽管'],['so that','以便'],['such as','例如'],
  ['a lot of','许多'],['no longer','不再'],['used to','过去常常'],['take for granted','视为理所当然'],
  ['in parallel','并行地'],
  ['think of','想到；考虑'],['think about','思考；考虑'],['look for','寻找'],['look forward to','期待'],
  ['figure out','弄明白；解决'],['come up with','想出；提出'],['take care of','照顾；处理'],
  ['get rid of','摆脱；清除'],['end up','最终成为；结果'],['give up','放弃'],['turn out','结果是；证明是'],
  ['point out','指出'],['bring up','提出；养育'],['run out of','用完'],['work on','致力于'],
  ['pay attention to','注意'],['make sense','有道理；说得通'],['in charge of','负责'],
  ['at the same time','同时'],['by the way','顺便说一下']
].map(([phrase,meaning])=>({phrase,meaning,parts:phrase.split(' ')}));
function findPhrases(tokens) {
  const found=[];
  const keys=tokens.map(t=>t.key);
  const lemmas=tokens.map(t=>t.lemma);
  for (let i=0;i<tokens.length;i++) {
    for (const item of grammarPhrases) {
      const len=item.parts.length;
      if (i+len>tokens.length) continue;
      let match=true;
      for (let j=0;j<len;j++) {
        const target=item.parts[j];
        if (keys[i+j]!==target && (j!==0 || lemmas[i+j]!==target)) {match=false;break;}
      }
      if (match) {
        found.push({phrase:item.phrase,meaning:item.meaning,start:i,end:i+len-1});
        break;
      }
    }
  }
  return found;
}
function extractCore(tokens) {
  const pick=roles=>tokens.filter(t=>!t.clause && roles.includes(t.role)).map(t=>t.text).join(' ');
  const subject=pick(['主语']);
  const predicate=pick(['谓语']);
  if (!subject || !predicate) return null;
  const complement=pick(['间接宾语','宾语','表语','宾补']);
  return {subject,predicate,complement};
}
function grammarChunks(analysis) {
  if (!analysis?.tokens?.length) return [];
  if (analysis.clause) {
    const groups=[];
    for (const t of analysis.tokens) {
      const label=t.clause || '主句';
      if (!groups.length || groups[groups.length-1].label!==label) groups.push({label,words:[t.text]});
      else groups[groups.length-1].words.push(t.text);
    }
    return groups.length>=2 ? groups.map(g=>({label:g.label,text:g.words.join(' ')})) : [];
  }
  if (analysis.pattern && analysis.pattern!=='结构待确认') {
    const idx=analysis.tokens.findIndex((t,i)=>i>=2 && ['介词短语','不定式'].includes(t.role));
    if (idx>=2 && analysis.tokens.length-idx>=2) {
      return [
        {label:'主干',text:analysis.tokens.slice(0,idx).map(t=>t.text).join(' ')},
        {label:analysis.tokens[idx].role,text:analysis.tokens.slice(idx).map(t=>t.text).join(' ')},
      ];
    }
  }
  return [];
}
function analyzeEnglish(sentence,index=new Map(),onnxTags=null) {
  const tokenize=text=>(text.match(/[a-z]+(?:[-’'][a-z]+)*|\d+/gi)||[]).map(word=>grammarWord(word,index));
  const parse=words=>simpleClause(words.map(t=>({...t})));
  const finalize=result=>({...result,core:result.pattern==='结构待确认'?null:extractCore(result.tokens),phrases:findPhrases(result.tokens)});
  const tokens=tokenize(sentence);
  if (Array.isArray(onnxTags) && onnxTags.length) applyOnnxTags(tokens,onnxTags);
  if (tokens.length===1 && (tokens[0].pos==='感叹词' || /^(hello|hi|hey|yes|no|yeah|nope|thanks|ok|okay|sure|sorry|please|wow|oh|well|bye|goodbye)$/.test(tokens[0].key))) {
    return finalize({tokens:[{...tokens[0],pos:'感叹词',role:'独立语'}],pattern:'问候 / 感叹语'});
  }
  const uncertain={tokens,pattern:'结构待确认'};
  if (/[;:]|[.!]\s+\S|\bwhose\b/i.test(sentence)) return finalize(uncertain);
  if (tokens[0]?.key==='whether') return finalize(uncertain);
  const objectVerb=/^(say|tell|know|think|believe|hope|expect|explain|show|notice|discover|agree|assume|suspect|understand|remember|decide|realize|hear|see|prove|promise|ensure|admit|announce|learn|warn|suggest|inform|indicate|mean|trust|ask|wonder|doubt|predict|confirm|report|find|check|discuss|review|verify|mention|cover)$/;
  const subordinators=/^(although|though|because|when|while|if|unless|before|after|since|until)$/;
  const coordinators=/^(and|but|so|yet)$/;
  const commas=(sentence.match(/,/g)||[]).length;

  // Yes/No & Wh-questions: restore fronted auxiliary after the subject NP, parse, then restore original order.
  if (sentence.trim().endsWith('?') && !commas) {
    const parseFrontedAux=slice=>{
      const first=slice[0];
      const isAux=first && (first.pos==='情态动词' || ['be','have','do'].includes(first.lemma));
      if (!isAux || slice.length<3) return null;
      let subjEnd=1;
      let sawHead=false;
      while (subjEnd<slice.length) {
        const t=slice[subjEnd];
        const npPart=t.types.some(p=>['冠词','限定词','形容词','名词','代词','数词'].includes(p));
        const pureVerb=t.types.some(p=>['动词','情态动词'].includes(p)) && !t.types.includes('名词');
        if (pureVerb || !npPart) break;
        if (sawHead && (t.types.includes('动词') || t.types.includes('形容词'))) break;
        if (t.types.includes('名词') || t.types.includes('代词')) sawHead=true;
        subjEnd++;
      }
      if (subjEnd<=1 || !sawHead) return null;
      const reordered=[...slice.slice(1,subjEnd).map((t,i)=>({...t,orig:i+1})),{...first,orig:0},...slice.slice(subjEnd).map((t,i)=>({...t,orig:subjEnd+i}))];
      for (let vIdx=subjEnd; vIdx<reordered.length-2; vIdx++) {
        if (!objectVerb.test(reordered[vIdx].lemma)) continue;
        const afterVerb=reordered.slice(vIdx+1);
        const hasMarker=afterVerb.length>=3 && /^(that|whether)$/.test(afterVerb[0].key);
        const subRaw=hasMarker?afterVerb.slice(1):afterVerb;
        const sub=simpleClause(subRaw.map(t=>({...t})));
        if (!sub.verb) continue;
        const main=simpleClause(reordered.slice(0,vIdx+1).map(t=>({...t})));
        if (!main.verb || main.tokens.at(-1)?.role!=='谓语') continue;
        const restoredMain=new Array(vIdx+1);
        for (const t of main.tokens) {const {orig,...rest}=t;restoredMain[orig]=rest;}
        restoredMain[0].role='谓语';
        if (restoredMain[0].pos!=='情态动词') restoredMain[0].pos='动词';
        const link=hasMarker?{...afterVerb[0],pos:'连词',role:'引导词',clause:'宾语从句'}:null;
        if (link) delete link.orig;
        const subTokens=sub.tokens.map(({orig,...rest})=>({...rest,clause:'宾语从句'}));
        return {
          ...main,
          pattern:'S + V + O',
          tokens:[...restoredMain,...(link?[link]:[]),...subTokens],
          clause:{
            ...sub,
            tokens:subTokens,
            type:'宾语从句',
            note:link?`${link.text} 引出的内容整体作 ${main.verb} 的宾语。`:`省略了引导词 that，从句整体作 ${main.verb} 的宾语。`,
          },
          first,
        };
      }
      const parsed=simpleClause(reordered);
      if (!parsed.verb) return null;
      const restored=new Array(slice.length);
      for (const t of parsed.tokens) {const {orig,...rest}=t;restored[orig]=rest;}
      restored[0].role='谓语';
      if (restored[0].pos!=='情态动词') restored[0].pos='动词';
      return {...parsed,tokens:restored,first};
    };
    const wh=tokens[0];
    if (wh && /^(why|what|where|when|how|who|whom|which)$/.test(wh.key) && tokens.length>=3) {
      const advWh=/^(why|where|when|how)$/.test(wh.key);
      const q=parseFrontedAux(tokens.slice(1));
      if (q) {
        const whToken={...wh,pos:advWh?'副词':'代词',role:advWh?'状语':'宾语'};
        return finalize({...q,tokens:[whToken,...q.tokens],pattern:`特殊疑问句 · ${q.pattern}`,explanation:`特殊疑问句（${wh.text} 引导，助动词 ${q.first.text} 提前）：${q.explanation}`});
      }
      if (/^(who|what)$/.test(wh.key)) {
        const cloned=tokens.map((t,i)=>i===0?{...t,pos:'代词',types:['代词']}:{...t});
        const parsed=simpleClause(cloned);
        if (parsed.verb) {
          return finalize({...parsed,pattern:`特殊疑问句 · ${parsed.pattern}`,explanation:`特殊疑问句（${wh.text} 作主语）：${parsed.explanation}`});
        }
      }
    }
    const yn=parseFrontedAux(tokens);
    if (yn) {
      return finalize({...yn,pattern:`疑问句 · ${yn.pattern}`,explanation:`一般疑问句（助动词 ${yn.first.text} 提前）：${yn.explanation}`});
    }
    return finalize(uncertain);
  }
  if (/\?/.test(sentence)) return finalize(uncertain);

  // Leading adverbial clause with a single comma: "Although ..., main."
  if (commas===1) {
    const commaAt=sentence.indexOf(',');
    const left=tokenize(sentence.slice(0,commaAt));
    const right=tokenize(sentence.slice(commaAt+1));
    if (left.length>=3 && right.length>=2 && subordinators.test(left[0].key)) {
      const sub=parse(left.slice(1));
      const main=parse(right);
      if (sub.verb && main.verb) {
        const lead={...left[0],pos:'连词',role:'引导词',clause:'状语从句'};
        return finalize({
          ...main,
          tokens:[lead,...sub.tokens.map(t=>({...t,clause:'状语从句'})),...main.tokens],
          clause:{...sub,type:'状语从句',note:`${left[0].text} 引导前置状语从句，修饰主句动作或状态。`}
        });
      }
    }
    // Optional comma before a single trailing coordinator/subordinator.
    if (left.length>=2 && right.length>=3 && (subordinators.test(right[0].key) || coordinators.test(right[0].key))) {
      const main=parse(left);
      const sub=parse(right.slice(1));
      if (main.verb && sub.verb) {
        const isSub=subordinators.test(right[0].key);
        const type=isSub?'状语从句':'并列分句';
        const link={...right[0],pos:'连词',role:'引导词',clause:type};
        return finalize({
          ...main,
          tokens:[...main.tokens,link,...sub.tokens.map(t=>({...t,clause:type}))],
          clause:{...sub,type,note:isSub?`${right[0].text} 引导状语从句，补充主句条件、时间或原因。`:`${right[0].text} 连接两个并列分句。`}
        });
      }
    }
    return finalize(uncertain);
  }
  if (commas>1) return finalize(uncertain);

  const markers=tokens.flatMap((t,i)=>i && /^(who|which|that|whether)$/.test(t.key)?[i]:[]);
  if (!markers.length) {
    // Trailing adverbial clause or compound sentence without comma.
    const conjIdx=tokens.flatMap((t,i)=>i>=2 && i<tokens.length-2 && (subordinators.test(t.key) || coordinators.test(t.key))?[i]:[]);
    if (conjIdx.length===1) {
      const at=conjIdx[0], conj=tokens[at];
      const left=parse(tokens.slice(0,at)), right=parse(tokens.slice(at+1));
      if (left.verb && right.verb) {
        const isSub=subordinators.test(conj.key);
        const type=isSub?'状语从句':'并列分句';
        const link={...conj,pos:'连词',role:'引导词',clause:type};
        return finalize({
          ...left,
          tokens:[...left.tokens,link,...right.tokens.map(t=>({...t,clause:type}))],
          clause:{...right,type,note:isSub?`${conj.text} 引导状语从句，补充主句条件、时间或原因。`:`${conj.text} 连接两个并列分句。`}
        });
      }
    }
    // Zero-that object clause: "We believe the certificate has been renewed."
    for (let i=1;i<tokens.length-2;i++) {
      if (!objectVerb.test(tokens[i].lemma)) continue;
      if (grammarParticiple(tokens[i]) &&
          (tokens[i-1].types.includes('名词') || (tokens[i-1].pos==='待确认' && ['冠词','限定词'].includes(tokens[i-2]?.pos))) &&
          (tokens[i+1]?.pos==='介词' || tokens[i+1]?.pos==='副词' || ['last','next'].includes(tokens[i+1]?.key))) continue;
      const before=parse(tokens.slice(0,i+1));
      const after=parse(tokens.slice(i+1));
      if (before.verb && before.tokens.at(-1)?.role==='谓语' && after.verb) {
        return finalize({
          ...before,
          pattern:'S + V + O',
          tokens:[...before.tokens,...after.tokens.map(t=>({...t,clause:'宾语从句'}))],
          clause:{...after,type:'宾语从句',note:`省略了引导词 that，从句整体作 ${before.verb} 的宾语。`}
        });
      }
    }
    return finalize(simpleClause(tokens));
  }
  if (markers.length!==1 || tokens.length>100) return finalize(uncertain);
  const at=markers[0], marker=tokens[at], before=tokens.slice(0,at), after=tokens.slice(at+1);
  if (!after.length) return finalize(uncertain);
  // Try each clause on copies so rejected splits cannot leak guessed roles.
  const main=parse(before);
  if (['that','whether'].includes(marker.key) && objectVerb.test(main.verb) &&
      (main.tokens.at(-1)?.role==='谓语' || (marker.key==='whether' && main.tokens.at(-1)?.role==='宾语'))) {
    const sub=parse(after);
    if (!sub.verb) return finalize(uncertain);
    const link={...marker,pos:'连词',role:'引导词',clause:'宾语从句'};
    return finalize({...main,pattern:'S + V + O',tokens:[...main.tokens,link,...sub.tokens.map(t=>({...t,clause:'宾语从句'}))],
      clause:{...sub,type:'宾语从句',note:`${marker.text} 引出的内容整体作 ${main.verb} 的宾语。`}});
  }
  if (marker.key==='whether' || at<1 || !before.at(-1).types.includes('名词')) return finalize(uncertain);
  const link={...marker,pos:'代词',types:['代词']};
  const subjectRelative=after[0].types.includes('动词') || after[0].pos==='情态动词';
  // With an object antecedent the relative clause runs to the end. Otherwise
  // find a second finite predicate for the main subject, keeping auxiliaries together.
  const trailing=main.verb && main.tokens.at(-1).role==='宾语';
  for (let cut=after.length;cut>=1;cut--) {
    if (trailing && cut!==after.length) break;
    if (!trailing && (!after[cut] || !after[cut].types.some(pos=>['动词','情态动词'].includes(pos)))) continue;
    if (!trailing && (['have','be','do'].includes(after[cut-1].lemma) || after[cut-1].pos==='情态动词')) continue;
    const outer=trailing?main:parse([...before,...after.slice(cut)]);
    if (!outer.verb || (!trailing && outer.tokens[at]?.role!=='谓语')) continue;
    const inner=after.slice(0,cut);
    const sub=parse(subjectRelative?[link,...inner]:[...inner,link]);
    if (!sub.verb || (!subjectRelative && sub.tokens.at(-1).role!=='宾语')) continue;
    if (sub.tokens.some(t=>['have','be','do'].includes(t.lemma) && t.role==='宾语')) continue;
    if (!subjectRelative) sub.tokens.unshift(sub.tokens.pop());
    return finalize({...outer,tokens:[...outer.tokens.slice(0,at),...sub.tokens.map(t=>({...t,clause:'定语从句'})),...outer.tokens.slice(at)],
      clause:{...sub,type:'定语从句',note:`${marker.text} 引导的从句修饰 ${before.at(-1).text}，关系代词在从句中作${subjectRelative?'主语':'宾语'}。`}});
  }
  return finalize(uncertain);
}
