export type Phase='ready'|'active'|'paused'|'done';
export type Kind='focus'|'demo'|'break';
export class Timer {
 phase:Phase='ready';
 kind:Kind='focus';
 mode=0;
 get scenario(){return this.kind==='demo'?(this.mode||1):this.mode}
 returned=false;
 minutes=25;
 total=0;
 day='';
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
 start(k:Kind,now:number){this.kind=k;this.returned=false;this.left=this.duration;this.end=now+this.left;this.phase='active'}
 update(now:number){
  let changed=false;
  const day=new Date(now).toDateString();
  if(this.day!==day){this.total=0;this.day=day;changed=true}
  if(this.phase==='active'){
   this.left=Math.min(this.duration,Math.max(0,this.end-now));
   if(!this.left){
    this.phase='done';
    if(this.kind==='focus'&&new Date(this.end).toDateString()===day)this.total+=this.minutes;
    changed=true
   }
  }
  return changed
 }
 toggle(now:number){
  if(this.phase==='active'){this.update(now);if(this.left>0)this.phase='paused'}
  else if(this.phase==='paused'){this.phase='active';this.end=now+this.left}
 }
}
