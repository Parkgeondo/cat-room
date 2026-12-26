import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {rigTransform} from '../studio/willow/rig.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
// 134는 관절이, 183·186은 디딘 발이 가장 많이 움직였고, 162는 방석 밖을 가장 오래 디딘 걸음이다 (난수 96개 가운데)
const SEEDS=[1,2,3,4,134,162,183,186];
let app,roams=[];
before(async()=>{
 // 앱 빌드와 같은 관절 설정으로, 아무도 부르지 않을 때의 2분을 잰다
 const build=await rolldown({input:root+'tests/motion.ts',plugins:[{name:'rig',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync(root+'studio/linden/rig.json','utf8');
  return rigTransform(code,id);
 }}]});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 roams=SEEDS.map(seed=>[seed,app.measure(seed,'무작위')]);
});
test('갈 곳은 몸까지 방석 안이고, 두 방석의 틈과 바로 옆을 피한다',()=>{
 const old=Math.random;Math.random=app.seeded(5);
 try{
  let rare=0,across=0;
  for(let k=0;k<4000;k++){
   const from={x:-.34+Math.random()*.86,z:-.1+Math.random()*.23},yaw=Math.random()*2*Math.PI,to=app.pickSpot(from,yaw);
   assert.ok(to.x>=-.34&&to.x<=.52&&to.z>=-.1&&to.z<=.13,`방석 밖 ${JSON.stringify(to)}`);
   const far=Math.hypot(to.x-from.x,to.z-from.z);
   if(to.x===-.13&&to.z===.02){rare++;continue}
   const x=to.x-(to.x-from.x)/far*.27,z=to.z-(to.z-from.z)/far*.27;
   assert.ok(far>=.2&&Math.abs(to.x-.238)>=.07,`너무 가깝거나 틈 ${JSON.stringify([from,to])}`);
   assert.ok(x>=-.4&&x<=.66&&Math.abs(z)<=.17,`몸이 방석 밖 ${JSON.stringify([from,to])}`);
   if((to.x>.238)!==(from.x>.238))across++;
  }
  assert.ok(rare<200,`고르지 못해 가운데로 돌아간 횟수 ${rare}`);
  assert.ok(across>800,`옆 방석으로 건너간 횟수 ${across}`);
 }finally{Math.random=old}
});
test('스스로 돌아다니는 동안 여러 자리에서 쉬고, 서 있기만 하거나 맴돌지 않는다',()=>{
 let places=0;
 for(const [seed,r] of roams){
  const apart=new Set(r.spots.map(([x,z])=>Math.round(x/.1)+','+Math.round(z/.1))).size;
  places+=apart;
  // 식빵을 길게 두 번 구우면 2분에 세 곳만 들르기도 한다. 여러 자리에서 쉬는지는 여덟 번을 함께 본다
  assert.ok(r.rests>=3&&apart>=3,`난수 ${seed}: ${r.rests}번 쉬고 ${apart}곳에 들름`);
  assert.ok(r.longest<6,`난수 ${seed}: ${r.longest.toFixed(1)}초 서 있음`);
  assert.ok(r.homes<=1,`난수 ${seed}: ${r.homes}번 맴돎`);
  assert.ok(r.stray<6,`난수 ${seed}: 방석 밖을 ${r.stray.toFixed(1)}초 디딤`);
 }
 assert.ok(places/roams.length>=5,`한 번에 평균 ${places/roams.length}곳에 들름`);
});
test('스스로 돌아다니는 동안 발과 꼬리, 관절이 부른 걸음의 한도를 넘지 않는다',()=>{
 for(const [seed,r] of roams){
  assert.ok(r.late<.6,`난수 ${seed}: ${r.late.toFixed(2)}초 동안 끌림 (${r.lateAt})`);
  assert.ok(r.slip<33,`난수 ${seed}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
  assert.ok(r.hop<32,`난수 ${seed}: 한 칸에 ${r.hop.toFixed(0)}mm 이동 (${r.hopAt})`);
  assert.ok(r.worst<55,`난수 ${seed}: 한 칸에 ${r.worst.toFixed(0)}° 튐 (${r.where})`);
  assert.ok(r.bend<86,`난수 ${seed}: 꼬리 ${r.bend.toFixed(0)}° 꺾임 (${r.bendAt})`);
  assert.ok(r.sink<5,`난수 ${seed}: 꼬리 ${r.sink.toFixed(1)}mm 잠김 (${r.sinkAt})`);
 }
});
test('멀리 가려고 일어서는 도중에 집중을 켜면 옆 방석까지 가지 않는다',()=>{
 for(const late of [.1,.3,.6]){
  const r=app.callBack(late);
  assert.ok(!r.resting,'앉아 쉬는데 떠나는 중으로 봄');
  assert.ok(!r.walking&&r.left,`${late}초: 일어서는 중인데 떠나는 중으로 보지 않음`);
  assert.ok(r.far<.17,`${late}초: ${r.far.toFixed(2)}까지 다녀옴`);
  // 앱이 가운데로 보는 범위 안에 멈춰야 그 자리에서 식빵을 굽는다
  assert.ok(r.stopped&&Math.abs(r.x+.13)<=.174&&Math.abs(r.z)<=.133,`${late}초: 가운데가 아닌 ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`);
 }
});
test('서서 쉬다가 쓰다듬는 손에 녹으면 엎드리고, 엎드린 뒤에 머물 시간을 새로 정한다',()=>{
 const old=Math.random;Math.random=()=>.9;
 try{
  let walks=0,asked='';
  const cat={chest:{x:0,z:0},yaw:0,sit:null,isWalking:false,shiftRest:()=>true,standUp(){},sitDown(kind){asked=kind;this.sit={kind,phase:'hold'};return true}},roam=new app.Roam(cat,()=>walks++,()=>{});
  roam.go();walks=0;for(let t=0;t<3;t+=.1)roam.idle(t,t,true);assert.equal(cat.sit,null);
  roam.melt();for(let t=3;t<8;t+=.1)roam.idle(t,t,true);assert.equal(asked,'loaf');
  // 손을 떼자마자 일어나지 않는다
  for(let t=8;t<24;t+=.1)roam.idle(t,t,false);assert.equal(walks,0);for(let t=24;t<60;t+=.1)roam.idle(t,t,false);assert.ok(walks>0)
 }finally{Math.random=old}
 assert.match(readFileSync(root+'src/scene.ts','utf8'),/if\(pet\.on&&free&&!acts\.kind&&!cat\.isWalking&&\(hold\|\|!cat\.sit\)\)\{\s*if\(cat\.sit\?\.kind!=='loaf'\)\{if\(pet\.long>4\)roam\?\.melt\(\)\}/);
});
test('쓰다듬는 동안에는 앉을 자리가 없어도 떠나지 않는다',()=>{
 const old=Math.random;Math.random=()=>.1;
 try{
  let walks=0;
  const cat={chest:{x:0,z:0},yaw:0,sit:null,isWalking:false,sitDown:()=>false},roam=new app.Roam(cat,()=>walks++,()=>{});
  for(let t=0;t<10;t+=.1)roam.idle(t,t,true);
  assert.equal(walks,0);
  roam.idle(10,10,false);
  assert.equal(walks,1);
 }finally{Math.random=old}
});
