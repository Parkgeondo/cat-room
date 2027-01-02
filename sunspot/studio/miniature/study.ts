import {take} from '../../src/pack';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {G,SUN_DIR,ROOM_LIGHT} from '../../src/gfx/soft';
import {refresh,SWING} from './props';
import {makeCushions} from '../../src/world/cushion';
import {softShadow} from '../../src/world/desk';
import {Things} from '../../src/world/things';
import {crown} from './crown';
import {windowGlass,VIEW_COLOR} from './glass';
import {DEPTH,carve} from './grain';
import {GREEN,PETAL,drawVeins,growLeaves,leafMaterial} from './leaf';

// 조정용 상수
const LIGHT_RANGE=4;
// 해가 없는 날 커튼의 밝기. 창밖의 흐린 빛이 천을 지나 들어오는 만큼 조금 밝힌다
const DRAPE=1.35;
const SUN={color:[1,.75,.45] as const,power:10.5};
const REFLECT=1;
// 나무에 비치는 방의 세기와, 결의 밝기에 따라 거칠기가 달라지는 정도(어두운 골일수록 거칠다)
const WOOD_REFLECT=.9;
const GRAIN_ROUGH=.8;
const SHAFT=.05;
// 세로 화면은 카메라가 멀어 일반 안개를 쓰면 흐려지므로, 거리에 거의 무관하게 약 8%만 섞이게 하는 값
const HAZE={color:[.75,.60,.42] as const,near:-10,far:60};
const CAT={
 sun:[2.2,1.55,.9] as const,
 key:[.3,.26,.2] as const,
 sky:[.50,.49,.50] as const,
 ground:[.46,.36,.28] as const,
 fill:[.30,.28,.25] as const,
};
const VIEW={eye:[-.0826,.828,1.453] as const,az:-16,el:-6,wide:76,high:62,dist:14};

const KINDS=new Set(['Lit_Map','Lit_Vertex','Full_Map','Full_Vertex','Full_Hanging']);
const CLEARCOAT=new Set(['Celadon','Porcelain','Enamel']);
const ROUGH:Record<string,number>={
 Oak:.46,Oak2:.46,Oak3:.46,Walnut:.42,Birch:.5,
 LinenSage:.86,LinenApricot:.86,Seafoam:.86,Peach:.86,
 Plaster:.9,Celadon:.24,Porcelain:.3,Enamel:.22,
 Brass:.24,Clay:.72,Coffee:.13,Horn:.22,Pad:.25,Paper:.88,Toast:.68,Glow:.5,
};
const WOOD=new Set(['Oak','Oak2','Oak3','Walnut','Birch']);
// uv1이 없는 Lit_Vertex 목재의 타일 오프셋
const WOOD_OFF:Record<string,[number,number]>={Walnut:[.19,.47]};

function readBytes(id:string,name:string){
 const type=document.getElementById(id)?.getAttribute('data-type')||'application/octet-stream',text=take(id);
 if(text===null)throw new Error(`자산 ${name}을(를) 찾을 수 없습니다.`);
 const raw=atob(text);
 const bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return {bytes,type};
}

function swap(src:string,from:string,to:string){
 if(!src.includes(from))throw new Error(`셰이더 치환 실패: ${from}`);
 return src.replace(from,()=>to);
}

// 창 구멍 밖으로 새어 나가는 직사광을 차단한다.
const SUN_GATE_GLSL=/* glsl */`
varying vec3 vWPos;
uniform vec3 uSunDir;
float sunGate(vec3 p){
 float t=max((-.64-p.z)/uSunDir.z,0.);
 vec2 h=p.xy+uSunDir.xy*t-vec2(-.95,.62);
 vec2 d=vec2(.80,.60)-abs(h);
 return smoothstep(0.,.02,d.x)*smoothstep(0.,.02,d.y);
}
`;

const LIGHTS_BEGIN=swap(
 T.ShaderChunk.lights_fragment_begin,
 'getDirectionalLightInfo( directionalLight, directLight );',
 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= sunGate( vWPos );',
);

function litMapsChunk(isMap:boolean){
 return /* glsl */`
vec3 s = ${isMap?'texture2D( lightMap, vLightMapUv ).rgb':'vColor.rgb'};
vec3 L = s * s * ${LIGHT_RANGE.toFixed(1)};
L *= roomLight(vWPos,weather);
#if defined( RE_IndirectDiffuse )
 irradiance += L * PI;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
 float occ = smoothstep( 0.0, 0.35, dot( L, vec3( 0.333 ) ) );
 radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * occ;
 #ifdef USE_CLEARCOAT
  clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * occ;
 #endif
#endif
`;
}

function kindOf(obj:T.Object3D){
 for(let cur:T.Object3D|null=obj;cur;cur=cur.parent){
  if(KINDS.has(cur.name))return cur.name;
 }
 return '';
}

function canvasTex(size:number,draw:(c:CanvasRenderingContext2D)=>void){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=size;
 draw(canvas.getContext('2d')!);
 return new T.CanvasTexture(canvas);
}

export async function furnish(scene:T.Scene,renderer:T.WebGLRenderer):Promise<(t:number)=>void>{
 const texLoader=new T.TextureLoader();
 const hdrLoader=new HDRLoader();

 const loadAsset=async<R>(name:string,loader:{loadAsync(url:string):Promise<R>})=>{
  const {bytes,type}=readBytes('asset-'+name,name);
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  try{return await loader.loadAsync(url);}
  catch(cause){throw new Error(`자산 ${name}을(를) 읽지 못했습니다.`,{cause});}
  finally{URL.revokeObjectURL(url);}
 };
 const loadTex=(name:string)=>loadAsset(name,texLoader);
 const loadHdr=(name:string)=>loadAsset(name,hdrLoader);
 const loadRoom=async()=>{
  const {bytes}=readBytes('atelier','room.glb');
  return new GLTFLoader().parseAsync(bytes.buffer,'');
 };

 const [gltf,lightMap,drape,foot,wood,linen,plaster,viewTex,rawEnv]=await Promise.all([
  loadRoom(),
  loadTex('light'),
  loadTex('drape'),
  loadTex('shade'),
  loadTex('wood'),
  loadTex('linen'),
  loadTex('plaster'),
  loadTex('view'),
  loadHdr('env'),
 ]);

 // 빛 지도는 밉맵 번짐을 막기 위해 Linear 필터만 사용한다.
 for(const t of [lightMap,drape]){
  t.colorSpace=T.NoColorSpace;
  t.flipY=false;
  t.generateMipmaps=false;
  t.minFilter=T.LinearFilter;
  t.magFilter=T.LinearFilter;
  t.channel=0;
 }

 foot.colorSpace=T.NoColorSpace;
 foot.generateMipmaps=false;
 foot.minFilter=T.LinearFilter;

 const maxAniso=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 for(const t of [wood,linen,plaster]){
  t.colorSpace=T.SRGBColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.anisotropy=maxAniso;
  t.channel=1;
 }
 const [woodN,linenN,plasterN]=carve(renderer,[[wood,DEPTH.wood],[linen,DEPTH.linen],[plaster,DEPTH.plaster]]);
 viewTex.colorSpace=T.SRGBColorSpace;

 rawEnv.mapping=T.EquirectangularReflectionMapping;
 const pmrem=new T.PMREMGenerator(renderer);
 const envMap=pmrem.fromEquirectangular(rawEnv).texture;
 rawEnv.dispose();
 pmrem.dispose();

 // x는 비, y는 밤, z는 유리창 위 빗방울의 시간이다.
 const weather=G.uWeather.value.set(0,0,0),motion=matchMedia('(prefers-reduced-motion: reduce)');
 const veins=drawVeins(renderer);
 const room=gltf.scene;
 scene.add(room);
 const cushions=makeCushions();
 const {around,olds}=refresh(room,envMap,cushions);
 crown(room);
 scene.userData.cushions=cushions;
 const things=new Things(scene,{
  env:envMap,gate:SUN_GATE_GLSL,lights:LIGHTS_BEGIN,sunDir:G.uSunDir,around:p=>around(p).map(c=>c.multiplyScalar(LIGHT_RANGE)),
  // SUN_GATE_GLSL 과 같은 셈
  sun:p=>{
   const t=Math.max((-.64-p.z)/SUN_DIR.z,0),x=.80-Math.abs(p.x+SUN_DIR.x*t+.95),y=.60-Math.abs(p.y+SUN_DIR.y*t-.62);
   return T.MathUtils.smoothstep(x,0,.02)*T.MathUtils.smoothstep(y,0,.02);
  },
  bright:new T.Vector3(...SUN.color).multiplyScalar(SUN.power*.35/Math.PI),
  wood,woodN,linen,linenN,
 },softShadow,olds,foot);
 scene.userData.things=things;
 room.updateMatrixWorld(true);

 type Tile={map:T.Texture;normal:T.Texture;w?:number;h?:number;off?:[number,number]};
 const pickTile=(short:string):Tile|null=>{
  if(WOOD.has(short))return short in WOOD_OFF
   ?{map:wood,normal:woodN,w:2.0,h:.8,off:WOOD_OFF[short]}
   :{map:wood,normal:woodN};
  if(short.startsWith('Linen')||short==='Seafoam'||short==='Peach')return {map:linen,normal:linenN,w:.1392,h:.1392,off:[0,0]};
  if(short==='Plaster')return {map:plaster,normal:plasterN};
  return null;
 };

 const matCache=new Map<string,T.Material>();
 const oldMats=new Set<T.Material>();
 const tmp=new T.Vector3();

 room.traverse(obj=>{
  if(!(obj instanceof T.Mesh))return;
  const kind=kindOf(obj);
  if(!kind||obj.material instanceof T.MeshPhysicalMaterial&&obj.material.transparent)return;
  const src=(Array.isArray(obj.material)?obj.material[0]:obj.material) as T.MeshStandardMaterial;
  oldMats.add(src);
  const short=src.name.startsWith('Atelier_')?src.name.slice(8):src.name;
  const key=`${kind}:${short}${src.map?src.map.uuid:''}${obj.geometry.hasAttribute('leaf')?':new':''}`;
  const isLit=kind==='Lit_Map'||kind==='Lit_Vertex';
  const tile=isLit?pickTile(short):null;
  // 덩굴, 화분, 꽃의 잎과 꽃잎
  const leaf=!isLit&&kind!=='Full_Map'&&(short in GREEN||PETAL.has(short)||obj.geometry.hasAttribute('leaf'));

  let mat=matCache.get(key);
  if(!mat){
   if(isLit){
    const isMap=kind==='Lit_Map';
    const cc=CLEARCOAT.has(short);
    const roughness=ROUGH[short]??.8;
    const color=src.color.clone();
    if(tile)color.multiplyScalar(2);
    const opts:T.MeshStandardMaterialParameters={
     color,
     roughness,
     metalness:short==='Brass'?1:0,
     side:T.DoubleSide,
     ...(roughness<.4||WOOD.has(short)?{envMap,envMapIntensity:short==='Coffee'?.7:WOOD.has(short)?WOOD_REFLECT:REFLECT}:{}),
     ...(tile?{map:tile.map,normalMap:tile.normal}:{}),
     ...(!tile&&src.map?{map:src.map}:{}),
     ...(isMap?{lightMap}:{vertexColors:true}),
     ...(short==='Glow'?{emissive:src.color.clone(),emissiveIntensity:2}:{}),
    };
    const std:T.MeshStandardMaterial=cc
     ?new T.MeshPhysicalMaterial({...opts,clearcoat:.8,clearcoatRoughness:.05})
     :new T.MeshStandardMaterial(opts);
    const mapsChunk=litMapsChunk(isMap);
    std.onBeforeCompile=shader=>{
     shader.uniforms.uSunDir=G.uSunDir;
     shader.uniforms.weather={value:weather};
     shader.vertexShader=swap(shader.vertexShader,'#include <common>','#include <common>\nvarying vec3 vWPos;');
     shader.vertexShader=swap(shader.vertexShader,'#include <project_vertex>','#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
     let f=swap(shader.fragmentShader,'#include <common>','#include <common>\nuniform vec3 weather;\n'+SUN_GATE_GLSL+ROOM_LIGHT);
     if(!isMap)f=swap(f,'#include <color_fragment>','');
     if(tile){
      // 색 질감의 평균은 선형 .5이므로 두 배 하면 1을 중심으로 한 밝기가 된다.
      f=swap(f,'#include <map_fragment>','vec4 grain = texture2D( map, vMapUv );\n\tdiffuseColor *= grain;');
      f=swap(f,'#include <roughnessmap_fragment>',`float roughnessFactor = roughness * clamp( 1.0 - ( dot( grain.rgb, vec3( .6667 ) ) - 1.0 ) * ${GRAIN_ROUGH.toFixed(2)}, .55, 1.6 );`);
     }
     f=swap(f,'#include <lights_fragment_begin>',LIGHTS_BEGIN);
     f=swap(f,'#include <lights_fragment_maps>',mapsChunk);
     shader.fragmentShader=f;
    };
    std.customProgramCacheKey=()=>`mini-${isMap?'map':'vtx'}${cc?'-cc':''}${tile?'-grain':src.map?'-paint':''}`;
    mat=std;
   }else if(leaf){
    mat=leafMaterial(short,src.color,LIGHT_RANGE,SUN_GATE_GLSL,LIGHTS_BEGIN,envMap,veins);
   }else{
    const isMap=kind==='Full_Map';
    const basic=new T.MeshBasicMaterial({
     color:0xffffff,
     side:T.DoubleSide,
     toneMapped:true,
     ...(isMap?{map:lightMap}:{vertexColors:true}),
    });
    basic.onBeforeCompile=shader=>{
     shader.uniforms.weather={value:weather};
     shader.uniforms.uDrape={value:drape};
     shader.vertexShader=swap(shader.vertexShader,'#include <common>','#include <common>\nvarying vec3 vWPos;');
     shader.vertexShader=swap(shader.vertexShader,'#include <project_vertex>','#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
     shader.fragmentShader='uniform vec3 weather;\nuniform sampler2D uDrape;\nvarying vec3 vWPos;\n'+ROOM_LIGHT+swap(shader.fragmentShader,'#include <opaque_fragment>',`
      outgoingLight *= roomLight(vWPos,weather);
      #include <opaque_fragment>`);
     if(isMap){
      shader.fragmentShader=swap(
       shader.fragmentShader,
       '#include <map_fragment>',
       // 커튼에는 볕과 창살 그림자까지 구워져 있다. 해가 없는 날에는 볕 없이 구운 것으로 바꾼다
       `vec3 s = texture2D( map, vMapUv ).rgb, d = texture2D( uDrape, vMapUv ).rgb;
       diffuseColor.rgb = mix( s * s, d * d * ${DRAPE}, min( 1., weather.x + weather.y ) ) * ${LIGHT_RANGE.toFixed(1)};`,
      );
     }else{
      shader.fragmentShader=swap(
       shader.fragmentShader,
       '#include <color_fragment>',
       `vec3 s = vColor.rgb;\n\tdiffuseColor.rgb = s * s * ${LIGHT_RANGE.toFixed(1)};`,
      );
     }
    };
    basic.customProgramCacheKey=()=>isMap?'mini-full-map':'mini-full-vtx';
    mat=basic;
   }
   matCache.set(key,mat);
  }

  // uv1이 없는 geometry(Lit_Vertex)만 월드 위치로 반복 질감 좌표를 만든다.
  if(tile?.w&&tile.h&&tile.off&&!obj.geometry.hasAttribute('uv1')){
   const pos=obj.geometry.attributes.position;
   const uv1=new Float32Array(pos.count*2);
   for(let i=0;i<pos.count;i++){
    tmp.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld);
    uv1[i*2]=tmp.x/tile.w+tile.off[0];
    uv1[i*2+1]=(tmp.z-tmp.y*.83)/tile.h+tile.off[1];
   }
   obj.geometry.setAttribute('uv1',new T.BufferAttribute(uv1,2));
  }

  if(leaf&&!obj.geometry.hasAttribute('leaf'))obj.geometry=growLeaves(obj.geometry,PETAL.has(short));
  obj.material=mat;
  obj.castShadow=kind!=='Full_Hanging'&&short!=='Glow';
  obj.receiveShadow=isLit||leaf;
 });
 for(const m of oldMats)m.dispose();

 // 창가에 건 고사리의 흔들리는 잎을 천장 고리로 묶는다.
 const hanging=olds.fern.group.getObjectByName('Full_Hanging');
 let pivot:T.Group|null=null;
 if(hanging&&hanging.parent){
  pivot=new T.Group();
  pivot.position.set(...SWING.at);
  hanging.parent.add(pivot);
  pivot.updateMatrixWorld(true);
  pivot.attach(hanging);
 }

 // 직사광 해와 고양이 조명 값
 SUN_DIR.set(-1.1,.915,-.78).normalize();
 const sun=new T.DirectionalLight(new T.Color().setRGB(SUN.color[0],SUN.color[1],SUN.color[2]),SUN.power);
 sun.position.copy(SUN_DIR).multiplyScalar(4);
 sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-1.54,right:1.54,top:1.4,bottom:-1.4,near:.5,far:7});
 const sz=innerWidth<570?1024:2048;
 sun.shadow.mapSize.set(sz,sz);
 sun.shadow.bias=-.00031;
 sun.shadow.normalBias=.002;
 sun.shadow.radius=4;
 scene.add(sun);

 // 세로 화면은 카메라가 멀어 일반 안개를 쓰면 흐려지므로, 거리에 거의 무관하게 약 8%만 섞이도록 설정한다.
 const fog=new T.Fog(0,HAZE.near,HAZE.far);
 fog.color.setRGB(...HAZE.color);
 scene.fog=fog;

 G.uRoom.value.set(-2,-.64,2,1);
 G.uWin.value.set(-.95,.62,.80,.60);
 G.uBar.value=-1;
 G.uSunCol.value.setRGB(...CAT.sun);
 G.uKeyCol.value.setRGB(...CAT.key);
 G.uSkyCol.value.setRGB(...CAT.sky);
 G.uGroundCol.value.setRGB(...CAT.ground);
 G.uFillCol.value.setRGB(...CAT.fill);

 // 창밖 풍경 평면
 const az=T.MathUtils.degToRad(VIEW.az);
 const el=T.MathUtils.degToRad(VIEW.el);
 const wide=T.MathUtils.degToRad(VIEW.wide);
 const high=T.MathUtils.degToRad(VIEW.high);
 const eye=new T.Vector3(...VIEW.eye);
 const viewDir=new T.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
 const viewW=2*VIEW.dist*Math.tan(wide/2);
 const viewH=2*VIEW.dist*Math.tan(high/2);
 const viewPlane=new T.Mesh(
  new T.PlaneGeometry(viewW,viewH),
  new T.MeshBasicMaterial({map:viewTex,fog:false}),
 );
 // 눈밭의 명암을 보존하고 멀리 있는 집의 창문만 노랗게 남긴다.
 viewPlane.material.onBeforeCompile=shader=>{
  shader.uniforms.weather={value:weather};
  shader.fragmentShader=VIEW_COLOR+swap(shader.fragmentShader,'#include <map_fragment>',`
   #include <map_fragment>
   diffuseColor.rgb=viewColor(diffuseColor.rgb,vMapUv);`);
 };
 viewPlane.position.copy(eye).addScaledVector(viewDir,VIEW.dist);
 viewPlane.lookAt(eye);
 viewPlane.castShadow=false;
 viewPlane.receiveShadow=false;
 scene.add(viewPlane);
 // 위에서 내려다보면 그림의 아래쪽 끝이 창으로 보인다. 거기서 집 앞까지는 그림의 아래쪽을 뒤집어 늘인 눈밭으로 잇는다
 viewPlane.updateMatrixWorld();
 const near=[-1,1].map(s=>new T.Vector3(s*viewW/2,-viewH/2,0).applyMatrix4(viewPlane.matrixWorld)),yard=new T.BufferGeometry();
 yard.setAttribute('position',new T.Float32BufferAttribute([...near,...near.map(p=>p.clone().setZ(-.8))].flatMap(p=>p.toArray()),3));
 yard.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,.12,1,.12],2));
 yard.setIndex([0,2,1,1,2,3]);
 scene.add(new T.Mesh(yard,viewPlane.material));yard.computeBoundingSphere();

 // 전등 무리, 먼지, 찻잔 김
 const glow=canvasTex(256,c=>{
  const g=c.createRadialGradient(128,128,0,128,128,127);
  g.addColorStop(0,'#ffca71');
  g.addColorStop(.56,'rgba(255,162,65,.29)');
  g.addColorStop(1,'rgba(255,164,62,0)');
  c.fillStyle=g;
  c.fillRect(0,0,256,256);
 });
 glow.wrapS=glow.wrapT=T.ClampToEdgeWrapping;
 glow.colorSpace=T.SRGBColorSpace;
 const halo=new T.Sprite(new T.SpriteMaterial({map:glow,blending:T.AdditiveBlending,transparent:true,opacity:.25,depthWrite:false}));
 halo.position.set(.635,.37,-.31);
 halo.scale.set(.48,.246,1);
 scene.add(halo);

 const dust=new Float32Array(390);
 for(let i=0;i<dust.length;i+=3){
  dust[i]=Math.random()*1.45-1;
  dust[i+1]=Math.random()*.83;
  dust[i+2]=Math.random()*.8-.47;
 }
 const gd=new T.BufferGeometry();
 gd.setAttribute('position',new T.BufferAttribute(dust,3));
 const motes=new T.Points(gd,new T.PointsMaterial({color:0xffedc9,opacity:.64,transparent:true,size:.0031,depthWrite:false}));
 scene.add(motes);

 const steam=Array.from({length:6},()=>{
  const o=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));
  scene.add(o);
  return o;
 });

 scene.add(windowGlass(weather,{
  map:viewTex,toPlane:viewPlane.matrixWorld.clone().invert(),size:new T.Vector2(viewW,viewH),
  left:near[0],right:near[1],
 }));

 // 창 구멍에서 해의 반대 방향으로 뻗는 빛줄기 4장
 const shaftTex=canvasTex(256,c=>{
  const img=c.createImageData(256,256);
  const d=img.data;
  for(let y=0;y<256;y++){
   const v=y/255;
   const fadeV=T.MathUtils.smoothstep(v,0,.15)*Math.pow(1-v,1.8);
   for(let x=0;x<256;x++){
    const u=x/255;
    const s=Math.sin(Math.PI*u);
    const a=Math.round(s*s*fadeV*255);
    const o=(y*256+x)*4;
    d[o]=d[o+1]=d[o+2]=255;
    d[o+3]=a;
   }
  }
  c.putImageData(img,0,0);
 });
 shaftTex.flipY=false;
 shaftTex.wrapS=shaftTex.wrapT=T.ClampToEdgeWrapping;
 shaftTex.colorSpace=T.NoColorSpace;

 const shaftMat=new T.MeshBasicMaterial({
  map:shaftTex,
  color:new T.Color().setRGB(1,.82,.55),
  transparent:true,
  opacity:SHAFT,
  blending:T.AdditiveBlending,
  depthWrite:false,
  side:T.DoubleSide,
 });
 const rayDir=SUN_DIR.clone().negate();
 const origin=new T.Vector3();
 const span=new T.Vector3();
 const tip=new T.Vector3();
 const shaftSpecs:[number,number,number,number,number,number][]=[
  [-1.38,.82,-.6,.58,1.65,.25],
  [-1.05,.68,-.6,.68,1.75,-.35],
  [-.72,.74,-.6,.62,1.60,.45],
  [-.45,.58,-.6,.52,1.45,-.55],
 ];
 for(const [cx,cy,cz,w,len,tilt] of shaftSpecs){
  origin.set(cx,cy,cz).addScaledVector(rayDir,.26/rayDir.z);
  span.set(Math.cos(tilt),Math.sin(tilt),0).multiplyScalar(w/2);
  tip.copy(origin).addScaledVector(rayDir,len);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
   origin.x-span.x,origin.y-span.y,origin.z-span.z,
   origin.x+span.x,origin.y+span.y,origin.z+span.z,
   tip.x-span.x,tip.y-span.y,tip.z-span.z,
   tip.x+span.x,tip.y+span.y,tip.z+span.z,
  ],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
  g.setIndex([0,1,2,2,1,3]);
  const mesh=new T.Mesh(g,shaftMat);
  mesh.castShadow=false;
  mesh.receiveShadow=false;
  scene.add(mesh);
 }

 const light=(color:T.Color,base:readonly number[],rain:number[],night:number[])=>{
  const k=1-weather.x-weather.y;
  color.setRGB(base[0]*k+rain[0]*weather.x+night[0]*weather.y,base[1]*k+rain[1]*weather.x+night[1]*weather.y,base[2]*k+rain[2]*weather.x+night[2]*weather.y);
 };
 let lastTime=0;
 return (t:number)=>{
  // 배경음을 고를 때는 소리만 미리 듣고, 정한 뒤에 유리와 방 안의 빛을 함께 바꾼다.
  const rain=+(scene.userData.bed==='rain'),night=+(scene.userData.bed==='fire');
  const f=motion.matches||scene.userData.snapWeather?1:1-Math.exp(-4*(t-lastTime));
  lastTime=t;scene.userData.snapWeather=false;
  if(weather.x!==rain||weather.y!==night){
   const toward=(v:number,w:number)=>Math.abs(w-v)<.001?w:T.MathUtils.lerp(v,w,f);
   weather.x=toward(weather.x,rain);weather.y=toward(weather.y,night);
   const day=Math.max(0,1-weather.x-weather.y);
   sun.intensity=SUN.power*day;
   shaftMat.opacity=SHAFT*day;motes.material.opacity=.64*day;
   halo.material.opacity=.25+.17*weather.x+.53*weather.y;
   light(fog.color,HAZE.color,[.22,.32,.42],[.05,.046,.087]);
   light(G.uSunCol.value,CAT.sun,[0,0,0],[0,0,0]);
   light(G.uKeyCol.value,CAT.key,[.16,.23,.33],[.085,.11,.19]);
   light(G.uSkyCol.value,CAT.sky,[.26,.33,.42],[.17,.14,.15]);
   light(G.uGroundCol.value,CAT.ground,[.24,.23,.23],[.16,.085,.05]);
   light(G.uFillCol.value,CAT.fill,[.22,.23,.26],[.34,.18,.085]);
  }
  if(!motion.matches&&weather.x>0)weather.z=t%3600;
  motes.position.set(.02*Math.sin(t*.4),.04*Math.cos(t*.23),.015*Math.sin(t*.24));
  if(pivot)pivot.rotation.z=Math.sin(t*.82)*SWING.turn;
  const cup=things.moved('cup');
  for(let i=0;i<steam.length;i++){
   const f=(t*.24+i/6)%1;
   const s=steam[i];
   s.visible=!!cup;
   if(!cup)continue;
   s.position.set(-.589+.016*Math.sin(6*f+t*.88+i*.21),.112+.156*f,.14+.01*Math.cos(5*f+t));
   s.position.add(cup);
   s.material.opacity=Math.sin(f*Math.PI)*.059;
   s.scale.set(.038+f*.032,.081,1);
  }
 };
}
