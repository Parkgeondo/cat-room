import {COAT_GLSL,pelt,hold} from './coats';
import * as T from 'three';
import type {ModelCat} from './modelCat';
import {shapeMouth} from './mouth';
import {thin} from './thin';
import {COATS,IRIS,frame,type Look} from './looks';
export const shapeNames=['HeadSize','Cheeks','EyeSize','EarSize','BodySize'] as const;
export const newShape=()=>shapeNames.map(()=>0);
/** 털 한 올의 굵기를 정하는 칸 수 (털 그림 한 변) */
const HAIRS=620;

/** 꼬리 뿌리를 고치는 자리 (앞뒤 z) 와, 거기서 등선을 올리는 높이와 옆과 아래로 굵히는 두께 (m) */
const ROOT=[[-.090,0,0],[-.104,.0025,0],[-.120,.0045,.002],[-.128,.006,.005],[-.136,.0063,.008],[-.144,.004,.010],[-.152,.0015,.010],[-.160,0,.0078],[-.168,-.001,.0058],[-.176,-.002,.0042],[-.184,-.0007,.0028],[-.200,0,.0008],[-.212,0,0]];
/**
 * 모델의 등선은 꼬리 바로 앞에서 꺼졌다가 꼬리에서 다시 솟고, 꼬리는 엉덩이에 막대를 꽂은 것처럼 갑자기 가늘게 시작한다.
 * 꺼진 등선을 채우고 뿌리를 굵혀 엉덩이에서 꼬리로 점점 가늘어지게 한다. 무늬는 aPaint 의 처음 자리로 그리므로 그대로다.
 */
function tailRoot(mesh:T.SkinnedMesh){
 const g=mesh.geometry,old=g.attributes.position,pos=old.clone() as T.BufferAttribute,nor=g.attributes.normal.clone() as T.BufferAttribute,fade=T.MathUtils.smoothstep,ix=g.index!;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),k=ROOT.findIndex(v=>v[0]<z);if(k<1)continue;
  const [a,b]=[ROOT[k-1],ROOT[k]],t=(a[0]-z)/(a[0]-b[0]),rise=T.MathUtils.lerp(a[1],b[1],t),wide=T.MathUtils.lerp(a[2],b[2],t);
  // 꼬리 가운데를 지나는 선에서 바깥쪽으로 민다. 넓적다리까지는 번지지 않는다
  const dy=y-.259+.42*Math.max(0,-.155-z),far=Math.hypot(x,dy)||1e-6,up=Math.max(0,dy/far),down=Math.max(0,-dy/far),near=1-fade(far,.035-.012*down,.07-.014*down);
  // 꼬리 밑의 오목한 구석은 뒤로도 밀어 둥글게 메운다
  pos.setXYZ(i,x+x/far*wide*near,y+(dy/far*wide*(1-up)+rise*up)*near,z-.0045*down*near*fade(-z,.132,.149)*(1-fade(-z,.149,.200)));
 }
 // 옮긴 살갗에 맞게 면 방향을 돌린다. 그림의 이음매에서 갈라지지 않게 같은 자리의 점은 함께 센다
 const seat=new Map<string,number>(),one=new Int32Array(pos.count),turn=new Float32Array(pos.count*3),A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3();
 for(let i=0;i<pos.count;i++){const key=[old.getX(i),old.getY(i),old.getZ(i)].map(v=>Math.round(v*1e6)).join();if(!seat.has(key))seat.set(key,i);one[i]=seat.get(key)!}
 const add=(from:T.BufferAttribute|T.InterleavedBufferAttribute)=>{
  const sum=new Float32Array(pos.count*3);
  for(let t=0;t<ix.count;t+=3){
   const q=[0,1,2].map(c=>ix.getX(t+c));if(q.every(i=>old.getZ(i)>-.08))continue;
   A.fromBufferAttribute(from,q[0]);B.fromBufferAttribute(from,q[1]).sub(A);C.fromBufferAttribute(from,q[2]).sub(A);B.cross(C);
   for(const i of q){const w=one[i]*3;sum[w]+=B.x;sum[w+1]+=B.y;sum[w+2]+=B.z}
  }
  return sum;
 },was=add(old),now=add(pos);
 for(let i=0;i<pos.count;i++){
  if(old.getZ(i)>-.085)continue;const w=one[i]*3;
  A.fromArray(was,w).normalize();B.fromArray(now,w).normalize().sub(A);C.fromBufferAttribute(nor,i).add(B).normalize();nor.setXYZ(i,C.x,C.y,C.z);
 }
 g.setAttribute('position',pos);g.setAttribute('normal',nor);
}

/**
 * 모델에 있던 살집 변형(BodySize)은 한쪽에 6mm 남짓이고 꼬리와 다리까지 굵어진다.
 * 살이 붙는 배와 옆구리, 엉덩이, 목덜미만 살갗의 바깥쪽으로 부풀게 다시 만든다. 1 이면 통통하고 음수면 홀쭉하다.
 */
function flesh(mesh:T.SkinnedMesh){
 const g=mesh.geometry,pos=g.attributes.position,nor=g.attributes.normal,fade=T.MathUtils.smoothstep,to=g.morphAttributes.position![mesh.morphTargetDictionary!.BodySize] as T.BufferAttribute;
 // 그림의 이음매에서 갈라지지 않게, 같은 자리의 점은 하나로 보고 함께 옮긴다
 const seat=new Map<string,number>(),one=new Int32Array(pos.count),sum=new Float32Array(pos.count*3);
 for(let i=0;i<pos.count;i++){
  const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(v=>Math.round(v*1e6)).join();if(!seat.has(key))seat.set(key,i);
  one[i]=seat.get(key)!;for(let c=0;c<3;c++)sum[one[i]*3+c]+=nor.getComponent(i,c)
 }
 const n=new T.Vector3();let by=new Float32Array(pos.count*3);
 for(let i=0;i<pos.count;i++){
  if(one[i]!==i)continue;
  const x=Math.abs(pos.getX(i)),y=pos.getY(i),z=pos.getZ(i);n.fromArray(sum,i*3).normalize();
  // 몸통이면 1. 다리로 내려가거나 꼬리와 머리로 가면 0. 두 뒷다리 사이의 오목한 곳은 부풀리면 살이 겹치므로 뺀다
  const cleft=1-(1-fade(z,-.12,-.07))*(1-fade(x,.018,.045))*(1-fade(y,.2,.25));
  const trunk=cleft*fade(z,-.165,-.115)*(1-fade(z+.4*(y-.27),.035,.135))*fade(y,.105,.185),nape=.28*fade(y,.2,.25)*(1-fade(y,.27,.30))*fade(z,.08,.13)*(1-fade(z,.17,.2));
  const low=1-fade(y,.19,.27),fat=.026*trunk*(1-.62*Math.max(0,n.y))+.019*nape,sag=.011*trunk*low*Math.max(0,-n.y)*(1-fade(x,.03,.07));
  by[i*3]=n.x*fat;by[i*3+1]=n.y*fat-sag;by[i*3+2]=n.z*fat*.6
 }
 // 오목한 곳에서 살이 서로 뚫지 않게 이웃한 점끼리 고르게 한다
 const ix=g.index!;
 for(let pass=0;pass<12;pass++){
  const to=new Float32Array(by.length),count=new Uint16Array(pos.count);
  for(let t=0;t<ix.count;t+=3)for(let c=0;c<3;c++){
   const a=one[ix.getX(t+c)],b=one[ix.getX(t+(c+1)%3)];
   for(let k=0;k<3;k++){to[a*3+k]+=by[b*3+k];to[b*3+k]+=by[a*3+k]}count[a]++;count[b]++
  }
  for(let i=0;i<pos.count;i++)if(count[i])for(let k=0;k<3;k++)to[i*3+k]=.35*by[i*3+k]+.65*to[i*3+k]/count[i];
  by=to
 }
 for(let i=0;i<pos.count;i++)to.setXYZ(i,by[one[i]*3],by[one[i]*3+1],by[one[i]*3+2])
}

/**
 * 엎드린 살갗(Fold)에서 발과 다리 끝이 옮겨 가는 몫을 Tuck 으로 떼어 낸다. Fold 는 다 접힌 다리에 맞춰 빚은 것이라,
 * 발이 아직 바닥을 딛고 있을 때 섞이면 발이 엉뚱한 쪽으로 밀리며 구겨진다. Tuck 은 다리가 다 접힌 뒤에 넣는다.
 */
export function splitFold(mesh:T.SkinnedMesh){
 const g=mesh.geometry,k=mesh.morphTargetDictionary!,joint=g.attributes.skinIndex,weight=g.attributes.skinWeight,from=g.morphAttributes.position![k.Fold],pos=g.attributes.position,count=pos.count;
 const limb=mesh.skeleton.bones.map(b=>/^(forearm|hand|fingers|shin|foot|toes)/.test(b.name)),seat=new Map<string,number>(),one=new Int32Array(count);let part=new Float32Array(count);
 for(let i=0;i<count;i++){
  const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(v=>Math.round(v*1e6)).join();if(!seat.has(key))seat.set(key,i);one[i]=seat.get(key)!;
  for(let c=0;c<4;c++)if(limb[joint.getComponent(i,c)])part[i]+=weight.getComponent(i,c);
 }
 // 몸과 다리의 경계에서 살이 꺾이지 않게 이웃한 점끼리 고르게 나눈다
 const ix=g.index!;
 for(let pass=0;pass<10;pass++){
  const sum=new Float32Array(count),n=new Uint16Array(count);
  for(let t=0;t<ix.count;t+=3)for(let c=0;c<3;c++){const a=one[ix.getX(t+c)],b=one[ix.getX(t+(c+1)%3)];sum[a]+=part[b];sum[b]+=part[a];n[a]++;n[b]++}
  part=sum.map((v,i)=>n[i]?.35*part[i]+.65*v/n[i]:part[i]);
 }
 const body=new Float32Array(count*3),tuck=new Float32Array(count*3);
 for(let i=0;i<count;i++)for(let c=0;c<3;c++){const d=from.getComponent(i,c);tuck[i*3+c]=d*part[one[i]];body[i*3+c]=d-tuck[i*3+c]}
 // 모델의 다른 변형은 그대로 두고 새 목록으로 바꿔 끼운다
 const all=g.morphAttributes.position!.slice();all[k.Fold]=new T.BufferAttribute(body,3);k.Tuck=all.push(new T.BufferAttribute(tuck,3))-1;
 g.morphAttributes.position=all;mesh.morphTargetInfluences!.push(0);
}

// 앉거나 눈을 감는 자세 변형에는 위치만 들어 있다. 면 방향의 변화를 계산해 넣어 빛과 털이 돌아간 살갗을 따라가게 한다.
function morphNormals(g:T.BufferGeometry){
 const pos=g.attributes.position,ix=g.index!,count=pos.count,keys=new Map<string,number>(),weld=new Int32Array(count);
 for(let i=0;i<count;i++){
  const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(v=>Math.round(v*1e6)).join();
  if(!keys.has(key))keys.set(key,i);
  weld[i]=keys.get(key)!;
 }
 const face=(d?:T.BufferAttribute|T.InterleavedBufferAttribute)=>{
  const p=new Float32Array(count*3),n=new Float32Array(count*3);
  for(let i=0;i<count;i++)for(let c=0;c<3;c++)p[i*3+c]=pos.getComponent(i,c)+(d?d.getComponent(i,c):0);
  for(let t=0;t<ix.count;t+=3){
   const a=ix.getX(t)*3,b=ix.getX(t+1)*3,c=ix.getX(t+2)*3;
   const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
   const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
   for(const i of [a,b,c]){const w=weld[i/3]*3;n[w]+=x;n[w+1]+=y;n[w+2]+=z}
  }
  for(let i=0;i<count;i++){const l=Math.hypot(n[i*3],n[i*3+1],n[i*3+2])||1;for(let c=0;c<3;c++)n[i*3+c]/=l}
  return n;
 };
 const still=face();
 g.morphAttributes.normal=g.morphAttributes.position!.map(d=>{
  const n=face(d as T.BufferAttribute),out=new Float32Array(count*3);
  for(let i=0;i<count;i++)for(let c=0;c<3;c++)out[i*3+c]=n[weld[i]*3+c]-still[weld[i]*3+c];
  return new T.BufferAttribute(out,3);
 });
}

// 몸을 따라 움직이는 짧은 털. 본체의 관절 가중치와 셰이프 키를 그대로 쓰고, 겹마다 점무늬를 좁혀 털 한 올로 보이게 한다.
function coat(mesh:T.SkinnedMesh,m:T.MeshLambertMaterial,eyes:T.Vector3[],pile:{value:number}){
 const src=mesh.geometry,at=src.attributes;
 morphNormals(src);
 const n=new T.Vector3(),p=new T.Vector3(),d=new T.Vector3();
 const comb=new Float32Array(at.position.count*4),fade=T.MathUtils.smoothstep;
 for(let i=0;i<at.position.count;i++){
  p.fromBufferAttribute(at.aPaint as T.BufferAttribute,i);n.fromBufferAttribute(at.normal as T.BufferAttribute,i).normalize();
  const x=Math.abs(p.x),head=fade(p.y,.24,.29)*fade(p.z,.15,.2),ear=head*fade(p.y,.35,.365);
  // 빗은 방향: 얼굴은 코에서 바깥으로, 몸은 뒤쪽 아래로, 다리는 아래로, 꼬리는 끝으로
  if(p.y>.272&&p.z>.177)d.set(14*p.x,p.y>.352?1:(p.y-.323)*30,-.95);
  else if(p.z<-.164)d.set(.12*Math.sign(p.x),-.5,-1);
  else if(p.y<.14)d.set(.05*Math.sign(p.x),-1,-.3);
  else d.set(.22*p.x,-.65,p.z>.136?-.24:-1);
  d.addScaledVector(n,-d.dot(n)).normalize();
  let len=T.MathUtils.lerp(.0125,.0062,head);
  len=T.MathUtils.lerp(len,.0024,ear);
  if(p.z<-.164)len=.0135;
  len*=T.MathUtils.lerp(.34,1,fade(p.y,.018,.09))*fade(p.y,.001,.008);
  // 눈, 코, 입 둘레는 털을 짧게 줄인다
  for(const e of eyes)len*=fade(Math.hypot((at.position.getX(i)-e.x)*.84,at.position.getY(i)-e.y)+(p.z<.22?1:0),.0135,.03);
  if(p.z>.262)len*=fade(Math.hypot(x,(p.y-.303)*1.1),.008,.024)*.8;
  if(x<.022&&p.z>.255)len*=T.MathUtils.lerp(fade(Math.abs(p.y-.2875),.0025,.012),1,fade(x,.014,.022));
  if(at.aMouth?.getX(i))len=0;
  comb.set([d.x,d.y,d.z,len],i*4);
 }
 // 털끝이 옮겨 간 만큼 털 그림의 어디를 봐야 하는지 (그림은 몸에 붙어 있어야 줄무늬와 털결이 뭉개지지 않는다)
 const slide=new Float32Array(at.position.count*3),ix=src.index!,uv=at.uv,q=[0,0,0],e1=new T.Vector3(),e2=new T.Vector3();
 for(let t=0;t<ix.count;t+=3){
  for(let c=0;c<3;c++)q[c]=ix.getX(t+c);
  p.fromBufferAttribute(at.position as T.BufferAttribute,q[0]);
  e1.fromBufferAttribute(at.position as T.BufferAttribute,q[1]).sub(p);e2.fromBufferAttribute(at.position as T.BufferAttribute,q[2]).sub(p);
  const a=e1.dot(e1),b=e1.dot(e2),c2=e2.dot(e2),det=a*c2-b*b;
  if(det<1e-16)continue;
  const u1=uv.getX(q[1])-uv.getX(q[0]),v1=uv.getY(q[1])-uv.getY(q[0]),u2=uv.getX(q[2])-uv.getX(q[0]),v2=uv.getY(q[2])-uv.getY(q[0]),w=Math.sqrt(det);
  for(const i of q){
   d.fromArray(comb,i*4);const m1=d.dot(e1),m2=d.dot(e2),r=(m1*c2-m2*b)/det,k=(m2*a-m1*b)/det;
   slide[i*3]+=(r*u1+k*u2)*w;slide[i*3+1]+=(r*v1+k*v2)*w;slide[i*3+2]+=w;
  }
 }
 // 털 그림은 여러 조각으로 나뉘어 있다. 조각 밖을 보면 얼룩이 생기므로, 그 조각 안에 머무는 만큼만 옮긴다
 const SIZE=512,part=new Int32Array(at.position.count).map((_,i)=>i),map=new Int32Array(SIZE*SIZE).fill(-1);
 const root=(i:number)=>{while(part[i]!==i)i=part[i]=part[part[i]];return i};
 for(let t=0;t<ix.count;t+=3)for(let c=1;c<3;c++)part[root(ix.getX(t+c))]=root(ix.getX(t));
 for(let t=0;t<ix.count;t+=3){
  const [i,j,l]=[0,1,2].map(c=>ix.getX(t+c)),id=root(i);
  const ax=uv.getX(i)*SIZE,ay=uv.getY(i)*SIZE,bx=uv.getX(j)*SIZE-ax,by=uv.getY(j)*SIZE-ay,cx=uv.getX(l)*SIZE-ax,cy=uv.getY(l)*SIZE-ay,det=bx*cy-cx*by;
  if(Math.abs(det)<1e-9)continue;
  for(let y=Math.max(0,Math.floor(ay+Math.min(0,by,cy)));y<=Math.min(SIZE-1,ay+Math.max(0,by,cy));y++)
   for(let x=Math.max(0,Math.floor(ax+Math.min(0,bx,cx)));x<=Math.min(SIZE-1,ax+Math.max(0,bx,cx));x++){
    const px=x+.5-ax,py=y+.5-ay,r=(px*cy-cx*py)/det,k=(bx*py-px*by)/det;
    if(r>=-.01&&k>=-.01&&r+k<=1.01)map[y*SIZE+x]=id;
   }
 }
 const shift=new Float32Array(at.position.count*2),stay=new Float32Array(at.position.count),seam=new Map<string,number>();
 for(let i=0;i<at.position.count;i++){
  if(!slide[i*3+2])continue;
  const id=root(i),du=slide[i*3]/slide[i*3+2]*comb[i*4+3],dv=slide[i*3+1]/slide[i*3+2]*comb[i*4+3];
  let keep=0;
  for(let k=1;k<=8;k++){
   const x=Math.floor((uv.getX(i)+du*(k+1)/8)*SIZE),y=Math.floor((uv.getY(i)+dv*(k+1)/8)*SIZE);
   if(x<0||y<0||x>=SIZE||y>=SIZE||map[y*SIZE+x]!==id)break;
   keep=k/8;
  }
  shift[i*2]=du;shift[i*2+1]=dv;stay[i]=keep;
 }
 // 조각이 맞닿는 이음매에서는 옮기지 않고, 거기서 멀어지며 서서히 늘린다 (이음매가 어긋나 보이지 않게)
 for(let i=0;i<at.position.count;i++){
  const key=[at.position.getX(i),at.position.getY(i),at.position.getZ(i)].map(v=>Math.round(v*1e6)).join(),j=seam.get(key);
  if(j===undefined)seam.set(key,i);else stay[i]=stay[j]=0;
 }
 for(let pass=0;pass<6;pass++){
  const near=new Float32Array(at.position.count).fill(1);
  for(let t=0;t<ix.count;t+=3){
   const i=ix.getX(t),j=ix.getX(t+1),l=ix.getX(t+2),low=Math.min(stay[i],stay[j],stay[l]);
   for(const c of [i,j,l])near[c]=Math.min(near[c],low);
  }
  for(let i=0;i<at.position.count;i++)stay[i]=Math.min(stay[i],near[i]+.17);
 }
 for(let i=0;i<at.position.count;i++){shift[i*2]*=stay[i];shift[i*2+1]*=stay[i]}
 const g=new T.InstancedBufferGeometry();
 g.setIndex(src.index);
 for(const name of ['position','normal','skinIndex','skinWeight','uv','aMouth','aPaint'])g.setAttribute(name,at[name]);
 g.setAttribute('aComb',new T.BufferAttribute(comb,4));g.setAttribute('aShift',new T.BufferAttribute(shift,2));
 g.morphTargetsRelative=true;g.morphAttributes.position=src.morphAttributes.position;g.morphAttributes.normal=src.morphAttributes.normal;
 g.instanceCount=pile.value;
 const down=new T.MeshLambertMaterial({map:m.map,color:m.color});
 down.name='CAT_Coat';down.userData=m.userData;down.defines={...m.defines,COAT:''};
 down.alphaToCoverage=true;
 // 털 사이는 화면 점을 나눠 비운다. 그 투명도가 화면에 남으면 웹페이지 바탕색이 털에 비치므로 색만 쓰고 투명도는 그대로 둔다
 down.blending=T.CustomBlending;down.blendSrc=T.OneFactor;down.blendDst=T.ZeroFactor;down.blendSrcAlpha=T.ZeroFactor;down.blendDstAlpha=T.OneFactor;
 down.onBeforeCompile=(shader,r)=>{
  m.onBeforeCompile(shader,r);shader.uniforms.uPile=pile;
  // 털끝 겹부터 그리면 그 뒤에 가려진 안쪽 겹과 살갗은 셈하지 않고 건너뛴다
  shader.vertexShader='attribute vec4 aComb;attribute vec2 aShift;varying float vH;varying vec3 vComb;varying vec2 vRoot;varying float vLong;uniform float uPile;\n'+shader.vertexShader
   .replace('#include <morphnormal_vertex>','#include <morphnormal_vertex>\n vec3 furN=normalize(objectNormal),lay=aComb.xyz-furN*dot(furN,aComb.xyz);vLong=aComb.w;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\n vH=(uPile-float(gl_InstanceID))/uPile;transformed+=(furN*(.42*vH)+lay*(.92*vH))*aComb.w;vRoot=vMapUv;vMapUv+=aShift*vH;')
   // 자세 변형으로 면이 돌아가면 겹이 살갗 밑에 묻혀 맨살이 보인다 → 깊이만 털 길이만큼 앞으로 당긴다
   .replace('#include <project_vertex>','#include <project_vertex>\n {vec4 near=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+aComb.w*.12,1.);gl_Position.z=near.z/near.w*gl_Position.w;}')
   .replace('#include <skinnormal_vertex>','#include <skinnormal_vertex>\n vComb=(modelViewMatrix*vec4((skinMatrix*vec4(furN*.42+lay,0.)).xyz,0.)).xyz;');
 };
 down.customProgramCacheKey=()=>m.customProgramCacheKey()+'-coat';
 const fur=new T.SkinnedMesh(g,down);
 fur.frustumCulled=false;fur.receiveShadow=true;fur.name='Hodu_Coat';fur.renderOrder=-1;
 fur.bind(mesh.skeleton,mesh.bindMatrix);fur.morphTargetInfluences=mesh.morphTargetInfluences;
 mesh.add(fur);
 const k=mesh.morphTargetDictionary!,shapes=['Fold','Seated','Tuck','BodySize'].map(n=>src.morphAttributes.position![k[n]]);
 // 동그랗게 말리는 꼬리와 접히는 다리, 굽는 등은 곧은 면이 길면 각진다. 그만큼 휘었을 때 점이 옮겨 가는 거리를 자세 하나로 쳐서, 길이를 따라 촘촘히 남긴다
 const bend=new Float32Array(at.position.count*3),turn=(d:number,r:number)=>d*d/(2*r);
 for(let i=0;i<at.position.count;i++){const y=at.position.getY(i),z=at.position.getZ(i);bend[i*3+1]=turn(Math.max(0,.2-y),.03);bend[i*3+2]=turn(z,.08)+turn(Math.max(0,-.14-z),.012)}
 shapes.push(new T.BufferAttribute(bend,3));
 return {fur,g,lighten:()=>thin(src,i=>comb[i*4+3],shapes).then(ix=>{if(ix)g.setIndex(new T.BufferAttribute(ix,1))})};
}

/** 눈 가운데 두 곳 (왼쪽, 오른쪽) */
function eyeCenters(model:ModelCat){
 const eye=model.meshes.find(m=>(m.material as T.Material).name==='CAT_Eye');
 const box=[new T.Box3(),new T.Box3()],p=new T.Vector3();
 if(eye)for(let i=0;i<eye.geometry.attributes.position.count;i++){p.fromBufferAttribute(eye.geometry.attributes.position as T.BufferAttribute,i);box[p.x>0?1:0].expandByPoint(p)}
 return eye?box.map(b=>b.getCenter(new T.Vector3())):[];
}

/**
 * 눈을 감을 때 눈알이 찌그러져 보이지 않게 한다. 눈알의 자리와 기울기는 모델에 있다.
 * 눈알은 눈꺼풀과 함께 납작하게 눌리므로, 옮겨 간 자리에 원래 있던 그림(홍채)과 면 방향(각막)을 보여
 * 눈꺼풀이 덮는 것처럼 보이게 한다. 감은 정도 0, .5, 1 에서 꼭 맞고 그 사이는 2차식이다.
 */
function seatEye(mesh:T.SkinnedMesh){
 const g=mesh.geometry,pos=g.attributes.position as T.BufferAttribute,k=mesh.morphTargetDictionary!.Blink;
 const lid=g.morphAttributes.position![k] as T.BufferAttribute,count=pos.count;
 const iris=(mesh.material as T.Material).name==='CAT_Eye';
 if(iris){
  const uv=g.attributes.uv as T.BufferAttribute,ix=g.index!,a=new Float32Array(count*2),b=new Float32Array(count*2);
  const find=(x:number,y:number,side:boolean)=>{
   let best=-1e9,u=0,v=0;
   for(let t=0;t<ix.count;t+=3){
    const i=ix.getX(t),j=ix.getX(t+1),l=ix.getX(t+2),x0=pos.getX(i);
    if(x0>0!==side)continue;
    const y0=pos.getY(i),x1=pos.getX(j)-x0,y1=pos.getY(j)-y0,x2=pos.getX(l)-x0,y2=pos.getY(l)-y0,det=x1*y2-x2*y1;
    if(Math.abs(det)<1e-12)continue;
    const q=((x-x0)*y2-x2*(y-y0))/det,r=(x1*(y-y0)-(x-x0)*y1)/det,inside=Math.min(q,r,1-q-r);
    if(inside>best){best=inside;u=uv.getX(i)*(1-q-r)+uv.getX(j)*q+uv.getX(l)*r;v=uv.getY(i)*(1-q-r)+uv.getY(j)*q+uv.getY(l)*r;if(inside>=0)break}
   }
   return [u,v];
  };
  for(let i=0;i<count;i++){
   const x=pos.getX(i),y=pos.getY(i),dx=lid.getX(i),dy=lid.getY(i),half=find(x+dx*.5,y+dy*.5,x>0),full=find(x+dx,y+dy,x>0);
   for(let c=0;c<2;c++){
    const o=uv.getComponent(i,c),h1=half[c]-o,h2=full[c]-o;
    a[i*2+c]=4*h1-h2;b[i*2+c]=2*h2-4*h1;
   }
  }
  g.setAttribute('aLidA',new T.BufferAttribute(a,2));g.setAttribute('aLidB',new T.BufferAttribute(b,2));
 }else{
  // 각막은 반지름 약 15.7mm 공의 일부다
  const a=new Float32Array(count*2);
  for(let i=0;i<count;i++){a[i*2]=lid.getX(i)/.0157;a[i*2+1]=lid.getY(i)/.0157}
  g.setAttribute('aLidA',new T.BufferAttribute(a,2));
 }
 // 감을 때 눈알이 뒤로 꺼지면 옆에서 눈꺼풀 안쪽이 비어 보인다 → 눈꺼풀 바로 뒤에 머물게 한다
 for(let i=0;i<count;i++)lid.setZ(i,-.0038);
}

/**
 * 옆얼굴의 음영. 방의 빛이 부드러워 묻히는 볼의 입체를 살린다.
 * 볼과 목 사이의 골, 광대 밑, 관자놀이는 어둡고 광대, 볼살, 수염 볼록이는 밝다. 자리는 aPaint (mm)
 */
const FORM_GLSL=`
 float segAt(vec3 p,vec3 a,vec3 b){vec3 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
 float soft(float d,float r){return exp(-d*d/(r*r));}
 float formAt(vec3 p){
  if(p.z<150.||p.y<240.)return 0.;
  p.x=abs(p.x);
  float jaw=min(min(segAt(p,vec3(45.,334.,183.),vec3(48.,307.,188.)),segAt(p,vec3(48.,307.,188.),vec3(47.,291.,196.))),min(segAt(p,vec3(47.,291.,196.),vec3(38.,275.,218.)),segAt(p,vec3(38.,275.,218.),vec3(24.,268.,228.))));
  float under=min(segAt(p,vec3(42.,308.,257.),vec3(50.,306.,240.)),segAt(p,vec3(50.,306.,240.),vec3(51.,302.,226.)));
  float bone=min(segAt(p,vec3(49.,316.,254.),vec3(57.,319.,234.)),segAt(p,vec3(57.,319.,234.),vec3(58.,323.,216.)));
  float ruff=segAt(p,vec3(54.,314.,211.),vec3(48.,295.,209.)),temple=segAt(p,vec3(51.,346.,244.),vec3(56.,344.,222.));
  jaw+=30.*(1.-smoothstep(268.,292.,p.y));
  return -.42*soft(jaw,7.5)-.26*soft(jaw,17.)-.36*soft(under,7.)-.2*soft(temple,10.)+.3*soft(bone,7.5)+.36*soft(ruff,11.)+.2*soft(length(p-vec3(20.,300.,281.)),9.);
 }
`;

function fur(m:T.MeshLambertMaterial,kind:{value:number},skin:{value:T.Texture|null},gape:{value:number}){
 skin.value=m.map;
 const base=m.onBeforeCompile;
 m.userData.uRim.value=.18;
 m.customProgramCacheKey=()=>'hodu-fur';
 m.onBeforeCompile=(shader,r)=>{
  base.call(m,shader,r);
  shader.uniforms.uCoat=kind;shader.uniforms.uPelt=skin;shader.uniforms.uGape=gape;
  shader.vertexShader='attribute vec3 aMouth;attribute vec3 aPaint;varying vec3 vMouth;varying vec3 vHodu;varying float vFront;varying float vForm;\n'+FORM_GLSL+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHodu=aPaint*1000.;vMouth=aMouth;vFront=normal.z;vForm=formAt(vHodu);');
  shader.fragmentShader=`varying vec3 vMouth;varying vec3 vHodu;varying float vFront;varying float vForm;uniform vec3 uSH[9];uniform int uCoat;uniform sampler2D uPelt;uniform float uGape;
   // 입술이 갈라지는 높이. 모델이 처음 빚어진 자리에서 잰 것이다
   float lipAt(float x){x=min(x,17.);return 286.5+.1*x+.0075*x*x;}
   // 다문 입의 선. m 은 입안에 든 정도, 윗입술 가장자리까지의 거리, 윗입술인지다 (mouth.ts).
   // 윗입술은 말려 들어간 밑면까지, 아랫입술은 맞닿은 데만 짙고, 입꼬리로 갈수록 가늘어진다
   float lipLine(vec3 p,vec3 m){
    float x=abs(p.x),up=smoothstep(.3,.7,m.z),w=mix(1.,.75,smoothstep(9.,18.,x));
    float rim=1.-smoothstep(mix(.5,1.7,up)*w,mix(1.7,3.1,up)*w,m.y);
    return max(rim,smoothstep(mix(.6,.25,up),mix(.95,.6,up),m.x))*(1.-smoothstep(15.,20.,x))*smoothstep(250.,260.,p.z);
   }
   // 눈구멍 가장자리까지의 거리. 바깥이 + (mm)
   float eyeAt(vec3 p){
    vec2 q=mat2(.984,-.179,.179,.984)*vec2(abs(p.x)-25.33,p.y-325.96);float k=length(q/vec2(11.63,7.07));
    return p.z<236.?99.:(k-1.)*length(q)/max(k,.01);
   }
   // 콧등은 위가 넓고 아래로 좁아지는 둥근 세모다. 안쪽이 + (mm)
   float noseAt(vec3 p){
    float x=abs(p.x),a=(.9+7.9*pow(clamp((p.y-294.2)/10.,0.,1.),.92)-x)*.8,b=309.2-.018*x*x-p.y,k=clamp(.5+.25*(b-a),0.,1.);
    return min(mix(b,a,k)-k*(1.-k)*2.,p.y-294.)-step(p.z,274.)*99.;
   }
   // 발바닥 젤리의 가장자리까지의 거리. 안쪽이 + (mm). 큰 젤리는 앞이 좁고 뒤가 세 갈래로 둥글고, 그 앞에 발가락 젤리 넷이 부채꼴로 놓인다
   float beanAt(vec3 p){
    if(p.y>13.)return -9.;
    vec2 q=p.z>0.?vec2(abs(p.x)-30.-.25*(p.z-145.),p.z-144.):vec2(abs(p.x)-41.-.2*(p.z+70.),p.z+70.);
    float a=5.7-length(q-vec2(0.,-1.6)),b=4.5-length(vec2(abs(q.x)-5.1,q.y+5.4)),k=clamp(.5+.5*(b-a)/3.2,0.,1.),d=max(mix(a,b,k)+3.2*k*(1.-k),3.5-length(q-vec2(0.,-6.5)));
    float side=step(6.9,abs(q.x)),tilt=mix(.12,.38,side);vec2 t=vec2(abs(q.x),q.y)-mix(vec2(3.75,10.6),vec2(10.4,5.),side);
    t=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*t;
    return max(d,(1.-length(t/vec2(2.95,4.)))*3.1);
   }
   // 콧등을 칠한다. 테두리와 콧구멍은 짙다
   vec3 paintNose(vec3 alb,vec3 skin,vec3 p){
    float d=noseAt(p),x=abs(p.x);vec2 h=mat2(.88,-.47,.47,.88)*vec2(x-5.9,p.y-301.2);
    vec3 c=skin*(.84+.30*smoothstep(296.,308.,p.y)-.16*(1.-smoothstep(.1,.9,x))*(1.-smoothstep(299.,303.,p.y)));
    // 옆선은 짙고, 위쪽은 콧등의 털로 스며든다
    c=mix(c,skin*vec3(.36,.30,.31),.60*(1.-smoothstep(.0,1.9,d))*(1.-smoothstep(305.,308.5,p.y)));
    c=mix(c,skin*vec3(.10,.07,.08),.92*(1.-smoothstep(.45,1.2,length(h/vec2(2.7,1.)))));
    return mix(alb,c,smoothstep(-.5,mix(.6,2.2,smoothstep(304.,309.,p.y)),d));
   }
${COAT_GLSL}   #ifdef COAT
   varying float vH;varying vec3 vComb;varying vec2 vRoot;varying float vLong;
   #endif
`+shader.fragmentShader.replace('vec3 sN = normalize( normal );',`
   // 이웃한 점과의 차이로 고르는 흐린 그림은 점을 버리기 전에 읽어 둔다
   vec3 blur=texture2D(map,vMapUv,3.2).rgb;
   vec3 pelt=texture2D(uPelt,vMapUv).rgb;
   #ifdef COAT
   // 털 사이의 빈 점은 그림자와 빛과 무늬를 셈하기 전에 버린다
   vec2 g=vRoot*${HAIRS}.,cell=floor(g),r2=fract(sin(vec2(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3))))*43758.5453);
   vec2 f=fract(g)-.5-(r2-.5)*.55;
   float tall=.5+.5*fract(r2.x*7.31+r2.y*3.17),wide=mix(.66,.10,vH/tall);
   float cover=vH>tall?0.:1.-smoothstep(wide-.16,wide+.1,length(f));
   float span=max(fwidth(g.x),fwidth(g.y)),thin=smoothstep(.3,.9,span);
   cover=mix(cover,1.-smoothstep(.45,1.,vH),thin*.8);
   // 눈 둘레, 코, 입처럼 털이 없는 곳은 털 겹이 살갗과 같은 자리에 겹쳐 얼룩지므로 그리지 않는다
   if(vLong<.0004)discard;
   // 털이 없어지는 가장자리에서는 털의 빛과 결을 거두어 살갗과 이어지게 한다. 그러지 않으면 겹이 끝나는 곳에 금이 보인다
   float downy=smoothstep(.0004,.0035,vLong);
   // 얼굴의 아주 짧은 털은 올 사이가 금처럼 갈라져 보이지 않게 채운다
   cover=mix(1.,cover,smoothstep(.0022,.0075,vLong));
   if(cover<.06)discard;
   #endif
   vec3 p=vHodu;float bean=beanAt(p);
   #ifdef COAT
   // 젤리에는 털이 없고, 둘레의 털만 가장자리를 살짝 덮는다
   if(bean>.5*r2.y)discard;
   #endif
   vec3 sN = normalize( normal );`).replace('vec3 col = alb * Lt;',`
   float face=smoothstep(244.,295.,p.y)*smoothstep(166.,226.,p.z);
   vec2 q=vec2(p.x,p.y-315.);
   vec2 hair=mix(mix(vec2(p.z-.3*p.y+.8*p.x,p.y+.3*p.z),vec2(p.y-.62*p.z+.8*p.x,p.z+.62*p.y),smoothstep(125.,160.,p.y)),vec2(atan(q.y,q.x)*37.,length(q)-.35*p.z),face);
   // 털 여러 올이 모인 다발. 무늬의 가장자리가 이 결을 따라 갈라진다
   float tuft=.62*vnoise(hair*vec2(.92,.13))+.38*vnoise(hair*vec2(2.3,.22)+5.);
   float fibers=vnoise(hair*vec2(2.12,.34))+.55*vnoise(hair*vec2(4.07,.69));
   float orange=smoothstep(.025,.26,alb.r-alb.b);
   vec3 raw=alb;
   // 그림의 주황 털과 흰 털을 가른다
   float warm=smoothstep(.023,.19,raw.r-raw.b),white=(1.-warm)*smoothstep(.16,.46,raw.b),shade=dot(raw,vec3(.35,.45,.2));
   float side=abs(p.x),skull=smoothstep(236.,262.,p.y)*smoothstep(140.,176.,p.z),tail=1.-smoothstep(-182.,-160.,p.z);
   vec4 tick=vec4(1.,1.,1.,0.);float root=1.;
   if(uCoat!=0&&uCoat!=3){
    // 무늬는 그림에 있다. 밝은 털은 한 올이 짙고 옅은 띠로 나뉘고, 줄무늬의 짙은 털과 흰 털은 끝까지 한 색이다
    alb=pelt;float lit=dot(alb,vec3(.35,.45,.2));
    tick=vec4(vec3(.46,.40,.34),.75*smoothstep(.03,.16,lit)*(1.-smoothstep(.38,.6,lit)));root=.80;
   }else if(uCoat==3){
    // 생닭: 털 없는 살갗
    alb=pelt*(.95+.08*vnoise(p.xy*.9+p.z*.7));
    // 눈 둘레의 짙은 테
    alb*=mix(1.,.45,(1.-smoothstep(.012,.06,shade))*skull*smoothstep(225.,245.,p.z));
   }else{
   alb=pow(max(alb,vec3(.00005)),vec3(.86,.84,.83))*vec3(1.15,1.09,1.02);
   alb+=vec3(.066,.035,.012)*orange;
   // 옆구리와 다리에 주황 털의 옅은 줄무늬를 더하고, 줄 사이의 털은 끝이 짙다
   float w1=fNoise(p*.021+vec3(5.,0.,0.)),w2=fNoise(p*.062+9.),stripe=ribBars(p,w1,w2,tuft,tail,skull)*(1.-white);
   alb*=mix(vec3(1.),vec3(.70,.55,.42),.62*stripe);tick=vec4(.62,.46,.30,.8*orange*(1.-white)*(1.-stripe)*(1.-.5*skull));root=.80;
   float pale=smoothstep(.29,.72,alb.b);
   alb=mix(alb,alb*vec3(1.06,1.,.98),pale);
   float muzzle=length(vec2((abs(p.x)-15.)/20.,(p.y-293.)/14.));
   alb=mix(alb,vec3(1.,.84,.64),.50*(1.-smoothstep(.28,1.16,muzzle))*smoothstep(263.,278.,p.z));
   float crease=lipLine(p,vMouth);
   float cupid=(1.-smoothstep(.20,.94,abs(p.x)))*smoothstep(287.,289.,p.y)*(1.-smoothstep(296.,302.,p.y))*smoothstep(269.,274.,p.z);
   // 턱은 희고, 아랫입술 가운데는 분홍빛이 돈다
   float below=lipAt(side)-p.y,chin=smoothstep(-.2,.9,below)*(1.-smoothstep(11.,18.,side))*smoothstep(258.,268.,p.y)*smoothstep(240.,256.,p.z);
   alb=mix(alb,vec3(.86,.74,.60)*(.72+.5*smoothstep(.05,.6,shade)),.8*chin);
   alb=mix(alb,vec3(.40,.17,.14),.55*smoothstep(.2,.9,below)*(1.-smoothstep(1.2,3.2,below))*(1.-smoothstep(4.,10.,side))*smoothstep(263.,271.,p.z));
   alb=mix(alb,vec3(.089,.027,.014),max(crease*.88,cupid*.62));
   // 그림에 번져 있는 코 둘레의 얼룩을 밝은 털빛으로 덮고 그 위에 코를 칠한다
   alb=mix(alb,vec3(.66,.36,.19),.7*(1.-smoothstep(1.,5.5,-noseAt(p)))*smoothstep(2.,4.,side)*(1.-smoothstep(306.,310.,p.y))*smoothstep(274.,278.,p.z));
   alb=paintNose(alb,vec3(.56,.228,.180),p);
   }
   // 눈의 짙은 테. 눈을 감으면 이 테가 감긴 선이 된다
   alb=mix(alb,uCoat==0?vec3(.034,.015,.008):(uCoat==2||uCoat==5)?vec3(.012,.011,.012):uCoat==3?vec3(.20,.085,.07):vec3(.035,.026,.020),.92*(1.-smoothstep(.2,(uCoat==0||uCoat==3)?1.1:2.1,eyeAt(p))));
   if(uCoat!=0){
    float line2=lipLine(p,vMouth);
    float split=(1.-smoothstep(.20,.94,side))*smoothstep(287.,289.,p.y)*(1.-smoothstep(296.,302.,p.y))*smoothstep(269.,274.,p.z);
    alb=mix(alb,min(alb*.6,vec3(.07,.026,.018)),max(line2*.8,split*.6));
    if(uCoat==1||uCoat==7)alb=mix(alb,uCoat==1?vec3(.62,.55,.46):vec3(.62,.60,.57),.75*(1.-smoothstep(1.,6.,-noseAt(p)))*smoothstep(2.,4.,side)*(1.-smoothstep(304.,309.,p.y))*smoothstep(274.,278.,p.z));
    alb=paintNose(alb,uCoat==2?vec3(.050,.037,.039):uCoat==3?vec3(.60,.25,.22):uCoat==4?vec3(.62,.27,.23):uCoat==5?mix(vec3(.060,.042,.042),vec3(.50,.20,.165),smoothstep(-1.,1.,p.x+5.*(vnoise(p.xy*.35)-.5))):uCoat==6?vec3(.070,.046,.042):vec3(.42,.175,.145),p);
   }
   // 발바닥: 그림에 갈색으로 뭉개진 젤리를 둘레의 털빛으로 덮고 그 위에 젤리를 그린다
   float jelly=smoothstep(-.35,.35,bean);
   if(p.y<18.){
    vec3 furry[8]=vec3[8](vec3(.82,.68,.52),vec3(.34,.28,.22),vec3(.78,.74,.68),vec3(.66,.38,.30),vec3(.78,.70,.60),vec3(.12,.07,.045),vec3(.16,.10,.075),vec3(.45,.43,.41));
    vec3 pads[8]=vec3[8](vec3(.80,.34,.30),vec3(.34,.15,.135),vec3(.78,.34,.32),vec3(.78,.32,.29),vec3(.78,.34,.31),vec3(.24,.10,.095),vec3(.38,.18,.185),vec3(.24,.12,.125));
    vec3 pad=pads[uCoat];
    // 삼색이와 칡은 젤리도 분홍과 검정이 섞인다
    if(uCoat==4||uCoat==5)pad=mix(vec3(.78,.34,.31),vec3(.10,.055,.055),smoothstep(-.08,.08,vnoise(p.xz*.13+vec2(p.x>0.?3.:9.,p.z>0.?5.:1.))-(uCoat==4?.62:.42)));
    alb=mix(alb,furry[uCoat]*(.86+.18*fibers),1.-smoothstep(uCoat==0?7.:3.,uCoat==0?17.:10.,p.y));
    alb=mix(alb,pad*mix(vec3(.62,.52,.52),vec3(1.),smoothstep(0.,1.5,bean))*(.97+.06*vnoise(p.xz*2.2)),jelly);
   }
   // 사진 털결을 조금 더 또렷하게
   float lum=dot(blur,vec3(.4,.4,.2));
   // 그림 조각 가장자리는 검은 바탕이 섞이므로 보정하지 않는다
   if(uCoat!=3)alb*=(1.+clamp(.7*dot(diffuseColor.rgb-blur,vec3(.4,.4,.2))/max(lum,.05),-.22,.22)*smoothstep(.1,.2,lum)*(uCoat==0?1.:0.))*(.95+.06*fibers);
   // 털이 없으면 살갗이 접힌 주름이 보인다. 이마와 목, 어깨, 옆구리에 결을 달리해 빛의 방향을 조금 튼다
   if(uCoat==3){
    // 자세 변형으로 살이 눌린 자리에서는 점의 면 방향이 뒤집혀 흰 점이 생긴다. 그런 곳은 실제 면의 방향을 쓴다
    vec3 flat3=normalize(cross(dFdx(vWPos),dFdy(vWPos)));flat3*=dot(flat3,cameraPosition-vWPos)<0.?-1.:1.;wN=normalize(mix(flat3,wN,smoothstep(0.,.45,dot(flat3,wN))));
    float fold=skull>.5?p.y+.35*side-.5*p.z:p.z*.9+.35*p.y,wave=vnoise(p.yz*.06+p.x*.03)*7.;
    // 몸통은 매끈하고, 살이 모이는 목덜미와 어깨, 다리 뿌리에만 드문드문 접힌다
    float neck=smoothstep(70.,125.,p.z)*(1.-skull)*smoothstep(150.,190.,p.y),hip=(1.-smoothstep(16.,44.,abs(p.z+95.)))*smoothstep(95.,125.,p.y)*(1.-smoothstep(185.,215.,p.y));
    float deep=max(max(.85*neck,.45*hip),skull*smoothstep(318.,336.,p.y+.35*side))*smoothstep(.25,.6,vnoise(p.yz*.03+3.))*(1.-.75*smoothstep(228.,262.,p.z))*(1.-tail);
    float h1=sin((fold+wave)*.62),h2=sin((fold*.8+wave*1.7+side*.5)*1.05);
    float bump=(smoothstep(-.9,.4,h1)+.45*smoothstep(-.8,.5,h2))*deep*.55;
    vec3 dx=dFdx(vWPos),dy=dFdy(vWPos);vec3 r1=cross(dy,wN),r2=cross(wN,dx);float det=dot(dx,r1);
    wN=normalize(wN-clamp(1./(abs(det)+1e-9),0.,4e6)*sign(det)*(dFdx(bump)*r1+dFdy(bump)*r2)*.0011);
    alb*=mix(vec3(1.),vec3(.84,.72,.68),deep*(1.-smoothstep(-.95,-.1,h1))*.8);
   }
   // 젤리는 가운데가 도톰하다. 가장자리로 갈수록 빛의 방향을 튼다
   if(jelly>0.){
    float t=clamp((bean+.35)/3.2,0.,1.),rise=t*(2.-t);vec3 dx=dFdx(vWPos),dy=dFdy(vWPos),r1=cross(dy,wN),r2=cross(wN,dx);float det=dot(dx,r1);
    wN=normalize(wN-clamp(1./(abs(det)+1e-9),0.,4e6)*sign(det)*(dFdx(rise)*r1+dFdy(rise)*r2)*.0021);sN=normalize((viewMatrix*vec4(wN,0.)).xyz);
   }
   // 방에서 재어 둔 주변 빛 (방 가구와 같은 빛) + 방석에 가까운 아래쪽 그늘
   vec3 ambient=catLight(vWPos);
   rimCol*=ambient;
   vec3 room=uSH[0]*.282095+uSH[1]*(.488603*wN.y)+uSH[2]*(.488603*wN.z)+uSH[3]*(.488603*wN.x)
    +uSH[4]*(1.092548*wN.x*wN.y)+uSH[5]*(1.092548*wN.y*wN.z)+uSH[6]*(.315392*(3.*wN.z*wN.z-1.))+uSH[7]*(1.092548*wN.x*wN.z)+uSH[8]*(.546274*(wN.x*wN.x-wN.y*wN.y));
   float high=smoothstep(.045,.25,vWPos.y),under=.5-.5*wN.y;
   Lt=room*ambient*vec3(2.98,2.82,2.36)*(1.-(.62-.62*high)*under)*mix(.8,1.,high);
   // 창 전체와 볕 든 커튼에서 넓게 퍼지는 빛. 해의 그림자와 상관없이 창 쪽을 향한 정수리, 귀, 등에 닿는다
   vec3 winD=normalize(vec3(uWin.x+.4,uWin.y+.42,uRoom.y)-vWPos);
   float broad=smoothstep(-.3,.95,dot(wN,winD));
   Lt+=uKeyCol*broad*1.5;
   Lt+=ambient*vec3(.012,.05,.038)*under*(1.-high);
   // 직사광은 털이 하얗게 날아가지 않을 만큼만 더한다
   Lt+=uSunCol*vec3(.52,.56,.5)*(windowCookie(vWPos)*lit);
   vec3 V=normalize(vViewPosition),sunV=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);
   #ifdef COAT
   {
    diffuseColor.a=cover;
    // 털 한 올이 화면 한 점보다 가늘면 얼룩 대신 고르게 보인다
    float fine=1.-smoothstep(.35,1.1,span);
    fine*=smoothstep(.002,.009,vLong);
    alb*=1.+(r2.y-.5)*.2*fine;
    // 한 올의 띠: 짙은 뿌리, 옅은 가운데, 짙은 끝. 올마다 끝의 길이가 다르다
    float at=vH/tall,band=tick.a*fine;
    alb*=mix(1.,mix(root,1.16,smoothstep(.12,.5,at)),band);
    alb*=mix(vec3(1.),tick.rgb,smoothstep(.56,.86,at+.3*(r2.x-.5))*step(.25,r2.y)*band*.85);
    // 멀리서는 올이 보이지 않으므로 다발로 희끗희끗하게 섞는다
    alb*=1.+(fibers-.78)*.42*tick.a*(1.-.5*fine)*downy;
    Lt*=mix(.97,mix(1.,mix(.85,1.07,vH),fine),downy);
   }
   #else
   Lt*=.97;
   #endif
   float glow=pow(1.-saturate(dot(sN,V)),2.);
   // 털이 없으면 접힌 살 속에서 등을 돌린 면이 하얗게 빛나 보인다
   if(uCoat==3)glow*=smoothstep(-.12,.02,dot(sN,V));
   // 입안: 축축한 분홍빛이 목구멍으로 갈수록 어두워진다. 크게 벌리면 입술 안쪽이 늘어나므로 가장자리까지 칠한다
   float gum=smoothstep(mix(.48,0.,uGape),mix(.92,.14,uGape),vMouth.x),throat=smoothstep(246.,277.,p.z)*(1.-.45*smoothstep(4.,9.,abs(p.x))*(1.-smoothstep(268.,277.,p.z)));
   alb=mix(alb,mix(vec3(.07,.012,.013),vec3(.48,.16,.15),throat),gum);Lt*=mix(1.,.30+.55*throat,gum);glow*=1.-gum;
   Lt*=1.+vForm*(vForm<0.?vec3(.86,1.02,1.16):vec3(1.));
   vec3 col=alb*Lt+glow*sqrt(alb)*(ambient*vec3(.075,.056,.038)+uKeyCol*broad*1.1);
   // 젤리는 말랑해서 속으로 빛이 스미고, 매끈해서 하이라이트가 맺힌다
   {vec3 winV=normalize((viewMatrix*vec4(normalize(vec3(-.55,.62,.42)),0.)).xyz);float a=saturate(dot(sN,normalize(winV+V))),b=saturate(dot(sN,normalize(V+vec3(.25,.45,0.))));
   col+=ambient*jelly*(alb*vec3(.20,.10,.09)+vec3(.30,.26,.23)*pow(a,38.)+vec3(.13,.115,.105)*pow(b,60.));}
   // 얇은 귀는 창을 등진 면으로 빛이 비쳐 나온다
   float ear=smoothstep(352.,376.,p.y)*smoothstep(150.,170.,p.z);
   col+=sqrt(alb)*uKeyCol*vec3(1.,.52,.34)*ear*saturate(.35-dot(wN,winD))*.8;
   #ifdef COAT
   {
    // 털결을 따라 길게 맺히는 윤기: 해와 창 쪽 넓은 빛
    vec3 hair=normalize(vComb),winV=normalize((viewMatrix*vec4(normalize(vec3(-.55,.62,.42)),0.)).xyz);
    float a=dot(hair,normalize(sunV+V)),b=dot(hair,normalize(winV+V));
    float facing=saturate(dot(sN,winV)*.7+.3);
    col+=(uSunCol*lit*windowCookie(vWPos)*.16*pow(sqrt(max(0.,1.-a*a)),46.)+ambient*vec3(.16,.13,.10)*facing*pow(sqrt(max(0.,1.-b*b)),26.))*vH*downy*(.35+.65*sqrt(alb));
    // 해를 등진 가장자리 털은 빛이 비쳐 환해진다
    col+=ambient*uSunCol*sqrt(alb)*(.55*vH*downy*glow*shadow*pow(saturate(.5-.5*dot(V,sunV)),3.));
   }
   #endif
  `);
 };
}
function eyes(m:T.MeshLambertMaterial,closed:{value:number},tint:{value:T.Vector3}){
 const base=m.onBeforeCompile;
 const iris=m.name==='CAT_Eye';
 if(iris){
  // 홍채가 눈구멍을 가득 채워 흰자위 자리의 검은색이 보이지 않게 한다
  Object.assign(m.defines!,{IRIS_SHOW:'0.215',IRIS_EDGE:'0.128',IRIS_FILL:'1.0'});
  Object.assign(m.defines!,{PUPIL_W0:'0.025',PUPIL_W1:'0.112',PUPIL_H0:'0.092',PUPIL_H1:'0.116'});
  m.userData.uIrisDepth.value=.021;
 }
 m.customProgramCacheKey=()=>iris?'hodu-iris':'hodu-glass';
 m.onBeforeCompile=(shader,r)=>{
  base.call(m,shader,r);
  shader.uniforms.uClose=closed;shader.uniforms.uTint=tint;
  shader.vertexShader='uniform float uClose;attribute vec2 aLidA;'+(iris?'attribute vec2 aLidB;':'')+'\n'+(iris
   ?shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vMapUv+=(aLidA+aLidB*uClose)*uClose;')
   :shader.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n objectNormal=normalize(objectNormal+vec3(aLidA*uClose,0.));'));
  let f='uniform float uClose;uniform vec3 uTint;\n'+shader.fragmentShader;
  if(iris)f=f.replace('vec2 d = eUv - ec;','vec2 d = eUv - ec; d.x += (ec.x < .5 ? .002 : -.002);').replace('float pf =',`
   float radial=length(d)/IRIS_SHOW;
   float streak=sin(atan(d.y,d.x)*71.+radial*9.);
   float gleam=smoothstep(-.06,.12,d.y);
   vec3 green=vec3(.63,.80,.32)*dot(diffuseColor.rgb,vec3(.57,.32,.11))*1.94*uTint;
   diffuseColor.rgb=mix(diffuseColor.rgb,green,.64)*(.72+.32*gleam+.05*streak);
   diffuseColor.rgb*=1.-.45*smoothstep(.70,1.05,radial);
   float pf =`).replace('vec3( 0.012, 0.010, 0.010 )','vec3(.006,.006,.009)').replace('vec3 col = alb * Lt;', `
   float sparkle=eyeLight(vWPos);
   rimCol*=sparkle;
   vec3 col=alb*(.23*sparkle+Lt*.84);
   vec2 glint=(vMapUv-vec2(vMapUv.x<.5?.25:.75,.5));
   col+=sparkle*vec3(1.2)*(1.-smoothstep(.013,.022,length(glint-vec2(-.030,-.046))));
   col+=sparkle*vec3(.34)*(1.-smoothstep(.005,.012,length(glint-vec2(.034,.036))));
   col*=1.-smoothstep(.6,.94,uClose);`);
  else f=f.replace('gl_FragColor = vec4( col, 1.0 );',`
   float dot2=saturate(dot(Rv, normalize(vec3(.40,-.34,1.))));
   col+=sparkle*vec3(.62,.65,.60)*smoothstep(.991,.999,dot2);
   col=col*.35+sparkle*vec3(.024,.032,.044)*smoothstep(.12,.81,Rv.y);
   gl_FragColor=vec4(col*(1.-smoothstep(.48,.87,uClose)),1.);`);
  shader.fragmentShader=f;
 };
}

/** 입을 벌린 정도(0~1)에서 입꼬리를 당기는 정도 */
const wide=(open:number)=>T.MathUtils.smoothstep(open,.2,1);
/** 앉거나 엎드린 정도 */
type Seat={weight(kind:'sit'|'loaf'):number};
/** 표정과 자세에 맞춰 살갗의 모양을 바꾼다. shape 는 shapeNames 의 차례대로 적은 겉모습, late 는 숨이 어긋난 정도, open 은 입을 벌린 정도 */
export function mould({morphTargetDictionary:k,morphTargetInfluences:v}:T.Mesh,close:number,clock:number,smile=0,sit:Seat|null=null,shape:readonly number[]=newShape(),late=0,open=0){
 if(!k||!v)return;
 const ease=T.MathUtils.smoothstep,up=(kind:'sit'|'loaf',end:number)=>sit?ease(sit.weight(kind),.11,.53)*(1-ease(sit.weight(kind),end,1)):0;
 shapeNames.forEach((n,i)=>{v[k[n]]=shape[i]});
 v[k.Blink]=close;v[k.Smiling]=smile;v[k.Breath]=.5+.5*Math.sin(clock*Math.PI*.9+late);
 // 턱만 내리면 입이 세로로 길어지기만 한다. 크게 벌릴수록 입꼬리를 옆과 뒤로 당긴다
 if(k.Gape!==undefined)v[k.Gape]=wide(open);
 v[k.Fold]=sit?ease(sit.weight('loaf'),.41,1):0;v[k.Seated]=sit?ease(sit.weight('sit'),.58,1):0;
 if(k.Tuck!==undefined)v[k.Tuck]=sit?ease(sit.weight('loaf'),.86,1):0;
 // 엎드리면 몸이 이미 옆으로 퍼지므로, 덧붙인 살이 겹쳐 접히지 않게 조금 줄인다
 if(v[k.BodySize]>0)v[k.BodySize]*=1-.35*v[k.Fold];
 // 앉거나 엎드리는 도중에 살이 접히지 않게 받친다
 v[k.Support]=1-(1-up('sit',.58))*(1-up('loaf',.49));
}
/** 고양이의 털과 체형을 입히고 움직일 준비를 한다. wear 로 언제든 갈아입힌다. late 는 숨이 어긋난 정도, hair 는 털 겹 수(pile 로 바꾼다), light 면 털을 성긴 면으로 그린다 */
export function animateHodu(model:ModelCat,look:Look,late=0,hair=14,light=false){
 const closed={value:0},gape={value:0},eyeAt=eyeCenters(model),kind={value:0},skin={value:null as T.Texture|null},tint={value:new T.Vector3(1,1,1)},hairs:T.Object3D[]=[],layers={value:hair},coats:ReturnType<typeof coat>[]=[];let shape=newShape();
 for(const mesh of model.meshes){
  const m=mesh.material as T.MeshLambertMaterial;
  if(m.name==='CAT_Fur'){
   // 입술 선, 콧등, 털 길이는 처음 빚은 얼굴의 자리로 정한다. 모델에서 얼굴을 고치면 그 자리(_PAINT)가 살갗을 따라온다
   const at=mesh.geometry.attributes;mesh.geometry.setAttribute('aPaint',at._paint??at.position);
   shapeMouth(mesh);tailRoot(mesh);flesh(mesh);splitFold(mesh);fur(m,kind,skin,gape);const c=coat(mesh,m,eyeAt,layers);coats.push(c);hairs.push(c.fur)}
  else if(m.name==='CAT_Eye'||m.name==='CAT_Cornea'){
   seatEye(mesh);eyes(m,closed,tint);mesh.castShadow=false;
  }else if(m.name==='Hodu_Whiskers'){
   mesh.castShadow=false;hairs.push(mesh);
   m.transparent=true;m.depthWrite=false;m.opacity=.66;m.side=T.DoubleSide;
  }
 }
 const own=skin.value;let asked=0,worn:T.Texture|null=null;
 /** 털 그림을 다 꺼낸 다음에 갈아입는다. 그사이 다른 것을 고르면 나중에 고른 것만 입는다 */
 const wear=async(l:Look)=>{
  const ask=++asked,map=await pelt(l.coat);if(ask!==asked)return;
  if(map!==worn){hold(map,1);hold(worn,-1);worn=map}
  skin.value=map??own;
  kind.value=COATS.findIndex(x=>x.id===l.coat);tint.value.fromArray(IRIS[l.coat]);shape=frame(l);for(const h of hairs)h.visible=l.coat!=='sphynx'
 };
 const dressed=Promise.all([wear(look),...light?coats.map(c=>c.lighten()):[]]);
 /** 털 겹 수를 바꾼다. 겹이 적어도 털 길이는 같고 결만 성글어진다 */
 const pile=(n:number)=>{layers.value=n;for(const c of coats)c.g.instanceCount=n};
 return {wear,dressed,pile,express(close:number,size:number,clock:number,smile=0,sit?:Seat|null,open=0){
  closed.value=close;gape.value=wide(open);
  model.setPupil(Math.max(.28,size+.18+.035*smile));
  for(const mesh of model.meshes)mould(mesh,close,clock,smile,sit,shape,late,open);
 }};
}
