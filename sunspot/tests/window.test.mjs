import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {rigTransform} from '../studio/willow/rig.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
let app;
before(async()=>{
 const build=await rolldown({input:root+'tests/motion.ts',plugins:[{name:'rig',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync(root+'studio/linden/rig.json','utf8');
  return rigTransform(code,id);
 }}]});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
});
test('방석은 딛는 높이보다 도톰하고, 제자리 안에 있으며, 천에 틈이나 뒤집힌 곳이 없다',()=>{
 for(const r of app.plump()){
  const at=JSON.stringify(r),{spot:s,cloth,cord}=r;
  assert.ok(r.middle>14&&r.middle<28&&r.half>6,at);
  assert.equal(r.down,0,at);assert.equal(r.torn,0,at);
  for(const b of [cloth,cord]){assert.ok(b.min.x>s.x-s.w/2-.001&&b.max.x<s.x+s.w/2+.001&&b.min.z>s.z-s.d/2-.001&&b.max.z<s.z+s.d/2+.001&&b.min.y>=0,at)}
 }
});
test('앉거나 엎드리면 방석이 살갗에 닿은 만큼 눌리고, 떠나면 다시 부푼다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const pose of ['sit','loaf']){
  const r=app.squash(glb,pose),at=pose+' '+JSON.stringify(r);
  assert.ok(r.finite&&r.points>800,at);
  assert.ok(r.pressed>10&&r.most<45,at);
  assert.ok(r.sunk<3&&r.near<1,at);
  assert.ok(r.shake<.6,at);
  assert.ok(r.left>.9&&r.mark<.6,at);
 }
});
test('새소리는 귀에 거슬리지 않는 높이와 길이로, 부를 때마다 조금씩 다르게 난다',()=>{
 let a=3;const dice=()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 for(const [bird,song] of Object.entries(app.songs)){
  const all=Array.from({length:40},()=>song(dice));
  assert.ok(new Set(all.map(n=>JSON.stringify(n))).size>35,bird);
  for(const notes of all){
   assert.ok(notes.length>=2&&notes.length<=14,bird);
   for(const n of notes){assert.ok(n.at>=0&&n.at+n.long<3&&n.long>.03&&n.loud>=0&&n.loud<=1,bird+JSON.stringify(n));for(const f of n.pitch)assert.ok(f>2200&&f<8000,bird+f)}
  }
 }
 for(let i=0;i<200;i++){const t=app.pause(dice);assert.ok(t>=3&&t<=11)}
});
