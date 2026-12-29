// GLB 를 읽고, 쓰는 자료만 다시 담는다.
const SIZE={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16},KIND={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
export function open(file){
 if(file.toString('latin1',0,4)!=='glTF')throw Error('GLB 파일이 아닙니다');
 const n=file.readUInt32LE(12),json=JSON.parse(file.subarray(20,20+n).toString('utf8')),bin=file.subarray(28+n),fresh=new Map();
 const bytes=v=>fresh.get(v)??bin.subarray(json.bufferViews[v].byteOffset??0,(json.bufferViews[v].byteOffset??0)+json.bufferViews[v].byteLength);
 const part=(v,o,type,count)=>{const b=bytes(v),A=KIND[type];return new A(Uint8Array.from(b.subarray(o??0,(o??0)+count*A.BYTES_PER_ELEMENT)).buffer)};
 return {json,
  /** 자료를 풀어서 준다. 바뀌는 점만 적힌 것도 모두 펼친다 */
  read(k){const a=json.accessors[k],w=SIZE[a.type];if(a.bufferView!==undefined&&json.bufferViews[a.bufferView].byteStride&&json.bufferViews[a.bufferView].byteStride!==w*KIND[a.componentType].BYTES_PER_ELEMENT)throw Error('띄엄띄엄 놓인 자료');
   const out=a.bufferView===undefined?new KIND[a.componentType](a.count*w):part(a.bufferView,a.byteOffset,a.componentType,a.count*w);
   if(a.sparse){const at=part(a.sparse.indices.bufferView,a.sparse.indices.byteOffset,a.sparse.indices.componentType,a.sparse.count),by=part(a.sparse.values.bufferView,a.sparse.values.byteOffset,a.componentType,a.sparse.count*w);at.forEach((i,n)=>out.set(by.subarray(n*w,n*w+w),i*w))}
   return out},
  add(array,type,target,range=false){
   const w=SIZE[type],a={bufferView:json.bufferViews.length,componentType:+Object.keys(KIND).find(k=>KIND[k]===array.constructor),count:array.length/w,type};
   if(range){a.min=Array(w).fill(Infinity);a.max=Array(w).fill(-Infinity);array.forEach((v,i)=>{a.min[i%w]=Math.min(a.min[i%w],v);a.max[i%w]=Math.max(a.max[i%w],v)})}
   fresh.set(json.bufferViews.length,Buffer.from(array.buffer,array.byteOffset,array.byteLength));json.bufferViews.push({buffer:0,byteLength:array.byteLength,...(target?{target}:{})});json.accessors.push(a);return json.accessors.length-1},
  /** 셰이프 키가 옮기는 거리. 움직이는 점이 적으면 그 점만 적는다 */
  shape(d){
   const at=[];for(let i=0;i<d.length;i+=3)if(d[i]||d[i+1]||d[i+2])at.push(i/3);
   const id=this.add(d,'VEC3',34962,true);if(at.length*14>d.length*4*.9)return id;
   const a=json.accessors[id];delete a.bufferView;if(!at.length)return id;
   const view=b=>{fresh.set(json.bufferViews.length,Buffer.from(b.buffer));json.bufferViews.push({buffer:0,byteLength:b.byteLength});return json.bufferViews.length-1};
   a.sparse={count:at.length,indices:{bufferView:view((d.length/3>65535?Uint32Array:Uint16Array).from(at)),componentType:d.length/3>65535?5125:5123},values:{bufferView:view(Float32Array.from(at.flatMap(i=>[...d.subarray(i*3,i*3+3)])))}};return id},
  save(){
   const used=new Map(),views=new Map(),accessors=[],bufferViews=[],chunks=[];let off=0;
   const view=v=>{if(!views.has(v)){const d=bytes(v),pad=(4-d.length%4)%4;views.set(v,bufferViews.length);bufferViews.push({...json.bufferViews[v],byteOffset:off,byteLength:d.length});chunks.push(d,Buffer.alloc(pad));off+=d.length+pad}return views.get(v)};
   const keep=k=>{if(!used.has(k)){const a=structuredClone(json.accessors[k]);used.set(k,accessors.length);accessors.push(a);if(a.bufferView!==undefined)a.bufferView=view(a.bufferView);if(a.sparse){a.sparse.indices.bufferView=view(a.sparse.indices.bufferView);a.sparse.values.bufferView=view(a.sparse.values.bufferView)}}return used.get(k)};
   for(const m of json.meshes)for(const p of m.primitives){for(const k in p.attributes)p.attributes[k]=keep(p.attributes[k]);if(p.indices!==undefined)p.indices=keep(p.indices);for(const t of p.targets??[])for(const k in t)t[k]=keep(t[k])}
   for(const s of json.skins??[])if(s.inverseBindMatrices!==undefined)s.inverseBindMatrices=keep(s.inverseBindMatrices);
   for(const i of json.images??[])if(i.bufferView!==undefined)i.bufferView=view(i.bufferView);
   Object.assign(json,{accessors,bufferViews,buffers:[{byteLength:off}]});delete json.animations;
   let text=Buffer.from(JSON.stringify(json));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,' ')]);
   const head=Buffer.alloc(20),next=Buffer.alloc(8);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+off,8);head.writeUInt32LE(text.length,12);head.write('JSON',16);next.writeUInt32LE(off,0);next.write('BIN\0',4);
   return Buffer.concat([head,text,next,...chunks]);
  }};
}
