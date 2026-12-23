import * as T from 'three';
import {Cat} from './cat/cat';
import {animateBori} from './cat/bori';
import {animateHodu} from './cat/hodu';
import {tailContact} from './cat/contact';
import {ModelCat,bonesFromJson} from './cat/modelCat';
import {PupilDriver} from './cat/pupil';
import rig from './cat/rig_tabby.json';
import {Room} from './world/room';
import {NavGrid} from './world/nav';
import {furnish,softShadow} from './world/desk';

const V=T.Vector3;
const step=1/120;
export async function createDesk(canvas:HTMLCanvasElement,bytes:ArrayBuffer){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1.03;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.04,12);
 scene.background=new T.Color(0xffedd6);
 const dust=furnish(scene);
 const room=new Room(),nav=new NavGrid(room);
 let clock=0,focus=false,mode=0,petEnd=0,attentionEnd=0,manual=0;
 let azimuth=0,pitch=.285,zoom=1,pan=-.02,zoomOut=0,elevation=.3;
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
  const r=height/(2*Math.tan(cam.fov*Math.PI/360))*zoom;
  elevation=T.MathUtils.damp(elevation,(focus?.244:.316)+(portrait?.014:0),3,dt);
  aim.set(pan,elevation,0);
  const a=azimuth-.065;
  const p=pitch+(portrait?.092:0);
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
  function walk(x:number,z:number){cat.setGoal(new V(x,room.heightAt(x,z),z));linger=0}
  function home(){
   // 목표점은 가슴 기준이다. 들어오는 쪽과 몸 길이를 반영한다.
   if(guest){walk(.405,.074);return}
   const dir=new V(-.13-root.x,0,-root.z);
   if(dir.length()<.09)dir.set(Math.sin(cat.yaw),0,Math.cos(cat.yaw));
   dir.normalize();
   walk(-.13+dir.x*.146,.018+dir.z*.132)
  }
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
  function update(dt:number,other:T.Vector3){
   if(!visible)return;
   const calm=focus||guest;
   cat.viewer.copy(cam.position).setY(.36);
   const hold=cat.sit?.phase==='hold';
   const nap=calm&&hold&&clock>petEnd&&cat.sit?.kind==='loaf';
   cat.eyeHold=T.MathUtils.damp(cat.eyeHold??0,clock<petEnd?.94:nap?.955:0,nap?1.7:6,dt);
   if(!guest&&clock<attentionEnd)cat.attention=pointer;
   else if(nap)cat.attention=gaze.set(cat.chest.x+.25*Math.sin(cat.yaw),.115,cat.chest.z+.28*Math.cos(cat.yaw));
   else if(mode===1&&Math.sin(clock*.68)>.2)cat.attention=gaze.copy(other).setY(.26);
   else cat.attention=Math.sin(clock*.46)>.91?null:cat.viewer;
   if(!wanted&&!cat.isWalking&&!cat.sit){
    if(side*root.x>1.02)show(false);else walk(side*1.35,-.054)
   }
   if(wanted&&!cat.isWalking){
    linger+=dt;
    const pose=calm?'loaf':'sit';
    if(hold&&cat.sit?.kind!==pose&&(!manual||clock>manual)&&linger>1.2){
     if(!cat.shiftRest(pose))cat.standUp();
     linger=0;
    }
    if(!cat.sit&&linger>.35&&(guest||clock>manual)){
     const dx=Math.abs(root.x-(guest?.51:-.13));
     if(dx>.174||Math.abs(root.z)>.133)home();
     else if(!cat.sitDown(pose)&&linger>3.5)home()
    }
   }else linger=0;
   const hurry=cat.isWalking||cat.sit?.phase==='exit';
   pace=T.MathUtils.damp(pace,hurry?(guest||!wanted||Math.abs(root.x)>.45?1.57:1.14):1,6,dt);
   cat.update(dt*pace);
   pupil.update(dt,cat);model.setPupil(Math.max(.25,pupil.value));
   smile=T.MathUtils.damp(smile,clock<petEnd?1:nap?.35:0,5,dt);
   expression(cat.eyeClose,pupil.value,clock,smile,cat.sit);
  }
  const temp=new V();
  function shadow(){
   tail?.(visible);
   if(!visible)return;
   floor.position.set(root.x,room.heightAt(root.x,root.z)+.009,root.z);
   floor.rotation.z=cat.yaw;floor.material.opacity=cat.sit?.kind==='loaf'?.64:.36;
   cat.legs.forEach((l,i)=>{l.chain.d.getWorldPosition(temp);const y=room.heightAt(temp.x,temp.z);
    paws[i].material.opacity=.62*Math.max(0,1-(temp.y-y)*9);paws[i].position.set(temp.x,y+.008,temp.z)})
  }
  return {cat,model,root,walk,home,update,shadow,toggle}
 }
 const [mine,friend]=await Promise.all([actor(false),actor(true)]);
 const mouse=new T.Vector2();
 const nudge=new T.Plane(new V(0,1,0),-.055);
 const heart=document.getElementById('love')!;
 let down:{x:number,y:number,a:number,p:number}|null=null;
 function point(e:PointerEvent){
   mouse.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight);ray.setFromCamera(mouse,cam);
   pointer.copy(cam.position).addScaledVector(ray.ray.direction,cam.position.distanceTo(aim)*.56);attentionEnd=clock+2.8
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);point(e);down={x:e.clientX,y:e.clientY,a:azimuth,p:pitch}};
 canvas.onpointermove=e=>{
   if(down){azimuth=T.MathUtils.clamp(down.a+(down.x-e.clientX)*.003,-.36,.38);pitch=T.MathUtils.clamp(down.p+(e.clientY-down.y)*.002,.17,.57)}
   else if(!focus)point(e)
 };
 canvas.onpointercancel=()=>{down=null};
 canvas.onpointerup=e=>{
   if(!down)return;const distance=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;
   if(distance>6)return;
   point(e);
   const hit=[mine,friend].some(a=>a.cat.object.visible&&ray.intersectObjects(a.model.meshes,false).length);
   if(hit){
    petEnd=clock+1.1;heart.style.left=e.clientX+'px';heart.style.top=e.clientY+'px';
    heart.getAnimations().forEach(a=>a.cancel());heart.animate([{opacity:0,transform:'translate(-50%,-25%) scale(.3)'},{opacity:1,offset:.32},{opacity:0,transform:'translate(-50%,-240%) scale(1.15)'}],{duration:1050});return
   }
   if(focus||mode!==0)return;
   const goal=ray.ray.intersectPlane(nudge,new V());
   if(goal&&Math.abs(goal.x)<.7&&goal.z<.38&&goal.z>-.25){
    mine.walk(T.MathUtils.clamp(goal.x,-.41,.54),T.MathUtils.clamp(goal.z,-.13,.18));manual=clock+5;
   }
 };
 canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom+e.deltaY*.0005,.92,1.32)};
 canvas.ondblclick=()=>{zoom=1;pitch=.285;azimuth=0};
 function setState(working:boolean,visit:number){
  if(working!==focus){focus=working;manual=0;if(focus&&mode!==2&&(mine.cat.isWalking||!mine.cat.sit&&Math.abs(mine.root.x+.13)>.174))mine.home()}
  if(mode!==visit){mode=visit;friend.toggle(mode===1);mine.toggle(mode!==2)}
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
 return {setState,resetCamera(){zoom=1;pitch=.285;azimuth=0},photo(){renderer.render(scene,cam);return canvas.toDataURL('image/jpeg',.95)}}
}

