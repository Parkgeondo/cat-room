import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/sim.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
const {Timer,Book,visit,away,seeded}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=desk-simulation.js').toString('base64'));
/** 장부를 이어 둔 시계 */
const desk=()=>{const t=new Timer(),b=new Book();t.onFocus=(...f)=>b.add(...f);return [t,b]};
const now=new Date(2026,11,15,12,0).getTime();
test('일시정지, 재시작과 중복 집계 방지',()=>{
 const [t,b]=desk();t.start('focus',now);t.toggle(now+5000);t.update(now+40000);assert.equal(t.left,1495000);
 t.toggle(now+40000);t.update(now+1535000);t.update(now+1540000);assert.equal(b.today(now),25);assert.equal(b.coins,30);
 t.start('break',now+1540000);t.update(now+1840000);assert.equal(b.today(now),25);assert.equal(b.coins,30)
});
test('방문 체험 모드 및 부르기',()=>{
 for(const mode of [0,1,2]){
  const [t,b]=desk();t.mode=mode;t.start('demo',now);t.update(now+5000);
  assert.equal(t.visit,mode||1);t.returned=true;assert.equal(t.visit,0);
  t.update(now+20000);assert.equal(b.log.length,0);t.reset();assert.equal(t.mode,mode)
 }
});
test('브라우저 재시작, 취소, 자정 처리',()=>{
 const [t,b]=desk();t.mode=2;t.start('focus',now);t.update(now+400000);
 const restored=Object.assign(new Timer(),JSON.parse(JSON.stringify(t)));
 restored.onFocus=(...f)=>b.add(...f);restored.update(now+500000);assert.equal(restored.visit,2);
 restored.quit(now+500000);assert.equal(b.today(now),8);assert.equal(b.coins,8);assert.equal(restored.visit,0);
 restored.start('focus',now+600000);restored.update(now+2100000);assert.equal(b.today(now),33);
 restored.update(now+86400000);assert.equal(b.today(now+86400000),0);assert.equal(b.coins,38);
});
test('옆 방석 방문 및 퇴장, 앉기와 좌우 귀가를 8가지 걸음으로 검증',()=>{
 const old=Math.random;
 try{
  for(let seed=0;seed<8;seed++){
   Math.random=seeded(seed);
   visit();away()
  }
 }finally{Math.random=old}
});

