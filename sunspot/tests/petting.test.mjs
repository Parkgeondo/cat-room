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
test('첫 장면은 표정을 입힌 몸으로 방석을 누르고, 호두 앞에 놓인 물건은 호두보다 먼저 눌린다',()=>{
 const code=readFileSync(root+'src/scene.ts','utf8');
 // 표정(살갗의 모양)이 바뀐 뒤에 천을 누른다. 자세만 나아가게 하면 첫 장면에서 엉덩이가 천에 묻힌다
 assert.match(code,/function settle\(dt:number\)\{cat\.update\(dt\);expression\(/);
 assert.match(code,/for\(let i=0;i<40;i\+\+\)\{own\.settle\(step\);friend\.settle\(step\);if\(i%4===0\)knead\(/);
 assert.match(code,/own\.pet\.reach\(ray\.ray\):Infinity;\s*if\(far<Infinity&&far<\(things\?\.reach\(ray\)\?\?Infinity\)\)/);
 const r=app.depth(new Uint8Array(readFileSync(root+'studio/linden/cat.glb')));
 for(const d of r)assert.ok(d.real-d.far>-.01&&d.real-d.far<.12&&d.miss===Infinity,JSON.stringify(r));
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
test('허리를 만지는 동안과 손을 뗀 뒤에 꼬리가 튀거나 방석에 묻히지 않고, 머리로 옮긴 손은 미끄러지듯 간다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const [pose,long,side] of [['stand',9,-1],['stand0',.05,-1],['stand0',2,1],['sit',.05,-1],['sit',4,1],['loaf',4,-1],['loaf',4,1]]){
  const r=app.rump(glb,pose,long,side),why=[pose,long,side].join()+JSON.stringify(r);assert.equal(r.zone,'body',why);
  assert.ok(r.jump<12&&r.sink<Math.max(4,r.plain+1),why);if(long<.1)assert.ok(r.hop<30,why)
 }
});
test('화면을 끌거나 물건을 고르는 창이 열리면 그 손길은 톡 누른 것으로 치지 않는다',()=>{
 const scene=readFileSync(root+'src/scene.ts','utf8');assert.match(scene,/down\.tap=false/);assert.match(scene,/offer\([^]{0,400}down=null;fingers\.clear\(\)/);assert.match(scene,/release\(rub\.tap/);
 for(const tap of [true,false])assert.equal(app.flick(tap),tap)
});
test('초점은 맞춘 거리에서 멀어질수록 흐려지고, 앞쪽이 뒤쪽보다 짧은 거리에서 흐려진다',()=>{
 for(const focus of [.5,.9]){
  assert.equal(app.reach(focus,0),focus);
  let last=0;for(let k=-10;k<=10;k++){const d=app.reach(focus,k/10);assert.ok(d>last);last=d}
  assert.ok(focus-app.reach(focus,-1)<app.reach(focus,1)-focus);
 }
});
test('배를 톡 만지기만 해도 붙잡혀 차이고, 구르는 도중에는 붙잡히지 않으며, 발이 뒤집히거나 튀지 않는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const seed of [1,2,3]){
  const tap=app.rub(glb,{lift:.1,seed}),at='톡 '+seed+JSON.stringify(tap);
  assert.ok(tap.zone==='belly'&&tap.held>.8&&tap.held<2&&tap.kicks.every(k=>k>=1)&&!tap.on&&tap.left<.01,at);
  const early=app.rub(glb,{from:1.1,quit:.2,seed});assert.ok(early.held===0&&early.hop<.03,'구르는 도중 '+JSON.stringify(early));
  // 붙잡힌 채 머리 쪽으로 끌어도 손은 붙잡힌 자리에 있다
  const pull=app.rub(glb,{pull:.8,seed});assert.ok(pull.held>3&&pull.gap<.05,'끌기 '+JSON.stringify(pull));
  for(const side of [-1,1])for(const low of [.3,.9]){const r=app.rub(glb,{low,seed,side});assert.ok(r.held>3&&r.turn<60&&r.hop<.07,`배 아래쪽 ${low} ${side} `+JSON.stringify(r))}
 }
});
test('꼬리 뿌리를 만지던 손이 배로 옮겨 가면, 보이는 손이 배에 다 온 뒤에 붙잡는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const seed of [1,2])for(const side of [-1,1])for(const tail of [.2,.3,.6]){const r=app.rub(glb,{seed,side,tail});assert.ok(r.held>1&&r.far<.025&&r.gap<.03,[seed,side,tail]+JSON.stringify(r))}
});
test('붙잡힌 손은 놓아줄 때까지 배에 보이고, 갑자기 그만두면 바로 놓는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const seed of [1,2]){
  const run=(name,o)=>{const r=app.rub(glb,{seed,...o}),at=name+' '+seed+JSON.stringify(r);assert.ok(r.gap<.02&&r.air<.05&&r.sink<.004&&r.hop<.07&&r.turn<60&&!r.on&&r.left<.01,at);return [r,at]};
  for(const lift of [.05,.2,.4]){const [r,at]=run('떼기 '+lift,{lift});assert.ok(r.held>.8&&r.held<2&&r.stay>r.held&&r.stay<2.5,at)}
  // 일어나기 직전에 톡 만지면 붙잡지 않고 손을 거둔다
  {const [r,at]=run('끝무렵',{lift:.05,late:2.68});assert.ok(r.held===0&&r.stay<.8,at)}
  for(const quit of [.2,.8,2]){const [r,at]=run('그만 '+quit,{quit});assert.ok(r.held<=quit&&r.after<.1&&r.stay<quit+.6,at)}
  {const [r,at]=run('붙잡힌 채 머리 누르기',{lift:.1,again:.65});assert.ok(r.held>.8&&r.stay<2.5,at)}
  // 배를 톡 만지고 붙잡히기 전에 머리를 다시 눌러도 붙잡혀 차인다
  for(const again of [.1,.12,.2]){const [r,at]=run('붙잡히기 전에 머리 누르기 '+again,{lift:.05,again});assert.ok(r.zone==='belly'&&r.held>.8&&r.stay<2.5&&r.kicks.every(k=>k>=1),at)}
  {const [r,at]=run('머리에서 배로',{head:.4});assert.ok(r.zone==='head'&&r.held>3,at)}
 }
});
test('배에 댄 손은 몸이 움직여도 처음 누른 자리를 따르고, 놓아주면 머리로 끌었던 손도 바로 거두며, 도중에 그만둬도 앞발이 튀지 않는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 // 몸이 저절로 움직여 다른 부위를 가리키게 되어도 처음 만진 배에 댄다
 {const r=app.rub(glb,{seed:3,side:-1,from:6.69,low:.65,lift:.03});assert.ok(r.zone==='belly'&&r.kicks.every(k=>k>1),JSON.stringify(r))}
 // 머리를 톡 만진 손이 보이는 동안 등을 눌러도 손이 뛰지 않는다
 for(const wait of [.2,.5,.9]){const r=app.cross(glb,wait);assert.ok(r.zone==='body'&&r.shown>.05&&r.jump<.03,wait+JSON.stringify(r))}
 // 손을 떼지 않고 머리에서 등으로, 다시 머리로 끌어도 뛰지 않는다
 for(const [long,seed] of [[.6,1],[.6,53],[.6,7],[1.5,1],[1.5,53],[3,1],[6,1]]){const r=app.glide(glb,long,seed);assert.ok(r.jump<.03&&r.zones.includes('head')&&r.zones.includes('body'),long+JSON.stringify(r))}
 for(const seed of [1,2]){
  // 붙잡힌 손을 머리 쪽으로 끌고 뗀다. 놓아준 뒤 남은 손은 곧 사라진다
  // 배의 어디를 눌러도 배로 안다. 살갗의 점이 성긴 아랫배에서 머리로 잘못 알던 자리다
  for(const side of [-1,1])for(const low of [.55,.6,.65]){const r=app.rub(glb,{seed,side,low,lift:.1});assert.ok(r.zone==='belly'&&r.kicks.every(k=>k>1),`아랫배 ${low} ${side} `+JSON.stringify(r))}
  for(const lift of [1.2,1.81,2.6]){const r=app.rub(glb,{seed,pull:.8,lift});assert.ok(r.held>1&&r.stay-r.held<1.1&&!r.on,`끌고 떼기 ${lift} `+JSON.stringify(r))}
  // 배의 아래쪽을 짧게 가만히 누른다
  for(const from of [2.65,3])for(const low of [.75,.9])for(const side of [-1,1]){const r=app.rub(glb,{seed,from,low,side,lift:.1});assert.ok(r.zone==='belly'&&r.held>.8&&r.stay<2.6,`가만히 ${from} ${low} ${side} `+JSON.stringify(r))}
  for(const quit of [.3,.35,.5])for(const low of [.3,.9]){const r=app.rub(glb,{seed,low,quit});assert.ok(r.held>0&&r.held<=quit&&r.snap<.03,`그만 ${quit} ${low} `+JSON.stringify(r))}
  // 기지개를 켜던 참에 붙잡았다가 곧 그만둔다. 6.5초에는 뒷발이 아랫배를 가리므로 그 위를 만진다
  for(const from of [5.5,6.5])for(const quit of [.2,.35]){const r=app.rub(glb,{seed,side:seed*2-3,from,low:from>6?.3:.9,quit});assert.ok(r.held>0&&r.snap<.032,`기지개 ${from} ${quit} `+JSON.stringify(r))}
 }
});
test('고개를 돌리고 눈을 깜빡여도 걷기와 앉기의 난수 차례가 그대로다',()=>{
 for(const seed of [1,2,3]){const still=app.draws(false,seed),turn=app.draws(true,seed);assert.equal(turn.count,still.count);assert.ok(still.blinks>1&&turn.blinks>1,JSON.stringify([still,turn]))}
});
test('쓰다듬다가 호두가 사라지면 손과 자세가 남지 않고, 다시 톡 눌러도 이어서 쓰다듬는다',()=>{
 const r=app.quit();assert.ok(r.again&&!r.on&&r.shown===0&&r.touch===0&&r.off<1e-6,JSON.stringify(r))
});
test('고개는 많이 돌수록 오래 걸리고, 빨리 출발해 느리게 멎으며, 목이 늦게 따라온다',()=>{
 const mean=(l,k)=>l.reduce((n,r)=>n+r[k],0)/l.length,run=(a,b)=>[1,2,3,4,5,6].map(s=>app.glance(a,b,s)),far=run(-45,45),near=run(-8,8);
 assert.ok(mean(far,'took')>mean(near,'took')*1.3,`${mean(far,'took')} ${mean(near,'took')}`);
 for(const r of far){const at=JSON.stringify(r);assert.ok(r.took>.25&&r.took<.8&&r.peak>.15&&r.peak<.62&&r.wait>.08&&r.wait<.35&&r.late>.03&&r.late<.25&&r.over<4&&r.jerk<265,at)}
});
test('배를 보이고 쉬거나 손을 끌어안아도 앞발이 가슴과 배에 파묻히지 않는다',()=>{
 const glb=new Uint8Array(readFileSync(root+'studio/linden/cat.glb'));
 for(const seed of [1,2,3])for(const side of [-1,1]){const r=app.rub(glb,{seed,side,low:.65,lift:.1,deep:true});assert.ok(r.held>.8&&r.bury<.006&&r.turn<45,JSON.stringify(r))}
 for(const seed of [1,2]){const r=app.rub(glb,{seed,side:1-2*(seed%2),deep:true});assert.ok(r.kicks.every(k=>k>1)&&r.bury<.006,JSON.stringify(r))}
});
test('발이나 꼬리 끝을 누르면 그 뒤에 가려진 살갗을 만지지 않는다',()=>{
 const glb=readFileSync(root+'studio/linden/cat.glb');
 for(const pose of ['sit','loaf','belly'])for(const side of [-1,1])for(const seed of [1,2])for(const r of app.paws(glb,pose,seed,side))assert.ok(r.behind<.03,`${pose} ${side} ${seed} `+JSON.stringify(r))
});
test('붙잡혔던 손은 처음 누른 자리로 되돌아가지 않고 마지막에 있던 자리에서 거둔다',()=>{
 const glb=readFileSync(root+'studio/linden/cat.glb');
 for(const seed of [1,2])for(const side of [-1,1])for(const low of [.3,.65,.9])for(const how of [{lift:.6},{lift:1.5},{quit:1.2}]){
  const r=app.rub(glb,{seed,side,low,...how});assert.ok(r.held>0&&r.leap>0&&r.leap<.03,JSON.stringify([seed,side,low,how,r]))}
});
test('쓰다듬는 동안에는 방석을 쉬는 때처럼 드문드문 고치지 않는다',()=>{
 const code=readFileSync(root+'src/scene.ts','utf8');assert.match(code,/const calm=\(\)=>[^;]*&&!pet\.busy;/);
 const glb=readFileSync(root+'studio/linden/cat.glb'),r=app.lull(glb);assert.ok(r.before===false&&r.during===true&&r.just===true&&r.later===false,JSON.stringify(r))
});
