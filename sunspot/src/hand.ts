import * as T from 'three';
import type {Petting} from './cat/petting';

/** 실제 손의 몇 배로 그릴지와, 머리에 닿는 손가락 안쪽의 자리 (손 모델 좌표, m) */
const SCALE=.80,PAD=new T.Vector3(-.004,.112,-.013);
const UP=new T.Vector3(0,1,0);
/** 테두리의 굵기 (화면 높이에 대한 비) */
const LINE=.0034;

const VERTEX=/* glsl */`
attribute vec3 bend;
uniform float uBend, uWide, uAspect;
varying float vAlong;
void main(){
 vAlong = position.y;
 vec4 seen = modelViewMatrix * vec4( position + bend * uBend, 1.0 );
 // 테두리는 조금 뒤에 두어 손 안쪽의 얕은 주름에는 그어지지 않게 한다
 if ( uWide > 0.0 ) seen.xyz += normalize( seen.xyz ) * .005;
 gl_Position = projectionMatrix * seen;
 // 화면에서 늘 같은 굵기가 되게 바깥으로 넓힌다
 vec2 n = ( projectionMatrix * modelViewMatrix * vec4( normal, 0.0 ) ).xy * vec2( uAspect, 1.0 );
 gl_Position.xy += n / max( length( n ), 1e-6 ) * uWide * gl_Position.w / vec2( uAspect, 1.0 );
}`;
const FRAGMENT=/* glsl */`
uniform vec4 uColor;
uniform float uShow;
varying float vAlong;
void main(){
 // 손목 아래로는 사라진다
 float a = uColor.a * uShow * smoothstep( -.085, -.015, vAlong );
 if ( a < .004 ) discard;
 gl_FragColor = vec4( uColor.rgb, a );
 #include <colorspace_fragment>
}`;

/**
 * 쓰다듬는 손. 테두리 선만 그려서 호두가 그대로 비쳐 보인다.
 * 손은 깊이를 지우고 그리므로, 깊이를 읽는 초점(lens.ts)까지 끝난 화면 위에 따로 얹어야 한다.
 */
export function createHand(){
 const el=document.getElementById('asset-hand')!;
 const bytes=Uint8Array.from(atob(el.textContent!.trim()),c=>c.charCodeAt(0));el.remove();
 const [points,corners]=new Uint32Array(bytes.buffer,0,2),geo=new T.BufferGeometry();
 const metre=(from:number)=>new T.BufferAttribute(Float32Array.from(new Int16Array(bytes.buffer,from,points*3),v=>v/1e5),3);
 geo.setAttribute('position',metre(8));geo.setAttribute('bend',metre(8+points*6));
 geo.setIndex(new T.BufferAttribute(new Uint16Array(bytes.buffer,8+points*12,corners),1));
 geo.setAttribute('normal',new T.BufferAttribute(new Int8Array(bytes.buffer,8+points*12+corners*2,points*3),3,true));
 const uBend={value:.3},uShow={value:0},uAspect={value:1},group=new T.Group(),wides:[{value:number},number][]=[];
 group.scale.setScalar(SCALE);group.visible=false;
 const part=(color:string,alpha:number,wide:number,order:number)=>{
  const uWide={value:0};wides.push([uWide,wide]);
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({vertexShader:VERTEX,fragmentShader:FRAGMENT,transparent:true,side:wide?T.BackSide:T.FrontSide,
   uniforms:{uBend,uShow,uAspect,uWide,uColor:{value:new T.Vector4(...new T.Color(color).toArray(),alpha)}}}));
  mesh.frustumCulled=false;mesh.renderOrder=order;group.add(mesh);return mesh;
 };
 // 안쪽을 먼저 그려 깊이만 남기면, 넓힌 뒷면은 손의 테두리와 손가락 사이에서만 보인다
 const inner=part('#fff4df',1,0,50);(inner.material as T.Material).colorWrite=false;
 inner.onBeforeRender=r=>r.clearDepth();
 part('#fff6e6',1,1,51);part('#5d3315',.34,1.75,52);
 const scene=new T.Scene();scene.add(group);
 const f=new T.Vector3(),x=new T.Vector3(),z=new T.Vector3(),m=new T.Matrix4(),tilt=new T.Quaternion(),was=new T.Vector3();
 let time=0;
 function move(pet:Petting,cam:T.PerspectiveCamera,dt:number){
  group.visible=pet.shown>.01;
  if(!group.visible){was.copy(pet.at);return}
  time+=dt;uShow.value=pet.shown;uAspect.value=cam.aspect;
  for(const [u,w] of wides)u.value=2*LINE*w;
  // 팔은 늘 화면의 오른쪽 위에서 뻗어 온다. 손등은 위와 화면 쪽을 보고, 머리의 기울기는 조금만 따라간다
  const e=cam.matrixWorld.elements;
  z.set(e[8],0,e[10]).normalize().multiplyScalar(.75).addScaledVector(UP,.80).addScaledVector(pet.out,.55).normalize();
  f.set(-e[0],0,-e[2]).normalize().multiplyScalar(.90).addScaledVector(UP,-.20);
  f.addScaledVector(z,-f.dot(z)).normalize();x.crossVectors(f,z);
  group.quaternion.setFromRotationMatrix(m.makeBasis(x,f,z)).multiply(tilt.setFromAxisAngle(x.set(1,0,0),-.22));
  group.position.copy(PAD).multiplyScalar(-SCALE).applyQuaternion(group.quaternion).add(pet.at);
  // 닿으면 손가락이 머리를 감싸고, 떼면 펴진다
  uBend.value=T.MathUtils.damp(uBend.value,.12+.5*pet.touch+.05*Math.sin(time*2.1),9,dt);
 }
 /** 다 그린 화면 위에 손을 얹는다 */
 function draw(renderer:T.WebGLRenderer,cam:T.PerspectiveCamera){
  if(!group.visible)return;
  const clear=renderer.autoClear,shadow=renderer.shadowMap.autoUpdate;renderer.autoClear=false;renderer.shadowMap.autoUpdate=false;
  renderer.render(scene,cam);renderer.autoClear=clear;renderer.shadowMap.autoUpdate=shadow;
 }
 return {move,draw};
}
