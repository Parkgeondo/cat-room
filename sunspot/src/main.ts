import {createDesk} from './scene';
import {Timer} from './timer';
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
 back:'M3 11a9 9 0 1 1 1 6M3 4v7h7'
};
function icon(id:string){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'}
document.querySelectorAll<HTMLElement>('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i!));
const timer=new Timer(),key='sunspot:desk:v1',modes=['둘이서만','친구 맞이','놀러 보내기'];
let storage=true;
try{const data=localStorage.getItem(key);if(data)Object.assign(timer,JSON.parse(data))}catch{storage=false}
function save(){try{localStorage.setItem(key,JSON.stringify(timer))}catch{storage=false}}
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
 const state=[t.mode,t.kind,t.phase,t.visit,t.total,t.returned,t.kind==='demo'&&t.left<7000].join('/');
 if(lastView===state)return;lastView=state;
 const done=t.phase==='done',ready=t.phase==='ready',paused=t.phase==='paused',demo=t.kind==='demo',rest=t.kind==='break';
 view?.setState(t.working&&!rest,t.visit);
 q('#today').textContent='오늘 '+t.total+'분';
 q('#track').hidden=!t.working;
 (q('#choose') as HTMLButtonElement).disabled=!ready;
 q('#label').textContent=ready?'집중 시간':done?(demo?'체험 완료':rest?'휴식 완료':'집중 완료'):paused?'잠시 멈춤':rest?'쉬는 시간':demo?'방문 체험':'집중하는 중';
 q('#mode').hidden=!ready&&t.visit!==2;
 q('#mode i:last-child').toggleAttribute('hidden',!ready);
 q('#short').hidden=done&&(rest||demo);
 button('#mode',ready?modes[t.mode]:'집으로 부르기',ready?'cat':'home');
 button('#go',ready?'집중 시작':done?(demo||rest?'처음으로':'5분 쉬기'):paused?'이어가기':'잠시 멈춤',done&&(demo||rest)?'back':t.phase==='active'?'pause':'play');
 button('#short',ready?'20초 체험':done?'마치기':'그만하기',ready?'spark':'close');
 let msg=ready?(t.mode===0?'호두가 마음대로 돌아다녀요. 톡 눌러 쓰다듬어 보세요':t.mode===1?'가상 방문  ·  옆 방석에 친구가 찾아와요':'가상 방문  ·  잠시 친구의 방에 다녀와요'):done?(demo?'방문 체험은 집중 기록에 포함되지 않아요':rest?'다시 함께할 준비가 됐어요':t.minutes+'분 동안 함께했어요'):rest?'잠깐 자리에서 일어나 기지개를 켜 보세요':t.visit===1?'작은 친구가 놀러 왔어요':t.visit===2?'잠깐 친구네 놀러 갔어요':t.returned?'다시 내 곁으로 돌아오고 있어요':demo?(t.left<7000?(t.scenario===1?'친구가 집에 돌아갈 시간이에요':'고양이가 돌아오고 있어요'):(t.scenario===1?'곧 친구가 찾아올 거예요':'잠시 후 친구네 놀러 가요')):'';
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
q('#choose').onclick=()=>dialog('집중 시간','끝까지 함께한 시간만 오늘 기록에 남아요.',[15,25,50].map(m=>[m+'분','',timer.minutes===m,()=>{timer.minutes=m;timer.reset()}]));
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
  dialog('집중을 마칠까요?','끝까지 채우지 못한 시간은 저장하지 않아요.',[['계속하기','',true,()=>{}],['그만하기','',false,()=>timer.reset()]]);return
 }else {timer.reset()}
 changed()
};
q('#info').onclick=()=>dialog('볕자리에서 보내는 시간','고양이를 누르면 눈인사를 해요. 쉬는 동안에는 호두가 마음대로 돌아다녀요. 드래그로 시선을 바꿔 보세요. 휠이나 두 손가락, 위쪽의 고양이 단추로 호두에게 다가가면 호두를 따라다녀요. 20초 체험은 선택한 방문을 보여 줘요. 둘이서만 모드에서는 친구가 찾아와요. 실제 온라인 연결은 없어요. 사진은 기기에 저장됩니다.',[['카메라 원위치','',false,()=>view?.resetCamera()]]);
q('#near').onclick=()=>{if(view&&!view.approach())toast('호두가 놀러 나가 있어요')};
q('#expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('이 브라우저에서는 전체 화면을 지원하지 않아요')}};
q('#photo').onclick=()=>{if(!view)return;const a=document.createElement('a');a.download='볕자리-'+Date.now()+'.jpg';a.href=view.photo();a.click();toast('지금 모습을 사진으로 담았어요')};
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
  const sound=a.createBufferSource();sound.buffer=b;sound.loop=true;sound.connect(a.destination);sound.start();await a.resume()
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
 });
 q('#loading').hidden=true;q('footer').hidden=false;
 lastView='';update();setInterval(update,250);document.addEventListener('visibilitychange',update);
 window.addEventListener('storage',e=>{if(e.key===key&&e.newValue){Object.assign(timer,JSON.parse(e.newValue));update()}})
}
init().catch(e=>{console.error(e);q('#loading').textContent='3D 장면을 열 수 없어요. Chrome 또는 Edge에서 하드웨어 가속을 확인해 주세요. '+e.message});

