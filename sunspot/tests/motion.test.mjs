import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {rigTransform} from '../studio/willow/rig.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
// 7, 13, 16, 31은 꼬리가 방석 모서리에 걸렸고, 12, 23, 123, 239는 발이 끌렸고, 78, 97은 방석 턱에서 발이 튀었던 걸음이다.
const SEEDS=[0,1,2,3,7,12,13,16,23,31,78,97,123,239];
// 앱처럼 90초 동안 마음대로 부르고 집중하고 내보내는 걸음. 127은 발들이 서로 기다리다 멈췄고, 나머지는 발이 끌렸던 걸음이다.
const ROAMS=[12,25,46,104,122,127,176,210];
// 걷는 도중에 다시 부른 동선. near는 몸을 펼 자리가 모자라 접어 돌지 않아야 하고, 나머지는 면을 벗어나거나 목적지에서 떨어져 멈췄던 걸음이다.
const MAT=[-.111,.018,.936],SIDE=[-.24,-.04,-1.8],MID=[-.1,0,1.57];
const RECALLS=[
 ...[80,88,92,96].map(k=>({place:MAT,via:[[.08,.09,k]],to:[-.05,.05],near:true})),
 {place:MAT,via:[[-.33,.18,483],[.06,-.08,110]],to:[.3,.15],seed:1},
 {place:MID,via:[[.5,.15,125]],to:[-.41,.18]},
 {place:MAT,via:[[.22,-.07,270]],to:[.54,-.13],near:true},
 {place:SIDE,via:[[-.24,.002,159],[.54,-.13,289]],to:[.05,-.13]},
 {place:MID,via:[[.42,.14,144]],to:[-.41,.17]},
 {place:SIDE,via:[[.36,-.13,432]],to:[-.06,.17]},
 {place:[.2,.02,1.57],via:[[-.32,-.13,337]],to:[.54,.18]},
 {place:[.32,0,-1.57],via:[[.42,-.06,400]],to:[-.41,-.13]},
 {place:MID,via:[[.42,.14,141]],to:[-.41,.17]},
];
let runs=[],roams=[],hops=[],calls=[],turns=[],again=[];
before(async()=>{
 // 앱 빌드와 같은 관절 설정을 적용해 실제로 보이는 동작을 잰다.
 const build=await rolldown({input:root+'tests/motion.ts',plugins:[{name:'rig',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync(root+'studio/linden/rig.json','utf8');
  return rigTransform(code,id);
 }}]});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 const {measure}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 runs=SEEDS.map(seed=>[seed,measure(seed)]);
 roams=ROAMS.map(seed=>[seed,measure(seed,'자유')]);
 hops=[2,22,31,97].map(seed=>[seed,measure(seed,'짧은')]);
 calls=[0,1,2].map(seed=>[seed,measure(seed,'전환')]);
 turns=[0,1,2,3].map(seed=>[seed,measure(seed,'유턴')]);
 again=RECALLS.map(r=>[r,measure(r.seed??0,r)]);
});

test('걷기, 앉기, 식빵에서 관절이 튀지 않는다',()=>{
 for(const [seed,r] of runs){
  assert.ok(r.worst<60,`난수 ${seed}: 한 칸에 ${r.worst.toFixed(0)}° 튐 (${r.where})`);
  assert.ok(r.jumps<60,`난수 ${seed}: 15° 넘게 튄 횟수 ${r.jumps}`);
 }
});
test('꼬리 뼈가 바닥 아래로 내려가지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.sink<5,`난수 ${seed}: ${r.sink.toFixed(1)}mm`);
});
test('꼬리가 한 마디에서 꺾이지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.bend<62,`난수 ${seed}: ${r.bend.toFixed(0)}° 꺾임 (${r.bendAt})`);
});
test('발이 순간 이동하지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.hop<32,`난수 ${seed}: 한 칸에 ${r.hop.toFixed(0)}mm 이동`);
});
test('디딘 발이 끌리지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.slip<32,`난수 ${seed}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
});
test('일어선 뒤 등이 한꺼번에 풀리지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.ease<.1,`난수 ${seed}: 0.1초에 ${r.ease.toFixed(2)}rad 풀림`);
});
test('앉기와 식빵을 되풀이해도 자리가 밀리지 않는다',()=>{
 for(const [seed,r] of runs)assert.ok(r.drift<10,`난수 ${seed}: ${r.drift.toFixed(0)}mm 밀림`);
});
test('앉기와 식빵은 일어서지 않고 바로 이어진다',()=>{
 for(const [seed,r] of runs){
  assert.ok(r.toLoaf<45,`난수 ${seed}: 식빵으로 갈 때 엉덩이 ${r.toLoaf.toFixed(0)}mm 상승`);
  assert.ok(r.toSit<45,`난수 ${seed}: 앉기로 갈 때 엉덩이 ${r.toSit.toFixed(0)}mm 상승`);
 }
});
test('자세를 옮기는 도중에 일어서거나 목적지가 생기면 그대로 한다',()=>{
 for(const [seed,r] of runs)assert.ok(r.gone<.072,`난수 ${seed}: ${(r.gone*1000).toFixed(0)}mm 벗어남`);
});
const steady=(seed,r)=>{
 assert.ok(r.late<.6,`난수 ${seed}: ${r.late.toFixed(2)}초 동안 끌림 (${r.lateAt})`);
 assert.ok(r.slip<33,`난수 ${seed}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
 assert.ok(r.hop<32,`난수 ${seed}: 한 칸에 ${r.hop.toFixed(0)}mm 이동 (${r.hopAt})`);
 assert.ok(r.worst<62,`난수 ${seed}: 한 칸에 ${r.worst.toFixed(0)}° 튐 (${r.where})`);
 assert.ok(r.bend<86,`난수 ${seed}: 꼬리 ${r.bend.toFixed(0)}° 꺾임 (${r.bendAt})`);
 assert.ok(r.sink<5,`난수 ${seed}: 꼬리 ${r.sink.toFixed(1)}mm 잠김 (${r.sinkAt})`);
};
test('아무 때나 부르고 집중하고 내보내도 발이 끌리거나 멈추지 않는다',()=>{
 for(const [seed,r] of roams){assert.ok(r.rests>0,`난수 ${seed}: 한 번도 쉬지 못함`);steady(seed,r)}
});
test('짧게 불러 급히 멈추거나 앉다가 불러도 발이 끌리거나 몸이 튀지 않는다',()=>{
 for(const [seed,r] of hops){
  steady(seed,r);
  assert.ok(r.shove<8,`난수 ${seed}: 앉다가 말 때 골반이 ${r.shove.toFixed(0)}mm 건너뜀`);
  assert.ok(r.stray<1,`난수 ${seed}: 들지 않은 발이 ${r.stray.toFixed(0)}mm 움직임`);
 }
});
test('자세를 옮기는 중에 가까운 곳을 불러도 요청이 사라지지 않는다',()=>{
 for(const [seed,r] of calls){steady(seed,r);assert.ok(r.took,`난수 ${seed}: 요청이 사라짐`);assert.ok(r.miss<60,`난수 ${seed}: 목적지에서 ${r.miss.toFixed(0)}mm`)}
});
test('걷다가 다시 불러도 면을 벗어나지 않고 목적지 앞에 선다',()=>{
 for(const [route,r] of again){
  const name=JSON.stringify([route.via,route.to]);steady(name,r);
  if(route.near)assert.equal(r.folded,0,`${name}: 가까운 곳인데 ${r.folded}칸 동안 접어 돎`);
  assert.equal(r.off,0,`${name}: 접어 도는 동안 ${r.off}번 면을 벗어남`);
  assert.ok(r.miss<60,`${name}: 목적지에서 ${r.miss.toFixed(0)}mm`);
 }
});
test('등 뒤로 멀리 부르면 엉덩이를 축으로 접어 돈다',()=>{
 for(const [seed,r] of turns){
  steady(seed,r);
  assert.ok(r.roll<120,`난수 ${seed}: 도는 동안 엉덩이가 ${r.roll.toFixed(0)}mm 밀려남`);
  assert.ok(r.lead>.1,`난수 ${seed}: 머리가 가슴보다 ${r.lead.toFixed(2)}초 먼저`);
  assert.ok(r.lag>.1,`난수 ${seed}: 엉덩이가 가슴보다 ${r.lag.toFixed(2)}초 늦게`);
  assert.ok(r.miss<60,`난수 ${seed}: 목적지에서 ${r.miss.toFixed(0)}mm`);
 }
});
