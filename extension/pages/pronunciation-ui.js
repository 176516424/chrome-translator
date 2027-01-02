(() => {
  const panes = {
    ipa:$('ipaPane'),
    phonics:$('phonicsPane'),
    syllable:$('syllablePane'),
    confusable:$('confusablePane')
  };
  const speaker = createReader(text => {
    if (text) $('phoneticNote').textContent = text;
  });
  let currentWord = 'certificate';
  let currentFallback = '';
  let activePane = 'ipa';
  let ipaGroupIndex = 0, ipaItemIndex = 0;
  let phonicsGroupName = '短元音与静音 e', phonicsRuleIndex = 0;
  let confusableList = confusableGroups.slice(), confusableIndex = 0;
  let drillTotal = 0, drillCorrect = 0, earAnswer = null;
  let recorder = null, mediaStream = null, recordUrl = '', recordPlayer = null;

  function setNote(text) {
    $('phoneticNote').textContent = text || '音标、自然拼读、音节拆分、英美对照与跟读';
  }

  function clearRecording() {
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch {}
    }
    recorder = null;
    if (mediaStream) {
      for (const track of mediaStream.getTracks()) track.stop();
      mediaStream = null;
    }
    if (recordPlayer) {
      recordPlayer.pause();
      recordPlayer = null;
    }
    if (recordUrl) {
      URL.revokeObjectURL(recordUrl);
      recordUrl = '';
    }
    $('shadowRecord').textContent = '录音自测';
    $('shadowRecord').setAttribute('aria-pressed','false');
    $('shadowPlay').hidden = true;
  }

  function stopAudio() {
    speaker.stop();
    if (recordPlayer) {
      recordPlayer.pause();
      recordPlayer = null;
    }
  }

  function speakItems(list, done) {
    if (!voicePrefs.speechEnabled) {
      setNote('请先在「设置 → 语音朗读」中开启朗读。');
      return false;
    }
    reader.stop();
    if (recordPlayer) {
      recordPlayer.pause();
      recordPlayer = null;
    }
    setNote('');
    speaker.play(list, voicePrefs, done);
    return true;
  }

  function speakAccent(word, accent, button, strict = true, rate) {
    return speakItems([{text:word,code:accent,button,strict,rate}]);
  }

  function switchPane(name) {
    activePane = name;
    stopAudio();
    for (const button of $('phoneticTabs').children) {
      button.setAttribute('aria-pressed',String(button.dataset.pane === name));
    }
    for (const [key,el] of Object.entries(panes)) el.hidden = key !== name;
  }

  for (const button of $('phoneticTabs').children) {
    button.onclick = () => switchPane(button.dataset.pane);
  }
  function renderWordActionChip(parent, word) {
    const info = analyzeWordPhonetics(word);
    const wrap = node(parent,'div','');
    wrap.className = 'row';
    wrap.style.padding = '5px 0';
    const label = node(wrap,'span',`${info.joined} · ${info.meaning}`);
    node(label,'small',` 英 /${info.uk}/ · 美 /${info.us}/`);
    const controls = node(wrap,'div','');
    controls.className = 'toolbar';
    const ukBtn = node(controls,'button','英');
    ukBtn.type = 'button';
    ukBtn.onclick = () => speakAccent(info.word,'en-GB',ukBtn,true);
    const usBtn = node(controls,'button','美');
    usBtn.type = 'button';
    usBtn.onclick = () => speakAccent(info.word,'en-US',usBtn,true);
    const inspectBtn = node(controls,'button','跟读');
    inspectBtn.type = 'button';
    inspectBtn.onclick = () => openSyllableWord(info.word, info.meaning);
  }

  function renderIpa() {
    $('ipaGroups').replaceChildren();
    ipaGroups.forEach((group,i) => {
      const btn = node($('ipaGroups'),'button',`${group.name} · ${group.items.length}`);
      btn.type = 'button';
      btn.setAttribute('aria-pressed',String(i === ipaGroupIndex));
      btn.onclick = () => {
        ipaGroupIndex = i;
        ipaItemIndex = 0;
        renderIpa();
      };
    });
    const group = ipaGroups[ipaGroupIndex];
    $('ipaGrid').replaceChildren();
    group.items.forEach((item,i) => {
      const btn = node($('ipaGrid'),'button',`/${item.ipa}/`);
      btn.type = 'button';
      node(btn,'small',item.examples[0]);
      btn.setAttribute('aria-pressed',String(i === ipaItemIndex));
      btn.onclick = () => {
        ipaItemIndex = i;
        renderIpa();
      };
    });
    const item = group.items[ipaItemIndex];
    const detail = $('ipaDetail');
    detail.replaceChildren();
    const head = node(detail,'div','');
    head.className = 'row';
    node(head,'strong',`英 /${item.ipa}/` + (item.us !== item.ipa ? ` · 美 /${item.us}/` : ''));
    node(head,'small',item.tag);
    node(detail,'p',`发音要领：${item.tip}`);
    node(detail,'small',`常见拼写：${item.spellings}`);
    for (const word of item.examples) renderWordActionChip(detail, word);
  }

  const phonicsGroupNames = [...new Set(phonicsRules.map(r => r.group))];
  function renderPhonics() {
    $('phonicsGroups').replaceChildren();
    for (const name of phonicsGroupNames) {
      const count = phonicsRules.filter(r => r.group === name).length;
      const btn = node($('phonicsGroups'),'button',`${name} · ${count}`);
      btn.type = 'button';
      btn.setAttribute('aria-pressed',String(name === phonicsGroupName));
      btn.onclick = () => {
        phonicsGroupName = name;
        phonicsRuleIndex = 0;
        renderPhonics();
      };
    }
    const rules = phonicsRules.filter(r => r.group === phonicsGroupName);
    if (phonicsRuleIndex >= rules.length) phonicsRuleIndex = 0;
    $('phonicsList').replaceChildren();
    rules.forEach((rule,i) => {
      const btn = node($('phonicsList'),'button',rule.pattern);
      btn.type = 'button';
      node(btn,'small',rule.sound);
      btn.setAttribute('aria-pressed',String(i === phonicsRuleIndex));
      btn.onclick = () => {
        phonicsRuleIndex = i;
        renderPhonics();
      };
    });
    const active = rules[phonicsRuleIndex];
    const detail = $('phonicsDetail');
    detail.replaceChildren();
    const head = node(detail,'div','');
    head.className = 'row';
    node(head,'strong',`${active.title} · ${active.pattern}`);
    node(head,'small',`常见读音 ${active.sound}`);
    node(detail,'p',active.rule);
    node(detail,'small',active.note);
    for (const word of active.words) renderWordActionChip(detail, word);
  }
  let syllableToken = 0;
  async function renderSyllableWord(word, fallback = '') {
    const token = ++syllableToken;
    let info;
    try {
      info = analyzeWordPhonetics(word, '', fallback);
    } catch (error) {
      $('phoneticNote').textContent = error.message;
      return;
    }
    if (currentWord.toLowerCase() !== info.lower) clearRecording();
    currentWord = info.word;
    currentFallback = fallback;
    $('syllableInput').value = info.word;
    for (const btn of $('accentWords').children) {
      btn.setAttribute('aria-pressed',String(btn.dataset.word === info.lower));
    }
    let dictText = '';
    if (!phoneticLexicon.has(info.lower) && typeof exactDictionary === 'function') {
      try {
        const hit = await exactDictionary(info.lower);
        if (token !== syllableToken) return;
        dictText = hit?.result || '';
      } catch {}
    }
    if (dictText) info = analyzeWordPhonetics(info.word, dictText, fallback);
    const card = $('syllableCard');
    card.replaceChildren();
    const head = node(card,'div','');
    head.className = 'row';
    node(head,'strong',`${info.word} · ${info.count} 个音节`);
    node(head,'small',info.source);
    const chips = node(card,'div','');
    chips.className = 'syllableChips';
    for (const part of info.syllables) node(chips,'span',part).className = 'syllableChip';
    const badges = node(card,'div','');
    if (info.uk || info.us) {
      node(badges,'span',`英 /${info.uk || info.us}/`).className = 'ipaBadge';
      node(badges,'span',`美 /${info.us || info.uk}/`).className = 'ipaBadge';
      if (info.differs) node(badges,'small','英美音标存在差异，可点击下方对照试听');
    } else {
      node(badges,'small','未收录精确音标，可使用英式/美式本机语音试听');
    }
    if (info.meaning) node(card,'p',`释义：${info.meaning}`);
    if (info.phonics.length) {
      node(card,'small','拼读线索：' + info.phonics.map(r => `${r.pattern} → ${r.sound}`).join(' · '));
    }
    $('shadowHint').textContent = '跟读步骤：先听慢速示范，停顿期间开口跟读，再听常速核对。录音仅暂存当前页面内存，不上传、不评分。';
  }

  function openSyllableWord(word, fallback = '') {
    globalThis.switchBookTab?.('pronunciation');
    switchPane('syllable');
    void renderSyllableWord(word, fallback);
    $('pronunciationLab').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  globalThis.inspectPronunciation = openSyllableWord;

  function renderAccentButtons() {
    $('accentWords').replaceChildren();
    for (const item of accentShowcases) {
      const btn = node($('accentWords'),'button',item.word);
      btn.type = 'button';
      btn.dataset.word = item.word;
      btn.title = item.tag;
      btn.onclick = () => void renderSyllableWord(item.word);
    }
  }

  $('syllableForm').onsubmit = event => {
    event.preventDefault();
    stopAudio();
    void renderSyllableWord($('syllableInput').value);
  };
  $('speakUK').onclick = () => speakAccent(currentWord,'en-GB',$('speakUK'),true);
  $('speakUS').onclick = () => speakAccent(currentWord,'en-US',$('speakUS'),true);
  $('speakCompare').onclick = () => {
    $('shadowHint').textContent = `正在对照朗读 ${currentWord}：先英式（en-GB），再美式（en-US）。`;
    speakItems([
      {text:currentWord,code:'en-GB',button:$('speakCompare'),strict:true,pause:550},
      {text:currentWord,code:'en-US',button:$('speakCompare'),strict:true}
    ], () => {
      $('shadowHint').textContent = `已完成 ${currentWord} 的英 → 美发音对照。`;
    });
  };
  $('shadowGuide').onclick = () => {
    const code = voicePrefs.englishAccent === 'en-GB' ? 'en-GB' : 'en-US';
    const normalRate = Math.min(2,Math.max(0.6,Number(voicePrefs.speechRate) || 1));
    const slowRate = Math.max(0.55,Math.round(normalRate * 70) / 100);
    speakItems([
      {
        text:currentWord,code,button:$('shadowGuide'),strict:false,rate:slowRate,pause:1600,
        onstart:() => { $('shadowHint').textContent = `第 1/3 步：请听慢速示范（${slowRate}x）…`; },
        onpause:() => { $('shadowHint').textContent = `第 2/3 步：请跟读出声「${currentWord}」…`; }
      },
      {
        text:currentWord,code,button:$('shadowGuide'),strict:false,rate:normalRate,
        onstart:() => { $('shadowHint').textContent = '第 3/3 步：请听常速发音核对重音与尾音…'; }
      }
    ], () => {
      $('shadowHint').textContent = `跟读完成：${currentWord}。可再次跟读或点击英/美朗读对比。`;
    });
  };

  $('shadowRecord').onclick = async () => {
    stopAudio();
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      $('shadowHint').textContent = '当前环境不支持麦克风录音，请使用「三步跟读」自主听读。';
      return;
    }
    clearRecording();
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({audio:true});
      const chunks = [];
      recorder = new MediaRecorder(mediaStream);
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      recorder.onstop = () => {
        if (mediaStream) {
          for (const track of mediaStream.getTracks()) track.stop();
          mediaStream = null;
        }
        $('shadowRecord').textContent = '重新录音';
        $('shadowRecord').setAttribute('aria-pressed','false');
        if (!chunks.length) return;
        recordUrl = URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType || 'audio/webm'}));
        $('shadowPlay').hidden = false;
        $('shadowHint').textContent = `已录下「${currentWord}」，可点击「回放录音」再点英/美朗读自行对比。`;
      };
      recorder.start();
      $('shadowRecord').textContent = '■ 停止录音';
      $('shadowRecord').setAttribute('aria-pressed','true');
      $('shadowHint').textContent = `正在录音（最多 6 秒），请读出「${currentWord}」…`;
      setTimeout(() => {
        if (recorder && recorder.state === 'recording') recorder.stop();
      }, 6000);
    } catch {
      clearRecording();
      $('shadowHint').textContent = '未获得麦克风权限或设备不可用，可使用「三步跟读」自主练习。';
    }
  };

  $('shadowPlay').onclick = () => {
    if (!recordUrl) return;
    stopAudio();
    recordPlayer = new Audio(recordUrl);
    recordPlayer.onended = () => { recordPlayer = null; };
    recordPlayer.play().catch(() => {
      $('shadowHint').textContent = '录音回放失败，请重新录制。';
    });
  };

  function updateConfusableScore() {
    $('confusableScore').textContent = drillTotal
      ? `本页辨析得分 ${drillCorrect} / ${drillTotal}（${Math.round(drillCorrect * 100 / drillTotal)}%）`
      : '互动练习：听音或按语境辨析易混词';
  }

  function renderConfusable() {
    stopAudio();
    const category = $('confusableFilter').value;
    confusableList = confusableGroups.filter(g => !category || g.category === category);
    if (confusableIndex >= confusableList.length) confusableIndex = 0;
    const select = $('confusableSelect');
    select.replaceChildren();
    confusableList.forEach((group,i) => {
      select.add(new Option(`${i + 1}. ${group.words.join(' / ')} · ${group.category}`,String(i)));
    });
    select.value = String(confusableIndex);
    const group = confusableList[confusableIndex];
    const cards = $('confusableCards');
    cards.replaceChildren();
    for (const word of group.words) {
      const info = analyzeWordPhonetics(word);
      const box = node(cards,'div','');
      box.className = 'phoneticCard';
      const head = node(box,'div','');
      head.className = 'row';
      node(head,'strong',info.word);
      node(head,'small',info.joined);
      node(box,'p',`英 /${info.uk}/ · 美 /${info.us}/\n${info.meaning}`);
      const row = node(box,'div','');
      row.className = 'toolbar';
      const ukBtn = node(row,'button','英式');
      ukBtn.type = 'button';
      ukBtn.onclick = () => speakAccent(info.word,'en-GB',ukBtn,true);
      const usBtn = node(row,'button','美式');
      usBtn.type = 'button';
      usBtn.onclick = () => speakAccent(info.word,'en-US',usBtn,true);
      const shadowBtn = node(row,'button','音节与跟读');
      shadowBtn.type = 'button';
      shadowBtn.onclick = () => openSyllableWord(info.word, info.meaning);
    }
    $('confusableTip').textContent = `辨析要点：${group.tip}`;
    const examples = $('confusableExamples');
    examples.replaceChildren();
    for (const sample of group.sentences) {
      const full = sample.sentence.replace('_____',sample.answer);
      const line = node(examples,'p',`${full}\n${sample.zh}`);
      const btn = node(line,'button','朗读例句');
      btn.type = 'button';
      btn.style.marginLeft = '8px';
      btn.onclick = () => speakItems([{text:full,code:'en',button:btn}]);
    }
  }

  function startEarDrill() {
    const pool = confusableAudioPool($('confusableFilter').value);
    const box = $('confusableDrill');
    box.hidden = false;
    box.replaceChildren();
    if (!pool.length) {
      node(box,'p','当前分类均为完全同音词，请使用「语境选词」辨析拼写与词义。');
      return;
    }
    const group = pool[Math.floor(Math.random() * pool.length)];
    const answer = group.words[Math.floor(Math.random() * group.words.length)];
    earAnswer = answer;
    const head = node(box,'div','');
    head.className = 'row';
    node(head,'strong','听音辨词');
    const replay = node(head,'button','重听发音');
    replay.type = 'button';
    const playTarget = () => speakItems([{text:answer,code:voicePrefs.englishAccent || 'en-US',button:replay}]);
    replay.onclick = playTarget;
    node(box,'p','请听发音，选出听到的单词（使用当前设置的英语口音）：');
    const choices = node(box,'div','');
    choices.className = 'drillChoices';
    const feedback = node(box,'p','');
    let answered = false;
    for (const option of group.words) {
      const info = analyzeWordPhonetics(option);
      const btn = node(choices,'button',`${option}（${info.meaning}）`);
      btn.type = 'button';
      btn.onclick = () => {
        if (answered) return;
        answered = true;
        drillTotal++;
        if (option === earAnswer) drillCorrect++;
        updateConfusableScore();
        for (const el of choices.children) {
          el.disabled = true;
          if (el.textContent.startsWith(earAnswer + '（')) el.className = 'right';
          else if (el === btn) el.className = 'wrong';
        }
        const targetInfo = analyzeWordPhonetics(earAnswer);
        feedback.textContent = `${option === earAnswer ? '回答正确' : '回答错误'}：${earAnswer} 英 /${targetInfo.uk}/ · 美 /${targetInfo.us}/（${targetInfo.meaning}）\n${group.tip}`;
        const nextBtn = node(box,'button','下一题');
        nextBtn.type = 'button';
        nextBtn.className = 'primary';
        nextBtn.onclick = startEarDrill;
      };
    }
    playTarget();
  }

  function startContextDrill() {
    const pool = confusableContextPool($('confusableFilter').value);
    const item = pool[Math.floor(Math.random() * pool.length)];
    const box = $('confusableDrill');
    box.hidden = false;
    box.replaceChildren();
    const head = node(box,'div','');
    head.className = 'row';
    node(head,'strong',`语境选词 · ${item.category}`);
    node(head,'small',item.zh);
    node(box,'p',item.sentence);
    const choices = node(box,'div','');
    choices.className = 'drillChoices';
    const feedback = node(box,'p','');
    let answered = false;
    for (const option of item.options) {
      const btn = node(choices,'button',option);
      btn.type = 'button';
      btn.onclick = () => {
        if (answered) return;
        answered = true;
        drillTotal++;
        if (option === item.answer) drillCorrect++;
        updateConfusableScore();
        for (const el of choices.children) {
          el.disabled = true;
          if (el.textContent === item.answer) el.className = 'right';
          else if (el === btn) el.className = 'wrong';
        }
        const full = item.sentence.replace('_____',item.answer);
        feedback.textContent = `${option === item.answer ? '回答正确' : '回答错误 · 正解：' + item.answer}\n完整原句：${full}\n${item.tip}`;
        const row = node(box,'div','');
        row.className = 'toolbar';
        const listenBtn = node(row,'button','朗读整句');
        listenBtn.type = 'button';
        listenBtn.onclick = () => speakItems([{text:full,code:'en',button:listenBtn}]);
        const nextBtn = node(row,'button','下一题');
        nextBtn.type = 'button';
        nextBtn.className = 'primary';
        nextBtn.onclick = startContextDrill;
      };
    }
  }

  $('confusableFilter').onchange = () => {
    confusableIndex = 0;
    $('confusableDrill').hidden = true;
    renderConfusable();
  };
  $('confusableSelect').onchange = () => {
    confusableIndex = Number($('confusableSelect').value) || 0;
    renderConfusable();
  };
  $('confusableNext').onclick = () => {
    confusableIndex = (confusableIndex + 1) % confusableList.length;
    renderConfusable();
  };
  $('drillEar').onclick = startEarDrill;
  $('drillContext').onclick = startContextDrill;

  window.addEventListener('pagehide', () => {
    stopAudio();
    clearRecording();
  });

  renderIpa();
  renderPhonics();
  renderAccentButtons();
  void renderSyllableWord(currentWord);
  renderConfusable();
})();


