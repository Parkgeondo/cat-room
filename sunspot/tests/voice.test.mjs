import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/motion.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {RATE}=app,dice=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296};
/** main.ts 의 글. 내려받을 때 줄바꿈이 CRLF 로 바뀌었어도 똑같이 찾게 한다 */
const source=()=>readFileSync('src/main.ts','utf8').replaceAll('\r\n','\n');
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
 assert.deepEqual(count,{lick:4,meow:3,purr:1,trill:2,yawn:2,cloth:4,settle:2,flop:2,grab:2,kick:4,smack:2,wipe:2,slide:1,shut:1,박새:2,참새:2,오목눈이:2,wind:1,wood:4,focus:1,break:1});assert.ok(size<460*1024,size);
 for(const n of Object.keys(count))assert.ok(app.LOUD[n]>0||['박새','참새','오목눈이','wind','focus','break'].includes(n),n)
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
 for(const seed of [1,2,3]){const q=app.noises('doze',seed);assert.ok(q.on);assert.equal(cries(q).length,0,'눈을 감은 채 울음 '+seed)}
});
test('손을 잠깐씩 뗐다가 다시 만져도 야옹은 12초 안에 되풀이되지 않는다',()=>{
 let all=0;for(const seed of [1,2,3,4,5,6]){const at=cries(app.noises('dab',seed));all+=at.length;for(let i=1;i<at.length;i++)assert.ok(at[i]-at[i-1]>=11.9,seed+' '+at)}
 assert.ok(all>=12,all)
});
test('야옹한 뒤 잠깐 만지고 두면 평소처럼 45초 넘게 있다가 울고, 소리를 끄면 남은 골골송도 다시 나지 않는다',()=>{
 for(const seed of [1,2,3,4]){const {out,from}=app.noises('touch',seed);assert.ok(out.length&&out[0].t-from>=44.9,seed+' '+(out[0]?.t-from))}
 const {joy,hum}=app.noises('hush');assert.ok(joy>.3&&hum.length>200&&hum.every(k=>k===0),joy)
});
// 고양이 소리를 미리 풀어 둔다. 시험 하나만 골라 돌려도 있어야 한다
{
 const had=['document','OfflineAudioContext'].map(k=>[k,globalThis[k]]);
 globalThis.document={getElementById:()=>({textContent:JSON.stringify({purr:['AAAA'],meow:['AAAA','AAAA']}),remove(){}})};
 globalThis.OfflineAudioContext=class{async decodeAudioData(){return {duration:4,sampleRate:RATE,getChannelData:()=>new Float32Array(RATE*4)}}createBuffer(_,n,rate){return {duration:n/rate,copyToChannel(){}}}};
 try{await app.unpack()}finally{for(const [k,v] of had)if(v===undefined)delete globalThis[k];else globalThis[k]=v}
}
/** 소리 장치의 흉내. 무엇을 틀고 그쳤는지만 적는다 */
function deck(state='running'){
 const param=()=>({value:0,goal:0,at:0,slow:1,setTargetAtTime(v,t,slow){this.from=this.value;this.value=this.goal=v;this.at=t;this.slow=slow},setValueAtTime(v){this.value=v},cancelScheduledValues(){},now(t){return this.goal+(this.from-this.goal)*Math.exp((this.at-t)/this.slow)}}),node=o=>Object.assign(o,{to:null,connect(n){this.to=n;return n},disconnect(){this.to=null}}),played=[];
 const ctx={state,currentTime:0,destination:node({}),createGain:()=>node({gain:param()}),createStereoPanner:()=>node({pan:param()}),
  createBuffer:(_,n,rate)=>({duration:n/rate,copyToChannel(){}}),createBufferSource(){const s=node({playbackRate:param(),on:false,start(){this.on=true;played.push(this)},stop(){this.on=false}});return s}};
 return {ctx,played,going:()=>played.filter(s=>s.on&&s.to)};
}
test('소리를 낼 수 없을 때의 소리는 쌓이지 않고, 그치라고 하면 골골송까지 바로 그치며, 다시 켜면 새로 난다',async()=>{
 const {ctx,played,going}=deck('suspended'),v=new app.Voice(ctx,ctx.destination,dice(5));
 assert.ok(!v.ready&&v.has('meow')&&!v.has('trill'));
 for(let i=0;i<20;i++){v.play('meow');v.play('wood');v.purr(.5)}assert.equal(played.length,0);assert.ok(!v.busy);
 ctx.state='running';assert.ok(v.ready);assert.equal(played.length,0);
 v.purr(.5);v.play('meow');v.play('kick');assert.equal(going().length,3);assert.ok(v.busy&&played[0].loop);
 v.stop();assert.equal(going().length,0);assert.ok(!v.busy);assert.ok(played.every(s=>!s.on));
 v.purr(.5);v.purr(.75);assert.equal(going().length,1);
 v.play('meow');const s=played.at(-1);s.on=false;s.onended();v.stop();assert.equal(going().length,0)
});
test('쓰다듬는 도중에 소리를 끄거나 화면을 떠났으면 새로 만질 때까지 골골거리지 않고, 새소리의 울림도 남지 않는다',()=>{
 for(const seed of [1,2,3]){const r=app.noises('gone',seed);assert.ok(r.on&&r.quiet.length>400&&r.quiet.every(k=>k===0),String(seed));assert.ok(r.out.every(o=>!o.touched));assert.ok(r.later>=11.9,r.later);assert.ok(r.hum.some(k=>k>0))}
 const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}),node=o=>Object.assign(o,{to:new Set(),connect(n){this.to.add(n);return n},disconnect(){this.to.clear()}}),halls=[],tones=[];
 const ctx={sampleRate:8000,currentTime:0,destination:node({}),createBiquadFilter:()=>node({frequency:param(),Q:param()}),createGain:()=>node({gain:param()}),createStereoPanner:()=>node({pan:param()}),createBuffer:(_,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d}},
  createConvolver(){const e=node({buffer:null});halls.push(e);return e},createOscillator(){const o=node({frequency:param(),start(){},stop(){}});tones.push(o);return o}};
 const b=new app.Birds(ctx,ctx.destination,dice(3)),reach=(n,seen=new Set())=>{if(seen.has(n))return seen;seen.add(n);for(const m of n.to)reach(m,seen);return seen};
 b.sing('박새',0);assert.ok(reach(tones[0]).has(halls[0])&&reach(halls[0]).has(ctx.destination));b.stop();assert.ok(!reach(halls[0]).has(ctx.destination));assert.ok(tones.every(o=>!o.to.size));
 const n=tones.length;b.sing('박새',1);const now=halls.at(-1);assert.ok(now!==halls[0]&&now.buffer===halls[0].buffer&&now.buffer);assert.ok(reach(tones[n]).has(now)&&reach(now).has(ctx.destination)&&!reach(tones[n]).has(halls[0]))
});
test('붙잡힌 채 소리를 껐다 켜면 그 손길로는 다시 소리 나지 않고, 못 낸 야옹은 첫 쓰다듬기에 겹치지 않으며, 울던 입은 부드럽게 다문다',()=>{
 for(const seed of [1,2,3]){
  {const r=app.noises('held',seed);assert.ok(r.on);assert.deepEqual(r.still.filter(o=>o.name==='grab'||o.name==='kick'),[]);assert.ok(r.out.some(o=>o.name==='grab')&&r.out.some(o=>o.name==='kick'&&o.touched))}
  {const r=app.noises('idle',seed);assert.equal(r.out[0].name,'trill');assert.ok(r.out.every(o=>o.name!=='meow'||o.t>=3.9),JSON.stringify(r.out))}
  {const {mouth:m}=app.noises('shut',seed);assert.ok(m[0]>.05,m[0]);for(let i=1;i<m.length;i++)assert.ok(m[i]<=m[i-1]+.002&&m[i-1]-m[i]<.06,seed+' '+i);assert.ok(m.slice(30).every(v=>v===0))}
 }
});
test('창가 소리는 켠 동안에만 이어지고, 다른 소리로 장치가 깨어나도 새어 나오지 않는다',()=>{
 const param=()=>({value:0}),node=o=>Object.assign(o,{to:new Set(),connect(n){this.to.add(n);return n},disconnect(){this.to.clear()}}),made=[];
 const ctx={state:'suspended',sampleRate:800,currentTime:0,createBiquadFilter:()=>node({frequency:param(),Q:param()}),createGain:()=>node({gain:param()}),createConvolver:()=>node({}),createBuffer:(_,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d}},createBufferSource(){const s=node({start(){}});made.push(s);return s}};
 const to=node({}),heard=()=>{const seen=new Set(),go=n=>{if(!seen.has(n)){seen.add(n);n.to.forEach(go)}};go(made[0]);return seen.has(to)},o=new app.Outside(ctx,to);
 assert.ok(!heard());ctx.state='running';assert.ok(!heard());o.open();o.open();assert.ok(heard());o.shut();assert.ok(!heard());o.shut();o.open();assert.ok(heard());assert.equal(made.length,1)
});
test('소리를 좌우로 나누지 못하는 브라우저에서도 새소리와 호두의 소리가 난다',()=>{
 const {ctx,going}=deck();delete ctx.createStereoPanner;const v=new app.Voice(ctx,ctx.destination,dice(5));v.place(.5,1);v.play('kick');assert.equal(going().length,1);
 const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}),node=o=>Object.assign(o,{to:new Set(),connect(n){this.to.add(n);return n},disconnect(){this.to.clear()}}),tones=[];
 const old={sampleRate:8000,currentTime:0,destination:node({}),createBiquadFilter:()=>node({frequency:param(),Q:param()}),createGain:()=>node({gain:param()}),createBuffer:(_,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d}},createConvolver:()=>node({buffer:null}),createOscillator(){const o=node({frequency:param(),start(){},stop(){}});tones.push(o);return o}};
 const b=new app.Birds(old,old.destination,dice(3)),seen=new Set(),go=n=>{if(!seen.has(n)){seen.add(n);n.to.forEach(go)}};b.sing('참새',0);go(tones[0]);assert.ok(seen.has(old.destination))
});
test('소리를 거절당하면 다시 누를 때까지 거듭 부탁하지 않는다',()=>{
 const code=source();assert.match(code,/a\.state!=='running'&&!refused\)asking\?\?=a\.resume\(\)\.catch\(\(\)=>\{refused=true\}\)/);assert.match(code,/for\(const e of \['pointerdown','pointerup','keydown'\]\)document\.addEventListener\(e,\(\)=>\{refused=false\},true\)/)
});
test('재생이 막힌 동안 쓰다듬은 기분으로, 손을 뗀 뒤에 골골송을 새로 시작하지 않는다',()=>{
 for(const seed of [1,2]){
  const {joy,heard:[,late,pet,off]}=app.noises('refused',seed);assert.ok(joy>.2,String(joy));assert.ok(late.length>300&&late.every(k=>k===0));
  assert.ok(Math.max(...pet)>=.25);assert.ok(off[30]>0&&off.at(-1)===0);for(let i=1;i<off.length;i++)assert.ok(off[i]<=off[i-1])
 }
 // 소리 장치도 같은 규칙을 따른다: 나던 것은 이어 줄이고, 그친 것은 다시 시작하지 않는다
 const {ctx,going}=deck(),v=new app.Voice(ctx,ctx.destination,dice(5));v.purr(.75,false);assert.equal(going().length,0);assert.ok(!v.busy);
 v.purr(.5,true);assert.equal(going().length,1);v.purr(.25,false);assert.ok(v.busy);v.purr(0,false);v.stop();v.purr(.5,false);assert.equal(going().length,0);
 // 장치가 멈춘 사이 기분이 올랐어도, 손을 뗀 뒤에는 나던 것보다 커지지 않는다
 v.purr(.5,true);ctx.currentTime+=30;const loud=going()[0].to.gain.value;assert.ok(loud>0);ctx.state='suspended';v.purr(1,true);ctx.state='running';v.purr(.75,false);assert.ok(going()[0].to.gain.value<=loud&&going()[0].to.gain.value>loud*.99);v.purr(.25,false);assert.ok(going()[0].to.gain.value<loud);
 // 막 커지던 참에 장치가 멈췄다가 손을 뗀 뒤에 돌아와도, 그때 크기에서 줄어들기만 한다. 다시 만지면 다시 커진다
 {const {ctx,going}=deck(),v=new app.Voice(ctx,ctx.destination,dice(5)),gain=()=>going()[0].to.gain;v.purr(.5,true);ctx.currentTime=.05;const was=gain().now(.05);assert.ok(was>0&&was<gain().goal*.2);
  ctx.state='suspended';v.purr(.75,true);ctx.state='running';let last=was;for(let t=.05;t<4;t+=.1){ctx.currentTime=t;v.purr(t<2?.75:.25,false);const x=gain().now(t);assert.ok(x<=last+1e-9,t+' '+x);last=x}v.purr(.5,true);assert.ok(gain().now(9)>was*3)}
 // 장치가 멈춘 사이에 손을 떼도 커지던 예약을 바로 거두어, 돌아와서 시간이 흘러도 커지지 않는다
 {const {ctx,going}=deck(),v=new app.Voice(ctx,ctx.destination,dice(6)),gain=()=>going()[0].to.gain;v.purr(.5,true);ctx.currentTime=.05;const was=gain().now(.05);ctx.state='suspended';v.purr(.75,false);ctx.state='running';for(const t of [.067,.1,1])assert.ok(gain().now(t)<=was+1e-9)}
 // 쓰다듬은 직후 서랍을 열면 호두의 셈을 쉰다. 그 앞에 골골송을 거두지 않으면 서랍을 닫을 때까지 이어진다
 {const {joy,heard:[l]}=app.noises('rest');assert.ok(joy>.2);assert.deepEqual(l,[0,0]);assert.match(readFileSync('src/scene.ts','utf8'),/if\(alone&&!hushed\)own\.noises\?\.rest\(\);hushed=alone;/)}
 // 손을 떼면 다음 화면을 기다리지 않고 바로 그렇게 전한다. 그사이 소리가 돌아오면 커지기 때문이다
 {const {heard:[l],parted}=app.noises('lift');assert.deepEqual(l,[0,0]);assert.ok(parted)}
 // 배에서 손을 떼고 붙잡히기를 기다리는 동안은 손길이 아니다
 for(const seed of [1,2]){const {joy,heard:[l],parted}=app.noises('parted',seed);assert.ok(parted&&joy>.2);assert.equal(l.length,0)}
});
test('소리를 켜고 끄기를 빠르게 되풀이해도 마지막에 누른 대로 남는다',async()=>{
 const main=source(),from=main.indexOf('let calls=0;'),to=main.indexOf('\n}\n',from)+2;assert.ok(from>0&&to>from);
 const make=new Function('w',`let {on,muted,level,yard}=w;const {wake,view,audio,master,Outside,still,toast,q,icon,volume,quiet,peal,setInterval}=w;${stripTypeScriptTypes(main.slice(from,to))};return {listen,state:()=>({on,muted})}`);
 const world=()=>{
  const asks=[],said=[],open=[],b={setAttribute(){}},audio={state:'suspended',resume:()=>new Promise((yes,no)=>asks.push({yes,no})),suspend:async()=>{}};
  const w={on:false,muted:false,level:60,yard:undefined,wake:()=>audio,view:{hush(){}},audio,master:{},Outside:class{open(){open.push(1)}shut(){open.push(0)}tick(){}},still(){},toast:s=>said.push(s),q:()=>b,icon:()=>'',volume(){},quiet:{set(){}},peal:undefined,setInterval(){}};
  return {asks,said,open,...make(w)}};
 const rest=()=>new Promise(r=>setImmediate(r));
 // 첫 부탁의 답이 늦게 거절로 와도, 그 뒤에 켠 것은 그대로다
 {const w=world();w.listen(true);w.listen(false);w.listen(true);w.asks[1].yes();await rest();w.asks[0].no(Error());await rest();assert.deepEqual(w.state(),{on:true,muted:false});assert.deepEqual(w.said,[]);assert.equal(w.open.at(-1),1)}
 {const w=world();w.listen(true);w.listen(false);w.asks[0].yes();await rest();assert.deepEqual(w.state(),{on:false,muted:true});assert.ok(!w.open.includes(1))}
 // 마지막 부탁이 거절되면 누르기 전으로 되돌리고 알린다
 {const w=world();w.listen(true);w.asks[0].no(Error());await rest();assert.deepEqual(w.state(),{on:false,muted:false});assert.equal(w.said.length,1)}
});
test('일레븐랩스 파일을 담으면 발, 종, 새, 바람이 셈한 소리 대신 그 파일로 난다',async()=>{
 const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}}),node=o=>Object.assign(o,{to:new Set(),connect(n){this.to.add(n);return n},disconnect(){this.to.clear()}}),played=[],tones=[];
 const ctx={state:'running',sampleRate:800,currentTime:0,destination:node({}),createBiquadFilter:()=>node({frequency:param(),Q:param()}),createGain:()=>node({gain:param()}),createStereoPanner:()=>node({pan:param()}),createConvolver:()=>node({buffer:null}),
  createBuffer:(_,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d,copyToChannel(){}}},createOscillator(){const o=node({frequency:param(),start(){},stop(){}});tones.push(o);return o},createBufferSource(){const s=node({playbackRate:param(),start(){played.push(this)},stop(){}});return s}};
 const heard=s=>{const seen=new Set(),go=n=>{if(!seen.has(n)){seen.add(n);n.to.forEach(go)}};go(s);return seen.has(ctx.destination)},file=s=>s.buffer.file===true;
 // 파일이 풀리기 전에 창가 소리를 켰다
 const early=new app.Outside(ctx,ctx.destination);early.open();const [old]=played;assert.ok(heard(old)&&!file(old));
 const had=['document','OfflineAudioContext'].map(k=>[k,globalThis[k]]),names=['wood','focus','break','박새','wind'];
 globalThis.document={getElementById:()=>({textContent:JSON.stringify(Object.fromEntries(names.map(n=>[n,['AAAA']]))),remove(){}})};
 globalThis.OfflineAudioContext=class{async decodeAudioData(){return {file:true,duration:2,sampleRate:RATE,getChannelData:()=>new Float32Array(RATE*2)}}createBuffer(_,n,rate){return {file:true,duration:n/rate,copyToChannel(){}}}};
 try{await app.unpack()}finally{for(const [k,v] of had)if(v===undefined)delete globalThis[k];else globalThis[k]=v}
 early.tick();early.tick();const winds=played.filter(s=>s.loop);assert.equal(winds.length,2);assert.ok(file(winds[1])&&heard(winds[1])&&!heard(old));early.shut();assert.ok(!heard(winds[1]));
 played.length=tones.length=0;new app.Outside(ctx,ctx.destination);assert.ok(played.length===1&&file(played[0]));
 const v=new app.Voice(ctx,ctx.destination,dice(5));v.play('wood');assert.ok(file(played.at(-1)));v.play('cloth');assert.ok(!file(played.at(-1)));
 for(const kind of ['focus','break']){const {long,stop}=app.chime(ctx,ctx.destination,kind),s=played.at(-1);assert.ok(long===2&&file(s)&&heard(s));stop();assert.ok(!heard(s))}
 const b=new app.Birds(ctx,ctx.destination,dice(3));assert.ok(b.sing('박새',0)>1.8&&file(played.at(-1))&&heard(played.at(-1))&&!tones.length);b.stop();assert.ok(!heard(played.at(-1)));b.sing('참새',0);assert.ok(tones.length>0);
});
