import * as T from 'three';
import type {CatSkeleton} from './skeleton';

const V=T.Vector3;
/** 손이 따라다니는 살갗의 갈래. 팔꿈치와 무릎 아래, 꼬리 끝(NONE)은 만지지 않고, 그 뒤에 가려진 살갗도 만지지 않는다 */
const HEAD=/^(head|jaw|ear|eye|neck_02)/,TRUNK=/^(pelvis|spine|chest)/,NONE=/^(forearm|hand|fingers|shin|foot|toes|tail_0[4-9]|tail_10)/;

/** 점을 뽑는 칸의 크기와, 눈길이 이만큼 가까이 지나는 만지지 않는 살갗은 그보다 GAP 넘게 뒤에 있는 것을 가린다 (m) */
const CELL=.008,COVER=.009,GAP=.012;

interface Point{p:T.Vector3,n:T.Vector3,b:number[],w:number[],main:T.Bone,head:boolean,belly:boolean,none:boolean}
/** 살갗의 한 자리. 뼈에 매여 있어 몸이 움직이면 같이 움직인다 */
export interface Spot{bone:T.Bone,at:T.Vector3,out:T.Vector3,head:boolean,belly:boolean}

/** 눈길(ray)이 호두의 살갗 어디에 닿는지 찾는다. 살갗에서 고르게 뽑은 점만 보므로 가볍다 */
export class Pelt{
 private points:Point[]=[];
 private at:T.Vector3[]=[];private out:T.Vector3[]=[];
 private bones:T.Bone[];private inverse:T.Matrix4[];private mats:T.Matrix4[];
 constructor(skel:CatSkeleton,mesh:T.SkinnedMesh){
  const {position:p,normal:n,skinIndex:j,skinWeight:w}=mesh.geometry.attributes,seen=new Set<string>();
  this.bones=mesh.skeleton.bones;this.inverse=mesh.skeleton.boneInverses;this.mats=this.bones.map(()=>new T.Matrix4());
  // 살갗의 점은 배에서 성기고 얼굴에서 촘촘하다. 칸마다 하나씩 뽑아, 어디를 눌러도 가까이에 뽑힌 점이 있게 한다
  for(let i=0;i<p.count;i++){
   const cell=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v/CELL)).join();if(seen.has(cell))continue;
   const b=[0,1,2,3].map(c=>j.getComponent(i,c)),k=[0,1,2,3].map(c=>w.getComponent(i,c)),main=this.bones[b[k.indexOf(Math.max(...k))]];
   if(!skel.restHead.has(main.name))continue;
   seen.add(cell);
   const normal=new V(n.getX(i),n.getY(i),n.getZ(i)).normalize();
   this.points.push({p:new V(p.getX(i),p.getY(i),p.getZ(i)),n:normal,b,w:k,main,none:NONE.test(main.name),head:HEAD.test(main.name),belly:TRUNK.test(main.name)&&normal.y<-.25||/^(thigh|upperarm)/.test(main.name)});
   this.at.push(new V());this.out.push(new V());
  }
 }
 /** 지금 자세의 살갗 */
 private refresh(){
  const v=new V();
  this.bones.forEach((b,i)=>this.mats[i].multiplyMatrices(b.matrixWorld,this.inverse[i]));
  this.points.forEach((q,i)=>{
   const at=this.at[i].set(0,0,0),out=this.out[i].set(0,0,0);
   for(let c=0;c<4;c++)if(q.w[c]){at.addScaledVector(v.copy(q.p).applyMatrix4(this.mats[q.b[c]]),q.w[c]);out.addScaledVector(v.copy(q.n).transformDirection(this.mats[q.b[c]]),q.w[c])}
   out.normalize();
  });
 }
 /** 눈길이 닿는 자리. 몸에서 loose 안쪽으로 비껴가면 가장 가까운 자리를 돌려주고, 더 멀거나 발에 가렸으면 null. 등을 쓸어내릴 때처럼 가린 발을 따지지 않으려면 bare 를 true 로 한다 */
 pick(ray:T.Ray,loose=.012,bare=false):Spot|null{
  this.refresh();
  const d=new V(),wide=.020;let first=Infinity,best=-1,least=Infinity,veil=Infinity;
  const far:number[]=[],along:number[]=[];
  this.at.forEach((p,i)=>{
   const t=d.subVectors(p,ray.origin).dot(ray.direction),off=Math.sqrt(Math.max(0,d.lengthSq()-t*t));far.push(off);along.push(t);
   if(t<=0||this.out[i].dot(ray.direction)>.25)return;
   if(this.points[i].none){if(off<COVER)veil=Math.min(veil,t);return}
   if(off<wide)first=Math.min(first,t);
   if(off<least){least=off;best=i}
  });
  if(best<0||least>loose||!bare&&veil<Math.min(first,along[best])-GAP)return null;
  const at=new V(),out=new V();let from=this.points[best];
  if(first<Infinity){
   // 가장 앞에 있는 살갗의 점들을 가까운 만큼 섞는다
   let sum=0,t=0,near=Infinity;
   this.points.forEach((q,i)=>{
    if(q.none||far[i]>=wide||along[i]>first+.035||along[i]<=0||this.out[i].dot(ray.direction)>.25)return;
    const w=(1-(far[i]/wide)**2)**2+1e-6;sum+=w;t+=along[i]*w;out.addScaledVector(this.out[i],w);
    if(far[i]<near){near=far[i];from=q}
   });
   at.copy(ray.origin).addScaledVector(ray.direction,t/sum);
   if(least>.010)at.lerp(this.at[best],T.MathUtils.smoothstep(least,.010,wide));
   out.normalize();
  }else{at.copy(this.at[best]);out.copy(this.out[best])}
  return {bone:from.main,at:from.main.worldToLocal(at),out:out.applyQuaternion(from.main.getWorldQuaternion(new T.Quaternion()).invert()),head:from.head,belly:from.belly};
 }
}
