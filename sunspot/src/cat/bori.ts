import * as T from 'three';
import type {ModelCat} from './modelCat';

// 변형 전 머리 좌표를 사용해 표정과 무늬가 회전하는 얼굴에 붙어 있게 한다.
export function animateBori(model:ModelCat){
 const blink={value:0},pupil={value:.42};
 const lids:T.SkinnedMesh[]=[];
 for(const mesh of model.meshes){
  const mat=mesh.material as T.MeshLambertMaterial;
  if(mat.name==='Olive'){
   lids.push(mesh);
   const iris=new T.MeshBasicMaterial({side:T.DoubleSide});
   mesh.material=iris;
   mesh.castShadow=false;
   iris.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{blink,pupil});
    shader.vertexShader='varying vec3 rest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrest=position*1000.;');
    shader.fragmentShader='varying vec3 rest; uniform float blink,pupil;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
     vec2 p=vec2(abs(rest.x)-26.,rest.y-332.7);
     float u=p.x/15.4;
     float v=(p.y-1.85*u)/pow(max(.0001,1.-u*u),.6);
     float edge=max(abs(u),abs(v/(v>0.?12.9:10.9)));
     p.x=(p.x+.85)*sign(rest.x);
     p.y=p.y*(1.-blink*.9)-.6;
     float r=length(p/vec2(13.7,12.9));
     float a=atan(p.y,p.x);
     vec3 c=mix(vec3(.55,.57,.16),vec3(.088,.126,.055),smoothstep(-9.,7.,p.y));
     c*=.94+.09*sin(a*64.+sin(11.*a)*5.+r*8.)+.064*sin(143.*a-9.*r);
     c*=1.-.68*smoothstep(.69,1.,r);
     c=mix(c,vec3(.013,.012,.01),smoothstep(.91,1.,r));
     float d=length(p/vec2(4.8+pupil*5.8,10.35));
     c=mix(vec3(.005,.004,.008),c,smoothstep(.94,1.03,d));
     c+=vec3(.069,.084,.11)*smoothstep(1.,9.,p.y);
     c=mix(c,vec3(1.65),1.-smoothstep(1.72,2.22,length(p-vec2(-3.6,4.3))));
     c+=vec3(.77)*(1.-smoothstep(.57,1.,length(p-vec2(3.2,-5.1))));
     diffuseColor.rgb=mix(c,vec3(.048,.018,.012),max(smoothstep(.85,.99,edge),smoothstep(.68,.95,blink)));
    `);
   };
  }else if(mat.name==='Apricot'||mat.name==='Down'){
   const hair=mat.name==='Down';
   mesh.castShadow=!hair;
   const base=mat.onBeforeCompile;
   const key=mat.customProgramCacheKey();
   mat.onBeforeCompile=(shader,renderer)=>{
    base.call(mat,shader,renderer);
    shader.uniforms.lid=blink;
    shader.fragmentShader=shader.fragmentShader.replace('smoothstep(.023, .19, alb.r-alb.b)','smoothstep(.24, .54, (alb.r-alb.b)/max(.05,alb.r))');
    shader.vertexShader='varying vec3 furPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfurPoint=position*1000.;');
    shader.fragmentShader='varying vec3 furPoint;uniform float lid;\n'+shader.fragmentShader.replace('vec3 col = alb * Lt;',`
     vec3 q=furPoint;
     vec2 socket=vec2(abs(q.x)-26.,q.y-332.7);
     socket.y-=socket.x*.118;
     float radius=length(socket/vec2(16.,socket.y>0.?13.:11.3));
     float shade=smoothstep(246.,262.,q.z)*(1.-smoothstep(.9,1.3,radius));
     alb*=1.-.79*shade*(1.-smoothstep(.05,.75,lid));
     float face=smoothstep(262.,300.,q.y)*smoothstep(165.,238.,q.z);
     vec2 axis=normalize(vec2(q.x,q.y-327.)+vec2(.001));
     vec2 st=mix(vec2(q.y+.21*q.z+q.x*.23, q.z),vec2(atan(axis.y,axis.x)*52.,length(vec2(q.x,q.y-327.))-.4*q.z),face);
     float noise=vnoise(st*vec2(2.4,.32))+.54*vnoise(st*vec2(4.5,.55));
     alb*=.82+.236*noise;
     vec3 lightDir=normalize(vec3(-.4,.66,.5));
     float softLight=dot(wN,lightDir)*.5+.5;
     alb*=mix(.76,1.04,softLight);
     float muzzle=length(vec2((abs(q.x)-13.)/20.,(q.y-305.)/14.));
     alb*=1.-.17*smoothstep(273.,289.,q.z)*smoothstep(.49,1.12,muzzle)*(1.-smoothstep(1.12,1.44,muzzle));
     alb*=1.-.2*smoothstep(255.,280.,q.z)*(1.-smoothstep(0.,7.,abs(q.y-296.)));
     alb*=1.-.16*smoothstep(165.,213.,q.z)*(1.-smoothstep(0.,18.,abs(q.y-270.)));
     vec3 col = alb * Lt;`);
   };
   mat.customProgramCacheKey=()=>key+'-bori';
  }
 }
 return (close:number,size:number)=>{
  blink.value=close;pupil.value=size;
  for(const m of lids)m.morphTargetInfluences![m.morphTargetDictionary!.Blink]=close;
 };
}

