import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { beds } from './room';
import { G, SUN_DIR } from '../gfx/soft';

let seed=362;
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
const V=T.Vector3, pi=Math.PI;
function paint(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 draw(canvas.getContext('2d')!);
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;return tex;
}
function grain(type:'oak'|'plaster'|'linen'){
 const wood=type==='oak', size=wood?1024:512;
 return paint(size,size,c=>{
  const data=c.createImageData(size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=x/size*pi*2,v=y/size*pi*2;
   let a=type==='plaster'?231+rand()*6:221+rand()*22;
   if(wood){
    const f=v*42+Math.sin(u+v*5)*1.6+Math.sin(2*u+v*2)*2.6+Math.sin(u*4+v*11)*.6;
    a+=8*Math.sin(f)+6*Math.sin(f*3)+4*Math.sin(f*6)+9*Math.sin(5*v+Math.sin(u))-rand()*25;
   }else if(type==='linen')a+=((x%4<2)===(y%4<2)?8:-23)+rand()*23-14;
   else a+=Math.sin(3*u+Math.cos(v*5))*4+Math.sin(v*9+Math.sin(u))*3;
   const n=(y*size+x)*4;data.data[n]=data.data[n+1]=data.data[n+2]=a;data.data[n+3]=255
  }
  c.putImageData(data,0,0);
  if(wood)for(let i=0;i<1200;i++){
   const y=rand()*size,x=rand()*size;c.strokeStyle='rgba(64,32,0,'+rand()*.21+')';c.lineWidth=.3+rand()*1.3;
   c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+50,y+2,x+150*rand(),y+rand()*2);c.stroke()
  }
 });
}
export function softShadow(size:number,z:number,alpha:number){
 const tex=paint(128,128,c=>{const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#281704');g.addColorStop(.55,'rgba(37,16,3,.48)');g.addColorStop(1,'rgba(36,15,4,0)');c.fillStyle=g;c.fillRect(0,0,128,128)});
 const shadow=new T.Mesh(new T.PlaneGeometry(size,z),new T.MeshBasicMaterial({map:tex,transparent:true,opacity:alpha,depthWrite:false}));
 shadow.rotation.x=-pi/2;return shadow;
}
function landscape(){
 return paint(1024,1024,c=>{
  const sky=c.createLinearGradient(0,0,0,1024);sky.addColorStop(0,'#97c1cf');sky.addColorStop(.66,'#fff6d8');sky.addColorStop(1,'#e8cca1');c.fillStyle=sky;c.fillRect(0,0,1024,1024);
  for(let k=0;k<2;k++){
   c.fillStyle=k?'#c3c1a5':'#ccd2bb';c.beginPath();c.moveTo(0,1024);
   for(let i=0;i<=1030;i+=6)c.lineTo(i,685+k*95+Math.sin(i*.008+k*4)*65+Math.sin(i*.022)*24+rand()*10);
   c.lineTo(1024,1024);c.fill()
  }
  for(let k=0;k<15;k++){
   let x=rand()*1024,y=770+rand()*200;c.fillStyle=['#d4c1a5','#f5e3c1','#c5a78c'][k%3];c.fillRect(x,y,132,210);c.fillStyle='#a58468';c.fillRect(x-6,y-10,144,12);
   for(let a=0;a<3;a++)for(let b=0;b<3;b++){c.fillStyle='#9f9984';c.fillRect(x+12+39*a,y+25+55*b,22,31)}
  }
  for(let i=0;i<1700;i++){
   const a=rand()*pi*2,r=Math.sqrt(rand()),x=880+Math.cos(a)*r*319,y=858+Math.sin(a)*r*201;
   c.fillStyle=['#93a35c','#bdba65','#b1b45a','#dbcb79','#f6e09b'][i%5];c.globalAlpha=.36;c.beginPath();c.arc(x,y,rand()*24+3,0,2*pi);c.fill()
  }
  c.globalAlpha=1;c.filter='blur(7px)';c.drawImage(c.canvas,0,0)
 })
}
export function furnish(scene:T.Scene){
 const oak=grain('oak'),plaster=grain('plaster'),linen=grain('linen');
 const mat=(color:number,map:T.Texture|null=null,roughness=.88)=>new T.MeshStandardMaterial({color,map,roughness});
 function add(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,parent:T.Object3D=scene,cast=true){
  const mesh=new T.Mesh(geo,m);mesh.position.set(x,y,z);mesh.receiveShadow=true;mesh.castShadow=cast;parent.add(mesh);return mesh;
 }
 const block=(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material,r=0,parent:T.Object3D=scene,cast=true)=>add(r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),m,x,y,z,parent,cast);
 function tube(points:T.Vector3[],r:number,m:T.Material,parent:T.Object3D=scene,loop=false){
  return add(new T.TubeGeometry(new T.CatmullRomCurve3(points,loop),Math.max(16,points.length*2),r,6,loop),m,0,0,0,parent,false)
 }
 const group=(x:number,y:number,z:number)=>{const g=new T.Group();g.position.set(x,y,z);scene.add(g);return g};
 const blob=(x:number,y:number,z:number,w:number,d:number,a:number)=>{const s=softShadow(w,d,a);s.position.set(x,y,z);scene.add(s);return s};
 const hemi=new T.HemisphereLight(0xfff9ef,0xffe3d9,1.72);scene.add(hemi);
 const sun=new T.DirectionalLight(0xffe5b9,3.45);
 SUN_DIR.set(-.83,.71,-.91).normalize();sun.position.copy(SUN_DIR).multiplyScalar(4);sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-1.42,right:1.42,top:1.45,bottom:-1.45,near:.5,far:7});
 sun.shadow.mapSize.set(innerWidth<640?1024:2048,innerWidth<640?1024:2048);sun.shadow.bias=-.00028;sun.shadow.normalBias=.002;sun.shadow.radius=4;scene.add(sun);
 const fill=new T.DirectionalLight(0xfff3e7,.80);fill.position.set(1,2,2);scene.add(fill);
 G.uRoom.value.set(-2,-.64,2,1);G.uWin.value.set(-.945,.705,.733,.625);G.uBar.value=.017;
 G.uSkyCol.value.setRGB(.73,.73,.72);G.uGroundCol.value.setRGB(.43,.35,.29);G.uSunCol.value.setRGB(1.36,1.03,.61);
 const wall=mat(0xdac5ac,plaster),frame=mat(0xb37b4d,oak),trim=mat(0xf6e1bc,oak);
 block(1.395,1,-.672,3.21,2.6,.07,wall);
 block(-.945,.006,-.672,1.47,.15,.07,wall);
 block(-.945,1.72,-.672,1.47,.8,.07,wall);
 block(-2.34,1,-.672,1.32,3,.07,wall);
 block(-.945,.705,-.696,1.47,1.26,.001,new T.MeshBasicMaterial({map:landscape(),toneMapped:false}),0,scene,false);
 for(const x of [-1.673,-1.31,-.945,-.583,-.214]){
   block(x,.7,-.614,.037,1.27,.065,frame,.003);
   block(x+.014,.7,-.58,.008,1.28,.014,trim,.002)
 }
 for(const y of [.082,.706,1.33])block(-.945,y,-.609,1.49,.034,.074,frame,.004);
 block(-.94,.072,-.564,1.57,.039,.2,trim,.007);
 // 리넨 커튼 주름과 밑단
 for(const [left,width] of [[-.408,.258],[-1.58,.53]]){
  const geo=new T.PlaneGeometry(width,1.49,90,24),a=geo.attributes.position;
  for(let i=0;i<a.count;i++){const v=(a.getY(i)+.745)/1.49,u=a.getX(i)/width+.5;
   a.setXYZ(i,width*(u-.5)*(.97+.19*(1-v))+.025*Math.sin(v*4),a.getY(i)+.009*Math.cos(26*u)*(1-v),.027*Math.sin(29*u+v*.6)+.009*Math.cos(u*49-v))
  }geo.computeVertexNormals();
  const fabric=mat(0xffefcd,linen);fabric.transparent=true;fabric.opacity=.81;fabric.side=T.DoubleSide;fabric.emissive.setHex(0x6c5841);
  add(geo,fabric,left+width/2,.86,-.46,scene,false)
 }
 for(let i=0;i<16;i++){
  const m=mat([0xc38c5c,0xc59165,0xc79262][i%3],oak,.62);
  block(0,-.033,-.57+i*.196,4,.066,.1956,m,.0015,scene,false);
 }
 // 방석의 모서리와 누빔 단추를 실제 표면에 반영
 beds.forEach(({x,z,w,d,h},index)=>{
  const fabric=mat(index?0xe6b769:0x526688,linen);
  const g=new RoundedBoxGeometry(w,h+.014,d,24,.032),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
   const u=p.getX(i),v=p.getZ(i),y=p.getY(i);
   const a=Math.abs(u*2/w),b=Math.abs(v*2/d);
   const tufts=Math.pow(Math.cos(3*pi*u/w)*Math.cos(3*pi*v/d),6);
   p.setXYZ(i,u*(1-.028*b**5+.004*Math.sin(v*55)),y+.002*Math.cos(u*41+v*12)+Math.max(0,y/.034)*(.007-.014*tufts-.006*(a**6+b**6)),v*(1-.04*a**5+.003*Math.sin(u*60)))
  }
  g.computeVertexNormals();add(g,fabric,x,h/2-.004,z);
  // 깊은 누빔점의 접촉 그림자
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)blob(x+w*a/3,h+.005,z+d*b/3,.071,.069,.34);
  const ring=[];for(let i=0;i<120;i++){const t=i*pi/60, power=(s:number)=>Math.sign(s)*Math.abs(s)**.24;
   ring.push(new V(x+w*.504*power(Math.cos(t)),.029+.002*Math.sin(t*15),z+d*.504*power(Math.sin(t))))}
  tube(ring,.0026,mat(index?0xf4ce87:0x687a94),scene,true);
  blob(x,.001,z,w*1.55,d*1.52,.58)
 });
 // 창가 필기구와 책
 const paper=mat(0xffebc6,plaster),brass=mat(0xbd8034,null,.36);
 function book(x:number,y:number,z:number,w:number,d:number,h:number,col:number,angle:number){
  const obj=group(x,y,z);obj.rotation.y=angle;
  const cover=mat(col,linen);
  block(0,h/2,0,w-.006,h-.006,d-.008,paper,.003,obj);
  for(const t of [.002,h-.002])block(0,t,0,w,.004,d,cover,.0018,obj);
  block(0,h/2,d/2-.004,w,h,.01,cover,.004,obj);
  for(const j of [-.43,-.4,.4,.43])block(w*j,h/2,d/2+.001,.002,h*.86,.001,brass,0,obj)
 }
 book(.524,0,-.419,.34,.21,.044,0x9a5033,-.06);
 book(.53,.044,-.415,.317,.22,.039,0x33524d,.07);
 book(.53,.083,-.418,.29,.208,.034,0xb89260,.16);
 blob(.53,.001,-.4,.49,.35,.5);
 const journal=group(-.068,.004,.484);journal.rotation.y=.19;
 block(0,0,0,.43,.009,.255,mat(0x763f29),.004,journal);
 for(const side of [-1,1]){
  block(side*.105,.01,0,.208,.018,.242,paper,.006,journal);
  for(let l=0;l<17;l++)block(side*.105,.0193,-.085+l*.011,.174,.00025,.0005,mat(0xcdbfa8),0,journal,false);
 }
 const pencil=group(.028,.033,.477);pencil.rotation.y=-.59;
 add(new T.CylinderGeometry(.0048,.0048,.165,6),mat(0xd39336),0,0,0,pencil).rotation.z=pi/2;
 add(new T.ConeGeometry(.005,.021,9),frame,-.093,0,0,pencil).rotation.z=pi/2;
 block(.071,0,0,.016,.011,.011,brass,.002,pencil);
 function vessel(x:number,y:number,z:number,s:number,profile:number[][],color:number){
  const obj=group(x,y,z);obj.scale.setScalar(s);
  add(new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a,b)),48),mat(color,null,.39),0,0,0,obj);
  blob(x,y+.001,z,.23*s,.21*s,.5);return obj;
 }
 const cup=vessel(-.547,0,.203,1.17,[[0,0],[.046,0],[.049,.01],[.052,.102],[.051,.107],[.046,.107],[.045,.009],[0,.009]],0xf5d9ae);
 const handle=add(new T.TorusGeometry(.031,.007,12,32,Math.PI*1.13),mat(0xefd2aa),-.056,.057,0,cup);handle.rotation.z=Math.PI*.435;handle.scale.y=1.16;
 add(new T.CylinderGeometry(.046,.046,.002,48),mat(0x4c2817,null,.14),0,.09,0,cup);
 const vase=vessel(.57,.117,-.414,1,[[0,0],[.052,0],[.058,.019],[.064,.067],[.06,.095],[.034,.13],[.03,.153],[.026,.153],[.024,.12]],0x8b5438);
 const greens=[0x879b65,0x678260,0xb3b95e,0x626839].map(c=>mat(c));
 for(let i=0;i<9;i++){
  const tip=new V((rand()-.5)*.39,.23+rand()*.23,(rand()-.5)*.24),root=new V(0,.121,0);
  tube([root,new V(tip.x*.35,tip.y*.74,tip.z*.38),tip],.0019,greens[2],vase);
  for(let j=1;j<=4;j++){
   const pt=root.clone().lerp(tip,.23+j*.18);
   const b=add(new T.SphereGeometry(1,12,8),greens[(i+j)%4],pt.x+(j%2?-.024:.024),pt.y+.016,pt.z,vase);
   b.scale.set(.022,.052,.007);b.rotation.set(rand()-.4,rand()*2-1,(j%2?1:-1)*(.6+rand()))
  }
 }
 // 저녁 햇살에 떠다니는 먼지
 const sunPatch=paint(768,768,c=>{
  c.fillStyle='black';c.fillRect(0,0,768,768);c.save();c.filter='blur(22px)';
  c.transform(1,-.56,.24,1,-160,420);c.fillStyle='#ffdfaf';
  for(let x=0;x<4;x++)for(let y=0;y<2;y++)c.fillRect(x*210,y*275,185,244);
  for(let i=0;i<96;i++){c.fillStyle='rgba(0,0,0,.52)';c.beginPath();c.ellipse(630+rand()*280,rand()*530,rand()*45,14,rand()*3,0,6.28);c.fill()}
  c.restore()
 });
 add(new T.PlaneGeometry(1.8,1.6),new T.MeshBasicMaterial({map:sunPatch,transparent:true,blending:T.AdditiveBlending,opacity:.26,depthWrite:false}),.694,.71,-.635,scene,false);
 const dust=new Float32Array(160*3);
 for(let i=0;i<dust.length;i+=3){dust[i]=rand()*1.9-1.1;dust[i+1]=rand()*.85;dust[i+2]=rand()*.9-.48}
 const gd=new T.BufferGeometry();gd.setAttribute('position',new T.BufferAttribute(dust,3));
 const motes=new T.Points(gd,new T.PointsMaterial({color:0xffedc9,opacity:.55,transparent:true,size:.0028,depthWrite:false}));scene.add(motes);
 return (t:number)=>{motes.position.set(.02*Math.sin(t*.4),.04*Math.cos(t*.23),.015*Math.sin(t*.24))}
}

