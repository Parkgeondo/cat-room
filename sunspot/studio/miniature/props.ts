import * as T from 'three';
import {GREEN,PETAL} from './leaf';
import {makeCushions} from '../../src/world/cushion';

// Study.blend에서 가까이 보면 어색한 물건(찻잔, 안경, 창턱 화분, 꽃송이)을 덜어 내고 그 자리에 새로 빚어 넣는다.
// 빛은 덜어 낸 물건에 구워 둔 값을 가까운 자리와 비슷한 방향에서 옮겨 온다. room.glb는 바꾸지 않는다.

type V=T.Vector3;
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const {lerp,clamp,smoothstep:smooth}=T.MathUtils;
/** 켤 때마다 같은 모양이 나오게 하는 난수 */
const dice=(seed:number)=>()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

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

/** 구워 둔 빛: 자리, 방향, 값 */
class Baked{
 private list:{p:V;n:V;c:V}[]=[];
 add(g:T.BufferGeometry,at:number[],by?:T.Color,every=1){
  const {position:P,normal:N,color:C}=g.attributes;
  for(let k=0;k<at.length;k+=every){
   const i=at[k],c=v3(C.getX(i),C.getY(i),C.getZ(i));c.multiply(c);
   if(by)c.set(c.x/Math.max(by.r,.012),c.y/Math.max(by.g,.012),c.z/Math.max(by.b,.012));
   this.list.push({p:v3().fromBufferAttribute(P,i),n:v3().fromBufferAttribute(N,i),c});
  }
 }
 /** 가깝고 같은 쪽을 보는 점일수록 크게 섞는다 */
 at(p:V,n:V,out:V){
  let all=0;out.set(0,0,0);
  for(const q of this.list){const f=.03+Math.max(0,q.n.dot(n)),w=f*f*f/Math.pow(q.p.distanceToSquared(p)+4e-5,1.5);out.addScaledVector(q.c,w);all+=w}
  return all?out.divideScalar(all):out;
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
  this.skin(profile.map(([r,y],k)=>Array.from({length:around+1},(_,i)=>{const a=i/around*Math.PI*2,q=r+wobble(a,k);return this.put(v3(at.x+Math.cos(a)*q,at.y+y,at.z+Math.sin(a)*q),i/around,k/n,0,kind,shade(k))})));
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
const CUP=v3(-.598,.0085,.138);
/** 찻잔 바깥 옆모습: 높이에 따른 반지름 */
const belly=(y:number)=>.0335+.0305*Math.pow(clamp(y/.108,0,1),.46)+.0012*smooth(y,.095,.111);
const WALL=.0034,RIM=.1115,LEVEL=.0965;
function cup(){
 const c=new Clump(),out:[number,number][]=[],n=22;
 // 안쪽 바닥 → 안쪽 벽 → 둥근 입술 → 바깥 벽 → 굽
 out.push([0,.0085],[.016,.0086],[.026,.0098]);
 for(let k=1;k<=n;k++){const y=lerp(.012,RIM-.0018,k/n);out.push([belly(y)-WALL*lerp(1.5,1,k/n),y])}
 for(let k=0;k<=6;k++){const a=Math.PI*(1-k/6);out.push([belly(RIM)-WALL/2+Math.cos(a)*WALL/2,RIM-.0014+Math.sin(a)*.0018])}
 for(let k=n;k>=0;k--){const y=lerp(.0045,RIM-.002,k/n);out.push([belly(y),y])}
 out.push([.0335,.0030],[.0325,.0004],[.0312,0],[.0296,.0006],[.0286,.0032],[0,.0036]);
 // 손으로 빚은 잔이라 입술이 자로 잰 듯 둥글지는 않다
 c.turn(out,CUP,96,0,k=>k<3?.55:k<3+n?lerp(.6,1,(k-3)/n):1,a=>.00035*Math.sin(a*2+.6)+.0002*Math.sin(a*5+2));
 return c;
}
function handle(){
 // 벽 두께 안에서 시작하고 끝나야 잔 안쪽으로 튀어나오지 않는다
 const c=new Clump(),top=.088,low=.030,a=v3(-belly(top)+WALL*.45,top),b=v3(-belly(low)+WALL*.45,low);
 const line=new T.CatmullRomCurve3([a,v3(a.x-.013,top+.0045),v3(a.x-.030,top-.004),v3(a.x-.0365,top-.022),v3(a.x-.031,top-.041),v3(b.x-.012,low+.0065),b],false,'centripetal');
 const dir=.13;
 c.tube(line.getSpacedPoints(44).map(p=>v3(p.x*Math.cos(dir),p.y,p.x*Math.sin(dir)).add(CUP)),t=>{const f=Math.pow(Math.abs(t*2-1),7);return [lerp(.0068,.0098,f),lerp(.0040,.0064,f)]},16,0,0,v3(-Math.sin(dir),0,Math.cos(dir)),false);
 for(let i=0;i<c.UV.length;i+=2){c.UV[i]=c.UV[i]*.08+.2;c.UV[i+1]=.62}
 return c;
}
function saucer(){
 const c=new Clump(),at=v3(CUP.x,.0006,CUP.z),top:[number,number][]=[[0,.0072],[.030,.0072],[.0355,.0074],[.0385,.0088],[.046,.0100]];
 for(let k=1;k<=12;k++){const t=k/12;top.push([lerp(.046,.1065,t),.0100+.0105*Math.pow(t,1.7)])}
 c.turn([...top,[.1078,.0208],[.1082,.0200],[.1074,.0190],[.090,.0128],[.066,.0062],[.052,.0040],[.0505,.0004],[.0485,0],[.0465,.0008],[.045,.0034],[0,.0036]],at,96,0,k=>k<4?.62:1);
 return c;
}
function coffee(){
 const c=new Clump(),r=belly(LEVEL)-WALL*1.02,rings=[0,.2,.4,.6,.75,.86,.93,.97,1];
 c.skin(rings.map((q,k)=>Array.from({length:73},(_,i)=>{
  const a=i/72*Math.PI*2,m=k===8?.0013:k===7?.0005:k===6?.0001:0;
  const id=c.put(v3(CUP.x+Math.cos(a)*r*q,CUP.y+LEVEL+m,CUP.z+Math.sin(a)*r*q));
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
function glasses(){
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
  pads.skin(rows,true);
  // 경첩에서 뒤로 뻗어 귀 뒤로 굽는 다리
  const hinge=rim(s,s<0?Math.PI-.30:.30,LENS+.001),out=hinge.clone().add(v3(s*.0062,.0004,-.003)),turn=s<0?.055:.115;
  wire.tube([hinge,hinge.clone().add(v3(s*.0040,.0004,.0004)),out,out.clone().add(v3(0,0,-.006))],()=>[.0017,.0024],8);
  const leg=new T.CatmullRomCurve3([[0,0],[.045,-.0015],[.095,-.0045],[.128,-.0085],[.148,-.0190],[.163,-.0335],[.170,.0032-out.y]].map(([d,y])=>out.clone().add(v3(-s*Math.sin(turn)*d,y,-.004-Math.cos(turn)*d)))).getSpacedPoints(60);
  wire.tube(leg.slice(0,32),t=>[lerp(.0016,.0011,t),lerp(.0024,.0012,t)],8,0,0,v3(0,1,0));
  tips.tube(leg.slice(28),t=>{const e=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,t-.86)/.14,2)))*Math.min(1,.55+t*4);return [Math.max(.0002,lerp(.0024,.0034,t)*e),Math.max(.0002,.0022*e)]},12,0,0,v3(1,0,0));
 }
 const l=rim(-1,.33),r=rim(1,Math.PI-.33),m=l.clone().lerp(r,.5).add(v3(0,.0052,.0012));
 wire.tube(new T.QuadraticBezierCurve3(l,m.clone().multiplyScalar(2).sub(l.clone().lerp(r,.5)),r).getPoints(14),()=>[.0014,.0019],8);
 return {wire,tips,pads,glass};
}

// ---- 창턱 화분: 동글동글한 잎이 긴 잎자루 끝에 달리는 필레아 ----
const POT=v3(-.483,.1106,-.522);
function pot(){
 const c=new Clump(),n=10,out:[number,number][]=[[.0385,.052],[.0395,.0625],[.0402,.0655],[.0418,.0668],[.0440,.0665],[.0453,.0648],[.0456,.0620],[.0452,.0520],[.0446,.0500],[.0428,.0492],[.0408,.0486]];
 for(let k=1;k<=n;k++)out.push([lerp(.0408,.0298,k/n),lerp(.0486,.0052,k/n)]);
 out.push([.0290,.0040],[0,.0040]);
 c.turn(out,POT,64,4,k=>k<2?.5:1,(a,k)=>.0003*Math.sin(a*3+k*.7));
 // 물받침
 c.turn([[0,.0036],[.034,.0036],[.0375,.0060],[.0392,.0106],[.0402,.0116],[.0414,.0112],[.0416,.0100],[.0390,.0030],[.0370,0],[0,.0002]],POT,64,4,k=>k<3?.55:.9);
 const f=cloudOf(2);
 c.skin([0,.25,.5,.7,.85,1].map(q=>Array.from({length:49},(_,i)=>{const a=(i%48)/48*Math.PI*2,x=Math.cos(a)*q*.0392,z=Math.sin(a)*q*.0392;return c.put(v3(x,.0555+.0052*(1-q*q)+(f(x*300+40,z*300+40)-.5)*.0060,z).add(POT),x*20,z*20,0,5,.62)}).reverse()));
 return c;
}
/** 둥근 잎 한 장: 한가운데보다 조금 아래에 잎자루가 붙는다 */
function coin(c:Clump,at:V,tip:V,up:V,r:number,seed:number){
 const side=v3().crossVectors(tip,up).normalize(),rows:number[][]=[];
 for(let j=0;j<=16;j++)rows.push(Array.from({length:11},(_,i)=>{
  const u=i/5-1,y=-Math.cos(Math.PI*j/16),v=y*.5+.5,h=Math.sqrt(Math.max(.0004,1-y*y)),x=u*h,d=Math.hypot(x,y+.22);
  // 잎자루가 붙은 곳은 살짝 오목하고, 가장자리는 뒤로 말린다
  const lift=.10*Math.exp(-d*d*9)*-1+.13*d-.20*d*d+.022*Math.sin(Math.atan2(x,y)*4+seed*30)*d;
  return c.put(at.clone().addScaledVector(side,x*r).addScaledVector(tip,(y+.22)*r*1.04).addScaledVector(up,lift*r),u,v,seed,1.25,1.55);
 }));
 c.skin(rows);
}
function pilea(){
 const c=new Clump(),d=dice(27),n=34,root=v3(0,.058,0).add(POT);
 for(let k=0;k<n;k++){
  // 아래 잎은 묵어서 크고 옆으로 처지며, 위로 갈수록 어리고 곧게 선다
  const age=k/(n-1),a=k*2.39996+(d()-.5)*.5,tall=lerp(.030,.112,Math.pow(age,.8))+(d()-.5)*.012,reach=lerp(.088,.012,Math.pow(age,1.35))*(.88+.24*d()),r=lerp(.0215,.0085,Math.pow(age,2.2))*(.86+.24*d()),seed=d();
  const out=v3(Math.cos(a),0,Math.sin(a)*.86),from=root.clone().add(v3(out.x*.004,age*.020,out.z*.004)),to=from.clone().addScaledVector(out,reach).add(v3(0,tall-age*.02,0));
  const line=new T.QuadraticBezierCurve3(from,from.clone().addScaledVector(out,reach*.35).add(v3(0,tall*.92,0)),to).getPoints(10);
  c.tube(line,t=>{const w=lerp(.00125,.0008,t);return [w,w]},6,seed,0,undefined,false);
  const flat=lerp(.62,.95,age)+(d()-.5)*.5,face=v3(out.x*(1-flat*.55),flat,out.z*(1-flat*.55)+.22).normalize();
  const tip=out.clone().add(v3((d()-.5)*.5,-.25,(d()-.5)*.5));tip.addScaledVector(face,-tip.dot(face)).normalize();
  coin(c,to,tip,face,r,seed);
 }
 // 짧고 굵은 밑줄기
 c.tube([root.clone().add(v3(0,-.006,0)),root.clone().add(v3(.0006,.010,0)),root.clone().add(v3(0,.024,.0006))],t=>[lerp(.0030,.0018,t),lerp(.0030,.0018,t)],8,.2,0);
 return c;
}

// ---- 꽃송이 ----
/** 가늘고 긴 꽃잎 두 겹과 알갱이가 돌아 나는 꽃술. face 는 꽃이 보는 쪽 */
function bloom(petals:Clump,heart:Clump,cup:Clump,at:V,face:V,r:number,core:number,seed:number){
 const d=dice(seed),x=v3(0,1,0).cross(face).normalize(),y=v3().crossVectors(face,x),n=15;
 for(const layer of [0,1])for(let k=0;k<n;k++){
  const a=(k+layer*.5+(d()-.5)*.42)/n*Math.PI*2,o=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)),s=v3().crossVectors(face,o),len=(r-core*.55)*(layer?.94:1.03)*(.88+.18*d()),wide=len*(.155+.035*d()),id=d();
  // 뒤쪽 겹은 조금 더 젖혀지고, 무게로 아래 꽃잎이 처진다
  const rise=(layer?.02:.16)+(d()-.5)*.13,fall=.16+.22*d()+(layer?.08:0),twist=(d()-.5)*.55;
  petals.skin([...Array(10).keys()].map(j=>{const v=j/9;return Array.from({length:7},(_,i)=>{
   const u=i/3-1,h=wide*(.34+.66*smooth(v,0,.55))*Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,v-.72)/.285,2.4))),l=core*.55+len*(v-.035*smooth(v,.8,1)*Math.exp(-u*u*14));
   const q=at.clone().addScaledVector(o,l).addScaledVector(s,u*h).addScaledVector(face,len*(rise*v-fall*v*v)+h*(.30*u*u+u*twist*v)-.0004*layer);
   q.y-=len*.05*v*v;return petals.put(q,u,v,id,2)})}));
 }
 // 꽃술: 바깥은 벌어진 작은 꽃, 가운데는 오므린 봉오리
 const dome=(q:number)=>core*.52*Math.sqrt(Math.max(0,1-q*q*.92));
 heart.skin([0,.3,.6,.85,1].map(q=>Array.from({length:21},(_,i)=>{const a=i/20*Math.PI*2;return heart.put(at.clone().addScaledVector(x,Math.cos(a)*q*core).addScaledVector(y,Math.sin(a)*q*core).addScaledVector(face,dome(q)-core*.05),0,0,0,3,lerp(.75,.55,q))})));
 for(let k=0;k<150;k++){
  const q=Math.sqrt((k+.5)/150),a=k*2.39996,o=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)),m=at.clone().addScaledVector(o,q*core).addScaledVector(face,dome(q)),up=face.clone().addScaledVector(o,q*.9).normalize(),s=v3().crossVectors(up,o).normalize(),w=v3().crossVectors(s,up),b=core*lerp(.052,.088,q)*(.9+.2*d()),h=b*lerp(1.0,1.9,smooth(q,.35,.8));
  const top=heart.put(m.clone().addScaledVector(up,h),0,0,d(),3,lerp(.86,1.18,q)),ring=[0,1,2,3,4].map(i=>{const t=i/5*Math.PI*2;return heart.put(m.clone().addScaledVector(s,Math.cos(t)*b).addScaledVector(w,Math.sin(t)*b),0,0,0,3,.62)});
  for(let i=0;i<5;i++)heart.I.push(top,ring[(i+1)%5],ring[i]);
 }
 // 꽃받침
 cup.skin([[.62,.02],[.60,-.16],[.42,-.38],[.17,-.52],[.10,-.60]].map(([q,z])=>Array.from({length:13},(_,i)=>{const a=i/12*Math.PI*2;return cup.put(at.clone().addScaledVector(x,Math.cos(a)*q*core).addScaledVector(y,Math.sin(a)*q*core).addScaledVector(face,z*core),0,0,.4,0,.8)})));
}

// ---- 매단 화분의 고사리 ----
/** 고사리 잎: 활처럼 휘어 늘어지는 줄기 양쪽으로 작은 잎이 빗살처럼 달린다 */
export const FERN=1.0625;
/** still 은 그대로 있는 잎줄기, sway 는 바람에 흔들리는 잎줄기. at 은 흙 한가운데, wide 는 화분 입구의 반지름 */
function fern(still:Clump,sway:Clump,at:V,wide:number){
 const d=dice(41),n=46,side=v3(),face=v3(),dir=v3(),up=v3(0,1,0);
 for(let k=0;k<n;k++){
  // 바깥 줄기는 묵어서 길게 늘어지고, 가운데는 어려서 짧게 선다
  const age=1-k/(n-1),a=k*2.39996+(d()-.5)*.6,c=k%3===1?sway:still,seed=d(),out=v3(Math.cos(a),0,Math.sin(a)*(Math.sin(a)<0?.55:.95));
  const long=lerp(.17,.46,Math.pow(age,.8))*(.82+.34*d()),lift=lerp(1.25,.62,age)+(d()-.5)*.25,from=at.clone().addScaledVector(out,wide*lerp(.12,.55,age));
  // 끝으로 갈수록 제 무게로 더 휜다
  const path:V[]=[from],steps=30;let tilt=lift;
  for(let i=1;i<=steps;i++){const t=i/steps;tilt=lift-(lift+lerp(.7,1.45,age))*Math.pow(t,.72);path.push(path[i-1].clone().addScaledVector(out,Math.cos(tilt)*long/steps).add(v3(0,Math.sin(tilt)*long/steps,0)))}
  c.tube(path,t=>{const w=lerp(.00135,.00035,t);return [w,w]},5,seed,0,undefined,false);
  const pairs=Math.round(lerp(20,34,age)),twist=(d()-.5)*.7;
  for(let j=0;j<pairs;j++)for(const s of [-1,1]){
   const t=.10+.90*(j+(s>0?.5:0))/pairs,q=Math.min(steps-1e-3,t*steps),i=Math.floor(q),p=path[i].clone().lerp(path[i+1],q-i);
   dir.subVectors(path[i+1],path[i]).normalize();side.crossVectors(dir,up).normalize().applyAxisAngle(dir,twist*t);face.crossVectors(side,dir).normalize();
   const size=lerp(.021,.034,age)*Math.pow(Math.sin(Math.PI*Math.pow(clamp(t,0,1),.62)),.75)*(.9+.2*d())+.0022,half=size*.155+.0006,sag=.10+.35*d(),fold=(d()-.5)*.5;
   const along=side.clone().multiplyScalar(s).addScaledVector(dir,.30+.35*t).normalize(),across=v3().crossVectors(face,along).applyAxisAngle(along,fold);
   const rows=[0,.22,.62,1].map((v,m)=>{const w=half*[.62,1.08,.80,.10][m],m0=p.clone().addScaledVector(along,size*v).addScaledVector(face,size*(.10*v-sag*v*v));
    return [-1,0,1].map(u=>c.put(m0.clone().addScaledVector(across,u*w).addScaledVector(face,Math.abs(u)*w*.30),u,v,clamp(seed*.55+t*.40+d()*.05,0,1),FERN,lerp(.62,1.12,smooth(t,0,.45))))});
   c.skin(s>0?rows:rows.map(e=>[...e].reverse()));
  }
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
 const place=(kind:string,g:T.BufferGeometry,short:string,color:T.Color,map?:T.Texture)=>{const m=new T.MeshStandardMaterial({color,map:map??null});m.name='Atelier_'+short;const o=new T.Mesh(g,m);home(kind).add(o);return o};
 const colorOf=(short:string)=>parts.find(p=>p.short===short)!.color.clone();
 const inside=(q:Piece,x0:number,x1:number,y0:number,y1:number,z0:number,z1:number)=>q.mid.x>x0&&q.mid.x<x1&&q.mid.y>y0&&q.mid.y<y1&&q.mid.z>z0&&q.mid.z<z1;

 // 찻잔
 const tea=new Baked(),brew=new Baked();
 take('커피',1,(k,s)=>k==='Lit_Vertex'&&s==='Coffee',brew);
 for(const p of parts)if(p.kind==='Lit_Vertex'&&p.short==='Porcelain')for(const q of p.pieces)tea.add(p.mesh.geometry,q.at);
 take('찻잔',6,(k,s,q)=>k==='Lit_Vertex'&&(s==='Porcelain'||s==='Clay')&&inside(q,-.72,-.48,0,.13,.02,.26),new Baked());
 const china=new T.Color(.865,.785,.60),body=cup().done(tea);
 // 옆모습에서 입술과 굽이 시작하는 자리 (전체 61칸)
 place('Lit_Vertex',body,'Porcelain',china,glaze(28/60,55/60));
 place('Lit_Vertex',handle().done(tea),'Porcelain',china,glaze(9,9));
 place('Lit_Vertex',saucer().done(tea,undefined,v3(0,1,0)),'Porcelain',china,glaze(17.5/26,23/26));
 place('Lit_Vertex',coffee().done(brew,undefined,v3(0,1,0)),'Coffee',new T.Color(1,1,1),crema());

 // 안경
 const metal=new Baked(),kit=glasses();
 take('안경',5,(k,s,q)=>k==='Lit_Vertex'&&(s==='Brass'||s==='Walnut')&&inside(q,-.50,-.24,0,.03,.29,.53),metal);
 const specs=new T.Matrix4().makeRotationY(-.25).setPosition(-.375,.0006,.520);
 for(const c of Object.values(kit)){const p=v3();for(let i=0;i<c.P.length;i+=3)p.fromArray(c.P,i).applyMatrix4(specs).toArray(c.P,i)}
 for(const [clump,short,color] of [[kit.wire,'Brass',colorOf('Brass')],[kit.tips,'Horn',new T.Color(.105,.036,.012)],[kit.pads,'Pad',new T.Color(.80,.70,.52)]] as [Clump,string,T.Color][])place('Lit_Vertex',clump.done(metal,undefined,v3(0,1,0)),short,color);
 // 렌즈는 비치는 것만 더한다
 const lens=kit.glass.done(metal),shine=new T.MeshPhysicalMaterial({color:0,roughness:.02,ior:1.6,envMap:env,envMapIntensity:.42,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false});
 lens.deleteAttribute('color');room.add(new T.Mesh(lens,shine));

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
 take('화분 잎과 줄기',70,(k,s,q)=>k==='Full_Vertex'&&s in GREEN&&near(q),leafy,true,3);
 const mud=colorOf('Clay'),fern0=colorOf('Fern');
 place('Full_Vertex',pot().done(clay,mud),'Clay',mud);
 place('Full_Vertex',pilea().done(leafy,fern0),'Fern',fern0);

 // 꽃송이: 꽃술마다 가까운 꽃잎을 모아 같은 자리, 같은 크기, 같은 쪽으로 새로 만든다
 const hearts=parts.filter(p=>p.kind==='Full_Vertex'&&PETAL.has(p.short)).flatMap(p=>p.pieces.filter(q=>q.at.length===84).map(q=>({p,q}))),leaves=parts.filter(p=>p.kind==='Full_Vertex'&&PETAL.has(p.short)).flatMap(p=>p.pieces.filter(q=>q.at.length===45).map(q=>({p,q})));
 const made=new Map<string,{petal:Clump;light:Baked;color:T.Color}>(),pollen=new Map<string,{heart:Clump;light:Baked;color:T.Color}>(),sepal=new Clump(),green=new Baked(),olive=colorOf('Olive');
 hearts.forEach(({p,q},k)=>{
  const mine=leaves.map(l=>({...l,d:l.q.mid.distanceTo(q.mid)})).sort((a,b)=>a.d-b.d).slice(0,11),short=mine[0].p.short;
  const tips=mine.map(l=>v3().fromBufferAttribute(l.p.mesh.geometry.attributes.position,l.q.at[42]));
  const mid=tips.reduce((a,b)=>a.add(b),v3()).divideScalar(tips.length),face=v3();
  tips.map(t=>({t,a:0})).forEach(({t},i)=>{for(let j=i+1;j<tips.length;j++){const c=v3().crossVectors(t.clone().sub(mid),tips[j].clone().sub(mid));face.addScaledVector(c,c.dot(v3(0,.25,1))<0?-1:1)}});
  face.normalize();
  const r=tips.reduce((s,t)=>s+t.distanceTo(q.mid),0)/tips.length,core=q.box.getSize(v3()).length()/2*.74;
  if(!made.has(short))made.set(short,{petal:new Clump(),light:new Baked(),color:mine[0].p.color.clone()});
  if(!pollen.has(p.short))pollen.set(p.short,{heart:new Clump(),light:new Baked(),color:p.color.clone()});
  bloom(made.get(short)!.petal,pollen.get(p.short)!.heart,sepal,q.mid.clone(),face,r,core,k*97+5);
 });
 for(const [short,m] of made)take('꽃잎',leaves.filter(l=>l.p.short===short).length,(k,s,q)=>k==='Full_Vertex'&&s===short&&q.at.length===45,m.light,true,2);
 for(const [short,m] of pollen)take('꽃술',hearts.filter(h=>h.p.short===short).length,(k,s,q)=>k==='Full_Vertex'&&s===short&&q.at.length===84,m.light,true,2);
 for(const p of parts)if(p.kind==='Full_Vertex'&&p.short in GREEN)for(const q of p.pieces)if(q.at.length===91)green.add(p.mesh.geometry,q.at,p.color,2);
 for(const [short,m] of made)place('Full_Vertex',m.petal.done(m.light,m.color),short,m.color);
 for(const [short,m] of pollen)place('Full_Vertex',m.heart.done(m.light,m.color),short,m.color);
 place('Full_Vertex',sepal.done(green,olive),'Olive',olive);

 // 매단 화분의 덩굴을 걷어 내고 흙을 채워 고사리를 심는다
 const shoots=new Baked();
 take('덩굴',VINES,(k,s,q)=>s in GREEN&&(q.mid.x<0||q.mid.x>.9)&&[45,112,252].includes(q.at.length),shoots,true,40);
 const still=new Clump(),sway=new Clump();
 const pots=parts.filter(p=>p.short==='Ivory'&&p.kind==='Full_Vertex').flatMap(p=>p.pieces.filter(q=>q.at.length===256).map(q=>({p,q}))),soil=new Clump(),dim=new Baked(),f=cloudOf(6);
 for(const {p,q} of pots){
  dim.add(p.mesh.geometry,q.at,p.color);const w=(q.box.max.x-q.box.min.x)/2*.93,y=q.box.max.y-.010;
  soil.skin([0,.3,.6,.85,1].map(s=>Array.from({length:49},(_,i)=>{const a=(i%48)/48*Math.PI*2,x=Math.cos(a)*s*w,z=Math.sin(a)*s*w;return soil.put(v3(q.mid.x+x,y+.007*(1-s*s)+(f(x*220+40,z*220+40)-.5)*.007,q.mid.z+z),x*14,z*14,0,5,.7)}).reverse()));
  fern(still,sway,v3(q.mid.x,y+.002,q.mid.z),w);
 }
 place('Full_Vertex',still.done(shoots,fern0),'Fern',fern0);
 place('Full_Hanging',sway.done(shoots,fern0),'Fern',fern0);
 place('Full_Vertex',soil.done(dim,mud,v3(0,1,0)),'Clay',mud);

 // 다 덜어 낸 빈 조각은 치운다
 for(const {mesh} of parts)if(!mesh.geometry.index!.count){mesh.removeFromParent();mesh.geometry.dispose()}
 /** 어느 자리에서 +x -x +y -y +z -z 를 보는 면이 받는 빛 */
 return (p:V)=>[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(([x,y,z])=>glow.at(p,v3(x,y,z),v3()));
}
