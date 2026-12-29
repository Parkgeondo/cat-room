import {beds} from '../world/room';
import {beyond} from '../world/cushion';
import * as T from 'three';
import type {Cat} from './cat';
import type {ModelCat} from './modelCat';
import {aimBone,setBoneWorldPos,setBoneWorldQuat,solveTwoBone} from './ik';
import type {Sound} from '../voice';
import {UP,basisQuat,clamp01,forwardFromYaw,lerp,rightFromYaw,smoothstep} from '../math';

export type Act='yawn'|'lick'|'belly';
type Turn=[number,number,number];
const V=T.Vector3,Q=T.Quaternion;
/** 몸통 마디 하나의 가운데(at)와 쪽마다의 굵기(r). back 은 서 있을 때의 방향을 되돌리는 회전이다 */
type Trunk={bone:T.Bone,at:T.Vector3,back:T.Quaternion,r:number[]};
/** 배에서 등까지를 나눈 수 */
const ROUND=6;

/**
 * 드러누운 자세. 쉬는 자세에서 관절마다 더 도는 각(rad)이다. 배가 왼쪽을 볼 때의 값이고 반대쪽은 거울처럼 뒤집는다.
 * x + 는 등 쪽으로(다리는 앞으로), z + 는 왼쪽으로, y 는 비틀기
 */
const SIDE:Record<string,Turn>={
 spine_01:[-.10,0,.02],spine_02:[-.12,0,.03],spine_03:[-.12,0,.03],chest:[-.10,0,.03],
 neck_01:[.05,0,.10],neck_02:[.08,-.1,.08],head:[-.1,-.25,.12],
 upperarm_L:[.30,0,.12],forearm_L:[1.15,0,0],hand_L:[-1.25,0,0],fingers_L:[-.5,0,0],
 upperarm_R:[-.05,0,.05],forearm_R:[.80,0,0],hand_R:[-.95,0,0],fingers_R:[-.4,0,0],
 thigh_L:[.62,0,.12],shin_L:[-.55,0,0],foot_L:[-.05,0,0],toes_L:[-.35,0,0],
 thigh_R:[.18,0,.05],shin_R:[-.30,0,0],foot_R:[-.30,0,0],toes_R:[-.35,0,0],
};
/** 등을 댄 자세: 몸을 활처럼 휘고, 앞발은 가슴 위로 접어 늘어뜨리고, 뒷다리는 한쪽만 느슨하게 편다 */
const BACK:Record<string,Turn>={
 spine_01:[-.05,0,.09],spine_02:[-.06,0,.11],spine_03:[-.05,0,.11],chest:[-.03,0,.09],
 neck_01:[.12,-.10,.12],neck_02:[.14,-.18,.12],head:[-.06,-.35,.17],
 upperarm_L:[.20,0,.22],forearm_L:[1.75,0,0],hand_L:[-2.45,0,0],fingers_L:[-.8,0,0],
 upperarm_R:[-.02,0,-.20],forearm_R:[1.50,0,0],hand_R:[-2.30,0,0],fingers_R:[-.75,0,0],
 thigh_L:[.72,0,.48],shin_L:[-.95,0,0],foot_L:[.10,0,0],toes_L:[-.4,0,0],
 thigh_R:[.45,0,-.50],shin_R:[-.70,0,0],foot_R:[-.20,0,0],toes_R:[-.35,0,0],
};
/** 등을 댄 채 옆으로 뒤척이며 켜는 기지개. BACK 에 더하는 각이다 */
const REACH:Record<string,Turn>={
 spine_01:[.07,0,-.08],spine_02:[.08,0,-.10],spine_03:[.08,0,-.10],chest:[.06,0,-.08],neck_01:[.08,0,-.06],neck_02:[.08,0,-.06],
 upperarm_L:[.95,0,-.10],forearm_L:[-1.10,0,0],hand_L:[1.75,0,0],fingers_L:[.8,0,0],
 upperarm_R:[.85,0,.10],forearm_R:[-.75,0,0],hand_R:[1.40,0,0],fingers_R:[.65,0,0],
 thigh_L:[-.95,0,-.25],shin_L:[.80,0,0],foot_L:[-.35,0,0],toes_L:[.2,0,0],
 thigh_R:[-.67,0,.25],shin_R:[.60,0,0],foot_R:[-.10,0,0],toes_R:[.2,0,0],
};
/** 드러누운 꼬리가 높은 데서 내려올 때의 가장 가파른 기울기 (내려간 높이 / 마디 길이) */
const SLOPE=.7;
const TAIL=Array.from({length:10},(_,i)=>'tail_'+String(i+1).padStart(2,'0'));
/** 힘을 뺀 다리의 마디. [무게에 처지는 정도, 몸을 따라오는 빠르기(rad/s), 정한 자세에서 가장 많이 벗어나는 각(rad)] */
const LIMP:Record<string,Turn>={
 upperarm:[.12,15,.30],forearm:[.40,12,.60],hand:[.75,10,.95],fingers:[.35,9,.5],
 thigh:[.10,14,.28],shin:[.32,11.5,.50],foot:[.55,9.5,.85],toes:[.35,9,.5],
};
/** 다리마다 이어지는 마디와, 다른 다리보다 늦게 움직이는 시간 (초). 배가 왼쪽을 볼 때 _L 이 위에 놓인다 */
const LEGS=[['upperarm_L','forearm_L','hand_L','fingers_L'],['upperarm_R','forearm_R','hand_R','fingers_R'],['thigh_L','shin_L','foot_L','toes_L'],['thigh_R','shin_R','foot_R','toes_R']];
const LATE:Record<string,number>={upperarm_L:.10,upperarm_R:0,thigh_L:.24,thigh_R:.13};
const NAMES=[...new Set([...Object.keys(SIDE),...TAIL,'pelvis','jaw','ear_L_01','ear_R_01','scapula_L','scapula_R'])];
const other=(n:string)=>n.replace(/_([LR])$/,(_,s)=>s==='L'?'_R':'_L').replace(/_([LR])_/,(_,s)=>s==='L'?'_R_':'_L_');
const _q=new Q(),_r=new Q(),_e=new T.Euler(),_v=new V(),_w=new V(),_low=new V();

/** 드러눕는 데와 일어나는 데 걸리는 시간 (초) */
const IN=2.6,OUT=2.4;

/** 한 번 핥는 데와 한 번 닦는 데 걸리는 시간 (초). 고양이 영상에서 잰 박자다 */
const LAP=.47,WIPE=1.15;

/** 배를 만진 손을 붙잡고 있는 가장 긴 시간과, 뒷발로 한 번 차는 시간, 한 차례에 차는 횟수, 차례 사이에 쉬는 시간 (초) */
const CLUTCH=4.6,KICK=.185,KICKS=6,PAUSE=.55;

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
 /** 힘을 뺀 다리 마디가 지금 뻗은 쪽과 그 빠르기 */
 private limp=new Map<string,{d:T.Vector3,v:T.Vector3}>();
 /** 다리마다 다음에 자리를 옮길 때와, 옮겨 갈 자리와, 지금 자리. 마디 셋의 굽힘과 옆으로 벌림(rad)이다 */
 private stir=LEGS.map(()=>({at:0,to:[0,0,0,0],now:[0,0,0,0]}));
 /** 다리가 파고들지 않게 몸통을 대신하는 공. 뼈에 매단 자리와 반지름이다 */
 private trunk:Trunk[]=[];
 /** 귀마다 끝 쪽 살갗의 점. 방석에 눌린 귀를 눕히는 데 쓴다 */
 private lobes=new Map<string,Skin[]>([['ear_L_01',[]],['ear_R_01',[]]]);
 /** 다리 마디 끝 쪽의 굵기 */
 private girth=new Map<string,number>();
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
 /** 붙잡은 손의 자리. 붙잡지 않았으면 null */
 hold:T.Vector3|null=null;
 /** 배를 만진 자리, 붙잡은 뒤 흐른 시간, 놓기로 한 때, 붙잡은 정도, 놓은 뒤 다시 붙잡을 때까지 남은 시간 */
 private prey=new V();private since=0;private let=Infinity;private grip=0;private gripV=0;private tired=0;
 /** 손을 문 정도와 그 빠르기 */
 private bitten=0;private biteV=0;
 /** 붙잡은 손이 안을 자리에서 벗어난 만큼. 놓은 뒤에도 앞발이 있던 자리에서 천천히 풀리게 한다 */
 private slip=new V();
 /** 뒷발을 뻗은 정도 (왼쪽, 오른쪽) */
 readonly kick=[0,0];
 /** 붙잡는 다리 마디가 앞 칸에 섞은 두 자세. 섞는 길이 도중에 반대로 바뀌지 않게 한다 */
 private arcs=new Map<string,[T.Quaternion,T.Quaternion]>();
 /** 볼 곳. 있으면 고개를 이쪽으로 돌린다 */
 look:T.Vector3|null=null;
 /** 눈을 감는 정도, 입을 벌리는 정도, 혀를 내민 정도, 혀끝을 만 정도, 옆으로 구른 정도 (0~1) */
 eyes=0;open=0;tongue=0;curl=0;roll=0;
 /** 소리가 날 때 부른다. null 은 하던 하품을 그만뒀다는 뜻이고, long 은 하품의 길이(초)다 */
 onSound:(sound:Sound|null,long?:number)=>void=()=>{};
 /** 이번 칸에 at 을 지났는지 */
 private past=0;
 /** 야옹하는 중이면 흐른 시간(초), 아니면 -1 */
 private cry=-1;
 private passed(at:number){return this.past<at&&this.t>=at}
 constructor(private cat:Cat,model?:Pick<ModelCat,'meshes'>){
  const mesh=model?.meshes.find(m=>(m.material as T.Material).name==='CAT_Fur');
  if(mesh)this.sample(mesh);
 }
 /** 몸의 굵기는 처음 한 번만 재므로 촘촘히 잰다. 성기게 재면 모델의 점 차례만 바뀌어도 발 굵기가 달라져 누운 다리가 튄다. 누운 동안 칸마다 높이를 재는 점은 그 가운데서 성기게 고른다 */
 private sample(mesh:T.SkinnedMesh){
  const {position:p,skinIndex:j,skinWeight:w}=mesh.geometry.attributes,step=3;
  this.bones=mesh.skeleton.bones;this.inverse=mesh.skeleton.boneInverses;this.mats=this.bones.map(()=>new T.Matrix4());
  const around:T.Vector3[]=[],round=new Map<string,T.Vector3[]>(['neck_02','neck_01','chest','spine_03','spine_02','spine_01'].map(n=>[n,[]]));
  for(let i=0;i<p.count;i+=4){
   const b=[0,1,2,3].map(c=>j.getComponent(i,c)),k=[0,1,2,3].map(c=>w.getComponent(i,c)),ear=this.bones[b[k.indexOf(Math.max(...k))]].name;
   if(/^ear_[LR]_02$/.test(ear))this.lobes.get(ear.slice(0,6)+'01')!.push({p:new V(p.getX(i),p.getY(i),p.getZ(i)),b,w:k});
  }
  for(let i=0;i<p.count;i+=step){
   const b=[0,1,2,3].map(c=>j.getComponent(i,c)),k=[0,1,2,3].map(c=>w.getComponent(i,c));
   // 꼬리는 몸을 받치지 않는다. 굵기만 재 두고 꼬리는 따로 눕힌다
   const end=b.reduce((sum,n,c)=>sum+(this.bones[n].name.startsWith('tail_')?k[c]:0),0);
   const at=new V(p.getX(i),p.getY(i),p.getZ(i));
   // 팔꿈치와 무릎 아래도 몸을 받치지 않는다. 다리는 몸이 자리를 잡은 뒤 따로 늘어뜨린다
   const main=this.bones[b[k.indexOf(Math.max(...k))]].name;
   round.get(main)?.push(at);if(/^(neck|chest|spine|scapula|pelvis)/.test(main))around.push(at);
   if(/^(forearm|hand|fingers|shin|foot|toes)_/.test(main)){
    const {restHead,restTail}=this.cat.skel,h=restHead.get(main)!,way=restTail.get(main)!.clone().sub(h),far=way.length(),d=at.clone().sub(h),u=d.dot(way)/far/far;
    if(u>.6)this.girth.set(main,Math.max(this.girth.get(main)??0,d.cross(way).length()/far));
    continue;
   }
   if(end<=.5){if(i%12===0)this.skin.push({p:at,b,w:k});continue}
   const n=TAIL.indexOf(this.bones[b[k.indexOf(Math.max(...k))]].name),rest=this.cat.skel.restHead;
   if(n<0)continue;
   const h=rest.get(TAIL[Math.min(n,8)])!,way=rest.get(TAIL[Math.min(n,8)+1])!.clone().sub(h).normalize();
   this.thick[n]=Math.max(this.thick[n],at.sub(h).cross(way).length());
  }
  for(const [n,l] of round)if(l.length>5){
   // 몸통 마디마다 살갗의 가운데와, 거기서 배(0)부터 등(π)까지 여섯 쪽의 살갗까지 거리. 가슴 아래는 어깨에 매인 살갗이므로 뼈가 아니라 앞뒤 자리로 고른다
   const at=l.reduce((a,q)=>a.add(q),new V()).divideScalar(l.length).setX(0),far:number[][]=[...Array(ROUND+1)].map(()=>[]);
   for(const q of around)if(Math.abs(q.z-at.z)<.024)far[Math.round(Math.atan2(Math.abs(q.x),at.y-q.y)/Math.PI*ROUND)].push(Math.hypot(q.x,q.y-at.y));
   const r=far.map(d=>d.sort((a,b)=>a-b)[Math.floor(d.length*.8)]??0),known=r.filter(Boolean);r.forEach((d,i)=>{if(!d)r[i]=r[i-1]||known[0]});
   const {restHead,restWorldQ}=this.cat.skel,back=restWorldQ.get(n)!.clone().invert();
   this.trunk.push({bone:this.cat.skel.bone(n),at:at.sub(restHead.get(n)!).applyQuaternion(back),back,r});
  }
  // 관절에서는 이웃한 두 마디 가운데 굵은 쪽을 따른다
  this.thick=this.thick.map((d,i)=>Math.max(d,this.thick[i+1]??0));
 }
 /** 자세를 바꾸거나 걸으면 안 되는 동안 */
 get busy(){return this.kind==='lick'||this.kind==='belly'}
 /** 울다가 소리가 끊겼다. 벌리던 입을 그 자리에서부터 다문다 */
 quiet(){
  const u=this.cry/.92;if(u<0||u>=.52)return;
  // 지금 벌린 만큼과 같은, 다무는 쪽의 때로 건너뛴다
  const k=1-smoothstep(u/.26);this.cry=.92*(.52+.48*(.5-Math.sin(Math.asin(1-2*k)/3)));
 }
 /** 야옹한다. 다른 것을 하거나 걷는 중이면 false */
 meow(){
  if(this.kind||this.cry>=0||this.cat.isWalking||this.cat.jump)return false;
  this.cry=0;this.onSound('meow');return true;
 }
 start(kind:Act,viewer=this.cat.viewer){
  const c=this.cat;
  if(this.kind||c.jump||this.cry>=0)return false;
  if(kind!=='yawn'&&(c.sit?.phase!=='hold'||c.sit.kind!==(kind==='lick'?'sit':'loaf')))return false;
  if(kind==='yawn'&&(c.isWalking||c.sit&&c.sit.phase!=='hold'))return false;
  this.kind=kind;this.t=0;this.quit=-1;this.back=false;this.plan=[];
  // 배와 핥는 발이 보는 사람 쪽을 향하게 한다
  const toward=(viewer.x-c.chest.x)*Math.cos(c.yaw)-(viewer.z-c.chest.z)*Math.sin(c.yaw);
  this.side=Math.abs(toward)<.15?(Math.random()<.5?-1:1):Math.sign(toward);
  if(kind==='yawn'){this.gasp=2.2+Math.random()*.5;this.end=this.gasp*1.06+(Math.random()<.6?.5:0);this.onSound('yawn',this.gasp)}
  else if(kind==='belly'){this.end=10+Math.random()*7;this.ground=c.room.heightAt(c.chest.x,c.chest.z);this.gap=this.depth(this.skin);this.limp.clear();for(const s of this.stir){s.at=IN+.2+Math.random()*2;s.to.fill(0);s.now.fill(0)}this.rock=this.rockV=this.rockHip=0;this.rockAt=IN+1.2+Math.random()*1.5}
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
 /** 다 드러누워 배를 만질 수 있는 동안. 구르는 도중이나 일어나는 도중은 아니다 */
 get bare(){return this.kind==='belly'&&!this.back&&this.t>=IN&&this.roll>=.9&&this.end-this.t>=OUT+.2}
 /** 배를 만진 손을 앞발로 붙잡는다. 다 드러누워 있을 때만 되고, 방금 놓아준 참이면 false */
 grab(at:T.Vector3){
  if(!this.bare||this.tired>0)return false;
  if(this.hold)return true;
  this.onSound('grab');
  this.prey.copy(at);this.hold=at.clone();this.since=0;this.let=CLUTCH;
  // 켜던 기지개는 그만둔다. 놓자마자 다시 뻗으면 앞발이 튄다
  this.rockAt=Math.min(this.rockAt,this.t-1.9);
  this.end=Math.max(this.end,this.t+CLUTCH+1.2+OUT);
  return true;
 }
 /** 손을 거두려고 하면, 조금 더 차다가 놓아준다 */
 free(){if(this.hold)this.let=Math.min(this.let,Math.max(this.since,.9)+.25)}
 /** 손이 갑자기 사라졌을 때 바로 놓는다. 다리는 붙잡은 정도를 따라 천천히 풀린다 */
 drop(){if(this.hold){this.hold=null;this.tired=1.6}}
 /** 하던 것을 서둘러 마친다 */
 stop(){
  this.drop();
  if(!this.kind||this.quit>=0||this.back)return;
  if(this.kind==='yawn')this.onSound(null);
  if(this.kind!=='belly')this.quit=this.t;
  else if(this.t<IN)this.back=true;
  else this.end=Math.min(this.end,this.t+OUT);
 }
 /** 덧씌운 것을 걷어 내고 Cat 이 만든 자세로 되돌린다 */
 before(){
  for(const [n,q] of this.held)this.cat.skel.bone(n).quaternion.copy(q);
  this.held.clear();
  // 몸에 붙여 감은 꼬리는 구르기 시작할 때 풀고, 돌아올 때 도로 붙인다
  this.cat.tailHug=1-smoothstep(this.roll/.35);
  if(this.hip){this.cat.skel.bone('pelvis').position.copy(this.hip);this.hip=null}
 }
 after(dt:number){
  this.look=null;this.eyes=this.open=this.tongue=this.curl=this.roll=0;
  if(this.cry>=0){
   // 소리에 맞춰 입을 벌렸다가 천천히 다문다
   const u=(this.cry+=dt)/.92;this.open=.44*smoothstep(u/.26)*(1-smoothstep((u-.52)/.48));
   if(u>=1)this.cry=-1;else{this.gape(this.open);this.turn('neck_02',.10*this.open);this.turn('head',.22*this.open);this.cat.skel.root.updateMatrixWorld(true)}
  }
  if(!this.kind)return;
  // 구르기 시작한 참에 그만두면 온 길을 되돌아간다
  this.past=this.t;this.t+=this.back?-1.3*dt:dt;
  const done=this.kind==='yawn'?this.yawn():this.kind==='lick'?this.lick(dt):this.belly(dt);
  if(done){this.kind=null;this.hold=null;this.grip=this.gripV=this.bitten=this.biteV=this.tired=0;this.kick.fill(0);this.arcs.clear()}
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
  if(cut===1&&this.end>this.gasp*1.2&&this.passed(this.gasp*1.12))this.onSound('smack');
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
   if(this.t+.15<now.to&&this.passed(this.t-(u-.06)*LAP))this.onSound('lick');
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
   if(this.passed(now.from+.42*WIPE))this.onSound('wipe');
   wipe=smoothstep(u/.48)*(1-smoothstep((u-.50)/.42));
  }
  this.eyes=Math.min(.97,.74*up+.30*w);
  this.gape(this.open*up);
  // 핥을 때마다 고개를 살짝 치켜올리고, 세수할 때는 발 쪽으로 기울인다
  // 세수는 발보다 머리가 더 움직인다: 고개를 숙이고 닦는 쪽 귀를 발에 갖다 댄다
  this.turn('head',(.13*stroke-.38*w*(.55+.45*wipe))*up,-.26*s*w*up,-.24*s*w*(.4+.6*wipe));
  this.turn('neck_02',(.05*stroke-.10*w)*up,-.10*s*w,-.06*s*w);
  c.skel.bone('neck_01').updateWorldMatrix(true,true);
  const head=c.skel.bone('head'),rest=c.skel.restHead.get('head')!,rq=c.skel.restWorldQ.get('head')!;
  // 모델 좌표의 점을 지금 머리 위의 자리로
  const on=(x:number,y:number,z:number)=>head.localToWorld(_v.set(x,y,z).sub(rest).applyQuaternion(_r.copy(rq).invert()).clone());
  const mouth=on(0,.284,.270);
  if(this.t<=dt*1.5)this.mouthAt.copy(mouth);
  this.mouthAt.lerp(mouth,1-Math.exp(-9*dt));
  // 손목은 입보다 낮은 바깥쪽에 두고 발등을 입 앞으로 내민다. 세수할 때는 볼에서 귀 옆까지 오르내린다
  const wrist=this.mouthAt.clone().addScaledVector(fwd,.020).addScaledVector(UP,-.030+.005*stroke).addScaledVector(out,.030);
  const lift=UP.clone().multiplyScalar(.42).addScaledVector(fwd,.12).addScaledVector(out,-.9).normalize();
  if(w>0){
   const face=on(s*lerp(.036,.052,wipe),lerp(.280,.318,wipe),lerp(.292,.276,wipe));
   // 발바닥이 얼굴에 닿게 발끝을 위 안쪽으로 세운다
   const tip=on(s*lerp(.012,.032,wipe),lerp(.314,.362,wipe),lerp(.288,.256,wipe)).sub(face).normalize();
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
  const pole=fwd.clone().multiplyScalar(-1+1.3*up).addScaledVector(UP,(-.9-.4*wipe)*up).addScaledVector(out,(.45-.37*wipe)*up);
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
  // 옆구리가 닿을 때, 등을 대고 구를 때, 도로 일어날 때
  if(this.passed(IN*.36))this.onSound('flop');
  if(this.passed(IN*.78)||this.passed(this.end-OUT*.62))this.onSound('settle');
  // 옆으로 털썩 눕고, 조금 쉬었다가 등을 대고 구른다. 일어날 때는 거꾸로
  const lie=Math.min(smoothstep(a/.52),smoothstep(z/.56)),back=Math.min(smoothstep((a-.50)/.50),smoothstep((z-.44)/.56));
  // 이따금 옆으로 뒤척이며 길게 기지개를 켜고 도로 배를 보인다
  const span=1.9,rocking=!this.hold&&this.t>this.rockAt&&this.t<this.rockAt+span&&this.t<this.end-OUT-.9;
  if(this.t>this.rockAt+span+2.4)this.rockAt=this.t+Math.random()*2.5;
  for(let k=0;k<4;k++){const h=dt/4;this.rockV+=(20*((rocking?1:0)-this.rock)-8.9*this.rockV)*h;this.rock+=this.rockV*h;this.rockHip+=(this.rock-this.rockHip)*Math.min(1,7*h)}
  const at=(lag:number)=>{
   const x=clamp01((this.t-lag)/IN),y=clamp01((this.end-this.t-lag*.5)/OUT);
   return [Math.min(smoothstep(x/.52),smoothstep(y/.56)),Math.min(smoothstep((x-.50)/.50),smoothstep((y-.44)/.56))];
  };
  // 다리는 몸 밑에 접은 채 구르고, 옆구리가 닿은 뒤에 뻗는다. 일어날 때는 먼저 접는다
  const reach=(lag:number)=>Math.min(smoothstep(((this.t-lag)/IN-.27)/.36),smoothstep(((this.end-this.t-lag*.5)/OUT-.30)/.34));
  if(this.hold){this.since+=dt;if(this.since>=this.let)this.drop()}
  else this.tired=Math.max(0,this.tired-dt);
  // 붙잡고 놓는 힘은 서서히 붙고 빠진다. 붙잡자마자 그만둬도 앞발이 홱 되돌아가지 않는다. 기지개를 켜고 있었으면 발이 멀리 있으므로 조금 더 천천히 온다
  {const goal=this.hold?1:0,w=this.hold?18-8.5*clamp01(this.rock):11,x=this.grip-goal,y=this.gripV+w*x,e=Math.exp(-w*dt);this.grip=clamp01(goal+(x+y*dt)*e);this.gripV=(this.gripV-w*y*dt)*e}
  // 무는 것은 손을 끌어온 뒤에 하고, 놓을 때는 손이 빠져나갈 때까지 잠깐 그대로 있다가 천천히 푼다. 바로 풀면 거두는 손이 몸에 끌려간다
  {const goal=this.hold?this.since>.1?1:0:this.tired>1.48?this.bitten:0,w=goal?13:4.5,x=this.bitten-goal,y=this.biteV+w*x,e=Math.exp(-w*dt);this.bitten=clamp01(goal+(x+y*dt)*e);this.biteV=(this.biteV-w*y*dt)*e}
  if(!this.hold&&this.bitten<.002)this.bitten=this.biteV=0;
  if(!this.hold&&this.grip<.002){this.grip=this.gripV=0;this.arcs.clear()}
  const grip=this.grip,T0=this.t,calm=back*(1-.9*grip);
  // 배를 보인 채 이따금 꿈틀거린다
  const burst=Math.max(0,Math.sin(T0*.9+1.2))**3,wig=calm*(.35+.65*burst)*Math.sin(T0*3.1),slow=calm*Math.sin(T0*.8);
  this.roll=lie;
  const tips=LEGS.map(leg=>leg.map((n,j)=>this.tip(n,leg[j+1],_w).y));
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
  // 손을 물 때는 윗몸을 말아 올리고 고개를 숙인다
  const munch=this.bitten;
  for(const [n,up] of [['spine_01',0],['spine_02',0],['spine_03',.23],['chest',.29]] as const)pose(n,.1,breath-.085*grip-up*munch,s*lead/4,.075*wig);
  pose('neck_01',.05,-.42*munch,0,-.05*wig);pose('neck_02',.03,-.46*munch,0,-.05*wig);
  pose('head',0,.05*slow-.33*munch,.10*slow,-.10*wig);
  pose('scapula_L',.1);pose('scapula_R',.1);
  LEGS.forEach((leg,i)=>{
   // 쉬다가 이따금 발 하나를 다른 자리로 옮겨 놓고 다시 힘을 뺀다. 앞발은 턱 밑으로 당기거나 내뻗고, 뒷발은 오므리거나 편다
   const w=this.stir[i],late=LATE[s>0?leg[0]:other(leg[0])],front=i<2;
   if(T0>=w.at){
    const u=Math.random()*2-1,side=Math.random()*2-1;
    w.at=T0+1.1+Math.random()*2.6;
    w.to=front?[.28*u,-.55*u,.22*u+.12*side,.16*side]:[-.30*u,.42*u,-.22*u,.14*side];
   }
   w.now=w.now.map((v,j)=>v+(w.to[j]-v)*(1-Math.exp(-6.5*dt)));
   const m=.04*Math.sin(T0*(1.1+.17*i)+i*2)*calm,[a0,a1,a2,wide]=w.now.map(v=>v*calm*(1-this.rock));
   [a0,a1,a2,.4*a2].forEach((x,j)=>pose(leg[j],late+.04*j,x+m,0,j?0:wide,true));
  });
  for(let i=1;i<=10;i++)pose('tail_'+String(i).padStart(2,'0'),.15+.02*i,lerp(-.035,i<4?-.24:-.06,at(.2)[1]),0,(.05+.07*grip)*Math.sin(T0*1.1-.45*i)*lie+.03*s);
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
   this.flatten();
   this.drape(own,smoothstep(lie*2),fwd.clone().negate());
  }
  LEGS.forEach((leg,i)=>this.hang(leg,tips[i],at(LATE[s>0?leg[0]:other(leg[0])]),dt,right));
  if(grip)this.wrestle(grip,dt);
  this.eyes=(1-grip)*Math.min(.96,.25*lie+.3*calm*(.5+.5*Math.sin(T0*.5))+.6*this.rock)+.26*this.bitten;
  return false;
 }
 /** 앞발로 손을 끌어안고 두 뒷발로 거푸 찬다 (토끼 발차기). g 는 붙잡은 정도 */
 private wrestle(g:number,dt:number){
  const k=this.cat.skel,spine=k.bone('spine_02'),frame=spine.getWorldQuaternion(new Q()).multiply(k.restWorldQ.get('spine_02')!.clone().invert());
  const left=new V(1,0,0).applyQuaternion(frame),out=new V(0,-1,0).applyQuaternion(frame),ahead=new V(0,0,1).applyQuaternion(frame);
  // 손을 가슴 위로 끌어당겨 안는다
  const near=k.bone('spine_03').getWorldPosition(new V()).addScaledVector(out,.162).addScaledVector(ahead,.082),bite=this.bite(g);
  // 고개를 숙여 입이 온 자리로 손을 마저 당겨 문다
  near.lerp(bite.at.addScaledVector(out,.012).addScaledVector(ahead,-.006),bite.k);
  const at=Math.max(0,this.since-.32)%(KICK*KICKS+PAUSE),busy=this.hold&&this.since>.32;
  const thrust=(late:number,was:number)=>{
   // 놓아준 순간 뻗고 있던 발은 천천히 거둔다
   if(!busy)return Math.max(0,was-dt/.16);
   // 빠르게 내지르고 조금 느리게 거둔다. 두 발은 거의 함께, 한 발이 살짝 늦다
   const x=at/KICK-late,f=x%1;
   return x<0||x>=KICKS?0:smoothstep(f/.42)*(1-smoothstep((f-.46)/.54));
  };
  const was=Math.max(...this.kick);
  this.kick[0]=thrust(this.side>0?0:.22,this.kick[0]);this.kick[1]=thrust(this.side>0?.22:0,this.kick[1]);
  const jolt=Math.max(...this.kick);
  if(busy&&was<.6&&jolt>=.6)this.onSound('kick');
  if(this.hold)this.hold.copy(this.prey).lerp(near,smoothstep(this.since/.30)).addScaledVector(ahead,-.007*jolt).addScaledVector(out,.004*jolt);
  // 엉덩이께에서 붙잡으면 앞발이 닿지 않으므로, 손이 끌려오는 길의 가까운 곳에서 맞이한다
  if(this.hold)this.slip.copy(this.hold).sub(near).clampLength(0,.05);else this.slip.multiplyScalar(Math.exp(-6*dt));
  const hand=near.clone().add(this.slip),mid=new V(),end=new V(),sum=(l:number,o:number,a:number)=>new V().addScaledVector(left,l).addScaledVector(out,o).addScaledVector(ahead,a);
  const limb=(names:string[],goal:T.Vector3,pole:T.Vector3,paw:T.Vector3,toe:T.Vector3)=>{
   const [a,b,c,d]=names.map(n=>this.bone(n)),was=[a,b,c,d].map(o=>o.quaternion.clone()),J=a.getWorldPosition(new V());
   solveTwoBone(J,goal,k.len(names[0]),k.len(names[1]),pole,mid,end);
   const hinge=mid.clone().sub(J).normalize().cross(end.clone().sub(mid).normalize());
   // 무릎은 앞으로, 팔꿈치는 뒤로 접히므로 축이 서로 반대다
   if(names[0].startsWith('thigh'))hinge.negate();hinge.addScaledVector(left,-.12).normalize();
   aimBone(a,mid,hinge);aimBone(b,end,hinge);
   basisQuat(paw,hinge,_r);setBoneWorldQuat(c,_r);c.updateMatrixWorld(true);
   basisQuat(toe,hinge,_r);setBoneWorldQuat(d,_r);
   [a,b,c,d].forEach((o,i)=>{
    // 두 자세가 반 바퀴 넘게 벌어져도 앞 칸에 가던 길로 섞는다. slerp 는 그때마다 짧은 길로 바꾸어 발이 뒤집힌다
    const from=was[i],to=o.quaternion.clone(),last=this.arcs.get(names[i]);
    if(last){if(from.dot(last[0])<0)from.set(-from.x,-from.y,-from.z,-from.w);if(to.dot(last[1])<0)to.set(-to.x,-to.y,-to.z,-to.w)}
    else if(from.dot(to)<0)to.set(-to.x,-to.y,-to.z,-to.w);
    this.arcs.set(names[i],[from.clone(),to.clone()]);
    const wide=Math.acos(Math.max(-1,Math.min(1,from.dot(to)))),s=Math.sin(wide),x=s<1e-3?1-g:Math.sin((1-g)*wide)/s,y=s<1e-3?g:Math.sin(g*wide)/s;
    o.quaternion.set(from.x*x+to.x*y,from.y*x+to.y*y,from.z*x+to.z*y,from.w*x+to.w*y).normalize();
   });a.updateMatrixWorld(true);
  };
  LEGS.forEach((leg,i)=>{
   const w=leg[0].endsWith('_L')?1:-1;
   // 앞다리를 위로 뻗어 손목을 손의 양옆 위쪽에 걸고, 발은 안쪽으로 말아 쥔다. 팔꿈치는 벌리지 않고 배 쪽으로 굽는다
   if(i<2){limb(leg,hand.clone().add(sum(.036*w,.040+.004*jolt,.012)),sum(.30*w,.10,-.9),sum(-.62*w,.10,-.40),sum(-.70*w,-.60,-.25));
    // 끌어안은 앞발도 가슴에 파묻히지 않고 그 위에 얹힌다
    for(const j of [1,2,3]){
     const b=k.bone(leg[j]),from=b.getWorldPosition(new V()),to=this.tip(leg[j],leg[j+1],new V()).sub(from),far=to.length(),was=to.divideScalar(far).clone();
     this.clear(leg[j],from,to,far,g);setBoneWorldQuat(b,new Q().setFromUnitVectors(was,to).multiply(b.getWorldQuaternion(_r)));b.updateMatrixWorld(true);
    }
    return;
   }
   // 무릎을 오므려 발바닥을 손에 대고 있다가, 손을 훑으며 위로 힘껏 뻗는다.
   // 막 붙잡은 손은 엉덩이에 붙어 있을 수 있으므로, 손이 끌려와 안길 자리를 겨눈다
   const push=this.kick[w>0?0:1],goal=near.clone().add(sum(.026*w,-.002,-.108)).lerp(k.bone(leg[0]).getWorldPosition(new V()).add(sum(.014*w,.170,.030)),push);
   limb(leg,goal,sum(.22*w,.35,.8),sum(0,lerp(.50,.92,push),lerp(.80,.35,push)),sum(0,lerp(.75,.95,push),lerp(.45,.30,push)));
  });
  this.ears((.45+.35*bite.k)*g);
 }
 /** 안은 손을 살살 문다. 입을 벌리고 고개를 숙여 와서 물고, 차는 동안 꼭 물고 있다가, 쉬는 사이에 고쳐 문다. 입이 온 자리와 문 정도를 돌려준다 */
 private bite(g:number){
  const x=this.since,round=KICK*KICKS+PAUSE,rest=(Math.max(0,x-.32)%round-KICK*KICKS)/PAUSE;
  const k=this.bitten,again=rest>0?Math.sin(Math.PI*rest)**2:0,shake=k*(1-again)*Math.sin(x*2*Math.PI/KICK/2);
  // 다가오는 동안 크게 벌렸다가 손의 두께만큼 남기고 다문다
  this.open=g*(.62*smoothstep(x/.24)*(1-smoothstep((x-.42)/.16))+.34*smoothstep((x-.42)/.16)+.24*again+.03*shake);this.gape(this.open);
  this.turn('neck_02',.14*again*k,.05*shake);this.turn('head',.08*again*k,.05*shake,this.side*(.16*k+.10*again));
  const {skel}=this.cat,b=skel.bone('neck_01');b.updateMatrixWorld(true);
  const head=skel.bone('head'),at=new V(0,.283,.262).sub(skel.restHead.get('head')!).applyQuaternion(skel.restWorldQ.get('head')!.clone().invert()).applyQuaternion(head.getWorldQuaternion(_r)).add(head.getWorldPosition(_v));
  return {at,k};
 }
 /** 다리 마디의 끝. 다음 마디가 이어지는 자리이거나 발끝이다 */
 private tip(n:string,next:string|undefined,out:T.Vector3){
  const k=this.cat.skel;
  if(next)return k.bone(next).getWorldPosition(out);
  const b=k.bone(n);
  return b.getWorldPosition(out).add(_v.copy(k.restTail.get(n)!).sub(k.restHead.get(n)!).applyQuaternion(_q.copy(k.restWorldQ.get(n)!).invert()).applyQuaternion(b.getWorldQuaternion(_r)));
 }
 /**
  * 다리에서 힘을 뺀다. 마디마다 무게로 처지고, 몸이 구르면 한 박자 늦게 따라와 출렁이다 멎고, 바닥에 닿으면 얹힌다.
  * own 은 덧씌우기 전 자세의 마디 끝 높이, k 는 힘을 뺀 정도, back 은 배를 보인 정도다. k 가 0이면 자세를 바꾸지 않는다
  */
 private hang(leg:string[],own:number[],[k,back]:number[],dt:number,right:T.Vector3){
  const from=new V(),to=new V(),way=new V(),goal=new V(),turn=new Q(),last=right.clone().multiplyScalar(this.side);
  leg.forEach((n,i)=>{
   const b=this.cat.skel.bone(n),[heavy,quick,most]=LIMP[n.slice(0,-2)],rest=this.ground+(this.girth.get(n)??.012)-.002,floor=lerp(Math.min(own[i],rest),rest,smoothstep(k*2));
   b.getWorldPosition(from);this.tip(n,leg[i+1],to);
   const far=way.copy(to).sub(from).length();way.divideScalar(far);
   const near=(d:T.Vector3)=>{const a=d.angleTo(way);if(a>most)d.lerpVectors(way,d,most/a);return d.normalize()};
   const above=(d:T.Vector3)=>{
    // 닿기 조금 전부터 천천히 눕혀, 발끝이 바닥에 닿는 순간 홱 꺾이지 않게 한다
    const least=(floor-from.y)/far,soft=.006/far*smoothstep(k*2),rise=Math.max(-1,Math.min(1,(d.y+least+Math.sqrt((d.y-least)**2+soft*soft))/2));
    if(rise-d.y<1e-9)return d;
    const flat=_v.copy(d).setY(0),was=flat.length();
    flat.addScaledVector(last,(1-smoothstep(was/.5))*Math.min(1,(rise-d.y)*far/.01)).normalize();
    return d.copy(flat).multiplyScalar(Math.sqrt(1-rise*rise)).setY(rise);
   };
   above(near(goal.copy(way).addScaledVector(UP,-heavy)));
   let m=this.limp.get(n);
   if(!m)this.limp.set(n,m={d:way.clone(),v:new V()});
   for(let q=0;q<4;q++){const h=dt/4;m.v.addScaledVector(_v.copy(goal).sub(m.d),quick*quick*h).multiplyScalar(Math.exp(-.95*quick*h)).clampLength(0,7);m.d.addScaledVector(m.v,h).normalize()}
   near(m.d);
   goal.copy(way).lerp(m.d,k).normalize();
   // 가슴이나 배에 닿으면 파묻히지 않고 그 위에 얹힌다. 일어날 때는 앞발을 가슴 밑에 접으므로, 배를 보인 동안에만 그렇게 한다
   if(i)this.clear(n,from,goal,far,k*smoothstep(back));
   if(i===1){
    // 팔꿈치와 무릎은 원래 굽는 쪽으로 늘 조금 굽어 있다
    const up=this.cat.skel.bone(leg[0]),bent=_v.set(0,1,0).applyQuaternion(this.cat.skel.restLocalQ.get(n)!).setY(0).normalize().applyQuaternion(up.getWorldQuaternion(_r)),n0=goal.dot(bent),n1=(n0+.30+Math.sqrt((n0-.30)**2+.01))/2;
    goal.addScaledVector(bent,(n1-n0)*k).normalize();
   }
   above(goal);
   turn.setFromUnitVectors(way,goal).multiply(b.getWorldQuaternion(_r));
   setBoneWorldQuat(b,turn);b.updateMatrixWorld(true);
   last.copy(goal).setY(0);if(last.lengthSq()>1e-4)last.normalize();else last.copy(right).multiplyScalar(this.side);
  });
 }
 /** 마디 끝이 몸통의 살갗에 파묻히지 않게 뻗는 쪽(way)을 바깥으로 돌린다. 몸통은 마디의 가운데를 잇는 줄을 따라 쪽마다 굵기가 다른 통으로 본다. k 는 돌리는 정도다 */
 private clear(n:string,from:T.Vector3,way:T.Vector3,far:number,k:number){
  const g=.9*(this.girth.get(n)??.012),mid=this.trunk.map(o=>o.bone.localToWorld(o.at.clone())),c=new V(),d=new V(),best=new V();
  /** 몸통 마디 o 에서 d 쪽 살갗까지의 거리 */
  const wide=(o:Trunk)=>{const e=_w.copy(d).applyQuaternion(o.bone.getWorldQuaternion(_q).invert()).applyQuaternion(_r.copy(o.back).invert()),x=Math.atan2(Math.abs(e.x),-e.y)/Math.PI*ROUND,i=Math.min(ROUND-1,Math.floor(x));return lerp(o.r[i],o.r[i+1],x-i)};
  for(let turn=0;turn<3;turn++){
   let near=Infinity,deep=0;
   for(let i=0;i+1<mid.length;i++){
    const a=mid[i],b=mid[i+1];c.copy(b).sub(a);const u=clamp01(d.copy(way).multiplyScalar(far).add(from).sub(a).dot(c)/c.lengthSq());d.addScaledVector(c,-u);
    const gap=d.length();if(gap<near){near=gap;best.copy(d);deep=lerp(wide(this.trunk[i]),wide(this.trunk[i+1]),u)+g-gap}
   }
   if(deep<=0||near<1e-4)return;
   way.multiplyScalar(far).addScaledVector(best,deep/near*k).normalize();
  }
 }
 /** 꼬리가 얹힐 높이. 방석 밖에서는 가장자리에서 10cm 에 걸쳐 바닥으로 내려간다. 천을 깐 방석은 둥근 모서리를 따른다. 모서리에서 한 번에 떨어지거나 모서리를 파고들지 않는다 */
 private bed(x:number,z:number){
  const {cloth,room}=this.cat;let h=cloth?.(x,z)??0;
  room.solids.forEach(({min,max},i)=>h=Math.max(h,max.y*(1-smoothstep((cloth?beyond(beds[i],x,z):Math.hypot(Math.max(min.x-x,0,x-max.x),Math.max(min.z-z,0,z-max.z)))/.10))));
  return h;
 }
 /** 꼬리 마디가 이어지는 자리들 (tail_02 … tail_10 의 시작과 꼬리 끝) */
 private tailJoint(i:number,out:T.Vector3){
  const k=this.cat.skel,b=k.bone(TAIL[Math.min(i,9)]);
  b.getWorldPosition(out);
  if(i>9)out.add(_v.copy(k.restHead.get(TAIL[9])!).sub(k.restHead.get(TAIL[8])!).applyQuaternion(_q.copy(k.restWorldQ.get(TAIL[9])!).invert()).applyQuaternion(b.getWorldQuaternion(_r)));
  return out;
 }
 /**
  * 꼬리가 방석을 파고들거나 엉덩이를 따라 들리지 않게, 뿌리부터 마디마다 다음 관절을 바닥에 맞춰 눕힌다. 높이 있는 뿌리에서는 늘어지듯 비스듬히 내려온다.
  * own 은 덧씌우기 전 자세의 관절 높이다. 그 자세에서 이미 낮던 만큼은 눕는 동안에만 올리므로 앞뒤로 저절로 이어진다
  */
 private drape(own:number[],k:number,back:T.Vector3){
  const from=new V(),end=new V(),way=new V(),flat=new V(),last=back.clone(),turn=new Q();
  for(let i=0;i<10;i++){
   const b=this.cat.skel.bone(TAIL[i]),to=this.tailJoint(i+1,end),rest=this.bed(to.x,to.z)+this.thick[i]-.002,floor=lerp(Math.min(own[i],rest),rest,k);
   b.getWorldPosition(from);
   const far=way.copy(to).sub(from).length(),low=Math.max(floor,from.y-SLOPE*far),need=to.y<floor?floor-to.y:Math.min(0,low-to.y)*k,goal=to.y+need;
   way.divideScalar(far);flat.copy(way).setY(0);
   if(Math.abs(need)>1e-6){
    // 곧장 아래를 향한 마디는 어느 쪽으로 눕힐지 정해지지 않으므로 앞 마디가 뻗은 쪽을 따른다
    flat.addScaledVector(last,(1-smoothstep(flat.length()/.9))*Math.min(1,Math.abs(need)/.03)).normalize();
    const rise=Math.max(-1,Math.min(1,(goal-from.y)/far));
    to.copy(flat).multiplyScalar(Math.sqrt(1-rise*rise)).setY(rise);
    turn.setFromUnitVectors(way,to).multiply(b.getWorldQuaternion(_r));
    setBoneWorldQuat(b,turn);b.updateMatrixWorld(true);
   }
   if(flat.lengthSq()>1e-6)last.copy(flat).normalize();
  }
 }
 /** 방석에 눌린 귀는 파고들지 않고 뿌리에서 꺾여 눕는다 */
 private flatten(){
  for(const [n,lobe] of this.lobes){
   const deep=-.007-this.depth(lobe,_low);if(deep<=0)continue;
   const b=this.bone(n),way=_low.clone().sub(b.getWorldPosition(new V())),axis=new V().crossVectors(way,UP);
   // 귀가 똑바로 아래를 향하면 지렛대가 짧아지므로 꺾는 각을 묶어 둔다
   const lever=axis.length();if(lever<1e-4)continue;
   setBoneWorldQuat(b,b.getWorldQuaternion(new Q()).premultiply(_q.setFromAxisAngle(axis.divideScalar(lever),Math.min(.8,deep/Math.max(lever,.016)))));b.updateMatrixWorld(true);
  }
 }
 /** 고른 점들과 누운 자리 사이의 가장 좁은 틈 (m). 파고들면 음수. at 을 주면 가장 낮은 점을 담는다 */
 private depth(skin:Skin[],at?:T.Vector3){
  let low=1;
  this.bones.forEach((b,i)=>this.mats[i].multiplyMatrices(b.matrixWorld,this.inverse[i]));
  for(const {p,b,w} of skin){
   _w.set(0,0,0);
   for(let c=0;c<4;c++)if(w[c])_w.addScaledVector(_v.copy(p).applyMatrix4(this.mats[b[c]]),w[c]);
   if(_w.y-this.ground<low){low=_w.y-this.ground;at?.copy(_w)}
  }
  return low;
 }
}
