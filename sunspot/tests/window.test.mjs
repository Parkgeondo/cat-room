import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';
import {rigTransform} from '../studio/willow/rig.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
let app;
before(async()=>{
 const build=await rolldown({input:root+'tests/motion.ts',plugins:[{name:'rig',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync(root+'studio/linden/rig.json','utf8');
  if(id.endsWith('hodu.ts'))return code+'\nexport {fur,eyes};';
  if(id.endsWith('motion.ts'))return code+`
   export {G,softMat} from '../src/gfx/soft';
   export {irisMat,corneaMat} from '../src/cat/eyeMats';
   export {fur,eyes} from '../src/cat/hodu';
   export {ShaderLib,MeshStandardMaterial} from 'three';`;
  return rigTransform(code,id);
 }}]});
 const code=(await build.generate({format:'esm'})).output[0].code;
 await build.close();
 app=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
});
test('털과 홍채, 각막은 방의 날씨를 함께 받고 낮이면 시간에 관계없이 배율이 1이다',()=>{
 const fur=app.softMat(),std=new app.MeshStandardMaterial();
 std.name='CAT_Eye';
 const iris=app.irisMat(std),glass=app.corneaMat();
 app.fur(fur,{value:0},{value:null},{value:0});
 for(const m of [iris,glass])app.eyes(m,{value:0},{value:null});
 assert.deepEqual(app.G.uWeather.value.toArray(),[0,0,0]);
 for(const [m,use] of [[fur,'room*ambient'],[iris,'.23*sparkle'],[glass,'sparkle*vec3(.62']]){
  const shader={...app.ShaderLib.lambert,uniforms:{}};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uWeather,app.G.uWeather);
  const f=shader.fragmentShader.replace(/\s/g,'');
  assert.ok(f.includes('uniformvec3uWeather;')&&f.includes(use),m.customProgramCacheKey());
  assert.ok(f.includes(m===fur?'ambient=catLight(vWPos)':'sparkle=eyeLight('));
  assert.ok(f.includes('vec3catLight(vec3p){if(uWeather.x==0.&&uWeather.y==0.)returnvec3(1.);'));
 }
});
test('방석은 딛는 높이보다 도톰하고, 제자리 안에 있으며, 천에 틈이나 뒤집힌 곳이 없다',()=>{
 for(const r of app.plump()){
  const at=JSON.stringify(r),{spot:s,cloth,cord}=r;
  assert.ok(r.middle>14&&r.middle<28&&r.half>6,at);
  assert.equal(r.down,0,at);assert.equal(r.torn,0,at);
  for(const b of [cloth,cord]){assert.ok(b.min.x>s.x-s.w/2-.001&&b.max.x<s.x+s.w/2+.001&&b.min.z>s.z-s.d/2-.001&&b.max.z<s.z+s.d/2+.001&&b.min.y>=0,at)}
 }
});
test('앉거나 엎드리면 방석이 살갗에 닿은 만큼 눌리고, 떠나면 다시 부푼다',()=>{
 const raw=readFileSync(root+'studio/linden/cat.glb'),glb=new Uint8Array(raw);
 for(const pose of ['sit','loaf']){
  // 바이트를 Buffer 로 넘겨도 같은 결과가 나온다
  assert.deepEqual(app.squash(raw,pose),app.squash(glb,pose));
  const r=app.squash(glb,pose),at=pose+' '+JSON.stringify(r);
  assert.ok(r.finite&&r.points>800,at);
  assert.ok(r.pressed>10&&r.most<45,at);
  assert.ok(r.sunk<3&&r.near<1,at);
  assert.ok(r.shake<.6,at);
  assert.ok(r.left>.9&&r.mark<.6,at);
  // 꼬리는 천을 누르지 않고 그 위에 얹힌다
  assert.ok(r.tails>100&&r.laid>10&&r.under<3&&r.brush<4,at);assert.ok(r.dip<1,at);assert.ok(r.tremble<.2,at);
  // 엉덩이가 내려오고 올라가는 동안에는 천에서 떨어져 있다
  assert.ok(r.clear>25,at);
 }
});
test('식빵을 구우면 엉덩이가 알맞게 둥글고, 꼬리가 몸에 붙고, 뒷발이 몸 밑에 숨고, 배가 바닥에 닿는다',()=>{
 // 뒷발을 가리려고 살을 바닥까지 곧게 끌어내려 엉덩이가 칼로 자른 듯했고(round 1.6), 흰 뒷발이 배 옆으로 31mm 나왔다
 // 그 뒤에는 꼬리 밑이 뒤로 132mm 까지 부풀어 엉덩이가 상자 같았고(back), 꼬리가 몸에서 27mm 떨어져 뻗었다(loose)
 for(const side of [1,-1]){
  const r=app.bread(readFileSync(root+'studio/linden/cat.glb'),1,side),at=side+' '+JSON.stringify(r);
  assert.ok(r.round>5,at);assert.ok(r.back<112,at);assert.ok(r.loose<9,at);assert.ok(r.paws<-3,at);assert.ok(r.gap<3,at);
 }
});
test('식빵을 굽고 일어서는 동안 발이 구겨지지 않는다',()=>{
 // 다 접힌 발에 맞춘 살(Fold)이 발을 접기 전부터 섞여, 엎드리는 도중에 앞발이 종이처럼 구겨졌다(.09)
 const r=app.crumple(readFileSync(root+'studio/linden/cat.glb')),at=JSON.stringify(r);
 assert.ok(r.edges>5000,at);assert.ok(r.most<.05,at);
});
test('새들은 한 번 울고 3초에서 11초쯤 쉰다',()=>{
 let a=3;const dice=()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 for(let i=0;i<200;i++){const t=app.pause(dice);assert.ok(t>=3&&t<=11)}
});
/** room.glb 에서 창 둘레의 나무 조각마다 [작은 구석, 큰 구석] */
function frame(){
 const glb=readFileSync(root+'studio/miniature/room.glb'),json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString('utf8')),bin=20+glb.readUInt32LE(12)+8,out=[];
 const read=id=>{const a=json.accessors[id],w=json.bufferViews[a.bufferView],[Type,b]={5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]}[a.componentType],n=a.type==='VEC3'?3:1,from=bin+(w.byteOffset??0)+(a.byteOffset??0);return new Type(Uint8Array.from(glb.subarray(from,from+a.count*n*b)).buffer)};
 for(const node of json.nodes){if(node.mesh===undefined)continue;assert.ok(!node.matrix&&!node.rotation,'돌린 조각');for(const p of json.meshes[node.mesh].primitives){
  if(!/Oak|Walnut|Birch/.test(json.materials[p.material].name))continue;
  const P=read(p.attributes.POSITION),I=read(p.indices),n=P.length/3,s=node.scale??[1,1,1],t=node.translation??[0,0,0],f=Array.from({length:n},(_,i)=>i),find=i=>{while(f[i]!==i)i=f[i]=f[f[i]];return i},same=new Map(),box=new Map(),at=i=>[0,1,2].map(c=>P[i*3+c]*s[c]+t[c]);
  for(let i=0;i<n;i++){const k=at(i).map(x=>x.toFixed(4)).join();if(same.has(k))f[find(i)]=find(same.get(k));else same.set(k,i)}
  for(let i=0;i<I.length;i+=3){const a=find(I[i]);f[find(I[i+1])]=a;f[find(I[i+2])]=find(a)}
  for(let i=0;i<n;i++){const k=find(i),q=at(i),b=box.get(k);if(!b)box.set(k,[[...q],[...q]]);else for(let c=0;c<3;c++){b[0][c]=Math.min(b[0][c],q[c]);b[1][c]=Math.max(b[1][c],q[c])}}
  for(const b of box.values())if(b[0][0]>-1.81&&b[1][0]<-.13&&b[1][1]>.1&&b[1][2]<-.55)out.push(b);
 }}
 return out;
}
test('창유리 여섯 장이 창틀 칸을 꼭 채우고, 앞뒤를 가리지 않게 비쳐 보인다',()=>{
 const glass=app.windowGlass(),{position:P,size:S,uv:U}=glass.geometry.attributes,I=glass.geometry.index,m=glass.material;
 assert.equal(P.count,24);assert.equal(I.count,36);assert.ok(m.transparent&&!m.depthWrite&&!glass.castShadow);assert.equal(m.side,app.DOUBLE);
 // 실제 방(room.glb)의 창틀 조각들. 유리의 네 변은 창살 뒤에 물려 있어야 하고, 칸 한가운데에는 창살이 없다
 const bars=frame();assert.ok(bars.length>=10,'창틀 조각 '+bars.length);
 const seen=new Set();
 for(let k=0;k<6;k++){
  const x=[0,1,2,3].map(i=>P.getX(k*4+i)),y=[0,1,2,3].map(i=>P.getY(k*4+i)),box=[Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];
  const pane=app.PANES.findIndex(([a,b])=>Math.abs(box[0]-a)<1e-6&&Math.abs(box[1]-b)<1e-6),row=app.ROWS.findIndex(([a,b])=>Math.abs(box[2]-a)<1e-6&&Math.abs(box[3]-b)<1e-6);
  assert.ok(pane>=0&&row>=0,box.join());seen.add(pane+'/'+row);
  // 무늬는 유리의 실제 크기로 그려진다
  for(let i=k*4;i<k*4+4;i++){assert.ok(Math.abs(S.getX(i)-(box[1]-box[0]))<1e-6&&Math.abs(S.getY(i)-(box[3]-box[2]))<1e-6);assert.ok(Math.abs(P.getX(i)-box[0]-U.getX(i)*S.getX(i))<1e-6&&Math.abs(P.getY(i)-box[2]-U.getY(i)*S.getY(i))<1e-6)}
  assert.equal(new Set([0,1,2,3].map(i=>U.getX(k*4+i)+'/'+U.getY(k*4+i))).size,4);assert.ok([0,1,2,3].every(i=>[0,1].includes(U.getX(k*4+i))&&[0,1].includes(U.getY(k*4+i))));
  const z=P.getZ(k*4),mx=(box[0]+box[1])/2,my=(box[2]+box[3])/2,held=(x,y)=>bars.some(b=>x>b[0][0]-.0015&&x<b[1][0]+.0015&&y>b[0][1]-.0015&&y<b[1][1]+.0015&&z>b[0][2]&&z<b[1][2]);
  for(let i=k*4;i<k*4+4;i++)assert.ok(Math.abs(P.getZ(i)-z)<1e-6);
  for(const [x,y] of [[box[0],my],[box[1],my],[mx,box[2]],[mx,box[3]]])assert.ok(held(x,y),`창틀에서 뜬 변 ${x} ${y} ${z}`);assert.ok(!held(mx,my));
  let area=0;for(let i=k*6;i<k*6+6;i+=3){const [a,b,d]=[I.getX(i),I.getX(i+1),I.getX(i+2)];assert.ok([a,b,d].every(q=>q>=k*4&&q<k*4+4));const one=((P.getX(b)-P.getX(a))*(P.getY(d)-P.getY(a))-(P.getX(d)-P.getX(a))*(P.getY(b)-P.getY(a)))/2;assert.ok(one>0);area+=one}
  assert.ok(Math.abs(area-(box[1]-box[0])*(box[3]-box[2]))<1e-6);
  // 두 삼각형은 네 귀퉁이를 모두 쓰고 마주 보는 두 귀퉁이만 함께 쓴다
  const tri=[0,3].map(o=>[0,1,2].map(i=>I.getX(k*6+o+i))),both=tri[0].filter(q=>tri[1].includes(q));assert.equal(new Set(tri.flat()).size,4);assert.equal(both.length,2);assert.ok(P.getX(both[0])!==P.getX(both[1])&&P.getY(both[0])!==P.getY(both[1]));
 }
 assert.equal(seen.size,6);
 // 창틀이 막지 않는 곳을 실제 방에서 찾는다. 이어진 칸이 여섯이고, 칸마다 유리가 꼭 한 장이다
 const z=P.getZ(0),step=.004,[x0,x1]=[Math.min(...bars.map(b=>b[0][0])),Math.max(...bars.map(b=>b[1][0]))],[y0,y1]=[Math.min(...bars.map(b=>b[0][1])),Math.max(...bars.map(b=>b[1][1]))],w=Math.floor((x1-x0)/step),h=Math.floor((y1-y0)/step);
 const at=i=>[x0+(i%w+.5)*step,y0+(Math.floor(i/w)+.5)*step],open=Array.from({length:w*h},(_,i)=>{const [x,y]=at(i);return !bars.some(b=>x>b[0][0]&&x<b[1][0]&&y>b[0][1]&&y<b[1][1]&&z>b[0][2]&&z<b[1][2])}),holes=[];
 for(let i=0;i<w*h;i++)if(open[i]){const l=[i];open[i]=false;for(let k=0;k<l.length;k++){const q=l[k];for(const [ok,j] of [[q%w>0,q-1],[q%w<w-1,q+1],[q>=w,q-w],[q<w*(h-1),q+w]])if(ok&&open[j]){open[j]=false;l.push(j)}}holes.push(l)}
 const used=new Set(),panes=holes.filter(l=>l.length>50&&!l.some(i=>i<w||i>=w*(h-1)||i%w===0||i%w===w-1));assert.equal(panes.length,6);
 // 창틀 바깥 끝에 이어진 곳은 칸이 아니다
 for(const hole of panes){
  const over=new Set(hole.map(i=>{const [x,y]=at(i),on=[0,1,2,3,4,5].filter(k=>x>P.getX(k*4)&&x<P.getX(k*4+1)&&y>P.getY(k*4)&&y<P.getY(k*4+2));assert.equal(on.length,1,`유리가 ${on.length}장인 곳 ${x} ${y}`);return on[0]}));
  assert.equal(over.size,1);const [one]=over;assert.ok(!used.has(one));used.add(one);
 }
 assert.equal(used.size,6);
 // GLSL 은 두 경계의 차례가 뒤바뀐 smoothstep 의 결과를 정하지 않는다
 for(const f of ['studio/miniature/glass.ts','studio/miniature/leaf.ts','src/lens.ts','src/hand.ts','src/cat/hodu.ts','src/world/cushion.ts','src/world/things.ts'])for(const [text,a,b] of readFileSync(root+f,'utf8').matchAll(/(?<![.\w])smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g))assert.ok(+a<+b,f+' '+text);
});
test('방석 옆의 바닥에 있는 것은 천을 누르지 않고, 방석 밖의 천 높이는 0이다',()=>{
 const step=1/60,run=(x,y,z)=>{const c=app.cushion();for(let i=0;i<30;i++){c.clear();c.touch(x,y,z);c.update(step)}return c};
 const {spot}=app.cushion(),l=spot.x-spot.w/2,r=spot.x+spot.w/2,f=spot.z+spot.d/2;
 // 테두리 바로 밖과 둥근 귀퉁이 밖의 바닥
 for(const [x,z] of [[l-.004,spot.z],[l-.01,spot.z],[r+.004,spot.z],[spot.x,f+.006],[l+.002,f-.002]]){const c=run(x,.001,z);assert.ok(c.deepest<1e-6,`${x} ${z} ${c.deepest}`);assert.equal(c.top(x,z),0)}
 // 안쪽은 그대로 눌린다
 const c=run(spot.x,.05,spot.z);assert.ok(c.deepest>.01);assert.ok(c.top(spot.x,spot.z)>.03);
});
