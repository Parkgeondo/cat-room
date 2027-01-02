import {Cat} from '../src/cat/cat';
import {Room} from '../src/world/room';
import {NavGrid} from '../src/world/nav';
import {bonesFromJson} from '../src/cat/modelCat';
import rig from '../src/cat/rig_tabby.json';
import {MathUtils,Vector3} from 'three';
import {Timer} from '../src/timer';
import {Roam,homeSpot} from '../src/cat/roam';
import {clearAisle,DOOR,exitSide} from '../src/world/things';
import {seeded} from './check';
const room=new Room(),nav=new NavGrid(room);
const cat=new Cat(room,nav,{defs:bonesFromJson(rig),probeScale:1.5,clips:true});
cat.clipWalk=true;
function sim(n:number){for(let k=0;k<120*n;k++)cat.update(1/120)}
function go(x:number,z:number,rest:boolean){
 if(!cat.setGoal(new Vector3(x,room.heightAt(x,z),z)))throw Error('이동 시작 실패');
 let i=0;
 for(;i<2400;i++){cat.update(1/120);if(i>6&&!cat.sit&&!cat.isWalking)break}
 if(cat.isWalking||Math.abs(cat.chest.x-x)>.072)throw Error('도착 실패 '+x);
 if(rest){
  for(let j=0;j<360&&!cat.sit;j++){cat.update(1/120);cat.sitDown('loaf')}
  sim(2);if(cat.sit?.phase!=='hold')throw Error('식빵 자세 실패 '+x);
 }else sim(.4);
}
export function visit(){
 cat.placeAt(1.16,-.108,-1.32);sim(1);go(.405,.074,true);go(1.35,-.054,false);
}
export function away(){
 cat.placeAt(-.111,.018,.91);sim(1);
 if(!cat.sitDown('sit'))throw Error('앉기 실패');sim(2);
 go(-1.35,-.054,false);go(.015,.027,true);
 go(.54,.10,false);go(-.275,.017,true);
}
export {Timer};
export {Book,wares,olds,slots,clash,BONUS,LEAST} from '../src/book';
export {seeded} from './check';
/** 앱과 같은 길로 돌아다니다가 나가고 들어오는 동안 발과 몸이 지나간 곳: [x, z, 반지름, 발인지] */
export function outing(seed:number,times:number,slot:string|null=null){
 const side=exitSide([{slot}]);
 const old=Math.random;Math.random=seeded(seed);
 try{
  const grid=new NavGrid(room);clearAisle(grid);
  const cat=new Cat(room,grid,{defs:bonesFromJson(rig),probeScale:1.5,clips:true}),root=cat.skel.root.position,trace:[number,number,number,boolean][]=[],v=new Vector3(),dt=1/60;cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  let clock=0,still=0,pace=1,leaving=false;
  const walk=(x:number,z:number)=>{cat.setGoal(new Vector3(x,room.heightAt(x,z),z));still=0},home=()=>{const to=homeSpot(root,cat.yaw);walk(to.x,to.z)},roam=new Roam(cat,walk,home);
  const bones=['hand','fingers','foot','toes'].flatMap(n=>[n+'_L',n+'_R']).concat('chest','pelvis').map((n,i)=>[cat.skel.bone(n),i<8] as const);
  // 앱(scene.ts)처럼 걷거나 일어서는 동안에는 빠르게, 나가거나 멀리 있을 때는 더 빠르게 움직인다
  const step=()=>{for(let k=0;k<2;k++){
   const hurry=cat.isWalking||cat.sit?.phase==='exit';pace=MathUtils.damp(pace,hurry?(leaving||Math.abs(root.x)>.45?1.57:1.14):1,6,dt/2);
   cat.update(dt/2*pace);for(const [b,paw] of bones){b.getWorldPosition(v);trace.push([v.x,v.z,paw?.018:.07,paw])}
  }};
  const go=()=>{for(let i=0;i<14/dt;i++){step();if(i>4&&!cat.sit&&!cat.isWalking)return}};
  for(let n=0;n<times;n++){
   for(const stop=clock+6+Math.random()*30;clock<stop;clock+=dt){step();roam.watch(true,dt);if(cat.isWalking)still=0;else roam.idle(clock,still+=dt,false)}
   leaving=true;for(let k=0;k<4&&root.x*side<1.02;k++){walk(side*1.35,side>0?-.054:DOOR);go()}
   if(root.x*side<1.02)throw Error('나가지 못함 '+seed);
   leaving=false;home();go();if(Math.abs(root.x+.13)>.3)throw Error('돌아오지 못함 '+seed);
  }
  return trace;
 }finally{Math.random=old}
}
export {SPOTS,Things,BOARD,cords,exitSide} from '../src/world/things';
export {Store,TIMER,BOOK} from '../src/store';
export * as three from 'three';
