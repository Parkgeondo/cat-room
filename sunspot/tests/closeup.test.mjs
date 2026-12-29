import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

const root=fileURLToPath(new URL('..',import.meta.url));
let app;
before(async()=>{
 const build=await rolldown({input:root+'src/closeup.ts'});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
});
const body={x:-.2,z:-.05},head={x:-.16,y:.37,z:.02};
const run=(c,seconds,dt=1/60,r=body,h=head)=>{for(let t=0;t<seconds;t+=dt)c.update(dt,r,h)};

test('다가가지 않으면 방 전체 화면이 예전과 같다',()=>{
 const c=new app.Closeup();run(c,3);
 assert.equal(c.near,0);assert.equal(c.pull,0);assert.equal(c.turn,0);assert.equal(c.distance(1.54,1.6),1.54);
 c.move(.1,true);c.update(1/60,body,head);assert.ok(c.distance(1.54,1.6)<1.54*1.05,'배율이 한 번에 바뀜');run(c,3);assert.ok(Math.abs(c.distance(1.54,1.6)-1.54*1.1)<1e-9);
 for(let i=0;i<20;i++)c.move(.05,true);
 assert.equal(c.zoom,1.32);
});
test('곁으로 갔다가 돌아오며, 넘치거나 홱 움직이지 않는다',()=>{
 const c=new app.Closeup();run(c,.1);c.set(true);
 let last=0,fast=0;
 for(let i=0;i<240;i++){c.update(1/60,body,head);assert.ok(c.near>=last-1e-9&&c.near<=app.BESIDE+1e-6);fast=Math.max(fast,(c.near-last)*60);last=c.near}
 assert.ok(Math.abs(c.near-app.BESIDE)<.002);assert.ok(fast<.8,`너무 빠름 ${fast.toFixed(2)}`);
 assert.ok(c.distance(1.54,1.6)<1&&c.distance(1.54,1.6)>.7);
 c.set(false);run(c,4);assert.ok(c.near<.002);
});
test('휠은 방 배율을 다 쓴 뒤 다가가고, 거꾸로 멀어진다',()=>{
 const c=new app.Closeup();
 for(let i=0;i<30;i++)c.move(-.05,true);
 assert.equal(c.zoom,.92);run(c,4);assert.ok(c.near>.99);
 for(const [room,aspect] of [[1.54,1.6],[2.64,.46]])assert.ok(c.distance(room,aspect)>=.54,'몸을 뚫고 들어감');
 c.move(.05,true);assert.equal(c.zoom,.92);assert.ok(c.on);
 for(let i=0;i<30;i++)c.move(.05,true);
 assert.ok(!c.on);assert.equal(c.zoom,1.32);
});
test('호두가 없으면 휠을 굴려도 다가가지 않는다',()=>{
 const c=new app.Closeup();for(let i=0;i<30;i++)c.move(-.05,false);
 assert.ok(!c.on);assert.equal(c.zoom,.92);
});
test('걸어가는 호두를 놓치지 않고, 프레임이 느려도 같은 곳을 본다',()=>{
 const follow=dt=>{
  const c=new app.Closeup();c.set(true);run(c,2,dt);
  for(let t=0;t<3;t+=dt){const x=-.2+.12*t;c.update(dt,{x,z:0},{x:x+.12,y:.33,z:0});assert.ok(Math.abs(c.at.x-(x+.06))<.05,'호두를 놓침')}
  return c.at.x;
 };
 assert.ok(Math.abs(follow(1/120)-follow(1/20))<.01);
});
test('놀러 나갔다 돌아오는 호두를 따라 방 밖까지 가지 않는다',()=>{
 const c=new app.Closeup();c.set(true);run(c,4,1/60,{x:-1.35,z:0},{x:-1.2,y:.33,z:0});
 assert.ok(c.at.x>=-.5);
 run(c,4,1/60,{x:1.35,z:0},{x:1.3,y:.33,z:0});assert.ok(c.at.x<=.8);
});
test('털은 화면의 투명도를 건드리지 않는다 (웹페이지 바탕색이 비치지 않게)',()=>{
 const code=readFileSync(root+'src/cat/hodu.ts','utf8');
 assert.match(code,/blendSrcAlpha=T\.ZeroFactor;down\.blendDstAlpha=T\.OneFactor/);
});
test('보던 배율과 다가간 정도를 두었다가 그대로 돌아온다',()=>{
 for(const step of [.06,-.02,-.4]){
  const c=new app.Closeup();c.move(step,true);run(c,4);const spot=c.spot,far=c.distance(1.54,1.6),near=c.near;
  c.go({want:app.BESIDE,zoom:1});run(c,4);assert.ok(Math.abs(c.near-app.BESIDE)<.002);c.go(spot);run(c,4);assert.deepEqual(c.spot,spot);assert.ok(Math.abs(c.near-near)<.002&&Math.abs(c.distance(1.54,1.6)-far)<.002);
 }
});
