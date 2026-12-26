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
test('머리를 문지르면 손이 머리에 붙어 부드럽게 따라다니고, 놓으면 사라지며 자세가 남지 않는다',()=>{
 for(const seed of [1,2,3,4]){
  const r=app.pet(seed),at=`${seed}: ${JSON.stringify(r)}`;
  assert.ok(r.hit&&!r.miss,at);
  assert.ok(r.shown>.95&&r.lean>2&&r.lean<35,at);
  assert.ok(r.jump<.012&&r.spin<3,at);
  assert.ok(r.left<.01&&r.ended<.01&&r.off<.05,at);
  assert.ok(r.again&&r.last>1.5&&r.last<3.5,at);
 }
});
test('앉아 쉬는 동안 꼬리가 살랑살랑 오가되 꺾이거나 바닥에 잠기지 않는다',()=>{
 for(const side of [-1,1])for(const seed of [1,2,3]){
  const r=app.wag(seed,side),at=`${side} ${seed}: ${JSON.stringify(r)}`;
  assert.ok(r.wide>.05&&r.beats>=8,at);
  assert.ok(r.fast<.008&&r.sink<.005&&r.bend<86,at);
 }
 const calm=app.wag(1,-1,.35),usual=app.wag(1,-1);
 assert.ok(calm.wide<usual.wide,'졸 때는 작게 흔든다');
});
test('쓰다듬는 동안에는 카메라를 옮기지 않는다',()=>{
 const code=readFileSync(root+'src/scene.ts','utf8');
 assert.match(code,/function camera\(dt:number\)\{\s*\/\/[^\n]*\n\s*if\(petting\(\)\)return;/);
});
test('머리뿐 아니라 등과 허리도 쓰다듬을 수 있고 손이 털에 붙어 다닌다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const [bone,zone] of [['head','head'],['spine_02','body'],['spine_01','body'],['pelvis','body']])for(const seed of [1,2]){
  const r=app.stroke(glb,bone,seed),at=`${bone} ${seed}: ${JSON.stringify(r)}`;
  assert.ok(r.hit&&!r.wide&&r.zone===zone,at);
  assert.ok(r.shown>.95&&r.off<.035&&r.jump<.012&&r.left<.01,at);
 }
});
test('배를 보이고 누웠을 때 배를 만지면 앞발로 잡고 두 뒷발로 거푸 차다가 놓아준다',()=>{
 for(const side of [-1,1])for(const seed of [1,2]){
  const r=app.clutch(seed,side),at=`${side} ${seed}: ${JSON.stringify(r)}`;
  assert.ok(!r.early&&!r.rolling&&r.taken,at);
  assert.ok(r.paws<.06&&r.kicks.every(k=>k>=8)&&r.sweep.every(d=>d>.04),at);
  assert.ok(r.held>3&&r.held<6&&r.turn<45&&r.after===null&&r.hold===null&&r.legs,at);
 }
 const soon=app.clutch(1,1,1.2);
 assert.ok(soon.held>1.2&&soon.held<1.8,'손을 거두면 조금 더 차다가 놓는다 '+JSON.stringify(soon));
});
test('초점은 맞춘 거리에서 멀어질수록 흐려지고, 앞쪽이 뒤쪽보다 짧은 거리에서 흐려진다',()=>{
 for(const focus of [.5,.9]){
  assert.equal(app.reach(focus,0),focus);
  let last=0;for(let k=-10;k<=10;k++){const d=app.reach(focus,k/10);assert.ok(d>last);last=d}
  assert.ok(focus-app.reach(focus,-1)<app.reach(focus,1)-focus);
 }
});
