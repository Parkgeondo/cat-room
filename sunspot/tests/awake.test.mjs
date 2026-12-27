import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
const root=fileURLToPath(new URL('..',import.meta.url)),build=await rolldown({input:root+'src/awake.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const {Awake}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const rest=()=>new Promise(r=>setImmediate(r));
/** 가짜 휴대폰. slow 면 부탁한 것을 answer() 로 답할 때까지 미룬다 */
function phone({slow=false}={}){
 const p={hidden:false,refuse:false,asked:0,locks:[],waiting:[],get on(){return p.locks.filter(l=>!l.released).length},answer(){p.waiting.splice(0).forEach(f=>f())},
  hide(){p.hidden=true;p.locks.forEach(l=>l.drop())},show(){p.hidden=false}};
 const api={request(type){
  assert.equal(type,'screen');p.asked++;
  return new Promise((yes,no)=>{const go=()=>{
   if(p.refuse||p.hidden)return no(new DOMException('','NotAllowedError'));
   const l=new EventTarget();l.released=false;l.drop=()=>{if(!l.released){l.released=true;l.dispatchEvent(new Event('release'))}};l.release=async()=>l.drop();p.locks.push(l);yes(l)
  };if(slow)p.waiting.push(go);else go()})
 }};
 p.awake=new Awake(()=>api,()=>p.hidden);return p
}
test('집중하는 동안에만 화면을 잡고, 거듭 불러도 한 번만 부탁한다',async()=>{
 const p=phone();p.awake.keep(false);await rest();assert.equal(p.asked,0);
 for(let i=0;i<20;i++){p.awake.keep(true);await rest()}
 assert.equal(p.asked,1);assert.equal(p.on,1);
 p.awake.keep(false);await rest();assert.equal(p.on,0);assert.equal(p.awake.held,false);
 p.awake.keep(true);await rest();assert.equal(p.on,1);assert.equal(p.asked,2)
});
test('창이 가려져 풀린 화면은 다시 보일 때 다시 잡는다',async()=>{
 const p=phone();p.awake.keep(true);await rest();p.hide();
 for(let i=0;i<5;i++){p.awake.keep(true);await rest()}
 assert.equal(p.on,0);assert.equal(p.asked,1);
 p.show();p.awake.keep(true);await rest();assert.equal(p.on,1)
});
test('답이 늦는 사이 멈추거나 창이 가려지면 늦게 온 잠금을 바로 놓는다',async()=>{
 for(const away of [p=>p.awake.keep(false),p=>{p.awake.keep(true);p.awake.keep(false);p.awake.keep(true);p.awake.keep(false)}]){
  const p=phone({slow:true});p.awake.keep(true);away(p);assert.equal(p.asked,1);p.answer();await rest();assert.equal(p.locks.length,1);assert.equal(p.on,0);assert.equal(p.awake.held,false)
 }
 // 멈췄다가 곧바로 이어 갔으면 처음 부탁한 것을 그대로 쓴다
 const p=phone({slow:true});p.awake.keep(true);p.awake.keep(false);p.awake.keep(true);p.answer();await rest();assert.equal(p.on,1);assert.equal(p.asked,1);
 // 부탁한 사이 창이 가려져 거절되었으면, 다시 보일 때 부탁한다
 const h=phone({slow:true});h.awake.keep(true);h.hide();h.answer();await rest();h.show();h.awake.keep(true);h.answer();await rest();assert.equal(h.on,1)
});
test('거절되면 조용히 넘어가고, 화면을 만졌을 때만 다시 부탁한다',async()=>{
 const p=phone();p.refuse=true;for(let i=0;i<20;i++){p.awake.keep(true);await rest()}
 assert.equal(p.asked,1);p.awake.retry();await rest();assert.equal(p.asked,2);
 p.refuse=false;p.awake.keep(true);await rest();assert.equal(p.on,0);p.awake.retry();await rest();assert.equal(p.on,1);
 // 잡고 있을 때 만지는 것은 아무 일도 아니다
 p.awake.retry();await rest();assert.equal(p.asked,3)
});
test('멈춘 뒤에 만져도 화면을 잡지 않고, 새로 시작하면 다시 부탁한다',async()=>{
 const p=phone();p.refuse=true;p.awake.keep(true);await rest();p.awake.keep(false);p.refuse=false;p.awake.retry();await rest();assert.equal(p.asked,1);
 p.awake.keep(true);await rest();assert.equal(p.on,1)
});
test('지원하지 않는 브라우저에서도 멈추지 않는다',async()=>{
 const a=new Awake(()=>undefined,()=>false);a.keep(true);a.retry();a.keep(false);a.keep(true);await rest();assert.equal(a.held,false)
});
test('앱은 집중이 도는 동안에만 부탁한다',()=>{
 const main=readFileSync(root+'src/main.ts','utf8');
 assert.ok(main.includes("awake.keep(t.kind==='focus'&&t.phase==='active')"))
});
