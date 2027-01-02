import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {G,ROOM_LIGHT} from '../gfx/soft';
import {CELLS,OLD,PITCH,PLACES} from './grid';

// 정해진 자리에 놓는 물건: 코인으로 사는 일곱 가지와, 처음부터 방에 있던 여섯 가지. 바닥은 y 0, 앞은 +z 다. 길이는 m.

type V=T.Vector3;type Rgb=[number,number,number];
const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const {lerp,clamp,smoothstep:smooth}=T.MathUtils,TAU=Math.PI*2;
/** 켤 때마다 같은 모양이 나오게 하는 난수 */
const dice=(seed:number)=>()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const mix=(a:Rgb,b:Rgb,t:number):Rgb=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const dim=(c:Rgb,k:number):Rgb=>[c[0]*k,c[1]*k,c[2]*k];
/** 부드러운 얼룩 (0~1) */
function noise(x:number,y:number,z:number){
 const h=(i:number,j:number,k:number)=>{const s=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453;return s-Math.floor(s)};
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),f=(t:number)=>t*t*(3-2*t),u=f(x-i),v=f(y-j),w=f(z-k);
 const s=(d:number)=>lerp(lerp(h(i,j,k+d),h(i+1,j,k+d),u),lerp(h(i,j+1,k+d),h(i+1,j+1,k+d),u),v);
 return lerp(s(0),s(1),w);
}

/** 놓을 자리: 바닥의 자리와 앞을 보는 방향(rad). 벽이면 걸 곳 */
export const SPOTS:Record<string,{at:Rgb,face:number,wall?:boolean,hang?:boolean}>={
 leaf:{at:[-.41,0,-.395],face:-.10},left:{at:[-.27,0,-.385],face:-.06},mid:{at:[-.13,0,-.380],face:.04},right:{at:[.01,0,-.41],face:-.04},vase:{at:[.15,0,-.395],face:.08},
 bloom:{at:[.36,0,-.395],face:-.08},lamp:{at:[.90,0,-.40],face:-.35},
 sill:{at:[-.82,.1106,-.515],face:.25},ledge:{at:[-.642,.1106,-.535],face:.12},pot:{at:[-.483,.1106,-.525],face:.05},
 hang:{at:[-.76,.34,-.355],face:.2,hang:true},hook:{at:[-.50,.34,-.355],face:.05,hang:true},
 tea:{at:[-.62,0,.21],face:.35},specs:{at:[-.34,0,.49],face:.15},note:{at:[.01,0,.49],face:-.05},
 // 벽의 세로 나무살(x .114~.126, 벽보다 9.5mm 앞) 왼쪽의 빈 벽
 wall:{at:[.035,.335,-.6415],face:0,wall:true},
 // 격자와 함께 생긴 자리. 자로 잰 듯 보이지 않게 칸마다 조금씩 다른 쪽을 본다
 ...Object.fromEntries(PLACES.map(({id,x,z,big},i)=>[id,{at:[x,0,z] as Rgb,face:big?.05:((i*5)%7-3)*.045}])),
};
/** 덮은 노트는 네모나고 길어서, 네 칸을 벗어나지 않게 거의 똑바로 놓는다 */
const LAID=.04;
/** 호두가 드나드는 줄(z)과, 방석 왼쪽의 비켜 갈 곳(x, z)에서 가슴이 떨어져 지나갈 거리 */
export const DOOR=-.14,BERTH=.32,ASIDE:[number,number]=[-.598,.138];
/** 왼쪽 통로까지 물건을 놓았다면 방석 오른쪽으로 드나든다. */
export function exitSide(list:{slot:string|null}[]){
 return list.some(({slot})=>slot&&PLACES.some(p=>p.id===slot&&p.cover.some(c=>c==='k0'||/^[lmn]/.test(c))))?1:-1
}
/** 방석 앞의 비켜 갈 두 곳에서 가슴이 떨어져 지나갈 거리 */
const APRON=.27;
/** 방석 왼쪽과 앞쪽에 놓은 물건을 밟지 않게 길 찾기에서 그 둘레를 비운다. 책상의 칸은 이렇게 다니는 길을 재어 깔았으므로, 여기를 고치면 grid.ts 도 다시 본다 */
export function clearAisle(nav:{nx:number,nz:number,ok:Uint8Array,center(x:number,z:number):[number,number]}){
 for(let j=0;j<nav.nz;j++)for(let i=0;i<nav.nx;i++){const [x,z]=nav.center(i,j);if([[...ASIDE,BERTH],[-.365,.430,APRON],[.045,.475,APRON]].some(([u,v,far])=>Math.hypot(x-u,z-v)<far))nav.ok[j*nav.nx+i]=0}
}
/** 창턱의 뒤쪽과 앞쪽 끝(z). 그늘이 허공에 걸리지 않게 여기서 자른다 */
const LEDGE=[-.60,-.452];
/** 고리에 거는 나무 받침의 끈: 받침 가운데에서 떨어진 거리, 모이는 높이, 첫 가닥의 방향, 끈을 벌려 주는 나무 테의 높이 */
export const BOARD={r:.064,top:.36,turn:.13,ring:.235};
/** 받침이 face 만큼 돌아가 있을 때 끈 세 가닥이 지나는 곳. 나무 테까지 곧게 올라가 올려 둔 물건을 비키고, 그 위에서 모인다 */
export const cords=(face=0):[Rgb,Rgb][]=>[0,1,2].flatMap((k):[Rgb,Rgb][]=>{const q=k*TAU/3+BOARD.turn-face,x=Math.cos(q)*BOARD.r,z=Math.sin(q)*BOARD.r;return [[[x,-.012,z],[x,BOARD.ring,z]],[[x,BOARD.ring,z],[0,BOARD.top,0]]]});
/** 처음부터 방에 있던 물건. home 은 원래 자리, from 은 방 모형에서 놓여 있는 곳(없으면 home 의 자리), shade 는 구워 둔 그늘 그림에서 몇째 칸인지와 가운데(x, z), 반너비, 반깊이 */
export interface Old{group:T.Group;home:string;from?:Rgb;shade?:[number,number,number,number,number]}

/** 자리를 고를 때 표시를 붙일 곳. 고리는 위에서 보아도 창턱의 표시와 겹치지 않게 물건이 매달리는 높이에 둔다 */
const mark=(id:string)=>{const {at,hang}=SPOTS[id],p=v3(...at);if(hang)p.y+=BOARD.ring;return p};
/** 창턱의 칸. 창턱에는 화분의 잎이 서로 닿지 않게 책상보다 조금 넓게 놓는다 */
const SILL:Record<string,Rgb>={sill:[-.82,.1106,-.525],ledge:[-.6515,.1106,-.525],pot:[-.483,.1106,-.525]};
/** 책상에 까는 칸 하나: 옅게 채운 면과 그 둘레의 선. 물건과 호두에 가려진다 */
function tile(){
 const h=PITCH/2-.004,r=.018,line=(s:T.Shape|T.Path,q:number)=>{const c=Math.max(.001,r-(h-q));return s.moveTo(c-q,-q).lineTo(q-c,-q).quadraticCurveTo(q,-q,q,c-q).lineTo(q,q-c).quadraticCurveTo(q,q,q-c,q).lineTo(c-q,q).quadraticCurveTo(-q,q,-q,q-c).lineTo(-q,c-q).quadraticCurveTo(-q,-q,c-q,-q)};
 const edge=line(new T.Shape(),h) as T.Shape;edge.holes.push(line(new T.Path(),h-.0028) as T.Path);
 const g=new T.Group();for(const shape of [line(new T.Shape(),h-.0028) as T.Shape,edge]){const m=new T.Mesh(new T.ShapeGeometry(shape,6),new T.MeshBasicMaterial({transparent:true,depthWrite:false,fog:false,toneMapped:false}));m.renderOrder=3;g.add(m)}
 g.rotation.x=-Math.PI/2;return g
}
/** 색을 가진 점을 모아 면을 만드는 그릇 */
class Form{
 P:number[]=[];C:number[]=[];I:number[]=[];
 put(p:V,c:Rgb){this.P.push(p.x,p.y,p.z);this.C.push(...c);return this.P.length/3-1}
 /** 점의 줄들을 잇는다. ring 이면 줄의 처음과 끝도 잇는다 */
 skin(rows:number[][],ring=false){
  for(let j=0;j+1<rows.length;j++){const a=rows[j],b=rows[j+1],n=a.length;for(let i=0;i<(ring?n:n-1);i++){const k=(i+1)%n;this.I.push(a[i],b[i],b[k],a[i],b[k],a[k])}}
  return this;
 }
 /** 옆모습(반지름, 높이)을 아래에서 위로 돌려 만든다 */
 turn(side:[number,number][],color:(a:number,k:number)=>Rgb,around=48,at=v3()){
  return this.skin(side.map(([r,y],k)=>Array.from({length:around},(_,i)=>{const a=-i/around*TAU;return this.put(v3(at.x+Math.cos(a)*r,at.y+y,at.z+Math.sin(a)*r),color(-a,k))})).reverse(),true);
 }
 /** 길을 따라가는 관 */
 tube(path:V[],size:(t:number)=>number,color:(t:number,a:number)=>Rgb,sides=6,closed=false){
  const n=path.length,t=v3(),side=v3(),up=v3(),rows:number[][]=[];
  for(let k=0;k<n;k++){
   t.subVectors(path[closed?(k+1)%n:Math.min(n-1,k+1)],path[closed?(k+n-1)%n:Math.max(0,k-1)]).normalize();
   if(!k)side.set(Math.abs(t.y)>.9?1:0,Math.abs(t.y)>.9?0:1,0);
   side.addScaledVector(t,-side.dot(t)).normalize();up.crossVectors(t,side);
   const r=size(k/(n-1));
   rows.push(Array.from({length:sides},(_,i)=>{const a=-i/sides*TAU;return this.put(path[k].clone().addScaledVector(side,Math.cos(a)*r).addScaledVector(up,Math.sin(a)*r),color(k/(n-1),-a))}));
  }
  if(closed)rows.push(rows[0]);
  return this.skin(rows,true);
 }
 /** 이미 있는 모양을 옮겨 담는다 */
 add(g:T.BufferGeometry,m:T.Matrix4,color:(p:V,n:V)=>Rgb){
  const base=this.P.length/3,p=v3(),q=v3(),{position:A,normal:N}=g.attributes;
  for(let i=0;i<A.count;i++)this.put(p.fromBufferAttribute(A,i).clone().applyMatrix4(m),color(p,q.fromBufferAttribute(N,i)));
  const I=g.index;for(let i=0;i<(I?I.count:A.count);i++)this.I.push(base+(I?I.getX(i):i));
  g.dispose();return this;
 }
 done(){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.P,3));g.setAttribute('color',new T.Float32BufferAttribute(this.C,3));g.setIndex(this.I);g.computeVertexNormals();
  // 같은 자리에 겹친 점은 면 방향을 합쳐 이음매를 없앤다
  const N=g.attributes.normal,same=new Map<string,V>(),key=(i:number)=>[0,1,2].map(k=>Math.round(this.P[i*3+k]*2e5)).join(),q=v3();
  for(let i=0;i<N.count;i++){const k=key(i),m=same.get(k);q.fromBufferAttribute(N,i);if(m){if(m.dot(q)>.3)m.add(q)}else same.set(k,q.clone())}
  for(let i=0;i<N.count;i++){const m=same.get(key(i))!;q.fromBufferAttribute(N,i);if(m.dot(q)>.3*m.length())q.copy(m).normalize();N.setXYZ(i,q.x,q.y,q.z)}
  return g;
 }
}
function picture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
 const el=document.createElement('canvas');el.width=w;el.height=h;draw(el.getContext('2d')!);
 const t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
}

/** study.ts 가 건네는 방의 빛 */
export interface Light{
 env:T.Texture;
 /** 해가 창으로만 들게 하는 셰이더 조각과, 그것을 쓰는 직사광 조각 */
 gate:string;lights:string;sunDir:T.IUniform;
 /** 어느 자리에서 +x -x +y -y +z -z 를 보는 면이 받는, 해를 뺀 빛 */
 around(p:V):V[];
 /** 어느 자리에 창으로 든 볕이 닿는 정도 (0~1) 와, 볕이 고루 닿은 면의 밝기 */
 sun(p:V):number;bright:V;
 /** 나무와 천의 그림. 둘째 그림 자리(uv1)를 쓴다 */
 wood:T.Texture;woodN:T.Texture;linen:T.Texture;linenN:T.Texture;
}
const swap=(s:string,a:string,b:string)=>{if(!s.includes(a))throw new Error('셰이더 치환 실패: '+a);return s.replace(a,()=>b)};
const FACE=/* glsl */`
uniform vec3 uAround[6];
vec3 aroundLight( vec3 n ) { vec3 q = n * n; return q.x * uAround[ n.x > 0. ? 0 : 1 ] + q.y * uAround[ n.y > 0. ? 2 : 3 ] + q.z * uAround[ n.z > 0. ? 4 : 5 ]; }
`;

/** 물건 하나. tick 은 시각에 따라 움직이는 것, tap 은 눌렀을 때 하는 일 */
export interface Thing{group:T.Group;tick?:(dt:number)=>void;tap?:()=>void}
const WOOD:Rgb=[.215,.085,.032],BRASS:Rgb=[.80,.52,.20];
/** 나뭇결 */
const grain=(c:Rgb)=>(p:V):Rgb=>dim(c,.68+.62*noise(p.x*70+p.y*9,p.y*60,p.z*330)*noise(p.x*25,p.y*25+3,p.z*90)+.18*noise(p.x*300,p.y*40,p.z*900));

export class Things{
 /** 놓인 물건. 자리 이름으로 찾는다 */
 private put=new Map<string,{id:string,thing:Thing,shade:T.Mesh|null,old?:Old}>();
 private around:T.IUniform<V[]>;
 private photo:T.Texture;
 private rings=new Map<string,T.Mesh>();
 /** 책상과 창턱에 까는 칸. 놓을 자리를 고르는 동안만 보인다 */
 private tiles=new Map<string,T.Group>();
 private offered:string[]=[];
 private clock=0;
 private made='';
 /** 가게 그림은 바탕이 밝아 유리의 비침을 줄인다 */
 private dimmed=1;
 /** 새싹이 자란 정도 (0~1) */
 grown=0;
 constructor(private scene:T.Scene,readonly light:Light,private shadow:(w:number,d:number,a:number)=>T.Mesh,private olds:Record<string,Old>,private foot:T.Texture){
  this.around={value:[]};
  this.photo=picture(256,320,c=>{
   // 아직 찍은 사진이 없을 때: 창가에 앉은 호두의 뒷모습
   const g=c.createLinearGradient(0,0,0,320);g.addColorStop(0,'#f6c98b');g.addColorStop(.55,'#fbe7c4');g.addColorStop(1,'#c98a55');c.fillStyle=g;c.fillRect(0,0,256,320);
   c.fillStyle='#fff4d8';c.beginPath();c.arc(176,96,34,0,7);c.fill();c.fillStyle='#8a4f2a';c.fillRect(0,250,256,70);
   c.fillStyle='#b5672e';c.beginPath();c.ellipse(118,214,40,54,0,0,7);c.fill();c.beginPath();c.arc(118,146,28,0,7);c.fill();
   c.beginPath();c.moveTo(93,136);c.lineTo(95,102);c.lineTo(116,124);c.moveTo(143,136);c.lineTo(141,102);c.lineTo(120,124);c.fill();
   c.strokeStyle='#b5672e';c.lineWidth=13;c.lineCap='round';c.beginPath();c.moveTo(150,250);c.quadraticCurveTo(208,262,196,214);c.stroke();
  });
 }
 /** 액자에 넣을 사진 */
 setPhoto(url:string){const im=new Image();im.onload=()=>{const c=this.photo.image as HTMLCanvasElement,x=c.getContext('2d')!,k=Math.max(c.width/im.width,c.height/im.height);x.drawImage(im,(c.width-im.width*k)/2,(c.height-im.height*k)/2,im.width*k,im.height*k);this.photo.needsUpdate=true};im.src=url}

 // ---- 재질 ----
 /** inRoom 이면 방에 놓인 것이라 날씨에 따라 어두워진다. 서랍 안의 모형은 늘 같은 빛을 받는다 */
 matter(more:T.MeshPhysicalMaterialParameters={},around=this.around,inRoom=false){
  const m=more.clearcoat?new T.MeshPhysicalMaterial({vertexColors:true,roughness:.8,...more}):new T.MeshStandardMaterial({vertexColors:true,roughness:.8,...more});
  if((more.roughness??.8)<.5||more.metalness){m.envMap=this.light.env;m.envMapIntensity=1}
  m.onBeforeCompile=s=>{
   s.uniforms.uSunDir=this.light.sunDir;s.uniforms.uAround=around;if(inRoom)s.uniforms.uWeather=G.uWeather;
   s.vertexShader=swap(swap(s.vertexShader,'#include <common>','#include <common>\nvarying vec3 vWPos;'),'#include <project_vertex>','#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
   let f=swap(s.fragmentShader,'#include <common>','#include <common>\n'+this.light.gate+FACE+(inRoom?'uniform vec3 uWeather;\n'+ROOM_LIGHT:''));
   f=swap(f,'#include <lights_fragment_begin>',this.light.lights);
   s.fragmentShader=swap(f,'#include <lights_fragment_maps>',`vec3 L = aroundLight( inverseTransformDirection( normal, viewMatrix ) )${inRoom?' * roomLight( vWPos, uWeather )':''};
#if defined( RE_IndirectDiffuse )
 irradiance += L * PI;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
 float occ = smoothstep( 0.0, 0.35, dot( L, vec3( 0.333 ) ) );
 radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * occ;
 #ifdef USE_CLEARCOAT
  clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * occ;
 #endif
#endif`);
  };
  m.customProgramCacheKey=()=>'thing'+(inRoom?'-room':'')+(more.clearcoat?'-coat':'')+(more.map?'-map':'');
  return m;
 }
 solid(g:T.BufferGeometry,m:T.Material){const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;return o}
 private glass(g:T.BufferGeometry,power=.55){
  power*=this.dimmed;
  const o=new T.Mesh(g,new T.MeshPhysicalMaterial({color:0,roughness:.03,ior:1.55,envMap:this.light.env,envMapIntensity:power,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false}));
  o.renderOrder=3;return o;
 }

 // ---- 물건 ----
 /** 물건 하나를 만든다. around 를 주면 그 빛을 받고, shine 은 유리가 비치는 세기다 */
 make(id:string,wall=false,around?:T.IUniform<V[]>,shine=1):Thing{
  const a=around??{value:this.around.value.map(c=>c.clone())},m=(more:T.MeshPhysicalMaterialParameters={})=>this.matter(more,a,!around),group=new T.Group();
  const all:Record<string,()=>Omit<Thing,'group'>|void>={
   // 덮어 둔 노트. 펼친 노트는 원래 자리에서만 쓴다
   note:()=>{
    const W=.196,D=.272,skin=(p:V):Rgb=>dim([.150,.062,.028],.75+.5*noise(p.x*190,p.y*190,p.z*190)*noise(p.x*30+4,9,p.z*30)),cover=new Form(),block=new Form(),brass=new Form();
    for(const y of [.0016,.0224])cover.add(new RoundedBoxGeometry(W,.0032,D,3,.0014),new T.Matrix4().makeTranslation(0,y,0),skin);
    cover.add(new RoundedBoxGeometry(.0044,.0236,D,3,.002),new T.Matrix4().makeTranslation(-W/2,.0120,0),skin);
    // 낱장의 결이 옆으로 보인다
    block.add(new T.BoxGeometry(W-.010,.0178,D-.010,1,10,1),new T.Matrix4().makeTranslation(-.0015,.0120,0),p=>dim([.72,.60,.41],.86+.22*noise(p.y*1400,1,2)));
    // 책갈피 끈과 표지의 고무줄
    const red:Rgb=[.40,.085,.035];
    block.tube([v3(-.02,.0130,D/2-.02),v3(-.019,.0128,D/2+.004),v3(-.016,.0040,D/2+.014),v3(-.010,.0012,D/2+.036)],()=>.0011,()=>red,6);
    block.add(new T.BoxGeometry(.0052,.0009,D+.0006),new T.Matrix4().makeTranslation(W/2-.022,.0244,0),()=>red);
    for(const s of [-1,1])block.add(new T.BoxGeometry(.0052,.0250,.0009),new T.Matrix4().makeTranslation(W/2-.022,.0122,s*(D/2+.0003)),()=>red);
    // 표지 위에 비스듬히 얹은 만년필
    const a=v3(-.052,.0287,.066),b=v3(.020,.0287,-.058),ink:Rgb=[.018,.135,.125],pen=new Form().tube(Array.from({length:25},(_,i)=>a.clone().lerp(b,i/24)),t=>.0046*Math.sqrt(Math.max(.02,1-Math.pow(Math.abs(t*2-1),9))),()=>ink,16);
    for(const [s,e] of [[.60,.63],[.965,1]])brass.tube([a.clone().lerp(b,s),a.clone().lerp(b,e)],()=>s>.9?.0034:.0050,()=>BRASS,16);
    brass.tube([a.clone().lerp(b,.97).add(v3(0,.0040,0)),a.clone().lerp(b,.93).add(v3(0,.0062,0)),a.clone().lerp(b,.72).add(v3(0,.0054,0))],()=>.0010,()=>BRASS,8);
    group.add(this.solid(cover.done(),m({roughness:.62})),this.solid(block.done(),m({roughness:.9})),this.solid(pen.done(),m({roughness:.24,clearcoat:.8,clearcoatRoughness:.08})),this.solid(brass.done(),m({roughness:.26,metalness:1})));
   },
   // 고리에 거는 나무 받침. 여기에 물건을 올려 둔다
   board:()=>{
    const R=.072,wood=new Form().turn([[0,-.009],[R-.003,-.009],[R,-.0065],[R,-.0025],[R-.003,0],[0,0]],(q,k)=>grain([.260,.120,.050])(v3(Math.cos(q)*.05,k*.003,Math.sin(q)*.05)),64),cord=new Form(),string=(t:number,q:number):Rgb=>dim([.52,.40,.25],.75+.4*Math.max(0,Math.sin(t*620+q*2)));
    for(const k of [0,1,2]){const q=k*TAU/3+BOARD.turn,x=Math.cos(q)*BOARD.r,z=Math.sin(q)*BOARD.r;cord.tube([v3(x,-.012,z),v3(x,BOARD.ring-.003,z),v3(x*.99,BOARD.ring+.002,z*.99),v3(0,BOARD.top,0)],()=>.0013,string,6);cord.add(new T.SphereGeometry(.0032,10,8),new T.Matrix4().makeTranslation(x,-.0125,z),()=>[.45,.34,.21])}
    // 끈은 테의 바깥에 걸려 벌어진다
    wood.add(new T.TorusGeometry(BOARD.r-.0034,.0024,8,64),new T.Matrix4().makeRotationX(Math.PI/2).setPosition(0,BOARD.ring,0),grain([.260,.120,.050]));
    cord.tube([v3(0,.355,0),v3(0,1.46,0)],()=>.0017,string,6);cord.add(new T.TorusGeometry(.0085,.0016,8,24),new T.Matrix4().makeTranslation(0,.366,0),()=>BRASS);
    group.add(this.solid(wood.done(),m({roughness:.6})),this.solid(cord.done(),m({roughness:.95})));
   },
   walnut:()=>{
    const f=new Form(),R=.027,n=50,dark:Rgb=[.15,.062,.022],pale:Rgb=[.56,.325,.140];
    f.skin(Array.from({length:n+1},(_,j)=>Array.from({length:n*2},(_,i)=>{
     const b=j/n*Math.PI,s=-i/(n*2)*TAU,d=v3(Math.sin(b)*Math.cos(s),Math.cos(b),Math.sin(b)*Math.sin(s));
     // 껍데기의 골은 꼭지에서 밑으로 굽이치며 내려간다. 두 쪽이 만나는 이음매는 도톰하다
     const w=noise(d.x*3+7,d.y*2.2,d.z*3),e=Math.atan2(d.z,d.x),vein=Math.abs(noise(d.x*6+w*3,d.y*3.4,d.z*6+w*3)-.5)*2,groove=smooth(vein,0,.42),seam=Math.exp(-((d.z/.075)**2));
     const r=R*(1+.075*(groove-1)*(1-seam)+.050*seam+.02*Math.sin(e*2)),tip=Math.exp(-(((1-d.y)/.03)**2))*.0035;
     return f.put(v3(d.x*r*.98,d.y*r*1.10+tip,d.z*r*.95).applyEuler(new T.Euler(.25,.5,1.12)).add(v3(0,R*.955,0)),mix(dark,pale,clamp(.12+.88*groove*(.72+.4*w)+.25*seam,0,1)));
    })),true);
    group.add(this.solid(f.done(),m({roughness:.62})));
   },
   yarn:()=>{
    const f=new Form(),d=dice(9),R=.043,base:Rgb=[.60,.115,.070],deep:Rgb=[.20,.028,.022];
    const ply=(t:number,q:number,s:number):Rgb=>dim(mix(deep,base,.62+.38*Math.sin(q+t*s)),.92+.16*noise(t*s*.7,q,3));
    f.add(new T.SphereGeometry(R*.965,32,20),new T.Matrix4().makeTranslation(0,R,0),p=>ply(noise(p.x*90,p.y*90,p.z*90),p.y*1400,1));
    // 같은 쪽으로 나란히 감은 실 여섯 줄이 한 묶음. 묶음마다 방향을 바꾼다
    for(let k=0;k<20;k++){
     const axis=v3(d()*2-1,d()*2-1,d()*2-1).normalize(),x=v3(axis.y,-axis.x,.3).cross(axis).normalize(),y=axis.clone().cross(x),mid=(d()-.5)*.55;
     for(let j=0;j<6;j++){
      const h=(mid+(j-2.5)*.088)*R,r=Math.sqrt(Math.max(0,R*R*(1+.004*k)-h*h)),tilt=(d()-.5)*.05,path=Array.from({length:32},(_,i)=>{const q=i/32*TAU;return v3().addScaledVector(axis,h+tilt*R*Math.sin(q)).addScaledVector(x,Math.cos(q)*r).addScaledVector(y,Math.sin(q)*r).add(v3(0,R,0))});
      f.tube(path,()=>.00215,(t,q)=>ply(t,q*2,150),4,true);
     }
    }
    // 책상에 풀려 나온 한 가닥
    const tail=new T.CatmullRomCurve3([[.030,.012,.026],[.044,.0024,.034],[.060,.0022,.022],[.070,.0022,.036],[.058,.0022,.052],[.036,.0022,.050],[.020,.0022,.058]].map(p=>v3(...p as Rgb))).getSpacedPoints(90);
    f.tube(tail,t=>.00205*smooth(1.02-t,0,.05),(t,q)=>ply(t,q*2,120),6);
    group.add(this.solid(f.done(),m({roughness:.95})));
   },
   jar:()=>{
    const d=dice(21),leaves=new Form(),stop=new Form(),tie=new Form(),tones:Rgb[]=[[.62,.150,.030],[.72,.330,.045],[.46,.060,.030],[.50,.235,.075],[.66,.44,.10]];
    for(let k=0;k<46;k++){
     // 마른 잎: 가운데 맥을 따라 접히고 끝이 말린다. 아래부터 쌓인다
     const age=k/45,q=d()*TAU,r=Math.sqrt(d())*.024,y=.007+.066*age,tone=dim(tones[Math.floor(d()*5)],.7+.5*d()),size=.017+.008*d(),bend=.5+.9*d();
     const turn=new T.Matrix4().makeRotationFromEuler(new T.Euler((d()-.5)*1.9,d()*TAU,(d()-.5)*1.9)).setPosition(Math.cos(q)*r,y,Math.sin(q)*r);
     leaves.skin(Array.from({length:9},(_,j)=>Array.from({length:7},(_,i)=>{
      const u=i/3-1,v=j/8,lobe=1-.30*Math.abs(Math.sin(v*Math.PI*3.2)),w=Math.sin(Math.PI*Math.pow(v,.72))*.40*lobe+.012;
      const p=v3(u*w,Math.abs(u)*w*.45-bend*.30*(v-.5)**2,v-.5).multiplyScalar(size).applyMatrix4(turn),far=Math.hypot(p.x,p.z);
      if(far>.0335){p.x*=.0335/far;p.z*=.0335/far}
      return leaves.put(p,dim(tone,(Math.abs(u)<.1?1.35:1)*(.45+.55*smooth(age,0,.8))*(.8+.3*Math.abs(u))));
     })));
    }
    const body:[number,number][]=[[0,.0022],[.030,.0020],[.0352,.0045],[.0372,.010],[.0376,.070],[.0366,.082],[.0325,.091],[.0272,.0955],[.0262,.100],[.0268,.106],[.0286,.1085],[.0280,.1105],[.0262,.1105]];
    group.add(this.solid(leaves.done(),m({side:T.DoubleSide,roughness:.85})));
    // 코르크 마개와 목에 묶은 노끈
    stop.turn([[0,.097],[.0236,.097],[.0246,.112],[.0256,.119],[.0246,.1210],[.016,.1212],[.008,.1212],[0,.1212]],(q,k)=>{const n=noise(Math.cos(q)*9,k*5.3,Math.sin(q)*9);return dim(mix([.52,.315,.160],[.28,.145,.065],smooth(n,.62,.8)),.9+.2*n)},56);
    for(let j=0;j<3;j++)tie.tube(Array.from({length:40},(_,i)=>{const q=i/40*TAU;return v3(Math.cos(q)*.0276,.0965+j*.0019+.0003*Math.sin(q*3+j),Math.sin(q)*.0276)}),()=>.0010,(t,q)=>dim([.55,.40,.22],.7+.4*Math.sin(q+t*160)),6,true);
    for(const s of [-1,1])tie.tube(new T.CatmullRomCurve3([v3(0,.0985,.0280),v3(s*.010,.1035,.0320),v3(s*.018,.0985,.0335),v3(s*.011,.0935,.0330),v3(0,.0985,.0290)]).getSpacedPoints(30),()=>.0009,(t,q)=>dim([.55,.40,.22],.7+.4*Math.sin(q+t*90)),6).tube(new T.CatmullRomCurve3([v3(0,.0985,.0288),v3(s*.006,.090,.0345),v3(s*.009,.079,.0385)]).getSpacedPoints(16),()=>.0009,(t,q)=>dim([.55,.40,.22],.7+.4*Math.sin(q+t*60)),6);
    group.add(this.solid(stop.done(),m({roughness:.95})),this.solid(tie.done(),m({roughness:1})));
    const shell=this.glass(new Form().turn(body,()=>[1,1,1],72).done(),.42);group.add(shell);
   },
   frame:()=>{
    const f=new Form(),W=.118,H=.146,B=.0135,D=.012,wood=grain([.34,.150,.055]),sheet=v3(W-B*2,H-B*2,0);
    // 모서리를 45도로 맞댄 나무 네 쪽
    const cut:[number,number][]=[[0,0],[0,D*.8],[.0016,D],[B*.55,D*.92],[B*.80,D*.62],[B,D*.55],[B,.001]];
    [[W,H,0],[H,W,1],[W,H,2],[H,W,3]].forEach(([w,h,k])=>{const turn=new T.Matrix4().makeRotationZ(k*Math.PI/2);
     f.skin(cut.map(([i,z])=>[...Array(15).keys()].map(j=>{const x=lerp(-w/2+i,w/2-i,j/14),p=v3(x,-h/2+i,z),c=wood(v3(x*.35,i*3+k,z*2+k));return f.put(p.applyMatrix4(turn),dim(c,i>B*.9?.6:1.15))})).reverse())});
    f.add(new RoundedBoxGeometry(W-.004,H-.004,.004,2,.001),new T.Matrix4().makeTranslation(0,0,-.0015),()=>[.12,.055,.025]);
    const image=new T.PlaneGeometry(sheet.x,sheet.y);image.setAttribute('color',new T.Float32BufferAttribute(Array(12).fill(.92),3));
    const paper=this.solid(image,m({map:this.photo,roughness:.6}));paper.position.z=.0035;paper.castShadow=false;
    const board=new T.Group();board.add(this.solid(f.done(),m({roughness:.42})),paper);
    const pane=this.glass(new T.PlaneGeometry(sheet.x,sheet.y),.35);pane.position.z=.0045;board.add(pane);
    if(!wall){
     board.rotation.x=-.20;board.position.set(0,H/2*Math.cos(.20)+.0008,.012);
     const leg=new Form();leg.add(new RoundedBoxGeometry(.030,.112,.003,2,.001),new T.Matrix4().makeRotationX(.42).setPosition(0,.052,-.034),()=>[.12,.055,.025]);group.add(this.solid(leg.done(),m({roughness:.7})));
    }
    group.add(board);
   },
   clock:()=>{
    const R=.046,at=v3(0,R+.012,0),body=new Form(),rim=new Form(),wood=grain([.150,.052,.020]),flat=new T.Matrix4().makeRotationX(Math.PI/2).setPosition(at);
    const lay=(form:Form,side:[number,number][],color:(q:number,k:number)=>Rgb)=>{const g=new Form().turn(side,color,72);const q=v3();for(let i=0;i<g.P.length;i+=3)q.fromArray(g.P,i).applyMatrix4(flat).toArray(g.P,i);const base=form.P.length/3;form.P.push(...g.P);form.C.push(...g.C);form.I.push(...g.I.map(i=>i+base))};
    lay(body,[[0,-.020],[R*.86,-.020],[R*.97,-.017],[R,-.011],[R,.012],[R*.985,.0145]],(q,k)=>wood(v3(Math.cos(q)*R*.4,k*.013,Math.sin(q)*R*.4)));
    for(const s of [-1,1])body.add(new T.SphereGeometry(.0085,20,14),new T.Matrix4().makeScale(1,.95,1.5).setPosition(s*.027,.0078,-.002),p=>wood(p));
    lay(rim,[[R*.99,.0130],[R*1.02,.0150],[R*1.00,.0185],[R*.94,.0190],[R*.90,.0165],[R*.89,.0120]],()=>BRASS);
    rim.add(new T.TorusGeometry(.0085,.0016,8,28),new T.Matrix4().makeTranslation(0,at.y+R+.0088,-.002),()=>BRASS);
    const face=picture(512,512,c=>{
     const g=c.createRadialGradient(256,256,40,256,256,256);g.addColorStop(0,'#fdf4df');g.addColorStop(.85,'#f6e6c6');g.addColorStop(1,'#d9bd8d');c.fillStyle=g;c.fillRect(0,0,512,512);
     c.translate(256,256);c.fillStyle='#4b2f1c';
     for(let i=0;i<60;i++){c.save();c.rotate(i*TAU/60);c.fillRect(i%5?-1.5:-4,-236,i%5?3:8,i%5?12:26);c.restore()}
     c.font='600 58px Georgia,serif';c.textAlign='center';c.textBaseline='middle';for(let i=1;i<=12;i++){const q=i*TAU/12;c.fillText(String(i),Math.sin(q)*176,-Math.cos(q)*176+4)}
    });
    const disc=new T.CircleGeometry(R*.905,64);disc.setAttribute('color',new T.Float32BufferAttribute(Array(disc.attributes.position.count*3).fill(.95),3));
    const dial=this.solid(disc,m({map:face,roughness:.7}));dial.position.set(at.x,at.y,.0135);
    group.add(this.solid(body.done(),m({roughness:.4})),this.solid(rim.done(),m({roughness:.26,metalness:1})),dial);
    const hand=(long:number,back:number,wide:number,z:number,color:Rgb)=>{const h=new Form(),q=v3();h.skin([[-back,.6],[0,1.1],[long*.8,.75],[long,.12]].map(([y,w])=>[-1,1].map(s=>h.put(q.set(s*wide*w,y,0).clone(),color))).reverse());const o=this.solid(h.done(),m({roughness:.5,side:T.DoubleSide}));o.position.set(at.x,at.y,z);group.add(o);return o};
    const hours=hand(.0225,.006,.0021,.0146,[.045,.022,.012]),mins=hand(.0345,.008,.0015,.0153,[.045,.022,.012]),secs=hand(.036,.010,.0006,.0160,[.55,.09,.035]);
    const pin=new Form().add(new T.SphereGeometry(.0024,16,10),new T.Matrix4().makeTranslation(at.x,at.y,.0162),()=>BRASS);group.add(this.solid(pin.done(),m({roughness:.3,metalness:1})));
    const lens=new T.SphereGeometry(.10,40,12,0,TAU,0,Math.asin(R*.91/.10));lens.rotateX(Math.PI/2);lens.translate(at.x,at.y,.0188-.10*Math.cos(Math.asin(R*.91/.10)));group.add(this.glass(lens,.38));
    const tick=()=>{const n=new Date(),s=n.getSeconds(),q=n.getMinutes()+s/60;secs.rotation.z=-s/60*TAU;mins.rotation.z=-q/60*TAU;hours.rotation.z=-(n.getHours()%12+q/60)/12*TAU};
    tick();return {tick};
   },
   sprout:()=>{
    const f=new Form(),green=new Form(),d=dice(33),clay:Rgb=[.52,.205,.095],g=this.grown;
    f.turn([[0,.002],[.0245,.002],[.0262,.004],[.0335,.047],[.0338,.050],[.0366,.0502],[.0374,.053],[.0376,.063],[.0366,.0655],[.0344,.0655],[.0334,.063],[.0330,.056],[0,.0545]],(q,k)=>{const n=noise(Math.cos(q)*5+3,k*.9,Math.sin(q)*5);return k>10?dim([.085,.048,.026],.6+.8*noise(q*30,k*9,2)):dim(mix(clay,[.62,.40,.27],smooth(n,.55,.85)*.6),.82+.3*n)},64);
    f.skin([0,.35,.65,.88,1].map(r=>Array.from({length:40},(_,i)=>{const q=-i/40*TAU,x=Math.cos(q)*r*.0332,z=Math.sin(q)*r*.0332,n=noise(x*420,z*420,1);return f.put(v3(x,.0565+.004*(1-r*r)+.004*(n-.5),z),dim([.095,.052,.028],.45+1.0*n))})),true);
    group.add(this.solid(f.done(),m({roughness:.92})));
    // 자란 만큼 줄기가 길어지고 잎이 한 쌍씩 는다
    const tall=lerp(.020,.135,g),pairs=1+Math.floor(g*6.999),stem=new T.CatmullRomCurve3([v3(0,.056,0),v3(.0015,.056+tall*.4,.001),v3(-.0012,.056+tall*.75,.0005),v3(.0006,.056+tall,.0012)]),leafTone:Rgb=[.150,.300,.055];
    green.tube(stem.getSpacedPoints(20),t=>lerp(.0010+.0011*g,.0008,t),()=>[.18,.27,.07],7);
    for(let k=0;k<pairs;k++){
     const age=pairs>1?1-k/(pairs-1):1,at=stem.getPoint(pairs>1?lerp(.30,1,k/(pairs-1)):1),spin=k*1.62+.35,grow=pairs>1?clamp(1-(age===0?1-(g*6.999%1):0)*.6,0,1):1,size=lerp(.021,.036,Math.min(1,g*1.4))*lerp(.62,1,Math.sin(Math.PI*clamp(.25+age*.6,0,1)))*grow,tone=mix(dim(leafTone,1.35),dim(leafTone,.85),age);
     for(const s of [0,Math.PI]){
      const q=spin+s+(d()-.5)*.25,o=v3(Math.cos(q),0,Math.sin(q)),side=v3(-o.z,0,o.x),up=lerp(.95,.30,age)+(d()-.5)*.15;
      green.skin(Array.from({length:11},(_,j)=>Array.from({length:7},(_,i)=>{
       const u=i/3-1,v=j/10,w=size*(.30*Math.sin(Math.PI*Math.pow(v,.62))+.022*(1-v)),p=at.clone().addScaledVector(o,size*v*Math.cos(up*(1-v*.9))).add(v3(0,size*(Math.sin(up)*v-.42*v*v),0)).addScaledVector(side,u*w);p.y+=Math.abs(u)*w*.42;
       return green.put(p,dim(tone,(Math.abs(u)<.05?1.3:1)*(.82+.25*v)));
      })));
     }
    }
    group.add(this.solid(green.done(),m({side:T.DoubleSide,roughness:.5})));
   },
   globe:()=>{
    const R=.041,mid=.072,base=new Form(),inside=new Form(),wood=grain(WOOD),snow:Rgb=[.62,.66,.72],d=dice(5);
    base.turn([[0,0],[.0385,0],[.0405,.002],[.0410,.007],[.0385,.0105],[.0350,.0135],[.0340,.020],[.0350,.0255],[.0365,.0275],[.0360,.0305],[.0318,.0335],[.0260,.0345],[0,.0345]],(q,k)=>dim(wood(v3(Math.cos(q)*.02,k*.004,Math.sin(q)*.02)),1.25),72);
    const band=new Form().turn([[.0353,.0140],[.0362,.0150],[.0360,.0190],[.0350,.0200]],()=>BRASS,72);
    group.add(this.solid(base.done(),m({roughness:.34,clearcoat:.5,clearcoatRoughness:.2})),this.solid(band.done(),m({roughness:.25,metalness:1})));
    // 눈 언덕, 작은 집, 나무
    const hill=(x:number,z:number)=>mid-R*.52+.0055*noise(x*70+4,z*70,2)+.003*Math.exp(-((x-.012)**2+z*z)/.0003);
    inside.skin(Array.from({length:12},(_,j)=>Array.from({length:44},(_,i)=>{const q=-i/44*TAU,r=j/11*R*.835,x=Math.cos(q)*r,z=Math.sin(q)*r;return inside.put(v3(x,hill(x,z),z),snow)})),true);
    inside.skin(Array.from({length:9},(_,j)=>Array.from({length:44},(_,i)=>{const q=-i/44*TAU,b=lerp(1.02,.55,j/8),r=Math.sin(b)*R*.98,x=Math.cos(q)*r,z=Math.sin(q)*r;return inside.put(v3(x,j?mid-Math.cos(b)*R*.98:hill(x*.99,z*.99),z),dim(snow,lerp(1,.7,j/8)))})),true);
    const home=new T.Matrix4().makeRotationY(-.45).setPosition(-.004,hill(-.004,-.002)+.0052,-.004);
    inside.add(new T.BoxGeometry(.0175,.013,.0135),home,()=>[.42,.165,.075]);
    const roof=(s:number)=>new T.Matrix4().makeRotationZ(s*-.72).setPosition(s*.0056,.0100,0).premultiply(home);
    for(const s of [-1,1]){inside.add(new RoundedBoxGeometry(.0152,.0022,.0178,2,.0009),roof(s),()=>snow)}
    // 박공벽
    for(const s of [-1,1]){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.0087,.0064,s*.0067,.0087,.0064,s*.0067,0,.0142,s*.0067],3));g.setIndex(s>0?[0,1,2]:[1,0,2]);g.computeVertexNormals();inside.add(g,home,()=>[.42,.165,.075])}
    inside.add(new T.BoxGeometry(.0028,.0070,.0028),new T.Matrix4().makeTranslation(.0048,.0135,-.002).premultiply(home),()=>[.25,.10,.055]);
    for(const [x,z,h] of [[.0195,-.006,.030],[-.0215,-.007,.026],[.0165,.0125,.017]]){
     const y=hill(x,z);inside.add(new T.CylinderGeometry(.0009,.0012,.004,8),new T.Matrix4().makeTranslation(x,y+.0015,z),()=>[.14,.065,.030]);
     for(let k=0;k<4;k++){const t=k/4,r=h*.30*(1-t*.78),b=y+.003+h*t*.72;
      inside.skin([[r,0],[r*.96,h*.02],[r*.42,h*.17],[.0002,h*.34]].map(([q,u],j)=>Array.from({length:18},(_,i)=>{const a=-i/18*TAU,w=j<2?1+.13*Math.sin(i*TAU/3+k):1;return inside.put(v3(x+Math.cos(a)*q*w,b+u,z+Math.sin(a)*q*w),j===1?mix([.05,.12,.07],snow,.75):mix([.045,.125,.070],snow,j===2?.35:.05))})).reverse(),true)}
    }
    group.add(this.solid(inside.done(),m({roughness:.9})));
    const panes=new Form();for(const [x,y] of [[-.0042,.0004],[.0042,.0004]])panes.add(new T.PlaneGeometry(.0040,.0048),new T.Matrix4().makeTranslation(x,y,.00685).premultiply(home),()=>[1,1,1]);
    group.add(new T.Mesh(panes.done(),new T.MeshBasicMaterial({color:new T.Color().setRGB(2.4,1.25,.38),fog:false})));
    // 눈송이. 누르면 휘돌다가 천천히 가라앉는다
    const N=150,P=new Float32Array(N*3),fall=Array.from({length:N},()=>({p:v3((d()*2-1)*.03,mid-R*.45+d()*.055,(d()*2-1)*.03),v:v3(),w:.6+.8*d(),k:d()*TAU})),flakes=new T.BufferGeometry();
    flakes.setAttribute('position',new T.BufferAttribute(P,3));
    const dots=new T.Points(flakes,new T.PointsMaterial({color:0xffffff,size:.0021,transparent:true,opacity:.95,depthWrite:false}));dots.frustumCulled=false;dots.renderOrder=2;group.add(dots);
    let stir=.35,time=0;
    const tick=(dt:number)=>{
     time+=dt;stir=Math.max(.035,stir-dt*.10);const h=Math.min(dt,.05),e=v3();
     fall.forEach((s,i)=>{
      const q=s.p;s.v.x+=(-(q.z)*9*stir-s.v.x*1.4+Math.sin(time*1.3+s.k)*.010)*h;s.v.z+=(q.x*9*stir-s.v.z*1.4+Math.cos(time*1.1+s.k*2)*.010)*h;s.v.y+=((stir>.12?.10*stir*Math.sin(time*2.2+s.k):0)-.0065*s.w-s.v.y*1.6*.5)*h;
      q.addScaledVector(s.v,h);e.copy(q);e.y-=mid;const far=e.length();
      if(far>R*.92){q.addScaledVector(e,R*.92/far-1);s.v.multiplyScalar(.8)}
      const floor=hill(q.x,q.z)+.0008;if(q.y<floor){q.y=floor;if(stir>.10||Math.sin(time*.7+s.k*5)>.995){q.y=mid+R*(.2+.6*Math.abs(Math.sin(s.k*7+time)));q.x*=.75;q.z*=.75}}
      q.toArray(P,i*3);
     });
     flakes.attributes.position.needsUpdate=true;
    };
    tick(.016);
    const ball=this.glass(new T.SphereGeometry(R,56,40).translate(0,mid,0),.60);group.add(ball);
    return {tick,tap:()=>{stir=1;for(const s of fall)s.v.add(v3((d()-.5)*.12,.05+.10*d(),(d()-.5)*.12))}};
   },
  };
  const was=this.dimmed;this.dimmed*=shine;try{return {group,...all[id]()}}finally{this.dimmed=was}
 }
 /** 서랍에 둘 모형. 원래 있던 물건은 방의 모양을 베끼고, 구워 둔 빛은 결만 남긴다 */
 model(id:string,around:T.IUniform<V[]>,shine=1):Thing{
  const old=this.olds[id];if(!old||id==='note')return this.make(id,id==='frame',around,shine);
  const out=new T.Group(),at=v3(...old.from??SPOTS[old.home].at),back=new T.Matrix4(),p=v3();old.group.updateWorldMatrix(true,true);back.copy(old.group.matrixWorld).invert();
  const copy=(o:T.Object3D)=>{
   // 옮길 때 다는 나무 받침은 뺀다
   if(o.name==='board')return;o.children.forEach(copy);if(!(o instanceof T.Mesh))return;
   const from=o.material as T.MeshStandardMaterial,g=new T.BufferGeometry(),has=o.geometry.attributes,m=new T.Matrix4().multiplyMatrices(back,o.matrixWorld);
   for(const k of ['position','normal','uv'])if(has[k])g.setAttribute(k,has[k].clone());g.setIndex(o.geometry.index?.clone()??null);g.applyMatrix4(m).translate(-at.x,-at.y,-at.z);
   // 고사리를 매단 긴 끈은 뺀다
   g.computeBoundingBox();if(id==='fern'&&g.boundingBox!.getSize(p).y>.6){g.dispose();return}
   if(!has.color){out.add(this.glass(g,.42*shine));return}
   // 구운 빛은 제곱근으로 적혀 있다. 물건 안에서의 밝고 어두운 차이만 색에 곱한다
   const base:ArrayLike<number>=o.geometry.userData.base??Float32Array.from({length:has.color.count*3},(_,i)=>has.color.getComponent(i/3|0,i%3)),n=has.color.count,L=new Float32Array(n),C=new Float32Array(n*3);let sum=0;
   for(let i=0;i<n;i++)sum+=L[i]=base[i*3]**2*.3+base[i*3+1]**2*.55+base[i*3+2]**2*.15;
   for(let i=0;i<n;i++)C.fill(clamp(Math.sqrt(L[i]*n/Math.max(sum,1e-9)),.45,1.35),i*3,i*3+3);
   g.setAttribute('color',new T.BufferAttribute(C,3));
   const flat=from instanceof T.MeshBasicMaterial,color=flat?new T.Color(.42,.30,.17):((from.userData.tone??from.color) as T.Color).clone();
   const skin=this.matter({color,side:from.side,roughness:flat?.8:from.roughness,metalness:flat?0:from.metalness??0,...(!flat&&from.map?{map:from.map}:{})},around);
   // 그림은 방에 있는 물건과 같이 쓰므로 치우지 않는다
   skin.userData.shared=true;out.add(this.solid(g,skin));
  };
  old.group.children.forEach(copy);return {group:out};
 }
 /** 물건이 이 자리에 놓였을 때의 자리와 방향. 고리에 거는 자리는 null */
 rest(id:string,slot:string){
  const s=SPOTS[slot];if(!s||s.hang)return null;return {at:v3(...s.at),face:id==='note'?slot==='note'?s.face:LAID:this.olds[id]?0:s.face};
 }
 /** 다 쓴 모양과 재질을 치운다. 사진은 다시 쓴다 */
 toss(o:T.Mesh|T.Points){const m=o.material as T.MeshStandardMaterial;o.geometry.dispose();if(m.map&&m.map!==this.photo&&m.map!==this.foot&&!m.userData.shared)m.map.dispose();m.dispose()}
 private drop(slot:string){
  const o=this.put.get(slot);if(!o)return;
  // 원래 있던 물건은 버리지 않고 감춰 둔다
  if(o.old){const b=o.old.group.getObjectByName('board');if(b){b.removeFromParent();b.traverse(q=>{if(q instanceof T.Mesh)this.toss(q)})}
   o.old.group.visible=false;if(o.shade){this.scene.remove(o.shade);this.toss(o.shade)}this.put.delete(slot);return}
  for(const m of [o.thing.group,o.shade])if(m){this.scene.remove(m);m.traverse(q=>{if(q instanceof T.Mesh||q instanceof T.Points){this.toss(q)}})}
  this.put.delete(slot);
 }
 /** 놓인 물건을 잠깐 감추거나 다시 보인다. 서랍에서 날아오는 동안 쓴다 */
 veil(slot:string,on:boolean){const o=this.put.get(slot);if(o){o.thing.group.visible=!on;if(o.shade)o.shade.visible=!on}}
 /** 자리마다 무엇이 있을지 정한다. 바뀐 자리만 새로 만든다 */
 sync(list:{id:string,slot:string|null}[],grown:number){
  const step=Math.round(grown*28)/28,now=list.map(o=>o.id+o.slot).join()+step;
  if(now===this.made)return;this.made=now;
  const again=step!==this.grown;this.grown=step;
  for(const [slot,o] of [...this.put])if(!list.some(q=>q.id===o.id&&q.slot===slot)||again&&o.id==='sprout')this.drop(slot);
  // 원래 있던 물건은 방에 놓인 채로 온다. 넣어 두었거나 다른 모양으로 옮긴 것은 처음부터 감춘다
  const kept=new Set([...this.put.values()].map(o=>o.old));for(const o of Object.values(this.olds))if(!kept.has(o))o.group.visible=false;
  for(const {id,slot} of list){
   if(!slot||this.put.has(slot)||!SPOTS[slot])continue;
   const {at,face,wall,hang}=SPOTS[slot],p=v3(...at),old=this.olds[id];
   if(old&&(id!=='note'||slot===old.home)){this.move(id,old,slot,p);continue}
   this.around.value=this.light.around(p.clone().add(v3(0,wall?0:.05,wall?.02:0)));
   const thing=this.make(id,wall),wide=id==='walnut'?.085:id==='frame'?.18:.135,shade=wall?null:id==='note'?this.shadow(.27,.36,.70):this.shadow(wide,wide*(id==='frame'?.72:.9),.62);
   if(hang)thing.group.add(this.make('board').group);
   thing.group.position.copy(p);thing.group.rotation.y=id==='note'?LAID:face;thing.group.name='thing:'+id;this.scene.add(thing.group);
   if(shade){shade.position.copy(p).add(v3(.004,.0016,.004));this.scene.add(shade)}
   this.put.set(slot,{id,thing,shade});
  }
 }
 /** 원래 있던 물건을 자리로 옮긴다. 구워 둔 빛은 두 자리의 밝기를 견주어 고친다 */
 private move(id:string,old:Old,slot:string,p:V){
  const {group,home,shade}=old,from=v3(...old.from??SPOTS[home].at),by=p.clone().sub(from);
  group.position.copy(by);group.visible=true;
  const high=id==='fern'?.2:.05,sum=(q:V,lit:boolean)=>{
   const out=this.light.around(q.clone().add(v3(0,high,0)));
   // 식물에는 볕까지 구워 두었다
   if(lit){let s=0;for(const y of [.06,.16,.28])s+=this.light.sun(q.clone().add(v3(0,y,0)))/3;for(const c of out)c.addScaledVector(this.light.bright,s)}
   return out;
  };
  // 둘레의 빛은 가까운 물건 몇 개에서 어림한 것이라, 볕을 뺀 물건은 그 차이를 줄여 입힌다
  for(const lit of [false,true]){
   const a=sum(from,lit),b=sum(p,lit),k=a.map((c,i)=>v3(...c.toArray().map((v,j)=>slot===home?1:Math.pow(clamp(b[i].getComponent(j)/Math.max(v,1e-3),.3,2.5),lit?1:.4)) as Rgb));
   group.traverse(o=>{
    if(!(o instanceof T.Mesh)||!o.geometry.attributes.color)return;
    let kind='';for(let q:T.Object3D|null=o;q&&!kind;q=q.parent)kind=/^(Lit|Full)_/.exec(q.name)?.[0]??'';
    if((kind==='Full_')!==lit)return;
    const C=o.geometry.attributes.color as T.BufferAttribute,N=o.geometry.attributes.normal,base:Float32Array=o.geometry.userData.base??=Float32Array.from({length:C.count*3},(_,i)=>C.getComponent(i/3|0,i%3)),q=v3();
    if(!(C.array instanceof Float32Array)||C.itemSize!==3){o.geometry.setAttribute('color',new T.BufferAttribute(base.slice(),3))}
    const out=o.geometry.attributes.color as T.BufferAttribute;
    for(let i=0;i<out.count;i++){
     q.fromBufferAttribute(N,i);const x=q.x*q.x,y=q.y*q.y,z=q.z*q.z,w=x+y+z||1,kx=k[q.x>0?0:1],ky=k[q.y>0?2:3],kz=k[q.z>0?4:5];
     for(let j=0;j<3;j++)out.setComponent(i,j,base[i*3+j]*Math.sqrt((x*kx.getComponent(j)+y*ky.getComponent(j)+z*kz.getComponent(j))/w));
    }
    out.needsUpdate=true;
   });
  }
  let dark:T.Mesh|null=null;
  if(SPOTS[slot].hang){if(!SPOTS[home].hang){this.around.value=this.light.around(p);const b=this.make('board').group;b.name='board';b.position.copy(from);group.add(b)}}
  else if(shade){
   // 구워 둔 그늘은 놓인 곳을 그만큼 어둡게 곱한다
   const [n,x,z,w,d]=shade,mx=x+by.x,mz=z+by.z,sill=p.y>.05,z0=sill?Math.max(mz-d,LEDGE[0]):mz-d,z1=sill?Math.min(mz+d,LEDGE[1]):mz+d,g=new T.PlaneGeometry(w*2,z1-z0),U=g.attributes.uv;
   for(let i=0;i<4;i++){const u=U.getX(i),back=U.getY(i),zz=lerp(z1,z0,back);U.setXY(i,(n+lerp(.004,.996,u))/5,(mz+d-zz)/(d*2))}
   dark=new T.Mesh(g,new T.MeshBasicMaterial({map:this.foot,transparent:true,blending:T.MultiplyBlending,premultipliedAlpha:true,depthWrite:false,toneMapped:false,fog:false}));
   dark.rotation.x=-Math.PI/2;dark.position.set(mx,p.y+.0016,(z0+z1)/2);dark.renderOrder=1;this.scene.add(dark);
  }
  this.put.set(slot,{id,thing:{group},shade:dark,old});
 }
 /** 물건이 원래 자리에서 옮겨 간 만큼. 넣어 두었으면 null */
 moved(id:string){const o=this.olds[id];return o?.group.visible?o.group.position:null}
 /** 이 카메라에 보이는 자리. 화면 옆 끝에 반쯤 걸친 자리도 넣는다 */
 seen(cam:T.Camera){const p=v3();return Object.keys(SPOTS).filter(k=>{p.set(...SPOTS[k].at);p.y+=.03;p.project(cam);return Math.abs(p.x)<1.05&&Math.abs(p.y)<.95&&p.z<1})}
 tick(dt:number){
  this.clock+=dt;for(const o of this.put.values())o.thing.tick?.(dt);
  for(const [,r] of this.rings)if(r.visible)(r.material as T.MeshBasicMaterial).opacity=.62+.30*Math.sin(this.clock*4);
 }
 /** 가리킨 물건과 거기까지의 거리. 겹쳐 보이면 가장 앞의 것 */
 private front(ray:T.Raycaster){
  let best=null as {id:string,far:number,thing:Thing}|null;
  for(const o of this.put.values()){
   if(!ray.ray.intersectsBox(new T.Box3().setFromObject(o.thing.group)))continue;
   const far=ray.intersectObject(o.thing.group,true).find(q=>!(q.object instanceof T.Points))?.distance;
   if(far!==undefined&&(!best||far<best.far))best={id:o.id,far,thing:o.thing};
  }
  return best;
 }
 /** 가리킨 물건까지의 거리. 없으면 Infinity */
 reach(ray:T.Raycaster){return this.front(ray)?.far??Infinity}
 /** 누른 물건 */
 hit(ray:T.Raycaster){const best=this.front(ray);return best&&{id:best.id,far:best.far}}
 /** 톡 누른 물건이 저마다 하는 일. 유리 구슬에는 눈이 날린다 */
 tap(id:string){for(const o of this.put.values())if(o.id===id)o.thing.tap?.()}
 /** 눌린 자리 테 */
 /** 모든 자리가 카메라에 비치는 곳(-1~1) */
 marks(cam:T.Camera){return Object.keys(SPOTS).map(id=>{const {x,y}=mark(id).project(cam);return {id,x,y}})}
 /** 자리마다 놓인 물건까지 담기는 둘레(m)와 높이가 화면의 어디에 오는지. 화면을 자리에 맞출 때 쓴다 */
 reaches(cam:T.Camera,ids:string[]){
  const wide:Record<string,number>={note:.21,hang:.22,hook:.22,...Object.fromEntries([...PLACES.filter(p=>p.big).map(p=>p.id),'tea','specs','bloom'].map(id=>[id,PITCH]))},p=v3();
  return ids.flatMap(id=>{const {at:[x,y,z],wall,hang}=SPOTS[id],r=wide[id]??.075;return [-1,1].flatMap(i=>[-1,1].flatMap(k=>[0,hang?.36:id==='bloom'?.26:.10].map(h=>{p.set(x+i*r,wall?y+k*r:y+h,wall?z:z+k*r).project(cam);return {x:p.x,y:p.y}})))})
 }
 /** 모두 창문 고리인지 */
 hung(ids:string[]){return ids.length>0&&ids.every(id=>SPOTS[id].hang)}
 /** 광선에서 가장 가까운 자리. 멀리서 볼 때도 손가락으로 누를 수 있게, 거리 1에 finger 만큼은 받아 준다 */
 pick(ray:T.Raycaster,finger=0){
  let best='',near=1;
  for(const slot of this.offered){const at=mark(slot),d=ray.ray.distanceToPoint(at)/Math.max(.075,finger*ray.ray.origin.distanceTo(at));if(d<near){near=d;best=slot}}
  return best||null;
 }
 /** 놓을 수 있는 자리를 보여 준다. 책상과 창턱에는 칸을 깔고, 벽과 고리에는 둥근 테를 두른다. null 이면 거둔다 */
 offer(slots:string[]|null,chosen=''){
  this.offered=slots??[];
  const flat=(id:string)=>OLD[id]??PLACES.find(p=>p.id===id)?.cover??(SILL[id]?[id]:null),want=new Set(this.offered.flatMap(id=>flat(id)??[])),mine=new Set(chosen&&slots?flat(chosen):null);
  for(const id of new Set([...this.tiles.keys(),...want])){
   let t=this.tiles.get(id);const on=want.has(id);
   if(!t){const c=CELLS.find(c=>c.id===id),[x,y,z]=c?[c.x,0,c.z]:SILL[id];t=tile();if(id==='k0'||/^[lmn]/.test(id))t.scale.y=.90;t.position.set(x,y+.0032,z);this.scene.add(t);this.tiles.set(id,t)}
   t.visible=on;const hot=mine.has(id);for(const [k,m] of (t.children as T.Mesh[]).entries()){const s=m.material as T.MeshBasicMaterial;s.color.set(hot?0xffb258:0xfff1cf);s.opacity=(k?[.62,1]:[.13,.42])[+hot]}
  }
  for(const slot of new Set([...this.rings.keys(),...this.offered])){
   if(flat(slot))continue;let r=this.rings.get(slot);const on=this.offered.includes(slot),{wall}=SPOTS[slot];
   if(!r){
    r=new T.Mesh(new T.RingGeometry(.044,.0505,56),new T.MeshBasicMaterial({color:0xfff1cf,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false,side:T.DoubleSide}));
    r.position.copy(mark(slot));if(wall)r.position.z+=.012;else{r.position.y+=.004;r.rotation.x=-Math.PI/2}r.renderOrder=60;this.scene.add(r);this.rings.set(slot,r);
   }
   r.visible=on;r.scale.setScalar(slot===chosen?1.18:1);(r.material as T.MeshBasicMaterial).color.set(slot===chosen?0xffb258:0xfff1cf);
  }
 }
 /** 가게에 보일 그림을 그린다 */
 portraits(ids:string[],renderer:T.WebGLRenderer,size=336){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(20,1,.05,8),out:Record<string,string>={},el=renderer.domElement,old=renderer.getViewport(new T.Vector4()),ratio=renderer.getPixelRatio(),shadow=renderer.shadowMap.autoUpdate;
  const sheet=document.createElement('canvas');sheet.width=sheet.height=size;const c=sheet.getContext('2d')!;
  scene.background=new T.Color(0xf0dfc2);renderer.shadowMap.autoUpdate=false;
  this.around.value=[[.55,.44,.32],[1.25,1.05,.80],[1.55,1.38,1.12],[.42,.32,.22],[1.0,.86,.66],[.40,.33,.25]].map(q=>v3(...q as Rgb));
  this.dimmed=.22;
  // 만들지 못한 물건은 빼고 그린다. 무슨 일이 있어도 방의 물건과 화면의 크기는 되돌린다
  try{for(const id of ids)try{
   // 원래 있던 물건은 방에서 잠깐 데려와 그린다
   const old=this.olds[id],from=old?.group.parent,shown=old?.group.visible,group=old?.group??this.make(id).group;scene.add(group);
   try{
   if(old)group.visible=true;else group.rotation.y=-.35;
   // 고리에 걸어 둔 화분은 나무 받침과 긴 끈을 떼고 그린다
   const board=group.getObjectByName('board');board?.removeFromParent();
   try{
   group.updateMatrixWorld(true);const box=new T.Box3().setFromObject(group);
   // 고사리를 매단 긴 끈은 그림에서 뺀다
   if(id==='fern')box.max.y=Math.min(box.max.y,box.min.y+.62);
   const mid=box.getCenter(v3()),far=box.getSize(v3()).length()*.5/Math.sin(Math.PI/18)*.94;
   cam.position.copy(mid).add(v3(.12,.40,1).normalize().multiplyScalar(far));cam.lookAt(mid);
   renderer.setViewport(0,0,size/ratio,size/ratio);renderer.setScissor(0,0,size/ratio,size/ratio);renderer.setScissorTest(true);renderer.render(scene,cam);
   c.drawImage(el,0,el.height-size,size,size,0,0,size,size);out[id]=sheet.toDataURL('image/jpeg',.9);
   }finally{if(board)group.add(board)}
   }finally{if(old){from!.add(group);group.visible=shown!}else{scene.remove(group);group.traverse(q=>{if(q instanceof T.Mesh||q instanceof T.Points){this.toss(q)}})}}
  }catch(e){console.error(e)}}finally{this.dimmed=1;renderer.setScissorTest(false);renderer.setViewport(old);renderer.shadowMap.autoUpdate=shadow}
  return out;
 }
}
