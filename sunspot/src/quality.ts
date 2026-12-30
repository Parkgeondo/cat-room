/** 화질 한 단계: 화면 점을 몇 배로 그릴지와 털 겹 수 */
export interface Step{ratio:number;hair:number}
/** 휴대폰의 단계와 그 밖의 기기의 단계. 휴대폰은 화면이 촘촘해 점을 줄이면 금세 흐려 보이므로 털부터 줄이고, 1.5배 밑으로는 내리지 않는다 */
export const PHONE:Step[]=[{ratio:2,hair:6},{ratio:2,hair:4},{ratio:1.75,hair:4},{ratio:1.5,hair:3}];
export const WIDE:Step[]=[{ratio:1.8,hair:14},{ratio:1.55,hair:11},{ratio:1.3,hair:8},{ratio:1,hair:6},{ratio:.8,hair:5}];
/** 몇 장마다 살피는지, 첫 장면을 준비하느라 느린 처음 몇 장은 보지 않는지, 단계를 바꾼 뒤 몇 장을 넘기는지 */
const LOOK=30,WARM=30,SETTLE=6;
/** 낮춘 보람이 있으려면 한 장에 드는 시간이 이만큼은 줄어야 한다 */
const WORTH=.93;
/** 이만큼 잇따라 매끄러우면 (약 5초) 한 단계 올려 본다. 올렸다가 다시 끊길 때마다 두 배씩 더 기다린다 */
const REST=10;

/**
 * 장면이 끊기면 화질을 한 단계씩 낮추고, 매끄러워지면 다시 올린다. 끝까지 낮춰도 빨라지지 않으면 그림 때문에 느린 것이 아니므로
 * (배터리를 아끼느라 초당 30장으로 묶인 휴대폰 등) 가장 고운 단계로 되돌리고 그만둔다.
 */
export class Quality{
 level=0;
 private times:number[]=[];
 private wait=WARM;
 /** 가장 고운 단계에서 낮추기 시작할 때 한 장에 걸린 시간. 보람을 견줄 일이 없으면 0 */
 private from=0;
 private slow=0;
 private held=false;
 private calm=0;
 private rest=REST;
 private raised=false;
 constructor(readonly steps:Step[]){}
 get step(){return this.steps[this.level]}
 private go(level:number){this.level=level;this.calm=0;this.wait=SETTLE;return true}
 /** 한 장에 걸린 시간 dt 와, 넘으면 느린 것으로 볼 시간 slow (초). 단계를 바꾸면 true */
 tick(dt:number,slow:number){
  if(this.held||dt>.75)return false;
  // 집중을 시작하거나 마치면 목표가 달라지므로 처음부터 다시 잰다
  if(slow!==this.slow){this.slow=slow;this.times=[];this.from=this.calm=0;this.raised=false;return false}
  if(this.wait>0){this.wait--;return false}
  this.times.push(dt);if(this.times.length<LOOK)return false;
  // 잠깐 한 번 멈춘 것에 흔들리지 않게 가운데 값을 본다
  const mid=this.times.sort((a,b)=>a-b)[LOOK>>1];this.times=[];
  if(mid<=slow){
   this.from=0;if(!this.level||++this.calm<this.rest)return false;
   this.raised=true;return this.go(this.level-1)
  }
  this.calm=0;if(this.raised){this.raised=false;this.rest*=2}
  if(!this.level)this.from=mid;
  if(this.level<this.steps.length-1)return this.go(this.level+1);
  // 화면이 그리는 장 수는 뚝뚝 끊겨 바뀌므로, 한 단계마다가 아니라 끝까지 낮춘 뒤에 보람을 견준다
  const vain=mid>this.from*WORTH&&this.from>0;this.from=0;
  return vain&&(this.held=this.go(0))
 }
}
