import * as T from 'three';
import type {Bed} from './birds';
import {Cat} from './cat/cat';
import {animateBori} from './cat/bori';
import {animateHodu} from './cat/hodu';
import {PHONE,Quality,WIDE} from './quality';
import {parse,type Look} from './cat/looks';
import {tailContact} from './cat/contact';
import {ModelCat,bonesFromJson} from './cat/modelCat';
import {PupilDriver} from './cat/pupil';
import {Roam,homeSpot,leaving} from './cat/roam';
import {DOOR,SPOTS,clearAisle,exitSide} from './world/things';
import {Drawer,SETS,type Tag} from './world/drawer';
import {Closeup,BESIDE} from './closeup';
import {Acts} from './cat/acts';
import {Petting} from './cat/petting';
import {createHand} from './hand';
import {unzip} from './pack';
import {Habits} from './cat/habits';
import {type Ears,Noises} from './cat/noises';
import {Mouth} from './cat/mouth';
import rig from './cat/rig_tabby.json';
import {Room} from './world/room';
import {NavGrid} from './world/nav';
import {furnish,softShadow} from './world/desk';
import {Lens} from './lens';
import {type Cushion,Sole} from './world/cushion';
import type {Things} from './world/things';

const V=T.Vector3;
const step=1/120;
/** 서랍의 물건을 눌렀을 때(빈 이름이면 빈 곳), 옆으로 쓸어 넘겼을 때(1 은 다음, -1 은 앞 세트), 이름표의 자리가 달라졌을 때, 물건 놓을 자리가 비치는 곳이 달라졌을 때(spots) 부른다 */
export interface Counter{pick(id:string):void;swipe(by:number):void;tags(list:Tag[],shown:number):void;spots(list:Tag[]):void}
/** onNear 는 카메라가 호두 곁으로 가거나 돌아올 때, onThing 은 책상 위 물건을, onSlot 은 놓을 자리를 눌렀을 때 부른다. stage 는 여는 화면에 얼마나 되었는지 알리고, ears 는 호두가 내는 소리를 듣는다 */
export async function createDesk(canvas:HTMLCanvasElement,bytes:ArrayBuffer,onNear:(on:boolean)=>void=()=>{},onThing:(id:string)=>void=()=>{},onSlot:(slot:string)=>void=()=>{},stage:(done:number,say?:string,slow?:number)=>Promise<void>=async()=>{},ears?:Ears,counter?:Counter,look:Look=parse(null)){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1.03;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.04,12);
 scene.background=new T.Color(0xffedd6);
 const dust=furnish(scene);
 const cushions=(scene.userData.cushions??[]) as Cushion[],soft=cushions.length>0;
 const things=scene.userData.things as Things|undefined;
 const drawer=things&&new Drawer(scene,things,softShadow);
 const room=new Room(),nav=new NavGrid(room);clearAisle(nav);
 let doorSide=-1;
 let clock=0,focus=false,mode=0,attentionEnd=0;
 /** 마지막으로 그린 화면 크기 */
 const size=new T.Vector2(1,1);
 let azimuth=0,pitch=.285,pan=-.02,zoomOut=0,elevation=.3,wasNear=false,settle=false;
 const lens=new Lens(renderer),sharp=new V(),touched=new V();
 const level=pitch,close=new Closeup(),headAt=new V();
 let subject:{root:T.Vector3,head:T.Object3D}|null=null;
 const aim=new V(),pointer=new V(),ray=new T.Raycaster();
 const phone=matchMedia('(pointer: coarse)').matches||innerWidth<570,quality=new Quality(phone?PHONE:WIDE);
 /** 화면 점을 몇 배로 그릴지. 큰 화면은 점의 수가 너무 많아지지 않게 줄인다 */
 const sharpen=(ratio=quality.step.ratio)=>renderer.setPixelRatio(Math.min(devicePixelRatio,ratio,Math.sqrt(2600000/(size.x*size.y))));
 function resize(){
  // 창이 잠깐 접혀 크기가 0이면 마지막 크기를 그대로 둔다
  if(!innerWidth||!innerHeight)return;size.set(innerWidth,innerHeight);
  sharpen();
  renderer.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 }
 resize();window.addEventListener('resize',resize);
 const petting=()=>mine?.pet.on??false;
 /** 방 전체를 볼 때 이 화면 비율에 맞는 자리. wide 는 친구가 와서 물러난 정도 */
 function whole(wide:number){
  const ratio=cam.aspect,portrait=ratio<1;
  return {pan:mode===1?.195:mode===2?-.14:portrait?-.135:.012,back:Math.max(.902+.025*wide,(.698+.64*wide)/ratio)/(2*Math.tan(cam.fov*Math.PI/360)),elevation:(focus?.244:.316)+(portrait?.014:0)};
 }
 /** goal 에 다 옮겨 갔을 때의 카메라 */
 function stand({pan,back,elevation}:ReturnType<typeof whole>,up=0){
  const eye=cam.clone(),p=level+(cam.aspect<1?.092:0)+up,at=new V(pan,elevation,0);
  eye.position.set(Math.sin(-.065)*Math.cos(p),Math.sin(p),Math.cos(-.065)*Math.cos(p)).multiplyScalar(back).add(at);eye.lookAt(at);eye.updateMatrixWorld();return eye
 }
 /** 물건 놓을 자리를 고르는 동안 그 물건의 자리(spots)를 내려다보는 곳과, 화면이 거기에 맞춰진 정도. 위쪽에는 글과 단추가 놓인다 */
 let offering=false,laid=0,spots:string[]=[],desk:{for:string,goal:ReturnType<typeof whole>}|undefined;
 /** 자리를 고를 때 더 내려다보는 각도(rad). 고리는 옆에서 봐야 높이가 보인다 */
 const above=()=>things?.hung(spots)?.16:size.x<size.y?.50:.62;
 function table(){
  const up=above(),key=[size.x,size.y,...spots].join('/');if(desk?.for===key)return desk.goal;
  const goal={...whole(0)},least=goal.back*.72,half=Math.tan(cam.fov*Math.PI/360),top=1-2*Math.min(.3,(size.x<size.y?132:84)/size.y),low=-.84,side=1-2*Math.min(90,size.x*.04)/size.x;
  // 자리가 모두 들어오는 가장 가까운 곳을 조금씩 좁혀 찾는다
  for(let i=0;i<24;i++){
   const l=things?.reaches(stand(goal,up),spots)??[],xs=l.map(m=>m.x),ys=l.map(m=>m.y),[a,b,c,d]=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];if(!l.length)break;
   goal.pan+=(a+b)/2*half*cam.aspect*goal.back;goal.elevation+=((c+d)/2-(top+low)/2)*half*goal.back;goal.back=Math.max(least,goal.back*(1+(Math.max((b-a)/2/side,(d-c)/(top-low))-1)*.8))
  }
  desk={for:key,goal};return goal
 }
 /** 꾸미는 중인지와, 화면이 거기에 맞춰진 정도 */
 let posing=false,posed=0;
 /** 꾸미는 판이 가리는 화면의 비율에 맞춘 물러나는 배율과, 고양이를 위로 올리는 정도. 판이 화면의 4할을 넘으면 남은 높이에 온몸이 들어가게 한다 */
 let roomy=1,lifted=.115;
 function cover(share:number){const c=T.MathUtils.clamp(share,0,.75);roomy=Math.max(1,.545/(.93-c));lifted=Math.max(.115,.573*(.275/roomy+c-.48))}
 /** 아래에서 올라온 판이 가리는 화면의 비율과, 그만큼 방을 위로 올려 잡은 정도(화면 높이의 몇 배) */
 let hidden=0,risen=0;
 function rise(dt:number){
  let goal=0;
  if(hidden&&subject&&mode!==2){
   // 발과 방석이 판 위로 오게 올리되, 귀가 화면 위로 나가기 전에 멈춘다
   const y=(p:T.Vector3)=>(1-sharp.copy(p).project(cam).y)/2+risen,feet=y(subject.root)+.09,ears=y(headAt)-.13;
   goal=T.MathUtils.clamp(feet-(1-hidden),0,Math.max(0,ears))
  }
  const was=risen;risen=T.MathUtils.damp(risen,goal,5,dt);if(!goal&&risen<.001)risen=0;
  if(risen)cam.setViewOffset(size.x,size.y,0,risen*size.y,size.x,size.y);else if(was)cam.clearViewOffset()
 }
 /** settle 이 켜져 있으면 시선이 돌아가는 방향. before 는 꾸미기를 열기 전에 보던 곳 */
 let facing={a:0,p:level},before={...close.spot,...facing};
 function camera(dt:number){
  // 쓰다듬는 동안에는 화면이 움직이지 않는다
  if(petting())return;
  const ratio=cam.aspect,portrait=ratio<1;
  zoomOut=T.MathUtils.damp(zoomOut,mode===1?1:0,2.8,dt);
  laid=T.MathUtils.damp(laid,offering?1:0,3.4,dt);if(laid<.001)laid=0;if(drawer)drawer.facade=laid>0;
  const near=whole(zoomOut),wide=laid?table():near,goal={...offering?wide:near,back:near.back+(wide.back-near.back)*laid};
  pan=T.MathUtils.damp(pan,goal.pan,2.8,dt);
  // 호두가 놀러 나가면 배율과 방향까지 처음 자리로 돌아간다
  if(mode===2&&close.on)resetCamera();
  if(subject)close.update(dt,subject.root,subject.head.getWorldPosition(headAt));
  if(close.on!==wasNear){wasNear=close.on;onNear(wasNear)}
  const r=close.distance(goal.back,ratio)*(1+(.2+.24*T.MathUtils.smoothstep(ratio,.6,1))*posed)*(1+(roomy-1)*posed);
  elevation=T.MathUtils.damp(elevation,goal.elevation,3,dt);
  aim.set(pan,elevation,0).lerp(close.at,close.pull);
  // 꾸미는 동안에는 아래쪽 판이 가리지 않게 고양이를 위로 올려 보인다
  posed=T.MathUtils.damp(posed,posing?1:0,3.4,dt);aim.y-=lifted*r*posed;
  if(settle){azimuth=T.MathUtils.damp(azimuth,facing.a,4,dt);pitch=T.MathUtils.damp(pitch,facing.p,4,dt)}
  azimuth=T.MathUtils.clamp(azimuth,-.36-close.turn,.38+close.turn);
  const a=azimuth-.065;
  // 가까이에서는 눈높이로 내려간다
  const p=pitch+(portrait?.092:0)*(1-close.near)-.12*close.near+(laid?above()*laid:0);
  cam.position.set(Math.sin(a)*Math.cos(p)*r,Math.sin(p)*r,Math.cos(a)*Math.cos(p)*r).add(aim);
  drawer?.view(cam,cam.position,aim,size.y<536);
  cam.lookAt(aim);cam.updateMatrixWorld();rise(dt);
 }
 let mine:Awaited<ReturnType<typeof actor>>|undefined;
 camera(1);
 async function actor(guest:boolean){
  const cat=new Cat(room,nav,{defs:bonesFromJson(rig),probeScale:1.5,clips:true});
  cat.clipWalk=true;cat.viewer.copy(cam.position);if(soft)cat.cloth=(x,z)=>Math.max(...cushions.map(c=>c.top(x,z)));
  const model=await ModelCat.load(bytes.slice(0),cat.skel,cat.object);
  const isHodu=model.meshes.some(m=>m.morphTargetDictionary?.Cheeks!==undefined);
  const body=isHodu?animateHodu(model,guest?{coat:'tuxedo',build:'plain'}:look,guest?2.2:0,quality.step.hair,phone):null,expression=body?body.express:animateBori(model);
  await body?.dressed.catch(console.error);
  const tail=isHodu?tailContact(scene,cat,room,soft):null;
  const sole=soft?new Sole(model.meshes):null;
  scene.add(cat.object);
  const pupil=new PupilDriver(), gaze=new V();
  const floor=softShadow(.305,.57,.65);scene.add(floor);
  const paws=cat.legs.map(()=>{const p=softShadow(.092,.101,.55);scene.add(p);return p});
  const root=cat.skel.root.position;
  cat.placeAt(guest?1.16:-.111,guest?-.108:.018,guest?-1.32:.91);
  let pace=1,wanted=!guest,visible=!guest,side=guest?1:-1,linger=0;
  function show(on:boolean){if(!on)pet.clear();visible=on;cat.object.visible=floor.visible=on;paws.forEach(m=>m.visible=on)}
  let later:[number,number]|null=null;
  function walk(x:number,z:number){
   // 하품하거나 핥거나 드러누운 중이면 마치고 나서 간다
   if(acts.kind){acts.stop();later=[x,z];return}
   later=null;cat.setGoal(new V(x,room.heightAt(x,z),z));linger=0
  }
  const out=()=>walk(side*1.35,side>0?-.054:DOOR);
  function home(){
   if(guest){walk(.405,.074);return}
   const to=homeSpot(root,cat.yaw);
   walk(to.x,to.z)
  }
  const acts=new Acts(cat,guest?undefined:model),pet=new Petting(cat,guest?undefined:model.meshes.find(m=>(m.material as T.Material).name==='CAT_Fur'),acts),roam=guest?null:new Roam(cat,walk,home);
  const noises=ears&&new Noises(cat,acts,pet,room,ears,guest);
  function toggle(on:boolean){
   if(on===wanted)return;
   wanted=on;
   if(on){
    // 호두가 집을 비운 사이에 통로에 물건을 놓았을 수 있다.
    if(!guest&&!visible&&side!==doorSide){side=doorSide;cat.placeAt(side*1.16,-.108,-side*1.32)}
    show(true);home()
   }else{side=guest?1:doorSide;out()}
  }
  show(visible);
  cat.attention=cam.position.clone().setY(.38);
  for(let i=0;i<100;i++)cat.update(step);
  if(!guest){cat.sitDown('sit');if(isHodu||model.meshes.some(m=>m.name==='Apricot'))cat.tailRestSide=-1;for(let i=0;i<170;i++)cat.update(step)}
  // petEnd 는 쓰다듬은 기분이 남아 있는 때까지다. 고양이마다 따로 둔다
  let smile=0,wild=0,petEnd=0;
  const habits=new Habits(cat,acts),mouth=isHodu?new Mouth(model,cat.skel):null,lying={weight:(k:'sit'|'loaf')=>(cat.sit?.weight(k)??0)*(1-acts.roll)};
  function update(dt:number,other:T.Vector3){
   if(!visible){noises?.update(dt,false);return}
   const calm=focus||guest,free=!focus&&mode===0&&wanted;
   if(acts.hold)petEnd=0;else if(pet.on)petEnd=clock+1.1;
   cat.viewer.copy(cam.position).setY(.36);
   const hold=cat.sit?.phase==='hold';
   const nap=calm&&hold&&clock>petEnd&&cat.sit?.kind==='loaf';
   cat.eyeHold=T.MathUtils.damp(cat.eyeHold??0,Math.max(acts.eyes,clock<petEnd?.94:nap?.955:0),nap?1.7:acts.kind?14:6,dt);
   if(pet.on)cat.attention=cat.viewer;
   else if(!guest&&clock<attentionEnd)cat.attention=pointer;
   else if(nap)cat.attention=gaze.set(cat.chest.x+.25*Math.sin(cat.yaw),.115,cat.chest.z+.28*Math.cos(cat.yaw));
   else if(mode===1&&Math.sin(clock*.68)>.2)cat.attention=gaze.copy(other).setY(.26);
   else cat.attention=guest||!free||cat.isWalking?Math.sin(clock*.46)>.91?null:cat.viewer:habits.look(clock);
   if(!wanted&&!cat.isWalking&&!cat.sit){
    if(side*root.x>1.02)show(false);else out()
   }
   if(acts.look)cat.attention=acts.look;
   if(later&&!acts.kind)walk(...later);
   if((calm||pet.on)&&acts.kind&&(calm||acts.kind!=='belly'))acts.stop();
   // 오래 쓰다듬으면 엎드리고, 더 쓰다듬으면 배를 보이고 눕는다
   if(pet.on&&free&&!acts.kind&&!cat.isWalking&&(hold||!cat.sit)){
    if(cat.sit?.kind!=='loaf'){if(pet.long>4)roam?.melt()}
    else if(pet.long>8&&acts.start('belly'))pet.stop();
   }
   if(!guest&&isHodu)habits.rest(clock,free&&clock>petEnd+1.5);
   roam?.watch(free,dt);
   if(posing&&free)roam?.stay(clock,3);
   if(acts.kind){roam?.stay(clock,3);linger=0}
   else if(wanted&&!cat.isWalking){
    linger+=dt;
    if(roam&&free){if(roam.idle(clock,linger,clock<petEnd+1.5))linger=0}
    else{
     const pose=calm?'loaf':'sit';
     if(hold&&cat.sit?.kind!==pose&&linger>1.2){
      if(!cat.shiftRest(pose))cat.standUp();
      linger=0;
     }
     if(!cat.sit&&linger>.35){
      const dx=Math.abs(root.x-(guest?.51:-.13));
      if(dx>.174||Math.abs(root.z)>.133)home();
      else if(!cat.sitDown(pose)&&linger>3.5)home()
     }
    }
   }else linger=0;
   const hurry=cat.isWalking||cat.sit?.phase==='exit';
   pace=T.MathUtils.damp(pace,hurry?(guest||!wanted||Math.abs(root.x)>.45?1.57:1.14):1,6,dt);
   pet.before();acts.before();cat.update(dt*pace);acts.after(dt);pet.after(dt);mouth?.set(acts.open,acts.tongue,acts.curl);
   // 손을 붙잡고 차는 동안에는 눈동자가 커진다
   pupil.update(dt,cat);wild=T.MathUtils.damp(wild,acts.hold?.85:0,12,dt);const iris=Math.max(pupil.value,wild);model.setPupil(Math.max(.25,iris));
   noises?.update(dt,!guest||!originals.size);
   cat.tailWag=nap?.35:1;
   smile=T.MathUtils.damp(smile,clock<petEnd?1:nap?.35:0,5,dt);
   expression(cat.eyeClose,iris,clock,smile,cat.sit&&lying,acts.open);
  }
  const temp=new V();
  function shadow(){
   tail?.(visible);
   if(!visible)return;
   floor.position.set(root.x,room.heightAt(root.x,root.z)+.009,root.z);
   // 구르면 그늘도 누운 몸 밑으로 옮긴다
   if(acts.roll){
    cat.skel.bone('spine_02').getWorldPosition(temp);
    floor.position.x=T.MathUtils.lerp(floor.position.x,temp.x,acts.roll);floor.position.z=T.MathUtils.lerp(floor.position.z,temp.z,acts.roll)
   }
   floor.rotation.z=cat.yaw;floor.material.opacity=cat.sit?.kind==='loaf'?.64:.36;
   // 눌리는 방석에서는 천이 스스로 그늘진다
   floor.visible=!soft||floor.position.y<.03;
   cat.legs.forEach((l,i)=>{l.chain.d.getWorldPosition(temp);const y=room.heightAt(temp.x,temp.z);
    paws[i].visible=!soft||y<.03;paws[i].material.opacity=.62*Math.max(0,1-(temp.y-y)*9);paws[i].position.set(temp.x,y+.008,temp.z)})
  }
  /** 자세를 잡고 가만히 쉬는 중(꼬리와 숨만 움직인다)이거나 자리에 없다. 쓰다듬는 동안에는 몸이 기울므로 쉬는 것이 아니다 */
  const calm=()=>!visible||cat.sit?.phase==='hold'&&!acts.kind&&!pet.busy;
  /** 몸이 닿은 자리의 방석을 누른다 */
  function press(){if(visible)sole?.each(.145,(x,y,z,light)=>{for(const c of cushions)c.touch(x,y,z,light)})}
  /** 첫 장면 전에 자세만 나아가게 한다. 표정이 살갗의 모양을 바꾸므로, 천을 누르기 전에 함께 입힌다 */
  function settle(dt:number){cat.update(dt);expression(cat.eyeClose,pupil.value,0,0,cat.sit&&lying)}
  function clearDemo(){
   wanted=false;later=null;show(false);cat.placeAt(1.16,-.108,-1.32);linger=0
  }
  return {cat,acts,pet,noises,clearDemo,pile:(n:number)=>body?.pile(n),wear:(l:Look)=>void body?.wear(l).catch(console.error),praise(){petEnd=clock+1.1},model,root,walk,home,update,settle,shadow,toggle,press,calm}
 }
 await stage(.89,undefined,2);
 const [own,friend]=await Promise.all([actor(false),actor(true)]);
 mine=own;
 const hand=createHand(await unzip('asset-hand'));
 subject={root:own.root,head:own.cat.skel.bone('head')};
 const mouse=new T.Vector2();
 const heart=document.getElementById('love')!;
 /** 하트를 띄운다 */
 function love(x:number,y:number){
  heart.style.left=x+'px';heart.style.top=y+'px';
  heart.getAnimations().forEach(a=>a.cancel());heart.animate([{opacity:0,transform:'translate(-50%,-25%) scale(.3)'},{opacity:1,offset:.32},{opacity:0,transform:'translate(-50%,-240%) scale(1.15)'}],{duration:1050})
 }
 let rubbed=0;
 type Target={cat:typeof own}|{thing:string}|null;
 /** 지금 광선이 가장 먼저 닿는 고양이나 물건 */
 function target():Target{
  const [near,cat]=[own,friend].map(a=>[aimed(a),a] as const).sort((a,b)=>a[0]-b[0])[0];
  if(near<(things?.reach(ray)??Infinity))return {cat};const thing=things?.hit(ray);return thing?{thing:thing.id}:null
 }
 /** 돌아보려고 누른 자리. tap 은 톡 누른 것이 될 수 있는지, slot 은 누른 순간 그 밑에 있던 물건 자리, on 은 그 밑에 있던 고양이나 물건 */
 let down:{x:number,y:number,a:number,p:number,tap:boolean,slot?:string|null,on?:Target}|null=null,spread=0;
 /** 호두를 누른 자리. 6px 넘게 끌었으면 tap 이 false 다 */
 let rub={x:0,y:0,tap:true};
 const fingers=new Map<number,{x:number,y:number}>();
 const apart=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
 /** 누른 곳으로 광선을 쏜다. 창이 잠시 접혀 크기가 0이면 마지막으로 그린 크기로 잰다 */
 function shoot(e:MouseEvent){mouse.set(2*e.clientX/size.x-1,1-2*e.clientY/size.y);ray.setFromCamera(mouse,cam)}
 function point(e:PointerEvent){
   shoot(e);
   pointer.copy(cam.position).addScaledVector(ray.ray.direction,cam.position.distanceTo(aim)*.56);attentionEnd=clock+2.8
 }
 /** 광선이 이 고양이에 닿는 거리. 비껴가면 Infinity. 숨긴 털과 수염에는 닿지 않는다. three 는 살갗을 감싸는 공을 한 번만 재 두므로, 옮겨 간 자리에서 다시 재게 한다 */
 function aimed(a:typeof own){if(!a.cat.object.visible)return Infinity;const seen=a.model.meshes.filter(m=>m.visible);for(const m of seen)m.computeBoundingSphere();return ray.intersectObjects(seen,false)[0]?.distance??Infinity}
 /** 서랍을 보는 동안의 손가락. 톡 누르면 물건을 고르고, 꺼내 든 물건은 끌어서 돌린다 */
 let grip:{id:number,x:number,last:number,on:string|null,tap:boolean}|null=null;
 /** 서랍이 움직이거나, 열어 달라고 해서 준비하는 동안. 이때 호두를 만지거나 다가가면 시선이 서랍으로 옮겨 가지 못한다 */
 const taken=()=>!!asked||!!drawer?.moving;
 canvas.onpointerdown=e=>{
   if(drawer&&taken()){
    if(!drawer.alone||grip)return;
    canvas.setPointerCapture(e.pointerId);shoot(e);grip={id:e.pointerId,x:e.clientX,last:e.clientX,on:drawer.pick(ray),tap:true};return
   }
   canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   // 두 손가락이면 돌아보기나 쓰다듬기 대신 다가가고 물러난다
   if(fingers.size===2){spread=apart();down=null;own.pet.stop();return}
   if(fingers.size>2)return;
   // 자리를 고르는 동안에는 처음 자리로 돌아가던 시선을 끊지 않는다
   point(e);if(!offering)settle=false;
   // 호두를 누르면 돌아보는 대신 쓰다듬는다. 호두 앞에 놓인 물건을 누른 것이면 그쪽이 먼저고, 놀러 나가는 중이나 물건 놓을 자리를 고르는 동안에는 붙잡지 않는다
   const far=own.cat.object.visible&&mode!==2&&!offering?own.pet.reach(ray.ray):Infinity;
   if(far<Infinity&&far<(things?.reach(ray)??Infinity)){attentionEnd=0;own.pet.press(ray.ray);rub={x:e.clientX,y:e.clientY,tap:true};love(e.clientX,e.clientY);rubbed=clock+1.8;return}
   own.pet.stop();down={x:e.clientX,y:e.clientY,a:azimuth,p:pitch,tap:true,slot:things?.pick(ray,48*Math.tan(cam.fov*Math.PI/360)/size.y),on:offering?null:target()}
 };
 canvas.onpointermove=e=>{
   if(drawer&&taken()){
    if(grip?.id!==e.pointerId){if(drawer.alone&&!grip){shoot(e);canvas.style.cursor=drawer.pick(ray)?'pointer':''}return}
    if(Math.abs(e.clientX-grip.x)>6)grip.tap=false;
    if(!grip.tap&&grip.on==='held')drawer.turn((e.clientX-grip.last)*.011);grip.last=e.clientX;return
   }
   const finger=fingers.get(e.pointerId);
   // 누르고 있는 손가락이 있으면, 화면을 누르지 않은 마우스나 펜이 지나가는 것은 보지 않는다
   if(!finger&&fingers.size)return;
   if(finger){finger.x=e.clientX;finger.y=e.clientY}
   if(fingers.size>1){
    if(fingers.size===2){const now=apart();if(!offering)close.move(Math.log(Math.max(1,spread)/Math.max(1,now))*.4,mode!==2);spread=now}
    return
   }
   if(own.pet.on&&finger){
    if(Math.hypot(e.clientX-rub.x,e.clientY-rub.y)>6)rub.tap=false;
    shoot(e);own.pet.drag(ray.ray);
    if(clock>rubbed){rubbed=clock+1.8;love(e.clientX,e.clientY)}
    return
   }
   // 한 번이라도 끌었으면, 처음 자리로 돌아와 떼어도 톡 누른 것이 아니다
   if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)down.tap=false;
   // 자리를 고르는 동안에는 목록의 자리가 화면을 벗어나지 않게 시선을 두어 둔다
   if(down&&offering)return;
   if(down){azimuth=down.a+(down.x-e.clientX)*.003;pitch=T.MathUtils.clamp(down.p+(e.clientY-down.y)*.002,.17,.57)}
   else if(!focus)point(e)
 };
 /** 손가락 하나를 뗐다. 둘이 남으면 그 간격부터 다시 재고, 하나가 남으면 거기서부터 돌아본다. 남은 손가락이 있으면 true */
 const lift=(id:number)=>{
  if(!fingers.delete(id)||!fingers.size)return false;
  if(fingers.size===2)spread=apart();else if(fingers.size===1){const [f]=fingers.values();down={...f,a:azimuth,p:pitch,tap:false}}
  return true
 };
 // 손가락을 놓친 것도 뗀 것으로 친다. 제대로 뗐을 때는 이미 빠져 있어 아무 일도 없다
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(grip?.id===e.pointerId){grip=null;return}if(!fingers.has(e.pointerId)||lift(e.pointerId))return;down=null;own.pet.stop()};
 canvas.onpointerup=e=>{
   if(grip?.id===e.pointerId){const {on,tap}=grip;const far=e.clientX-grip.x;grip=null;if(!drawer?.alone)return;if(!tap){if(on!=='held'&&Math.abs(far)>48)counter?.swipe(far<0?1:-1);return}if(on==='held')drawer.tap();else counter?.pick(on??'');return}
   if(!fingers.has(e.pointerId)||lift(e.pointerId))return;
   if(!down){own.pet.release(rub.tap&&Math.hypot(e.clientX-rub.x,e.clientY-rub.y)<=6);return}const {slot,on}=down,tap=down.tap&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<=6;down=null;
   if(!tap)return;
   // 누르고 있는 사이 시선이 움직였어도 처음 누른 자리나 물건을 고른 것이다
   if(slot){onSlot(slot);return}
   if(offering)return;
   point(e);if(!on)return;
   if('thing' in on){things?.tap(on.thing);onThing(on.thing);return}
   if(!on.cat.cat.object.visible)return;
   on.cat.praise();love(e.clientX,e.clientY);
   // 발이나 꼬리 끝을 톡 눌러도 손이 와서 머리를 두 번 쓰다듬는다
   if(on.cat===own&&mode!==2){attentionEnd=0;own.pet.pat()}
 };
 canvas.onwheel=e=>{e.preventDefault();if(!offering&&!taken())close.move(e.deltaY*.0005,mode!==2)};
 /** 방 전체를 보던 처음 자리로 천천히 돌아간다 */
 function resetCamera(){close.reset();facing={a:0,p:level};settle=true}
 canvas.ondblclick=e=>{
  if(taken())return;
  own.pet.stop();
  shoot(e);
  if(offering)return;
  // 호두 앞에 놓인 물건을 두 번 누른 것은 호두를 부른 것이 아니다
  const far=aimed(own);
  if(!close.on&&mode!==2&&far<Infinity){if(far<(things?.reach(ray)??Infinity))close.set(true)}
  else resetCamera()
 };
 // 안내에서만 방문 고양이의 걸음과 자세를 빌려 단색 실루엣으로 그린다.
 const paper=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false,fog:false});
 // 한 장의 마스크로 합쳐 다리와 꼬리가 포개져도 채움이 진해지지 않게 한다.
 const mask=new T.WebGLRenderTarget(1,1,{samples:2});
 const edge=new T.Vector2(),overlay=new T.Scene(),eye=new T.Camera();
 overlay.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:{silhouette:{value:mask.texture},stepUV:{value:edge}},
  transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   uniform sampler2D silhouette;uniform vec2 stepUV;varying vec2 vUv;
   void main(){
    float body=texture2D(silhouette,vUv).r;
    float lo=body,hi=body;
    for(int i=0;i<8;i++){
     float a=float(i)*.785398;
     float v=texture2D(silhouette,vUv+vec2(cos(a),sin(a))*stepUV).r;
     lo=min(lo,v);hi=max(hi,v);
    }
    gl_FragColor=vec4(1.,.961,.886,mix(body*.24,.98,hi-lo));
   }`
 })));
 function drawFriend(){
  const root=friend.cat.object,auto=renderer.autoClear,shadow=renderer.shadowMap.autoUpdate;
  const ratio=renderer.getPixelRatio();
  mask.setSize(Math.round(size.x*ratio),Math.round(size.y*ratio));
  edge.set(1.15/size.x,1.15/size.y);
  try{
   root.visible=false;renderer.render(scene,cam);root.visible=true;
   renderer.shadowMap.autoUpdate=false;
   renderer.setRenderTarget(mask);renderer.render(root,cam);
   renderer.setRenderTarget(null);renderer.autoClear=false;renderer.render(overlay,eye)
  }finally{
   root.visible=true;renderer.setRenderTarget(null);renderer.autoClear=auto;renderer.shadowMap.autoUpdate=shadow
  }
 }
 const originals=new Map<T.Mesh,T.Material|T.Material[]>();
 function setState(working:boolean,visit:number,preview=false){
  if(preview&&!originals.size){
   friend.cat.object.traverse(o=>{
    if(o instanceof T.Mesh){originals.set(o,o.material);o.material=paper}
   });
  }else if(!preview&&originals.size){
   friend.clearDemo();
   for(const [mesh,material] of originals)mesh.material=material;
   originals.clear();mask.setSize(1,1);mode=0
  }
  if(working!==focus||mode!==visit)own.pet.stop();
  if(working!==focus){focus=working;if(focus&&mode!==2&&(leaving(own.cat)||Math.abs(own.root.x+.13)>.174))own.home()}
  if(mode!==visit){mode=visit;friend.toggle(mode===1);own.toggle(mode!==2);if(mode===1&&(leaving(own.cat)||own.root.x+.13>.174))own.home()}
 }
 /** 다른 사람의 고양이를 들일 수 있는지. 앞의 고양이가 다 나간 뒤에야 모습을 바꿀 수 있다 */
 const vacant=()=>!friend.cat.object.visible;
 /** 놀러 온 고양이의 머리 바로 위가 화면 어디인지(점). 아직 화면에 들어오지 않았거나 나갔으면 null */
 const overhead=()=>{
  if(vacant())return null;const p=friend.cat.skel.bone('head').getWorldPosition(new V());p.y+=.15;p.project(cam);
  return Math.abs(p.x)<.97?{x:(p.x+1)/2*size.x,y:(1-p.y)/2*size.y}:null
 };
 /** 들어올 고양이의 모습을 갈아입힌다. 들이는 것은 setState 가 한다 */
 const invite=(l:Look)=>friend.wear(l);
 let last=performance.now(),acc=0,since=0,skip=0;
 /** 끊기면 화면 점과 털 겹을 한 단계 줄이고, 매끄러워지면 다시 올린다. 집중하는 동안에는 일부러 초당 30장쯤으로 그리므로 그보다 느릴 때만 줄인다 */
 function adjustQuality(dt:number){
  if(document.hidden||!quality.tick(dt,focus&&!petting()?.042:.024))return;
  sharpen();own.pile(quality.step.hair);friend.pile(quality.step.hair)
 }
 /** 장면을 그리고, 호두 곁에서는 얼굴에, 쓰다듬는 동안에는 손이 닿은 자리에 초점을 맞춘다 */
 function show(dt=0){
  own.cat.skel.bone('head').getWorldPosition(sharp);ears?.place(touched.copy(sharp).project(cam).x,close.near);
  if(originals.size)drawFriend();else renderer.render(scene,cam);
  lens.draw(cam,touched.copy(sharp).lerp(own.pet.at,own.pet.shown),close.near,dt);hand.draw(renderer,cam)
 }
 /** 서랍만 보느라 셈을 쉬는 중인지 */
 let hushed=false;
 function draw(now:number){
  const dt=Math.min((now-last)/1000,.5);
  last=now;adjustQuality(dt);
  // 서랍만 보고 있는 동안에는 호두와 방의 셈을 쉰다
  const alone=drawer?.alone??false;renderer.shadowMap.autoUpdate=!alone;
  camera(dt);drawer?.tick(dt,cam,still.matches);label();mark();if(alone&&!hushed)own.noises?.rest();hushed=alone;
  if(alone){show(dt);return}
  acc+=dt;
  while(acc>=step){
   clock+=step;own.update(step,friend.root);friend.update(step,own.root);acc-=step
  }
  own.shadow();friend.shadow();dust(clock);things?.tick(dt);hand.move(own.pet,cam,dt);
  // 천은 두 칸에 한 번, 모두 쉬는 동안에는 여섯 칸에 한 번만 고쳐도 눈에 띄지 않는다
  since+=dt;
  if(soft&&++skip>=(own.calm()&&friend.calm()?6:2)){skip=0;knead(since);since=0}
  show(dt);
 }
 /** 서랍을 열어 달라고 한 마지막 부탁과, 그때 서랍에 있어야 할 물건 */
 let asked:object|null=null,out:string[]=[];
  /** 서랍에서 책상으로 날아가는 물건과 놓일 자리 */
  let flight:{id:string,slot:string}|null=null;
  const nap=()=>new Promise(r=>setTimeout(r,16)),upright=()=>cam.aspect<1;
  /** 서랍의 세트 하나를 만들고 그림 프로그램까지 준비한다. go 가 false 면 그만둔다 */
  const ready=async(n:number,go:()=>boolean)=>{
   await drawer!.prepare(upright(),n,nap,go);
   if(go())await Promise.race([renderer.compileAsync(drawer!.group,cam,scene),new Promise(r=>setTimeout(r,1500))]);
  };
 const still=matchMedia('(prefers-reduced-motion:reduce)');let labels='';
 /** 이름표를 칸에 맞춘다. 자리가 그대로면 알리지 않는다 */
 function label(){
  if(!drawer||!counter)return;const shown=drawer.open&&drawer.still?drawer.pull:0,list=shown>.9?drawer.tags(cam,size.x,size.y):[],now=list.map(t=>Math.round(t.x*2)+','+Math.round(t.y*2)).join()+(shown>.97);
  if(now!==labels){labels=now;counter.tags(list,shown>.97?1:0)}
 }
 /** 놓을 자리의 표시를 책상에 맞춘다. 자리가 그대로면 알리지 않는다 */
 let pinned='';
 function mark(){
  if(!offering||!counter||!things){pinned='';return}
  const list=things.marks(cam).map(({id,x,y})=>({id,x:(x+1)/2*size.x,y:(1-y)/2*size.y})),now=list.map(t=>Math.round(t.x*2)+','+Math.round(t.y*2)).join();
  if(now!==pinned){pinned=now;counter.spots(list)}
 }
 /** 두 고양이에게 눌린 만큼 방석의 모양을 고친다 */
 function knead(dt:number){for(const c of cushions)c.clear();own.press();friend.press();for(const c of cushions)c.update(dt)}
 await stage(.91,'햇살을 들이고 있어요');
 // 첫 장면부터 천이 눌려 있고 꼬리가 그 위에 얹혀 있게 한다
 if(soft)for(let i=0;i<40;i++){own.settle(step);friend.settle(step);if(i%4===0)knead(4*step)}
 function frame(now:number){
   if(!document.hidden&&now-last>=(focus&&!petting()?31:14))draw(now);
   requestAnimationFrame(frame)
 }
 // 재질마다의 그림 프로그램을 나란히 준비해, 첫 장면에서 화면이 몇 초씩 멈추지 않게 한다
 await stage(.95);
 await Promise.race([renderer.compileAsync(scene,cam),new Promise(r=>setTimeout(r,8000))]);
 await stage(1);
 draw(performance.now());
 // 그래픽 장치를 잃으면 오류 없이 빈 화면만 그려진다. 여는 중이면 까닭과 다시 여는 단추를 보인다
 if(renderer.getContext().isContextLost())throw new Error('그래픽 장치와 연결이 끊겼어요.');
 requestAnimationFrame(frame);
 return {setState,vacant,invite,overhead,resetCamera,
  weather(bed:Bed,immediate=false){scene.userData.bed=bed;scene.userData.snapWeather=immediate},
  /** 소리를 끌 때 부른다 */
  hush(){own.noises?.hush()},
  /** 화면을 떠날 때 부른다. 누르고 있던 손가락을 모두 뗀 것으로 친다. 뗀 것을 듣지 못하면 다음 손가락이 둘째 손가락이 된다 */
  away(){fingers.clear();down=null;grip=null;own.pet.stop();own.noises?.hush()},
  /** 손이 나와 머리를 몇 번 쓰다듬는 것을 보여 준다. 고양이가 놀러 나가 있으면 하지 않는다 */
  stroke(times:number){if(mode!==2&&!petting())own.pet.pat(times)},
  /** 꾸미기를 열고 닫는다. 여는 동안에는 고양이가 제자리에 머문다. 얼마나 다가가 있었든 온몸이 보이는 거리와 처음 방향으로 가고, 닫으면 열기 전에 보던 배율과 방향으로 돌아온다 */
  pose(on:boolean){
   if(on===posing)return;posing=on;own.pet.stop();down=null;fingers.clear();spread=0;
   if(on){before={...close.spot,...settle?facing:{a:azimuth,p:pitch}};facing={a:0,p:level};if(mode!==2)close.go({want:BESIDE,zoom:1})}
   else{close.go(before);facing={a:before.a,p:before.p}}
   settle=true
  },
  /** 꾸미는 판이 아래에서부터 화면의 얼마를 가리는지 알린다 */
  cover,
  /** 종이 판이 아래에서부터 화면의 얼마를 가리는지 알린다. 0이면 방을 제자리로 돌린다 */
  veil(share:number){hidden=share},
  /** 털과 체형을 바꾼다 */
  wear(l:Look){own.wear(l)},
  /** 호두 곁으로 가거나 방 전체로 돌아온다. 호두가 놀러 나가 없으면 false */
  approach(){own.pet.stop();if(mode===2)return false;if(close.on)resetCamera();else close.set(true);return true},
  // 사진은 한 장만 그리면 되므로 가장 고운 화질로 찍고 되돌린다
  photo(){
   sharpen(2);own.pile(WIDE[0].hair);friend.pile(WIDE[0].hair);show();const shot=canvas.toDataURL('image/jpeg',.95);
   sharpen();own.pile(quality.step.hair);friend.pile(quality.step.hair);show();return shot
  },
  /** 액자에 넣을 작은 사진. 호두가 가운데 오게 자른다 */
  snapshot(){
   show();const c=document.createElement('canvas');c.width=256;c.height=320;
   const w=canvas.width,h=canvas.height,tall=Math.min(h,w/.8)*.62,at=sharp.clone().project(cam);
   const x=T.MathUtils.clamp((at.x+1)/2*w-tall*.4,0,w-tall*.8),y=T.MathUtils.clamp((1-at.y)/2*h-tall*.42,0,h-tall);
   c.getContext('2d')!.drawImage(canvas,x,y,tall*.8,tall,0,0,256,320);return c.toDataURL('image/jpeg',.86)
  },
  setPhoto(url:string){things?.setPhoto(url)},
  /** 산 물건을 자리에 놓는다. grown 은 새싹이 자란 정도 */
  setThings(list:{id:string,slot:string|null}[],grown:number){
   doorSide=exitSide(list);things?.sync(list,grown);
   // 날아가는 사이에 자리가 바뀌었으면, 옛 자리로 마저 날아가지 않고 새 자리에 바로 놓인다
   const f=flight;if(f&&!list.some(o=>o.id===f.id&&o.slot===f.slot))drawer?.finish()
  },
  /** 놓을 자리를 보여 준다. null 이면 거둔다. 목록이 처음 자리에서 보이는 곳들이므로 열 때 그 자리로 돌아간다 */
  offer(slots:string[]|null,chosen='',same=false){
   // 쓰다듬는 동안에는 시선이 멈추므로, 자리를 고르기 시작하면 손을 거두고 방 전체로 돌아간다
   if(slots&&!offering)own.pet.stop();
   // 누르고 있던 손가락은 앞의 화면에서 누른 것이므로, 떼어도 새로 고르는 물건을 옮기거나 호두를 만지지 않는다. 같은 물건의 목록만 다시 그린 것이면(same) 누른 것을 잊지 않는다
   if(!same){down=null;fingers.clear();spread=0}
   if(slots&&(close.on||!offering))resetCamera();offering=!!slots;if(slots)spots=slots;things?.offer(slots,chosen)},
  /** 이 화면에서 고르게 할 자리. 세로로 긴 화면에서는 칸이 손가락보다 작아지지 않게, 평소에 거의 보이지 않는 양쪽 끝을 뺀다 */
  reach(){return Object.keys(SPOTS).filter(id=>size.x>=size.y||SPOTS[id].at[0]>-.66&&SPOTS[id].at[0]<.37)},
  /** 방 전체를 보는 처음 자리에서 보이는, 물건 놓을 자리 */
  seen(){
   // 화면을 막 돌린 참이어도 카메라가 다 옮겨 간 자리에서 본다
   return things?.seen(stand(whole(mode===1?1:0)))??[]
  },
  /** 가게 서랍. on 은 책상 위에 놓여 있는 물건이다. shut 에 새로 놓은 물건과 자리를 주면 그리로 날아가 놓인다 */
  drawer:drawer&&{
   get open(){return drawer.open},
   /** 보고 있는 세트. 넘기는 중이면 다음에 보일 세트 */
   get page(){return drawer.toward},
    /** 준비가 끝나 움직이기 시작하면 opened 를 부른다. 물건을 만들지 못하면 거절된다 */
    async show(on:string[],opened:()=>void=()=>{}){
    own.pet.stop();down=null;fingers.clear();resetCamera();attentionEnd=0;canvas.style.cursor='';
    // 처음 열 때 화면이 멈칫하지 않게, 물건과 그림 프로그램을 나누어 준비한 다음 움직인다. 그사이 닫았으면 열지 않는다
    const ask=asked={},go=()=>asked===ask;out=on;await ready(drawer.page,go);if(!go())return;
     drawer.show(upright(),out);ears?.sound('slide',true);opened();
     // 다 열린 뒤에 다음 세트를 미리 만들어 둔다
     await new Promise(r=>setTimeout(r,1500));for(let n=0;n<SETS.length&&go();n++)if(n!==drawer.page)await ready(n,go);
   },
   /** 책상 위에 있는 물건을 알린다. 화면을 돌려 새로 만들다가 못 만든 물건이 있으면 false */
   stock(on:string[]){out=on;if(!drawer.open)return true;try{drawer.reshape(upright());drawer.stock(on)}catch(e){console.error(e)}return drawer.full},
    /** 서랍을 닫았다가 세트 n 이 든 채로 다시 연다. 지금 할 수 없으면 false. 물건을 만들지 못하면 닫힌 채로 거절된다 */
    turn(n:number){
     const ask=asked,open=drawer.turnTo(n,()=>ears?.sound('slide',true));if(!open)return false;
     grip=null;canvas.style.cursor='';ears?.sound('shut',true);return ready(n,()=>asked===ask&&drawer.open).then(open,e=>{if(asked===ask&&!drawer.still)throw e})
    },
   hold(id:string){return drawer.hold(id)},
   shut(id='',slot=''){
    canvas.style.cursor='';grip=null;asked=null;if(!drawer.open)return;ears?.sound('shut',true);const to=slot?things!.rest(id,slot):null;
     if(to){const f=flight={id,slot};things!.veil(slot,true);drawer.shut(cam,id,to,()=>{if(flight===f)flight=null;things!.veil(slot,false)})}else drawer.shut(cam)
   }
  },
  portraits(ids:string[]){try{return things?.portraits(ids,renderer)??{}}finally{show()}}}
}

