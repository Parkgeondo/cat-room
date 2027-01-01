import * as T from 'three';
import {GREEN,PETAL} from './leaf';
import {makeCushions} from '../../src/world/cushion';
import {BOARD,SPOTS,cords,type Old} from '../../src/world/things';

// Study.blend에서 가까이 보면 어색한 물건(찻잔, 안경, 창턱 화분, 꽃송이)을 덜어 내고 그 자리에 새로 빚어 넣는다.
// 빛은 덜어 낸 물건에 구워 둔 값을 가까운 자리와 비슷한 방향에서 옮겨 온다. room.glb는 바꾸지 않는다.

type V=T.Vector3;
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const {lerp,clamp,smoothstep:smooth}=T.MathUtils;
/** 켤 때마다 같은 모양이 나오게 하는 난수 */
const dice=(seed:number)=>()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

/** 구워 둔 발밑 그늘(shade.webp)의 칸마다 가운데(x, z)와 반너비, 반깊이. bake.py의 SHADE와 같아야 한다 */
const SHADE:Record<string,[number,number,number,number,number]>={
 cup:[0,-.598,.138,.17,.17],glasses:[1,-.365,.400,.17,.17],note:[2,.045,.475,.30,.24],vase:[3,.335,-.400,.17,.17],pilea:[4,-.483,-.525,.075,.075],
};

/** room.glb에 든 덩굴의 줄기와 잎 조각 수 */
const VINES=194;

type Piece={at:number[];box:T.Box3;mid:V};
/** 이어진 점끼리 묶은 조각 */
function split(g:T.BufferGeometry):Piece[]{
 const P=g.attributes.position,I=g.index!.array,p=Array.from({length:P.count},(_,i)=>i);
 const find=(a:number)=>{while(p[a]!==a){p[a]=p[p[a]];a=p[a]}return a};
 for(let i=0;i<I.length;i+=3)for(const k of [1,2]){const a=find(I[i]),b=find(I[i+k]);if(a!==b)p[Math.max(a,b)]=Math.min(a,b)}
 const all=new Map<number,number[]>();
 for(let i=0;i<P.count;i++){const r=find(i);if(!all.has(r))all.set(r,[]);all.get(r)!.push(i)}
 return [...all.values()].map(at=>{const box=new T.Box3(),q=v3();for(const i of at)box.expandByPoint(q.fromBufferAttribute(P,i));return {at,box,mid:box.getCenter(v3())}});
}

/** 구워 둔 빛: 자리, 방향, 값을 아홉 칸씩 이어 적는다 */
class Baked{
 private list:number[]=[];private flat:Float64Array|null=null;
 add(g:T.BufferGeometry,at:number[],by?:T.Color,every=1){
  const {position:P,normal:N,color:C}=g.attributes,un=(v:number,b?:number)=>v*v/(b===undefined?1:Math.max(b,.012));
  for(let k=0;k<at.length;k+=every){
   const i=at[k];
   this.list.push(P.getX(i),P.getY(i),P.getZ(i),N.getX(i),N.getY(i),N.getZ(i),un(C.getX(i),by?.r),un(C.getY(i),by?.g),un(C.getZ(i),by?.b));
  }
  this.flat=null;
 }
 /** 가깝고 같은 쪽을 보는 점일수록 크게 섞는다. 방을 열 때 몇천만 번 도는 셈이라 배열 하나를 차례로 읽는다 */
 at(p:V,n:V,out:V){
  const q=this.flat??=Float64Array.from(this.list),{x,y,z}=p,{x:u,y:v,z:w}=n;let all=0,r=0,g=0,b=0;
  for(let i=0;i<q.length;i+=9){
   const X=q[i]-x,Y=q[i+1]-y,Z=q[i+2]-z,far=X*X+Y*Y+Z*Z+4e-5,face=q[i+3]*u+q[i+4]*v+q[i+5]*w,f=face>0?.03+face:.03,k=f*f*f/(far*Math.sqrt(far));
   r+=q[i+6]*k;g+=q[i+7]*k;b+=q[i+8]*k;all+=k;
  }
  return all?out.set(r/all,g/all,b/all):out.set(0,0,0);
 }
}

/** 새 모양을 모으는 그릇 */
class Clump{
 P:number[]=[];UV:number[]=[];L:number[]=[];I:number[]=[];shade:number[]=[];
 get size(){return this.P.length/3}
 put(p:V,u=0,v=0,seed=0,kind=0,shade=1){this.P.push(p.x,p.y,p.z);this.UV.push(u,v);this.L.push(u,v,seed,kind);this.shade.push(shade);return this.size-1}
 /** 점의 줄들을 이어 면을 만든다. round 면 줄의 처음과 끝도 잇는다 */
 skin(rows:number[][],round=false){
  for(let j=0;j+1<rows.length;j++){const a=rows[j],b=rows[j+1],n=a.length;for(let i=0;i<(round?n:n-1);i++){const k=(i+1)%n;this.I.push(a[i],b[i],b[k],a[i],b[k],a[k])}}
 }
 /** 옆모습을 돌려 만든 그릇. 옆모습은 안쪽 바닥에서 바깥 바닥으로 가면 겉이 밖을 본다 */
 turn(profile:[number,number][],at:V,around=72,kind=0,shade:(k:number)=>number=()=>1,wobble:(a:number,k:number)=>number=()=>0){
  const n=profile.length-1;
  this.skin(profile.map(([r,y],k)=>Array.from({length:around+1},(_,i)=>{const a=i/around*Math.PI*2,q=r+wobble(a,k);return this.put(v3(at.x+Math.cos(a)*q,at.y+y,at.z+Math.sin(a)*q),i/around,k/n,0,kind,shade(k))}).reverse()));
 }
 /** 길을 따라 굵기가 바뀌는 관. size 는 [가로, 세로] 반지름 */
 tube(path:V[],size:(t:number)=>[number,number],sides=8,seed=0,kind=0,wide?:V,caps=true){
  const rows:number[][]=[],t=v3(),side=v3(),up=v3(),n=path.length-1;
  for(let k=0;k<=n;k++){
   t.subVectors(path[Math.min(n,k+1)],path[Math.max(0,k-1)]).normalize();
   if(wide)side.copy(wide);else if(!k)side.set(Math.abs(t.y)>.9?1:0,Math.abs(t.y)>.9?0:1,0);
   side.addScaledVector(t,-side.dot(t)).normalize();up.crossVectors(t,side);
   const [a,b]=size(k/n);
   rows.push(Array.from({length:sides},(_,i)=>{const q=i/sides*Math.PI*2;return this.put(path[k].clone().addScaledVector(side,Math.cos(q)*a).addScaledVector(up,Math.sin(q)*b),i/sides,k/n,seed,kind)}));
  }
  if(caps)for(const [k,at] of [[0,path[0]],[n,path[n]]] as [number,V][]){const c=this.put(at,0,k/n,seed,kind),r=rows[k];rows.splice(k?rows.length:0,0,r.map(()=>c))}
  this.skin(rows.map(r=>[...r].reverse()),true);
 }
 /** 면 방향을 셈하고 빛을 입힌다. by 는 잎처럼 색까지 함께 구운 재질의 원래 색 */
 done(light:Baked,by?:T.Color,hint?:V){
  const g=new T.BufferGeometry(),n=this.size;
  g.setAttribute('position',new T.Float32BufferAttribute(this.P,3));g.setIndex(this.I);g.computeVertexNormals();
  const N=g.attributes.normal,p=v3(),q=v3(),c=v3(),C=new Float32Array(n*3),same=new Map<string,V>(),key=(i:number)=>[0,1,2].map(k=>Math.round(this.P[i*3+k]*1e6)).join();
  // 돌려 만든 그릇의 이음매처럼 같은 자리에 겹친 점은 면 방향을 합친다
  for(let i=0;i<n;i++){const k=key(i),m=same.get(k);q.fromBufferAttribute(N,i);if(m)m.add(q);else same.set(k,q.clone())}
  for(let i=0;i<n;i++){
   q.copy(same.get(key(i))!);if(q.lengthSq()<1e-12)q.set(0,1,0);q.normalize();N.setXYZ(i,q.x,q.y,q.z);
   light.at(p.fromArray(this.P,i*3),hint??q,c).multiplyScalar(this.shade[i]);
   if(by)c.set(c.x*Math.max(by.r,.012),c.y*Math.max(by.g,.012),c.z*Math.max(by.b,.012));
   C[i*3]=Math.sqrt(c.x);C[i*3+1]=Math.sqrt(c.y);C[i*3+2]=Math.sqrt(c.z);
  }
  g.setAttribute('color',new T.BufferAttribute(C,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(this.UV,2));
  g.setAttribute('leaf',new T.Float32BufferAttribute(this.L,4));
  return g;
 }
}

// ---- 찻잔과 커피 ----
/** 굽이 받침에 닿는 높이다 */
const CUP=v3(-.598,.0079,.138);
/** 찻잔 바깥 옆모습: 높이에 따른 반지름 */
const belly=(y:number)=>.0335+.0305*Math.pow(clamp(y/.108,0,1),.46)+.0012*smooth(y,.095,.111);
const WALL=.0034,RIM=.1115,LEVEL=.0965;
/** 손으로 빚은 잔이라 자로 잰 듯 둥글지는 않다 */
const LUMP=(a:number)=>.00035*Math.sin(a*2+.6)+.0002*Math.sin(a*5+2);
function cup(){
 const c=new Clump(),out:[number,number][]=[],n=22;
 // 안쪽 바닥 → 안쪽 벽 → 둥근 입술 → 바깥 벽 → 굽
 out.push([0,.0085],[.016,.0086],[.026,.0098]);
 for(let k=1;k<=n;k++){const y=lerp(.012,RIM-.0018,k/n);out.push([belly(y)-WALL*lerp(1.5,1,k/n),y])}
 for(let k=0;k<=6;k++){const a=Math.PI*(1-k/6);out.push([belly(RIM)-WALL/2+Math.cos(a)*WALL/2,RIM-.0014+Math.sin(a)*.0018])}
 for(let k=n;k>=0;k--){const y=lerp(.0045,RIM-.002,k/n);out.push([belly(y),y])}
 out.push([.0335,.0030],[.0325,.0004],[.0312,0],[.0296,.0006],[.0286,.0032],[0,.0036]);
 c.turn(out,CUP,96,0,k=>k<3?.55:k<3+n?lerp(.6,1,(k-3)/n):1,LUMP);
 return c;
}
function handle(){
 // 벽 두께 안에서 시작하고 끝나야 잔 안쪽으로 튀어나오지 않는다
 const c=new Clump(),top=.088,low=.030,a=v3(-belly(top)+WALL*.45,top),b=v3(-belly(low)+WALL*.45,low);
 const line=new T.CatmullRomCurve3([a,v3(a.x-.013,top+.0045),v3(a.x-.030,top-.004),v3(a.x-.0365,top-.022),v3(a.x-.031,top-.041),v3(b.x-.012,low+.0065),b],false,'centripetal');
 const dir=.13;
 c.tube(line.getSpacedPoints(44).map(p=>v3(p.x*Math.cos(dir),p.y,p.x*Math.sin(dir)).add(CUP)),t=>{const f=Math.pow(Math.abs(t*2-1),7);return [lerp(.0068,.0098,f),lerp(.0040,.0064,f)]},16,0,0,v3(-Math.sin(dir),0,Math.cos(dir)),false);
 for(let i=0;i<c.UV.length;i+=2){c.UV[i]=c.UV[i]*.08+.2;c.UV[i+1]=.62}
 // 벽이 둥그므로 양끝의 점을 하나하나 벽 두께의 가운데로 옮겨 묻는다
 for(const i of [...Array(16).keys()].flatMap(k=>[k,c.size-1-k])){const x=c.P[i*3]-CUP.x,z=c.P[i*3+2]-CUP.z,f=(belly(c.P[i*3+1]-CUP.y)-WALL*.5)/Math.hypot(x,z);c.P[i*3]=CUP.x+x*f;c.P[i*3+2]=CUP.z+z*f}
 return c;
}
function saucer(){
 const c=new Clump(),at=v3(CUP.x,.0006,CUP.z),top:[number,number][]=[[0,.0072],[.030,.0072],[.0355,.0074],[.0385,.0088],[.046,.0100]];
 for(let k=1;k<=12;k++){const t=k/12;top.push([lerp(.046,.1065,t),.0100+.0105*Math.pow(t,1.7)])}
 c.turn([...top,[.1078,.0208],[.1082,.0200],[.1074,.0190],[.090,.0128],[.066,.0062],[.052,.0040],[.0505,.0004],[.0485,0],[.0465,.0008],[.045,.0034],[0,.0036]],at,96,0,k=>k<4?.62:1);
 return c;
}
function coffee(){
 const c=new Clump(),r=belly(LEVEL)-WALL*1.05,rings=[0,.2,.4,.6,.75,.86,.93,.97,1];
 c.skin(rings.map((q,k)=>Array.from({length:73},(_,i)=>{
  const a=i/72*Math.PI*2,m=k===8?.0013:k===7?.0005:k===6?.0001:0;
  // 가장자리는 손으로 빚어 고르지 않은 안쪽 벽 속까지 살짝 들어가 틈이 없다
  const e=k===8?belly(LEVEL+m)-WALL*1.05+LUMP(a)+.0003:r*q,id=c.put(v3(CUP.x+Math.cos(a)*e,CUP.y+LEVEL+m,CUP.z+Math.sin(a)*e));
  c.UV[id*2]=.5+Math.cos(a)*q*.5;c.UV[id*2+1]=.5+Math.sin(a)*q*.5;return id;
 }).reverse()));
 return c;
}

/** 부드러운 얼룩 */
const cloudOf=(seed:number)=>{
 const h=(x:number,y:number)=>{const s=Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453;return s-Math.floor(s)};
 const one=(x:number,y:number)=>{const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);return lerp(lerp(h(i,j),h(i+1,j),a),lerp(h(i,j+1),h(i+1,j+1),a),b)};
 return (x:number,y:number)=>one(x,y)*.5+one(x*2.1+5,y*2.1)*.27+one(x*4.3,y*4.3+9)*.15+one(x*9,y*9)*.08;
};
function paint(size:number,color:(x:number,y:number)=>[number,number,number],after?:(c:CanvasRenderingContext2D)=>void){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const c=canvas.getContext('2d')!,im=c.createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const q=color(x/size,y/size),o=(y*size+x)*4;for(let k=0;k<3;k++)im.data[o+k]=clamp(q[k],0,1)*255;im.data[o+3]=255}
 c.putImageData(im,0,0);after?.(c);
 const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.anisotropy=4;return t;
}
/** 커피 위의 크레마: 가운데는 짙고, 잔 벽을 따라 밝은 거품 띠가 불규칙하게 남는다 */
function crema(){
 const f=cloudOf(3),g=cloudOf(8);
 return paint(512,(x,y)=>{
  const dx=x*2-1,dy=y*2-1,r=Math.hypot(dx,dy),swirl=2.2*(1-r),s=Math.sin(swirl),k=Math.cos(swirl),u=dx*k-dy*s,v=dx*s+dy*k;
  const n=f(u*5+9,v*5+9),m=g(u*13+20,v*13+20),edge=smooth(r+(n-.5)*.26,.80,.985),veil=smooth(n,.52,.80)*.26*(1-edge),q=clamp(edge*.92+veil+(m-.5)*.16*(edge+veil),0,1);
  const rim=smooth(r,.965,.995)*.35;
  return [lerp(.170,.640,q)-rim*.3,lerp(.080,.415,q)-rim*.3,lerp(.040,.215,q)-rim*.2];
 },c=>{
  // 잔 거품. 벽 쪽에 모여 있다
  const d=dice(11);
  for(let i=0;i<420;i++){const a=d()*Math.PI*2,r=i<330?.98-.13*d()*d():.9*Math.sqrt(d()),size=.7+2.6*d()**3,x=256+Math.cos(a)*r*252,y=256+Math.sin(a)*r*252;
   c.beginPath();c.arc(x,y,size,0,7);c.fillStyle=`rgba(92,48,20,${.16+.16*d()})`;c.fill();c.lineWidth=.7;c.strokeStyle=`rgba(232,184,120,${.28+.3*d()})`;c.stroke()}
 });
}
/** 유약을 바른 도자기: 입술은 유약이 얇아 흙빛이 비치고, 겉에 철 점이 드문드문 있다. 세로는 옆모습을 따라간다 */
const glaze=(lip:number,foot:number)=>{
 const f=cloudOf(5);
 return paint(512,(x,y)=>{
  // 가로로 이어지는 무늬라 이음매가 없다
  const a=x*Math.PI*2,n=f(Math.cos(a)*4+9,Math.sin(a)*4+y*9),e=Math.max(0,1-Math.abs(y-lip)/(.011+.007*n)),raw=smooth(y+(n-.5)*.012,foot,foot+.008),t=.97+.05*(n-.5);
  return [lerp(lerp(t,.76,e*.75),.76,raw),lerp(lerp(t*.985,.53,e*.75),.60,raw),lerp(lerp(t*.965,.36,e*.75),.44,raw)];
 },c=>{const d=dice(4);for(let i=0;i<230;i++){const s=.4+1.1*d()**3;c.beginPath();c.ellipse(d()*512,d()*512,s*.6,s,0,0,7);c.fillStyle=`rgba(112,74,42,${.18+.32*d()})`;c.fill()}});
};

// ---- 안경 ----
const LENS=.0365,APART=.0925;
/** 원래 자리에 놓인 안경. 발밑 그늘을 구울 때도 이 모양을 쓴다 (specs.mjs) */
export function glasses(){
 const wire=new Clump(),tips=new Clump(),pads=new Clump(),glass=new Clump(),lean=.16;
 // 렌즈는 책상에 서고 다리 끝이 뒤에서 받친다. 앞은 +z, 왼쪽 렌즈가 -x
 const rim=(side:number,a:number,r=LENS,z=0)=>{const x=side*APART/2+Math.cos(a)*r,y=LENS+.0021+Math.sin(a)*r*.97;return v3(x,y*Math.cos(lean),z-y*Math.sin(lean)-Math.abs(x)*Math.abs(x)*1.1)};
 for(const s of [-1,1]){
  const ring:number[][]=[],n=72,c=rim(s,0,0);
  for(let i=0;i<=n;i++){
   const a=i/n*Math.PI*2,p=rim(s,a),o=p.clone().sub(c).normalize(),f=v3(0,Math.sin(lean),Math.cos(lean));
   ring.push(Array.from({length:10},(_,k)=>{const q=k/10*Math.PI*2;return wire.put(p.clone().addScaledVector(o,Math.cos(q)*.0017).addScaledVector(f,Math.sin(q)*.0021))}));
  }
  wire.skin(ring,true);
  // 살짝 볼록한 렌즈
  glass.skin([0,.35,.7,1].map(q=>Array.from({length:49},(_,i)=>glass.put(rim(s,i/48*Math.PI*2,(LENS-.001)*q,.0024*(1-q*q)),q,0))));
  // 코받침과 그 다리
  const nose=rim(s,s<0?-.42:Math.PI+.42),pad=nose.clone().add(v3(-s*.0045,-.001,-.0085));
  wire.tube([nose,nose.clone().add(v3(-s*.001,.001,-.006)),pad],()=>[.0006,.0006],6);
  const rows=[...Array(7).keys()].map(j=>{const v=j/6*Math.PI;return Array.from({length:10},(_,i)=>{const u=i/10*Math.PI*2;return pads.put(v3(Math.sin(v)*Math.cos(u)*.0014,Math.cos(v)*.0052,Math.sin(v)*Math.sin(u)*.0030).applyEuler(new T.Euler(-.25,s*.6,-s*.28)).add(pad))})});
  pads.skin(rows.map(r=>[...r].reverse()),true);
  // 경첩에서 뒤로 뻗어 귀 뒤로 굽는 다리
  const hinge=rim(s,s<0?Math.PI-.30:.30,LENS+.001),out=hinge.clone().add(v3(s*.0062,.0004,-.003)),turn=s<0?.055:.115;
  wire.tube([hinge,hinge.clone().add(v3(s*.0040,.0004,.0004)),out,out.clone().add(v3(0,0,-.006))],()=>[.0017,.0024],8);
  const leg=new T.CatmullRomCurve3([[0,0],[.045,-.0015],[.095,-.0045],[.128,-.0085],[.148,-.0190],[.163,-.0335],[.170,.0017-out.y]].map(([d,y])=>out.clone().add(v3(-s*Math.sin(turn)*d,y,-.004-Math.cos(turn)*d)))).getSpacedPoints(60);
  wire.tube(leg.slice(0,32),t=>[lerp(.0016,.0011,t),lerp(.0024,.0012,t)],8,0,0,v3(0,1,0));
  tips.tube(leg.slice(28),t=>{const e=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,t-.86)/.14,2)))*Math.min(1,.55+t*4);return [Math.max(.0002,lerp(.0024,.0034,t)*e),Math.max(.0002,.0022*e)]},12,0,0,v3(1,0,0));
 }
 const l=rim(-1,.33),r=rim(1,Math.PI-.33),m=l.clone().lerp(r,.5).add(v3(0,.0052,.0012));
 wire.tube(new T.QuadraticBezierCurve3(l,m.clone().multiplyScalar(2).sub(l.clone().lerp(r,.5)),r).getPoints(14),()=>[.0014,.0019],8);
 const at=new T.Matrix4().makeRotationY(-.25).setPosition(-.375,-.0014,.520),p=v3();
 for(const c of [wire,tips,pads,glass])for(let i=0;i<c.P.length;i+=3)p.fromArray(c.P,i).applyMatrix4(at).toArray(c.P,i);
 return {wire,tips,pads,glass};
}

// ---- 창턱 화분: 동글동글한 잎이 긴 잎자루 끝에 달리는 필레아 ----
const POT=v3(-.483,.1106,-.522);
function pot(){
 const c=new Clump(),n=10,out:[number,number][]=[[.0385,.052],[.0395,.0625],[.0402,.0655],[.0418,.0668],[.0440,.0665],[.0453,.0648],[.0456,.0620],[.0452,.0520],[.0446,.0500],[.0428,.0492],[.0408,.0486]];
 for(let k=1;k<=n;k++)out.push([lerp(.0408,.0298,k/n),lerp(.0486,.0052,k/n)]);
 // 바닥은 물받침의 윗면에 꼭 닿는다
 out.push([.0290,.0036],[0,.0036]);
 c.turn(out,POT,64,4,k=>k<2?.5:1,(a,k)=>.0003*Math.sin(a*3+k*.7));
 // 물받침
 c.turn([[0,.0036],[.034,.0036],[.0375,.0060],[.0392,.0106],[.0402,.0116],[.0414,.0112],[.0416,.0100],[.0390,.0030],[.0370,0],[0,.0002]],POT,64,4,k=>k<3?.55:.9);
 const f=cloudOf(2);
 c.skin([0,.25,.5,.7,.85,1].map(q=>Array.from({length:49},(_,i)=>{const a=(i%48)/48*Math.PI*2,x=Math.cos(a)*q*.0392,z=Math.sin(a)*q*.0392;return c.put(v3(x,.0555+.0052*(1-q*q)+(f(x*300+40,z*300+40)-.5)*.0060,z).add(POT),x*20,z*20,0,5,.62)}).reverse()));
 return c;
}
/** 둥근 잎의 오목한 깊이. x 는 옆, y 는 잎자루가 붙은 곳에서 끝 쪽으로 간 거리 (반지름이 1) */
const bowl=(x:number,y:number,seed:number)=>{const d=Math.hypot(x,y);return -.10*Math.exp(-d*d*9)+.13*d-.20*d*d+.022*Math.sin(Math.atan2(x,y-.22)*4+seed*30)*d};
/** 둥근 잎 한 장: 한가운데보다 조금 아래에 잎자루가 붙는다 */
function coin(c:Clump,at:V,tip:V,up:V,r:number,seed:number){
 const side=v3().crossVectors(tip,up).normalize(),rows:number[][]=[];
 for(let j=0;j<=16;j++)rows.push(Array.from({length:11},(_,i)=>{
  const u=i/5-1,y=-Math.cos(Math.PI*j/16),v=y*.5+.5,h=Math.sqrt(Math.max(.0004,1-y*y)),x=u*h;
  // 잎자루가 붙은 곳은 살짝 오목하고, 가장자리는 뒤로 말린다
  return c.put(at.clone().addScaledVector(side,x*r).addScaledVector(tip,(y+.22)*r*1.04).addScaledVector(up,bowl(x,y+.22,seed)*r),u,v,seed,1.25,1.55);
 }).reverse());
 c.skin(rows);
}
/** 필레아가 옆과 뒤로 뻗는 가장 먼 거리 (m). 뒤에는 창살이 있다 */
const ELBOW=.080,HEEL=.074;
/** 잎마다 옆으로 돌려 놓은 정도 (.06rad 씩). 잎끼리, 그리고 고리에 걸 때 쓰는 나무 받침(things.ts 의 BOARD)의 끈과 겹치지 않게 미리 찾아 둔 값이다. 잎이나 받침의 모양을 고치면 다시 찾아야 하고, 겹치면 leaf 시험이 알린다 */
const TURN=[-4,-1,0,0,0,-1,0,-1,-10,0,0,1,1,16,8,2,0,-3,0,0,2,0,0,0,3,0,0,0,0,0,0,0,-4,0];
/** 잎이 비켜 갈 둥근 물건 (화분, 나무 받침). r 은 어느 높이에서의 바깥 반지름, 속이 빈 화분은 hollow 가 안쪽 반지름. ring 은 아래위가 트여 안팎 어느 쪽으로든 지날 수 있는 테 */
interface Post{x:number;z:number;low:number;high:number;r:(y:number)=>number;hollow?:(y:number)=>number;ring?:boolean}
/** 매단 화분의 옆모습. y 는 입구에서 잰 높이 */
const line=(l:[number,number][])=>(y:number)=>{let r=l[0][1];for(let i=1;i<l.length;i++)if(y>l[i-1][0])r=lerp(l[i-1][1],l[i][1],clamp((y-l[i-1][0])/(l[i][0]-l[i-1][0]),0,1));return r};
const OUTER=line([[-.118,.052],[-.101,.063],[-.015,.080],[-.010,.083],[0,.083]]),INNER=line([[-.078,.063],[0,.073]]);
/** 두 고리 가운데 다른 쪽에 걸린 받침의 끈과 받침, 그 위의 화분. 고사리가 제자리에 있을 때와 옆 고리로 옮겼을 때를 모두 원래 자리에서 본 것으로 적는다. 사는 물건의 받침은 자리의 방향만큼 돌아가 있다 */
function neighbor(){
 const ropes:T.Line3[]=[],posts:Post[]=[],shift=SPOTS.hook.at[0]-SPOTS.hang.at[0];
 for(const [id,by] of [['hook',0],['hang',-shift]] as [string,number][]){
  const {at:[x0,y,z],face}=SPOTS[id],x=x0+by,top=v3(x,y+BOARD.top,z);
  for(const turn of [0,face])for(const [a,b] of cords(turn))ropes.push(new T.Line3(v3(x+a[0],y+a[1],z+a[2]),v3(x+b[0],y+b[1],z+b[2])));
  ropes.push(new T.Line3(top,v3(x,y+1.2,z)));
  posts.push({x,z,low:y-.017,high:y+.075,r:q=>q<y+.004?.074:.050},{x,z,low:y+BOARD.top-.006,high:y+BOARD.top+.018,r:()=>.012},
   {x,z,low:y+BOARD.ring-.0024,high:y+BOARD.ring+.0024,r:()=>BOARD.r-.001,hollow:()=>BOARD.r-.0058,ring:true});
 }
 return {ropes,posts};
}
const gap=(l:T.Line3,p:V)=>l.closestPointToPoint(p,true,v3()).distanceTo(p);
function pilea(turn=TURN){
 const c=new Clump(),d=dice(27),n=34,root=v3(0,.058,0).add(POT);
 for(let k=0;k<n;k++){
  // 아래 잎은 묵어서 크고 옆으로 처지며, 위로 갈수록 어리고 곧게 선다
  const age=k/(n-1),way=k*2.39996+(d()-.5)*.5,tall=lerp(.030,.112,Math.pow(age,.8))+(d()-.5)*.012,far=lerp(.088,.012,Math.pow(age,1.35))*(.88+.24*d()),r=lerp(.0215,.0085,Math.pow(age,2.2))*(.86+.24*d()),seed=d();
  const flat=lerp(.62,.95,age)+(d()-.5)*.5,lean=v3((d()-.5)*.5,-.25,(d()-.5)*.5);
  const grow=(a:number)=>{
   // 창턱의 옆자리에 놓은 물건과 창살에 닿지 않게 옆과 뒤로는 짧게 뻗는다
   const out=v3(Math.cos(a),0,Math.sin(a)*.86),reach=Math.min(far,(ELBOW-r*1.1)/Math.abs(out.x),out.z<0?(HEEL-r*1.1)/-out.z:9),from=root.clone().add(v3(out.x*.0016,age*.020,out.z*.0016)),to=from.clone().addScaledVector(out,reach).add(v3(0,tall-age*.02,0));
   const face=v3(out.x*(1-flat*.55),flat,out.z*(1-flat*.55)+.22).normalize(),tip=out.clone().add(lean);tip.addScaledVector(face,-tip.dot(face)).normalize();
   // 잎자루는 오목한 잎의 뒤에서 다가와 잎의 뒷면에 닿는다
   const joint=to.clone().addScaledVector(tip,.026*r).addScaledVector(face,-.09*r),below=joint.clone().addScaledVector(face,-.005);
   return {to,tip,face,line:[...new T.QuadraticBezierCurve3(from,from.clone().addScaledVector(out,reach*.35).add(v3(0,tall*.85,0)),below).getPoints(9),joint]};
  };
  const {to,tip,face,line}=grow(way+(turn[k]??0)*.06),stem=c.size;
  c.tube(line,t=>{const w=lerp(.00125,.0008,t);return [w,w]},6,seed,0,undefined,false);
  const first=c.I.length;coin(c,to,tip,face,r,seed);
  // 잎자루 끝의 점을 하나하나 잎의 뒷면에 맞춘다. 잎이 오목해 점과 점 사이의 변이 앞으로 비치면, 그만큼 두 점을 뒤로 물린다
  const [q,a,b,d0]=[v3(),v3(),v3(),v3()],ends=[...Array(6).keys()].map(i=>v3().fromArray(c.P,(stem+60+i)*3));
  /** 잎의 뒷면까지 남은 거리. 앞으로 나왔으면 0 보다 작다 */
  const room=(p:V)=>{
   const up=new T.Ray(p.clone().addScaledVector(face,-.02),face);
   for(let k=first;k<c.I.length;k+=3)if(up.intersectTriangle(a.fromArray(c.P,c.I[k]*3),b.fromArray(c.P,c.I[k+1]*3),d0.fromArray(c.P,c.I[k+2]*3),false,q))return q.sub(p).dot(face);
  };
  for(const p of ends){const l=room(p);if(l!==undefined)p.addScaledVector(face,l-.00003)}
  for(let i=0;i<6;i++)for(const f of [.25,.5,.75]){const p=ends[i],o=ends[(i+1)%6],l=room(p.clone().lerp(o,f));if(l!==undefined&&l<.00002){p.addScaledVector(face,l-.00003);o.addScaledVector(face,l-.00003)}}
  ends.forEach((p,i)=>p.toArray(c.P,(stem+60+i)*3));
 }
 // 짧고 굵은 밑줄기
 c.tube([root.clone().add(v3(0,-.006,0)),root.clone().add(v3(.0006,.010,0)),root.clone().add(v3(0,.024,.0006))],t=>[lerp(.0030,.0018,t),lerp(.0030,.0018,t)],8,.2,0);
 return c;
}

/** 두 세모가 서로를 지나는지. 함께 쓰는 점에서 맞닿은 것은 세지 않는다 */
const through=(()=>{const ray=new T.Ray(),way=v3(),hit=v3();return (s:V[],t:V[])=>{for(const [a,b] of [[s,t],[t,s]])for(let i=0;i<3;i++){const p=a[i],far=way.subVectors(a[(i+1)%3],p).length();if(far<1e-9)continue;ray.origin.copy(p);ray.direction.copy(way).divideScalar(far);if(ray.intersectTriangle(b[0],b[1],b[2],false,hit)){const e=hit.distanceTo(p);if(e>1e-6&&e<far-1e-6)return true}}return false}})();
// ---- 꽃송이 ----
/** 서로 지나는지 견줄 겉면. 세모마다, 그리고 통째로 두른 상자를 함께 둔다 */
interface Shell{tris:V[][];boxes:T.Box3[];box:T.Box3}
const shell=(tris:V[][]):Shell=>{const boxes=tris.map(t=>new T.Box3().setFromPoints(t));return {tris,boxes,box:boxes.reduce((a,b)=>a.union(b),new T.Box3())}};
const meets=(a:Shell,b:Shell)=>{
 if(!a.box.intersectsBox(b.box))return false;
 // 상대의 상자에 드는 세모만 남겨 하나씩 견준다
 const near:number[]=[];for(let j=0;j<b.boxes.length;j++)if(b.boxes[j].intersectsBox(a.box))near.push(j);
 if(near.length)for(let i=0;i<a.boxes.length;i++)if(a.boxes[i].intersectsBox(b.box))for(const j of near)if(a.boxes[i].intersectsBox(b.boxes[j])&&through(a.tris[i],b.tris[j]))return true;
 return false};
/** 줄 지어 놓은 점들을 이은 세모들 */
const sheet=(rows:V[][])=>rows.slice(1).flatMap((row,j)=>row.slice(1).flatMap((_,i)=>[[rows[j][i],row[i],row[i+1]],[rows[j][i],row[i+1],rows[j][i+1]]]));
/** 겹치는 꽃잎을 비켜 세워 보는 차례 */
const LEANS=[0,.05,-.05,.1,-.1,.15,-.15,.21,-.21,.28,-.28,.36,-.36];
/** 가늘고 긴 꽃잎 두 겹과 알갱이가 돌아 나는 꽃술. face 는 꽃이 보는 쪽, laid 는 비켜야 할 줄기와 잎, 먼저 놓은 꽃잎들 */
function bloom(petals:Clump,heart:Clump,cup:Clump,at:V,face:V,r:number,core:number,seed:number,laid:Shell[]){
 const d=dice(seed),x=v3(0,1,0).cross(face).normalize(),y=v3().crossVectors(face,x),n=15;
 for(const layer of [0,1])for(let k=0;k<n;k++){
  const a=(k+layer*.5+(d()-.5)*.42)/n*Math.PI*2,o=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)),s=v3().crossVectors(face,o),len=(r-core*.55)*(layer?.94:1.03)*(.88+.18*d()),wide=len*(.155+.035*d()),id=d();
  // 뒤쪽 겹은 조금 더 젖혀지고, 무게로 아래 꽃잎이 처진다
  const rise=(layer?.02:.16)+(d()-.5)*.13,fall=.16+.22*d()+(layer?.08:0),twist=(d()-.5)*.55;
  const shape=(more:number,slim:number)=>[...Array(10).keys()].map(j=>{const v=j/9;return Array.from({length:7},(_,i)=>{
   const u=i/3-1,h=slim*wide*(.34+.66*smooth(v,0,.55))*Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,v-.72)/.285,2.4))),l=core*.55+len*(v-.035*smooth(v,.8,1)*Math.exp(-u*u*14));
   const q=at.clone().addScaledVector(o,l).addScaledVector(s,u*h).addScaledVector(face,len*((rise+more)*v-fall*v*v)+h*(.30*u*u+u*twist*v)-.0004*layer);
   q.y-=len*.05*v*v;return {q,u,v}})});
  // 먼저 난 꽃잎이나 줄기를 뚫으면 조금 더 젖히거나 세우고, 그래도 안 되면 폭을 줄인다
  let rows=shape(0,1),done=false;
  for(const slim of [1,.88,.76,.64,.52]){for(const more of LEANS){
   rows=shape(more,slim);const mine=shell(sheet(rows.map(row=>row.map(p=>p.q))));
   if(laid.some(p=>meets(p,mine)))continue;
   laid.push(mine);done=true;break}if(done)break}
  if(!done)throw new Error(`꽃의 ${layer?'뒤':'앞'} 겹 ${k}번째 꽃잎이 놓일 자리가 없음`);
  petals.skin(rows.map(row=>row.map(p=>petals.put(p.q,p.u,p.v,id,2))));
 }
 // 꽃술: 바깥은 벌어진 작은 꽃, 가운데는 오므린 봉오리
 const dome=(q:number)=>core*.52*Math.sqrt(Math.max(0,1-q*q*.92)),rings=[0,.3,.6,.85,1];
 /** 바탕의 평평한 면들 위의 높이 */
 const bed=(q:number)=>{const i=Math.max(1,rings.findIndex(r=>r>=q));return lerp(dome(rings[i-1]),dome(rings[i]),(q-rings[i-1])/(rings[i]-rings[i-1]))-core*.05};
 heart.skin(rings.map(q=>Array.from({length:21},(_,i)=>{const a=i/20*Math.PI*2;return heart.put(at.clone().addScaledVector(x,Math.cos(a)*q*core).addScaledVector(y,Math.sin(a)*q*core).addScaledVector(face,dome(q)-core*.05),0,0,0,3,lerp(.75,.55,q))})));
 for(let k=0;k<150;k++){
  const q=Math.sqrt((k+.5)/150)*.985,a=k*2.39996,o=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)),m=at.clone().addScaledVector(o,q*core).addScaledVector(face,bed(q)-core*.03),up=face.clone().addScaledVector(o,q*.9).normalize(),s=v3().crossVectors(up,o).normalize(),w=v3().crossVectors(s,up),b=core*lerp(.052,.088,q)*(.9+.2*d()),h=b*lerp(1.0,1.9,smooth(q,.35,.8));
  const top=heart.put(m.clone().addScaledVector(up,h),0,0,d(),3,lerp(.86,1.18,q)),ring=[0,1,2,3,4].map(i=>{const t=i/5*Math.PI*2;return heart.put(m.clone().addScaledVector(s,Math.cos(t)*b).addScaledVector(w,Math.sin(t)*b),0,0,0,3,.62)});
  for(let i=0;i<5;i++)heart.I.push(top,ring[(i+1)%5],ring[i]);
 }
 // 꽃받침
 cup.skin([[.62,.02],[.60,-.16],[.42,-.38],[.17,-.52],[.10,-.60]].map(([q,z])=>Array.from({length:13},(_,i)=>{const a=i/12*Math.PI*2;return cup.put(at.clone().addScaledVector(x,Math.cos(a)*q*core).addScaledVector(y,Math.sin(a)*q*core).addScaledVector(face,z*core),0,0,.4,0,.8)})));
}

// ---- 매단 화분의 고사리 ----
/** 고사리 잎: 활처럼 휘어 늘어지는 줄기 양쪽으로 작은 잎이 빗살처럼 달린다 */
export const FERN=1.0625;
/** 창가에 건 고사리의 바람. 흔들리는 잎줄기는 at 을 지나는 앞뒤 축으로 turn 라디안까지 기운다 */
export const SWING={at:[-.68,.98,-.37] as [number,number,number],turn:.0042};
/** 잎이 바람에 옮겨 가는 가장 먼 거리보다 조금 넉넉한 값 (m) */
const SWAY=.005;
const swung=(p:V,way:number)=>{const x=p.x-SWING.at[0],y=p.y-SWING.at[1],c=Math.cos(SWING.turn*way),s=Math.sin(SWING.turn*way);return v3(SWING.at[0]+x*c-y*s,SWING.at[1]+x*s+y*c,p.z)};
/** 고사리의 작은 잎. root 는 줄기에 붙은 자리 */
interface Leaflet{root:V;rows:{q:V;u:number;v:number;id:number}[][];shade:number}
/** 바람에 양 끝까지 기우는 동안 줄 지은 점들이 쓸고 지나는 자리의 겉면: 가운데와 양 끝, 그리고 모서리가 지나간 띠 */
const sweep=(net:V[][])=>{
 const l=net.map(r=>r.map(p=>swung(p,-1))),r=net.map(o=>o.map(p=>swung(p,1))),out=[...sheet(net),...sheet(l),...sheet(r)],band=(j:number,i:number,m:number,n:number)=>out.push([l[j][i],l[m][n],r[m][n]],[l[j][i],r[m][n],r[j][i]]);
 net.forEach((row,j)=>row.forEach((_,i)=>{const down=j+1<net.length,side=i+1<row.length;if(down)band(j,i,j+1,i);if(side)band(j,i,j,i+1);if(down&&side)band(j,i,j+1,i+1)}));
 return out};
/** 두 선분 사이의 거리 */
const apart=(p:V,p2:V,q:V,q2:V)=>{
 const u=p2.clone().sub(p),v=q2.clone().sub(q),w=p.clone().sub(q),a=u.dot(u),b=u.dot(v),c=v.dot(v),d=u.dot(w),e=v.dot(w),D=a*c-b*b;
 let s=D>1e-14?clamp((b*e-c*d)/D,0,1):0;const t=clamp((b*s+e)/(c||1e-12),0,1);s=clamp((b*t-d)/(a||1e-12),0,1);
 return w.addScaledVector(u,s).addScaledVector(v,-t).length()};
/** still 은 그대로 있는 잎줄기, sway 는 바람에 흔들리는 잎줄기. at 은 흙 한가운데, wide 는 화분 입구의 반지름, back 은 어느 x 에서 뒤로 더 갈 수 없는 z (벽, 창살, 커튼), under 는 어느 z 에서 더 내려갈 수 없는 y (선반), ropes 는 비켜 갈 끈, posts 는 비켜 갈 화분과 받침, windy 는 바람을 받는지 */
function fern(still:Clump,sway:Clump,at:V,wide:number,ropes:T.Line3[],posts:Post[],back:(x:number)=>number,under:(z:number)=>number=()=>-9,windy=false){
 /** 화분 벽을 뚫지 않게 옆으로 민다. 안에 있던 것은 입구를 넘을 때까지 안에 둔다 */
 const clear=(p:V,more:number,free=false)=>{for(const o of posts)if(p.y>o.low-more&&p.y<o.high+more){
  const x=p.x-o.x,z=p.z-o.z,far=Math.hypot(x,z)||1e-6,r=o.r(p.y),in_=o.hollow?.(p.y)??0,to=o.hollow&&(o.ring||!free)&&far<(r+in_)/2?Math.min(far,in_-more):Math.max(far,r+more);
  p.x=o.x+x/far*to;p.z=o.z+z/far*to}};
 const hits=(p:V)=>posts.some(o=>{if(p.y<o.low-.0006||p.y>o.high+.0006)return false;const far=Math.hypot(p.x-o.x,p.z-o.z);return far<o.r(p.y)+.0008&&far>(o.hollow?.(p.y)??0)-.0008});
 /** 먼저 뻗은 줄기들 */
 const grown:{to:Clump,path:V[],sways:boolean,box:T.Box3,seed:number,leaves:Leaflet[]}[]=[],thick=(t:number)=>lerp(.00135,.00035,t);
 const d=dice(41),n=46,side=v3(),face=v3(),dir=v3(),up=v3(0,1,0);
 for(let k=0;k<n;k++){
  // 바깥 줄기는 묵어서 길게 늘어지고, 한가운데 다섯 가닥은 새잎이라 위로 서서 끝만 살짝 숙인다
  const fresh=k>=n-5,age=1-k/(n-1),a=k*2.39996+(d()-.5)*.6,c=k%3===1?sway:still,seed=d(),out=v3();
  // 흔들리는 줄기는 양 끝까지 기울었을 때도 끈과 화분을 비켜야 한다. 줄기 대신 끈을 반대로 기울여 본다
  const ways=windy&&c===sway?[0,-1,1]:[0],lines=ways.flatMap(w=>w?ropes.map(l=>new T.Line3(swung(l.start,-w),swung(l.end,-w))):ropes),spare=ways.length>1?.0015:0;
  const long=(fresh?.235:lerp(.17,.46,Math.pow(age,.8)))*(.82+.34*d()),lift=(fresh?1.42:lerp(1.25,.62,age))+(d()-.5)*(fresh?.12:.25);
  // 끝으로 갈수록 제 무게로 더 휜다
  const steps=30,pot=posts[0];
  const grow=(a:number)=>{
  out.set(Math.cos(a),0,Math.sin(a)*(Math.sin(a)<0?.55:.95));const path:V[]=[at.clone().addScaledVector(out,wide*lerp(.12,.55,age))];let tilt=lift,free=false;
  for(let i=1;i<=steps;i++){const t=i/steps;tilt=fresh?lift-1.15*Math.pow(t,1.9):lift-(lift+lerp(.45,1.12,age))*Math.pow(t,lerp(1,.86,age));
   // 뒤가 막혀 있으면 옆으로 돌아 뻗는다
   const p=path[i-1],room=smooth(p.z-Math.max(back(p.x),back(p.x+out.x*.04))-.012,0,.075),way=out.clone();
   if(out.z<0){way.z*=room;way.x+=(out.x<0?-1:1)*-out.z*(1-room);way.setLength(out.length())}
   const next=p.clone().addScaledVector(way,Math.cos(tilt)*long/steps).add(v3(0,Math.sin(tilt)*long/steps,0));next.z=Math.max(next.z,Math.min(p.z+.004,back(next.x)+.012));next.y=Math.max(next.y,under(next.z)+.004);clear(next,.0045+spare,free);
   // 끈에 가까워지면 지금 있는 쪽으로 비켜 지나간다
   for(const l of lines)if([.35,.7,1].some(f=>gap(l,p.clone().lerp(next,f))<.0085)){
    const near=l.closestPointToPoint(next,true,v3()),aside=v3(-out.z,0,out.x).normalize(),y=next.y;
    next.copy(near).addScaledVector(aside,p.clone().sub(near).dot(aside)<0?-.0095:.0095).setY(y);
   }
   // 줄기는 언제나 벽과 창살 앞, 화분 밖에 있다
   if(p.y>pot.high+.004)free=true;
   // 입구를 넘은 줄기는 테두리로 내려오기 전에 미리 바깥으로 벌어진다
   {const h=next.y-pot.high,x=next.x-pot.x,z=next.z-pot.z,far=Math.hypot(x,z),to=pot.r(pot.high)+.0035+spare-h*.9;if(free&&next.y<p.y&&h>0&&h<.03&&far<to){next.x=pot.x+x/far*to;next.z=pot.z+z/far*to}}
   clear(next,.0035+spare,free);next.z=Math.max(next.z,back(next.x)+.006);next.y=Math.max(next.y,under(next.z)+.004);
   path.push(next)}
  return path};
  /** 되돌아가거나 제 몸에 닿거나 한 마디만 길게 늘어난 줄기인지 */
  const knotted=(p:V[])=>{
   const go=p.slice(1).map((q,i)=>q.clone().sub(p[i])),far=go.map(g=>g.length());if(Math.max(...far)>long/steps*2.2||Math.min(...far)<long/steps*.3)return true;
   for(let i=1;i<steps;i++)if(go[i].dot(go[i-1])<far[i]*far[i-1]*.5)return true;
   for(let i=0;i<steps;i++){const l=new T.Line3(p[i],p[i+1]);for(let j=i+3;j<=steps;j++)if(gap(l,p[j])<.004)return true}
   return false};
  /** 먼저 뻗은 줄기를 지나는지. 한쪽만 흔들리면 가운데와 양 끝까지 기울었을 때를 모두 본다 */
  const sways=windy&&c===sway,crossing=(p:V[])=>grown.some(o=>(sways===o.sways?[0]:[0,-1,-.5,.5,1]).some(w=>{
   const at=w?p.map(q=>swung(q,sways?w:-w)):p,box=new T.Box3().setFromPoints(at).expandByScalar(.004);if(!box.intersectsBox(o.box))return false;
   for(let i=0;i<steps;i++)for(let j=0;j<steps;j++){
    const near=thick(i/steps)+thick(j/steps)+.0003;if(at[i].distanceToSquared(o.path[j])>(near+at[i].distanceTo(at[i+1])+o.path[j].distanceTo(o.path[j+1]))**2)continue;
    if(apart(at[i],at[i+1],o.path[j],o.path[j+1])<near)return true}
   return false}));
  // 끈을 피하다 엉킨 줄기는 방향을 조금씩 틀어 다시 뻗는다
  const bad=(p:V[])=>knotted(p)||crossing(p);let path=grow(a);for(let i=1;i<=30&&bad(path);i++)path=grow(a+Math.ceil(i/2)*(i%2?.04:-.04));
  if(bad(path))throw new Error(`고사리의 ${k}번째 줄기가 엉킴`);
  const leaves:Leaflet[]=[];grown.push({to:c,path,sways,box:new T.Box3().setFromPoints(path),seed,leaves});
  const pairs=Math.round(lerp(20,34,age)),twist=(d()-.5)*.7,near:Shell[]=[],droop=.10+.35*d(),bend=(d()-.5)*.4;
  for(let j=0;j<pairs;j++)for(const s of [-1,1]){
   const t=.10+.90*(j+(s>0?.5:0))/pairs,q=Math.min(steps-1e-3,t*steps),i=Math.floor(q),p=path[i].clone().lerp(path[i+1],q-i);
   dir.subVectors(path[i+1],path[i]).normalize();side.crossVectors(dir,up).normalize().applyAxisAngle(dir,twist*t);face.crossVectors(side,dir).normalize();
   const full=lerp(.021,.034,age)*Math.pow(Math.sin(Math.PI*Math.pow(clamp(t,0,1),.62)),.75)*(.94+.12*d())+.0022,sag=droop+(d()-.5)*.08,fold=bend+(d()-.5)*.1;
   // 이웃한 잎은 비슷하게 처지고 비슷하게 기울어 서로 스치지 않는다. 그래도 닿는 잎은 줄여 보고, 안 되면 내지 않는다
   for(const size of [full,full*.84,full*.7,full*.56]){
   const half=size*.155+.0006;
   const along=side.clone().multiplyScalar(s).addScaledVector(dir,.30+.35*t).normalize(),across=v3().crossVectors(face,along).applyAxisAngle(along,fold);
   const place=()=>[0,.22,.62,1].map((v,m)=>{const w=half*[.62,1.08,.80,.10][m],m0=p.clone().addScaledVector(along,size*v).addScaledVector(face,size*(.10*v-sag*v*v));
    return [-1,0,1].map(u=>{const q=m0.clone().addScaledVector(across,u*w).addScaledVector(face,Math.abs(u)*w*.30);const wall=back(q.x)+.002+.002*Math.abs(u);if(m&&q.z<wall){q.z=wall;flat=true}if(m)q.y=Math.max(q.y,under(q.z)+.001+.001*Math.abs(u));return {q,u,v}})});
   let flat=false,rows=place();
   // 벽이나 창살에 닿는 작은 잎은 그대로 밀면 접혀서 스스로를 뚫는다. 벽과 나란하게 눕혀 다시 놓는다
   if(flat){along.addScaledVector(dir,.6).setZ(0).normalize();across.set(-along.y,along.x,0).multiplyScalar(s);rows=place()}
   // 벽에 밀려 늘어난 잎은 쓰지 않는다
   if(rows.reduce((s,row,m)=>m?s+row[1].q.distanceTo(rows[m-1][1].q):s,0)>size*1.12)continue;
   // 끈이나 화분이 지나는 자리도 비운다
   if(ways.some(w=>{const at=(q:V)=>w?swung(q,w):q;return rows.some((row,m)=>m&&[0,1,2].some(u=>[.2,.4,.6,.8,1].some(f=>hits(at(rows[m-1][u].q.clone().lerp(row[u].q,f)))||u<2&&hits(at(row[u].q.clone().lerp(row[u+1].q,f))))))}))continue;
   if(lines.some(l=>rows.some((row,m)=>m&&[0,.2,.4,.6,.8,1].some(f=>gap(l,rows[m-1][1].q.clone().lerp(row[1].q,f))<half*1.1+.0022))))continue;
   // 같은 줄기에 먼저 난 잎과 서로 지나지 않아야 한다
   const mine=shell(sheet(rows.map(row=>row.map(o=>o.q))));if(near.some(o=>meets(o,mine)))continue;
   near.push(mine);
   leaves.push({root:p,rows:rows.map(row=>row.map(o=>({...o,id:clamp(seed*.55+t*.40+d()*.05,0,1)}))),shade:lerp(1.35,2.45,smooth(t,0,.45))});break}
  }
 }
 // 줄기가 모두 뻗은 뒤에 작은 잎을 하나씩 놓는다. 다른 줄기나 먼저 놓은 잎을 지나는 잎은 줄기에 붙은 채로 줄여 보고, 안 되면 내지 않는다
 const stalks=grown.map(o=>{const c=new Clump(),at=(i:number)=>v3().fromArray(c.P,c.I[i]*3);c.tube(o.path,t=>{const w=thick(t);return [w,w]},5,0,0,undefined,false);return shell(Array.from({length:c.I.length/3},(_,i)=>[at(i*3),at(i*3+1),at(i*3+2)]))});
 const placed=grown.map(()=>({box:new T.Box3(),list:[] as Shell[]}));
 grown.forEach((o,k)=>{o.leaves=o.leaves.filter(leaf=>{
  for(const size of [1,.8,.62,.46]){
   const net=leaf.rows.map(row=>row.map(s=>size<1?s.q.clone().sub(leaf.root).multiplyScalar(size).add(leaf.root):s.q)),mine=shell(sheet(net));
   // 한쪽만 흔들리면 양 끝까지 기우는 동안 쓸고 지나는 자리를 모두 본다. 가까이에 무엇이 있을 때만 셈한다
   let wide:Shell|undefined;const reach=mine.box.clone().expandByScalar(windy?SWAY:0);
   const hit=(s:Shell,sways:boolean)=>s.box.intersectsBox(reach)&&meets(sways===o.sways?mine:wide??=shell(sweep(net)),s);
   if(grown.some((other,j)=>j!==k&&hit(stalks[j],other.sways)||placed[j].box.intersectsBox(reach)&&placed[j].list.some(s=>hit(s,other.sways))))continue;
   leaf.rows.forEach((row,j)=>row.forEach((s,i)=>s.q=net[j][i]));placed[k].box.union(mine.box);placed[k].list.push(mine);return true}
  return false})});
 for(const {to:c,path,seed,leaves} of grown){
  c.tube(path,t=>{const w=thick(t);return [w,w]},5,seed,0,undefined,false);
  for(const {rows,shade} of leaves)c.skin(rows.map(row=>row.map(o=>c.put(o.q,o.u,o.v,o.id,FERN,shade))));
 }
}

/** 어색한 조각을 덜어 내고 새로 빚은 물건을 끼운다. 매단 화분에는 덩굴 대신 고사리를 심는다 */
export function refresh(room:T.Object3D,env:T.Texture,cushions=makeCushions()){
 const parts:{mesh:T.Mesh;kind:string;short:string;color:T.Color;pieces:Piece[]}[]=[];
 room.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  let k:T.Object3D|null=o;while(k&&!/^(Lit|Full)_/.test(k.name))k=k.parent;
  const kind=/^(Lit_Vertex|Full_Vertex|Full_Hanging)/.exec(k?.name??'')?.[0];if(!kind)return;
  const m=o.material as T.MeshStandardMaterial;parts.push({mesh:o,kind,short:m.name.replace('Atelier_',''),color:m.color,pieces:split(o.geometry)});
 });
 // 새로 놓는 물건에 입힐 빛: 책상 위 물건들에 구워 둔, 해를 뺀 빛
 const glow=new Baked();
 for(const p of parts)if(p.kind==='Lit_Vertex'&&!['Glow','Coffee'].includes(p.short))for(const q of p.pieces)glow.add(p.mesh.geometry,q.at,undefined,9);
 /** 조건에 맞는 조각을 지우고, 거기 구워진 빛을 옮겨 담는다 */
 const take=(what:string,want:number,test:(kind:string,short:string,q:Piece)=>boolean,light:Baked,tinted=false,every=1)=>{
  let n=0;
  for(const {mesh,kind,short,color,pieces} of parts){
   const out=pieces.filter(q=>test(kind,short,q));if(!out.length)continue;
   const g=mesh.geometry,gone=new Set(out.flatMap(q=>q.at));n+=out.length;
   for(const q of out)light.add(g,q.at,tinted?color:undefined,every);
   const I=g.index!.array,keep:number[]=[];for(let i=0;i<I.length;i+=3)if(!gone.has(I[i]))keep.push(I[i],I[i+1],I[i+2]);
   const at=new Map<number,number>(),N=new T.BufferGeometry();
   for(let i=0;i<g.attributes.position.count;i++)if(!gone.has(i))at.set(i,at.size);
   for(const name of ['position','normal','color']){const a=g.attributes[name],b=new Float32Array(at.size*3);for(const [i,j] of at)for(let k=0;k<3;k++)b[j*3+k]=a.getComponent(i,k);N.setAttribute(name,new T.BufferAttribute(b,3))}
   N.setIndex(keep.map(i=>at.get(i)!));g.dispose();mesh.geometry=N;
   parts.find(p=>p.mesh===mesh)!.pieces=split(N);
  }
  if(n!==want)throw new Error(`방에서 ${what} 조각을 ${want}개 찾아야 하는데 ${n}개입니다.`);
 };
 const home=(kind:string)=>room.getObjectByName(kind)??parts.find(p=>p.kind===kind)!.mesh.parent!;
 // 옮길 수 있는 물건은 저마다 한 묶음으로 모은다. home 은 things.ts의 SPOTS 이름
 const olds:Record<string,Old>={};
 // 격자에 맞추어 자리를 옮긴 것은 모형에서 놓여 있는 곳(from)을 따로 적는다
 for(const [id,at,from] of [['cup','tea',[-.598,0,.138]],['glasses','specs',[-.365,0,.430]],['note','note',[.045,0,.475]],['vase','bloom',[.335,0,-.40]],['pilea','pot'],['fern','hang']] as [string,string,[number,number,number]?][]){const group=new T.Group();group.name='thing:'+id;room.add(group);olds[id]={group,home:at,from,shade:SHADE[id]}}
 const under=(id:string,kind:string)=>{const {group}=olds[id];let o=group.children.find(c=>c.name===kind);if(!o){o=new T.Group();o.name=kind;group.add(o)}return o};
 const place=(kind:string,g:T.BufferGeometry,short:string,color:T.Color,map?:T.Texture|null,id?:string)=>{const m=new T.MeshStandardMaterial({color,map:map??null});m.name='Atelier_'+short;const o=new T.Mesh(g,m);(id?under(id,kind):home(kind)).add(o);return o};
 /** 방에 붙어 있던 조각을 물건의 묶음으로 옮긴다 */
 const lift=(id:string,want:number,test:(kind:string,short:string,q:Piece)=>boolean)=>{
  let n=0;
  for(const {mesh,kind,short,pieces} of parts){
   const mine=pieces.filter(q=>test(kind,short,q));if(!mine.length)continue;n+=mine.length;
   const g=mesh.geometry,I=g.index!.array,go=new Set(mine.flatMap(q=>q.at));
   const cut=(want:boolean)=>{
    const at=new Map<number,number>(),N=new T.BufferGeometry(),index:number[]=[];
    for(let i=0;i<g.attributes.position.count;i++)if(go.has(i)===want)at.set(i,at.size);
    for(const name of ['position','normal','color']){const a=g.attributes[name],b=new Float32Array(at.size*3);for(const [i,j] of at)for(let k=0;k<3;k++)b[j*3+k]=a.getComponent(i,k);N.setAttribute(name,new T.BufferAttribute(b,3))}
    for(let i=0;i<I.length;i+=3)if(go.has(I[i])===want)index.push(at.get(I[i])!,at.get(I[i+1])!,at.get(I[i+2])!);
    N.setIndex(index);return N;
   };
   under(id,kind).add(new T.Mesh(cut(true),mesh.material));mesh.geometry=cut(false);g.dispose();
   parts.find(p=>p.mesh===mesh)!.pieces=split(mesh.geometry);
  }
  if(n!==want)throw new Error(`방에서 옮길 물건 ${id}의 조각을 ${want}개 찾아야 하는데 ${n}개입니다.`);
 };
 const colorOf=(short:string)=>parts.find(p=>p.short===short)!.color.clone();
 const inside=(q:Piece,x0:number,x1:number,y0:number,y1:number,z0:number,z1:number)=>q.mid.x>x0&&q.mid.x<x1&&q.mid.y>y0&&q.mid.y<y1&&q.mid.z>z0&&q.mid.z<z1;

 // 찻잔
 const tea=new Baked(),brew=new Baked();
 take('커피',1,(k,s)=>k==='Lit_Vertex'&&s==='Coffee',brew);
 for(const p of parts)if(p.kind==='Lit_Vertex'&&p.short==='Porcelain')for(const q of p.pieces)tea.add(p.mesh.geometry,q.at);
 take('찻잔',6,(k,s,q)=>k==='Lit_Vertex'&&(s==='Porcelain'||s==='Clay')&&inside(q,-.72,-.48,0,.13,.02,.26),new Baked());
 const china=new T.Color(.865,.785,.60),body=cup().done(tea);
 // 옆모습에서 입술과 굽이 시작하는 자리 (전체 61칸)
 place('Lit_Vertex',body,'Porcelain',china,glaze(28/60,55/60),'cup');
 place('Lit_Vertex',handle().done(tea),'Porcelain',china,glaze(9,9),'cup');
 place('Lit_Vertex',saucer().done(tea,undefined,v3(0,1,0)),'Porcelain',china,glaze(17.5/26,23/26),'cup');
 place('Lit_Vertex',coffee().done(brew,undefined,v3(0,1,0)),'Coffee',new T.Color(1,1,1),crema(),'cup');

 // 안경
 const metal=new Baked(),kit=glasses();
 take('안경',5,(k,s,q)=>k==='Lit_Vertex'&&(s==='Brass'||s==='Walnut')&&inside(q,-.50,-.24,0,.03,.29,.53),metal);
 for(const [clump,short,color] of [[kit.wire,'Brass',colorOf('Brass')],[kit.tips,'Horn',new T.Color(.105,.036,.012)],[kit.pads,'Pad',new T.Color(.80,.70,.52)]] as [Clump,string,T.Color][])place('Lit_Vertex',clump.done(metal,undefined,v3(0,1,0)),short,color,null,'glasses');
 // 렌즈는 비치는 것만 더한다
 const lens=kit.glass.done(metal),shine=new T.MeshPhysicalMaterial({color:0,roughness:.02,ior:1.6,envMap:env,envMapIntensity:.42,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false});
 lens.deleteAttribute('color');olds.glasses.group.add(new T.Mesh(lens,shine));

 // 방석: 천과 테두리 끈을 통째로 바꾼다
 cushions.forEach((c,i)=>{
  const old=['LinenSage','LinenApricot'][i],line=['Seafoam','Peach'][i],light=new Baked(),color=colorOf(old),trim=colorOf(line),p=v3();
  for(const q of parts.filter(q=>q.kind==='Lit_Vertex'&&(q.short===old||q.short===line))){if(q.short===old)for(const k of q.pieces)light.add(q.mesh.geometry,k.at,undefined,10);q.mesh.geometry.dispose();q.mesh.removeFromParent();q.pieces=[]}
  c.paint((at,n)=>{light.at(at,n,p);return p.set(Math.sqrt(p.x),Math.sqrt(p.y),Math.sqrt(p.z))});
  place('Lit_Vertex',c.cloth,old,color).frustumCulled=false;place('Lit_Vertex',c.cord,line,trim);
 });

 // 창턱 화분
 const leafy=new Baked(),clay=new Baked(),near=(q:Piece)=>inside(q,-.62,-.33,.10,.42,-.68,-.38);
 take('화분',1,(k,s,q)=>k==='Full_Vertex'&&s==='Clay'&&near(q),clay,true);
 take('화분 잎과 줄기',70,(k,s,q)=>k==='Full_Vertex'&&s in GREEN&&near(q),leafy,true,6);
 const mud=colorOf('Clay'),fern0=colorOf('Fern');
 place('Full_Vertex',pot().done(clay,mud),'Clay',mud,null,'pilea');
 place('Full_Vertex',pilea().done(leafy,fern0),'Fern',fern0,null,'pilea');

 // 꽃송이: 꽃술마다 가까운 꽃잎을 모아 같은 자리, 같은 크기, 같은 쪽으로 새로 만든다
 const hearts=parts.filter(p=>p.kind==='Full_Vertex'&&PETAL.has(p.short)).flatMap(p=>p.pieces.filter(q=>q.at.length===84).map(q=>({p,q}))),leaves=parts.filter(p=>p.kind==='Full_Vertex'&&PETAL.has(p.short)).flatMap(p=>p.pieces.filter(q=>q.at.length===45).map(q=>({p,q})));
 const made=new Map<string,{petal:Clump;light:Baked;color:T.Color}>(),pollen=new Map<string,{heart:Clump;light:Baked;color:T.Color}>(),sepal=new Clump(),green=new Baked(),olive=colorOf('Olive');
 // 꽃병에 꽂힌 줄기와 잎. 꽃잎은 이것도 비켜 놓는다
 const stems=parts.filter(p=>p.kind==='Full_Vertex'&&p.short in GREEN).flatMap(p=>p.pieces.filter(q=>inside(q,.15,.50,.0,.45,-.52,-.28)).map(q=>{
  const own=new Set(q.at),P=p.mesh.geometry.attributes.position,I=p.mesh.geometry.index!.array,tris:V[][]=[];
  for(let i=0;i<I.length;i+=3)if(own.has(I[i]))tris.push([0,1,2].map(j=>v3().fromBufferAttribute(P,I[i+j])));
  return shell(tris)}));
 hearts.forEach(({p,q},k)=>{
  const mine=leaves.map(l=>({...l,d:l.q.mid.distanceTo(q.mid)})).sort((a,b)=>a.d-b.d).slice(0,11),short=mine[0].p.short;
  const tips=mine.map(l=>v3().fromBufferAttribute(l.p.mesh.geometry.attributes.position,l.q.at[42]));
  const mid=tips.reduce((a,b)=>a.add(b),v3()).divideScalar(tips.length),face=v3();
  tips.map(t=>({t,a:0})).forEach(({t},i)=>{for(let j=i+1;j<tips.length;j++){const c=v3().crossVectors(t.clone().sub(mid),tips[j].clone().sub(mid));face.addScaledVector(c,c.dot(v3(0,.25,1))<0?-1:1)}});
  face.normalize();
  const r=tips.reduce((s,t)=>s+t.distanceTo(q.mid),0)/tips.length,core=q.box.getSize(v3()).length()/2*.74;
  if(!made.has(short))made.set(short,{petal:new Clump(),light:new Baked(),color:mine[0].p.color.clone()});
  if(!pollen.has(p.short))pollen.set(p.short,{heart:new Clump(),light:new Baked(),color:p.color.clone()});
  bloom(made.get(short)!.petal,pollen.get(p.short)!.heart,sepal,q.mid.clone(),face,r,core,k*97+5,stems);
 });
 for(const [short,m] of made)take('꽃잎',leaves.filter(l=>l.p.short===short).length,(k,s,q)=>k==='Full_Vertex'&&s===short&&q.at.length===45,m.light,true,2);
 for(const [short,m] of pollen)take('꽃술',hearts.filter(h=>h.p.short===short).length,(k,s,q)=>k==='Full_Vertex'&&s===short&&q.at.length===84,m.light,true,2);
 for(const p of parts)if(p.kind==='Full_Vertex'&&p.short in GREEN)for(const q of p.pieces)if(q.at.length===91)green.add(p.mesh.geometry,q.at,p.color,2);
 for(const [short,m] of made)place('Full_Vertex',m.petal.done(m.light,m.color),short,m.color,null,'vase');
 for(const [short,m] of pollen)place('Full_Vertex',m.heart.done(m.light,m.color),short,m.color,null,'vase');
 place('Full_Vertex',sepal.done(green,olive),'Olive',olive,null,'vase');

 // 매단 화분의 덩굴을 걷어 내고 흙을 채워 고사리를 심는다
 const shoots=new Baked();
 take('덩굴',VINES,(k,s,q)=>s in GREEN&&(q.mid.x<0||q.mid.x>.9)&&[45,112,252].includes(q.at.length),shoots,true,100);
 const pots=parts.filter(p=>p.short==='Ivory'&&p.kind==='Full_Vertex').flatMap(p=>p.pieces.filter(q=>q.at.length===256).map(q=>({p,q}))),dim=new Baked(),f=cloudOf(6);
 for(const {p,q} of pots)dim.add(p.mesh.geometry,q.at,p.color);
 for(const {q} of pots){
  // 왼쪽 것은 창가 고리에 걸려 있고, 오른쪽 것은 선반에 놓여 있다
  const id=q.mid.x<0?'fern':undefined,still=new Clump(),sway=new Clump(),soil=new Clump(),w=(q.box.max.x-q.box.min.x)/2*.93,y=q.box.max.y-.010;
  soil.skin([0,.3,.6,.85,1].map(s=>Array.from({length:49},(_,i)=>{const a=(i%48)/48*Math.PI*2,x=Math.cos(a)*s*w,z=Math.sin(a)*s*w;return soil.put(v3(q.mid.x+x,y+.007*(1-s*s)+(f(x*220+40,z*220+40)-.5)*.007,q.mid.z+z),x*14,z*14,0,5,.7)}).reverse()));
  // 창가 화분은 뒤에 창살이 있고 오른쪽 고리로 옮기면 옆에 커튼이 있다. 선반 화분은 바로 뒤가 벽이고 밑이 선반이다
  // 끈은 화분 입구의 세 곳에서 한 점으로 모인다. 조각마다 아래쪽 여섯 점과 그 위의 여섯 점이 한 마디다
  const ropes=parts.filter(p=>p.short==='Birch'&&p.kind==='Full_Vertex').flatMap(p=>p.pieces.filter(o=>Math.abs(o.mid.x-q.mid.x)<.15&&o.box.min.y>q.box.min.y&&o.box.max.y>q.box.max.y+.3).map(o=>{
   const P=p.mesh.geometry.attributes.position,l=o.at.map(i=>v3().fromBufferAttribute(P,i)).sort((a,b)=>a.y-b.y),mean=(k:number)=>l.slice(k,k+6).reduce((a,b)=>a.add(b),v3()).divideScalar(6);return new T.Line3(mean(0),mean(6))}));
  if(ropes.length!==3)throw new Error('화분의 끈을 찾지 못함: '+ropes.length);
  const rim=q.box.max.y,posts:Post[]=[{x:q.mid.x,z:q.mid.z,low:q.box.min.y,high:rim,r:h=>OUTER(h-rim),hollow:h=>INNER(h-rim)}];
  if(id){const o=neighbor();ropes.push(...o.ropes);posts.push(...o.posts)}
  fern(still,sway,v3(q.mid.x,y+.002,q.mid.z),w,ropes,posts,id?x=>q.mid.z+lerp(-.165,.006,smooth(x-q.mid.x,.07,.165)):()=>-.6445,id?undefined:z=>z<-.482?.8505:-9,!!id);
  place('Full_Vertex',still.done(shoots,fern0),'Fern',fern0,null,id);
  place(id?'Full_Hanging':'Full_Vertex',sway.done(shoots,fern0),'Fern',fern0,null,id);
  place('Full_Vertex',soil.done(dim,mud,v3(0,1,0)),'Clay',mud,null,id);
 }

 // 노트와 펜, 꽃병과 줄기, 창가에 건 화분과 끈을 방에서 떼어 낸다
 lift('note',50,(k,s,q)=>k==='Lit_Vertex'&&inside(q,-.20,.30,-.01,.06,.30,.66));
 lift('vase',53,(k,s,q)=>k==='Lit_Vertex'&&s==='Celadon'||k==='Full_Vertex'&&inside(q,.15,.50,.0,.45,-.52,-.28));
 lift('fern',4,(k,s,q)=>k==='Full_Vertex'&&(s==='Ivory'||s==='Birch')&&inside(q,-1.05,-.60,.30,1.6,-.60,-.20));

 // 다 덜어 낸 빈 조각과, 이제 아무도 쓰지 않는 재질을 치운다
 for(const {mesh} of parts)if(!mesh.geometry.index!.count){mesh.removeFromParent();mesh.geometry.dispose()}
 const used=new Set<unknown>();room.traverse(o=>{if(o instanceof T.Mesh)used.add(o.material)});
 for(const {mesh} of parts){const m=mesh.material as T.Material;if(!used.has(m)){used.add(m);m.dispose()}}
 /** 어느 자리에서 +x -x +y -y +z -z 를 보는 면이 받는 빛 */
 const around=(p:V)=>[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(([x,y,z])=>glow.at(p,v3(x,y,z),v3()));
 return {around,olds};
}
