// Stable question IDs keep progress independent of shuffle order. Brackets mark the focus.
const quizTypes={role:'主谓宾判断',pos:'词性判断',form:'动词变形',tense:'时态选择'};
const quizTasks={role:'高亮部分在句中充当什么成分？',pos:'高亮词在当前语境中是什么词性？',form:'选择正确的动词形式填空。',tense:'判断高亮谓语的时态。'};
const quizBank=[];
function addQuiz(id,type,text,answer,reason,options) {
  quizBank.push({id,type,text,answer,reason,options});
}
// Use authored answers, not the exploratory parser, for graded exercises.
for (const [id,text,answer,reason] of [
  ['r1','[The new server] rejected the request.','主语','整个名词短语表示执行 rejected 动作的一方。'],
  ['r2','The client [sent] a message.','谓语','sent 是 send 的过去式，表示主语执行的动作。'],
  ['r3','We renewed [the certificate].','宾语','renewed 的动作对象是整份证书。'],
  ['r4','The team responded [quickly].','状语','quickly 修饰 responded，说明响应的方式。'],
  ['r5','[My brother] reads a book every week.','主语','提问“谁读书”，答案是 My brother。'],
  ['r6','The system [has completed] the update.','谓语','助动词 has 和过去分词 completed 共同构成谓语。'],
  ['r7','The manager approved [our plan].','宾语','our plan 表示批准的对象。'],
  ['r8','We met [yesterday].','状语','yesterday 说明见面的时间。']
]) addQuiz(id,'role',text,answer,reason,['主语','谓语','宾语','状语']);
for (const [id,text,answer,reason] of [
  ['p1','The system [records] every change.','动词','records 在此表示“记录”，主语是第三人称单数。'],
  ['p2','We reviewed the [records].','名词','the 后的 records 指多条记录，是复数名词。'],
  ['p3','Please use a [secure] connection.','形容词','secure 修饰名词 connection，意为“安全的”。'],
  ['p4','The service starts [automatically].','副词','automatically 修饰 starts，说明启动方式。'],
  ['p5','They [work] together.','动词','work 描述主语 They 所做的事情。'],
  ['p6','Her [work] is excellent.','名词','work 位于限定词 Her 后，表示工作成果。'],
  ['p7','The report is [accurate].','形容词','accurate 在系动词 is 后描述报告的性质。'],
  ['p8','She explained the issue [clearly].','副词','clearly 修饰 explained，意为“清楚地”。']
]) addQuiz(id,'pos',text,answer,reason,['名词','动词','形容词','副词']);
for (const [id,text,options,reason] of [
  ['f1','The client has _____ the request.','sent send sends sending','has 后用 send 的过去分词 sent。'],
  ['f2','She _____ the logs every morning.','checks check checking checked','一般现在时中，主语 She 后用第三人称单数 checks。'],
  ['f3','They are _____ the problem now.','investigating investigate investigates investigated','are 和现在分词构成现在进行时。'],
  ['f4','We must _____ the certificate today.','renew renews renewing renewed','情态动词 must 后接动词原形。'],
  ['f5','He _____ the report yesterday.','wrote write written writes','yesterday 表示过去时间，write 的过去式是 wrote。'],
  ['f6','The files were _____ by the team.','reviewed review reviews reviewing','were + 过去分词表示被动。'],
  ['f7','I enjoy _____ English.','learning learn learns learned','enjoy 后接动名词作宾语。'],
  ['f8','She wants to _____ the meeting.','join joins joining joined','want to 后接动词原形。']
]) {
  const choices=options.split(' ');
  addQuiz(id,'form',text,choices[0],reason,choices);
  if (id==='f2') quizBank.at(-1).task='请用一般现在时填空。';
}
for (const [id,text,answer,reason] of [
  ['t1','The system [runs] every night.','一般现在时','runs 描述习惯性动作。'],
  ['t2','We [fixed] the issue yesterday.','一般过去时','过去式 fixed 表示已发生的动作。'],
  ['t3','He [will call] tomorrow.','一般将来时','will + 动词原形描述未来动作。'],
  ['t4','The team [is testing] the release.','现在进行时','is + 现在分词表示正在发生的动作。'],
  ['t5','She [has finished] her work.','现在完成时','has + 过去分词表示动作已经完成。'],
  ['t6','They [were waiting] at noon.','过去进行时','were + 现在分词说明过去某时正在进行的动作。'],
  ['t7','The server [had restarted] before we arrived.','过去完成时','had + 过去分词表示早于另一个过去动作。'],
  ['t8','The certificate [has been renewed].','现在完成时','has been + 过去分词是现在完成时的被动形式。']
]) addQuiz(id,'tense',text,answer,reason,[answer,...['一般现在时','一般过去时','现在进行时','现在完成时'].filter(x=>x!==answer).slice(0,3)]);

for (const [id,text,answer,reason] of [
  ['r9','The director gave [us] a deadline.','间接宾语','us 表示接收者，a deadline 是直接宾语。'],
  ['r10','The update made the interface [simpler].','宾语补足语','simpler 描述更新后界面的状态，补充说明宾语。'],
  ['r11','The new policy seems [reasonable].','表语','seems 是系动词，reasonable 说明主语的性质。'],
  ['r12','The teacher showed [the students] a diagram.','间接宾语','the students 是接收者，a diagram 是展示的内容。'],
  ['r13','The team elected Mia [chairperson].','宾语补足语','chairperson 指明宾语 Mia 当选的职务。'],
  ['r14','What matters most is [your safety].','表语','your safety 在系动词 is 后说明主语从句所指的内容。'],
  ['r15','We know [that the server is ready].','宾语','that 从句整体作 know 的宾语。'],
  ['r16','He asked [whether we needed help].','宾语','whether 引导的从句是 asked 的内容。']
]) addQuiz(id,'role',text,answer,reason,answer==='间接宾语'?['间接宾语','宾语补足语','表语','直接宾语']:['主语','宾语补足语','表语','宾语']);
for (const [id,text,answer,reason] of [
  ['p9','We arrived [before] noon.','介词','before 后接名词 noon，构成时间介词短语。'],
  ['p10','We arrived [before] the meeting started.','连词','before 引出有主语和谓语的时间状语从句。'],
  ['p11','[Although] it was late, we continued.','连词','Although 引导让步状语从句。'],
  ['p12','They walked [through] the park.','介词','through 与 the park 构成介词短语。'],
  ['p13','The results were [surprisingly] consistent.','副词','surprisingly 修饰形容词 consistent。'],
  ['p14','The technician worked [late].','副词','late 修饰动词 worked，表示工作到很晚。'],
  ['p15','The [remaining] tasks are simple.','形容词','remaining 在名词 tasks 前作定语，表示剩余的。'],
  ['p16','The instructions were [clear] enough.','形容词','clear 作表语，说明 instructions 的性质。']
]) addQuiz(id,'pos',text,answer,reason,['介词','连词','副词','形容词']);
for (const [id,text,options,reason] of [
  ['f9','The message has been _____ twice.','written wrote write writing','现在完成时的被动结构用过去分词 written。'],
  ['f10','They avoided _____ the same mistake.','making make made makes','avoid 后接动名词。'],
  ['f11','The files must be _____ today.','sent send sends sending','must be 后用过去分词 sent 表示被动。'],
  ['f12','We look forward to _____ you.','meeting meet met meets','这里的 to 是介词，后接动名词。'],
  ['f13','If I had known, I would have _____ earlier.','left leave leaving leaves','would have 后用过去分词 left。'],
  ['f14','She suggested _____ the schedule.','changing change changed changes','suggest 可直接接动名词作宾语。'],
  ['f15','Neither of the two reports has _____ published.','been being be was','完成时的被动形式是 has been published。'],
  ['f16','The engineers had already _____ the cause.','found find finding finds','had 后用 find 的过去分词 found。']
]) {
  const choices=options.split(' ');
  addQuiz(id,'form',text,choices[0],reason,choices);
}
for (const [id,text,answer,reason] of [
  ['t9','The train [had left] by the time we arrived.','过去完成时','had left 表示火车先于我们到达而离开。'],
  ['t10','She [has been studying] since noon.','现在完成进行时','has been + 现在分词强调持续到现在的过程。'],
  ['t11','By Friday, we [will have finished] the review.','将来完成时','will have + 过去分词表示在将来某时前完成。'],
  ['t12','At six tomorrow, we [will be flying] over Paris.','将来进行时','will be + 现在分词表示将来某时正在进行。'],
  ['t13','The team [has been working] for hours.','现在完成进行时','has been working 强调持续工作的过程。'],
  ['t14','By next May, she [will have completed] the course.','将来完成时','will have completed 表示在明年五月前完成。'],
  ['t15','The logs [had been archived] before the audit.','过去完成时','had been + 过去分词表示过去完成时的被动结构。'],
  ['t16','This time tomorrow, I [will be presenting] our plan.','将来进行时','will be presenting 表示明天此刻正在进行的动作。']
]) addQuiz(id,'tense',text,answer,reason,['过去完成时','现在完成进行时','将来完成时','将来进行时']);

const quizLevels=['基础','进阶','挑战'];
const quizSkills={
  role:['主谓宾与状语','主谓宾与状语','双宾语与补语','补语与从句'],
  pos:['语境辨词','语境辨词','介词与连词','形容词与副词'],
  form:['谓语变形','动词形式与搭配','非谓语与分词','非谓语与分词'],
  tense:['基本时态','进行与完成','复合时态','复合时态']
};
for (const q of quizBank) {
  const block=Math.floor((Number(q.id.slice(1))-1)/4);
  q.level=quizLevels[[0,1,1,2][block]];
  q.skill=quizSkills[q.type][block];
}
function quizDay(now=new Date()) {
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');
}
function quizPlan(scores,level='',day=quizDay(),goal=8) {
  const pool=quizBank.filter(q=>!level || q.level===level);
  const target=Math.min(quizBank.length,Math.max(1,Math.trunc(Number(goal))||8));
  const completed=q=>scores[q.id]?.day===day || !!scores.history?.[day]?.ids.includes(q.id);
  const done=pool.filter(completed).length;
  const rank=q=>{
    const row=scores[q.id];
    return !row?1:row.last!==q.answer?0:2;
  };
  const left=pool.filter(q=>!completed(q)).sort((a,b)=>rank(a)-rank(b)||
    (scores[a.id]?.attempts||0)-(scores[b.id]?.attempts||0)||Number(a.id.slice(1))-Number(b.id.slice(1)));
  return {done,target,queue:left.slice(0,Math.max(0,target-done))};
}
function quizSkillsReport(scores) {
  return [...new Set(quizBank.map(q=>q.skill))].map(skill=>{
    const questions=quizBank.filter(q=>q.skill===skill);
    const stats=quizSummary(scores,questions);
    const seen=questions.filter(q=>scores[q.id]).length;
    return {skill,questions,seen,...stats,weak:seen>=2 && stats.correct/stats.attempts<0.75};
  });
}
function scoreQuiz(scores,id,choice,day=quizDay()) {
  const q=quizBank.find(item=>item.id===id);
  if (!q || !q.options.includes(choice)) throw new Error('无效的题目或选项。');
  const correct=choice===q.answer;
  // Older counters have only the last date per question, not a full timeline.
  if (!scores.history) {
    scores.history={};
    for (const old of quizBank) {
      const previous=scores[old.id]?.day;
      if (previous) (scores.history[previous]??={ids:[],attempts:0,correct:0}).ids.push(old.id);
    }
  }
  const daily=scores.history[day]??={ids:[],attempts:0,correct:0};
  if (!daily.ids.includes(id)) daily.ids.push(id);
  daily.attempts++;
  if (correct) daily.correct++;
  const row=scores[id]??={attempts:0,correct:0};
  row.attempts++;
  if (correct) row.correct++;
  row.last=choice;
  row.day=day;
  return correct;
}
function quizSummary(scores,questions=quizBank) {
  let attempts=0,correct=0;
  const errors=[];
  for (const q of questions) {
    const row=scores[q.id];
    if (!row) continue;
    attempts+=row.attempts;correct+=row.correct;
    if (row.last!==q.answer) errors.push(q);
  }
  return {attempts,correct,errors,accuracy:attempts?Math.round(100*correct/attempts)+'%':'—'};
}