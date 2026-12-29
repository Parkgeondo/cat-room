import * as T from 'three';

/** 이보다 멀리서 보면 조리개를 닫아 모두 또렷하다 (closeup.ts의 near) */
const FROM=.12,FULL=.5;
/** 흐린 점이 퍼지는 가장 큰 반지름 (화면 높이에 견준 값) */
const WIDE=.026;
/** 초점 거리에서 이만큼 벗어나면 가장 흐리다. 1 - 초점 거리/점까지의 거리 */
const RANGE=.62;
/** 흐린 정도를 나누는 칸의 수: 초점 뒤쪽과 앞쪽 */
const BACK=16,FRONT=6;
/** 흐린 그림은 화면의 몇 분의 1로 만들지 */
const SMALL=2;
/** 초점이 따라가는 빠르기 (1/초). 렌즈를 돌리듯 조금 늦게 맞는다 */
const PULL=4.5;

const VERTEX='varying vec2 vUv;uniform float uDepth;void main(){vUv=uv;gl_Position=vec4(position.xy,uDepth,1.);}';

/** 초점에서 벗어난 정도(-1 앞, 0 초점, 1 뒤)만큼 흐려지는 자리까지의 거리. 렌즈처럼 앞쪽은 짧고 뒤쪽은 길다 */
export function reach(focus:number,off:number){const x=RANGE*Math.sqrt(Math.abs(off));return off<0?focus/(1+x):focus/(1-x)}

/**
 * 카메라 초점. 초점을 맞춘 거리에서 앞뒤로 멀어질수록 점점 더 흐려진다.
 * 다 그린 화면의 투명도 칸에 초점에서 벗어난 정도를 깊이로 골라 적고, 그 크기만큼 둥글게 번지게 한다.
 * 방 전체를 볼 때는 아무 일도 하지 않으므로 그리는 시간이 늘지 않는다.
 */
export class Lens{
 /** 지금 초점이 맞은 거리 (m). 0 이면 아직 맞추지 않았다 */
 focus=0;
 private small=[0,1].map(()=>new T.WebGLRenderTarget(4,4,{depthBuffer:false,type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter}));
 private full=new T.FramebufferTexture(4,4);
 private scene=new T.Scene();
 private eye=new T.Camera();
 private quad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 private size=new T.Vector2();
 private spot=new T.Vector3();
 private look=new T.Vector3();
 private write:T.ShaderMaterial;
 private behind:T.ShaderMaterial;
 private before:T.ShaderMaterial;
 private gather:T.ShaderMaterial;
 private fill:T.ShaderMaterial;
 private lay:T.ShaderMaterial;
 constructor(private renderer:T.WebGLRenderer){
  this.full.minFilter=this.full.magFilter=T.LinearFilter;
  const make=(fragmentShader:string,uniforms:Record<string,T.IUniform>={},more:T.ShaderMaterialParameters={})=>new T.ShaderMaterial({vertexShader:VERTEX,fragmentShader,uniforms:{uDepth:{value:0},...uniforms},depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false,...more});
  // 투명도 칸에만 적는다. .5 가 초점이고, 1 은 가장 뒤, 0 은 가장 앞이다
  const alpha={blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.OneFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor} as const;
  const value='uniform float uValue;void main(){gl_FragColor=vec4(0.,0.,0.,uValue);}';
  this.write=make(value,{uValue:{value:0}},alpha);
  this.behind=make(value,{uValue:{value:0}},{...alpha,depthTest:true,depthFunc:T.LessDepth});
  this.before=make(value,{uValue:{value:0}},{...alpha,depthTest:true,depthFunc:T.GreaterDepth});
  // 둘레의 점마다 제 흐림이 여기까지 번지는지 본다. 또렷한 호두의 털색은 번지지 않고, 뒤쪽 점은 앞의 또렷한 점을 덮지 못한다
  this.gather=make(`uniform sampler2D uMap;uniform vec2 uStep;varying vec2 vUv;
void main(){
 vec4 c=texture2D(uMap,vUv);float mine=c.a*2.-1.,own=abs(mine),front=0.,sum=1.;vec3 s=c.rgb;
 for(int i=1;i<40;i++){
  float k=float(i),r=sqrt(k/40.),a=k*2.39996;vec4 t=texture2D(uMap,vUv+vec2(cos(a),sin(a))*r*uStep);
  float off=t.a*2.-1.,wide=abs(off);if(off>mine)wide=min(wide,own);
  float w=smoothstep(r-.10,r+.06,wide),l=dot(t.rgb,vec3(.333));
  if(off<0.)front+=w;
  // 밝은 점을 조금 더 무겁게 섞어 빛망울을 살린다
  w*=.35+l*l*1.6;s+=t.rgb*w;sum+=w;
 }
 gl_FragColor=vec4(s/sum,max(own,min(1.,front/14.)));}`,{uMap:{value:this.full},uStep:{value:new T.Vector2()}});
  // 듬성듬성 고른 점 사이를 메운다
  this.fill=make(`uniform sampler2D uMap;uniform vec2 uStep;varying vec2 vUv;
void main(){vec4 c=texture2D(uMap,vUv),s=c;float sum=1.;
 for(int i=0;i<8;i++){float a=float(i)*.7854+.4,r=i%2==0?.22:.11;vec4 t=texture2D(uMap,vUv+vec2(cos(a),sin(a))*r*c.a*uStep);float w=smoothstep(.0,.25,t.a);s+=t*w;sum+=w;}
 gl_FragColor=s/sum;}`,{uMap:{value:this.small[0].texture},uStep:{value:new T.Vector2()}});
  this.lay=make(`uniform sampler2D uMap,uFull;uniform float uMix;varying vec2 vUv;
void main(){vec4 c=texture2D(uMap,vUv);float own=abs(texture2D(uFull,vUv).a*2.-1.);
 float grit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 // 또렷한 점은 앞에서 번져 온 것만 덮는다
 float over=max(smoothstep(.015,.12,own),smoothstep(.10,.70,c.a)*step(own,.015));
 gl_FragColor=vec4(c.rgb+grit/255.,over*uMix);}`,{uMap:{value:this.small[1].texture},uFull:{value:this.full},uMix:{value:0}},
   {transparent:true,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor});
  this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.write);this.quad.frustumCulled=false;this.scene.add(this.quad);
 }
 private pass(m:T.ShaderMaterial,to:T.WebGLRenderTarget|null){this.quad.material=m;this.renderer.setRenderTarget(to);this.renderer.render(this.scene,this.eye)}
 /** 화면을 다 그린 바로 뒤에 부른다. at 은 초점을 맞출 곳, near 는 다가간 정도 */
 draw(cam:T.PerspectiveCamera,at:T.Vector3,near:number,dt:number){
  const open=T.MathUtils.smoothstep(near,FROM,FULL);
  if(open<=0){this.focus=0;return false}
  const r=this.renderer,size=r.getDrawingBufferSize(this.size),w=Math.max(2,Math.round(size.x/SMALL)),h=Math.max(2,Math.round(size.y/SMALL));
  if(this.full.image.width!==size.x||this.full.image.height!==size.y){
   this.full.dispose();this.full.image.width=size.x;this.full.image.height=size.y;this.full.needsUpdate=true;
   for(const t of this.small)t.setSize(w,h);
  }
  cam.getWorldDirection(this.look);
  const far=Math.max(cam.near*2,this.spot.copy(at).sub(cam.position).dot(this.look));
  this.focus=this.focus?this.focus+(far-this.focus)*(1-Math.exp(-PULL*dt)):far;
  const depth=(d:number)=>this.spot.copy(cam.position).addScaledVector(this.look,d).project(cam).z;
  const old=r.autoClear,shadow=r.shadowMap.autoUpdate;r.autoClear=false;r.shadowMap.autoUpdate=false;
  this.write.uniforms.uValue.value=.5;this.pass(this.write,null);
  for(const [m,n,s] of [[this.behind,BACK,1],[this.before,FRONT,-1]] as const)for(let k=1;k<n;k++){
   // 초점 가까이는 촘촘히 나눠, 흐려지기 시작하는 경계가 보이지 않게 한다
   const off=(v:number)=>s*(v/n)**1.7;
   m.uniforms.uDepth.value=depth(reach(this.focus,off(k)));m.uniforms.uValue.value=.5+.5*off(k+.5);this.pass(m,null);
  }
  r.copyFramebufferToTexture(this.full);
  const wide=WIDE*open;
  this.gather.uniforms.uStep.value.set(wide*h/w,wide);this.pass(this.gather,this.small[0]);
  this.fill.uniforms.uStep.value.set(wide*h/w,wide);this.pass(this.fill,this.small[1]);
  this.lay.uniforms.uMix.value=Math.min(1,open*3);this.pass(this.lay,null);
  this.write.uniforms.uValue.value=1;this.pass(this.write,null);
  r.autoClear=old;r.shadowMap.autoUpdate=shadow;
  return true;
 }
}
