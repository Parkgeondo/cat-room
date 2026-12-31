import test from 'node:test';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const load=async file=>{const b=await rolldown({input:file}),code=(await b.generate({format:'esm'})).output[0].code;await b.close();return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))};
const {week,sums,first,spell,dawn}=await load('src/diary.ts'),{Watch,LATE,Flag,claim,shown,chime}=await load('src/bell.ts'),{Timer}=await load('src/timer.ts');
const MIN=60000,at=(d,h=12,m=0)=>new Date(2026,11,d,h,m).getTime();let id=1;
const row=(end,min=25,goal=25)=>({id:id++,end,min,goal,coins:min<5?0:min+(min>=goal?5:0)});
test('이레의 기록은 끝난 날에 담기고, 5분을 못 채운 집중은 세지 않는다',()=>{
 const log=[row(at(20,23,59)),row(at(21,0,0)),row(at(27,23,59),12),row(at(28,0,10),50,50),row(at(28,9),4),row(at(28,8),15,15)],d=week(log,dawn(at(28),-7));
 assert.deepEqual(d.map(d=>d.min),[25,0,0,0,0,0,12]);const now=week(log,dawn(at(28),-6));assert.equal(now[6].at,at(28,0));assert.equal(now[6].min,65);assert.deepEqual(now[6].list.map(f=>f.min),[50,15]);
 // 이웃한 두 이레는 겹치지도 비지도 않는다
 assert.equal(week(log,dawn(at(28),-13))[6].at,dawn(now[0].at,-1));
});
test('이어 온 날은 오늘 아직 하지 않았으면 어제까지를 세고, 하루를 거르면 끊긴다',()=>{
 const log=[row(at(24)),row(at(26)),row(at(27),12),row(at(27))];
 assert.equal(sums(log,at(28)).run,2);assert.equal(sums([...log,row(at(28))],at(28)).run,3);assert.equal(sums(log,at(29)).run,0);assert.equal(sums([...log,row(at(28),3)],at(29)).run,0);assert.equal(sums([],at(28)).run,0);
 const s=sums(log,at(28));assert.equal(s.min,87);assert.equal(s.full,3);
 // 하루치를 한 줄로 이어받은 것은 시간만 더하고 횟수로는 세지 않는다
 const old={id:at(28,0),end:at(28,0),min:75,goal:75,coins:75};assert.deepEqual(sums([old],at(28)),{min:75,full:0,run:1});
 // 이어받은 하루가 5분이 안 되면 이어 온 날로 치지 않는다
 assert.deepEqual(sums([{...old,min:3,goal:3,coins:3}],at(28)),{min:3,full:0,run:0});
 // 5분이 안 되게 맞춰 두던 예전 시계는 끝까지 셌어도 횟수로 세지 않는다
 assert.equal(sums([...log,{...row(at(28),3,3),coins:8}],at(28)).full,3);
 assert.equal(first(log,at(28)),at(24));assert.equal(first([row(at(2),3)],at(28)),at(28));assert.deepEqual([0,59,60,125].map(spell),['0분','59분','1시간','2시간 5분']);
});
test('끝난 순간을 한 번만 알리고, 그만두거나 이미 끝난 채로 열면 알리지 않는다',()=>{
 const t=new Timer(),w=new Watch(),now=at(28);assert.equal(w.look(t,now),undefined);t.start('focus',now,7);assert.equal(w.look(t,now),undefined);
 t.toggle(now+MIN);w.look(t,now+MIN);t.toggle(now+2*MIN);w.look(t,now+2*MIN);const end=now+26*MIN;t.update(end);assert.deepEqual(w.look(t,end),{kind:'focus',id:7,late:false});assert.equal(w.look(t,end+250),undefined);
 t.start('break',end,8);w.look(t,end);t.update(end+5*MIN);assert.equal(w.look(t,end+5*MIN).kind,'break');
 t.start('focus',end,9);w.look(t,end);t.quit(end+10*MIN);assert.equal(w.look(t,end+10*MIN),undefined);
 // 앱을 닫아 두었거나 컴퓨터가 잤으면 늦게 안 것이다
 t.start('focus',now,10);w.look(t,now);t.update(now+60*MIN);assert.equal(w.look(t,now+60*MIN).late,true);assert.ok(LATE>60000);
 // 닫아 둔 사이 끝난 것은 5초 만에 다시 열어도 늦게 안 것이다. 여는 사이에 끝난 것은 제때 안 것이다
 for(const [seen,late] of [[5000,true],[-3000,false]]){const v=new Watch();t.start('focus',now,11);const over=now+25*MIN;v.look(t,over+seen);t.update(over+5000);assert.equal(v.look(t,over+5000).late,late)}
 const shut=new Timer();shut.phase='done';assert.equal(new Watch().look(shut,now),undefined);
});

const source=readFileSync('src/main.ts','utf8').replaceAll('\r\n','\n'),rest=()=>new Promise(r=>setImmediate(r));
/** main.ts 의 from 부터 to 앞까지를 w 안에서 돌려 out 을 꺼낸다 */
const piece=(from,to,w,out,ahead='')=>{const i=source.indexOf(from),j=source.indexOf(to,i);assert.ok(i>0&&j>i,from);return new Function('w',`let {on,muted,voice}=w;const {${Object.keys(w).filter(k=>!['on','muted','voice'].includes(k))}}=w;${stripTypeScriptTypes(ahead+source.slice(i,j))};return ${out}`)(w)};
/** 안내를 띄우는 부분 */
const notices=source.slice(source.indexOf('let firm=false'),source.indexOf('function update()'));
/** 창 여럿이 함께 쓰는 저장소와 자물쇠. lag 이면 다른 창이 적은 것이 아직 보이지 않는다 */
const shared=(saved={},lag=false)=>{
 const held=new Set(),lines=[];
 return {saved,held,Line:class{constructor(){lines.push(this)}postMessage(data){for(const l of lines)if(l!==this)l.onmessage?.({data})}},box(){const mine={...saved};return {getItem:k=>(lag?mine:saved)[k]??null,setItem(k,v){mine[k]=saved[k]=v}}},
  locks:{request(name,o,f){assert.equal(o.ifAvailable,true);const free=!held.has(name);if(free)held.add(name);return Promise.resolve().then(()=>f(free?{name}:null))}}}};
const on={'sunspot:notify:v1':'1'};
test('다른 창을 보고 있을 때만 창 밖에 알리고, 늦게 알았거나 다른 창이 이미 맡았으면 안내만 남긴다',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const make=(many,o={})=>{
  const out={said:[],posts:[],tolls:[],shut:0,see:{},wait:[],bar:{hidden:true,set textContent(s){out.said.push(s)}}},panel={open:false},timer=new Timer(),log=[],box=many.box();
  class Notification{static permission=o.permission??'granted';constructor(head,{body}){if(o.phone)throw new TypeError('x');out.posts.push(head+'/'+body)}close(){out.shut++}}
  const listen=(k,f)=>{const g=out.see[k];out.see[k]=()=>{g?.();f()}},document={title:'내 곁의 고양이',hidden:!!o.hidden,hasFocus:()=>!o.away,addEventListener:listen};
  const w={document,q:s=>s==='#loading'?{}:out.bar,getComputedStyle:()=>({visibility:'hidden'}),panel,thing:id=>({name:id}),clearTimeout(){out.wait=[]},window:{setTimeout(f){out.wait=[f];return 1},Notification,BroadcastChannel:1,focus(){},addEventListener:listen},BroadcastChannel:many.Line,Notification,navigator:{locks:o.old?undefined:many.locks},localStorage:box,Watch,Flag,claim,timer,store:{book:{log,has:()=>null},bumped:new Map()},spell,toll:k=>out.tolls.push(k),Date:{now:()=>out.now}};
  const kit=piece('const title=document.title','/** 알림을 켜는 일이 끝나기를',w,'{ended,news,toast}',`let to=0;${notices}`),f=()=>{kit.ended();kit.news()};out.toast=kit.toast;out.panel=panel;
  out.pass=ms=>{for(let i=0;i<ms/200&&out.wait.length;i++)out.wait.shift()()};
  out.run=async(kind,id,late=0)=>{out.now=at(28);timer.start(kind,out.now,id);f();out.now+=timer.duration+late;timer.update(out.now);if(kind==='focus')log.push({...row(out.now),id});f();f();await rest()};out.news=kit.news;out.doc=document;out.o=o;return out};
 const a=make(shared({...on}),{hidden:true});await a.run('focus',5);assert.deepEqual(a.said,[]);assert.deepEqual(a.tolls,['focus']);assert.equal(a.posts.length,1);a.doc.hidden=false;a.see.visibilitychange();assert.equal(a.shut,1);
 a.news();assert.deepEqual(a.said,['25분 동안 함께했어요. 코인 30개를 받았어요']);a.pass(4000);assert.equal(a.bar.hidden,true);
 await a.run('break',6);assert.deepEqual(a.tolls,['focus','break']);assert.equal(a.posts.length,1); // 이 창을 보고 있다
 assert.equal(a.said.at(-1),'쉬는 시간이 끝났어요');await a.run('demo',7);assert.equal(a.said.length,2);
 // 창은 보이지만 다른 프로그램을 쓰고 있다. 돌아오면 visibilitychange 없이 focus 만 온다
 const b=make(shared({...on}),{away:true});await b.run('focus',5);assert.equal(b.posts.length,1);b.o.away=false;b.see.focus();assert.equal(b.shut,1);
 for(const [saved,o] of [[{},{}],[on,{permission:'denied'}],[on,{phone:true}]]){const c=make(shared({...saved}),{hidden:true,...o});await c.run('focus',5);c.doc.hidden=false;c.news();assert.deepEqual([c.posts.length,c.tolls.length,c.said.length],[0,1,1])}
 const late=make(shared({...on}),{hidden:true});await late.run('focus',5,LATE+1000);late.doc.hidden=false;late.news();assert.deepEqual([late.posts.length,late.tolls.length,late.said.length],[0,0,1]);
 // 두 창이 같은 집중을 함께 알아챘다. 서로 적은 것이 아직 보이지 않아도, 자물쇠가 없는 브라우저여도 한 번만 띄운다
 for(const [lag,old] of [[true,false],[false,false],[false,true]]){const many=shared({...on},lag),x=make(many,{hidden:true,old}),y=make(many,{hidden:true,old});await Promise.all([x.run('focus',5),y.run('focus',5)]);assert.equal(x.posts.length+y.posts.length,1);
  await Promise.all([x.run('break',6),y.run('break',6)]);assert.equal(x.posts.length+y.posts.length,2)}
 // 다른 창이 띄운 알림도 이 앱으로 돌아오면 거두고, 이 앱의 다른 창을 보고 있었으면 바로 거둔다
 {const many=shared({...on}),x=make(many,{hidden:true}),y=make(many,{hidden:true});await x.run('focus',5);assert.deepEqual([x.posts.length,x.shut],[1,0]);y.doc.hidden=false;y.see.visibilitychange();assert.equal(x.shut,1);await x.run('break',6);assert.deepEqual([x.posts.length,x.shut],[2,2])}
 // 다른 창에서 켜고 끈 것을 바로 따른다
 const many=shared(),x=make(many,{hidden:true});many.saved['sunspot:notify:v1']='1';await x.run('focus',5);assert.equal(x.posts.length,1);many.saved['sunspot:notify:v1']='0';await x.run('focus',8);assert.equal(x.posts.length,1);
 // 끝났다는 안내는 다른 프로그램을 쓰는 동안 사라지지 않고, 돌아온 뒤에 다 보이고 나서 거둔다. 초점을 알려 주지 않는 브라우저에서는 화면을 누른 것으로 안다
 for(const how of ['focus','press']){const z=make(shared(),{away:true});await z.run('focus',5);assert.equal(z.bar.hidden,false);z.pass(60000);assert.equal(z.bar.hidden,false);if(how==='focus')z.o.away=false;else z.see.pointerdown();z.pass(3000);assert.equal(z.bar.hidden,false);z.pass(1000);assert.equal(z.bar.hidden,true)}
 // 숨겨 둔 창으로 돌아오면 그사이 끝난 것을 모아 한 번에 알리고, 그 뒤에 온 보통 안내가 덮지 못한다
 {const z=make(shared(),{hidden:true});await z.run('focus',5);await z.run('break',6);await z.run('focus',7);await z.run('break',8);assert.deepEqual(z.said,[]);z.doc.hidden=false;z.news();z.toast('사진');assert.deepEqual(z.said,['50분 동안 함께했어요. 코인 60개를 받았어요. 쉬는 시간도 끝났어요']);z.pass(4000);assert.equal(z.said.at(-1),'사진');z.pass(4000);z.news();assert.equal(z.said.length,2)}
 // 한 창에서 다 보였으면 다른 창에서 또 알리지 않는다
 {const many=shared(),y=make(many,{hidden:true}),z=make(many);await y.run('focus',5);await z.run('focus',5);z.pass(4000);y.doc.hidden=false;y.news();assert.deepEqual([z.said.length,y.said.length],[1,0])}
 // 다른 창이 쉬는 시간만 보였으면, 이 창이 아직 못 알린 집중은 남는다
 {const many=shared({...on}),y=make(many);y.panel.open=true;await y.run('focus',5);const z=make(many);await z.run('break',6);await y.run('break',6);z.pass(4000);y.panel.open=false;y.news();assert.deepEqual(y.said,['25분 동안 함께했어요. 코인 30개를 받았어요']);assert.deepEqual(z.said,['쉬는 시간이 끝났어요']);
  // 다른 창이 이미 보인 것을 늦게 알아챘으면 다시 알리지 않는다
  const late=make(many,{hidden:true});await z.run('focus',7);z.pass(4000);await late.run('focus',7);late.doc.hidden=false;late.news();assert.deepEqual([late.said.length,late.tolls.length,late.posts.length],[0,0,0])}
 // 안내가 거의 끝난 때 또 끝났으면, 늘어난 글을 처음부터 다시 보인다
 {const z=make(shared());await z.run('break',6);z.pass(3400);assert.equal(z.bar.hidden,false);z.panel.open=true;await z.run('focus',7);z.pass(9000);z.panel.open=false;z.pass(3400);assert.equal(z.bar.hidden,false);assert.equal(z.said.at(-1),'쉬는 시간이 끝났고, 25분 동안 함께했어요. 코인 30개를 받았어요');z.pass(400);assert.equal(z.bar.hidden,true);z.news();assert.equal(z.bar.hidden,true)}
 // 안내하는 도중에 창을 숨겼고 다른 창이 그것을 다 보였으면, 돌아와도 잠깐이라도 다시 보이지 않는다
 {const many=shared(),z=make(many);await z.run('focus',5);z.pass(1000);z.doc.hidden=true;new many.Line().postMessage([5]);assert.equal(z.bar.hidden,true);z.doc.hidden=false;z.news();assert.equal(z.bar.hidden,true)}
 // 거의 끝난 때 다른 창이 쉬는 시간만 보였다고 해도, 남은 집중 안내가 앞당겨 끝나지 않는다
 {const many=shared(),z=make(many),got=[];new many.Line().onmessage=({data})=>got.push(data);z.panel.open=true;await z.run('focus',5);await z.run('break',6);z.panel.open=false;z.news();z.pass(3400);const l=new many.Line();l.postMessage([6]);l.postMessage([6]);assert.equal(z.bar.hidden,false);assert.equal(z.said.at(-1),'25분 동안 함께했어요. 코인 30개를 받았어요');z.pass(400);assert.equal(z.bar.hidden,true);assert.deepEqual(got.filter(d=>Array.isArray(d)).at(-1),[5])}
 // 누가 맡을지 정해지는 사이 이 창에서 다 보았으면, 다시 나가 있어도 창 밖에 띄우지 않는다
 {const many=shared({...on});let give;many.locks.request=(n,o,f)=>new Promise(r=>{give=()=>r(f({}))});const x=make(many,{away:true});await x.run('focus',5);x.o.away=false;x.pass(4000);x.o.away=true;give();await rest();assert.equal(x.posts.length,0)}
 // 누가 맡을지 기다리는 사이 다른 창에서 알림을 껐으면 띄우지 않는다
 {const many=shared({...on}),x=make(many,{hidden:true}),done=x.run('focus',5);many.saved['sunspot:notify:v1']='0';await done;assert.equal(x.posts.length,0);
  // 그사이 다른 창에서 다 보인 것도 띄우지 않는다
  many.saved['sunspot:notify:v1']='1';const next=x.run('focus',6);new many.Line().postMessage([6]);await next;assert.equal(x.posts.length,0)}
});
test('켬과 끔은 다른 창에서 바꾼 것을 따르고, 저장하지 못하면 이 창에서 고른 것이 남는다',()=>{
 const {saved,box}=shared(),a=new Flag('k',box),b=new Flag('k',box);assert.equal(a.on,false);b.set(true);assert.equal(a.heed(),true);a.set(false);assert.equal(b.heed(),false);assert.equal(saved.k,'0');
 const full=new Flag('k',()=>({getItem:()=>'0',setItem(){throw Error('가득 참')}}));full.set(true);assert.equal(full.heed(),true);
 const shut=new Flag('k',()=>{throw Error('막힘')});shut.set(true);assert.equal(shut.heed(),true)
});
test('종은 소리를 낼 수 있는 한 창에서만 울리고, 끄면 남은 음과 울음까지 거둔다',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const make=(many,o={})=>{
  const out={rung:0,cut:0,cries:0,heard:null},box=many.box();
  const audio={state:'suspended',currentTime:0,resume:()=>{if(o.locked)return new Promise(()=>{});audio.state='running';return Promise.resolve()}},quiet=new Flag('sunspot:quiet:v1',()=>box);
  const w={on:false,muted:quiet.on,voice:{has:()=>true,play(){out.cries++}},quiet,known:new Set(),notify:new Flag('n',()=>box),wake:()=>audio,master:{},chime(){out.rung++;return {long:5,stop(){out.cut++}}},rangKey:'r',mine:(k,id)=>claim(k,id,many.locks,()=>box),window:{addEventListener:(_,f)=>{out.heard=f}},loudKey:'l',gauge(){},measure(v){out.loud=v},level:60,switches(){},still(){},view:{hush(){}},yard:{open(){},shut(){}},audio:{suspend:async()=>{}},setInterval(){},toast(){},icon(){},volume(){},q:()=>({setAttribute(){}})};
  out.audio=audio;return Object.assign(out,piece('/** 종이 다 울리는 때와','/** 소리 크기를 고르는 막대를',w,'{toll,listen,muted:()=>muted,until:()=>tolling}'))};
 // 두 창에서 함께 알아챘다
 {const many=shared({},true),a=make(many),b=make(many);a.toll('focus',5);b.toll('focus',5);await rest();assert.equal(a.rung+b.rung,1);t.mock.timers.tick(4600);assert.equal(a.cries+b.cries,1)}
 // 한 번도 누르지 않아 소리를 낼 수 없는 창이 먼저 알아챘으면 다른 창이 울린다
 {const many=shared(),a=make(many,{locked:true}),b=make(many);a.toll('focus',5);t.mock.timers.tick(1600);await rest();b.toll('focus',5);await rest();assert.deepEqual([a.rung,b.rung],[0,1])}
 // 다른 창에서 소리를 다시 켰거나 껐으면 알림이 오기 전이라도 그대로 따른다
 {const many=shared({'sunspot:quiet:v1':'1'}),a=make(many),b=make(many);assert.ok(b.muted());void a.listen(true);b.toll('focus',5);await rest();assert.equal(b.rung,1);assert.equal(b.loud,60); // 막대를 끝까지 내려 껐던 창도 크기를 되찾는다
  void a.listen(false);b.toll('focus',6);await rest();assert.equal(b.rung,1);assert.ok(b.muted())}
 // 울리는 도중에 이 창에서 끄든 다른 창에서 끄든 남은 음이 나중에 울리지 않는다
 for(const far of [false,true]){const many=shared(),a=make(many),b=make(many);a.toll('focus',5);await rest();assert.equal(a.rung,1);if(far){void b.listen(false);a.heard({key:'sunspot:quiet:v1'})}else void a.listen(false);assert.equal(a.cut,1);void a.listen(true);t.mock.timers.tick(9000);assert.equal(a.cries,0)}
 // 누가 맡을지 정해질 때까지는 소리를 재우지 않고, 맡지 않게 되면 바로 재울 수 있다
 for(const ok of [true,false]){let give;const many=shared();many.locks.request=(n,o,f)=>new Promise(r=>{give=()=>r(f(ok?{}:null))});const a=make(many);a.toll('focus',5);await rest();assert.deepEqual([a.until(),a.rung],[Infinity,0]);give();await rest();assert.deepEqual([a.until(),a.rung],ok?[6,1]:[0,0])}
 // 정해지는 사이 껐다 켜서 소리가 자고 있으면, 깨워서 울리거나 깨우지 못하면 그만둔다
 for(const wakes of [true,false]){let give;const many=shared();many.locks.request=(n,o,f)=>new Promise(r=>{give=()=>r(f({}))});const o={},a=make(many,o);a.toll('focus',5);await rest();void a.listen(false);void a.listen(true);await rest();a.audio.state='suspended';o.locked=!wakes;give();await rest();t.mock.timers.tick(1600);await rest();assert.equal(a.rung,wakes?1:0)}
 // 거둔 종은 이어진 곳을 끊고 예약한 음도 모두 멈춘다
 const node=[],ctx={currentTime:0,createOscillator(){const o={frequency:{},connect:x=>x,start(){},stop(t){o.end=t},end:0};node.push(o);return o},createGain:()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect:x=>x,disconnect(){node.cut=true}})};
 const {long,stop}=chime(ctx,{},'focus');assert.ok(long>3&&node.length===18&&node.every(o=>o.end>0));stop();assert.ok(node.cut&&node.every(o=>o.end===undefined));
});
test('알림을 켤 때 정말 떴는지 보고, 켜지 못하면 까닭을 그 창 안에 적는다',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const make=(answer,sign)=>{
  const box=shared().box(),notify=new Flag('n',()=>box),b={setAttribute(k,v){b[k]=v}},p={setAttribute(){}},panel={open:true},w={notify,panel,window:{Notification:1},add:(_,tag)=>tag==='button'?b:p,switches:undefined,title:'가 | 나 — 다',allows:()=>answer==='granted',shown,document:{querySelector:()=>b},q:()=>p,Notification:{requestPermission:async()=>answer},post(head){assert.equal(head,'가');if(sign==='none')return;const n={};setImmediate(()=>sign&&n[sign]?.());return n}};delete w.switches;
  const n={open:false,shows:0,showModal(){this.open=true;this.shows++}},head={},body={};w.q=s=>({'#notice':n,'#notice h2':head,'#notice p':body})[s]??p;
  return {notify,b,p,panel,n,head,body,...piece('/** 알림을 켜는 일이 끝나기를','/** 목록을 다시 그려도',w,'{bell,bells}')}};
 for(const [answer,sign,want,say] of [['granted','onshow',true,/시험 삼아/],['granted','onerror',false,/컴퓨터의 알림 설정/],['granted','none',false,/띄울 수 없어요/],['denied','',false,/막아 두었어요/],['default','',false,/허용을 골라/]]){
  const m=make(answer,sign),done=m.bell(true);assert.equal(m.b['aria-busy'],'true');void m.bell(true);await done;assert.equal(m.notify.on,want,answer+sign);assert.match(m.body.textContent,say);assert.equal(m.n.shows,1);assert.equal(m.head.textContent,want?'알림을 켰어요':'알림을 켜지 못했어요');
  // 켜지 못한 까닭은 설정을 고치러 다녀올 수 있게 단추 아래에도 남는다
  if(want)assert.equal(m.p.textContent,'');else assert.match(m.p.textContent,say);
  assert.equal(m.b['aria-checked'],String(want));assert.equal(m.b['aria-busy'],'false')}
 // 떴는지 알려 주지 않는 브라우저에서는 켜 두고, 보이지 않으면 볼 곳을 적는다
 const m=make('granted',''),done=m.bell(true);await rest();t.mock.timers.tick(5000);await done;assert.equal(m.notify.on,true);assert.match(m.body.textContent,/보이지 않으면/);m.n.open=false;await m.bell(false);assert.equal(m.n.shows,1);assert.equal(m.notify.on,false);assert.equal(m.p.textContent,'');
 // 답을 기다리다 창을 닫았으면, 켜지 못한 까닭을 다음에 열 때 보이고 그다음에는 지운다
 const f=make('granted','onerror'),wait=f.bell(true);f.panel.open=false;await wait;assert.equal(f.n.shows,0);f.panel.open=true;f.bells();assert.match(f.p.textContent,/컴퓨터의 알림 설정/);f.bells();assert.equal(f.p.textContent,'')
});
test('자정에 서머타임이 시작하는 곳에서도 날이 어긋나지 않고, 고른 날이 사라지면 새로 고른 날을 짚는다',()=>{
 const was=process.env.TZ;try{
  process.env.TZ='America/Santiago';const t=(d,h,m=0)=>new Date(2026,8,d,h,m).getTime();assert.equal(new Date(t(6,0)).getHours(),1);
  const log=[row(t(5,12)),row(t(6,12)),row(t(7,0,30))];assert.equal(sums(log.slice(0,2),t(6,13)).run,2);assert.equal(sums(log,t(7,13)).run,3);assert.deepEqual(week(log,dawn(t(7,13),-6)).map(d=>d.min),[0,0,0,0,25,25,25])
 }finally{if(was===undefined)delete process.env.TZ;else process.env.TZ=was}
 assert.ok(source.includes("if(d.at===chosen)b.dataset.safe='';"));
 // 저절로 다시 그릴 때는 짚은 단추가 보이게 넘기지 않고 읽던 곳에 둔다
 assert.ok(source.includes("else detail(page);o.scrollTop=top},undefined,page!=='diary'&&page!=='account')"));for(const reveal of [true,false]){const b={dataset:{key:'a'},focus(o){b.how=o}},o={querySelectorAll:()=>[b]};piece('function hold(','/** 시계를 고친다. was',{document:{activeElement:b}},'hold')(o,()=>{},()=>null,reveal);assert.deepEqual(b.how,{preventScroll:!reveal})}
});
