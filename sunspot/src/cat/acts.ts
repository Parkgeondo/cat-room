import * as T from 'three';
import type {Cat} from './cat';
import type {ModelCat} from './modelCat';
import {aimBone,setBoneWorldPos,setBoneWorldQuat,solveTwoBone} from './ik';
import {UP,basisQuat,clamp01,forwardFromYaw,lerp,rightFromYaw,smoothstep} from '../math';

export type Act='yawn'|'lick'|'belly';
type Turn=[number,number,number];
const V=T.Vector3,Q=T.Quaternion;

/**
 * 드러누운 자세. 쉬는 자세에서 관절마다 더 도는 각(rad)이다. 배가 왼쪽을 볼 때의 값이고 반대쪽은 거울처럼 뒤집는다.
 * x + 는 등 쪽으로(다리는 앞으로), z + 는 왼쪽으로, y 는 비틀기
 */
const SIDE:Record<string,Turn>={
 spine_01:[-.10,0,.02],spine_02:[-.12,0,.03],spine_03:[-.12,0,.03],chest:[-.10,0,.03],
 neck_01:[.05,0,.10],neck_02:[.08,-.1,.08],head:[-.1,-.25,.12],
 upperarm_L:[.35,0,.12],forearm_L:[.75,0,0],hand_L:[-.75,0,0],fingers_L:[-.25,0,0],
 upperarm_R:[.15,0,.05],forearm_R:[.55,0,0],hand_R:[-.5,0,0],fingers_R:[-.2,0,0],
 thigh_L:[.45,0,.12],shin_L:[-.25,0,0],foot_L:[.15,0,0],toes_L:[-.2,0,0],
 thigh_R:[.2,0,.05],shin_R:[-.1,0,0],foot_R:[.1,0,0],toes_R:[-.2,0,0],
};
/** 등을 댄 자세: 몸을 활처럼 휘고, 앞발은 가슴 위로 접어 늘어뜨리고, 뒷다리는 한쪽만 느슨하게 편다 */
const BACK:Record<string,Turn>={
 spine_01:[-.05,0,.09],spine_02:[-.06,0,.11],spine_03:[-.05,0,.11],chest:[-.03,0,.09],
 neck_01:[.12,-.10,.12],neck_02:[.14,-.18,.12],head:[-.06,-.35,.17],
 upperarm_L:[.20,0,.22],forearm_L:[1.75,0,0],hand_L:[-2.35,0,0],fingers_L:[-.95,0,0],
 upperarm_R:[-.02,0,-.20],forearm_R:[1.50,0,0],hand_R:[-2.10,0,0],fingers_R:[-.85,0,0],
 thigh_L:[.72,0,.48],shin_L:[-.95,0,0],foot_L:[.80,0,0],toes_L:[-.4,0,0],
 thigh_R:[.18,0,-.50],shin_R:[-.30,0,0],foot_R:[.30,0,0],toes_R:[-.35,0,0],
};
/** 등을 댄 채 옆으로 뒤척이며 켜는 기지개. BACK 에 더하는 각이다 */
const REACH:Record<string,Turn>={
 spine_01:[.07,0,-.08],spine_02:[.08,0,-.10],spine_03:[.08,0,-.10],chest:[.06,0,-.08],neck_01:[.08,0,-.06],neck_02:[.08,0,-.06],
 upperarm_L:[.95,0,-.10],forearm_L:[-1.10,0,0],hand_L:[1.75,0,0],fingers_L:[.8,0,0],
 upperarm_R:[.85,0,.10],forearm_R:[-.75,0,0],hand_R:[1.40,0,0],fingers_R:[.65,0,0],
 thigh_L:[-.95,0,-.25],shin_L:[.80,0,0],foot_L:[-.75,0,0],toes_L:[.2,0,0],
 thigh_R:[-.40,0,.25],shin_R:[.20,0,0],foot_R:[-.35,0,0],toes_R:[.2,0,0],
};
const TAIL=Array.from({length:10},(_,i)=>'tail_'+String(i+1).padStart(2,'0'));
const NAMES=[...new Set([...Object.keys(SIDE),...TAIL,'pelvis','jaw','ear_L_01','ear_R_01','scapula_L','scapula_R'])];
const other=(n:string)=>n.replace(/_([LR])$/,(_,s)=>s==='L'?'_R':'_L').replace(/_([LR])_/,(_,s)=>s==='L'?'_R_':'_L_');
const _q=new Q(),_r=new Q(),_e=new T.Euler(),_v=new V(),_w=new V();

/** 드러눕는 데와 일어나는 데 걸리는 시간 (초) */
const IN=2.6,OUT=2.4;

/** 한 번 핥는 데와 한 번 닦는 데 걸리는 시간 (초). 고양이 영상에서 잰 박자다 */
const LAP=.47,WIPE=1.15;

/** 몸이 바닥에 닿는 높이를 재려고 고르게 뽑아 둔 살갗의 점 */
interface Skin{p:T.Vector3,b:number[],w:number[]}

/**
 * 하품, 앞발 핥기, 드러눕기.
 * 걷기와 앉기를 만드는 Cat 은 그대로 두고, 그 자세 위에 덧씌웠다가 끝나면 되돌린다.
 * 매 칸 before → cat.update → after 차례로 부른다.
 */
export class Acts{
 kind:Act|null=null;
 private t=0;
 private end=0;
 /** 하품 한 번에 걸리는 시간 (초). 영상에서 잰 값은 두 초 안팎이다 */
 private gasp=2.4;
 private quit=-1;
 private back=false;
 private held=new Map<string,T.Quaternion>();
 private hip:T.Vector3|null=null;
 private skin:Skin[]=[];
 /** 꼬리 마디마다 뼈에서 살갗까지의 거리 */
 private thick=new Array<number>(10).fill(0);
 /** 누울 자리의 높이. 눕는 동안 바뀌지 않아야 몸이 방석 가장자리에서 튀지 않는다 */
 private ground=0;
 private bones:T.Bone[]=[];
 private inverse:T.Matrix4[]=[];
 private mats:T.Matrix4[]=[];
 private side=1;
 private gap=0;
 /** 뒤척이는 정도와 그 빠르기. 엉덩이는 조금 늦게 따라온다 */
 private rock=0;private rockV=0;private rockHip=0;private rockAt=0;
 private mouthAt=new V();
 private plan:{from:number,to:number,kind:'lick'|'wipe'}[]=[];
 /** 볼 곳. 있으면 고개를 이쪽으로 돌린다 */
 look:T.Vector3|null=null;
 /** 눈을 감는 정도, 입을 벌리는 정도, 혀를 내민 정도, 혀끝을 만 정도, 옆으로 구른 정도 (0~1) */
 eyes=0;open=0;tongue=0;curl=0;roll=0;
 constructor(private cat:Cat,model?:Pick<ModelCat,'meshes'>){
  const mesh=model?.meshes.find(m=>(m.material as T.Material).name==='CAT_Fur');
  if(mesh)this.sample(mesh);
 }
 private sample(mesh:T.SkinnedMesh){
  const {position:p,skinIndex:j,skinWeight:w}=mesh.geometry.attributes,step=Math.max(1,Math.round(p.count/900));
  this.bones=mesh.skeleton.bones;this.inverse=mesh.skeleton.boneInverses;this.mats=this.bones.map(()=>new T.Matrix4());
  for(let i=0;i<p.count;i+=step){
   const b=[0,1,2,3].map(c=>j.getComponent(i,c)),k=[0,1,2,3].map(c=>w.getComponent(i,c));
   // 꼬리는 몸을 받치지 않는다. 굵기만 재 두고 꼬리는 따로 눕힌다
   const end=b.reduce((sum,n,c)=>sum+(this.bones[n].name.startsWith('tail_')?k[c]:0),0);
   const at=new V(p.getX(i),p.getY(i),p.getZ(i));
   if(end<=.5){this.skin.push({p:at,b,w:k});continue}
   const n=TAIL.indexOf(this.bones[b[k.indexOf(Math.max(...k))]].name),rest=this.cat.skel.restHead;
   if(n<0)continue;
   const h=rest.get(TAIL[Math.min(n,8)])!,way=rest.get(TAIL[Math.min(n,8)+1])!.clone().sub(h).normalize();
   this.thick[n]=Math.max(this.thick[n],at.sub(h).cross(way).length());
  }
  // 관절에서는 이웃한 두 마디 가운데 굵은 쪽을 따른다
  this.thick=this.thick.map((d,i)=>Math.max(d,this.thick[i+1]??0));
 }
 /** 자세를 바꾸거나 걸으면 안 되는 동안 */
 get busy(){return this.kind==='lick'||this.kind==='belly'}
 start(kind:Act,viewer=this.cat.viewer){
  const c=this.cat;
  if(this.kind||c.jump)return false;
  if(kind!=='yawn'&&(c.sit?.phase!=='hold'||c.sit.kind!==(kind==='lick'?'sit':'loaf')))return false;
  if(kind==='yawn'&&(c.isWalking||c.sit&&c.sit.phase!=='hold'))return false;
  this.kind=kind;this.t=0;this.quit=-1;this.back=false;this.plan=[];
  // 배와 핥는 발이 보는 사람 쪽을 향하게 한다
  const toward=(viewer.x-c.chest.x)*Math.cos(c.yaw)-(viewer.z-c.chest.z)*Math.sin(c.yaw);
  this.side=Math.abs(toward)<.15?(Math.random()<.5?-1:1):Math.sign(toward);
  if(kind==='yawn'){this.gasp=2.2+Math.random()*.5;this.end=this.gasp*1.06+(Math.random()<.6?.5:0)}
  else if(kind==='belly'){this.end=10+Math.random()*7;this.ground=c.room.heightAt(c.chest.x,c.chest.z);this.gap=this.depth(this.skin);this.rock=this.rockV=this.rockHip=0;this.rockAt=IN+1.2+Math.random()*1.5}
  else{
   let at=.75;
   const add=(k:'lick'|'wipe',n:number,each:number)=>{this.plan.push({from:at,to:at+n*each,kind:k});at+=n*each+.3+Math.random()*.15};
   add('lick',4+Math.floor(Math.random()*4),LAP);
   // 세수는 한 번 닦고 발을 두어 번 핥기를 되풀이한다
   if(Math.random()<.7)for(let k=2+Math.floor(Math.random()*2);k>0;k--){at-=.22;add('wipe',1,WIPE);at-=.22;add('lick',k>1?2:3,LAP)}
   this.end=at+.55;
  }
  return true;
 }
 /** 하던 것을 서둘러 마친다 */
 stop(){
  if(!this.kind||this.quit>=0||this.back)return;
  if(this.kind!=='belly')this.quit=this.t;
  else if(this.t<IN)this.back=true;
  else this.end=Math.min(this.end,this.t+OUT);
 }
 /** 덧씌운 것을 걷어 내고 Cat 이 만든 자세로 되돌린다 */
 before(){
  for(const [n,q] of this.held)this.cat.skel.bone(n).quaternion.copy(q);
  this.held.clear();
  if(this.hip){this.cat.skel.bone('pelvis').position.copy(this.hip);this.hip=null}
 }
 after(dt:number){
  this.look=null;this.eyes=this.open=this.tongue=this.curl=this.roll=0;
  if(!this.kind)return;
  // 구르기 시작한 참에 그만두면 온 길을 되돌아간다
  this.t+=this.back?-1.3*dt:dt;
  const done=this.kind==='yawn'?this.yawn():this.kind==='lick'?this.lick(dt):this.belly(dt);
  if(done)this.kind=null;
  else this.cat.skel.root.updateMatrixWorld(true);
 }
 private bone(n:string){
  const b=this.cat.skel.bone(n);
  if(!this.held.has(n))this.held.set(n,b.quaternion.clone());
  return b;
 }
 private turn(n:string,x:number,y=0,z=0){this.bone(n).quaternion.multiply(_q.setFromEuler(_e.set(x,y,z,'ZXY')))}

 // ── 하품 ─────────────────────────────
 private yawn(){
  // 그만두라고 하면 .4초 안에 다문다
  const cut=this.quit<0?1:1-smoothstep((this.t-this.quit)/.4);
  if(cut<=0||this.t>=this.end)return true;
  // 실제 하품처럼: 눈을 뜬 채 혀를 내밀며 천천히 벌리다가, 눈을 꼭 감고 고개를 젖히며 끝까지 벌린 뒤, 벌릴 때보다 빠르게 다문다
  const u=this.t/this.gasp,shut=1-smoothstep((u-.72)/.20);
  const lift=(.25*smoothstep(u/.22)+.75*smoothstep((u-.32)/.28))*(1-smoothstep((u-.76)/.30))*cut;
  const wide=smoothstep((u-.28)/.32),full=smoothstep((u-.52)/.10)*(1-smoothstep((u-.70)/.08));
  // 다 다물고 나면 입맛을 다시며 입술을 한 번 핥는다
  const lap=clamp01((this.t-this.gasp*1.06)/.42),lips=Math.sin(Math.PI*lap)*cut;
  const open=Math.max((.30*smoothstep(u/.26)+.70*wide)*shut*cut,.17*lips);
  this.open=open;
  this.tongue=lips>0?lips:(.72*smoothstep(u/.22)*(1-wide)+.30*wide)*shut*cut;
  this.curl=lips>0?.75*lips:(.15+.75*full)*wide*shut*cut;
  this.eyes=.98*smoothstep((u-.36)/.17)*(1-smoothstep((u-.84)/.22))*cut;
  this.gape(open);
  this.turn('neck_01',.10*lift);this.turn('neck_02',.14*lift);
  this.turn('head',.34*lift+.012*full*Math.sin(this.t*31),0,.05*this.side*lift);
  this.ears(.6*wide*shut*cut);
  return false;
 }
 private gape(open:number){if(open>0)this.turn('jaw',-.74*open)}
 /** 귀를 뒤로 눕힌다 */
 private ears(k:number){this.turn('ear_L_01',.55*k,.5*k,.35*k);this.turn('ear_R_01',.55*k,-.5*k,-.35*k)}

 // ── 앞발 핥기와 세수 ─────────────────
 private lick(dt:number){
  const c=this.cat,s=this.side,L=s>0?'L':'R';
  if(this.quit>=0&&this.quit<1e9){this.end=Math.min(this.end,this.t+.9);this.quit=1e9;this.plan=this.plan.filter(p=>p.from<this.t).map(p=>({...p,to:Math.min(p.to,this.t+.42)}))}
  if(this.t>=this.end)return true;
  const up=smoothstep(this.t/.8)*smoothstep((this.end-this.t)/.6);
  const fwd=forwardFromYaw(c.yaw,new V()),right=rightFromYaw(c.yaw,new V()),out=right.clone().multiplyScalar(-s);
  const now=this.plan.find(p=>this.t>=p.from&&this.t<p.to);
  // 고개를 숙여 앞발을 본다
  this.look=c.chest.clone().addScaledVector(fwd,.16).addScaledVector(out,.035).setY(c.frontY-.055);
  let stroke=0;
  if(now?.kind==='lick'){
   const u=((this.t-now.from)%LAP)/LAP;
   stroke=smoothstep(u/.55)*(1-smoothstep((u-.55)/.45));
   const edge=smoothstep((this.t-now.from)/.15)*smoothstep((now.to-this.t)/.15);
   stroke*=edge;
   // 혀를 댄 채 고개를 치켜올려 쓸고, 입을 거의 다물며 다시 내려온다
   const lap=Math.sin(Math.PI*clamp01(u/.62))**.8;
   this.open=(.05+.21*lap)*edge;this.tongue=lap*edge;this.curl=.35*lap*smoothstep((u-.3)/.3)*edge;
  }
  let wipe=0,w=0;
  if(now?.kind==='wipe'){
   w=smoothstep((this.t-now.from)/.44)*smoothstep((now.to-this.t)/.40);
   // 귀 뒤까지 올렸다가 눈과 볼을 지나 쓸어내린다
   const u=(this.t-now.from)/WIPE;
   wipe=smoothstep(u/.48)*(1-smoothstep((u-.50)/.42));
  }
  this.eyes=Math.min(.97,.74*up+.30*w);
  this.gape(this.open*up);
  // 핥을 때마다 고개를 살짝 치켜올리고, 세수할 때는 발 쪽으로 기울인다
  // 세수는 발보다 머리가 더 움직인다: 고개를 숙이고 닦는 쪽 귀를 발에 갖다 댄다
  this.turn('head',(.13*stroke-.30*w*(.35+.65*wipe))*up,-.30*s*w*up,-.24*s*w*(.4+.6*wipe));
  this.turn('neck_02',(.05*stroke-.12*w)*up,-.10*s*w,-.06*s*w);
  c.skel.bone('neck_01').updateWorldMatrix(true,true);
  const head=c.skel.bone('head'),rest=c.skel.restHead.get('head')!,rq=c.skel.restWorldQ.get('head')!;
  // 모델 좌표의 점을 지금 머리 위의 자리로
  const on=(x:number,y:number,z:number)=>head.localToWorld(_v.set(x,y,z).sub(rest).applyQuaternion(_r.copy(rq).invert()).clone());
  const mouth=on(0,.284,.279);
  if(this.t<=dt*1.5)this.mouthAt.copy(mouth);
  this.mouthAt.lerp(mouth,1-Math.exp(-9*dt));
  // 손목은 입보다 낮은 바깥쪽에 두고 발등을 입 앞으로 내민다. 세수할 때는 볼에서 귀 옆까지 오르내린다
  const wrist=this.mouthAt.clone().addScaledVector(fwd,.020).addScaledVector(UP,-.030+.005*stroke).addScaledVector(out,.030);
  const lift=UP.clone().multiplyScalar(.42).addScaledVector(fwd,.12).addScaledVector(out,-.9).normalize();
  if(w>0){
   const face=on(s*lerp(.046,.068,wipe),lerp(.258,.312,wipe),lerp(.294,.270,wipe));
   // 발바닥이 얼굴에 닿게 발끝을 위 안쪽으로 세운다
   const tip=on(s*lerp(.012,.050,wipe),lerp(.292,.352,wipe),lerp(.298,.256,wipe)).sub(face).normalize();
   wrist.lerp(face,w);lift.lerp(tip,w).normalize();
  }
  this.arm(L,wrist,lift,up,w,fwd,right,out);
  return false;
 }
 private arm(L:string,goal:T.Vector3,dir:T.Vector3,up:number,wipe:number,fwd:T.Vector3,right:T.Vector3,out:T.Vector3){
  const k=this.cat.skel,names=['scapula_','upperarm_','forearm_','hand_','fingers_'].map(n=>n+L);
  const [scap,a,b,h,f]=names.map(n=>this.bone(n));
  const start=h.getWorldPosition(new V());
  const base=[a,b,h,f].map(o=>o.getWorldQuaternion(new Q()));
  this.turn('scapula_'+L,.22*up);scap.updateMatrixWorld(true);
  const J=a.getWorldPosition(new V()),mid=new V(),end=new V();
  // 바닥에서 앞으로 돌아 올라간다
  const target=start.lerp(goal,up).addScaledVector(fwd,.035*Math.sin(Math.PI*up)).addScaledVector(out,.008*Math.sin(Math.PI*up));
  // 팔꿈치는 디뎠을 때 뒤로, 발을 들수록 아래 바깥으로 간다. 팔이 뻗는 쪽과 정반대가 되면 접히는 방향이 뒤집힌다
  const pole=fwd.clone().multiplyScalar(-1+1.3*up).addScaledVector(UP,-.9*up).addScaledVector(out,(.45+.2*wipe)*up);
  solveTwoBone(J,target,k.len('upperarm_'+L),k.len('forearm_'+L),pole,mid,end);
  // 팔꿈치가 접히는 면을 따라 돌려야 팔이 옆을 향해도 홱 돌지 않는다
  const hinge=mid.clone().sub(J).normalize().cross(end.clone().sub(mid).normalize()).addScaledVector(right,.12).normalize();
  aimBone(a,mid,hinge);aimBone(b,end,hinge);
  // 핥을 때는 발등이 입을, 세수할 때는 발바닥이 얼굴을 본다
  const top=UP.clone().multiplyScalar(.8).addScaledVector(fwd,-.5).lerp(fwd.clone().multiplyScalar(.6).addScaledVector(out,.7),wipe),side=new V();
  basisQuat(dir,side.crossVectors(dir,top),_r);setBoneWorldQuat(h,base[2].clone().slerp(_r,up));h.updateMatrixWorld(true);
  dir.addScaledVector(UP,-.35*(1-wipe)).normalize();basisQuat(dir,side.crossVectors(dir,top),_r);setBoneWorldQuat(f,base[3].clone().slerp(_r,up));
 }

 // ── 드러눕기 ─────────────────────────
 private belly(dt:number){
  const c=this.cat,s=this.side;
  if(this.t>=this.end||this.t<=0)return true;
  const a=clamp01(this.t/IN),z=clamp01((this.end-this.t)/OUT);
  // 옆으로 털썩 눕고, 조금 쉬었다가 등을 대고 구른다. 일어날 때는 거꾸로
  const lie=Math.min(smoothstep(a/.52),smoothstep(z/.56)),back=Math.min(smoothstep((a-.50)/.50),smoothstep((z-.44)/.56));
  // 이따금 옆으로 뒤척이며 길게 기지개를 켜고 도로 배를 보인다
  const span=1.9,rocking=this.t>this.rockAt&&this.t<this.rockAt+span&&this.t<this.end-OUT-.9;
  if(this.t>this.rockAt+span+2.4)this.rockAt=this.t+Math.random()*2.5;
  for(let k=0;k<4;k++){const h=dt/4;this.rockV+=(20*((rocking?1:0)-this.rock)-8.9*this.rockV)*h;this.rock+=this.rockV*h;this.rockHip+=(this.rock-this.rockHip)*Math.min(1,7*h)}
  const at=(lag:number)=>{
   const x=clamp01((this.t-lag)/IN),y=clamp01((this.end-this.t-lag*.5)/OUT);
   return [Math.min(smoothstep(x/.52),smoothstep(y/.56)),Math.min(smoothstep((x-.50)/.50),smoothstep((y-.44)/.56))];
  };
  // 다리는 몸 밑에 접은 채 구르고, 옆구리가 닿은 뒤에 뻗는다. 일어날 때는 먼저 접는다
  const reach=(lag:number)=>Math.min(smoothstep(((this.t-lag)/IN-.27)/.36),smoothstep(((this.end-this.t-lag*.5)/OUT-.30)/.34));
  const T0=this.t,calm=back;
  // 배를 보인 채 이따금 꿈틀거린다
  const burst=Math.max(0,Math.sin(T0*.9+1.2))**3,wig=calm*(.35+.65*burst)*Math.sin(T0*3.1),slow=calm*Math.sin(T0*.8);
  this.roll=lie;
  const own=TAIL.map((_,i)=>this.tailJoint(i+1,_w).y);
  const pose=(n:string,lag:number,x=0,y=0,zz=0,leg=false)=>{
   const [body,bk]=at(lag),l=leg?reach(lag):body,from=s>0?n:other(n),p=SIDE[from]??[0,0,0],q=BACK[from]??p,b=this.bone(n);
   const rest=c.skel.restLocalQ.get(n)!;
   const g=REACH[from]??[0,0,0],mix=(i:number)=>(lerp(p[i],q[i],bk)+g[i]*this.rock*bk)*(i?s:1);
   _r.copy(rest).multiply(_q.setFromEuler(_e.set(mix(0)+x,mix(1)+y,mix(2)+zz,'ZXY')));
   b.quaternion.slerp(_r,l);
  };
  // 앞몸이 먼저 구르고 엉덩이가 뒤따른다
  const lead=-(this.rock-this.rockHip)*.8+(at(0)[0]-at(.22)[0])*1.45+(at(0)[1]-at(.22)[1])*1.05;
  const breath=.012*Math.sin(T0*Math.PI*.8)*lie;
  for(const n of ['spine_01','spine_02','spine_03','chest'])pose(n,.1,breath,s*lead/4,.075*wig);
  pose('neck_01',.05,0,0,-.05*wig);pose('neck_02',.03,0,0,-.05*wig);
  pose('head',0,.05*slow,.10*slow,-.10*wig);
  for(const L of ['L','R']){
   const o=L==='L'?1:-1,k=.16*wig*o,m=.10*Math.sin(T0*1.3+o)*calm;
   pose('scapula_'+L,.1);
   pose('upperarm_'+L,0,k*.6+m*.5,0,0,true);pose('forearm_'+L,.04,k+m,0,0,true);pose('hand_'+L,.08,-k*.8+m,0,0,true);pose('fingers_'+L,.12,m*1.5,0,0,true);
   pose('thigh_'+L,.12,-k*.7+m*.4,0,0,true);pose('shin_'+L,.16,k*.6,0,0,true);pose('foot_'+L,.2,m,0,0,true);pose('toes_'+L,.22,m,0,0,true);
  }
  for(let i=1;i<=10;i++)pose('tail_'+String(i).padStart(2,'0'),.15+.02*i,lerp(-.035,i<4?-.24:-.06,at(.2)[1]),0,.05*Math.sin(T0*1.1-.45*i)*lie+.03*s);
  // 골반: 몸 방향은 그대로 두고 앞뒤 축으로 구른다
  const pelvis=this.bone('pelvis');
  this.hip=pelvis.position.clone();
  const hq=pelvis.getWorldQuaternion(new Q()),hp=pelvis.getWorldPosition(new V()),fwd=forwardFromYaw(c.yaw,new V()),right=rightFromYaw(c.yaw,new V());
  const flat=new Q().setFromAxisAngle(UP,c.yaw).multiply(c.skel.restWorldQ.get('pelvis')!);
  hq.slerp(flat,smoothstep(lie*1.2));
  const [pl,pb]=at(.22);
  const spin=s*(1.45*pl+1.05*pb*(1-.80*this.rockHip)+.10*slow+.10*wig);
  hq.premultiply(_q.setFromAxisAngle(fwd,spin));
  // 등을 대면 엉덩이도 바닥으로 내려온다
  hq.premultiply(_q.setFromAxisAngle(_v.crossVectors(fwd,UP).normalize(),.05*pb));
  // 배가 향하는 쪽으로 다리가 나오므로 몸은 반대쪽으로 조금 구른다
  hp.addScaledVector(right,s*(.03*pl-.02*pb));
  setBoneWorldPos(pelvis,hp);setBoneWorldQuat(pelvis,hq);
  c.skel.root.updateMatrixWorld(true);
  // 몸이 굴러도 꼬리는 바닥에 누운 채 남는다. 구른 만큼을 뿌리 쪽 네 마디에서 나누어 푼다
  for(let i=0;i<4;i++){
   const b=c.skel.bone(TAIL[i]);
   setBoneWorldQuat(b,b.getWorldQuaternion(new Q()).premultiply(_q.setFromAxisAngle(fwd,-spin/4)));b.updateMatrixWorld(true);
  }
  // 살갗의 가장 낮은 점이 방석에 살짝 눌리게 높이를 맞춘다
  if(this.skin.length){
   hp.y+=lerp(this.gap,-.004,smoothstep(lie))-this.depth(this.skin);
   setBoneWorldPos(pelvis,hp);c.skel.root.updateMatrixWorld(true);
   this.drape(own,smoothstep(lie*2),fwd.clone().negate());
  }
  this.eyes=Math.min(.96,.25*lie+.3*calm*(.5+.5*Math.sin(T0*.5))+.6*this.rock);
  return false;
 }
 /** 꼬리 마디가 이어지는 자리들 (tail_02 … tail_10 의 시작과 꼬리 끝) */
 private tailJoint(i:number,out:T.Vector3){
  const k=this.cat.skel,b=k.bone(TAIL[Math.min(i,9)]);
  b.getWorldPosition(out);
  if(i>9)out.add(_v.copy(k.restHead.get(TAIL[9])!).sub(k.restHead.get(TAIL[8])!).applyQuaternion(_q.copy(k.restWorldQ.get(TAIL[9])!).invert()).applyQuaternion(b.getWorldQuaternion(_r)));
  return out;
 }
 /**
  * 꼬리가 방석을 파고들지 않게, 뿌리부터 마디마다 다음 관절을 바닥 위로 올려 눕힌다.
  * own 은 덧씌우기 전 자세의 관절 높이다. 그 자세에서 이미 낮던 만큼은 눕는 동안에만 올리므로 앞뒤로 저절로 이어진다
  */
 private drape(own:number[],k:number,back:T.Vector3){
  const from=new V(),to=new V(),way=new V(),flat=new V(),last=back.clone(),turn=new Q();
  for(let i=0;i<10;i++){
   const b=this.cat.skel.bone(TAIL[i]),rest=this.ground+this.thick[i]-.002,floor=lerp(Math.min(own[i],rest),rest,k);
   b.getWorldPosition(from);this.tailJoint(i+1,to);
   const need=floor-to.y,far=way.copy(to).sub(from).length();
   way.divideScalar(far);flat.copy(way).setY(0);
   if(need>0){
    // 곧장 아래를 향한 마디는 어느 쪽으로 눕힐지 정해지지 않으므로 앞 마디가 뻗은 쪽을 따른다
    flat.addScaledVector(last,(1-smoothstep(flat.length()/.5))*Math.min(1,need/.01)).normalize();
    const rise=Math.max(-1,Math.min(1,(floor-from.y)/far));
    to.copy(flat).multiplyScalar(Math.sqrt(1-rise*rise)).setY(rise);
    turn.setFromUnitVectors(way,to).multiply(b.getWorldQuaternion(_r));
    setBoneWorldQuat(b,turn);b.updateMatrixWorld(true);
   }
   if(flat.lengthSq()>1e-6)last.copy(flat).normalize();
  }
 }
 /** 고른 점들과 누운 자리 사이의 가장 좁은 틈 (m). 파고들면 음수 */
 private depth(skin:Skin[]){
  let low=1;
  this.bones.forEach((b,i)=>this.mats[i].multiplyMatrices(b.matrixWorld,this.inverse[i]));
  for(const {p,b,w} of skin){
   _w.set(0,0,0);
   for(let c=0;c<4;c++)if(w[c])_w.addScaledVector(_v.copy(p).applyMatrix4(this.mats[b[c]]),w[c]);
   low=Math.min(low,_w.y-this.ground);
  }
  return low;
 }
}
