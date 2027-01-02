import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'virtual',plugins:[{name:'entry',resolveId:id=>id==='virtual'?id:null,load:id=>id==='virtual'?"export * from './src/move.ts';export * from './src/store.ts';export * from './src/timer.ts'":null}]});
const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const {receive,Store,Timer,BOOK}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const MIN=60000,OLD='https://parkgeondo.github.io/',T0=Date.now()-3*60*MIN;
const drawer=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>void m.set(k,String(v)),removeItem:k=>void m.delete(k)}};
const app=(box,now)=>{const t=new Timer(),s=new Store(()=>box,t,()=>now);s.open(now);return {s,t}};
const focus=(box,now,min)=>{const {s,t}=app(box,now);t.minutes=min;s.turn(n=>t.start('focus',n),undefined,now);s.tick(now+min*MIN);s.turn(()=>t.reset(),undefined,now+min*MIN)};
/** 예전 주소의 화면을 그대로 돌려, 떠나는 주소를 얻는다 */
const html=readFileSync('studio/moved/index.html','utf8'),script=html.match(/<script>([^]*)<\/script>/)[1];
const leave=(box,squeeze=true)=>new Promise(go=>new Function('localStorage','document','window','location','CompressionStream',script)(box,{querySelector:()=>({})},{CompressionStream:squeeze?CompressionStream:undefined},{replace:go},CompressionStream));
const mark=to=>{assert.ok(to.startsWith('https://nearthecat.com/'));return new URL(to).hash};

test('처음 온 새 주소에 코인과 모습, 설정이 그대로 옮겨진다',async()=>{
 for(const squeeze of [true,false]){
  const a=drawer(),b=drawer();focus(a,T0,50);a.setItem('sunspot:look:v1','siamese,plump');a.setItem('sunspot:guide:v1','1');a.setItem('sunspot:who:v1','비밀');a.setItem('sunspot:notify:v1','1');
  const {s}=app(b,T0+60*MIN);assert.equal(await receive(mark(await leave(a,squeeze)),()=>b,s,OLD),'again');
  const was=app(a,T0+61*MIN).s.book,is=app(b,T0+61*MIN).s.book;assert.ok(was.coins>=50);assert.equal(is.coins,was.coins);assert.equal(is.share(),was.share());
  assert.equal(b.getItem('sunspot:look:v1'),'siamese,plump');assert.equal(b.getItem('sunspot:guide:v1'),'1');
  assert.equal(b.getItem('sunspot:who:v1'),null,'로그인은 옮기지 않는다');assert.equal(b.getItem('sunspot:notify:v1'),null);
  assert.ok(a.getItem(BOOK),'예전 기록은 남는다')
 }
});
test('새 주소에서 모은 것과 합치고, 여러 번 와도 두 번 세지 않는다',async()=>{
 const a=drawer(),b=drawer();focus(a,T0,50);focus(b,T0+60*MIN,25);a.setItem('sunspot:look:v1','siamese,plump');b.setItem('sunspot:look:v1','cheese,plain');
 const one=app(a,T0+90*MIN).s.book.coins,two=app(b,T0+90*MIN).s.book.coins,to=mark(await leave(a));
 for(let i=0;i<3;i++){const {s}=app(b,T0+91*MIN);assert.equal(await receive(to,()=>b,s,OLD),'joined');const k=app(b,T0+92*MIN).s.book;assert.equal(k.log.length,2);assert.equal(k.coins,one+two)}
 assert.equal(b.getItem('sunspot:look:v1'),'cheese,plain','새 주소에서 고른 모습은 그대로 둔다')
});
test('하던 집중도 이어진다',async()=>{
 const now=Date.now(),a=drawer(),b=drawer(),{s,t}=app(a,now-5*MIN);t.minutes=25;s.turn(n=>t.start('focus',n),undefined,now-5*MIN);
 await receive(mark(await leave(a)),()=>b,app(b,now).s,OLD);const n=app(b,now);assert.equal(n.t.phase,'active');assert.equal(n.t.end,t.end)
});
test('쓰던 브라우저에서는 남이 꾸민 주소로 기록이 바뀌지 않고, 깨진 것은 받지 않는다',async()=>{
 const a=drawer(),b=drawer();focus(a,T0,50);focus(b,T0,25);const was=b.getItem(BOOK),to=mark(await leave(a));
 for(const from of ['','https://evil.example/','https://parkgeondo.github.io.evil.example/'])assert.equal(await receive(to,()=>b,app(b,T0+60*MIN).s,from),'lost',from);
 assert.equal(JSON.parse(b.getItem(BOOK)).log?.length??1,JSON.parse(was).log?.length??1);assert.equal(app(b,T0+61*MIN).s.book.log.length,1);
 for(const bad of ['#move=','#move=g!!','#move=gAAAA','#move=p'+btoa('null')]){const c=drawer();assert.equal(await receive(bad,()=>c,app(c,T0).s,OLD),'lost',bad);assert.equal(c.m.size,0)}
 const c=drawer();assert.equal(await receive('#login=x',()=>c,app(c,T0).s,OLD),'none')
});
test('기록이 없는 브라우저는 주소만 옮긴다',async()=>{assert.equal(await leave(drawer()),'https://nearthecat.com/')});
