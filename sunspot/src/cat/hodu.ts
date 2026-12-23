import * as T from 'three';
import type {ModelCat} from './modelCat';
export const shapeNames=['HeadSize','Cheeks','EyeSize','EarSize','BodySize'] as const;
export const shapeLabels=['머리 크기','볼살','눈 크기','귀 크기','체형'];
export const newShape=()=>shapeNames.map(()=>0);
export const storage='sunspot:hodu:v1';
export function readAppearance(){
 const values=newShape();
 try{
  const data=new URLSearchParams(location.hash.slice(1)).get('shape')||localStorage.getItem(storage);
  if(data)data.split(',').forEach((s,i)=>{if(i<values.length&&Number.isFinite(+s))values[i]=T.MathUtils.clamp(+s,-1,1)});
 }catch{}
 return values;
}

// 본체의 UV와 관절 가중치, 셰이프 키를 복사해 외곽을 따라 움직이는 짧은 솜털을 만든다.
function shortCoat(mesh:T.SkinnedMesh,m:T.MeshLambertMaterial){
 const src=mesh.geometry,attr=src.attributes,ids:number[]=[],xyz:number[]=[];
 const n=new T.Vector3(),p=new T.Vector3(),d=new T.Vector3(),side=new T.Vector3(),v=new T.Vector3();
 let seed=801;
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let i=0;i<attr.position.count;i++){
  p.fromBufferAttribute(attr.position,i);n.fromBufferAttribute(attr.normal,i).normalize();
  const x=Math.abs(p.x),face=p.y>.272&&p.z>.177;
  if(p.y<.027||(face&&p.z>.244&&x<.047&&p.y<.354)||rnd()>(face?.82:.5))continue;
  const ear=face&&p.y>.352;
  if(face)d.set(14*p.x,ear?1:(p.y-.323)*30,-.95);
  else if(p.z<-.164)d.set(.12,-.68,-1);
  else if(p.y<.14)d.set(.05,-1,-.3);
  else d.set(.22*p.x,-.65,p.z>.136?-.24:-1);
  d.add(v.set(rnd()-.5,rnd()-.5,rnd()-.5).multiplyScalar(.48));
  d.addScaledVector(n,-d.dot(n)).normalize();
  side.crossVectors(d,n).normalize().multiplyScalar((face?.00038:.00054)*(.68+rnd()*.81));
  const len=(ear?.0026:face?.0049:.0073)*(.4+rnd()*.85);
  p.addScaledVector(n,-.00034);
  v.copy(p).add(side);xyz.push(v.x,v.y,v.z);
  v.copy(p).sub(side);xyz.push(v.x,v.y,v.z);
  v.copy(p).addScaledVector(d,len).addScaledVector(n,len*(.21+rnd()*.39));
  xyz.push(v.x,v.y,v.z);ids.push(i,i,i);
 }
 function copy(a:T.BufferAttribute|T.InterleavedBufferAttribute){
  const out=new Float32Array(ids.length*a.itemSize);
  for(let j=0;j<ids.length;j++)for(let k=0;k<a.itemSize;k++)out[j*a.itemSize+k]=a.getComponent(ids[j],k);
  return new T.BufferAttribute(out,a.itemSize);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 for(const name of ['normal','skinIndex','skinWeight','uv'])g.setAttribute(name,copy(attr[name]));
 g.morphTargetsRelative=true;g.morphAttributes.position=src.morphAttributes.position!.map(copy);
 const down=new T.MeshLambertMaterial({map:m.map,color:m.color,side:T.DoubleSide});
 down.userData=m.userData;
 down.onBeforeCompile=(shader,r)=>{
  m.onBeforeCompile(shader,r);
  shader.fragmentShader=shader.fragmentShader.replace('vec3 sN = normalize( normal );',`
   vec3 sN=normalize(vNormal);
   float facing=dot(sN,normalize(vViewPosition));
   if(facing>.48||facing<-.36)discard;
  `);
 };
 down.customProgramCacheKey=()=>m.customProgramCacheKey()+'-tufts';
 const fur=new T.SkinnedMesh(g,down);
 fur.frustumCulled=false;fur.receiveShadow=true;fur.name='Hodu_Down';
 fur.bind(mesh.skeleton,mesh.bindMatrix);fur.morphTargetInfluences=mesh.morphTargetInfluences;
 mesh.add(fur);
}

function fur(m:T.MeshLambertMaterial,guest:boolean){
 const base=m.onBeforeCompile;
 m.userData.uRim.value=.18;
 m.customProgramCacheKey=()=>guest?'hodu-guest':'hodu-fur';
 m.onBeforeCompile=(shader,r)=>{
  base.call(m,shader,r);
  shader.vertexShader='varying vec3 vHodu;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHodu=position*1000.;');
  shader.fragmentShader='varying vec3 vHodu;\n'+shader.fragmentShader.replace('vec3 col = alb * Lt;',`
   vec3 p=vHodu;
   float face=smoothstep(244.,295.,p.y)*smoothstep(166.,226.,p.z);
   vec2 q=vec2(p.x,p.y-315.);
   vec2 hair=mix(vec2(p.y+.26*p.x+.19*p.z,p.z-.6*p.y),vec2(atan(q.y,q.x)*37.,length(q)-.35*p.z),face);
   float fibers=vnoise(hair*vec2(2.12,.34))+.55*vnoise(hair*vec2(4.07,.69));
   float orange=smoothstep(.025,.26,alb.r-alb.b);
   ${guest?'':`alb=pow(max(alb,vec3(.00005)),vec3(.86,.84,.83))*vec3(1.15,1.09,1.02);
   alb+=vec3(.066,.035,.012)*orange;
   float pale=smoothstep(.29,.72,alb.b);
   alb=mix(alb,alb*vec3(1.06,1.,.98),pale);
   float muzzle=length(vec2((abs(p.x)-15.)/20.,(p.y-293.)/14.));
   alb=mix(alb,vec3(1.,.84,.64),.39*(1.-smoothstep(.28,1.16,muzzle))*smoothstep(263.,278.,p.z));
   float lip=abs(p.y-287.6+1.65*sin(min(abs(p.x),17.)*.185));
   float crease=(1.-smoothstep(.33,1.22,lip))*(1.-smoothstep(11.,19.,abs(p.x)))*smoothstep(263.,271.,p.z);
   float cupid=(1.-smoothstep(.20,.94,abs(p.x)))*smoothstep(287.,289.,p.y)*(1.-smoothstep(296.,302.,p.y))*smoothstep(269.,274.,p.z);
   alb=mix(alb,vec3(.089,.027,.014),max(crease*.88,cupid*.62));
   float nose=length(vec2(p.x/8.5,(p.y-305.)/5.8));
   alb=mix(alb,alb*vec3(1.14,.88,.93)+vec3(.15,.025,.031),.75*(1.-smoothstep(.45,1.12,nose))*smoothstep(277.,283.,p.z));`}
   alb*=.902+.127*fibers;
   float glow=pow(1.-saturate(dot(sN,normalize(vViewPosition))),2.);
   vec3 col=alb*Lt*(.94+.115*dot(wN,normalize(vec3(-.6,.55,.68))))+glow*sqrt(alb)*vec3(.21,.16,.11);
  `);
 };
}
function eyes(m:T.MeshLambertMaterial,closed:{value:number}){
 const base=m.onBeforeCompile;
 const iris=m.name==='CAT_Eye';
 if(iris){
  Object.assign(m.defines!,{PUPIL_W0:'0.025',PUPIL_W1:'0.112',PUPIL_H0:'0.092',PUPIL_H1:'0.116'});
  m.userData.uIrisDepth.value=.021;
 }
 m.customProgramCacheKey=()=>iris?'hodu-iris':'hodu-glass';
 m.onBeforeCompile=(shader,r)=>{
  base.call(m,shader,r);
  shader.uniforms.uClose=closed;
  let f='uniform float uClose;\n'+shader.fragmentShader;
  if(iris)f=f.replace('vec2 d = eUv - ec;','vec2 d = eUv - ec; d.x += (ec.x < .5 ? .002 : -.002);').replace('float pf =',`
   float radial=length(d)/IRIS_R;
   float streak=sin(atan(d.y,d.x)*71.+radial*9.);
   float gleam=smoothstep(-.06,.12,d.y);
   vec3 green=vec3(.63,.80,.32)*dot(diffuseColor.rgb,vec3(.57,.32,.11))*1.94;
   diffuseColor.rgb=mix(diffuseColor.rgb,green,.64)*(.72+.32*gleam+.05*streak);
   diffuseColor.rgb*=1.-.65*smoothstep(.72,1.05,radial);
   float pf =`).replace('vec3( 0.012, 0.010, 0.010 )','vec3(.006,.006,.009)').replace('vec3 col = alb * Lt;', `vec3 col=alb*(.23+Lt*.84);
   vec2 glint=(vMapUv-vec2(vMapUv.x<.5?.25:.75,.5));
   col+=vec3(1.2)*(1.-smoothstep(.013,.022,length(glint-vec2(-.030,-.046))));
   col+=vec3(.34)*(1.-smoothstep(.005,.012,length(glint-vec2(.034,.036))));
   col*=1.-smoothstep(.6,.94,uClose);`);
  else f=f.replace('gl_FragColor = vec4( col, 1.0 );',`
   float dot2=saturate(dot(Rv, normalize(vec3(.40,-.34,1.))));
   col+=vec3(.62,.65,.60)*smoothstep(.991,.999,dot2);
   col=col*.35+vec3(.042,.058,.084)*smoothstep(.12,.81,Rv.y);
   gl_FragColor=vec4(col*(1.-smoothstep(.48,.87,uClose)),1.);`);
  shader.fragmentShader=f;
 };
}

export function animateHodu(model:ModelCat,guest=false,shape=readAppearance()){
 const closed={value:0};
 for(const mesh of model.meshes){
  const m=mesh.material as T.MeshLambertMaterial;
  if(m.name==='CAT_Fur'){fur(m,guest);shortCoat(mesh,m)}
  else if(m.name==='CAT_Eye'||m.name==='CAT_Cornea'){
   eyes(m,closed);mesh.castShadow=false;
  }else if(m.name==='Hodu_Whiskers'){
   mesh.castShadow=false;
   m.transparent=true;m.depthWrite=false;m.opacity=.66;m.side=T.DoubleSide;
  }
 }
 return (close:number,size:number,clock:number,smile=0,sit?:{weight(kind:'sit'|'loaf'):number}|null)=>{
  closed.value=close;
  model.setPupil(Math.max(.28,size+.18+.035*smile));
  for(const mesh of model.meshes){
   const k=mesh.morphTargetDictionary!,v=mesh.morphTargetInfluences!;
   for(let i=0;i<shapeNames.length;i++)v[k[shapeNames[i]]]=guest?[-.3,-.3,.12,.24,-.28][i]:shape[i];
   v[k.Blink]=close;
   v[k.Fold]=sit?T.MathUtils.smoothstep(sit.weight('loaf'),.44,1):0;
   v[k.Seated]=sit?T.MathUtils.smoothstep(sit.weight('sit'),.12,.97):0;
   v[k.Smiling]=smile;
   v[k.Breath]=.5+.5*Math.sin(clock*Math.PI*.9+(guest?2.2:0));
  }
 };
}

