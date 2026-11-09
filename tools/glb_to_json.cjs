// GLB → 버퍼를 base64 로 품은 glTF(JSON) 한 파일. 공유 페이지(Artifact)는 .glb 를 내보내지 못해서 쓴다.
// 사용: node tools/glb_to_json.cjs public/models/tabby.glb public/models/tabby.json
const fs = require('fs');
const [src, dst] = process.argv.slice(2);
const buf = fs.readFileSync(src);
if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB: ' + src);
let off = 12;
let json = null;
let bin = null;
while (off < buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  const data = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
  else if (type === 0x004e4942) bin = data;
  off += 8 + len;
}
if (!json || !bin) throw new Error('missing JSON or BIN chunk');
json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
fs.writeFileSync(dst, JSON.stringify(json));
console.log('wrote', dst, (fs.statSync(dst).size / 1048576).toFixed(2), 'MB');
