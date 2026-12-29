(() => {
  const dialog=$('quiz'), feedback=$('quizFeedback'), next=$('quizNext');
  let scores={},round=[],cursor=0,hits=0,busy=false,mode,currentDay;
  const level=$('quizLevel');
  function showReport() {
    const seen=quizBank.filter(q=>scores[q.id]).length;
    $('quizCoverage').textContent=`已练 ${seen} / ${quizBank.length} 道不同题 · 尚未练习 ${quizBank.length-seen} 道`;
    $('quizLevels').replaceChildren();
    for (const name of quizLevels) {
      const stat=quizSummary(scores,quizBank.filter(q=>q.level===name));
      node($('quizLevels'),'small',`${name} ${stat.correct}/${stat.attempts} · ${stat.accuracy}`);
    }
    const report=quizSkillsReport(scores), weak=report.filter(x=>x.weak);
    $('quizWeak').textContent=weak.length?'建议加强：'+weak.map(x=>x.skill).join('、'):'暂无达到薄弱判定条件的知识点。';
    $('quizSkills').replaceChildren();
    for (const stat of report.sort((a,b)=>Number(b.weak)-Number(a.weak))) {
      const row=node($('quizSkills'),'div','');row.className='row';
      const label=node(row,'small',`${stat.skill} · ${stat.correct}/${stat.attempts} · ${stat.accuracy}`);
      if (stat.weak) label.className='weak';
      node(row,'button',stat.weak?'强化练习':'练习').onclick=()=>start(stat.skill,stat.questions);
    }
  }
  function showDaily() {
    currentDay=quizDay();
    const plan=quizPlan(scores,'',currentDay,voicePrefs.quizGoal);
    $('quizToday').textContent=`今日已练 ${plan.done} 道 · 目标 ${plan.target} 道`;
    $('quizDaily').disabled=!plan.queue.length;
    $('quizDaily').textContent=plan.queue.length?`今日语法 · ${plan.queue.length} 题`:'今日目标已完成';
    updateLearningHome(scores);
  }
  $('quizDaily').onclick=()=>start('今日语法',quizPlan(scores,'',quizDay(),voicePrefs.quizGoal).queue);
  window.addEventListener('study-plan-changed',showDaily);
  level.onchange=()=>showStats();
  setInterval(()=>{if (currentDay && currentDay!==quizDay()) showDaily();},30000);
  function showStats() {
    const summary=quizSummary(scores);
    showDaily();showReport();
    $('quizStats').textContent=`累计答对 ${summary.correct} / ${summary.attempts} · 正确率 ${summary.accuracy}`;
    $('quizModes').replaceChildren();
    for (const [type,title] of Object.entries(quizTypes)) {
      const questions=quizBank.filter(q=>q.type===type && (!level.value || q.level===level.value));
      const stat=quizSummary(scores,questions);
      const button=node($('quizModes'),'button',title);
      node(button,'small',`${questions.length} 题 · ${stat.attempts?stat.accuracy:'未练习'}`);
      button.onclick=()=>start(type,questions);
    }
    const errors=$('quizErrors'),list=$('errorList');
    errors.textContent=`错题本 · ${summary.errors.length}`;
    errors.disabled=!summary.errors.length;
    if (errors.disabled) list.hidden=true;
    errors.setAttribute('aria-expanded',String(!list.hidden));
    list.replaceChildren();
    if (!errors.disabled) {
      node(list,'button','重练错题').onclick=()=>start('errors',summary.errors);
      for (const q of summary.errors) {
        const row=scores[q.id];
        node(list,'p',`${quizTypes[q.type]} · 累计错 ${row.attempts-row.correct} 次\n${q.text}\n上次选择：${row.last} · 正解：${q.answer}\n${q.reason}`);
      }
    }
  }
  $('quizErrors').onclick=()=>{
    $('errorList').hidden=!$('errorList').hidden;
    $('quizErrors').setAttribute('aria-expanded',String(!$('errorList').hidden));
  };
  function start(type,questions) {
    if (busy || !questions.length) return;
    reader.stop();
    mode=type;round=shuffleCards(questions);cursor=hits=0;
    if (!dialog.open) dialog.showModal();
    showQuestion();
  }
  function showQuestion() {
    const q=round[cursor], choices=$('quizChoices'), sentence=$('quizSentence');
    choices.replaceChildren();sentence.replaceChildren();feedback.textContent='';
    $('quizProgress').max=round.length;$('quizProgress').value=cursor;
    next.hidden=true;
    if (!q) {
      $('quizTitle').textContent='本轮完成';
      $('quizTask').textContent=`答对 ${hits} / ${round.length} · 本轮正确率 ${Math.round(hits*100/round.length)}%`;
      const errors=quizSummary(scores,round).errors;
      if (errors.length) node(choices,'button','重练本轮错题').onclick=()=>start('errors',errors);
      node(choices,'button','再来一轮').onclick=()=>start(mode,round);
      choices.firstElementChild.focus();return;
    }
    $('quizTitle').textContent=`${mode==='errors'?'错题重练':quizTypes[mode]||mode} · ${q.level} · ${cursor+1} / ${round.length}`;
    $('quizTask').textContent=q.task||quizTasks[q.type];
    const parts=q.text.split(/\[|\]/);
    sentence.append(parts[0]);
    if (parts.length===3) {node(sentence,'mark',parts[1]);sentence.append(parts[2]);}
    for (const choice of shuffleCards(q.options)) {
      const button=node(choices,'button',choice);
      button.onclick=async()=>{
        if (busy || !next.hidden) return;
        busy=true;$('quizExit').disabled=true;
        for (const el of choices.children) el.disabled=true;
        try {
          const reply=await bookRequest('quizAnswer',{question:q.id,choice});
          scores=reply.scores;
          if (reply.correct) hits++;
          for (const el of choices.children) {
            if (el.textContent===q.answer) el.className='right';
            else if (el===button) el.className='wrong';
          }
          $('quizProgress').value=cursor+1;
          feedback.textContent=`${reply.correct?'回答正确':'回答错误 · 正解：'+q.answer}\n${q.reason}`;
          next.textContent=cursor+1===round.length?'查看成绩':'下一题';
          next.hidden=false;next.focus();showStats();
        } catch(error) {
          feedback.textContent=error.message;
          for (const el of choices.children) el.disabled=false;
        } finally {busy=false;$('quizExit').disabled=false;}
      };
    }
    choices.firstElementChild.focus();
  }
  next.onclick=()=>{if (!busy && !next.hidden) {cursor++;showQuestion();}};
  $('quizExit').onclick=()=>dialog.close();
  dialog.oncancel=event=>{if (busy) event.preventDefault();};
  async function refreshQuiz() {
    if (dialog.open) return;
    try {
      const reply=await bookRequest('quizStats');
      if (!dialog.open) {scores=reply.scores||{};showStats();}
    } catch (error) {$('quizStats').textContent=error.message;}
  }
  window.addEventListener('focus',refreshQuiz);
  refreshQuiz();
})();