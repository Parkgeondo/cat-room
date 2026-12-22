import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {softShadow} from '../../src/world/desk';
import {G,SUN_DIR} from '../../src/gfx/soft';

function texture(size:number,draw:(ctx:CanvasRenderingContext2D)=>void){
 const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d')!);
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;
 t.colorSpace=T.SRGBColorSpace;return t;
}
function grain(wood:boolean){
 let seed=231;
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 return texture(512,c=>{
  const data=c.createImageData(512,512);
  for(let i=0;i<512*512;i++){
   const x=i%512,y=i>>9,u=x/512*Math.PI*2,v=y/512*Math.PI*2;
   const w=v*26+2.6*Math.sin(u+v*2)+.9*Math.sin(4*u+v*3)+.36*Math.sin(3*u-v*9);
   const a=wood?237+5*Math.sin(w)+4*Math.sin(w*4)+7*Math.sin(w*.5)-rnd()*14:218+31*rnd()+(((x%4>1)===(y%4>1))?18:-16);
   data.data.set([a,a,a,255],i*4);
  }
  c.putImageData(data,0,0)
 });
}
export async function furnish(scene:T.Scene){
 const container=document.getElementById('atelier')!;
 const bytes=Uint8Array.from(atob(container.textContent!),a=>a.charCodeAt(0));container.remove();
 const {scene:room}=await new GLTFLoader().parseAsync(bytes.buffer,'');scene.add(room);
 const oak=grain(true),linen=grain(false);
 const shadows=(x:number,z:number,w:number,d:number,y=.001,a=.55)=>{
  const o=softShadow(w,d,a);o.position.set(x,y,z);scene.add(o);return o
 };
 const hanging:T.Mesh[]=[];
 room.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  const mat=o.material as T.MeshStandardMaterial;
  const sky=/^(Village|Garden)_/.test(o.name);
  o.castShadow=!sky&&!/Drape|Thread|Window_Ivory/.test(o.name);
  o.receiveShadow=!sky;
  mat.side=T.DoubleSide;
  if(sky){
   mat.emissive.copy(mat.color).multiplyScalar(.44);mat.roughness=1;
  }
  if(o.name.startsWith('Vignettes_'))hanging.push(o);
  if(o.name.includes('Glow'))mat.emissiveIntensity=2;
  if(o.name.includes('Drape')){
   mat.emissive.setHex(0x897755);mat.emissiveIntensity=1.05;
  }
  const wood=/Oak|Walnut|Birch/.test(mat.name),cloth=/Linen/.test(mat.name);
  if(wood||cloth){
   const g=o.geometry,p=g.attributes.position;
   const uv=new Float32Array(2*p.count);const f=wood?1.5:3.5;
   for(let i=0;i<p.count;i++){
    uv[i*2]=p.getX(i)*f;uv[i*2+1]=(p.getZ(i)-p.getY(i)*.83)*f;
   }
   g.setAttribute('uv',new T.BufferAttribute(uv,2));mat.map=wood?oak:linen;
   mat.color.multiplyScalar(1.17);
  }
  if(mat.metalness>.4)mat.metalness=.33;
  mat.needsUpdate=true;
 });
 const hemi=new T.HemisphereLight(0xfff8ea,0xffe1d9,1.55);scene.add(hemi);
 const sun=new T.DirectionalLight(0xffe0ac,3.24);
 SUN_DIR.set(-1.1,.915,-.78).normalize();sun.position.copy(SUN_DIR).multiplyScalar(4);sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-1.54,right:1.54,top:1.4,bottom:-1.4,near:.5,far:7});
 const sz=innerWidth<570?1024:2048;
 sun.shadow.mapSize.set(sz,sz);sun.shadow.bias=-.00031;sun.shadow.normalBias=.002;sun.shadow.radius=4;scene.add(sun);
 const fill=new T.DirectionalLight(0xfff3e9,.91);fill.position.set(-.45,1.3,2.25);scene.add(fill);
 const bulb=new T.PointLight(0xffb662,.29,1.04,2);bulb.position.set(.636,.348,-.37);scene.add(bulb);
 G.uRoom.value.set(-2,-.64,2,1);G.uWin.value.set(-.95,.62,.73,.52);G.uBar.value=.016;
 G.uSkyCol.value.setRGB(.747,.734,.719);G.uGroundCol.value.setRGB(.48,.395,.32);
 G.uSunCol.value.setRGB(1.13,.875,.54);G.uFillCol.value.setRGB(.382,.365,.322);
 shadows(-.128,0,1.046,.78,.002,.71);shadows(.512,0,.82,.78,.002,.69);
 shadows(.335,-.397,.233,.184);shadows(.651,-.413,.495,.336);
 shadows(-.588,.138,.307,.298);shadows(.63,-.41,.274,.184,.118);
 shadows(.046,.467,.72,.409,.001,.44);shadows(-.48,-.516,.18,.144,.112);
 const glow=texture(256,c=>{
  const g=c.createRadialGradient(128,128,0,128,128,127);
  g.addColorStop(0,'#ffca71');g.addColorStop(.56,'rgba(255,162,65,.29)');g.addColorStop(1,'rgba(255,164,62,0)');c.fillStyle=g;c.fillRect(0,0,256,256)
 });
 const halo=new T.Sprite(new T.SpriteMaterial({map:glow,blending:T.AdditiveBlending,transparent:true,opacity:.25,depthWrite:false}));
 halo.position.set(.635,.37,-.31);halo.scale.set(.48,.246,1);scene.add(halo);
 const dust=new Float32Array(390);
 for(let i=0;i<dust.length;i+=3){dust[i]=Math.random()*1.45-1;dust[i+1]=Math.random()*.83;dust[i+2]=Math.random()*.8-.47}
 const gd=new T.BufferGeometry();gd.setAttribute('position',new T.BufferAttribute(dust,3));
 const motes=new T.Points(gd,new T.PointsMaterial({color:0xffedc9,opacity:.64,transparent:true,size:.0031,depthWrite:false}));scene.add(motes);
 const steam=Array.from({length:6},()=>{
  const o=new T.Sprite(new T.SpriteMaterial({map:glow,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending}));scene.add(o);return o
 });
 return (t:number)=>{
  motes.position.set(.02*Math.sin(t*.4),.04*Math.cos(t*.23),.015*Math.sin(t*.24));
  for(const o of hanging)o.rotation.z=Math.sin(t*.82)*.0042;
  steam.forEach((s,i)=>{
   const f=(t*.24+i/6)%1;
   s.position.set(-.589+.016*Math.sin(6*f+t*.88+i*.21),.112+.156*f,.14+.01*Math.cos(5*f+t));
   s.material.opacity=Math.sin(f*Math.PI)*.059;s.scale.set(.038+f*.032,.081,1);
  });
 }
}

