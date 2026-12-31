import json
from pathlib import Path
import struct
import subprocess

root = Path(__file__).resolve().parents[1]
requests = [{'action':'words','word':'went'}, {'action':'words','word':'certificte'},
            {'action':'words','word':'thisisatest'}, {'action':'words','word':'!!'}]
frames = bytearray()
for req in requests:
    payload=json.dumps(req).encode()
    frames.extend(struct.pack('<I',len(payload))+payload)
proc=subprocess.run(['cmd.exe','/d','/c',r'native-host\launch.cmd'],cwd=root,
                    input=frames,stdout=subprocess.PIPE,timeout=90,check=True)
raw=proc.stdout
out=[]
for req in requests:
    size=struct.unpack('<I',raw[:4])[0]
    assert size<1048576
    out.append(json.loads(raw[4:4+size]))
    raw=raw[4+size:]
print(out)
assert not raw
assert out[0]['lemma']=='go'
assert 'certificate' in out[1]['suggestions']
assert out[2]['split']=='this is a test'
assert out[3]['error']
