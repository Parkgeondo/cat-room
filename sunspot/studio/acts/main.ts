// 행동 보기: 방과 물건 없이 고양이의 행동만 하나씩 돌려 보는 개발용 화면. 움직임은 앱과 같은 코드로 만든다.
// npm run acts 로 연다. 새 행동은 plays.ts 에 한 줄 보탠다. src/scene.ts 의 update 차례를 바꾸면 여기 tick 도 함께 고친다.
// 단축키: 스페이스 멈춤, 화살표 한 칸(Shift 는 열두 칸), R 반복, B 뼈대
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Acts} from '../../src/cat/acts';
import {Cat} from '../../src/cat/cat';
import {Habits} from '../../src/cat/habits';
import {animateHodu} from '../../src/cat/hodu';
import {BUILDS,COATS,type Look} from '../../src/cat/looks';
import {ModelCat,bonesFromJson} from '../../src/cat/modelCat';
import {Mouth} from '../../src/cat/mouth';
import {Petting} from '../../src/cat/petting';
import {PupilDriver} from '../../src/cat/pupil';
import {Roam,homeSpot} from '../../src/cat/roam';
import rig from '../../src/cat/rig_tabby.json';
import {G,SUN_DIR,softMat} from '../../src/gfx/soft';
import {createHand} from '../../src/hand';
import {unzip} from '../../src/pack';
import {NavGrid} from '../../src/world/nav';
import {Room} from '../../src/world/room';
import {clearAisle} from '../../src/world/things';
import {PLAYS,type Play,type Stage} from './plays';

const V=T.Vector3,STEP=1/120,SPEEDS=[.1,.25,.5,1,2],damp=T.MathUtils.damp;
const q=<E extends HTMLElement>(s:string)=>document.querySelector<E>(s)!;
/** 새로 고쳐도 보던 행동과 화면이 이어지게 적어 둔다 */
const saved=(()=>{try{return JSON.parse(sessionStorage.getItem('acts')??'{}')}catch{return {}}})() as {play?:string,speed?:number,loop?:boolean,bones?:boolean,look?:Look,cam?:number[],at?:number[]};
const look:Look=saved.look??{coat:'cheese',build:'plain'};
let speed=saved.speed??1,loop=saved.loop??false,paused=false;

// ---- 화면
const canvas=q<HTMLCanvasElement>('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true});
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1.03;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(30,1,.03,30);scene.background=new T.Color(0xd9d6cf);
// 창으로 드는 햇빛 조각은 끄고, 몸의 앞과 옆이 고르게 보이게 비춘다
SUN_DIR.set(.45,.85,.6).normalize();G.uSunCol.value.setRGB(0,0,0);G.uSkyCol.value.setRGB(.73,.73,.72);G.uGroundCol.value.setRGB(.43,.41,.38);
scene.add(new T.HemisphereLight(0xffffff,0xe6e2da,1.5));
const sun=new T.DirectionalLight(0xfff4e4,2.3);sun.position.copy(SUN_DIR).multiplyScalar(4);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-1.7,right:1.7,top:1.2,bottom:-1.2,near:.5,far:7});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00028;sun.shadow.normalBias=.002;sun.shadow.radius=4;scene.add(sun);
const room=new Room(),nav=new NavGrid(room);clearAisle(nav);
/** 10cm 마다 줄을 그은 바닥 */
function ground(x:number,z:number,w:number,d:number,h:number,color:string,line:string){
 const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d')!;g.fillStyle=color;g.fillRect(0,0,128,128);g.fillStyle=line;g.fillRect(0,0,128,1.5);g.fillRect(0,0,1.5,128);
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(w/.1,d/.1);map.anisotropy=8;
 const m=new T.Mesh(new T.PlaneGeometry(w,d),softMat({map,rim:0}));m.rotation.x=-Math.PI/2;m.position.set(x,h,z);m.receiveShadow=true;scene.add(m);
 if(h>0){const b=new T.Mesh(new T.BoxGeometry(w,h,d),softMat({color,rim:0}));b.position.set(x,h/2-.0005,z);b.receiveShadow=b.castShadow=true;scene.add(b)}
}
ground(0,0,8,8,0,'#d9d6cf','#c9c5bc');
// 방석이 있던 자리. 앱과 같은 높이와 크기라서 내려가고 올라오는 걸음도 같다
for(const {min,max} of room.solids)ground((min.x+max.x)/2,(min.z+max.z)/2,max.x-min.x,max.z-min.z,max.y,'#cbc6bb','#b9b3a6');

const orbit=new OrbitControls(cam,canvas);orbit.enableDamping=true;orbit.minDistance=.25;orbit.maxDistance=4;orbit.maxPolarAngle=1.75;
cam.position.fromArray(saved.cam??[.55,.55,1.45]);orbit.target.fromArray(saved.at??[-.13,.2,0]);

// ---- 고양이
const cat=new Cat(room,nav,{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});cat.clipWalk=false;scene.add(cat.object);
const model=await ModelCat.load(await (await fetch('/cat.glb',{cache:'no-store'})).arrayBuffer(),cat.skel,cat.object),fur=model.meshes.find(m=>(m.material as T.Material).name==='CAT_Fur')!;
const body=animateHodu(model,look),mouth=new Mouth(model,cat.skel),pupil=new PupilDriver();await body.dressed;
const acts=new Acts(cat,model),hand=new Petting(cat,fur,acts),drawn=createHand(await unzip('asset-hand'));
const walk=(x:number,z:number)=>{cat.setGoal(new V(x,room.heightAt(x,z),z))},home=()=>{const to=homeSpot(cat.skel.root.position,cat.yaw);walk(to.x,to.z)};
let roam=new Roam(cat,walk,home),habits=new Habits(cat,acts);
const helper=new T.SkeletonHelper(cat.skel.root);helper.visible=saved.bones??false;helper.renderOrder=60;scene.add(helper);
const stage:Stage={cat,acts,hand,clock:0,mood:'',look:null,cam:cam.position},mouse=new V(),gaze=new V();

let pace=1,smile=0,wild=0,petEnd=0,linger=0;
/** 한 칸 나아간다. 앱(src/scene.ts 의 update)과 같은 차례다 */
function tick(dt:number){
 stage.clock+=dt;const clock=stage.clock,{mood}=stage,hold=cat.sit?.phase==='hold',nap=mood==='nap'&&hold,free=mood==='free';
 if(acts.hold)petEnd=0;else if(hand.on)petEnd=clock+1.1;
 cat.viewer.copy(cam.position).setY(.36);
 cat.eyeHold=damp(cat.eyeHold??0,Math.max(acts.eyes,clock<petEnd?.94:nap?.955:0),nap?1.7:acts.kind?14:6,dt);
 cat.attention=acts.look??(hand.on?cat.viewer:mood==='mouse'?mouse:nap?gaze.set(cat.chest.x+.25*Math.sin(cat.yaw),.115,cat.chest.z+.28*Math.cos(cat.yaw)):stage.look??(cat.isWalking?null:free?habits.look(clock):cat.viewer));
 if(free){
  habits.rest(clock,clock>petEnd+1.5);roam.watch(true,dt);
  if(acts.kind){roam.stay(clock,3);linger=0}else if(!cat.isWalking){linger+=dt;if(roam.idle(clock,linger,clock<petEnd+1.5))linger=0}else linger=0;
 }
 const hurry=cat.isWalking||cat.sit?.phase==='exit';pace=damp(pace,hurry?(Math.abs(cat.skel.root.position.x)>.45?1.57:1.14):1,6,dt);
 hand.before();acts.before();cat.update(dt*pace);acts.after(dt);hand.after(dt);
 pupil.update(dt,cat);wild=damp(wild,acts.hold?.85:0,12,dt);cat.tailWag=nap?.35:1;smile=damp(smile,clock<petEnd?1:nap?.35:0,5,dt);
}

// ---- 녹화: 지나간 칸을 그대로 다시 보여 준다
interface Shot{t:number,pose:Float32Array,face:number[],sit:[number,number]|null,hand:{shown:number,touch:number,at:T.Vector3,out:T.Vector3},say:[string,string,number]}
const KEEP=3600,bones=[...cat.skel.bones.values()],shots:Shot[]=[],marks:{shot:Shot,name:string}[]=[];
/** 보고 있는 칸. 마지막 칸이면 지금이다 */
let head=0;
const PHASE:Record<string,string>={hold:'',exit:' (일어서는 중)'},KIND:Record<string,string>={sit:'앉음',loaf:'식빵',curl:'웅크림'},ACT:Record<string,string>={yawn:'하품',lick:'핥기',belly:'드러눕기'};
function shoot(){
 const pose=new Float32Array(bones.length*7);bones.forEach((b,i)=>{b.position.toArray(pose,i*7);b.quaternion.toArray(pose,i*7+3)});
 const s=cat.sit,up=1-acts.roll;
 shots.push({t:stage.clock,pose,face:[cat.eyeClose,Math.max(pupil.value,wild),smile,acts.open,acts.tongue,acts.curl],sit:s?[s.weight('sit')*up,s.weight('loaf')*up]:null,
  hand:{shown:hand.shown,touch:hand.touch,at:hand.at.clone(),out:hand.out.clone()},
  say:[cat.isWalking?'걷는 중':acts.roll>.5?'드러누움':s?KIND[s.kind]+(PHASE[s.phase]??' (자세 잡는 중)'):'서 있음',acts.hold?'껴안고 차기':acts.kind?ACT[acts.kind]:hand.on?'쓰다듬는 중':stage.mood==='nap'?'졸기':'',cat.speed]});
 if(shots.length>KEEP){const gone=shots.shift()!;while(marks[0]&&marks[0].shot.t<=gone.t)marks.shift()}
 head=shots.length-1;
}
/** 적어 둔 칸의 자세와 표정을 입힌다 */
function pose(s:Shot){
 bones.forEach((b,i)=>{b.position.fromArray(s.pose,i*7);b.quaternion.fromArray(s.pose,i*7+3)});
 const [close,iris,happy,open,tongue,curl]=s.face,sit=s.sit&&{weight:(k:string)=>s.sit![k==='sit'?0:1]};
 mouth.set(open,tongue,curl);model.setPupil(Math.max(.25,iris));body.express(close,iris,s.t,happy,sit as never,open);
}

// ---- 행동
let play:Play|null=null,script:ReturnType<Play['run']>|null=null,again=Infinity,warned='';
const all=PLAYS.flatMap(g=>g.list);
function start(p:Play){
 live();play=p;again=Infinity;warned='';script=p.run(stage);
 if(p.id==='free'){roam=new Roam(cat,walk,home);habits=new Habits(cat,acts);linger=0}
 if(shots.length)marks.push({shot:shots[shots.length-1],name:p.name});paused=false;panel();
}
function advance(dt:number){
 if(script)try{if(script.next().done){script=null;again=loop?stage.clock+.4:Infinity}}catch(e){script=null;warned=(e as Error).message;console.error(e);panel()}
 else if(play&&stage.clock>=again)start(play);
 tick(dt);shoot();
}
/** 되감아 보던 것을 멈추고 지금으로 온다 */
function live(){if(shots.length&&head<shots.length-1){head=shots.length-1;pose(shots[head])}}
/** 처음 자리에 앉힌다 */
function reset(){
 live();script=null;play=null;again=Infinity;warned='';stage.mood='';stage.look=null;hand.clear();acts.stop();for(let i=0;acts.kind&&i<1200;i++)tick(1/60);
 cat.placeAt(-.111,.018,.936);for(let i=0;i<60;i++)tick(STEP);cat.sitDown('sit');cat.tailRestSide=-1;for(let i=0;i<300;i++)tick(STEP);
 shots.length=marks.length=0;shoot();pose(shots[0]);panel();
}

// ---- 단추
const list=q('#plays');
for(const g of PLAYS){
 const s=document.createElement('section'),h=document.createElement('h2');h.textContent=g.title;s.append(h);
 for(const p of g.list){const b=document.createElement('button');b.dataset.play=p.id;b.textContent=p.name;b.title=p.note;b.onclick=()=>start(p);s.append(b)}
 list.append(s);
}
const pick=(id:string,rows:readonly {id:string,name:string}[],now:string,on:(v:string)=>void)=>{const e=q<HTMLSelectElement>(id);for(const r of rows)e.add(new Option(r.name,r.id,false,r.id===now));e.onchange=()=>{on(e.value);void body.wear(look).then(()=>pose(shots[head])).catch(console.error)}};
pick('#coat',COATS,look.coat,v=>look.coat=v as Look['coat']);pick('#build',BUILDS,look.build,v=>look.build=v as Look['build']);
for(const v of SPEEDS){const b=document.createElement('button');b.dataset.speed=String(v);b.textContent=v+'×';b.onclick=()=>{speed=v;panel()};q('#speed').append(b)}
const line=q<HTMLInputElement>('#line'),toggle=()=>{paused=!paused;panel()};
/** 멈추고 n 칸 옮긴다. 마지막 칸에서 앞으로 가면 새로 한 칸 움직인다 */
function nudge(n:number){paused=true;const to=head+n;if(to>shots.length-1){live();for(let i=0;i<n;i++)advance(STEP)}else head=Math.max(0,to);pose(shots[head]);panel()}
line.oninput=()=>{paused=true;head=+line.value;pose(shots[head]);panel()};
q('#play').onclick=toggle;q('#prev').onclick=()=>nudge(-2);q('#next').onclick=()=>nudge(2);q('#now').onclick=()=>{live();paused=false;panel()};q('#reset').onclick=reset;
q('#loop').onclick=()=>{loop=!loop;if(!loop)again=Infinity;else if(play&&!script)again=stage.clock+.2;panel()};
q('#bones').onclick=()=>{helper.visible=!helper.visible;panel()};
/** 몸이 향한 쪽을 기준으로 [도는 각, 높이, 거리] */
const VIEWS:Record<string,[number,number,number]>={quarter:[.7,.25,1.6],front:[0,.12,1.5],side:[Math.PI/2,.12,1.5],back:[Math.PI,.2,1.5],top:[.001,1.45,1.6],face:[.25,.08,.62]};
const middle=(face=false)=>{const a=cat.skel.bone(face?'head':'spine_02').getWorldPosition(new V());return face?a.lerp(cat.skel.bone('jaw').getWorldPosition(new V()),.5):a.setY(Math.max(.1,a.y-.05))};
let close=false;
function view(name:string){
 const [turn,rise,far]=VIEWS[name],a=cat.yaw+turn;close=name==='face';orbit.target.copy(middle(close));
 cam.position.copy(orbit.target).add(new V(Math.sin(a)*Math.cos(rise),Math.sin(rise),Math.cos(a)*Math.cos(rise)).multiplyScalar(far*Math.max(1,1.15/cam.aspect)));orbit.update();
}
document.querySelectorAll<HTMLElement>('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view!));
addEventListener('keydown',e=>{
 if((e.target as HTMLElement).matches('select')||e.ctrlKey||e.metaKey||e.altKey)return;
 const act={' ':toggle,ArrowLeft:()=>nudge(e.shiftKey?-24:-2),ArrowRight:()=>nudge(e.shiftKey?24:2),r:()=>q('#loop').click(),b:()=>q('#bones').click(),Enter:null}[e.key];
 if(act){e.preventDefault();act();if(document.activeElement instanceof HTMLElement)document.activeElement.blur()}
});
function panel(){
 document.querySelectorAll<HTMLElement>('[data-play]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.play===play?.id)));
 document.querySelectorAll<HTMLElement>('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.speed)===speed)));
 const press=(id:string,on:boolean)=>q(id).setAttribute('aria-pressed',String(on));press('#loop',loop);press('#bones',helper.visible);
 q('#play').textContent=paused?'재생':'멈춤';q('#note').textContent=warned||play?.note||'왼쪽에서 행동을 고르세요';q('#note').classList.toggle('bad',!!warned);keep();
}
function keep(){try{sessionStorage.setItem('acts',JSON.stringify({play:play?.id,speed,loop,bones:helper.visible,look,cam:cam.position.toArray(),at:orbit.target.toArray()}))}catch{}}
function readout(){
 const s=shots[head],back=s.t-shots[shots.length-1].t,first=shots[0].t,span=Math.max(1e-6,shots[shots.length-1].t-first);
 line.max=String(shots.length-1);line.value=String(head);
 q('#pose').textContent=s.say[0];q('#act').textContent=s.say[1]||'없음';q('#pace').textContent=(s.say[2]*100).toFixed(0)+' cm/s';q('#eyes').textContent=Math.round(s.face[0]*100)+'%';q('#jaw').textContent=Math.round(s.face[3]*100)+'%';
 q('#time').textContent=back<-.004?back.toFixed(2)+'초':'지금';q<HTMLButtonElement>('#now').disabled=head===shots.length-1;
 // 행동을 시작한 때를 막대 위에 표시한다
 const box=q('#marks');while(box.children.length>marks.length)box.lastChild!.remove();
 marks.forEach((m,i)=>{const e=(box.children[i]??box.appendChild(document.createElement('span'))) as HTMLElement;if(e.textContent!==m.name)e.textContent=m.name;e.style.left=100*(m.shot.t-first)/span+'%'});
}

// ---- 손: 고양이를 끌면 앱처럼 쓰다듬고, 빈 곳을 끌면 화면이 돈다
const aim=new T.Raycaster(),spotAt=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();aim.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),cam);mouse.copy(cam.position).addScaledVector(aim.ray.direction,cam.position.distanceTo(orbit.target)*.56);return aim.ray.clone()};
let petting=false,moved=false;
canvas.addEventListener('pointerdown',e=>{
 const ray=spotAt(e);if(e.button||paused||head<shots.length-1||!hand.touches(ray))return;
 e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);petting=true;moved=false;script=null;again=Infinity;if(stage.mood!=='free')stage.mood='';hand.press(ray)},true);
canvas.addEventListener('pointermove',e=>{const ray=spotAt(e);if(petting){moved=true;hand.drag(ray)}});
for(const n of ['pointerup','pointercancel'] as const)canvas.addEventListener(n,()=>{if(petting){petting=false;hand.release(!moved)}});

function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
new ResizeObserver(resize).observe(canvas);resize();

let last=performance.now(),acc=0,since=0;
function frame(now:number){
 const dt=Math.min((now-last)/1000,.1);last=now;
 if(!paused){
  acc+=dt*speed;
  // 느리게 볼 때는 칸을 잘게 나누어 끊기지 않게 한다
  const step=STEP*Math.min(1,speed*2);
  while(acc>=step){acc-=step;if(head<shots.length-1)head++;else advance(step)}
  pose(shots[head]);
 }
 // 고양이가 움직인 만큼 화면도 함께 옮긴다
 const to=middle(close),by=to.sub(orbit.target).multiplyScalar(1-Math.exp(-(close?14:5)*dt));orbit.target.add(by);cam.position.add(by);orbit.update();
 drawn.move(shots[head].hand as never,cam,dt);renderer.render(scene,cam);drawn.draw(renderer,cam);readout();
 if((since+=dt)>1){since=0;keep()}
 requestAnimationFrame(frame);
}
reset();if(!saved.cam)view('quarter');
const before=all.find(p=>p.id===saved.play);if(before)start(before);
q('#wait').hidden=true;requestAnimationFrame(frame);
// 확인할 때 콘솔에서 쓴다
(window as never as Record<string,unknown>).stage={T,cam,orbit,draw(){renderer.render(scene,cam);return canvas},cat,acts,hand,shots,marks,start:(id:string)=>start(all.find(p=>p.id===id)!),advance,pose,ids:all.map(p=>p.id),get busy(){return !!script},get warned(){return warned},pause(on:boolean){paused=on;panel()}};
