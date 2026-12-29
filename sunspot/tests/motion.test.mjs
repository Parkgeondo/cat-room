import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {rigTransform} from '../studio/willow/rig.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
// 7, 13, 16, 31은 꼬리가 방석 모서리에 걸렸고, 12, 23, 123, 239는 발이 끌렸고, 78, 97은 방석 턱에서 발이 튀었던 걸음이다.
const SEEDS=[0,1,2,3,7,12,13,16,23,31,78,97,123,239];
// 앱처럼 90초 동안 마음대로 부르고 집중하고 내보내는 걸음. 127은 발들이 서로 기다리다 멈췄고, 300·303은 122가 밖에 머무는 몫을 채우는 걸음, 나머지는 발이 끌렸던 걸음이다.
const ROAMS=[12,25,46,104,122,127,176,210,300,303];
// 걷는 도중에 다시 부른 동선. near는 바로 가까이라 크게 돌지 않아야 하고, 나머지는 면을 벗어나거나 목적지에서 떨어져 멈췄던 걸음이다.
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
 // 방석 가장자리에서 도는 동선 (걷는 빠르기를 바꾸면 도는 동선이 남아 있는지 다시 본다)
 {place:[.2,.02,1.57],via:[[-.41,-.105,391]],to:[.246,.095],fold:true},
 {place:MID,via:[[-.41,.062,357]],to:[.315,-.13],fold:true},
 {place:SIDE,via:[[.426,.18,69]],to:[.3,-.065],fold:true},
 {place:SIDE,via:[[.518,.165,89]],to:[.531,-.048],fold:true},
 // 등 뒤 가까운 곳: 크게 돌아 나가지 않고 그 자리에서 돈다
 {place:MID,via:[[.183,-.13,314]],to:[-.41,.005],fold:true},
 {place:MID,via:[[.185,.117,169]],to:[-.41,-.075],fold:true},
];
// 바로 옆이나 뒤 몇 cm 를 부르는 동선. 목적지를 품은 원을 돌면 다 돌아도 25cm 넘게 떨어져 멈췄다
const NEARS=[
 {place:MAT,via:[[.101,.038,283]],to:[.105,.142]},
 {place:MID,via:[[-.193,-.13,328]],to:[-.135,-.13]},
 {place:SIDE,via:[[.174,-.051,398]],to:[.001,-.057]},
 {place:SIDE,via:[[-.119,.157,327]],to:[-.208,-.068]},
 {place:MAT,via:[[-.029,-.058,160]],to:[.107,.059]},
 {place:MID,via:[[.485,.005,396]],to:[.45,-.017]},
];
// 방석 가장자리에서 폭 15cm 의 원을 그리며 허리를 거의 반으로 접고 돌던 동선. 빈 쪽으로 비켜서며 그 자리에서 돌아야 한다
const WIDES=[
 {place:SIDE,via:[[-.396,-.116,177]],to:[.099,-.102]},
 {place:SIDE,via:[[.153,.1,84]],to:[.249,.124]},
 {place:SIDE,via:[[.54,-.13,68]],to:[.23,.016]},
 {place:SIDE,via:[[.46,.005,60]],to:[.422,-.053]},
 {place:MID,via:[[.468,-.01,370]],to:[-.239,-.095]},
 {place:[.2,.02,1.57],via:[[-.403,.112,382]],to:[.142,-.035]},
];
// 뒷몸을 방석에 올리려고 멈출 자리를 옮기다 부른 곳에서 14~23cm 어긋나던 동선
const AIMS=[
 {place:MID,via:[[.388,.18,351]],to:[.383,.114]},
 {place:MID,via:[[-.41,.164,277]],to:[-.179,.165]},
 {place:SIDE,via:[[.418,.18,225]],to:[-.129,.162]},
 {place:SIDE,via:[[.54,-.057,79]],to:[-.41,-.104]},
];
// 구석이라 끝까지 돌 수 없는 동선. 제자리에서 돌다 멈추지 않으면 8초 넘게 맴돌고 20cm 넘게 벗어난다
const STUCK={place:SIDE,via:[[-.374,-.043,173]],to:[-.394,-.123]};
let runs=[],roams=[],hops=[],calls=[],turns=[],again=[],nears=[],wides=[],aims=[],straight=[],rests=[],paces=[],opened=[],middles=[],slowed=[],tapped=[],undone,resumed=[],turned=[],edges=[],folded=[],leant=[],still=[],stuck;
before(async()=>{
 // 앱 빌드와 같은 관절 설정을 적용해 실제로 보이는 동작을 잰다.
 const build=await rolldown({input:root+'tests/motion.ts',plugins:[{name:'rig',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync(root+'studio/linden/rig.json','utf8');
  return rigTransform(code,id);
 }}]});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 const {measure,restOnce,standStill}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 runs=SEEDS.map(seed=>[seed,measure(seed)]);
 roams=ROAMS.map(seed=>[seed,measure(seed,'자유')]);
 // 22, 113은 방석 뒤쪽 끝에 앉을 때 꼬리 끝이 모서리에 잠겼던 걸음이다.
 hops=[2,22,24,31,97,113].map(seed=>[seed,measure(seed,'짧은')]);
 calls=[0,1,2].map(seed=>[seed,measure(seed,'전환')]);
 turns=[0,1,2,3].map(seed=>[seed,measure(seed,'유턴')]);
 again=RECALLS.map(r=>[r,measure(r.seed??0,r)]);
 nears=NEARS.map(r=>[r,measure(0,r)]);
 wides=WIDES.map(r=>[r,measure(0,r)]);
 aims=AIMS.map(r=>[r,measure(0,r)]);
 straight=[0,1,2,4,13].map(seed=>[seed,measure(seed,'곧게')]);
 stuck=measure(0,STUCK);
 // 앉아 있다가 부르거나, 일어서는 도중에 부른다
 rests=['sit','loaf'].flatMap(kind=>[0,.1,.5,.75,.8].map(late=>[`${kind} 일어서고 ${late}초 뒤 부름`,restOnce(kind,{late})]));
 // 걸음 박자의 흔들림에 따라 뒷다리가 다 펴져 멈칫하던 난수
 paces=[['sit',0,.8],['sit',36,.8],...[4,16,32,36,38].map(seed=>['loaf',seed,0])].map(([kind,seed,late])=>[`난수 ${seed} ${kind} ${late}초`,restOnce(kind,{seed,late})]);
 // 짧게 걸어와 두 뒷발이 앞뒤로 어긋난 채 앉으면, 더 뒤에 남은 뒷발이 먼저 들려야 뒷다리가 다 펴지지 않는다 (초속 64mm까지 느려졌다)
 paces.push(...[['sit',false],['sit',true],['loaf',false]].map(([kind,app])=>[`뒷발이 어긋난 ${kind}${app?' (앱 시간)':''}`,restOnce(kind,{walkTo:[.04,.03],app})]));
 // 앱을 켰을 때 서는 자리와 방향에서 부른다 (몸을 23~53° 돌리며 걸어 나간다)
 // 방향은 scene.ts 에서 .91 이고, 빌드(studio/miniature/build.mjs)가 .936 으로 바꾼다. 빌드한 앱은 걷는 동안 시간도 빨리 돌린다
 const FIRST=[-.111,.018,.91],BUILT=[-.111,.018,.936];
 opened=['sit','loaf'].flatMap(kind=>[[.5,.03],[.4,.15],[.4,-.12]].flatMap(to=>[[`첫 자세 ${kind} → ${to}`,restOnce(kind,{place:FIRST,to})],[`빌드한 앱의 첫 자세 ${kind} → ${to}`,restOnce(kind,{place:BUILT,to,app:true})]]));
 // 앞쪽 중간 거리: 도착해서 멈추기 전까지는 이음매에서 느려지지 않아야 한다
 middles=[['sit',.1],['sit',.2],['loaf',.22],['loaf',.3]].map(([kind,x])=>[`${kind} → ${x} (중간 거리)`,restOnce(kind,{to:[x,.03]})]);
 // 도착까지 7cm쯤 남는 곳. 거리에 맞춰 줄이는 몫이 커서 초속 47~61mm까지 느려졌다
 middles.push(...[['sit',.04],['loaf',.18]].map(([kind,x])=>[`${kind} → ${x} (앱 시간, 가까운 거리)`,restOnce(kind,{to:[x,.03],app:true})]));
 // 다 일어설 때 6cm 바로 밖이 남는 거리. 느려지는 구간이 이르면 초속 113mm까지 느려졌다
 middles.push(['loaf → .157',restOnce('loaf',{to:[.157,.03]})]);
 // 뒤가 방석 끝이라 엉덩이를 내릴 자리가 모자라던 곳. 25초가 지나도 서 있기만 했다 [각도, 거리]
 edges=[[10,.18],[-55,.08],[-87.5,.14],[40.5,.17],[120.5,.06]].map(([angle,far])=>[`${angle}°로 ${far}m 뒤 sit`,restOnce('sit',{angle,far})]);
 // 한 번 나간 뒤 뒷발이 덜 따라와 다시 모자라던 곳. 두 번 나가고 방석 가운데로 돌아가기를 되풀이해 17.6초 걸렸다
 edges.push(['앱 시간 131°로 0.05m 뒤 sit',restOnce('sit',{app:true,angle:131,far:.05,seed:2})]);
 // 두 번 나가고도 모자라 방석 가운데로 되풀이해 돌아가던 곳(13.3초)과, 나가는 첫 걸음에 두 앞발이 함께 0.28초 뜨던 곳
 edges.push(...[[139.5,.046,1],[13,.16,0],[-37.9,.075,3]].map(([angle,far,seed])=>[`앱 시간 ${angle}°로 ${far}m 뒤 sit`,restOnce('sit',{app:true,angle,far,seed})]));
 // 나가 앉는 첫 걸음에서 뒤처진 발이 끌리거나 두 앞발이 함께 떴던 자리
 edges.push(...[[-.8,.066,1,true],[45.1,.041,28,true],[48.6,.164,27,true],[-55.1,.191,39,true],[54.3,.044,0,false],[81.8,.154,13,false]].map(([angle,far,seed,app])=>[`${app?'앱 시간 ':''}${angle}°로 ${far}m 뒤 sit (난수 ${seed})`,restOnce('sit',{app,angle,far,seed})]));
 // 나가는 첫 주기 끝에 보폭이 제멋대로 바뀌어 뒷발이 14mm 끌리거나, 빨라진 뒤에 두 앞발이 함께 떴던 자리
 edges.push(...[[54.3,.044,23,false],[31.6,.073,1,true],[62.1,.051,22,true],[37.7,.042,2,true],[74.8,.043,34,false]].map(([angle,far,seed,app])=>[`${app?'앱 시간 ':''}${angle}°로 ${far}m 뒤 sit (난수 ${seed})`,restOnce('sit',{app,angle,far,seed})]));
 // 한쪽 앞발이 13cm 뒤처진 채 식빵을 시작해 그 발이 14mm 끌렸던 자리
 edges.push(['앱 시간 -40.2°로 0.065m 뒤 loaf (난수 31)',restOnce('loaf',{app:true,angle:-40.2,far:.065,seed:31})]);
 // 앉는 도중에 부른다. 앉을 자리와 같은 칸(-.21,.03 / -.18,-.03)이라고 거절하던 곳을 넣었다
 turned=['sit','loaf'].flatMap(kind=>[[-.21,.03],[.45,.03]].flatMap(undoTo=>[.2,.6,.95].map(undo=>[`${kind} ${undo}초 뒤 ${undoTo} 부름`,restOnce(kind,{undo,undoTo})])));
 turned.push(['첫 자세 sit 0.6초 뒤 -.18,-.03 부름',restOnce('sit',{place:FIRST,undo:.6,undoTo:[-.18,-.03]})]);
 // 앉다가 먼 곳을 부르면 되돌아온 뒤 곧바로 걸어 나간다. 예전에는 초속 48mm까지 느려졌다
 resumed=['sit','loaf'].flatMap(kind=>[.15,.6,1].flatMap(undo=>[[[.45,.03],true],[[.4,.12],false]].map(([undoTo,app])=>[`${kind} ${undo}초 뒤 ${undoTo} 부름${app?' (앱 시간)':''}`,restOnce(kind,{undo,undoTo,app})])));
 // 되돌아오는 동안 가까운 곳, 이어서 먼 곳을 부른다. 돌아오기 전부터 나아가 앞발이 9mm 끌리고 초속 71mm까지 느려졌다
 resumed.push(['앱 시간 loaf 1.54초 뒤 .25,-.13 다시 .5,.03',restOnce('loaf',{undo:1.54,undoTo:[.25,-.13],taps:[.05],tapTo:[.5,.03],app:true})]);
 // 일어서는 동안 연달아 부른다: 되풀이해 누르기, 다 일어설 무렵 한 번 더, 다른 곳으로 바꾸기
 const often=gap=>Array.from({length:Math.floor(3/gap)},(_,i)=>(i+1)*gap);
 tapped=[['sit',often(.05)],['loaf',often(.05)],['sit',often(.15)],['loaf',often(.1)],['sit',[.9]],['loaf',[1.05]],['loaf',[1.07]],['sit',[.4],[.4,.1]],['sit',[.85],[.4,.1]],['loaf',[1.05],[.4,.1]],
  // 가까운 곳으로 일어서다 끝무렵에 먼 곳으로 바꾼다. 때를 늘리면 뒷다리가 다 펴져 초속 63mm까지 느려졌다
  ['sit',[.9],[.5,.03],[.07,.03]],['loaf',[1.1],[.5,.03],[.2,.03]],['sit',[.03],[.5,.03],[.05,.03],.88],
  // 먼 곳 → 가까운 곳 → 먼 곳으로 잇달아 바꾼다. 느려지기 시작한 바로 뒤에 부르기도 한다
  ['loaf',[1.05,1.1],[[.14,.03],[.5,.03]]],['sit',[.8,.88],[[.02,.03],[.5,.03]]],['loaf',[.373,.383],[[.05,.03],[.5,.03]],undefined,.717],
  // 다 일어서기 바로 앞에 바꾼다. 남은 때가 짧다고 새 빠르기를 버려 초속 39mm까지 느려졌다
  ['sit',[.89,.99],[[.02,.03],[.5,.03]]],['sit',[.85,.89],[[.02,.03],[.5,.03]]],
  // 때를 늘려 멀리 나아간 뒤 걷기 시작하면 뒷다리가 다 펴져 초속 63mm까지 느려졌다
  ['sit',[.89,.99],[[.01,.03],[.5,.03]]],['sit',[.273,.313],[[0,.03],[.5,.03]],undefined,.8],['loaf',[.25,.3],[[.14,.03],[.5,.03]],undefined,.8]]
  .map(([kind,taps,tapTo,to,late])=>[`${kind} ${late?late+'초 일어선 뒤 ':''}${taps.length>2?taps[0].toFixed(2)+'초마다':taps.join(', ')+'초에'} 다시 부름${tapTo?' → '+tapTo.join(' / '):''}${to?' 처음엔 '+to:''}`,restOnce(kind,{taps,tapTo,to,late})]);
 // 멀리 가려고 일어서다 가까운 곳이나 등 뒤로 바꿔 느려진다. 다 선 자리에 못 미친 채 끝나면 걷기로 넘어갈 때 튄다
 slowed=[['loaf',.85,[.1,.03]],['loaf',.92,[-.05,.18]],['sit',.7,[-.36,.03]]].map(([kind,at,tapTo])=>[`${kind} ${at}초에 ${tapTo} 로 바꿈`,restOnce(kind,{taps:[at],tapTo})]);
 undone=['sit','loaf'].flatMap(kind=>[.3,.6,.9].map(undo=>[`${kind} ${undo}초 뒤 되돌림`,restOnce(kind,{undo})]));
 // 몸이 꺾인 채 멀리 옮기던 발이 되돌아오며 한 칸에 21mm 건너던 자리와, 막 앉기 시작하자마자 말아 가슴이 튀던 자리
 undone.push(...[[-80.5,.141,0,.85],[140.5,.083,29,.1]].map(([angle,far,seed,undo])=>[`앱 시간 ${angle}°로 ${far}m 뒤 loaf ${undo}초 뒤 되돌림`,restOnce('loaf',{app:true,angle,far,seed,undo})]));
 // 짧게 불러 몸이 크게 꺾인 채 멈춘 자리 [각도, 거리]
 folded=[[24.5,.1],[24,.1],[56.5,.08],[70,.14],[-7.5,.17]];
 // 앉다가 부르면 어깨가 옆으로 밀려 앞발이 닿지 않거나, 앉을 때 첫 디딤이 멀던 자리
 const sided=[[35,.15],[47,.18],[-49.7,.18],[47,.09]];
 leant=[...folded,...sided].flatMap(([angle,far])=>[['sit',0],['sit',.9],['loaf',0]].map(([kind,undo])=>[`${angle}°로 ${far}m 뒤 ${kind}${undo?' 되돌림':''}`,restOnce(kind,{angle,far,undo})]));
 // 몸을 펴느라 오래 기다린 뒤에도 뒤처진 앞발부터 딛고 식빵을 시작한다
 leant.push(['-171.6°로 0.148m 뒤 loaf (난수 27)',restOnce('loaf',{angle:-171.6,far:.148,seed:27})]);
 still=folded.map(([angle,far])=>[`${angle}°로 ${far}m`,standStill(angle,far)]);
});

test('걷기, 앉기, 식빵에서 관절이 튀지 않는다',()=>{
 for(const [seed,r] of runs){
  assert.ok(r.worst<55,`난수 ${seed}: 한 칸에 ${r.worst.toFixed(0)}° 튐 (${r.where})`);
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
 assert.ok(r.worst<55,`난수 ${seed}: 한 칸에 ${r.worst.toFixed(0)}° 튐 (${r.where})`);
 assert.ok(r.bend<86,`난수 ${seed}: 꼬리 ${r.bend.toFixed(0)}° 꺾임 (${r.bendAt})`);
 assert.ok(r.sink<5,`난수 ${seed}: 꼬리 ${r.sink.toFixed(1)}mm 잠김 (${r.sinkAt})`);
};
test('아무 때나 부르고 집중하고 내보내도 발이 끌리거나 멈추지 않는다',()=>{
 for(const [seed,r] of roams){
  // 불리고 나가느라 앉아 볼 틈이 한 번도 없었던 일정(chance 가 0이거나 몇 칸뿐)만 빼고, 틈이 있었으면 꼭 쉬어야 한다
  assert.ok(r.rests>0||r.chance<.1,`난수 ${seed}: 앉아 볼 틈이 ${r.chance.toFixed(1)}초 있었는데 한 번도 쉬지 못함`);
  steady(seed,r);
 }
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
  if(route.near)assert.equal(r.folded,0,`${name}: 가까운 곳인데 ${r.folded}칸 동안 크게 돎`);
  if(route.fold)assert.ok(r.folded>60,`${name}: 그 자리에서 돌지 않음`);
  assert.equal(r.off,0,`${name}: 도는 동안 ${r.off}번 면을 벗어남`);
  assert.ok(r.miss<60,`${name}: 목적지에서 ${r.miss.toFixed(0)}mm`);
 }
});
test('등 뒤로 멀리 부르면 몸을 꺾지 않고 가운데를 축으로 돈다',()=>{
 for(const [seed,r] of turns){
  steady(seed,r);
  assert.ok(r.twist<75,`난수 ${seed}: 몸이 ${r.twist.toFixed(0)}° 까지 꺾임`);
  assert.ok(r.shift<90,`난수 ${seed}: 도는 동안 몸 가운데가 ${r.shift.toFixed(0)}mm 밀려남`);
  assert.ok(r.lead>.1,`난수 ${seed}: 머리가 가슴보다 ${r.lead.toFixed(2)}초 먼저`);
  assert.ok(r.lag>.1,`난수 ${seed}: 엉덩이가 가슴보다 ${r.lag.toFixed(2)}초 늦게`);
  assert.ok(r.behind<.6,`난수 ${seed}: 엉덩이가 가슴보다 ${r.behind.toFixed(2)}초나 늦게`);
  assert.ok(r.miss<60,`난수 ${seed}: 목적지에서 ${r.miss.toFixed(0)}mm`);
 }
});
test('바로 옆이나 뒤 가까운 곳을 불러도 그 자리에 멈춘다',()=>{
 for(const [r,m] of nears){
  const name=JSON.stringify(r);steady(name,m);
  assert.ok(m.miss<60,`${name}: 목적지에서 ${m.miss.toFixed(0)}mm 벗어나 멈춤`);
 }
});
test('돌 자리가 있으면 좁은 원에서 맴돌지 않는다',()=>{
 for(const [r,m] of wides){
  const name=JSON.stringify(r);steady(name,m);
  assert.equal(m.circled,0,`${name}: ${m.circled}칸 동안 좁은 원에서 돎`);
  assert.equal(m.off,0,`${name}: 도는 동안 ${m.off}번 면을 벗어남`);
  assert.ok(m.miss<60,`${name}: 목적지에서 ${m.miss.toFixed(0)}mm`);
 }
});
test('방석 가장자리를 불러도 부른 자리에 멈춘다',()=>{
 for(const [r,m] of aims){
  const name=JSON.stringify(r);steady(name,m);
  assert.ok(m.miss<60,`${name}: 목적지에서 ${m.miss.toFixed(0)}mm 벗어나 멈춤`);
 }
});
test('걷는 동안 속도가 출렁이지 않는다',()=>{
 const all=[...again,...nears].map(([,r])=>r),times=all.reduce((n,r)=>n+r.lurch,0),sec=all.reduce((n,r)=>n+r.took,0);
 assert.ok(times/sec<.4,`${sec.toFixed(0)}초 동안 ${times}번 출렁임`);
});
test('더 돌 수 없는 구석에서는 맴돌지 않고 멈춘다',()=>{
 steady('구석',stuck);assert.ok(stuck.took<4,`${stuck.took.toFixed(1)}초 동안 맴돎`);
 assert.ok(stuck.miss<150,`목적지에서 ${stuck.miss.toFixed(0)}mm 벗어나 멈춤`);
});
test('곧게 걸을 때 뒷발이 오래 디디고 함께 뜨지 않는다',()=>{
 for(const [seed,r] of straight){
  steady(seed,r);
  assert.ok(r.duty[2]>=.55&&r.duty[3]>=.55,`난수 ${seed}: 뒷발 디딤 ${(r.duty[2]*100).toFixed(1)}%/${(r.duty[3]*100).toFixed(1)}%`);
  assert.ok(r.both<=.02,`난수 ${seed}: 두 뒷발 함께 뜸 ${(r.both*100).toFixed(1)}%`);
  assert.equal(r.many,0,`난수 ${seed}: 세 발 이상 뜬 칸 ${r.many}`);
  assert.ok(r.freq>=.85&&r.freq<=1.15,`난수 ${seed}: 걸음 박자 초당 ${r.freq.toFixed(2)}주기`);
  // beat는 앱이 걸을 때 시간을 1.14배쯤 빨리 돌린 화면 박자라 freq보다 크다. 난수 40개로 새 걸음 1.08~1.18, 종종걸음이던 이전 걸음 1.48~1.62.
  assert.ok(r.beat>=.85&&r.beat<=1.3,`난수 ${seed}: 초당 ${r.beat.toFixed(2)}주기`);
 }
});
test('걸을 때 몸통이 발과 박자를 맞춘다',()=>{
 // 예전에는 부위마다 따로 흔들려 어깨뼈·가슴은 거의 반대로, 엉덩이와 등은 1/4바퀴 넘게 늦게 움직였다.
 for(const [seed,r] of straight){
  for(const [part,lag] of Object.entries(r.body))assert.ok(Math.abs(lag)<=.12,`난수 ${seed}: ${part} 박자가 발과 걸음 주기의 ${(lag*100).toFixed(0)}% 어긋남`);
  // 왼쪽과 오른쪽의 높이 차라서 한쪽이 오르내리는 폭(약 20mm)보다 크다
  assert.ok(r.scap>=20,`난수 ${seed}: 좌우 어깨뼈의 높이 차가 ${r.scap.toFixed(1)}mm만 바뀜`);
  // 골반이 도는 만큼 가슴이 옆으로 밀리면 안 된다 (등이 가운데만 물결친다)
  assert.ok(r.sway<=20,`난수 ${seed}: 가슴이 좌우로 ${r.sway.toFixed(1)}mm 쏠림`);
 }
});
test('앉고 일어서는 동안 앞발은 하나씩만 든다',()=>{
 // 예전에는 두 앞발이 0.4초 넘게 함께 떠 있었고, 식빵에서 일어설 때는 네 발이 모두 뜨기도 했다.
 for(const [name,r] of [...rests,...paces,...opened,...middles,...tapped,...undone,...resumed,...leant,...edges]){
  assert.equal(r.hung,0,`${name}: 두 앞발이 ${r.hung.toFixed(3)}초 함께 뜸`);
  assert.equal(r.air,0,`${name}: 세 발 넘게 ${r.air.toFixed(3)}초 뜸`);
 }
});
test('일어서서 걸어 나갈 때 멈칫하거나 가슴이 튀지 않는다',()=>{
 // 예전에는 다 일어선 뒤 초속 39mm까지 느려졌다가 다시 걷기 시작했다.
 for(const [name,r] of [...rests,...paces,...tapped]){
  assert.ok(r.slowest>120,`${name}: 일어선 뒤 초속 ${r.slowest.toFixed(0)}mm까지 느려짐`);
  assert.ok(r.seam>80,`${name}: 이음매에서 초속 ${r.seam.toFixed(0)}mm까지 느려짐`);
  assert.ok(r.jolt<1,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
 }
});
test('앞쪽 중간 거리를 부르면 도착해서 멈추기 전까지 느려지지 않는다',()=>{
 for(const [name,r] of middles){
  assert.ok(r.cruise>120&&r.cruise<400,`${name}: 도착하기 전에 초속 ${r.cruise.toFixed(0)}mm까지 느려짐`);
  assert.ok(r.jolt<1,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
 }
});
test('일어서다 가까운 곳이나 등 뒤로 바꿔 불러도 가슴이 튀지 않는다',()=>{
 for(const [name,r] of slowed){
  assert.ok(r.jolt<.6,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(2)}mm 튐`);
  assert.equal(r.hung,0,`${name}: 두 앞발이 ${r.hung.toFixed(3)}초 함께 뜸`);
 }
});
test('몸을 돌려야 하는 곳을 불러도 일어선 자리에서 멈추지 않는다',()=>{
 // 그냥 걷다가 40~60° 꺾을 때도 접어 도느라 초속 39~93mm까지 느려진다. 여기서는 일어선 자리에서 멈추는지만 본다.
 // 도는 걸음은 초속 150mm까지만 내므로 곧게 나갈 때보다 느리다. 예전에는 이음매에서 초속 6~25mm로 거의 멈췄다.
 for(const [name,r] of opened){
  assert.ok(r.seam>55,`${name}: 이음매에서 초속 ${r.seam.toFixed(0)}mm까지 느려짐`);
  assert.ok(r.jolt<1,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
 }
});
test('앉는 도중에 가까운 곳을 불러도 받아 주고 그곳에 선다',()=>{
 for(const [name,r] of turned){
  assert.ok(r.took,`${name}: 거절함`);
  assert.ok(r.miss<60,`${name}: 목적지에서 ${r.miss.toFixed(0)}mm`);
  assert.ok(r.jolt<1,`${name}: 되돌아서며 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
 }
});
test('앉다가 먼 곳을 부르면 되돌아선 뒤 멈칫하지 않고 걸어 나간다',()=>{
 for(const [name,r] of resumed){
  assert.ok(r.took,`${name}: 거절함`);
  assert.ok(r.miss<60,`${name}: 목적지에서 ${r.miss.toFixed(0)}mm`);
  assert.ok(r.slowest>120,`${name}: 되돌아선 뒤 초속 ${r.slowest.toFixed(0)}mm까지 느려짐`);
  assert.ok(r.jolt<1,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
  assert.ok(r.slip<8,`${name}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
  assert.ok(r.hop<20&&r.stride<32,`${name}: 한 칸에 앉다가 ${r.hop.toFixed(0)}mm, 걷다가 ${r.stride.toFixed(0)}mm 이동`);
 }
});
test('뒤가 방석 끝이어도 조금 나가서 앉는다',()=>{
 for(const [name,r] of edges){
  // 가운데로 돌아가기를 되풀이하지 않는다. 난수에 따라 두 번 들르는 때(9.7초)까지는 원래 있던 일이다
  assert.ok(r.moved<=2&&r.wait<11,`${name}: 가운데에 ${r.moved}번 들러 ${r.wait.toFixed(1)}초 만에 앉음`);
  assert.ok(r.slip<8,`${name}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
  // 나가는 걸음은 다른 걷기 시험과 같은 한도로 본다
  assert.ok(r.stride<32,`${name}: 걷다가 한 칸에 ${r.stride.toFixed(0)}mm 이동`);
  assert.ok(r.hop<20,`${name}: 앉다가 한 칸에 ${r.hop.toFixed(0)}mm 이동`);
 }
});
test('일어서며 부른 곳을 모두 받아 주고 마지막에 부른 곳에 선다',()=>{
 for(const [name,r] of [...rests,...paces,...opened,...middles,...tapped,...leant,...edges]){
  assert.ok(r.took,`${name}: 거절함`);
  assert.ok(r.miss<60,`${name}: 목적지에서 ${r.miss.toFixed(0)}mm`);
 }
 // 앉고 나서 부른 것은 마지막 목적지만 따로 본다
 for(const [name,r] of [...rests,...paces,...opened,...middles,...tapped,...resumed])assert.ok(r.end<30,`${name}: 마지막에 부른 곳에서 ${r.end.toFixed(0)}mm`);
 // 끝무렵 사례는 정말 일어서는 중에 불렀어야 한다
 const late=tapped.filter(([n])=>n.startsWith('sit 0.85, 0.89초에'));assert.equal(late.length,1);
 for(const [name,r] of late)assert.deepEqual(r.turns,[true,true],`${name}: 이미 다 일어선 뒤에 불렀음`);
});
test('일어서는 동안 연달아 불러도 제때 일어서고 발이 끌리지 않는다',()=>{
 // 부를 때마다 일어서기를 늘려 0.1초마다 부르면 끝나지 않았던 적이 있다.
 for(const [name,r] of tapped){
  assert.equal(r.left,0,`${name}: 부르기로 한 ${r.left}번을 부르지 못함`);
  assert.ok(r.rise<1.3,`${name}: 일어서는 데 ${r.rise.toFixed(2)}초`);
  assert.ok(r.slip<8,`${name}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
 }
});
test('앉는 도중에 부르면 몸이 한 칸에 멈추지 않고 부드럽게 되돌아선다',()=>{
 for(const [name,r] of [...undone,...leant.filter(([n])=>n.includes('되돌림'))])assert.ok(r.jolt<1,`${name}: 가슴이 한 칸 사이에 ${r.jolt.toFixed(1)}mm 튐`);
});
test('앉다가 말거나 몸이 꺾인 채 멈춘 뒤 앉아도 디딘 발이 끌리지 않는다',()=>{
 for(const [name,r] of [...undone,...leant]){
  assert.ok(r.slip<8,`${name}: ${r.slip.toFixed(0)}mm 벗어남 (${r.slipAt})`);
  assert.ok(r.hop<20,`${name}: 한 칸에 ${r.hop.toFixed(0)}mm 이동`);
  assert.ok(r.stride<32,`${name}: 걷다가 한 칸에 ${r.stride.toFixed(0)}mm 이동`);
  // 디뎠다고 해도 실제 발이 자리에서 떨어져 있으면 뜬 것으로 친다
  if(leant.some(([n])=>n===name))assert.equal(r.hung,0,`${name}: 앞발 둘이 ${r.hung.toFixed(2)}초 함께 뜸`);
 }
});
test('몸이 꺾인 채 멈추면 서서 몸을 편다',()=>{
 // 예전에는 짧게 부르면 몸이 최대 134° 꺾인 채 멈추고, 서 있어도 펴지지 않았다.
 assert.ok(still.some(([,r])=>r.from>100),'크게 꺾인 채 멈춘 경우가 없어 확인하지 못함');
 for(const [name,r] of still){
  assert.ok(r.to<45,`${name}: ${r.from.toFixed(0)}° 꺾인 채 멈춘 뒤 3초가 지나도 ${r.to.toFixed(0)}°`);
  assert.ok(r.late<.6,`${name}: 몸을 펴는 동안 발이 ${r.late.toFixed(2)}초 끌림`);
 }
});
