import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {Things,Thing} from './things';

// 책상 앞의 서랍. 물건이 칸마다 들어 있고, 다음 세트는 서랍을 닫았다가 다시 열어 보여 준다. 처음 열 때 만들고, 닫혀 있는 동안에는 그리지 않는다.
// 책상 위에 놓아 둔 물건은 제 칸에 색이 빠진 모형으로 남는다.
// 서랍의 앞판은 z 0, 안쪽은 -z 다. 길이는 m.

const {clamp,lerp,smoothstep}=T.MathUtils,V=T.Vector3;
/** 책상 앞면의 자리와 상판의 두께 */
const FRONT=1.150,UNDER=-.054;
/** 서랍 한 줄의 깊이, 옆벽의 높이와 두께, 칸막이의 높이와 두께 */
const CELL=.172,HIGH=.106,WALL=.012,LOW=.058,THIN=.0055;
/** 서랍 바닥의 높이 */
const FLOOR=UNDER-.012-HIGH;
/** 세트마다 칸을 놓는 차례. 첫 세트는 파는 물건, 둘째 세트는 처음부터 있던 물건이다. 줄마다 칸의 수가 다르고, 키가 큰 것을 뒤에 둔다 */
const WIDE=[[['jar','frame','clock','globe'],['walnut','yarn','sprout']],[['vase','fern','pilea'],['cup','glasses','note']]],TALL=[[['frame'],['clock','jar'],['globe','sprout'],['yarn','walnut']],[['fern','vase'],['pilea','cup'],['glasses','note']]];
/** 세트마다 들어 있는 물건 */
export const SETS=WIDE.map(rows=>rows.flat());
/** 위에서 내려다보므로, 앞을 보는 물건과 키가 큰 물건은 뒤로 기대어 둔다. 액자는 받침 다리가 없는 것을 쓴다 */
const LEAN:Record<string,number>={frame:-.68,clock:-.42,vase:-.62};
/** 앞판에 가리지 않게 돌려 두는 물건. 안경은 알이 뒤로 가게 놓는다 */
const FACE:Record<string,number>={glasses:2.95,cup:-.5};
/** 물건마다의 관성: 미끄러지는 빠르기(Hz), 기우는 빠르기(Hz), 잦아드는 정도, 기우는 크기, 비틀리는 크기, 구르는 반지름(m) */
const SWAY:Record<string,[number,number,number,number,number,number?]>={
 walnut:[1.35,2.2,.22,0,.7,.026],yarn:[1.15,2.0,.24,1.1,.5],jar:[1.9,3.1,.20,.8,.2],frame:[2.3,2.6,.17,1.2,.12],clock:[2.1,3.4,.19,1,.3],globe:[1.6,2.7,.23,.6,.2],sprout:[1.75,2.9,.21,.8,.25],
 cup:[1.9,3.2,.18,.7,.5],glasses:[1.45,3.6,.17,.5,1],note:[1.3,2.4,.34,.3,.3],vase:[2.0,2.3,.16,1.2,.2],pilea:[1.7,2.5,.17,1.1,.4],fern:[1.55,2.1,.15,1.3,.5]};
/** 세트를 바꿀 때 닫고 여는 데 걸리는 시간(초) */
const SHUT=.66,OPEN=.84;
const ease=(t:number)=>t*t*t*(t*(t*6-15)+10);
type Rgb=[number,number,number];

/** w, d 는 칸의 너비와 깊이, size 와 mid 는 칸에 맞춘 크기(scale)로 잰 것이다. pale 은 색이 빠진 정도. slip, tip 은 관성으로 밀리고 기운 만큼, play 는 칸 안에서 밀릴 수 있는 거리, foot 은 바닥에 닿은 곳의 반깊이 */
interface Item{id:string,cell:T.Vector3,w:number,d:number,thing:Thing|null,grown:number,shade:T.Mesh,around:T.IUniform<T.Vector3[]>,pale:T.IUniform<number>,mid:T.Vector3,size:number,scale:number,held:number,spin:number,lift:T.Vector3,foot:number,play:number,slip:number,slipBy:number,tip:number,tipBy:number}
/** 서랍 한 세트 */
interface Page{box:T.Group,items:Map<string,Item>}
/** 이름표를 붙일 화면의 자리 (px) */
export interface Tag{id:string,x:number,y:number}

export class Drawer{
 readonly group=new T.Group();
 /** 0 은 닫힘, 1 은 다 열림 */
 private t=0;private want=false;
 private pages:(Page|undefined)[]=[];private n=0;
 /** 세트를 바꾸는 중: 다음 세트, 물건이 다 만들어졌는지, 다시 열릴 때 부를 것 */
 private next:{n:number,ready:boolean,opened:()=>void}|null=null;
 /** 세트를 바꾸느라 닫힌 정도. 1 이면 다 열린 것이다 */
 private gate=1;private speed=0;
 /** 책상 위에 놓여 있는 물건 */
 private out:string[]=[];
 private held='';private idle=0;
 /** 서랍을 닫은 채 책상의 앞면과 마루만 보인다. 멀리서 책상 전체를 볼 때 쓴다 */
 facade=false;
 private tall=false;private deep=0;private wide=0;
 private light:T.IUniform<T.Vector3[]>={value:[]};
 /** 산 물건이 날아가 놓일 자리. from 과 turn 은 카메라에서 본 자리와 방향이라, 시선이 옮겨 가는 동안에도 화면에 남는다 */
 private fly:{item:Item,to:T.Vector3,face:number,from:T.Vector3,turn:T.Quaternion,done:()=>void}|null=null;
 private eye=new V();private at=new V();private p=new V();private q=new T.Quaternion();private r=new T.Quaternion();private e=new T.Euler();
 constructor(private scene:T.Scene,private things:Things,private shadow:(w:number,d:number,a:number)=>T.Mesh){
  this.light.value=this.around(1);this.group.visible=false;scene.add(this.group);this.desk();this.group.add(this.front)
 }
 /** 서랍 안이 받는 빛. 창은 뒤쪽 위에 있고 앞쪽 방은 어둑하다. k 는 밝기 */
 private around=(k:number)=>([[.46,.37,.27],[.62,.51,.37],[1.02,.86,.64],[.20,.14,.09],[.66,.55,.41],[.34,.27,.19]] as Rgb[]).map(c=>new V(...c).multiplyScalar(k));
 get open(){return this.want}
 /** 보이는 세트와 그 물건 */
 get page(){return this.n}
 /** 세트를 바꾸는 중이면 다음에 보일 세트 */
 get toward(){return this.next?.n??this.n}
 private get box(){return this.pages[this.n]!.box}
 private get items(){return this.pages[this.n]!.items}
 /** 세트를 바꾸는 중이 아니다 */
 get still(){return !this.next&&this.gate===1}
 /** 시선이 책상을 떠나 서랍만 보고 있는지. 이때는 방 안의 셈을 쉰다 */
 get alone(){return this.t>=1&&this.want}
 get moving(){return this.t>0}
 /** 시선이 서랍으로 옮겨 간 정도 */
 get pull(){return ease(clamp(this.t/.86,0,1))}
 private get slide(){return ease(clamp((this.t-.16)/.84,0,1))*ease(this.gate)}

 // ---- 모양 ----
 /** 나무 널. 결은 along 쪽으로 흐른다. tone 은 자리(널의 가운데가 0)와 면 방향에 따른 밝기 */
 private plank(w:number,h:number,d:number,x:number,y:number,z:number,o:{along?:'x'|'z',color?:Rgb,round?:number,cut?:[number,number,number],tone?:(p:T.Vector3,n:T.Vector3)=>number}={}){
  const g=o.round?new RoundedBoxGeometry(w,h,d,3,o.round):new T.BoxGeometry(w,h,d,...o.cut??[1,1,1]),{position:P,normal:N}=g.attributes,U=new Float32Array(P.count*2),C=new Float32Array(P.count*3),p=new V(),n=new V(),c=o.color??[.62,.40,.22],off=(x*7.3+z*3.1+y*5.7)%1;
  for(let i=0;i<P.count;i++){
   p.fromBufferAttribute(P,i);n.fromBufferAttribute(N,i);
   const a=o.along==='z'?p.z:p.x,b=Math.abs(n.y)>.6?(o.along==='z'?p.x:p.z):p.y;
   U[i*2]=a/2+off;U[i*2+1]=b/.8+off*1.7;
   const k=o.tone?.(p,n)??1;for(let j=0;j<3;j++)C[i*3+j]=c[j]*k;
  }
  g.setAttribute('uv1',new T.BufferAttribute(U,2));g.setAttribute('color',new T.BufferAttribute(C,3));
  const m=this.things.solid(g,this.wood);m.castShadow=m.receiveShadow=false;m.position.set(x,y,z);return m;
 }
 private wood!:T.Material;private boards!:T.MeshBasicMaterial;private felt!:T.Material;private brass!:T.Material;
 /** 책상의 앞면과 그 밑의 어둑한 마루 */
 private desk(){
  const {light}=this.things;
  this.wood=this.things.matter({map:light.wood,normalMap:light.woodN,normalScale:new T.Vector2(.55,.55),roughness:.55,color:new T.Color(2,2,2)},this.light);
  this.boards=new T.MeshBasicMaterial({map:light.wood,vertexColors:true,color:new T.Color(2,1.7,1.3),fog:false});
  this.felt=this.things.matter({map:light.linen,normalMap:light.linenN,roughness:.95,color:new T.Color(2,2,2)},this.light);
  this.brass=this.things.matter({roughness:.34,metalness:1,side:T.DoubleSide},this.light);
 }
 /** 화면의 모양이 달라졌으면 모두 치우고, 세트 n 의 서랍이 없으면 짠다 */
 private build(tall:boolean,n:number){
  if(tall!==this.tall||!this.wide){this.empty();this.tall=tall;this.next=null;this.gate=1}
  if(this.pages[n])return;
  // 짜다가 그만두게 되면 짜던 것을 치우고, 다음에 처음부터 다시 짠다
  const box=new T.Group(),front:T.Object3D[]=[];
  try{const items=this.frame(tall,n,box,front);this.toss(this.front);this.front.clear();this.front.add(...front);box.visible=false;this.group.add(box);this.pages[n]={box,items}}
  catch(e){this.toss(box);for(const o of front)this.toss(o);throw e}
 }
 /** 세트 n 의 서랍은 box 에, 책상의 앞면은 front 에 짠다 */
 private frame(tall:boolean,n:number,box:T.Group,front:T.Object3D[]){
  const rows=(tall?TALL:WIDE)[n],W=this.wide=tall?CELL*2:CELL*4,D=this.deep=tall?CELL*4:CELL*2,deep=D/rows.length,items=new Map<string,Item>(),add=(...o:T.Object3D[])=>box.add(...o);
  // 바닥에 깐 천. 벽 가까이로 갈수록 어둡다
  const near=(d:number)=>1-.62*Math.exp(-d/.022),cloth=new T.PlaneGeometry(W,D,Math.round(W/.0078),Math.round(D/.0078)).rotateX(-Math.PI/2),P=cloth.attributes.position,C=new Float32Array(P.count*3),U=new Float32Array(P.count*2),tone:Rgb=[.085,.205,.150];
  for(let i=0;i<P.count;i++){
   const x=P.getX(i),z=P.getZ(i),row=clamp(Math.floor((z+D/2)/deep),0,rows.length-1),w=W/rows[row].length,cx=((x+W/2)%w+w)%w,cz=((z+D/2)%deep+deep)%deep;
   const k=near(W/2-Math.abs(x))*near(D/2-Math.abs(z))*(1-.34*Math.exp(-Math.min(cx,w-cx)/.012))*(1-.34*Math.exp(-Math.min(cz,deep-cz)/.012))*lerp(.84,1.08,(z+D/2)/D);
   for(let j=0;j<3;j++)C[i*3+j]=tone[j]*k;U[i*2]=x/.1392;U[i*2+1]=z/.1392;
  }
  cloth.setAttribute('color',new T.BufferAttribute(C,3));cloth.setAttribute('uv1',new T.BufferAttribute(U,2));
  const base=new T.Mesh(cloth,this.felt);base.position.set(0,FLOOR,-D/2);add(base);
  // 벽. 안쪽은 밑으로 갈수록 어둡다
  const oak:Rgb=[.68,.385,.200],sink=(p:T.Vector3,n:T.Vector3)=>Math.abs(n.y)>.6?1.06:lerp(.34,.92,smoothstep(p.y,-HIGH/2,HIGH/2)),y=FLOOR+HIGH/2;
  for(const s of [-1,1])add(this.plank(WALL,HIGH,D+WALL,s*(W+WALL)/2,y,-D/2,{along:'z',color:oak,cut:[1,8,1],tone:sink}));
  add(this.plank(W,HIGH,WALL,0,y,-D-WALL/2,{color:oak,cut:[1,8,1],tone:sink}));
  // 칸막이
  const mid=FLOOR+LOW/2,part=(p:T.Vector3,n:T.Vector3)=>Math.abs(n.y)>.6?1.12:lerp(.45,.95,smoothstep(p.y,-LOW/2,LOW/2));
  rows.forEach((row,j)=>{
   for(let i=1;i<row.length;i++)add(this.plank(THIN,LOW,deep,i*W/row.length-W/2,mid,-D+(j+.5)*deep,{along:'z',color:oak,cut:[1,4,1],tone:part}));
   if(j)add(this.plank(W,LOW,THIN,0,mid,-D+j*deep,{color:oak,cut:[1,4,1],tone:part}));
  });
  // 앞판과 놋쇠 손잡이
  const face=W+WALL*2+.05,tallness=HIGH+.034;
  add(this.plank(face,tallness,.020,0,UNDER-.004-tallness/2,.010,{color:[.62,.340,.165],round:.004,tone:(p,n)=>n.z<-.5?lerp(.4,.95,smoothstep(p.y,-HIGH/2,HIGH/2)):1.04}));
  const knob=new T.LatheGeometry([[0,0],[.0085,0],[.0085,.002],[.0048,.005],[.0045,.011],[.0105,.016],[.0125,.021],[.0110,.026],[.0060,.029],[0,.0295]].map(([r,h])=>new T.Vector2(r,h)),32).rotateX(Math.PI/2);
  knob.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:knob.attributes.position.count},()=>[.80,.52,.20]).flat(),3));
  for(const x of tall?[0]:[-W*.27,W*.27]){const k=new T.Mesh(knob,this.brass);k.position.set(x,UNDER-.004-tallness/2,.020);add(k)}
  // 책상 앞면. 서랍이 나오는 구멍의 양옆과 아래
  const span=2-face/2,apron=tallness+.012,side=(p:T.Vector3)=>lerp(.62,.95,smoothstep(p.y,-apron/2,apron/2));
  for(const s of [-1,1])front.push(this.plank(span,apron,.022,s*(face/2+span/2+.0015),UNDER+.004-apron/2,FRONT-.011,{color:[.56,.310,.150],cut:[1,4,1],tone:side}));
  const hole=new T.Mesh(new T.PlaneGeometry(face+.006,apron),new T.MeshBasicMaterial({color:0x120904,fog:false}));hole.position.set(0,UNDER+.004-apron/2,FRONT-.013);front.push(hole);
  // 마루: 책상 밑으로 갈수록 어둡다. 넓은 화면에서는 책상 양옆으로 벽 밑까지 보인다. 창으로 든 해는 책상이 가리므로 받지 않는다
  const floor=this.plank(9,.02,4.6,0,-.735,1.6,{along:'x',color:[.30,.165,.095],cut:[48,1,32],tone:p=>{const x=Math.abs(p.x);return lerp(.17,.62,Math.max(smoothstep(p.z+1.6,1.15,3),smoothstep(x,1.9,2.7)))*lerp(1,.6,Math.min(1,x/2.5))}});floor.material=this.boards;front.push(floor);
  // 벽과 마루가 만나는 걸레받이
  front.push(this.plank(9,.27,.03,0,-.59,-.64,{color:[.56,.310,.150],tone:()=>.55}));
  // 책상 밑의 어둠. 멀리서 보면 마루가 시작하기 전의 빈 곳이 비친다
  const dark=new T.Mesh(new T.PlaneGeometry(3.96,.73),new T.MeshBasicMaterial({color:0x120904,fog:false}));dark.position.set(0,-.37,.52);front.push(dark);
  rows.forEach((row,j)=>row.forEach((id,i)=>{
   const w=W/row.length,shade=this.shadow(.118,.112,.8),cell=new V((i+.5)*w-W/2,FLOOR+.0006,-D+(j+.5)*deep);shade.position.copy(cell).add(this.p.set(.002,.0006,.004));shade.visible=false;box.add(shade);
   items.set(id,{id,cell,w,d:deep,thing:null,grown:0,shade,around:{value:this.around(1)},pale:{value:0},mid:new V(),size:.1,scale:1,held:0,spin:0,lift:new V(),foot:.04,play:.01,slip:0,slipBy:0,tip:0,tipBy:0});
  }));
  return items;
 }
 private front=new T.Group();
 /** 재질에 색을 빼는 셈을 더한다 */
 private fade(o:Item){
  o.thing!.group.traverse(q=>{
   if(!(q instanceof T.Mesh||q instanceof T.Points))return;const m=q.material as T.Material,make=m.onBeforeCompile,key=m.customProgramCacheKey;
   m.onBeforeCompile=(s,r)=>{
    make.call(m,s,r);s.uniforms.uPale=o.pale;const at='#include <opaque_fragment>';if(!s.fragmentShader.includes(at))throw new Error('셰이더 치환 실패: '+at);
    s.fragmentShader='uniform float uPale;\n'+s.fragmentShader.replace(at,at+`
 float grey = dot( gl_FragColor.rgb, vec3( .34, .50, .16 ) );
 gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( .80, .90, .86 ) * ( .085 * gl_FragColor.a + .62 * grey ), uPale );`)
   };
   m.customProgramCacheKey=()=>key.call(m)+'-pale';
  })
 }
 /** 물건의 크기를 재고 칸에 앉힌다. 칸보다 큰 것은 줄인 모형으로 둔다 */
 private settle(o:Item,box:T.Group){
  const g=o.thing!.group,b=new T.Box3(),c=new V(),size=new V(),lean=LEAN[o.id]??0,measure=()=>{g.updateMatrixWorld(true);b.setFromObject(g,true);b.getCenter(c);b.getSize(size)};
  g.removeFromParent();g.position.set(0,0,0);g.rotation.set(lean,FACE[o.id]??0,0);g.scale.setScalar(1);g.traverse(m=>{m.castShadow=m.receiveShadow=false});measure();
  const k=o.scale=Math.min(1,(o.w-.030)/size.x,(o.d-.040)/size.z,.158/size.y);
  // 기댄 채로 칸의 바닥 가운데에 닿게 한다
  g.scale.setScalar(k);measure();o.lift.set(-c.x,-b.min.y,-c.z);
  o.foot=size.z/2;o.play=clamp((o.d-size.z)/2-THIN/2-.007,.002,.017);
  o.shade.scale.set(clamp((size.x+.02)/.118,.5,1.7),1,clamp((size.z+.02)/.112,.5,1.5));
  g.rotation.set(0,0,0);measure();o.mid.copy(c);o.size=size.length();box.add(g);this.pose(o);
 }
 /** 물건 하나를 만들어 칸에 넣는다. 새싹은 자란 만큼 다시 만든다 */
 private fill(page:Page,o:Item){
  if(o.thing&&(o.id!=='sprout'||o.grown===this.things.grown))return false;
  // 만들지 못하면 있던 것을 그대로 둔다
  const was=o.thing;o.thing=this.things.model(o.id,o.around,.5);o.grown=this.things.grown;if(was){page.box.remove(was.group);this.toss(was.group)}
  this.fade(o);this.settle(o,page.box);o.shade.visible=true;return true;
 }
 /** 책상 위에 있는 물건을 알린다. 그 물건은 색이 빠진다. 만들지 못한 물건이 있어도 화면은 멈추지 않는다 */
 stock(out:string[]){this.out=out;const page=this.pages[this.n];if(page)for(const o of page.items.values())if(this.fly?.item!==o)try{this.fill(page,o)}catch(e){console.error(e)}}
 private faded(o:Item){return this.out.includes(o.id)?1:0}
 /** 세트를 한꺼번에 만들면 화면이 멈칫하므로, 물건을 하나 만들 때마다 쉰다. go 가 false 면 그만둔다 */
 async prepare(portrait:boolean,n:number,rest:()=>Promise<unknown>,go:()=>boolean=()=>true){
  if(this.t&&portrait!==this.tall)return;
  if(!this.pages[n]||portrait!==this.tall){this.build(portrait,n);await rest()}
  const page=this.pages[n];for(const o of page?.items.values()??[]){if(!go()||this.pages[n]!==page)return;if(this.fly?.item!==o&&this.fill(page!,o))await rest()}
 }
 /** 연다. 화면이 세로인지에 따라 서랍의 모양이 다르다. out 은 책상 위에 있는 물건이다 */
 show(portrait:boolean,out:string[]){
  // 닫히는 도중에 다시 열면 날아가던 물건은 바로 놓인 것으로 친다
  this.finish();this.build(portrait,this.n);this.stock(out);this.settleAll();
  this.want=true;this.group.visible=true;this.held='';this.box.visible=true;this.place();
 }
 /** 화면을 돌려 모양이 달라졌으면 다시 짠다 */
 reshape(portrait:boolean){if(this.want&&portrait!==this.tall){this.finish();this.build(portrait,this.n);this.box.visible=true;this.held='';this.stock(this.out);this.settleAll()}}
 /** 보이는 세트의 물건이 모두 만들어져 있다 */
 get full(){const page=this.pages[this.n];return !!page&&[...page.items.values()].every(o=>o.thing)}
 /** 색을 바로 맞춘다. 열려 있는 동안 바뀐 것만 서서히 변한다 */
 private settleAll(){for(const p of this.pages)for(const o of p?.items.values()??[])o.pale.value=this.faded(o)}
 /** 다음 세트로 간다. 서랍이 닫히고, ready 를 부른 뒤에 다음 세트가 든 채로 열린다 */
 turnTo(n:number,opened:()=>void=()=>{}){if(!this.want||!this.still||n===this.n||!SETS[n])return null;this.held='';const next={n,ready:false,opened};this.next=next;return ()=>{next.ready=true}}
 /** 닫는다. 새로 놓은 물건은 to 자리로 날아가고, 놓이면 done 을 부른다 */
 shut(cam:T.PerspectiveCamera,id='',to?:{at:T.Vector3,face:number},done:()=>void=()=>{}){
  this.want=false;this.next=null;this.finish();const o=this.pages[this.n]?.items.get(id);
  if(o?.thing&&to&&this.t>.3){const g=o.thing.group;this.fly={item:o,to:to.at,face:to.face,from:cam.worldToLocal(g.position.clone().add(this.box.position)),turn:cam.quaternion.clone().invert().multiply(g.quaternion),done}}
  else done();
  this.held='';
 }
 /** 날아가던 물건을 바로 놓인 것으로 친다 */
 finish(){const f=this.fly;if(!f)return;this.fly=null;f.item.held=f.item.spin=0;f.item.pale.value=this.faded(f.item);f.item.thing!.group.scale.setScalar(f.item.scale);f.done()}
 /** 물건을 꺼내 든다. 빈 이름이면 도로 넣는다. 닫혀 있거나 세트를 바꾸는 중이라 꺼낼 수 없으면 false. 돌려 본 만큼은 다 넣을 때까지 남는다 */
 hold(id:string){this.held=this.want&&this.still&&this.pages[this.n]?.items.get(id)?.thing?id:'';this.idle=0;return this.held===id}
 /** 든 물건을 손가락으로 돌린다 */
 turn(by:number){const o=this.items.get(this.held);if(o)o.spin+=by;this.idle=-1.6}
 tap(){this.items.get(this.held)?.thing?.tap?.()}
 /** 광선이 닿은 물건이나 칸. 든 물건이면 'held'. 키 큰 물건은 뒤 칸을 가리므로 보이는 물건부터 본다 */
 pick(ray:T.Raycaster):string|null{
  if(!this.still)return null;
  const h=this.items.get(this.held);
  if(h?.thing){const b=new T.Box3().setFromObject(h.thing.group);if(ray.ray.intersectsBox(b))return 'held'}
  let hit:string|null=null,near=Infinity;
  for(const i of this.items.values())i.thing?.group.traverse(m=>{if(!(m instanceof T.Mesh)||!m.visible)return;const d=ray.intersectObject(m,false)[0]?.distance??Infinity;if(d<near){near=d;hit=i.id}});
  if(hit)return hit;
  const lid=FLOOR+.05,{origin:o,direction:d}=ray.ray,k=(lid-o.y)/d.y,x=o.x+d.x*k,z=o.z+d.z*k-this.box.position.z;
  for(const i of this.items.values())if(Math.abs(x-i.cell.x)<i.w/2&&Math.abs(z-i.cell.z)<i.d/2)return i.id;
  return null;
 }
 /** 칸마다 이름표를 붙일 화면의 자리 */
 tags(cam:T.PerspectiveCamera,w:number,h:number):Tag[]{
  return [...this.items.values()].map(({id,cell,d})=>{this.p.copy(cell).add(this.box.position);this.p.y+=.018;this.p.z+=d/2-.022;this.p.project(cam);return {id,x:(this.p.x+1)/2*w,y:(1-this.p.y)/2*h}})
 }
 /** 카메라를 서랍 위로 옮긴다. pos 와 aim 은 방을 볼 때의 자리다 */
 view(cam:T.PerspectiveCamera,pos:T.Vector3,aim:T.Vector3,tight=false){
  const k=this.pull;if(!k)return;
  // 서랍이 화면 너비와, 안내판을 뺀 높이에 모두 들어오는 거리
  const half=Math.tan(cam.fov*Math.PI/360),down=this.tall?1.10:1.06,W=this.wide+.10,H=this.deep*Math.sin(down)+HIGH*Math.cos(down)+.05,room=this.tall?.62:tight?.72:.66;
  const far=Math.max(W/2/(half*cam.aspect),H/2/(half*room))+.06;
  // 안내판이 아래에 있으므로 서랍을 가운데보다 위에 둔다
  this.at.set(0,FLOOR+.05,FRONT+this.deep*.5+.02);const low=half*far*(1-room)*.62;
  this.at.y-=low*Math.cos(down);this.at.z+=low*Math.sin(down);
  this.eye.set(0,Math.sin(down)*far,Math.cos(down)*far).add(this.at);
  pos.lerp(this.eye,k);aim.lerp(this.at,k);
 }
 private place(){return this.box.position.z=FRONT+.001+this.slide*(this.deep+.004)}
 /** 칸에 놓인 자세에서 꺼내 든 자세까지 */
 private pose(o:Item,cam?:T.PerspectiveCamera){
  const g=o.thing!.group,k=ease(o.held),lean=LEAN[o.id]??0;
  g.position.copy(o.cell).add(o.lift);
  // 관성으로 밀리고 기운 만큼. 구르는 것은 가운데를 축으로 돈다
  const [,,,,yaw,roll]=SWAY[o.id],slip=o.play*Math.tanh(o.slip/o.play),tip=.085*Math.tanh(o.tip/.085);
  g.quaternion.setFromEuler(this.e.set(roll?slip/roll:tip,yaw*tip,0));
  if(roll)g.position.add(this.p.set(0,roll,0)).sub(this.p.applyQuaternion(g.quaternion));
  // 기울면 바닥에 닿은 모서리를 축으로 들린다
  else g.position.y+=Math.abs(Math.sin(tip))*o.foot;
  g.position.z+=slip;o.shade.position.z=o.cell.z+.004+slip;g.quaternion.multiply(this.r.setFromEuler(this.e.set(lean,FACE[o.id]??0,0)));
  if(!k||!cam)return;
  // 카메라 앞, 안내판 위의 빈 곳에 든다
  const half=Math.tan(cam.fov*Math.PI/360),far=o.size/(2*half*Math.min(this.tall?.40:.46,cam.aspect*.62));
  // 돌려 본 만큼은 따로 더한다. 한데 섞으면 꺼내는 도중에 돌릴 때 도는 쪽이 갑자기 뒤집힌다
  this.q.copy(cam.quaternion).multiply(this.r.setFromEuler(this.e.set(.30,0,0)));
  const m=ease(clamp((o.held-.24)/.76,0,1));g.quaternion.slerp(this.q,m).multiply(this.r.setFromEuler(this.e.set(0,o.spin*m,0)));
  this.q.multiply(this.r.setFromEuler(this.e.set(0,o.spin,0)));
  this.p.set(0,half*far*.26,-far).applyQuaternion(cam.quaternion).add(cam.position).sub(this.box.position).sub(this.eye.copy(o.mid).applyQuaternion(this.q));
  // 칸막이보다 높이 든 다음에 옆으로 옮기고 돌린다
  const y=lerp(g.position.y,this.p.y,k)+.066*smoothstep(o.held,0,.3)*(1-k);
  g.position.lerp(this.p,m).y=y;
 }
 /** 한 칸. 바뀐 것이 있으면 true */
 tick(dt:number,cam:T.PerspectiveCamera,calm=false){
  // 열자마자 닫아 한 번도 움직이지 않았어도 감춘다. 서랍을 짜지 못했을 때도 그렇다
  if(!this.want&&!this.t||!this.pages[this.n]){this.t=0;this.group.visible=this.facade&&!!this.pages[this.n];return}
  dt=Math.min(dt,.05);
  // 서랍이 빨라지고 느려지는 만큼 물건이 밀린다. 화면의 빠르기가 달라도 같게 움직이도록 잘게 나누어 센다
  for(let n=Math.max(1,Math.ceil(dt*240-.01)),h=dt/n;n>0&&h;n--){const z=this.place();this.move(h,calm);const v=(this.place()-z)/h,a=(v-this.speed)/h;this.speed=v;this.jolt(calm?0:clamp(a,-14,14),h)}
  this.idle+=dt;const up=this.items.get(this.held);if(up&&this.idle>0&&!calm)up.spin+=dt*.55*Math.min(1,this.idle);
  let dim=0;
  for(const o of this.items.values()){
   o.held=clamp(o.held+dt/(calm?.1:.55)*(this.held===o.id?1:-1),0,1);if(!o.held&&this.held!==o.id)o.spin=0;
   // 여러 바퀴 돌려 봤어도 넣을 때는 가까운 쪽으로 돌아간다
   if(o.held===1)o.spin-=Math.PI*2*Math.round(o.spin/Math.PI/2);dim=Math.max(dim,o.held);
   if(o.thing&&this.fly?.item!==o){this.pose(o,cam);const to=this.faded(o);o.pale.value=calm?to:clamp(o.pale.value+dt/.45*(to?1:-1),0,1)}
   (o.shade.material as T.MeshBasicMaterial).opacity=lerp(.8,.42,o.pale.value)*(1-ease(o.held))*(o.id==='glasses'?.4:1);
  }
  // 하나를 꺼내 들면 나머지는 어둑해진다
  const k=lerp(1,.42,ease(dim));this.around(k).forEach((c,i)=>this.light.value[i].copy(c));this.boards.color.setRGB(2*k,1.7*k,1.3*k);
  for(const o of this.items.values())if(o.thing){this.around(lerp(k,1.5,ease(o.held))).forEach((c,i)=>o.around.value[i].copy(c));if(this.alone)o.thing.tick?.(dt)}
  const f=this.fly;
  if(f){
   // 닫히는 동안 포물선을 그리며 놓일 자리로 간다
   const u=ease(clamp((.70-this.t)/.68,0,1)),g=f.item.thing!.group;
   // 놓일 자리가 아직 화면 위에 있는 동안에는 화면 가장자리를 따라 간다
   const half=Math.tan(cam.fov*Math.PI/360),c=this.p.copy(f.from).lerp(cam.worldToLocal(this.eye.copy(f.to)),u),top=half*-c.z*(.74+5*smoothstep(u,.85,1)),{x,y}=c,k=smoothstep(u,0,.2);
   // 키가 큰 물건도 윗부분이 잘리지 않게. 손에 들려 있던 자리에서 튀지 않도록 서서히 맞춘다
   c.y=clamp(c.y,-top,Math.max(-top,top-f.item.size*lerp(1,1/f.item.scale,u)*.7*(1-smoothstep(u,.6,.95))));c.x=clamp(c.x,-top*cam.aspect,top*cam.aspect);c.x=lerp(x,c.x,k);c.y=lerp(y,c.y,k);g.position.copy(cam.localToWorld(c)).sub(this.box.position);g.scale.setScalar(lerp(f.item.scale,1,u));
   g.quaternion.copy(cam.quaternion).multiply(f.turn).slerp(this.r.setFromEuler(this.e.set(0,f.face,0)),u);
  }
  if(!this.t&&!this.want){this.finish();this.gate=1;this.speed=0;for(const o of this.items.values())o.held=o.spin=o.slip=o.slipBy=o.tip=o.tipBy=0;this.group.visible=this.facade}
 }
 /** 서랍을 h 초만큼 여닫는다. 세트를 바꿀 때는 닫힌 채로 물건이 다 만들어지기를 기다린다 */
 private move(h:number,calm:boolean){
  this.t=clamp(this.t+h/(calm?.12:this.want?1.25:1.0)*(this.want?1:-1),0,1);const next=this.next;
  if(!this.want)return;
  if(!next){this.gate=Math.min(1,this.gate+h/(calm?.12:OPEN));return}
  this.gate=Math.max(0,this.gate-h/(calm?.12:SHUT));if(this.gate||!next.ready)return;
  this.box.visible=false;for(const o of this.items.values())o.held=o.spin=0;
  this.build(this.tall,next.n);this.n=next.n;this.next=null;this.box.visible=true;this.stock(this.out);for(const o of this.items.values()){o.held=o.spin=o.slip=o.slipBy=o.tip=o.tipBy=0;o.pale.value=this.faded(o)}
  this.speed=0;next.opened();
 }
 /** 서랍이 a(m/s²)로 빨라질 때 물건이 뒤처졌다가 용수철처럼 돌아온다 */
 private jolt(a:number,h:number){
  // 깊은 서랍은 같은 시간에 더 멀리 가므로 그만큼 덜 밀리게 한다
  a*=Math.sqrt(CELL*2/this.deep);
  for(const o of this.items.values()){
   const [f,g,soft,lean]=SWAY[o.id],k=(f*2*Math.PI)**2,q=(g*2*Math.PI)**2;
   o.slipBy+=(-a*.28-k*o.slip-2*soft*Math.sqrt(k)*o.slipBy)*h;o.slip+=o.slipBy*h;
   o.tipBy+=(-a*3.8*lean-q*o.tip-2*soft*Math.sqrt(q)*o.tipBy)*h;o.tip+=o.tipBy*h;
  }
 }
 private toss(g:T.Object3D){g.traverse(q=>{if(q instanceof T.Mesh||q instanceof T.Points){if([this.wood,this.boards,this.felt,this.brass].includes(q.material as T.Material))q.geometry.dispose();else this.things.toss(q)}})}
 private empty(){this.finish();for(const p of this.pages)if(p){this.toss(p.box);p.box.removeFromParent()}this.pages=[]}
}
