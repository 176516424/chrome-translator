// Local quantitative benchmark for offline translation (CT2) and sentence understanding (grammar.js).
// Zero external dependencies. Usage: node tests/benchmark.cjs [--json]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const asJson = process.argv.includes('--json');
const compareMode = process.argv.includes('--compare');
const modelArg = (process.argv.find(a => a.startsWith('--model=')) || '--model=auto').slice('--model='.length);

function loadGrammar() {
  const ctx = vm.createContext({ URL, URLSearchParams, Intl, Map, Set, RegExp, Math, Array, Object, String, Number, Boolean });
  for (const file of ['extension/dictionary/database.js', 'extension/shared/grammar.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    vm.runInContext(src, ctx, { filename: file });
  }
  return ctx;
}

const translationCases = [
  // Daily short (en_zh)
  { group: 'daily', pair: 'en_zh', src: 'Good morning, how are you today?', ref: '早上好，你今天好吗？', terms: ['早', '你'] },
  { group: 'daily', pair: 'en_zh', src: 'Please save your changes before closing the window.', ref: '请在关闭窗口前保存你的更改。', terms: ['保存', '关闭', '窗口'] },
  { group: 'daily', pair: 'en_zh', src: 'The meeting starts at three o’clock in the afternoon.', ref: '会议下午三点开始。', terms: ['会议', '三', '开始'] },
  { group: 'daily', pair: 'en_zh', src: 'I forgot to bring my umbrella this morning.', ref: '我今天早上忘记带伞了。', terms: ['忘', '伞'] },
  // Technical / dev (en_zh)
  { group: 'tech', pair: 'en_zh', src: 'The client rejects the connection because the certificate expired.', ref: '由于证书已过期，客户端拒绝了连接。', terms: ['客户端', '证书', '过期', '连接'] },
  { group: 'tech', pair: 'en_zh', src: 'Clear the browser cache and reload the page.', ref: '清除浏览器缓存并重新加载页面。', terms: ['缓存', '页面'] },
  { group: 'tech', pair: 'en_zh', src: 'All API requests must include a valid authentication token.', ref: '所有 API 请求都必须包含有效的身份验证令牌。', terms: ['API', '请求', '有效'] },
  { group: 'tech', pair: 'en_zh', src: 'Enable local storage encryption to protect sensitive user data.', ref: '启用本地存储加密以保护敏感用户数据。', terms: ['本地', '加密', '数据'] },
  // Complex multi-clause (en_zh)
  { group: 'complex', pair: 'en_zh', src: 'Although the server crashed during deployment, the team recovered the database quickly.', ref: '尽管服务器在部署期间崩溃，团队还是迅速恢复了数据库。', terms: ['服务器', '团队', '恢复', '数据库'] },
  { group: 'complex', pair: 'en_zh', src: 'We believe that the update will fix the memory leak reported by users.', ref: '我们相信此次更新将修复用户报告的内存泄漏。', terms: ['更新', '修复', '内存'] },
  { group: 'complex', pair: 'en_zh', src: 'If a request times out, the system retries it up to three times.', ref: '如果请求超时，系统最多会重试三次。', terms: ['请求', '系统', '重试'] },
  { group: 'complex', pair: 'en_zh', src: 'The engineer who wrote the patch verified that all tests passed.', ref: '编写补丁的工程师确认所有测试均已通过。', terms: ['工程师', '测试', '通过'] },
  // Polysemy / idiom (en_zh)
  { group: 'idiom', pair: 'en_zh', src: 'Do not take network stability for granted.', ref: '不要把网络稳定性视为理所当然。', terms: ['网络'] },
  { group: 'idiom', pair: 'en_zh', src: 'In order to save time, we will run the checks in parallel.', ref: '为了节省时间，我们将并行运行检查。', terms: ['时间', '运行'] },
  { group: 'idiom', pair: 'en_zh', src: 'This feature is no longer supported in the latest version.', ref: '最新版本不再支持此功能。', terms: ['支持', '版本'] },
  { group: 'idiom', pair: 'en_zh', src: 'Please make sure the configuration file is valid.', ref: '请确保配置文件有效。', terms: ['配置', '有效'] },
  // Chinese to English (zh_en)
  { group: 'zh_en', pair: 'zh_en', src: '你好，这是一个本地翻译测试。', ref: 'Hello, this is a local translation test.', terms: ['local', 'translation', 'test'] },
  { group: 'zh_en', pair: 'zh_en', src: '如果连接失败，系统会自动重试。', ref: 'If the connection fails, the system will retry automatically.', terms: ['connection', 'fail', 'system'] },
  { group: 'zh_en', pair: 'zh_en', src: '请先安装系统语音包，再试听英语朗读。', ref: 'Please install the system voice pack before previewing English speech.', terms: ['install', 'system', 'English'] },
  { group: 'zh_en', pair: 'zh_en', src: '所有数据仅保存在本机浏览器中。', ref: 'All data is stored only in the local browser.', terms: ['data', 'local', 'browser'] },
];

const grammarCases = [
  // Simple clauses (5)
  { group: 'simple', text: 'The system crashed.', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'We renewed the certificate.', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'The certificate is valid.', type: 'simple', tense: '一般现在时', voice: '系表结构', core: true },
  { group: 'simple', text: 'He sent me an email.', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'simple', text: 'We found the configuration incorrect.', type: 'simple', tense: '一般过去时', voice: '主动语态', core: true },
  // Tense & voice (4)
  { group: 'tense', text: 'The certificate has been successfully renewed.', type: 'simple', tense: '现在完成时', voice: '疑似被动语态', core: true },
  { group: 'tense', text: 'The system is being updated.', type: 'simple', tense: '现在进行时', voice: '疑似被动语态', core: true },
  { group: 'tense', text: 'We will have finished the project.', type: 'simple', tense: '将来完成时', voice: '主动语态', core: true },
  { group: 'tense', text: 'We should check the system.', type: 'simple', tense: '情态动词', voice: '主动语态', core: true },
  // Explicit relative / object clauses (4)
  { group: 'clause', text: 'The system that was updated has failed.', type: '定语从句', tense: '现在完成时', voice: '主动语态', core: true },
  { group: 'clause', text: 'The engineer who fixed the server is happy.', type: '定语从句', tense: '一般现在时', voice: '系表结构', core: true },
  { group: 'clause', text: 'We believe that the server has failed.', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'clause', text: 'We wonder whether she will come.', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  // Zero-that object clauses (3)
  { group: 'zero_that', text: 'We believe the certificate has been renewed.', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'zero_that', text: 'She knows the server crashed.', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'zero_that', text: 'I hope the team will pass the test.', type: '宾语从句', tense: '一般现在时', voice: '主动语态', core: true },
  // Adverbial clauses - leading & trailing (6)
  { group: 'adverbial', text: 'If it fails, we restart it.', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'Although the server crashed, the team recovered the data.', type: '状语从句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'When the token expires, the client requests a new token.', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'The client rejects the connection because the certificate expired.', type: '状语从句', tense: '一般现在时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'The service will wait until the database is ready.', type: '状语从句', tense: '一般将来时', voice: '主动语态', core: true },
  { group: 'adverbial', text: 'We ran the test before we deployed the update.', type: '状语从句', tense: '一般过去时', voice: '主动语态', core: true },
  // Compound sentences (3)
  { group: 'compound', text: 'The server crashed and the team fixed the issue.', type: '并列分句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'compound', text: 'The test passed but the deployment failed.', type: '并列分句', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'compound', text: 'The cache was invalid so the client cleared the memory.', type: '并列分句', tense: '一般过去时', voice: '系表结构', core: true },
  // Yes/No questions (3)
  { group: 'question', text: 'Did the system send a new certificate?', type: 'question', tense: '一般过去时', voice: '主动语态', core: true },
  { group: 'question', text: 'Has the team fixed the issue?', type: 'question', tense: '现在完成时', voice: '主动语态', core: true },
  { group: 'question', text: 'Is the certificate valid?', type: 'question', tense: '一般现在时', voice: '系表结构', core: true },
  // Fixed phrases & collocations (2)
  { group: 'phrase', text: 'The service depends on a valid certificate in order to verify requests.', type: 'simple', tense: '一般现在时', voice: '主动语态', core: true, phrases: ['depend on', 'in order to'] },
  { group: 'phrase', text: 'The team should focus on the problem instead of the cache.', type: 'simple', tense: '情态动词', voice: '主动语态', core: true, phrases: ['focus on', 'instead of'] },
];

function ngrams(text, n) {
  const counts = new Map();
  if (text.length < n) return counts;
  for (let i = 0; i <= text.length - n; i++) {
    const g = text.slice(i, i + n);
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  return counts;
}

function chrF(hyp, ref, maxN = 4, beta = 2) {
  const h = String(hyp || '').toLowerCase().replace(/\s+/g, '');
  const r = String(ref || '').toLowerCase().replace(/\s+/g, '');
  if (!h || !r) return 0;
  let precSum = 0, recSum = 0, used = 0;
  for (let n = 1; n <= maxN; n++) {
    const hc = ngrams(h, n), rc = ngrams(r, n);
    if (!rc.size || !hc.size) continue;
    let overlap = 0, hTotal = 0, rTotal = 0;
    for (const v of hc.values()) hTotal += v;
    for (const [g, rv] of rc.entries()) {
      rTotal += rv;
      overlap += Math.min(rv, hc.get(g) || 0);
    }
    precSum += overlap / hTotal;
    recSum += overlap / rTotal;
    used++;
  }
  if (!used) return 0;
  const p = precSum / used, rec = recSum / used;
  const b2 = beta * beta;
  return (1 + b2) * p * rec / (b2 * p + rec || 1);
}

function hasRepeatLoop(text) {
  const s = String(text || '');
  if (s.length < 16) return false;
  const counts = ngrams(s, 4);
  for (const v of counts.values()) if (v >= 5) return true;
  return false;
}

async function runTranslationBenchmark(requestedModel = 'auto') {
  const launch = path.join(root, 'runtime', 'launch.cmd');
  if (!fs.existsSync(launch)) return { skipped: true, reason: 'runtime/launch.cmd missing' };

  const child = spawn('cmd.exe', ['/d', '/c', 'runtime\\launch.cmd'], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buffer = Buffer.alloc(0);
  const waiters = [];
  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const size = buffer.readUInt32LE(0);
      if (buffer.length < 4 + size) break;
      const payload = buffer.subarray(4, 4 + size).toString('utf8');
      buffer = buffer.subarray(4 + size);
      const resolve = waiters.shift();
      if (resolve) resolve(JSON.parse(payload));
    }
  });

  const send = obj => new Promise((resolve, reject) => {
    const raw = Buffer.from(JSON.stringify(obj), 'utf8');
    const hdr = Buffer.alloc(4);
    hdr.writeUInt32LE(raw.length);
    const timer = setTimeout(() => reject(new Error('CT2 timeout')), 30000);
    waiters.push(reply => { clearTimeout(timer); resolve(reply); });
    child.stdin.write(Buffer.concat([hdr, raw]));
  });

  const results = [];
  let activeModel = requestedModel;
  try {
    for (const c of translationCases) {
      const t0 = performance.now();
      const reply = await send({ pair: c.pair, text: c.src, model: requestedModel });
      const ms = performance.now() - t0;
      if (reply.model) activeModel = reply.model;
      const hyp = reply.result || '';
      const score = chrF(hyp, c.ref);
      const hitTerms = c.terms.filter(term => hyp.toLowerCase().includes(term.toLowerCase())).length;
      const ratio = hyp.length / Math.max(1, c.src.length);
      const degenerate = Boolean(reply.error) || hyp.includes('<unk>') || hasRepeatLoop(hyp) || ratio < 0.15 || ratio > 6.0;
      results.push({ ...c, hyp, ms, score, termHit: hitTerms / c.terms.length, degenerate });
    }
  } finally {
    child.stdin.end();
    child.kill();
  }

  const avg = arr => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
  return {
    model: activeModel,
    count: results.length,
    avgChrF: Number((avg(results.map(r => r.score)) * 100).toFixed(1)),
    termHitRate: Number((avg(results.map(r => r.termHit)) * 100).toFixed(1)),
    degenerateCount: results.filter(r => r.degenerate).length,
    coldStartMs: Math.round(results[0]?.ms || 0),
    avgLatencyMs: Math.round(avg(results.slice(1).map(r => r.ms))),
    byGroup: Object.fromEntries(
      [...new Set(results.map(r => r.group))].map(g => {
        const sub = results.filter(r => r.group === g);
        return [g, {
          chrF: Number((avg(sub.map(r => r.score)) * 100).toFixed(1)),
          termHit: Number((avg(sub.map(r => r.termHit)) * 100).toFixed(1)),
          avgMs: Math.round(avg(sub.map(r => r.ms))),
        }];
      })
    ),
    samples: results.map(r => ({ group: r.group, pair: r.pair, src: r.src, hyp: r.hyp, chrF: Number((r.score * 100).toFixed(1)) })),
  };
}

function runGrammarBenchmark() {
  const ctx = loadGrammar();
  let parsed = 0, typeOk = 0, tvOk = 0, coreOk = 0, phraseExpected = 0, phraseMatched = 0;
  const failures = [];
  const t0 = performance.now();
  for (const c of grammarCases) {
    const a = ctx.analyzeEnglish(c.text, new Map());
    const isParsed = a.pattern !== '结构待确认';
    if (isParsed) parsed++;
    const actualType = a.pattern.startsWith('疑问句') ? 'question' : (a.clause?.type || (isParsed ? 'simple' : 'unparsed'));
    const tMatch = actualType === c.type;
    if (tMatch) typeOk++;
    const tvMatch = a.tense === c.tense && a.voice === c.voice;
    if (tvMatch) tvOk++;
    if (c.core && a.core?.subject && a.core?.predicate) coreOk++;
    if (c.phrases?.length) {
      phraseExpected += c.phrases.length;
      const found = (a.phrases || []).map(p => p.phrase.toLowerCase());
      for (const expected of c.phrases) {
        if (found.some(f => f === expected.toLowerCase())) phraseMatched++;
      }
    }
    if (!isParsed || !tMatch || !tvMatch) {
      failures.push({ group: c.group, text: c.text, gotPattern: a.pattern, gotType: actualType, wantType: c.type, gotTV: `${a.tense}/${a.voice}`, wantTV: `${c.tense}/${c.voice}` });
    }
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const pct = (n, d) => Number(((n / (d || 1)) * 100).toFixed(1));
  return {
    count: grammarCases.length,
    parseRate: pct(parsed, grammarCases.length),
    typeAccuracy: pct(typeOk, grammarCases.length),
    tenseVoiceAccuracy: pct(tvOk, grammarCases.length),
    coreRate: pct(coreOk, grammarCases.filter(c => c.core).length),
    phraseHitRate: phraseExpected ? pct(phraseMatched, phraseExpected) : 0,
    elapsedMs,
    failures,
  };
}

async function listCt2Models() {
  const launch = path.join(root, 'runtime', 'launch.cmd');
  if (!fs.existsSync(launch)) return [];
  const child = spawn('cmd.exe', ['/d', '/c', 'runtime\\launch.cmd'], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
  return new Promise((resolve) => {
    let buffer = Buffer.alloc(0);
    const timer = setTimeout(() => { child.kill(); resolve([]); }, 10000);
    child.stdout.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length < 4) return;
      const size = buffer.readUInt32LE(0);
      if (buffer.length < 4 + size) return;
      clearTimeout(timer);
      const reply = JSON.parse(buffer.subarray(4, 4 + size).toString('utf8'));
      child.stdin.end();
      child.kill();
      resolve(Array.isArray(reply.ct2_models) ? reply.ct2_models : []);
    });
    const raw = Buffer.from(JSON.stringify({ action: 'health' }), 'utf8');
    const hdr = Buffer.alloc(4);
    hdr.writeUInt32LE(raw.length);
    child.stdin.write(Buffer.concat([hdr, raw]));
  });
}

(async () => {
  const grammar = runGrammarBenchmark();
  if (compareMode) {
    const models = await listCt2Models();
    const comparisons = [];
    for (const m of models) comparisons.push(await runTranslationBenchmark(m));
    if (asJson) {
      console.log(JSON.stringify({ grammar, comparisons }, null, 2));
      return;
    }
    console.log('=== Grammar Benchmark ===');
    console.log(`cases=${grammar.count} parseRate=${grammar.parseRate}% typeAcc=${grammar.typeAccuracy}% tenseVoiceAcc=${grammar.tenseVoiceAccuracy}% coreRate=${grammar.coreRate}% phraseHit=${grammar.phraseHitRate}% time=${grammar.elapsedMs}ms`);
    console.log('=== Translation Model Comparison (CT2 INT8) ===');
    if (!comparisons.length) {
      console.log('No CT2 models installed.');
    } else {
      for (const t of comparisons) {
        console.log(`model=${t.model} avgChrF=${t.avgChrF}% termHit=${t.termHitRate}% degenerate=${t.degenerateCount} coldStart=${t.coldStartMs}ms avgLatency=${t.avgLatencyMs}ms`);
      }
    }
    return;
  }
  const translation = await runTranslationBenchmark(modelArg);
  const report = { grammar, translation };
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log('=== Grammar Benchmark ===');
  console.log(`cases=${grammar.count} parseRate=${grammar.parseRate}% typeAcc=${grammar.typeAccuracy}% tenseVoiceAcc=${grammar.tenseVoiceAccuracy}% coreRate=${grammar.coreRate}% phraseHit=${grammar.phraseHitRate}% time=${grammar.elapsedMs}ms`);
  if (grammar.failures.length) {
    console.log(`failures (${grammar.failures.length}):`);
    for (const f of grammar.failures) {
      console.log(`  [${f.group}] "${f.text}" -> ${f.gotPattern} (type=${f.gotType}/${f.wantType}, tv=${f.gotTV} vs ${f.wantTV})`);
    }
  }
  console.log(`=== Translation Benchmark (CT2: ${translation.model || modelArg}) ===`);
  if (translation.skipped) {
    console.log('skipped:', translation.reason);
  } else {
    console.log(`cases=${translation.count} avgChrF=${translation.avgChrF}% termHit=${translation.termHitRate}% degenerate=${translation.degenerateCount} coldStart=${translation.coldStartMs}ms avgLatency=${translation.avgLatencyMs}ms`);
    for (const [g, s] of Object.entries(translation.byGroup)) {
      console.log(`  [${g}] chrF=${s.chrF}% termHit=${s.termHit}% avg=${s.avgMs}ms`);
    }
  }
})();
