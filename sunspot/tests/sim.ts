import {Cat} from '../src/cat/cat';
import {Room} from '../src/world/room';
import {NavGrid} from '../src/world/nav';
import {bonesFromJson} from '../src/cat/modelCat';
import rig from '../src/cat/rig_tabby.json';
import {Vector3} from 'three';
import {Timer} from '../src/timer';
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
export {Book,wares,slots,BONUS,LEAST} from '../src/book';
export {seeded} from './check';
export {SPOTS} from '../src/world/things';
