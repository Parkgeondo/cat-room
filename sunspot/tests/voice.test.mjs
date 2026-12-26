import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/motion.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {RATE}=app,dice=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296};
test('만든 소리는 튀거나 깨지지 않고 조용히 시작해 조용히 끝난다',()=>{
 const all={smack:app.smack,wipe:app.wipe,flop:d=>app.rustle(d,1),settle:d=>app.rustle(d,.25),grab:app.grab,kick:app.kick,wood:d=>app.pawStep(d,true),cloth:d=>app.pawStep(d,false)};
 for(const [name,make] of Object.entries(all))for(const seed of [1,2,3]){
  const x=make(dice(seed)),top=x.reduce((m,v)=>Math.max(m,Math.abs(v)),0);assert.ok(x.every(Number.isFinite)&&top>.05&&top<=.6,name+top);assert.ok(Math.abs(x[0])<.01&&Math.abs(x.at(-1))<.01,name)
 }
});
test('골골송은 되풀이해도 이은 자리가 튀거나 꺼지지 않는다',()=>{
 // 앞뒤에 빈 곳이 붙은 파일처럼 만든다
 const d=dice(3),rate=RATE,edge=.1*rate,x=new Float32Array(rate*8);let v=0;for(let i=edge;i<x.length-edge;i++){v+=(d()*2-1-v)*.1;x[i]=v}
 const y=app.loop(x,rate),level=(at,n=rate*.2)=>{let s=0;for(let i=0;i<n;i++)s+=y[(at+i+y.length)%y.length]**2;return Math.sqrt(s/n)},all=level(0,y.length);
 assert.ok(y.length>rate*6.5);let step=0;for(let i=1;i<y.length;i++)step=Math.max(step,Math.abs(y[i]-y[i-1]));assert.ok(Math.abs(y[0]-y.at(-1))<=step);
 for(let at=-rate;at<rate;at+=rate*.1)assert.ok(level(Math.round(at))>all*.7&&level(Math.round(at))<all*1.4,at+' '+level(Math.round(at))/all)
});
test('고양이 소리 파일이 이름마다 다 있고, 군더더기 없이 작다',()=>{
 const files=Object.entries(JSON.parse(readFileSync('studio/miniature/cat.json','utf8'))).flatMap(([n,l])=>l.map((t,i)=>[n,i,Buffer.from(t,'base64')])),count={};let size=0;
 for(const [n,i,b] of files){size+=b.length;assert.ok(b[0]===0xff&&(b[1]&0xe0)===0xe0,n+i+'에 소리 말고 다른 것이 붙어 있다');count[n]=(count[n]??0)+1}
 assert.deepEqual(count,{lick:4,meow:3,purr:1,trill:2,yawn:2});assert.ok(size<220*1024,size);
 for(const n of Object.keys(count))assert.ok(app.LOUD[n]>0,n)
});
const names=r=>r.out.map(o=>o.name);
test('하품, 핥기, 드러눕기, 발차기의 소리가 움직임과 같은 때에 한 번씩 난다',()=>{
 {const r=app.noises('yawn');assert.deepEqual(names(r).filter(n=>n==='yawn'),['yawn']);assert.ok(r.out[0].long>2&&r.out[0].long<2.8);assert.ok(!r.out[0].touched)}
 {const r=app.noises('cut');assert.deepEqual(names(r),['yawn',null])}
 for(const seed of [1,2,3]){
  const r=app.noises('lick',seed),laps=r.plan.filter(p=>p.kind==='lick').reduce((n,p)=>n+Math.round((p.to-p.from)/.47),0),wipes=r.plan.filter(p=>p.kind==='wipe').length;
  assert.equal(names(r).filter(n=>n==='lick').length,laps);assert.equal(names(r).filter(n=>n==='wipe').length,wipes);
  for(const o of r.out)if(o.name==='lick')assert.ok(r.plan.some(p=>p.kind==='lick'&&o.t>p.from&&o.t<p.to))
 }
 {const r=app.noises('belly'),k=r.out.filter(o=>o.name==='kick'),count=n=>names(r).filter(m=>m===n).length;assert.equal(count('flop'),1);assert.equal(count('grab'),1);assert.ok(k.length>=8&&k.length<=16,k.length);assert.ok(k.every(o=>o.touched&&o.t>3&&o.t<6.2));for(let i=1;i<k.length;i++)assert.ok(k[i].t-k[i-1].t>.12);assert.ok(count('settle')>=2)}
});
test('앉을 때와 걸을 때 소리가 나고, 가만히 앉아 있으면 조용하다',()=>{
 const r=app.noises('walk');assert.deepEqual(r.sat,['settle']);const steps=r.out.filter(o=>o.name==='wood'||o.name==='cloth');assert.ok(steps.length>=6&&steps.length<80,steps.length);assert.ok(steps.some(o=>o.name==='wood')&&steps.some(o=>o.name==='cloth'));assert.ok(steps.every(o=>!o.touched));assert.ok(r.hum.every(k=>k===0))
});
test('쓰다듬으면 골골거리기 시작해 차츰 커지고, 손을 떼면 몇 초 뒤에 잦아든다',()=>{
 const {hum,out}=app.noises('pet'),on=hum.slice(0,299),off=hum.slice(301);assert.ok(on[2]>=.25&&Math.max(...on)>=.75);for(let i=1;i<on.length;i++)assert.ok(on[i]>=on[i-1]);
 for(let i=1;i<off.length;i++)assert.ok(off[i]<=off[i-1]);assert.ok(off[60]>0&&off.at(-1)===0);assert.deepEqual(out.map(o=>o.name).filter(n=>n!=='meow'),['trill']);assert.ok(out.find(o=>o.name==='trill').touched)
});
const cries=r=>r.out.filter(o=>o.name==='meow').map(o=>o.t);
test('가만히 있을 때는 이따금, 쓰다듬는 동안에는 조금 더 자주 야옹한다',()=>{
 for(const seed of [1,2,3,4]){
  const still=cries(app.noises('still',seed));assert.ok(still.length>=3&&still.length<=7,still.length);for(let i=1;i<still.length;i++)assert.ok(still[i]-still[i-1]>=44);
  const pet=cries(app.noises('stroke',seed));assert.ok(pet.length>=2&&pet.length<=5,pet.length);assert.ok(pet[0]>=4&&pet[0]<13);for(let i=1;i<pet.length;i++)assert.ok(pet[i]-pet[i-1]>=11.9)
 }
});
test('야옹할 때만 입을 벌렸다 다물고, 소리를 껐거나 눈을 감고 쉬는 동안에는 울지 않는다',()=>{
 const r=app.noises('still',2),at=cries(r);
 r.mouth.forEach((m,i)=>{const t=(i+1)/60;if(m>.01)assert.ok(at.some(a=>t>=a-.05&&t<a+1),t)});
 for(const a of at){const m=r.mouth.slice(Math.round(a*60)-1,Math.round(a*60)+62);assert.ok(Math.max(...m)>.35&&m.at(-1)===0);for(let i=1;i<m.length;i++)assert.ok(Math.abs(m[i]-m[i-1])<.06)}
 for(const quiet of ['mute','nap']){const q=app.noises(quiet);assert.equal(cries(q).length,0,quiet);assert.ok(q.mouth.every(m=>m===0),quiet)}
});
