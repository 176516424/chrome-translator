const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const cases = [['health',null],['en_zh','Hello world!'],['zh_en','你好，这是一个本地翻译测试。'],['xx','test']];
const input = Buffer.concat(cases.map(([pair,text])=>{
  const bytes=Buffer.from(JSON.stringify(pair==='health'?{action:'health'}:{pair,text}));
  const header=Buffer.alloc(4); header.writeUInt32LE(bytes.length);
  return Buffer.concat([header,bytes]);
}));
const r=spawnSync('cmd.exe',['/d','/c','native-host\\launch.cmd'],{cwd:require('node:path').resolve(__dirname,'..'),input,timeout:45000});
assert.equal(r.status,0,String(r.stderr));
let bytes=r.stdout;
for(const [pair] of cases){
  const end=bytes.readUInt32LE()+4;
  const reply=JSON.parse(bytes.subarray(4,end));
  if(pair==='health') assert.equal(reply.ok && reply.ct2 && reply.kitten && reply.words,true);
  else if(pair==='xx') assert(reply.error);
  else assert.match(reply.result,pair==='en_zh'?/\p{Script=Han}/u:/[a-z]/i);
  console.log(pair,reply);
  bytes=bytes.subarray(end);
}
assert.equal(bytes.length,0);
