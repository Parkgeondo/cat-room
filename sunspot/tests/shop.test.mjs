import {rolldown} from 'rolldown';
import {readFileSync} from 'node:fs';
import {rigTransform} from '../studio/willow/rig.mjs';
// 배포판과 같은 뼈대와 걸음으로 본다
const build=await rolldown({input:'tests/sim.ts',plugins:[{name:'rig',transform:(code,id)=>id.endsWith('rig_tabby.json')?readFileSync('studio/linden/rig.json','utf8'):rigTransform(code,id)}]});
const code=(await build.generate({format:'esm'})).output[0].code;
await build.close();
import test from 'node:test';
import assert from 'node:assert/strict';
const {outing,exitSide,seeded,Timer,Book,wares,olds,slots,clash,SPOTS,Things,BOARD,cords,three,BONUS,LEAST}=await import('data:text/javascript;base64,'+Buffer.from(code+'\n//# sourceURL=shop-simulation.js').toString('base64'));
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
  for(const [b,q] of on)if(a<b&&!clash(a,b))assert.ok(Math.hypot(p.at[0]-q.at[0],p.at[2]-q.at[2])>=room(a)+room(b)-1e-9,a+' '+b);
  const [x,,z]=p.at;
  for(const [x0,x1] of [[-.49,.23],[.24,.78]])assert.ok(Math.hypot(Math.max(x0-x,0,x-x1),Math.max(-.28-z,0,z-.27))>=room(a)-.003,a);
 }
});
test('돌아다니다가 나가고 들어오는 호두가 놓인 물건을 밟지 않고, 덮은 노트는 방석에 걸치지 않는다',()=>{
 const seeds=[1,3,4,12,14,19,22,29,43],left=seeds.flatMap(seed=>outing(seed,4)),right=seeds.flatMap(seed=>outing(seed,4,'m1+'));
 const both=left.concat(right),traceFor=k=>exitSide([{slot:k}])===1?right:both;
 const T=three,path=slots.filter(s=>s.cover&&!['right','vase','bloom'].includes(s.id)).map(s=>s.id),least=(list,f)=>list.reduce((n,t)=>Math.min(n,f(t)),9);
 // 덮은 노트는 책 옆에는 놓을 수 없다. 책과 벽, 꽃병 자리 사이가 노트보다 좁다
 assert.deepEqual(slots.filter(s=>new Book().fits('note',s.id)).map(s=>s.id),slots.filter(s=>s.cover?.length>3).map(s=>s.id));
 // 방석 뒤 오른쪽 자리에는 이음매에서 제자리로 돌 때 드물게 엉덩이가 스친다. 물건을 옮길 수 있기 전부터 있던 걸음이라 여기서 따지지 않는다
 for(const k of path){const {at}=SPOTS[k];const r=slots.find(s=>s.id===k).room,near=least(traceFor(k),([x,z,q])=>Math.hypot(x-at[0],z-at[2])-q);assert.ok(near>r,k+' '+near)}
 const flat=()=>[0,1,2,3,4,5].map(()=>new T.Vector3(1,1,1)),scene=new T.Scene(),past=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:(_,k)=>/^create\w+Gradient$/.test(k)?()=>({addColorStop(){}}):()=>{},set:()=>true})})};
 try{const things=new Things(scene,{around:flat,sun:()=>0,bright:flat()},()=>new T.Mesh(),{},new T.Texture());for(const slot of slots.filter(s=>s.id!=='note'&&new Book().fits('note',s.id)).map(s=>s.id)){
  things.sync([{id:'note',slot}],0);scene.updateMatrixWorld(true);
  const group=scene.getObjectByName('thing:note'),box=new T.Box3(),back=group.matrixWorld.clone().invert(),v=new T.Vector3();
  group.traverse(o=>{if(o.isMesh){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++)box.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(back))}});
  const paws=traceFor(slot).filter(t=>t[3]),gap=(x,z)=>{v.set(x,.01,z).applyMatrix4(back);return Math.hypot(Math.max(box.min.x-v.x,0,v.x-box.max.x),Math.max(box.min.z-v.z,0,v.z-box.max.z))};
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
 const b=new Book(),run=id=>({id,goal:25,rev:noon,by:1,phase:'active',end:noon+25*MIN,left:25*MIN,had:25*MIN});b.track(run(1),run(2));b.settle(-1,noon+7*MIN);const text=JSON.stringify(b);assert.equal(b.coins,14);
 // 확인 숫자가 맞지 않는 줄은 함께 적은 사본에서 되살린다
 for(const bad of [{phase:'closed'},{phase:['active']},{left:0},{left:26*MIN},{left:null},{goal:0},{rev:-1},{by:'1'},{had:undefined},{until:'9'},{until:undefined},{rest:-1},{at:{}},{past:3},{past:[null]},{sum:undefined}]){
  const raw=JSON.parse(text);Object.assign(raw.runs[0],bad);const r=Book.read(JSON.stringify(raw));r.settle(-1,noon+90*MIN);assert.equal(r.coins,14,JSON.stringify(bad));assert.equal(r.log.length,2)}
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
  const ray=new T.Raycaster(new T.Vector3(SPOTS.tea.at[0],SPOTS.tea.at[1],3),new T.Vector3(0,0,-1));assert.ok(Math.abs(things.reach(ray)-(3-SPOTS.tea.at[2]-.25))<1e-6);assert.equal(things.hit(ray).id,'pilea');
  // 누른 순간에는 무엇을 눌렀는지만 알고, 톡 누른 것이 확실해진 뒤에 따로 알린다
  let shaken=0;for(const o of things.put.values())if(o.id==='pilea')o.thing.tap=()=>shaken++;things.hit(ray);things.reach(ray);assert.equal(shaken,0);things.tap('cup');assert.equal(shaken,0);things.tap('pilea');assert.equal(shaken,1);
  ray.ray.origin.x+=5;assert.equal(things.reach(ray),Infinity);
  // 벽에 건 액자는 벽(room.glb 에서 z -.6455)에 붙는다
  things.sync([{id:'frame',slot:'wall'}],0);scene.updateMatrixWorld(true);const back=new T.Box3().setFromObject(scene.getObjectByName('thing:frame')).min.z+.6455;assert.ok(back>0&&back<.002,'벽과의 틈 '+back);
  // 벽보다 앞으로 나온 세로 나무살(x .114~.126, .362~.374)이 액자를 뚫지 않는다
  {const f=new T.Box3().setFromObject(scene.getObjectByName('thing:frame'));for(const [a,b] of [[.114,.126],[.362,.374]])assert.ok(f.max.x<a-.004||f.min.x>b+.004,'나무살과 겹침 '+f.min.x+' '+f.max.x)}
 }finally{globalThis.document=past}
});
test('다른 일에 내준 집중은 실제로 한 만큼만 세고, 정한 시간이 다른 줄은 섞지 않는다',()=>{
 const run=(o={})=>({id:noon,goal:25,rev:noon,by:1,phase:'active',end:noon+25*MIN,left:25*MIN,had:25*MIN,...o}),book=(...l)=>{const b=new Book();b.track(...l);return b},seen={saw:noon,who:1};
 const odd=[run({until:noon+7*MIN,rest:18*MIN,at:noon+7*MIN,...seen}),run({goal:15,end:noon+15*MIN,left:15*MIN,had:15*MIN}),run({goal:15,rev:noon+MIN,phase:'paused',end:noon+15*MIN,left:14*MIN}),run({goal:15,end:noon+15*MIN,left:15*MIN,had:15*MIN,until:noon+6*MIN,rest:9*MIN,at:noon+6*MIN,...seen})];
 const orders=[[0,1,2,3],[3,2,1,0],[1,3,0,2],[2,0,3,1]].map(o=>book(...o.map(i=>odd[i])));for(const b of orders){assert.ok(b.same(orders[0]));const r=Book.read(JSON.stringify(b));assert.ok(r.same(b));assert.equal(r.coins,b.coins);for(const x of b.toJSON().runs)assert.ok((x.rest??0)<=x.goal*MIN)}
 // 예전 판의 창에서 7분에 그만둔 기록이 있으면, 같은 집중을 하는 중이던 줄도 거기서 끝난다. 다 채운 기록은 줄을 따른다
 for(const min of [7,25]){const old=Book.read(JSON.stringify({log:[{id:noon,end:noon+min*MIN,min,goal:25,coins:min===7?7:30}],owned:[]})),b=book(run());for(const [x,y] of [[old,b],[b,old]]){const m=Book.read(JSON.stringify(x));m.join(y);m.settle(-1,noon+26*MIN);assert.equal(m.coins,min===7?7:30);assert.equal(m.log.length,1);assert.ok(Book.read(JSON.stringify(m)).same(m))}}
});
test('앞서 한 일을 모두 남겨, 멈추고 이은 것이 언제 전해져도 넘어간 때까지 한 만큼으로 같다',()=>{
 const run=(o={})=>({id:noon,goal:25,rev:noon,by:1,phase:'active',end:noon+25*MIN,left:25*MIN,had:25*MIN,...o}),book=(...l)=>{const b=new Book();b.track(...l);return b};
 const paused=run({rev:noon+2*MIN,phase:'paused',end:noon+25*MIN,left:23*MIN}),on=run({rev:noon+7*MIN,end:noon+30*MIN,left:23*MIN,had:23*MIN}),
  both=(a,b,min,what)=>{for(const [x,y] of [[a,b],[b,a]]){const m=Book.read(JSON.stringify(x));m.join(y);m.join(x);assert.deepEqual(m.log.map(f=>f.min),[min],what);const again=Book.read(JSON.stringify(m));assert.ok(again.same(m));assert.deepEqual(again.log,m.log)}};
 // 2분에 멈춘 것까지만 아는 창이 9분에 넘어갔고, 7분에 이은 창은 그 뒤로도 세고 있었거나 끝까지 셌다
 for(const saw of [[run()],[run(),paused]])for(const more of [9,13,14,30]){const a=book(...saw);a.settle(-1,noon+9*MIN);const b=book(run(),paused,on);b.sync(noon,on.end,(30-more)*MIN);both(a,b,4)}
 // 넘어간 것이 다 채운 뒤였으면 채운 것이고, 다시 잇기 전이었으면 멈춘 데까지다
 {const a=book(run(),paused);a.settle(-1,noon+31*MIN);both(a,book(run(),paused,on),25)}
 {const a=book(run(),paused);a.settle(-1,noon+5*MIN);both(a,book(run(),paused,on),2)}
 // 2분에 멈추고 7분에 이은 것을 모르는 창이 25분에 쉬기로 넘어갔다. 그 소식이 언제 와도 20분이다
 for(const news of [25,27,30]){const b=book(run());b.settle(-1,noon+25*MIN);assert.equal(b.coins,30);const a=book(run(),paused,on);a.sync(noon,on.end,(30-news)*MIN);both(b,a,20)}
 // 9분에 넘어간 것을 모르는 창이 12분에 멈추거나 그만둬도, 9분까지 한 4분이다
 for(const quit of [false,true])for(const saw of [[run()],[run(),paused]]){const b=book(...saw);b.settle(-1,noon+9*MIN);const a=book(run(),paused,on);if(quit)a.settle(-1,noon+12*MIN);else a.track(run({rev:noon+12*MIN,phase:'paused',end:noon+30*MIN,left:18*MIN}));both(b,a,4)}
 // 멈춘 채 날을 넘긴 집중은, 넘어간 뒤에 이은 것이 뒤늦게 와도 멈춘 날의 기록이다
 {const eve=new Date(2026,11,15,23,30).getTime(),go={id:7,goal:25,rev:eve,by:1,phase:'active',end:eve+25*MIN,left:25*MIN,had:25*MIN},hold={...go,rev:eve+7*MIN,phase:'paused',end:eve+25*MIN,left:18*MIN,had:undefined},on={...go,rev:eve+36*MIN,end:eve+54*MIN,left:18*MIN,had:18*MIN};
  for(const saw of [[go],[go,hold]]){const a=book(...saw);a.settle(-1,eve+(saw.length>1?35:10)*MIN);both(a,book(go,hold,on),7);a.join(book(go,hold,on));assert.equal(a.today(eve),7);assert.equal(a.today(eve+35*MIN),0)}}
 // 20분에 그만둔 뒤 시각을 10분 되돌렸다. 그것을 모르는 창은 시각으로 15분에 다 채우고 넘어갔다. 멈췄거나, 멈췄다 이은 것도 같다
 for(const [news,min] of [[[],20],[[run({rev:noon+20*MIN,phase:'paused',end:noon+25*MIN,left:5*MIN})],20],[[run({rev:noon+20*MIN,phase:'paused',end:noon+25*MIN,left:5*MIN}),run({rev:noon+22*MIN,end:noon+17*MIN,left:5*MIN,had:5*MIN})],23]]){
  const b=book(run());b.sync(noon,noon+15*MIN,25*MIN);b.settle(-1,noon+15*MIN);assert.equal(b.coins,30);const a=book(run(),...news);if(!news.length)a.settle(-1,noon+20*MIN);both(a,b,min,news.length)}
 // 아무렇게나 멈추고 잇는 창과, 그 소식을 조금만 아는 채 다른 일로 넘어간 창을 견준다. 시각을 아무 때나 되돌려도 실제로 한 시간과 같아야 한다
 for(let seed=0;seed<900;seed++){
  const dice=seeded(seed),news=[],gap=()=>Math.ceil(dice()*9*MIN),stop=Math.ceil(dice()*45*MIN),turn=dice()<.6?Math.ceil(dice()*40*MIN):Infinity,back=Math.ceil(dice()*60*MIN),wall=real=>noon+real-(real>=turn?back:0);let at=0,left=25*MIN,done=0;
  const go=()=>news.push(run({rev:noon+at,end:wall(at)+left,left,had:left}));go();
  for(let k=0;k<5;k++){
   const from=at,span=Math.min(left,gap());at+=span;done+=Math.max(0,Math.min(at,stop)-from);left-=span;if(!left)break;
   news.push(run({rev:noon+at,phase:'paused',end:wall(at)+left,left,had:undefined}));at+=gap();if(k<4)go();
  }
  // 넘어가기 전에 전해진 소식까지만 안다. 하는 중에 시각을 되돌렸으면 끝날 때도 당겨 두었다
  const known=news.filter(r=>r.rev<=noon+stop),some=known.slice(0,1+Math.floor(dice()*known.length)),b=book(...some),last=some.at(-1),shift=turn>last.rev-noon&&turn<=stop?back:0;b.sync(noon,last.end-shift,last.left);b.settle(-1,wall(stop));const min=Math.floor(done/MIN+1e-6);
  for(let k=0;k<3;k++){const m=Book.read(JSON.stringify(b));for(const r of news.map(r=>[dice(),r]).sort((a,b)=>a[0]-b[0]))m.join(book(r[1]));assert.deepEqual(m.log.map(f=>f.min),[min],'난수 '+seed)}
 }
 // 저장된 줄의 어느 값이 깨져도 이미 받은 코인은 그대로고, 예전 줄을 가진 창과 합쳐도 되살아나지 않는다
 const quit=book(run());quit.settle(-1,noon+7*MIN);const late=book(run());late.settle(-1,noon+9*MIN);late.join(book(run(),paused,on));const whole=book(run());whole.sync(noon,noon+25*MIN,0);whole.settle(-1,noon+25*MIN);const fresh=book(run());fresh.sync(noon,noon+25*MIN,0);
 for(const [b,coins] of [[quit,7],[late,0],[whole,30],[fresh,30]]){
  b.carry(40,noon);const text=JSON.stringify(b),spots=[['log'],['kept'],['runs']];for(const list of ['log','kept','runs'])JSON.parse(text)[list].forEach((o,i)=>{spots.push([list,i]);for(const k in o)spots.push([list,i,k])});
  for(const spot of spots)for(const bad of [undefined,null,0,1,'x',noon,noon+77,[],{toString:null},'글']){
   const raw=JSON.parse(text),key=spot.at(-1),at=spot.slice(0,-1).reduce((o,k)=>o[k],raw),was=at[key];at[key]=bad==='글'?typeof was==='number'?String(was):[was]:bad;if(at[key]===was)continue;const r=Book.read(JSON.stringify(raw)),what=spot.join('.')+' '+JSON.stringify(at[key]);assert.equal(r.coins,coins+40,what);assert.equal(r.log.length,2,what);
   if(b===fresh&&r.same(b))continue;
   for(const old of [book(run()),book(run({left:16*MIN})),...r.same(b)?[]:[book(run(),paused)]]){if(b===fresh&&spot[0]!=='runs')continue;const m=Book.read(JSON.stringify(r));m.join(old);m.settle(-1,noon+26*MIN);assert.equal(m.coins,coins+40,what)}
  }
 }
});
test('자리를 두고 다투다 밀린 물건은, 그 뒤에 다른 창에서 옮긴 자리를 지킨다',()=>{
 for(const back of [true,false]){
  const a=new Book(),b=new Book();a.put('vase','tea',noon+1);b.put('pilea','tea',noon+2);a.join(b);b.join(a);assert.equal(a.at('tea').id,'pilea');
  a.put('vase','ledge',noon+3);b.put('glasses','tea',noon+4);if(back)b.put('glasses',null,noon+5);const c=Book.read(JSON.stringify(b));a.join(b);c.join(a);assert.ok(c.same(a));assert.equal(a.at('ledge')?.id,'vase')
 }
});
test('데려온 물건은 그 순간 비어 있는 자리에만 놓인다',()=>{
 const b=rich(200),free=['right','vase','left'];b.put('pilea','right',noon);assert.ok(b.bring('walnut',free,noon+1));assert.equal(b.at('right').id,'pilea');assert.equal(b.at('vase').id,'walnut');
 assert.ok(!b.bring('walnut',free,noon+2));assert.ok(!b.bring('globe',free,noon+2));assert.ok(!b.has('globe'));
 // 맞는 빈자리가 없으면 넣어 둔다
 assert.ok(b.bring('yarn',['right','vase','wall'],noon+3));assert.equal(b.has('yarn').slot,null);assert.equal(b.at('vase').id,'walnut')
});
