import {rolldown} from 'rolldown';
import {readFileSync} from 'node:fs';
import {rigTransform} from '../studio/willow/rig.mjs';
// 배포판과 같은 뼈대와 걸음으로 본다
const build=await rolldown({input:'tests/sim.ts',plugins:[{name:'rig',transform:(code,id)=>id.endsWith('rig_tabby.json')?readFileSync('studio/linden/rig.json','utf8'):rigTransform(code,id)}]});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
const {outing,Timer,Book,wares,olds,slots,SPOTS,Things,BOARD,cords,three,BONUS,LEAST}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=shop-simulation.js').toString('base64'));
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
 for(const w of olds)assert.ok(b.put(w.id,null));
 assert.ok(b.put('yarn','mid')&&b.put('jar','left')&&b.put('jar','mid'));
 assert.equal(b.has('jar').slot,'mid');assert.equal(b.has('yarn').slot,'left');
 // 벽에 걸 수 없는 물건은 바꾸는 대신 넣어 둔다
 assert.ok(b.put('frame','mid'));assert.equal(b.has('jar').slot,null);
 for(const w of wares)for(const s of slots){b.put(w.id,s.id);const used=b.owned.map(o=>o.slot).filter(Boolean);assert.equal(new Set(used).size,used.length)}
 assert.ok(b.put('jar',null)&&b.has('jar').slot===null);
 const flat=x=>JSON.parse(JSON.stringify(x.owned)).sort((a,b)=>a.id<b.id?-1:1);assert.deepEqual(flat(Book.read(JSON.stringify(b))),flat(b))
});
test('원래 있던 물건은 제자리에서 시작하고, 옮기거나 넣어 둔 것이 그대로 남는다',()=>{
 const b=new Book();for(const w of olds)assert.equal(b.has(w.id).slot,w.home);
 assert.equal(b.coins,0);assert.ok(!b.buy('cup',noon));
 // 받침이 넓은 찻잔과 노트는 좁은 자리에, 고사리는 고리가 아닌 곳에 놓을 수 없다
 assert.ok(!b.put('cup','mid')&&!b.put('note','sill')&&!b.put('fern','note')&&!b.put('vase','mid')&&!b.put('vase','hook')&&!b.put('pilea','left'));
 assert.ok(b.put('fern','hook')&&b.put('pilea','hang')&&b.put('vase','sill')&&b.put('cup','note'));
 assert.equal(b.has('note').slot,'tea');assert.ok(b.put('glasses',null));
 const back=Book.read(JSON.stringify(b));assert.deepEqual(back.owned.map(o=>[o.id,o.slot]).sort(),b.owned.map(o=>[o.id,o.slot]).sort());
 // 빈자리에는 산 물건을 놓는다
 const c=rich(200);assert.ok(c.buy('yarn',noon)&&c.put('cup',null)&&c.put('yarn','tea'));assert.equal(c.has('cup').slot,null)
});
test('원래 물건이 적혀 있지 않은 예전 장부는 산 물건을 그대로 두고 이어받는다',()=>{
 const old={log:[{id:1,end:noon,min:300,goal:300,coins:305}],owned:[{id:'yarn',got:noon,paid:60,slot:'mid'},{id:'walnut',got:noon,paid:25,slot:'pot'}]},b=Book.read(JSON.stringify(old));
 assert.equal(b.coins,220);assert.equal(b.has('yarn').slot,'mid');assert.equal(b.has('walnut').slot,'pot');assert.equal(b.has('pilea').slot,null);
 for(const w of olds)if(w.id!=='pilea')assert.equal(b.has(w.id).slot,w.home);
 // 값을 고쳐 적어도 코인이 늘지 않는다
 old.owned.push({id:'cup',got:0,paid:0,slot:'tea'});assert.equal(Book.read(JSON.stringify(old)).coins,220)
});
test('저장이 깨져도 읽을 수 있는 기록은 살린다',()=>{
 for(const text of [null,'','{','[]','null','{"log":3,"owned":{}}'])assert.equal(Book.read(text).coins,0);
 const b=rich(500);b.buy('yarn',noon);b.put('yarn','mid');const raw=JSON.parse(JSON.stringify(b));
 raw.log.push(null,{id:'x'},{...raw.log[0]},{id:9,end:noon,min:-5,goal:5,coins:-900});raw.owned=raw.owned.filter(o=>o.paid);raw.owned.push(null,{id:'옛 물건',got:1,paid:9,slot:'mid'},{id:'jar',got:noon,paid:150,slot:'mid'},{id:'walnut',got:noon,paid:25,slot:'wall'});
 const r=Book.read(JSON.stringify(raw));
 assert.equal(r.coins,500-60-150-25);assert.equal(r.at('mid').id,'yarn');assert.equal(r.has('jar').slot,null);assert.equal(r.has('walnut').slot,null)
});
test('예전 판에 적힌 오늘 기록은 한 번만 이어받는다',()=>{
 const b=new Book();b.carry(75,noon);b.carry(75,noon+MIN);assert.equal(b.today(noon),75);assert.equal(b.coins,75)
});
test('놓을 자리는 서로, 방석, 호두가 드나드는 길과 겹치지 않는다',()=>{
 assert.deepEqual(Object.keys(SPOTS).sort(),slots.map(s=>s.id).sort());
 const on=Object.entries(SPOTS).filter(([,s])=>!s.wall&&!s.hang),room=k=>slots.find(s=>s.id===k).room;
 assert.deepEqual(Object.keys(SPOTS).filter(k=>SPOTS[k].hang),slots.filter(s=>s.hang).map(s=>s.id));
 for(const [a,p] of on){
  for(const [b,q] of on)if(a<b)assert.ok(Math.hypot(p.at[0]-q.at[0],p.at[2]-q.at[2])>=room(a)+room(b)-1e-9,a+' '+b);
  const [x,,z]=p.at;
  for(const [x0,x1] of [[-.49,.23],[.24,.78]])assert.ok(Math.hypot(Math.max(x0-x,0,x-x1),Math.max(-.28-z,0,z-.27))>=room(a)-.003,a);
 }
});
test('돌아다니다가 나가고 들어오는 호두가 놓인 물건을 밟지 않고, 덮은 노트는 방석에 걸치지 않는다',()=>{
 const T=three,trace=[1,3,4,12,14,15,22].flatMap(seed=>outing(seed,4)),path=['tea','specs','note','leaf','left','mid'],least=(list,f)=>list.reduce((n,t)=>Math.min(n,f(t)),9);
 // 덮은 노트는 책 옆에는 놓을 수 없다. 책과 벽, 꽃병 자리 사이가 노트보다 좁다
 assert.deepEqual(slots.filter(s=>new Book().fits('note',s.id)).map(s=>s.id),['tea','specs','note']);
 // 방석 뒤 오른쪽 자리에는 이음매에서 제자리로 돌 때 드물게 엉덩이가 스친다. 물건을 옮길 수 있기 전부터 있던 걸음이라 여기서 따지지 않는다
 for(const k of path){const {at}=SPOTS[k];const r=slots.find(s=>s.id===k).room,near=least(trace,([x,z,q])=>Math.hypot(x-at[0],z-at[2])-q);assert.ok(near>r,k+' '+near)}
 const flat=()=>[0,1,2,3,4,5].map(()=>new T.Vector3(1,1,1)),scene=new T.Scene(),past=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:(_,k)=>/^create\w+Gradient$/.test(k)?()=>({addColorStop(){}}):()=>{},set:()=>true})})};
 try{const things=new Things(scene,{around:flat,sun:()=>0,bright:flat()},()=>new T.Mesh(),{},new T.Texture());for(const slot of slots.filter(s=>s.id!=='note'&&new Book().fits('note',s.id)).map(s=>s.id)){
  things.sync([{id:'note',slot}],0);scene.updateMatrixWorld(true);
  const group=scene.getObjectByName('thing:note'),box=new T.Box3(),back=group.matrixWorld.clone().invert(),v=new T.Vector3();
  group.traverse(o=>{if(o.isMesh){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++)box.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(back))}});
  const paws=trace.filter(t=>t[3]),gap=(x,z)=>{v.set(x,.01,z).applyMatrix4(back);return Math.hypot(Math.max(box.min.x-v.x,0,v.x-box.max.x),Math.max(box.min.z-v.z,0,v.z-box.max.z))};
  if(path.includes(slot)){const near=least(paws,([x,z,r])=>gap(x,z)-r);assert.ok(near>.005,slot+' 발 '+near)}
  for(const [x0,x1] of [[-.49,.23],[.24,.78]])for(let i=0;i<=60;i++)for(const [x,z] of [[x0+(x1-x0)*i/60,-.28],[x0+(x1-x0)*i/60,.27],[x0,-.28+.55*i/60],[x1,-.28+.55*i/60]])assert.ok(gap(x,z)>0,slot+' 방석 '+x+','+z);
 }
  // 새싹 화분의 흙은 위를 본다
  things.sync([{id:'sprout',slot:'mid'}],0);scene.updateMatrixWorld(true);let up=0,down=0;const [x,,z]=SPOTS.mid.at,p=new T.Vector3();
  scene.traverse(o=>{if(!o.isMesh||!o.geometry?.attributes.normal)return;const {position:P,normal:N}=o.geometry.attributes;for(let i=0;i<P.count;i++){p.fromBufferAttribute(P,i).applyMatrix4(o.matrixWorld);if(Math.hypot(p.x-x,p.z-z)<.0305&&p.y>.0555&&p.y<.064){if(N.getY(i)>.5)up++;if(N.getY(i)<-.5)down++}}});
  assert.ok(up>=150&&down<up*.05,'흙 '+up+' '+down);
  // 고리에 건 받침의 끈과 나무 테는 올려 둔 물건을 지나지 않는다. 물건과 받침은 자리마다 같은 만큼 돌아가 있다
  const A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),on=new T.Vector3(),r=BOARD.r-.0034,ring=Array.from({length:48},(_,i)=>[i,i+1].map(k=>[Math.cos(k/24*Math.PI)*r,BOARD.ring,Math.sin(k/24*Math.PI)*r]));
  for(const {id} of wares)for(const grown of id==='sprout'?[0,.3,.6,.85,1]:[1]){
   assert.ok(new Book().fits(id,'hook'));const made=things.make.call(Object.assign(Object.create(Object.getPrototypeOf(things)),things,{grown}),id).group;made.updateMatrixWorld(true);let n=0;
   for(const [thick,lines] of [[.0013,cords()],[.0024,ring]])for(const [a,b] of lines){
    const from=new T.Vector3(...a),way=new T.Vector3(...b).sub(from),long=way.length(),ray=new T.Ray(from,way.normalize()),near=(p,q)=>ray.distanceSqToSegment(p,q,on)<thick*thick&&on.distanceTo(from)<long;
    made.traverse(o=>{if(!o.isMesh)return;const P=o.geometry.attributes.position,I=o.geometry.index;for(let i=0;i<I.count;i+=3){A.fromBufferAttribute(P,I.getX(i)).applyMatrix4(o.matrixWorld);B.fromBufferAttribute(P,I.getX(i+1)).applyMatrix4(o.matrixWorld);C.fromBufferAttribute(P,I.getX(i+2)).applyMatrix4(o.matrixWorld);if(near(A,B)||near(B,C)||near(C,A)||ray.intersectTriangle(A,B,C,false,on)&&on.distanceTo(from)<long)n++}})}
   assert.equal(n,0,`${id} ${grown} 끈이나 테가 지나는 면 ${n}`)
  }
 }finally{globalThis.document=past}
});
test('기록이 깨지거나 부풀려져 있어도 코인이 맞게 이어진다',()=>{
 // 받을 수 있는 것보다 많이 적힌 코인은 집중한 시간만큼만 센다
 assert.equal(Book.read(JSON.stringify({log:[{id:1,end:noon,min:25,goal:25,coins:1500},{id:2,end:noon,min:10,goal:25,coins:15},{id:3,end:noon,min:90,goal:25,coins:90}],owned:[]})).coins,40);
 // 집중 기록만 사라졌으면 산 물건은 두고, 먼저 쓴 코인부터 채운다
 const b=Book.read(JSON.stringify({log:[null],owned:[{id:'walnut',got:noon,paid:25,slot:'mid'}]}));
 assert.equal(b.coins,0);assert.equal(b.debt,25);assert.equal(b.at('mid').id,'walnut');assert.equal(b.add(5,15*MIN,15,noon),20);assert.equal(b.coins,0);assert.equal(b.debt,5);assert.ok(!b.buy('yarn',noon));
 // 기록이 멀쩡한 장부와 합치면 원래 코인으로 돌아온다
 const whole=new Book();whole.add(1,25*MIN,25,noon);whole.buy('walnut',noon);b.join(whole);assert.equal(b.coins,25);
 const c=new Book();for(const [ms,goal] of [[0,0],[NaN,25],[-MIN,25],[25*MIN,NaN],[Infinity,25]])assert.equal(c.add(9,ms,goal,noon),0);assert.equal(c.log.length,0)
});
test('두 창에서 한꺼번에 사도 코인이 0보다 줄지 않고, 값이 틀린 줄이 코인을 바꾸지 않는다',()=>{
 const start=()=>Book.read(JSON.stringify({log:[{id:1,end:noon,min:55,goal:55,coins:60}],owned:[]})),a=start(),b=start();
 assert.ok(a.buy('walnut',noon)&&b.buy('yarn',noon+1));
 // 둘 다 남고, 모자란 만큼은 다음에 받는 코인으로 채운다. 어느 쪽에서 합쳐도 같다
 const c1=Book.read(JSON.stringify(a)),c2=Book.read(JSON.stringify(b));c1.join(b);c2.join(a);assert.equal(JSON.stringify(c1),JSON.stringify(c2));
 assert.ok(c1.has('walnut')&&c1.has('yarn')&&c1.coins===0&&c1.debt===25&&!c1.buy('jar',noon));c1.add(2,25*MIN,25,noon);assert.equal(c1.coins,5);assert.equal(c1.debt,0);
 // 산 값은 물건의 값보다 클 수 없다
 assert.equal(Book.read(JSON.stringify({log:[{id:1,end:noon,min:55,goal:55,coins:60}],owned:[{id:'walnut',got:noon,paid:1000,slot:'mid'}]})).coins,35);
 // 정수가 아니거나 터무니없이 큰 값은 버리고, 같은 번호의 멀쩡한 줄은 살린다
 const good={id:7,end:noon,min:25,goal:25,coins:30};
 for(const bad of [{min:.5,goal:.5},{min:1e308,goal:1e308,coins:1e308},{min:30},{min:'9'},{goal:0,min:0},{end:-1},{end:1e300},{coins:1.5},{coins:null},{id:7.5},{min:{toString:null}}]){
  const r=Book.read(JSON.stringify({log:[{...good,...bad},good],owned:[]}));assert.equal(r.coins,30,JSON.stringify(bad));assert.equal(r.log.length,1)
 }
});
test('그만둔 집중을 다른 창이 끝까지 세었어도 그만둔 만큼만 남는다',()=>{
 for(const [min,coins] of [[0,0],[3,0],[7,7]]){
  const a=new Book(),b=new Book();a.add(5,min*MIN,25,noon+min*MIN);assert.equal(b.add(5,25*MIN,25,noon+25*MIN),30);
  for(const [x,y] of [[a,b],[b,a]]){const m=Book.read(JSON.stringify(x));m.join(y);assert.equal(m.coins,coins);assert.equal(m.today(noon),coins);assert.equal(m.log.length,1);assert.equal(m.earned(5),coins)}
 }
});
test('장부는 어떤 차례로 몇 번을 합쳐도 같아지고, 서로 다른 물건을 옮긴 것은 모두 남는다',()=>{
 let n=9;const dice=k=>{n=(n*1103515245+12345)%2147483648;return Math.floor(n/65536)%k};
 const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
 const same=three=>{
  const all=orders.map(order=>{const m=Book.read(JSON.stringify(three[order[0]]));for(const i of order)m.join(three[i]);return JSON.stringify(m)});
  // 둘을 먼저 합친 것끼리 다시 합쳐도 같다
  const pair=Book.read(JSON.stringify(three[1]));pair.join(three[2]);const m=Book.read(JSON.stringify(three[0]));m.join(pair);all.push(JSON.stringify(m));
  assert.equal(new Set(all).size,1,all.slice(0,2).join('\n'));
  const used=m.owned.map(o=>o.slot).filter(Boolean);assert.ok(m.coins>=0);assert.equal(new Set(used).size,used.length);assert.equal(JSON.stringify(Book.read(all[0])),all[0]);return m
 };
 for(let round=0;round<200;round++){
  const first=rich(150+dice(600)),three=[0,1,2].map(()=>Book.read(JSON.stringify(first)));
  for(let k=0;k<18;k++){const b=three[dice(3)],t=noon+dice(40);
   if(dice(4)===0)b.add(100+dice(6),dice(26)*MIN,25,t);else if(dice(3)===0)b.buy(wares[dice(6)].id,t);
   else{const o=b.owned[dice(b.owned.length)],to=dice(4)?slots[dice(slots.length)].id:null;if(b.put(o.id,to,t))assert.equal(b.has(o.id).slot,to)}}
  same(three)
 }
 const three=(act,n=0)=>act.map(f=>{const b=n?rich(n):new Book();f(b);return b});
 // 산 차례가 어떻든 남는 코인이 같다
 assert.equal(same(three([b=>b.buy('walnut',noon),b=>b.buy('jar',noon+1),b=>b.buy('yarn',noon+2)],150)).debt,85);
 // 사서 같은 자리에 놓으면 나중 것이 거기 있고, 둘 다 가지고 있다
 const both=same(three([b=>{b.buy('walnut',noon);b.put('walnut','right',noon)},b=>{b.buy('yarn',noon+1);b.put('yarn','right',noon+1)},()=>{}],60));assert.equal(both.at('right').id,'yarn');assert.equal(both.has('walnut').slot,null);
 // 자리를 빼앗겨 상자에 든 물건은, 빼앗은 물건을 옮겨도 저절로 나오지 않는다
 both.put('yarn','vase',noon+2);assert.equal(both.has('walnut').slot,null);assert.equal(both.at('right'),undefined);
 assert.equal(same(three([b=>b.put('vase','sill',noon),b=>b.put('pilea','sill',noon+1),b=>b.put('pilea','ledge',noon+2)])).has('vase').slot,'sill');
 const m=same(three([b=>b.put('cup',null,noon),b=>b.put('glasses',null,noon+1),()=>{}]));assert.ok(m.has('cup').slot===null&&m.has('glasses').slot===null);
 // 같은 번호의 줄이 코인만 달라도 하나로 모인다
 const line=coins=>Book.read(JSON.stringify({log:[{id:1,end:noon,min:25,goal:25,coins}]}));assert.equal(same([line(30),line(25),line(28)]).coins,25)
});
test('끝까지 센 뒤에 온 짧은 기록이 남고, 처음 상태와 합쳐도 산 물건이 자리를 지키며, 밀린 물건의 자리를 되돌리지 않는다',()=>{
 const a=new Book();a.add(7,25*MIN,25,noon);assert.equal(a.add(7,4*MIN,25,noon+6*MIN),0);assert.equal(a.coins,0);assert.equal(a.log.length,1);assert.equal(a.add(7,25*MIN,25,noon),0);
 // 원래 물건이 없던 예전 장부에서 창가 자리에 유리병이 있었다
 const old=Book.read(JSON.stringify({log:[],owned:[{id:'jar',got:noon,paid:150,slot:'pot'}]})),b=new Book();b.join(old);assert.equal(b.at('pot').id,'jar');assert.equal(b.has('pilea').slot,null);
 const again=Book.read(JSON.stringify(b));again.join(new Book());assert.equal(JSON.stringify(again),JSON.stringify(b));
 // 한자리를 다투다 밀린 꽃병을 A가 옮긴 뒤, B가 상관없는 커피를 넣는다
 const x=new Book(),y=new Book();x.put('vase','sill',noon);y.put('pilea','sill',noon+1);x.join(y);y.join(x);assert.equal(y.has('vase').slot,null);
 x.put('vase','ledge',noon+2);y.put('cup',null,noon+3);x.join(y);y.join(x);for(const w of [x,y]){assert.equal(w.has('vase').slot,'ledge');assert.equal(w.has('cup').slot,null)}
 const p=new Book(),q=new Book();p.put('vase','sill',noon);q.put('pilea','sill',noon+1);p.join(q);q.join(p);p.put('vase','ledge',noon+2);q.put('pilea','pot',noon+3);p.join(q);assert.equal(p.has('vase').slot,'ledge');
});
test('말이 안 되는 집중 줄은 버리고 나머지를 살린다',()=>{
 const good={id:noon,goal:25,rev:noon,by:1,phase:'closed',end:noon+7*MIN,left:18*MIN},read=r=>Book.read(JSON.stringify({log:[],owned:[],runs:[r,{...good,id:noon+1}]}));
 for(const bad of [{phase:'active',end:0,left:25*MIN},{phase:'active',left:0},{phase:'paused',left:0},{left:26*MIN},{left:null},{goal:0},{rev:-1},{by:'1'},{phase:'done'}]){const b=read({...good,...bad});b.settle(-1,noon+90*MIN);assert.equal(b.coins,7,JSON.stringify(bad));assert.equal(b.log.length,1)}
 // 표시가 이상하면 표시만 버린다
 for(const odd of [{full:'x'},{until:-3},{until:'9'}]){const b=read({...good,phase:'paused',rev:noon+7*MIN,...odd});assert.equal(b.coins,7);b.settle(-1,noon+90*MIN);assert.equal(b.coins,14,JSON.stringify(odd))}
});
test('기록이 아주 많아도 바로 읽는다',()=>{
 const text=JSON.stringify({log:Array.from({length:35000},(_,i)=>({id:i+1,end:noon,min:25,goal:25,coins:30})),owned:[]}),t=performance.now(),b=Book.read(text);
 assert.equal(b.coins,35000*30);assert.ok(performance.now()-t<400)
});
test('넣어 둔 원래 물건은 앱을 다시 열어도 보이지 않고, 겹치면 앞의 물건이 눌린다',()=>{
 const T=three,flat=()=>[0,1,2,3,4,5].map(()=>new T.Vector3(1,1,1)),light={around:flat,sun:()=>0,bright:flat()},scene=new T.Scene();
 const past=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:(_,k)=>/^create\w+Gradient$/.test(k)?()=>({addColorStop(){}}):()=>{},set:()=>true})})};
 try{
  const olds={},box=(home,z)=>{const group=new T.Group();group.add(new T.Mesh(new T.BoxGeometry(.1,.1,.1).translate(...SPOTS[home].at.map((v,i)=>i===2?z??v:v)),new T.MeshBasicMaterial()));scene.add(group);return {group,home,shade:null}};
  olds.cup=box('tea');olds.pilea=box('pot');olds.fern=box('hang');
  const things=new Things(scene,light,()=>new T.Mesh(),olds,new T.Texture()),list=(cup,pilea)=>[{id:'cup',slot:cup},{id:'pilea',slot:pilea},{id:'fern',slot:'hang'}];
  things.sync(list(null,'pot'),0);assert.ok(!olds.cup.group.visible&&olds.pilea.group.visible&&things.moved('cup')===null);
  things.sync(list('tea','pot'),0);assert.ok(olds.cup.group.visible&&things.moved('cup').length()<1e-9);
  things.sync(list('tea',null),0);assert.ok(!olds.pilea.group.visible);
  // 찻잔 바로 앞으로 화분을 옮기고 앞에서 본다. 먼저 놓인 것이 아니라 가까운 것이 눌린다
  things.sync(list('tea','pot'),0);olds.pilea.group.position.set(0,0,0);olds.pilea.group.children[0].geometry=new T.BoxGeometry(.1,.1,.1).translate(SPOTS.tea.at[0],SPOTS.tea.at[1],SPOTS.tea.at[2]+.2);scene.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(SPOTS.tea.at[0],SPOTS.tea.at[1],3),new T.Vector3(0,0,-1));assert.ok(Math.abs(things.reach(ray)-(3-SPOTS.tea.at[2]-.25))<1e-6);assert.equal(things.hit(ray).id,'pilea');ray.ray.origin.x+=5;assert.equal(things.reach(ray),Infinity);
 }finally{globalThis.document=past}
});
