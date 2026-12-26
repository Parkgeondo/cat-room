import * as T from 'three';
import {beds} from './room';

// 솜이 든 방석. 평소에는 호두가 딛는 높이(room.ts의 h)보다 도톰하고, 살갗이 닿으면 그만큼 눌린다.
// 딛는 높이는 바꾸지 않으므로 걷기와 앉기 동작은 그대로다.

/** 방석 가운데의 높이와, 천을 이어 박은 옆선의 높이 (m) */
const TOP=.0650,CROWN=.0110,SEAM=.031;
/** 모서리의 둥근 정도. 클수록 네모나다 */
const SQUARE=4.6;
/** 옆선이 방석의 자리보다 안으로 들어온 거리 (m) */
const SEW=.006;
const AROUND=208,RINGS=36,UNDER=7;
/** 눌림을 셈하는 칸의 크기 (m) */
const CELL=.0105;
/** 눌린 자리가 둘레로 퍼지는 정도(1에 가까울수록 넓다)와, 비켜 난 뒤 다시 부푸는 데 걸리는 시간(초) */
const PULL=.915,RISE=.26;
/** 살갗이 이만큼 가까우면 그늘이 진다 (m) */
const SHADE=.026;

const {clamp,lerp,smoothstep:smooth}=T.MathUtils;
const hash=(i:number,j:number)=>{let h=Math.imul(i,374761393)^Math.imul(j,668265263);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};
/** 부드러운 난수 무늬 (-1~1) */
function noise(x:number,y:number){
 const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i,0,1),v=smooth(y-j,0,1);
 return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)*2-1;
}

/** 방석 하나의 모양과 눌림 */
export class Cushion{
 readonly cloth=new T.BufferGeometry();
 readonly cord=new T.BufferGeometry();
 /** 가장 깊이 눌린 곳의 깊이 (m) */
 deepest=0;
 private a:number;private b:number;
 /** 테두리를 고르게 나눈 점과, 그 자리까지의 둘레 길이 */
 private rim:{x:number;z:number;s:number}[]=[];
 private nx:number;private nz:number;
 private rest:Float32Array;private low:Float32Array;private dent:Float32Array;private dark:Float32Array;private wide:Float32Array;private veil:Float32Array;private far:Float32Array;
 private base!:Float32Array;private face!:Float32Array;private glow?:Float32Array;
 /** 점마다 눌림을 따르는 정도와 잔주름의 기울기 */
 private follow!:Float32Array;private fold!:Float32Array;
 private busy=true;private near=false;
 /** 살갗이 가까운 칸의 범위와, 눌림이나 그늘이 남은 칸의 범위 [왼쪽, 위, 오른쪽, 아래] */
 private hit=[999,999,-1,-1];private left=[999,999,-1,-1];
 /** 지난번에 모양을 고칠 때의 눌림과 그늘, 그 뒤로 바뀐 칸, 점마다 놓인 칸과 칸 안의 자리 */
 private dent0!:Float32Array;private dark0!:Float32Array;private moved!:Uint8Array;private cell!:Uint16Array;private part!:Float32Array;

 constructor(readonly spot:{x:number;z:number;w:number;d:number},private seed:number){
  this.a=spot.w/2-SEW;this.b=spot.d/2-SEW;
  this.nx=Math.ceil(spot.w/CELL)+3;this.nz=Math.ceil(spot.d/CELL)+3;
  const n=this.nx*this.nz;
  this.rest=new Float32Array(n);this.low=new Float32Array(n);this.dent=new Float32Array(n);this.dark=new Float32Array(n);this.wide=new Float32Array(n);this.veil=new Float32Array(n);this.far=new Float32Array(n);this.dent0=new Float32Array(n);this.dark0=new Float32Array(n);this.moved=new Uint8Array(n);
  this.outline();
  for(let j=0;j<this.nz;j++)for(let i=0;i<this.nx;i++){this.rest[j*this.nx+i]=this.height(this.gx(i),this.gz(j));this.far[j*this.nx+i]=this.reach(this.gx(i),this.gz(j))}
  this.sew();this.twist();
 }
 private gx(i:number){return (i-(this.nx-1)/2)*CELL}
 private gz(j:number){return (j-(this.nz-1)/2)*CELL}
 /** 가운데 0, 테두리 1 */
 private reach(x:number,z:number){return (Math.abs(x/this.a)**SQUARE+Math.abs(z/this.b)**SQUARE)**(1/SQUARE)}
 private outline(){
  const fine:{x:number;z:number;s:number}[]=[],N=4000;
  for(let k=0;k<=N;k++){
   const t=k/N*Math.PI*2,c=Math.cos(t),s=Math.sin(t),r=1/this.reach(c,s),x=c*r,z=s*r,last=fine.at(-1);
   fine.push({x,z,s:last?last.s+Math.hypot(x-last.x,z-last.z):0});
  }
  const all=fine[N].s;
  for(let i=0,k=0;i<AROUND;i++){
   const s=all*i/AROUND;while(fine[k+1].s<s)k++;
   const u=(s-fine[k].s)/(fine[k+1].s-fine[k].s);
   this.rim.push({x:lerp(fine[k].x,fine[k+1].x,u),z:lerp(fine[k].z,fine[k+1].z,u),s});
  }
 }
 /** 아무도 없을 때 천의 높이. 옆선에서 급히 부풀고, 박음질에 당겨 잔주름이 잡힌다 */
 height(x:number,z:number){
  const r=Math.min(1,this.reach(x,z)),o=this.seed*37.7;
  const full=(1-r**6)**.45,edge=(1-r)*Math.min(this.a,this.b);
  let y=SEAM+(TOP-SEAM)*full+CROWN*(1-r*r);
  // 솜이 고르지 않아 생긴 완만한 굴곡
  y+=.0026*full*noise(x*11+o,z*11-o)+.0010*full*noise(x*27-o,z*27+o);
  // 옆선에서 안쪽으로 뻗는 주름. 둘레를 따라 불규칙하게 놓인다
  const way=Math.atan2(z/this.b,x/this.a)*9.5,corner=smooth(Math.abs(x/this.a)*Math.abs(z/this.b),.32,.72);
  const crimp=noise(way*2.3+o,edge*22+o)*.62+noise(way*5.1-o,edge*30)*.38;
  y+=crimp*(.0022*Math.exp(-edge/.026)+.0024*corner*Math.exp(-edge/.065))*smooth(1-r,0,.035);
  return y;
 }
 /** 테두리에서 가운데로 가는 고리들과 바닥 쪽 고리 몇 개를 잇는다 */
 private sew(){
  const P:number[]=[],I:number[]=[],rows:number[][]=[],ring=(r:number,y:(x:number,z:number)=>number)=>{rows.push(this.rim.map(q=>{const x=q.x*r,z=q.z*r;P.push(x,y(x,z),z);return P.length/3-1}))};
  for(let k=0;k<UNDER;k++){const r=lerp(.86,1,Math.sin(k/UNDER*Math.PI/2));ring(r,()=>SEAM-(SEAM-.0012)*(1-r**9)**.5)}
  for(let k=0;k<RINGS;k++){const t=k/RINGS;ring(1-t*(.42+.58*t)**(1-.35*t),(x,z)=>this.height(x,z))}
  const mid=P.length/3;P.push(0,this.height(0,0),0);
  for(let j=0;j+1<rows.length;j++)for(let i=0;i<AROUND;i++){const k=(i+1)%AROUND,p=rows[j][i],q=rows[j][k],u=rows[j+1][i],v=rows[j+1][k];I.push(p,u,q,q,u,v)}
  const last=rows.at(-1)!;for(let i=0;i<AROUND;i++)I.push(last[i],mid,last[(i+1)%AROUND]);
  this.fill(this.cloth,P,I);
  this.base=new Float32Array(P);this.face=(this.cloth.attributes.normal.array as Float32Array).slice();
  const n=P.length/3,first=UNDER*AROUND;this.follow=new Float32Array(n);this.fold=new Float32Array(n*2);this.cell=new Uint16Array(n);this.part=new Float32Array(n*2);
  for(let i=first;i<n;i++){
   const x=P[i*3],z=P[i*3+2],r=this.reach(x,z),w=(u:number,v:number)=>noise(u*44+9,v*44)*.7+noise(u*83,v*83+5)*.3,e=.004;
   const cx=x/CELL+(this.nx-1)/2,cz=z/CELL+(this.nz-1)/2,a=clamp(Math.floor(cx),1,this.nx-3),b=clamp(Math.floor(cz),1,this.nz-3);
   this.cell[i]=b*this.nx+a;this.part[i*2]=clamp(cx-a,0,1);this.part[i*2+1]=clamp(cz-b,0,1);
   this.follow[i]=smooth(1-r,0,.075);
   this.fold[i*2]=(w(x+e,z)-w(x-e,z))/(2*e);this.fold[i*2+1]=(w(x,z+e)-w(x,z-e))/(2*e);
  }
 }
 /** 옆선을 두른, 두 가닥으로 꼰 끈 */
 private twist(){
  const N=AROUND*4,S=8,P:number[]=[],I:number[]=[],all=this.rim[1].s*AROUND,turns=Math.round(all/.019);
  for(let k=0;k<N;k++){
   const u=k/4,i=Math.floor(u),p=this.rim[i],q=this.rim[(i+1)%AROUND],o=this.rim[(i+AROUND-1)%AROUND],f=u-i;
   const x=lerp(p.x,q.x,f),z=lerp(p.z,q.z,f),tx=lerp(q.x-o.x,q.x-p.x,f),tz=lerp(q.z-o.z,q.z-p.z,f),l=Math.hypot(tx,tz),ox=tz/l,oz=-tx/l;
   for(let s=0;s<S;s++){const c=s/S*Math.PI*2,r=.0046+.0007*Math.abs(Math.cos(c-k/N*turns*Math.PI));P.push(x+ox*Math.cos(c)*r,SEAM+Math.sin(c)*r,z+oz*Math.cos(c)*r)}
   for(let s=0;s<S;s++){const a=k*S+s,b=k*S+(s+1)%S,c=(k+1)%N*S+s,d=(k+1)%N*S+(s+1)%S;I.push(a,b,c,b,d,c)}
  }
  this.fill(this.cord,P,I);
 }
 private fill(g:T.BufferGeometry,P:number[],I:number[]){g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();g.translate(this.spot.x,0,this.spot.z)}
 /** 구워 둔 빛을 입힌다. at 은 방의 자리와 방향에서 빛(제곱근으로 적은 값)을 돌려준다 */
 paint(at:(p:T.Vector3,n:T.Vector3)=>T.Vector3){
  // 빛은 완만하게 바뀌므로 성기게 물어보고 사이를 잇는다
  const p=new T.Vector3(),n=new T.Vector3(),step=8,rows=UNDER+RINGS,P=this.cloth.attributes.position,N=this.cloth.attributes.normal,C=new Float32Array(P.count*3);
  const some=[...Array.from({length:Math.ceil(rows/3)},(_,k)=>k*3),rows-1].filter((k,i,l)=>l.indexOf(k)===i);
  const known=some.map(j=>Array.from({length:AROUND/step},(_,i)=>at(p.fromBufferAttribute(P,j*AROUND+i*step),n.fromBufferAttribute(N,j*AROUND+i*step)).clone()));
  const u=new T.Vector3(),v=new T.Vector3(),get=(k:number,i:number,out:T.Vector3)=>{const a=Math.floor(i/step),m=AROUND/step;return out.lerpVectors(known[k][a%m],known[k][(a+1)%m],i/step-a)};
  for(let j=0,k=0;j<rows;j++){
   while(k+2<some.length&&some[k+1]<=j)k++;
   for(let i=0;i<AROUND;i++){get(k,i,u);get(k+1,i,v);u.lerp(v,(j-some[k])/(some[k+1]-some[k])).toArray(C,(j*AROUND+i)*3)}
  }
  at(p.fromBufferAttribute(P,P.count-1),n.set(0,1,0)).toArray(C,(P.count-1)*3);
  this.glow=C.slice();this.cloth.setAttribute('color',new T.BufferAttribute(C,3));
  const count=this.cord.attributes.position.count,K=new Float32Array(count*3);
  for(let q=0;q<count;q++){const i=Math.floor(q/32)%AROUND,o=(UNDER*AROUND+i)*3;for(let c=0;c<3;c++)K[q*3+c]=C[o+c]}
  this.cord.setAttribute('color',new T.BufferAttribute(K,3));
  this.busy=true;
 }
 /** 칸에 적어 둔 값을 칸 사이에서 고르게 잇는다. 칸 밖이면 undefined */
 private between(f:(k:number)=>number,u:number,v:number){
  const a=Math.floor(u),b=Math.floor(v);if(a<0||b<0||a>this.nx-2||b>this.nz-2)return;
  const k=b*this.nx+a,s=u-a,t=v-b;return (f(k)*(1-s)+f(k+1)*s)*(1-t)+(f(k+this.nx)*(1-s)+f(k+this.nx+1)*s)*t;
 }
 /** 이번 칸에 닿은 살갗을 비운다 */
 clear(){if(this.near){this.low.fill(9);this.veil.fill(9)}this.near=false;this.hit=[999,999,-1,-1]}
 /** 살갗의 점 하나. 꼬리처럼 가볍게 얹힌 것(light)과 방석 옆의 바닥에 있는 것은 그늘만 지고 천을 누르지 않는다 */
 touch(x:number,y:number,z:number,light=false){
  x-=this.spot.x;z-=this.spot.z;
  const u=x/CELL+(this.nx-1)/2,v=z/CELL+(this.nz-1)/2,i=Math.round(u),j=Math.round(v);
  if(i<-2||j<-2||i>this.nx+1||j>this.nz+1||y>TOP+CROWN+.09)return;
  if(!this.near){this.low.fill(9);this.veil.fill(9);this.near=true}
  const q=this.hit,to=light||(this.between(k=>this.far[k],u,v)??9)>1?this.veil:this.low;if(i<q[0])q[0]=i;if(j<q[1])q[1]=j;if(i>q[2])q[2]=i;if(j>q[3])q[3]=j;
  for(let b=Math.max(0,j-2);b<=Math.min(this.nz-1,j+2);b++)for(let a=Math.max(0,i-2);a<=Math.min(this.nx-1,i+2);a++){
   const h=y+((a-u)**2+(b-v)**2)*CELL*CELL*14,k=b*this.nx+a;if(h<to[k])to[k]=h;
  }
 }
 /** 눌림과 그늘을 한 칸 나아가게 하고 천의 모양을 고친다 */
 update(dt:number){
  if(!this.near&&!this.busy)return;
  const {nx,nz,rest,low,dent,dark,wide,veil,near,hit,left}=this,up=1-Math.exp(-dt/RISE/2),soft=1-Math.exp(-dt*16);
  // 눌린 자리와 그 둘레만 셈한다
  const x0=Math.max(1,Math.min(hit[0],left[0])-9),z0=Math.max(1,Math.min(hit[1],left[1])-9),x1=Math.min(nx-2,Math.max(hit[2],left[2])+9),z1=Math.min(nz-2,Math.max(hit[3],left[3])+9);
  let most=0,shade=0;
  for(let n=0;n<4;n++)for(let j=z0;j<=z1;j++)for(let i=x0,k=j*nx+x0;i<=x1;i++,k++){
   const c=near?Math.min(.045,rest[k]-low[k]+.0004):0,l=(dent[k-1]+dent[k+1]+dent[k-nx]+dent[k+nx])*.25*PULL,d=dent[k],e=d+(l-d)*(l>d?.7:up);
   // 닿은 곳은 바로 눌리고, 둘레는 천에 당겨 내려가며, 비키면 천천히 부푼다
   dent[k]=c>e?c:e;
  }
  for(let j=z0;j<=z1;j++)for(let i=x0,k=j*nx+x0;i<=x1;i++,k++){const gap=near?Math.min(low[k],veil[k])-rest[k]+dent[k]:1;wide[k]=gap>.12?0:.9*Math.exp(-Math.max(0,gap)/SHADE)}
  for(let n=0;n<2;n++)for(let j=z0;j<=z1;j++)for(let i=x0,k=j*nx+x0;i<=x1;i++,k++)wide[k]=wide[k]*.36+(wide[k-1]+wide[k+1]+wide[k-nx]+wide[k+nx])*.16;
  let a=999,b=999,c=-1,d=-1;
  for(let j=z0;j<=z1;j++)for(let i=x0,k=j*nx+x0;i<=x1;i++,k++){
   dark[k]+=(wide[k]-dark[k])*soft;
   if(dent[k]<2e-5&&dark[k]<.002)continue;
   if(dent[k]>most)most=dent[k];if(dark[k]>shade)shade=dark[k];
   if(i<a)a=i;if(i>c)c=i;if(j<b)b=j;if(j>d)d=j;
  }
  this.left=[a,b,c,d];this.deepest=most;this.busy=most>0||shade>0;
  this.shape();
 }
 private shape(){
  const {nx,dent,dark,dent0,dark0,moved,base,face,follow,fold,glow,cell,part}=this,all=dent.length;
  // 눈에 띄게 바뀐 칸과 그 이웃만 다시 셈한다
  let any=false;moved.fill(0);
  for(let k=nx+1;k<all-nx-1;k++)if(Math.abs(dent[k]-dent0[k])>4e-5||Math.abs(dark[k]-dark0[k])>.006){any=true;dent0[k]=dent[k];dark0[k]=dark[k];for(const o of [-nx,0,nx])moved[k+o-1]=moved[k+o]=moved[k+o+1]=1}
  if(!any)return;
  const P=this.cloth.attributes.position as T.BufferAttribute,N=this.cloth.attributes.normal as T.BufferAttribute,C=this.cloth.attributes.color as T.BufferAttribute|undefined;
  const p=P.array,q=N.array,c=C?.array,step=1/(2*CELL);
  for(let i=UNDER*AROUND;i<follow.length;i++){
   const k=cell[i];if(!(moved[k]||moved[k+1]||moved[k+nx]||moved[k+nx+1]))continue;
   const o=i*3,w=follow[i],u=part[i*2],v=part[i*2+1],e=(1-u)*(1-v),f=u*(1-v),g=(1-u)*v,h=u*v,m=k+nx;
   const d00=dent0[k],d10=dent0[k+1],d01=dent0[m],d11=dent0[m+1];
   const dx=((d10-dent0[k-1])*e+(dent0[k+2]-d00)*f+(d11-dent0[m-1])*g+(dent0[m+2]-d01)*h)*step*w;
   const dz=((d01-dent0[k-nx])*e+(d11-dent0[k-nx+1])*f+(dent0[m+nx]-d00)*g+(dent0[m+nx+1]-d10)*h)*step*w;
   // 당겨진 천에는 잔주름이 선다
   const pull=Math.min(1,Math.sqrt(dx*dx+dz*dz)*3)*.0042,ny=face[o+1];
   p[o+1]=base[o+1]-(d00*e+d10*f+d01*g+d11*h)*w;
   const X=face[o]+ny*(dx+fold[i*2]*pull),Z=face[o+2]+ny*(dz+fold[i*2+1]*pull),l=Math.sqrt(X*X+ny*ny+Z*Z);
   q[o]=X/l;q[o+1]=ny/l;q[o+2]=Z/l;
   if(c&&glow){const t=Math.sqrt(1-.72*(dark0[k]*e+dark0[k+1]*f+dark0[m]*g+dark0[m+1]*h));c[o]=glow[o]*t;c[o+1]=glow[o+1]*t;c[o+2]=glow[o+2]*t}
  }
  P.needsUpdate=N.needsUpdate=true;if(C)C.needsUpdate=true;
 }
 /** 셈하는 칸으로 어림한 천 높이. at 보다 훨씬 빠르다. 방석 밖이면 0 */
 top(x:number,z:number){
  const u=(x-this.spot.x)/CELL+(this.nx-1)/2,v=(z-this.spot.z)/CELL+(this.nz-1)/2;
  return (this.between(k=>this.far[k],u,v)??9)>1?0:this.between(k=>this.rest[k]-this.dent[k],u,v)!;
 }
 /** 지금 이 자리의 천 높이 (방석 밖이면 0) */
 at(x:number,z:number){
  x-=this.spot.x;z-=this.spot.z;const r=this.reach(x,z);if(r>1)return 0;
  const u=x/CELL+(this.nx-1)/2,v=z/CELL+(this.nz-1)/2,a=Math.floor(u),b=Math.floor(v),k=b*this.nx+a,D=this.dent,f=u-a,g=v-b;
  return this.height(x,z)-((D[k]*(1-f)+D[k+1]*f)*(1-g)+(D[k+this.nx]*(1-f)+D[k+this.nx+1]*f)*g)*smooth(1-r,0,.075);
 }
}

/** 방석의 옆선에서 바깥으로 떨어진 거리 (m). 방석 위면 0. 모서리가 둥근 실제 모양을 따른다 */
export function beyond({x,z,w,d}:{x:number;z:number;w:number;d:number},px:number,pz:number){
 const a=w/2-SEW,b=d/2-SEW,X=Math.abs(px-x),Z=Math.abs(pz-z);let u=X,v=Z;
 // 옆선 쪽으로 몇 번 다가가면 가장 가까운 자리에 닿는다
 for(let n=0;n<3;n++){
  const r=((u/a)**SQUARE+(v/b)**SQUARE)**(1/SQUARE);if(r<=1)break;
  const gu=(u/a/r)**(SQUARE-1)/a,gv=(v/b/r)**(SQUARE-1)/b,k=(r-1)/(gu*gu+gv*gv);u-=gu*k;v-=gv*k;
 }
 return Math.hypot(X-u,Z-v);
}

/** 두 방석 */
export const makeCushions=()=>beds.map((b,i)=>new Cushion({x:b.x,z:b.z,w:b.w,d:b.d},i+1));

/** 한 뼈를 주로 따르는 살갗의 점들. mid 는 뼈가 쉬는 자리에서 잰 가운데, far 는 거기서 가장 먼 점까지 */
type Patch={bone:number;light:boolean;mid:T.Vector3;far:number;at:Float32Array;bones:Uint16Array;weight:Float32Array;moves:{k:number;by:Float32Array}[]};
/** 방석에 닿는지 보려고 고르게 뽑은 살갗의 점들 */
export class Sole{
 private list:{mesh:T.SkinnedMesh;patches:Patch[];mats:Float32Array}[]=[];
 private m=new T.Matrix4();
 constructor(meshes:T.SkinnedMesh[]){
  const furry=meshes.some(m=>(m.material as T.Material).name==='CAT_Fur');
  for(const mesh of meshes){
   if(furry&&(mesh.material as T.Material).name!=='CAT_Fur')continue;
   const {position:P,skinIndex:J,skinWeight:W}=mesh.geometry.attributes,seen=new Set<string>(),groups=new Map<number,number[]>();
   for(let i=0;i<P.count;i++){
    const key=[P.getX(i),P.getY(i),P.getZ(i)].map(v=>Math.round(v/.012)).join();if(seen.has(key))continue;seen.add(key);
    let main=0;for(let c=1;c<4;c++)if(W.getComponent(i,c)>W.getComponent(i,main))main=c;
    const b=J.getComponent(i,main);if(!groups.has(b))groups.set(b,[]);groups.get(b)!.push(i);
   }
   const shapes=mesh.geometry.morphAttributes.position??[];
   const patches=[...groups].map(([bone,pick])=>{
    const box=new T.Box3(),p=new T.Vector3(),at=new Float32Array(pick.length*3),bones=new Uint16Array(pick.length*4),weight=new Float32Array(pick.length*4);
    pick.forEach((i,n)=>{p.fromBufferAttribute(P,i).toArray(at,n*3);box.expandByPoint(p);for(let c=0;c<4;c++){bones[n*4+c]=J.getComponent(i,c);weight[n*4+c]=W.getComponent(i,c)}});
    const mid=box.getCenter(new T.Vector3());let far=0;for(let n=0;n<pick.length;n++)far=Math.max(far,p.fromArray(at,n*3).distanceTo(mid));
    const moves=shapes.map((a,k)=>{const by=new Float32Array(pick.length*3);pick.forEach((i,n)=>by.set([a.getX(i),a.getY(i),a.getZ(i)],n*3));return {k,by}}).filter(m=>m.by.some(v=>Math.abs(v)>1e-5));
    return {bone,light:/^tail_/.test(mesh.skeleton.bones[bone].name),mid,far,at,bones,weight,moves};
   });
   this.list.push({mesh,patches,mats:new Float32Array(mesh.skeleton.bones.length*12)});
  }
 }
 get size(){return this.list.reduce((n,l)=>n+l.patches.reduce((n,p)=>n+p.at.length/3,0),0)}
 /** 낮은 살갗의 자리를 하나씩 알려 준다. light 는 꼬리의 살갗 */
 each(top:number,tell:(x:number,y:number,z:number,light:boolean)=>void){
  for(const {mesh,patches,mats} of this.list){
   const skel=mesh.skeleton;
   skel.bones.forEach((b,i)=>{const e=this.m.multiplyMatrices(b.matrixWorld,skel.boneInverses[i]).elements;for(let r=0;r<3;r++)for(let c=0;c<4;c++)mats[i*12+r*4+c]=e[c*4+r]});
   for(const {bone,light,mid,far,at,bones,weight,moves} of patches){
    const o=bone*12;
    // 관절에서 살이 당겨지는 몫까지 넉넉히 본다
    if(mats[o+4]*mid.x+mats[o+5]*mid.y+mats[o+6]*mid.z+mats[o+7]-far>top+.05)continue;
    const live=moves.map(m=>({by:m.by,f:mesh.morphTargetInfluences?.[m.k]??0})).filter(m=>Math.abs(m.f)>.01);
    for(let n=0;n<at.length/3;n++){
     let x=at[n*3],y=at[n*3+1],z=at[n*3+2];
     if(mats[o+4]*x+mats[o+5]*y+mats[o+6]*z+mats[o+7]>top+.05)continue;
     for(const {by,f} of live){x+=by[n*3]*f;y+=by[n*3+1]*f;z+=by[n*3+2]*f}
     let X=0,Y=0,Z=0;
     for(let c=0;c<4;c++){const w=weight[n*4+c];if(!w)continue;const m=bones[n*4+c]*12;X+=w*(mats[m]*x+mats[m+1]*y+mats[m+2]*z+mats[m+3]);Y+=w*(mats[m+4]*x+mats[m+5]*y+mats[m+6]*z+mats[m+7]);Z+=w*(mats[m+8]*x+mats[m+9]*y+mats[m+10]*z+mats[m+11])}
     if(Y<top)tell(X,Y,Z,light);
    }
   }
  }
 }
}
