const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const voices = ['Bella','Jasper','Luna','Bruno','Rosie','Hugo','Kiki','Leo','invalid'];
const input = Buffer.concat(voices.map(voice=>{
  const b = Buffer.from(JSON.stringify({action:'speech',voice,text:'Hello world!'}));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(b.length);
  return Buffer.concat([header,b]);
}));
const result = spawnSync('cmd.exe',['/d','/c','native-host\\launch.cmd'],{
  cwd:require('node:path').resolve(__dirname,'..'), input, timeout:90000,maxBuffer:10000000
});
assert.equal(result.status,0,String(result.stderr).slice(-500));
let bytes = result.stdout;
for (const voice of voices) {
  const size = bytes.readUInt32LE();
  assert(size < 1048576);
  const reply = JSON.parse(bytes.subarray(4,4+size));
  bytes = bytes.subarray(4+size);
  if (voice === 'invalid') { assert(reply.error); continue; }
  assert(!reply.error,reply.error);
  const wav = Buffer.from(reply.wav,'base64');
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');
  assert.equal(wav.readUInt32LE(24),24000);
  assert.equal(wav.readUInt32LE(40),wav.length-44);
  let peak = 0;
  for(let i=44;i<wav.length;i+=2) peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));
  assert(peak>100);
  console.log(voice,wav.length,'bytes, peak',peak);
}
assert.equal(bytes.length,0);
