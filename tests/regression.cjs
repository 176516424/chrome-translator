const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
function environment(files,options={}) {
  const ctx = vm.createContext({AbortController,AbortSignal,crypto,TextEncoder,URL,URLSearchParams,DOMException,clearTimeout,setTimeout,...options});
  ctx.importScripts = (...list) => list.forEach(file => vm.runInContext(read(file),ctx,{filename:file}));
  ctx.importScripts(...files);
  return ctx;
}
test('extension pages reference existing assets and IDs',() => {
  const m = JSON.parse(read('manifest.json'));
  for (const page of [m.action.default_popup,m.options_page,'book.html']) {
    const html = read(page);
    const scripts = [];
    for (const [,file] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert(fs.existsSync(path.resolve(__dirname,'..',file)),file);
      if (file.endsWith('.js')) scripts.push(read(file));
    }
    new vm.Script(scripts.join('\n'));
    for (const [,id] of scripts.join('\n').matchAll(/\$\('([\w-]+)'\)/g)) assert(html.includes(`id="${id}"`),id);
  }
});
test('model survives a completed request cancellation, including a cache hit',async () => {
  const ctx = environment(['native-engine.js']);
  const controller = new AbortController();
  const api = {availability:async()=> 'available',create:async opts=>opts};
  const model = await ctx.loadModel(api,{},'test',{signal:controller.signal,status(){}});
  controller.abort();
  assert(!model.signal.aborted);
  assert.equal(await ctx.loadModel(api,{},'test',{signal:new AbortController().signal}),model);
});
const sample = {text:'Certificate',result:'证书',from:'en',to:'zh',tags:'工作',note:'备注'};
test('grammar quiz: distinct IDs, four choices, review and cumulative accuracy',()=>{
  const ctx=environment(['shared/quiz.js']);
  const bank=vm.runInContext('quizBank',ctx);
  assert.equal(new Set(bank.map(q=>q.id)).size,64);
  for (const type of ['role','pos','form','tense']) assert.equal(bank.filter(q=>q.type===type).length,16);
  for (const q of bank) {
    assert.equal(new Set(q.options).size,4);
    assert(q.skill && ['基础','进阶','挑战'].includes(q.level));
    assert(q.options.includes(q.answer) && q.reason);
  }
  const scores={};
  assert.equal(ctx.quizSummary(scores).accuracy,'—');
  assert.throws(()=>ctx.scoreQuiz(scores,'fake','主语'));
  assert.throws(()=>ctx.scoreQuiz(scores,'r1','test'));
  assert.equal(ctx.scoreQuiz(scores,'r1','宾语'),false);
  assert.equal(ctx.quizSummary(scores).errors.length,1);
  assert.equal(ctx.scoreQuiz(scores,'r1','主语'),true);
  assert.equal(ctx.quizSummary(scores).errors.length,0);
  assert.equal(ctx.quizSummary(scores).accuracy,'50%');
});
test('quiz plan: unique daily credits, midnight reset, mistakes first, old scores preserved',()=>{
  const ctx=environment(['shared/quiz.js']);
  const scores={r1:{attempts:2,correct:1,last:'谓语'}};
  const day='2026-12-25';
  const plan=ctx.quizPlan(scores,'',day);
  assert.equal(plan.queue.length,8);
  assert.equal(plan.queue[0].id,'r1');
  for (const q of plan.queue) ctx.scoreQuiz(scores,q.id,q.answer,day);
  ctx.scoreQuiz(scores,'r1','主语',day);
  assert.equal(ctx.quizPlan(scores,'',day).done,8);
  assert.equal(ctx.quizPlan(scores,'',day).queue.length,0);
  assert.equal(ctx.quizPlan(scores,'','2026-12-26').done,0);
  assert.equal(scores.r1.attempts,4);
  assert.equal(ctx.quizDay(new Date(2026,11,25,23,59)),day);
});
test('learning: combine word and quiz dates, deduplicate repeats and keep old dates without inventing accuracy',()=>{
  const ctx=environment(['vocabulary.js','shared/quiz.js','shared/learning.js']);
  const now=new Date(2028,2,1,12).getTime();
  const entries=[{reviewDays:['2028-02-28','2028-02-28','2028-03-01','2028-03-02']}];
  const scores={r1:{day:'2028-2-29',attempts:3,correct:1,last:'宾语'}};
  const initial=ctx.learningDays(entries,scores,now);
  assert.equal(initial.streak,3);
  assert.equal(initial.days.get('2028-02-28').words,1);
  assert.equal(initial.days.has('2028-03-02'),false);
  assert.equal(ctx.learningReport(initial.days,new Date(2028,1,29),true).accuracy,'—');
  ctx.scoreQuiz(scores,'r1','主语','2028-3-1');
  ctx.scoreQuiz(scores,'r1','宾语','2028-3-1');
  const {days,streak}=ctx.learningDays(entries,scores,now);
  assert.equal(streak,3);
  const week=ctx.learningReport(days,now,false);
  assert.equal(week.first,'2028-02-28');assert.equal(week.last,'2028-03-05');
  assert.equal(week.active,3);assert.equal(week.words,2);assert.equal(week.quiz,2);
  assert.equal(week.accuracy,'50%');assert.equal(week.attempts,2);
  const month=ctx.learningReport(days,now,true);
  assert.equal(month.active,1);assert.equal(month.quiz,1);assert.equal(month.words,1);
  assert.equal(ctx.learningDays(entries,scores,new Date(2028,2,4)).streak,0);
});
test('learning: custom daily target, rollover and year boundary',()=>{
  const ctx=environment(['vocabulary.js','shared/quiz.js','shared/learning.js']);
  const scores={};
  ctx.scoreQuiz(scores,'r1','主语','2026-12-31');
  assert.equal(ctx.quizPlan(scores,'','2026-12-31','1').queue.length,0);
  assert.equal(ctx.quizPlan(scores,'','2027-1-1','12').queue.length,12);
  assert.equal(ctx.quizPlan(scores,'','2027-1-1',999).target,64);
  const now=new Date(2027,0,1);
  const {days,streak}=ctx.learningDays([],scores,now);
  assert.equal(streak,1);
  assert.equal(ctx.learningReport(days,now,false).first,'2026-12-28');
  assert.equal(ctx.learningReport(days,now,true).active,0);
});
test('quiz report: two distinct questions required, 75 percent clears weakness',()=>{
  const ctx=environment(['shared/quiz.js']), scores={};
  const weak=()=>ctx.quizSkillsReport(scores).filter(x=>x.weak);
  ctx.scoreQuiz(scores,'r1','宾语');
  assert.equal(weak().length,0);
  ctx.scoreQuiz(scores,'r2','谓语');
  assert.equal(weak()[0].skill,'主谓宾与状语');
  ctx.scoreQuiz(scores,'r1','主语');ctx.scoreQuiz(scores,'r2','谓语');
  assert.equal(weak().length,0);
});
test('grammar quiz: persisted separately and unavailable to web content',async()=>{
  const store=new Map(),event={addListener(){}};
  const ctx=environment(['vocabulary.js','shared/quiz.js','vocabulary-worker.js'],{
    chrome:{runtime:{getURL:()=> 'chrome-extension://test/',onMessage:event,onStartup:event},storage:{local:{get:async defaults=>defaults}}},
    selectionConfig:async()=>({granted:true}),
    localDatabase:async(db,table,op,a,b)=>op==='get'?structuredClone(store.get(a)):store.set(b,structuredClone(a))
  });
  const sender={url:'chrome-extension://test/book.html'}, msg={action:'quizAnswer',question:'p1',choice:'名词'};
  assert((await ctx.processBook(msg,{url:'https://example.org'})).hidden);
  assert.equal(store.size,0);
  assert.equal((await ctx.processBook(msg,sender)).correct,false);
  assert.equal((await ctx.processBook({action:'quizStats'},sender)).scores.p1.attempts,1);
  assert.deepEqual([...store.keys()],['grammarQuiz']);
});
test('grammar: only accept English sentences in reading mode',()=>{
  const {readingSentences,checkReadingSentence}=environment(['dictionary/database.js','shared/grammar.js']);
  function validate(text) {
    const sentences=readingSentences(text);
    for (const sentence of sentences) checkReadingSentence(sentence,new Map());
    return sentences.length;
  }
  for (const text of ['你好','I like 苹果。','hello','hello world','good morning','a new certificate',
    'in the morning','to read books','running fast','Bonjour le monde.','Hola mundo!',
    '1234','https://example.com','I work. Hello.', 'I work. 你好。','x'.repeat(2001)]) {
    assert.throws(()=>validate(text),/英文句子/,text);
  }
  for (const text of ['I work','She runs.',"I'm ready.",'Are you ready?', 'Please open the door.',
    'The system sends a new certificate.', 'The certificate has been renewed.', 'I have 2 cats.']) {
    assert.equal(validate(text),1,text);
  }
  assert.equal(validate('I study English. She likes it.'),2);
});
test('grammar: clause patterns, context and conservative fallback',()=>{
  const {analyzeEnglish}=environment(['dictionary/database.js','shared/grammar.js']);
  const index=new Map([['he',['名词']],['certificate',['名词','动词']]]);
  for (const [sentence,pattern] of [
    ['The system crashed.','S + V'],['We renewed the certificate.','S + V + O'],
    ['The certificate is valid.','S + V + C'],['He sent me an email.','S + V + IO + DO'],
    ['We found the configuration incorrect.','S + V + O + C'],
    ['Had the server failed, we would have restarted it.','结构待确认']
  ]) assert.equal(analyzeEnglish(sentence,index).pattern,pattern,sentence);
  const {tokens}=analyzeEnglish('The system records all authentication records.');
  assert.equal(tokens[2].lemma,'record');
  assert.equal(tokens[2].pos,'动词');
  assert.equal(tokens[5].pos,'名词');
  assert.equal(tokens[5].role,'宾语');
  assert.equal(analyzeEnglish('He sent me an email.',index).tokens[0].pos,'代词');
  assert.equal(analyzeEnglish('The certificate has expired.').tokens.at(-1).role,'谓语');
  assert.match(analyzeEnglish('The certificate has been successfully renewed.').pattern,/被动/);
});
test('grammar: distinguish tense, voice, aspect and modal forms',()=>{
  const {analyzeEnglish}=environment(['dictionary/database.js','shared/grammar.js']);
  for (const [text,tense,voice] of [
    ['She reads a book.','一般现在时','主动语态'],['They sent an email.','一般过去时','主动语态'],
    ['The team will finish the project.','一般将来时','主动语态'],
    ['The certificate has been successfully renewed.','现在完成时','疑似被动语态'],
    ['The system is being updated.','现在进行时','疑似被动语态'],
    ['They had been waiting.','过去完成进行时','主动语态'],
    ['She was reading a book.','过去进行时','主动语态'],
    ['We will have finished the project.','将来完成时','主动语态'],
    ['We should check the system.','情态动词','主动语态'],
    ['The certificate is valid.','一般现在时','系表结构']
  ]) {
    const a=analyzeEnglish(text);
    assert.equal(a.tense,tense,text);assert.equal(a.voice,voice,text);
    assert.match(a.explanation,/\p{Script=Han}/u);
  }
});
test('grammar: separate relative and object clauses without dropping or reordering words',()=>{
  const {analyzeEnglish}=environment(['dictionary/database.js','shared/grammar.js']);
  for (const [text,type,main,sub] of [
    ['The system that was updated has failed.','定语从句','现在完成时','一般过去时'],
    ['The engineer who fixed the server is happy.','定语从句','一般现在时','一般过去时'],
    ['The certificate which we renewed is valid.','定语从句','一般现在时','一般过去时'],
    ['I saw the man who fixed the server.','定语从句','一般过去时','一般过去时'],
    ['We believe that the server has failed.','宾语从句','一般现在时','现在完成时'],
    ['She said that she had finished the work.','宾语从句','一般过去时','过去完成时'],
    ['We wonder whether she will come.','宾语从句','一般现在时','一般将来时']
  ]) {
    const a=analyzeEnglish(text);
    assert.equal(a.clause?.type,type,text);assert.equal(a.tense,main,text);assert.equal(a.clause.tense,sub,text);
    assert.equal(a.tokens.map(t=>t.text).join(' '),text.slice(0,-1));
  }
  assert.equal(analyzeEnglish('I know that the person who left was right.').pattern,'结构待确认');
});
test('grammar: adverbial, compound, zero-that, questions, core and phrases',()=>{
  const {analyzeEnglish}=environment(['dictionary/database.js','shared/grammar.js']);
  const lead=analyzeEnglish('Although the server crashed, the team recovered the data.');
  assert.equal(lead.clause?.type,'状语从句');
  assert.equal(lead.tense,'一般过去时');
  assert.equal(lead.core?.subject,'the team');
  assert.equal(lead.core?.predicate,'recovered');
  const trail=analyzeEnglish('The client rejects the connection because the certificate expired.');
  assert.equal(trail.clause?.type,'状语从句');
  assert.equal(trail.core?.predicate,'rejects');
  const compound=analyzeEnglish('The server crashed and the team fixed the issue.');
  assert.equal(compound.clause?.type,'并列分句');
  const zeroThat=analyzeEnglish('We believe the certificate has been renewed.');
  assert.equal(zeroThat.clause?.type,'宾语从句');
  assert.match(zeroThat.clause?.note,/省略/);
  const q1=analyzeEnglish('Did the system send a new certificate?');
  assert.match(q1.pattern,/^疑问句/);
  assert.equal(q1.tense,'一般过去时');
  assert.equal(q1.tokens.map(t=>t.text).join(' '),'Did the system send a new certificate');
  const q2=analyzeEnglish('Is the certificate valid?');
  assert.match(q2.pattern,/^疑问句.*S \+ V \+ C/);
  assert.equal(q2.voice,'系表结构');
  const ph=analyzeEnglish('The service depends on a valid certificate in order to verify requests.');
  assert.deepEqual([...ph.phrases.map(p=>p.phrase)],['depend on','in order to']);
});
test('grammar eval: fixture corpus passes',()=>{
  const {grammarEvalCases,evaluateGrammarEval}=require('./grammar-eval.cjs');
  const {analyzeEnglish}=environment(['dictionary/database.js','shared/grammar.js']);
  assert(grammarEvalCases.length>=135,`corpus too small: ${grammarEvalCases.length}`);
  const report=evaluateGrammarEval(text=>analyzeEnglish(text,new Map()),grammarEvalCases);
  assert.equal(report.failed,0,report.failures.map(f=>`[${f.group}] "${f.text}" -> ${f.gotPattern} (${f.gotType}/${f.wantType}, ${f.gotTV})`).join('\n'));
});
test('grammar: classify without a dictionary, preserve multiple dictionary labels',()=>{
  const ctx=environment(['dictionary/database.js','shared/grammar.js']);
  assert.equal(ctx.classifyEntry({...sample,text:'sends'}).lemma,'send');
  assert.equal(ctx.classifyEntry({...sample,text:'take off'}).wordType,'短语');
  assert.equal(ctx.classifyEntry({...sample,text:'We work'}).wordType,'句子');
  assert.equal(ctx.classifyEntry({...sample,text:'unknownxyz'}).partsOfSpeech.length,0);
  assert.deepEqual([...ctx.dictionaryPOS('noun, verb /test/ noun')],['名词','动词']);
});
test('reading: paragraph boundaries, long sentences and request limits',()=>{
  const {readingSegments}=environment(['native-engine.js']);
  const text='长句🙂'.repeat(700);
  const parts=readingSegments('first\r\n\n'+text);
  assert.equal(parts.shift(),'first');
  assert(parts.every(p=>p.length<=800 && !/^[\uDC00-\uDFFF]/.test(p)));
  assert.equal(parts.join(''),text);
  assert.throws(()=>readingSegments('a\n'.repeat(41)),/40/);
  assert.throws(()=>readingSegments('a'.repeat(12001)),/12000/);
});
test('terms: reject malformed and duplicate normalized keys',()=>{
  const {parseTerms}=environment(['dictionary/database.js']);
  assert.throws(()=>parseTerms('test ='));
  assert.throws(()=>parseTerms('one two=a\nONE   TWO=b'));
  assert.equal(parseTerms('ABC = a=b').get('abc'),'a=b');
});
test('highlight: separate study levels',()=>{
  const {learningWords}=environment(['vocabulary.js']);
  const items=[{...sample,level:'学习中'},{...sample,text:'new',level:'未掌握'}];
  assert.deepEqual([...learningWords(items,'学习中')],['certificate']);
  assert.deepEqual([...learningWords(items,'未掌握')],['new']);
});
test('practice: cloze, dictation and normalized answers',()=>{
  const ctx=environment(['vocabulary.js']);
  const sentence={...sample,text:'Please check the certificate.'};
  const card=ctx.drillCard(sentence,'cloze',()=>.99);
  assert.equal(card.expected,'certificate');
  assert(!card.prompt.includes(card.expected));
  assert.equal(ctx.drillCard(sample,'cloze'),undefined);
  assert.equal(ctx.drillCard({...sample,from:'zh'},'dictation'),undefined);
  assert(ctx.drillMatches('please CHECK   the certificate',ctx.drillCard(sentence,'dictation').expected));
  assert(!ctx.drillMatches('certifcate',sample.text));
});
test('highlight: keep only distinct unmastered English words',()=>{
  const ctx=environment(['vocabulary.js']);
  assert.deepEqual([...ctx.learningWords([sample,{...sample,text:'certificate'},
    {...sample,text:'test',level:'已掌握'},{...sample,text:'take off'},{...sample,text:'word',from:'fr'}])],['certificate']);
});
test('speech: prefer local British voice when selected',()=>{
  let spoken;
  const ctx=environment(['speech.js'],{SpeechSynthesisUtterance:class {},speechSynthesis:{getVoices:()=>['en-US','en-GB'].map(lang=>({lang,localService:true})),speak:u=>spoken=u}});
  ctx.createReader(()=>{}).play([{code:'en',text:'test',button:{dataset:{},setAttribute(){}}}],{speechEnabled:true,englishAccent:'en-GB',speechRate:'1',speechVolume:'90'});
  assert.equal(spoken.lang,'en-GB');
});
test('dictionary: marked examples support inline or following translations',()=>{
  const {exampleParts}=environment(['dictionary/render.js']);
  assert.equal(exampleParts('◆ Take off. 起飞。').en,'Take off.');
  assert.equal(exampleParts('◆ Take off. 起飞。').zh,'起飞。');
  assert.equal(exampleParts('► Come here.','过来。').paired,true);
  assert.equal(exampleParts('◇ Try again.','verb').zh,'');
  assert.equal(exampleParts('n. definition'),undefined);
});
test('dictionary: distinguish short queries from sentences',()=>{
  const {wordLike}=environment(['dictionary/database.js']);
  for (const text of ['certificate','take   off','证书',"don't",'well-known']) assert.ok(wordLike(text),text);
  for (const text of ['The certificate has expired.','这是一个完整的句子','one two three four five','']) assert.ok(!wordLike(text),text);
});
test('dictionary: quoted lines, escaped quotes, split CRLF and homographs',()=>{
  const ctx=environment(['dictionary/database.js','dictionary/csv.js']);
  const csv=ctx.dictionaryParser();
  for (const ch of '\ufeffword,definition\r\nTest,"a,""b""\r\nc"\r\ntest,二\n,skip\nTake   Off,短语') csv.push(ch);
  const {entries,count,skipped}=csv.finish();
  assert.equal(count,3);
  assert.equal(skipped,1);
  assert.equal(entries.size,2);
  assert.equal(entries.get('test').join('|'),'a,"b"\nc|二');
  assert.equal(entries.get(ctx.dictionaryKey(' TAKE off '))[0],'短语');
});
test('dictionary: rejects malformed imports and oversized lookups',()=>{
  const ctx=environment(['dictionary/database.js','dictionary/csv.js']);
  for(const text of ['title,notes\na,b','word,definition\na,"b','word,definition\na,b,c','word,definition\n']) {
    assert.throws(()=>{ const csv=ctx.dictionaryParser();csv.push(text);csv.finish(); });
  }
  assert.throws(()=>ctx.exactDictionary('x'.repeat(513)),/512/);
});
test('dictionary: English inflections, transpositions and spelling ranking',()=>{
  const ctx=environment(['dictionary/database.js']);
  for (const [word,root] of Object.entries({certificates:'certificate',investigating:'investigate',deployed:'deploy',running:'run',studies:'study',went:'go',children:'child'})) {
    assert(ctx.baseForms(word).includes(root),word);
  }
  assert.equal(ctx.spellingDistance('teh','the',1),1);
  assert.equal(ctx.spellingMatches('certifcate',['certain','certificate','certificates'])[0],'certificate');
});
test('stats: preserve legacy review, deduplicate same-day grades and restore JSON',()=>{
  const ctx=environment(['vocabulary.js']);
  const now=+new Date(2027,0,1,9);
  const old={...sample,level:'学习中',reviewed:ctx.reviewDay(now,-1)};
  assert.equal(ctx.studyStats([old],7,now).streak,1);
  ctx.gradeCard(old,'已掌握',now);
  ctx.gradeCard(old,'已掌握',now+60000);
  const raw=JSON.parse(ctx.bookSnapshot([old],'json')).items;
  const restored=ctx.mergeBook([],raw,{initialLevel:'未掌握'});
  const stats=ctx.studyStats([...restored,{level:'未掌握'}],7,now);
  assert.equal(stats.total,2);
  assert.equal(stats.streak,2);
  assert.equal(stats.mastery,50);
  assert.equal(stats.series.at(-1).day,'2027-01-01');
  assert.equal(stats.series.at(-2).count,1);
  assert.equal(ctx.dailyPlan(restored,20,now).completed,1);
  assert.throws(()=>ctx.bookEntry({...sample,reviewDays:['2027-02-30']},{}),/日期/);
});
test('stats: empty state, broken streak and 7/30 day boundaries',()=>{
  const ctx=environment(['vocabulary.js']);
  const now=+new Date(2024,2,1,13);
  const item={level:'已掌握',reviewDays:[-30,-29,-7,-6,-2].map(i=>ctx.dayKey(ctx.reviewDay(now,i)))};
  assert.equal(ctx.studyStats([],7,now).mastery,null);
  assert.equal(ctx.studyStats([item],7,now).streak,0);
  assert.equal(ctx.studyStats([item],7,now).total,2);
  assert.equal(ctx.studyStats([item],30,now).active,4);
  assert.equal(ctx.studyStats([item],30,now).series.at(-2).day,'2024-02-29');
});
test('daily plan: due before new, goal, local midnight and repeat grading',()=>{
  const ctx=environment(['vocabulary.js']);
  const now=+new Date(2026,11,31,23,58);
  const fresh={created:now};
  const old={created:now-1000,reviewed:ctx.reviewDay(now,-6),level:'学习中'};
  const future={created:now,reviewed:ctx.reviewDay(now,-1),level:'已掌握'};
  const list=[fresh,future,old];
  assert.equal(ctx.dailyPlan(list,'1',now).queue[0],old);
  ctx.gradeCard(old,'已掌握',now);
  assert.equal(old.interval,4);
  ctx.gradeCard(old,'已掌握',now+1000);
  assert.equal(old.interval,4);
  assert.equal(ctx.dailyPlan(list,1,now).queue.length,0);
  assert.equal(ctx.dailyPlan(list,2,now).completed,1);
  assert.equal(ctx.dailyPlan(list,2,now).queue[0],fresh);
  assert.equal(ctx.dailyPlan(list,1,+new Date(2027,0,1)).completed,0);
  ctx.gradeCard(old,'已掌握',ctx.dueDate(old));
  assert.equal(old.interval,7);
  ctx.gradeCard(old,'未掌握',now);
  assert.equal(ctx.dueDate(old),+new Date(2027,0,1));
});
test('badge clears after goal and when disabled',async()=>{
  const event={addListener(){}};
  let label;
  const chrome={runtime:{onInstalled:event,onStartup:event},alarms:{onAlarm:event},storage:{onChanged:event},
    action:{setBadgeBackgroundColor(){},setBadgeText({text}){label=text;},setTitle(){}}};
  const ctx=environment(['vocabulary.js','reminders.js'],{chrome});
  const items=[{created:Date.now()},{created:Date.now()}];
  const prefs={dailyGoal:'1',reviewBadge:true};
  await ctx.updateReviewBadge(items,prefs);
  assert.equal(label,'1');
  ctx.gradeCard(items[0],'学习中');
  await ctx.updateReviewBadge(items,prefs);
  assert.equal(label,'');
  await ctx.updateReviewBadge(items,{dailyGoal:'20',reviewBadge:false});
  assert.equal(label,'');
});
test('review: shuffle visits each filtered item once without changing list order',()=>{
  const ctx=environment(['vocabulary.js']);
  const source=[1,2,3,4];
  const deck=ctx.shuffleCards(source,()=>0);
  assert.deepEqual(source,[1,2,3,4]);
  assert.deepEqual(deck,[2,3,4,1]);
  assert.deepEqual(ctx.shuffleCards([]),[]);
});
test('book: English case, language direction, JSON round trip and source privacy',()=>{
  const ctx=environment(['vocabulary.js']);
  const prefs={initialLevel:'未掌握',ignoreCase:true};
  const items=ctx.mergeBook([], [{...sample,origin:'https://example.org/a?query=1'}, {...sample,text:' certificate '},{...sample,to:'ja'}],prefs);
  assert.equal(items.length,2);
  assert.equal(items[0].origin,'');
  assert.equal(ctx.bookEntry({...sample,origin:'https://example.org/a?foo=bar#ref'},{...prefs,keepOrigin:true}).origin,'https://example.org/a');
  const restored=ctx.mergeBook([],JSON.parse(ctx.bookSnapshot(items,'json')).items,prefs);
  assert.equal(restored[0].note,'备注');
  assert.equal(ctx.mergeBook(items,restored,prefs).length,2);
  assert.match(ctx.bookSnapshot(items,'md'),/证书/);
  assert.throws(()=>ctx.mergeBook(items,[{...sample,text:''}],prefs));
});
test('topics: match bilingual keywords, phrases and contexts, not substrings or notes',()=>{
  const ctx=environment(['vocabulary.js']);
  const rules=ctx.topicRules('云服务 = cloud, k8s\n证书认证 = PKI');
  const topics=(text,extra={})=>[...ctx.inferTopics({text,...extra},rules)];
  assert.deepEqual(topics('Certificate'),['技术英语','证书认证']);
  assert.deepEqual(topics('PKI'),['技术英语','证书认证']);
  assert.deepEqual(topics('cafeteria',{note:'cloud'}),[]);
  assert.deepEqual(topics('ROOT   cause'),['技术英语','问题排查']);
  assert.deepEqual(topics('unknown',{result:'数据库'}),['技术英语','数据库']);
  assert.deepEqual(topics('visit',{contexts:[{sentence:'Visit the cloud.'}]}),['云服务']);
  assert.throws(()=>ctx.topicRules('bad='));
  assert.throws(()=>ctx.topicRules('未归类=abc'));
  assert.throws(()=>ctx.topicRules('group='+Array(302).fill('abc').join(',')));
});
test('topics: automatic classification, explicit batch, manual override and backups',async()=>{
  const store=new Map(),event={addListener(){}};
  const ctx=environment(['dictionary/database.js','shared/grammar.js','vocabulary.js','vocabulary-worker.js'],{
    chrome:{runtime:{getURL:()=> 'chrome-extension://test/',onMessage:event,onStartup:event},storage:{local:{get:async defaults=>({...defaults,backupMd:false,backupJson:false})}}},
    localDatabase:async(db,table,op,a,b)=>op==='get'?structuredClone(store.get(a)):store.set(b,structuredClone(a))
  });
  const run=msg=>ctx.processBook(msg,{url:'chrome-extension://test/book.html'});
  const read=async()=>(await run({action:'list'})).items[0];
  const {id}=await run({action:'add',item:sample});
  await run({action:'review',id,level:'学习中'});
  const old=await read();
  assert.deepEqual(old.topics,['技术英语','证书认证']);
  const rules='项目甲 = certificate';
  await run({action:'topicRules',rules,previous:''});
  assert.deepEqual((await read()).topics,old.topics);
  const topics=[...old.topics,'项目甲'];
  const batch={action:'applyTopics',rules,changes:[{id,topics}]};
  await assert.rejects(run({...batch,rules:''}),/规则已变更/);
  await run(batch);
  const row=await read();
  assert.deepEqual(row.topics,topics);
  for (const k of ['tags','level','reviewed','note','id']) assert.equal(row[k],old[k]);
  await run({action:'edit',id,item:{...sample,topicText:'专用',autoTopics:false}});
  assert.equal((await run(batch)).added,0);
  const manual=await read();
  assert.deepEqual(manual.topics,['专用']);
  assert.match(ctx.bookSnapshot([manual],'md'),/专用/);
  const data=JSON.parse(ctx.bookSnapshot([manual],'json'));
  assert.equal(ctx.mergeBook([],data.items,{})[0].manualTopics,true);
  await run({action:'edit',id,item:{...sample,topicText:'',autoTopics:true}});
  assert.deepEqual((await read()).topics,topics);
});
test('book: confirmed legacy classification preserves progress, context POS survives JSON round trip',async()=>{
  const store=new Map(),event={addListener(){}};
  const ctx=environment(['dictionary/database.js','shared/grammar.js','vocabulary.js','vocabulary-worker.js'],{
    chrome:{runtime:{getURL:()=> 'chrome-extension://test/',onMessage:event,onStartup:event},storage:{local:{get:async defaults=>({...defaults,backupMd:false,backupJson:false})}}},
    localDatabase:async(db,table,op,a,b)=>op==='get'?structuredClone(store.get(a)):store.set(b,structuredClone(a))
  });
  const run=msg=>ctx.processBook(msg,{url:'chrome-extension://test/book.html'});
  const old=ctx.bookEntry({...sample,level:'已掌握',reviewed:Date.now()},{});
  store.set('items',[old]);
  const change={id:old.id,...ctx.classifyEntry(old)};
  assert.equal((await run({action:'list'})).items[0].wordType,undefined);
  await run({action:'classify',changes:[change]});
  const row=(await run({action:'list'})).items[0];
  for (const key of ['reviewed','tags','note','level','id']) assert.equal(row[key],old[key]);
  assert.equal(row.partsOfSpeech[0],'名词');
  await run({action:'add',item:{...sample,text:'record',contextPOS:'动词'}});
  const json=JSON.parse(ctx.bookSnapshot((await run({action:'list'})).items,'json'));
  assert.equal(ctx.mergeBook([],json.items,{})[0].partsOfSpeech.join(),'动词');
});
test('contexts: opt-in, append, deduplicate, preserve review, edit and remove',async()=>{
  const store=new Map(),event={addListener(){}};
  let keepContext=false,granted=true;
  const ctx=environment(['dictionary/database.js','shared/grammar.js','vocabulary.js','vocabulary-worker.js'],{
    chrome:{runtime:{getURL:()=> 'chrome-extension://test/',onMessage:event,onStartup:event},storage:{local:{get:async defaults=>({...defaults,keepContext,backupMd:false,backupJson:false})}}},
    selectionConfig:async()=>({granted}),
    localDatabase:async(db,table,op,a,b)=>op==='get'?structuredClone(store.get(a)):store.set(b,structuredClone(a))
  });
  const run=(msg,external=false)=>ctx.processBook(msg,{url:external?'https://example.org':'chrome-extension://test/popup.html'});
  const verb={sentence:'We record the issue.',offset:3,word:'record',meaning:'记录',pos:'动词',role:'谓语'};
  const noun={sentence:'The record is valid.',offset:4,word:'record',meaning:'档案',pos:'名词',role:'主语'};
  const item={...sample,text:'record',context:verb,contexts:[noun],contextPOS:'动词'};
  const {id}=await run({action:'add',item});
  const read=async()=> (await run({action:'list'})).items[0];
  assert.equal((await read()).contexts.length,0);
  keepContext=true;granted=false;
  assert.equal((await run({action:'lookup',item},true)).canAppend,false);
  granted=true;
  await run({action:'review',id,level:'学习中'});
  const reviewed=(await read()).reviewed;
  assert.equal((await run({action:'lookup',item})).canAppend,true);
  await run({action:'add',item,id});
  await run({action:'add',item,id});
  await run({action:'add',item:{...item,context:noun},id},true);
  const row=await read();
  assert.equal(row.contexts.length,2);
  assert.equal(row.contexts[1].role,'主语');
  assert.equal(row.reviewed,reviewed);
  assert(row.partsOfSpeech.includes('名词') && row.partsOfSpeech.includes('动词'));
  assert.match(ctx.bookSnapshot([row],'md'),/The record is valid/);
  const data=JSON.parse(ctx.bookSnapshot([row],'json'));
  assert.equal(ctx.mergeBook([],data.items,{})[0].contexts.length,2);
  await run({action:'changeContext',id,context:noun,meaning:'记录项'});
  assert.equal((await read()).contexts[1].meaning,'记录项');
  await run({action:'changeContext',id,context:verb,remove:true});
  assert.equal((await read()).contexts.length,1);
  keepContext=false;
  await assert.rejects(run({action:'add',id,item}),/变更/);
});
test('contexts: blank the selected occurrence, dictate the whole sentence, validate offsets',()=>{
  const ctx=environment(['vocabulary.js']);
  const sentence='The system records all records.';
  const context={sentence,offset:sentence.lastIndexOf('records'),word:'records',meaning:'记录'};
  const item={...sample,contexts:[ctx.cleanContext(context)]};
  const blank=ctx.drillCard(item,'contextBlank');
  assert.equal(blank.prompt,'The system records all _____.');
  assert.equal(blank.expected,'records');
  assert.equal(ctx.drillCard(item,'contextListen').expected,sentence);
  assert.throws(()=>ctx.cleanContext({...context,offset:0}));
  assert.throws(()=>ctx.bookEntry({...item,contexts:Array(21).fill(context)},{}));
});
test('book: add, edit, backup, conflict protection and deletion',async()=>{
  const store=new Map(),files=new Map();
  const dir={queryPermission:async()=> 'granted',getDirectoryHandle:async()=>({getFileHandle:async name=>({
    getFile:async()=>new Blob([files.get(name)||'']),
    createWritable:async()=>{let staged;return {write:s=>staged=s,close:()=>files.set(name,staged),abort:async()=>{}};}
  })})};
  const event={addListener(){}};
  const ctx=environment(['dictionary/database.js','shared/grammar.js','vocabulary.js','vocabulary-worker.js'],{
    chrome:{runtime:{getURL:()=> 'chrome-extension://test/',onMessage:event,onStartup:event},storage:{local:{get:async defaults=>defaults}}},
    journalConfig:async()=>({dir}),journalPermission:{},
    localDatabase:async(db,table,op,a,b)=>op==='get'?structuredClone(store.get(a)):store.set(b,structuredClone(a))
  });
  const run=(action,extra={})=>ctx.processBook({action,item:sample,...extra},{url:'chrome-extension://test/popup.html'});
  const {id}=await run('add');
  assert.equal((await run('add')).id,id);
  assert.equal((await run('list')).items.length,1);
  await run('review',{id,level:'学习中'});
  const reviewed=(await run('list')).items[0];
  assert.equal(reviewed.wordType,'单词');
  assert.equal(reviewed.partsOfSpeech[0],'名词');
  assert.equal(reviewed.level,'学习中');
  assert(reviewed.reviewed>0);
  assert.equal(reviewed.tags,'工作');
  await run('edit',{id,item:{level:'已掌握',tags:'新标签',note:'新备注',partsOfSpeech:['动词']}});
  await run('classify',{changes:[{id,wordType:'单词',partsOfSpeech:['名词']}]});
  assert.equal((await run('list')).items[0].partsOfSpeech[0],'动词');
  assert.match(files.get('vocabulary.md'),/新标签/);
  assert.equal(JSON.parse(files.get('vocabulary.json')).items[0].level,'已掌握');
  files.set('vocabulary.md','manual');
  assert.match((await run('review',{id})).sync,/未覆盖/);
  assert.equal(files.get('vocabulary.md'),'manual');
  await run('remove',{id});
  assert.equal((await run('list')).items.length,0);
});
test('online translation respects permission denial and language detection',async () => {
  let allowed = false, calls = 0;
  const ctx = environment(['native-engine.js','google-engine.js'],{
    chrome:{permissions:{request:async()=>allowed}},fetch:async url => {
      calls++;
      const target = new URL(url).searchParams.get('tl');
      return {ok:true,json:async()=>[[[target==='en'?'Hello':'你好']],null,'zh-CN']};
    }
  });
  const run = () => ctx.translateWeb('你好','auto','auto',{signal:new AbortController().signal,status(){},render(){}});
  await assert.rejects(run(),/授权/);
  assert.equal(calls,0);
  allowed = true;
  assert.equal((await run()).result,'Hello');
});
test('journal preserves external edits, filters duplicates and rotates by date',async () => {
  const ctx = environment(['journal.js']);
  const contents = new Map();
  let conflict = false;
  const dir = {getFileHandle:async name=>({
    getFile:async()=>new Blob([contents.get(name)||'']),
    createWritable:async()=>{ let staged;return {
      seek(offset){assert.equal(offset,Buffer.byteLength(contents.get(name)||''));},
      write(text){staged=(contents.get(name)||'')+text;if(conflict) contents.set(name,'external');},
      close(){contents.set(name,staged);},async abort(){}
    };}
  })};
  const entry = {at:1,day:'2026-12-25',text:'hello',result:'你好',from:'en',to:'zh',unique:true,pair:'en → zh'};
  assert(await ctx.appendJournal(dir,entry,1));
  assert(!await ctx.appendJournal(dir,entry,2));
  assert(await ctx.appendJournal(dir,{...entry,day:'2026-12-26'},3));
  conflict=true;
  await assert.rejects(ctx.appendJournal(dir,{...entry,text:'other'},4),/修改/);
  assert.equal(contents.get('2026-12-25.md'),'external');
});
test('selection domain policy and cross-context cancellation',async () => {
  let listener;
  const event = {addListener(){}}, chrome = {
    runtime:{id:'test',onInstalled:event,onStartup:event,onMessage:{addListener(fn){listener=fn;}}},
    permissions:{onAdded:event,onRemoved:event,getAll:async()=>({origins:[]})},
    storage:{onChanged:event,local:{get:async d=>({...d,exclusions:'skip.test',localSites:'local.test'})}},
    commands:{onCommand:event},contextMenus:{onClicked:event}
  };
  const ctx = environment(['speech.js','shared/preferences.js','selection-worker.js'],{chrome,translateWeb:async(t,s,d,ui)=>{ui.signal.throwIfAborted();throw Error('not cancelled');}});
  assert.equal(await ctx.selectionConfig('https://a.skip.test'),null);
  assert.equal((await ctx.selectionConfig('https://a.local.test')).engine,'native');
  assert.equal((await ctx.selectionConfig('https://notlocal.test')).engine,'web');
  const sender={id:'test',tab:{id:4},documentId:'page',frameId:0,url:'https://example.org'};
  const words=()=>new Promise(resolve=>listener({type:'selection-words'},sender,resolve));
  const page=()=>new Promise(resolve=>listener({type:'selection-web',page:true,text:'example',source:'auto',target:'auto',requestId:42},sender,resolve));
  assert.match((await page()).error,/设置已更改/);
  assert.equal((await words()).length,0);
  chrome.storage.local.get=async d=>({...d,markVocabulary:true,doubleLookup:true,instant:true});
  assert.equal((await words()).length,0);
  chrome.permissions.getAll=async()=>({origins:['https://example.org/*']});
  ctx.bookStore=async()=>[sample];
  ctx.learningWords=rows=>rows.map(item=>item.text);
  assert.equal((await words()).fresh[0],'Certificate');
  assert.equal((await ctx.selectionConfig(sender.url)).instant,false);
  const result=new Promise(resolve=>listener({type:'selection-web',text:'test',requestId:1},sender,resolve));
  listener({type:'selection-cancel',requestId:1},sender,()=>{});
  assert.match((await result).error,/abort/i);
});
test('speech keeps normal words together and uses local voices only',()=>{
  let spoken;
  const ctx=environment(['speech.js'],{SpeechSynthesisUtterance:class {},speechSynthesis:{getVoices:()=>[{lang:'en-US',localService:false},{lang:'en-US',localService:true}],speak:u=>spoken=u}});
  const text='a'.repeat(146)+' translation';
  const chunks=ctx.speechChunks(text);
  assert.equal(chunks.join(''),text);
  assert(chunks.at(-1).includes('translation'));
  ctx.createReader(()=>{}).play([{code:'en',text,button:{dataset:{},setAttribute(){}}}],{speechEnabled:true,speechRate:'1',speechVolume:'90'});
  assert(spoken.voice.localService);
  assert.equal(spoken.volume,.9);
});
test('writing: unavailable API does not contact external services',async()=>{
  const ctx=environment(['writing.js']);
  await assert.rejects(ctx.writeEnglish('hello','proof',null,{}),/未开放 Proofreader/);
  await assert.rejects(ctx.writeEnglish('hello','rewrite','shorter',{}),/未开放 Rewriter/);
});
test('writing: validate edits, model cleanup, download consent and style',async()=>{
  let destroyed=0,confirmed=0;
  const api={availability:async()=> 'downloadable',create:async opts=>({
    proofread:async()=>({correctedInput:'He goes.',corrections:[{startIndex:3,endIndex:5,correction:'goes'},{startIndex:5,endIndex:5,correction:'.'}]}),
    rewrite:async()=>opts.length,destroy(){destroyed++;}
  })};
  const ctx=environment(['writing.js'],{Proofreader:api,Rewriter:api});
  const ui={signal:new AbortController().signal,status(){},confirm(label,fn){confirmed++;return fn();}};
  const answer=await ctx.writeEnglish('He go','proof',null,ui);
  assert.equal(answer.changes.length,2);
  assert.equal(ctx.applyChanges('He go',answer.changes),'He goes.');
  assert.equal(ctx.proofChanges('hi',{correctedInput:'HI',corrections:[{startIndex:6,endIndex:8,correction:'HI'}]}).length,0);
  assert.equal((await ctx.writeEnglish('hello','rewrite','shorter',ui)).result,'shorter');
  assert.equal(destroyed,2);
  assert.equal(confirmed,2);
});
test('phonetics: IPA catalog, phonics rules and confusable words all resolve cleanly',()=>{
  const ctx = environment(['shared/phonetics.js']);
  const groups = vm.runInContext('ipaGroups',ctx);
  const rules = vm.runInContext('phonicsRules',ctx);
  const showcases = vm.runInContext('accentShowcases',ctx);
  const confusables = vm.runInContext('confusableGroups',ctx);
  const lexicon = vm.runInContext('phoneticLexicon',ctx);
  assert.equal(groups.reduce((n,g)=>n+g.items.length,0),44);
  assert.equal(rules.length,17);
  assert.equal(confusables.length,16);
  for (const g of groups) for (const item of g.items) {
    assert(item.tip && item.spellings && item.examples.length>=3);
    for (const w of item.examples) assert(lexicon.has(w),w);
  }
  for (const r of rules) for (const w of r.words) assert(lexicon.has(w),w);
  for (const s of showcases) assert(ctx.analyzeWordPhonetics(s.word).differs,s.word);
  for (const c of confusables) {
    assert.equal(c.words.length,2);
    for (const w of c.words) assert(lexicon.has(w),w);
    for (const s of c.sentences) assert(c.words.includes(s.answer) && s.sentence.includes('_____'));
  }
  assert.equal(ctx.confusableAudioPool().length,14);
  assert.equal(ctx.confusableContextPool().length,32);
});
test('phonetics: syllable splitting, dictionary IPA extraction and phonics matching',()=>{
  const ctx = environment(['shared/phonetics.js']);
  assert.equal(ctx.splitSyllables('Certificate').join('·'),'Cer·tif·i·cate');
  assert.equal(ctx.splitSyllables('table').join('·'),'ta·ble');
  assert.equal(ctx.splitSyllables('paper').join('·'),'pa·per');
  assert.equal(ctx.splitSyllables('checked').join('·'),'checked');
  assert.equal(ctx.splitSyllables('open-source').join('·'),'o·pen·source');
  assert.deepEqual([...ctx.splitSyllables('two words')],[]);
  assert.throws(()=>ctx.analyzeWordPhonetics('123'));
  const custom = ctx.analyzeWordPhonetics('router','英 /ˈruːtə/ 美 /ˈraʊtər/\nn. 路由器');
  assert.equal(custom.uk,'ˈruːtə');
  assert.equal(custom.us,'ˈraʊtər');
  assert.equal(custom.differs,true);
  assert.equal(custom.source,'词典音标 + 规则分节');
  assert(ctx.matchPhonics('station').some(x=>x.id==='suffix-tion'));
  assert(ctx.matchPhonics('knife').some(x=>x.id==='digraph-ph-silent'));
});
test('speech: strict UK/US accent comparison, custom rate and shadowing pause callback',()=>{
  const spoken=[];
  const timers=[];
  const ctx=environment(['speech.js'],{
    SpeechSynthesisUtterance:class {},
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},
    speechSynthesis:{
      getVoices:()=>[{lang:'en-GB',localService:true,voiceURI:'gb'},{lang:'en-US',localService:true,voiceURI:'us'}],
      speak:u=>spoken.push(u)
    }
  });
  let paused=0,finished=0,note='';
  const reader=ctx.createReader(msg=>note=msg);
  reader.play([
    {code:'en-GB',text:'schedule',strict:true,rate:0.7,pause:1200,onpause:()=>paused++},
    {code:'en-US',text:'schedule',strict:true,rate:1}
  ],{speechEnabled:true,englishAccent:'en-GB',englishVoice:'gb',speechRate:'1',speechVolume:'100'},()=>finished++);
  assert.equal(spoken[0].lang,'en-GB');
  assert.equal(spoken[0].rate,0.7);
  spoken[0].onend();
  assert.equal(paused,1);
  assert.equal(timers[0].ms,1200);
  timers[0].fn();
  assert.equal(spoken[1].lang,'en-US');
  spoken[1].onend();
  assert.equal(finished,1);
  assert.equal(note,'');
});

test('transformers engine: selection, worker progress, cancellation and missing runtime error', async () => {
  class FakeWorker {
    constructor(url, opts) {
      this.url = url;
      this.opts = opts;
      this.terminated = false;
      this.listeners = { message: [], error: [] };
      FakeWorker.instances.push(this);
    }
    addEventListener(type, fn) { this.listeners[type]?.push(fn); }
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn);
    }
    postMessage(data) {
      FakeWorker.lastMessage = data;
      const emit = payload => this.listeners.message.forEach(fn => fn({ data: { id: data.id, ...payload } }));
      if (data.text === 'fail') {
        queueMicrotask(() => emit({ status: 'error', message: '未找到本地 Transformers.js 运行库' }));
        return;
      }
      if (data.text === 'hang') return;
      queueMicrotask(() => {
        emit({ status: 'progress', progress: 50 });
        emit({ status: 'update', output: '你好' });
        emit({ status: 'complete', output: '你好' });
      });
    }
    terminate() { this.terminated = true; }
  }
  FakeWorker.instances = [];

  const ctx = environment(['native-engine.js', 'google-engine.js', 'transformers-engine.js', 'engine.js'], {
    Worker: FakeWorker,
    setTimeout: () => 0, // C2 idle warm-up timer is exercised in the dedicated C2 test below.
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: { dataset: {} } },
    chrome: { runtime: { getURL: p => `chrome-extension://test/${p}` } }
  });

  assert.equal(ctx.selectedEngine('web'), 'web');
  assert.equal(ctx.selectedEngine('native'), 'native');
  assert.equal(ctx.selectedEngine('transformers'), 'transformers');
  assert.equal(ctx.selectedEngine('unknown'), 'web');

  const statuses = [];
  const chunks = [];
  let rendered = '';
  let confirmed = 0;
  const res = await ctx.translateText('Hello', 'en', 'zh', {
    signal: new AbortController().signal,
    status: s => statuses.push(s),
    append: c => chunks.push(c),
    render: t => { rendered = t; },
    confirm: (_label, fn) => { confirmed++; return fn(); }
  }, 'transformers');

  assert.equal(confirmed, 1);
  assert.equal(FakeWorker.lastMessage.modelPreset, 'opus-mt');
  assert.equal(FakeWorker.lastMessage.device, 'auto');
  assert.equal(FakeWorker.lastMessage.src_lang, 'eng_Latn');
  assert.equal(FakeWorker.lastMessage.tgt_lang, 'zho_Hans');
  assert.equal(res.result, '你好');
  assert.equal(rendered, '你好');
  assert.deepEqual(chunks, ['你好']);
  assert(statuses.some(s => s.includes('50%')));

  // Second call reuses ready state without confirm prompt
  await ctx.translateText('Hello', 'en', 'zh', {
    signal: new AbortController().signal,
    status() {}, append() {}, render() {},
    confirm: () => { throw new Error('should not confirm again'); }
  }, 'transformers');

  // Cancellation rejects without terminating the worker (C2: keep runtime + pipeline cache)
  const ac = new AbortController();
  const pending = ctx.translateText('hang', 'en', 'zh', {
    signal: ac.signal,
    status() {}, append() {}, render() {}
  }, 'transformers');
  ac.abort();
  await assert.rejects(pending);
  assert.equal(FakeWorker.instances.at(-1).terminated, false);

  // Missing runtime error propagates cleanly
  await assert.rejects(
    ctx.translateText('fail', 'en', 'zh', {
      signal: new AbortController().signal,
      status() {}, append() {}, render() {}
    }, 'transformers'),
    /Transformers\.js/
  );
});

test('transformers C2: idle warmup preloads one worker and first translation stays instant', async () => {
  const timers = [];
  class FakeWorker {
    constructor(url, opts) {
      this.url = url;
      this.opts = opts;
      this.messages = [];
      this.listeners = { message: [], error: [] };
      FakeWorker.instances.push(this);
    }
    addEventListener(type, fn) { this.listeners[type]?.push(fn); }
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn);
    }
    postMessage(data) {
      this.messages.push(data);
      FakeWorker.lastMessage = data;
      const emit = payload => this.listeners.message.forEach(fn => fn({ data: { id: data.id, ...payload } }));
      if (data.action === 'warmup') {
        queueMicrotask(() => {
          emit({ status: 'initiate', file: 'onnx/opus-mt-en-zh_quantized.onnx' });
          emit({ status: 'ready', backend: 'wasm' });
        });
        return;
      }
      queueMicrotask(() => {
        emit({ status: 'progress', progress: 50 });
        emit({ status: 'update', output: '你好' });
        emit({ status: 'complete', output: '你好' });
      });
    }
    terminate() { this.terminated = true; }
  }
  FakeWorker.instances = [];

  const elements = { output: {}, status: { textContent: '' } };
  const prefs = { engine: 'transformers', transformersModel: 'opus-mt', transformersDevice: 'auto' };
  const ctx = environment(['native-engine.js', 'google-engine.js', 'transformers-engine.js', 'engine.js'], {
    Worker: FakeWorker,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: { dataset: {} }, getElementById: id => elements[id] || null },
    chrome: {
      runtime: { getURL: p => `chrome-extension://test/${p}` },
      storage: { local: { get: async defaults => ({ ...defaults, ...prefs }) } }
    }
  });

  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 1500);
  timers[0].fn();
  await new Promise(r => setImmediate(r));

  assert.equal(FakeWorker.instances.length, 1);
  assert.deepEqual(
    { action: FakeWorker.instances[0].messages[0].action, modelPreset: FakeWorker.instances[0].messages[0].modelPreset, device: FakeWorker.instances[0].messages[0].device },
    { action: 'warmup', modelPreset: 'opus-mt', device: 'auto' }
  );
  assert.equal(elements.status.textContent, 'Transformers.js (WASM) 模型已就绪');

  // Warm-up must not run for other engines or outside the popup (#output absent).
  const noOutput = { ...elements, output: null };
  ctx.document.getElementById = id => (noOutput[id] || null);
  ctx.triggerTransformersWarmup();
  await new Promise(r => setImmediate(r));
  assert.equal(FakeWorker.instances.length, 1);

  let confirmed = 0;
  const statuses = [];
  const res = await ctx.translateText('Hello', 'en', 'zh', {
    signal: new AbortController().signal,
    status: s => statuses.push(s),
    append() {}, render() {},
    confirm: (_label, fn) => { confirmed++; return fn(); }
  }, 'transformers');

  assert.equal(confirmed, 1);
  assert.equal(FakeWorker.instances.length, 1);
  assert.equal(FakeWorker.instances[0].messages.at(-1).text, 'Hello');
  assert.equal(res.result, '你好');
  assert(statuses.some(s => s.includes('50%')));
  assert(elements.status.textContent.includes('模型已就绪'));
});

test('speech: KittenTTS prefetches next chunk while current plays', async () => {
  const calls = [];
  const players = [];
  class FakeAudio {
    constructor(src) { this.src = src; this.volume = 1; this.playbackRate = 1; players.push(this); }
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }
  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        calls.push(msg.text);
        return { wav: 'UklGRg==' };
      }
    }
  };
  const ctx = environment(['speech.js'], { Audio: FakeAudio, chrome, speechSynthesis: { getVoices: () => [], speaking: false, pending: false } });
  const btn1 = { textContent: 'A', dataset: {}, setAttribute() {} };
  const btn2 = { textContent: 'B', dataset: {}, setAttribute() {} };
  let finished = 0;
  ctx.createReader(() => {}).play([
    { code: 'en', text: 'First sentence.', button: btn1 },
    { code: 'en', text: 'Second sentence.', button: btn2 },
  ], { speechEnabled: true, speechEngine: 'kitten', kittenVoice: 'Jasper', speechVolume: '100', speechRate: '1' }, () => finished++);
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.deepEqual(calls, ['First sentence.', 'Second sentence.']);
  assert.equal(players.length, 1);
  assert.equal(finished, 0);
  players[0].onended();
  await new Promise(r => setImmediate(r));
  assert.equal(players.length, 2);
  assert.equal(calls.length, 2);
  players[1].onended();
  assert.equal(finished, 1);
});

test('manifest: side_panel default_path points to existing page', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert(manifest.permissions.includes('sidePanel'));
  const target = (manifest.side_panel?.default_path || '').split('?')[0];
  assert(target && fs.existsSync(path.resolve(__dirname,'..',target)));
});

// C1: one-way online → local engine fallback
function c1Context(options = {}) {
  return environment(['native-engine.js','google-engine.js','transformers-engine.js','ct2-engine.js','engine.js'], {
    matchMedia: () => ({ matches:false, addEventListener(){} }),
    document: { documentElement: { dataset:{} } },
    chrome: {
      permissions: { request: async () => true },
      runtime: { getURL: p => `chrome-extension://test/${p}` },
      storage: { local: { get: async d => ({...d}) } }
    },
    ...options
  });
}
const c1UI = signal => ({ signal, status(){}, render(){}, append(){} });

test('C1: transient Google failure falls back to local engine and reports usedEngine', async () => {
  const calls = [], statuses = [];
  let mode = '429';
  const ctx = c1Context({
    fetch: async () => mode === '429'
      ? { ok:false, status:429, json: async () => null }
      : Promise.reject(new Error('network down'))
  });
  ctx.translateTransformers = async () => { calls.push('transformers'); throw new Error('模型不可用'); };
  ctx.translateCT2 = async () => { calls.push('ct2'); return { from:'en', to:'zh', pair:'英语 → 简体中文', result:'你好' }; };
  const ui = { signal:new AbortController().signal, status:s => statuses.push(s), render(){}, append(){} };
  const res = await ctx.translateText('Hello', 'en', 'zh', ui, 'web');
  assert.equal(res.result, '你好');
  assert.equal(res.usedEngine, 'ct2');
  assert.deepEqual(calls, ['transformers','ct2']);
  assert(statuses.some(s => s.includes('已自动切换') && s.includes('CTranslate2')));
  assert.equal(ctx.selectedEngine('web'), 'web');
  calls.length = 0;
  mode = 'reject';
  const res2 = await ctx.translateText('Hello', 'en', 'zh', ui, 'web');
  assert.notEqual(res2.usedEngine, 'web');
  assert.equal(res2.usedEngine, 'ct2');
  assert.deepEqual(calls, ['transformers','ct2']);
});

test('C1: Google permission denial and local engine failures do not trigger fallback', async () => {
  let fallbackCalls = 0, webCalls = 0;
  const ctx = c1Context({
    chrome: { permissions: { request: async () => false } },
    fetch: async () => { webCalls++; return { ok:true, json:async()=>[[['Hello']],null,'en'] }; }
  });
  ctx.Translator = function () {};
  ctx.translateNative = async () => { fallbackCalls++; throw new Error('此环境不支持原生翻译。'); };
  ctx.translateTransformers = async () => { fallbackCalls++; return { result:'本地' }; };
  ctx.translateCT2 = async () => { fallbackCalls++; return { result:'本地' }; };
  await assert.rejects(ctx.translateText('Hello','en','zh',c1UI(new AbortController().signal),'web'), /授权/);
  assert.equal(fallbackCalls, 0);
  assert.equal(webCalls, 0);
  await assert.rejects(ctx.translateText('Hello','en','zh',c1UI(new AbortController().signal),'native'), /不支持/);
  assert.equal(webCalls, 0);
});

test('C1: ja→zh with opus-mt skips transformers and falls back to native', async () => {
  const calls = [], statuses = [];
  const ctx = c1Context({
    chrome: {
      permissions: { request: async () => true },
      runtime: { getURL: p => `chrome-extension://test/${p}` },
      storage: { local: { get: async d => ({...d, transformersModel:'opus-mt'}) } }
    },
    fetch: async () => Promise.reject(new Error('network down'))
  });
  ctx.Translator = function () {};
  ctx.translateNative = async () => { calls.push('native'); return { from:'ja', to:'zh', pair:'日语 → 简体中文', result:'你好' }; };
  ctx.translateTransformers = async () => { calls.push('transformers'); throw new Error('should not be called'); };
  ctx.translateCT2 = async () => { calls.push('ct2'); throw new Error('should not be called'); };
  const res = await ctx.translateText('こんにちは','ja','zh',{
    signal:new AbortController().signal, status:s => statuses.push(s), render(){}, append(){}
  }, 'web');
  assert.equal(res.usedEngine, 'native');
  assert.deepEqual(calls, ['native']);
  assert(statuses.some(s => s.includes('已自动切换') && s.includes('浏览器原生翻译')));
});

test('C1: abort after submit does not trigger fallback', async () => {
  const ac = new AbortController();
  let fallbackCalls = 0;
  const ctx = c1Context({
    fetch: async () => { ac.abort(); throw new Error('network down'); }
  });
  ctx.Translator = function () {};
  ctx.translateNative = async () => { fallbackCalls++; return { result:'本地' }; };
  ctx.translateCT2 = async () => { fallbackCalls++; return { result:'本地' }; };
  await assert.rejects(ctx.translateText('Hello','en','zh',c1UI(ac.signal),'web'));
  assert.equal(fallbackCalls, 0);
});

test('C1: selection web transient failure falls back to CT2 with usedEngine', async () => {
  let listener;
  const event = { addListener(){} }, chrome = {
    runtime:{id:'test',onInstalled:event,onStartup:event,onMessage:{addListener(fn){listener=fn;}}},
    permissions:{onAdded:event,onRemoved:event,getAll:async()=>({origins:[]})},
    storage:{onChanged:event,local:{get:async d=>({...d})}},
    commands:{onCommand:event},contextMenus:{onClicked:event}
  };
  let ct2Calls = 0;
  const ctx = environment(['speech.js','shared/preferences.js','selection-worker.js'], {
    chrome,
    translateWeb: async () => { const err = new Error('Google 暂时限制了请求频率'); err.transient = true; throw err; },
    translateNative: async (t,s,d,ui) => { ui.signal.throwIfAborted(); throw new Error('本机翻译不可用'); },
    translateCT2: async (t,s,d,ui) => { ct2Calls++; ui.signal.throwIfAborted(); return { from:'en', to:'zh', pair:'英语 → 简体中文', result:'你好' }; }
  });
  const sender = {id:'test',tab:{id:4},documentId:'page',frameId:0,url:'https://example.org'};
  const reply = await new Promise(resolve => listener({type:'selection-web',text:'Hello',requestId:7},sender,resolve));
  assert.equal(ct2Calls, 1);
  assert.equal(reply.record.usedEngine, 'ct2');
  assert.equal(reply.record.result, '你好');
  ctx.translateWeb = async () => { throw new Error('权限不足'); };
  ct2Calls = 0;
  const denied = await new Promise(resolve => listener({type:'selection-web',text:'Hello',requestId:8},sender,resolve));
  assert.match(denied.error, /权限不足/);
  assert.equal(ct2Calls, 0);
});

test('llm engine: selection, permission, chat completion, auth and errors', async () => {
  const calls = [];
  let allowPermission = true;
  let nextStatus = 200;
  let nextBody = { choices: [{ message: { content: '你好，世界！' } }] };
  const chrome = {
    storage: {
      local: {
        get: async () => ({
          llmEndpoint: 'http://127.0.0.1:11434/v1/',
          llmModel: 'qwen2.5:3b',
          llmApiKey: 'secret-key',
        }),
      },
    },
    permissions: {
      contains: async () => allowPermission,
      request: async () => allowPermission,
    },
  };
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: nextStatus >= 200 && nextStatus < 300,
      status: nextStatus,
      json: async () => nextBody,
    };
  };
  const ctx = environment(['native-engine.js', 'llm-engine.js', 'engine.js'], {
    chrome,
    fetch: fakeFetch,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: { dataset: {} } },
  });
  assert.equal(ctx.selectedEngine('llm'), 'llm');
  assert.equal(ctx.normalizeLlmEndpoint('http://127.0.0.1:11434/v1/').base, 'http://127.0.0.1:11434/v1');
  assert.equal(ctx.normalizeLlmEndpoint('http://127.0.0.1:11434/v1').origin, 'http://127.0.0.1/*');
  assert.throws(() => ctx.normalizeLlmEndpoint('ftp://example.com/v1'));

  const res = await ctx.translateText('Hello world!\n\nSecond line.', 'en', 'zh', {
    signal: new AbortController().signal,
    status() {}, render() {},
  }, 'llm');
  assert.equal(res.result, '你好，世界！\n\n你好，世界！');
  assert.equal(res.usedEngine, 'llm');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret-key');

  allowPermission = false;
  await assert.rejects(
    ctx.translateText('Hello', 'en', 'zh', { signal: new AbortController().signal, status() {}, render() {} }, 'llm'),
    /授权/
  );

  allowPermission = true;
  nextStatus = 401;
  await assert.rejects(
    ctx.translateText('Hello', 'en', 'zh', { signal: new AbortController().signal, status() {}, render() {} }, 'llm'),
    /API Key/
  );

  nextStatus = 404;
  await assert.rejects(
    ctx.translateText('Hello', 'en', 'zh', { signal: new AbortController().signal, status() {}, render() {} }, 'llm'),
    /模型/
  );

  nextStatus = 200;
  nextBody = { data: [{ id: 'qwen2.5:3b' }] };
  const ping = await ctx.testLlmConnection({ llmEndpoint: 'http://127.0.0.1:11434/v1', llmModel: 'qwen2.5:3b', llmApiKey: '' });
  assert.match(ping, /已就绪/);
});

test('llm isolation: no online fallback in or out', async () => {
  const calls = [];
  const ctx = environment(['native-engine.js', 'llm-engine.js', 'engine.js'], {
    chrome: {
      permissions: { contains: async () => true, request: async () => true },
      storage: { local: { get: async d => ({ ...d }) } },
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: { dataset: {} } },
    fetch: async () => { throw new Error('unexpected network'); },
  });
  ctx.Translator = function () {};
  ctx.translateLlm = async () => { calls.push('llm'); const err = new Error('模型不可用'); err.transient = true; throw err; };
  ctx.translateWeb = async () => { calls.push('web'); const err = new Error('Google 限流'); err.transient = true; throw err; };
  ctx.translateNative = async () => { calls.push('native'); return { from: 'en', to: 'zh', result: '本地' }; };
  ctx.translateTransformers = async () => { calls.push('transformers'); return { from: 'en', to: 'zh', result: '本地' }; };
  ctx.translateCT2 = async () => { calls.push('ct2'); return { from: 'en', to: 'zh', result: '本地' }; };
  const ui = { signal: new AbortController().signal, status() {}, render() {}, append() {} };
  assert.equal(ctx.fallbackSupported('llm', 'en', 'zh'), false);
  assert.equal(vm.runInContext("'llm' in fallbackEngineLabels", ctx), false);

  await assert.rejects(ctx.translateText('Hello', 'en', 'zh', ui, 'llm'), /模型不可用/);
  assert.deepEqual(calls, ['llm']);

  calls.length = 0;
  const res = await ctx.translateText('Hello', 'en', 'zh', ui, 'web');
  assert.equal(res.usedEngine, 'native');
  assert.deepEqual(calls, ['web', 'native']);
});

test('llm selection-worker: routing, 45s timeout and C1 fallback preserved', async () => {
  let listener;
  const event = { addListener() {} };
  const stored = {
    engine: 'llm',
    llmEndpoint: 'http://127.0.0.1:11434/v1',
    llmModel: 'qwen2.5:3b',
    llmApiKey: '',
    exclusions: '',
    localSites: '',
  };
  const timeouts = [];
  const calls = [];
  let failLlm = false;
  const chrome = {
    runtime: { id: 'test', onInstalled: event, onStartup: event, onMessage: { addListener(fn) { listener = fn; } } },
    permissions: { onAdded: event, onRemoved: event, getAll: async () => ({ origins: ['https://example.org/*'] }) },
    storage: { onChanged: event, local: { get: async d => ({ ...d, ...stored }) } },
    commands: { onCommand: event },
    contextMenus: { onClicked: event },
  };
  const ctx = environment(['speech.js', 'shared/preferences.js', 'selection-worker.js'], {
    chrome,
    AbortSignal: {
      any: (...list) => AbortSignal.any(...list),
      timeout: ms => { timeouts.push(ms); return AbortSignal.timeout(ms); },
    },
    translateWeb: async () => { calls.push('web'); return { from: 'en', to: 'zh', result: '网页' }; },
    translateNative: async () => { calls.push('native'); return { from: 'en', to: 'zh', result: '本地' }; },
    translateCT2: async () => { calls.push('ct2'); return { from: 'en', to: 'zh', result: '离线' }; },
    translateLlm: async (t, s, d, ui) => {
      calls.push('llm');
      ui.signal.throwIfAborted();
      if (failLlm) throw new Error('模型不可用');
      return { from: 'en', to: 'zh', result: '模型' };
    },
  });
  const sender = { id: 'test', tab: { id: 1 }, documentId: 'page', frameId: 0, url: 'https://example.org' };
  const ask = (message, who = sender) => new Promise(resolve => listener(message, who, resolve));

  stored.engine = 'llm';
  stored.llmEndpoint = 'http://127.0.0.1:11434/v1';
  stored.localSites = 'example.org';
  assert.equal((await ask({ type: 'selection-config' })).engine, 'llm');
  stored.llmEndpoint = 'https://api.example.com/v1';
  assert.equal((await ask({ type: 'selection-config' })).engine, 'native');
  assert.equal((await ask({ type: 'selection-config' }, { ...sender, url: 'https://other.org' })).engine, 'llm');
  stored.localSites = '';

  stored.engine = 'llm';
  stored.llmEndpoint = 'http://127.0.0.1:11434/v1';
  timeouts.length = 0;
  calls.length = 0;
  const llmReply = await ask({ type: 'selection-llm', text: 'Hello', requestId: 1 });
  assert.equal(llmReply.record.usedEngine, 'llm');
  assert.equal(llmReply.record.result, '模型');
  assert.deepEqual(calls, ['llm']);
  assert.deepEqual(timeouts, [45000]);

  stored.engine = 'web';
  timeouts.length = 0;
  calls.length = 0;
  const webReply = await ask({ type: 'selection-web', text: 'Hello', requestId: 2 });
  assert.equal(webReply.record.usedEngine, 'web');
  assert.deepEqual(timeouts, [28000]);

  stored.engine = 'ct2';
  timeouts.length = 0;
  calls.length = 0;
  const ct2Reply = await ask({ type: 'selection-ct2', text: 'Hello', requestId: 3 });
  assert.equal(ct2Reply.record.usedEngine, 'ct2');
  assert.deepEqual(calls, ['ct2']);
  assert.deepEqual(timeouts, [28000]);

  stored.engine = 'llm';
  failLlm = true;
  calls.length = 0;
  const failed = await ask({ type: 'selection-llm', text: 'Hello', requestId: 4 });
  assert.match(failed.error, /模型不可用/);
  assert.deepEqual(calls, ['llm']);
  failLlm = false;

  stored.engine = 'web';
  const mismatch = await ask({ type: 'selection-llm', text: 'Hello', requestId: 5 });
  assert.match(mismatch.error, /设置已更改/);
  assert.equal(typeof ctx.selectionConfig, 'function');
});

test('selection card title: llm cloud vs local endpoint', () => {
  const ctx = environment([], { __suiSelection: true });
  vm.runInContext(read('selection.js'), ctx);
  const title = ctx.selectionTitle;
  assert.equal(title({ engine: 'llm', llmEndpoint: 'https://api.openai.com/v1' }, false), '随手译 · 云端 AI');
  assert.equal(title({ engine: 'llm', llmEndpoint: 'http://127.0.0.1:11434/v1' }, false), '随手译 · 本地/自定义 AI');
  assert.equal(title({ engine: 'llm', llmEndpoint: 'http://localhost:11434/v1' }, false), '随手译 · 本地/自定义 AI');
  assert.equal(title({ engine: 'llm', llmEndpoint: 'http://[::1]:11434/v1' }, false), '随手译 · 本地/自定义 AI');
  assert.equal(title({ engine: 'web' }, false), '随手译 · Google 网页翻译');
  assert.equal(title({ engine: 'native' }, false), '随手译 · 本地翻译');
  assert.equal(title({ engine: 'llm', llmEndpoint: 'https://api.openai.com/v1' }, true), '英文纠错 · 本地');
});

test('llm settings: permission request and manifest optional host permissions', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert(manifest.optional_host_permissions.includes('http://*/*'));
  assert(manifest.optional_host_permissions.includes('https://*/*'));
  assert(!manifest.permissions.some(p => p === '<all_urls>' || p.includes('://')));
  const settings = read('settings.js');
  assert(settings.includes('chrome.permissions.request'));
  assert(settings.includes('测试 AI 接口连接'));
  assert(settings.includes("$('testLlm').onclick"));
  assert(settings.includes('normalizeLlmEndpoint(prefs.llmEndpoint)'));
  const saveStart = settings.indexOf("action('save'");
  const saveEnd = settings.indexOf("$('testLlm').onclick");
  const saveSegment = settings.slice(saveStart, saveEnd);
  assert(saveSegment.indexOf('chrome.permissions.request') < saveSegment.indexOf('await local.get(defaults)'));
  const settingsHtml = read('settings.html');
  for (const id of ['llmEndpoint', 'llmModel', 'llmApiKey', 'testLlm', 'llmStatus']) {
    assert(settingsHtml.includes(`id="${id}"`), id);
  }
  const popupHtml = read('popup.html');
  assert(popupHtml.includes('value="llm"'));
  assert(popupHtml.includes('llm-engine.js'));
  assert(read('journal-worker.js').includes('llm-engine.js'));
});



test('vocabulary: CSV/TSV wordlist import with quoted newlines, default topic and Anki note/lemma export',()=>{
  const ctx=environment(['vocabulary.js']);
  const csv='\uFEFFword,definition,tags,note,lemma\r\n"certificate","证书, 凭证","security","第一行\r\n""引号"" 第二行","certify"\r\n"token","令牌","auth","",""\r\n';
  const parsed=ctx.parseWordlist(csv,{defaultTopic:'技术英语、证书认证'});
  assert.equal(parsed.format,'sui-vocabulary-1');
  assert.equal(parsed.items.length,2);
  assert.equal(parsed.items[0].result,'证书, 凭证');
  assert.equal(parsed.items[0].note,'第一行\n"引号" 第二行');
  assert.equal(parsed.items[0].lemma,'certify');
  assert.equal(parsed.items[0].from,'en');
  assert.deepEqual([...parsed.items[0].topics],['技术英语','证书认证']);
  assert.equal(parsed.items[0].manualTopics,true);
  assert.equal(parsed.items[1].lemma,undefined);
  const prefs={ignoreCase:true,keepOrigin:false,initialLevel:'未掌握'};
  const merged=ctx.mergeBook([],parsed.items,prefs);
  assert.equal(merged.length,2);
  assert.equal(merged[0].note,'第一行\n"引号" 第二行');
  assert.equal(merged[0].lemma,'certify');
  assert.deepEqual([...merged[0].topics],['技术英语','证书认证']);
  const round=ctx.mergeBook([],JSON.parse(ctx.bookSnapshot(merged,'json')).items,prefs);
  assert.equal(round[0].note,merged[0].note);
  assert.equal(round[0].lemma,'certify');
  assert.deepEqual([...round[0].topics],[...merged[0].topics]);
  merged[0].contexts=[{sentence:'Check <b>certificate</b> now.',word:'certificate',offset:6,meaning:'证书',pos:'名词',role:'宾语'}];
  const anki=ctx.bookSnapshot(merged,'anki');
  assert(anki.startsWith('#separator:tab\n#html:true\n#tags column:3\n'));
  assert(anki.includes('原形：certify'));
  assert(anki.includes('备注：第一行<br>"引号" 第二行'));
  assert(anki.includes('Check &lt;b&gt;certificate&lt;/b&gt; now.'));
  assert(anki.includes('技术英语 证书认证 security 未掌握'));
  const tsv='word\tmeaning\ttags\n苹果\tapple\tfruit\napple\t苹果\tfruit\n';
  const parsedTsv=ctx.parseWordlist(tsv,'工作英语');
  assert.equal(parsedTsv.items.length,2);
  assert.equal(parsedTsv.items[0].from,'zh');
  assert.deepEqual([...parsedTsv.items[0].topics],['工作英语']);
  assert.equal(parsedTsv.items[0].manualTopics,true);
});
