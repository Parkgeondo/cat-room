import * as T from 'three';
import type {Cat} from './cat';
import type {Acts} from './acts';
import type {Spot} from './pelt';
import {Pelt} from './pelt';
import {setBoneWorldPos,setBoneWorldQuat} from './ik';
import {forwardFromYaw} from '../math';

/** 손이 닿는 머리를 대신하는 타원체. 가운데와 반지름이다 (모델 좌표, m) */
const MID=[0,.318,.222],SIZE=[.055,.055,.058];
/** 손이 갈 수 있는 끝 (정수리에서 잰 각, rad). 눈을 가리지 않게 앞으로는 이마까지, 뒤로는 뒷덜미까지 간다 */
const FRONT=.46,NAPE=-.85,SIDE=.70;
/** 손이 움직이는 가장 빠른 속도 (m/s) */
const SWIFT=1.5;
/** 저절로 한 번 쓰다듬고 손을 앞으로 옮기는 데 걸리는 시간과, 그 가운데 닿아 있는 몫 (초) */
const STROKE=1.35,DOWN=.68;
/** 몸을 저절로 쓰다듬을 때 누른 자리에서 앞뒤로 가는 거리 (m) */
const AHEAD=.045,BEHIND=-.10;
/** 배를 누른 채 이보다 작게 움직인 것은 떨림으로 본다 (rad) */
const TREMBLE=.006;
/** 가만히 누르고 있을 때 살갗이 손가락에서 이만큼(m) 더 벗어나면 손가락 밑을 다시 찾는다. 숨결과 뒤척임은 이보다 작다 */
const SLIP=.015;
/** 앉거나 엎드려 쉬는 동안에도 저 혼자 크게 움직이는 곳 (고개를 돌리고 꼬리를 흔든다) */
const LIVELY=/^(neck|tail)/;
/** 이만큼 가까이 누르면 머리를 만진 것으로 본다 (m) */
const REACH=.078;
/** 붙잡혔다 놓인 손을 붙여 둘 몸통의 뼈 */
const BODY=['pelvis','spine_01','spine_02','spine_03','chest'];
const V=T.Vector3,{clamp,lerp,smoothstep,damp}=T.MathUtils;

/**
 * 쓰다듬기. 손이 닿을 자리를 정하고, 호두가 손에 머리나 몸을 기대게 한다.
 * 머리는 타원체를 따라 문지르고, 등과 옆구리는 살갗을 따라간다. 드러누웠을 때 배를 만지면 Acts 가 손을 붙잡는다.
 * Cat 과 Acts 가 만든 자세 위에 덧씌웠다가 되돌린다. before 는 Acts 의 before 보다 먼저, after 는 나중에 부른다.
 */
export class Petting{
 /** 손을 대고 있거나, 톡 눌러서 저절로 쓰다듬는 동안 */
 on=false;
 /** 손이 나타난 정도와 머리에서 든 높이 (m) */
 shown=0;lift=.05;
 /** 손이 닿는 자리와, 그 자리의 살갗이 보는 쪽 */
 readonly at=new V();
 readonly out=new V(0,1,0);
 /** 정수리에서 앞뒤로 간 각(앞이 +)과 왼쪽으로 간 각 */
 private front=.2;private left=0;
 private ray:T.Ray|null=null;
 private still=0;private t=0;private times=Infinity;
 private lean=new V();
 private held=new Map<T.Bone,T.Quaternion>();
 private mid=new V();private size=.055;
 /** 손이 몸에 가 있는 정도 (0 머리, 1 몸) */
 private body=0;
 private zone:'head'|'body'|'belly'='head';
 private pelt:Pelt|null=null;
 /** 몸에서 손이 갈 자리와, 처음 누른 자리, 지금 손의 자리 */
 private spot:Spot|null=null;private start:Spot|null=null;
 private bodyAt=new V();private bodyOut=new V(0,1,0);
 /** 몸을 손 쪽으로 기울인 정도와 엉덩이 가까이를 만지는 정도 */
 private sway=0;private rump=0;
 private hip:T.Vector3|null=null;
 /** 손을 떼지 않고 쓰다듬은 시간 (초) */
 long=0;
 constructor(private cat:Cat,mesh?:T.SkinnedMesh,private acts?:Acts){if(mesh)this.pelt=new Pelt(cat.skel,mesh)}
 /** 호두를 가리키는지 */
 touches(ray:T.Ray){return this.reach(ray)<Infinity}
 /** 가리킨 자리까지의 거리. 호두를 벗어났으면 Infinity */
 reach(ray:T.Ray){
  const skin=this.pelt?.pick(ray),face=this.facing(ray)?this.mid.distanceTo(ray.origin)-this.size:Infinity;
  return Math.min(face,skin?skin.bone.localToWorld(skin.at.clone()).distanceTo(ray.origin):Infinity);
 }
 private facing(ray:T.Ray){
  this.place(0,0,0);
  return ray.distanceToPoint(this.mid)<REACH*this.size/.055;
 }
 /** 누르고 있는 동안. 손이 ray 를 따라다닌다 */
 press(ray:T.Ray){
  // 배를 톡 만져 붙잡히기를 기다리는 손과 붙잡힌 손은 놓아줄 때까지 배에 있다
  if(this.caught)return;
  const fresh=this.shown<.05;
  this.marks++;this.begin();this.held_=0;this.brief=this.moved=false;this.ray=ray.clone();this.still=0;this.times=Infinity;this.zone='head';this.find(this.ray,true);
  this.start=this.spot;
  if(fresh){this.body=this.zone==='head'?0:1;if(this.spot)this.follow(1)}else if(this.zone!=='head')this.leave();
 }
 drag(ray:T.Ray){
  if(!this.on||!this.ray||this.brief)return;this.still=0;
  // 배에 가만히 댄 손가락의 작은 떨림은 끈 것으로 보지 않는다
  const far=this.ray.direction.angleTo(ray.direction);if(!far||this.zone==='belly'&&far<TREMBLE)return;
  // 붙잡힌 손은 끌어도 배에 그대로 있으므로 새로 만진 것이 아니다
  if(!this.caught)this.marks++;
  this.ray.copy(ray);this.moved=true;
 }
 /** 톡 눌렀을 때. 저절로 times 번 쓰다듬는다 */
 pat(times=2,here=false){if(this.caught)return;this.begin();if(!here){this.marks++;if(this.shown<.05)this.body=0;this.zone='head'}this.ray=null;this.still=9;this.t=0;this.times=times}
 private begin(){this.loose=false;if(!this.on&&this.shown<.05){this.front=FRONT;this.left=0;this.lift=.05}this.on=true;this.t=0}
 /** 누른 지 얼마 안 되어 뗐으면 두 번 쓰다듬고 간다. 끌다가 뗐으면(tap 이 false) 짧아도 바로 거둔다 */
 release(tap=true){
  if(!this.on||this.brief)return;
  // 붙잡혀 있으면 호두가 조금 더 차다가 놓아줄 때까지 손을 둔다. 끌지 않고 배를 눌렀다가 손이 닿기 전에 뗐을 때도, 누른 시간과 상관없이 닿기를 기다려 붙잡힌다
  if(this.acts?.hold){this.acts.free();this.loose=true;return}
  if(!tap){this.stop();return}
  if(this.zone==='belly'){this.brief=true;this.lifted?.();return}
  if(this.held_<.28)this.pat(2,true);else this.stop();
 }
 stop(){const was=this.on;this.settle();this.on=this.brief=this.loose=false;this.ray=null;this.long=0;this.acts?.drop();if(was)this.lifted?.()}
 /** 붙잡혀 있던 손을 지금 손에서 가장 가까운 몸통에 붙인다. 처음 누른 다리는 놓자마자 크게 움직이므로 따라가지 않고 그 자리에서 거둔다 */
 private settle(){
  if(!this.gripped||!this.spot)return;this.gripped=false;
  const far=(b:T.Bone)=>b.getWorldPosition(new V()).distanceToSquared(this.bodyAt),bone=BODY.map(n=>this.cat.skel.bone(n)).reduce((a,b)=>far(b)<far(a)?b:a);
  this.spot={...this.spot,bone,at:bone.worldToLocal(this.bodyAt.clone()),out:this.bodyOut.clone().applyQuaternion(bone.getWorldQuaternion(new T.Quaternion()).invert())};
 }
 /** 지난 칸에 붙잡혀 있었는지 */
 private gripped=false;
 /** 호두가 방에서 사라질 때. 손과 덧씌운 자세를 바로 거둔다 */
 clear(){
  this.before();this.stop();this.shown=this.sway=this.rump=this.body=this.held_=0;this.seen=false;this.lift=.05;this.lean.set(0,0,0);this.cat.petted=0;
 }
 /** 사람이 손을 댄 횟수. 저절로 이어지는 쓰다듬기는 세지 않는다 */
 marks=0;
 /** 붙잡혔거나 곧 붙잡힐 손인지 */
 /** 배에서 손을 떼어 붙잡히기를 기다리는 참인지. 이미 손짓은 끝났다 */
 get parted(){return this.brief}
 /** 손을 떼는 바로 그때 부른다. 다음 화면을 그리기 전에 소리가 돌아올 수도 있다 */
 lifted?:()=>void;
 private get caught(){return this.brief||!!this.acts?.hold}
 /** 배를 톡 만지고 손을 뗐다 */
 private brief=false;
 /** 붙잡힌 채 손을 뗐다. 호두가 놓아주면 바로 거둔다 */
 private loose=false;
 /** 누른 뒤나 지난 칸 뒤에 손가락을 끌었다 */
 private moved=false;
 private held_=0;
 /** 지난 칸에 손이 있던 자리와, 그때 손이 보였는지 */
 private last=new V();private seen=false;
 /** 쓰다듬는 중이거나, 손을 뗀 뒤 자세가 아직 돌아오는 중인지 */
 get busy(){return this.on||this.shown>0||this.held.size>0}
 /** 머리에 닿은 정도 (0~1) */
 get touch(){return this.shown*(1-smoothstep(this.lift,.004,.03))}
 /** 가리킨 곳이 머리인지 몸인지 정하고, 몸이면 닿을 자리를 찾는다. 새로 누를 때(fresh)나 몸을 만지는 중에는 닿은 자리가 머리여야 머리이고,
  *  머리를 쓰다듬다 끄는 중에는 눈길 가까이에 머리가 있는 동안 머리로 둔다. 머리와 목의 경계에서 손이 오가지 않는다 */
 private find(ray:T.Ray,fresh=false){
  const hit=this.pelt?.pick(ray,this.zone==='head'?.012:.10,false,this.zone!=='head'&&this.spot?this.skin:undefined)??null;
  if(!hit||(this.zone==='head'&&!fresh?hit.head:hit.face)){if(hit)this.zone='head';return}
  this.spot=hit;this.off=ray.distanceToPoint(this.skin);
  this.zone=hit.belly&&this.acts?.bare?'belly':'body';
 }
 /** 누른 살갗이 지금 있는 자리와, 그것을 찾았을 때 손가락이 가리키는 곳에서 떨어져 있던 거리 */
 private get skin(){return this.spot!.bone.localToWorld(this.spot!.at.clone())}
 private off=0;
 /** 앉거나 엎드린 채 아무 행동도 하지 않는지. 그 밖에는 몸이 크게 움직이고(걷기, 핥던 발 내리기, 하품, 드러누워 기지개), 배가 손가락 밑으로 와야 붙잡으므로 쉬는 것으로 치지 않는다 */
 private get resting(){return this.cat.sit?.phase==='hold'&&!this.acts?.kind}
 /** 손을 몸에서 닿을 자리로 옮긴다 */
 private follow(k:number){
  const {bone,at,out}=this.spot!;
  this.bodyAt.lerp(bone.localToWorld(at.clone()),k);
  this.bodyOut.lerp(out.clone().applyQuaternion(bone.getWorldQuaternion(new T.Quaternion())),k).normalize();
 }
 /** 머리에서 몸으로 넘어갈 때 손이 지금 있는 자리에서 떠나게 한다. 몸에서 막 돌아오던 손은 그 자리를 이미 따라가고 있다 */
 private leave(){if(this.body<.02){this.place(this.front,this.left,0);this.bodyAt.copy(this.at);this.bodyOut.copy(this.out)}}
 /** 누른 자리를 지나 머리에서 꼬리 쪽으로 쓸어내린다. s 는 누른 자리에서 앞으로 간 거리 */
 private sweep(s:number){
  if(!this.start||!this.pelt)return;
  const {bone,at,out}=this.start,p=bone.localToWorld(at.clone()),o=out.clone().applyQuaternion(bone.getWorldQuaternion(new T.Quaternion()));
  const {skel}=this.cat,way=skel.bone('chest').getWorldPosition(new V()).sub(skel.bone('pelvis').getWorldPosition(new V()));
  way.addScaledVector(o,-way.dot(o)).normalize();
  const hit=this.pelt.pick(new T.Ray(p.addScaledVector(way,s).addScaledVector(o,.15),o.negate()),.02,true);
  if(hit&&!hit.head)this.spot=hit;
 }
 /** 정수리에서 잰 각으로 손이 닿을 자리를 구한다 */
 private place(front:number,left:number,lift:number){
  const {skel}=this.cat,head=skel.bone('head'),rest=skel.restHead.get('head')!,inv=skel.restWorldQ.get('head')!.clone().invert();
  head.updateWorldMatrix(true,false);
  const on=(x:number,y:number,z:number,v:T.Vector3)=>head.localToWorld(v.set(x,y,z).sub(rest).applyQuaternion(inv));
  on(MID[0],MID[1],MID[2],this.mid);
  const d=new V(Math.sin(left),Math.cos(left)*Math.cos(front),Math.cos(left)*Math.sin(front));
  on(MID[0]+d.x*SIZE[0],MID[1]+d.y*SIZE[1],MID[2]+d.z*SIZE[2],this.at);
  this.size=this.at.distanceTo(this.mid);
  this.out.set(d.x/SIZE[0],d.y/SIZE[1],d.z/SIZE[2]).normalize().applyQuaternion(inv).applyQuaternion(head.getWorldQuaternion(new T.Quaternion())).normalize();
  this.at.addScaledVector(this.out,lift);
 }
 /** 가리킨 곳을 정수리에서 잰 각으로 바꾼다 */
 private aim(ray:T.Ray){
  this.place(0,0,0);
  const {skel}=this.cat,near=ray.closestPointToPoint(this.mid,new V()),d=near.clone().sub(this.mid),far=d.length(),r=this.size;
  // 머리 밖을 가리키면 그만큼 뒤로 넘어간 것으로 본다
  let over=0;
  if(far<r)d.addScaledVector(ray.direction,-Math.sqrt(r*r-far*far));else over=(far-r)/r;
  d.applyQuaternion(skel.bone('head').getWorldQuaternion(new T.Quaternion()).invert()).applyQuaternion(skel.restWorldQ.get('head')!).normalize();
  const left=Math.asin(clamp(d.x,-1,1)),front=Math.atan2(d.z,Math.max(d.y,.05));
  return {front:clamp(front-over*(d.y>.3?1:0),NAPE,FRONT),left:clamp(left,-SIDE,SIDE)};
 }
 before(){
  for(const [b,q] of this.held)b.quaternion.copy(q);this.held.clear();
  if(this.hip){this.cat.skel.bone('pelvis').position.copy(this.hip);this.hip=null}
 }
 after(dt:number){
  if(!this.acts?.hold)this.settle();
  if(this.loose&&!this.acts?.hold)this.stop();
  this.held_=this.on?this.held_+dt:0;
  this.shown=damp(this.shown,this.on?1:0,this.on?11:7,dt);this.cat.petted=this.on?1:0;
  if(this.shown<.002&&!this.on){this.shown=0;this.seen=false;if(this.lean.lengthSq()<1e-8&&Math.abs(this.sway)+this.rump<1e-4)return}
  let front=this.front,left=this.left,lift=this.on?0:.05,quick=14;
  this.still+=dt;
  const caught=!!this.acts?.hold,from=this.zone;
  // 붙잡힌 동안에는 손을 끌어도 배에 그대로 있다
  if(this.on&&caught)this.t=0;
  else if(this.on&&this.ray&&this.still<.7&&!this.brief){
   // 몸을 가만히 누르고 있으면 숨과 뒤척임에 몸이 움직여도 처음 누른 살갗에 댄다. 화면마다 다시 찾으면 등의 가장자리에서 앞뒤 살갗을 오간다.
   // 걷거나 자세를 바꾸거나 드러누운 동안과 목이나 꼬리를 누를 때는 손가락 밑으로 다른 살갗이 지나가므로 화면마다 찾는다
   if(this.zone==='head'||this.moved||this.zone==='body'&&(!this.resting||LIVELY.test(this.spot!.bone.name)||this.ray.distanceToPoint(this.skin)>this.off+SLIP))this.find(this.ray);
   this.moved=false;this.t=0;
   if(this.zone==='head')({front,left}=this.aim(this.ray));else this.start=this.spot;
  }else if(this.on&&this.zone==='belly')this.t=0;
  else if(this.on){
   // 가만히 대고 있거나 톡 눌렀으면 이마에서 뒷덜미로 쓰다듬고, 손을 들어 앞으로 돌아온다
   this.t+=dt;quick=14*clamp(.2+this.t/.4,0,1); // 끌던 손이 멎고 저절로 쓰다듬기 시작할 때 손이 훌쩍 뛰지 않는다
   if(this.t/STROKE>=this.times)this.stop();
   const u=(this.t/STROKE)%1,go=smoothstep(u,0,DOWN),back=smoothstep(u,DOWN,1);
   front=lerp(FRONT-.1,NAPE+.15,go*(1-back));if(this.zone==='body')this.sweep(lerp(AHEAD,BEHIND,go*(1-back)));
   lift=.020*Math.sin(Math.PI*clamp((u-DOWN)/(1-DOWN),0,1));
  }
  const k=1-Math.exp(-quick*dt);
  this.front+=(front-this.front)*k;this.left+=(left-this.left)*k;this.lift+=(lift-this.lift)*(1-Math.exp(-(this.on?9:7)*dt));
  // 머리에서 몸으로 넘어갈 때는 손이 지금 있는 자리에서 떠난다
  if(from==='head'&&this.zone!=='head')this.leave();
  this.body=damp(this.body,this.zone==='head'?0:1,10,dt);
  if(this.spot)this.follow(1-Math.exp(-(caught?0:16)*dt));
  // 손이 배에 다 와서 닿으면 붙잡힌다. 호두가 놓아주거나 몸을 일으키면 손을 거둔다
  if(this.on&&this.zone==='belly'&&this.acts){
   // 보이는 손은 빠르기가 정해져 있어 늦게 올 수 있으므로, 지난 칸에 그린 손도 살갗에 와 있어야 한다
   const skin=this.spot!.bone.localToWorld(this.spot!.at.clone()),there=this.body>.97&&skin.distanceTo(this.bodyAt)<.02&&this.seen&&skin.distanceTo(this.last)<.02;
   if(this.brief&&!caught&&!this.acts.bare||this.touch>.6&&there&&!caught&&!this.acts.grab(this.bodyAt))this.stop();
   else if(this.brief&&this.acts.hold){this.brief=false;this.loose=true;this.acts.free()}
  }
  if(this.acts?.hold){this.bodyAt.copy(this.acts.hold);this.gripped=true}
  this.body<.5||(this.long+=this.on&&this.zone==='body'?dt:0);if(this.on&&this.zone==='head')this.long+=dt;
  // 손을 따라 고개를 든다. 옆을 만지면 그쪽으로 기댄다
  const t=this.touch*(1-this.body),follow=1-Math.exp(-6*dt),rest=this.acts?.kind==='belly'?0:this.touch*this.body;
  const {skel}=this.cat,hips=skel.bone('pelvis').getWorldPosition(new V()),ahead=forwardFromYaw(this.cat.yaw,new V()),beside=new V(ahead.z,0,-ahead.x);
  const slow=1-Math.exp(-4*dt),reach=this.bodyAt.clone().sub(hips).dot(skel.bone('chest').getWorldPosition(new V()).sub(hips).normalize());
  this.sway+=(rest*clamp(this.bodyOut.dot(beside)*1.3,-1,1)-this.sway)*slow;
  this.rump+=(rest*(1-smoothstep(reach,.04,.15))-this.rump)*slow;
  this.lean.x+=(t*(.05-.20*this.front)-.10*rest*(1-.6*this.rump)-this.lean.x)*follow;
  this.lean.z+=(t*.30*this.left+.12*this.sway-this.lean.z)*follow;
  // 손이 지나갈 때 귀가 눕는다
  this.lean.y+=(t*Math.exp(-(((this.front+.12)/.5)**2))-this.lean.y)*(1-Math.exp(-12*dt));
  // 몸통을 손 쪽으로 살짝 기울인다. 바닥을 축으로 돌려 발은 그대로 디딘다
  if(Math.abs(this.sway)>1e-4){
   const b=skel.bone('pelvis'),lean=new T.Quaternion().setFromAxisAngle(ahead,-.050*this.sway),foot=new V(hips.x,this.cat.room.heightAt(hips.x,hips.z),hips.z);
   this.hip=b.position.clone();this.held.set(b,b.quaternion.clone());
   const to=b.getWorldQuaternion(new T.Quaternion()).premultiply(lean);
   setBoneWorldPos(b,hips.sub(foot).applyQuaternion(lean).add(foot));setBoneWorldQuat(b,to);b.updateMatrixWorld(true);
   // 방석에 내려놓은 꼬리까지 기울면 천 속으로 들어가므로, 내려놓은 만큼 되돌린다
   const tail=skel.bone('tail_01'),down=new T.Quaternion().slerp(lean.clone().invert(),this.cat.tailRest);
   this.held.set(tail,tail.quaternion.clone());setBoneWorldQuat(tail,tail.getWorldQuaternion(new T.Quaternion()).premultiply(down));tail.updateMatrixWorld(true);
  }
  // 엉덩이 가까이를 쓰다듬으면 꼬리를 든다. 앉으면서 꼬리를 바닥에 내려놓는 만큼 덜 들고, 다 내려놓은 꼬리는 천 위에 그대로 둔다
  const raise=.24*this.rump*Math.pow(1-this.cat.tailRest,1.5);
  if(raise>1e-4)for(let i=1;i<5;i++){
   const b=skel.bone('tail_0'+i);if(!this.held.has(b))this.held.set(b,b.quaternion.clone());
   setBoneWorldQuat(b,b.getWorldQuaternion(new T.Quaternion()).premultiply(new T.Quaternion().setFromAxisAngle(beside,raise)));b.updateMatrixWorld(true);
  }
  const q=skel.bone('head').getWorldQuaternion(new T.Quaternion()).multiply(skel.restWorldQ.get('head')!.clone().invert());
  const right=new V(1,0,0).applyQuaternion(q),fwd=new V(0,0,1).applyQuaternion(q),turn=new T.Quaternion();
  for(const [n,w] of [['neck_02',.4],['head',.6]] as const){
   const b=skel.bone(n);this.held.set(b,b.quaternion.clone());
   turn.setFromAxisAngle(right,-this.lean.x*w).multiply(new T.Quaternion().setFromAxisAngle(new V(0,1,0),.26*this.sway*w)).multiply(new T.Quaternion().setFromAxisAngle(fwd,-this.lean.z*w));
   setBoneWorldQuat(b,turn.multiply(b.getWorldQuaternion(new T.Quaternion())));b.updateMatrixWorld(true);
  }
  for(const s of ['L','R']){
   const b=skel.bone('ear_'+s+'_01'),o=s==='L'?1:-1,e=this.lean.y;
   this.held.set(b,b.quaternion.clone());
   turn.setFromAxisAngle(right,-.50*e).multiply(new T.Quaternion().setFromAxisAngle(fwd,-.42*o*e));
   setBoneWorldQuat(b,turn.multiply(b.getWorldQuaternion(new T.Quaternion())));b.updateMatrixWorld(true);
  }
  this.place(this.front,this.left,this.lift);
  if(this.body>.001){
   // 머리와 몸 사이를 오갈 때는 살짝 떠서 건너간다
   const over=.025*Math.sin(Math.PI*this.body);
   this.at.lerp(this.bodyAt.clone().addScaledVector(this.bodyOut,this.lift),this.body).addScaledVector(this.bodyOut,over);
   this.out.lerp(this.bodyOut,this.body).normalize();
  }
  // 보이는 손은 어디로 가든 지난 칸의 자리에서 이어서 움직인다
  const far=this.at.distanceTo(this.last),most=SWIFT*dt;
  if(this.seen&&far>most)this.at.lerp(this.last,1-most/far);
  this.last.copy(this.at);this.seen=this.shown>.05;
 }
}
