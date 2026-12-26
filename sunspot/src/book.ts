/** 집중 한 번의 기록 */
export interface Focus{
 /** 시작할 때 정한 번호. 창을 두 개 열어 두어도 같은 집중이 두 번 적히지 않게 한다 */
 id:number;
 /** 끝난 때 */
 end:number;
 /** 집중한 분과 처음에 정한 분. 5분을 못 채우고 그만둔 집중은 코인이 0이고 오늘의 분에도 세지 않는다 */
 min:number;goal:number;
 coins:number;
}
/**
 * 집중 하나에 사용자가 마지막으로 한 일과, 그 뒤에 어떻게 되었는지(full, until).
 * 그 뒤의 일은 이 줄에 딸린 것이라, 다른 창에서 멈춘 것을 모르고 끝까지 센 창이 있어도 멈춘 것이 전해지면 줄과 함께 바뀐다
 */
export interface Run{
 /** 시작한 때이자 번호 */
 id:number;goal:number;
 /** 한 때와 한 창. 큰 쪽이 나중이다 */
 rev:number;by:number;
 phase:'active'|'paused'|'closed';
 /** 끝날 때(closed 면 그만둔 때)와 그때 남은 시간(ms) */
 end:number;left:number;
 /** 시계가 끝까지 센 것을 확인했다. 그 뒤에 시각이나 시계가 바뀌어도 그대로 남는다 */
 full?:true;
 /** 끝나기 전에 시계를 다른 일에 내준 때. 여러 창이 다르게 보았으면 가장 이른 때 */
 until?:number;
}
/** 산 물건. slot 이 null 이면 상자에 넣어 둔 것 */
export interface Owned{
 id:string;got:number;paid:number;slot:string|null;
 /** 마지막으로 옮긴 때. 두 창에서 옮겼으면 나중 것을 따른다 */
 when:number;
}
export interface Ware{
 id:string;name:string;price:number;about:string;
 /** 바닥을 차지하는 반지름(m). 없으면 SMALL */
 size?:number;
 /** 벽에도 걸 수 있다 */
 wall?:boolean;
 /** 잎이 사방으로 뻗어 커튼 밑에는 두지 않는다 */
 leafy?:boolean;
 /** 네모나고 길어서 책 옆의 좁은 자리에는 놓을 수 없다 */
 long?:boolean;
 /** 고리에만 건다 */
 hang?:boolean;
 /** 처음부터 방에 있던 물건이 놓여 있던 자리 */
 home?:string;
}
/** room 은 놓을 수 있는 가장 큰 반지름(m). wall 은 벽, hang 은 창문에 달린 고리, under 는 커튼 자락 밑, tight 는 책과 벽 사이의 좁은 곳 */
export interface Slot{id:string;name:string;room:number;wall?:boolean;hang?:boolean;under?:boolean;tight?:boolean}

/** 끝까지 마치면 더 주는 코인과, 중간에 그만둬도 남기는 가장 짧은 시간(분) */
export const BONUS=5,LEAST=5;
const SMALL=.06;
export const wares:Ware[]=[
 {id:'walnut',name:'호두 한 알',price:25,about:'이름이 같은 친구예요'},
 {id:'yarn',name:'털실 뭉치',price:60,about:'호두가 자꾸 쳐다봐요'},
 {id:'jar',name:'낙엽 유리병',price:150,about:'지난가을을 담아 두었어요'},
 {id:'frame',name:'사진 액자',price:300,about:'찍은 사진이 들어가요',wall:true},
 {id:'clock',name:'탁상시계',price:500,about:'지금 시각을 가리켜요'},
 {id:'sprout',name:'새싹 화분',price:800,about:'함께 집중한 만큼 자라요'},
 {id:'globe',name:'유리 구슬',price:1500,about:'작은 겨울이 들어 있어요'},
];
/** 처음부터 방에 있던 물건. 사지 않아도 가지고 있고, 옮기거나 넣어 둘 수 있다 */
export const olds:Ware[]=[
 {id:'cup',name:'커피',price:0,about:'아직 김이 나요',size:.11,home:'tea'},
 {id:'glasses',name:'안경',price:0,about:'읽다가 벗어 두었어요',size:.11,home:'specs'},
 {id:'note',name:'노트',price:0,about:'옮기면 덮어 두어요',size:.11,long:true,home:'note'},
 {id:'vase',name:'꽃병',price:0,about:'데이지를 꽂아 두었어요',size:.075,home:'bloom'},
 {id:'pilea',name:'동글잎 화분',price:0,about:'볕을 좋아해요',leafy:true,home:'pot'},
 {id:'fern',name:'고사리',price:0,about:'창가 고리에 걸어요',hang:true,home:'hang'},
];
export const slots:Slot[]=[
 {id:'leaf',name:'창가 아래',room:.065,under:true},{id:'left',name:'커튼 왼쪽',room:.065,under:true},{id:'mid',name:'커튼 가운데',room:.065,under:true},{id:'right',name:'커튼 오른쪽',room:.065},{id:'vase',name:'벽 앞',room:.065},
 {id:'bloom',name:'책 옆',room:.11,tight:true},{id:'lamp',name:'램프 옆',room:.065},
 {id:'sill',name:'창턱 왼쪽',room:.075},{id:'ledge',name:'창턱 가운데',room:.075},{id:'pot',name:'창턱 오른쪽',room:.075},
 {id:'hang',name:'창문 왼쪽 고리',room:.065,hang:true},{id:'hook',name:'창문 오른쪽 고리',room:.065,hang:true},
 {id:'tea',name:'방석 왼쪽',room:.11},{id:'specs',name:'앞쪽 왼편',room:.11},{id:'note',name:'앞쪽 가운데',room:.11},
 {id:'wall',name:'벽',room:.065,wall:true},
];
/** 가진 물건을 이름표로 찾는다 */
export const thing=(id:string)=>wares.find(w=>w.id===id)??olds.find(w=>w.id===id);
/** 저장된 값이 0 이상의 정수인지 본다. 때는 8.64e15(다룰 수 있는 가장 먼 날)까지다 */
export const whole=(v:unknown,most=8.64e15):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=most;
const MIN=60000;
/** 집중 한 번에 적을 수 있는 가장 긴 분 */
const LONG=1e6;
/** 분을 채웠을 때 받는 코인. 5분을 못 채우고 그만둔 집중은 코인이 없다 */
const pay=(min:number,goal:number)=>min>=goal?min+BONUS:min>=LEAST?min:0;
/** 두 값의 묶음을 앞에서부터 견준다 */
const less=(a:(number|string)[],b:(number|string)[])=>{const i=a.findIndex((v,i)=>v!==b[i]);return i>=0&&a[i]<b[i]};
/** 더 바뀌지 않을 집중인지 */
const over=(r:Run)=>r.phase==='closed'||!!r.full||r.until!==undefined;
/** 같은 집중을 적은 두 줄을 하나로 모은다 */
function blend(a:Run,b:Run):Run{
 const shut=a.phase==='closed';
 // 그만둔 집중은 다시 이어지지 않는다. 둘 다 그만뒀으면 먼저 그만둔 쪽을 따른다
 if(shut!==(b.phase==='closed'))return {...shut?a:b};
 if(shut){const key=(r:Run)=>[r.end,-r.left,r.goal,r.rev,r.by];return {...less(key(b),key(a))?b:a}}
 if(a.rev!==b.rev||a.by!==b.by)return {...less([a.rev,a.by],[b.rev,b.by])?b:a};
 // 같은 일을 적은 줄이다. 컴퓨터의 시각이 뒤로 가서 끝날 때를 당겨 적었으면 당긴 쪽을 따른다
 const key=(r:Run)=>[r.end,r.phase,r.left,r.goal],r={...less(key(b),key(a))?b:a};
 if(r.phase==='active'&&(a.full||b.full))r.full=true;
 const until=Math.min(a.until??Infinity,b.until??Infinity);if(until<Infinity)r.until=until;
 return r;
}

/**
 * 집중 기록과 가진 물건을 적는 장부. 오늘 집중한 분, 남은 코인, 물건이 놓인 자리는 늘 여기서 셈한다.
 *
 * 여러 창의 장부를 어떤 차례로 몇 번을 합쳐도 같아지도록, 적는 것은 두 가지뿐이고 둘 다 지우지 않는다.
 * - 집중: 번호마다 한 줄. 그만둔 것은 먼저 그만둔 쪽을, 나머지는 나중에 한 일을 따른다. 그만둔 집중을 다른 창이 끝까지 세어도 되돌아간다.
 *   저장이 막힌 두 창에서 정말로 나란히 한 집중은 번호가 달라 둘 다 남는다
 * - 물건: 이름마다 한 줄. 산 때는 먼저 산 쪽, 자리는 나중에 옮긴 쪽을 따른다
 */
export class Book{
 /** 끝난 집중들. kept 와 runs 에서 셈한 것이다 */
 log:Focus[]=[];
 /** runs 가 없던 판의 기록과 이어받은 합계 */
 private kept:Focus[]=[];
 private runs:Run[]=[];
 private things:Owned[]=olds.map(w=>({id:w.id,got:0,paid:0,slot:w.home!,when:0}));
 /** 저장해 둔 글을 읽는다. 읽을 수 없는 줄은 버리고 나머지를 살린다 */
 static read(text:string|null){
  const b=new Book();let raw:{log?:unknown,owned?:unknown,runs?:unknown}|null=null;
  try{raw=JSON.parse(text??'null')}catch{}
  const log:Focus[]=[],owned:Owned[]=[],runs:Run[]=[];
  if(Array.isArray(raw?.log))for(const f of raw.log as Focus[])
   if(f&&whole(f.id)&&whole(f.end)&&whole(f.goal,LONG)&&f.goal&&whole(f.min,f.goal)&&whole(f.coins))
    // 집중한 시간으로 받을 수 있는 것보다 많이 적혀 있으면 그만큼만 센다
    log.push({id:f.id,end:f.end,min:f.min,goal:f.goal,coins:Math.min(f.coins,pay(f.min,f.goal))});
  if(Array.isArray(raw?.runs))for(const r of raw.runs as Run[])
   if(r&&whole(r.id)&&whole(r.goal,180)&&r.goal&&whole(r.rev)&&whole(r.by)&&['active','paused','closed'].includes(r.phase)&&whole(r.end)&&whole(r.left,r.goal*MIN)
    // 하는 중이거나 멈춘 집중은 남은 시간이, 하는 중이면 끝날 때도 있어야 한다
    &&(r.phase==='closed'||r.left)&&(r.phase!=='active'||r.end))
    runs.push({id:r.id,goal:r.goal,rev:r.rev,by:r.by,phase:r.phase,end:r.end,left:r.left,...r.phase==='active'&&r.full===true&&{full:true},...r.phase!=='closed'&&whole(r.until)&&{until:r.until}});
  if(Array.isArray(raw?.owned))for(const o of raw.owned as Owned[]){
   const w=o&&thing(o.id);if(!w||!whole(o.got)||!whole(o.paid))continue;
   owned.push({id:o.id,got:w.home?0:o.got,paid:Math.min(o.paid,w.price),slot:typeof o.slot==='string'&&b.fits(o.id,o.slot)?o.slot:null,when:whole(o.when)?o.when:0});
  }
  // 옮길 수 있게 되기 전에 적은 장부에는 원래 물건이 없다. 제자리가 비었으면 거기 놓인 것으로 본다.
  // 산 물건이 거기 있으면 상자에 있는 것으로 정해 둔다(when 1). 처음 상태(when 0)와 합쳐도 자리를 빼앗지 않는다
  for(const w of olds)if(!owned.some(o=>o.id===w.id))owned.push({id:w.id,got:0,paid:0,slot:owned.some(o=>o.slot===w.home)?null:w.home!,when:owned.some(o=>o.slot===w.home)?1:0});
  b.things=[];b.merge(log,owned,runs);return b;
 }
 /** log 에는 runs 에서 셈한 것도 함께 적는다. runs 를 모르는 예전 판의 창이 다시 적어도 코인이 남는다 */
 toJSON(){return {log:this.log,owned:this.things,runs:this.runs}}
 /** 적을 것이 같은지 */
 same(other:Book){const all=(b:Book)=>JSON.stringify([b.kept,b.runs,b.things]);return all(this)===all(other)}
 /** 다른 창의 장부를 합친다 */
 join(other:Book){this.merge(other.kept,other.things,other.runs)}
 private merge(log:Focus[],owned:Owned[],runs:Run[]=[]){
  if(runs.length){
   const mine=new Map(this.runs.map(r=>[r.id,r]));
   for(const r of runs){const same=mine.get(r.id);mine.set(r.id,same?blend(same,r):{...r})}
   this.runs=[...mine.values()].sort((a,b)=>a.id-b.id);
  }
  const all=new Map(this.kept.map(f=>[f.id,f])),key=(f:Focus)=>[f.min,f.end,f.goal,f.coins];
  for(const f of log){const same=all.get(f.id);if(!same||less(key(f),key(same)))all.set(f.id,{...f})}
  for(const r of this.runs)all.delete(r.id);
  this.kept=[...all.values()].sort((a,b)=>a.end-b.end||a.id-b.id);this.count();
  for(const o of owned){
   const same=this.things.find(q=>q.id===o.id);if(!same){this.things.push({...o});continue}
   if(less([o.got,o.paid],[same.got,same.paid])){same.got=o.got;same.paid=o.paid}
   if(less([same.when,same.slot??''],[o.when,o.slot??''])){same.when=o.when;same.slot=o.slot}
  }
  this.things.sort((a,b)=>less([a.got,a.id],[b.got,b.id])?-1:1);
 }
 /** 끝난 집중을 셈한다 */
 private count(){
  const out=[...this.kept];
  for(const r of this.runs){
   if(!over(r))continue;
   let {left,end}=r;
   // 끝까지 세지 않았으면 다른 일로 넘어간 때까지만 센다
   if(r.phase==='active'){end=r.full?r.end:Math.min(r.end,r.until!);left=r.end-end}
   else if(r.phase==='paused')end=r.rev;
   const min=Math.max(0,Math.floor((r.goal*MIN-left)/MIN+1e-6));out.push({id:r.id,end,min,goal:r.goal,coins:pay(min,r.goal)});
  }
  this.log=out.sort((a,b)=>a.end-b.end||a.id-b.id);
 }
 /** 집중에 한 일을 적는다 */
 track(r:Run){this.merge([],[],[r])}
 run(id:number){return this.runs.find(r=>r.id===id)}
 /** 아직 끝나지 않은 집중 가운데 마지막으로 손댄 것. 시계가 깨졌을 때 이것으로 되살린다 */
 get open(){return this.runs.reduce<Run|undefined>((a,r)=>over(r)||a&&!less([a.rev,a.by],[r.rev,r.by])?a:r,undefined)}
 /** 시계가 끝까지 셌다. 그 시계가 본 것보다 나중에 한 일이 있으면 그 일을 따른다 */
 finish(id:number,rev:number,by:number,end:number){
  const r=this.run(id);if(r?.phase==='active'&&r.rev===rev&&r.by===by&&!r.full){r.full=true;r.end=Math.min(r.end,end);this.count()}
 }
 knows(id:number){return this.runs.some(r=>r.id===id)||this.kept.some(f=>f.id===id)}
 /** 시계에 걸려 있지 않은 집중을 마무리한다. 이미 다 채울 때가 지났으면 채운 것이고, 아니면 지금까지만 한 것이다. id 는 시계에 걸린 집중(없으면 -1) */
 settle(id:number,now:number){
  let any=false;
  for(const r of this.runs)if(r.id!==id&&!over(r)){any=true;if(r.phase==='active'&&now>=r.end)r.full=true;else r.until=now}
  if(any)this.count();
 }
 /** 가진 물건들. 두 창에서 한자리에 놓은 물건은 나중에 놓은 것만 그 자리에 있고, 나머지는 상자에 있다 */
 get owned():Owned[]{
  const at=new Map<string,Owned>();
  for(const o of this.things)if(o.slot){const q=at.get(o.slot);if(!q||less([q.when,q.id],[o.when,o.id]))at.set(o.slot,o)}
  return this.things.map(o=>({...o,slot:o.slot&&at.get(o.slot)===o?o.slot:null}));
 }
 /** 코인이 생기기 전에 적어 둔 오늘의 집중(분)을 이어받는다. 몇 번을 해도 한 줄이다 */
 carry(min:unknown,now:number){
  const id=new Date(now).setHours(0,0,0,0);
  if(min&&whole(min,1440))this.merge([{id,end:id,min,goal:min,coins:min}],[]);
 }
 today(now:number){const d=new Date(now),from=d.setHours(0,0,0,0),to=d.setDate(d.getDate()+1);return this.log.reduce((n,f)=>n+(f.coins&&f.end>=from&&f.end<to?f.min:0),0)}
 /** 어느 때부터 함께 집중한 분 */
 since(t:number){return this.log.reduce((n,f)=>n+(f.coins&&f.end>=t?f.min:0),0)}
 private get balance(){return this.log.reduce((n,f)=>n+f.coins,0)-this.things.reduce((n,o)=>n+o.paid,0)}
 get coins(){return Math.max(0,this.balance)}
 /** 두 창에서 같은 코인으로 한꺼번에 샀을 때처럼, 먼저 쓴 코인. 다음에 받는 코인으로 채운다 */
 get debt(){return Math.max(0,-this.balance)}
 /** 이 번호의 집중으로 받은 코인 */
 earned(id:number){return this.log.find(f=>f.id===id)?.coins??0}
 /** 집중을 적고 받은 코인을 돌려준다. 이미 적힌 번호면 짧은 쪽이 남는다. 짧게 그만둔 것도 코인 없이 적어, 다른 창이 끝까지 센 것으로 남기지 않게 한다 */
 add(id:number,ms:number,goal:number,end:number){
  if(!whole(id)||!(ms>=0&&ms<Infinity)||!whole(goal,LONG)||!goal||!whole(end))return 0;
  const min=Math.min(goal,Math.floor(ms/MIN+1e-6)),coins=pay(min,goal);this.merge([{id,end,min,goal,coins}],[]);return this.earned(id);
 }
 has(id:string){return this.owned.find(o=>o.id===id)}
 at(slot:string){return this.owned.find(o=>o.slot===slot)}
 fits(id:string,slot:string){const w=thing(id),s=slots.find(s=>s.id===slot);return !!w&&!!s&&(!s.wall||!!w.wall)&&(!w.hang||!!s.hang)&&(!w.leafy||!s.under)&&(!w.long||!s.tight)&&(w.size??SMALL)<=s.room}
 /** 산다. 코인이 모자라거나 이미 있으면 false */
 buy(id:string,now:number){
  const w=wares.find(w=>w.id===id);if(!w||this.has(id)||this.balance<w.price)return false;
  this.merge([],[{id,got:now,paid:w.price,slot:null,when:now}]);return true;
 }
 /** 자리에 놓는다. 다른 물건이 있으면 서로 자리를 바꾸고, 바꿀 수 없으면 그 물건은 넣어 둔다. null 이면 넣어 둔다 */
 put(id:string,slot:string|null,now=Date.now()){
  const seen=this.owned,o=seen.find(o=>o.id===id);if(!o||slot!==null&&!this.fits(id,slot))return false;
  const when=Math.min(8.64e15,Math.max(now,...seen.map(o=>o.when+1))),other=slot===null?undefined:seen.find(q=>q.slot===slot&&q!==o),back=other&&o.slot&&this.fits(other.id,o.slot)?o.slot:null;
  for(const q of this.things){
   if(q.id===id||q.id===other?.id){q.slot=q.id===id?slot:back;q.when=when}
   // 떠난 자리를 두고 다투다 밀린 물건은 상자에 있던 것으로 적어, 자리가 비었다고 저절로 나오지 않게 한다.
   // 옮긴 때는 이긴 물건의 바로 뒤로 해서, 다른 창에서 그 뒤에 옮긴 것을 되돌리지 않는다
   else if(o.slot&&q.slot===o.slot){q.slot=null;q.when=Math.min(8.64e15,o.when+1)}
  }
  return true;
 }
}
