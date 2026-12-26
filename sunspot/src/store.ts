import {Book,whole} from './book';
import type {Timer} from './timer';

type Box=Pick<Storage,'getItem'|'setItem'>;
/** 시계와 장부를 함께 적는 자리. 한 번에 적으므로 한쪽만 저장되는 일이 없다. TIMER 는 시계를 따로 적던 예전 판의 자리로, 읽기만 한다 */
export const BOOK='sunspot:book:v1',TIMER='sunspot:desk:v1';
/** 시계를 고친 때와 고친 창. 여러 창의 시계 가운데 새것을 고르고, 그사이 바뀌었는지 알아보는 데 쓴다 */
interface Stamp{rev:number;by:number}
type Clock=Stamp&{state:Pick<Timer,'phase'|'kind'|'mode'|'returned'|'minutes'|'id'|'end'|'left'>};
const parse=(text:string|null):any=>{try{return JSON.parse(text??'null')}catch{}};
interface Over{id:number;ms:number;goal:number;end:number}
const newer=(a:Stamp,b:Stamp)=>a.rev>b.rev||a.rev===b.rev&&a.by>b.by;

/** 저장된 시계를 읽는다. 하나라도 말이 안 되는 값이 있으면 버린다 */
function clockOf(raw:any,now:number):Clock|undefined{
 const {rev,by,phase,kind,mode,returned,minutes,id,end,left}=raw??{};
 if(!['ready','active','paused','done'].includes(phase)||!['focus','demo','break'].includes(kind)||!whole(minutes,180)||!minutes)return;
 const long=kind==='demo'?20000:kind==='break'?300000:minutes*60000;
 if(!whole(end)||!whole(left,long)||(phase==='active'||phase==='paused')&&!left||phase==='active'&&!end||phase!=='ready'&&id!==undefined&&!whole(id))return;
 return {rev:whole(rev)&&rev?rev:1,by:whole(by)?by:0,state:{phase,kind,mode:[0,1,2].includes(mode)?mode:0,returned:returned===true,minutes,
  // 번호가 없던 예전 판의 집중은 시작한 때를 번호로 삼는다
  id:phase==='ready'?whole(id)?id:0:id??Math.max(0,end-long),
  // 컴퓨터의 시각이 뒤로 갔으면 남은 만큼만 센다
  end:phase==='active'&&end>now+long?now+left:end,left}};
}

/**
 * 시계와 장부를 브라우저에 저장한다. 고치는 일은 모두 change 를 지난다: 한 번 읽어 합치고, 고치고, 한 번 적는다.
 * 여러 창이 어떤 차례로 적고 듣더라도 장부는 합쳐서 같아지고(Book.join), 시계는 나중에 고친 것을 따른다.
 * 브라우저 저장소에는 잠금이 없다. 두 창이 몇 ms 사이에 겹쳐 적으면 늦은 쪽이 덮지만, 덮인 창이 알림을 듣고(heard) 빠진 것을 다시 적는다
 */
export class Store{
 book=new Book();
 /** 읽거나 적지 못해 이 창에만 있는 것이 있다 */
 owing=false;
 /** 이 창의 시계를 마지막으로 고친 때와 창. 아직 고친 적이 없으면 rev 가 0 */
 stamp:Stamp={rev:0,by:0};
 private readonly me=Math.floor(Math.random()*2**32);
 private retry=0;
 /** 방금 그만둔 집중 */
 private over?:Over;
 constructor(private box:()=>Box,private timer:Timer){timer.onFocus=(id,ms,goal,end)=>{this.over={id,ms,goal,end}}}
 /** 화면에 보이는 시계. 고르는 창을 열 때 적어 두었다가 turn 에 준다 */
 get look(){return {...this.stamp,phase:this.timer.phase}}
 /** 저장된 글. 없으면 null, 읽지 못하면 undefined */
 private get(key:string){try{return this.box().getItem(key)}catch{return undefined}}
 /** 저장된 장부. 장부에 시계가 없으면 예전 판의 시계도 한 번에 읽는다. 어느 하나라도 읽지 못하면 undefined */
 private load(now:number):{text:string|null,old:string|null}|undefined{
  const text=this.get(BOOK);if(text===undefined)return;
  const old=clockOf(parse(text)?.clock,now)?null:this.get(TIMER);return old===undefined?undefined:{text,old};
 }
 /** 저장된 글을 이 창에 합친다. 글과 똑같아졌으면 true */
 private take({text,old}:{text:string|null,old:string|null},now:number){
  const saved=Book.read(text),kept=clockOf(parse(text)?.clock,now),{timer}=this;let clock=kept??this.revive(saved,now),fresh=!newer(this.stamp,kept??{rev:0,by:0});
  if(!clock&&old){
   // 시계를 따로 적던 예전 판의 것과, 거기 있던 오늘의 합계(분)를 이어받는다
   const raw=parse(old);clock=clockOf(raw,now);if(raw?.day===new Date(now).toDateString())this.book.carry(raw.total,now);
  }
  this.book.join(saved);
  // 집중에 한 일을 따로 적지 않던 판의 시계
  if(clock&&!this.book.knows(clock.state.id))this.follow(clock,clock.state);
  if(clock&&newer(clock,this.stamp)){Object.assign(timer,clock.state);this.stamp={rev:clock.rev,by:clock.by}}
  const run=timer.kind==='focus'&&timer.phase!=='ready'?this.book.run(timer.id):undefined;
  // 다른 창에서 이미 그만둔 집중이면 시계도 처음으로 돌린다
  if(run?.phase==='closed'){timer.reset();fresh=false}
  else if(run?.phase==='active'&&timer.phase==='active'&&run.rev===this.stamp.rev&&run.by===this.stamp.by){
   // 컴퓨터의 시각이 뒤로 가서 끝날 때를 당겼으면 시계와 장부를 맞춘다
   if(timer.end<run.end)this.book.track({...run,end:timer.end});else timer.end=run.end;
  }
  this.settle(now);
  return fresh&&!!(kept||!this.stamp.rev)&&saved.same(this.book);
 }
 /** 시계만 깨졌으면 끝나지 않은 집중에서 되살린다 */
 private revive(saved:Book,now:number):Clock|undefined{
  const r=saved.open;return r&&clockOf({...r,kind:'focus',mode:0,returned:false,minutes:r.goal},now);
 }
 /** 시계에 걸린 집중을 장부에 잇는다 */
 private follow({rev,by}:Stamp,{kind,phase,id,minutes,end,left}:Clock['state']){
  if(kind==='focus'&&(phase==='active'||phase==='paused'))this.book.track({id,goal:minutes,rev,by,phase,end,left});
 }
 private settle(now:number){
  const {kind,phase,id,end}=this.timer,focus=kind==='focus'&&phase!=='ready';if(!this.stamp.rev)return;
  if(focus&&phase==='done')this.book.finish(id,this.stamp.rev,this.stamp.by,end);
  this.book.settle(focus?id:-1,now);
 }
 /** 시계를 지금에 맞춘다. 막 끝났으면 true */
 private pass(now:number){const over=this.timer.update(now);this.settle(now);return over}
 private write(){
  const {phase,kind,mode,returned,minutes,id,end,left}=this.timer,clock=this.stamp.rev?{...this.stamp,phase,kind,mode,returned,minutes,id,end,left}:undefined;
  try{this.box().setItem(BOOK,JSON.stringify({...this.book.toJSON(),clock}));this.owing=false}catch{this.owing=true}
 }
 /** 저장된 것과 합친 다음 fn 으로 고치고 한 번에 적는다. 읽지 못했으면 이 창에만 두고, 읽을 수 있게 된 뒤에 합쳐서 적는다 */
 private change<R>(fn:()=>R,now=Date.now()){
  const saved=this.load(now);if(saved)this.take(saved,now);
  const out=fn();if(saved)this.write();else this.owing=true;return out;
 }
 /** 앱을 열 때 한 번 */
 open(now:number){const saved=this.load(now);if(!saved)this.owing=true;else if(!this.take(saved,now)&&(saved.text!==null||this.stamp.rev||this.book.log.length))this.write()}
 /** 장부를 고친다 */
 note<R>(fn:(b:Book)=>R,now=Date.now()){return this.change(()=>fn(this.book),now)}
 /** 시계를 고친다. was 를 본 뒤로 시계가 바뀌었거나 집중이 끝났으면 고치지 않고 false */
 turn(fn:()=>void,was:Stamp&{phase?:Timer['phase']}=this.look,now=Date.now()){
  return this.change(()=>{
   if(this.pass(now)||newer(this.stamp,was)||newer(was,this.stamp)||was.phase&&was.phase!==this.timer.phase)return false;
   this.over=undefined;fn();this.stamp={rev:Math.max(now,this.stamp.rev+1),by:this.me};
   const over=this.over as Over|undefined;
   if(over)this.book.track({...this.stamp,id:over.id,goal:over.goal,phase:'closed',end:over.end,left:over.goal*60000-over.ms});
   this.follow(this.stamp,this.timer);this.settle(now);return true;
  },now);
 }
 /** 때때로 부른다. 집중이 끝난 것으로 보이면 다른 창에서 멈추거나 그만두지 않았는지 확인한 뒤에 끝낸다 */
 tick(now:number){
  const {phase,end}=this.timer;
  if(phase==='active'&&now>=end||this.owing&&now>=this.retry){
   // 기록이 많아 오래 걸려도, 끝난 때부터 다시 2초를 쉰다
   const t=performance.now();this.change(()=>this.pass(now),now);this.retry=now+2000+performance.now()-t;
  }
  else this.timer.update(now);
 }
 /** 다른 창에서 저장했다. 그 글과 지금 저장된 글을 모두 합치고, 저장된 글에 빠진 것이 있으면 다시 적는다 */
 heard(key:string|null,text:string|null,now=Date.now()){
  if(key!==BOOK||!text)return;
  this.take({text,old:null},now);const saved=this.load(now);
  if(!saved)this.owing=true;else if(!this.take(saved,now))this.write();
 }
}
