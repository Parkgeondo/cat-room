import test from 'node:test';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const entry='grid-entry.ts',b=await rolldown({input:entry,plugins:[{name:'e',resolveId:id=>id===entry?id:null,load:id=>id===entry?`export * from '${process.cwd().replaceAll('\\','/')}/src/book.ts';export * from '${process.cwd().replaceAll('\\','/')}/src/world/grid.ts';`:null}]}),code=(await b.generate({format:'esm'})).output[0].code;await b.close();
const {Book,slots,clash,thing,wares,olds,CELLS,PITCH}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const slot=id=>slots.find(s=>s.id===id),now=1e12,on=b=>b.owned.filter(o=>o.slot);
const rich=()=>{const b=new Book();for(let i=1;i<=40;i++)b.add(i,90*60000,90,now+i);for(const w of wares)assert.ok(b.buy(w.id,now));return b};

test('칸은 한 격자에 고르게 놓이고, 작은 물건은 한 칸, 큰 물건은 네 칸을 쓴다',()=>{
 for(const c of CELLS)assert.ok(Math.abs((c.x+.83)/PITCH-Math.round((c.x+.83)/PITCH))<1e-6,c.id);
 const ids=new Set(CELLS.map(c=>c.id)),book=new Book();
 for(const s of slots)for(const c of s.cover??[])assert.ok(ids.has(c),s.id+' '+c);
 assert.equal(new Set(slots.map(s=>s.id)).size,slots.length);assert.equal(new Set(slots.map(s=>s.name)).size,slots.length);
 const offer=id=>slots.filter(s=>s.cover&&book.fits(id,s.id)&&book.suits(id,s));
 for(const w of [...wares,...olds].filter(w=>!w.hang)){const l=offer(w.id),big=w.size>.06;assert.ok(l.length>=(big?15:30),w.id+' '+l.length);assert.ok(l.every(s=>big?s.cover.length>1:s.cover.length===1),w.id)}
 assert.deepEqual(slots.filter(s=>s.only).map(s=>s.id),['note']);
});
test('창가와 방석 왼쪽에 커피를 놓고 원래 자리를 복원한다',()=>{
 const b=new Book();let t=now;
 for(const id of ['k0+','l1+','m0+','n1+','k3+','k4+','k5+','tea']){
  assert.ok(b.fits('cup',id)&&b.suits('cup',slot(id)),id);
  assert.ok(b.put('cup',id,t++));
  assert.equal(Book.read(JSON.stringify(b)).has('cup').slot,id);
 }
 assert.ok(clash('k3+','leaf')&&clash('k4+','mid')&&clash('n1+','tea'));
 assert.ok(!b.fits('note','k3+'));
});
test('겹치는 칸에 놓으면 하나뿐일 때는 자리를 바꾸고, 여럿이거나 바꿀 수 없으면 서랍에 넣는다',()=>{
 assert.ok(clash('tea','a1')&&clash('c0+','c1+')&&!clash('c0','c1')&&!clash('sill','a1')&&!clash(null,null));
 const b=rich();assert.ok(b.put('walnut','d1',now+1)&&b.put('yarn','d2',now+2)&&b.put('walnut','d2',now+3));assert.equal(b.has('yarn').slot,'d1');
 // 큰 물건끼리는 바꾸고, 작은 물건은 큰 물건이 떠난 네 칸 가운데로 가지 않는다
 assert.ok(b.put('cup','specs',now+4));assert.equal(b.has('glasses').slot,'tea');
 assert.ok(b.put('glasses','c0+',now+5));assert.equal(b.has('walnut').slot,'d2');assert.equal(b.has('yarn').slot,null);assert.equal(b.at('d1').id,'glasses');
 // 한 칸 옆으로 옮겨 제자리와 겹쳐도 스스로를 치우지 않는다
 assert.ok(b.put('glasses','c8+',now+6)&&b.put('glasses','c9+',now+7));assert.equal(b.has('glasses').slot,'c9+');
});
test('겹친 자리를 적은 장부를 어떤 차례로 합쳐도 나중에 놓은 것이 남고, 놓인 물건은 겹치지 않는다',()=>{
 let seed=7;const dice=n=>(seed=(seed*16807)%2147483647)%n,all=[...wares,...olds].map(w=>w.id);
 for(let round=0;round<60;round++){
  const base=JSON.stringify(rich()),books=[0,1,2].map(()=>Book.read(base));
  for(let k=0;k<24;k++){const x=books[dice(3)],id=all[dice(all.length)],l=slots.filter(s=>x.fits(id,s.id));x.put(id,dice(6)?l[dice(l.length)].id:null,now+1000+k*10+round)}
  const join=order=>{const r=Book.read(JSON.stringify(books[order[0]]));for(const i of order.slice(1))r.join(Book.read(JSON.stringify(books[i])));return r},one=join([0,1,2]);
  for(const o of [[2,1,0],[1,0,2],[0,2,1]])assert.ok(join(o).same(one),round+' '+o);assert.ok(Book.read(JSON.stringify(one)).same(one));
  for(const x of [one,...books]){const l=on(x);for(const a of l)for(const c of l)assert.ok(a===c||!clash(a.slot,c.slot),[a.id,a.slot,c.id,c.slot].join())}
 }
});
test('보지 못한 물건이 겹치는 칸에 놓였으면 옮기지 않는다',()=>{
 const b=rich(),seen=b.seats;b.put('walnut','c0',now+1);assert.equal(b.move('glasses','c0+',seen,now+2),false);assert.ok(b.move('glasses','c0+',b.seats,now+3));assert.equal(b.has('walnut').slot,null);
});
test('격자가 없던 때의 장부는 놓아 둔 자리를 그대로 잇는다',()=>{
 const old=Object.entries({walnut:'specs',yarn:'left',cup:'note',glasses:'tea',note:null,vase:'bloom',pilea:'ledge',fern:'hook'}).map(([id,slot],i)=>({id,got:thing(id).home?0:5,paid:0,slot,when:10+i}));
 const b=Book.read(JSON.stringify({log:[],owned:old}));for(const o of old)assert.equal(b.has(o.id).slot,o.slot,o.id);
 assert.ok(!b.suits('walnut',slot('specs'))&&b.suits('walnut',slot('c3')));
});
