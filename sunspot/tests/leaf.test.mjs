import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {BufferAttribute,BufferGeometry,Vector3} from 'three';

const root=fileURLToPath(new URL('..',import.meta.url));
const GRID=45;
let app,parts=[];

/** room.glb에서 한 조각의 점, 면 방향, 빛, 차례를 읽는다 */
function read(glb,json,prim){
 const bin=20+glb.readUInt32LE(12)+8;
 const array=id=>{
  const a=json.accessors[id],view=json.bufferViews[a.bufferView],size={SCALAR:1,VEC3:3,VEC4:4}[a.type];
  const [Type,bytes]={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]}[a.componentType];
  assert.ok(!view.byteStride||view.byteStride===size*bytes,'점 사이에 빈 곳이 있음');
  const from=bin+(view.byteOffset??0)+(a.byteOffset??0);
  return new BufferAttribute(new Type(Uint8Array.from(glb.subarray(from,from+a.count*size*bytes)).buffer),size,!!a.normalized);
 };
 const g=new BufferGeometry();
 g.setAttribute('position',array(prim.attributes.POSITION));
 g.setAttribute('normal',array(prim.attributes.NORMAL));
 g.setAttribute('color',array(prim.attributes.COLOR_0));
 g.setIndex(array(prim.indices));
 return g;
}
before(async()=>{
 const build=await rolldown({input:root+'studio/miniature/leaf.ts'});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const glb=readFileSync(root+'studio/miniature/room.glb'),json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString('utf8'));
 for(const node of json.nodes){
  if(!node.name.startsWith('Full_')||node.name==='Full_Map')continue;
  for(const prim of json.meshes[node.mesh].primitives){
   const short=json.materials[prim.material].name.replace('Atelier_',''),petal=app.PETAL.has(short);
   if(!petal&&!(short in app.GREEN))continue;
   const old=read(glb,json,prim);
   parts.push({name:node.name+' '+short,petal,old,now:app.growLeaves(old,petal)});
  }
 }
});
/** 새 모양에서 잎(1)이나 꽃잎(2)마다 첫 점의 차례 */
const starts=g=>{const l=g.attributes.leaf,out=[];for(let i=0;i<l.count;i++)if((l.getW(i)===1||l.getW(i)===1.0625||l.getW(i)===2)&&l.getX(i)===-1&&l.getY(i)===0)out.push(i);return out};
const EACH=9*17,LEAVES=261;

test('덩굴, 화분, 꽃의 잎을 모두 찾고, 줄기와 꽃술, 액자 그림을 구별한다',()=>{
 const count={};
 for(const {now} of parts){
  const l=now.attributes.leaf;
  for(let i=0;i<l.count;i++)count[l.getW(i)]=(count[l.getW(i)]??0)+1;
 }
 assert.equal(count[1]/EACH,LEAVES);
 assert.equal(count[2]/EACH,77);
 assert.equal(count[3],7*84);
 assert.ok(count[0]>0&&count[-1]>0);
});
test('잎이 아닌 점은 자리와 빛이 그대로다',()=>{
 for(const {name,old,now} of parts){
  const l=now.attributes.leaf,seen=new Set();
  for(let i=0;i<old.attributes.position.count;i++)seen.add([0,1,2].map(k=>Math.fround(old.attributes.position.getComponent(i,k))+'/'+Math.fround(old.attributes.color.getComponent(i,k))).join());
  for(let i=0;i<l.count;i++)if(l.getW(i)<1||l.getW(i)>2)assert.ok(seen.has([0,1,2].map(k=>now.attributes.position.getComponent(i,k)+'/'+now.attributes.color.getComponent(i,k)).join()),`${name}: ${i}번 점이 달라짐`);
 }
});
test('새 잎은 줄기에 붙어 있고, 원래 자리를 벗어나거나 뒤집히지 않는다',()=>{
 const a=new Vector3(),b=new Vector3();
 for(const {name,old,now,petal} of parts){
  const P=now.attributes.position,N=now.attributes.normal,C=now.attributes.color,O=old.attributes.position;
  for(const list of [P,N,C])for(const x of list.array)assert.ok(Number.isFinite(x),`${name}: 숫자가 아닌 값`);
  for(const x of C.array)assert.ok(x>=0&&x<=1.1,`${name}: 빛 ${x}`);
  for(const s of starts(now)){
   // 가운데 맥은 그대로 두었으므로, 밑동의 가운데 점과 같은 자리의 원래 잎을 찾는다
   a.fromBufferAttribute(P,s+4);
   let first=-1,near=.0005;
   for(let i=0;i+GRID<=O.count;i++){const d=b.fromBufferAttribute(O,i+2).distanceTo(a);if(d<near){const e=b.fromBufferAttribute(O,i+GRID-3).distanceTo(new Vector3().fromBufferAttribute(P,s+EACH-5));if(e<.0005){near=d;first=i}}}
   assert.ok(first>=0,`${name}: 밑동이나 끝이 옮겨진 잎`);
   for(let i=0;i<EACH;i++){
    a.fromBufferAttribute(P,s+i);let far=9;
    for(let k=0;k<GRID;k++)far=Math.min(far,b.fromBufferAttribute(O,first+k).distanceTo(a));
    assert.ok(far<.016,`${name}: 원래 잎에서 ${(far*1000).toFixed(1)}mm 벗어남`);
    assert.ok(Math.abs(a.fromBufferAttribute(N,s+i).length()-1)<1e-4,`${name}: 면 방향의 길이`);
   }
   const side=a.fromBufferAttribute(N,s+EACH/2|0).dot(b.fromBufferAttribute(old.attributes.normal,first+22));
   assert.ok(side>.5,`${name}: 앞뒤가 뒤집힌 잎 (${side.toFixed(2)})`);
  }
  assert.equal(petal,app.PETAL.has(name.split(' ')[1]));
 }
});
test('켤 때마다 같은 모양이고, 점의 순서가 바뀌면 알린다',()=>{
 const {old,petal,now}=parts.find(p=>!p.petal);
 assert.deepEqual(app.growLeaves(old.clone(),petal).attributes.position.array,now.attributes.position.array);
 // 한 잎의 첫 점을 맨 뒤로 옮긴 모양
 const bad=new BufferGeometry(),n=GRID+1,index=[];
 for(const key of ['position','normal','color'])bad.setAttribute(key,new BufferAttribute(new Float32Array(n*3),3));
 const at=i=>i===3?GRID:i;
 for(let r=0;r<8;r++)for(let c=0;c<4;c++){const k=r*5+c;index.push(at(k),at(k+1),at(k+6),at(k),at(k+6),at(k+5))}
 bad.setIndex(index);
 assert.throws(()=>app.growLeaves(bad,false),/순서/);
});
/** 실제 방(room.glb)에 새로 빚은 물건을 끼운 결과. 그림을 그리는 칠판은 흉내만 낸다 */
async function furnish(){
 const entry=root+'studio/miniature/entry-for-test.ts',build=await rolldown({input:entry,plugins:[{name:'entry',resolveId:id=>id===entry?id:null,load:id=>id===entry?"export * as T from 'three';export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';export {refresh,SWING} from './props';export {SPOTS,BOARD,cords,Things} from '../../src/world/things';export {olds,slots,Book,wares} from '../../src/book';":null}]});
 const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
 const board=()=>new Proxy({},{get:(t,k)=>t[k]??(k==='createImageData'||k==='getImageData'?(...a)=>({data:new Uint8ClampedArray(a.at(-1)*a.at(-2)*4)}):()=>({addColorStop(){}}))}),had=['document','self'].map(k=>[k,globalThis[k]]);
 globalThis.document={createElement:()=>({getContext:board})};globalThis.self=globalThis;
 try{
  const {T,GLTFLoader,refresh,SWING,SPOTS,BOARD,cords,slots,Book,Things,wares}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')),glb=readFileSync(root+'studio/miniature/room.glb');
  const room=(await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'')).scene;room.updateMatrixWorld(true);
  const before=new Set(),gone=new Set(),after=new Set();
  room.traverse(o=>{if(o.isMesh&&!before.has(o.material)){before.add(o.material);o.material.addEventListener('dispose',()=>gone.add(o.material))}});
  const made=refresh(room,new T.Texture());room.traverse(o=>{if(o.isMesh)after.add(o.material)});
  const flat=()=>[0,1,2,3,4,5].map(()=>new T.Vector3(1,1,1)),scene=new T.Scene(),sold=new Things(scene,{around:flat,sun:()=>0,bright:flat()},()=>new T.Mesh(),{},new T.Texture());
  /** 산 물건 하나를 자리에 놓고 그 겉면을 use 에 준다 */
  const put=(id,slot,grown,use)=>{globalThis.document={createElement:()=>({getContext:board})};try{sold.sync([],0);sold.sync([{id,slot}],grown);scene.updateMatrixWorld(true);use(scene.getObjectByName('thing:'+id))}finally{delete globalThis.document}};
  return {T,room,made,before,gone,after,SWING,SPOTS,BOARD,cords,slots,Book,wares,put};
 }finally{for(const [k,v] of had)if(v===undefined)delete globalThis[k];else globalThis[k]=v}
}
test('새로 빚은 물건은 겉면이 밖을 보고, 필레아의 잎자루는 밑줄기에 붙어 있다',async()=>{
 const {T,made,before,gone,after}=await furnish(),meshes=id=>{const all=[];made.olds[id].group.traverse(o=>{if(o.isMesh)all.push(o)});return all};
 // 닫힌 그릇은 겉이 밖을 볼 때만 부피가 양수다
 const volume=g=>{const P=g.attributes.position,I=g.index,[a,b,d]=[0,1,2].map(()=>new T.Vector3()),mid=new T.Vector3();g.computeBoundingBox();g.boundingBox.getCenter(mid);let v=0;for(let i=0;i<I.count;i+=3){a.fromBufferAttribute(P,I.getX(i)).sub(mid);b.fromBufferAttribute(P,I.getX(i+1)).sub(mid);d.fromBufferAttribute(P,I.getX(i+2)).sub(mid);v+=a.dot(b.cross(d))/6}return v};
 for(const m of [...meshes('cup').filter(m=>m.material.name.endsWith('Porcelain')),...meshes('pilea').filter(m=>m.material.name.endsWith('Clay'))])assert.ok(volume(m.geometry)>1e-6,m.material.name+' '+volume(m.geometry));
 const upward=(id,kind)=>{let up=0,all=0;for(const m of meshes(id)){const {leaf:L,normal:N}=m.geometry.attributes;if(!L)continue;for(let i=0;i<L.count;i++)if(L.getW(i)===kind){all++;if(N.getY(i)>0)up++}}return [up/all,all]};
 for(const [id,kind] of [['pilea',1.25],['fern',1.0625]]){const [part,all]=upward(id,kind);assert.ok(all>5000&&part>.9,id+' '+part)}
 // 잎마다 잎자루 66점, 잎 187점이 차례로 들어 있다
 const green=meshes('pilea').find(m=>m.material.name.endsWith('Fern')).geometry.attributes.position,stem=[-.483,-.522];
 for(let k=0;k<34;k++){let x=0,z=0;for(let i=0;i<6;i++){x+=green.getX(k*253+i)/6;z+=green.getZ(k*253+i)/6}assert.ok(Math.hypot(x-stem[0],z-stem[1])<.0024,k+' '+Math.hypot(x-stem[0],z-stem[1]))}
 for(const m of before)assert.equal(gone.has(m),!after.has(m),m.name);
 // 구운 빛은 여섯 쪽 모두 유효한 값이다
 for(const c of made.around(new T.Vector3(0,.1,0)))assert.ok(c.toArray().every(v=>v>0&&v<4));
});
test('동글잎은 서로, 고사리의 작은 잎은 다른 잎과 줄기, 스스로를 뚫지 않고, 줄기는 엉키지 않고, 화분은 물받침에 앉아 있다',async()=>{
 const {T,room,made,SWING}=await furnish(),mine=m=>{for(let p=m;p;p=p.parent)if(p.name.startsWith('thing:'))return true;return false};
 const d=new T.Vector3(),ray=new T.Ray(),hit=new T.Vector3();
 /** 두 세모가 서로를 지나는 길이. 함께 쓰는 점에서 맞닿은 것은 세지 않는다 */
 const across=(s,t)=>{const at=[];for(const [a,b] of [[s,t],[t,s]])for(let i=0;i<3;i++){const p=a[i],q=a[(i+1)%3],far=d.subVectors(q,p).length();if(far<1e-9)continue;ray.origin.copy(p);ray.direction.copy(d).divideScalar(far);if(ray.intersectTriangle(b[0],b[1],b[2],false,hit)){const e=hit.distanceTo(p);if(e>1e-6&&e<far-1e-6)at.push(hit.clone())}}
  let most=0;for(const a of at)for(const b of at)most=Math.max(most,a.distanceTo(b));return most};
 const all=(group,test)=>{const out=[];group.traverse(m=>{if(m.isMesh&&test.test(m.material.name)&&(group!==room||!mine(m)))out.push(m)});return out};
 /** 면을 owner 가 정한 묶음으로 나눈다 */
 const split=(m,owner)=>{const P=m.geometry.attributes.position,I=m.geometry.index,by=new Map();for(let i=0;i<I.count;i+=3){const k=owner(I.getX(i));if(k===null)continue;if(!by.has(k))by.set(k,[]);const t=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(P,I.getX(i+j)));t.box=new T.Box3().setFromPoints(t);by.get(k).push(t)}return by};
 // 잎마다 잎자루 66점, 잎 187점이 차례로 들어 있다
 const by=split(all(made.olds.pilea.group,/Fern/)[0],i=>{const k=Math.floor(i/253);return k<34?k*2+(i%253<66?0:1):null});assert.equal(by.size,68);
 for(const [a,A] of by)for(const [b,B] of by){
  // 잎자루끼리는 밑줄기에서 함께 난다
  if(a>=b||a%2+b%2===0||a>>1===b>>1)continue;
  for(const s of A)for(const t of B)if(s.box.intersectsBox(t.box))assert.ok(across(s,t)<1e-5,`${a>>1}째와 ${b>>1}째 잎이 ${(across(s,t)*1e3).toFixed(2)}mm 겹침`);
 }
 // 고사리의 줄기는 155점, 작은 잎은 12점씩이다
 let count=0;for(const m of [...all(made.olds.fern.group,/Fern/),...all(room,/Fern/)]){
  const L=m.geometry.attributes.leaf,own=new Int32Array(L.count).fill(-1);for(let i=0;i<L.count;)if(L.getW(i)===0)i+=155;else{own.fill(i,i,i+12);i+=12}
  for(const [k,l] of split(m,i=>own[i]<0?null:own[i])){count++;for(let a=0;a<l.length;a++)for(let b=a+1;b<l.length;b++)assert.ok(across(l[a],l[b])<1e-5,`작은 잎 ${k}이 스스로 ${(across(l[a],l[b])*1e3).toFixed(2)}mm 뚫음`)}
 }
 assert.ok(count>4300,'작은 잎 '+count);
 // 같은 줄기의 잎끼리도 지나지 않고, 벽에 밀려 길게 늘어난 잎이 없다. 줄기는 되돌아가거나 제 몸에 닿지 않는다
 let stems=0;for(const m of [...all(made.olds.fern.group,/Fern/),...all(room,/Fern/)]){
  const {position:P,leaf:L}=m.geometry.attributes,at=i=>new T.Vector3().fromBufferAttribute(P,i),frond=[];
  for(let i=0;i<P.count;)if(L.getW(i)===0){frond.push({line:Array.from({length:31},(_,k)=>[0,1,2,3,4].reduce((c,j)=>c.addScaledVector(at(i+k*5+j),.2),new T.Vector3())),leaves:[]});i+=155}else{
   const v=Array.from({length:12},(_,k)=>at(i+k)),t=[];for(let r=0;r<3;r++)for(let c=0;c<2;c++){const a=r*3+c;t.push([v[a],v[a+3],v[a+4]],[v[a],v[a+4],v[a+1]])}
   t.box=new T.Box3().setFromPoints(v);const long=[1,4,7].reduce((s,k)=>s+v[k].distanceTo(v[k+3]),0);assert.ok(long<.043,`길이 ${long*1e3}mm 인 작은 잎`);frond.at(-1).leaves.push(t);i+=12}
  for(const {line,leaves} of frond){stems++;
   for(let a=0;a<leaves.length;a++)for(let b=a+1;b<leaves.length;b++)if(leaves[a].box.intersectsBox(leaves[b].box))for(const s of leaves[a])for(const t of leaves[b])assert.ok(across(s,t)<1e-5,`${stems}번째 줄기의 ${a}째와 ${b}째 잎이 ${(across(s,t)*1e3).toFixed(2)}mm 겹침`);
   const go=line.slice(1).map((p,i)=>p.clone().sub(line[i])),far=go.map(g=>g.length()),mid=[...far].sort((a,b)=>a-b)[15];assert.ok(Math.max(...far)<mid*2.5&&Math.min(...far)>mid*.25,`${stems}번째 줄기의 마디 ${Math.min(...far)/mid}~${Math.max(...far)/mid}`);
   for(let i=1;i<30;i++)assert.ok(go[i].dot(go[i-1])>far[i]*far[i-1]*.45,`${stems}번째 줄기가 ${i}째 마디에서 꺾임`);
   for(let i=0;i<30;i++){const l=new T.Line3(line[i],line[i+1]);for(let j=i+3;j<=30;j++)assert.ok(l.closestPointToPoint(line[j],true,hit).distanceTo(line[j])>.0035,`${stems}번째 줄기의 ${i}째와 ${j}째 마디가 닿음`)}
  }
 }
 assert.equal(stems,92);
 // 줄기끼리도 지나지 않는다. 창가에서는 바람에 양 끝까지 기울었을 때도 본다
 const cross=(A,B)=>{if(!A.box.intersectsBox(B.box))return 0;let most=0;for(const s of A)if(s.box.intersectsBox(B.box))for(const t of B)if(s.box.intersectsBox(t.box))most=Math.max(most,across(s,t));return most},boxed=l=>{for(const t of l)t.box=new T.Box3().setFromPoints(t);l.box=new T.Box3().setFromPoints(l.flat());return l};
 for(const from of [made.olds.fern.group,room]){const list=[];
  for(const m of all(from,/Fern/)){let sway=false;for(let p=m;p;p=p.parent)sway||=p.name==='Full_Hanging';const L=m.geometry.attributes.leaf,own=new Int32Array(L.count).fill(-1);for(let i=0;i<L.count;)if(L.getW(i)===0){own.fill(i,i,i+155);i+=155}else i+=12;
   for(const l of split(m,i=>own[i]<0?null:own[i]).values())list.push({sway:sway&&from!==room,at:(sway&&from!==room?[-1,-.5,0,.5,1]:[0]).map(w=>boxed(l.map(t=>t.map(p=>p.clone().sub(d.set(...SWING.at)).applyAxisAngle(new T.Vector3(0,0,1),SWING.turn*w).add(d.set(...SWING.at))))))})}
  assert.equal(list.length,46);if(from!==room)assert.ok(list.some(o=>o.sway)&&list.some(o=>!o.sway));
  for(let a=0;a<46;a++)for(let b=a+1;b<46;b++){const A=list[a],B=list[b];for(const s of A.at)for(const t of B.at){if(A.sway&&B.sway&&A.at.indexOf(s)!==B.at.indexOf(t))continue;assert.ok(cross(s,t)<1e-6,`${a}째와 ${b}째 줄기가 서로 지남`)}}}
 // 작은 잎은 다른 줄기도, 다른 줄기의 잎도 지나지 않는다. 한쪽만 흔들리면 기우는 도중까지 본다
 const ways=[-1,-.77,-.5,-.23,0,.23,.5,.77,1];
 for(const from of [made.olds.fern.group,room]){const list=[];let stem=-1;
  for(const m of all(from,/Fern/)){let sway=false;for(let p=m;p;p=p.parent)sway||=p.name==='Full_Hanging'&&from!==room;const L=m.geometry.attributes.leaf,own=[],mine=[];
   for(let i=0;i<L.count;){const line=L.getW(i)===0;if(line)stem++;own.push({line,stem,sway});for(const n=i+(line?155:12);i<n;i++)mine[i]=own.length-1}
   for(const [k,l] of split(m,i=>mine[i]))list.push(Object.assign(own[k],{at:(sway?ways:[0]).map(w=>boxed(w?l.map(t=>t.map(p=>p.clone().sub(d.set(...SWING.at)).applyAxisAngle(new T.Vector3(0,0,1),SWING.turn*w).add(d.set(...SWING.at)))):l))}))}
  assert.ok(list.length>2000&&stem===45,list.length+' '+stem);
  for(let a=0;a<list.length;a++)for(let b=a+1;b<list.length;b++){const A=list[a],B=list[b];if(A.stem===B.stem||A.line&&B.line)continue;
   if(A.sway===B.sway){assert.ok(cross(A.at[0],B.at[0])<1e-6,`${A.stem}째와 ${B.stem}째 줄기의 잎이 서로 지남`);continue}
   for(const s of A.at)for(const t of B.at)assert.ok(cross(s,t)<1e-6,`바람에 ${A.stem}째와 ${B.stem}째 줄기의 잎이 서로 지남`)}}
 // 꽃잎은 저마다 70점이고, 같은 꽃은 물론 옆의 꽃, 꽃병에 꽂힌 줄기와 잎과도 서로 지나지 않는다
 const petals=[];made.olds.vase.group.traverse(m=>{if(m.isMesh&&m.geometry.attributes.leaf?.getW(0)===2)for(const l of split(m,i=>Math.floor(i/70)).values())petals.push(boxed(l))});assert.equal(petals.length,210);
 for(let a=0;a<210;a++)for(let b=a+1;b<210;b++)assert.ok(cross(petals[a],petals[b])<1e-6,`${a}째와 ${b}째 꽃잎이 서로 지남`);
 {const green=[];made.olds.vase.group.traverse(m=>{if(m.isMesh&&!m.geometry.attributes.leaf&&!/Celadon/.test(m.material.name))green.push(boxed([...split(m,()=>0).values()][0]))});assert.equal(green.length,4);
  petals.forEach((p,a)=>{for(const g of green)assert.ok(cross(p,g)<1e-6,`${a}째 꽃잎이 줄기나 잎을 지남`)})}
 // 화분 바닥의 한가운데에서 아래로 내린 곳에 물받침의 윗면이 있다
 const clay=[...split(all(made.olds.pilea.group,/Clay/)[0],()=>0).values()][0],down=[];for(const x of [.004,.012,.022])for(const q of [0,2,4]){
  ray.origin.set(-.483+Math.cos(q)*x,.1106+.03,-.522+Math.sin(q)*x);ray.direction.set(0,-1,0);const y=clay.map(t=>ray.intersectTriangle(...t,false,hit)?hit.y-.1106:null).filter(y=>y!==null&&y>.002).sort((a,b)=>b-a);down.push(y);
  assert.ok(y.length>=2&&y[0]-y.at(-1)<1e-5,'화분과 물받침 사이 '+y)}
});
test('산 물건은 어느 자리에 놓아도, 새싹이 얼마나 자라도 커튼을 뚫지 않는다',async()=>{
 const {T,room,slots,Book,wares,put}=await furnish(),G=.003,book=new Book(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 /** 앞에서 본 칸마다 가장 앞(way 1)이나 뒤(way -1)의 z 를 채운다 */
 const fill=(m,into,way)=>{const P=m.geometry.attributes.position,I=m.geometry.index,n=I?I.count:P.count,at=(v,i)=>v.fromBufferAttribute(P,I?I.getX(i):i).applyMatrix4(m.matrixWorld);
  for(let i=0;i<n;i+=3){at(a,i);at(b,i+1);at(c,i+2);if(Math.min(a.y,b.y,c.y)>.42||Math.max(a.x,b.x,c.x)<-.6)continue;const k=Math.ceil(Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c))/G*1.5)||1;
   for(let u=0;u<=k;u++)for(let w=0;u+w<=k;w++){const s=u/k,t=w/k,r=1-s-t,key=Math.round((a.x*r+b.x*s+c.x*t)/G)+'/'+Math.round((a.y*r+b.y*s+c.y*t)/G),z=a.z*r+b.z*s+c.z*t;if(!into.has(key)||way*(z-into.get(key))>0)into.set(key,z)}}};
 const cloth=new Map();room.traverse(m=>{if(m.isMesh&&/LinenDrape/.test(m.material.name))fill(m,cloth,1)});assert.ok(cloth.size>5000);let least=9,cells=0;
 for(const w of wares)for(const s of slots.filter(s=>!s.wall&&!s.hang&&book.fits(w.id,s.id)))for(const grown of w.id==='sprout'?[0,17/28,.75,24/28,1]:[0])put(w.id,s.id,grown,o=>{
  const back=new Map();o.traverse(m=>{if(m.isMesh&&!m.isPoints)fill(m,back,-1)});
  for(const [k,z] of back)if(cloth.has(k)){cells++;const gap=z-cloth.get(k);least=Math.min(least,gap);assert.ok(gap>.002,`${w.id} ${s.id} ${grown} 커튼 속 ${(gap*1e3).toFixed(1)}mm ${k}`)}
 });
 assert.ok(cells>500,cells+' '+least);if(process.env.SHOW)console.log(cells,least);
});
test('화분과 꽃병, 안경은 어느 자리에 놓아도 벽과 커튼, 창틀, 옆의 물건을 뚫지 않고, 잎자루와 찻잔 손잡이는 제자리에 붙어 있다',async()=>{
 const {T,room,made,SWING,SPOTS,BOARD,cords,slots,Book}=await furnish(),v=new T.Vector3(),mine=m=>{for(let p=m;p;p=p.parent)if(p.name.startsWith('thing:'))return true;return false};
 const points=(group,test,all=true)=>{const out=[];group.traverse(m=>{if(!m.isMesh||!test.test(m.material.name)||!all&&mine(m))return;const P=m.geometry.attributes.position;for(let i=0;i<P.count;i++)out.push(v.fromBufferAttribute(P,i).applyMatrix4(m.matrixWorld).clone())});return out};
 const wall=Math.max(...points(room,/Plaster/,false).map(p=>p.z).filter(z=>z<-.6)),front=new Map(),key=(x,y)=>Math.round(x/.012)+'/'+Math.round(y/.05);
 for(const p of points(room,/LinenDrape/,false)){const k=key(p.x,p.y);front.set(k,Math.max(front.get(k)??-9,p.z))}
 assert.ok(front.size>200);
 const book=new Book(),home=id=>made.olds[id].from??SPOTS[made.olds[id].home].at;
 for(const id of ['pilea','fern']){
  const green=points(made.olds[id].group,/Fern/),from=home(id);assert.ok(green.length>5000);
  for(const s of slots.filter(s=>book.fits(id,s.id)))for(const p of green){
   const x=p.x-from[0]+SPOTS[s.id].at[0],y=p.y-from[1]+SPOTS[s.id].at[1],z=p.z-from[2]+SPOTS[s.id].at[2];
   assert.ok(z>wall,`${id} ${s.id} 벽 뒤 ${z}`);assert.ok(z>=(front.get(key(x,y))??-9),`${id} ${s.id} 커튼 뒤 ${[x,y,z]}`)
  }
 }
 // 선반의 고사리도 벽 앞에 있다
 for(const p of points(room,/Fern/,false))assert.ok(p.z>wall,'선반 '+p.z);
 // 창턱에 나란히 놓은 필레아와 꽃병
 const pot=points(made.olds.vase.group,/Celadon/).map(p=>p.sub(v.set(...home('vase'))).clone()),wide=y=>Math.max(0,...pot.filter(p=>Math.abs(p.y-y)<.006).map(p=>Math.hypot(p.x,p.z))),memo=new Map();
 const leaves=points(made.olds.pilea.group,/Fern/).map(p=>p.sub(v.set(...home('pilea'))).clone());
 for(const [a,b] of [['pot','ledge'],['ledge','pot'],['ledge','sill'],['sill','ledge']]){
  const dx=SPOTS[a].at[0]-SPOTS[b].at[0],dz=SPOTS[a].at[2]-SPOTS[b].at[2];
  for(const p of leaves){const h=Math.round(p.y/.004)*.004;if(!memo.has(h))memo.set(h,wide(h));assert.ok(Math.hypot(p.x+dx,p.z+dz)>memo.get(h),`${a} ${b} 꽃병 속 ${p.toArray()}`)}
 }
 // 안경은 테와 다리 끝이 함께 책상에 닿는다
 for(const kind of [/Brass/,/Horn/]){const low=Math.min(...points(made.olds.glasses.group,kind).map(p=>p.y));assert.ok(low>-.0002&&low<.0008,kind+' '+low)}
 // 창턱과 고리에 놓은 것은 창살과 유리를 뚫지 않는다. 창틀은 실제 방에서 잰다
 const bars=[];room.traverse(m=>{
  if(!m.isMesh||mine(m)||!/Oak|Walnut|Birch/.test(m.material.name))return;
  // 이어진 조각마다 상자를 구한다
  const P=m.geometry.attributes.position,I=m.geometry.index,f=Array.from({length:P.count},(_,i)=>i),find=i=>{while(f[i]!==i)i=f[i]=f[f[i]];return i},same=new Map(),box=new Map();
  for(let i=0;i<P.count;i++){const k=[P.getX(i),P.getY(i),P.getZ(i)].map(x=>x.toFixed(4)).join();if(same.has(k))f[find(i)]=find(same.get(k));else same.set(k,i)}
  for(let i=0;i<I.count;i+=3){const a=find(I.getX(i));f[find(I.getX(i+1))]=a;f[find(I.getX(i+2))]=find(a)}
  for(let i=0;i<P.count;i++){const k=find(i);if(!box.has(k))box.set(k,new T.Box3());box.get(k).expandByPoint(v.fromBufferAttribute(P,i).applyMatrix4(m.matrixWorld))}
  for(const b of box.values())if(b.max.x>-1.81&&b.min.x<-.17&&b.max.x<-.13&&b.max.y>.1&&b.max.z<-.55&&b.min.z<-.58)bars.push(b);
 });
 assert.ok(bars.length>=13,'창틀 조각 '+bars.length);
 for(const id of ['pilea','fern','vase']){
  const all=points(made.olds[id].group,/./),from=home(id);
  for(const s of slots.filter(s=>['sill','ledge','pot','hang','hook'].includes(s.id)&&book.fits(id,s.id))){
   const by=new T.Vector3(...SPOTS[s.id].at).sub(new T.Vector3(...from));
   for(const p of all){v.copy(p).add(by);assert.ok(v.z>-.6415&&!bars.some(b=>b.containsPoint(v)),`${id} ${s.id} 창틀 ${v.toArray()}`);assert.ok(v.y>.1295||v.z<-.448&&v.z>-.605,`${id} ${s.id} 창턱 밖 ${v.toArray()}`)}
  }
 }
 // 선반의 고사리는 선반(윗면 y .850, 앞 끝 z -.494) 속으로 들어가지 않는다
 for(const p of points(room,/Fern/,false))if(p.x>.24&&p.x<1.62&&p.z<-.494)assert.ok(p.y>=.8498||p.y<.818,'선반 속 '+p.toArray());
 // 필레아의 잎자루 끝은 잎의 뒷면에 닿고, 앞면으로 나오지 않는다. 잎마다 잎자루 66점, 잎 187점이 차례로 들어 있다
 const g=made.olds.pilea.group,mesh=[];g.traverse(o=>{if(o.isMesh&&/Fern/.test(o.material.name))mesh.push(o)});const {position:P}=mesh[0].geometry.attributes,I=mesh[0].geometry.index,tri=new T.Triangle(),n=new T.Vector3(),q=new T.Vector3();
 for(let k=0;k<34;k++){
  const at=k*253,face=[];for(let i=0;i<I.count;i+=3)if(I.getX(i)>=at+66&&I.getX(i)<at+253)face.push([0,1,2].map(j=>I.getX(i+j)));
  // 끝의 점뿐 아니라 점을 둥글게 잇는 여섯 변도 잎의 뒤에 있다
  for(let e=30;e<84;e++){const f=(e-66)%3;if(e<66)q.fromBufferAttribute(P,at+e);else q.fromBufferAttribute(P,at+60+Math.floor((e-66)/3)).lerp(v.fromBufferAttribute(P,at+60+(Math.floor((e-66)/3)+1)%6),(f+1)/4);let least=9,over=0;for(const [a,b,d] of face){tri.a.fromBufferAttribute(P,a);tri.b.fromBufferAttribute(P,b);tri.c.fromBufferAttribute(P,d);tri.closestPointToPoint(q,v);const far=v.distanceTo(q);if(far<least){least=far;tri.getNormal(n);over=q.clone().sub(v).dot(n)}}if(e>=60)assert.ok(least<.0002,`${k}째 잎자루 끝이 잎에서 ${least*1e3}mm`);assert.ok(least>.004||over<1e-6,`${k}째 잎 앞면으로 ${over*1e3}mm`)}
 }
 // 화분을 건 끈 세 가닥은 잎과 줄기를 지나지 않는다
 const cut=(from,test,a,b,thick)=>{
  const way=b.clone().sub(a),long=way.length(),ray=new T.Ray(a,way.normalize()),A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),on=new T.Vector3(),near=(p,q)=>ray.distanceSqToSegment(p,q,on)<thick*thick&&on.distanceTo(a)<long+thick;let n=0;
  from.traverse(m=>{if(!m.isMesh||!test.test(m.material.name))return;const P=m.geometry.attributes.position,I=m.geometry.index;for(let i=0;i<I.count;i+=3){A.fromBufferAttribute(P,I.getX(i));B.fromBufferAttribute(P,I.getX(i+1));C.fromBufferAttribute(P,I.getX(i+2));if(near(A,B)||near(B,C)||near(C,A)||ray.intersectTriangle(A,B,C,false,on)&&on.distanceTo(a)<long)n++}});return n};
 // 바람에 양 끝까지 기운 잎은, 거꾸로 기울인 끈과 견준다
 const windy=made.olds.fern.group.getObjectByName('Full_Hanging'),still=(from,a,b,thick,why)=>{assert.equal(cut(from,/Fern/,a,b,thick),0,why);
  if(from===made.olds.fern.group)for(const way of [-1,-.5,.5,1]){const lean=p=>p.clone().sub(v.set(...SWING.at)).applyAxisAngle(new T.Vector3(0,0,1),-SWING.turn*way).add(v.set(...SWING.at));assert.equal(cut(windy,/Fern/,lean(a),lean(b),thick),0,why+' 흔들릴 때 '+way)}};
 assert.ok(windy.children.length>0);
 const base=new T.Vector3(...SPOTS.pot.at),spot=(p,by)=>new T.Vector3(...p).add(by),ring=y=>Array.from({length:49},(_,i)=>[Math.cos(i/24*Math.PI)*(BOARD.r-.0034),y,Math.sin(i/24*Math.PI)*(BOARD.r-.0034)]);
 for(const [a,b] of cords())assert.equal(cut(made.olds.pilea.group,/Fern/,spot(a,base),spot(b,base),.0013),0,'필레아와 끈');
 {const l=ring(BOARD.ring);for(let i=0;i<48;i++)assert.equal(cut(made.olds.pilea.group,/Fern/,spot(l[i],base),spot(l[i+1],base),.0024),0,'필레아와 나무 테')}
 for(const [from,x,z] of [[made.olds.fern.group,-.857,-.396],[room,1.164,-.536]]){
  // 끈 조각의 아래쪽 여섯 점과 그 위의 여섯 점
  const cord=points(from,/Birch/,from!==room).filter(p=>Math.hypot(p.x-x,p.z-z)<.09&&p.y>(from===room?.9:.62)&&p.y<1.4).sort((a,b)=>a.y-b.y),low=cord.filter(p=>p.y<cord[0].y+.02),high=cord.filter(p=>p.y>cord[0].y+.3),mean=l=>l.reduce((a,b)=>a.add(b),new T.Vector3()).divideScalar(l.length);
  assert.equal(low.length,18);assert.equal(high.length,18);const end=mean(high);
  for(let k=0;k<3;k++){const q=low[0],mine=low.filter(p=>p.distanceTo(q)<.02);assert.equal(mine.length,6);low.splice(0,low.length,...low.filter(p=>!mine.includes(p)));still(from,mean(mine),end,.0015,'고사리와 끈 '+x)}
 }
 // 옆 고리의 받침 끈: 고사리가 제자리에 있을 때와 옆 고리로 옮겼을 때. 받침은 자리의 방향으로 돌아가 있을 수 있다
 for(const [slot,dx] of [['hook',0],['hang',SPOTS.hang.at[0]-SPOTS.hook.at[0]]]){
  const {at,face}=SPOTS[slot],c=new T.Vector3(at[0]+dx,at[1],at[2]),top=c.clone().add(new T.Vector3(0,BOARD.top,0));
  for(const turn of [0,face])for(const [a,b] of cords(turn))still(made.olds.fern.group,spot(a,c),spot(b,c),.0014,'고사리와 옆 받침 끈 '+slot);
  {const l=ring(BOARD.ring);for(let i=0;i<48;i++)still(made.olds.fern.group,spot(l[i],c),spot(l[i+1],c),.0024,'고사리와 옆 나무 테 '+slot)}
  still(made.olds.fern.group,top,c.clone().add(new T.Vector3(0,1.2,0)),.0018,'고사리와 옆 고리의 줄 '+slot);
 }
 // 고사리의 작은 잎은 모두 줄기에서 나고, 줄기와 잎은 화분을 뚫지 않는다. 줄기는 한 마디에 다섯 점, 31마디다
 for(const [from,x,z,rim] of [[made.olds.fern.group,-.857,-.396,.654],[room,1.164,-.536,.970]]){
  let count=0;const shell=[];
  from.traverse(m=>{if(m.isMesh&&/Ivory/.test(m.material.name)){const P=m.geometry.attributes.position,I=m.geometry.index;for(let i=0;i<I.count;i+=3){const t=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(P,I.getX(i+j)).applyMatrix4(m.matrixWorld));if(t.every(p=>Math.hypot(p.x-x,p.z-z)<.09&&p.y<rim+.001&&p.y>rim-.12))shell.push(t)}}});assert.ok(shell.length>300);
  const box=new T.Box3().setFromPoints(shell.flat()),ray=new T.Ray(),hit=new T.Vector3();
  from.traverse(m=>{
   if(!m.isMesh||!/Fern/.test(m.material.name)||from===room&&mine(m))return;
   const {position:P,leaf:L}=m.geometry.attributes,I=m.geometry.index,sway=(p,way)=>way?p.sub(v.set(...SWING.at)).applyAxisAngle(new T.Vector3(0,0,1),SWING.turn*way).add(v.set(...SWING.at)):p,at=(i,way=0)=>sway(new T.Vector3().fromBufferAttribute(P,i),way),lines=[],base=[];let hangs=false;for(let p=m;p;p=p.parent)hangs||=p.name==='Full_Hanging';
   for(let i=0;i<P.count;){if(L.getW(i)===0){const ring=[];for(let k=0;k<31;k++){const c=new T.Vector3();for(let j=0;j<5;j++)c.addScaledVector(at(i+k*5+j),.2);ring.push(c)}for(let k=0;k<30;k++)lines.push(new T.Line3(ring[k],ring[k+1]));i+=155}else{assert.ok(Math.abs(L.getW(i)-1.0625)<1e-6);base.push(at(i+1));i+=12}}
   for(const p of base){let least=9;for(const l of lines)least=Math.min(least,l.closestPointToPoint(p,true,hit).distanceTo(p));assert.ok(least<1e-5,`${x} 줄기에서 ${least*1e3}mm 떨어진 잎`);count++}
   for(const way of hangs?[-1,0,1]:[0])for(let i=0;i<I.count;i+=3)for(let j=0;j<3;j++){const a=at(I.getX(i+j),way),b=at(I.getX(i+(j+1)%3),way),far=a.distanceTo(b);if(far<1e-7||!box.intersectsBox(new T.Box3().setFromPoints([a,b])))continue;ray.set(a,b.sub(a).divideScalar(far));for(const t of shell)if(ray.intersectTriangle(...t,false,hit)&&hit.distanceTo(a)<far)assert.fail(`${x} 화분을 뚫음 ${hit.toArray().map(q=>q.toFixed(4))} 종류 ${L.getW(I.getX(i))}`)}
  });
  assert.ok(count>1800,'잎 '+count);
 }
 // 꽃술 알갱이는 저마다 바탕에 닿는다. 꽃술 하나는 바탕 105점과 알갱이 150개(6점씩)다
 made.olds.vase.group.traverse(m=>{
  const P=m.geometry?.attributes.position,I=m.geometry?.index,L=m.geometry?.attributes.leaf;if(!L||L.getW(0)!==3)return;assert.equal(P.count%1005,0);const A=new T.Triangle(),n=new T.Vector3(),q=new T.Vector3();
  for(let h=0;h<P.count;h+=1005){const face=[];for(let i=0;i<I.count;i+=3)if([0,1,2].every(j=>I.getX(i+j)>=h&&I.getX(i+j)<h+105)){const t=new T.Triangle(...[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(P,I.getX(i+j))));if(t.getArea()>1e-12)face.push(t)}
   for(let k=0;k<150;k++){let low=9;const s=h+105+k*6;for(let j=1;j<6;j++){q.fromBufferAttribute(P,s+j);let least=9,over=0;for(const t of face){t.closestPointToPoint(q,v);const far=v.distanceTo(q);if(far<least){least=far;t.getNormal(n);over=n.dot(q.clone().sub(v))}}low=Math.min(low,over)}assert.ok(low<=1e-6,`${k}째 알갱이가 ${low*1e3}mm 떠 있음`)}}
 });
 // 커피의 가장자리는 잔 안쪽 벽 속에 살짝 묻혀 틈이 없고, 밖으로 나오지 않는다
 const brew=points(made.olds.cup.group,/Coffee/),china=[];made.olds.cup.group.traverse(o=>{if(o.isMesh&&/Porcelain/.test(o.material.name))china.push(o)});
 {const [x,z]=[-.598,.138],edge=[...brew].sort((a,b)=>Math.hypot(b.x-x,b.z-z)-Math.hypot(a.x-x,a.z-z)).slice(0,72),g=china[0].geometry,I=g.index,A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),hit=new T.Vector3();
  for(const p of edge){const ray=new T.Ray(new T.Vector3(x,p.y,z),new T.Vector3(p.x-x,0,p.z-z).normalize()),wall=[];for(let i=0;i<I.count;i+=3){A.fromBufferAttribute(g.attributes.position,I.getX(i));B.fromBufferAttribute(g.attributes.position,I.getX(i+1));C.fromBufferAttribute(g.attributes.position,I.getX(i+2));if(ray.intersectTriangle(A,B,C,false,hit))wall.push(hit.distanceTo(ray.origin))}
   const far=Math.hypot(p.x-x,p.z-z);assert.ok(wall.length>=2&&far>Math.min(...wall)&&far<Math.max(...wall)-.0005,`커피 ${far} 벽 ${wall}`)}}
 // 찻잔 손잡이의 두 끝은 잔 벽 두께(3.4mm) 안에 묻히고, 잔의 굽은 받침에 닿는다
 const [bowl,hold,plate]=(()=>{const l=[];made.olds.cup.group.traverse(o=>{if(o.isMesh&&/Porcelain/.test(o.material.name))l.push(o.geometry.attributes.position)});return l})(),[cx,cz]=[-.598,.138],r=(a,i)=>Math.hypot(a.getX(i)-cx,a.getZ(i)-cz);
 const outer=y=>{let best=0,near=9;for(let i=0;i<bowl.count;i++){const d=Math.abs(bowl.getY(i)-y);if(d<.0035){best=Math.max(best,r(bowl,i));near=Math.min(near,d)}}assert.ok(near<.0035);return best};
 for(let i=0;i<hold.count;i++)if(i<16||i>=hold.count-16){const d=outer(hold.getY(i))-r(hold,i);assert.ok(d>.0002&&d<.0040,'손잡이 끝 '+d*1e3)}
 let foot=9;for(let i=0;i<bowl.count;i++)foot=Math.min(foot,bowl.getY(i));const under=[];for(let i=0;i<plate.count;i++)if(Math.abs(r(plate,i)-.0312)<.005&&plate.getY(i)>.004)under.push(plate.getY(i));
 assert.ok(under.length&&foot>Math.min(...under)-.0002&&foot<Math.max(...under)+.0002,`굽 ${foot} 받침 ${Math.min(...under)}~${Math.max(...under)}`);
});
