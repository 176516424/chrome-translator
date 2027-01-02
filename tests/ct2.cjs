const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const cases = [
  ['health', { action: 'health' }],
  ['health_parent_dir', { action: 'health', modelDir: path.join(root, 'native-host') }],
  ['health_missing_dir', { action: 'health', modelDir: 'G:\\__nonexistent_suishouyi_models__' }],
  ['en_zh', { pair: 'en_zh', text: 'Hello world!', model: 'opus-mt' }],
  ['en_zh_parent_dir', { pair: 'en_zh', text: 'Hello world!', model: 'opus-mt', modelDir: path.join(root, 'native-host') }],
  ['missing_dir_translate', { pair: 'en_zh', text: 'Hello', model: 'opus-mt', modelDir: 'G:\\__nonexistent_suishouyi_models__' }],
  ['unc_dir_translate', { pair: 'en_zh', text: 'Hello', model: 'opus-mt', modelDir: '\\\\server\\share\\models' }],
  ['nllb_unk', { pair: 'en_zh', text: 'I forgot to bring my umbrella this morning.', model: 'nllb-600m' }],
  ['zh_en', { pair: 'zh_en', text: '你好，这是一个本地翻译测试。', model: 'auto' }],
  ['bad_model', { pair: 'en_zh', text: 'Hello', model: 'invalid-model' }],
  ['syntax', { action: 'syntax', text: 'The server crashed.' }],
  ['proofread', { action: 'proofread', text: 'The certifcate expired.' }],
  ['write_proof', { action: 'write', mode: 'proof', text: 'He go to school yesterday.' }],
  ['write_formal', { action: 'write', mode: 'rewrite', style: 'more-formal', text: 'Hey, can you send me the file ASAP?' }],
  ['write_hk', { action: 'write', mode: 'rewrite', style: 'hk-english', text: 'Please check the attached file and let me know what you think.' }],
  ['voicestudio_bad_url', { action: 'voicestudio_profiles', url: 'https://example.com' }],
  ['xx', { pair: 'xx', text: 'test' }],
];
const input = Buffer.concat(cases.map(([, payload]) => {
  const bytes = Buffer.from(JSON.stringify(payload));
  const header = Buffer.alloc(4); header.writeUInt32LE(bytes.length);
  return Buffer.concat([header, bytes]);
}));
const r=spawnSync('cmd.exe',['/d','/c','native-host\\launch.cmd'],{cwd:root,input,timeout:120000});
assert.equal(r.status,0,String(r.stderr));
let bytes=r.stdout;
let writingReady=false;
for(const [name] of cases){
  const end=bytes.readUInt32LE()+4;
  const reply=JSON.parse(bytes.subarray(4,end));
  if(name==='health' || name==='health_parent_dir') {
    assert.equal(reply.ok && reply.ct2 && reply.kitten && reply.words,true);
    assert(Array.isArray(reply.ct2_models) && reply.ct2_models.includes('opus-mt'));
    assert.equal(typeof reply.syntax, 'boolean');
    assert.equal(typeof reply.writing, 'boolean');
    if (name==='health') writingReady=reply.writing;
    assert(typeof reply.models_dir === 'string' && reply.models_dir.endsWith('models'));
  } else if (name==='health_missing_dir') {
    assert.equal(reply.ok, true);
    assert.equal(reply.ct2, false);
    assert.match(reply.dir_error || '', /不存在/);
  } else if (name==='missing_dir_translate') {
    assert.match(reply.error || '', /不存在/);
  } else if (name==='unc_dir_translate') {
    assert.match(reply.error || '', /UNC/);
  } else if (name==='syntax') {
    assert.equal(typeof reply.available, 'boolean');
    if (!reply.available) assert(reply.error);
  } else if (name==='proofread') {
    assert.equal(reply.ok, true);
    assert(Array.isArray(reply.corrections) && reply.corrections.some(c => c.correction === 'certificate'));
  } else if (name==='write_proof' || name==='write_formal' || name==='write_hk') {
    if (writingReady) {
      assert.equal(reply.ok, true);
      assert(typeof reply.result === 'string' && reply.result.trim().length > 0);
    } else {
      assert.equal(reply.available, false);
    }
  } else if (name==='xx' || name==='bad_model' || name==='voicestudio_bad_url') {
    assert(reply.error);
  } else {
    assert.match(reply.result, name==='zh_en' ? /[a-z]/i : /\p{Script=Han}/u);
    if (name==='nllb_unk') assert(!reply.result.includes('<unk>'), `unexpected <unk>: ${reply.result}`);
    assert(reply.model);
  }
  console.log(name,reply);
  bytes=bytes.subarray(end);
}
assert.equal(bytes.length,0);
