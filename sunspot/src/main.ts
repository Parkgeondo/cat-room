import {createDesk} from './scene';
import {Birds} from './birds';
import {Timer} from './timer';
import {Book,BONUS,LEAST,slots,wares} from './book';
const q=(sel:string)=>document.querySelector<HTMLElement>(sel)!;
const paths:Record<string,string>={
 sun:'M2 18h20M6 21h12M5 15a7 7 0 1 1 14 0M12 2v2M3 6l2 2M21 6l-2 2M1 13h1M22 13h1',
 camera:'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11H2V8Q2 7 3 7M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 close:'M6 6l12 12M18 6 6 18',expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
 mute:'M10 4 5 9H2v6h3l5 5zM16 9l6 6M16 15l6-6',
 music:'M10 4 5 9H2v6h3l5 5zM15 8q4 4 0 8M18 4q8 8 0 16',
 down:'M5 9l7 7 7-7',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8Q12 12.2 12 14M12 17h.1',
 cat:'M3 11 3 4l5 3q4-1 8 0l5-3v7q3 10-9 10T3 11M8 12v1M16 12v1M11 16h2',
 near:'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 12V8l3 2h4l3-2v4q0 5-5 5t-5-5',
 play:'M6 4v16l13-8z',pause:'M6 5h3v14H6zM15 5h3v14h-3z',
 spark:'M10 4q0 9-8 9 8 0 8 9 0-9 8-9-8 0-8-9M18 2v6M15 5h6',
 home:'M3 11l9-8 9 8M5 10v11h14V10',
 coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8.5 14.5v-5l2 1.4h3l2-1.4v5q-3.5 2.6-7 0',
 back:'M3 11a9 9 0 1 1 1 6M3 4v7h7'
};
function icon(id:string){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'}
document.querySelectorAll<HTMLElement>('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i!));
const timer=new Timer(),key='sunspot:desk:v1',modes=['둘이서만','친구 맞이','놀러 보내기'];
let storage=true;
const bookKey='sunspot:book:v1',photoKey='sunspot:photo:v1';
let book=new Book(),earned=0;
/** 저장해 둔 시계를 이어받는다 */
function restore(text:string){
 const {phase,kind,mode,returned,minutes,id,end,left,total,day}=JSON.parse(text);
 Object.assign(timer,{phase,kind,mode,returned,minutes,end,left,id:id||end-minutes*60000||0});
 return day===new Date().toDateString()?Number(total)||0:0
}
function save(){try{localStorage.setItem(key,JSON.stringify(timer))}catch{storage=false}}
/** 장부를 고친다. 다른 창에서 적은 것을 잃지 않도록 늘 저장된 장부를 다시 읽고 고친다 */
function note<R>(change:(b:Book)=>R){
 if(storage)try{book=Book.read(localStorage.getItem(bookKey))}catch{storage=false}
 const out=change(book);
 try{localStorage.setItem(bookKey,JSON.stringify(book))}catch{storage=false}
 return out
}
timer.onFocus=(id,ms,goal,end)=>{earned=note(b=>b.add(id,ms,goal,end))};
try{
 book=Book.read(localStorage.getItem(bookKey));
 const data=localStorage.getItem(key);
 if(data){const old=restore(data);if(old){note(b=>b.carry(old,Date.now()));save()}}
}catch{storage=false}
const panel=q('#panel') as HTMLDialogElement;
let view:Awaited<ReturnType<typeof createDesk>>|undefined,lastView='',to=0;
function toast(s:string){
 q('#toast').textContent=s;q('#toast').hidden=false;clearTimeout(to);to=window.setTimeout(()=>q('#toast').hidden=true,2400)
}
function button(sel:string,label:string,image:string){
 const b=q(sel);
 b.querySelector('span')!.textContent=label;b.querySelector('i')!.innerHTML=icon(image)
}
function update(){
 const t=timer;if(t.update(Date.now()))save();
 const sec=Math.ceil(t.left/1000),text=[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
 if(q('#clock').textContent!==text)q('#clock').textContent=text;
 q('#bar').style.width=(100-t.left*100/t.duration)+'%';
 const state=[t.mode,t.kind,t.phase,t.visit,book.today(Date.now()),book.coins,t.returned,t.kind==='demo'&&t.left<7000].join('/');
 if(lastView===state)return;lastView=state;
 const done=t.phase==='done',ready=t.phase==='ready',paused=t.phase==='paused',demo=t.kind==='demo',rest=t.kind==='break';
 view?.setState(t.working&&!rest,t.visit);
 q('#today').textContent='오늘 '+book.today(Date.now())+'분';
 q('#coins').textContent=String(book.coins);q('#shop').setAttribute('aria-label','코인 '+book.coins+'개, 가게 열기');
 arrange();
 q('#track').hidden=!t.working;
 (q('#choose') as HTMLButtonElement).disabled=!ready;
 q('#label').textContent=ready?'집중 시간':done?(demo?'체험 완료':rest?'휴식 완료':'집중 완료'):paused?'잠시 멈춤':rest?'쉬는 시간':demo?'방문 체험':'집중하는 중';
 q('#mode').hidden=!ready&&t.visit!==2;
 q('#mode i:last-child').toggleAttribute('hidden',!ready);
 q('#short').hidden=done&&(rest||demo);
 button('#mode',ready?modes[t.mode]:'집으로 부르기',ready?'cat':'home');
 button('#go',ready?'집중 시작':done?(demo||rest?'처음으로':'5분 쉬기'):paused?'이어가기':'잠시 멈춤',done&&(demo||rest)?'back':t.phase==='active'?'pause':'play');
 button('#short',ready?'20초 체험':done?'마치기':'그만하기',ready?'spark':'close');
 let msg=ready?(t.mode===0?'호두가 마음대로 돌아다녀요. 몸 어디든 문질러 쓰다듬어 보세요':t.mode===1?'가상 방문  ·  옆 방석에 친구가 찾아와요':'가상 방문  ·  잠시 친구의 방에 다녀와요'):done?(demo?'방문 체험은 집중 기록에 포함되지 않아요':rest?'다시 함께할 준비가 됐어요':t.minutes+'분 동안 함께했어요'+(earned?'. 코인 '+earned+'개를 받았어요':'')):rest?'잠깐 자리에서 일어나 기지개를 켜 보세요':t.visit===1?'작은 친구가 놀러 왔어요':t.visit===2?'잠깐 친구네 놀러 갔어요':t.returned?'다시 내 곁으로 돌아오고 있어요':demo?(t.left<7000?(t.scenario===1?'친구가 집에 돌아갈 시간이에요':'고양이가 돌아오고 있어요'):(t.scenario===1?'곧 친구가 찾아올 거예요':'잠시 후 친구네 놀러 가요')):'';
 if(!storage&&ready)msg='브라우저 저장이 꺼져 있어요. 이 창에서만 기록해요.';
 q('#message').textContent=msg;
}
function changed(){save();lastView='';update()}
function dialog(title:string,description:string,items:[string,string,boolean,()=>void][]){
 q('h2').textContent=title;const o=q('#options');o.replaceChildren();
 for(const [label,hint,selected,fn] of items){
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',String(selected));
  if(hint){const s=document.createElement('small');s.textContent=hint;b.append(s)}
  b.onclick=()=>{panel.close();fn();changed()};o.append(b)
 }
 const p=document.createElement('p');p.textContent=description;o.append(p);panel.showModal()
}
q('#close').onclick=()=>panel.close();
q('#choose').onclick=()=>dialog('집중 시간','1분에 코인 1개를 받아요. 끝까지 함께하면 '+BONUS+'개를 더 받아요.',[15,25,50].map(m=>[m+'분','',timer.minutes===m,()=>{timer.minutes=m;timer.reset()}]));
q('#mode').onclick=()=>{
 if(timer.working){timer.returned=true;changed();return}
 dialog('오늘의 옆자리','이 버전은 다른 사용자와 연결하지 않고 방문을 재현해요.',modes.map((m,i)=>[m,['둘이서 조용히 쉬어요.','턱시도 고양이가 옆 방석을 찾아와요.','내 고양이가 나갔다가 끝나기 전에 돌아와요.'][i],timer.mode===i,()=>timer.mode=i]))
};
q('#go').onclick=()=>{
 if(timer.phase==='ready')timer.start('focus',Date.now());
 else if(timer.working)timer.toggle(Date.now());
 else if(timer.kind==='focus')timer.start('break',Date.now());
 else {timer.reset()}
 changed()
};

q('#short').onclick=()=>{
 if(timer.phase==='ready'){
  
  timer.start('demo',Date.now());
 }else if(timer.kind==='focus'&&timer.working){
  dialog('집중을 마칠까요?',LEAST+'분을 넘겼으면 함께한 만큼 기록과 코인이 남아요.',[['계속하기','',true,()=>{}],['그만하기','',false,()=>{
   earned=0;timer.quit(Date.now());if(earned)toast('함께한 만큼 코인 '+earned+'개를 받았어요')
  }]]);return
 }else {timer.reset()}
 changed()
};
q('#info').onclick=()=>dialog('볕자리에서 보내는 시간','호두의 몸 어디든 누른 채 문지르면 쓰다듬을 수 있어요. 배를 보이고 누웠을 때 배를 만지면 앞발로 잡고 뒷발로 차요. 집중하면 코인을 받고, 가게에서 데려온 물건을 책상에 놓을 수 있어요. 쉬는 동안에는 호두가 마음대로 돌아다녀요. 드래그로 시선을 바꿔 보세요. 휠이나 두 손가락, 위쪽의 고양이 단추로 호두에게 다가가면 호두를 따라다녀요. 20초 체험은 선택한 방문을 보여 줘요. 둘이서만 모드에서는 친구가 찾아와요. 실제 온라인 연결은 없어요. 사진은 기기에 저장됩니다.',[['카메라 원위치','',false,()=>view?.resetCamera()]]);
q('#near').onclick=()=>{if(view&&!view.approach())toast('호두가 놀러 나가 있어요')};
q('#expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('이 브라우저에서는 전체 화면을 지원하지 않아요')}};
q('#photo').onclick=()=>{if(!view)return;const a=document.createElement('a');a.download='볕자리-'+Date.now()+'.jpg';a.href=view.photo();a.click();toast('지금 모습을 사진으로 담았어요');
 const small=view.snapshot();view.setPhoto(small);try{localStorage.setItem(photoKey,small)}catch{}};

// ---- 가게와 자리 ----
let pictures:Record<string,string>|undefined,placing='';
const GROW=1500;
/** 산 물건을 책상에 늘어놓는다 */
function arrange(){const s=book.has('sprout');view?.setThings(book.owned.map(({id,slot})=>({id,slot})),s?Math.min(1,book.since(s.got)/GROW):0)}
const date=(t:number)=>{const d=new Date(t);return (d.getMonth()+1)+'월 '+d.getDate()+'일'};
function add<K extends keyof HTMLElementTagNameMap>(to:HTMLElement,tag:K,text='',cls=''){const o=document.createElement(tag);o.textContent=text;o.className=cls;to.append(o);return o}
function picture(to:HTMLElement,id:string,cls=''){const i=add(to,'img','',cls);i.alt='';i.src=pictures?.[id]??'';return i}
function purse(o:HTMLElement){const p=add(o,'div','','purse'),i=add(p,'i');i.innerHTML=icon('coin');add(p,'b',book.coins+'코인');add(p,'span','1분 집중하면 1코인')}
function shop(){
 pictures??=view?.portraits(wares.map(w=>w.id));
 q('h2').textContent='호두네 가게';const o=q('#options');o.replaceChildren();purse(o);
 for(const w of wares){
  const mine=book.has(w.id),b=add(o,'button','','ware'+(mine||book.coins>=w.price?'':' far'));picture(b,w.id);
  const d=add(b,'div',w.name);add(d,'small',w.about);
  add(b,'em',mine?(slots.find(s=>s.id===mine.slot)?.name??'상자 안'):w.price+'코인');b.onclick=()=>detail(w.id)
 }
 if(!panel.open)panel.showModal();q('#options').scrollTop=0
}
function detail(id:string){
 const w=wares.find(w=>w.id===id)!,mine=book.has(id),short=w.price-book.coins,o=q('#options');q('h2').textContent=w.name;o.replaceChildren();
 picture(o,id,'big');add(o,'p',w.about+(mine?'. '+date(mine.got)+'에 데려왔어요':''),'note');
 const main=add(o,'button',mine?(mine.slot?'자리 옮기기':'책상에 놓기'):short>0?short+'코인 더 모으면 데려올 수 있어요':w.price+'코인으로 데려오기','main') as HTMLButtonElement;
 main.disabled=!mine&&short>0;
 main.onclick=()=>{
  if(!mine){
   if(!note(b=>b.buy(id,Date.now()))){detail(id);return}
   // 데려오면 빈자리에 먼저 놓아 보여 준다
   const free=['wall','right','vase','left','leaf','mid','sill','lamp'].map(n=>open(id).find(s=>s.id===n)).find(s=>s&&!book.at(s.id));if(free)note(b=>b.put(id,free.id))
  }
  panel.close();changed();place(id)
 };
 if(mine?.slot)add(o,'button','상자에 넣어 두기','plain').onclick=()=>{note(b=>b.put(id,null));changed();detail(id)};
 add(o,'button','가게로 돌아가기','plain').onclick=shop;
 if(!panel.open)panel.showModal();q('#options').scrollTop=0
}
/** 이 물건을 놓을 수 있고 지금 화면에서 보이는 자리 */
const open=(id:string)=>slots.filter(s=>book.fits(id,s.id)&&(!s.wide||innerWidth>=innerHeight||book.has(id)?.slot===s.id));
/** 자리 고르기를 연다. 빈 이름이면 닫는다 */
function place(id:string){
 placing=id;document.body.classList.toggle('placing',!!id);q('#placing').hidden=!id;
 if(!id){view?.offer(null);return}
 const at=book.has(id)?.slot??'',list=open(id),o=q('#spots');
 q('#where').textContent=wares.find(w=>w.id===id)!.name+', 어디에 둘까요?';o.replaceChildren();
 for(const s of list){
  const other=book.at(s.id),b=add(o,'button',s.name);b.setAttribute('aria-pressed',String(s.id===at));
  if(other&&other.id!==id)add(b,'small',wares.find(w=>w.id===other.id)!.name+' 있음');
  b.onclick=()=>choose(s.id)
 }
 view?.offer(list.map(s=>s.id),at)
}
function choose(slot:string){if(!placing)return;const n=[...q('#spots').children].indexOf(document.activeElement!);note(b=>b.put(placing,slot));changed();place(placing);if(n>=0)(q('#spots').children[n] as HTMLElement)?.focus()}
q('#shop').onclick=shop;
q('#placed').onclick=()=>place('');
q('#keep').onclick=()=>{note(b=>b.put(placing,null));changed();place('');toast('상자에 넣어 두었어요. 가게에서 다시 꺼낼 수 있어요')};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&placing)place('')});
/** 책상 위 물건을 누르면 이름과 데려온 날을 알려 준다 */
function tell(id:string){
 const o=book.has(id);if(!o||placing)return;
 toast(wares.find(w=>w.id===id)!.name+', '+date(o.got)+'에 데려왔어요'+(id==='sprout'?'. '+book.since(o.got)+'분만큼 자랐어요':''))
}
let audio:AudioContext|undefined;
q('#sound').onclick=async()=>{
 try{
 if(!audio){
  audio=new AudioContext();const a=audio,b=a.createBuffer(1,a.sampleRate*6,a.sampleRate),samples=b.getChannelData(0);
  let drift=0;for(let i=0;i<samples.length;i++){
   drift=.981*drift+.016*(Math.random()-.5);
   const t=i/a.sampleRate;
   samples[i]=drift*.8+(.008+.006*Math.sin(t*Math.PI))*Math.sin(2*Math.PI*72*t+.45*Math.sin(t*2*Math.PI*24))
  }
  const sound=a.createBufferSource();sound.buffer=b;sound.loop=true;sound.connect(a.destination);sound.start();
  // 창밖에서 겨울 새가 이따금 운다
  const birds=new Birds(a);setInterval(()=>{if(a.state==='running')birds.tick()},250);await a.resume()
 }else if(audio.state==='running')await audio.suspend();else await audio.resume();
 const on=audio.state==='running',s=on?'창가 소리 끄기':'창가 소리 켜기';
 q('#sound').setAttribute('aria-pressed',String(on));q('#sound').title=s;q('#sound').setAttribute('aria-label',s);q('#sound i').innerHTML=icon(on?'music':'mute')
 }catch{toast('소리를 재생할 수 없어요')}
};
async function init(){
 const data=q('#model').textContent!;
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));q('#model').remove();
 view=await createDesk(q('#room') as HTMLCanvasElement,bytes.buffer,on=>{
  const s=on?'방 전체 보기':'호두 곁으로',b=q('#near');
  document.body.classList.toggle('near',on);b.setAttribute('aria-pressed',String(on));b.title=s;b.setAttribute('aria-label',s)
 },tell,choose);
 try{const old=localStorage.getItem(photoKey);if(old)view.setPhoto(old)}catch{}
 window.addEventListener('resize',()=>{if(placing)place(placing)});
 q('#loading').hidden=true;q('footer').hidden=false;
 lastView='';update();setInterval(update,250);document.addEventListener('visibilitychange',update);
 window.addEventListener('storage',e=>{if(e.key===key&&e.newValue){restore(e.newValue);update()}
  if(e.key===bookKey){book=Book.read(e.newValue);lastView='';update();if(placing)place(book.has(placing)?placing:'')}})
}
init().catch(e=>{console.error(e);q('#loading').textContent='3D 장면을 열 수 없어요. Chrome 또는 Edge에서 하드웨어 가속을 확인해 주세요. '+e.message});

