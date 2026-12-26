import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/sim.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
const {Timer,Book,Store,TIMER,BOOK,visit,away,seeded}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=desk-simulation.js').toString('base64'));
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
/** 여러 창이 함께 쓰는 저장소. full 이면 적지 못하고, off 면 읽지도 못하고, deaf 면 읽기만 못한다 */
const drawer=()=>{const all={},d={all,full:false,off:false,deaf:false,puts:0,getItem(k){if(d.off||d.deaf)throw Error('막힘');return all[k]??null},setItem(k,v){if(d.off||d.full)throw Error('가득 참');d.puts++;all[k]=String(v)}};return d};
/** 저장소를 이어 연 창 하나 */
const opened=(d,at=now)=>{const t=new Timer(),s=new Store(()=>d,t);s.open(at);return {t,s,tick(at){s.tick(at)},do(fn,at=now,was){return s.turn(()=>fn(t),was,at)},hear(text=d.all[BOOK],at=now){s.heard(BOOK,text,at)}}};
const M=60000,clockIn=d=>JSON.parse(d.all[BOOK]).clock;
test('저장하지 못한 집중은 이 창에 남아 있다가, 저장할 수 있게 되면 한 번만 적힌다',()=>{
 for(const how of ['full','off']){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));d[how]=true;a.tick(now+25*M);
  assert.equal(a.s.book.coins,30);assert.ok(a.s.owing);assert.equal(clockIn(d).phase,'active');
  assert.ok(a.s.note(b=>b.buy('walnut',now+26*M)));assert.equal(a.s.book.coins,5);a.s.note(b=>b.put('walnut','right'));assert.equal(a.s.book.at('right').id,'walnut');
  // 그사이 다른 창이 열려 같은 집중을 마저 세어도 두 번 적히지 않는다
  d[how]=false;const b=opened(d,now+30*M);b.tick(now+30*M);assert.equal(b.s.book.coins,30);assert.equal(b.s.book.log.length,1);
  a.tick(now+31*M);assert.ok(!a.s.owing);const c=opened(d,now+31*M);assert.equal(c.s.book.coins,5);assert.equal(c.s.book.log.length,1);assert.equal(c.t.phase,'done')
 }
});
test('저장이 막힌 동안 그만둔 집중은 화면에 남고, 다른 창이 먼저 끝까지 세어도 그만둔 만큼만 남는다',()=>{
 for(const [min,coins] of [[3,0],[7,7]]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d);d.full=true;assert.ok(a.do(t=>t.quit(now+min*M),now+min*M));
  assert.ok(a.s.owing);assert.equal(a.s.book.coins,coins);assert.equal(a.t.phase,'ready');
  // 다시 읽어도 예전 시계로 돌아가지 않는다
  a.hear();a.s.note(()=>{});assert.equal(a.t.phase,'ready');
  d.full=false;const late=Object.assign({},d.all);b.tick(now+25*M);assert.equal(b.s.book.coins,30);a.tick(now+25*M+500);b.hear();a.hear();
  for(const w of [a,b,opened(d,now+40*M)]){assert.equal(w.s.book.coins,coins);assert.equal(w.s.book.log.length,1);assert.equal(w.s.book.today(now),coins)}
  // 다른 창이 없으면 그대로 그만둔 채로 이어진다
  const e=drawer();Object.assign(e.all,late);const f=opened(e);e.full=true;f.do(t=>t.quit(now+min*M),now+min*M);e.full=false;f.tick(now+min*M+9);const g=opened(e,now+40*M);g.tick(now+40*M);assert.equal(g.s.book.coins,coins);assert.equal(g.t.phase,'ready')
 }
});
test('그만두거나 끝난 집중은 시계와 함께 한 번에 적힌다',()=>{
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));let n=d.puts;const set=d.setItem;
 // 적힌 것마다 시계와 기록이 서로 맞는다
 d.setItem=(k,v)=>{set(k,v);const {clock,log}=JSON.parse(v);assert.equal(clock.phase==='active',!log.length)};
 a.do(t=>t.quit(now+7*M),now+7*M);assert.equal(d.puts,n+1);
 d.setItem=set;a.do(t=>t.start('focus',now+8*M),now+8*M);n=d.puts;a.tick(now+40*M);assert.equal(d.puts,n+1);assert.equal(a.s.book.log.length,2);
 for(let k=0;k<20;k++)a.tick(now+41*M+k*250);assert.equal(d.puts,n+1)
});
test('읽지 못하는 동안에는 적지 않고, 읽을 수 있게 되면 있던 기록과 합친다',()=>{
 const d=drawer(),a=opened(d);a.s.note(b=>{b.add(1,50*M,50,now);b.buy('walnut',now)});const kept=d.all[BOOK];
 d.deaf=true;const b=opened(d);assert.ok(b.s.owing);b.s.note(x=>x.put('cup',null));b.do(t=>t.start('focus',now));b.tick(now+3*M);assert.equal(d.all[BOOK],kept);
 d.deaf=false;b.tick(now+6*M);assert.ok(!b.s.owing);const c=opened(d);assert.equal(c.s.book.coins,30);assert.ok(c.s.book.has('walnut'));assert.equal(c.s.book.has('cup').slot,null);assert.equal(c.t.phase,'active')
});
test('예전 판의 시계와 하루 합계를 한 번만 이어받는다',()=>{
 const day=new Date(now).toDateString(),old={phase:'active',kind:'focus',mode:2,returned:false,minutes:50,end:now+40*M,left:41*M,total:40,day};
 const d=drawer();d.all[TIMER]=JSON.stringify(old);d.full=true;
 assert.equal(opened(d).s.book.coins,40);assert.equal(d.all[BOOK],undefined);d.full=false;
 for(let k=0;k<3;k++){const w=opened(d);assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active');assert.equal(w.t.id,now-10*M);assert.equal(w.t.mode,2)}
 // 막힌 채로 열어 집중을 시작했어도, 풀리면 예전 합계가 남는다
 const f=drawer();f.all[TIMER]=JSON.stringify({...old,phase:'ready'});f.off=true;const w=opened(f);w.do(t=>t.start('focus',now));f.off=false;w.tick(now+M);assert.equal(w.t.phase,'active');for(const x of [w,opened(f)])assert.equal(x.s.book.coins,40);
 // 처음 고른 시간만 적혀 있던 시계는 번호가 음수였다
 const e=drawer();e.all[TIMER]=JSON.stringify({phase:'ready',kind:'focus',mode:1,returned:false,minutes:15,id:-900000,end:0,left:900000});const v=opened(e);assert.equal(v.t.minutes,15);assert.equal(v.t.id,0);
 for(const total of [{toString:null},'40',-3,2.5,1e9,null]){const g=drawer();g.all[TIMER]=JSON.stringify({...old,total});assert.equal(opened(g).s.book.coins,0)}
});
test('처음 연 창에서 시간과 옆자리를 잇달아 고를 수 있다',()=>{
 const d=drawer(),a=opened(d);assert.equal(d.puts,0);assert.ok(a.do(t=>{t.minutes=15;t.reset()}));const seen=a.s.stamp;a.tick(now);a.s.note(()=>{});assert.deepEqual(a.s.stamp,seen);
 assert.ok(a.do(t=>{t.mode=1}));const b=opened(d);assert.equal(b.t.minutes,15);assert.equal(b.t.mode,1);assert.equal(b.t.id,0)
});
test('두 창이 어떤 차례로 적고 들어도 집중 기록과 산 물건, 옮긴 자리를 잃지 않는다',()=>{
 for(const closed of [false,true]){
  const d=drawer(),a=opened(d);a.s.note(b=>b.add(1,50*M,50,now));const b=opened(d);
  // 두 창이 같은 장부를 읽은 뒤 나란히 적는다. 늦게 적은 쪽이 앞의 것을 덮는다
  const old=d.all[BOOK];a.s.note(b=>{b.add(2,7*M,25,now+M);b.put('glasses',null)});const first=d.all[BOOK];d.all[BOOK]=old;b.s.note(b=>b.put('cup',null));const second=d.all[BOOK];
  b.hear(first);if(!closed){a.hear(second);for(let k=0;k<3;k++)for(const w of [a,b])w.hear()}
  for(const w of closed?[b,opened(d)]:[a,b,opened(d)]){assert.equal(w.s.book.coins,62);assert.equal(w.s.book.log.length,2);assert.equal(w.s.book.has('cup').slot,null);assert.equal(w.s.book.has('glasses').slot,null)}
  // 다 합쳐진 뒤에는 서로 되풀이해 적지 않는다
  b.do(t=>t.start('focus',now));a.hear();const n=d.puts;for(let k=0;k<3;k++){b.hear();a.hear()}assert.equal(d.puts,n)
 }
 // 같은 번호의 줄이 코인만 다르거나 못 읽는 줄이 섞여 있어도 끝없이 적지 않는다
 const line=coins=>JSON.stringify({log:[{id:1,end:now,min:25,goal:25,coins},{id:2,min:.5}],owned:[]}),d=drawer();d.all[BOOK]=line(30);const a=opened(d);d.all[BOOK]=line(25);const b=opened(d);d.all[BOOK]=line(30);const n=d.puts;
 for(let k=0;k<9;k++){a.hear();b.hear()}assert.ok(d.puts-n<=2);assert.equal(a.s.book.coins,b.s.book.coins)
});
test('저장이 밀린 창이 뒤늦게 적어도 그사이 다른 창에서 산 물건을 지우지 않는다',()=>{
 const d=drawer(),a=opened(d);a.s.note(b=>b.add(1,50*M,50,now));d.full=true;a.s.note(b=>b.put('cup',null));d.full=false;
 const b=opened(d);assert.ok(b.s.note(x=>x.buy('walnut',now+M)));
 a.tick(now+2*M);const c=opened(d);assert.ok(c.s.book.has('walnut'));assert.equal(c.s.book.has('cup').slot,null);assert.equal(c.s.book.coins,30)
});
test('두 창에서 같은 코인으로 한꺼번에 사면 둘 다 남고, 모자란 코인은 다음 집중으로 채운다',()=>{
 const d=drawer(),a=opened(d);a.s.note(b=>b.add(1,55*M,55,now));const b=opened(d),old=d.all[BOOK];
 assert.ok(a.s.note(x=>x.buy('walnut',now+1)));const first=d.all[BOOK];d.all[BOOK]=old;assert.ok(b.s.note(x=>x.buy('yarn',now+2)));
 b.hear(first);a.hear();
 for(const w of [a,b,opened(d)]){assert.equal(w.s.book.coins,0);assert.equal(w.s.book.debt,25);assert.ok(w.s.book.has('walnut')&&w.s.book.has('yarn'))}
});
test('다른 창에서 멈추거나 그만둔 집중을 알림이 늦게 와도 끝까지 세지 않는다',()=>{
 for(const what of ['toggle','quit']){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d);assert.equal(b.t.id,now);
  a.do(t=>t[what](now+6*M),now+6*M);b.tick(now+26*M);
  assert.equal(b.s.book.coins,what==='quit'?6:0);assert.equal(b.t.phase,what==='quit'?'ready':'paused')
 }
});
test('시계를 본 뒤에 다른 창에서 시계를 고쳤으면 고른 것을 따르지 않고, 같은 순간에 고쳤어도 한쪽으로 모인다',()=>{
 const d=drawer(),a=opened(d),b=opened(d),was=a.s.stamp;b.do(t=>t.start('focus',now));const clock=JSON.stringify(clockIn(d));
 // 가게 일로는 시계를 건드리지 않는다
 a.s.note(x=>x.put('cup',null));assert.equal(JSON.stringify(clockIn(d)),clock);assert.equal(a.t.phase,'active');
 assert.equal(a.do(t=>{t.minutes=15;t.reset()},now+7*M,was),false);assert.equal(a.t.phase,'active');assert.equal(clockIn(d).id,now);
 // 알림을 아직 듣지 못했어도 저장된 것을 보고 알아챈다
 const c=opened(d);b.do(t=>t.toggle(now+8*M),now+8*M);assert.equal(c.do(t=>t.quit(now+9*M),now+9*M),false);assert.equal(c.t.phase,'paused');assert.equal(c.s.book.log.length,0);
 // 막 끝난 집중을 멈추려 했다
 const e=drawer(),f=opened(e);f.do(t=>t.start('focus',now));assert.equal(f.do(t=>t.toggle(now+26*M),now+26*M),false);assert.equal(f.t.phase,'done');assert.equal(f.s.book.coins,30);
 for(let k=0;k<8;k++){
  const g=drawer(),x=opened(g),y=opened(g);x.do(t=>t.start('focus',now));const one=g.all[BOOK];delete g.all[BOOK];y.do(t=>t.start('demo',now));const two=g.all[BOOK];
  x.hear(two);y.hear(one);x.hear();y.hear();assert.equal(x.t.kind,y.t.kind);assert.equal(clockIn(g).kind,x.t.kind);assert.deepEqual(x.s.stamp,y.s.stamp)
 }
});
test('읽지 못하는 동안 끝난 집중은 다시 읽을 때 확인하고, 밀려난 집중은 한 만큼 남는다',()=>{
 // 앱을 닫은 사이 끝난 집중이 있는데 읽지 못한 채 새 집중을 시작했다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));d.deaf=true;const b=opened(d,now+30*M);b.do(t=>t.start('focus',now+30*M),now+30*M);d.deaf=false;b.tick(now+31*M);
  for(const w of [b,opened(d,now+31*M)]){assert.equal(w.t.id,now+30*M);assert.equal(w.t.phase,'active');assert.equal(w.s.book.coins,30);assert.equal(w.s.book.log.length,1);assert.equal(w.s.book.log[0].end,now+25*M)}
  // 먼저 있던 창도 같은 결과로 모인다
  a.hear();b.hear();assert.equal(a.t.id,now+30*M);assert.equal(a.s.book.coins,30)}
 // 아직 끝나지 않은 집중이 밀려나면 그때까지 한 만큼 남는다
 for(const stop of [0,9]){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));if(stop)a.do(t=>t.toggle(now+stop*M),now+stop*M);d.deaf=true;const b=opened(d,now+12*M);b.do(t=>t.start('focus',now+12*M),now+12*M);d.deaf=false;b.tick(now+13*M);a.hear();
  for(const w of [a,b,opened(d,now+13*M)]){assert.equal(w.s.book.coins,stop||13);assert.equal(w.t.id,now+12*M)}}
 // 다른 창에서 멈췄거나 그만둔 것을 모른 채 끝까지 셌다
 for(const what of ['toggle','quit'])for(const next of [false,true]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d);a.do(t=>t[what](now+6*M),now+6*M);
  d.deaf=true;b.tick(now+25*M);assert.equal(b.t.phase,'done');assert.equal(b.s.book.coins,30);assert.ok(b.s.owing);
  if(next)b.do(t=>t.start('break',now+26*M),now+26*M);
  d.deaf=false;b.tick(now+28*M);a.hear();
  for(const w of [a,b,opened(d,now+28*M)]){assert.equal(w.t.phase,next?'active':what==='quit'?'ready':'paused');assert.equal(w.s.book.coins,what==='quit'||next?6:0,what+next);assert.ok(!w.s.owing)}
  if(what==='toggle'&&!next){b.do(t=>t.toggle(now+30*M),now+30*M);b.do(t=>t.quit(now+31*M),now+31*M);assert.equal(b.s.book.coins,7)}
 }
 // 아무도 건드리지 않았으면 그대로 끝난 것이고, 다른 창이 이미 새로 시작했으면 그 시계를 따른다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d);d.deaf=true;b.tick(now+25*M);d.deaf=false;b.tick(now+26*M);const c=opened(d,now+26*M);assert.equal(c.t.phase,'done');assert.equal(c.s.book.coins,30)}
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d);d.deaf=true;b.tick(now+25*M);d.deaf=false;a.tick(now+25*M);a.do(t=>t.start('break',now+26*M),now+26*M);b.tick(now+27*M);assert.equal(b.t.kind,'break');assert.equal(b.t.phase,'active');assert.equal(b.s.book.coins,30)}
});
test('일부만 읽지 못해도 예전 합계와 다른 창의 기록을 잃지 않는다',()=>{
 // 다른 창의 알림을 들었지만 저장된 것을 읽지 못했으면 나중에 다시 적는다
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));const b=opened(d),old=d.all[BOOK];a.do(t=>t.quit(now+7*M),now+7*M);const text=d.all[BOOK];d.all[BOOK]=old;b.s.note(x=>x.put('cup',null));d.deaf=true;b.hear(text);assert.ok(b.s.owing);d.deaf=false;b.tick(now+8*M);
 const c=opened(d,now+9*M);assert.equal(c.s.book.coins,7);assert.equal(c.t.phase,'ready');assert.equal(c.s.book.has('cup').slot,null);
 // 예전 시계 자리만 읽지 못한다
 const e=drawer(),get=e.getItem;e.all[TIMER]=JSON.stringify({phase:'ready',kind:'focus',mode:0,returned:false,minutes:25,id:0,end:0,left:25*M,total:40,day:new Date(now).toDateString()});
 e.getItem=k=>{if(k===TIMER)throw Error('막힘');return get(k)};const f=opened(e);f.do(t=>t.start('focus',now));assert.ok(f.s.owing);assert.equal(e.puts,0);e.getItem=get;f.tick(now+M);
 for(const w of [f,opened(e)]){assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active')}
});
test('저장된 시계가 깨져 있어도 처음 상태로 열린다',()=>{
 const good={rev:5,by:3,phase:'active',kind:'focus',mode:0,returned:false,minutes:25,id:now,end:now+25*M,left:25*M};
 const bad=[{minutes:0},{minutes:'25'},{minutes:{toString:null}},{minutes:2.5},{minutes:null},{left:'1200000'},{left:-1},{left:1e9},{left:null},{end:'9'},{end:null},{end:1e300},{end:0},{id:'x'},{id:{}},{phase:'x'},{phase:['active']},{kind:{}}];
 const texts=['','{','null','{}','[1]','{"clock":3}',...bad.map(b=>JSON.stringify({clock:{...good,...b}}))];
 for(const text of texts){
  const d=drawer();d.all[BOOK]=text;const w=opened(d),{t,s}=w;assert.equal(t.phase,'ready',text);assert.equal(t.minutes,25);assert.equal(t.left,1500000);assert.ok(!s.owing);
  w.do(t=>t.start('focus',now));assert.equal(opened(d).t.phase,'active',text)
 }
 for(const b of bad){const d=drawer();d.all[TIMER]=JSON.stringify({...good,...b});assert.equal(opened(d).t.phase,'ready')}
 const e=drawer();e.all[BOOK]=JSON.stringify({clock:{...good,rev:'x',end:now+90*M,left:20*M}});const f=opened(e);assert.equal(f.t.phase,'active');f.tick(now+20*M);assert.equal(f.t.phase,'done');
 const d=drawer();d.off=true;const w=opened(d);w.do(t=>t.start('focus',now));w.tick(now+25*M);assert.equal(w.s.book.coins,30);assert.ok(w.s.owing)
});
/** 두 창이 같은 순간의 저장된 글을 읽고 나란히 적은 것처럼, 읽기만 또는 쓰기만 창마다 막을 수 있는 저장소 */
const doors=()=>{const d=drawer();return {all:d.all,to(){const w={deaf:false,full:false,old:false,getItem(k){if(w.deaf||w.old&&k===TIMER)throw Error('막힘');return d.getItem(k)},setItem(k,v){if(w.full)throw Error('가득 참');d.setItem(k,v)}};return w}}};
test('막힌 창에서 끝까지 센 집중은 다른 창에서 멈추거나 새로 시작한 것과 맞춰진다',()=>{
 const pair=()=>{const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now));return {d,x,y,a,b:opened(y)}};
 const all=(o,coins,phase,at=now+60*M)=>{for(const w of [o.a,o.b]){w.hear(o.d.all[BOOK],at);w.tick(at)}for(const w of [o.a,o.b,opened(o.d.to(),at)]){assert.equal(w.s.book.coins,coins);assert.equal(w.t.phase,phase);assert.ok(!w.s.owing)}};
 // 한 창에서 멈춘 것을 모른 채 다른 창이 끝까지 세고 처음으로 돌아갔다
 {const o=pair();o.a.do(t=>t.toggle(now+6*M),now+6*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.do(t=>t.reset(),now+26*M);o.y.deaf=false;o.b.tick(now+30*M);all(o,6,'ready')}
 // 읽지 못한 채 다시 연 창에서 새로 시작해 끝까지 했다. 두 창에서 정말 나란히 한 것이므로 둘 다 센다
 {const d=doors(),x=d.to(),a=opened(x);a.do(t=>t.start('focus',now));const y=d.to();y.deaf=true;const b=opened(y,now+6*M);b.do(t=>t.start('focus',now+6*M),now+6*M);b.tick(now+31*M);assert.equal(b.s.book.coins,30);y.deaf=false;b.tick(now+32*M);all({d,a,b},60,'done')}
 // 두 창 모두 쓰기만 막혔다. 어느 쪽이 먼저 풀려도 같다
 for(const first of ['a','b']){const o=pair();o.x.full=o.y.full=true;o.a.do(t=>t.toggle(now+6*M),now+6*M);o.b.tick(now+25*M);assert.equal(o.b.s.book.coins,30);o.x.full=o.y.full=false;for(const k of first==='a'?['a','b','a']:['b','a','b'])o[k].tick(now+30*M);all(o,0,'paused')}
 // 끝까지 센 뒤에 예전 알림이 늦게 왔다
 {const o=pair(),old=o.d.all[BOOK];o.a.do(t=>t.toggle(now+6*M),now+6*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.hear(old);o.y.deaf=false;o.b.tick(now+27*M);all(o,0,'paused')}
 // 막힌 동안 두 번을 끝까지 셌는데, 첫 번째는 다른 창에서 그만둔 것이었다
 {const o=pair();o.a.do(t=>t.quit(now+7*M),now+7*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.do(t=>t.start('focus',now+26*M),now+26*M);o.b.tick(now+51*M);assert.equal(o.b.s.book.coins,60);o.y.deaf=false;o.b.tick(now+52*M);all(o,37,'done')}
 // 창을 고르는 사이 집중이 끝났으면, 저장이 막혀 있어도 고른 것을 따르지 않는다
 {const o=pair(),was=o.b.s.look;o.y.deaf=true;o.b.tick(now+25*M);assert.equal(o.b.do(t=>t.quit(now+26*M),now+26*M,was),false);assert.equal(o.b.t.phase,'done')}
});
test('예전 판의 시계는 한 번만 읽어, 중간에 막혀도 하루 합계를 잃지 않는다',()=>{
 const d=drawer(),get=d.getItem;d.all[TIMER]=JSON.stringify({phase:'ready',kind:'focus',mode:0,returned:false,minutes:25,id:0,end:0,left:25*M,total:40,day:new Date(now).toDateString()});
 let n=0;d.getItem=k=>{if(k===TIMER&&++n===2)throw Error('막힘');return get(k)};const a=opened(d);a.do(t=>t.start('focus',now));a.tick(now+M);for(const w of [a,opened(d)]){assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active')}
});
test('세 창에서 읽기와 쓰기가 아무렇게나 막히고 알림이 뒤섞여도 마지막에는 모두 같아진다',()=>{
 for(let seed=0;seed<400;seed++){
  const dice=seeded(seed),pick=n=>Math.floor(dice()*n),safe=seed%4===0,d=doors(),boxes=[d.to(),d.to(),d.to()],w=boxes.map(b=>opened(b)),heard=[],closed=new Map();let at=now;
  for(let k=0;k<60;k++){
   at+=pick(9)*M+pick(1000)+1;const i=pick(3),o=w[i];
   if(!safe&&pick(4)===0)boxes[i][['deaf','full'][pick(2)]]=pick(2)===0;
   const before=d.all[BOOK],id=o.t.id;
   switch(pick(6)){
    case 0:case 1:o.do(t=>{if(t.working)t.toggle(at);else t.start(pick(5)?'focus':'break',at)},at);break;
    case 2:if(o.do(t=>{if(t.working)t.quit(at);else t.reset()},at)){const f=o.s.book.log.find(f=>f.id===id);if(f)closed.set(id,f.min)}break;
    case 3:o.s.note(b=>b.put('cup',pick(2)?null:'left',at),at);break;
    case 4:if(heard.length)w[pick(3)].hear(heard[pick(heard.length)],at);break;
    default:o.tick(at)
   }
   if(d.all[BOOK]!==before&&d.all[BOOK])heard.push(d.all[BOOK]);
  }
  for(const b of boxes)b.deaf=b.full=false;at+=3*M;
  for(let k=0;k<3;k++)for(const o of w){at+=3000;o.tick(at);o.hear(d.all[BOOK]??null,at)}
  if(!d.all[BOOK])continue;
  const last=opened(d.to(),at);for(const o of w){o.s.note(()=>{},at);assert.deepEqual(JSON.parse(JSON.stringify(o.s.book)),JSON.parse(JSON.stringify(last.s.book)),'난수 '+seed);assert.equal(o.t.phase,last.t.phase);assert.equal(o.t.id,last.t.id)}
  const sum=last.s.book.log.reduce((n,f)=>n+f.min,0);
  // 막힌 일이 없었으면 흐른 시간보다 많이 셀 수 없고, 그만둔 만큼이 그대로 남는다
  if(safe){assert.ok(sum*M<=at-now,'난수 '+seed);for(const [id,min] of closed)assert.equal(last.s.book.log.find(f=>f.id===id)?.min,min,'난수 '+seed)}
 }
});
test('끝까지 채운 집중은 시각을 뒤로 돌리거나, 나란히 하거나, 시계가 깨져도 사라지지 않는다',()=>{
 // 끝낸 뒤 시각을 시작 2분 뒤로 돌려 새로 시작했다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));a.tick(now+25*M);a.do(t=>t.reset(),now+2*M);a.do(t=>t.start('focus',now+2*M),now+2*M);for(const w of [a,opened(d,now+3*M)]){assert.equal(w.s.book.coins,30);assert.equal(w.t.phase,'active')}}
 // 저장이 막힌 두 창에서 6분 사이로 각각 끝까지 했다
 for(const order of ['ab','ba']){const d=doors(),x=d.to(),y=d.to(),w={a:opened(x),b:opened(y)};x.deaf=x.full=y.deaf=y.full=true;w.a.do(t=>t.start('focus',now));w.b.do(t=>t.start('focus',now+6*M),now+6*M);w.a.tick(now+25*M);w.b.tick(now+31*M);x.deaf=x.full=y.deaf=y.full=false;
  for(const k of order+order)w[k].tick(now+40*M+9000*order.indexOf(k));for(const o of [w.a,w.b,opened(d.to(),now+41*M)]){o.hear(d.all[BOOK],now+41*M);assert.equal(o.s.book.coins,60);assert.equal(o.s.book.log.length,2)}}
 // 시각을 한 시간 뒤로 맞추고 다시 열거나, 연 채로 맞췄다
 for(const again of [true,false]){const d=drawer();let a=opened(d);a.do(t=>t.start('focus',now));a.tick(now+5*M);a.s.note(()=>{},now+5*M);const back=now-55*M;if(again)a=opened(d,back);else a.tick(back);assert.equal(a.t.left,20*M);a.tick(back+19*M);assert.equal(a.t.phase,'active');a.tick(back+20*M);assert.equal(a.t.phase,'done');assert.equal(a.s.book.coins,30);
  a.do(t=>t.reset(),back+21*M);for(const w of [a,opened(d,back+22*M)]){assert.equal(w.t.phase,'ready');assert.equal(w.s.book.coins,30);assert.equal(w.s.book.log[0].end,back+20*M)}}
 // 시계만 깨졌다. 하던 집중은 이어지고, 끝난 집중은 남는다
 for(const [what,phase,coins] of [['toggle','paused',0],['','active',0],['done','done',30]])for(const hurt of [c=>({...c,left:null}),()=>undefined,()=>3]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now));if(what==='toggle')a.do(t=>t.toggle(now+6*M),now+6*M);if(what==='done')a.tick(now+25*M);
  const raw=JSON.parse(d.all[BOOK]);raw.clock=hurt(raw.clock);d.all[BOOK]=JSON.stringify(raw);const at=now+(what==='done'?26:7)*M,w=opened(d,at);w.tick(at);
  assert.equal(w.s.book.coins,coins);assert.equal(w.t.phase,what==='done'?'ready':phase);if(what!=='done')assert.equal(w.t.id,now);
  if(what===''){w.tick(now+25*M);assert.equal(w.s.book.coins,30)}
  // 고친 시계를 다시 적어 두었다
  if(what!=='done')assert.equal(clockIn(d).phase,opened(d,at).t.phase)
 }
 // 앱을 닫은 사이 끝났는데 시계가 깨져 있다
 {const d=drawer();opened(d).do(t=>t.start('focus',now));const raw=JSON.parse(d.all[BOOK]);raw.clock.left=null;d.all[BOOK]=JSON.stringify(raw);const w=opened(d,now+90*M);w.tick(now+90*M);assert.equal(w.t.phase,'done');assert.equal(w.s.book.coins,30)}
});
test('두 창에서 따로 그만뒀으면 먼저 그만둔 만큼만 남고, 이미 그만둔 집중의 시계는 처음으로 돌아간다',()=>{
 for(const first of ['a','b']){const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now));const b=opened(y);y.deaf=y.full=true;a.do(t=>t.quit(now+7*M),now+7*M);b.do(t=>t.quit(now+15*M),now+15*M);assert.equal(b.s.book.coins,15);y.deaf=y.full=false;
  for(const o of first==='a'?[a,b]:[b,a])o.tick(now+16*M);for(const o of [a,b,opened(d.to(),now+17*M)]){o.hear(d.all[BOOK],now+17*M);assert.equal(o.s.book.coins,7);assert.equal(o.t.phase,'ready')}}
 // 그만둔 것을 모르는 창이 나중에 멈췄다가 다시 이었다
 const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now));const b=opened(y);y.deaf=y.full=true;a.do(t=>t.quit(now+7*M),now+7*M);b.do(t=>t.toggle(now+9*M),now+9*M);b.do(t=>t.toggle(now+10*M),now+10*M);y.deaf=y.full=false;b.tick(now+12*M);a.hear(d.all[BOOK],now+12*M);
 for(const o of [a,b,opened(d.to(),now+12*M)]){assert.equal(o.t.phase,'ready');assert.equal(o.s.book.coins,7)}const n=JSON.stringify(d.all);a.hear(d.all[BOOK],now+12*M);b.hear(d.all[BOOK],now+12*M);assert.equal(JSON.stringify(d.all),n)
});
test('기록이 만 건이어도 멈칫하지 않고, 다시 적어 보는 일은 끝난 때부터 2초를 쉰다',()=>{
 const runs=Array.from({length:10000},(_,i)=>({id:now-(10001-i)*30*M,goal:25,rev:now-(10001-i)*30*M,by:1,phase:'active',end:now-(10001-i)*30*M+25*M,left:25*M,...i%2&&{full:true}})),d=drawer();d.all[BOOK]=JSON.stringify({log:[],owned:[],runs});
 let t=performance.now();const a=opened(d);a.tick(now);assert.equal(a.s.book.coins,300000);assert.ok(performance.now()-t<700,'열기 '+(performance.now()-t));
 a.do(t=>t.start('focus',now));t=performance.now();d.full=true;a.s.note(b=>b.put('cup',null));for(let k=1;k<9;k++)a.tick(now+k*250);const once=performance.now()-t;assert.ok(once<900,'다시 적기 '+once);
 // 느린 저장소에서는 그만큼 뒤로 미룬다
 const e=drawer(),get=e.getItem;let reads=0;const b=opened(e);b.do(t=>t.start('focus',now));e.full=true;b.s.note(x=>x.put('cup',null));e.getItem=k=>{reads++;const until=performance.now()+60;while(performance.now()<until);return get(k)};b.tick(now+3000);const seen=reads;b.tick(now+5030);assert.equal(reads,seen);b.tick(now+5400);assert.ok(reads>seen)
});
