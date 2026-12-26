import * as T from 'three';
import type {ModelCat} from './modelCat';
import type {CatSkeleton} from './skeleton';
import {softMat} from '../gfx/soft';

/** 입술이 맞닿는 높이와 입안의 범위 (모델 좌표, m) */
const LIP=.2862,REACH=.03;

/** 옆으로 x 만큼 간 곳에서 윗입술과 아랫입술을 가르는 앞뒤 자리. 턱이 윗입술보다 안쪽에 있다 */
const seam=(x:number)=>x<.0095?.2755:x<.0147?T.MathUtils.mapLinear(x,.0095,.0147,.2755,.268):T.MathUtils.mapLinear(x,.0147,.0175,.268,.264);

/**
 * 모델에는 입안(폭 14, 높이 8, 깊이 35mm)이 있지만 윗입술 안쪽 점이 턱을 절반쯤 따라가서 입을 벌리면 찢어져 보였다.
 * 입안의 점을 찾아 위는 머리, 아래는 턱을 따르게 하고, 색을 칠할 자리(aMouth)를 표시한다.
 */
export function shapeMouth(mesh:T.SkinnedMesh){
 const g=mesh.geometry,pos=g.attributes.position as T.BufferAttribute,nor=g.attributes.normal as T.BufferAttribute,ix=g.index!;
 const joint=g.attributes.skinIndex as T.BufferAttribute,weight=(g.attributes.skinWeight as T.BufferAttribute).clone();
 const jaw=mesh.skeleton.bones.findIndex(b=>b.name==='jaw'),head=mesh.skeleton.bones.findIndex(b=>b.name==='head');
 const inside=new Float32Array(pos.count),p=new T.Vector3(),n=new T.Vector3();
 const near=(i:number)=>Math.abs(pos.getX(i))<REACH&&pos.getY(i)>.268&&pos.getY(i)<.306&&pos.getZ(i)>.232;
 const faces:T.Triangle[]=[];
 for(let t=0;t<ix.count;t+=3){
  const v=[0,1,2].map(c=>ix.getX(t+c));
  if(v.some(near))faces.push(new T.Triangle(...v.map(i=>new T.Vector3().fromBufferAttribute(pos,i)) as [T.Vector3,T.Vector3,T.Vector3]));
 }
 const ray=new T.Ray(),hit=new T.Vector3();
 for(let i=0;i<pos.count;i++){
  if(!near(i))continue;
  p.fromBufferAttribute(pos,i);n.fromBufferAttribute(nor,i).normalize();
  // 면 앞 3cm 안에 다른 면이 마주 보면 입안이다
  ray.set(p.clone().addScaledVector(n,2e-5),n);
  let far=1;
  for(const f of faces){const q=ray.intersectTriangle(f.a,f.b,f.c,false,hit);if(q)far=Math.min(far,q.distanceTo(p))}
  const x=Math.abs(p.x),deep=far<.03&&x<.0145;
  if(deep)inside[i]=1;
  // 하품할 때 윗입술과 수염 자리는 턱을 따라 내려가지 않고 도리어 조금 말려 올라간다 (턱과 반대로 움직이는 몫)
  const lift=.13*T.MathUtils.smoothstep(p.z,.258,.272)*(1-T.MathUtils.smoothstep(p.y,.290,.306))*(1-T.MathUtils.smoothstep(x,.013,.024));
  const lip=x<.0215&&p.z>.256&&p.z<.29&&p.y<.2925;
  // 입꼬리 바깥의 볼살은 접히지 않게 턱을 덜 따라간다
  const cheek=x>=.0160&&x<.034&&p.z>.236&&p.y>.262&&p.y<.300;
  if(!deep&&!lip&&!cheek&&!(lift>0&&p.y>=.2925))continue;
  // 입술은 앞뒤 자리와 면이 보는 쪽으로, 안쪽은 높이로 위아래를 가른다
  let lower=0;
  if(deep&&p.z<.262)lower=T.MathUtils.smoothstep(-p.y,-.2965,-.2905);
  else if(p.y<=LIP)lower=1;
  else if(x<.0125&&n.y<-.25&&p.y>.2868)lower=0;
  else lower=p.z<seam(x)&&p.y<.2915?1:0;
  let had=0,rest=0;
  for(let c=0;c<4;c++){const w=weight.getComponent(i,c);if(joint.getComponent(i,c)===jaw)had+=w;else if(joint.getComponent(i,c)===head)rest+=w}
  // 아랫입술은 가장자리로 갈수록 덜 내려가야 입이 네모나지 않고 둥글게 벌어진다. 윗입술은 그대로 머리를 따른다
  lower*=1-.5*T.MathUtils.smoothstep(x,.0070,.0180)*T.MathUtils.smoothstep(p.y,.262,.281);
  // 입꼬리와 볼은 모델이 정한 대로 두어야 살이 부드럽게 늘어난다
  lower=T.MathUtils.lerp(lower,had,lip||deep?T.MathUtils.smoothstep(x,.0160,.0215):1);
  if(!deep&&x>.0160)lower*=1-.42*T.MathUtils.smoothstep(x,.0160,.0200)*(1-T.MathUtils.smoothstep(x,.024,.034))*T.MathUtils.smoothstep(p.y,.262,.281)*T.MathUtils.smoothstep(p.z,.236,.250);
  lower-=lift*(1-T.MathUtils.clamp(lower,0,1));
  const j=[0,1,2,3].findIndex(c=>joint.getComponent(i,c)===jaw),h=[0,1,2,3].findIndex(c=>joint.getComponent(i,c)===head);
  let a=j,b=h;
  if(a<0){a=[0,1,2,3].filter(c=>c!==b).sort((c,d)=>weight.getComponent(i,c)-weight.getComponent(i,d))[0];joint.setComponent(i,a,jaw)}
  if(b<0){b=[0,1,2,3].filter(c=>c!==a).sort((c,d)=>weight.getComponent(i,c)-weight.getComponent(i,d))[0];joint.setComponent(i,b,head)}
  for(let c=0;c<4;c++)weight.setComponent(i,c,c===a?lower:c===b?1-lower:0);
 }
 // 입술 가운데에서 위아래를 실처럼 잇는 면은 입을 벌리면 길게 늘어나므로 뺀다
 const low=(i:number)=>{let s=0;for(let c=0;c<4;c++)if(joint.getComponent(i,c)===jaw)s+=weight.getComponent(i,c);return s},keep:number[]=[];
 for(let t=0;t<ix.count;t+=3){
  const v=[0,1,2].map(c=>ix.getX(t+c)),w=v.map(low);
  if(v.every(i=>Math.abs(pos.getX(i))<.0085&&pos.getZ(i)>.268&&pos.getY(i)<.292)&&Math.max(...w)-Math.min(...w)>.6)continue;
  keep.push(...v);
 }
 g.setIndex(keep);
 g.setAttribute('skinWeight',weight);
 g.setAttribute('aMouth',new T.BufferAttribute(inside,1));
}

/** 혀와 송곳니. 입을 다물면 보이지 않는다 */
export class Mouth{
 private tongue:T.Mesh;
 private teeth:T.Mesh[]=[];
 private at=new T.Vector3();
 private was=new T.Vector3();
 /** 얼굴 크기를 바꾸는 변형이 입을 옮기는 거리와, 혀와 이를 건 자리 */
 private moves:{by:T.Vector3,k:number}[]=[];
 private hung:{holder:T.Group,rest:T.Matrix4}[]=[];
 private sizes:number[];
 constructor(model:ModelCat,skel:CatSkeleton){
  const fur=model.meshes.find(m=>(m.material as T.Material).name==='CAT_Fur')!;
  // 얼굴 크기를 바꾼 만큼 입도 옮겨 가도록, 입안의 한 점이 변형마다 얼마나 움직이는지 재 둔다
  const pos=fur.geometry.attributes.position,shape=fur.geometry.morphAttributes.position??[];
  let seed=0,best=1;
  for(let i=0;i<pos.count;i++){const d=Math.hypot(pos.getX(i),pos.getY(i)-.2887,pos.getZ(i)-.2588);if(d<best){best=d;seed=i}}
  this.sizes=fur.morphTargetInfluences??[];
  for(const n of ['HeadSize','Cheeks','EyeSize','EarSize']){const k=fur.morphTargetDictionary?.[n];if(k!==undefined&&shape[k])this.moves.push({by:new T.Vector3().fromBufferAttribute(shape[k] as T.BufferAttribute,seed),k})}
  const hang=(mesh:T.Mesh,name:string)=>{
   const inv=new T.Matrix4().compose(skel.restHead.get(name)!,skel.restWorldQ.get(name)!,new T.Vector3(1,1,1)).invert();
   const holder=new T.Group();holder.matrixAutoUpdate=false;holder.matrix.copy(inv);this.hung.push({holder,rest:inv});
   holder.add(mesh);skel.bone(name).add(holder);mesh.frustumCulled=false;mesh.visible=false;
  };
  const tongue=new T.PlaneGeometry(1,1,8,14);
  this.tongue=new T.Mesh(tongue,softMat({color:0xcb686f,rim:.05,side:T.DoubleSide}));hang(this.tongue,'jaw');
  const ivory=softMat({color:0xfff3df,rim:.05});
  for(const s of [-1,1])for(const up of [true,false]){
   // 윗니는 아래로, 아랫니는 위로 뾰족하다
   const long=up?.0062:.0046,tooth=new T.ConeGeometry(up?.00125:.001,long,8);
   if(up)tooth.rotateX(Math.PI);
   tooth.translate(0,(up?-.5:.5)*long,0);
   const m=new T.Mesh(tooth,ivory);
   m.position.set(s*(up?.0056:.0046),up?.2895:.2868,up?.2722:.27);
   this.teeth.push(m);hang(m,up?'head':'jaw');
  }
  this.set(0,0,0);
 }
 /** open 은 벌린 정도, out 은 혀를 내민 정도, curl 은 혀끝을 위로 만 정도 (모두 0~1) */
 set(open:number,out:number,curl:number){
  const show=open>.02;
  this.tongue.visible=show;
  for(const m of this.teeth){m.visible=open>.12;m.scale.setScalar(T.MathUtils.smoothstep(open,.12,.4))}
  if(!show)return;
  // 얼굴 크기는 첫 장면을 그릴 때 정해지므로 보일 때마다 맞춘다
  this.at.set(0,0,0);for(const {by,k} of this.moves)this.at.addScaledVector(by,this.sizes[k]);
  if(!this.at.equals(this.was)){this.was.copy(this.at);for(const {holder,rest} of this.hung){holder.matrix.makeTranslation(this.at.x,this.at.y,this.at.z).premultiply(rest);holder.matrixWorldNeedsUpdate=true}}
  const g=this.tongue.geometry,p=g.attributes.position as T.BufferAttribute;
  const len=.031+.017*out,step=len/14;
  let y=.2934,z=.2455,a=-.09;
  for(let j=0;j<=14;j++){
   const t=j/14,w=.0060*Math.sqrt(Math.max(0,1-Math.max(0,(t-.74)/.26)**2.6))*(1-.12*out*t);
   for(let i=0;i<=8;i++){
    const u=i/4-1;
    // 가운데가 살짝 패고 가장자리가 들린다
    p.setXYZ(j*9+i,u*w,y+.0016*u*u*(1-t*.5)-.0002,z);
   }
   a+=(t>.45?1:0)*(curl*.30-out*.10*(t>.75?1:.3));
   y+=Math.sin(a)*step;z+=Math.cos(a)*step;
  }
  p.needsUpdate=true;g.computeVertexNormals();
 }
}
