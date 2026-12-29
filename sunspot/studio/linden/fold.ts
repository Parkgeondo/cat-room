// 식빵 자세에서 살갗이 바뀌는 모양(cat.glb 의 Fold)을 빚는다. 만들 때는 fold.mjs 를 돌린다.
import {Matrix3,Matrix4,Skeleton,SkinnedMesh,Vector3} from 'three';
import rig from '../../src/cat/rig_tabby.json';
import {Cat} from '../../src/cat/cat';
import {bonesFromJson} from '../../src/cat/modelCat';
import {NavGrid} from '../../src/world/nav';
import {Room} from '../../src/world/room';
import {pelt,seeded} from '../../tests/motion';

/** 둥근 덩어리: 가운데와 반지름 (옆, 위, 앞. m). 옆이 0 이 아니면 양쪽에 하나씩 놓인다. n 이 클수록 네모나다 */
interface Lump{at:[number,number,number];r:[number,number,number];n:number}
export interface Mold{
 lumps:Lump[];
 /** 덩어리끼리 이어지는 폭 */
 blend:number;
 /** 살갗이 내려갈 수 있는 가장 낮은 높이 */
 floor:number;
 /** 엉덩이의 털을 바닥까지 내려 다리 안쪽의 옅은 털을 덮는다: 이 높이(top) 밑의 살을 끝(low)에서 drop 만큼, 앞(ahead)에서 뒤(back)로 갈수록 내린다 */
 hem:{top:number;low:number;drop:number;ahead:number;back:number};
 /** 발을 겉면에서 안으로 넣는 깊이 */
 tuck:number;
 /** 옮긴 양을 고르는 횟수, 겉면을 다듬는 횟수 */
 smooth:number;iron:number;
 /** 쉬는 자세 기준으로 가장 많이 옮기는 거리 */
 max:number;
}
/** 식빵 자세의 몸을 감싸는 덩어리들. 자리는 척추 가운데(spine_02) 바로 밑 바닥에서 잰다 */
export const MOLD:Mold={
 blend:.015,hem:{top:.09,low:.03,drop:.035,ahead:.01,back:-.04},floor:.001,tuck:.009,smooth:6,iron:50,max:.05,
 lumps:[
  {at:[0,.052,-.033],r:[.046,.054,.071],n:2.1}, // 엉덩이. 뒤로 더 나오면 꼬리 밑이 상자처럼 부푼다
  {at:[.03,.032,-.018],r:[.036,.036,.063],n:2.2}, // 접은 넓적다리
  {at:[0,.058,.035],r:[.06,.062,.13],n:2.4}, // 배와 가슴
 ],
};
const ramp=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};

/** 덩어리들을 부드럽게 이은 겉면까지의 거리 (안쪽이 −) */
function field(m:Mold,x:number,y:number,z:number){
 let d=1;
 for(const {at,r,n} of m.lumps){
  const q=Math.pow(Math.pow(Math.abs(Math.abs(x)-at[0])/r[0],n)+Math.pow(Math.abs(y-at[1])/r[1],n)+Math.pow(Math.abs(z-at[2])/r[2],n),1/n);
  const e=(q-1)*Math.min(...r),h=Math.max(m.blend-Math.abs(d-e),0)/m.blend;
  d=Math.min(d,e)-h*h*m.blend*.25;
 }
 return d;
}

/**
 * 식빵 자세로 굳은 몸에 덩어리를 대어, 살갗이 그 겉면까지 부풀게 하는 변형을 쉬는 자세 기준으로 만든다.
 * 예전 Fold 는 뒷발을 가리려고 살을 바닥까지 곧게 끌어내려 엉덩이가 칼로 자른 듯했다.
 * mesh 의 다른 변형은 모두 꺼져 있어야 한다.
 */
export function sculpt(cat:Cat,mesh:SkinnedMesh,m:Mold,ground:number){
 const g=mesh.geometry,pos=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,ix=g.index!,n=pos.count;
 const c=cat.skel.bone('spine_02').getWorldPosition(new Vector3()),fx=Math.sin(cat.yaw),fz=Math.cos(cat.yaw);
 const names=mesh.skeleton.bones.map(b=>b.name),v=new Vector3();
 mesh.skeleton.update();
 // 자세가 잡힌 자리(옆, 위, 앞)와 거기서 쉬는 자세로 되돌리는 행렬
 const P=new Float64Array(n*3),back:Matrix3[]=[],keep=new Float64Array(n),paw=new Float64Array(n),skin=new Matrix4(),one=new Matrix4();
 const local=new Matrix4().set(-fz,0,fx,0, 0,1,0,0, fx,0,fz,0, 0,0,0,1).multiply(new Matrix4().makeTranslation(-c.x,-ground,-c.z)),turned=Math.sign(local.determinant());
 for(let i=0;i<n;i++){
  skin.elements.fill(0);
  for(let k=0;k<4;k++){
   const w=sw.getComponent(i,k);if(!w)continue;
   const b=si.getComponent(i,k),name=names[b];
   one.fromArray(mesh.skeleton.boneMatrices!,b*16);for(let e=0;e<16;e++)skin.elements[e]+=one.elements[e]*w;
   // 머리와 꼬리는 그대로 둔다
   if(/^(head|jaw|ear|eye|neck_02|tail)/.test(name))keep[i]+=w;else if(name==='neck_01')keep[i]+=.6*w;
   if(/^(foot|toes|hand|fingers)/.test(name))paw[i]+=w;
  }
  skin.premultiply(local);
  v.fromBufferAttribute(pos,i).applyMatrix4(skin).toArray(P,i*3);
  back.push(new Matrix3().setFromMatrix4(skin).invert());
 }
 // 같은 자리의 꼭짓점은 하나로 보고, 이웃과 면 방향을 구한다
 const weld=new Int32Array(n),first=new Map<string,number>(),near=Array.from({length:n},()=>new Set<number>()),N=new Float64Array(n*3);
 for(let i=0;i<n;i++){const k=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(x=>Math.round(x*1e6)).join();if(!first.has(k))first.set(k,i);weld[i]=first.get(k)!}
 for(let t=0;t<ix.count;t+=3){
  const q=[0,1,2].map(k=>weld[ix.getX(t+k)]),[a,b,d]=q.map(i=>i*3);
  for(let k=0;k<3;k++){near[q[k]].add(q[(k+1)%3]);near[q[k]].add(q[(k+2)%3])}
  const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],wx=P[d]-P[a],wy=P[d+1]-P[a+1],wz=P[d+2]-P[a+2];
  for(const i of [a,b,d]){N[i]+=uy*wz-uz*wy;N[i+1]+=uz*wx-ux*wz;N[i+2]+=ux*wy-uy*wx}
 }
 const all=[...first.values()],D=new Float64Array(n*3),face=new Float64Array(n),e=.0008;
 const slope=(x:number,y:number,z:number)=>v.set(field(m,x+e,y,z)-field(m,x-e,y,z),field(m,x,y+e,z)-field(m,x,y-e,z),field(m,x,y,z+e)-field(m,x,y,z-e)).divideScalar(2*e);
 // 발은 꼭짓점마다 따로 밀지 않고 발째로 옮긴다 (따로 밀면 발을 접는 도중에 찢긴 듯 보인다)
 const own=(i:number)=>(P[i*3]>0?1:0)+(P[i*3+2]>.05?2:0),shift=[0,1,2,3].map(()=>[0,0,0]);
 for(let pass=0;pass<40;pass++){
  const sum=shift.map(()=>[0,0,0,0]);
  for(const i of all)if(paw[i]>.5){
   const f=own(i),s=shift[f],x=P[i*3]+s[0],y=P[i*3+1]+s[1],z=P[i*3+2]+s[2],d=field(m,x,y,z)+m.tuck;
   if(d<=0)continue;const l=slope(x,y,z).length()||1;sum[f][0]-=v.x/l*d;sum[f][1]-=Math.min(0,v.y/l*d);sum[f][2]-=v.z/l*d;sum[f][3]++;
  }
  sum.forEach((q,f)=>{if(q[3])for(let k=0;k<3;k++)shift[f][k]+=q[k]/q[3]*.6});
 }
 for(const i of all){
  const o=i*3,free=1-Math.min(1,keep[i]);if(free<=0)continue;
  const s=paw[i]>.5,l=(Math.hypot(N[o],N[o+1],N[o+2])||1)*turned,far=slope(P[o],P[o+1],P[o+2]).length()||1;
  // 겉을 향한 살갗만 부풀린다. 다리 사이처럼 안쪽을 향한 살은 그대로 두어 속에 묻힌다
  face[i]=s?1:ramp(-.35,.35,(v.x*N[o]+v.y*N[o+1]+v.z*N[o+2])/l/far);
  if(s){for(let k=0;k<3;k++)D[o+k]=shift[own(i)][k];D[o+1]=Math.max(D[o+1],m.floor-P[o+1]);continue}
  const h=m.hem,fall=h.drop*(1-ramp(h.low,h.top,P[o+1]))*(1-ramp(h.back,h.ahead,P[o+2]))*free,from=Math.max(m.floor,P[o+1]-fall),p=[P[o],from,P[o+2]];
  for(let k=0;k<12;k++){
   const d=field(m,p[0],p[1],p[2]);if(d>=0)break;
   const a=Math.max(.35,slope(p[0],p[1],p[2]).length());p[0]-=v.x/a*d/a;p[1]-=v.y/a*d/a;p[2]-=v.z/a*d/a;
  }
  for(let k=0;k<3;k++)D[o+k]=(p[k]-(k===1?from:P[o+k]))*face[i]*free;
  D[o+1]+=Math.min(0,from-P[o+1]);
  D[o+1]=Math.max(D[o+1],m.floor-P[o+1]);
 }
 // 옮긴 양을 이웃과 고르게 나눈다
 for(let pass=0;pass<m.smooth;pass++){
  const src=D.slice();
  for(const i of all)if(near[i].size&&keep[i]<1&&paw[i]<=.5)for(let k=0;k<3;k++){let s=0;for(const j of near[i])s+=src[j*3+k];D[i*3+k]=src[i*3+k]*.45+s/near[i].size*.55}
 }
 // 부푼 곳의 겉면을 다리듯 펴고, 덩어리 안으로 꺼지면 다시 내민다
 const Q=new Float64Array(n*3),soft=new Float64Array(n);
 for(const i of all){for(let k=0;k<3;k++)Q[i*3+k]=P[i*3+k]+D[i*3+k];soft[i]=ramp(.0015,.007,Math.hypot(D[i*3],D[i*3+1],D[i*3+2]))*(1-Math.min(1,keep[i]*1.5))*(1-ramp(.2,.6,paw[i]))}
 for(let pass=0;pass<8;pass++){const src=soft.slice();for(const i of all)if(near[i].size){let a=0;for(const j of near[i])a+=src[j];soft[i]=Math.min(1-Math.min(1,keep[i]),(src[i]+a/near[i].size)/2)}}
 for(let pass=0;pass<m.iron;pass++){
  const src=Q.slice();
  for(const i of all){
   if(soft[i]<.01||!near[i].size)continue;const o=i*3;
   for(let k=0;k<3;k++){let s=0;for(const j of near[i])s+=src[j*3+k];Q[o+k]=src[o+k]+(s/near[i].size-src[o+k])*.5*soft[i]}
   const d=paw[i]<.3&&face[i]>.5?field(m,Q[o],Q[o+1],Q[o+2]):0;
   if(d<0){const a=Math.max(.35,slope(Q[o],Q[o+1],Q[o+2]).length()),w=.6*soft[i]*face[i]*d/a/a;Q[o]-=v.x*w;Q[o+1]-=v.y*w;Q[o+2]-=v.z*w}
   Q[o+1]=Math.max(Q[o+1],m.floor);
  }
 }
 // 쉬는 자세의 변화로 되돌리고 좌우를 맞춘다
 const half=new Float32Array(n*3),out=new Float32Array(n*3),CELL=.004,grid=new Map<string,number[]>(),cell=(x:number,y:number,z:number)=>[x,y,z].map(q=>Math.round(q/CELL)).join();
 for(const i of all){
  for(let k=0;k<3;k++)v.setComponent(k,Q[i*3+k]-P[i*3+k]);
  v.y=Math.max(v.y,m.floor-P[i*3+1]);v.applyMatrix3(back[i]).clampLength(0,m.max).toArray(half,i*3);
  const k=cell(pos.getX(i),pos.getY(i),pos.getZ(i));if(!grid.has(k))grid.set(k,[]);grid.get(k)!.push(i);
 }
 for(const i of all){
  const x=-pos.getX(i),y=pos.getY(i),z=pos.getZ(i);let other=i,best=CELL;
  for(const a of [-CELL,0,CELL])for(const b of [-CELL,0,CELL])for(const d of [-CELL,0,CELL])for(const j of grid.get(cell(x+a,y+b,z+d))??[]){const h=Math.hypot(pos.getX(j)-x,pos.getY(j)-y,pos.getZ(j)-z);if(h<best){best=h;other=j}}
  if(best===CELL)throw Error('좌우 짝이 없는 꼭짓점 '+i);
  out[i*3]=(half[i*3]-half[other*3])/2;for(let k=1;k<3;k++)out[i*3+k]=(half[i*3+k]+half[other*3+k])/2;
 }
 for(let i=0;i<n;i++)for(let k=0;k<3;k++)out[i*3+k]=out[weld[i]*3+k];
 return out;
}

/** 앱처럼 앉았다가 식빵을 구운 몸으로 빚는다. 몇 번을 돌려도 같은 결과가 나온다 */
export function bake(glb:Uint8Array,mold=MOLD){
 const old=Math.random;Math.random=seeded(1);
 try{return shape(glb,mold)}finally{Math.random=old}
}
function shape(glb:Uint8Array,mold:Mold){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),run=(t:number)=>{for(let k=0;k<t*120;k++)cat.update(1/120)};
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);run(1);
 if(!cat.sitDown('sit'))throw Error('앉기 실패');run(2.5);
 if(!cat.shiftRest('loaf'))throw Error('식빵 실패');run(5);
 cat.skel.root.updateMatrixWorld(true);
 const from=pelt(glb,cat.skel),mesh=new SkinnedMesh(from.geometry);mesh.skeleton=new Skeleton(from.skeleton.bones,from.skeleton.boneInverses);
 const at=cat.skel.bone('spine_02').getWorldPosition(new Vector3());
 return sculpt(cat,mesh,mold,room.heightAt(at.x,at.z));
}
