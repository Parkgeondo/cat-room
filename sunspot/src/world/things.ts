import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// 코인으로 사서 정해진 자리에 놓는 물건 일곱 가지. 바닥은 y 0, 앞은 +z 다. 길이는 m.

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
export const SPOTS:Record<string,{at:Rgb,face:number,wall?:boolean}>={
 leaf:{at:[-.41,0,-.395],face:-.10},left:{at:[-.27,0,-.41],face:-.06},mid:{at:[-.13,0,-.395],face:.04},right:{at:[.01,0,-.41],face:-.04},vase:{at:[.15,0,-.395],face:.08},
 sill:{at:[-.80,.1106,-.545],face:.25},lamp:{at:[.90,0,-.40],face:-.35},wall:{at:[.13,.335,-.60],face:0,wall:true},
};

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
}
const swap=(s:string,a:string,b:string)=>{if(!s.includes(a))throw new Error('셰이더 치환 실패: '+a);return s.replace(a,()=>b)};
const FACE=/* glsl */`
uniform vec3 uAround[6];
vec3 aroundLight( vec3 n ) { vec3 q = n * n; return q.x * uAround[ n.x > 0. ? 0 : 1 ] + q.y * uAround[ n.y > 0. ? 2 : 3 ] + q.z * uAround[ n.z > 0. ? 4 : 5 ]; }
`;

/** 물건 하나. tick 은 시각에 따라 움직이는 것, tap 은 눌렀을 때 하는 일 */
interface Thing{group:T.Group;tick?:(dt:number)=>void;tap?:()=>void}
const WOOD:Rgb=[.215,.085,.032],BRASS:Rgb=[.80,.52,.20];
/** 나뭇결 */
const grain=(c:Rgb)=>(p:V):Rgb=>dim(c,.68+.62*noise(p.x*70+p.y*9,p.y*60,p.z*330)*noise(p.x*25,p.y*25+3,p.z*90)+.18*noise(p.x*300,p.y*40,p.z*900));

export class Things{
 /** 놓인 물건. 자리 이름으로 찾는다 */
 private put=new Map<string,{id:string,thing:Thing,shade:T.Mesh|null}>();
 private around:T.IUniform<V[]>;
 private photo:T.Texture;
 private rings=new Map<string,T.Mesh>();
 private clock=0;
 private made='';
 /** 가게 그림은 바탕이 밝아 유리의 비침을 줄인다 */
 private dimmed=1;
 /** 새싹이 자란 정도 (0~1) */
 grown=0;
 constructor(private scene:T.Scene,private light:Light,private shadow:(w:number,d:number,a:number)=>T.Mesh){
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
 private matter(more:T.MeshPhysicalMaterialParameters={},around=this.around){
  const m=more.clearcoat?new T.MeshPhysicalMaterial({vertexColors:true,roughness:.8,...more}):new T.MeshStandardMaterial({vertexColors:true,roughness:.8,...more});
  if((more.roughness??.8)<.5||more.metalness){m.envMap=this.light.env;m.envMapIntensity=1}
  m.onBeforeCompile=s=>{
   s.uniforms.uSunDir=this.light.sunDir;s.uniforms.uAround=around;
   s.vertexShader=swap(swap(s.vertexShader,'#include <common>','#include <common>\nvarying vec3 vWPos;'),'#include <project_vertex>','#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
   let f=swap(s.fragmentShader,'#include <common>','#include <common>\n'+this.light.gate+FACE);
   f=swap(f,'#include <lights_fragment_begin>',this.light.lights);
   s.fragmentShader=swap(f,'#include <lights_fragment_maps>',`vec3 L = aroundLight( inverseTransformDirection( normal, viewMatrix ) );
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
  m.customProgramCacheKey=()=>'thing'+(more.clearcoat?'-coat':'')+(more.map?'-map':'');
  return m;
 }
 private solid(g:T.BufferGeometry,m:T.Material){const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;return o}
 private glass(g:T.BufferGeometry,power=.55){
  power*=this.dimmed;
  const o=new T.Mesh(g,new T.MeshPhysicalMaterial({color:0,roughness:.03,ior:1.55,envMap:this.light.env,envMapIntensity:power,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false}));
  o.renderOrder=3;return o;
 }

 // ---- 물건 ----
 private make(id:string,wall=false):Thing{
  const a={value:this.around.value.map(c=>c.clone())},m=(more:T.MeshPhysicalMaterialParameters={})=>this.matter(more,a),group=new T.Group();
  const all:Record<string,()=>Omit<Thing,'group'>|void>={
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
    f.skin([0,.35,.65,.88,1].map(r=>Array.from({length:40},(_,i)=>{const q=-i/40*TAU,x=Math.cos(q)*r*.0332,z=Math.sin(q)*r*.0332,n=noise(x*420,z*420,1);return f.put(v3(x,.0565+.004*(1-r*r)+.004*(n-.5),z),dim([.095,.052,.028],.45+1.0*n))})).reverse(),true);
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
  return {group,...all[id]()};
 }
 /** 다 쓴 모양과 재질을 치운다. 사진은 다시 쓴다 */
 private toss(o:T.Mesh|T.Points){const m=o.material as T.MeshStandardMaterial;o.geometry.dispose();if(m.map&&m.map!==this.photo)m.map.dispose();m.dispose()}
 private drop(slot:string){
  const o=this.put.get(slot);if(!o)return;
  for(const m of [o.thing.group,o.shade])if(m){this.scene.remove(m);m.traverse(q=>{if(q instanceof T.Mesh||q instanceof T.Points){this.toss(q)}})}
  this.put.delete(slot);
 }
 /** 자리마다 무엇이 있을지 정한다. 바뀐 자리만 새로 만든다 */
 sync(list:{id:string,slot:string|null}[],grown:number){
  const step=Math.round(grown*28)/28,now=list.map(o=>o.id+o.slot).join()+step;
  if(now===this.made)return;this.made=now;
  const again=step!==this.grown;this.grown=step;
  for(const [slot,o] of [...this.put])if(!list.some(q=>q.id===o.id&&q.slot===slot)||again&&o.id==='sprout')this.drop(slot);
  for(const {id,slot} of list){
   if(!slot||this.put.has(slot)||!SPOTS[slot])continue;
   const {at,face,wall}=SPOTS[slot],p=v3(...at);
   this.around.value=this.light.around(p.clone().add(v3(0,wall?0:.05,wall?.02:0)));
   const thing=this.make(id,wall),wide=id==='walnut'?.085:id==='frame'?.18:.135,shade=wall?null:this.shadow(wide,wide*(id==='frame'?.72:.9),.62);
   thing.group.position.copy(p);thing.group.rotation.y=face;thing.group.name='thing:'+id;this.scene.add(thing.group);
   if(shade){shade.position.copy(p).add(v3(.004,.0016,.004));this.scene.add(shade)}
   this.put.set(slot,{id,thing,shade});
  }
 }
 tick(dt:number){
  this.clock+=dt;for(const o of this.put.values())o.thing.tick?.(dt);
  for(const [,r] of this.rings)if(r.visible)(r.material as T.MeshBasicMaterial).opacity=.62+.30*Math.sin(this.clock*4);
 }
 /** 누른 물건 */
 hit(ray:T.Raycaster){
  for(const [,o] of this.put){const box=new T.Box3().setFromObject(o.thing.group);if(ray.ray.intersectsBox(box)&&ray.intersectObject(o.thing.group,true).some(q=>!(q.object instanceof T.Points))){o.thing.tap?.();return {id:o.id,far:ray.ray.origin.distanceTo(box.getCenter(v3()))}}}
  return null;
 }
 /** 눌린 자리 테 */
 pick(ray:T.Raycaster){
  let best='',near=.075;
  for(const [slot,r] of this.rings)if(r.visible){const d=ray.ray.distanceToPoint(r.position);if(d<near){near=d;best=slot}}
  return best||null;
 }
 /** 놓을 수 있는 자리를 둥근 테로 보여 준다. null 이면 거둔다 */
 offer(slots:string[]|null,chosen=''){
  for(const slot in SPOTS){
   let r=this.rings.get(slot);const on=!!slots?.includes(slot);
   if(!r){
    if(!on)continue;
    const {at,wall}=SPOTS[slot];r=new T.Mesh(new T.RingGeometry(.044,.0505,56),new T.MeshBasicMaterial({color:0xfff1cf,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false,side:T.DoubleSide}));
    r.position.set(...at);if(wall)r.position.z+=.012;else{r.position.y+=.004;r.rotation.x=-Math.PI/2}r.renderOrder=60;this.scene.add(r);this.rings.set(slot,r);
   }
   r.visible=on;r.scale.setScalar(slot===chosen?1.18:1);(r.material as T.MeshBasicMaterial).color.set(slot===chosen?0xffb258:0xfff1cf);
  }
 }
 /** 가게에 보일 그림을 그린다 */
 portraits(ids:string[],renderer:T.WebGLRenderer,size=336){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(20,1,.05,3),out:Record<string,string>={},el=renderer.domElement,old=renderer.getViewport(new T.Vector4()),ratio=renderer.getPixelRatio(),shadow=renderer.shadowMap.autoUpdate;
  const sheet=document.createElement('canvas');sheet.width=sheet.height=size;const c=sheet.getContext('2d')!;
  scene.background=new T.Color(0xf0dfc2);renderer.shadowMap.autoUpdate=false;
  this.around.value=[[.55,.44,.32],[1.25,1.05,.80],[1.55,1.38,1.12],[.42,.32,.22],[1.0,.86,.66],[.40,.33,.25]].map(q=>v3(...q as Rgb));
  this.dimmed=.22;
  for(const id of ids){
   const {group}=this.make(id);scene.add(group);group.rotation.y=-.35;
   const box=new T.Box3().setFromObject(group),mid=box.getCenter(v3()),far=box.getSize(v3()).length()*.5/Math.sin(Math.PI/18)*.94;
   cam.position.copy(mid).add(v3(.12,.40,1).normalize().multiplyScalar(far));cam.lookAt(mid);
   renderer.setViewport(0,0,size/ratio,size/ratio);renderer.setScissor(0,0,size/ratio,size/ratio);renderer.setScissorTest(true);renderer.render(scene,cam);
   c.drawImage(el,0,el.height-size,size,size,0,0,size,size);out[id]=sheet.toDataURL('image/jpeg',.9);
   scene.remove(group);group.traverse(q=>{if(q instanceof T.Mesh||q instanceof T.Points){this.toss(q)}});
  }
  this.dimmed=1;renderer.setScissorTest(false);renderer.setViewport(old);renderer.shadowMap.autoUpdate=shadow;
  return out;
 }
}
