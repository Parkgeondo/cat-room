import * as T from 'three';
import {Cat} from './cat/cat';
import {animateBori} from './cat/bori';
import {animateHodu} from './cat/hodu';
import {tailContact} from './cat/contact';
import {ModelCat,bonesFromJson} from './cat/modelCat';
import {PupilDriver} from './cat/pupil';
import {Roam,homeSpot,leaving} from './cat/roam';
import {Closeup} from './closeup';
import {Acts} from './cat/acts';
import {Habits} from './cat/habits';
import {Mouth} from './cat/mouth';
import rig from './cat/rig_tabby.json';
import {Room} from './world/room';
import {NavGrid} from './world/nav';
import {furnish,softShadow} from './world/desk';

const V=T.Vector3;
const step=1/120;
/** onNear 는 카메라가 호두 곁으로 가거나 돌아올 때 부른다 */
export async function createDesk(canvas:HTMLCanvasElement,bytes:ArrayBuffer,onNear:(on:boolean)=>void=()=>{}){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1.03;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.04,12);
 scene.background=new T.Color(0xffedd6);
 const dust=furnish(scene);
 const room=new Room(),nav=new NavGrid(room);
 let clock=0,focus=false,mode=0,petEnd=0,attentionEnd=0;
 let azimuth=0,pitch=.285,pan=-.02,zoomOut=0,elevation=.3,wasNear=false,settle=false;
 const level=pitch,close=new Closeup(),headAt=new V();
 let subject:{root:T.Vector3,head:T.Object3D}|null=null;
 const aim=new V(),pointer=new V(),ray=new T.Raycaster();
 function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8,Math.sqrt(2600000/(innerWidth*innerHeight))));
  renderer.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 }
 resize();window.addEventListener('resize',resize);
 function camera(dt:number){
  const ratio=cam.aspect,portrait=ratio<1;
  zoomOut=T.MathUtils.damp(zoomOut,mode===1?1:0,2.8,dt);
  pan=T.MathUtils.damp(pan,mode===1?.195:mode===2?-.14:portrait?-.135:.012,2.8,dt);
  const height=Math.max(.902+.025*zoomOut,(.698+.64*zoomOut)/ratio);
  // 호두가 놀러 나가면 배율과 방향까지 처음 자리로 돌아간다
  if(mode===2&&close.on)resetCamera();
  if(subject)close.update(dt,subject.root,subject.head.getWorldPosition(headAt));
  if(close.on!==wasNear){wasNear=close.on;onNear(wasNear)}
  const r=close.distance(height/(2*Math.tan(cam.fov*Math.PI/360)),ratio);
  elevation=T.MathUtils.damp(elevation,(focus?.244:.316)+(portrait?.014:0),3,dt);
  aim.set(pan,elevation,0).lerp(close.at,close.pull);
  if(settle){azimuth=T.MathUtils.damp(azimuth,0,4,dt);pitch=T.MathUtils.damp(pitch,level,4,dt)}
  azimuth=T.MathUtils.clamp(azimuth,-.36-close.turn,.38+close.turn);
  const a=azimuth-.065;
  // 가까이에서는 눈높이로 내려간다
  const p=pitch+(portrait?.092:0)*(1-close.near)-.12*close.near;
  cam.position.set(Math.sin(a)*Math.cos(p)*r,Math.sin(p)*r,Math.cos(a)*Math.cos(p)*r).add(aim);
  cam.lookAt(aim);cam.updateMatrixWorld();
 }
 camera(1);
 async function actor(guest:boolean){
  const cat=new Cat(room,nav,{defs:bonesFromJson(rig),probeScale:1.5,clips:true});
  cat.clipWalk=true;cat.viewer.copy(cam.position);
  const model=await ModelCat.load(bytes.slice(0),cat.skel,cat.object,guest);
  const isHodu=model.meshes.some(m=>m.morphTargetDictionary?.Cheeks!==undefined);
  const expression=isHodu?animateHodu(model,guest):animateBori(model);
  const tail=isHodu?tailContact(scene,cat,room):null;
  scene.add(cat.object);
  const pupil=new PupilDriver(), gaze=new V();
  const floor=softShadow(.305,.57,.65);scene.add(floor);
  const paws=cat.legs.map(()=>{const p=softShadow(.092,.101,.55);scene.add(p);return p});
  const root=cat.skel.root.position;
  cat.placeAt(guest?1.16:-.111,guest?-.108:.018,guest?-1.32:.91);
  let pace=1,wanted=!guest,visible=!guest,side=guest?1:-1,linger=0;
  function show(on:boolean){visible=on;cat.object.visible=floor.visible=on;paws.forEach(m=>m.visible=on)}
  let later:[number,number]|null=null;
  function walk(x:number,z:number){
   // 하품하거나 핥거나 드러누운 중이면 마치고 나서 간다
   if(acts.kind){acts.stop();later=[x,z];return}
   later=null;cat.setGoal(new V(x,room.heightAt(x,z),z));linger=0
  }
  function home(){
   if(guest){walk(.405,.074);return}
   const to=homeSpot(root,cat.yaw);
   walk(to.x,to.z)
  }
  const acts=new Acts(cat,guest?undefined:model),roam=guest?null:new Roam(cat,walk,home);
  function toggle(on:boolean){
   if(on===wanted)return;
   wanted=on;
   if(on){show(true);home()}
   else walk(side*1.35,-.054)
  }
  show(visible);
  cat.attention=cam.position.clone().setY(.38);
  for(let i=0;i<100;i++)cat.update(step);
  if(!guest){cat.sitDown('sit');if(isHodu||model.meshes.some(m=>m.name==='Apricot'))cat.tailRestSide=-1;for(let i=0;i<170;i++)cat.update(step)}
  let smile=0;
  const habits=new Habits(cat,acts),mouth=isHodu?new Mouth(model,cat.skel):null,lying={weight:(k:'sit'|'loaf')=>(cat.sit?.weight(k)??0)*(1-acts.roll)};
  function update(dt:number,other:T.Vector3){
   if(!visible)return;
   const calm=focus||guest,free=!focus&&mode===0&&wanted;
   cat.viewer.copy(cam.position).setY(.36);
   const hold=cat.sit?.phase==='hold';
   const nap=calm&&hold&&clock>petEnd&&cat.sit?.kind==='loaf';
   cat.eyeHold=T.MathUtils.damp(cat.eyeHold??0,Math.max(acts.eyes,clock<petEnd?.94:nap?.955:0),nap?1.7:acts.kind?14:6,dt);
   if(!guest&&clock<attentionEnd)cat.attention=pointer;
   else if(nap)cat.attention=gaze.set(cat.chest.x+.25*Math.sin(cat.yaw),.115,cat.chest.z+.28*Math.cos(cat.yaw));
   else if(mode===1&&Math.sin(clock*.68)>.2)cat.attention=gaze.copy(other).setY(.26);
   else cat.attention=guest||!free||cat.isWalking?Math.sin(clock*.46)>.91?null:cat.viewer:habits.look(clock);
   if(!wanted&&!cat.isWalking&&!cat.sit){
    if(side*root.x>1.02)show(false);else walk(side*1.35,-.054)
   }
   if(acts.look)cat.attention=acts.look;
   if(later&&!acts.kind)walk(...later);
   if(calm&&acts.kind)acts.stop();
   if(!guest&&isHodu)habits.rest(clock,free&&clock>petEnd+1.5);
   roam?.watch(free,dt);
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
   acts.before();cat.update(dt*pace);acts.after(dt);mouth?.set(acts.open,acts.tongue,acts.curl);
   pupil.update(dt,cat);model.setPupil(Math.max(.25,pupil.value));
   smile=T.MathUtils.damp(smile,clock<petEnd?1:nap?.35:0,5,dt);
   expression(cat.eyeClose,pupil.value,clock,smile,cat.sit&&lying);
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
   cat.legs.forEach((l,i)=>{l.chain.d.getWorldPosition(temp);const y=room.heightAt(temp.x,temp.z);
    paws[i].material.opacity=.62*Math.max(0,1-(temp.y-y)*9);paws[i].position.set(temp.x,y+.008,temp.z)})
  }
  return {cat,acts,model,root,walk,home,update,shadow,toggle}
 }
 const [mine,friend]=await Promise.all([actor(false),actor(true)]);
 subject={root:mine.root,head:mine.cat.skel.bone('head')};
 const mouse=new T.Vector2();
 const heart=document.getElementById('love')!;
 let down:{x:number,y:number,a:number,p:number}|null=null,spread=0;
 const fingers=new Map<number,{x:number,y:number}>();
 const apart=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
 function point(e:PointerEvent){
   mouse.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight);ray.setFromCamera(mouse,cam);
   pointer.copy(cam.position).addScaledVector(ray.ray.direction,cam.position.distanceTo(aim)*.56);attentionEnd=clock+2.8
 }
 canvas.onpointerdown=e=>{
   canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   // 두 손가락이면 돌아보기나 쓰다듬기 대신 다가가고 물러난다
   if(fingers.size===2){spread=apart();down=null;return}
   if(fingers.size>2)return;
   point(e);settle=false;down={x:e.clientX,y:e.clientY,a:azimuth,p:pitch}
 };
 canvas.onpointermove=e=>{
   const finger=fingers.get(e.pointerId);
   if(finger){finger.x=e.clientX;finger.y=e.clientY}
   if(fingers.size>1){
    if(fingers.size===2){const now=apart();close.move(Math.log(Math.max(1,spread)/Math.max(1,now))*.4,mode!==2);spread=now}
    return
   }
   if(down){azimuth=down.a+(down.x-e.clientX)*.003;pitch=T.MathUtils.clamp(down.p+(e.clientY-down.y)*.002,.17,.57)}
   else if(!focus)point(e)
 };
 canvas.onpointercancel=e=>{fingers.delete(e.pointerId);down=null};
 canvas.onpointerup=e=>{
   fingers.delete(e.pointerId);
   if(!down)return;const distance=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;
   if(distance>6)return;
   point(e);
   const hit=[mine,friend].some(a=>a.cat.object.visible&&ray.intersectObjects(a.model.meshes,false).length);
   if(hit){
    petEnd=clock+1.1;heart.style.left=e.clientX+'px';heart.style.top=e.clientY+'px';
    heart.getAnimations().forEach(a=>a.cancel());heart.animate([{opacity:0,transform:'translate(-50%,-25%) scale(.3)'},{opacity:1,offset:.32},{opacity:0,transform:'translate(-50%,-240%) scale(1.15)'}],{duration:1050});return
   }
 };
 canvas.onwheel=e=>{e.preventDefault();close.move(e.deltaY*.0005,mode!==2)};
 /** 방 전체를 보던 처음 자리로 천천히 돌아간다 */
 function resetCamera(){close.reset();settle=true}
 canvas.ondblclick=e=>{
  mouse.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight);ray.setFromCamera(mouse,cam);
  if(!close.on&&mode!==2&&ray.intersectObjects(mine.model.meshes,false).length)close.set(true);
  else resetCamera()
 };
 function setState(working:boolean,visit:number){
  if(working!==focus){focus=working;if(focus&&mode!==2&&(leaving(mine.cat)||Math.abs(mine.root.x+.13)>.174))mine.home()}
  if(mode!==visit){mode=visit;friend.toggle(mode===1);mine.toggle(mode!==2);if(mode===1&&(leaving(mine.cat)||mine.root.x+.13>.174))mine.home()}
 }
 let last=performance.now(),acc=0;
 let count=0,slow=0;
 function adjustQuality(dt:number){
  if(document.hidden||dt>.75)return;
  slow+=dt;
  if(++count<50)return;
  const scale=renderer.getPixelRatio();
  if(slow/count>.049&&scale>.8)renderer.setPixelRatio(Math.max(.8,scale-.25));
  count=0;slow=0;
 }
 function draw(now:number){
  const dt=Math.min((now-last)/1000,.5);
  last=now;adjustQuality(dt);camera(dt);acc+=dt;
  while(acc>=step){
   clock+=step;mine.update(step,friend.root);friend.update(step,mine.root);acc-=step
  }
  mine.shadow();friend.shadow();dust(clock);renderer.render(scene,cam);
 }
 function frame(now:number){
   if(!document.hidden&&now-last>=(focus?31:14))draw(now);
   requestAnimationFrame(frame)
 }
 draw(performance.now());requestAnimationFrame(frame);
 return {setState,resetCamera,
  /** 호두 곁으로 가거나 방 전체로 돌아온다. 호두가 놀러 나가 없으면 false */
  approach(){if(mode===2)return false;if(close.on)resetCamera();else close.set(true);return true},
  photo(){renderer.render(scene,cam);return canvas.toDataURL('image/jpeg',.95)}}
}

