export type Phase='ready'|'active'|'paused'|'done';
export type Kind='focus'|'demo'|'break';
/** 52비트의 고른 난수 */
const ticket=()=>{const [a,b]=crypto.getRandomValues(new Uint32Array(2));return a%2**20*2**32+b||1};
export class Timer {
 phase:Phase='ready';
 kind:Kind='focus';
 mode=0;
 get scenario(){return this.kind==='demo'?(this.mode||1):this.mode}
 returned=false;
 minutes=25;
 /** 이번 집중의 번호. 시작한 때와 상관없이 고르게 뽑아, 시각을 되돌리거나 두 창에서 같은 순간에 시작해도 겹치지 않는다 */
 id=0;
 /** 집중이 끝나거나 그만둘 때 부른다: 번호, 집중한 시간(ms), 정한 분, 끝난 때 */
 onFocus?:(id:number,ms:number,goal:number,end:number)=>void;
 end=0;
 left=1500000;
 get duration(){return this.kind==='demo'?20000:this.kind==='break'?300000:this.minutes*60000}
 get working(){return this.phase==='active'||this.phase==='paused'}
 get visit(){
  if(!this.working||this.returned||this.kind==='break')return 0;
  const frac=1-this.left/this.duration;
  return frac>=.2&&frac<(this.kind==='demo'?.71:.78)?this.scenario:0
 }
 reset(){this.kind='focus';this.phase='ready';this.left=this.duration;this.returned=false}
 start(k:Kind,now:number,id=ticket()){this.kind=k;this.id=id;this.returned=false;this.left=this.duration;this.end=now+this.left;this.phase='active'}
 update(now:number){
  let changed=false;
  if(this.phase==='active'){
   // 남은 시간은 늘지 않는다. 늘었으면 컴퓨터의 시각이 뒤로 간 것이므로, 마지막으로 센 만큼에서 이어 센다
   if(this.end-now>this.left)this.end=now+this.left;
   this.left=Math.min(this.duration,Math.max(0,this.end-now));
   if(!this.left){
    this.phase='done';
    // 앱을 닫아 둔 사이 날이 바뀌었어도, 끝난 때의 기록으로 남는다
    if(this.kind==='focus')this.onFocus?.(this.id,this.duration,this.minutes,this.end);
    changed=true
   }
  }
  return changed
 }
 /** 끝까지 채우지 않고 그만둔다 */
 quit(now:number){
  this.update(now);
  if(this.working&&this.kind==='focus')this.onFocus?.(this.id,this.duration-this.left,this.minutes,now);
  this.reset()
 }
 toggle(now:number){
  if(this.phase==='active'){this.update(now);if(this.left>0)this.phase='paused'}
  else if(this.phase==='paused'){this.phase='active';this.end=now+this.left}
 }
}
