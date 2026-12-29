import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import type {ModelCat} from './modelCat';
import type {CatSkeleton} from './skeleton';
import {softMat} from '../gfx/soft';

/**
 * 입안의 모양과 웨이트, 혀와 이는 모델에 있다 (studio/linden/README.md).
 * 하품할 때 윗입술과 수염 자리는 턱과 반대로 조금 말려 올라간다. 모델의 웨이트는 0보다 작을 수 없어서 그 몫을 _LIFT 에 따로 적어 두고 여기서 합친다.
 */
export function shapeMouth(mesh:T.SkinnedMesh){
 const g=mesh.geometry,at=g.attributes,joint=at.skinIndex as T.BufferAttribute,weight=(at.skinWeight as T.BufferAttribute).clone();
 if(!at._mouth||!at._lift)throw Error('모델에 입안(_MOUTH)과 윗입술 들림(_LIFT)이 없습니다');
 const jaw=mesh.skeleton.bones.findIndex(b=>b.name==='jaw'),head=mesh.skeleton.bones.findIndex(b=>b.name==='head'),all=[0,1,2,3];
 const lips=lipLine(mesh);
 for(let i=0;i<joint.count;i++){
  const lift=at._lift.getX(i);if(lift<=0)continue;
  // 턱이나 머리에 매인 칸이 없으면 가장 약하게 매인 칸을 비워 쓴다
  const slot=(bone:number,keep:number)=>{
   const has=all.findIndex(c=>c!==keep&&joint.getComponent(i,c)===bone&&weight.getComponent(i,c)>0);if(has>=0)return has;
   const c=all.filter(c=>c!==keep).sort((c,d)=>weight.getComponent(i,c)-weight.getComponent(i,d))[0];
   joint.setComponent(i,c,bone);weight.setComponent(i,c,0);return c};
  const b=slot(head,-1),a=slot(jaw,b),low=weight.getComponent(i,a),up=lift*(1-T.MathUtils.clamp(low,0,1));
  weight.setComponent(i,a,low-up);
  weight.setComponent(i,b,1-all.reduce((s,c)=>c===b?s:s+weight.getComponent(i,c),0));
 }
 g.setAttribute('skinWeight',weight);
 g.setAttribute('aMouth',new T.BufferAttribute(lips,3));
}

/**
 * 점마다 입안에 든 정도, 윗입술 가장자리까지의 거리(mm, 말려 들어간 안쪽이 -), 윗입술(1)인지 아랫입술(0)인지. 다문 입의 선은 이 거리로 그리므로 얼굴을 다시 빚어도 입술과 어긋나지 않는다.
 * 가장자리는 윗입술에서 입안 색이 시작되는 자리다
 */
function lipLine(mesh:T.SkinnedMesh){
 const g=mesh.geometry,{position:p,_mouth:m,skinIndex:j,skinWeight:w}=g.attributes,ix=g.index!,EDGE=.1,FAR=6;
 const jaw=mesh.skeleton.bones.findIndex(b=>b.name==='jaw'),upper=(i:number)=>[0,1,2,3].every(c=>j.getComponent(i,c)!==jaw||w.getComponent(i,c)<.5),spot=(i:number)=>new T.Vector3().fromBufferAttribute(p,i);
 const rim:T.Line3[]=[],on=new T.Vector3(),at=new T.Vector3();
 for(let f=0;f<ix.count;f+=3){
  const v=[0,1,2].map(c=>ix.getX(f+c)),cut:T.Vector3[]=[];
  if(!v.some(i=>m.getX(i)>EDGE)||p.getZ(v[0])<.245||!v.every(upper))continue;
  v.forEach((a,c)=>{const b=v[(c+1)%3],s=m.getX(a),t=m.getX(b);if(s>EDGE!==t>EDGE)cut.push(spot(a).lerp(spot(b),(EDGE-s)/(t-s)))});
  if(cut.length===2)rim.push(new T.Line3(cut[0],cut[1]));
 }
 const out=new Float32Array(p.count*3);
 for(let i=0;i<p.count;i++){
  out[i*3]=m.getX(i);let far=FAR/1000;at.fromBufferAttribute(p,i);
  if(at.z>.235&&Math.abs(at.y-.288)<.02&&Math.abs(at.x)<.03)for(const l of rim)far=Math.min(far,l.closestPointToPoint(at,true,on).distanceTo(at));
  out[i*3+1]=1000*(m.getX(i)>EDGE&&upper(i)?-far:far);out[i*3+2]=upper(i)?1:0;
 }
 return out;
}

/** 혀의 길이와 뿌리의 자리, 기울기 (모델 좌표, m) */
const LONG=.026,ROOT=[.2934,.2410],TILT=-.09,STEPS=14;

/** 혀와 송곳니. 모양은 모델의 Hodu_Tongue 과 Hodu_Tooth_* 이고, 입을 다물면 보이지 않는다 */
export class Mouth{
 private tongue:T.Mesh|null=null;
 /** 혀의 점마다 뿌리에서 끝까지 간 정도, 가운데 줄에서 뜬 높이, 옆으로 간 거리 */
 private bound=new Float32Array(0);
 private teeth:{mesh:T.Mesh,size:T.Vector3}[]=[];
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
  for(const {mesh:from,bone,at} of model.loose){
   const m=from.material as T.MeshStandardMaterial,mesh=new T.Mesh(from.geometry,softMat({color:m.color,map:m.map,rim:.05,side:m.side}));m.dispose();
   if(from.name.startsWith('Hodu_Tongue')){
    // 점을 모두 옮겨 가며 휘므로 면 방향을 다시 구한다. 그림이 없으면 같은 자리의 점을 이어 매끈하게 한다
    let g=mesh.geometry.applyMatrix4(at);if(!m.map){g.deleteAttribute('uv');g.deleteAttribute('normal');g=mergeVertices(g,1e-6)}mesh.geometry=g;
    const p=g.attributes.position,cos=Math.cos(TILT),sin=Math.sin(TILT);this.bound=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){const y=p.getY(i)-ROOT[0],z=p.getZ(i)-ROOT[1];this.bound.set([(z*cos+y*sin)/LONG,y*cos-z*sin,p.getX(i)],i*3)}
    this.tongue=mesh;
   }else{at.decompose(mesh.position,mesh.quaternion,mesh.scale);this.teeth.push({mesh,size:mesh.scale.clone()})}
   hang(mesh,bone);
  }
  this.set(0,0,0);
 }
 /** open 은 벌린 정도, out 은 혀를 내민 정도, curl 은 혀끝을 위로 만 정도 (모두 0~1) */
 set(open:number,out:number,curl:number){
  const show=open>.02;
  if(this.tongue)this.tongue.visible=show;
  for(const {mesh,size} of this.teeth){mesh.visible=open>.12;mesh.scale.copy(size).multiplyScalar(Math.max(1e-4,T.MathUtils.smoothstep(open,.12,.4)))}
  if(!show)return;
  // 얼굴 크기는 첫 장면을 그릴 때 정해지므로 보일 때마다 맞춘다
  this.at.set(0,0,0);for(const {by,k} of this.moves)this.at.addScaledVector(by,this.sizes[k]);
  if(!this.at.equals(this.was)){this.was.copy(this.at);for(const {holder,rest} of this.hung){holder.matrix.makeTranslation(this.at.x,this.at.y,this.at.z).premultiply(rest);holder.matrixWorldNeedsUpdate=true}}
  if(!this.tongue)return;
  // 혀의 가운데 줄을 내밀고 만 다음, 모델의 혀를 그 줄에 얹는다
  const g=this.tongue.geometry,p=g.attributes.position as T.BufferAttribute,step=(LONG+.017*out)/STEPS,line:number[][]=[];
  let [y,z]=ROOT,a=TILT;
  for(let j=0;j<=STEPS;j++){
   line.push([y,z,a]);
   a+=(j/STEPS>.45?1:0)*(curl*.30-out*.10*(j/STEPS>.75?1:.3));
   y+=Math.sin(a)*step;z+=Math.cos(a)*step;
  }
  for(let i=0;i<p.count;i++){
   const t=this.bound[i*3],high=this.bound[i*3+1],j=T.MathUtils.clamp(Math.floor(t*STEPS+1e-4),0,STEPS-1),f=t*STEPS-j,[y0,z0,a0]=line[j],[y1,z1,a1]=line[j+1],turn=T.MathUtils.lerp(a0,a1,T.MathUtils.clamp(f,0,1));
   p.setXYZ(i,this.bound[i*3+2]*(1-.12*out*T.MathUtils.clamp(t,0,1)),T.MathUtils.lerp(y0,y1,f)+high*Math.cos(turn),T.MathUtils.lerp(z0,z1,f)-high*Math.sin(turn));
  }
  p.needsUpdate=true;g.computeVertexNormals();
 }
}
