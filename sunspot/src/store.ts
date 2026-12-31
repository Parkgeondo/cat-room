import {acts,Book,flow,gone,hash,type Run,whole} from './book';
import type {Timer} from './timer';

type Box=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
/** 시계와 장부를 함께 적는 자리. 한 번에 적으므로 한쪽만 저장되는 일이 없다. TIMER 는 시계를 따로 적던 예전 판의 자리로, 읽기만 한다 */
export const BOOK='sunspot:book:v1',TIMER='sunspot:desk:v1';
/** 시계를 고친 때와 고친 창. 여러 창의 시계 가운데 새것을 고르고, 그사이 바뀌었는지 알아보는 데 쓴다 */
interface Stamp{rev:number;by:number}
type State=Pick<Timer,'phase'|'kind'|'mode'|'returned'|'minutes'|'id'|'end'|'left'>;
type Clock=Stamp&{state:State};
const stateOf=({phase,kind,mode,returned,minutes,id,end,left}:Timer):State=>({phase,kind,mode,returned,minutes,id,end,left});
const parse=(text:string|null):any=>{try{return JSON.parse(text??'null')}catch{}};
/** 시계의 확인 숫자. 값 하나만 깨져도 알아챈다 */
const seal=({rev,by,state:s}:Clock)=>hash([rev,by,s.phase,s.kind,s.mode,s.returned,s.minutes,s.id,s.end,s.left].join());
/** 장부에서 다투다 밀려난 물건과, 밀리기 전에 놓았던 때. 밀린 때로 골라 볼 수 있다 */
const shoved=(b:Book,only=(_by:number)=>true)=>new Map(b.pushed.flatMap(({id,at,by})=>only(by)?[[id,at]]:[]));
const newer=(a:Stamp,b:Stamp)=>a.rev>b.rev||a.rev===b.rev&&a.by>b.by;

/** 저장된 시계를 읽는다. 하나라도 말이 안 되는 값이 있으면 버린다. old 는 시계를 따로 적던 예전 판의 것으로, 없던 값을 채워 읽는다 */
function clockOf(raw:any,now:number,old=false):Clock|undefined{
 const {rev,by,sum,phase,kind,mode,returned,minutes,id,end,left}=raw??{};
 if(!['ready','active','paused','done'].includes(phase)||!['focus','demo','break'].includes(kind)||!whole(minutes,180)||!minutes)return;
 const long=kind==='demo'?20000:kind==='break'?300000:minutes*60000,on=phase==='active'||phase==='paused';
 if(!whole(end)||!whole(left,long)||on&&(!left||end<left)||phase!=='ready'&&id!==undefined&&!whole(id))return;
 // 번호가 없던 예전 판의 집중은 시작한 때를 번호로 삼는다
 const state:State={phase,kind,mode:[0,1,2].includes(mode)?mode:0,returned:returned===true,minutes,id:whole(id)?id:phase==='ready'?0:Math.max(0,end-long),end,left};
 // 예전 판의 시계는 쉬지 않고 센 것으로 보고 시작한 때를, 멈췄으면 멈춘 때를 고친 때로 삼는다
 const clock:Clock={rev:old?on?Math.max(1,end-(phase==='active'?long:left)):1:rev,by:old?0:by,state};
 if(!old&&!(whole(rev)&&rev&&whole(by)&&sum===seal(clock)))return;
 // 적은 뒤로 남은 시간은 줄기만 한다. 늘었으면 컴퓨터의 시각이 뒤로 간 것이다
 if(phase==='active')state.end=Math.min(end,now+left);return clock;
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
 /** 저장이 밀린 것이 몇 번째인지. 한 번 저장되고 나서 다시 밀리면 다른 번호라, 앞의 일을 두고 한 말인지 가릴 수 있다 */
 spell=0;
 /** 마지막으로 본 저장된 장부 */
 private stored?:Book;
 /** 그 집중을 놓은 것이 저장된 것을 보았다. 이 창이 아니라 다른 창이 저장했어도, 다른 것의 저장이 아직 밀려 있어도 그렇다 */
 freed(id:number){return this.stored?.run(id)?.until!==undefined}
 /** 이 창의 시계를 마지막으로 고친 때와 창. 아직 고친 적이 없으면 rev 가 0 */
 stamp:Stamp={rev:0,by:0};
 private readonly me=Math.floor(Math.random()*2**32);
 /** 다시 적어 볼 때. 컴퓨터의 시각을 고쳐도 어긋나지 않게 steady 로 잰다 */
 private retry=0;
 /** 저장된 것을 읽지 못한 채 고친 집중. 번호마다 고친 흐른 때와 고치기 전의 시계, 줄을 남겨, 그 전에 다른 창에서 고친 것이 있었으면 되돌린다 */
 private guesses=new Map<number,{at:number,stamp:Stamp,state:State,run?:Run}>();
 /** 컴퓨터의 시각이 steady 보다 가장 앞섰던 만큼과, 거기서 뒤로 간 만큼 */
 private ahead=-Infinity;private back=0;
 /** 컴퓨터의 시각이 뒤로 갔으면 시계의 끝날 때도 그만큼 당긴다. 화면이 멈춰 있던 사이에 되돌렸어도 흐른 만큼이 빠지지 않는다. 1초가 안 되는 것은 두 시계의 눈금이 다른 것으로 본다 */
 private see(now:number){
  const real=this.steady(),gap=now-real,last=this.spans.at(-1);
  // 시각을 옮긴 것은 마지막으로 본 때와 지금 사이다. 그사이에 밀린 것도 들어가게 앞뒤 구간을 다 늘려 잡는다
  if(!this.met){if(last)last.to=last.gap+real+1000;if(!last||Math.abs(gap-last.gap)>=1000)this.spans.push({gap,from:last?this.seen+gap:now,to:now+1000});this.seen=real}
  this.ahead=Math.max(this.ahead,gap);const back=Math.round(this.ahead-gap),more=back-this.back;if(Math.abs(more)<1000)return;
  this.back=back;if(more>0&&this.timer.working)this.timer.end=Math.max(this.timer.phase==='paused'?this.timer.left:0,this.timer.end-more);
 }
 /** 자리를 두고 다른 창과 다투다 상자로 밀려나, 아직 알리지 않은 물건들. 밀림마다 표가 다르다. 화면이 알린 뒤 뺀다 */
 bumped=new Map<string,object>();
 /** 이 창이 아는 밀림: 물건과, 밀리기 전에 놓았던 때. met 은 저장된 글을 한 번이라도 합쳤는지 */
 private known=new Map<string,number>();private met=false;
 /** 저장된 글을 처음 읽을 때까지 이 창이 본 컴퓨터의 시각. 시각을 되돌리거나 앞으로 옮길 때마다 한 구간(from 뒤 to 까지)이다. gap 은 그동안 시각이 steady 보다 앞선 만큼, seen 은 마지막으로 본 steady */
 private spans:{gap:number,from:number,to:number}[]=[];private seen=0;
 /** 이 창을 열기 전에 밀린 것인지. 이 창이 본 때가 아니면 그렇다. 시각을 되돌린 뒤에 열었으면 앞날로 적힌 것도 열기 전의 일이다 */
 private past=(by:number)=>!this.spans.some(s=>by>s.from&&by<=s.to);
 /** 장부가 바뀔 때마다 밀려난 물건을 살핀다. 새로 밀렸거나, 다시 놓였다가 또 밀렸으면 알릴 것에 넣고, 이제 밀려난 것이 아니면(다시 놓였거나 손으로 넣었으면) 뺀다 */
 private notice(){
  const now=shoved(this.book);
  for(const id of this.known.keys())if(!now.has(id))this.bumped.delete(id);
  for(const [id,at] of now)if(this.known.get(id)!==at)this.bumped.set(id,{});
  this.known=now;
 }
 /** key 는 장부를 적는 자리다. 로그인하면 계정마다 다르다 */
 constructor(private box:()=>Box,private timer:Timer,private steady=()=>performance.now(),private key=BOOK){}
 /** 화면에 보이는 시계. 고르는 창을 열 때 적어 두었다가 turn 에 준다 */
 get look(){return {...this.stamp,phase:this.timer.phase}}
 /** 저장된 글. 없으면 null, 읽지 못하면 undefined */
 private get(key:string){try{return this.box().getItem(key)}catch{return undefined}}
 /** 읽거나 적지 못했다. 2초를 쉬고 다시 해 본다 */
 private fail(){if(!this.owing)this.spell++;this.owing=true;this.retry=this.steady()+2000}
 /** 저장된 장부. 장부에 시계가 없으면 예전 판의 시계도 한 번에 읽는다. 어느 하나라도 읽지 못하면 undefined */
 private load(now:number):{text:string|null,old:string|null}|undefined{
  const text=this.get(this.key);if(text===undefined)return;
  const old=parse(text)?.clock||this.key!==BOOK?null:this.get(TIMER);return old===undefined?undefined:{text,old};
 }
 /** 저장된 글을 이 창에 합친다. 글과 똑같아졌으면 true. 이어서 더 합칠 글이 있으면 last 를 false 로 해서, 시계에 걸리지 않은 집중을 섣불리 마무리하지 않는다 */
 private take({text,old}:{text:string|null,old:string|null},now:number,last=true){
  const saved=Book.read(text),kept=clockOf(parse(text)?.clock,now),{timer,book}=this;this.stored=saved;this.sync();
  // 읽지 못한 채 고친 집중을 다른 창에서도 고쳤다
  for(const [id,{at,stamp,state,run}] of this.guesses){
   const r=saved.run(id);if(!r)continue;
   // 다른 창이 먼저였으면 내가 한 일은 없던 것이다. 다른 창이 나중에 놓았으면 한 일은 남기되, 시계는 그 창을 따른다
   const first=r.until!==undefined&&r.until<=at||acts(r).some(o=>newer(o,stamp)&&o.rev<=at);if(!first&&r.until===undefined)continue;
   this.guesses.delete(id);if(first)book.undo(id,run);if(timer.id===id&&timer.kind==='focus'){Object.assign(timer,state);this.stamp=stamp}
  }
  let clock=kept??this.revive(saved,now),fresh=!newer(this.stamp,kept??{rev:0,by:0});
  if(!clock&&old){
   // 시계를 따로 적던 예전 판의 것과, 거기 있던 오늘의 합계(분)를 이어받는다
   const raw=parse(old);clock=clockOf(raw,now,true);if(raw?.day===new Date(now).toDateString())book.carry(raw.total,now);
  }
  // 처음 읽은 글에 있던 밀림 가운데 이 창을 열기 전의 것은 아는 것으로 친다. 읽지 못하는 동안 겹친 것은 어느 창의 물건이든 알린다
  if(!this.met){this.met=true;this.known=shoved(saved,this.past);this.spans=[]}
  book.join(saved);this.notice();
  // 줄이 깨졌거나, 집중에 한 일을 따로 적지 않던 판의 시계
  if(clock&&!book.knows(clock.state.id))this.follow(clock,clock.state);
  if(clock&&newer(clock,this.stamp)){Object.assign(timer,clock.state);this.stamp={rev:clock.rev,by:clock.by}}
  const run=book.run(this.focus);
  // 다른 창에서 이미 놓은 집중이면 시계도 처음으로 돌린다
  if(run?.until!==undefined&&(timer.working||gone(run))){timer.reset();fresh=false}
  else if(this.run?.phase==='active'&&timer.phase==='active'){
   // 컴퓨터의 시각이 뒤로 가서 끝날 때를 당겼거나 다른 창이 더 세어 적었으면 시계와 장부를 맞춘다. 다른 창에서 끝까지 셌으면 끝난 것이다
   const {end,left}=this.run;timer.end=Math.min(timer.end,end);timer.left=Math.min(timer.left,left);this.sync();if(!left)timer.phase='done';
  }
  if(last)this.settle(now);
  return fresh&&!!(kept||!this.stamp.rev)&&saved.same(book);
 }
 /** 시계만 깨졌으면 끝나지 않은 집중에서 되살린다 */
 private revive(saved:Book,now:number):Clock|undefined{
  const r=saved.open;if(!r)return;const {rev,by,id,goal:minutes,phase,end,left}=r;
  return {rev,by,state:{phase,kind:'focus',mode:0,returned:false,minutes,id,end:phase==='active'?Math.min(end,now+left):end,left}};
 }
 /** 시계에 걸린 집중을 장부에 잇는다 */
 private follow({rev,by}:Stamp,{kind,phase,id,minutes,end,left}:State,had=Math.min(minutes*60000,Math.max(left,end-rev))){
  if(kind==='focus'&&(phase==='active'||phase==='paused'))this.book.track({id,goal:minutes,rev,by,phase,end,left,...phase==='active'&&{had}});
 }
 /** 시계에 걸린 집중의 번호. 없으면 -1 */
 private get focus(){const {kind,phase,id}=this.timer;return kind==='focus'&&phase!=='ready'?id:-1}
 /** 시계에 걸린 집중의 줄. 시계가 본 것보다 나중에 한 일이 있으면 undefined */
 private get run(){const r=this.book.run(this.focus);return r&&r.rev===this.stamp.rev&&r.by===this.stamp.by?r:undefined}
 /** 시계가 당긴 끝날 때를 장부에도 적는다. 센 만큼은 여러 창이 끝없이 서로 고쳐 적지 않도록, 저장하거나(all) 끝났을 때만 적는다 */
 private sync(all=false){const {run,timer}=this;if(run)this.book.sync(run.id,timer.end,all||timer.phase==='done'?timer.left:run.left)}
 private settle(now:number){
  if(!this.stamp.rev)return;if(this.timer.phase==='done')this.sync();
  // 저장된 것을 읽지 못하는 동안에는 이 창에 걸려 있던 집중만 마무리한다. 알림으로만 들은 다른 창의 집중은 아직 하는 중일 수 있다
  this.book.settle(this.focus,now,this.blind?this.held:undefined);
 }
 /** 시계를 지금에 맞춘다. 막 끝났으면 true */
 private pass(now:number){const over=this.timer.update(now);this.settle(now);return over}
 private write(){
  // 지금까지 센 만큼을 집중의 줄에도 적는다. 창을 닫은 사이 시각을 되돌려도 센 것이 줄지 않는다
  this.sync(true);const {rev,by}=this.stamp,state=stateOf(this.timer),clock=rev?{rev,by,...state,sum:seal({rev,by,state})}:undefined;
  try{this.box().setItem(this.key,JSON.stringify({...this.book.toJSON(),clock}));this.owing=false}catch{this.fail()}
 }
 /** 저장된 것과 합친 다음 fn 으로 고치고 한 번에 적는다. 읽지 못했으면 이 창에만 두고, 읽을 수 있게 된 뒤에 합쳐서 적는다 */
 private change<R>(fn:(now:number)=>R,at?:number){
  // 읽는 데 오래 걸리면 그사이 집중이 끝날 수 있으므로, 고치는 때는 다 읽고 합친 뒤에 잰다
  this.see(at??Date.now());this.held=this.focus;const saved=this.load(at??Date.now());this.see(at??Date.now());
  this.blind=!saved;if(saved){this.take(saved,at??Date.now());this.guesses.clear()}
  const out=fn(at??Date.now());this.notice();if(saved)this.write();else this.fail();return out;
 }
 /** 저장된 것을 읽지 못한 채 고치는 중인지와, 그 앞에 시계에 걸려 있던 집중 */
 private blind=false;private held=-1;
 /** 화면을 떠날 때. 지금까지 센 만큼을 적어 두어, 닫힌 사이 컴퓨터의 시각을 되돌려도 남은 시간이 늘지 않는다. 적지 못한 것이 있으면 한 번 더 적어 본다 */
 leave(now:number){if(this.timer.phase==='active'||this.owing)this.change(()=>this.pass(now),now)}
 /** 앱을 열 때 한 번 */
 open(now:number){this.see(now);const saved=this.load(now);if(!saved)this.fail();else if(!this.take(saved,now)&&(saved.text!==null||this.stamp.rev||this.book.log.length))this.write();this.bumped.clear()}
 /** 적는 자리를 옮긴다. 이 창의 시계와 장부를 옮긴 자리에 있던 것과 합치고, 다 적었으면 앞의 자리를 비운다 */
 move(key:string){
  const from=this.key;if(key===from)return;this.key=key;this.change(()=>{});
  if(!this.owing)try{this.box().removeItem(from)}catch{}
 }
 /** 계정에 맡겨 둔 장부를 합친다 */
 join(text:string){this.heard(this.key,text)}
 /** 장부를 고친다 */
 note<R>(fn:(b:Book)=>R,at?:number){return this.change(()=>fn(this.book),at)}
 /** 시계를 고친다. fn 은 고치는 때를 받는다. was 를 본 뒤로 시계가 바뀌었거나 집중이 끝났으면 고치지 않고 false */
 turn(fn:(now:number)=>void,was:Stamp&{phase?:Timer['phase']}=this.look,at?:number){
  return this.change(now=>{
   if(this.pass(now)||newer(this.stamp,was)||newer(was,this.stamp)||was.phase&&was.phase!==this.timer.phase)return false;
   const {id,kind,working}=this.timer,{run}=this;this.sync(true);
   const due=run?flow(run,now):now;if(this.blind&&kind==='focus'&&working&&!this.guesses.has(id))this.guesses.set(id,{at:due,stamp:this.stamp,state:stateOf(this.timer),run:run&&{...run}});
   // 고친 때는 이 집중의 흐른 때로 적는다. 그만두면 시계에서 내려오므로 settle 이 놓은 것으로 적는다
   fn(now);this.stamp={rev:Math.max(now,due,this.stamp.rev+1),by:this.me};this.follow(this.stamp,this.timer,this.timer.left);this.settle(now);return true;
  },at);
 }
 /** 때때로 부른다. 집중이 끝난 것으로 보이면 다른 창에서 멈추거나 그만두지 않았는지 확인한 뒤에 끝낸다 */
 tick(now:number){
  const {phase,end}=this.timer;this.see(now);
  if(phase==='active'&&now>=this.timer.end||this.owing&&this.steady()>=this.retry){this.change(()=>this.pass(now),now);return}
  this.timer.update(now);
  // 시각이 뒤로 가서 끝날 때를 당겼으면 다른 창과 다음에 열 때를 위해 적어 둔다
  if(this.timer.end!==end)this.change(()=>{},now);
 }
 /** 다른 창에서 저장했다. 그 글과 지금 저장된 글을 모두 합치고, 저장된 글에 빠진 것이 있으면 다시 적는다 */
 heard(key:string|null,text:string|null,now=Date.now()){
  if(key!==this.key||!text)return;
  this.see(now);this.held=this.focus;this.take({text,old:null},now,false);const saved=this.load(now);this.blind=!saved;
  if(!saved){this.settle(now);this.fail();return}
  const same=this.take(saved,now);this.guesses.clear();if(!same)this.write();
 }
}
