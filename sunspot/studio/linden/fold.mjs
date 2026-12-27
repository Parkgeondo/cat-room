// 식빵 자세의 살갗(cat.glb 의 Fold)을 다시 빚어 cat.glb 에 써넣는다: node studio/linden/fold.mjs
// pose.ts 의 LOAF 나 willow/rig.mjs 의 식빵 값을 바꾸면 다시 돌린다. 다른 자료는 건드리지 않는다.
import {rigTransform} from '../willow/rig.mjs';
import {rolldown} from 'rolldown';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('.',import.meta.url)),file=here+'cat.glb';
const bundle=await rolldown({input:here+'fold.ts',plugins:[{name:'rig',transform(code,id){
 if(id.endsWith('rig_tabby.json'))return readFileSync(here+'rig.json','utf8');
 return rigTransform(code,id);
}}]});
const {code}=(await bundle.generate({format:'esm'})).output[0];
await bundle.close();
const {bake}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

const glb=readFileSync(file),size=glb.readUInt32LE(12),json=JSON.parse(glb.subarray(20,20+size).toString('utf8'));
const mesh=json.meshes[0],accessor=json.accessors[mesh.primitives[0].targets[mesh.extras.targetNames.indexOf('Fold')].POSITION],view=json.bufferViews[accessor.bufferView];
if(accessor.sparse||accessor.componentType!==5126||view.byteStride)throw Error('Fold 가 놓인 모양이 다릅니다');
const delta=bake(new Uint8Array(glb));
if(delta.length!==accessor.count*3||!delta.every(Number.isFinite))throw Error('빚은 값이 이상합니다');
const min=[0,0,0],max=[0,0,0];delta.forEach((v,i)=>{min[i%3]=Math.min(min[i%3],v);max[i%3]=Math.max(max[i%3],v)});

// 값의 가장 작은 것과 큰 것이 바뀌므로 머리말도 고쳐 쓴다 (4바이트 단위로 빈칸을 채운다)
Object.assign(accessor,{min,max});
const bin=Buffer.from(glb.subarray(20+size));Buffer.from(delta.buffer).copy(bin,8+(view.byteOffset??0)+(accessor.byteOffset??0));
const text0=Buffer.from(JSON.stringify(json)),text=Buffer.concat([text0,Buffer.alloc((4-text0.length%4)%4,' ')]);
// 얼굴은 그대로이므로 수염도 옮기지 않는다
for(const p of mesh.primitives.slice(1)){
 const a=json.accessors[p.targets[mesh.extras.targetNames.indexOf('Fold')].POSITION],put=(v,o)=>{const from=8+(json.bufferViews[v].byteOffset??0)+(o??0);return n=>bin.fill(0,from,from+n)};
 if(a.sparse)put(a.sparse.values.bufferView,a.sparse.values.byteOffset)(a.sparse.count*12);else if(a.bufferView!==undefined)put(a.bufferView,a.byteOffset)(a.count*12);
}
const head=Buffer.from(glb.subarray(0,20));head.writeUInt32LE(20+text.length+bin.length,8);head.writeUInt32LE(text.length,12);
writeFileSync(file,Buffer.concat([head,text,bin]));
console.log('Fold',min.map(v=>(v*1000).toFixed(1)).join(' '),'~',max.map(v=>(v*1000).toFixed(1)).join(' '),'mm');
