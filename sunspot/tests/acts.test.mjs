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
const ALL=[['yawn','sit'],['yawn','loaf'],['lick','sit'],['belly','loaf']];
test('하품, 핥기, 드러눕기가 튀지 않고 이어지며, 끝나면 하지 않은 고양이와 자세가 같다',()=>{
 for(const [kind,pose] of ALL)for(const side of [-1,1])for(const seed of [1,2,3]){
  const r=app.perform(kind,pose,{seed,side}),at=`${kind} ${pose} ${side} ${seed}`;
  assert.ok(r.started&&r.finite&&r.time>2&&r.time<20,`${at}: ${JSON.stringify(r)}`);
  assert.ok(r.off<1e-6,`${at}: 끝난 뒤 ${r.off} 어긋남 (${r.offAt})`);
  assert.ok(r.tail<(kind==='belly'?.12:1e-6)&&r.late<1e-3,`${at}: 꼬리가 ${r.tail}, 2초 뒤 ${r.late} 어긋남`);
  assert.ok(r.turn<14,`${at}: 한 칸에 ${r.turn.toFixed(1)}° 돎 (${r.where})`);
  if(kind==='yawn')assert.ok(r.open>.95);
  assert.equal(r.roll>.99,kind==='belly');
 }
});
test('부르면 하던 버릇을 곧 마치고, 급히 마쳐도 튀지 않는다',()=>{
 for(const [kind,pose] of ALL)for(const stop of [.05,.6,1.4,2.2,3.5,5]){
  const r=app.perform(kind,pose,{seed:4,stop}),at=`${kind} ${pose} ${stop}초`;
  if(r.after<0)continue;
  assert.ok(r.after<(kind==='belly'?3.1:1),`${at}: ${r.after.toFixed(2)}초 뒤에 끝남`);
  assert.ok(r.off<1e-6&&r.turn<16,`${at}: ${r.turn.toFixed(1)}° (${r.where}), 어긋남 ${r.off} (${r.offAt})`);
  assert.ok(r.tail<(kind==='belly'?.12:1e-6)&&r.late<1e-3,`${at}: 꼬리가 ${r.tail}, 2초 뒤 ${r.late} 어긋남`);
 }
});
test('자세에 맞는 버릇만 하고, 두 번 내리 심심하게 쉬거나 같은 버릇을 되풀이하지 않는다',()=>{
 for(const [kind,pose] of [['lick','loaf'],['belly','sit']])assert.ok(!app.perform(kind,pose).started);
 for(let seed=1;seed<9;seed++){
  const r=app.habits(seed,20),names=r.done.map(d=>d.split(':')[1]);
  assert.ok(!r.done.includes('sit:belly')&&!r.done.includes('loaf:lick'));
  assert.ok(r.empty<=1,`난수 ${seed}: ${r.empty}번 내리 가만히 있음`);
  assert.ok(new Set(names).size===3&&names.every((n,i)=>n!==names[i-1]),`난수 ${seed}: ${names}`);
  assert.ok(r.looks>=5,`난수 ${seed}: ${r.looks}곳만 봄`);
 }
});
test('방석 어디에 누워도 몸이 튀거나 뜨지 않고, 꼬리가 방석을 파고들지 않는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 // 꼬리가 방석 가장자리를 넘나드는 자리와 방향을 함께 본다
 for(const [x,z,yaw,seed,side,tail,stop] of [[.5,-.09,3.31,5,-1,1,-1],[.35,.1,.11,22,1,-1,-1],[-.13,-.08,3.20,39,-1,1,-1],[.5,-.09,3.54,47,-1,1,-1],[-.111,.018,4.68,37,-1,-1,-1],[.5,-.09,1.72,41,-1,1,3.9],[-.3,.1,4.91,24,1,1,5.2],[-.13,-.08,4.80,3,-1,1,1.1],[.42,.097,.95,64,-1,1,1.61],[.305,-.049,4.34,454,-1,1,2.01]]){
  const r=app.settle(glb,x,z,yaw,{seed,side,tail,stop}),at=`${x} ${z} ${yaw}: ${JSON.stringify(r)}`;
  assert.ok(r&&r.hop<.008,`몸이 튐 ${at}`);
  assert.ok(r.spin<16,`관절이 튐 ${at}`);
  // 등을 대기 전에 부른 때에는 몸 높이를 잴 순간이 없다
  if(stop<0||stop>3)assert.ok(r.laid>5&&r.low>-.014&&r.high<.006,`몸이 뜨거나 잠김 ${at}`);
  // 꼬리는 눕고 일어나는 도중까지 모두 잰다
  assert.ok(r.checks>20&&r.tailLow>-.005,`꼬리가 잠김 ${at}`);
  // 다리는 힘을 빼도 무릎과 팔꿈치가 거꾸로 꺾이지 않고 방석에 얹힌다
  assert.ok(r.bend>8,`관절이 거꾸로 꺾임 ${at}`);
  assert.ok(r.legLow>-.010,`다리가 잠김 ${at}`);
  if(stop<0||stop>3)assert.ok(r.bury>-.004,`앞발이 가슴에 파묻힘 ${at}`);
 }
});
test('솜이 든 방석에서도 꼬리는 천 위에 얹혀, 떠 있거나 파고들지 않고 가장자리에서 튀지 않는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const [x,z,yaw,seed,side,tail,kick] of [[.15,.018,1.43,1,1,1,false],[-.13,.018,.5,2,1,1,true],[.3,.05,1.95,28,1,1,true],[-.13,.018,1.95,4,1,1,true],[0,-.05,3.4,21,-1,-1,false],[-.028,-.091,3.637,28,1,1,false]]){
  const r=app.settle(glb,x,z,yaw,{seed,side,tail,soft:true,kick}),at=`${x} ${z} ${yaw}: ${JSON.stringify(r)}`;
  assert.ok(r&&r.pressed>300,`방석이 눌리지 않음 ${at}`);assert.ok(r.tailLow>-.005,`꼬리가 잠김 ${at}`);assert.ok(r.tailHigh<.045,`꼬리가 뜸 ${at}`);assert.ok(r.tip<.030,`꼬리 끝이 튐 ${at}`);
 }
});
test('누운 다리는 몸에 굳은 채 붙어 있지 않고, 무게로 처지고 몸보다 늦게 따라온다',()=>{
 for(const [seed,side] of [[1,1],[2,-1],[3,1]]){
  const r=app.limp(seed,side),at=JSON.stringify(r);
  assert.ok(r.sag.every(v=>v>.10),`처지지 않음 ${at}`);
  assert.ok(r.began.every(v=>v>=0),`움직이지 않는 다리가 있음 ${at}`);
  assert.ok(r.apart>.08,`네 다리가 한꺼번에 움직임 ${at}`);
 }
});
test('입을 벌려도 윗입술은 턱을 따라 내려가지 않는다',()=>{
 const r=app.lips(new Uint8Array(readFileSync(root+'studio/linden/cat.glb')));
 assert.ok(r.n>10&&r.sum<1e-4,JSON.stringify(r));
 assert.ok(r.lip>-.001,`윗입술이 ${(-r.lip*1000).toFixed(1)}mm 내려감`);
 assert.ok(r.top>.001&&r.top<.006,`수염 자리가 ${(r.top*1000).toFixed(1)}mm 올라감`);
 assert.ok(r.chin<-.015,`턱끝이 ${(-r.chin*1000).toFixed(1)}mm 만 내려감`);
});
