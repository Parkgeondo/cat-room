/** 화질 한 단계: 화면 점을 몇 배로 그릴지와 털 겹 수 */
export interface Step{ratio:number;hair:number}
/** 처음부터 가볍게 시작하는 휴대폰의 단계와, 그 밖의 기기의 단계 */
export const PHONE:Step[]=[{ratio:1.35,hair:6},{ratio:1.2,hair:5},{ratio:1,hair:4},{ratio:.85,hair:3}];
export const WIDE:Step[]=[{ratio:1.8,hair:14},{ratio:1.55,hair:11},{ratio:1.3,hair:8},{ratio:1,hair:6},{ratio:.8,hair:5}];
/** 몇 장마다 살피는지, 첫 장면을 준비하느라 느린 처음 몇 장은 보지 않는지 */
const LOOK=30,WARM=30;
/** 낮춘 보람이 있으려면 한 장에 드는 시간이 이만큼은 줄어야 한다 */
const WORTH=.93;

/**
 * 장면이 끊기면 화질을 한 단계씩 낮춘다. 낮춰도 빨라지지 않으면 그림 때문에 느린 것이 아니므로
 * (배터리를 아끼느라 초당 30장으로 묶인 휴대폰 등) 되돌리고 그만둔다.
 */
export class Quality{
 level=0;
 private times:number[]=[];
 private wait=WARM;
 private before=0;
 private slow=0;
 private held=false;
 constructor(readonly steps:Step[]){}
 get step(){return this.steps[this.level]}
 /** 한 장에 걸린 시간 dt 와, 넘으면 느린 것으로 볼 시간 slow (초). 단계를 바꾸면 true */
 tick(dt:number,slow:number){
  if(this.held||dt>.75)return false;
  // 집중을 시작하거나 마치면 목표가 달라지므로 처음부터 다시 잰다
  if(slow!==this.slow){this.slow=slow;this.times=[];this.before=0;return false}
  if(this.wait>0){this.wait--;return false}
  this.times.push(dt);if(this.times.length<LOOK)return false;
  // 잠깐 한 번 멈춘 것에 흔들리지 않게 가운데 값을 본다
  const mid=this.times.sort((a,b)=>a-b)[LOOK>>1];this.times=[];
  if(this.before&&mid>this.before*WORTH){this.level--;this.held=true;return true}
  this.before=0;
  if(mid<=slow||this.level>=this.steps.length-1)return false;
  this.before=mid;this.level++;this.wait=6;return true
 }
}
