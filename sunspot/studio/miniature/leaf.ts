import * as T from 'three';
import {G,ROOM_LIGHT} from '../../src/gfx/soft';

// Study.blend의 잎과 꽃잎은 모두 가로 5점, 줄기에서 끝까지 9점인 격자다. 줄기와 화분은 점의 수가 다르다.
const COLS=5,ROWS=9,GRID=COLS*ROWS;
// 줄기는 점이 91, 112, 252개이고 꽃술은 84개다. 같은 색을 쓰는 액자 그림과 화분은 원래대로 그린다
const STEM=new Set([91,112,252]),HEART=84;
// 다시 나눈 격자
const NU=8,NV=16;
/** 잎에 쓰는 재질과 앞면 색(선형) */
export const GREEN:Record<string,readonly [number,number,number]>={
 Bay:[.075,.150,.036],Olive:[.185,.245,.050],Jade:[.050,.132,.050],Fern:[.130,.205,.042],
};
/** 꽃잎과 꽃술에 쓰는 재질 */
export const PETAL=new Set(['Ivory','Pollen','Toast']);
/** 잎을 지나온 햇빛의 세기 */
const THROUGH=.27;

const smooth=T.MathUtils.smoothstep;
/** 잎의 반너비: 줄기 쪽은 둥글고 끝은 뾰족하다 */
const outline=(v:number)=>Math.pow(Math.sin(Math.PI*Math.pow(v,.74)),.82)*(1-.34*smooth(v,.62,1));

/** 이어진 점끼리 묶는다. find 는 묶음의 첫 점, size 는 첫 점마다의 점 수, last 는 마지막 점 */
function pieces(index:ArrayLike<number>,count:number){
 const p=Array.from({length:count},(_,i)=>i);
 const find=(a:number)=>{while(p[a]!==a){p[a]=p[p[a]];a=p[a]}return a};
 for(let i=0;i<index.length;i+=3)for(const k of [1,2]){
  const a=find(index[i]),b=find(index[i+k]);
  if(a!==b)p[Math.max(a,b)]=Math.min(a,b);
 }
 const size=new Map<number,number>(),last=new Map<number,number>();
 for(let i=0;i<count;i++){const r=find(i);size.set(r,(size.get(r)??0)+1);last.set(r,i)}
 return {find,size,last};
}

/** 각진 잎을 매끈하게 다시 나누고, 잎마다 자리(가로 -1~1, 세로 0~1), 난수, 종류(-1 식물이 아닌 것, 0 줄기, 1 잎, 1.0625 고사리의 작은 잎, 1.25 둥근 잎, 2 꽃잎, 3 꽃술, 4 흙 화분, 5 흙)를 단다. */
export function growLeaves(old:T.BufferGeometry,petal:boolean){
 const pos=old.attributes.position,col=old.attributes.color,nor=old.attributes.normal,index=old.index!.array;
 const {find,size,last}=pieces(index,pos.count);
 // 격자로 읽으려면 한 잎의 점이 차례로 이어져 있어야 한다. 방을 다시 구워 순서가 바뀌면 여기서 알린다
 for(const [first,n] of size)if(n===GRID&&last.get(first)!==first+GRID-1)throw new Error('잎의 점 순서가 격자와 다릅니다.');
 const P:number[]=[],N:number[]=[],C:number[]=[],L:number[]=[],I:number[]=[];
 const map=new Map<number,number>();
 // 줄기, 꽃술, 화분, 액자 그림은 그대로 옮긴다
 for(let i=0;i<pos.count;i++){
  const n=size.get(find(i))!;
  if(n===GRID)continue;
  map.set(i,P.length/3);
  P.push(pos.getX(i),pos.getY(i),pos.getZ(i));N.push(nor.getX(i),nor.getY(i),nor.getZ(i));
  C.push(col.getX(i),col.getY(i),col.getZ(i));
  L.push(0,0,0,!petal&&STEM.has(n)?0:petal&&n===HEART?3:-1);
 }
 for(let i=0;i<index.length;i+=3)if(map.has(index[i]))I.push(map.get(index[i])!,map.get(index[i+1])!,map.get(index[i+2])!);

 const v3=()=>new T.Vector3();
 /** 격자 값을 세로로는 매끈하게(Catmull-Rom), 가로로는 곧게 잇는다 */
 const at=(src:T.BufferAttribute|T.InterleavedBufferAttribute,first:number,c:number,v:number,out:T.Vector3)=>{
  const y=v*(ROWS-1),r=Math.min(ROWS-2,Math.floor(y)),t=y-r;
  const c0=Math.min(COLS-2,Math.floor(c)),f=c-c0;
  const w=[-.5*t+t*t-.5*t*t*t,1-2.5*t*t+1.5*t*t*t,.5*t+2*t*t-1.5*t*t*t,-.5*t*t+.5*t*t*t];
  out.set(0,0,0);
  for(let k=0;k<4;k++)for(const [cc,g] of [[c0,1-f],[c0+1,f]]){
   const i=first+T.MathUtils.clamp(r+k-1,0,ROWS-1)*COLS+cc,s=w[k]*g;
   out.x+=src.getX(i)*s;out.y+=src.getY(i)*s;out.z+=src.getZ(i)*s;
  }
  return out;
 };
 const mid=v3(),edge=v3(),up=v3(),p=v3(),c=v3(),a=v3(),b=v3();
 for(const [first,n] of size){
  if(n!==GRID)continue;
  // 같은 잎은 켤 때마다 같은 모양이어야 하므로 자리에서 난수를 만든다
  const seed=Math.abs(Math.sin(pos.getX(first)*127.1+pos.getY(first)*311.7+pos.getZ(first)*74.7)*43758.5)%1;
  let wide=0;
  for(let r=0;r<ROWS;r++)wide=Math.max(wide,a.fromBufferAttribute(pos,first+r*COLS).distanceTo(b.fromBufferAttribute(pos,first+r*COLS+COLS-1))/2);
  const base=P.length/3;
  for(let j=0;j<=NV;j++)for(let i=0;i<=NU;i++){
   const v=j/NV,u=i/NU*2-1;
   if(petal)at(pos,first,(u+1)*2,v,p);
   else{
    // 가운데 맥은 그대로 두고, 옆으로 뻗는 쪽만 진짜 잎의 외곽선을 따른다
    at(pos,first,2,v,mid);
    const vv=T.MathUtils.clamp(v,.14,.86);
    at(pos,first,u<0?0:4,vv,edge).sub(at(pos,first,2,vv,a));
    const half=wide*outline(v);
    p.copy(mid).addScaledVector(edge.normalize(),half*Math.abs(u));
    at(nor,first,2,vv,up).normalize();
    // 맥을 따라 살짝 접히고, 가장자리는 물결친다
    const wave=Math.sin(v*(9+5*seed)+seed*40+(u<0?1.7:0));
    p.addScaledVector(up,wide*u*u*(.05+.11*wave*smooth(v,.05,.4))*(1-.5*v));
   }
   at(col,first,(u+1)*2,v,c);
   P.push(p.x,p.y,p.z);N.push(0,0,0);C.push(Math.max(0,c.x),Math.max(0,c.y),Math.max(0,c.z));L.push(u,v,seed,petal?2:1);
   if(i<NU&&j<NV){const k=base+j*(NU+1)+i;I.push(k,k+1,k+NU+2,k,k+NU+2,k+NU+1)}
  }
  // 면 방향
  const at3=(k:number,o:T.Vector3)=>o.set(P[k*3],P[k*3+1],P[k*3+2]);
  for(let q=I.length-NU*NV*6;q<I.length;q+=3){
   const [x,y,z]=[I[q],I[q+1],I[q+2]];
   at3(x,p);at3(y,a).sub(p);at3(z,b).sub(p);a.cross(b);
   for(const k of [x,y,z]){N[k*3]+=a.x;N[k*3+1]+=a.y;N[k*3+2]+=a.z}
  }
  // 원래 앞면과 같은 쪽을 보게 한다
  at(nor,first,2,.5,up);
  const m=base+(NV/2)*(NU+1)+NU/2,flip=N[m*3]*up.x+N[m*3+1]*up.y+N[m*3+2]*up.z<0?-1:1;
  for(let k=base;k<P.length/3;k++){
   a.set(N[k*3],N[k*3+1],N[k*3+2]).multiplyScalar(flip);
   if(a.lengthSq()<1e-20)a.copy(up);
   a.normalize();N[k*3]=a.x;N[k*3+1]=a.y;N[k*3+2]=a.z;
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(P,3));
 g.setAttribute('normal',new T.Float32BufferAttribute(N,3));
 g.setAttribute('color',new T.Float32BufferAttribute(C,3));
 g.setAttribute('leaf',new T.Float32BufferAttribute(L,4));
 g.setIndex(I);
 old.dispose();
 return g;
}

const swap=(src:string,from:string,to:string)=>{
 if(!src.includes(from))throw new Error(`셰이더 치환 실패: ${from}`);
 return src.replace(from,()=>to);
};

const NOISE=/* glsl */`
float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise2(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+vec2(1.,1.)),f.x),f.y);
}
`;

/** 잎맥 네 벌을 켤 때 한 번 그려 둔다: r 굵은 맥, g 그물맥, b 높이. 멀리서는 밉맵이 고르게 흐려 준다 */
export const KINDS_OF_VEIN=4;
export function drawVeins(renderer:T.WebGLRenderer){
 const rt=new T.WebGLRenderTarget(256*KINDS_OF_VEIN,1024,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,depthBuffer:false});
 rt.texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:NOISE+/* glsl */`
varying vec2 vUv;
float line(float d,float w){return 1.-smoothstep(w*.35,w,abs(d));}
void main(){
 float k=floor(vUv.x*${KINDS_OF_VEIN}.),id=k*.37+.13;
 vec2 l=vec2(fract(vUv.x*${KINDS_OF_VEIN}.)*2.-1.,vUv.y);
 float x=abs(l.x),side=step(0.,l.x)*.5;
 // 맥은 자로 그은 듯 곧지 않다
 float shake=(noise2(l*vec2(4.,9.)+k*17.)-.5);
 float mid=line(l.x+shake*.02,.060*(1.-.72*l.y)+.012);
 // 옆맥은 가운데 맥에서 비스듬히 나와 끝 쪽으로 휜다
 float n=6.+mod(k,3.),s=(l.y-x*.17-x*x*.11+shake*.012)*n+side+id;
 float ribs=line((fract(s)-.5)/n,.0105*(1.-.6*x))*(1.-smoothstep(.80,1.,x))*smoothstep(.02,.1,l.y);
 vec2 q=vec2(l.x*8.,l.y*20.)+k*31.;
 float net=1.-smoothstep(0.,.17,abs(noise2(q)-.5)+abs(noise2(q*1.9+7.)-.5)*.6);
 float thick=max(mid,ribs*.75),cloud=noise2(l*vec2(5.,11.)+k*9.);
 gl_FragColor=vec4(thick,net,clamp(.72-thick*.55-net*.10+(cloud-.5)*.35,0.,1.),1.);
}`});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat),scene=new T.Scene();quad.frustumCulled=false;scene.add(quad);
 const old=renderer.getRenderTarget();
 renderer.setRenderTarget(rt);renderer.render(scene,new T.Camera());renderer.setRenderTarget(old);
 mat.dispose();quad.geometry.dispose();
 return rt.texture;
}

/** 구운 빛 위에 잎맥, 얼룩, 윤기, 비쳐 드는 햇빛을 더하는 재질 */
export function leafMaterial(short:string,baked:T.Color,range:number,gate:string,lights:string,env:T.Texture,veins:T.Texture){
 const petal=PETAL.has(short),tone=GREEN[short],earth=short==='Clay';
 const mat=new T.MeshStandardMaterial({
  color:0xffffff,vertexColors:true,side:T.DoubleSide,
  roughness:earth?.95:petal?.75:.54,metalness:0,envMap:env,envMapIntensity:petal?.2:.30,
 });
 const face=petal||earth?baked.clone():new T.Color().setRGB(tone[0],tone[1],tone[2]);
 // 서랍의 모형이 같은 색을 쓴다
 mat.userData.tone=face;
 mat.onBeforeCompile=shader=>{
  shader.uniforms.uSunDir=G.uSunDir;shader.uniforms.uWeather=G.uWeather;
  shader.uniforms.uVein={value:veins};
  shader.uniforms.uBaked={value:baked.clone()};
  shader.uniforms.uFace={value:face};
  let v=swap(shader.vertexShader,'#include <common>','#include <common>\nattribute vec4 leaf;\nvarying vec4 vLeaf;\nvarying vec3 vLocal;\nvarying vec3 vWPos;');
  v=swap(v,'#include <project_vertex>','#include <project_vertex>\n\tvLeaf = leaf;\n\tvLocal = position;\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  shader.vertexShader=v;
  let f=swap(shader.fragmentShader,'#include <common>','#include <common>\nuniform vec3 uBaked, uFace;\nuniform sampler2D uVein;\nvarying vec4 vLeaf;\nvarying vec3 vLocal;\nvec3 leafThin;\nuniform vec3 uWeather;\n'+gate+ROOM_LIGHT+NOISE);
  f=swap(f,'#include <color_fragment>',/* glsl */`
   vec3 s = vColor.rgb;
   // 구운 색에서 재질의 색을 나누면 그 자리에 닿는 빛만 남는다
   vec3 lit = s * s * ${range.toFixed(1)} / max( uBaked, vec3( .012 ) ) * roomLight( vWPos, uWeather );
   vec2 vein = vec2( 0. );
   vec3 tone = uFace;
   float rnd = vLeaf.z, isLeaf = step( .5, vLeaf.w ) * step( vLeaf.w, 1.5 ), isPetal = step( 1.5, vLeaf.w ) * step( vLeaf.w, 2.5 );
   float cloud = noise2( vLeaf.xy * vec2( 2.2, 4.5 ) + rnd * 57. ) * .65 + noise2( vLeaf.xy * vec2( 6., 13. ) + rnd * 91. ) * .35;
   vec2 dent = vec2( 0. ), cell = vec2( ( floor( rnd * ${KINDS_OF_VEIN}. ) + clamp( vLeaf.x * .5 + .5, .008, .992 ) ) / ${KINDS_OF_VEIN}., vLeaf.y );
   if ( vLeaf.w > 3.5 && vLeaf.w < 4.5 ) {
    // 구운 흙: 물때와 소금기가 허옇게 배고, 잔 알갱이가 보인다
    vec3 q = vLocal * 60.;
    float stain = noise2( q.xy + q.z ) * .6 + noise2( q.xy * 2.7 - q.z * 2. + 4. ) * .4, grit = noise2( vec2( atan( vLocal.z + .522, vLocal.x + .483 ) * 46., vLocal.y * 1100. ) );
    float salt = smoothstep( .50, .78, stain + .22 * ( 1. - smoothstep( .118, .150, vLocal.y ) ) );
    tone = uBaked * ( .72 + .34 * stain + .26 * grit );
    tone = mix( tone, vec3( .56, .40, .29 ), salt * .42 );
    tone = mix( tone, tone * vec3( .62, .60, .60 ), ( 1. - smoothstep( .30, .58, stain ) ) * .35 );
   } else if ( vLeaf.w > 4.5 ) {
    // 화분 흙: 짙은 부엽토에 마른 조각이 섞인다
    float bit = noise2( vLocal.xz * 900. ), lump = noise2( vLocal.xz * 330. + 7. );
    tone = mix( vec3( .030, .017, .010 ), vec3( .105, .062, .034 ), lump * .7 + bit * .3 ) * ( .55 + .8 * bit );
    tone = mix( tone, vec3( .30, .21, .13 ), smoothstep( .84, .92, noise2( vLocal.zx * 620. + 3. ) ) * .8 );
   } else if ( vLeaf.w > 1.1 && vLeaf.w < 1.5 ) {
    // 둥근 잎: 잎자루가 붙은 연한 점에서 맥이 사방으로 뻗는다
    float h = 2. * vLeaf.y - 1.;
    vec2 p = vec2( vLeaf.x * sqrt( max( 0., 1. - h * h ) ), h + .22 );
    float r = length( p ), ray = abs( fract( atan( p.x, p.y ) / 6.2832 * 9. + .5 ) - .5 ) / 9. * 6.2832 * r;
    vein.x = ( 1. - smoothstep( .008, .035, ray ) ) * ( 1. - smoothstep( .35, .95, r ) ) * .55;
    float dot0 = 1. - smoothstep( .035, .085, r );
    tone *= mix( vec3( .62, .78, .72 ), vec3( 1.30, 1.22, .90 ), rnd ) * ( .74 + .52 * cloud );
    tone = mix( tone, tone * vec3( 1.6, 1.4, 1.2 ) + vec3( .02, .03, .01 ), max( vein.x * .6, dot0 ) );
    tone *= 1. + .25 * smoothstep( .90, 1., max( abs( vLeaf.x ), abs( h ) ) );
   } else if ( vLeaf.w > 1.03 && vLeaf.w < 1.1 ) {
    // 고사리: 가운데 맥이 옅고, 줄기 끝의 어린잎일수록 밝은 연두다
    vein.x = ( 1. - smoothstep( .05, .22, abs( vLeaf.x ) ) ) * ( 1. - .7 * vLeaf.y );
    tone *= mix( vec3( .50, .62, .52 ), vec3( 1.65, 1.62, 1.05 ), rnd ) * ( .84 + .32 * cloud );
    tone = mix( tone, tone * vec3( 1.5, 1.35, 1.1 ), vein.x * .55 );
    tone *= 1. - .18 * smoothstep( .55, 1., abs( vLeaf.x ) );
   } else if ( isLeaf > .5 ) {
    vec4 tex = texture2D( uVein, cell );
    vein = tex.rg;
    dent = vec2( texture2D( uVein, cell + vec2( .0016, 0. ) ).b, texture2D( uVein, cell + vec2( 0., .003 ) ).b ) - tex.b;
    // 잎마다 조금씩 다른 나이: 어린잎은 밝고 묵은잎은 짙다
    tone *= mix( vec3( .74, .80, .86 ), vec3( 1.30, 1.18, 1.0 ), rnd );
    tone *= .72 + .56 * cloud;
    tone = mix( tone, tone * vec3( 1.5, 1.32, 1.05 ) + vec3( .022, .026, .008 ), vein.x * .62 );
    tone *= 1. + .16 * vein.y;
    // 가장자리와 끝은 살짝 마르고, 몇몇 잎에만 잔 점이 있다
    float rim = smoothstep( .80, 1., abs( vLeaf.x ) ) * .55 + smoothstep( .90, 1., vLeaf.y ) * .6;
    tone = mix( tone, tone * vec3( 1.55, 1.05, .7 ), rim * ( .25 + .75 * hash2( vec2( rnd, 3. ) ) ) );
    float spot = smoothstep( .86, .94, noise2( vLeaf.xy * vec2( 7., 16. ) + rnd * 13. ) ) * step( .80, hash2( vec2( rnd, 9. ) ) );
    tone = mix( tone, vec3( .16, .085, .03 ), spot * .5 );
   } else if ( isPetal > .5 ) {
    float rib = noise2( vec2( vLeaf.x * 9. + rnd * 20., vLeaf.y * 1.6 ) );
    tone *= mix( vec3( .80, .74, .62 ), vec3( 1.06 ), smoothstep( .0, .55, vLeaf.y ) ) * ( .84 + .26 * rib );
   } else if ( vLeaf.w > 2.5 ) {
    // 꽃술의 잔 알갱이
    tone *= .62 + 1.25 * noise2( vLocal.xy * 1100. ) * noise2( vLocal.zy * 1100. + 5. );
   } else if ( vLeaf.w > -.5 ) {
    // 줄기: 자리에 따라 조금씩 다른 색
    tone *= .78 + .44 * noise2( vec2( vLocal.x + vLocal.z, vLocal.y * .35 ) * 160. );
   } else {
    tone = uBaked;
   }
   diffuseColor.rgb = tone;
   // 얇은 잎을 지나온 빛은 노란 초록이고, 굵은 맥은 막는다
   leafThin = ( tone * vec3( 2.1, 2.5, .9 ) + vec3( .015, .03, .0 ) ) * ( 1. - .55 * vein.x ) * isLeaf + tone * .6 * isPetal;
  `);
  f=swap(f,'#include <normal_fragment_maps>',/* glsl */`#include <normal_fragment_maps>
   vec3 smoothN = normal;
   if ( vLeaf.w > 3.5 ) {
    // 흙의 우둘투둘한 면
    float k = vLeaf.w > 4.5 ? 520. : 240.;
    vec3 e = vec3( noise2( vLocal.xy * k + vLocal.z * k ), noise2( vLocal.yz * k + 5. ), noise2( vLocal.zx * k + 9. ) ) - .5;
    normal = normalize( normal + ( viewMatrix * vec4( e, 0. ) ).xyz * ( vLeaf.w > 4.5 ? 1.1 : .30 ) );
   } else if ( vLeaf.w > .5 && vLeaf.w < 1.03 ) {
    // 잎의 가로와 세로 방향을 구해, 그림에서 읽은 높이 차이만큼 면을 기울인다
    vec3 dx = dFdx( - vViewPosition ), dy = dFdy( - vViewPosition );
    vec2 a = dFdx( vLeaf.xy ), b = dFdy( vLeaf.xy );
    float turn = a.x * b.y - a.y * b.x;
    if ( abs( turn ) > 1e-12 ) {
     vec3 along = normalize( ( dx * b.y - dy * a.y ) * sign( turn ) ), up = normalize( ( dy * a.x - dx * b.x ) * sign( turn ) );
     normal = normalize( normal - ( along * dent.x + up * dent.y ) * 2.2 );
    }
   }`);
  f=swap(f,'#include <lights_physical_pars_fragment>',/* glsl */`#include <lights_physical_pars_fragment>
   // 해의 확산광은 이미 구워 두었다. 여기서는 윤기와, 뒤에서 비쳐 드는 빛만 더한다
   void RE_Direct_Leaf( const in IncidentLight sun, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r ) {
    vec3 keep = r.directDiffuse;
    ReflectedLight old = r;
    RE_Direct_Physical( sun, p, n, v, cn, m, r );
    if ( vLeaf.w < -.5 || vLeaf.w > 3.5 ) { r = old; return; }
    r.directDiffuse = keep + sun.color * saturate( dot( - n, sun.direction ) ) * leafThin * ${(THROUGH/Math.PI).toFixed(4)};
   }
   #undef RE_Direct
   #define RE_Direct RE_Direct_Leaf`);
  f=swap(f,'#include <lights_fragment_begin>',lights);
  f=swap(f,'#include <lights_fragment_maps>',/* glsl */`
   // 구운 빛은 매끈한 면의 것이므로, 잎맥의 굴곡만큼 위쪽 빛을 더하고 던다
   vec3 upView = ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz;
   float bend = clamp( 1. + 1.3 * dot( normal - smoothN, upView ), .6, 1.4 );
   irradiance += lit * PI * bend;
   #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * smoothstep( 0., .9, dot( lit, vec3( .333 ) ) ) * step( -.5, vLeaf.w ) * step( vLeaf.w, 3.5 );
   #endif
  `);
  shader.fragmentShader=f;
 };
 mat.customProgramCacheKey=()=>'mini-leaf';
 return mat;
}
