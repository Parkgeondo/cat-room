import test from 'node:test';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'virtual',plugins:[{name:'entry',resolveId:id=>id==='virtual'?id:null,load:id=>id==='virtual'?"export * from './src/cloud.ts';export * from './src/crowd.ts';export * from './src/book.ts';export * from './src/store.ts';export * from './src/timer.ts'":null}],resolve:{},cwd:process.cwd()});
const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const {amid,Cloud,Crowd,Book,BOOK,Store,Timer,WHO,address,arrive,depart,shelf,who,BONUS}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const MIN=60000,T0=new Date(2026,11,20,12).getTime();
const drawer=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>void m.set(k,String(v)),removeItem:k=>void m.delete(k)}};
/** 서버와 같은 규칙으로 맡는 가짜 서버. log 에 부른 것을 적는다 */
function desk(){
 const s={rev:0,book:'',look:'',on:true,token:'t',log:[],before:null};
 s.call=async(url,{method,headers,body})=>{
  const u=new URL(url);s.log.push(method);if(!s.on)throw TypeError('끊김');if(headers.authorization!=='Bearer '+s.token)return Response.json({},{status:401});
  if(method==='GET')return Response.json(u.searchParams.get('rev')===String(s.rev)?{rev:s.rev}:{rev:s.rev,book:s.book,look:s.look});
  s.before?.();const b=JSON.parse(body);if(b.rev!==s.rev)return Response.json({error:'behind',rev:s.rev,book:s.book,look:s.look},{status:409});
  s.book=b.book;s.look=b.look;return Response.json({rev:++s.rev})
 };return s
}
const ME={tag:'tag-0001',name:'졸린 호빵',token:'t'};
/** 기기 하나. 앱의 main.ts 와 같은 차례로 잇는다 */
function device(server,now=T0,box=drawer(),me=ME){
 const d={box,now,look:'cheese,plain',timer:new Timer()};
 d.store=new Store(()=>box,d.timer,()=>d.now-T0,shelf(BOOK,me));d.store.open(now);
 // 합칠 때는 컴퓨터의 시각을 쓰므로 시험의 시각으로 바꿔 부른다
 const goods={share:()=>d.store.book.share(),plain:Book.plain,join:t=>d.store.heard(shelf(BOOK,me),t,d.now),look:()=>d.look,wear:l=>{d.look=l}};
 d.cloud=new Cloud('http://x',me,()=>box,goods,server.call);
 d.focus=min=>{d.timer.minutes=min;d.store.turn(n=>d.timer.start('focus',n),undefined,d.now);d.now+=min*MIN;d.store.tick(d.now)};
 d.done=()=>{d.store.turn(()=>d.timer.reset(),undefined,d.now)};return d
}
test('한 기기의 코인과 물건, 모습이 다른 기기에 그대로 나타난다',async()=>{
 const s=desk(),a=device(s);a.focus(60);a.done();a.store.note(b=>b.buy('yarn',a.now),a.now);a.look='siamese,plump';assert.ok(await a.cloud.sync());assert.equal(a.cloud.mood,'saved');
 const b=device(s,a.now);assert.ok(await b.cloud.sync());assert.equal(b.store.book.coins,60+BONUS-60);assert.ok(b.store.book.has('yarn'));assert.equal(b.look,'siamese,plump');
 // 받은 것만으로 다시 올리지 않는다
 assert.equal(s.rev,1);assert.ok(await a.cloud.sync()&&await b.cloud.sync());assert.equal(s.rev,1);
 // 다시 열어도 남아 있다
 assert.equal(device(s,b.now,b.box).store.book.coins,5)
});
test('인터넷 없이 따로 모은 것도 합쳐지고 두 번 세지 않는다',async()=>{
 const s=desk(),a=device(s),b=device(s);await a.cloud.sync();await b.cloud.sync();s.on=false;
 a.focus(25);a.done();b.focus(50);b.done();assert.equal(await a.cloud.sync(),false);assert.equal(a.cloud.mood,'away');s.on=true;
 await a.cloud.sync();await b.cloud.sync();await a.cloud.sync();
 for(const d of [a,b]){assert.equal(d.store.book.coins,75+BONUS*2);assert.equal(d.store.book.log.length,2)}
 assert.equal(a.store.book.share(),b.store.book.share());const {rev}=s;for(const d of [a,b,a,b])await d.cloud.sync();assert.equal(s.rev,rev)
});
test('올리는 사이 다른 기기가 먼저 올렸으면 합쳐서 다시 올린다',async()=>{
 const s=desk(),a=device(s),b=device(s);a.focus(15);a.done();b.focus(30);b.done();
 const first=a.cloud.sync.bind(a.cloud);let once=true;s.before=()=>{if(!once)return;once=false;const o=device(desk());o.focus(40);o.done();s.book=o.store.book.share();s.look='tuxedo,plain';s.rev++};
 assert.ok(await first());assert.equal(a.store.book.coins,55+BONUS*2);assert.equal(Book.read(s.book).coins,55+BONUS*2);
 await b.cloud.sync();assert.equal(b.store.book.coins,85+BONUS*3)
});
test('하는 중인 집중은 맡기지 않아서, 다른 기기가 멋대로 마무리하지 않는다',async()=>{
 const s=desk(),a=device(s),b=device(s);a.timer.minutes=25;a.store.turn(n=>a.timer.start('focus',n),undefined,a.now);a.now+=10*MIN;a.store.tick(a.now);
 await a.cloud.sync();b.now=a.now;await b.cloud.sync();b.focus(15);b.done();await b.cloud.sync();await a.cloud.sync();
 assert.equal(a.timer.phase,'active');assert.equal(b.timer.phase,'ready');assert.equal(b.store.book.log.length,1);
 a.now+=15*MIN;a.store.tick(a.now);assert.equal(a.timer.phase,'done');await a.cloud.sync();await b.cloud.sync();assert.equal(a.timer.phase,'done');
 assert.equal(a.store.book.coins,40+BONUS*2);assert.equal(b.store.book.coins,40+BONUS*2)
});
test('이 브라우저의 기록이 지워져도 계정의 기록을 빈 것으로 덮지 않는다',async()=>{
 const s=desk(),a=device(s);a.focus(50);a.done();await a.cloud.sync();const worn=[...a.box.m].filter(([k])=>k!==shelf(BOOK,ME)),box=drawer();for(const [k,v] of worn)box.setItem(k,v);
 const b=device(s,a.now,box);assert.equal(b.store.book.coins,0);await b.cloud.sync();assert.equal(b.store.book.coins,50+BONUS);assert.equal(Book.read(s.book).coins,50+BONUS)
});
test('로그인하기 전에 모은 것과 하던 집중이 계정으로 옮겨 가고, 나가면 남지 않는다',async()=>{
 const s=desk(),old=device(s);old.focus(30);old.done();await old.cloud.sync();
 const g=device(s,T0,drawer(),null);g.focus(20);g.done();g.timer.minutes=25;g.store.turn(n=>g.timer.start('focus',n),undefined,g.now);assert.ok(g.box.m.has(BOOK));
 // 실제 시각을 쓰는 move 가 시험의 시각과 어긋나지 않게 맞춘다
 const real=Date.now;Date.now=()=>g.now;try{g.store.move(shelf(BOOK,ME))}finally{Date.now=real}
 assert.ok(!g.box.m.has(BOOK)&&g.box.m.has(shelf(BOOK,ME)));assert.equal(g.timer.phase,'active');
 const b=device(s,g.now,g.box);await b.cloud.sync();assert.equal(b.timer.phase,'active');assert.equal(b.store.book.coins,50+BONUS*2);
 const next=device(desk(),g.now,g.box,{...ME,tag:'tag-0002'});assert.equal(next.store.book.coins,0);assert.equal(device(desk(),g.now,g.box,null).store.book.coins,0)
});
test('모습은 새로 고른 쪽을 따르고, 처음 로그인하면 계정의 것을 입는다',async()=>{
 const s=desk(),a=device(s),b=device(s);a.look='tuxedo,slim';await a.cloud.sync();await b.cloud.sync();assert.equal(b.look,'tuxedo,slim');
 b.look='calico,plump';await b.cloud.sync();await a.cloud.sync();assert.equal(a.look,'calico,plump');
 a.look='silver,plain';b.look='tortie,plain';await a.cloud.sync();await b.cloud.sync();await a.cloud.sync();assert.equal(a.look,b.look)
});
test('열쇠가 끝났으면 다시 로그인하게 하고, 기록은 이 브라우저에 남긴다',async()=>{
 const s=desk(),a=device(s);a.focus(25);a.done();s.token='new';assert.equal(await a.cloud.sync(),false);assert.equal(a.cloud.mood,'out');assert.equal(a.store.book.coins,25+BONUS);assert.equal(s.rev,0);
 // 맞추는 사이에 또 불러도 겹쳐 보내지 않는다
 s.token='t';s.log=[];const r=await Promise.all([a.cloud.sync(),a.cloud.sync(),a.cloud.sync()]);assert.deepEqual(r,[true,true,true]);assert.equal(s.log.filter(m=>m==='PUT').length,1)
});
test('카카오에서 돌아온 것만, 떠난 그 브라우저에서만 로그인을 마친다',async()=>{
 const box=drawer(),to=new URL(await depart('https://s','https://a/cat-room/',box,T0));assert.match(to.searchParams.get('challenge'),/^[\w-]{43}$/);assert.equal(to.searchParams.get('back'),'https://a/cat-room/');
 let sent;const call=async(u,o)=>{sent=JSON.parse(o.body);return Response.json({token:'k',tag:'tag-0009',name:'이름'})};
 assert.equal(await arrive('https://s','',box,T0,call),null);assert.deepEqual(await arrive('https://s','#login=abc',box,T0+MIN,call),{token:'k',tag:'tag-0009',name:'이름'});
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(sent.verifier))).toString('base64url');assert.equal(hash,to.searchParams.get('challenge'));
 assert.match(await arrive('https://s','#login=abc',box,T0,call),/시작한 브라우저/);assert.match(await arrive('https://s','#login-error=denied',box,T0,call),/그만두었어요/);
 for(const bad of ['{','{"tag":"../x","name":"a"}','{"tag":"tag-0001"}','3']){box.setItem(WHO,bad);assert.equal(who(()=>box),null)}
 assert.equal(address({protocol:'http:',hostname:'127.0.0.1'}),'http://127.0.0.1:8787');assert.equal(address({protocol:'file:',hostname:''}),'')
});
test('함께 집중하기는 집중하는 동안에만 잇고, 끊기면 점점 뜸하게 다시 잇는다',()=>{
 let who='abc123',look='cheese,plain';const made=[];class Fake{constructor(url,p){Object.assign(this,{url,p,readyState:1,sent:[]});made.push(this)}send(m){this.sent.push(m)}close(){this.shut=true}}
 const c=new Crowd('https://s',()=>({who,look}),()=>{},Fake,()=>1),near=[{id:'1',look:'silver,plain'}];
 c.tick(false,0);assert.equal(made.length,0);c.tick(true,0);c.tick(true,250);assert.equal(made.length,1);assert.equal(made[0].url,'wss://s/live?who=abc123&look=cheese%2Cplain');assert.deepEqual(made[0].p,['sunspot']);
 made[0].onmessage({data:JSON.stringify({total:1,near})});assert.equal(c.total,1);assert.equal(c.near[0].name,'실버');made[0].onmessage({data:'{"total":"x"}'});made[0].onmessage({data:'?'});assert.equal(c.total,1);
 c.tick(true,40000);assert.deepEqual(made[0].sent,['ping']);made[0].onmessage({data:'pong'});c.tick(true,139000);assert.ok(!made[0].shut);
 // 답이 끊기면 버리고 쉬었다가 다시 잇는다
 c.tick(true,141000);assert.ok(made[0].shut);assert.equal(c.total,0);c.tick(true,144000);assert.equal(made.length,1);c.tick(true,145000);assert.equal(made.length,2);
 made[1].onclose();c.tick(true,152000);assert.equal(made.length,2);c.tick(true,153000);assert.equal(made.length,3);
 // 앞서 버린 연결의 소식은 듣지 않는다
 made[0].onmessage({data:JSON.stringify({total:9,near})});assert.equal(c.total,0);
 // 모습을 바꾸거나 새 집중을 시작하면 바로 새로 앉는다
 look='tuxedo,plump';c.tick(true,153500);assert.ok(made[2].shut);assert.equal(made.length,4);assert.match(made[3].url,/tuxedo/);who='def456';c.tick(true,153600);assert.match(made[4].url,/def456/);
 c.tick(false,154000);assert.ok(made[4].shut);
 const none=new Crowd('',()=>({who,look}),()=>{},Fake);none.tick(true,0);assert.equal(made.length,5)
});
test('정말 집중하는 사람의 고양이는 놀러 온 고양이와 다르게 부른다',()=>{
 assert.equal(amid('실버',1),'누군가의 실버와 함께');assert.equal(amid('샴',1),'누군가의 샴과 함께');assert.equal(amid('실버',3),'누군가의 실버 외 2마리와 함께')
});
