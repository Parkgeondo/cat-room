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
