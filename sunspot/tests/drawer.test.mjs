import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

const root=fileURLToPath(new URL('..',import.meta.url)),past=globalThis.document;
const SCREENS=[[1280,800],[1920,1080],[844,390],[390,844],[320,640],[768,1024]];
let T,Drawer,SETS,Things,wares,home,SPOTS;
before(async()=>{
 const entry=root+'src/entry-for-test.ts',build=await rolldown({input:entry,plugins:[{name:'entry',resolveId:id=>id===entry?id:null,load:id=>id===entry?"export * as T from 'three';export {Drawer,SETS} from './world/drawer';export {Things,SPOTS} from './world/things';export {wares,olds} from './book';":null}]});
 const code=(await build.generate({format:'esm'})).output[0].code;await build.close();
 globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:(_,k)=>/^create\w+Gradient$/.test(k)?()=>({addColorStop(){}}):()=>{},set:()=>true})})};
 ({T,Drawer,SETS,Things,wares,olds:home,SPOTS}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));
});
after(()=>{globalThis.document=past});

/** 방에 있던 물건과 크기가 같은 상자. 이름: [원래 자리, 크기, 자리에서 상자 가운데까지] */
const BOXES={cup:['tea',[.216,.119,.216],[0,.06,0]],glasses:['specs',[.2,.073,.218],[.007,.037,-.007]],vase:['bloom',[.254,.418,.177],[0,.209,-.002]],pilea:['pot',[.156,.170,.149],[-.001,.085,0]],fern:['hang',[.85,.34,.55],[-.09,.33,.08]]};
function olds(scene){
 const out={};for(const [id,[home,size,off]] of Object.entries(BOXES)){const g=new T.BoxGeometry(...size).translate(...off.map((v,i)=>v+SPOTS[home].at[i])),group=new T.Group();g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(72).fill(.6),3));group.add(new T.Mesh(g,new T.MeshStandardMaterial()));scene.add(group);out[id]={group,home}}
 return out;
}
/** 방 전체를 보는 카메라와 닫힌 서랍 */
function setup([w,h]=SCREENS[0]){
 const flat=()=>[0,1,2,3,4,5].map(()=>new T.Vector3(1,1,1)),scene=new T.Scene(),tex=new T.Texture(),light={around:flat,sun:()=>0,bright:flat(),wood:tex,woodN:tex,linen:tex,linenN:tex};
 const things=new Things(scene,light,()=>new T.Mesh(),olds(scene),tex),drawer=new Drawer(scene,things,(x,z)=>new T.Mesh(new T.PlaneGeometry(x,z).rotateX(-Math.PI/2),new T.MeshBasicMaterial())),cam=new T.PerspectiveCamera(32,w/h,.04,12),aim=new T.Vector3();
 const step=(seconds,each)=>{for(let t=0;t<seconds;t+=1/60){cam.position.set(-.08,.83,1.45);aim.set(.01,.316,0);drawer.view(cam,cam.position,aim,h<536);cam.lookAt(aim);cam.updateMatrixWorld();drawer.tick(1/60,cam);scene.updateMatrixWorld(true);each?.()}};
 /** 다음 세트로 넘기고 다 열릴 때까지 기다린다 */
 const flip=n=>{const go=drawer.turnTo(n);assert.ok(go);go();step(2.4);assert.equal(drawer.page,n)};
 return {scene,things,drawer,cam,step,flip,w,h,put:home.map(o=>o.id)};
}
/** 안내판의 윗변. 낮은 화면에서는 한 줄로 눕는다 */
const board=h=>h-Math.max(16,h*.04)-(h<536?66:140);
/** 서랍에 놓인 물건의 점을 모두 센다 */
const points=(g,use)=>{const p=new T.Vector3();g.traverse(m=>{if(m.isMesh)for(let i=0;i<m.geometry.attributes.position.count;i++)use(p.fromBufferAttribute(m.geometry.attributes.position,i).applyMatrix4(m.matrixWorld))})};

/** 화면과 세트를 모두 돌며, 다 열린 서랍을 건넨다 */
const every=(screens,use)=>{for(const screen of screens)for(let n=0;n<SETS.length;n++){const o=setup(screen);o.drawer.show(o.w<o.h,o.put);o.step(2.4);if(n)o.flip(n);use(o,n)}};
/** 칸막이보다 낮은 곳에서 칸을 넘거나 바닥을 뚫은 만큼 */
const spill=(drawer,o)=>{let out=-1,deep=1;const z=drawer.box.position.z;points(o.thing.group,p=>{deep=Math.min(deep,p.y+.1720);if(p.y<-.114)out=Math.max(out,Math.abs(p.x-o.cell.x)-o.w/2,Math.abs(p.z-z-o.cell.z)-o.d/2)});return {out:out+.00275,deep}};

test('모든 물건이 두 세트에 하나씩 들어 있다',()=>{
 assert.deepEqual(SETS.flat().sort(),[...wares,...home].map(o=>o.id).sort());
 every([SCREENS[0],SCREENS[3]],({drawer},n)=>assert.deepEqual([...drawer.items.keys()].sort(),[...SETS[n]].sort()))
});
test('물건은 저마다의 칸 안에 서고, 상판 밑으로 들어간다',()=>every([SCREENS[0],SCREENS[3]],({drawer})=>{
 for(const o of drawer.items.values()){
  let floor=1,top=-1;points(o.thing.group,p=>{floor=Math.min(floor,p.y);top=Math.max(top,p.y)});
  assert.ok(spill(drawer,o).out<0,`${o.id}이 칸막이를 뚫음`);assert.ok(floor>-.176&&floor<-.160,`${o.id}이 바닥에 놓이지 않음 ${floor.toFixed(4)}`);assert.ok(top<-.002,`${o.id}이 상판 위로 나옴 ${top.toFixed(3)}`)
 }
}));
test('여닫을 때 물건이 저마다 다르게 밀렸다가 제자리로 돌아오고, 칸막이와 바닥을 뚫지 않는다',()=>{
 every([SCREENS[0],SCREENS[3]],({drawer,step,cam},n)=>{
  const far={},phase=new Set(),watch=()=>{for(const o of drawer.items.values()){const {out,deep}=spill(drawer,o);assert.ok(out<0,`${o.id}이 칸막이를 뚫음 ${(out*1e3).toFixed(1)}mm`);assert.ok(deep>-.0018,`${o.id}이 바닥을 뚫음 ${(deep*1e3).toFixed(1)}mm`);const s=o.play*Math.tanh(o.slip/o.play);far[o.id]=Math.max(far[o.id]??0,Math.abs(s));phase.add(Math.round(s*1e4))}};
  const go=drawer.turnTo(1-n);step(.5,watch);for(const id of Object.keys(far))assert.ok(far[id]>.003&&far[id]<.0171,`${id} ${far[id]}`);
  assert.ok(phase.size>20);go();step(2.4);step(1.6);for(const o of drawer.items.values())assert.ok(Math.abs(o.slip)<.0006&&Math.abs(o.tip)<.002,`${o.id}이 멎지 않음 ${o.slip}`);
  drawer.shut(cam);step(1.2);for(const o of drawer.items.values())assert.equal(o.slip,0)
 })
});
test('관성은 화면의 빠르기가 달라도 같고, 움직임을 줄이면 없다',()=>{
 const run=(fps,calm)=>{const {drawer,cam,scene}=setup();drawer.show(false,[]);let most=0;for(let t=0;t<fps*.8;t++){drawer.tick(1/fps,cam,calm);most=Math.max(most,Math.abs(drawer.items.get('jar').slip))}scene.updateMatrixWorld(true);return [drawer.items.get('jar').slip,most]};
 const [a,b,c]=[30,60,144].map(f=>run(f)),near=run(59.94);assert.ok(Math.abs(near[1]-b[1])<.0004,`${near[1]} ${b[1]}`);assert.ok(Math.abs(a[0]-b[0])<.0004&&Math.abs(c[0]-b[0])<.0004,`${a[0]} ${b[0]} ${c[0]}`);assert.ok(b[1]>.002);assert.equal(run(60,true)[1],0)
});
test('다음 세트는 서랍이 다 닫힌 뒤에, 물건이 다 만들어져야 열린다',()=>{
 const {drawer,step,cam,w,h}=setup();drawer.show(false,[]);step(2.4);const wide=drawer.box.position.z,first=drawer.box;let opened=0;
 assert.equal(drawer.turnTo(0),null);const go=drawer.turnTo(1,()=>opened++);assert.ok(go&&!drawer.still);assert.equal(drawer.turnTo(1),null);assert.equal(drawer.pick(new T.Raycaster()),null);
 let last=wide;step(1.5,()=>{assert.ok(drawer.alone&&drawer.box.position.z<=last+1e-9);last=drawer.box.position.z});assert.equal(drawer.page,0);assert.ok(last<1.152);assert.equal(opened,0);
 go();step(.05);assert.equal(drawer.page,1);assert.equal(opened,1);assert.ok(!first.visible&&drawer.box.visible&&drawer.box.position.z<1.16);step(1.4);assert.ok(drawer.still);assert.ok(Math.abs(drawer.box.position.z-wide)<1e-6);
 // 넘기는 도중에 닫아도 멈추지 않고, 다시 열면 그대로 이어진다
 drawer.turnTo(0);step(.3);drawer.shut(cam);step(1.2);assert.ok(!drawer.moving);drawer.show(false,[]);step(2.4);assert.ok(drawer.still&&drawer.alone);assert.equal(drawer.page,1);assert.equal(opened,1)
});
test('넘기는 동안에는 다음 세트를 알리고 물건을 꺼내지 않으며, 열자마자 닫으면 바로 감춘다',()=>{
 const {drawer,step,cam}=setup();drawer.show(false,[]);drawer.shut(cam);step(.1);assert.ok(!drawer.group.visible&&!drawer.moving);
 drawer.show(false,[]);step(2.4);assert.equal(drawer.toward,0);assert.equal(drawer.hold('jar'),true);assert.equal(drawer.hold(''),true);step(.6);
 const go=drawer.turnTo(1);assert.equal(drawer.toward,1);assert.equal(drawer.page,0);step(.2);assert.equal(drawer.hold('jar'),false);assert.equal(drawer.hold(''),true);go();step(2.4);assert.equal(drawer.toward,1);assert.equal(drawer.hold('cup'),true)
});
test('꺼내고 넣는 동안에도 칸막이를 뚫지 않고, 돌려 본 물건은 튀지 않고 돌아간다',()=>every([SCREENS[0],SCREENS[3],SCREENS[4]],({drawer,step,w,h},n)=>{
 for(const id of SETS[n]){
  const o=drawer.items.get(id),g=o.thing.group,q=new T.Quaternion(),p=new T.Vector3(),watch=()=>{const {out}=spill(drawer,o);assert.ok(out<0,`${w}x${h} ${id}이 칸막이를 뚫음 ${(out*1e3).toFixed(1)}mm`)};
  drawer.hold(id);step(.7,watch);drawer.turn(1.6);step(.05);q.copy(g.quaternion);p.copy(g.position);drawer.hold('');step(1/60);assert.ok(q.angleTo(g.quaternion)<.12&&p.distanceTo(g.position)<.03,`${id}이 튐 ${q.angleTo(g.quaternion).toFixed(2)}`);
  step(.7,watch);assert.equal(o.held,0);assert.equal(o.spin,0)
 }
}));
test('꺼내는 도중에 어느 쪽으로 얼마나 돌려도 갑자기 뒤집히지 않는다',()=>every([SCREENS[0],SCREENS[3]],({drawer,step},n)=>{
 for(const id of SETS[n])for(const by of [-.242,.242,-2,3.1]){
  const g=drawer.items.get(id).thing.group,q=new T.Quaternion();let most=0;const watch=()=>{most=Math.max(most,q.angleTo(g.quaternion));q.copy(g.quaternion)};
  drawer.hold(id);step(.26);q.copy(g.quaternion);drawer.turn(by);step(.02,watch);const jump=most;most=0;step(.6,watch);assert.ok(jump<Math.abs(by)+.35&&most<.75,`${id} ${by} ${jump.toFixed(2)} ${most.toFixed(2)}`);
  // 여러 바퀴 돌려 본 뒤에 넣어도 반 바퀴 안에서 돌아간다
  drawer.turn(20);step(.05);most=0;q.copy(g.quaternion);drawer.hold('');step(.7,watch);assert.ok(most<.75,`${id} 넣기 ${most.toFixed(2)}`)
 }
}));
test('닫히는 도중에 다시 열면 책상 위 물건은 처음부터 색이 빠져 있다',()=>{
 const {drawer,things,step,cam}=setup();let done=0;drawer.show(false,[]);step(2.4);drawer.hold('walnut');step(.7);drawer.shut(cam,'walnut',things.rest('walnut','vase'),()=>done++);step(.2);
 drawer.show(false,['walnut']);assert.equal(done,1);assert.equal(drawer.items.get('walnut').pale.value,1);step(.5);assert.equal(drawer.items.get('walnut').pale.value,1);
 // 날아가는 사이에 자리가 바뀌면 바로 놓인 것으로 친다. 알리는 것은 한 번뿐이다
 drawer.hold('walnut');step(1.2);drawer.shut(cam,'walnut',things.rest('walnut','vase'),()=>done++);step(.4);assert.equal(done,1);drawer.finish();assert.equal(done,2);step(1.2);assert.equal(done,2)
});
test('서랍을 짜다가 그만두게 되면 반쯤 짠 서랍을 남기지 않고, 다음에 온전히 짠다',()=>{
 const {drawer,step}=setup(),real=drawer.shadow;let left=2;drawer.shadow=(...a)=>{if(!left--)throw new Error('그림판 없음');return real(...a)};
 assert.throws(()=>drawer.show(false,[]),/그림판/);assert.ok(!drawer.open&&!drawer.pages[0]);assert.equal(drawer.group.children.filter(o=>o!==drawer.front).length,0);step(.1);
 drawer.shadow=real;drawer.show(false,[]);step(2.4);assert.deepEqual([...drawer.items.keys()].sort(),[...SETS[0]].sort());assert.ok(drawer.full);assert.equal(drawer.front.children.length,6);
 // 연 채로 화면을 돌리다가 짜지 못해도 멈추지 않는다
 left=2;drawer.shadow=(...a)=>{if(!left--)throw new Error('그림판 없음');return real(...a)};assert.throws(()=>drawer.reshape(true),/그림판/);assert.ok(!drawer.full);step(.2);drawer.shadow=real
});
test('책상 전체를 볼 때는 서랍을 닫은 채 책상의 앞면만 보이고, 짠 서랍이 없으면 아무것도 보이지 않는다',()=>{
 const {drawer,step,cam}=setup();drawer.facade=true;step(.1);assert.ok(!drawer.group.visible);
 drawer.show(false,[]);step(2.4);drawer.shut(cam);step(1.2);assert.ok(drawer.group.visible&&!drawer.moving&&!drawer.alone);step(.1);assert.ok(drawer.group.visible);
 drawer.facade=false;step(.1);assert.ok(!drawer.group.visible)
});
test('자리를 고를 때는 그 물건의 자리에 놓인 물건까지 화면에 담고, 고리의 표시는 창턱의 표시와 떨어져 있다',()=>{
 const {things}=setup(),ids=['tea','specs','note','bloom'],cam=new T.PerspectiveCamera(32,1.6,.04,12);cam.position.set(0,1.6,1.9);cam.lookAt(0,0,0);cam.updateMatrixWorld();
 const all=things.reaches(cam,ids),marks=Object.fromEntries(things.marks(cam).map(m=>[m.id,m]));
 // 표시만이 아니라 노트의 아래 모서리처럼 표시보다 바깥에 있는 곳도 들어 있다
 for(const id of ids){const own=things.reaches(cam,[id]);assert.equal(own.length,all.length/ids.length);assert.ok(Math.min(...own.map(p=>p.y))<marks[id].y&&Math.max(...own.map(p=>p.y))>marks[id].y)}
 assert.ok(things.hung(['hang','hook'])&&!things.hung(['hang','tea'])&&!things.hung([]));
 for(const a of ['hang','hook'])for(const b of ['sill','ledge','pot'].filter(id=>marks[id]))assert.ok(Math.hypot((marks[a].x-marks[b].x)*1.6,marks[a].y-marks[b].y)>.1,a+' '+b)
});
test('키 큰 물건은 뒤 칸 앞으로 솟은 윗부분을 눌러도 고른다',()=>every([SCREENS[0],SCREENS[3]],({drawer,cam},n)=>{
 const ray=new T.Raycaster(),b=new T.Box3(),c=new T.Vector3();
 for(const id of SETS[n]){
  // 물건에 처음 닿는 광선이면 어느 높이든 그 물건이다
  b.setFromObject(drawer.items.get(id).thing.group).getCenter(c);for(const k of [.2,.5,.8]){ray.setFromCamera(c.setY(T.MathUtils.lerp(b.min.y,b.max.y,k)).clone().project(cam),cam);
   const hit=[...drawer.items.values()].flatMap(o=>{const l=[];o.thing.group.traverse(m=>{if(m.isMesh)l.push(...ray.intersectObject(m,false).map(h=>[h.distance,o.id]))});return l}).sort((a,b)=>a[0]-b[0])[0];if(hit)assert.equal(drawer.pick(ray),hit[1])}
 }
}));
test('닫힌 서랍에서는 꺼낼 수 없고, 화면을 돌려도 책상 위 물건의 색이 잠깐 돌아오지 않는다',()=>{
 const {drawer,step,cam}=setup();assert.equal(drawer.hold('jar'),false);assert.equal(drawer.hold(''),true);drawer.show(false,['jar']);step(2.4);
 drawer.reshape(true);assert.equal(drawer.items.get('jar').pale.value,1);assert.equal(drawer.items.get('globe').pale.value,0);drawer.shut(cam);step(1.2);assert.equal(drawer.hold('jar'),false)
});
test('물건을 만들지 못하면 준비가 거절되고, 화면은 멈추지 않으며 다시 열 수 있다',async()=>{
 const {drawer,step,cam,things}=setup(),real=things.model.bind(things),log=console.error;drawer.show(false,[]);step(2.4);
 const go=drawer.turnTo(1);assert.ok(go);things.model=(id,...a)=>{if(id==='vase')throw new Error('그림판 없음');return real(id,...a)};
 await assert.rejects(drawer.prepare(false,1,async()=>{}),/그림판/);step(.6);drawer.shut(cam);step(1.2);assert.ok(!drawer.moving);
 try{console.error=()=>{};drawer.show(false,[]);step(2.4);assert.ok(drawer.alone);const next=drawer.turnTo(1);next();step(2.4);assert.equal(drawer.page,1);assert.equal(drawer.hold('vase'),false);assert.ok(drawer.hold('cup'))}finally{console.error=log}
 things.model=real;drawer.hold('');drawer.stock([]);assert.ok(drawer.hold('vase'))
});
test('책상 위에 있는 물건은 색이 빠지고, 넣어 두면 색이 돌아온다',()=>{
 const {drawer,step,flip,cam,put}=setup();drawer.show(false,['jar',...put]);step(2.4);const pale=id=>drawer.items.get(id).pale.value;
 assert.equal(pale('jar'),1);assert.equal(pale('globe'),0);drawer.stock(put);step(.1);assert.ok(pale('jar')>0&&pale('jar')<1);step(.6);assert.equal(pale('jar'),0);
 flip(1);for(const id of put)assert.equal(pale(id),1);
 // 색을 빼는 셈이 모든 재질에 들어간다
 for(const o of drawer.items.values())o.thing.group.traverse(m=>{if(!m.isMesh)return;const s={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};try{m.material.onBeforeCompile(s)}catch(e){if(!/치환/.test(e.message)||/opaque/.test(e.message))throw e;return}assert.equal(s.uniforms.uPale,o.pale);assert.match(s.fragmentShader,/uPale \);/)});
 // 책상에 새로 놓은 물건은 날아가는 동안 제 색이고, 다 놓이면 칸에 색이 빠진 모형이 남는다
 drawer.stock(put.filter(id=>id!=='cup'));step(.6);drawer.hold('cup');step(.7);drawer.shut(cam,'cup',{at:new T.Vector3(-.598,0,.138),face:0});drawer.stock(put);step(.6);assert.equal(pale('cup'),0);step(.6);assert.equal(pale('cup'),1);assert.equal(drawer.items.get('cup').thing.group.scale.x,drawer.items.get('cup').scale)
});
test('어느 화면에서나 이름표가 화면 안, 안내판 위에 겹치지 않고 있다',()=>every(SCREENS,({drawer,cam,w,h},n)=>{
 const list=drawer.tags(cam,w,h);assert.equal(list.length,SETS[n].length);
 for(const t of list)assert.ok(t.x>34&&t.x<w-34&&t.y>40&&t.y<board(h)-16,`${w}x${h} ${t.id} ${t.x.toFixed()} ${t.y.toFixed()}`);
 for(const a of list)for(const b of list)if(a.id<b.id)assert.ok(Math.abs(a.x-b.x)>62||Math.abs(a.y-b.y)>30,`${w}x${h} ${a.id} ${b.id}`)
}));
test('누른 칸의 물건을 고르고, 꺼내 든 물건은 안내판에 가리지 않는다',()=>every(SCREENS,({drawer,step,cam,w,h},n)=>{
 const ray=new T.Raycaster(),at=new T.Vector3();
 for(const o of drawer.items.values()){at.copy(o.cell).add(drawer.box.position).setY(-.13).project(cam);ray.setFromCamera(at,cam);assert.equal(drawer.pick(ray),o.id)}
 ray.setFromCamera(at.set(0,-.98,0),cam);assert.equal(drawer.pick(ray),null);
 for(const id of SETS[n]){
  drawer.hold(id);step(.7);const g=drawer.items.get(id).thing.group,box=new T.Box2();points(g,p=>{p.project(cam);box.expandByPoint(p)});
  assert.ok(box.min.x>-1&&box.max.x<1&&box.max.y<1,`${w}x${h} ${id}이 화면을 벗어남`);
  ray.setFromCamera(box.getCenter(new T.Vector2()),cam);assert.equal(drawer.pick(ray),'held');
  assert.ok((1-box.min.y)/2*h<board(h),`${w}x${h} ${id}이 안내판에 가림`)
 }
}));
test('놓은 물건은 제 크기로 커지며 화면을 벗어나지 않고 놓일 자리로 간 뒤 한 번만 알린다',()=>{
 for(const screen of [SCREENS[0],SCREENS[3]])for(const [id,slot] of [['walnut','vase'],['clock','right'],['frame','wall'],['cup','tea'],['note','tea'],['vase','bloom'],['pilea','sill']]){

  const {drawer,things,step,cam,flip,w,h}=setup(screen),to=things.rest(id,slot);drawer.show(w<h,[]);step(2.4);if(!drawer.items.has(id))flip(1);drawer.hold(id);step(.7);
  // 놓일 자리가 화면 끝에 걸치거나 화면 밖이면 거기까지는 나가도 된다
  let done=0,last,size;const goal=new T.Vector3();const g=drawer.items.get(id).thing.group,p=new T.Vector3(),from=g.getWorldPosition(new T.Vector3()).project(cam);drawer.shut(cam,id,to,()=>done++);
  // 손에 들려 있던 자리에서 튀지 않고 떠난다
  step(1/60);g.getWorldPosition(p).project(cam);assert.ok(Math.hypot((p.x-from.x)*w,(p.y-from.y)*h)/2<4,`${id}이 튐`);
  step(1.2,()=>{if(done||!drawer.moving)return;g.getWorldPosition(p);last=p.clone();size=g.scale.x;p.project(cam);goal.copy(to.at).project(cam);assert.ok(Math.abs(p.x)<Math.max(1,Math.abs(goal.x)+.01)&&Math.abs(p.y)<Math.max(1,Math.abs(goal.y)+.01)&&p.z<1,`${id}이 화면 밖 ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)});
  assert.equal(done,1);assert.ok(last.distanceTo(to.at)<.01,`${id} ${last.distanceTo(to.at)}`);assert.ok(Math.abs(size-1)<.02);assert.ok(!drawer.group.visible&&!drawer.moving)
 }
});
test('방에 있던 물건의 모형은 놓일 자리를 기준으로 하고, 방의 물건은 그대로 둔다',()=>{
 const {things,scene}=setup(),b=new T.Box3(),c=new T.Vector3();
 for(const [id,[home,size,off]] of Object.entries(BOXES)){
  const room=scene.children.find(g=>g.children[0]?.geometry?.attributes.color&&b.setFromObject(g).getCenter(c).distanceTo(new T.Vector3(...SPOTS[home].at.map((v,i)=>v+off[i])))<1e-6),was=[...room.children[0].geometry.attributes.position.array];room.position.set(.3,.1,-.2);
  const {group}=things.model(id,{value:[]});b.setFromObject(group).getCenter(c);assert.ok(c.distanceTo(new T.Vector3(...off))<1e-6,id);assert.ok(b.getSize(c).distanceTo(new T.Vector3(...size))<1e-6);
  group.traverse(m=>{if(m.isMesh)things.toss(m)});assert.deepEqual([...room.children[0].geometry.attributes.position.array],was)
 }
 assert.equal(things.rest('fern','hang'),null);assert.equal(things.rest('cup','sill').face,0);assert.notEqual(things.rest('note','tea').at.x,SPOTS.tea.at[0])
});
test('닫히는 도중에 다시 열어도 되고, 여닫고 넘기기를 되풀이해도 그림 자원이 쌓이지 않는다',()=>{
 const {drawer,step,cam,scene,flip}=setup(),count=()=>{let n=0;scene.traverse(()=>n++);return n};
 drawer.show(false,[]);step(2.4);flip(1);flip(0);const first=count();let done=0;
 for(let i=0;i<4;i++){drawer.hold('jar');step(.3);drawer.shut(cam,'jar',{at:new T.Vector3(0,0,0),face:0},()=>done++);step(.3);drawer.show(false,['jar']);assert.equal(done,i+1);step(2.4);assert.ok(drawer.alone);flip(1);flip(0);assert.equal(count(),first)}
 // 닫는 동안에는 방의 셈을 다시 시작하고, 닫히면 그리지 않는다
 drawer.shut(cam);step(.1);assert.ok(!drawer.alone&&drawer.moving);step(1.2);assert.ok(!drawer.moving&&!drawer.group.visible);
 // 화면을 돌리면 새 모양으로 다시 짠다. 넘기던 중이어도 멈추지 않는다
 drawer.show(false,[]);step(2.4);drawer.turnTo(1);step(.2);drawer.reshape(true);step(.1);assert.ok(drawer.still);assert.equal(drawer.toward,0);assert.equal([...drawer.items.values()].filter(o=>o.thing).length,SETS[0].length);
 drawer.reshape(false);step(1);flip(1);flip(0);assert.equal(count(),first)
});
test('미리 만들어 두는 일은 그만두라고 하면 멈춘다',async()=>{
 const {drawer}=setup();let n=0;await drawer.prepare(false,0,async()=>{n++},()=>n<4);assert.equal([...drawer.items.values()].filter(o=>o.thing).length,3);assert.ok(!drawer.group.visible);
 await drawer.prepare(false,0,async()=>{});assert.ok([...drawer.items.values()].every(o=>o.thing))
});
