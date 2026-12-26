import * as T from 'three';
import type {Cat} from './cat';
import type {Act,Acts} from './acts';

const any=(a:number,b:number)=>a+Math.random()*(b-a);

/** 둘러볼 곳: 창밖, 화분, 찻잔, 책, 방 안쪽 */
const PLACES=[[-.25,.42,-1.3],[.35,.5,-1.4],[-.75,.3,-.45],[-.62,.1,.1],[.1,.06,.62],[.7,.12,.1],[1.1,.35,.7]].map(p=>new T.Vector3(...p as [number,number,number]));

/** 쉬는 동안의 버릇: 보는 사람과 주변을 번갈아 보고, 이따금 하품하거나 발을 핥거나 드러눕는다 */
export class Habits{
 private until=0;
 private spot:T.Vector3|null=null;
 private kind:'sit'|'loaf'|null=null;
 private plan:{act:Act,at:number}|null=null;
 private last:Act|null=null;
 private bored=0;
 constructor(private cat:Cat,private acts:Acts){}
 /** 지금 볼 곳. null 이면 앞을 본다 */
 look(clock:number){
  if(clock>=this.until){
   const {chest,yaw,viewer}=this.cat;
   // 목이 돌아가는 만큼 안에 있는 곳만 본다
   const seen=(p:{x:number,z:number})=>Math.cos(Math.atan2(p.x-chest.x,p.z-chest.z)-yaw)>.1;
   const near=PLACES.filter(p=>p!==this.spot&&seen(p)),r=Math.random();
   if(this.spot!==viewer&&r<.62&&seen(viewer)){this.spot=viewer;this.until=clock+any(3,7.5)}
   else if(near.length&&r<.9){this.spot=near[Math.floor(Math.random()*near.length)];this.until=clock+any(1.6,4.6)}
   else{this.spot=null;this.until=clock+any(1.5,3)}
  }
  return this.spot;
 }
 /** 앉거나 식빵을 굽는 동안 매 칸 부른다. 자세마다 한 번 무엇을 할지 정한다 */
 rest(clock:number,free:boolean){
  const kind=free&&this.cat.sit?.phase==='hold'?this.cat.sit.kind as 'sit'|'loaf':null;
  if(kind!==this.kind){this.kind=kind;this.plan=kind&&this.choose(kind,clock)}
  if(this.plan&&clock>=this.plan.at&&this.acts.start(this.plan.act)){this.last=this.plan.act;this.plan=null}
 }
 private choose(kind:'sit'|'loaf',clock:number){
  const own:Act=kind==='sit'?'lick':'belly',r=Math.random();
  // 아무것도 안 하고 쉬는 일이 두 번 이어지지 않고, 같은 버릇도 되풀이하지 않는다
  let act:Act|null=r<.5?own:r<.75?'yawn':null;
  if(act===this.last)act=act===own?'yawn':own;
  if(!act&&this.bored++)act=this.last===own?'yawn':own;
  if(!act)return null;
  this.bored=0;
  return {act,at:clock+(act==='belly'?any(3,7):any(2.5,6))};
 }
}
