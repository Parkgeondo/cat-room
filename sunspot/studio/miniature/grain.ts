import * as T from 'three';

/** 결의 깊이. tile.py 의 볼록한 정도(나무 1, 천 1.6, 벽 1.6)에서, 그림으로 담던 때와 기울기가 같아지게 낮췄다 */
export const DEPTH={wood:.93,linen:1.32,plaster:1.08};

/**
 * 색 그림에서 결의 기울기(노멀)를 계산한다. 어두운 골은 낮고 밝은 곳은 높다. tile.py 와 같은 식이다.
 * 그림으로 담지 않아 앱을 열 때 받는 양이 준다. 색 그림은 sRGB 이고 반복되어야 한다.
 */
export function carve(renderer:T.WebGLRenderer,jobs:[T.Texture,number][]){
 const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{uMap:{value:null},uDepth:{value:1}},
  vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:/* glsl */`
uniform sampler2D uMap;uniform float uDepth;
// 색의 평균이 선형 .5 라서 두 배 하면 1 을 중심으로 한 높이가 된다
float high(ivec2 p){ivec2 s=textureSize(uMap,0);return dot(texelFetch(uMap,(p+s)%s,0).rgb,vec3(.6667));}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 vec2 g=vec2(high(p+ivec2(1,0))-high(p-ivec2(1,0)),high(p+ivec2(0,1))-high(p-ivec2(0,1)));
 gl_FragColor=vec4(normalize(vec3(-g*uDepth,1.))*.5+.5,1.);
}`});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat),scene=new T.Scene(),eye=new T.Camera();quad.frustumCulled=false;scene.add(quad);
 const old=renderer.getRenderTarget();
 const out=jobs.map(([map,depth])=>{
  const {width,height}=map.image as {width:number;height:number};
  const rt=new T.WebGLRenderTarget(width,height,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,anisotropy:map.anisotropy,depthBuffer:false});
  rt.texture.channel=map.channel;
  mat.uniforms.uMap.value=map;mat.uniforms.uDepth.value=depth;
  renderer.setRenderTarget(rt);renderer.render(scene,eye);
  return rt.texture;
 });
 renderer.setRenderTarget(old);mat.dispose();quad.geometry.dispose();
 return out;
}
