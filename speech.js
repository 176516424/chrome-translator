const speechDefaults = { speechEnabled:true, autoOriginal:false, autoTranslation:false,
  speechRate:'1', speechVolume:'100', englishVoice:'', englishAccent:'en-US', chineseVoice:'' };

function localVoices() {
  return (globalThis.speechSynthesis?.getVoices() || []).filter(v => v.localService);
}

function speechLanguage(code, text) {
  if (code === 'auto') {
    if (/[\u3040-\u30ff]/u.test(text)) code = 'ja';
    else if (/\p{Script=Hangul}/u.test(text)) code = 'ko';
    else code = /\p{Script=Han}/u.test(text) ? 'zh' : 'en';
  }
  return ({zh:'zh-CN','zh-Hant':'zh-TW',en:'en-US',ja:'ja-JP',ko:'ko-KR',fr:'fr-FR',de:'de-DE',es:'es-ES',pt:'pt-BR'})[code] || code;
}

function speechChunks(text) {
  const chunks = [];
  let part = '';
  for (const {segment} of new Intl.Segmenter(undefined,{granularity:'word'}).segment(text)) {
    if (part.length + segment.length > 150 && part.trim()) { chunks.push(part); part = ''; }
    for (const ch of segment) {
      part += ch;
      if (part.length >= 150 || /[。！？!?\n]/u.test(ch) || (part.length >= 85 && /[.，,；;]/u.test(ch))) {
        if (part.trim()) chunks.push(part);
        part = '';
      }
    }
  }
  if (part.trim()) chunks.push(part);
  return chunks;
}

function createReader(notify) {
  const synth = globalThis.speechSynthesis;
  let current, utterance, generation = 0, timer;
  function mark(button) {
    if (current) {
      current.textContent = current.dataset.idle;
      current.setAttribute('aria-pressed','false');
    }
    current = button;
    if (button) {
      button.dataset.idle = button.textContent;
      button.textContent = '■ 停止';
      button.setAttribute('aria-pressed','true');
    }
  }
  function stop() {
    generation++;
    clearTimeout(timer);
    mark(null);
    if (utterance) {
      utterance = null;
      if (!synth.pending) synth.cancel();
    }
  }
  function play(items, prefs, done) {
    const toggle = items.length === 1 && items[0].button === current;
    stop();
    notify('');
    if (toggle || !prefs.speechEnabled || !items.length) return;
    if (!synth || !globalThis.SpeechSynthesisUtterance) return notify('当前页面不支持原生语音。');
    if (synth.speaking || synth.pending) return notify('页面正在朗读，请稍后再试。');
    const token = generation;
    const queue = items.flatMap(item => {
      let lang = speechLanguage(item.code,item.text);
      if (item.code !== 'en-US' && lang==='en-US' && prefs.englishAccent==='en-GB') lang='en-GB';
      const parts = speechChunks(item.text);
      return parts.map((text,i) => ({
        text,button:item.button,lang,rate:item.rate,strict:item.strict,
        onstart:i===0 ? item.onstart : null,
        onpause:i===parts.length-1 ? item.onpause : null,
        pause:i===parts.length-1 ? item.pause||0 : 0
      }));
    });
    let index = 0, played = false;
    const deadline = Date.now() + 2000;
    function next() {
      if (token !== generation) return;
      if (index === queue.length) {
        mark(null);
        if (played) done?.();
        return;
      }
      const {text,lang,button,rate,strict,onstart,onpause,pause} = queue[index];
      if (current !== button) mark(button);
      const base = lang.split('-')[0];
      const voices = localVoices().filter(v => v.lang.split(/[-_]/)[0] === base);
      if (!voices.length && Date.now() < deadline) { timer = setTimeout(next,100); return; }
      const preferred = !strict && (base === 'en' ? prefs.englishVoice : base === 'zh' ? prefs.chineseVoice : '');
      const exact = voices.find(v => v.lang.replace('_','-').toLowerCase() === lang.toLowerCase());
      const voice = (preferred && voices.find(v => v.voiceURI === preferred)) ||
        exact || (strict ? null : voices[0]);
      if (!voice) {
        notify(`未找到 ${lang} 本机语音，请安装系统语音包。`);
        index++;
        while (queue[index]?.button === button && queue[index]?.lang === lang) index++;
        return next();
      }
      const u = new SpeechSynthesisUtterance(text);
      utterance = u;
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = Math.min(2,Math.max(0.5,Number(rate || prefs.speechRate) || 1));
      u.volume = Number(prefs.speechVolume) / 100;
      u.onend = () => {
        if (token !== generation) return;
        utterance = null;
        index++;
        if (pause > 0 && index < queue.length) {
          onpause?.();
          timer = setTimeout(next,pause);
        } else next();
      };
      u.onerror = () => {
        if (token !== generation) return;
        utterance = null;
        mark(null);
        notify('朗读失败，请点击朗读按钮重试或检查本机语音包。');
      };
      onstart?.();
      played = true;
      try { synth.speak(u); } catch { u.onerror(); }
    }
    next();
  }
  return { stop, play };
}

function bindSpeech(reader, prefs, original, translated, text, record, auto) {
  const a = {button:original,text,code:record.from};
  const b = {button:translated,text:record.result,code:record.to};
  original.onclick = e => { if (e.isTrusted) reader.play([a],prefs); };
  translated.onclick = e => { if (e.isTrusted) reader.play([b],prefs); };
  if (auto) reader.play([prefs.autoOriginal && a,prefs.autoTranslation && b].filter(Boolean),prefs);
}