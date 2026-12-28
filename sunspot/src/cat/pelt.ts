import * as T from 'three';
import type {CatSkeleton} from './skeleton';

const V=T.Vector3;
/** 손이 따라다니는 살갗의 갈래. 팔꿈치와 무릎 아래, 꼬리 끝(NONE)은 만지지 않고, 그 뒤에 가려진 살갗도 만지지 않는다 */
const HEAD=/^(head|jaw|ear|eye|neck_02)/,TRUNK=/^(pelvis|spine|chest)/,NONE=/^(forearm|hand|fingers|shin|foot|toes|tail_0[4-9]|tail_10)/;

/** 점을 뽑는 칸의 크기와, 눈길에 먼저 닿은 발에서 이만큼 안쪽에 고른 자리는 그대로 만진다. APART 넘게 떨어진 점은 닿은 자리와 다른 곳이다 (m) */
const CELL=.008,GAP=.012,NIGH=.03,LEAN=.015,TIE=.001,APART=.06;

interface Point{i:number,n:T.Vector3,b:number[],w:number[],main:T.Bone,head:boolean,belly:boolean,none:boolean}
/** 살갗의 한 자리. 뼈에 매여 있어 몸이 움직이면 같이 움직인다. head 는 눈길 가까이에 머리가 있는지, face 는 닿은 자리까지 머리인지 */
export interface Spot{bone:T.Bone,at:T.Vector3,out:T.Vector3,head:boolean,face:boolean,belly:boolean}

/** 눈길(ray)이 호두의 살갗 어디에 닿는지 찾는다. 살갗에서 고르게 뽑은 점만 보므로 가볍다 */
export class Pelt{
 private points:Point[]=[];
 private at:T.Vector3[]=[];private out:T.Vector3[]=[];
 /** 살갗의 꼭짓점과 셋씩 이은 면. 둘 이상이 만지지 않는 살갗(발과 꼬리 끝)인 면은 paws, 나머지는 rest 에 둔다 */
 private skin:Float32Array;private paws:number[]=[];private rest:number[]=[];
 /** 꼭짓점마다 움직이는 뼈와 그 몫, 그리고 뼈의 행렬을 한 줄로 편 것. 만여 점을 한 번에 옮기므로 객체를 만들지 않고 셈한다 */
 private bone:Uint16Array;private part:Float32Array;private flat:Float32Array;
 /** 비껴간 눈길(brink)에서 모서리마다 가장 가까운 곳: 눈길까지의 거리, 눈길을 따라 잰 깊이, 자리(x, y, z) */
 private side:Float32Array;
 private raw:Float32Array;private form:Float32Array;
 /** 변형마다 실제로 움직이는 값의 자리와 그 크기. 거의 모든 변형이 몸의 일부만 움직인다 */
 private moves:{at:Uint32Array,by:Float32Array}[];
 private bones:T.Bone[];private inverse:T.Matrix4[];private mats:T.Matrix4[];
 constructor(skel:CatSkeleton,private mesh:T.SkinnedMesh){
  const {position:p,normal:n,skinIndex:j,skinWeight:w}=mesh.geometry.attributes,seen=new Set<string>();
  this.bones=mesh.skeleton.bones;this.inverse=mesh.skeleton.boneInverses;this.mats=this.bones.map(()=>new T.Matrix4());
  // 살갗의 점은 배에서 성기고 얼굴에서 촘촘하다. 칸마다 하나씩 뽑아, 어디를 눌러도 가까이에 뽑힌 점이 있게 한다
  for(let i=0;i<p.count;i++){
   const cell=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v/CELL)).join();if(seen.has(cell))continue;
   const b=[0,1,2,3].map(c=>j.getComponent(i,c)),k=[0,1,2,3].map(c=>w.getComponent(i,c)),main=this.bones[b[k.indexOf(Math.max(...k))]];
   if(!skel.restHead.has(main.name))continue;
   seen.add(cell);
   const normal=new V(n.getX(i),n.getY(i),n.getZ(i)).normalize();
   this.points.push({i,n:normal,b,w:k,main,none:NONE.test(main.name),head:HEAD.test(main.name),belly:TRUNK.test(main.name)&&normal.y<-.25||/^(thigh|upperarm)/.test(main.name)});
   this.at.push(new V());this.out.push(new V());
  }
  const index=mesh.geometry.index,no:boolean[]=[],none=this.bones.map(b=>NONE.test(b.name));this.skin=new Float32Array(p.count*3);this.bone=new Uint16Array(p.count*4);this.part=new Float32Array(p.count*4);this.flat=new Float32Array(this.bones.length*12);
  const list=(a:T.BufferAttribute|T.InterleavedBufferAttribute)=>{const o=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){o[i*3]=a.getX(i);o[i*3+1]=a.getY(i);o[i*3+2]=a.getZ(i)}return o};this.raw=list(p);this.form=new Float32Array(this.raw);
  this.moves=(mesh.geometry.morphAttributes.position??[]).map(m=>{const all=list(m);let n=0;for(let i=0;i<all.length;i++)if(all[i])n++;const at=new Uint32Array(n),by=new Float32Array(n);n=0;for(let i=0;i<all.length;i++)if(all[i]){at[n]=i;by[n++]=all[i]}return {at,by}});
  for(let i=0;i<p.count;i++){let best=0;for(let c=0;c<4;c++){this.bone[i*4+c]=j.getComponent(i,c);this.part[i*4+c]=w.getComponent(i,c);if(w.getComponent(i,c)>w.getComponent(i,best))best=c}no.push(none[this.bone[i*4+best]])}
  for(let f=0,n=index?.count??p.count;f+2<n;f+=3){const a=index?index.getX(f):f,b=index?index.getX(f+1):f+1,c=index?index.getX(f+2):f+2;(+no[a]+ +no[b]+ +no[c]>1?this.paws:this.rest).push(a,b,c)}
  this.side=new Float32Array(this.rest.length*5);
 }
 /** 처음 빚은 자리(raw)에 지금 입힌 표정과 자세의 변형을 더한다. 앉거나 엎드리면 화면의 살갗은 뼈만으로 셈한 것에서 이만큼 옮겨 있다 */
 private shape(){
  const {form,raw,moves,mesh:{morphTargetInfluences:on}}=this;form.set(raw);
  moves.forEach(({at,by},f)=>{const k=on?.[f]??0;if(Math.abs(k)>.01)for(let n=0;n<at.length;n++)form[at[n]]+=by[n]*k});
 }
 /** 지금 자세의 살갗 */
 private refresh(){
  const {flat,skin}=this;this.shape();
  this.bones.forEach((b,i)=>{const e=this.mats[i].multiplyMatrices(b.matrixWorld,this.inverse[i]).elements;for(let r=0;r<3;r++)for(let c=0;c<4;c++)flat[i*12+r*4+c]=e[c*4+r]});
  this.points.forEach((q,i)=>{
   this.place(q.i);this.at[i].fromArray(skin,q.i*3);
   // 뼈마다 돌린 방향을 몫대로 더한다. 크기가 다른 뼈가 있어도 저마다 길이 1로 맞춘 뒤에 더한다
   let X=0,Y=0,Z=0;const {x,y,z}=q.n;for(let c=0;c<4;c++){const k=q.w[c];if(!k)continue;const m=q.b[c]*12,a=flat[m]*x+flat[m+1]*y+flat[m+2]*z,b=flat[m+4]*x+flat[m+5]*y+flat[m+6]*z,g=flat[m+8]*x+flat[m+9]*y+flat[m+10]*z,l=k/(Math.sqrt(a*a+b*b+g*g)||1);X+=a*l;Y+=b*l;Z+=g*l}
   this.out[i].set(X,Y,Z).normalize();
  });
 }
 /** 꼭짓점 i 를 지금 자세의 자리로 옮긴다 */
 private place(i:number){
  const {skin,bone,part,flat,form}=this,x=form[i*3],y=form[i*3+1],z=form[i*3+2];let X=0,Y=0,Z=0;
  for(let c=i*4;c<i*4+4;c++){const k=part[c];if(!k)continue;const m=bone[c]*12;X+=k*(flat[m]*x+flat[m+1]*y+flat[m+2]*z+flat[m+3]);Y+=k*(flat[m+4]*x+flat[m+5]*y+flat[m+6]*z+flat[m+7]);Z+=k*(flat[m+8]*x+flat[m+9]*y+flat[m+10]*z+flat[m+11])}
  skin[i*3]=X;skin[i*3+1]=Y;skin[i*3+2]=Z;
 }
 /** 눈길이 처음 닿는 면까지의 거리. 닿지 않으면 Infinity */
 private meet({origin:o,direction:d}:T.Ray,faces:number[]){
  const s=this.skin;let near=Infinity;
  for(let f=0;f<faces.length;f+=3){
   const a=faces[f]*3,b=faces[f+1]*3,c=faces[f+2]*3,ax=s[a],ay=s[a+1],az=s[a+2],ex=s[b]-ax,ey=s[b+1]-ay,ez=s[b+2]-az,gx=s[c]-ax,gy=s[c+1]-ay,gz=s[c+2]-az;
   const px=d.y*gz-d.z*gy,py=d.z*gx-d.x*gz,pz=d.x*gy-d.y*gx,det=ex*px+ey*py+ez*pz;if(Math.abs(det)<1e-14)continue;
   const tx=o.x-ax,ty=o.y-ay,tz=o.z-az,u=(tx*px+ty*py+tz*pz)/det;if(u<0||u>1)continue;
   const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex,v=(d.x*qx+d.y*qy+d.z*qz)/det;if(v<0||u+v>1)continue;
   const t=(gx*qx+gy*qy+gz*qz)/det;if(t>0&&t<near)near=t;
  }
  return near;
 }
 /** 만질 수 있는 살갗의 면이 p 에서 far 안에 있는지 */
 private by(p:T.Vector3,far:number){
  const s=this.skin,r=this.rest,face=new T.Triangle(),near=new T.Vector3();
  for(let f=0;f<r.length;f+=3){
   const a=r[f]*3,b=r[f+1]*3,c=r[f+2]*3;let out=false;
   for(let k=0;k<3&&!out;k++){const v=p.getComponent(k),x=s[a+k]-v,y=s[b+k]-v,z=s[c+k]-v;out=x>far&&y>far&&z>far||x<-far&&y<-far&&z<-far}
   if(out)continue;face.a.fromArray(s,a);face.b.fromArray(s,b);face.c.fromArray(s,c);
   if(face.closestPointToPoint(p,near).distanceTo(p)<=far)return true;
  }
  return false;
 }
 /** 몸을 비껴간 눈길에서 가장 가까운, 만질 수 있는 살갗의 자리를 to 에 적는다. 비껴갔으므로 언제나 면의 모서리에 있다.
  *  조금 전에 닿은 자리(last)가 있으면 그 곁(NIGH)에서 찾고, 다른 살갗이 LEAN 넘게 더 가까울 때만 옮겨 간다. 꼬리와 허벅지처럼 비슷하게 가까운 두 살갗 사이를 오가지 않는다.
  *  처음 누를 때는 거의 똑같이 가까운(TIE) 살갗 가운데 맨 앞의 것을 그 자리로 친다. 뒤에 겹쳐 보이는 살갗을 고르지 않는다 */
 private brink({origin:o,direction:d}:T.Ray,to:T.Vector3,last?:T.Vector3){
  const s=this.skin,faces=this.rest,{side}=this,by=new T.Vector3();let least=Infinity,nigh=Infinity,lead=Infinity,near=last;
  for(let f=0,n=0;f<faces.length;f++,n+=5){
   // 모서리의 두 끝을 눈길에 곧은 평면에 비춰, 눈길이 지나는 점에서 가장 가까운 곳을 찾는다
   const a=faces[f]*3,b=faces[f%3===2?f-2:f+1]*3,ax=s[a]-o.x,ay=s[a+1]-o.y,az=s[a+2]-o.z,ex=s[b]-s[a],ey=s[b+1]-s[a+1],ez=s[b+2]-s[a+2];
   const at=ax*d.x+ay*d.y+az*d.z,et=ex*d.x+ey*d.y+ez*d.z,px=ax-at*d.x,py=ay-at*d.y,pz=az-at*d.z,qx=ex-et*d.x,qy=ey-et*d.y,qz=ez-et*d.z,l=qx*qx+qy*qy+qz*qz;
   const u=l>0?Math.min(1,Math.max(0,-(px*qx+py*qy+pz*qz)/l)):0,x=px+u*qx,y=py+u*qy,z=pz+u*qz,t=at+u*et,far=t>0?Math.sqrt(x*x+y*y+z*z):Infinity;
   side[n]=far;side[n+1]=t;side[n+2]=s[a]+u*ex;side[n+3]=s[a+1]+u*ey;side[n+4]=s[a+2]+u*ez;
   if(far<least){least=far;to.fromArray(side,n+2)}
  }
  if(!near){near=to.clone();for(let n=0;n<side.length;n+=5)if(side[n]<least+TIE&&side[n+1]<lead){lead=side[n+1];near.fromArray(side,n+2)}}
  for(let n=0;n<side.length;n+=5)if(side[n]<nigh&&(side[n+2]-near.x)**2+(side[n+3]-near.y)**2+(side[n+4]-near.z)**2<NIGH*NIGH){nigh=side[n];by.fromArray(side,n+2)}
  if(nigh<least+LEAN)to.copy(by);
 }
 /** 눈길이 닿는 자리. 몸에서 loose 안쪽으로 비껴가면 가장 가까운 자리를 돌려주고, 더 멀거나 발에 가렸으면 null. 등을 쓸어내릴 때처럼 가린 발을 따지지 않으려면 bare 를 true 로 한다. 손가락을 끄는 중이면 조금 전에 닿은 자리를 last 로 준다 */
 pick(ray:T.Ray,loose=.012,bare=false,last?:T.Vector3):Spot|null{
  this.refresh();
  const d=new V(),wide=.020;let first=Infinity,best=-1,least=Infinity;
  const far:number[]=[],along:number[]=[];
  this.at.forEach((p,i)=>{
   const t=d.subVectors(p,ray.origin).dot(ray.direction),off=Math.sqrt(Math.max(0,d.lengthSq()-t*t));far.push(off);along.push(t);
   if(t<=0||this.out[i].dot(ray.direction)>.25)return;
   if(this.points[i].none)return;
   if(off<wide)first=Math.min(first,t);
   if(off<least){least=off;best=i}
  });
  if(best<0||least>loose)return null;
  const at=new V(),out=new V();let from=best,sum=0,t=0,near=Infinity;
  // 가장 앞에 있는 살갗의 점들을 가까운 만큼 섞는다. 그 가운데 눈길에 가장 가까운 점(from)으로 머리인지 배인지를 정한다
  if(first<Infinity)this.points.forEach((q,i)=>{
   if(q.none||far[i]>=wide||along[i]>first+.035||along[i]<=0||this.out[i].dot(ray.direction)>.25)return;
   const w=(1-(far[i]/wide)**2)**2+1e-6;sum+=w;t+=along[i]*w;out.addScaledVector(this.out[i],w);
   if(far[i]<near){near=far[i];from=i}
  });
  let {main,head,belly}=this.points[from],face=head;
  if(bare){
   if(sum){
    at.copy(ray.origin).addScaledVector(ray.direction,t/sum);
    if(least>.010)at.lerp(this.at[best],T.MathUtils.smoothstep(least,.010,wide));
    out.normalize();
   }else{at.copy(this.at[best]);out.copy(this.out[best])}
  }else{
   // 손가락으로 가리킨 자리는 점을 섞지 않고 살갗의 면에서 찾는다. 섞으면 앞뒤로 떨어진 살갗 사이를 오가 손이 튄다. 몸을 비껴가면 가장 가까운 살갗이라, 가장자리를 넘나들어도 이어진다
   for(let i=0;i<this.skin.length/3;i++)this.place(i);
   const real=this.meet(ray,this.rest),paw=this.meet(ray,this.paws);
   if(real<Infinity)at.copy(ray.origin).addScaledVector(ray.direction,real);else this.brink(ray,at,last);
   if(paw<real){
    // 만지지 않는 살갗에 먼저 닿으면 그 뒤는 가려진 것이다. 만질 수 있는 살갗이 바로 곁에 이어져 있을 때만(허벅지와 이어진 정강이) 보이는 면에 손을 댄다
    at.copy(ray.origin).addScaledVector(ray.direction,paw);if(!this.by(at,GAP))return null;
   }
   let k=best;near=Infinity;out.set(0,0,0);
   this.at.forEach((p,i)=>{if(this.points[i].none||this.out[i].dot(ray.direction)>.25)return;const s=p.distanceToSquared(at);if(s<near){near=s;k=i}if(s<wide*wide)out.addScaledVector(this.out[i],(1-s/(wide*wide))**2)});
   main=this.points[k].main;face&&=this.points[k].head;
   // 눈길 가까이의 점이 배여도, 닿은 자리가 거기서 멀거나 꼬리면 배를 만진 것이 아니다
   belly=!main.name.startsWith('tail')&&(belly&&this.at[from].distanceTo(at)<APART||this.points[k].belly);if(out.lengthSq()<1e-9)out.copy(this.out[k]);out.normalize();
  }
  return {bone:main,at:main.worldToLocal(at),out:out.applyQuaternion(main.getWorldQuaternion(new T.Quaternion()).invert()),head,face,belly};
 }
}
