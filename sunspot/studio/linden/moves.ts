// 앱이 만드는 호두의 행동을 한 칸씩 적는다. Blender 에서 행동을 돌려 보며 웨이트를 고치는 데 쓴다 (model.mjs open).
import {Matrix4,Quaternion,Ray,Vector3} from 'three';
import {Acts} from '../../src/cat/acts';
import {Cat} from '../../src/cat/cat';
import {mould} from '../../src/cat/hodu';
import {bonesFromJson} from '../../src/cat/modelCat';
import {Petting} from '../../src/cat/petting';
import rig from '../../src/cat/rig_tabby.json';
import {NavGrid} from '../../src/world/nav';
import {Room} from '../../src/world/room';
import {seeded} from '../../tests/check';
import {pelt} from '../../tests/motion';

export const FPS=30;
const STEP=1/60;
/** frames 는 칸마다 뼈마다 [x,y,z, 사원수 x,y,z,w]. 쉬는 자세에서 얼마나 옮기고 돌렸는지를 모델 좌표로 적는다. keys 는 칸마다 셰이프 키의 값 */
export interface Move{name:string,note:string,frames:number[][],keys:number[][],marks:Record<string,number>}

export function record(glb:Uint8Array){
 const moves:Move[]=[];let bones:string[]=[],forms:string[]=[];
 function take(name:string,note:string,play:(s:ReturnType<typeof stage>)=>void,follow=false){
  const old=Math.random;Math.random=seeded(7);
  try{
   const s=stage(glb,follow);play(s);
   bones=s.bones;forms=s.forms;moves.push({name,note,frames:s.frames,keys:s.keys,marks:s.marks});
  }finally{Math.random=old}
 }
 take('서기','가만히 서서 숨 쉬기',s=>{s.roll();s.run(3)});
 take('걷기','제자리에서 걷는 것처럼 몸을 따라간다',s=>{s.goal(.40,.08);s.roll();s.until(()=>!s.cat.isWalking,8)},true);
 take('돌아서 걷기','뒤로 돌아 반대쪽으로 걷는다',s=>{s.goal(.40,.08);s.until(()=>!s.cat.isWalking,8);s.run(.5);s.goal(-.35,.05);s.roll();s.until(()=>!s.cat.isWalking,10)},true);
 take('앉기','섰다가 앉고, 쉬다가 일어선다',s=>{s.roll();s.run(.3);s.cat.sitDown('sit');s.run(4);s.mark('앉음');s.run(1);s.cat.standUp();s.until(()=>!s.cat.sit,4);s.run(.3)});
 take('식빵','앉았다가 식빵을 굽고 졸다가 일어선다',s=>{s.sit();s.roll();s.run(.3);s.cat.shiftRest('loaf');s.run(3);s.mark('식빵');s.nap=true;s.run(3);s.mark('조는 중');s.nap=false;s.run(1);s.cat.standUp();s.until(()=>!s.cat.sit,4);s.run(.3)});
 take('하품','앉아서 입을 끝까지 벌린다',s=>{s.sit();s.roll();s.act('yawn');});
 take('핥고 세수하기','앞발을 핥고 얼굴을 닦는다',s=>{s.sit();s.roll();s.act('lick')});
 take('배 보이기','식빵에서 옆으로 굴러 드러눕는다',s=>{s.loaf();s.roll();s.act('belly')});
 take('뒷발 차기','드러누운 배를 잡으면 껴안고 찬다',s=>{s.loaf();s.roll();s.act('belly',t=>{if(t>=3.5&&t<3.5+STEP)s.acts.grab(s.cat.skel.bone('spine_02').getWorldPosition(new Vector3()))})});
 take('고개 돌리기','앉아서 왼쪽, 오른쪽, 위, 아래를 본다',s=>{
  s.sit();s.roll();const {chest:c,yaw}=s.cat,look=(side:number,y:number,ahead:number)=>{s.cat.attention=new Vector3(c.x+Math.sin(yaw)*ahead+Math.cos(yaw)*side,y,c.z+Math.cos(yaw)*ahead-Math.sin(yaw)*side);s.run(1.4)};
  look(.9,.3,.25);s.mark('왼쪽');look(-.9,.3,.25);s.mark('오른쪽');look(0,1.3,.6);s.mark('위');look(0,-.05,.30);s.mark('아래');look(0,.35,1.5)});
 take('쓰다듬기','머리를 문지르면 손 쪽으로 고개를 민다',s=>{
  s.sit();s.roll();const head=()=>s.cat.skel.bone('head').getWorldPosition(new Vector3()),f=new Vector3(Math.sin(s.cat.yaw),0,Math.cos(s.cat.yaw)),from=head().addScaledVector(f,1.2).add(new Vector3(0,.35,0)),ray=(x:number,y:number)=>new Ray(from.clone(),head().add(new Vector3(x,y,0)).sub(from).normalize());
  s.run(.3);s.hand.press(ray(0,.03));for(let t=0;t<4;t+=STEP){s.hand.drag(ray(.03*Math.sin(t*5),.03+.03*Math.cos(t*4)));s.run(STEP)}s.hand.release();s.run(1.5)});
 return {fps:FPS,bones,forms,moves};
}

function stage(glb:Uint8Array,follow:boolean){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);cat.tailRestSide=-1;
 const mesh=pelt(glb,cat.skel,true),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),root=cat.skel.root,bones=[...cat.skel.restLocalQ.keys()];
 const rest=bones.map(n=>new Matrix4().compose(cat.skel.restHead.get(n)!,cat.skel.restWorldQ.get(n)!,new Vector3(1,1,1)).invert());
 const lying={weight:(k:'sit'|'loaf')=>(cat.sit?.weight(k)??0)*(1-acts.roll)},base=new Matrix4(),m=new Matrix4(),p=new Vector3(),q=new Quaternion(),z=new Vector3();
 let clock=0,on=false,count=0;
 const s={cat,acts,hand,bones,forms:Object.keys(mesh.morphTargetDictionary!),frames:[] as number[][],keys:[] as number[][],marks:{} as Record<string,number>,nap:false,
  roll(){on=true;count=0;aim()},
  mark(n:string){s.marks[n]=s.frames.length},
  run(t:number){for(let k=0;k<Math.round(t/STEP);k++)step()},
  until(ok:()=>boolean,limit:number){for(let t=0;t<limit;t+=STEP){if(ok())return;step()}throw Error('행동이 끝나지 않음')},
  goal(x:number,z:number){if(!cat.setGoal(new Vector3(x,room.heightAt(x,z),z)))throw Error('걷지 못함')},
  sit(){s.run(.5);cat.sitDown('sit');cat.tailRestSide=-1;s.run(3.5)},
  loaf(){s.sit();cat.shiftRest('loaf');s.run(4)},
  act(kind:'yawn'|'lick'|'belly',each=(_t:number)=>{}){s.run(.3);if(!acts.start(kind))throw Error('시작하지 못함 '+kind);for(let t=0;acts.kind&&t<30;t+=STEP){each(t);step()}s.run(.5)}};
 function aim(){
  // 처음 있던 자리와 방향을 모델의 자리와 방향으로 되돌린다
  root.updateWorldMatrix(true,true);root.getWorldPosition(p);
  base.makeRotationY(-cat.yaw).multiply(new Matrix4().makeTranslation(-p.x,-room.heightAt(p.x,p.z),-p.z));
 }
 function step(){
  clock+=STEP;const ease=acts.kind?14:s.nap?1.7:6;
  cat.eyeHold=(cat.eyeHold??0)+(Math.max(acts.eyes,s.nap?.955:hand.on?.94:0)-(cat.eyeHold??0))*(1-Math.exp(-ease*STEP));
  hand.before();acts.before();cat.update(STEP);acts.after(STEP);hand.after(STEP);
  if(!on||count++%(60/FPS))return;
  if(follow)aim();root.updateWorldMatrix(true,true);
  s.frames.push(bones.flatMap((n,i)=>{m.multiplyMatrices(base,cat.skel.bone(n).matrixWorld).multiply(rest[i]).decompose(p,q,z);
   if(Math.abs(z.x-1)+Math.abs(z.y-1)+Math.abs(z.z-1)>.003)throw Error('늘어난 뼈 '+n+' '+z.toArray());return [...p.toArray(),...q.toArray()].map(v=>+v.toFixed(6))}));
  mould(mesh,cat.eyeClose,clock,0,cat.sit&&lying as never,undefined,0,acts.open);s.keys.push([...mesh.morphTargetInfluences!].map(v=>+v.toFixed(4)));
 }
 return s;
}
