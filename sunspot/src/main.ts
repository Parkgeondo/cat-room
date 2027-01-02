import {take} from './pack';
import {createDesk} from './scene';
import {SETS} from './world/drawer';
import {isBed,Outside,type Bed} from './birds';
import {Voice} from './voice';
import {unpack} from './clips';
import type {Ears} from './cat/noises';
import {Timer} from './timer';
import {Book,LEAST,clash,olds,slots,thing,wares} from './book';
import {BOOK,Store} from './store';
import {address,arrive,Cloud,depart,shelf,WHO,who} from './cloud';
import {comer,Crowd,HALL,type Near} from './crowd';
import {MOVE,receive} from './move';
import {Stray} from './stray';
import {Awake} from './awake';
import {carried,dawn,first,spell,sums,week} from './diary';
import {chime,claim,Flag,shown,Watch} from './bell';
import {dial} from './dial';
import {watchText} from './text-swap';
import {BUILDS,COATS,lookKey,parse,write,type Look} from './cat/looks';
const q=(sel:string)=>document.querySelector<HTMLElement>(sel)!;
const paths:Record<string,string>={
 camera:'M13.7 4H10.3Q9.5 4 9.056 4.666L7.944 6.334Q7.5 7 6.7 7H5A2 2 0 0 0 3 9V18A2 2 0 0 0 5 20H19A2 2 0 0 0 21 18V9A2 2 0 0 0 19 7H17.3Q16.5 7 16.056 6.334L14.944 4.666Q14.5 4 13.7 4ZM15 13A3 3 0 1 1 9 13A3 3 0 1 1 15 13Z',
 close:'M6 6l12 12M18 6 6 18',expand:'M3 9V4A1 1 0 0 1 4 3H9M15 3H20A1 1 0 0 1 21 4V9M21 15V20A1 1 0 0 1 20 21H15M9 21H4A1 1 0 0 1 3 20V15',
 mute:'M10 5.56924A.65 .65 0 0 0 8.89038 5.10962L5.293 8.707Q5 9 4.586 9H4A2 2 0 0 0 2 11V13A2 2 0 0 0 4 15H4.586Q5 15 5.293 15.293L8.89038 18.89038A.65 .65 0 0 0 10 18.43076ZM16 9L22 15M16 15L22 9',
 music:'M10 5.56924A.65 .65 0 0 0 8.89038 5.10962L5.293 8.707Q5 9 4.586 9H4A2 2 0 0 0 2 11V13A2 2 0 0 0 4 15H4.586Q5 15 5.293 15.293L8.89038 18.89038A.65 .65 0 0 0 10 18.43076ZM15 8Q19 12 15 16M18 4Q26 12 18 20',
 down:'M6 9l6 6 6-6',plus:'M12 5v14M5 12h14',swap:'M4 8h15l-4-4M20 16H5l4 4',check:'M5 12.5l4.5 4.5L19 7.5',
 cat:'M3 11V5.05971A.6 .6 0 0 1 3.9087 4.54522L7.65 6.79Q8 7 8.4 6.905Q12 6.095 15.6 6.905Q16 7 16.35 6.79L20.0913 4.54522A.6 .6 0 0 1 21 5.05971V11Q24 21 12 21T3 11ZM7.75 11.75V12.75M16.25 11.75V12.75M11 16H13',
 near:'M3 8V4A1 1 0 0 1 4 3H8M16 3H20A1 1 0 0 1 21 4V8M21 16V20A1 1 0 0 1 20 21H16M8 21H4A1 1 0 0 1 3 20V16M7 12V8.93426A.5 .5 0 0 1 7.77735 8.51823L9.748 9.832Q10 10 10.303 10H13.697Q14 10 14.252 9.832L16.22265 8.51823A.5 .5 0 0 1 17 8.93426V12Q17 17 12 17T7 12Z',
 dress:'M12 11.5c-2.6 0-5 3.2-5 5.7C7 19.1 8.4 20 9.9 20c.9 0 1.3-.3 2.1-.3s1.2.3 2.1.3c1.5 0 2.9-.9 2.9-2.8 0-2.5-2.4-5.7-5-5.7z',
 play:'M6 5.78956A1 1 0 0 1 7.5241 4.93791L17.6159 11.14834A1 1 0 0 1 17.6159 12.85166L7.5241 19.06209A1 1 0 0 1 6 18.21044Z',pause:'M6 6.5A1.5 1.5 0 0 1 9 6.5V17.5A1.5 1.5 0 0 1 6 17.5ZM15 6.5A1.5 1.5 0 0 1 18 6.5V17.5A1.5 1.5 0 0 1 15 17.5Z',
 spark:'M10 4q0 9-8 9 8 0 8 9 0-9 8-9-8 0-8-9M18 2v6M15 5h6',
 home:'M3 11L11.4 3.53333Q12 3 12.6 3.53333L21 11M5 10V19A2 2 0 0 0 7 21H17A2 2 0 0 0 19 19V10',
 coin:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM8.5 13V9.98189A.5 .5 0 0 1 9.29409 9.57752L10.49 10.44727Q10.7 10.6 10.96 10.6H13.04Q13.3 10.6 13.51 10.44727L14.70591 9.57752A.5 .5 0 0 1 15.5 9.98189V13A3.5 3.5 0 0 1 8.5 13Z',
 chart:'M5 20v-6M12 20V4M19 20V10',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 back:'M3 11a9 9 0 1 1 1 6M3 4v7h7',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9.3 9a2.7 2.7 0 1 1 3.8 2.47Q12 11.9 12 13M12 17.1h.01',
 cloud:'M7.34 18.86A4.90882 4.90882 0 0 1 6.752 9.06A5.88 5.88 0 0 1 18.022 10.334A4.312 4.312 0 0 1 17.63 18.86Z'
};
/** 작아서 속을 비우면 뭉치는 곳은 선 대신 채운다 */
const solid:Record<string,string>={dress:[[4,11],[9,5.2],[15,5.2],[20,11]].map(([x,y])=>`M${x-1.75} ${y}a1.75 2.2 0 1 0 3.5 0 1.75 2.2 0 1 0-3.5 0`).join('')};
function icon(id:string){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="'+paths[id]+'"/>'+(solid[id]?'<path fill="currentColor" stroke="none" d="'+solid[id]+'"/>':'')+'</svg>'}
document.querySelectorAll<HTMLElement>('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i!));
const timer=new Timer(),modes=['둘이서만','친구 맞이','놀러 보내기'];
/** 친구 맞이와 놀러 보내기, 20초 체험을 화면에 내놓을지. 지금은 숨겨 두고, 예전에 골라 둔 방문도 그동안은 보이지 않는다 */
const VISITS:boolean=false,visiting=()=>VISITS?timer.visit:guest?1:0;
/** 로그인한 계정. 장부는 계정마다 다른 자리에 적는다 */
let me=who(()=>localStorage);
const photoKey='sunspot:photo:v1',store=new Store(()=>localStorage,timer,undefined,shelf(BOOK,me)),awake=new Awake();
const note:Store['note']=change=>store.note(change);
store.open(Date.now());
const panel=q('#panel') as HTMLDialogElement;
let view:Awaited<ReturnType<typeof createDesk>>|undefined,lastView='',to=0,page='';
/** 지금 떠 있는 안내가 꼭 보아야 하는 것인지와, 그 뒤에 이어서 띄울 보통 안내(그때도 맞는 말인지 함께) */
let firm=false,later:[string|(()=>string),()=>boolean]|null=null,left=0,said='',live:(()=>string)|null=null;
/** 안내를 잠깐 띄운다. must 는 꼭 보아야 하는 안내라 뒤에 온 것이 덮지 못한다. 떠 있는 사이 글이 달라질 수 있으면 그때의 글을 주는 함수를 넣고, 빈 글이 되면 거둔다. 뒤에 온 것은 마지막 하나만, 그때도 맞는 말이면(still) 그다음에 뜬다. 기다리는 사이 글이 달라질 수 있으면 글 대신 그때의 글을 주는 함수를 넣는다 */
function toast(s:string|(()=>string),must:boolean|(()=>string)=false,still=()=>true){
 if(firm){later=[s,still];return}
 firm=!!must;live=typeof must==='function'?must:null;left=must?3600:2400;q('#toast').textContent=said=typeof s==='function'?s():s;q('#toast').hidden=false;clearTimeout(to);to=window.setTimeout(fade,200)
}
/** 기다리는 사이 한 번이라도 맞지 않게 된 안내는, 나중에 다시 맞게 되어도 다른 일의 것이므로 버린다. 다른 창의 알림을 들을 때마다도 살핀다 */
function weed(){if(later&&!later[1]())later=null}
/** 떠 있는 안내의 글을 지금에 맞춘다. 알릴 것이 없어졌으면 바로 거두게 한다 */
function sync(){if(live){const s=live();if(!s)left=0;else if(s!==said)q('#toast').textContent=said=s}}
/** 0.2초마다 남은 시간을 줄이다가, 다 보인 안내를 거두고 다음 것을 띄운다. 꼭 보아야 하는 안내는 가려진 동안의 시간을 치지 않는다 */
function fade(){
 weed();sync();
 if(!firm||!covered()&&!(telling&&away()&&!met))left-=200;if(left>0){to=window.setTimeout(fade,200);return}
 q('#toast').hidden=true;live=null;read();
 // 기다리던 안내도 볼 수 있을 때까지 미룬다. 판 뒤에서 떴다가 사라지면 보지 못한다
 if(later&&covered()){to=window.setTimeout(fade,200);return}
 firm=false;news();moved();if(later&&!firm){const [s,still]=later;later=null;if(still())toast(s)}
}
/** 안내를 띄워도 볼 수 없는 때. 창이 가려졌거나, 판이 화면을 흐리게 덮고 있거나, 아직 여는 중이다. 여는 화면은 hidden 이 된 뒤에도 원이 다 커질 때까지 보이므로 실제로 보이는지를 본다 */
const covered=()=>document.hidden||panel.open||getComputedStyle(q('#loading')).visibility!=='hidden';
function button(sel:string,label:string,image:string){
 const b=q(sel);if(b.dataset.key===label)return;b.dataset.key=label;
 b.querySelector('span')!.textContent=label;b.querySelector('i')!.innerHTML=icon(image)
}
/** 아직 보지 못한 끝남: 함께한 분과 받은 코인, 마지막에 끝난 것이 쉬는 시간인지. 여러 번 끝났으면 모아서 한 번에 알린다 */
type Ends={id:number,min:number,coins:number,rest:boolean};
/** telling 은 지금 그것을 알리고 있는지, met 는 알리는 사이 화면을 눌렀는지, known 은 이 창이나 다른 창에서 이미 다 보인 것 */
let ends:Ends[]=[],telling=false,met=false;const known=new Set<number>();
const words=(l:Ends[])=>{const all=(k:'min'|'coins')=>l.reduce((n,e)=>n+e[k],0),min=all('min'),coins=all('coins');return (min&&l.some(e=>e.rest)&&!l.at(-1)!.rest?'쉬는 시간이 끝났고, ':'')+(min?spell(min)+' 동안 함께했어요'+(coins?'. 코인 '+coins+'개를 받았어요':''):'')+(l.at(-1)?.rest?min?'. 쉬는 시간도 끝났어요':'쉬는 시간이 끝났어요':'')};
/** 다 알렸다. 다른 창에서는 여기에 보인 것만 거두게 한다 */
function read(){if(!telling)return;telling=false;const ids=ends.map(e=>e.id);for(const id of ids)known.add(id);if(ids.length)line?.postMessage(ids);ends=[]}
/** 끝났다고 알린다. 볼 수 없으면 두었다가 알리고, 다른 프로그램을 쓰는 동안에는 거두지 않는다 */
function news(){
 if(firm||covered()||!ends.length)return;telling=true;met=false;toast(words(ends),()=>words(ends))
}
/** 밀려났다고 지금 알리고 있는 물건과 그 밀림(store.bumped 의 것). boxed 는 밀려난 뒤로 다시 놓인 적 없이 아직 서랍에 있는 것. 알리는 사이에 다시 놓았다가 또 밀렸으면 다른 밀림이라 따로 알린다 */
let told:[string,object][]=[];
const boxed=()=>[...store.bumped].filter(([id])=>!store.book.has(id)?.slot);
/** 다른 창과 한자리를 두고 겹쳐 상자로 밀려난 물건을 알린다. 볼 수 없거나 다른 것을 알리는 중이면 두었다가 알리고, 다 알린 것은 비운다 */
function moved(){
 if(firm)return;for(const [id,at] of told)if(store.bumped.get(id)===at)store.bumped.delete(id);told=[];
 if(covered()||!(told=boxed()).length)return;
 const telling=()=>(told=told.filter(([id,at])=>boxed().some(b=>b[0]===id&&b[1]===at))).length?told.map(([id])=>thing(id)!.name).join(', ')+', 다른 곳에서 고른 자리와 겹쳐 서랍에 넣어 두었어요':'';
 toast(telling(),telling)
}
function update(){
 const t=timer;ended();store.tick(Date.now());ended();news();moved();
 // 방문을 숨기기 전에 시작한 체험이 저장돼 있으면 처음으로 돌린다
 if(!VISITS&&t.kind==='demo')store.turn(()=>t.reset());
 awake.keep(t.kind==='focus'&&t.phase==='active');
 crowd.tick(meet.on&&t.kind==='focus'&&t.phase==='active',performance.now());
 // 지금 집중하는 사람이 있으면 그 사람의 고양이를 들이고, 아무도 없을 때만 혼자 놀러 온다. 잠시 멈춘 동안에는 놀러 온 고양이가 기다려 준다
 stray.tick(!crowd.near.length&&t.kind==='focus'&&(t.phase==='active'||t.phase==='paused'),performance.now());greet();entrust();
 // 안내는 화면에서만 시간을 센다. 실제 시계와 기록, 방문 연결은 그대로 둔다.
 const demoStep=document.body.dataset.guide;
 if(demoStep&&t.phase!=='ready'&&panel.open)panel.close();
 const preview=t.phase==='ready'&&panel.open?demoStep:undefined;
 const showing=preview==='focus'||preview==='friend';
 const left=showing?Math.max(0,t.duration-(performance.now()-guideStart)):t.left;
 const sec=Math.ceil(left/1000),text=[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
 if(q('#clock').textContent!==text)q('#clock').textContent=text;
 q('#bar').style.width=(100-left*100/t.duration)+'%';
 const visit=visiting(),state=[preview,t.mode,t.kind,t.phase,visit,dawn(Date.now()),store.book.today(Date.now()),store.book.coins,store.book.debt,store.owing,JSON.stringify(store.book.seats)].join('/');
 if(lastView===state)return;lastView=state;
 const done=t.phase==='done',ready=t.phase==='ready',paused=t.phase==='paused',demo=t.kind==='demo',rest=t.kind==='break';
 view?.setState(showing||t.working&&!rest,preview==='friend'?1:visit,preview==='friend');
 q('#today span').textContent='오늘 '+store.book.today(Date.now())+'분';
 document.title=done&&!demo?(rest?'쉬는 시간이 끝났어요':'집중이 끝났어요')+' | '+title:title;
 q('#coins').textContent=String(store.book.coins);q('#shop').setAttribute('aria-label','코인 '+store.book.coins+'개, '+(drawn?'서랍 닫기':'가게 열기'));
 arrange();
 // 가게를 열어 둔 채 코인이 늘거나 다른 창에서 물건을 옮기면 화면도 따라간다
 if(panel.open&&page){const o=q('#options'),top=o.scrollTop;hold(o,()=>{if(page==='shop')shop();else if(page==='diary')diary();else if(page==='account')account();else detail(page);o.scrollTop=top},undefined,page!=='diary'&&page!=='account')}
 // 친구가 오가면 화면에 보이는 자리가 달라진다
 if(placing)again();
 if(drawn)counter();
 q('#track').hidden=!t.working&&!showing;
 (q('#choose') as HTMLButtonElement).disabled=!ready||!view;
 q('#label').textContent=showing?'집중하는 중':ready?'집중 시간':done?(demo?'체험 완료':rest?'휴식 완료':'집중 완료'):paused?'잠시 멈춤':rest?'쉬는 시간':demo?'방문 체험':'집중하는 중';
 // 옆 단추가 나타나거나 사라질 때만 실제 이동 거리를 잰다. 매초 숫자가 바뀔 때는 재지 않는다.
 const go=q('#go'),short=q('#short'),hideShort=ready?!VISITS:done&&(rest||demo);
 const move=short.hidden!==hideShort&&!q('footer').hidden&&matchMedia('(prefers-reduced-motion:no-preference)').matches;
 const before=move?go.getBoundingClientRect().left:0;
 q('#mode').hidden=!VISITS||!ready&&visit!==2;
 q('#mode i:last-child').toggleAttribute('hidden',!ready);
 short.hidden=hideShort;
 button('#mode',ready?modes[t.mode]:'집으로 부르기',ready?'cat':'home');
 button('#go',ready?'집중 시작':done?(demo||rest?'처음으로':'5분 쉬기'):paused?'이어가기':'잠시 멈춤',done&&(demo||rest)?'back':t.phase==='active'?'pause':'play');
 button('#short',ready?'20초 체험':done?'마치기':'그만하기',ready?'spark':'close');
 if(move){
  const dx=before-go.getBoundingClientRect().left;
  if(dx)go.animate([{translate:dx+'px 0'},{translate:'0 0'}],{duration:220,easing:'cubic-bezier(.2,.75,.25,1)'})
 }
 // 아래 단추 위에는 저장하지 못할 때만 글을 띄운다
 q('#message').textContent=store.owing?'기록을 저장하지 못하고 있어요. 이 창을 닫으면 방금 한 일이 사라져요':'';
 // 자리를 고르는 동안에는 아래쪽 안내가 가려지므로 판 안에서 알린다
 document.querySelectorAll<HTMLElement>('.unsaved').forEach(p=>p.hidden=!store.owing);
}
function refresh(){lastView='';update()}
// ---- 끝남 알림 ----
const title=document.title,watch=new Watch(),rangKey='sunspot:rang:v1',toldKey='sunspot:told:v1';
// 여는 데 걸리는 몇 초 사이에 끝나는 것과 이미 끝나 있던 것을 가리도록 지금 한 번 본다
watch.look(timer,Date.now());
/** 창 밖 알림을 켜 두었는지. 브라우저의 허락과 둘 다 있어야 띄운다 */
const notify=new Flag('sunspot:notify:v1',()=>localStorage);let popup:Notification|undefined;
const allows=()=>'Notification' in window&&Notification.permission==='granted';
/** 창 밖에 소리 없는 알림을 띄운다. 휴대폰의 크롬처럼 이렇게는 띄울 수 없는 브라우저면 undefined */
function post(head:string,body:string){
 try{const n=new Notification(head,{body,tag:'sunspot',silent:true});n.onclick=()=>{window.focus();n.close()};return n}catch{}
}
/** 이 창을 보고 있지 않은지. 창이 보이더라도 다른 프로그램을 쓰고 있을 수 있다 */
const away=()=>document.hidden||!document.hasFocus();
/** 이 앱의 다른 창과 주고받는 말. up 은 창 밖 알림을 띄웠다, back 은 사용자가 이 앱을 보고 있다, 숫자들은 끝났다는 안내를 다 보인 집중과 쉬는 시간의 id 다 */
const line='BroadcastChannel' in window?new BroadcastChannel('sunspot'):undefined;
/** 돌아왔으면 창 밖 알림을 거둔다. 다른 창이 띄운 것도 거두게 한다 */
const drop=()=>{popup?.close();popup=undefined},clear=()=>{if(!away()){drop();line?.postMessage('back')}};
if(line)line.onmessage=({data})=>{if(data==='back')drop();else if(Array.isArray(data)){for(const id of data)known.add(id);ends=ends.filter(e=>!known.has(e.id));if(telling){sync();if(!ends.length){clearTimeout(to);fade()}}}else if(!away())line.postMessage('back')};
document.addEventListener('pointerdown',()=>{met=true},true);
document.addEventListener('visibilitychange',clear);window.addEventListener('focus',clear);
/** 여러 창을 열어 두었으면 한 창만 한다 */
const mine=(key:string,id:number)=>claim(key,id,navigator.locks,()=>localStorage);
async function knock(head:string,body:string,id:number){if(notify.heed()&&allows()&&away()&&await mine(toldKey,id)&&notify.heed()&&allows()&&away()&&!known.has(id)){popup=post(head,body);line?.postMessage('up')}}
/** 하던 집중이나 쉬는 시간이 막 끝났으면 소리와 창 밖 알림, 안내로 알린다 */
function ended(){
 const e=watch.look(timer,Date.now());if(!e||e.kind==='demo')return;
 const rest=e.kind==='break',did=store.book.log.find(f=>f.id===e.id),one:Ends={id:e.id,min:rest?0:did?.min??timer.minutes,coins:rest?0:did?.coins??0,rest};
 // 알리는 사이에 또 끝났으면 늘어난 글을 처음부터 다시 보인다
 if(!known.has(e.id)){ends.push(one);if(telling){left=3600;met=false}}
 const head=rest?'쉬는 시간이 끝났어요':'집중이 끝났어요',body=rest?'고양이가 기다리고 있어요':words([one]);
 if(e.late||known.has(e.id))return;
 void toll(e.kind,e.id);navigator.vibrate?.([180,120,180]);void knock(head,body,e.id);
}
/** 알림을 켜는 일이 끝나기를 기다리는 중인지와, 단추 아래에 적을 답, 켜지 못한 까닭을 아직 보지 못했는지. 기다리는 사이 그 창을 닫았으면 다음에 열 때 보인다 */
let asked=false,answer='',unread=false;
/** 알림을 켜거나 끈다. 켤 때 한 번 띄워 보아, 이 브라우저에서 정말 되는지 확인한다 */
async function bell(want:boolean){
 if(asked)return;asked=true;answer='';switches();
 if(want){
  const ok=await Notification.requestPermission().catch(()=>'denied'),n=ok==='granted'?post(title.split(/ [|—] /)[0],'끝나면 이렇게 알려 드릴게요'):undefined,came=n&&await shown(n);want=!!n&&came!==false;
  answer=want?'방금 시험 삼아 하나 띄웠어요. 보이지 않으면 기기의 알림 설정이나 방해 금지를 살펴봐 주세요'
   :n?'컴퓨터가 알림을 띄우지 못했어요. 컴퓨터의 알림 설정에서 이 브라우저를 허용한 뒤 다시 켜 주세요'
   :ok==='granted'?'이 브라우저에서는 창 밖 알림을 띄울 수 없어요. 화면을 켜 두면 소리로 알려 드려요'
   :ok==='denied'?'브라우저가 이 페이지의 알림을 막아 두었어요. 주소창 옆의 사이트 설정에서 알림을 허용한 뒤 다시 켜 주세요'
   :'알림을 켜려면 브라우저가 물을 때 허용을 골라 주세요'
 }
 const seen=panel.open&&!!document.querySelector('#options .switch.bell'),said=answer;
 // 켰으면 할 일이 없으므로 창으로만 알리고, 켜지 못했으면 고치러 다녀올 수 있게 단추 아래에도 남긴다
 if(want)answer='';unread=!want&&!!answer&&!seen;notify.set(want);asked=false;switches();if(said&&seen)notice(want?'알림을 켰어요':'알림을 켜지 못했어요',said)
}
/** 열려 있는 창 위에 한 가지를 알리는 작은 창을 띄운다 */
function notice(head:string,body:string){q('#notice h2').textContent=head;q('#notice p').textContent=body;const n=q('#notice') as HTMLDialogElement;if(!n.open)n.showModal()}
/** 알림 단추가 보이면 지금에 맞춘다 */
function switches(){
 const b=document.querySelector('#options .switch.bell');if(!b)return;
 b.setAttribute('aria-checked',String(notify.on&&allows()));b.setAttribute('aria-busy',String(asked));q('#options .answer').textContent=answer
}
/** 집중 시간을 고르는 창 아래에 알림을 켜는 단추를 붙인다 */
function bells(){
 const o=q('#options');if(!('Notification' in window)){tip(o,'끝나면 소리로 알려 드려요. 화면을 켜 두세요');return}
 const b=add(o,'button','','switch bell'),d=add(b,'span','다른 창을 보고 있어도 알리기');add(d,'small','집중과 쉬는 시간이 끝나면 화면 구석에 알림을 띄워요');add(b,'i');b.setAttribute('role','switch');
 add(o,'p','','answer').setAttribute('role','status');if(!asked){if(!unread)answer='';unread=false}notify.heed();switches();b.onclick=()=>{void bell(!(notify.on&&allows()))}
}
/** 목록을 다시 그려도 짚고 있던 단추를 그대로 짚는다. 단추는 차례가 아니라 하는 일(data-key)로 찾고, 그 일이 없어졌으면 눌러도 장부가 바뀌지 않는 단추(data-safe)로 옮긴다. reveal 이 아니면 그 단추가 보이게 넘기지 않고 읽던 곳에 둔다 */
function hold(o:HTMLElement,draw:()=>void,safe=()=>o.querySelector<HTMLButtonElement>('[data-safe]'),reveal=true){
 const all=()=>[...o.querySelectorAll('button')],key=all().find(b=>b===document.activeElement)?.dataset.key;draw();
 if(key)(all().find(b=>b.dataset.key===key&&!b.disabled)??safe())?.focus({preventScroll:!reveal})
}
/** 시계를 고친다. was 를 본 뒤로 다른 창에서 시계를 고쳤거나 집중이 끝났으면 아무것도 바꾸지 않는다 */
function turn(fn:(now:number)=>void,was=store.look){
 const ok=store.turn(fn,was),{rev,by}=store.stamp;if(!ok)toast('그사이 시계가 바뀌었어요',false,()=>store.stamp.rev===rev&&store.stamp.by===by);
 refresh();return ok
}
function dialog(title:string,description:string,items:[string,string,boolean,((was:Store['look'])=>void)?][]){
 page='';const was=store.look;q('h2').textContent=title;const o=q('#options');o.replaceChildren();
 for(const [label,hint,selected,fn] of items){
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',String(selected));
  if(hint){const s=document.createElement('small');s.textContent=hint;b.append(s)}
  // 이 창을 띄워 둔 사이 다른 창에서 집중을 시작하거나 마쳤을 수 있다
  b.onclick=()=>{panel.close();fn?.(was)};o.append(b)
 }
 tip(o,description);panel.showModal()
}
q('#close').onclick=()=>panel.close();q('#noticed').onclick=()=>(q('#notice') as HTMLDialogElement).close();
/** 바뀌는 값만 교체한다. 뒤 문구는 같은 자리에 둔다. */
function settingButton(o:HTMLElement,kind:'minutes'|'sound-name',suffix:string){
 const main=add(o,'button','','main'),label=add(main,'span'),value=add(label,'span','',kind);
 label.append(suffix);
 return [main,value] as const
}
/** 집중 시간을 다이얼로 고른다. 자주 쓰는 시간은 단추를 누르면 다이얼이 그리로 간다 */
q('#choose').onclick=()=>{
 page='';const was=store.look,o=q('#options');let m=timer.minutes;q('h2').textContent='집중 시간';o.replaceChildren();
 const d=dial(m,show);o.append(d.el);
 const quick=add(o,'div','','quick'),picks=[15,25,50].map(v=>{const b=add(quick,'button',v+'분');b.onclick=()=>{d.set(v);show(v)};return [v,b] as const});
 const [main,minutes]=settingButton(o,'minutes','분으로 정하기');
 // 이 창을 띄워 둔 사이 다른 창에서 집중을 시작하거나 마쳤을 수 있다
 main.onclick=()=>{panel.close();turn(()=>{if(timer.phase==='ready'){timer.minutes=m;timer.reset()}},was)};
 function show(v:number){m=v;for(const [n,b] of picks)b.setAttribute('aria-pressed',String(n===v));minutes.textContent=String(v)}
 show(m);panel.showModal();o.scrollTop=0
};
q('#choose').addEventListener('click',bells);
/** 다른 사람의 고양이와 만날지 고른다. 무엇을 보내는지도 여기서 알린다 */
function meets(){
 if(!hall)return;const b=add(q('#options'),'button','','switch'),d=add(b,'span','다른 사람의 고양이와 만나기'),show=()=>b.setAttribute('aria-checked',String(meet.on));
 add(d,'small','집중하는 동안 내 고양이의 모습만 서버에 보내요. 이름이나 기록은 보내지 않아요');add(b,'i');b.setAttribute('role','switch');meet.heed();show();b.onclick=()=>{meet.set(!meet.on);show();refresh()}
}
q('#choose').addEventListener('click',meets);
q('#today').onclick=()=>{if(placing||drawn)return;back=0;chosen=dawn(Date.now());diary()};
q('#mode').onclick=()=>{
 if(timer.working){turn(()=>{timer.returned=true});return}
 dialog('오늘의 옆자리','이 버전은 다른 사용자와 연결하지 않고 방문을 재현해요.',modes.map((m,i)=>[m,['둘이서 조용히 쉬어요.','턱시도 고양이가 옆 방석을 찾아와요.','내 고양이가 나갔다가 끝나기 전에 돌아와요.'][i],timer.mode===i,was=>turn(()=>{timer.mode=i},was)]))
};
q('#go').onclick=()=>turn(now=>{
 if(timer.phase==='ready')timer.start('focus',now);
 else if(timer.working)timer.toggle(now);
 else if(timer.kind==='focus')timer.start('break',now);
 else timer.reset()
});

q('#short').onclick=()=>{
 if(timer.kind==='focus'&&timer.working){
  dialog('집중을 마칠까요?',LEAST+'분 이상 함께했으면 그만큼 기록과 코인이 남아요.',[[timer.phase==='paused'?'취소':'계속하기','',true],['그만하기','',false,was=>{
   const id=timer.id;if(!turn(now=>timer.quit(now),was))return;
   const earned=store.book.earned(id),{spell}=store;
   if(store.owing)toast('저장하지 못해서 아직 다 그만두지 못했어요. 이 창을 닫지 말아 주세요',false,()=>store.owing&&store.spell===spell&&!store.freed(id));else if(earned)toast(()=>'함께한 만큼 코인 '+store.book.earned(id)+'개를 받았어요',false,()=>store.book.earned(id)>0)
  }]]);return
 }
 turn(now=>{if(timer.phase==='ready')timer.start('demo',now);else timer.reset()})
};
q('#near').onclick=()=>{if(view&&!view.approach())toast('고양이가 놀러 나가 있어요')};
q('#expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('이 브라우저에서는 전체 화면을 지원하지 않아요')}};
q('#photo').onclick=()=>{if(!view)return;const a=document.createElement('a');a.download='내-곁의-고양이-'+Date.now()+'.jpg';a.href=view.photo();a.click();toast('지금 모습을 사진으로 담았어요');
 const small=view.snapshot();view.setPhoto(small);try{localStorage.setItem(photoKey,small)}catch{}};

// ---- 가게와 자리 ----
let pictures:Record<string,string>|undefined,placing='';
const GROW=1500;
/** 산 물건을 책상에 늘어놓는다 */
function arrange(){const s=store.book.has('sprout');view?.setThings(store.book.owned.map(({id,slot})=>({id,slot})),s?Math.min(1,store.book.since(s.got)/GROW):0)}
const date=(t:number)=>{const d=new Date(t);return (d.getMonth()+1)+'월 '+d.getDate()+'일'};
function add<K extends keyof HTMLElementTagNameMap>(to:HTMLElement,tag:K,text='',cls=''){const o=document.createElement(tag);o.textContent=text;o.className=cls;to.append(o);return o}
function tip(to:HTMLElement,text:string){add(to,'p',text,'tip').insertAdjacentHTML('afterbegin',icon('help'))}
function picture(to:HTMLElement,id:string,cls=''){try{pictures??=view?.portraits([...wares,...olds].map(w=>w.id))}catch(e){console.error(e);pictures={}}const i=add(to,'img','',cls);i.alt='';i.src=pictures?.[id]??'';return i}
function purse(o:HTMLElement){const p=add(o,'div','','purse'),i=add(p,'i');i.innerHTML=icon('coin');add(p,'b',store.book.coins+'코인');if(store.book.debt)add(p,'span','먼저 쓴 '+store.book.debt+'코인을 채우는 중이에요')}
function shop(){
 page='shop';
 q('h2').textContent='내 곁의 고양이 가게';const o=q('#options');o.replaceChildren();purse(o);
 for(const w of [...wares,...olds]){
  const mine=store.book.has(w.id),b=add(o,'button','','ware'+(mine||store.book.coins>=w.price?'':' far'));b.dataset.key=w.id;picture(b,w.id);
  add(b,'div',w.name);
  add(b,'em',mine?(mine.slot?'배치된 물건':'구매 완료'):w.price+'코인');b.onclick=()=>detail(w.id)
 }
 if(!panel.open)panel.showModal();q('#options').scrollTop=0
}
function detail(id:string){
 page=id;
 const w=thing(id)!,mine=store.book.has(id),short=w.price-store.book.coins+store.book.debt,o=q('#options');q('h2').textContent=w.name;o.replaceChildren();
 picture(o,id,'big');
 const main=add(o,'button',mine?(mine.slot?'자리 옮기기':'꺼내 놓기'):short>0?short+'코인 더 모으면 데려올 수 있어요':w.price+'코인으로 데려오기','main') as HTMLButtonElement;
 main.dataset.key=mine?(mine.slot?'move':'fetch'):'buy';main.disabled=!mine&&short>0;
 main.onclick=()=>{
  if(!mine){
   if(!bring(id)){hold(o,()=>detail(id));return}
  }
  panel.close();arrange();if(drawn)leave(id,!mine?.slot);refresh();place(id)
 };
 if(mine?.slot){const b=add(o,'button','서랍에 넣어 두기','plain');b.dataset.key='stow';b.onclick=()=>{note(b=>b.put(id,null));refresh()}}
 const back=add(o,'button','가게로 돌아가기','plain');back.dataset.key='back';back.dataset.safe='';back.onclick=shop;
 if(!panel.open)panel.showModal();q('#options').scrollTop=0
}
/** 기록 화면에서 보고 있는 이레(오늘까지의 이레에서 몇 주 앞인지)와 고른 날의 0시 */
let back=0,chosen=0;
/** 함께한 기록. 이레를 막대로 보이고, 막대를 누르면 그날의 집중을 아래에 늘어놓는다 */
function diary(){
 page='diary';
 const now=Date.now(),{log}=store.book,days=week(log,dawn(now,-6-7*back)),most=Math.max(30,...days.map(d=>d.min)),total=days.reduce((n,d)=>n+d.min,0),all=sums(log),o=q('#options'),short=(t:number)=>new Date(t).toLocaleDateString('ko',{weekday:'short'});
 if(!days.some(d=>d.at===chosen))chosen=(days.filter(d=>d.min).pop()??days[6]).at;
 q('h2').textContent='함께한 기록';o.replaceChildren();
 const keep=()=>{if(!server)return;const b=add(o,'button','','me'),d=add(b,'span',me?me.name:'기록을 계정에 보관하기');b.dataset.key='me';b.prepend(Object.assign(document.createElement('i'),{innerHTML:icon('cloud')}));add(d,'small',me?mood():'카카오로 로그인하면 기기를 바꿔도 이어 써요');b.onclick=()=>{account();o.scrollTop=0}};
 // 기록이 없으면 빈 그래프 대신 할 일 하나만 보인다
 if(!all.min){
  const d=add(o,'div','','none');add(d,'b','아직 기록이 없어요');
  if(timer.phase==='ready'){const was=store.look,b=add(o,'button','집중 시작하기','main');b.dataset.key='start';b.onclick=()=>{panel.close();turn(now=>{if(timer.phase==='ready')timer.start('focus',now)},was)}}
  keep();if(!panel.open){panel.showModal();o.scrollTop=0}return
 }
 const nav=add(o,'div','','weeks'),flick=(key:string,label:string,by:number,off:boolean)=>{const b=add(nav,'button');b.innerHTML=icon(key);b.dataset.key=key;b.setAttribute('aria-label',label);b.disabled=off;b.onclick=()=>{hold(o,()=>{back+=by;chosen=0;diary()},()=>o.querySelector<HTMLButtonElement>('.weeks>button:not(:disabled)'))};return b};
 flick('prev','앞의 7일',1,first(log,now)>=days[0].at);
 const mid=add(nav,'div');add(mid,'span',back?date(days[0].at)+' ~ '+date(days[6].at):'최근 7일');add(mid,'b',spell(total));nav.append(flick('next','다음 7일',-1,!back));
 const chart=add(o,'div','','chart');chart.setAttribute('role','group');chart.setAttribute('aria-label','요일마다 함께한 시간');
 for(const d of days){
  const b=add(chart,'button','','day'),t=add(b,'span','','tube');b.dataset.key=String(d.at);if(d.at===dawn(now))b.classList.add('now');
  add(t,'em',spell(d.min));add(t,'i').style.height=d.min?Math.max(4,d.min/most*100)+'%':'0';add(b,'small',d.at===dawn(now)?'오늘':short(d.at));
  b.setAttribute('aria-pressed',String(d.at===chosen));if(d.at===chosen)b.dataset.safe='';b.setAttribute('aria-label',date(d.at)+' '+short(d.at)+'요일, '+(d.min?spell(d.min):'기록 없음'));
  b.onclick=()=>{hold(o,()=>{chosen=d.at;diary()})};
 }
 const day=days.find(d=>d.at===chosen)!,which=day.at===dawn(now)?'오늘':date(day.at)+' '+short(day.at)+'요일';
 if(!day.list.length)add(o,'p',day.at===dawn(now)?'오늘은 아직 기록이 없어요':which+'에는 기록이 없어요');
 else{
  const l=add(o,'ul','','times');l.setAttribute('aria-label',which+'의 기록');
  for(const f of day.list){
   const r=add(l,'li'),old=carried(f);add(r,'b',spell(f.min));
   add(r,'span',old?'예전 판에서 이어받은 기록':new Date(f.end).toLocaleTimeString('ko',{hour:'numeric',minute:'2-digit'})+'에 '+(f.min<f.goal?'멈춤':'마침'));add(r,'em','코인 '+f.coins+'개');
  }
 }
 keep();
 if(!panel.open){panel.showModal();o.scrollTop=0}
}
/** 이 물건을 놓을 수 있고 지금 화면에서 보이는 자리. 지금 놓인 자리와 원래 자리는 보이지 않아도 넣는다 */
const open=(id:string,seen=view?.seen()??[])=>slots.filter(s=>store.book.fits(id,s.id)&&(seen.includes(s.id)&&store.book.suits(id,s)||store.book.has(id)?.slot===s.id||thing(id)!.home===s.id));
/** 자리 목록을 그린 때에 물건마다 놓여 있던 자리와, 화면을 누르기 시작한 때의 것 */
let drew:Record<string,string|null>={},grasp=drew;
/** 자리를 고르거나 목록을 여닫은 횟수. 그 뒤에 늘었으면 앞의 안내는 띄우지 않는다 */
let picks=0;
/** 자리마다 표시를 붙일 화면의 자리 */
let marks:{id:string,x:number,y:number}[]=[];
function pin(){for(const b of q('#spots').children as HTMLCollectionOf<HTMLElement>){const t=marks.find(t=>t.id===b.dataset.id);if(t)b.style.translate=t.x+'px '+t.y+'px'}}
/** 자리 고르기를 연다. 책상 전체를 보이고 놓을 수 있는 자리마다 표시를 붙인다. 빈 이름이면 닫는다 */
function place(id:string){
 const was=placing;if(id!==placing)picks++;placing=id;drew=store.book.seats;document.body.classList.toggle('placing',!!id);q('#placing').hidden=!id;
 // 짚고 있던 단추는 앞의 화면과 함께 사라졌다
 if(!id){view?.offer(null);if(was)q('#shop').focus({preventScroll:true});return}
 const at=store.book.has(id)?.slot??'',list=open(id,view?.reach()),o=q('#spots');
 q('#where').textContent=thing(id)!.name+', 어디에 둘까요?';o.replaceChildren();
 for(const s of list){
  // 그 자리의 물건이나 이 물건의 자리가 바뀌면 눌렀을 때 하는 일도 달라지므로, 하는 일(key)에 함께 적는다
  const other=store.book.at(s.id),mine=s.id===at,full=other?.slot===s.id&&!mine,b=add(o,'button','',full?'taken':mine?'':other&&other.id!==id?'cell over':'cell');b.dataset.key=[s.id,other?.id??'',at].join('/');b.dataset.id=s.id;b.setAttribute('aria-pressed',String(mine));
  b.setAttribute('aria-label',s.name+(mine?', 지금 자리':other?', '+thing(other.id)!.name+' 있음':', 빈자리'));
  add(b,'i').innerHTML=mine||full?icon(mine?'check':'swap'):'';add(b,'span',s.name);b.onclick=()=>choose(s.id)
 }
 pin();view?.offer(list.map(s=>s.id),at,was===id);if(!was)q('#placed').focus({preventScroll:true})
}
/** 고르던 단추를 그대로 짚은 채 자리 목록을 다시 그린다 */
function again(){hold(q('#spots'),()=>place(store.book.has(placing)?placing:''),()=>q('#placed') as HTMLButtonElement)}
/** 물건을 서랍에 넣었다고 알린다. 띄울 때까지 서랍에 있는 것만 알린다 */
function stowed(id:string,s=thing(id)!.name+', 서랍에 넣어 두었어요'){const still=()=>store.book.has(id)?.slot===null;if(still())toast(s,false,still)}
function choose(slot:string,seen=drew){
 if(!placing)return;const pick=++picks;
 // 목록을 그린 뒤로 다른 창에서 옮겼으면 놓지 않는다. 보지 못한 물건을 말없이 치우게 되기 때문이다
 const was=Object.keys(seen).filter(id=>id!==placing&&clash(seen[id],slot)),on=q('#spots').contains(document.activeElement),done=note(b=>b.move(placing,slot,seen));refresh();
 if(!done){toast('그사이 다른 창에서 자리가 바뀌었어요. 다시 골라 주세요',false,()=>pick===picks);return}
 // 내가 고른 것이면 고른 자리를 그대로 짚는다. 다시 그리는 사이 다른 창에서 그 자리를 차지했으면 again 이 옮긴 곳에 둔다
 if(on&&store.book.at(slot)?.id===placing)[...q('#spots').querySelectorAll('button')].find(b=>b.dataset.key!.startsWith(slot+'/'))?.focus();
 const gone=was.filter(id=>store.book.has(id)?.slot===null);if(gone.length)stowed(gone[0],gone.map(id=>thing(id)!.name).join(', ')+', 서랍에 넣어 두었어요')
}
q('#shop').onclick=()=>{if(placing)place('');if(drawn)leave();else if(view?.drawer)enter();else shop()};
/** 누르기 시작한 단추와 그때 그 단추가 하던 일(data-key 와 누를 수 있었는지). 누르는 사이 집중이 끝나거나 다른 창에서 물건을 옮겨 하는 일이 바뀌었으면, 보고 누른 것이 아니므로 떼어도 아무 일도 하지 않는다. 마우스로 누르는 동안 글쇠를 눌러도 섞이지 않게 따로 기억한다 */
let pressed:Record<'mouse'|'key',{b:HTMLButtonElement,job:string}|null>={mouse:null,key:null};
const job=(b:HTMLButtonElement)=>b.dataset.key+(b.disabled?'/off':''),grab=(target:EventTarget|null)=>{const b=(target as Element|null)?.closest?.<HTMLButtonElement>('button');return b?{b,job:job(b)}:null},press=(e:KeyboardEvent)=>e.key==='Enter'||e.key===' ';
document.addEventListener('pointerdown',e=>{if(e.isPrimary!==false)pressed.mouse=grab(e.target)},true);
// 길게 누른 Enter 는 초점이 옮겨 간 다음 단추까지 잇달아 누르므로, 처음 한 번만 듣는다
document.addEventListener('keydown',e=>{if(!press(e))return;const on=grab(e.target);if(!e.repeat)pressed.key=on;else if(on)e.preventDefault()},true);
document.addEventListener('keyup',e=>{if(press(e))setTimeout(()=>{pressed.key=null})},true);
document.addEventListener('click',e=>{const by=e.detail>0?'mouse':'key',p=pressed[by];pressed[by]=null;if(p&&p.job!==job(p.b)&&p.b.contains(e.target as Node)){e.stopImmediatePropagation();e.preventDefault()}},true);
// 방을 누른 것만 센다. 방을 누른 채 다른 손가락으로 안내판을 건드려도, 떼면 처음 누를 때 본 것으로 고른다
document.addEventListener('pointerdown',e=>{if((e.target as Element|null)?.id==='room')grasp=drew},true);

// ---- 고양이 꾸미기 ----
let wrote:string|null=null,look:Look=parse(null),dressing=false;
/** 지금의 모습. 저장된 것이 그사이 바뀌었으면 그것을 따르고, 저장하지 못하는 브라우저에서는 이 창에서 고른 것이 남는다 */
const fresh=()=>{try{const s=localStorage.getItem(lookKey);if(s!==wrote){wrote=s;look=parse(s)}}catch{}return look};
fresh();
/** 고른 모습을 바로 입히고 적어 둔다 */
function wear(l:Look,keep=true){
 look=l;view?.wear(l);if(dressing)rack();
 if(keep)save();
 if(keep)try{const s=write(l);localStorage.setItem(lookKey,s);wrote=s}catch{toast('고른 모습을 저장하지 못했어요. 다시 열면 처음 모습으로 돌아가요')}
}
/** 고를 것을 늘어놓는다 */
function rack(){
 const o=q('#racks');hold(o,()=>{o.replaceChildren();
  const row=(title:string,list:readonly {id:string,name:string}[],now:string,pick:(id:string)=>void,swatch=false)=>{
   const g=add(o,'div','','rack'+(swatch?' coats':''));g.setAttribute('role','group');g.setAttribute('aria-label',title);add(g,'b',title);const s=add(g,'div');
   for(const {id,name} of list){const b=add(s,'button');b.dataset.key=id;b.setAttribute('aria-pressed',String(id===now));if(swatch)add(b,'i','',id);add(b,'span',name);b.onclick=()=>pick(id)}
  };
  row('털',COATS,look.coat,id=>wear({...fresh(),coat:id as Look['coat']}),true);row('체형',BUILDS,look.build,id=>wear({...fresh(),build:id as Look['build']}))
 },()=>q('#dressed') as HTMLButtonElement)
}
/** 꾸미는 판이 가리는 만큼 고양이를 위로 비켜 보이게 한다 */
// 열리는 도중에도 이동 효과를 제외한 최종 위치를 기준으로 방을 올린다.
const shade=()=>{if(dressing)view?.cover(1-q('#dressing').offsetTop/innerHeight)};
/** 세로 휴대폰에서 종이 판이 올라오면, 가리는 만큼 방을 위로 올려 고양이가 보이게 한다 */
const upright=matchMedia('(max-width:700px) and (max-aspect-ratio:999/1000)');
const lift=()=>{const d=document.querySelector<HTMLDialogElement>('dialog[open]');view?.veil(d&&(upright.matches||d.classList.contains('guide'))?1-d.offsetTop/innerHeight:0)};
{const o=new ResizeObserver(lift);for(const d of document.querySelectorAll('dialog'))o.observe(d);upright.addEventListener('change',lift)}
/** 꾸미기를 열고 닫는다. 여는 동안에는 고양이 곁으로 다가가고, 닫으면 있던 자리로 돌아온다 */
function dress(open:boolean){
 if(open===dressing)return;dressing=open;document.body.classList.toggle('dressing',open);q('#dressing').hidden=!open;
 if(open){rack();shade();q('#dressed').focus({preventScroll:true})}else q('#dress').focus({preventScroll:true})
 view?.pose(open)
}
q('#dress').onclick=()=>dress(true);q('#dressed').onclick=()=>dress(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dressing&&!panel.open)dress(false)});

// ---- 서랍 ----
/** 물건을 데려와 빈자리에 먼저 놓는다. 코인이 모자라면 false */
function bring(id:string){
 const seen=open(id).map(s=>s.id),to=['wall','right','vase','left','leaf','mid','sill','ledge','lamp','pot','bloom','specs','note','tea','hook','hang'].filter(s=>seen.includes(s));
 return note(b=>b.bring(id,to,Date.now()))
}
/** 서랍을 열어 두었는지, 지금 꺼내 보고 있는 물건, 보고 있는 세트 */
let drawn=false,held='',sheet=0;
/** 책상 위에 놓여 있는 물건. 서랍에서는 색이 빠진다 */
const outside=()=>[...wares,...olds].filter(w=>store.book.has(w.id)?.slot).map(w=>w.id);
/** 가게 단추가 할 일을 적는다. 누르는 사이 서랍이 닫혔으면 떼어도 다시 열리지 않는다 */
function door(){const b=q('#shop');b.dataset.key=drawn?'shut':'open';b.setAttribute('aria-expanded',String(drawn));b.setAttribute('aria-label','코인 '+store.book.coins+'개, '+(drawn?'서랍 닫기':'가게 열기'))}
/** 서랍을 연다. 물건이 칸마다 들어 있고, 누르면 꺼내서 볼 수 있다 */
function enter(){
 drawn=true;held='';sheet=view!.drawer!.page;document.body.classList.add('drawing');q('#drawer').hidden=false;door();counter();
 const next=q('#next') as HTMLButtonElement;next.disabled=true;view!.drawer!.show(outside(),()=>{next.disabled=false}).catch(e=>{if(view!.drawer!.open)console.error(e);else stuck(e)});q('#leave').focus({preventScroll:true})
}
/** 서랍의 물건을 만들지 못했으면 목록으로 보인다 */
function stuck(e:unknown){console.error(e);if(drawn){leave();shop()}}
/** 서랍을 닫는다. fly 면 새로 놓은 물건이 놓일 자리로 날아간다 */
function leave(id='',fly=false){
 if(!drawn)return;view?.drawer?.shut(id,fly?store.book.has(id)?.slot??'':'');
 drawn=false;held='';document.body.classList.remove('drawing');q('#drawer').hidden=true;door();if(!id)q('#shop').focus({preventScroll:true})
}
/** 이름표와 안내판의 글을 지금 장부에 맞춘다 */
function counter(){
 if(view?.drawer?.stock(outside())===false){stuck(new Error('서랍의 물건을 만들지 못했어요'));return}if(view?.drawer)sheet=view.drawer.page;const book=store.book,o=q('#tags');
 if(!o.children.length)for(const {id} of [...wares,...olds]){const b=add(o,'button');b.dataset.id=id;b.onclick=()=>pickUp(id)}
 for(const b of o.children as HTMLCollectionOf<HTMLElement>){
  const id=b.dataset.id!,w=thing(id)!,mine=book.has(id),short=w.price-book.coins+book.debt,text=mine?(mine.slot?'배치된 물건':'구매 완료'):w.price+'코인';
  if(b.textContent!==text)b.textContent=text;b.className=mine?(mine.slot?'mine away':'mine'):short>0?'far':'';b.setAttribute('aria-pressed',String(id===held));
  b.setAttribute('aria-label',w.name+', '+text);
 }
 const w=thing(held),mine=w&&book.has(held),short=w?w.price-book.coins+book.debt:0,main=q('#take') as HTMLButtonElement;
 const say=(sel:string,text:string)=>{if(q(sel).textContent!==text)q(sel).textContent=text};
 say('#name',w?w.name:'내 곁의 고양이 가게 '+(sheet+1)+'/'+SETS.length);
 const hint=SETS[sheet].some(id=>book.has(id)?.slot)?'':'물건을 누르면 꺼내서 볼 수 있어요';
 say('#about',w?'':book.debt?'먼저 쓴 '+book.debt+'코인을 채우는 중이에요':hint);
 // 짚고 있던 단추가 하는 일이 바뀌거나 사라지면, 눌러도 장부가 바뀌지 않는 단추로 옮긴다
 const at=document.activeElement,stow=q('#stow'),does=!w?'':mine?(mine.slot?'move':'fetch'):'buy',kept=main.dataset.key===held+does;main.dataset.key=held+does;
 main.hidden=!w;main.disabled=!!w&&!mine&&short>0;
 say('#take',!w?'':mine?(mine.slot?'자리 옮기기':'책상에 놓기'):short>0?short+'코인 더 모으면 데려올 수 있어요':w.price+'코인으로 데려오기');
 say('#leave',w?(mine?.slot?'뒤로':'도로 넣기'):'서랍 닫기');q('#leave').dataset.key=w?'back':'shut';q('#next').hidden=!!w;
 stow.hidden=!mine?.slot;if(at===main&&(!kept||main.disabled)||at===stow&&stow.hidden)q('#leave').focus({preventScroll:true})
}
/** 서랍을 닫았다가 다음(1)이나 앞(-1) 세트로 다시 연다. 끝에서는 처음으로 돌아간다 */
function flip(by:number){
 if(!drawn||held||panel.open)return;const n=(sheet+by+SETS.length)%SETS.length;const going=view?.drawer?.turn(n);if(going){going.catch(stuck);sheet=n;counter()}
}
/** 서랍의 물건을 꺼내 든다 */
function pickUp(id:string){
 if(!drawn)return;
 // 하나를 들고 있을 때 다른 곳을 누르면 도로 넣는다
 const next=held===id?'':id;if(view?.drawer?.hold(next)===false)return;held=next;counter();
 // 꺼내 들면 이름표를 걷으므로, 짚고 있던 곳을 안내판으로 옮기고 도로 넣으면 그 이름표로 돌려준다
 const take=q('#take') as HTMLButtonElement,{key}=take.dataset,to=held?(take.disabled?q('#leave'):take):q(`#tags [data-id=${id}]`);
 // 옮기기 직전에 다른 창에서 그 물건을 옮겨 단추가 하는 일이 바뀌었으면, 장부를 바꾸지 않는 단추로 간다. 집을 때 코인이 모자랐으면 그사이 코인을 받았어도 사는 단추로 가지 않는다
 setTimeout(()=>{if(drawn)(to===take&&(take.disabled||take.dataset.key!==key)?q('#leave'):to).focus({preventScroll:true})},held?0:120)
}
q('#take').onclick=()=>{
 const id=held,fresh=!store.book.has(id)?.slot;if(!drawn||!id)return;
 if(fresh){
  if(!store.book.has(id)){if(!bring(id)){refresh();return}}
  // 빈자리는 다른 창의 것까지 합친 뒤에 다시 찾는다. 놓을 곳이 없어 보이면 장부를 건드리지 않는다
  else if(open(id).some(s=>!store.book.at(s.id)))note(b=>{const free=open(id).find(s=>!b.at(s.id));return !b.has(id)?.slot&&!!free&&b.put(id,free.id)})
 }
 // 서랍을 새로 채우기 전에 닫기 시작해야 데려온 물건이 손에서 날아간다
 arrange();leave(id,fresh);refresh();place(id)
};
q('#stow').onclick=()=>{const id=held;note(b=>b.put(id,null));refresh();stowed(id);view?.drawer?.hold(id)};
q('#leave').onclick=()=>{if(held)pickUp(held);else leave()};
q('#next').onclick=()=>flip(1);
document.addEventListener('keydown',e=>{if(drawn&&(e.key==='ArrowRight'||e.key==='ArrowLeft'))flip(e.key==='ArrowRight'?1:-1);if(e.key==='Escape'&&drawn&&!panel.open){if(held)pickUp(held);else leave()}});
q('#placed').onclick=()=>place('');
q('#keep').onclick=()=>{const id=placing;note(b=>b.put(id,null));refresh();place('');stowed(id,'서랍에 넣어 두었어요. 가게에서 다시 꺼낼 수 있어요')};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&placing&&!panel.open)place('')});
/** 책상 위 물건을 누르면 이름과 데려온 날을 알려 준다 */
function tell(id:string){
 const o=store.book.has(id);if(!o||placing)return;
 const w=thing(id)!;if(w.home){toast(w.name+', 처음부터 이 방에 있었어요');return}
 // 띄울 때까지 기다리는 사이 다른 창에서 먼저 산 것이 합쳐질 수 있다
 toast(()=>{const {got}=store.book.has(id)!;return w.name+', '+date(got)+'에 데려왔어요'+(id==='sprout'?'. '+store.book.since(got)+'분만큼 자랐어요':'')})
}
/** 창가 소리와 호두의 소리. on 은 단추로 켠 뒤, muted 는 단추로 끈 뒤다. 둘 다 아니면 쓰다듬을 때 나는 소리만 난다 */
const quiet=new Flag('sunspot:quiet:v1',()=>localStorage),loudKey='sunspot:loud:v1';
let audio:AudioContext|undefined,master:GainNode|undefined,yard:Outside|undefined,voice:Voice|undefined,on=false,muted=quiet.on,level=60;
/** 고를 수 있는 배경음. 단추에 쓰는 이름과 가장 중요한 단추에 쓰는 이름 */
const BEDS:[Bed,string,string][]=[['wind','바람과 새','바람과 새 '],['rain','빗소리','빗'],['fire','난로 소리','난로 ']],bedKey='sunspot:bed:v1';
let bed:Bed='wind';
/** 저장해 둔 배경음을 따른다 */
function bedding(){try{const v=localStorage.getItem(bedKey);if(isBed(v))bed=v}catch{}view?.weather(bed);const name=BEDS.find(b=>b[0]===bed)![1];q('#which span').textContent=name;q('#which').setAttribute('aria-label','배경음 고르기, 지금은 '+name)}
bedding();
/** 저장해 둔 크기를 따른다 */
function gauge(){try{const v=Number(localStorage.getItem(loudKey)??60);if(Number.isInteger(v)&&v>0&&v<=100)level=v}catch{}}
gauge();
/** 막대의 자리(0~100)를 소리 크기로. 처음 자리(60)가 1 이고, 귀에 고르게 커지도록 휘게 한다 */
const strength=(v:number)=>(v/60)**1.5;
function wake(){
 if(!audio||!master){audio=new AudioContext();master=audio.createGain();master.gain.value=strength(level);master.connect(audio.destination);voice=new Voice(audio,master)}
 return audio
}
const allowed=(touched:boolean)=>!muted&&(on||touched)&&!document.hidden;
let asking:Promise<void>|undefined,waiting:string|null=null;
/** 소리를 그치게 한 횟수. 기다리는 사이 늘었으면 그 전에 부탁한 소리는 버린다 */
let stilled=0;
function still(){stilled++;voice?.stop()}
/** 소리는 화면을 한 번 누른 뒤에야 낼 수 있다. 브라우저가 답할 때까지 한 번만 부탁해 둔다 */
function rouse(a:AudioContext){if(a.state!=='running'&&!refused)asking??=a.resume().catch(()=>{refused=true}).finally(()=>{asking=undefined})}
// 거절당했으면 화면을 다시 누르거나 끌 때까지 부탁하지 않는다
let refused=false;for(const e of ['pointerdown','pointerup','keydown'])document.addEventListener(e,()=>{refused=false},true);
/** 처음 필요할 때 연다 */
function speak(touched:boolean){
 if(!allowed(touched)||!audio&&!touched)return;
 rouse(wake());return voice
}
/** 막 여는 참에 난 소리는 잠깐만 기다려 본다. 늦게 열리면 버린다 */
async function utter(...[name,touched,loud,long]:Parameters<Ears['sound']>){
 if(!name){if(waiting==='yawn')stilled++;voice?.hush();return}
 const v=speak(touched);if(!v)return;
 if(!v.ready){
  if(waiting)return;waiting=name;const t=performance.now(),was=stilled;await asking;waiting=null;
  if(performance.now()-t>250||was!==stilled||!allowed(touched))return
 }
 v.play(name,loud,long)
}
const ears:Ears={
 hears:touched=>allowed(touched)&&!!voice?.ready&&voice.has('meow'),
 sound(...what){void utter(...what).catch(()=>{})},
 purr(k,petted){try{(k&&petted?speak(true):voice)?.purr(muted||document.hidden?0:k,petted)}catch{}},
 place(x,near){voice?.place(x,near)}
};
// 손가락으로 처음 끌 때는 아직 소리를 낼 수 없으므로, 손을 뗄 때 한 번 더 깨운다. 호두가 조용해지면 다시 재운다
// 손짓 밖에서 부탁한 것은 브라우저가 미뤄 둘 수 있으므로 손짓에서 따로 한 번 부탁하되, 답이 없는 동안 거듭하지 않는다
let begging=false;
document.addEventListener('pointerup',()=>{if(!audio||muted||begging||audio.state==='running')return;begging=true;audio.resume().catch(()=>{}).finally(()=>{begging=false})});
setInterval(()=>{if(audio?.state==='running'&&!on&&!voice?.busy&&audio.currentTime>tolling)void audio.suspend()},1000);
/** 종이 다 울리는 때와, 울리던 종을 바로 거두는 일 */
let tolling=0,peal:(()=>void)|undefined;
/** 끝났다고 종을 울리고, 집중이 끝났으면 호두도 한 번 운다. 소리를 꺼 두었으면 울리지 않고, 다른 창을 보고 있어도 울린다 */
async function toll(kind:'focus'|'break',id:number){
 heed();if(muted)return;
 try{
  // 이 창이 맡을지 정해지기 전에 소리를 재우면 종이 다음에 깨어날 때 울린다
  const a=wake();tolling=Infinity;const rouse=()=>Promise.race([a.resume(),new Promise(r=>setTimeout(r,1500))]);await rouse();heed();
  // 소리를 낼 수 있는 창만 맡는다. 한 번도 누르지 않은 창은 소리를 낼 수 없으므로 다른 창에 맡긴다
  if(a.state!=='running'||muted||!await mine(rangKey,id)){tolling=0;return}
  // 정해지는 사이 껐다 켰으면 소리가 자고 있다. 깨우지 못하면 종이 나중에 울리지 않게 그만둔다
  await rouse();heed();if(a.state!=='running'||muted||known.has(id)){tolling=0;return}
  const {long,stop}=chime(a,master!,kind),cry=setTimeout(()=>{if(kind==='focus'&&!muted&&voice?.has('meow'))voice.play('meow')},long*1000-500);
  tolling=a.currentTime+long+1;peal=()=>{clearTimeout(cry);stop();tolling=0;peal=undefined};
 }catch{tolling=0}
}
/** 다른 창에서 소리를 껐으면 이 창도 끄고, 켰으면 이 창에서도 종과 호두의 소리를 다시 낸다. 창가 소리는 켠 창에서만 난다 */
function heed(){const was=quiet.on;if(quiet.heed()===was)return;if(quiet.on)void listen(false,false);else{muted=false;measure(level)}}
window.addEventListener('storage',({key})=>{heed();if(key===loudKey){gauge();measure(level)}if(key===bedKey&&!picking){bedding();yard?.choose(bed)}if(notify.on!==notify.heed())switches()});
/** 켜고 끈 횟수. 브라우저의 답이 늦게 와도 마지막에 누른 것만 따른다 */
let calls=0;
/** 창가 소리와 호두의 소리를 켜거나 끈다. keep 이면 기억해서 다른 창도 따르게 한다 */
async function listen(want:boolean,keep=true){
 const was=[on,muted] as const,call=++calls;
 const set=(o:boolean,m:boolean)=>{
  on=o;muted=m;if(keep)quiet.set(m);
  const s=on?'소리 크기':'소리 켜기',b=q('#sound');
  b.setAttribute('aria-pressed',String(on));b.title=s;b.setAttribute('aria-label',s);q('#sound i').innerHTML=icon(on?'music':'mute');volume(on)
 };
 set(want,!want);if(!want||was[1])view?.hush();
 try{
 if(!want){still();peal?.();yard?.shut();await audio?.suspend();return}
 const a=wake();
 if(!yard){yard=new Outside(a,master!,bed);setInterval(()=>{if(on&&a.state==='running')yard!.tick()},250)}
 await a.resume();if(call===calls)yard.open();
 // 켜지 못했으면 단추와 저장한 것도 누르기 전으로 되돌려, 다시 눌러 볼 수 있게 한다. 그사이 껐으면 그대로 둔다
 }catch{if(want&&call===calls){yard?.shut();set(...was);toast('소리를 재생할 수 없어요',false,()=>call===calls)}}
}
/** 소리 크기를 고르는 막대를 열고 닫는다 */
function volume(open:boolean){q('#volume').hidden=!open;q('#sound').setAttribute('aria-expanded',String(open));if(open)measure(level)}
const slide=q('#loud') as HTMLInputElement;
function measure(v:number){slide.value=q('#much').textContent=String(v);if(audio&&master)master.gain.setTargetAtTime(strength(v),audio.currentTime,.04)}
slide.oninput=()=>measure(Number(slide.value));
// 끝까지 내리면 끈 것으로 치고, 다시 켜면 앞서 고른 크기로 돌아온다
slide.onchange=()=>{const v=Number(slide.value);if(!v){void listen(false);q('#sound').focus();return}level=v;try{localStorage.setItem(loudKey,String(v))}catch{}};
q('#sound').onclick=()=>{if(on)volume(!!q('#volume').hidden);else void listen(true)};
q('#hush').onclick=()=>{void listen(false);q('#sound').focus()};
/** 배경음을 고르는 중인지. 고르는 동안에는 누른 것을 바로 들려주고, 정하지 않고 닫으면 쓰던 것으로 돌아간다 */
let picking=false;
q('#which').onclick=()=>{
 page='';picking=true;const o=q('#options');let now=bed;q('h2').textContent='배경음';o.replaceChildren();
 const quick=add(o,'div','','quick beds'),picks=BEDS.map(([id,name])=>{const b=add(quick,'button',name);b.onclick=()=>show(id);return [id,b] as const});
 const [main,soundName]=settingButton(o,'sound-name','소리로 정하기');
 main.onclick=()=>{bed=now;try{localStorage.setItem(bedKey,bed)}catch{}panel.close()};
 function show(v:Bed){now=v;yard?.choose(v);for(const [id,b] of picks)b.setAttribute('aria-pressed',String(id===v));soundName.textContent=BEDS.find(b=>b[0]===v)![2]}
 show(now);panel.showModal();o.scrollTop=0
};
panel.addEventListener('close',()=>{if(!picking)return;picking=false;bedding();yard?.choose(bed);q('#sound').focus({preventScroll:true})});
// 막대를 닫으면 가운데 단추가 올라간다. 누르는 순간에 닫으면 손을 뗄 때 단추가 그 자리에 없어 눌리지 않으므로, 단추는 다 누른 뒤에 닫는다
for(const e of ['pointerdown','click'])document.addEventListener(e,({target})=>{if(!(target as Element).closest?.(e==='click'?'#volume,#sound':'#volume,#sound,main'))volume(false)},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!q('#volume').hidden){volume(false);q('#sound').focus()}});
// ---- 계정과 놀러 오는 고양이 ----
const server=address(location),hall=address(location,HALL),box=()=>localStorage,meet=new Flag('sunspot:meet:v1',box,true),mark=location.hash;
// 돌아온 표가 주소에 남아 즐겨찾기나 기록에 들어가지 않게 바로 지운다
if(/^#login(-error)?=/.test(mark)||mark.startsWith(MOVE))history.replaceState(null,'',location.pathname+location.search);
/** 앱의 주소. 로그인한 뒤 여기로 돌아온다 */
const home=()=>location.origin+location.pathname.replace(/index\.html$/,'');
const redraw=()=>{lastView=''};
let cloud:Cloud|undefined,due=0,given='';
const crowd=new Crowd(hall,()=>timer.id?{who:timer.id.toString(36).padStart(6,'0'),look:write(fresh())}:undefined,redraw),stray=new Stray(()=>fresh().coat,redraw);
/** 로그인한 계정과 잇고 한 번 맞춘다 */
function link(){
 cloud=me&&server?new Cloud(server,me,box,{share:()=>store.book.share(),plain:Book.plain,join:t=>{store.join(t);weed()},look:()=>write(fresh()),wear:l=>wear(parse(l))},(...a)=>fetch(...a),redraw):undefined;
 redraw();if(cloud)void cloud.sync()
}
/** 바뀐 것을 조금 모았다가 맡긴다 */
function save(){if(!cloud)return;clearTimeout(due);due=window.setTimeout(()=>void cloud?.sync(),2000)}
/** 장부에서 맡길 만한 것이 바뀌었으면 맡긴다 */
function entrust(){if(!cloud)return;const {log,coins,debt,seats}=store.book,now=[log.length,coins,debt,JSON.stringify(seats)].join('/');if(now!==given){const first=!given;given=now;if(!first)save()}}
const mood=()=>({busy:'기록을 맞추고 있어요',saved:'기록을 계정에 보관했어요',away:'서버에 닿으면 기록을 보관할게요',out:'다시 로그인해 주세요'})[cloud?.mood??'busy'];
/** 지금 방에 온 고양이. 다른 사람의 고양이거나 혼자 놀러 온 고양이다 */
let guest:Near|null=null;
/** 떠난 사람의 고양이를 보내고, 다 나갔으면 다음 고양이를 들인다 */
function greet(){
 const near=stray.cat?[stray.cat]:crowd.near;
 if(guest&&!near.some(n=>n.id===guest!.id))guest=null;
 if(!guest&&view?.vacant()){const [n]=near;if(n){guest=n;view.invite(parse(n.look));ears.sound('bell',true);greeting(n,n.id===stray.cat?.id?comer(n.name)+' 놀러 왔어요':'누군가의 '+comer(n.name)+' 왔어요')}}
}
/** 말풍선이 떠 있는 시간과, 고양이가 화면에 들어오기를 기다리는 시간(ms) */
const SAY=4500,COMING=15000;
/** 막 들어온 고양이 머리 위에 누가 왔는지 잠깐 띄운다. 고양이를 따라 움직이고, 고양이가 바뀌면 바로 거둔다 */
function greeting(who:Near,text:string){
 const b=q('#bubble'),from=performance.now();let since=0;b.classList.remove('shown');
 const follow=()=>{
  const now=performance.now(),at=guest===who?view?.overhead():null;
  if(guest!==who||!since&&now-from>COMING||since&&(!at||now-since>SAY)){if(guest===who||!guest)b.classList.remove('shown');return}
  if(at){
   if(!since){since=now;b.querySelector('span')!.textContent=text;b.classList.add('shown')}
   // 화면 끝에서는 풍선만 안쪽에 두고 꼬리는 고양이를 가리킨다
   const half=(b.firstElementChild as HTMLElement).offsetWidth/2,x=Math.max(half+10,Math.min(innerWidth-half-10,at.x));
   b.style.translate=x+'px '+at.y+'px';b.style.setProperty('--tail',Math.max(18-half,Math.min(half-18,at.x-x))+'px')
  }
  requestAnimationFrame(follow)
 };follow()
}
/** 카카오로 떠난다. 서버가 꺼져 있으면 빈 화면으로 가게 되므로 먼저 두드려 본다 */
async function login(b:HTMLButtonElement){
 b.disabled=true;
 try{await fetch(server+'/',{signal:AbortSignal.timeout(8000)});location.href=await depart(server,home(),localStorage,Date.now())}
 catch{b.disabled=false;notice('로그인할 수 없어요','서버에 닿지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요')}
}
/** 로그인하고 돌아왔으면 마친다. 로그인하기 전에 이 브라우저에서 모은 것은 계정에 합친다 */
async function landing(){
 let r:Awaited<ReturnType<typeof arrive>>;try{r=await arrive(server,mark,localStorage,Date.now(),(...a)=>fetch(...a))}catch{r='이 브라우저가 저장을 막아 두어 로그인할 수 없어요'}
 if(!r)return;if(typeof r==='string'){toast(r,true);return}
 const other=me&&me.tag!==r.tag;localStorage.setItem(WHO,JSON.stringify(r));
 // 앞서 다른 계정으로 쓰던 기록과 섞이지 않게 처음부터 다시 연다
 if(other){location.reload();return}
 me=r;store.move(shelf(BOOK,me));link();refresh();
 // 여는 화면의 원이 다 커진 뒤에 띄운다
 while(getComputedStyle(q('#loading')).visibility!=='hidden')await new Promise(r=>setTimeout(r,100));
 if(!panel.open)account()
}
/** 이 기기에서 나간다. 맡기지 못한 기록이 있으면 나가지 않는다 */
async function logout(b:HTMLButtonElement){
 if(!cloud||!me)return;b.disabled=true;const ok=await cloud.sync();
 if(!ok&&cloud.mood!=='out'){b.disabled=false;notice('아직 나갈 수 없어요','계정에 보관하지 못한 기록이 있어요. 인터넷 연결을 확인하고 다시 해 주세요');return}
 // 보관한 것이 확실할 때만 이 기기의 것을 비운다
 if(ok){await cloud.ask('POST','/logout').catch(()=>{});localStorage.removeItem(shelf(BOOK,me));cloud.forget()}
 localStorage.removeItem(WHO);location.reload()
}
/** 계정과 서버의 기록을 지운다. 이 브라우저의 기록은 남긴다 */
async function resign(){
 const done=await cloud?.ask('DELETE','/account').then(r=>r.ok,()=>false);
 if(!done){toast('계정을 지우지 못했어요. 잠시 뒤에 다시 해 주세요',true);return}
 cloud?.forget();localStorage.removeItem(WHO);me=null;link();store.move(BOOK);refresh();toast('계정을 지웠어요. 기록은 이 브라우저에 남아 있어요',true)
}
/** 카카오의 단추 규칙에 있는 말풍선. 모양과 색을 바꾸지 않는다 */
const TALK='<svg viewBox="61.5 16.5 13 13" aria-hidden="true"><path fill="#000" d="M68.001 16.5225C64.4222 16.5225 61.5225 19.0037 61.5225 22.0641C61.5225 24.0312 62.7219 25.7596 64.5292 26.7423L63.9181 29.2113C63.8954 29.285 63.9132 29.364 63.9619 29.4184C63.9975 29.457 64.0461 29.478 64.0931 29.478C64.1337 29.478 64.1742 29.464 64.2082 29.4341L66.834 27.5144C67.2117 27.5723 67.6007 27.6039 67.9994 27.6039C71.5767 27.6039 74.478 25.1226 74.478 22.0623C74.478 19.002 71.5783 16.5225 68.001 16.5225Z"/></svg>';
/** 계정 화면. 로그인하지 않았으면 무엇을 맡기는지 알리고 로그인 단추를 보인다 */
function account(){
 page='account';const o=q('#options');q('h2').textContent=me?'내 계정':'계정에 보관하기';o.replaceChildren();
 const enter=()=>{const b=add(o,'button','','kakao') as HTMLButtonElement;b.innerHTML=TALK;add(b,'span','카카오 로그인');b.dataset.key='kakao';b.onclick=()=>void login(b)};
 if(!me){
  add(o,'p','코인과 물건, 집중 기록, 고양이 모습을 계정에 보관해요. 기기를 바꾸거나 앱이 새로워져도 그대로 이어져요.');enter();
  add(o,'p','지금까지 이 브라우저에서 모은 것도 계정에 합쳐져요. 카카오에서는 회원번호만 받고, 이름이나 전화번호는 받지 않아요. 만 14세부터 로그인할 수 있어요.')
 }else{
  const d=add(o,'div','','who');add(d,'i').innerHTML=icon('cloud');const s=add(d,'span',me.name);add(s,'small',mood()).setAttribute('role','status');
  if(cloud?.mood==='out')enter();
  const out=add(o,'button',timer.working?'집중을 마친 뒤 로그아웃할 수 있어요':'로그아웃','plain') as HTMLButtonElement;out.dataset.key='logout';out.disabled=timer.working;out.onclick=()=>void logout(out);
  const del=add(o,'button','계정 지우기','plain') as HTMLButtonElement;del.dataset.key='resign';del.disabled=cloud?.mood==='out';
  del.onclick=()=>{panel.close();dialog('계정을 지울까요?','계정에 보관한 기록이 모두 지워지고 되돌릴 수 없어요. 이 브라우저의 기록은 남아요.',[['취소','',true],['계정 지우기','',false,()=>void resign()]])}
 }
 const a=add(o,'a','개인정보 처리방침','policy') as HTMLAnchorElement;a.href='privacy.html';a.target='_blank';a.rel='noopener';
 const b=add(o,'button','기록으로 돌아가기','plain');b.dataset.key='back';b.dataset.safe='';b.onclick=()=>{diary();o.scrollTop=0};
 if(!panel.open){panel.showModal();o.scrollTop=0}
}
/** 다른 창에서 로그인하거나 나갔다 */
function swapped(){
 const now=who(box);
 if(me&&me.tag!==now?.tag){location.reload();return}
 me=now;if(me)store.move(shelf(BOOK,me));link();refresh()
}

// ---- 이용 안내 ----
/** 처음 연 사람에게 한 장에 한 문장씩 알린다. 글과 함께 방에서 그 모습을 보인다 */
const GUIDE=[
 ['집중을 시작하면\n고양이가 곁에서 잠들어요','focus'],
 ['집중하는 동안 다른 고양이가\n놀러 오기도 해요','friend'],
 ['함께 집중하며 모은 코인으로\n책상을 꾸며 보세요','shop'],
] as const;
const guided=new Flag('sunspot:guide:v1',box);
let guideStart=0;
function guide(n=0){
 const [line,what]=GUIDE[n],o=q('#options'),last=n===GUIDE.length-1,body=document.body;page='';q('h2').textContent='이용 안내';o.replaceChildren();
 const top=add(o,'div','','step');add(top,'span',(n+1)+' / '+GUIDE.length);if(!last)add(top,'button','건너뛰기','skip').onclick=()=>panel.close();
 const p=add(o,'p',line,'line');p.id='guided';p.tabIndex=-1;
 const b=add(o,'button',last?'함께 시작하기':'다음','main');b.onclick=()=>{if(last)panel.close();else guide(n+1)};
 body.dataset.guide=what;panel.classList.add('guide');panel.setAttribute('aria-describedby','guided');if(!panel.open)panel.showModal();
 // 글에 머물러 읽어 주기가 문장부터 읽게 한다
 p.focus({preventScroll:true});
 if(!n)guideStart=performance.now();
 update();
 if(what==='shop')view?.drawer?.show(outside()).catch(e=>console.error(e))
}
panel.addEventListener('close',()=>{
 if(!document.body.dataset.guide)return;
 const finished=document.body.dataset.guide==='shop'&&!reopened;
 delete document.body.dataset.guide;panel.classList.remove('guide');panel.removeAttribute('aria-describedby');view?.drawer?.shut();guided.set(true);update();
 if(finished&&!matchMedia('(prefers-reduced-motion: reduce)').matches)window.setTimeout(()=>{
  if(!covered()&&!document.hidden&&!drawn&&!placing&&!dressing&&timer.phase==='ready')view?.stroke(2)
 },1800);
 q(reopened?'#info':'#go').focus({preventScroll:true});reopened=false
});
/** 오른쪽 위 단추로 다시 연 안내인지. 닫으면 그 단추로 돌아간다 */
let reopened=false;
// 안내는 방을 움직여 보이므로 집중하거나 쉬는 동안에는 열지 않는다
q('#info').onclick=()=>{if(panel.open||drawn||placing||dressing)return;if(timer.phase!=='ready'){toast('집중을 마친 뒤에 볼 수 있어요');return}reopened=true;guide()};
/** 기록이 없는 사람이 처음 열었을 때만 저절로 안내한다 */
async function welcome(){
 const busy=()=>guided.heed()||!!me||store.book.log.length>0||timer.phase!=='ready'||panel.open||drawn||!!placing||dressing;if(busy())return;
 while(getComputedStyle(q('#loading')).visibility!=='hidden')await new Promise(r=>setTimeout(r,100));
 if(!busy())guide()
}

/** 여는 화면의 막대와 글을 바꾸고, 바뀐 것이 그려질 틈을 준다. index.html 에 있는 ready 는 파일을 받는 동안에도 쓴다 */
declare function ready(done:number,say?:string,slow?:number):void;declare namespace ready{let begun:boolean}
declare function failed(why:string):void;
const stage=(done:number,say?:string,slow?:number)=>{ready(done,say,slow);return new Promise<void>(r=>setTimeout(r,30))};
async function init(){
 // 장면을 불러오는 동안 다른 창에서 바뀐 것도 놓치지 않는다
 window.addEventListener('storage',e=>{if(e.key===lookKey)wear(fresh(),false);if(e.key===WHO)swapped();if(e.key==='sunspot:meet:v1')meet.heed();store.heard(e.key,e.newValue);weed();refresh()});
 await stage(.84,'고양이를 깨우고 있어요',7);
 const bytes=Uint8Array.from(atob(take('model')!),c=>c.charCodeAt(0));
 view=await createDesk(q('#room') as HTMLCanvasElement,bytes.buffer,on=>{
  const s=on?'방 전체 보기':'고양이 곁으로',b=q('#near');
  document.body.classList.toggle('near',on);b.setAttribute('aria-pressed',String(on));b.title=s;b.setAttribute('aria-label',s)
 },tell,slot=>choose(slot,grasp),stage,ears,{
  pick(id){if(held)pickUp(held);else if(id)pickUp(id)},swipe:flip,
  spots(list){marks=list;pin()},
  tags(list,shown){const o=q('#tags');o.classList.toggle('shown',!!shown);if(list.length)for(const b of o.children as HTMLCollectionOf<HTMLElement>){const t=list.find(t=>t.id===b.dataset.id);b.hidden=!t;if(t)b.style.translate=t.x+'px '+t.y+'px'}}
 },look);view.wear(look);view.weather(bed,true);void unpack().catch(()=>{});
 try{const old=localStorage.getItem(photoKey);if(old)view.setPhoto(old)}catch{}
 window.addEventListener('resize',()=>{if(placing)again();if(drawn){held='';view?.drawer?.hold('');counter()}shade()});
 // 다 열리기 전에는 뒤에 있는 단추를 누를 수 없다
 const room=q('#room') as HTMLCanvasElement,lost=()=>failed('그래픽 장치와 연결이 끊겼어요. 다시 열어 주세요.');
 lastView='';update();const cover=q('#loading');cover.hidden=true;q('footer').hidden=false;for(const e of ['header','main'])q(e).inert=false;
 // 원이 다 열리면 움직임을 거둔다. 남겨 두면 기기에서 움직임 줄이기를 껐을 때 방을 다시 가린다
 void Promise.all((cover.getAnimations?.()??[]).map(a=>a.finished)).catch(()=>{}).then(()=>{cover.classList.add('opened');room.removeEventListener('webglcontextlost',lost)});
 // 원이 열리는 동안 그래픽 장치를 잃으면 빈 방만 남으므로, 다시 가리고 까닭을 알린다
 room.addEventListener('webglcontextlost',lost);if(room.getContext('webgl2')?.isContextLost())lost();
 window.addEventListener('pagehide',()=>store.leave(Date.now()));
 // 로그인은 방이 열린 뒤에 마친다. 서버가 느려도 방을 여는 일을 붙잡지 않는다
 link();void landing().then(welcome);window.addEventListener('online',()=>void cloud?.sync());setInterval(()=>{if(cloud?.mood==='away')void cloud.sync()},60000);
 setInterval(update,250);tock();document.addEventListener('visibilitychange',()=>{if(!document.hidden)void cloud?.sync();if(document.hidden){still();view?.away();store.leave(Date.now())}else awake.retry();update()});
 // 처음 열자마자 이어지는 집중은 손짓 없이 부탁해서 거절될 수 있으므로, 화면을 만지면 다시 부탁한다
 document.addEventListener('pointerup',()=>awake.retry());
}
/** 다른 창을 보는 동안 브라우저는 이 창의 시계를 1분에 한 번까지 늦춘다. 늦추지 않는 일꾼에게 1초마다 깨워 달라고 해서 제때 알린다 */
function tock(){try{new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000)'],{type:'text/javascript'}))).onmessage=()=>{if(document.hidden)update()}}catch{}}
ready.begun=true;
watchText();
// 예전 주소에서 넘어왔으면 기록부터 받는다. 처음 온 브라우저면 받은 것으로 처음부터 다시 연다
void receive(mark,box,store,document.referrer).then(got=>got==='again'?location.reload():init().then(()=>{if(got==='lost')toast('예전 기록을 가져오지 못했어요. 예전 주소를 다시 열어 주세요',true)})).catch(e=>{console.error(e);failed('3D 장면을 열 수 없어요. Chrome 또는 Edge에서 하드웨어 가속을 확인해 주세요. '+e.message)});

