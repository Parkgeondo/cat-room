// 호두 모델을 Blender 에서 고치고 앱에 넣는다. 쓰는 법은 README.md 에 있다.
//   node studio/linden/model.mjs open          작업 파일(hodu.blend)을 열고, 없으면 만든다
//   node studio/linden/model.mjs open --fresh  지금 cat.glb 로 작업 파일을 새로 만든다 (있던 것은 hodu.prev.blend)
//   node studio/linden/model.mjs take <glb>    Blender 에서 나온 GLB 를 검사해 cat.glb 에 넣는다 (--fold: 식빵 살도 다시 빚는다)
//   node studio/linden/model.mjs look          지금 모델로 앱을 만들어 브라우저로 연다
import {execFileSync,spawn} from 'node:child_process';
import {copyFileSync,existsSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {open as openGlb} from './glb.mjs';

const here=fileURLToPath(new URL('.',import.meta.url)),root=join(here,'../..'),model=here+'cat.glb',work=here+'hodu.blend';
const KEYS=['HeadSize','Cheeks','EarSize','EyeSize','BodySize','Breath','Smiling','Blink','Gape','Fold','Seated','Support'],SKINS=['CAT_Fur','CAT_Eye','CAT_Cornea','Hodu_Whiskers'];

function blender(){
 if(process.env.BLENDER)return process.env.BLENDER;
 const at='C:/Program Files/Blender Foundation/',found=existsSync(at)?readdirSync(at).filter(n=>existsSync(at+n+'/blender.exe')).sort((a,b)=>parseFloat(b.split(' ')[1])-parseFloat(a.split(' ')[1])):[];
 if(!found.length||parseFloat(found[0].split(' ')[1])<5)throw Error('Blender 5.0 이상을 찾지 못했습니다. 다른 곳에 있으면 환경 변수 BLENDER 에 적어 주세요');
 return at+found[0]+'/blender.exe';
}
async function record(){
 const {rolldown}=await import('rolldown'),{rigTransform}=await import('../willow/rig.mjs');
 const b=await rolldown({input:here+'moves.ts',plugins:[{name:'rig',transform(code,id){return id.endsWith('rig_tabby.json')?readFileSync(here+'rig.json','utf8'):rigTransform(code,id)}}]});
 const {code}=(await b.generate({format:'esm'})).output[0];await b.close();
 return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).record(new Uint8Array(readFileSync(model)));
}
async function make(){
 const dir=mkdtempSync(join(tmpdir(),'hodu-'));
 try{
  writeFileSync(join(dir,'moves.json'),JSON.stringify(await record()));
  const said=execFileSync(blender(),['-b','--factory-startup','--python-exit-code','1','--python',here+'blender/make.py','--',model,join(dir,'moves.json'),join(dir,'hodu.blend')],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  if(existsSync(work))renameSync(work,here+'hodu.prev.blend');
  copyFileSync(join(dir,'hodu.blend'),work);console.log(said.split('\n').find(l=>l.startsWith('만듦')));
 }finally{rmSync(dir,{recursive:true,force:true})}
}

/**
 * 살의 점을 바로 전 모델의 차례로 늘어놓는다. 앱은 살갗에서 점을 드문드문 뽑아 손길과 방석을 계산하므로, 차례가 바뀌면 고치지 않은 곳의 움직임도 달라진다.
 * 짝은 처음 얼굴의 자리(_PAINT)와 그림의 자리로 찾고, 새로 생긴 점은 뒤에 붙인다. 짝을 찾은 점의 수를 돌려준다
 */
function reorder(g,p,before){
 const q=before.json.meshes[0].primitives[0],was=before.read(q.attributes._PAINT??q.attributes.POSITION),wasUv=before.read(q.attributes.TEXCOORD_0),now=g.read(p.attributes._PAINT),uv=g.read(p.attributes.TEXCOORD_0),n=now.length/3,seats=new Map();
 // 축을 바꿨다 되돌리며 끝자리가 달라지므로 0.02mm 칸과 그 이웃 칸에서 찾는다
 const cell=(a,i)=>[0,1,2].map(c=>Math.floor(a[i*3+c]/2e-5)),near=[-1,0,1],used=new Set();
 for(let i=0;i<was.length/3;i++){const k=cell(was,i).join();seats.has(k)?seats.get(k).push(i):seats.set(k,[i])}
 const rank=Array.from({length:n},(_,i)=>{
  const [x,y,z]=cell(now,i);let best=was.length+i,least=Infinity;
  for(const a of near)for(const b of near)for(const c of near)for(const j of seats.get([x+a,y+b,z+c].join())??[]){
   if(used.has(j)||Math.hypot(was[j*3]-now[i*3],was[j*3+1]-now[i*3+1],was[j*3+2]-now[i*3+2])>1e-5)continue;
   const far=Math.hypot(wasUv[j*2]-uv[i*2],wasUv[j*2+1]-uv[i*2+1]);if(far<least){least=far;best=j}
  }
  used.add(best);return best});
 // 짝이 없는 점은 빈자리에 먼저 앉혀, 뒤의 점들이 한 칸씩 밀리지 않게 한다
 const kept=rank.filter(r=>r<was.length/3).length,empty=[];for(let i=0;i<was.length/3;i++)if(!used.has(i))empty.push(i);
 rank.forEach((r,i)=>{if(r>=was.length/3&&empty.length)rank[i]=empty.shift()});
 const order=rank.map((_,i)=>i).sort((a,b)=>rank[a]-rank[b]),to=new Uint32Array(n);order.forEach((i,k)=>{to[i]=k});
 const move=(id,range,form)=>{const a=g.json.accessors[id],d=g.read(id),w=d.length/n,out=new d.constructor(d.length);order.forEach((i,k)=>out.set(d.subarray(i*w,i*w+w),k*w));return form?g.shape(out):g.add(out,a.type,34962,range)};
 for(const k in p.attributes)p.attributes[k]=move(p.attributes[k],k==='POSITION');
 for(const t of p.targets)for(const k in t)t[k]=move(t[k],true,true);
 const ix=g.read(p.indices).map(i=>to[i]);p.indices=g.add(ix,'SCALAR',34963);
 return kept;
}

/** Blender 가 쓴 GLB 를 앱이 읽는 모양으로 다듬는다. 앱이 깨질 것이 있으면 멈춘다 */
export function tidy(file,bones,before){
 const g=openGlb(file),{json}=g,bad=m=>{throw Error(m)},notes=[];
 const node=json.nodes.find(n=>n.skin!==undefined&&json.meshes[n.mesh].extras?.targetNames?.includes('Blink'))??bad('호두의 몸을 찾지 못했습니다. 셰이프 키 Blink 가 있어야 합니다');
 // 도구들이 첫 메시를 몸으로 안다
 if(node.mesh){const was=node.mesh;[json.meshes[0],json.meshes[was]]=[json.meshes[was],json.meshes[0]];for(const n of json.nodes)if(n.mesh===0)n.mesh=was;else if(n.mesh===was)n.mesh=0}
 const body=json.meshes[0];delete body.weights;
 const lost=KEYS.filter(k=>!body.extras.targetNames.includes(k));if(lost.length)bad('셰이프 키가 없어졌습니다: '+lost.join(', '));
 const parts=SKINS.map(n=>body.primitives.find(p=>json.materials[p.material]?.name===n)??bad('재질이 없어졌습니다: '+n));
 if(body.primitives.length!==parts.length)bad('재질이 늘었습니다. 새로 붙인 면에도 CAT_Fur 같은 원래 재질을 써 주세요');
 body.primitives=parts;
 // 뼈는 앱이 정한 자리에 있어야 한다
 const at=new Map(),turn=([x,y,z,w],[a,b,c])=>{const u=2*(y*c-z*b),v=2*(z*a-x*c),t=2*(x*b-y*a);return [a+w*u+y*t-z*v,b+w*v+z*u-x*t,c+w*t+x*v-y*u]},mul=([x,y,z,w],[a,b,c,d])=>[w*a+x*d+y*c-z*b,w*b-x*c+y*d+z*a,w*c+x*b-y*a+z*d,w*d-x*a-y*b-z*c];
 const walk=(i,p,q)=>{const n=json.nodes[i],t=turn(q,n.translation??[0,0,0]).map((v,k)=>v+p[k]),r=mul(q,n.rotation??[0,0,0,1]);at.set(n.name,t);for(const c of n.children??[])walk(c,t,r)};for(const i of json.scenes[json.scene??0].nodes)walk(i,[0,0,0],[0,0,0,1]);
 const joints=json.skins[node.skin].joints.map(j=>json.nodes[j].name);
 for(const b of bones){if(!joints.includes(b.name))bad('뼈가 없어졌습니다: '+b.name);const d=Math.hypot(...at.get(b.name).map((v,k)=>v-b.head[k]));if(d>2e-4)bad(`뼈 ${b.name} 이 ${(d*1000).toFixed(1)}mm 옮겨졌습니다. 앱의 움직임은 rig.json 의 자리로 계산하므로 뼈는 옮기지 말아 주세요`)}
 if(joints.includes('neutral_bone'))bad('어느 뼈에도 매이지 않은 점이 있습니다. 웨이트 칠하기에서 그 자리를 칠해 주세요');
 const extra=joints.filter(n=>!bones.some(b=>b.name===n));if(extra.length)bad('앱이 모르는 뼈가 있습니다: '+extra.join(', '));
 const [fur,...others]=parts;for(const p of others)for(const k in p.attributes)if(k.startsWith('_'))delete p.attributes[k];
 for(const p of parts)for(const k in p.attributes)if(/^(COLOR|TANGENT|TEXCOORD_[1-9]|JOINTS_[1-9]|WEIGHTS_[1-9])/.test(k))delete p.attributes[k];
 for(const k of ['_MOUTH','_LIFT','_PAINT'])if(!(k in fur.attributes))bad(k+' 자료가 없습니다');
 const pos=g.read(fur.attributes.POSITION),W=g.read(fur.attributes.WEIGHTS_0),paint=g.read(fur.attributes._PAINT);
 if(!pos.every(Number.isFinite))bad('점의 자리가 이상합니다');
 let loose=0;for(let i=0;i<W.length;i+=4){const s=W[i]+W[i+1]+W[i+2]+W[i+3];if(!(Math.abs(s-1)<.01))loose++}
 if(loose)bad(`어느 뼈에도 매이지 않은 점이 ${loose}개 있습니다. 웨이트 메뉴의 Normalize All 을 눌러 주세요`);
 const kept=reorder(g,fur,openGlb(before));if(kept<pos.length/3)notes.push(`새로 생긴 점 ${pos.length/3-kept}개`);
 // 얼굴을 옮기지 않았으면 칠하는 자리를 따로 둘 까닭이 없다
 let moved=0;for(let i=0;i<pos.length;i+=3)if(Math.hypot(pos[i]-paint[i],pos[i+1]-paint[i+1],pos[i+2]-paint[i+2])>5e-5)moved++;
 if(!moved)delete fur.attributes._PAINT;else notes.push(`처음 모양에서 옮긴 점 ${moved}개`);
 // fold.mjs 와 테스트는 Fold 가 펼쳐져 있어야 한다
 const f=body.extras.targetNames.indexOf('Fold');for(const p of parts){const id=p.targets[f].POSITION;if(json.accessors[id].sparse||json.accessors[id].bufferView===undefined)p.targets[f].POSITION=g.add(Float32Array.from(g.read(id)),'VEC3',34962,true)}
 const tongue=json.nodes.filter(n=>n.mesh!==undefined&&/^Hodu_Tongue/.test(n.name)).length,teeth=json.nodes.filter(n=>n.mesh!==undefined&&/^Hodu_Tooth/.test(n.name)).length;
 if(tongue!==1)bad(`혀(Hodu_Tongue)는 하나여야 합니다. 지금 ${tongue}개`);
 notes.unshift(`점 ${pos.length/3}개, 면 ${json.accessors[fur.indices].count/3}개, 이 ${teeth}개`);
 return {file:g.save(),notes};
}
function take(path,fold){
 const bones=JSON.parse(readFileSync(here+'rig.json','utf8')).bones,old=readFileSync(model),{file,notes}=tidy(readFileSync(path),bones,old);
 if(file.length>6.4e6)throw Error(`모델이 ${(file.length/1e6).toFixed(1)}MB 로 너무 큽니다 (6.4MB 까지). 점을 줄이거나 그림을 줄여 주세요`);
 writeFileSync(here+'cat.prev.glb',old);writeFileSync(model,file);
 if(fold)try{execFileSync(process.execPath,[here+'fold.mjs'],{stdio:'pipe'})}catch(e){writeFileSync(model,old);throw Error('식빵 살을 빚지 못해 되돌렸습니다: '+e.message)}
 console.log(['cat.glb 에 넣었습니다',...notes,...fold?['식빵 살을 다시 빚음']:[]].join('\n'));
}
function look(){
 const out=join(tmpdir(),'hodu-app.html');execFileSync(process.execPath,['studio/miniature/build.mjs',out],{cwd:root,stdio:'pipe'});
 if(process.platform==='win32')spawn('explorer.exe',[out.replaceAll('/','\\')],{detached:true,stdio:'ignore'}).unref();
 console.log('앱을 열었습니다: '+out);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [,,what,...rest]=process.argv;
 try{
  if(what==='open'){
   if(!existsSync(work)||rest.includes('--fresh'))await make();
   if(!rest.includes('--quiet'))spawn(blender(),[work,'--python',here+'blender/panel.py'],{detached:true,stdio:'ignore'}).unref();
  }else if(what==='take'&&rest[0])take(rest[0],rest.includes('--fold'));
  else if(what==='look')look();
  else{console.log('open | open --fresh | take <glb> [--fold] | look');process.exitCode=1}
 }catch(e){console.error(e.stderr?.toString().split('\n').slice(-6).join('\n')||e.message);process.exitCode=1}
}
