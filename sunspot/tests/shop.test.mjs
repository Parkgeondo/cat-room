import {rolldown} from 'rolldown';
const build=await rolldown({input:'tests/sim.ts'});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
const {Timer,Book,wares,slots,SPOTS,BONUS,LEAST}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=shop-simulation.js').toString('base64'));
const MIN=60000,noon=new Date(2026,11,15,12,0).getTime();
/** n 코인이 든 장부 */
const rich=n=>{const b=new Book();b.add(1,(n-BONUS)*MIN,n-BONUS,noon);assert.equal(b.coins,n);return b};
test('밤 11시에 시작해 앱을 닫아도 다음 날 기록과 코인이 남는다',()=>{
 const late=new Date(2026,11,15,23,50).getTime(),t=new Timer(),b=new Book();
 t.minutes=50;t.start('focus',late);
 const back=Object.assign(new Timer(),JSON.parse(JSON.stringify(t))),morning=new Date(2026,11,16,9,0).getTime();
 back.onFocus=(...f)=>b.add(...f);back.update(morning);
 assert.equal(b.coins,50+BONUS);assert.equal(b.today(morning),50);assert.equal(b.log[0].end,late+50*MIN);
 const early=new Date(2026,11,15,23,0).getTime();back.reset();back.minutes=15;back.start('focus',early);back.update(morning);
 assert.equal(b.today(morning),50);assert.equal(b.today(early),15);assert.equal(b.coins,50+15+BONUS*2)
});
test('창 두 개에서 같은 집중이 끝나도 한 번만 적는다',()=>{
 const t=new Timer();t.start('focus',noon);const twin=Object.assign(new Timer(),JSON.parse(JSON.stringify(t)));
 let saved=null;for(const w of [t,twin]){w.onFocus=(...f)=>{const b=Book.read(saved);b.add(...f);saved=JSON.stringify(b)};w.update(noon+25*MIN)}
 assert.equal(Book.read(saved).coins,25+BONUS)
});
test('중간에 그만두면 5분을 넘긴 만큼만 남고, 체험과 쉬는 시간은 남지 않는다',()=>{
 for(const [min,coins] of [[0,0],[LEAST-.1,0],[LEAST,LEAST],[12.9,12],[24.99,24]]){
  const t=new Timer(),b=new Book();t.onFocus=(...f)=>b.add(...f);t.start('focus',noon);t.quit(noon+min*MIN);
  assert.equal(b.coins,coins,min+'분');assert.equal(t.phase,'ready')
 }
 for(const kind of ['demo','break']){const t=new Timer(),b=new Book();t.onFocus=(...f)=>b.add(...f);t.start(kind,noon);t.quit(noon+4*MIN);t.start(kind,noon);t.update(noon+60*MIN);assert.equal(b.log.length,0)}
 // 멈춰 둔 시간은 세지 않는다
 const t=new Timer(),b=new Book();t.onFocus=(...f)=>b.add(...f);t.start('focus',noon);t.toggle(noon+7*MIN);t.quit(noon+90*MIN);assert.equal(b.coins,7)
});
test('코인이 모자라거나 이미 있으면 사지 못하고, 산 만큼 코인이 준다',()=>{
 const b=rich(100);
 assert.ok(!b.buy('jar',noon)&&!b.buy('없는 물건',noon)&&b.coins===100);
 assert.ok(b.buy('yarn',noon)&&!b.buy('yarn',noon)&&b.coins===40);
 assert.ok(b.buy('walnut',noon)&&b.coins===15)
});
test('물건은 맞는 자리에만 놓이고, 찬 자리에 놓으면 서로 바꾸며, 한 자리에 둘이 놓이지 않는다',()=>{
 const b=rich(4000);for(const w of wares)assert.ok(b.buy(w.id,noon));
 assert.ok(!b.put('yarn','wall')&&b.put('frame','wall')&&!b.put('yarn','없는 자리'));
 assert.ok(b.put('yarn','mid')&&b.put('jar','left')&&b.put('jar','mid'));
 assert.equal(b.has('jar').slot,'mid');assert.equal(b.has('yarn').slot,'left');
 // 벽에 걸 수 없는 물건은 바꾸는 대신 넣어 둔다
 assert.ok(b.put('frame','mid'));assert.equal(b.has('jar').slot,null);
 for(const w of wares)for(const s of slots){b.put(w.id,s.id);const used=b.owned.map(o=>o.slot).filter(Boolean);assert.equal(new Set(used).size,used.length)}
 assert.ok(b.put('jar',null)&&b.has('jar').slot===null);
 assert.deepEqual(JSON.parse(JSON.stringify(Book.read(JSON.stringify(b)))),JSON.parse(JSON.stringify(b)))
});
test('저장이 깨져도 읽을 수 있는 기록은 살린다',()=>{
 for(const text of [null,'','{','[]','null','{"log":3,"owned":{}}'])assert.equal(Book.read(text).coins,0);
 const b=rich(500);b.buy('yarn',noon);b.put('yarn','mid');const raw=JSON.parse(JSON.stringify(b));
 raw.log.push(null,{id:'x'},{...raw.log[0]},{id:9,end:noon,min:-5,goal:5,coins:-900});raw.owned.push(null,{id:'옛 물건',got:1,paid:9,slot:'mid'},{id:'jar',got:noon,paid:150,slot:'mid'},{id:'walnut',got:noon,paid:25,slot:'wall'});
 const r=Book.read(JSON.stringify(raw));
 assert.equal(r.coins,500-60-150-25);assert.equal(r.at('mid').id,'yarn');assert.equal(r.has('jar').slot,null);assert.equal(r.has('walnut').slot,null)
});
test('예전 판에 적힌 오늘 기록은 한 번만 이어받는다',()=>{
 const b=new Book();b.carry(75,noon);b.carry(75,noon+MIN);assert.equal(b.today(noon),75);assert.equal(b.coins,75)
});
test('놓을 자리는 서로, 방석, 호두가 드나드는 길과 겹치지 않는다',()=>{
 assert.deepEqual(Object.keys(SPOTS).sort(),slots.map(s=>s.id).sort());
 const on=Object.entries(SPOTS).filter(([,s])=>!s.wall);
 for(const [a,p] of on){
  for(const [b,q] of on)if(a<b)assert.ok(Math.hypot(p.at[0]-q.at[0],p.at[2]-q.at[2])>.12,a+' '+b);
  const [x,,z]=p.at;
  for(const [x0,x1] of [[-.49,.23],[.24,.78]])assert.ok(Math.hypot(Math.max(x0-x,0,x-x1),Math.max(-.28-z,0,z-.27))>.08,a);
  assert.ok(Math.abs(z+.054)>.2,a)
 }
});
