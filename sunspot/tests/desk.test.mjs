import {stripTypeScriptTypes} from 'node:module';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/sim.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {Timer,Book,Store,TIMER,BOOK,visit,away,seeded}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=desk-simulation.js').toString('base64'));
/** 장부를 이어 둔 시계 */
const desk=()=>{const t=new Timer(),b=new Book();t.onFocus=(...f)=>b.add(...f);return [t,b]};
const now=new Date(2026,11,15,12,0).getTime();
test('일시정지, 재시작과 중복 집계 방지',()=>{
 const [t,b]=desk();t.start('focus',now,now);t.toggle(now+5000);t.update(now+40000);assert.equal(t.left,1495000);
 t.toggle(now+40000);t.update(now+1535000);t.update(now+1540000);assert.equal(b.today(now),25);assert.equal(b.coins,30);
 t.start('break',now+1540000,now+1540000);t.update(now+1840000);assert.equal(b.today(now),25);assert.equal(b.coins,30)
});
test('방문 체험 모드 및 부르기',()=>{
 for(const mode of [0,1,2]){
  const [t,b]=desk();t.mode=mode;t.start('demo',now,now);t.update(now+5000);
  assert.equal(t.visit,mode||1);t.returned=true;assert.equal(t.visit,0);
  t.update(now+20000);assert.equal(b.log.length,0);t.reset();assert.equal(t.mode,mode)
 }
});
test('브라우저 재시작, 취소, 자정 처리',()=>{
 const [t,b]=desk();t.mode=2;t.start('focus',now,now);t.update(now+400000);
 const restored=Object.assign(new Timer(),JSON.parse(JSON.stringify(t)));
 restored.onFocus=(...f)=>b.add(...f);restored.update(now+500000);assert.equal(restored.visit,2);
 restored.quit(now+500000);assert.equal(b.today(now),8);assert.equal(b.coins,8);assert.equal(restored.visit,0);
 restored.start('focus',now+600000,now+600000);restored.update(now+2100000);assert.equal(b.today(now),33);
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
const drawer=()=>{const all={},d={all,time:{wall:now,real:0},full:false,off:false,deaf:false,puts:0,getItem(k){if(d.off||d.deaf)throw Error('막힘');return all[k]??null},setItem(k,v){if(d.off||d.full)throw Error('가득 참');d.puts++;all[k]=String(v)}};return d};
/** 저장소를 이어 연 창 하나. 창들은 한 컴퓨터의 시각(wall)과, 시각을 고쳐도 뒤로 가지 않는 실제 시간(real)을 함께 쓴다 */
const opened=(d,at=d.time.wall)=>{
 const c=d.time,go=at=>{if(at>c.wall)c.real+=at-c.wall;c.wall=at;return at},t=new Timer(),s=new Store(()=>d,t,()=>c.real);s.open(go(at));
 const {note,leave}=s;s.note=(fn,at=c.wall)=>note.call(s,fn,go(at));s.leave=at=>leave.call(s,go(at));
 return {t,s,wait(ms){c.real+=ms},tick(at){s.tick(go(at))},do(fn,at=c.wall,was){return s.turn(()=>fn(t),was,go(at))},hear(text=d.all[BOOK],at=c.wall){s.heard(BOOK,text,go(at))}}};
const M=60000,names=w=>[...w.s.bumped.keys()],clockIn=d=>JSON.parse(d.all[BOOK]).clock;
test('저장하지 못한 집중은 이 창에 남아 있다가, 저장할 수 있게 되면 한 번만 적힌다',()=>{
 for(const how of ['full','off']){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));d[how]=true;a.tick(now+25*M);
  assert.equal(a.s.book.coins,30);assert.ok(a.s.owing);assert.equal(clockIn(d).phase,'active');
  assert.ok(a.s.note(b=>b.buy('walnut',now+26*M)));assert.equal(a.s.book.coins,5);a.s.note(b=>b.put('walnut','right'));assert.equal(a.s.book.at('right').id,'walnut');
  // 그사이 다른 창이 열려 같은 집중을 마저 세어도 두 번 적히지 않는다
  d[how]=false;const b=opened(d,now+30*M);b.tick(now+30*M);assert.equal(b.s.book.coins,30);assert.equal(b.s.book.log.length,1);
  a.tick(now+31*M);assert.ok(!a.s.owing);const c=opened(d,now+31*M);assert.equal(c.s.book.coins,5);assert.equal(c.s.book.log.length,1);assert.equal(c.t.phase,'done')
 }
});
test('저장이 막힌 동안 그만둔 집중은 화면에 남고, 다른 창이 먼저 끝까지 세어도 그만둔 만큼만 남는다',()=>{
 for(const [min,coins] of [[3,0],[7,7]]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);d.full=true;assert.ok(a.do(t=>t.quit(now+min*M),now+min*M));
  assert.ok(a.s.owing);assert.equal(a.s.book.coins,coins);assert.equal(a.t.phase,'ready');
  // 다시 읽어도 예전 시계로 돌아가지 않는다
  a.hear();a.s.note(()=>{});assert.equal(a.t.phase,'ready');
  d.full=false;const late=Object.assign({},d.all);b.tick(now+25*M);assert.equal(b.s.book.coins,30);a.tick(now+25*M+500);b.hear();a.hear();
  for(const w of [a,b,opened(d,now+40*M)]){assert.equal(w.s.book.coins,coins);assert.equal(w.s.book.log.length,1);assert.equal(w.s.book.today(now),coins)}
  // 다른 창이 없으면 그대로 그만둔 채로 이어진다
  const e=drawer();Object.assign(e.all,late);const f=opened(e);e.full=true;f.do(t=>t.quit(now+min*M),now+min*M);e.full=false;f.tick(now+min*M+3000);const g=opened(e,now+40*M);g.tick(now+40*M);assert.equal(g.s.book.coins,coins);assert.equal(g.t.phase,'ready')
 }
});
test('그만두거나 끝난 집중은 시계와 함께 한 번에 적힌다',()=>{
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));let n=d.puts;const set=d.setItem;
 // 적힌 것마다 시계와 기록이 서로 맞는다
 const texts=[];d.setItem=(k,v)=>{set(k,v);texts.push(v)};
 a.do(t=>t.quit(now+7*M),now+7*M);assert.equal(d.puts,n+1);
 assert.equal(texts.length,1);for(const v of texts){const {clock,log}=JSON.parse(v);assert.equal(clock.phase==='active',!log.length)}
 d.setItem=set;a.do(t=>t.start('focus',now+8*M,now+8*M),now+8*M);n=d.puts;a.tick(now+40*M);assert.equal(d.puts,n+1);assert.equal(a.s.book.log.length,2);
 for(let k=0;k<20;k++)a.tick(now+41*M+k*250);assert.equal(d.puts,n+1)
});
test('읽지 못하는 동안에는 적지 않고, 읽을 수 있게 되면 있던 기록과 합친다',()=>{
 const d=drawer(),a=opened(d);a.s.note(b=>{b.add(1,50*M,50,now);b.buy('walnut',now)});const kept=d.all[BOOK];
 d.deaf=true;const b=opened(d);assert.ok(b.s.owing);b.s.note(x=>x.put('cup',null));b.do(t=>t.start('focus',now,now));b.tick(now+3*M);assert.equal(d.all[BOOK],kept);
 d.deaf=false;b.tick(now+6*M);assert.ok(!b.s.owing);const c=opened(d);assert.equal(c.s.book.coins,30);assert.ok(c.s.book.has('walnut'));assert.equal(c.s.book.has('cup').slot,null);assert.equal(c.t.phase,'active')
});
test('예전 판의 시계와 하루 합계를 한 번만 이어받는다',()=>{
 const day=new Date(now).toDateString(),old={phase:'active',kind:'focus',mode:2,returned:false,minutes:50,end:now+40*M,left:41*M,total:40,day};
 const d=drawer();d.all[TIMER]=JSON.stringify(old);d.full=true;
 assert.equal(opened(d).s.book.coins,40);assert.equal(d.all[BOOK],undefined);d.full=false;
 for(let k=0;k<3;k++){const w=opened(d);assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active');assert.equal(w.t.id,now-10*M);assert.equal(w.t.mode,2)}
 // 막힌 채로 열어 집중을 시작했어도, 풀리면 예전 합계가 남는다
 const f=drawer();f.all[TIMER]=JSON.stringify({...old,phase:'ready'});f.off=true;const w=opened(f);w.do(t=>t.start('focus',now,now));f.off=false;w.tick(now+M);assert.equal(w.t.phase,'active');for(const x of [w,opened(f)])assert.equal(x.s.book.coins,40);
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
  b.do(t=>t.start('focus',now,now));a.hear();const n=d.puts;for(let k=0;k<3;k++){b.hear();a.hear()}assert.equal(d.puts,n)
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
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);assert.equal(b.t.id,now);
  a.do(t=>t[what](now+6*M),now+6*M);b.tick(now+26*M);
  assert.equal(b.s.book.coins,what==='quit'?6:0);assert.equal(b.t.phase,what==='quit'?'ready':'paused')
 }
});
test('시계를 본 뒤에 다른 창에서 시계를 고쳤으면 고른 것을 따르지 않고, 같은 순간에 고쳤어도 한쪽으로 모인다',()=>{
 const d=drawer(),a=opened(d),b=opened(d),was=a.s.stamp;b.do(t=>t.start('focus',now,now));const clock=JSON.stringify(clockIn(d));
 // 가게 일로는 시계를 건드리지 않는다
 a.s.note(x=>x.put('cup',null));assert.equal(JSON.stringify(clockIn(d)),clock);assert.equal(a.t.phase,'active');
 assert.equal(a.do(t=>{t.minutes=15;t.reset()},now+7*M,was),false);assert.equal(a.t.phase,'active');assert.equal(clockIn(d).id,now);
 // 알림을 아직 듣지 못했어도 저장된 것을 보고 알아챈다
 const c=opened(d);b.do(t=>t.toggle(now+8*M),now+8*M);assert.equal(c.do(t=>t.quit(now+9*M),now+9*M),false);assert.equal(c.t.phase,'paused');assert.equal(c.s.book.log.length,0);
 // 막 끝난 집중을 멈추려 했다
 const e=drawer(),f=opened(e);f.do(t=>t.start('focus',now,now));assert.equal(f.do(t=>t.toggle(now+26*M),now+26*M),false);assert.equal(f.t.phase,'done');assert.equal(f.s.book.coins,30);
 for(let k=0;k<8;k++){
  const g=drawer(),x=opened(g),y=opened(g);x.do(t=>t.start('focus',now,now));const one=g.all[BOOK];delete g.all[BOOK];y.do(t=>t.start('demo',now,now));const two=g.all[BOOK];
  x.hear(two);y.hear(one);x.hear();y.hear();assert.equal(x.t.kind,y.t.kind);assert.equal(clockIn(g).kind,x.t.kind);assert.deepEqual(x.s.stamp,y.s.stamp)
 }
});
test('읽지 못하는 동안 끝난 집중은 다시 읽을 때 확인하고, 밀려난 집중은 한 만큼 남는다',()=>{
 // 앱을 닫은 사이 끝난 집중이 있는데 읽지 못한 채 새 집중을 시작했다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));d.deaf=true;const b=opened(d,now+30*M);b.do(t=>t.start('focus',now+30*M,now+30*M),now+30*M);d.deaf=false;b.tick(now+31*M);
  for(const w of [b,opened(d,now+31*M)]){assert.equal(w.t.id,now+30*M);assert.equal(w.t.phase,'active');assert.equal(w.s.book.coins,30);assert.equal(w.s.book.log.length,1);assert.equal(w.s.book.log[0].end,now+25*M)}
  // 먼저 있던 창도 같은 결과로 모인다
  a.hear();b.hear();assert.equal(a.t.id,now+30*M);assert.equal(a.s.book.coins,30)}
 // 아직 끝나지 않은 집중이 밀려나면 그때까지 한 만큼 남는다
 for(const stop of [0,9]){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));if(stop)a.do(t=>t.toggle(now+stop*M),now+stop*M);d.deaf=true;const b=opened(d,now+12*M);b.do(t=>t.start('focus',now+12*M,now+12*M),now+12*M);d.deaf=false;b.tick(now+13*M);a.hear();
  for(const w of [a,b,opened(d,now+13*M)]){assert.equal(w.s.book.coins,stop||13);assert.equal(w.t.id,now+12*M)}}
 // 다른 창에서 멈췄거나 그만둔 것을 모른 채 끝까지 셌다
 for(const what of ['toggle','quit'])for(const next of [false,true]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);a.do(t=>t[what](now+6*M),now+6*M);
  d.deaf=true;b.tick(now+25*M);assert.equal(b.t.phase,'done');assert.equal(b.s.book.coins,30);assert.ok(b.s.owing);
  if(next)b.do(t=>t.start('break',now+26*M,now+26*M),now+26*M);
  d.deaf=false;b.tick(now+28*M);a.hear();
  for(const w of [a,b,opened(d,now+28*M)]){assert.equal(w.t.phase,next?'active':what==='quit'?'ready':'paused');assert.equal(w.s.book.coins,what==='quit'||next?6:0,what+next);assert.ok(!w.s.owing)}
  if(what==='toggle'&&!next){b.do(t=>t.toggle(now+30*M),now+30*M);b.do(t=>t.quit(now+31*M),now+31*M);assert.equal(b.s.book.coins,7)}
 }
 // 아무도 건드리지 않았으면 그대로 끝난 것이고, 다른 창이 이미 새로 시작했으면 그 시계를 따른다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);d.deaf=true;b.tick(now+25*M);d.deaf=false;b.tick(now+26*M);const c=opened(d,now+26*M);assert.equal(c.t.phase,'done');assert.equal(c.s.book.coins,30)}
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);d.deaf=true;b.tick(now+25*M);d.deaf=false;a.tick(now+25*M);a.do(t=>t.start('break',now+26*M,now+26*M),now+26*M);b.tick(now+27*M);assert.equal(b.t.kind,'break');assert.equal(b.t.phase,'active');assert.equal(b.s.book.coins,30)}
});
test('일부만 읽지 못해도 예전 합계와 다른 창의 기록을 잃지 않는다',()=>{
 // 다른 창의 알림을 들었지만 저장된 것을 읽지 못했으면 나중에 다시 적는다
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d),old=d.all[BOOK];a.do(t=>t.quit(now+7*M),now+7*M);const text=d.all[BOOK];d.all[BOOK]=old;b.s.note(x=>x.put('cup',null));d.deaf=true;b.hear(text);assert.ok(b.s.owing);d.deaf=false;b.tick(now+8*M);
 const c=opened(d,now+9*M);assert.equal(c.s.book.coins,7);assert.equal(c.t.phase,'ready');assert.equal(c.s.book.has('cup').slot,null);
 // 예전 시계 자리만 읽지 못한다
 const e=drawer(),get=e.getItem;e.all[TIMER]=JSON.stringify({phase:'ready',kind:'focus',mode:0,returned:false,minutes:25,id:0,end:0,left:25*M,total:40,day:new Date(now).toDateString()});
 e.getItem=k=>{if(k===TIMER)throw Error('막힘');return get(k)};const f=opened(e);f.do(t=>t.start('focus',now,now));assert.ok(f.s.owing);assert.equal(e.puts,0);e.getItem=get;f.tick(now+M);
 for(const w of [f,opened(e)]){assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active')}
});
test('저장된 시계가 깨져 있어도 처음 상태로 열린다',()=>{
 const good={rev:5,by:3,phase:'active',kind:'focus',mode:0,returned:false,minutes:25,id:now,end:now+25*M,left:25*M};
 const bad=[{minutes:0},{minutes:'25'},{minutes:{toString:null}},{minutes:2.5},{minutes:null},{left:'1200000'},{left:-1},{left:1e9},{left:null},{end:'9'},{end:null},{end:1e300},{end:0},{id:'x'},{id:{}},{phase:'x'},{phase:['active']},{kind:{}}];
 const texts=['','{','null','{}','[1]','{"clock":3}',...bad.map(b=>JSON.stringify({clock:{...good,...b}}))];
 for(const text of texts){
  const d=drawer();d.all[BOOK]=text;const w=opened(d),{t,s}=w;assert.equal(t.phase,'ready',text);assert.equal(t.minutes,25);assert.equal(t.left,1500000);assert.ok(!s.owing);
  w.do(t=>t.start('focus',now,now));assert.equal(opened(d).t.phase,'active',text)
 }
 for(const b of bad){const d=drawer();d.all[TIMER]=JSON.stringify({...good,...b});assert.equal(opened(d).t.phase,'ready')}
 const e=drawer();e.all[TIMER]=JSON.stringify({...good,rev:'x',end:now+90*M,left:20*M});const f=opened(e);assert.equal(f.t.phase,'active');f.tick(now+20*M);assert.equal(f.t.phase,'done');
 const d=drawer();d.off=true;const w=opened(d);w.do(t=>t.start('focus',now,now));w.tick(now+25*M);assert.equal(w.s.book.coins,30);assert.ok(w.s.owing)
});
/** 두 창이 같은 순간의 저장된 글을 읽고 나란히 적은 것처럼, 읽기만 또는 쓰기만 창마다 막을 수 있는 저장소 */
const doors=()=>{const d=drawer();return {all:d.all,time:d.time,to(){const w={time:d.time,deaf:false,full:false,old:false,getItem(k){if(w.deaf||w.old&&k===TIMER)throw Error('막힘');return d.getItem(k)},setItem(k,v){if(w.full)throw Error('가득 참');d.setItem(k,v)}};return w}}};
test('막힌 창에서 끝까지 센 집중은 다른 창에서 멈추거나 새로 시작한 것과 맞춰진다',()=>{
 const pair=()=>{const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));return {d,x,y,a,b:opened(y)}};
 const all=(o,coins,phase,at=now+60*M)=>{for(const w of [o.a,o.b]){w.hear(o.d.all[BOOK],at);w.tick(at)}for(const w of [o.a,o.b,opened(o.d.to(),at)]){assert.equal(w.s.book.coins,coins);assert.equal(w.t.phase,phase);assert.ok(!w.s.owing)}};
 // 한 창에서 멈춘 것을 모른 채 다른 창이 끝까지 세고 처음으로 돌아갔다
 {const o=pair();o.a.do(t=>t.toggle(now+6*M),now+6*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.do(t=>t.reset(),now+26*M);o.y.deaf=false;o.b.tick(now+30*M);all(o,6,'ready')}
 // 읽지 못한 채 다시 연 창에서 새로 시작해 끝까지 했다. 두 창에서 정말 나란히 한 것이므로 둘 다 센다
 {const d=doors(),x=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));const y=d.to();y.deaf=true;const b=opened(y,now+6*M);b.do(t=>t.start('focus',now+6*M,now+6*M),now+6*M);b.tick(now+31*M);assert.equal(b.s.book.coins,30);y.deaf=false;b.tick(now+32*M);all({d,a,b},60,'done')}
 // 두 창 모두 쓰기만 막혔다. 어느 쪽이 먼저 풀려도 같다
 for(const first of ['a','b']){const o=pair();o.x.full=o.y.full=true;o.a.do(t=>t.toggle(now+6*M),now+6*M);o.b.tick(now+25*M);assert.equal(o.b.s.book.coins,30);o.x.full=o.y.full=false;for(const k of first==='a'?['a','b','a']:['b','a','b'])o[k].tick(now+30*M);all(o,0,'paused')}
 // 끝까지 센 뒤에 예전 알림이 늦게 왔다
 {const o=pair(),old=o.d.all[BOOK];o.a.do(t=>t.toggle(now+6*M),now+6*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.hear(old);o.y.deaf=false;o.b.tick(now+27*M);all(o,0,'paused')}
 // 막힌 동안 두 번을 끝까지 셌는데, 첫 번째는 다른 창에서 그만둔 것이었다
 {const o=pair();o.a.do(t=>t.quit(now+7*M),now+7*M);o.y.deaf=true;o.b.tick(now+25*M);o.b.do(t=>t.start('focus',now+26*M,now+26*M),now+26*M);o.b.tick(now+51*M);assert.equal(o.b.s.book.coins,60);o.y.deaf=false;o.b.tick(now+52*M);all(o,37,'done')}
 // 창을 고르는 사이 집중이 끝났으면, 저장이 막혀 있어도 고른 것을 따르지 않는다
 {const o=pair(),was=o.b.s.look;o.y.deaf=true;o.b.tick(now+25*M);assert.equal(o.b.do(t=>t.quit(now+26*M),now+26*M,was),false);assert.equal(o.b.t.phase,'done')}
});
test('예전 판의 시계는 한 번만 읽어, 중간에 막혀도 하루 합계를 잃지 않는다',()=>{
 const d=drawer(),get=d.getItem;d.all[TIMER]=JSON.stringify({phase:'ready',kind:'focus',mode:0,returned:false,minutes:25,id:0,end:0,left:25*M,total:40,day:new Date(now).toDateString()});
 let n=0;d.getItem=k=>{if(k===TIMER&&++n===2)throw Error('막힘');return get(k)};const a=opened(d);a.do(t=>t.start('focus',now,now));a.tick(now+M);for(const w of [a,opened(d)]){assert.equal(w.s.book.coins,40);assert.equal(w.t.phase,'active')}
});
test('세 창에서 읽기와 쓰기가 아무렇게나 막히고 알림이 뒤섞여도 마지막에는 모두 같아진다',()=>{
 for(let seed=0;seed<400;seed++){
  const dice=seeded(seed),pick=n=>Math.floor(dice()*n),safe=seed%4===0,d=doors(),boxes=[d.to(),d.to(),d.to()],w=boxes.map(b=>opened(b)),heard=[],closed=new Map();let at=now;
  for(let k=0;k<60;k++){
   at+=pick(9)*M+pick(1000)+1;const i=pick(3),o=w[i];
   if(!safe&&pick(4)===0)boxes[i][['deaf','full'][pick(2)]]=pick(2)===0;
   const before=d.all[BOOK],id=o.t.id;
   switch(pick(6)){
    case 0:case 1:o.do(t=>{if(t.working)t.toggle(at);else t.start(pick(5)?'focus':'break',at,at)},at);break;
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
  // 하는 중인 집중은 적을 때마다 센 만큼이 줄에 적히므로, 다 적고 들은 뒤에 견준다
  for(const o of w)o.s.note(()=>{},at);for(const o of w)o.hear(d.all[BOOK],at);
  const last=opened(d.to(),at);for(const o of w){assert.deepEqual(JSON.parse(JSON.stringify(o.s.book)),JSON.parse(JSON.stringify(last.s.book)),'난수 '+seed);assert.equal(o.t.phase,last.t.phase);assert.equal(o.t.id,last.t.id)}
  const sum=last.s.book.log.reduce((n,f)=>n+f.min,0);
  // 막힌 일이 없었으면 흐른 시간보다 많이 셀 수 없고, 그만둔 만큼이 그대로 남는다
  if(safe){assert.ok(sum*M<=at-now,'난수 '+seed);for(const [id,min] of closed)assert.equal(last.s.book.log.find(f=>f.id===id)?.min,min,'난수 '+seed)}
 }
});
test('끝까지 채운 집중은 시각을 뒤로 돌리거나, 나란히 하거나, 시계가 깨져도 사라지지 않는다',()=>{
 // 끝낸 뒤 시각을 시작 2분 뒤로 돌려 새로 시작했다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));a.tick(now+25*M);a.do(t=>t.reset(),now+2*M);a.do(t=>t.start('focus',now+2*M,now+2*M),now+2*M);for(const w of [a,opened(d,now+3*M)]){assert.equal(w.s.book.coins,30);assert.equal(w.t.phase,'active')}}
 // 저장이 막힌 두 창에서 6분 사이로 각각 끝까지 했다
 for(const order of ['ab','ba']){const d=doors(),x=d.to(),y=d.to(),w={a:opened(x),b:opened(y)};x.deaf=x.full=y.deaf=y.full=true;w.a.do(t=>t.start('focus',now,now));w.b.do(t=>t.start('focus',now+6*M,now+6*M),now+6*M);w.a.tick(now+25*M);w.b.tick(now+31*M);x.deaf=x.full=y.deaf=y.full=false;
  for(const k of order+order)w[k].tick(now+40*M+9000*order.indexOf(k));for(const o of [w.a,w.b,opened(d.to(),now+41*M)]){o.hear(d.all[BOOK],now+41*M);assert.equal(o.s.book.coins,60);assert.equal(o.s.book.log.length,2)}}
 // 시각을 한 시간 뒤로 맞추고 다시 열거나, 연 채로 맞췄다
 for(const again of [true,false]){const d=drawer();let a=opened(d);a.do(t=>t.start('focus',now,now));a.tick(now+5*M);a.s.note(()=>{},now+5*M);const back=now-55*M;if(again)a=opened(d,back);else a.tick(back);assert.equal(a.t.left,20*M);a.tick(back+19*M);assert.equal(a.t.phase,'active');a.tick(back+20*M);assert.equal(a.t.phase,'done');assert.equal(a.s.book.coins,30);
  a.do(t=>t.reset(),back+21*M);for(const w of [a,opened(d,back+22*M)]){assert.equal(w.t.phase,'ready');assert.equal(w.s.book.coins,30);assert.equal(w.s.book.log[0].end,back+20*M)}}
 // 시계만 깨졌다. 하던 집중은 이어지고, 끝난 집중은 남는다
 for(const [what,phase,coins] of [['toggle','paused',0],['','active',0],['done','done',30]])for(const hurt of [c=>({...c,left:null}),()=>undefined,()=>3]){
  const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));if(what==='toggle')a.do(t=>t.toggle(now+6*M),now+6*M);if(what==='done')a.tick(now+25*M);
  const raw=JSON.parse(d.all[BOOK]);raw.clock=hurt(raw.clock);d.all[BOOK]=JSON.stringify(raw);const at=now+(what==='done'?26:7)*M,w=opened(d,at);w.tick(at);
  assert.equal(w.s.book.coins,coins);assert.equal(w.t.phase,what==='done'?'ready':phase);if(what!=='done')assert.equal(w.t.id,now);
  if(what===''){w.tick(now+25*M);assert.equal(w.s.book.coins,30)}
  // 고친 시계를 다시 적어 두었다
  if(what!=='done')assert.equal(clockIn(d).phase,opened(d,at).t.phase)
 }
 // 앱을 닫은 사이 끝났는데 시계가 깨져 있다
 {const d=drawer();opened(d).do(t=>t.start('focus',now,now));const raw=JSON.parse(d.all[BOOK]);raw.clock.left=null;d.all[BOOK]=JSON.stringify(raw);const w=opened(d,now+90*M);w.tick(now+90*M);assert.equal(w.t.phase,'done');assert.equal(w.s.book.coins,30)}
});
test('같은 때에 시작한 집중도 저마다 남고, 시각을 되돌려도 남은 시간이 늘지 않는다',()=>{
 // 끝낸 집중을 시작한 바로 그때로 시각을 되돌려 다시 시작했다. 번호는 앱이 뽑는 대로 둔다
 {const d=drawer(),a=opened(d),go=at=>a.do(t=>t['start']('focus',at),at);go(now);a.tick(now+25*M);a.do(t=>t.reset(),now);go(now);for(const w of [a,opened(d,now+M)]){assert.equal(w.s.book.coins,30);assert.equal(w.t.phase,'active')}a.tick(now+25*M);assert.equal(a.s.book.coins,60)}
 // 저장이 막힌 두 창에서 같은 순간에 시작해 끝까지 했다
 {const d=doors(),x=d.to(),y=d.to(),w=[opened(x),opened(y)];for(const b of [x,y])b.deaf=b.full=true;for(const o of w){o.do(t=>t['start']('focus',now));o.tick(now+25*M)}for(const b of [x,y])b.deaf=b.full=false;for(const o of [...w,...w])o.tick(now+40*M+3000*w.indexOf(o));
  for(const o of [...w,opened(d.to(),now+41*M)]){o.hear(d.all[BOOK],now+41*M);assert.equal(o.s.book.coins,60)}}
 // 10분에 물건을 옮긴 뒤 시각을 5분 되돌렸다
 for(const again of [true,false]){const d=drawer();let a=opened(d);a.do(t=>t.start('focus',now,now));a.tick(now+10*M);a.s.note(b=>b.put('cup',null),now+10*M);if(again)a=opened(d,now+5*M);a.tick(now+5*M);assert.equal(a.t.left,15*M);
  for(const w of [a,opened(d,now+5*M)])assert.equal(w.t.left,15*M);a.do(t=>t.quit(now+5*M),now+5*M);assert.equal(a.s.book.coins,10);assert.equal(opened(d,now+6*M).s.book.coins,10)}
});
test('시계의 번호나 고친 때만 빠져 있어도 집중을 두 번 세거나 잃지 않는다',()=>{
 for(const lost of ['id','rev','by']){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));a.do(t=>t.toggle(now+10*M),now+10*M);a.do(t=>t.toggle(now+15*M),now+15*M);
  const raw=JSON.parse(d.all[BOOK]);delete raw.clock[lost];d.all[BOOK]=JSON.stringify(raw);const w=opened(d,now+16*M);assert.equal(w.t.phase,'active',lost);w.tick(now+30*M);
  for(const o of [w,opened(d,now+31*M)]){assert.equal(o.s.book.coins,30,lost);assert.equal(o.s.book.today(now),25);assert.equal(o.t.phase,'done')}}
});
test('두 창에서 서로 다른 집중을 그만둬도 저장 알림이 끝없이 오가지 않는다',()=>{
 const d=doors(),a=opened(d.to()),b=opened(d.to());let heard=0;
 const talk=()=>{let last='';for(let k=0;k<50&&d.all[BOOK]!==last;k++){last=d.all[BOOK];for(const w of [a,b]){w.hear(last,now+40*M);heard++}}assert.equal(d.all[BOOK],last)};
 a.do(t=>t.start('focus',now,now));a.do(t=>t.quit(now+6*M),now+6*M);const one=d.all[BOOK];b.hear(one,now+7*M);b.do(t=>t.start('focus',now+8*M,now+8*M),now+8*M);b.do(t=>t.quit(now+15*M),now+15*M);talk();assert.ok(heard<=8,heard);
 const text=d.all[BOOK];for(let k=0;k<20;k++)for(const w of [a,b]){w.hear(text,now+41*M);assert.equal(d.all[BOOK],text)}for(const w of [a,b])assert.equal(w.s.book.coins,13)
});
test('다른 일로 넘어간 집중을 모르고 끝까지 센 창이 있어도 넘어간 때까지만 센다',()=>{
 for(const first of [0,1]){const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));const b=opened(y);x.deaf=x.full=true;b.do(t=>{t.reset();t.start('demo',now+7*M,7)},now+7*M);a.tick(now+25*M);assert.equal(a.s.book.coins,30);x.deaf=x.full=false;
  for(const w of first?[a,b,a]:[b,a,b]){w.hear(d.all[BOOK],now+26*M);w.tick(now+26*M)}for(const w of [a,b,opened(d.to(),now+27*M)]){w.hear(d.all[BOOK],now+27*M);assert.equal(w.s.book.coins,7)}}
});
test('저장소가 느려 그사이 집중이 끝났으면 멈추지 않고 끝난 것으로 적고, 다시 적는 때는 컴퓨터의 시각을 따르지 않는다',()=>{
 const old=Date.now;let at=now;Date.now=()=>at;
 try{
  const d=drawer(),get=d.getItem,a=opened(d);a.do(t=>t.start('focus',now,now));at=now+25*M-10;d.getItem=k=>{at+=30;return get(k)};
  assert.equal(a.s.turn(t=>a.t.toggle(t)),false);assert.equal(a.t.phase,'done');assert.equal(a.s.book.coins,30);d.getItem=get;const w=opened(d,at);assert.equal(w.t.phase,'done');assert.equal(w.s.book.coins,30)
 }finally{Date.now=old}
 for(const how of ['full','off']){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));let tries=0;const get=d.getItem;d.getItem=k=>{tries++;return get(k)};d[how]=true;a.s.note(b=>b.put('cup',null),now+M);tries=0;
  a.s.tick(now+M+1);assert.equal(tries,0);d[how]=false;a.wait(2100);a.s.tick(now-59*M);assert.ok(!a.s.owing);assert.equal(opened(d,now-59*M).s.book.has('cup').slot,null)}
});
test('두 창에서 따로 그만뒀으면 먼저 그만둔 만큼만 남고, 이미 그만둔 집중의 시계는 처음으로 돌아간다',()=>{
 for(const first of ['a','b']){const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));const b=opened(y);y.deaf=y.full=true;a.do(t=>t.quit(now+7*M),now+7*M);b.do(t=>t.quit(now+15*M),now+15*M);assert.equal(b.s.book.coins,15);y.deaf=y.full=false;
  for(const o of first==='a'?[a,b]:[b,a])o.tick(now+16*M);for(const o of [a,b,opened(d.to(),now+17*M)]){o.hear(d.all[BOOK],now+17*M);assert.equal(o.s.book.coins,7);assert.equal(o.t.phase,'ready')}}
 // 그만둔 것을 모르는 창이 나중에 멈췄다가 다시 이었다
 const d=doors(),x=d.to(),y=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));const b=opened(y);y.deaf=y.full=true;a.do(t=>t.quit(now+7*M),now+7*M);b.do(t=>t.toggle(now+9*M),now+9*M);b.do(t=>t.toggle(now+10*M),now+10*M);y.deaf=y.full=false;b.tick(now+12*M);a.hear(d.all[BOOK],now+12*M);
 for(const o of [a,b,opened(d.to(),now+12*M)]){assert.equal(o.t.phase,'ready');assert.equal(o.s.book.coins,7)}const n=JSON.stringify(d.all);a.hear(d.all[BOOK],now+12*M);b.hear(d.all[BOOK],now+12*M);assert.equal(JSON.stringify(d.all),n)
});
test('기록이 만 건이어도 멈칫하지 않고, 다시 적어 보는 일은 끝난 때부터 2초를 쉰다',()=>{
 const many=new Book(),d=drawer();many.track(...Array.from({length:10000},(_,i)=>{const at=now-(10001-i)*30*M;return {id:at,goal:25,rev:at,by:1,phase:'active',end:at+25*M,left:i%2?0:25*M,had:25*M}}));const text=JSON.stringify(many);
 // 컴퓨터가 잠깐 바빠서 튄 값에 걸리지 않게, 정산하지 않은 같은 장부를 세 번 열어 가장 빠른 것으로 본다
 let t=0,a;const took=[1,2,3].map(()=>{d.all[BOOK]=text;t=performance.now();a=opened(d);a.tick(now);const ms=performance.now()-t;assert.equal(a.s.book.coins,300000);return ms});assert.ok(Math.min(...took)<700,'열기 '+took);
 a.do(t=>t.start('focus',now,now));t=performance.now();d.full=true;a.s.note(b=>b.put('cup',null));for(let k=1;k<9;k++)a.tick(now+k*250);const once=performance.now()-t;assert.ok(once<900,'다시 적기 '+once);
 // 느린 저장소에서는 그만큼 뒤로 미룬다
 const e=drawer(),get=e.getItem;let reads=0;const b=opened(e);b.do(t=>t.start('focus',now,now));e.full=true;b.s.note(x=>x.put('cup',null));e.getItem=k=>{reads++;b.wait(60);return get(k)};b.tick(now+3000);const seen=reads;b.tick(now+4950);assert.equal(reads,seen);b.tick(now+5050);assert.ok(reads>seen)
});
test('저장된 것을 읽지 못한 채 그만두거나 멈춘 집중은, 그사이 다른 창에서 고쳤으면 그 창을 따른다',()=>{
 for(const what of ['quit','toggle']){const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,now));const b=opened(y),was=b.s.look;a.do(t=>t.toggle(now+4.98*M),now+4.98*M);y.deaf=true;assert.ok(b.do(t=>t[what](now+6*M),now+6*M,was));y.deaf=false;b.tick(now+7*M);
  for(const w of [a,b,opened(d.to(),now+8*M)]){w.hear(d.all[BOOK],now+8*M);assert.equal(w.t.phase,'paused',what);assert.equal(w.s.book.coins,0);assert.ok(Math.abs(w.t.left-20.02*M)<1)}}
 // 아무도 고치지 않았으면 그만둔 대로다
 const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,now));const b=opened(y);y.deaf=true;b.do(t=>t.quit(now+6*M),now+6*M);y.deaf=false;b.tick(now+7*M);a.hear(d.all[BOOK],now+7*M);for(const w of [a,b]){assert.equal(w.t.phase,'ready');assert.equal(w.s.book.coins,6)}
});
test('다른 창에서 끝까지 센 집중은 시각을 되돌린 창에서도 끝난 것이고, 닫힌 사이 시각을 되돌려도 남은 시간이 늘지 않는다',()=>{
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d);a.tick(now+25*M);b.hear(d.all[BOOK],now+6*M);b.tick(now+6*M);assert.equal(b.t.phase,'done');b.do(t=>t.quit(now+6*M),now+6*M);for(const w of [a,b,opened(d,now+7*M)]){w.hear(d.all[BOOK],now+7*M);assert.equal(w.s.book.coins,30)}
 const e=drawer(),c=opened(e);c.do(t=>t.start('focus',now,now));c.tick(now+10*M);c.s.leave(now+10*M);const f=opened(e,now+5*M);f.tick(now+5*M);assert.equal(f.t.left,15*M);const n=e.puts;f.do(t=>t.toggle(now+5*M),now+5*M);f.s.leave(now+6*M);assert.equal(e.puts,n+1)
});
test('시계의 번호나 시간만 다른 값으로 바뀌어 있어도 한 집중을 두 번 세지 않는다',()=>{
 for(const hurt of [{id:now+77},{kind:'break',left:4*M},{phase:'ready'},{minutes:50}]){const d=drawer();opened(d).do(t=>t.start('focus',now,now));const raw=JSON.parse(d.all[BOOK]);Object.assign(raw.clock,hurt);d.all[BOOK]=JSON.stringify(raw);
  const w=opened(d,now+M);assert.equal(w.t.phase,'active',JSON.stringify(hurt));assert.equal(w.t.id,now);w.tick(now+60*M);for(const o of [w,opened(d,now+61*M)]){assert.equal(o.s.book.coins,30);assert.equal(o.s.book.log.length,1)}}
});
test('시계를 다른 일에 내준 집중은 그때까지 한 만큼으로 정해져, 시각을 되돌리거나 뒤늦게 고쳐도 줄거나 늘지 않는다',()=>{
 const run=(o={})=>({id:now,goal:25,rev:now,by:1,phase:'active',end:now+25*M,left:25*M,had:25*M,...o}),book=(...l)=>{const b=new Book();b.track(...l);return b};
 // 10분에 멈췄다가 이어 간 뒤 시각을 한 시간 되돌리고 다른 일로 넘어갔다
 {const b=book(run({rev:now+12*M,end:now+27*M,left:15*M,had:15*M}));b.settle(-1,now-48*M);assert.equal(b.coins,10)}
 // 7분에 넘어간 것을 모르고 다른 창에서 15분에 그만두거나, 끝까지 셌다
 for(const late of [run({until:now+15*M,rest:10*M,saw:now,who:1,at:now+15*M}),run({end:now-35*M,left:0})]){
  const gone=book(run());gone.settle(-1,now+7*M);const [r]=gone.toJSON().runs;for(const l of [[r,late],[late,r]]){const b=book(...l);assert.equal(b.coins,7);assert.equal(Book.read(JSON.stringify(b)).coins,7)}}
 // 같은 때의 줄이 서로 달라도 합치는 차례에 따라 달라지지 않는다
 const seen={saw:now,who:1},odd=[run({left:0}),run({phase:'paused',end:now+24*M}),run({end:now+23*M}),run({rev:now+M,phase:'paused',left:20*M}),run({until:now+2*M,rest:19*M,at:now+2*M,...seen}),run({until:now+3*M,rest:22*M,at:now+3*M,...seen}),run({until:now+2*M,rest:19*M,at:now+M,...seen})];
 for(let seed=0;seed<300;seed++){const dice=seeded(seed),some=odd.filter(()=>dice()<.6);if(!some.length)continue;const want=book(...some);for(let k=0;k<4;k++){const l=some.map(r=>[dice(),r]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]),n=Math.floor(dice()*l.length),b=book(...l.slice(0,n));b.join(book(...l.slice(n)));assert.ok(b.same(want)&&b.coins===want.coins,'난수 '+seed)}}
});
test('다른 창이 끝낸 것을 읽은 창은 그만두지 못하고, 줄의 고친 때만 깨졌으면 시계와 맞춰 되살린다',()=>{
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));const b=opened(d),was=b.s.look;a.tick(now+25*M);a.s.note(x=>x.buy('walnut',now+25*M));assert.equal(b.do(t=>t.quit(now+4*M),now+4*M,was),false);for(const w of [a,b]){w.hear(d.all[BOOK],now+26*M);assert.equal(w.s.book.coins,5);assert.equal(w.s.book.debt,0)}
 for(const rev of [0,5,now+90*M]){const e=drawer();opened(e).do(t=>t.start('focus',now,now));const raw=JSON.parse(e.all[BOOK]);raw.runs[0].rev=rev;e.all[BOOK]=JSON.stringify(raw);const w=opened(e,now+M);assert.equal(w.t.phase,'active');w.tick(now+25*M);for(const o of [w,opened(e,now+26*M)])assert.equal(o.s.book.coins,30,'고친 때 '+rev)}
});
test('막힌 창이 예전 알림을 듣거나 시각이 되돌아가도, 다른 창에서 끝까지 센 것과 센 만큼을 잃지 않는다',()=>{
 const pair=()=>{const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,now));return {d,y,a,b:opened(y)}};
 const all=(o,coins,phase,at)=>{for(const w of [o.b,o.a,o.b]){w.hear(o.d.all[BOOK],at);w.tick(at)}for(const w of [o.a,o.b,opened(o.d.to(),at)]){assert.equal(w.s.book.coins,coins);assert.equal(w.t.phase,phase)}};
 // 5분에 멈추고 6분에 이어 끝까지 했다. 그것을 모르는 창이 마치기를 누른 뒤에 5분의 알림이 왔다
 for(const how of ['reset','quit']){const o=pair();o.a.do(t=>t.toggle(now+5*M),now+5*M);const old=o.d.all[BOOK];o.a.do(t=>t.toggle(now+6*M),now+6*M);o.a.tick(now+26*M);o.y.deaf=true;if(how==='reset')o.b.tick(now+26*M);o.b.do(t=>how==='quit'?t.quit(now+20*M):t.reset(),how==='quit'?now+20*M:now+27*M);o.y.deaf=false;o.b.hear(old,now+27*M);all(o,30,how==='quit'?'done':'ready',now+28*M)}
 // 막힌 동안 저장된 것이 하나도 없는 창이 예전 알림을 들었다
 {const o=pair();o.a.do(t=>t.toggle(now+5*M),now+5*M);const old=o.d.all[BOOK];o.a.do(t=>t.toggle(now+6*M),now+6*M);o.a.tick(now+26*M);const y=o.d.to();y.deaf=true;const c=opened(y,now+27*M);y.deaf=false;c.hear(old,now+27*M);assert.equal(c.s.book.coins,30);assert.equal(c.t.phase,'done')}
 // 끝까지 센 뒤 시각을 6분으로 되돌리고, 막힌 창에서 멈추거나 그만두려 했다. 실제로는 25분이 흘렀으므로 이 창에서도 끝난 것이다
 for(const what of ['toggle','quit']){const o=pair();o.a.tick(now+25*M);o.y.deaf=true;assert.equal(o.b.do(t=>t[what](now+6*M),now+6*M),false);assert.equal(o.b.t.phase,'done');o.y.deaf=false;o.b.tick(now+30*M);all(o,30,'done',now+31*M)}
 // 10분까지 세고 화면을 떠난 뒤 시각을 5분으로 되돌렸다. 시계를 본 적 있는 창에서 그만둬도 10분이다
 {const o=pair();o.a.s.leave(now+10*M);assert.ok(o.b.do(t=>t.quit(now+5*M),now+5*M));all(o,10,'ready',now+6*M)}
 {const o=pair();o.a.s.leave(now+10*M);o.b.hear(o.d.all[BOOK],now+5*M);assert.equal(o.b.t.left,15*M);assert.ok(o.b.do(t=>t.quit(now+5*M),now+5*M));all(o,10,'ready',now+6*M)}
 // 4분에 멈추고 6분에 이은 것을 모르는 창이 25분에 마치고 쉬기로 넘어간 뒤에야 멈춘 알림을 들었다
 for(const next of [true,false]){const o=pair();o.a.do(t=>t.toggle(now+4*M),now+4*M);const old=o.d.all[BOOK];o.a.do(t=>t.toggle(now+6*M),now+6*M);o.y.deaf=true;o.b.tick(now+25*M);if(next)o.b.do(t=>t.start('break',now+25*M),now+25*M);o.b.hear(old,now+25*M);if(!next)o.b.do(t=>t.start('break',now+25*M),now+25*M);o.y.deaf=false;o.b.tick(now+25.2*M);all(o,23,'active',now+25.3*M)}
 // 10분까지 센 것이 적힌 뒤 시각을 4분으로 되돌리고, 그것을 읽지 못한 창에서 그만두거나 멈추거나 멈췄다 이었다
 for(const [what,coins,phase] of [['quit',10,'ready'],['pause',0,'paused'],['again',0,'active']]){const o=pair();o.a.s.leave(now+10*M);o.y.deaf=true;o.b.do(t=>what==='quit'?t.quit(now+4*M):t.toggle(now+4*M),now+4*M);if(what==='again')o.b.do(t=>t.toggle(now+4*M),now+4*M);o.y.deaf=false;o.b.tick(now+4.2*M);all(o,coins,phase,now+4.2*M);if(phase!=='ready')for(const w of [o.a,o.b])assert.ok(Math.abs(w.t.left-(what==='again'?14.8:15)*M)<9,what+' '+w.t.left/M)}
 // 되돌린 뒤에도 이어 세던 창이 있으면, 그만둔 때까지 센 만큼이다
 {const o=pair();o.a.s.leave(now+10*M);o.a.tick(now+4*M);o.y.deaf=true;o.b.do(t=>t.quit(now+5*M),now+5*M);o.a.tick(now+9*M);o.a.s.leave(now+9*M);o.y.deaf=false;o.b.tick(now+12*M);all(o,11,'ready',now+12.1*M)}
 // 시각이 그대로인데 더 센 것은 그만둔 것을 모르고 센 것이다
 {const o=pair();o.y.deaf=true;o.b.do(t=>t.quit(now+6*M),now+6*M);o.a.s.leave(now+10*M);o.y.deaf=false;o.b.tick(now+12*M);all(o,6,'ready',now+12.1*M)}
 // 하는 중에 적은 것을 다른 창이 들어도 되받아 적지 않는다
 {const o=pair();o.a.s.note(b=>b.put('cup',null,now+3*M),now+3*M);for(let k=1;k<9;k++){const text=o.d.all[BOOK];for(const w of [o.b,o.a])w.hear(text,now+3*M+k*700);assert.equal(o.d.all[BOOK],text)}}
 // 같은 때, 읽지 못한 채 새로 연 창에서 따로 시작했다
 {const o=pair();o.a.s.leave(now+10*M);const y=o.d.to();y.deaf=true;const c=opened(y,now+5*M);c.do(t=>t.start('focus',now+5*M,99),now+5*M);y.deaf=false;c.tick(now+8*M);for(const w of [c,opened(o.d.to(),now+8*M)]){assert.equal(w.s.book.coins,10);assert.equal(w.t.id,99);assert.equal(w.t.phase,'active')}}
});
test('다른 일에 내준 집중은 모르고 고친 창에서도 되살아나지 않고, 떠날 때는 밀린 것을 다시 적는다',()=>{
 // 막힌 채 6분에 새로 시작해 7분에 이어졌다. 그것을 모르는 창이 막힌 채 10분에 멈췄다
 {const d=doors(),x=d.to(),a=opened(x);a.do(t=>t.start('focus',now,now));const y=d.to();y.deaf=true;const b=opened(y,now+6*M);b.do(t=>t.start('focus',now+6*M,77),now+6*M);y.deaf=false;b.tick(now+9*M);x.deaf=true;a.do(t=>t.toggle(now+10*M),now+10*M);x.deaf=false;a.tick(now+13*M);
  for(const w of [a,b,opened(d.to(),now+14*M)]){w.hear(d.all[BOOK],now+14*M);assert.equal(w.t.phase,'active');assert.equal(w.t.id,77)}b.tick(now+31*M);for(const w of [b,opened(d.to(),now+32*M)])assert.equal(w.s.book.coins,39)}
 // 그만둔 것을 적지 못했는데 곧바로 창을 닫았다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,now));d.full=true;a.do(t=>t.quit(now+7*M),now+7*M);d.full=false;a.s.leave(now+7*M+500);const w=opened(d,now+60*M);w.tick(now+60*M);assert.equal(w.s.book.coins,7);assert.equal(w.t.phase,'ready')}
 // 시계의 단계나 남은 시간만 깨졌으면 장부를 따른다
 for(const hurt of [{phase:'done'},{phase:'paused'},{left:1},{end:now+2}]){const d=drawer();opened(d).do(t=>t.start('focus',now,now));const raw=JSON.parse(d.all[BOOK]);Object.assign(raw.clock,hurt);d.all[BOOK]=JSON.stringify(raw);const w=opened(d,now+M);w.tick(now+M);assert.equal(w.s.book.coins,0,JSON.stringify(hurt));assert.equal(w.t.phase,'active');assert.equal(w.t.left,24*M)}
});
test('읽지 못하는 창이 알림만 들은 집중을 섣불리 끝내지 않고, 복구한 때와 상관없이 그만둔 만큼이 같다',()=>{
 // 6분 사이로 따로 시작한 두 집중. 하나는 읽지 못한 채 다른 창의 10분 알림을 들었다
 {const d=doors(),y=d.to(),a=opened(d.to());y.deaf=true;const b=opened(y);a.do(t=>t.start('focus',now,now));b.do(t=>t.start('focus',now+6*M,now+6*M),now+6*M);a.s.leave(now+10*M);b.hear(d.all[BOOK],now+10*M);b.tick(now+11*M);
  a.tick(now+25*M);b.tick(now+31*M);y.deaf=false;b.tick(now+34*M);for(const w of [a,b,opened(d.to(),now+35*M)]){w.hear(d.all[BOOK],now+35*M);assert.equal(w.s.book.coins,60)}}
 // 막힌 채 6분에 멈춘 것을 알림으로 되찾은 뒤, 다시 막힌 채 그만뒀다
 {const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,now));const b=opened(y);y.deaf=true;b.do(t=>t.toggle(now+6*M),now+6*M);y.deaf=false;a.s.note(x=>x.put('cup',null),now+6.5*M);b.hear(d.all[BOOK],now+6.6*M);y.deaf=true;b.do(t=>t.quit(now+8*M),now+8*M);y.deaf=false;b.tick(now+9*M);
  for(const w of [a,b]){w.hear(d.all[BOOK],now+9.1*M);assert.equal(w.t.phase,'ready');assert.equal(w.s.book.coins,6)}}
 // 10분까지 적힌 뒤 시각을 4분으로 되돌리고 그만뒀다. 언제 복구해도 10분이다. 되돌리지 않았으면 더 센 것은 모르고 센 것이다
 for(const later of [5,9,10.5,14,40]){const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,now));const b=opened(y);a.s.leave(now+10*M);y.deaf=true;b.do(t=>t.quit(now+4*M),now+4*M);y.deaf=false;b.wait(9000);b.tick(now+later*M);
  assert.equal(b.s.book.coins,10,later);assert.equal(b.t.phase,'ready')}
});
test('막힌 창에서 한 일과 다른 창에서 한 일이 뒤섞이고 시각까지 되돌아가도, 실제로 먼저 한 일을 따라 한 만큼만 센다',()=>{
 let tried=0;
 for(let seed=0;seed<4000;seed++){
  const dice=seeded(seed),d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,5));const b=opened(y),pick=n=>Math.floor(dice()*n);
  // 실제로 흐른 때(분)마다 할 일. A 는 멀쩡하고, B 는 막힌 채 한 가지를 한 뒤 나중에 풀린다
  const plan=[],at=()=>.5+dice()*33,act=at(),free=act+dice()*12,turn=dice()<.5?at():99,back=1+dice()*50;
  for(let k=pick(4);k--;)plan.push([at(),'a']);plan.push([act,'b'],[free,'free']);if(turn<99)plan.push([turn,'turn']);for(let m=1;m<48;m++)plan.push([m+.01,'tick']);plan.sort((a,b)=>a[0]-b[0]);
  let shift=0,skip=false;const wall=m=>now+Math.round((m-shift)*M),say=()=>JSON.stringify([seed,plan.filter(p=>p[1]!=='tick'),back]);
  // 정답: A 와 B 가 저마다 아는 집중의 상태. left 는 mark 에 남아 있던 분이다
  const start=()=>({on:true,left:25,mark:0,end:null}),rest=(w,m)=>w.on?Math.max(0,w.left-(m-w.mark)):w.left;let A=start(),B=null,news=0;y.deaf=true;
  const step=(w,what,m)=>{const left=rest(w,m);if(what==='quit'||what==='break')return {...w,on:false,left,mark:m,end:m};return {on:!w.on,left,mark:m,end:null}};
  for(const [m,what] of plan){
   if(what==='turn')shift=back;
   // 시각을 되돌려도 실제 시간은 그대로 흐른다
   d.time.wall=wall(m);d.time.real=m*M;
   if(what==='a'){
    if(A.end!==null||A.on&&!rest(A,m))continue;const how=['toggle','toggle','quit','break'][pick(4)],n=wall(m);
    if(!a.do(t=>how==='toggle'?t.toggle(n):how==='quit'?t.quit(n):t.start('break',n),n)){assert.fail('A '+say())}
    A=step(A,how,m);if(!B)news++;else if(B!=='void')B.later=true;
   }
   if(what==='b'){
    if(m>=24.98){skip=true;break}const how=['toggle','quit'][pick(2)],n=wall(m);assert.ok(b.do(t=>t[how](n),n),'B '+say());
    // A 가 먼저 한 일이 있으면 B 가 한 일은 없던 것이다
    B=news?'void':{...step(start(),how,m)};
   }
   if(what==='free')y.deaf=false;
   if(what==='tick'){a.tick(wall(m));b.tick(wall(m));if(!y.deaf)for(const w of [a,b])w.hear(d.all[BOOK],wall(m))}
   if(what==='free'){a.tick(wall(m));d.time.real+=2100;b.tick(wall(m));a.hear(d.all[BOOK],wall(m));b.hear(d.all[BOOK],wall(m));
    let want=A;if(B!=='void'){
     // B 가 먼저 그만뒀으면 그때로 끝이다. 멈췄으면 A 가 그 뒤에 한 일 가운데 마지막 것을 따르되, 놓은 때에는 마지막으로 한 일의 상태를 본다
     if(B.end!==null)want=B;else if(!B.later)want=B;else skip=true}
    if(skip)break;tried++;
    const f=()=>a.s.book.log[0],done=want.end!==null||want.on&&!rest(want,m),min=Math.floor(25-rest(want,m)+1e-3);
    for(const w of [a,b,opened(d.to(),wall(m))]){
     const f=w.s.book.log.find(f=>f.id===5);assert.equal(!!f,done,'끝 '+say());
     if(done)assert.ok(Math.abs(f.min-min)<=(Math.abs(25-rest(want,m)-Math.round(25-rest(want,m)))<.02?1:0),'분 '+f.min+' '+min+' '+say());
     else{assert.equal(w.t.phase,want.on?'active':'paused',say());assert.ok(Math.abs(w.t.left/M-rest(want,m))<.03,'남은 '+w.t.left/M+' '+rest(want,m)+' '+say())}
    }
    break}
  }
 }
 assert.ok(tried>2000,tried);
});
test('먼저 그만둔 것은 뒤늦게 읽어도 지키고, 복구한 뒤 무엇을 먼저 하든 한 만큼이 같다',()=>{
 // 막힌 창에서 6분에 그만뒀고, 그것을 모르는 창은 15분에 그만두거나 25분을 채웠다
 for(const later of [15,25]){
  const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,1));const b=opened(y);y.deaf=true;
  b.do(t=>t.quit(now+6*M),now+6*M);if(later<25)a.do(t=>t.quit(now+15*M),now+15*M);else a.tick(now+25*M);
  y.deaf=false;b.wait(2100);b.tick(now+26*M);a.hear(d.all[BOOK]);assert.equal(b.s.book.coins,6,later);assert.equal(a.s.book.coins,6,later)}
 // 처음부터 막힌 창이 6분에 시작해 8분에 멈췄다. 풀린 뒤 물건을 먼저 옮기든 시계가 먼저 돌든 같다
 const got=['note','tick'].map(first=>{
  const d=doors(),y=d.to(),a=opened(d.to());a.do(t=>t.start('focus',now,1));y.deaf=true;const b=opened(y,now+6*M);b.do(t=>t.start('focus',now+6*M,2));b.do(t=>t.toggle(now+8*M),now+8*M);
  y.deaf=false;b.wait(2100);if(first==='note')b.s.note(()=>0,now+10*M);else b.tick(now+10*M);
  for(const w of [a,b])w.hear(d.all[BOOK],now+10*M);a.tick(now+35*M);b.tick(now+35*M);return [a,b].map(w=>[w.t.phase,w.s.book.coins])});
 assert.deepEqual(got[0],got[1]);assert.equal(got[0][0][1],10);
});
test('끝까지 채운 날은 나중에 시각을 되돌려 마치거나 쉬어도 바뀌지 않는다',()=>{
 const at=new Date(2026,11,16,0,5).getTime(),from=at-25*M;
 for(const how of ['finish','break']){const d=drawer(),a=opened(d,from);a.do(t=>t.start('focus',from,1),from);a.tick(at);const back=at-10*M;a.do(t=>how==='break'?t.start('break',back):t.quit(back),back);
  for(const w of [a,opened(d,back)]){assert.equal(w.s.book.today(at),25,how);assert.equal(w.s.book.today(back),0,how);assert.equal(w.s.book.coins,30)}}
});
test('막힌 창에서 고른 자리에 다른 창의 물건이 있었으면, 밀려난 물건을 한 번만 알린다',()=>{
 const d=drawer(),a=opened(d);a.s.note(b=>b.put('glasses',null,now),now);const b=opened(d,now+1);
 a.s.note(o=>o.put('note','specs',now+M),now+M);d.off=true;b.s.note(o=>o.put('cup','specs',now+2*M),now+2*M);assert.deepEqual(names(b),[]);
 d.off=false;b.wait(3000);b.tick(now+3*M);assert.equal(b.s.book.at('specs').id,'cup');assert.equal(b.s.book.has('note').slot,null);assert.deepEqual(names(b),['note']);
 // 물건이 밀린 창도 저장 소식을 들으면 알게 된다
 a.hear(d.all[BOOK],now+3*M);assert.deepEqual(names(a),['note']);
 // 화면이 알리고 비운 뒤에는 다시 알리지 않고, 새로 연 창이나 손으로 넣어 둔 물건도 알리지 않는다
 b.s.bumped.clear();b.s.note(o=>o.put('cup',null,now+4*M),now+4*M);b.tick(now+5*M);b.hear(d.all[BOOK],now+5*M);assert.deepEqual(names(b),[]);assert.deepEqual(names(opened(d,now+6*M)),[])
});
test('여러 창이 어떤 차례로 놓고 넣고 듣더라도, 손으로 넣은 것이 아닌데 서랍에 있는 물건만 모든 창이 알린다',()=>{
 const spots=['tea','specs','note'],ids=['cup','glasses','note'];let shown=0,stowed=0;
 for(let seed=1;seed<=400;seed++){
  let s=seed*7919;const r=n=>{s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x9e3779b9|0;return ((s^s>>>13)>>>0)%n},d=drawer(),w=[opened(d)],mail=[[],[],[]];d.off=seed%2>0;w.push(opened(d,now+1),opened(d,now+2));d.off=false;
  // 물건마다 마지막으로 손으로 한 일의 때(놓은 것이면 +, 넣은 것이면 -)
  const hands={};let t=now+M;
  const write=(k,fn)=>{const was=d.all[BOOK];fn();if(d.all[BOOK]!==was)for(const i of [0,1,2])if(i!==k)mail[i].push(d.all[BOOK])};
  const hear=(k,i)=>{const [text]=mail[k].splice(i,1);write(k,()=>w[k].hear(text,t))};
  for(let n=0;n<14;n++){
   const k=r(3),v=w[k];t+=1+r(900);
   if(r(3)&&mail[k].length){hear(k,r(mail[k].length));continue}
   const block=r(4);d.off=block===0;d.full=block===1;const id=ids[r(3)],slot=r(3)?spots[r(3)]:null;
   write(k,()=>v.s.note(b=>{const before=b.toJSON().owned.map(o=>({...o}));b.put(id,slot,t);for(const o of b.toJSON().owned){const q=before.find(q=>q.id===o.id);if((o.out??-1)<0&&o.when!==q.when)if(o.when>Math.abs(hands[o.id]??0))hands[o.id]=o.slot?o.when:-o.when}},t));d.off=d.full=false;
  }
  // 막혔던 것을 다시 적고, 남은 알림을 아무 차례로나 모두 듣는다
  for(let n=0;n<60;n++){t+=3000;for(const k of [0,1,2]){w[k].wait(3000);write(k,()=>w[k].tick(t));while(mail[k].length)hear(k,r(mail[k].length))}if(!mail.some(m=>m.length)&&!w.some(v=>v.s.owing))break}
  const want=ids.filter(id=>hands[id]>0&&!w[0].s.book.has(id).slot).sort();shown+=want.length;stowed+=ids.filter(id=>hands[id]<0).length;
  for(const v of w){assert.ok(v.s.book.same(w[0].s.book),'장부 '+seed);assert.deepEqual(names(v).sort(),want,'씨앗 '+seed)}
 }
 assert.ok(shown>40&&stowed>40,shown+' '+stowed);
});
test('밀려난 물건을 어느 창에서든 한 번 다시 놓으면, 바로 넣었거나 알림이 늦게 와도 밀려났다고 하지 않는다',()=>{
 // 노트가 밀려난 것을 두 창이 모두 안 다음, a 에서 노트를 다시 놓았다가 넣는다
 const setup=()=>{const d=drawer(),a=opened(d);a.s.note(b=>b.put('glasses',null,now),now);const b=opened(d,now+1);d.off=true;b.s.note(o=>o.put('cup','specs',now+2*M),now+2*M);d.off=false;a.s.note(o=>o.put('note','specs',now+M),now+2*M);b.wait(3000);b.tick(now+3*M);a.hear(d.all[BOOK],now+3*M);assert.deepEqual(names(b),['note']);assert.deepEqual(names(a),['note']);return {d,a,b}};
 for(const how of ['잇달아','늦게','먼저 읽음','적지 못함']){
  const {d,a,b}=setup(),at=now+4*M;if(how==='적지 못함')d.full=true;
  a.s.note(o=>assert.ok(o.put('note','note',at)),at);const first=d.all[BOOK];if(how==='잇달아')b.hear(first,at);assert.deepEqual(names(a),[],how);
  a.s.note(o=>o.put('note',null,at+130),at+130);assert.deepEqual(names(a),[],how);if(how==='적지 못함')continue;
  // 늦게 오면 저장된 글은 이미 넣은 뒤다. 알림보다 먼저 저장된 글을 읽었어도 마찬가지다
  if(how==='먼저 읽음')b.s.note(()=>{},at+140);b.hear(first,at+150);b.hear(d.all[BOOK],at+150);assert.equal(b.s.book.has('note').slot,null);assert.deepEqual(names(b),[],how)
 }
 // 다시 놓은 것은 적지 못하고 넣은 것만 적혔어도, 손으로 넣은 것이면 안다
 {const {d,a,b}=setup();d.full=true;b.s.note(o=>o.put('note','note',now+4*M),now+4*M);d.full=false;b.s.note(o=>o.put('note',null,now+4*M+130),now+4*M+130);a.hear(d.all[BOOK],now+4*M+130);assert.deepEqual(names(a),[])}
 // 알린 뒤에 밀리기 전의 글이 늦게 와도 다시 알리지 않는다
 {const {a}=setup(),e=opened(drawer());e.s.note(b=>b.put('glasses',null,now),now);e.s.note(b=>b.put('note','specs',now+M),now+M);a.s.bumped.clear();a.hear(JSON.stringify(e.s.book),now+4*M);assert.deepEqual(names(a),[])}
 // 자리를 차지한 물건이 떠났다가 다시 와서 또 밀렸으면, 옮긴 적이 없어도 새로 알린다
 {const d=drawer(),a=opened(d);a.s.note(b=>b.put('glasses',null,now),now);const b=opened(d,now+1);d.off=true;a.s.note(o=>o.put('note','specs',now+M),now+M);d.off=false;
  b.s.note(o=>o.put('cup','specs',now+2*M),now+2*M);d.full=true;a.hear(d.all[BOOK],now+2*M);assert.deepEqual(names(a),['note']);const one=a.s.bumped.get('note');d.full=false;
  b.s.note(o=>o.put('cup','tea',now+3*M),now+3*M);d.full=true;a.hear(d.all[BOOK],now+3*M);assert.equal(a.s.book.has('note').slot,'specs');d.full=false;b.s.note(o=>o.put('cup','specs',now+4*M),now+4*M);d.full=true;a.hear(d.all[BOOK],now+4*M);
  assert.deepEqual(names(a),['note']);assert.notEqual(a.s.bumped.get('note'),one)}
 // 차지한 물건을 같은 자리에 다시 고른 글과 그 뒤에 치운 글이 잇달아 와도, 저절로 상자에 적힌 것을 손으로 넣은 것으로 보지 않는다
 {const c=(...l)=>{const e=opened(drawer());for(const [id,slot,at] of l)e.s.note(b=>b.put(id,slot,at),at);return e},text=e=>JSON.stringify(e.s.book);
  const d=drawer(),a=opened(d),first=c(['glasses',null,now],['cup','specs',now+2*M]),second=c(['glasses',null,now],['cup','specs',now+2*M],['cup','specs',now+3*M]);
  a.s.note(b=>b.put('glasses',null,now),now);a.s.note(b=>b.put('note','specs',now+M),now+M);a.hear(text(first),now+3*M);assert.deepEqual(names(a),['note']);
  const e=opened(d,now+3*M);d.off=true;e.s.note(()=>{},now+3*M);d.off=false;const f=drawer(),g=opened(f);g.s.book.join(e.s.book);g.s.book.join(second.s.book);g.s.note(o=>o.put('cup','tea',now+4*M),now+4*M);d.all[BOOK]=f.all[BOOK];a.hear(text(second),now+4*M);assert.equal(a.s.book.has('note').slot,null);assert.deepEqual(names(a),['note'])}
 // 서랍에 있던 두 물건을 두 창에서 같은 빈자리에 놓았고, 이긴 창이 진 물건을 놓았다는 글보다 합쳐진 장부를 먼저 읽는다
 {const d=drawer(),a=opened(d);for(const id of ['glasses','note','cup'])a.s.note(b=>b.put(id,null,now),now);const b=opened(d,now+1),box=d.all[BOOK];a.s.note(o=>o.put('note','specs',now+M),now+M);const placed=d.all[BOOK];d.all[BOOK]=box;b.s.note(o=>o.put('cup','specs',now+2*M),now+2*M);
  a.hear(d.all[BOOK],now+2*M);b.s.note(()=>{},now+2*M);b.hear(placed,now+2*M);assert.equal(b.s.book.has('note').slot,null);assert.deepEqual(names(b),['note']);assert.deepEqual(names(a),['note'])}
 // 충돌을 모르던 창이 차지한 자리를 다시 골랐고, 합친 뒤 그 물건을 옮긴 장부를 다시 고른 글보다 먼저 읽어도 안내가 남는다
 {const {d,a,b}=setup(),old=opened(drawer());old.s.note(b=>b.put('glasses',null,now),now);old.s.note(b=>b.put('cup','specs',now+2*M),now+2*M);old.s.note(b=>b.put('cup','specs',now+4*M),now+4*M);const again=JSON.stringify(old.s.book);
  old.s.book.join(a.s.book);old.s.note(b=>b.put('cup','tea',now+5*M),now+5*M);d.all[BOOK]=JSON.stringify(old.s.book);a.s.note(()=>{},now+5*M);assert.deepEqual(names(a),['note']);a.hear(again,now+5*M);assert.equal(a.s.book.has('note').slot,null);assert.deepEqual(names(a),['note'])}
 // 한 창에서 손으로 넣은 것을 모르는 창이 저절로 밀린 것으로 적어도, 손으로 넣은 것으로 안다
 {const {d,a,b}=setup();b.s.note(o=>o.put('note','note',now+4*M),now+4*M);const c=opened(drawer());c.s.book.join(a.s.book);b.s.note(o=>o.put('note',null,now+5*M),now+5*M);c.s.note(o=>o.put('cup','specs',now+6*M),now+6*M);c.s.note(o=>o.put('cup','tea',now+7*M),now+7*M);
  assert.ok(c.s.book.has('note').out>0);a.hear(d.all[BOOK],now+7*M);a.hear(JSON.stringify(c.s.book),now+7*M);assert.deepEqual(names(a),[]);b.hear(JSON.stringify(c.s.book),now+7*M);assert.deepEqual(names(b),[])}
 // 저장된 것을 읽지 못한 채 연 창에서 놓은 물건이, 그사이 다른 창이 놓은 물건을 처음 합칠 때 밀어내도 알린다. 그 전부터 밀려 있던 것은 알리지 않는다
 for(const old of [false,true]){const d=drawer(),a=opened(d),far=opened(drawer()).s.book;
  if(old){a.s.note(b=>b.put('glasses',null,now),now);a.s.note(b=>b.put('note','specs',now+1),now+1);far.put('glasses',null,now);far.put('cup','specs',now+2);a.s.book.join(far);a.s.note(()=>{},now+3)}
  d.off=true;const b=opened(d,now+M);d.off=false;a.s.note(o=>assert.ok(o.put('vase','sill',now+2*M)),now+2*M);d.off=true;b.s.note(o=>assert.ok(o.put('pilea','sill',now+3*M)),now+3*M);assert.deepEqual(names(b),[]);d.off=false;
  b.wait(3000);b.tick(now+4*M);assert.ok(!b.s.owing);assert.equal(b.s.book.at('sill').id,'pilea');assert.equal(b.s.book.has('vase').slot,null);if(old)assert.equal(b.s.book.has('note').slot,null);assert.deepEqual(names(b),['vase'])}
 // 옮긴 때를 적지 않던 예전 장부(when 이 없음)의 물건이 밀려도 두 창 모두 알린다. 차지한 물건이 떠나 저절로 상자에 적힌 뒤에도 남는다
 for(const leave of [false,true]){const d=drawer();d.all[BOOK]=JSON.stringify({log:[{id:1,end:now-M,min:100,goal:100,coins:105}],owned:[{id:'yarn',got:5,paid:60,slot:'sill'}]});const a=opened(d);assert.equal(a.s.book.at('sill').id,'yarn');
  d.off=true;const b=opened(d,now+M);b.s.note(o=>assert.ok(o.put('vase','sill',now+2*M)),now+2*M);d.off=false;b.wait(3000);b.tick(now+3*M);a.hear(d.all[BOOK],now+3*M);assert.equal(a.s.book.has('yarn').slot,null);assert.deepEqual(names(a),['yarn']);assert.deepEqual(names(b),['yarn']);
  if(leave){b.s.note(o=>o.put('vase','bloom',now+4*M),now+4*M);a.hear(d.all[BOOK],now+4*M);assert.deepEqual(names(a),['yarn']);assert.equal(a.s.book.has('yarn').slot,null);b.s.note(o=>{o.put('yarn','right',now+5*M);o.put('yarn',null,now+6*M)},now+6*M);a.hear(d.all[BOOK],now+6*M);assert.deepEqual(names(a),[]);assert.deepEqual(names(b),[])}}
 // 읽지 못한 채 연 뒤 컴퓨터의 시각을 되돌려도, 그 뒤에 겹친 것을 열기 전의 일로 보지 않는다
 {const d=drawer(),at=now+60*M,a=opened(d,at);d.off=true;const b=opened(d,at+1000);d.off=false;const back=ms=>{d.time.wall=at-60*M+ms;d.time.real+=1000;return d.time.wall};
  const c=opened(d,back(5000));d.off=true;b.tick(back(6000));d.off=false;a.s.note(o=>assert.ok(o.put('vase','sill',back(7000))),back(7000));const one=d.all[BOOK];d.all[BOOK]=JSON.stringify(opened(drawer()).s.book);c.s.book.join(opened(drawer()).s.book);c.s.note(o=>assert.ok(o.put('pilea','sill',back(9000))),back(9000));c.hear(one,back(9500));
  b.wait(3000);b.tick(back(10000));assert.equal(b.s.book.at('sill').id,'pilea');assert.deepEqual(names(b),['vase'])}
 // 읽지 못한 채 연 뒤 시각을 되돌려도 열기 전에 겹친 것은 알리지 않고, 되돌린 동안 겹친 것은 시각을 도로 맞춘 뒤 읽어도 알린다
 for(const during of [false,true]){const d=drawer(),at=now+600*M,set=(wall,ms=1000)=>{d.time.wall=wall;d.time.real+=ms;return wall};
  const clash=t=>{const a=opened(drawer(),t).s.book,b=opened(drawer(),t).s.book;assert.ok(a.put('vase','sill',t+1000));assert.ok(b.put('pilea','sill',t+2000));a.join(b);d.all[BOOK]=JSON.stringify(a)};
  if(!during)clash(at-5*M);d.off=true;const b=opened(d,set(at));b.tick(set(at+1000));b.tick(set(at-60*M));if(during)clash(at-60*M+1000);b.tick(set(at-60*M+5000,5000));
  if(during)b.tick(set(at+8000));d.off=false;b.wait(3000);b.tick(set(d.time.wall+4000,1000));assert.ok(!b.s.owing);assert.equal(b.s.book.at('sill').id,'pilea');assert.deepEqual(names(b),during?['vase']:[])}
 // 자리가 겹친 뒤 시각을 되돌리고 연 창에서는 그 일이 앞날로 적혀 있어도 열기 전의 일이다
 {const d=drawer(),at=now+600*M,a=opened(d,at),b=opened(drawer(),at).s.book;assert.ok(b.put('pilea','sill',at+2000));a.s.note(o=>{assert.ok(o.put('vase','sill',at+1000));o.join(b)},at+3000);assert.deepEqual(names(a),['vase']);
  d.time.wall=at-60*M;d.off=true;const late=opened(d);d.off=false;late.wait(3000);d.time.wall+=3000;late.tick(d.time.wall);assert.ok(!late.s.owing);assert.equal(late.s.book.at('sill').id,'pilea');assert.deepEqual(names(late),[])}
 // 읽지 못한 채 집중을 시작한 뒤 장부를 합치는 데 오래 걸려도, 그 시간을 시각이 되돌아간 것으로 보아 더 센 것으로 치지 않는다
 {const d=drawer(),box={getItem:k=>d.getItem(k),setItem:(k,v)=>d.setItem(k,v)};d.off=true;const t=new Timer();let wall=now,real=0;const s=new Store(()=>box,t,()=>real),pass=ms=>{wall+=ms;real+=ms};
  s.open(wall);s.turn(()=>t.start('focus',wall,25),undefined,wall);const {read}=Book;Book.read=text=>{const b=read.call(Book,text);real+=1500;return b};
  try{pass(4*M+59500);d.off=false;s.turn(()=>t.quit(wall),undefined,wall)}finally{Book.read=read}
  assert.ok(!s.owing);assert.equal(s.book.coins,0)}
 // 시각을 되돌려 손으로 넣은 때와 저절로 상자에 적힌 때가 같아져도, 손으로 넣은 것은 알리지 않는다
 {const d=drawer(),at=now+600*M,a=opened(d,at),b=opened(d,at),far=opened(drawer(),at).s.book;assert.ok(far.put('pilea','sill',at+2000));a.s.note(o=>{assert.ok(o.put('vase','sill',at+1000));o.join(far)},at+3000);b.hear(d.all[BOOK],at+3000);assert.deepEqual(names(a),['vase']);assert.deepEqual(names(b),['vase']);
  d.time.wall=at-60*M;d.off=true;a.s.note(o=>o.put('vase',null,d.time.wall),d.time.wall);d.off=false;assert.deepEqual(names(a),[]);b.s.note(o=>o.put('pilea','pot',d.time.wall),d.time.wall);
  assert.equal(a.s.book.has('vase').when,b.s.book.has('vase').when);a.wait(3000);d.time.wall+=3000;a.tick(d.time.wall);b.hear(d.all[BOOK],d.time.wall);assert.ok(!a.s.owing);assert.deepEqual(names(a),[]);assert.deepEqual(names(b),[])}
 // 산 물건이 곧바로 상자에 들어가도 손으로 넣은 것으로 적어, 때가 같은 밀림과 어떤 차례로 합쳐도 같다
 {const b=Book.read(JSON.stringify({log:[{id:1,end:now-M,min:100,goal:100,coins:105}],owned:[]}));assert.ok(b.buy('yarn',now));assert.equal(b.has('yarn').out,-1-now);
  const of=(when,out)=>Book.read(JSON.stringify({log:[],owned:[{id:'yarn',got:5,paid:60,slot:null,when,out}]})),all=[[201,-202],[201,100],[251,100]].map(o=>of(...o)),end=[];
  for(const [i,j,k] of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){const c=new Book();for(const n of [i,j,k])c.join(all[n]);const {when,out}=c.has('yarn');end.push(when+' '+out)}assert.deepEqual([...new Set(end)],['251 -202'])}
 // 예전 판이 이 창에 없는 때의 줄에서 out 을 빼고 다시 적어도, 전에 본 줄이면 알리던 것이 이어진다
 {const row=(when,out)=>({id:'vase',got:0,paid:0,slot:null,when,...out===undefined?{}:{out}}),text=(...o)=>JSON.stringify({log:[],owned:o}),d=drawer(),a=opened(d);a.hear(text(row(201,100)),now);a.hear(text(row(251,100)),now+1);const mark=a.s.bumped.get('vase');assert.ok(mark);
  a.hear(text(row(201)),now+2);assert.equal(a.s.bumped.get('vase'),mark);assert.equal(a.s.book.has('vase').out,100);a.hear(text(row(300)),now+3);assert.deepEqual(names(a),[]);
  // 한 번도 본 적 없는 줄에서 빠졌어도, 넣었다고 짐작해 알리던 것을 지우지 않는다
  const e=drawer(),b=opened(e);b.hear(text(row(251,110)),now);const kept=b.s.bumped.get('vase');assert.ok(kept);b.hear(text(row(201)),now+1);assert.equal(b.s.bumped.get('vase'),kept);b.hear(text(row(201,100)),now+2);assert.equal(b.s.bumped.get('vase'),kept);assert.equal(b.s.book.has('vase').out,110);
  // 손으로 넣은 뒤의 줄에서 빠졌다가 늦게 와도, 앞서 손으로 넣은 것을 잊지 않는다
  for(const l of [[[200,-201],[300],[300,100]],[[300],[200,-201],[300,100]],[[300,100],[300],[200,-201]]]){const w=opened(drawer());l.forEach((o,i)=>w.hear(text(row(...o)),now+i));assert.deepEqual(names(w),[]);assert.equal(w.s.book.has('vase').out,-201)}}
 // 상자에 넣은 때보다 나중에 손으로 했다고 적힌 것은 깨진 것이다
 for(const [out,left] of [[200,200],[201,undefined],[-201,-201],[-202,undefined]])assert.equal(Book.read(JSON.stringify({log:[],owned:[{id:'vase',got:0,paid:0,slot:null,when:200,out}]})).has('vase').out,left);
 // 어느 자리가 어떤 값으로 깨져도 앱을 열 수 있고, 멀쩡한 집중의 코인은 남는다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));a.do(t=>t.quit(now+6*M),now+6*M);a.s.note(b=>b.put('vase',null,now+6*M),now+6*M);a.do(t=>t.start('focus',now+7*M,25),now+7*M);
  const good=d.all[BOOK],odd=[{toString:null},{valueOf:null,toString:null},[],[null],null,'x',-1,1e99,true,{}],paths=[],walk=(o,p)=>{for(const k of Object.keys(o)){paths.push([...p,k]);if(o[k]&&typeof o[k]==='object')walk(o[k],[...p,k])}};walk(JSON.parse(good),[]);assert.ok(paths.length>60);
  for(const p of paths)for(const v of odd){const o=JSON.parse(good);let at=o;for(const k of p.slice(0,-1))at=at[k];at[p.at(-1)]=v;const e=drawer();e.all[BOOK]=JSON.stringify(o);let w;assert.doesNotThrow(()=>{w=opened(e,now+8*M);w.tick(now+9*M);w.hear(JSON.stringify(o),now+9*M)},p.join('.')+' '+JSON.stringify(v));if(p[0]==='owned')assert.equal(w.s.book.coins,6,p.join('.')+' '+JSON.stringify(v))}}
 // out 을 모르는 예전 판의 창이 함께 열려 그것을 빼고 다시 적어도, 알리던 것은 그 안내 그대로 이어지고 손으로 넣은 것은 알리지 않는다
 {const d=drawer(),a=opened(d),b=opened(drawer()).s.book;assert.ok(b.put('pilea','sill',now+2*M));a.s.note(o=>{assert.ok(o.put('vase','sill',now+M));o.join(b)},now+3*M);const mark=a.s.bumped.get('vase');assert.ok(mark);
  a.s.note(o=>o.put('pilea','pot',now+4*M),now+4*M);assert.ok(a.s.book.has('vase').out);
  const old=JSON.parse(d.all[BOOK]);for(const o of old.owned){delete o.out;if(o.id==='cup'){o.slot=null;o.when=now+5*M}}d.all[BOOK]=JSON.stringify(old);a.hear(d.all[BOOK],now+5*M);
  assert.equal(a.s.bumped.get('vase'),mark);assert.deepEqual(names(a),['vase']);assert.equal(a.s.book.has('cup').slot,null);assert.ok(a.s.book.has('vase').out);
  a.s.note(o=>{o.put('vase','bloom',now+6*M);o.put('vase',null,now+7*M)},now+7*M);assert.deepEqual(names(a),[])}
 // 다른 물건을 옮겨 밀려난 것이 상자에 있던 것으로 적히거나, 밀리기 전의 글이 늦게 와도 알리는 것은 그대로다
 {const {d,a,b}=setup(),old=opened(drawer()).s.book;b.hear(JSON.stringify(old),now+4*M);b.s.note(o=>assert.ok(o.put('cup','tea',now+5*M)),now+5*M);a.hear(d.all[BOOK],now+5*M);assert.deepEqual(names(b),['note']);assert.deepEqual(names(a),['note'])}
});
test('저장이 한 번 되고 나서 다시 밀린 것은 앞의 밀림과 구별된다',()=>{
 // 읽기가 막힌 창에서 그만둔 집중을 다른 창이 저장했으면, 다른 물건의 저장이 밀려 있어도 그만둔 것은 저장된 것이다. 저장된 글을 읽어 볼 때까지 다시 해 보는 것은 그대로다
 for(const more of [false,true]){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));a.do(t=>t.toggle(now+6*M),now+6*M);const b=opened(d);
  d.off=true;a.do(t=>t.quit(now+7*M),now+7*M);if(more)a.s.note(o=>o.put('glasses',null,now+7*M),now+7*M);assert.ok(a.s.owing);const {id}=b.t;assert.ok(!a.s.freed(id));d.off=false;b.do(t=>t.quit(now+7*M),now+7*M);
  d.off=true;a.hear(d.all[BOOK],now+7*M);assert.ok(a.s.owing);assert.ok(a.s.freed(id));assert.equal(a.s.book.coins,6);d.off=false;a.wait(3000);a.tick(now+8*M);assert.ok(!a.s.owing);assert.equal(a.s.book.has('glasses').slot,more?null:'specs')}
 // 밀린 것이 센 시간뿐이어도 적는다. 늦게 온 알림의 글과 장부가 같다고 그치지 않는다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));const b=opened(d);b.tick(now+4.9*M);b.s.leave(now+4.9*M);const text=d.all[BOOK];a.tick(now+5*M);d.deaf=true;a.s.leave(now+5*M);assert.ok(a.s.owing);d.deaf=false;
  a.hear(text,now+5*M);assert.ok(a.s.owing);a.wait(3000);a.tick(now+5*M+3000);assert.ok(!a.s.owing);const at=now-55*M,c=opened(d,at);c.do(t=>t.quit(at),at);assert.equal(c.s.book.coins,5)}
 // 밀렸던 창이 알림을 듣고 읽은 글이 이 창의 것과 같으면 바로 적지 않는다. 읽은 바로 뒤에 다른 창이 그만둔 것을 덮지 않는다
 for(const rest of [true,false]){const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));if(rest)a.do(t=>t.toggle(now+6*M),now+6*M);const b=opened(d),text=d.all[BOOK];d.deaf=true;a.hear(text,now+6*M);assert.ok(a.s.owing);d.deaf=false;
  const {getItem}=d;d.getItem=k=>{const v=getItem(k);d.getItem=getItem;b.do(t=>t.quit(now+6*M),now+6*M);return v};a.hear(text,now+6*M);assert.equal(opened(d,now+30*M).s.book.coins,6)}
 // 예전 판이 out 만 빼고 다시 적은 글을 들어도 적지 않는다. 읽은 바로 뒤에 그 창이 그만둔 것을 덮지 않고, 다음에 적을 때 함께 적는다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));a.s.note(b=>b.put('cup',null,now+M),now+M);const lean=JSON.parse(d.all[BOOK]);for(const o of lean.owned)delete o.out;const text=d.all[BOOK]=JSON.stringify(lean),{puts}=d;
  a.hear(text,now+M);assert.equal(d.puts,puts);assert.equal(d.all[BOOK],text);a.s.note(b=>b.put('glasses',null,now+2*M),now+2*M);assert.equal(JSON.parse(d.all[BOOK]).owned.find(o=>o.id==='cup').out,-1-now-M)}
 // 읽기가 막힌 뒤로 센 시간도 그때까지 적는다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));const b=opened(d);b.tick(now+4.9*M);b.s.leave(now+4.9*M);const text=d.all[BOOK],at=now+5*M-100;a.tick(at);d.deaf=true;a.s.leave(at);d.deaf=false;
  a.hear(text,now+5*M+2200);a.tick(now+5*M+2200);assert.ok(!a.s.owing);const c=opened(d,now+5*M-800);c.do(t=>t.quit(now+5*M-800),now+5*M-800);assert.equal(c.s.book.coins,5)}
 // 다른 창이 저장한 것을 이 창이 덮은 뒤에 읽기가 막힌 채 그 알림을 들었다. 읽을 수 있게 되면 다시 적는다
 {const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,25));const b=opened(d),old=d.all[BOOK];a.do(t=>t.quit(now+6*M),now+6*M);const text=d.all[BOOK];d.all[BOOK]=old;
  d.off=true;b.hear(text,now+6*M);assert.ok(b.s.owing);d.off=false;b.wait(3000);b.tick(now+7*M);assert.ok(!b.s.owing);const c=opened(d,now+30*M);assert.equal(c.s.book.coins,6);assert.equal(c.t.phase,'ready')}
 const d=drawer(),a=opened(d);a.do(t=>t.start('focus',now,1));d.full=true;a.do(t=>t.quit(now+M),now+M);assert.ok(a.s.owing);const {spell}=a.s;a.wait(3000);a.tick(now+2*M);assert.equal(a.s.spell,spell);
 d.full=false;a.wait(3000);a.tick(now+3*M);assert.ok(!a.s.owing);d.full=true;a.s.note(b=>b.put('glasses',null),now+3*M+50);assert.ok(a.s.owing);assert.notEqual(a.s.spell,spell)
});
test('집중 종료 안내는 실제 지급 기준을 쓰고, 시간 선택과 가게에는 지급 안내를 반복하지 않는다',()=>{
 const code=source();
 assert.match(code,/dialog\('집중을 마칠까요\?',LEAST\+'분 이상/);
 assert.doesNotMatch(code,/1분 집중하면|분 이상 집중하면 1분에|끝까지 함께하면 /)
});
/** main.ts 의 글. 내려받을 때 줄바꿈이 CRLF 로 바뀌었어도 똑같이 찾게 한다 */
const source=()=>readFileSync('src/main.ts','utf8').replaceAll('\r\n','\n');
const piece=(from,to,names,out,w)=>{const code=source(),i=code.indexOf(from),j=code.indexOf(to,i);assert.ok(i>=0&&j>i,from);return new Function('w',`const {${names}}=w;let to=0,placing='';${stripTypeScriptTypes(code.slice(i,j))};return {${out}}`)(w)};
test('화면에 그린 뒤로 자리가 바뀌었으면, 읽기가 막 풀린 창에서도 보지 못한 물건을 밀어내지 않는다',()=>{
 const d=doors(),y=d.to(),a=opened(d.to());a.s.note(b=>b.put('glasses',null,now),now);const b=opened(y,now+1),seen=b.s.book.seats;y.deaf=true;a.s.note(o=>o.put('note','specs',now+M),now+M);
 y.deaf=false;assert.equal(b.s.note(o=>o.move('cup','specs',seen,now+2*M),now+2*M),false);assert.equal(b.s.book.at('specs').id,'note');assert.equal(b.s.book.has('cup').slot,'tea');
 assert.ok(b.s.note(o=>o.move('cup','specs',b.s.book.seats,now+3*M),now+3*M));assert.equal(b.s.book.at('specs').id,'cup');assert.equal(b.s.note(o=>o.move('cup','wall',b.s.book.seats),now+3*M),false)
});
test('자리가 겹쳤다는 안내는 뒤에 온 안내가 덮지 못하고, 볼 수 있을 때 그때의 자리를 보고 띄운다',()=>{
 const shown=[],el={hidden:true,set textContent(s){shown.push(s)}},jobs=new Map();let n=0;const run=(k=1)=>{for(;k--;){const [[id,f]]=jobs;jobs.delete(id);f()}};
 const load={visibility:'visible'},at={꽃병:'bloom'},w={q:s=>s==='#loading'?load:el,getComputedStyle:e=>e,document:{hidden:false},panel:{open:false},window:{setTimeout(f){jobs.set(++n,f);return n}},clearTimeout:k=>jobs.delete(k),thing:id=>({name:id}),store:{bumped:new Map([['노트',1],['꽃병',1]]),book:{has:id=>({slot:at[id]??null})}}};
 const {toast,moved}=piece('let firm=false','function update()','q,getComputedStyle,document,panel,window,clearTimeout,thing,store','toast,moved',w);
 // 여는 화면이 아직 보이거나, 판이 덮고 있거나, 창이 가려져 있으면 비우지 않는다
 moved();load.visibility='hidden';w.panel.open=true;moved();w.panel.open=false;w.document.hidden=true;moved();assert.equal(shown.length,0);assert.equal(w.store.bumped.size,2);
 // 기다리는 사이 맞지 않게 된 안내는 띄우지 않는다
 {const said=[],e={hidden:true,set textContent(s){said.push(s)}},wait=new Map();let k=0,right=true;const v={...w,q:s=>s==='#loading'?{}:e,getComputedStyle:()=>({visibility:'hidden'}),document:{hidden:false},window:{setTimeout(f){wait.set(++k,f);return k}},clearTimeout:i=>wait.delete(i),store:{bumped:new Map(),book:w.store.book}},t=piece('let firm=false','function update()','q,getComputedStyle,document,panel,window,clearTimeout,thing,store','toast,moved,weed',v),all=()=>{while(wait.size){const [[i,f]]=wait;wait.delete(i);f()}};
  // 밀려난 물건을 알리는 사이에 다시 맞게 되어도, 한 번 맞지 않게 된 것은 띄우지 않는다
  const step=()=>{const [[i,f]]=wait;wait.delete(i);f()},go=()=>{v.store.bumped.set('노트',1);t.moved();said.length=0;t.toast('다시',false,()=>right)};
  go();all();assert.deepEqual(said,['다시']);go();right=false;all();assert.deepEqual(said,[]);right=true;go();right=false;step();right=true;all();assert.deepEqual(said,[]);
  // 다른 창의 알림을 들을 때마다 살피므로, 0.2초 사이에 풀렸다가 다시 밀려도 버린다
  go();right=false;t.weed();right=true;all();assert.deepEqual(said,[]);assert.match(source(),/store\.heard\(e\.key,e\.newValue\);weed\(\);refresh\(\)/);
  // 기다리는 사이 달라진 것은 띄울 때의 글로 알린다
  let grown=0;go();t.toast(()=>grown+'분');grown=25;all();assert.deepEqual(said,['25분'])}
 // 판이 덮은 사이에 하나를 다시 놓으면 글에서 빼고, 모두 놓으면 판을 닫아도 더 보이지 않는다
 {const said=[],e={hidden:true,set textContent(s){said.push(s)}},wait=new Map(),seat={};let k=0;const v={...w,q:s=>s==='#loading'?{}:e,getComputedStyle:()=>({visibility:'hidden'}),document:{hidden:false},panel:{open:false},window:{setTimeout(f){wait.set(++k,f);return k}},clearTimeout:i=>wait.delete(i),store:{bumped:new Map([['노트',1],['컵',1]]),book:{has:id=>({slot:seat[id]??null})}}},t=piece('let firm=false','function update()','q,getComputedStyle,document,panel,window,clearTimeout,thing,store','toast,moved',v),step=()=>{const [[i,f]]=wait;wait.delete(i);f()};
  t.moved();step();v.panel.open=true;step();seat.노트='note';step();assert.match(said.at(-1),/^컵, 다른 곳/);assert.equal(e.hidden,false);seat.컵='tea';step();assert.equal(e.hidden,true);v.panel.open=false;assert.equal(wait.size,0);assert.equal(said.length,2);
  // 기다리던 보통 안내는 판 뒤에서 뜨지 않고, 판을 닫은 뒤에 제 시간만큼 보인다
  seat.노트=null;v.store.bumped.set('노트',1);t.moved();t.toast('저장 못 함');v.panel.open=true;step();seat.노트='note';for(let i=0;i<20;i++)step();assert.equal(e.hidden,true);assert.equal(said.length,3);
  v.panel.open=false;step();assert.equal(said.at(-1),'저장 못 함');assert.equal(e.hidden,false);for(let i=0;i<11;i++)step();assert.equal(e.hidden,false);step();assert.equal(e.hidden,true);assert.equal(wait.size,0);
  // 판이 덮은 사이 다시 놓았다가 손으로 넣어 둔 물건은, 판을 닫아도 밀려났다고 하지 않는다
  seat.노트=null;v.store.bumped.set('노트',1);v.panel.open=true;t.moved();v.store.bumped.delete('노트');v.panel.open=false;t.moved();assert.equal(said.length,4);assert.equal(e.hidden,true);
  // 알리는 사이에 0.2초보다 짧게 놓았다가 넣어도 거둔다
  v.store.bumped.set('노트',1);t.moved();assert.equal(e.hidden,false);v.panel.open=true;step();v.store.bumped.delete('노트');step();assert.equal(e.hidden,true);v.panel.open=false;said.pop();
  // 첫 안내가 거의 끝났을 때 다시 놓았다가 또 밀렸으면, 새로 밀린 것은 처음부터 따로 알린다
  {const at=said.length;v.store.bumped.set('노트',5);t.moved();for(let i=0;i<17;i++)step();v.store.bumped.set('노트',9);step();assert.equal(e.hidden,false);assert.equal(said.length,at+2);for(let i=0;i<17;i++)step();assert.equal(e.hidden,false);step();assert.equal(e.hidden,true);assert.ok(!v.store.bumped.has('노트'));assert.equal(wait.size,0);said.length=at}
  // 물건과 상관없는 꼭 보아야 하는 안내는 제 시간만큼 떠 있다
  t.toast('끝났어요',true);for(let i=0;i<17;i++)step();assert.equal(e.hidden,false);step();assert.equal(e.hidden,true);assert.equal(said.length,5)}
 // 그사이 다시 놓인 물건은 알리지 않는다
 w.document.hidden=false;toast('먼저 뜬 안내');moved();assert.match(shown[1],/^노트, 다른 곳/);
 toast('하나');toast('넣어 두었어요');assert.equal(shown.length,2);
 // 알리는 사이에 밀려난 것은 기다렸다가, 띄울 때에 아직 서랍에 있는 것만 알린다
 w.store.bumped.set('커피',1).set('안경',1);moved();assert.equal(shown.length,2);at.커피='tea';
 // 떠 있던 시간은 보인 만큼만 친다(3.6초를 0.2초씩)
 run();w.panel.open=true;run(30);assert.equal(el.hidden,false);assert.equal(shown.length,2);w.panel.open=false;run(16);assert.equal(shown.length,2);run();assert.equal(shown.length,3);assert.match(shown[2],/^안경, 다른 곳/);
 // 보통 안내는 그다음에 마지막 하나만 뜬다
 run(18);assert.deepEqual(shown.slice(3),['넣어 두었어요']);run(12);assert.equal(el.hidden,true);assert.equal(jobs.size,0);w.store.bumped.delete('커피');w.store.bumped.delete('꽃병');assert.equal(w.store.bumped.size,0);
 // 모두 다시 놓였으면 띄우지 않는다
 w.store.bumped.set('커피',1);moved();assert.equal(shown.length,4)
});
test('다 그만두지 못했다는 안내는 그 집중의 저장이 밀려 있을 때만 맞고, 다음 집중의 저장 실패로 되살아나지 않는다',()=>{
 const els={},said=[],asked=[],timer=new Timer(),store={owing:false,spell:1,book:{earned:()=>0},freed:()=>false};
 const w={q:s=>els[s]??={},timer,store,dialog:(a,b,l)=>asked.push(l),LEAST:5,turn:f=>{f(now);return true},toast:(...a)=>said.push(a)};
 piece("q('#short').onclick=","q('#near').onclick",'q,timer,store,dialog,LEAST,turn,toast','x:0',w);
 timer.start('focus',now,1);els['#short'].onclick();store.owing=true;asked[0][1][3]();assert.match(said[0][0],/다 그만두지 못했어요/);
 const still=said[0][2];assert.ok(still());store.freed=()=>true;assert.ok(!still());store.freed=()=>false;store.owing=false;assert.ok(!still());store.owing=true;store.spell=2;assert.ok(!still());
 // 받은 코인은 띄울 때의 장부로 알린다. 다른 창에서 먼저 그만둔 것이 합쳐졌으면 그 창의 것이다
 let coins=7;store.book.earned=()=>coins;store.owing=false;timer.start('focus',now,25);els['#short'].onclick();asked[1][1][3]();const [say,,right]=said[1];coins=6;assert.match(say(),/코인 6개/);assert.ok(right());coins=0;assert.ok(!right());
 // 물건을 데려온 날과 새싹이 자란 만큼도 그렇다
 {let got=22;const said=[],{tell}=piece('function tell(','/** 창가 소리','store,thing,date,toast','tell',{store:{book:{has:()=>({got}),since:g=>g===21?25:0}},thing:()=>({name:'새싹'}),date:g=>g+'일',toast:s=>said.push(s)});tell('sprout');got=21;assert.equal(said[0](),'새싹, 21일에 데려왔어요. 25분만큼 자랐어요')}
});
test('목록을 다시 그리면 하던 일의 단추로 초점이 돌아가고, 그 일이 없어졌으면 장부를 바꾸지 않는 단추로 간다',()=>{
 const document={activeElement:null},make=(key,o={})=>({dataset:{key},disabled:false,focus(){document.activeElement=this},...o});let list=[];
 const back=()=>make('back',{dataset:{key:'back',safe:''}}),o={querySelectorAll:()=>list,querySelector:()=>list.find(b=>'safe' in b.dataset)};
 const {hold}=piece('function hold(','/** 시계를 고친다. was','document','hold',{document});
 const redraw=(from,to,at)=>{list=from;document.activeElement=from[at]??null;hold(o,()=>{list=to;document.activeElement=null});return document.activeElement?.dataset.key};
 assert.equal(redraw([make('fetch'),back()],[make('move'),make('stow'),back()],1),'back');
 assert.equal(redraw([make('fetch'),back()],[make('move'),make('stow'),back()],0),'back');assert.equal(redraw([make('move'),make('stow'),back()],[make('fetch'),back()],1),'back');
 assert.equal(redraw([make('buy'),back()],[make('buy',{disabled:true}),back()],0),'back');assert.equal(redraw([make('left'),make('mid')],[make('mid')],1),'mid');assert.equal(redraw([back()],[back()],5),undefined);
 // 저장하지 못했다거나 시계가 바뀌었다는 안내도 띄울 때까지 그럴 때만 맞다
 {const code=source();assert.match(code,/시계가 바뀌었어요',false,\(\)=>store\.stamp\.rev===rev&&store\.stamp\.by===by\)/);assert.match(code,/take\.disabled\|\|take\.dataset\.key!==key\)\?q\('#leave'\):to\)\.focus/);assert.match(code,/to=held\?\(take\.disabled\?q\('#leave'\):take\):/);assert.doesNotMatch(code,/toast\([^\n]{0,40}서랍에 넣어 두었어요'\)/)}
 // 화면의 단추마다 하는 일이 적혀 있고, 물건의 자리가 바뀌면 다시 그린다
 const code=source();for(const s of ["hold(o,()=>detail(id));return","dataset.key=w.id","?'move':'fetch'):'buy'","dataset.key='stow'","dataset.key='back';back.dataset.safe=''","dataset.key=[s.id,other?.id??'',at].join('/')"])assert.ok(code.includes(s),s);
 // 목록을 내려 둔 만큼은 초점을 맞추기 전에 되돌려, 짚은 단추가 화면 밖에 남지 않는다. 창 크기가 바뀌어도 짚은 것은 그대로다
 assert.match(code,/hold\(o,\(\)=>\{[^\n]*o\.scrollTop=top\}[,)]/);assert.match(code,/'resize',\(\)=>\{if\(placing\)again\(\)/);
 assert.match(code,/state=\[[^\n]*JSON\.stringify\(store\.book\.seats\)\]/);assert.match(code,/b\.move\(placing,slot,seen\)/);assert.match(code,/tell,slot=>choose\(slot,grasp\)/)
});
test('서랍에서 짚고 있던 단추가 다른 일을 하게 되면 장부를 바꾸지 않는 단추로 옮긴다',()=>{
 const code=source(),i=code.indexOf('function counter('),j=code.indexOf('/** 서랍을 닫았다가 다음',i);assert.ok(i>0&&j>i);
 const document={activeElement:null},els={},q=s=>els[s]??={dataset:{},children:[],textContent:'',focus(){document.activeElement=this}},cup={slot:'tea'};q('#tags').children=[{}].slice(1);
 const w={document,q,view:undefined,outside:()=>[],add:()=>({dataset:{},setAttribute(){}}),wares:[],olds:[],store:{book:{coins:0,debt:0,has:id=>id==='cup'?cup:undefined}},slots:[],thing:id=>id&&{name:id,about:'',price:id==='cup'?0:25,home:'x'},date:()=>'',LEAST:5,SETS:[[]]};
 const run=new Function('w',`const {${Object.keys(w)}}=w;let held='cup',sheet=0;${stripTypeScriptTypes(code.slice(i,j))};return id=>{held=id;counter()}`)(w),main=q('#take'),go=el=>{document.activeElement=el};
 run('cup');go(main);run('cup');assert.equal(document.activeElement,main);cup.slot=null;run('cup');assert.equal(document.activeElement,q('#leave'));go(main);run('cup');assert.equal(document.activeElement,main);
 cup.slot='tea';run('cup');assert.equal(document.activeElement,q('#leave'));go(q('#stow'));cup.slot=null;run('cup');assert.equal(document.activeElement,q('#leave'));w.store.book.coins=30;run('yarn');go(main);w.store.book.coins=10;run('yarn');assert.equal(document.activeElement,q('#leave'))
});
test('단추를 누르는 사이 그 단추가 하는 일이 바뀌면 떼어도 아무 일도 하지 않는다',()=>{
 const on={},kit=piece('let pressed:',"// 방을 누른 것만 센다",'document','x:0',{document:{addEventListener:(e,f)=>on[e]=f}}),make=key=>{const b={dataset:{key},closest:()=>b,contains:t=>t===b};return b};assert.ok(kit);const down=(how,b,more={})=>on[how]({target:b,repeat:false,key:'Enter',...more}),click=(b,detail)=>{let stopped=false;on.click({target:b,detail,stopImmediatePropagation(){stopped=true},preventDefault(){}});return stopped};
 /** 단추를 누르고, 사이에 between 을 한 다음 뗀다. 막혔으면 true */
 const push=(b,between,how='pointerdown',detail=how==='keydown'?0:1)=>{let stopped=false;on[how]({target:b,repeat:false,key:'Enter'});between?.();on.click({target:b,detail,stopImmediatePropagation(){stopped=true},preventDefault(){}});return stopped};
 for(const how of ['pointerdown','keydown']){const b=make('cupmove');assert.ok(!push(b,null,how));assert.ok(push(b,()=>b.dataset.key='cupfetch',how));assert.ok(!push(b,null,how))}
 // 눌렀다가 밖에서 뗀 단추를 나중에 화면 읽기 도구가 누르는 것은 막지 않는다
 {const b=make('a');on.pointerdown({target:b});b.dataset.key='b';let stopped=false;on.click({target:b,detail:0,stopImmediatePropagation(){stopped=true},preventDefault(){}});assert.ok(!stopped)}
 // 코인이 모자라 누를 수 없던 단추가 누르는 사이 살아나도 사지 않는다
 {const b=make('cupbuy');b.disabled=true;assert.ok(push(b,()=>b.disabled=false))}
 // 마우스로 누른 채 글쇠를 눌러도 마우스로 누른 것을 잊지 않고, Shift 처럼 단추를 누르지 않는 글쇠는 기억하지 않는다
 {const b=make('a');down('pointerdown',b);down('keydown',b,{key:'Shift'});b.dataset.key='b';assert.ok(click(b,1));down('keydown',b,{key:'Shift'});b.dataset.key='c';assert.ok(!click(b,0))}
 // 길게 누른 Enter 는 초점이 옮겨 간 단추를 누르지 않는다
 for(const [repeat,want] of [[false,false],[true,true]]){let kept=false;down('keydown',make('a'),{repeat,preventDefault(){kept=true}});assert.equal(kept,want)}
 // 방을 누른 채 다른 손가락으로 안내판을 건드려도 처음 누를 때 본 것이 남는다
 {const f={};piece("document.addEventListener('pointerdown',e=>{if((e.target","\n// ---- 고양이 꾸미기",'document,drew,seen','x:0',{document:{addEventListener:(e,g)=>f[e]=g},drew:1,seen:0});assert.match(source(),/id==='room'\)grasp=drew/)}
 const code=source();assert.match(code,/b\.dataset\.key=label;/);assert.match(code,/q\('#leave'\)\.dataset\.key=/)
});
test('소리 크기 막대는 가운데 단추를 다 누른 뒤에 닫혀, 누르는 사이 단추가 옮겨 가지 않는다',()=>{
 const seen=[],on={},run=piece("for(const e of ['pointerdown','click'])",'document.addEventListener(\'keydown\'','document,volume','x:0',{document:{addEventListener:(e,f)=>on[e]=f},volume:o=>seen.push(o)}),at=(...l)=>({target:{closest:s=>s.split(',').some(k=>l.includes(k))}});
 on.pointerdown(at('main'));assert.equal(seen.length,0);on.click(at('main'));assert.deepEqual(seen,[false]);on.pointerdown(at('canvas'));assert.equal(seen.length,2);for(const e of ['pointerdown','click'])on[e](at('#volume'));assert.equal(seen.length,2);assert.ok(run)
});
test('자리를 고르던 사이 그 자리의 물건이 바뀌면 초점이 거기 남지 않고, 내가 고른 자리는 그대로 짚는다',()=>{
 const document={activeElement:null},make=(tag,key='')=>({dataset:{key},attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v},append(b){this.children.push(b)},replaceChildren(){if(this.children.includes(document.activeElement))document.activeElement=null;this.children=[]},contains(b){return this.children.includes(b)},querySelectorAll(){return this.children},querySelector:()=>null,classList:{toggle(){}},focus(){document.activeElement=this}});
 const els={},q=s=>els[s]??=make('div'),add=(o,tag,text)=>{const b=make(tag);b.text=text;if(tag==='button')o.append(b);return b},book=new Book(),said=[];book.put('cup',null,1);book.put('glasses',null,2);
 const store={book},w={document,q,add,store,clash:(a,b)=>!!a&&a===b,view:{seen:()=>['tea','specs','note'],reach:()=>['tea','specs','note'],offer(){}},slots:['tea','specs','note'].map(id=>({id,name:id})),thing:id=>({name:id}),toast(...a){said.push(a)},note:f=>f(book)};let late=()=>{};document.body=make('body');
 const hold=piece('function hold(','/** 시계를 고친다. was','document','hold',{document}).hold,kit=piece("const open=(id:string","q('#shop').onclick",'document,q,add,store,view,slots,clash,thing,toast,note,hold,refresh,icon','place,again,choose,stowed',{...w,hold,icon:()=>'',refresh:()=>{late();kit.again()}});
 kit.place('cup');const at=()=>document.activeElement===q('#placed')?'placed':document.activeElement?.dataset.key.split('/')[0];
 q('#spots').children[1].focus();kit.again();assert.equal(at(),'specs');book.put('note','specs',9);kit.again();assert.equal(at(),'placed');
 q('#spots').children[2].focus();kit.choose('note');assert.equal(book.at('note').id,'cup');assert.equal(at(),'note');
 // 방에서 빈자리를 누르는 사이 다른 창이 거기에 놓았으면, 누르기 시작한 때의 자리를 보고 놓지 않는다
 {const all=JSON.stringify(book),was=book.seats,t=Date.now();book.put('walnut','tea',t+1);book.put('vase','tea',t+2);kit.again();said.length=0;kit.choose('tea',was);if(book.at('tea')?.id==='cup')assert.fail('보지 못한 물건을 치움');assert.match(said[0][0],/다시 골라/);Object.assign(book,Book.read(all));kit.again()}
 // 놓은 바로 뒤, 다시 그리는 사이 다른 창에서 그 자리를 차지했으면 초점을 거기로 되돌리지 않는다
 {const all=JSON.stringify(book),t=Date.now();q('#spots').children[0].focus();late=()=>{book.put('walnut','tea',t+1);book.put('note','tea',t+2)};kit.choose('tea');late=()=>{};assert.equal(book.at('tea').id,'note');assert.notEqual(at(),'tea');
  book.put('note','specs',t+3);book.put('cup','note',t+4);assert.equal(Book.read(all).at('note').id,'cup')}
 // 서랍에서 꺼낼 때 빈자리가 없으면 장부를 다시 적지 않는다
 {const els={},full={tea:'cup',specs:'note'},tried=[],w={q:s=>els[s]??={},store:{book:{has:id=>({slot:null,id}),at:s=>full[s]}},open:()=>[{id:'tea'},{id:'specs'}],note:f=>tried.push(f),bring(){},refresh(){},arrange(){},leave(){},place(){},drawn:true,held:'glasses'};
  piece("q('#take').onclick=","q('#stow').onclick",Object.keys(w).join(),'x:0',w);els['#take'].onclick();assert.equal(tried.length,0);delete full.specs;els['#take'].onclick();assert.equal(tried.length,1)}
 // 보지 못한 물건이 있어 놓지 못했다는 안내는, 다시 고르거나 목록을 닫으면 더는 맞지 않다
 const again=()=>{said.length=0;kit.place('cup');book.put('glasses','tea',Date.now()+said.length);kit.choose('tea');const [,,still]=said[0];book.put('glasses',null,Date.now()+1);return still};
 let still=again();assert.ok(still());kit.place('cup');kit.choose('specs');assert.ok(!still());still=again();assert.ok(still());kit.place('');assert.ok(!still());
 // 같은 물건으로 목록을 다시 열어도 앞의 안내는 되살아나지 않고, 그대로 다시 그린 것만으로는 버리지 않는다
 still=again();kit.place('');kit.place('cup');assert.ok(!still());still=again();kit.again();assert.ok(still());
 // 서랍에 넣었다는 안내는 띄울 때까지 서랍에 있을 때만 맞다
 said.length=0;kit.stowed('note');assert.equal(said.length,book.has('note').slot===null?1:0);book.put('vase',null,Date.now()+9);said.length=0;kit.stowed('vase');still=said[0][2];assert.ok(still());book.put('vase','bloom',Date.now()+10);assert.ok(!still());said.length=0;kit.stowed('vase');assert.equal(said.length,0)
});
