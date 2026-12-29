import type {Cat} from './cat';
import {BERTH,SPOTS} from '../world/things';

/** 방석 위에서 다음에 갈 곳(가슴 기준)을 무작위로 고른다. 너무 가깝거나 뒤로 홱 돌아야 하는 곳은 덜 고른다 */
export function pickSpot(from:{x:number,z:number},yaw:number){
 let best=-1,x=-.13,z=.02;const {tea:{at:[tx,,tz]}}=SPOTS;
 for(let i=0;i<16;i++){
  const u=-.34+Math.random()*.86,v=-.10+Math.random()*.23,dx=u-from.x,dz=v-from.z,far=Math.hypot(dx,dz);
  // 닿았을 때 가슴 뒤로 이어지는 몸까지 방석 안에 들어가야 한다. 두 방석의 틈(x .238)에도 서지 않는다
  const bx=u-dx/far*.27,bz=v-dz/far*.27;
  if(far<.2||Math.abs(u-.238)<.07||bx<-.4||bx>.66||Math.abs(bz)>.17)continue;
  // 방석 왼쪽 자리를 코앞에 두고 서면 거기 놓인 물건을 비켜 나갈 수 없다
  if(dx<0&&Math.hypot(u-tx,v-tz)<BERTH+.16)continue;
  const a=Math.atan2(dx,dz)-yaw,turn=Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));
  const score=Math.random()+.5*Math.min(1,far/.4)-.35*Math.max(0,turn-1.2);
  if(score>best){best=score;x=u;z=v}
 }
 return {x,z};
}

/** 가운데 자리로 부를 곳. 목표점은 가슴 기준이므로 들어오는 쪽과 몸 길이를 반영한다 */
export function homeSpot(root:{x:number,z:number},yaw:number){
 let dx=-.13-root.x,dz=-root.z;
 if(Math.hypot(dx,dz)<.09){dx=Math.sin(yaw);dz=Math.cos(yaw)}
 const far=Math.hypot(dx,dz);
 return {x:-.13+dx/far*.146,z:.018+dz/far*.132};
}

/** 걷는 중이거나, 곧 걸으려고 일어서는 중 */
export const leaving=(cat:Cat)=>cat.isWalking||!!cat.sit?.pendingGoal;

/** 스스로 돌아다니기: 걷고, 닿은 자리에서 앉거나 식빵을 굽거나 잠깐 서서 둘러보고, 다시 옮긴다 */
export class Roam{
 /** 다음에 자리를 옮길 때 (Infinity 는 닿은 뒤에 정한다) */
 private leave=5+Math.random()*5;
 private rest:'sit'|'loaf'|'stand'='sit';
 private trek=0;
 constructor(private cat:Cat,private walk:(x:number,z:number)=>void,private home:()=>void){}
 private go(){
  const r=Math.random(),to=pickSpot(this.cat.chest,this.cat.yaw);
  this.rest=r<.55?'sit':r<.75?'loaf':'stand';this.leave=Infinity;
  this.walk(to.x,to.z);
 }
 /** 매 칸 부른다. 방석 모서리에서 길을 못 찾고 6초 넘게 맴돌면 가운데 자리로 돌아온다 */
 watch(free:boolean,dt:number){
  this.trek=free&&this.cat.isWalking?this.trek+dt:0;
  if(this.trek>6){this.trek=0;this.rest='sit';this.home()}
 }
 /** 쓰다듬는 손에 녹아 식빵 자세로 엎드린다. 서 있었으면 머물 시간을 엎드린 뒤에 새로 정한다 */
 melt(){if(this.rest==='stand')this.leave=Infinity;this.rest='loaf'}
 /** 하던 버릇이 막 끝났으면 잠깐은 더 머문다 */
 stay(clock:number,least:number){if(this.leave!==Infinity)this.leave=Math.max(this.leave,clock+least)}
 /** 걷지 않을 때 매 칸 부른다. still 은 멈춘 뒤 흐른 때, petted 는 쓰다듬는 중. 자세를 바꾸기 시작하면 true */
 idle(clock:number,still:number,petted:boolean){
  const {cat}=this,hold=cat.sit?.phase==='hold',stand=this.rest==='stand'&&!cat.sit;
  const pose=this.rest==='loaf'?'loaf':'sit';
  if(this.leave===Infinity&&(hold||stand))this.leave=clock+(stand?2+Math.random()*3:pose==='loaf'?22+Math.random()*20:12+Math.random()*13);
  if((hold||stand)&&clock>this.leave&&!petted){this.go();return false}
  if(hold&&cat.sit?.kind!==pose&&still>1.2){if(!cat.shiftRest(pose))cat.standUp();return true}
  // 앉을 자리가 안 나오면 다른 곳으로 옮긴다
  if(!cat.sit&&!stand&&still>.35&&!cat.sitDown(pose)&&still>3.5&&!petted)this.go();
  return false;
 }
}
