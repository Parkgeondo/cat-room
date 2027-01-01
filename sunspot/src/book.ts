import {OLD,PLACES} from './world/grid';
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
 * 집중에 한 일 하나: 시작하거나 다시 이음(active), 멈춤(paused).
 *
 * 때를 견줄 때는 컴퓨터의 시각이 아니라 이 집중의 "흐른 때"를 쓴다. 시작한 때에 그 뒤로 흐른 시간을 더한 것이라(flow), 컴퓨터의 시각을 되돌려도 뒤로 가지 않고 창마다 같다
 */
interface Act{
 /** 한 일의 흐른 때와 한 창. 큰 쪽이 나중이다 */
 rev:number;by:number;
 phase:'active'|'paused';
 /** 컴퓨터의 시각으로 끝날 때와 남은 시간(ms). 멈췄으면 end-left 가 멈춘 시각이다. 하는 중이면 남은 시간은 세는 동안 줄기만 하고, 0이면 끝까지 채운 것이다 */
 end:number;left:number;
 /** 시작하거나 다시 이은 때에 남아 있던 시간(ms). active 에만 있다. 줄지 않으므로 나중에 어느 때까지 했는지를 셈할 수 있다 */
 had?:number;
}
/**
 * 집중 하나에 마지막으로 한 일과 그 앞에 한 일들(past), 그리고 언제 손에서 놓았는지(until).
 * 그만둔 것과 다른 일로 넘어간 것은 같은 일이다. 앞의 일을 버리지 않으므로, 멈추거나 이은 것이 다른 창에 언제 전해져도 놓은 때까지 한 만큼을 똑같이 셈한다
 */
export interface Run extends Act{
 /** 집중마다 고르게 뽑은 번호 */
 id:number;goal:number;
 /** 앞서 한 일들. 오래된 것부터 */
 past?:Act[];
 /** 놓은 흐른 때와, 놓은 창이 알던 남은 시간(ms), 그 창이 본 마지막 일(saw 는 rev, who 는 by), 집중이 끝난 컴퓨터의 시각. 다섯은 한 묶음이고, 여러 창이 따로 놓았으면 가장 먼저 놓은 것이 남는다 */
 until?:number;rest?:number;saw?:number;who?:number;at?:number;
}
/** 산 물건. slot 이 null 이면 상자에 넣어 둔 것 */
export interface Owned{
 id:string;got:number;paid:number;slot:string|null;
 /** 마지막으로 옮긴 때. 두 창에서 옮겼으면 나중 것을 따른다 */
 when:number;
 /** 상자에 있는 것에만 있다. 손으로 넣었는지, 자리를 두고 다투다 밀려 저절로 적혔는지를 가린다. 마지막으로 손으로 옮긴 때로, 놓은 것이면 그대로, 넣은 것이면 -1에서 그만큼 뺀 값이다 (hand) */
 out?:number;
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
/** cover 는 차지하는 책상 격자의 칸(world/grid.ts). 칸이 하나라도 겹치는 두 자리는 함께 쓰지 못한다. only 는 그 물건에만 권하는 자리. room 은 놓을 수 있는 가장 큰 반지름(m). wall 은 벽, hang 은 창문에 달린 고리, under 는 커튼 자락 밑, tight 는 책과 벽 사이의 좁은 곳 */
export interface Slot{id:string;name:string;room:number;wall?:boolean;hang?:boolean;under?:boolean;tight?:boolean;cover?:string[];only?:string}

/** 끝까지 마치면 더 주는 코인과, 중간에 그만둬도 남기는 가장 짧은 시간(분) */
export const BONUS=5,LEAST=5;
const SMALL=.06;
export const wares:Ware[]=[
 {id:'walnut',name:'호두 한 알',price:25,about:'껍데기가 반들반들해요'},
 {id:'yarn',name:'털실 뭉치',price:60,about:'고양이가 자꾸 쳐다봐요'},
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
 {id:'tea',name:'방석 왼쪽',room:.11},{id:'specs',name:'앞쪽 왼편',room:.11},{id:'note',name:'앞쪽 가운데',room:.11,only:'note'},
 {id:'wall',name:'벽',room:.065,wall:true},
 ...PLACES.map(({id,name,cover,big})=>({id,name,cover,room:big?.11:SMALL})),
];
for(const s of slots)s.cover??=OLD[s.id];
const covers=new Map(slots.map(s=>[s.id,s.cover]));
/** 두 자리가 겹치는지 */
export const clash=(a:string|null,b:string|null)=>{
 if(!a||!b)return false;if(a===b)return true;const p=covers.get(a),q=covers.get(b);return !!p&&!!q&&p.some(c=>q.includes(c))
};
/** 가진 물건을 이름표로 찾는다 */
export const thing=(id:string)=>wares.find(w=>w.id===id)??olds.find(w=>w.id===id);
/** 마지막으로 손으로 옮긴 때. 놓은 것이면 0 이상, 넣은 것이면 -1에서 그만큼 뺀다. when 이 없던 예전 장부의 0 도 갈린다 */
const hand=(o:Owned)=>o.out??(o.slot?o.when:-1-o.when);
/** hand 에서 때만 */
const time=(h:number)=>h<0?-1-h:h;
/** 저장된 값이 0 이상의 정수인지 본다. 때는 8.64e15(다룰 수 있는 가장 먼 날)까지다 */
export const whole=(v:unknown,most=8.64e15):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=most;
const MIN=60000;
/** 집중 한 번에 적을 수 있는 가장 긴 분 */
const LONG=1e6;
/** 분을 채웠을 때 받는 코인. 5분을 못 채우고 그만둔 집중은 코인이 없다 */
const pay=(min:number,goal:number)=>min>=goal?min+BONUS:min>=LEAST?min:0;
/** 두 값의 묶음을 앞에서부터 견준다 */
const less=(a:(number|string)[],b:(number|string)[])=>{const i=a.findIndex((v,i)=>v!==b[i]);return i>=0&&a[i]<b[i]};
/** 지금 남은 시간. 컴퓨터의 시각이 뒤로 갔어도 적힌 것보다 늘지 않는다 */
const left=(r:Act,now:number)=>r.phase==='active'?Math.max(0,Math.min(r.left,r.end-now)):r.left;
/** 컴퓨터의 시각 now 를 이 집중의 흐른 때로 바꾼다 */
export const flow=(r:Act,now:number)=>r.phase==='active'?r.rev+r.had!-Math.min(r.left,r.end-now):r.rev+Math.max(0,now-(r.end-r.left));
/** 한 일을 모두 오래된 것부터 */
export const acts=(r:Run):Act[]=>[...r.past??[],r];
/** 더 바뀌지 않을 집중인지 */
const over=(r:Run)=>r.until!==undefined||!r.left;
/** 끝까지 채우지 못하고 놓은 집중인지 */
export const gone=(r:Run)=>r.until!==undefined&&spare(r).left>0;
const act=({rev,by,phase,end,left,had}:Act):Act=>({rev,by,phase,end,left,...phase==='active'&&{had}});
/** a 가 b 보다 나중에 한 일인지 */
const after=(a:{rev:number,by:number},b:{rev:number,by:number})=>less([b.rev,b.by],[a.rev,a.by]);
/** 같은 일을 적은 두 줄. 끝날 때와 남은 시간은 줄기만 하므로 저마다 작은 쪽을 따른다 */
function meet(a:Act,b:Act):Act{
 if(a.phase!==b.phase)return act(a.phase==='paused'?a:b);
 return {...act(a),end:Math.min(a.end,b.end),left:Math.min(a.left,b.left),...a.phase==='active'&&{had:Math.max(a.had!,b.had!)}};
}
const drop=({until,rest,saw,who,at}:Run)=>({until,rest,saw,who,at});
/** 같은 집중을 적은 두 줄을 하나로 모은다. 한 일은 하나도 버리지 않는다 */
function blend(a:Run,b:Run):Run{
 // 정한 시간이 다르면 한쪽이 깨진 줄이다. 섞지 않고 코인이 적은 쪽을 쓴다
 if(a.goal!==b.goal)return {...a.goal<b.goal?a:b};
 const all=new Map<string,Act>();for(const o of [...acts(a),...acts(b)]){const k=o.rev+'/'+o.by,q=all.get(k);all.set(k,q?meet(q,o):act(o))}
 const past=[...all.values()].sort((a,b)=>after(a,b)?1:-1),r:Run={id:a.id,goal:a.goal,...past.pop()!};if(past.length)r.past=past;
 // 먼저 놓은 쪽을 따르고, 같은 때면 나중 일까지 본 쪽을 따른다
 const key=(r:Run)=>[r.until??Infinity,-r.saw!,-r.who!,-r.rest!,r.at!],s=b.until===undefined||a.until!==undefined&&!less(key(b),key(a))?a:b;
 return s.until===undefined?r:{...r,...drop(s)};
}
/** 놓은 때에 남아 있던 시간과 집중이 끝난 컴퓨터의 시각 */
function spare(r:Run){
 // 놓은 창이 모르던 일이 그 앞에 있었으면 그 일에서 셈한다. 없었으면 그 창이 적은 것을 쓴다
 const o=acts(r).filter(o=>o.rev<=r.until!&&after(o,{rev:r.saw!,by:r.who!})).pop();
 if(!o)return {left:r.rest!,end:r.at!};
 if(o.phase==='paused')return {left:o.left,end:o.end-o.left};
 const left=Math.max(0,Math.min(o.had!,o.rev+o.had!-r.until!));return {left,end:left?r.at!:o.end};
}
/** 끝난 집중 한 줄을 기록으로 셈한다 */
function tally(r:Run):Focus{
 const {left,end}=r.until===undefined?r:spare(r),min=Math.max(0,Math.floor((r.goal*MIN-left)/MIN+1e-6));return {id:r.id,end,min,goal:r.goal,coins:pay(min,r.goal)};
}
/** 기록만 남은 집중을 그대로 굳힌 줄. 놓은 때를 until 로 하고 모든 일을 본 것으로 적어, 다른 창의 예전 줄과 합쳐도 더 이어지거나 달라지지 않는다 */
const frozen=(f:Focus,until:number):Run=>({id:f.id,goal:f.goal,rev:1,by:0,phase:'paused',end:f.end+1,left:1,until,rest:(f.goal-f.min)*MIN,saw:8.64e15,who:8.64e15,at:f.end});
/** 줄에 적힌 모든 값. 확인 숫자와 견주기에 쓴다 */
const line=(r:Run)=>[r.id,r.goal,...acts(r).flatMap(o=>[o.rev,o.by,o.phase,o.end,o.left,o.had??-1]),r.until??-1,r.rest??-1,r.saw??-1,r.who??-1,r.at??-1];
/** 줄의 확인 숫자. 값 하나만 깨져도 알아챈다 */
const sum=(r:Run)=>hash(line(r).join());
const mark=(f:Focus)=>hash([f.id,f.end,f.min,f.goal,f.coins].join());
/** 글의 확인 숫자 */
export const hash=(t:string)=>{let h=0x811c9dc5;for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),0x1000193);return h>>>0};

/**
 * 집중 기록과 가진 물건을 적는 장부. 오늘 집중한 분, 남은 코인, 물건이 놓인 자리는 늘 여기서 셈한다.
 *
 * 여러 창의 장부를 어떤 차례로 몇 번을 합쳐도 같아지도록, 적는 것은 두 가지뿐이고 둘 다 지우지 않는다.
 * - 집중: 번호마다 한 줄에 한 일을 모두 모은다. 놓은 때는 가장 먼저 놓은 쪽을, 하는 중인 것은 나중에 한 일을 따른다.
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
 /** out 이 있는 것을 이 창이 본 줄(물건과 상자에 적힌 때). 이 판은 상자에 넣을 때 늘 out 을 적으므로, 없으면 그것을 모르는 예전 판이 빼고 적은 것이다. 합칠 때 여기서 되살린다 */
 private outs=new Set<string>();
 /** 물건마다 이 창이 아는 마지막으로 손으로 한 일(hand). 합치는 차례와 상관없이 같은 것이 남는다 */
 private hands=new Map<string,number>();
 /** 저장해 둔 글을 읽는다. 읽을 수 없는 줄은 버리고 나머지를 살린다 */
 static read(text:string|null){
  const b=new Book();let raw:{log?:unknown,kept?:unknown,owned?:unknown,runs?:unknown,clock?:unknown}|null=null;
  try{raw=JSON.parse(text??'null')}catch{}
  const owned:Owned[]=[],runs:Run[]=[];
  // 값마다 자료형을 먼저 본다. 확인 숫자는 글로 바꾸어 셈하므로 40 과 "40" 을 가르지 못한다
  const fine=(f:Focus)=>!!f&&whole(f.id)&&whole(f.end)&&whole(f.goal,LONG)&&!!f.goal&&whole(f.min,f.goal)&&whole(f.coins);
  // 집중한 시간으로 받을 수 있는 것보다 많이 적혀 있으면 그만큼만 센다
  const rows=(l:unknown,ok:(f:Focus)=>boolean=()=>true)=>Array.isArray(l)?(l as Focus[]).filter(f=>fine(f)&&ok(f)).map(({id,end,min,goal,coins})=>({id,end,min,goal,coins:Math.min(coins,pay(min,goal))})):[];
  const steady=(o:Act,goal:number)=>!!o&&whole(o.rev)&&!!o.rev&&whole(o.by)&&whole(o.end)&&whole(o.left,goal*MIN)&&(o.phase==='paused'?!!o.left&&o.end>=o.left:o.phase==='active'&&whole(o.had,goal*MIN)&&o.had>=o.left);
  const log=rows(raw?.log);let kept=log;
  // 집중을 줄(runs)로 적던 판의 글에서 log 는 셈해서 함께 적은 사본이다. 확인 숫자가 맞는 줄만 믿고, 사본보다 줄이 모자랄 때만 짝을 잃은 사본에서 되살린다.
  // 짝을 잃었는데 줄이 모자라지 않으면 사본이 깨진 것이라 버린다. 그래서 번호가 깨져도 한 집중이 둘이 되지 않는다
  if(raw&&(Array.isArray(raw.runs)||Array.isArray(raw.kept))){
   kept=rows(raw.kept,f=>(f as Focus&{sum?:number}).sum===mark(f));
   for(const r of (Array.isArray(raw.runs)?raw.runs:[]) as (Run&{sum?:number})[]){
    if(!r||!whole(r.id)||!whole(r.goal,180)||!r.goal||!steady(r,r.goal)||r.past!==undefined&&!(Array.isArray(r.past)&&r.past.every(o=>steady(o,r.goal))))continue;
    if(r.until!==undefined&&!(whole(r.until)&&whole(r.rest,r.goal*MIN)&&whole(r.saw)&&whole(r.who)&&whole(r.at)))continue;
    const run:Run={id:r.id,goal:r.goal,...act(r),...r.past?.length&&{past:r.past.map(act)},...r.until!==undefined&&drop(r)};if(r.sum===sum(run))runs.push(run);
   }
   const has=new Set([...runs,...kept].map(o=>o.id));
   // 이미 끝난 집중이므로 끝난 것으로 굳힌다
   if(log.length>kept.length+runs.filter(over).length)for(const f of log)if(!has.has(f.id)){if(f.goal>180||f.coins!==pay(f.min,f.goal))kept.push(f);else runs.push(frozen(f,1))}
  }
  if(Array.isArray(raw?.owned))for(const o of raw.owned as Owned[]){
   const w=o&&thing(o.id);if(!w||!whole(o.got)||!whole(o.paid))continue;
   owned.push({id:o.id,got:w.home?0:o.got,paid:Math.min(o.paid,w.price),slot:typeof o.slot==='string'&&b.fits(o.id,o.slot)?o.slot:null,when:whole(o.when)?o.when:0,...o.slot===null&&typeof o.out==='number'&&whole(time(o.out))&&whole(o.when)&&time(o.out)<=o.when&&{out:o.out}});
  }
  // 옮길 수 있게 되기 전에 적은 장부에는 원래 물건이 없다. 제자리가 비었으면 거기 놓인 것으로 본다.
  // 산 물건이 거기 있으면 상자에 있는 것으로 정해 둔다(when 1). 처음 상태(when 0)와 합쳐도 자리를 빼앗지 않는다
  for(const w of olds)if(!owned.some(o=>o.id===w.id))owned.push({id:w.id,got:0,paid:0,slot:owned.some(o=>o.slot===w.home)?null:w.home!,when:owned.some(o=>o.slot===w.home)?1:0});
  b.things=[];b.merge(kept,owned,runs);return b;
 }
 /** log 에는 kept 와 runs 에서 셈한 것을 함께 적는다. runs 를 모르는 예전 판의 창이 다시 적어도 코인이 남는다 */
 toJSON(){return {log:this.log,kept:this.kept.map(f=>({...f,sum:mark(f)})),owned:this.things,runs:this.runs.map(r=>({...r,sum:sum(r)}))}}
 /**
  * 계정에 맡길 글. 아직 하는 중인 집중은 이 기기의 시계에 걸린 것이라 넣지 않는다. 넣으면 다른 기기가 놓은 집중으로 보고 마무리해 버린다.
  * log 는 다른 줄에서 셈할 수 있어 뺀다. 같은 장부면 늘 같은 글이 된다
  */
 share(){return Book.plain(JSON.stringify({...this.toJSON(),log:undefined,runs:this.runs.filter(over).map(r=>({...r,sum:sum(r)}))}))}
 /** 맡아 둔 글을 share 와 같은 꼴로 고쳐 적는다 */
 static plain(text:string){const {log,...rest}=Book.read(text).toJSON();return JSON.stringify(rest)}
 /** 적을 것이 같은지 */
 same(other:Book){
  // 적힌 차례가 달라도 값이 같으면 같은 것이다. 그러지 않으면 두 창이 서로 다르다고 보고 끝없이 다시 적는다.
  // out 만 다른 것은 안내에만 쓰므로 그것 때문에 적지 않고, 다음에 다른 것을 적을 때 함께 적는다
  const all=(b:Book)=>JSON.stringify([b.kept.map(f=>[f.id,f.end,f.min,f.goal,f.coins]),b.runs.map(line),b.things.map(o=>[o.id,o.got,o.paid,o.slot,o.when])]);
  return all(this)===all(other)
 }
 /** 다른 창의 장부를 합친다 */
 join(other:Book){this.merge(other.kept,other.things,other.runs)}
 private merge(log:Focus[],owned:Owned[],runs:Run[]=[]){
  const mine=new Map(this.runs.map(r=>[r.id,r]));for(const r of runs){const same=mine.get(r.id);mine.set(r.id,same?blend(same,r):{...r})}
  const all=new Map(this.kept.map(f=>[f.id,f])),key=(f:Focus)=>[f.min,f.end,f.goal,f.coins];
  for(const f of log){const same=all.get(f.id);if(!same||less(key(f),key(same)))all.set(f.id,{...f})}
  // 줄(runs)을 모르는 예전 판의 창이 같은 집중을 그만뒀으면 그때 놓은 것이다. 끝까지 센 것은 이쪽에서도 셈할 수 있으므로 줄을 따른다
  for(const [id,r] of mine){const f=all.get(id);if(f){all.delete(id);if(f.min<f.goal&&f.goal===r.goal)mine.set(id,blend(r,frozen(f,f.end)))}}
  this.runs=[...mine.values()].sort((a,b)=>a.id-b.id);
  this.kept=[...all.values()].sort((a,b)=>a.end-b.end||a.id-b.id);this.count();
  // out 이 빠진 줄은 손으로 넣은 것인지 알 수 없으므로 아무것도 짐작하지 않는다
  for(const o of [...this.things,...owned]){
   if(o.slot===null&&o.out===undefined)continue;const h=hand(o),seen=this.hands.get(o.id);
   if(o.slot===null)this.outs.add(o.id+' '+o.when);if(seen===undefined||less([time(seen),seen],[time(h),h]))this.hands.set(o.id,h);
  }
  for(const o of owned){
   const same=this.things.find(q=>q.id===o.id);if(!same){this.things.push({...o});continue}
   if(less([o.got,o.paid],[same.got,same.paid])){same.got=o.got;same.paid=o.paid}
   if(less([same.when,same.slot??''],[o.when,o.slot??''])){same.when=o.when;same.slot=o.slot}
  }
  // 상자에 있는 것에는 마지막으로 손으로 한 일을 함께 남긴다
  for(const o of this.things)if(o.slot===null&&this.outs.has(o.id+' '+o.when))o.out=this.hands.get(o.id);else delete o.out;
  this.things.sort((a,b)=>less([a.got,a.id],[b.got,b.id])?-1:1);
 }
 /** 끝난 집중을 셈한다 */
 private count(){
  const out=[...this.kept];
  for(const r of this.runs)if(over(r))out.push(tally(r));
  this.log=out.sort((a,b)=>a.end-b.end||a.id-b.id);
 }
 /** 집중에 한 일을 적는다 */
 track(...r:Run[]){this.merge([],[],r)}
 /** 한 집중의 줄을 예전 것으로 되돌린다 */
 undo(id:number,to?:Run){this.runs=this.runs.flatMap(r=>r.id!==id?[r]:to?[{...to}]:[]);this.count()}
 run(id:number){return this.runs.find(r=>r.id===id)}
 /** 시계가 센 만큼을 마지막 일에 적는다. 끝날 때와 남은 시간은 줄기만 한다 */
 sync(id:number,end:number,left:number){
  const r=this.run(id);if(!r||end>=r.end&&left>=r.left)return;
  r.end=Math.min(r.end,end);if(r.phase==='active')r.left=Math.min(r.left,left);this.count();
 }
 /** 아직 끝나지 않은 집중 가운데 마지막으로 손댄 것. 시계가 깨졌을 때 이것으로 되살린다 */
 get open(){return this.runs.reduce<Run|undefined>((a,r)=>over(r)||a&&!after(r,a)?a:r,undefined)}
 knows(id:number){return this.runs.some(r=>r.id===id)||this.kept.some(f=>f.id===id)}
 /** 시계에 걸려 있지 않은 집중을 놓은 것으로 적는다. 이미 다 채울 때가 지났으면 채운 것이고, 아니면 지금까지만 한 것이다. id 는 시계에 걸린 집중(없으면 -1)이고, only 를 주면 그 집중만 본다 */
 settle(id:number,now:number,only?:number){
  let any=false;
  for(const r of this.runs)if(r.id!==id&&(only===undefined||r.id===only)&&r.until===undefined){
   any=true;const rest=left(r,now);
   // 다 채운 것도 놓은 때를 적는다. 그 앞에 모르던 멈춤이 있었으면 그때까지 한 만큼만 센다
   Object.assign(r,{until:flow(r,now),rest,saw:r.rev,who:r.by,at:r.phase==='paused'?r.end-r.left:rest?now:r.end});if(!rest)r.left=0;
  }
  if(any)this.count();
 }
 /** 자리를 두고 다투다 밀려, 손으로 넣은 적이 없는데 상자에 있는 물건들과 밀리기 전에 놓았던 때(at), 밀린 때(by, 그 자리를 차지한 물건을 놓은 때). 장부만 보고 정해지므로 글을 읽은 차례와 상관없이 같다 */
 get pushed(){const seen=this.owned;return this.things.flatMap(({id,slot,when,out})=>{const o=slot===null?undefined:seen.filter(q=>clash(q.slot,slot)).sort((a,b)=>less([a.when,a.id],[b.when,b.id])?1:-1)[0],at=slot===null?out??-1:o?.id===id?-1:when;return at<0?[]:[{id,at,by:o?.when??when-1}]})}
 /** 가진 물건들. 두 창에서 겹치는 자리에 놓은 물건은 나중에 놓은 것만 그 자리에 있고, 나머지는 상자에 있다 */
 get owned():Owned[]{
  const at:Owned[]=[];
  for(const o of this.things.filter(o=>o.slot).sort((a,b)=>less([a.when,a.id],[b.when,b.id])?1:-1))if(!at.some(q=>clash(q.slot,o.slot)))at.push(o);
  return this.things.map(o=>({...o,slot:at.includes(o)?o.slot:null}));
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
 /** 물건마다 지금 놓인 자리. 화면에 그린 때와 견주어 그사이 바뀌었는지 본다 */
 get seats():Record<string,string|null>{return Object.fromEntries(this.owned.map(o=>[o.id,o.slot]))}
 /** 화면에 그렸던 자리(seen)를 보고 고른 대로 놓는다. 그 자리의 물건이나 이 물건의 자리가 그사이 바뀌었으면 보지 못한 물건을 말없이 치우게 되므로 놓지 않고 false */
 move(id:string,slot:string,seen:Record<string,string|null>,now=Date.now()){
  const there=(s:Record<string,string|null>)=>Object.keys(s).filter(k=>clash(s[k],slot)).sort().join(),is=this.seats;
  return is[id]===seen[id]&&there(is)===there(seen)&&this.put(id,slot,now);
 }
 has(id:string){return this.owned.find(o=>o.id===id)}
 /** 이 자리를 쓰고 있는 물건. 칸이 겹치는 물건이 여럿이면 바로 그 자리의 것을 먼저 본다 */
 at(slot:string){const l=this.on(slot);return l.find(o=>o.slot===slot)??l[0]}
 /** 이 자리와 칸이 겹치는 물건 모두 */
 on(slot:string){return this.owned.filter(o=>clash(o.slot,slot))}
 fits(id:string,slot:string){const w=thing(id),s=slots.find(s=>s.id===slot);return !!w&&!!s&&(!s.wall||!!w.wall)&&(!w.hang||!!s.hang)&&(!w.leafy||!s.under)&&(!w.long||!s.tight)&&(w.size??SMALL)<=s.room}
 /** 이 물건을 놓으라고 권할 자리인지. 작은 물건에는 한 칸을, 큰 물건에는 여러 칸을 권한다. 예전에 놓은 곳은 권하지 않는 자리여도 그대로 둔다 */
 suits(id:string,s:Slot){return (!s.only||s.only===id)&&(!s.cover||s.cover.length>1===(thing(id)?.size??SMALL)>SMALL)}
 /** 산다. 코인이 모자라거나 이미 있으면 false */
 buy(id:string,now:number){
  const w=wares.find(w=>w.id===id);if(!w||this.has(id)||this.balance<w.price)return false;
  this.merge([],[{id,got:now,paid:w.price,slot:null,when:now,out:-1-now}]);return true;
 }
 /** 사서, 앞에서부터 처음 비어 있는 맞는 자리에 놓는다. 한 번에 하므로 그사이 다른 창에서 놓은 물건을 밀어내지 않는다 */
 bring(id:string,to:string[],now:number){
  if(!this.buy(id,now))return false;
  const free=to.find(s=>this.fits(id,s)&&!this.at(s));if(free)this.put(id,free,now);return true
 }
 /** 자리에 놓는다. 다른 물건이 하나 있으면 서로 자리를 바꾸고, 바꿀 수 없거나 겹치는 물건이 여럿이면 그 물건들은 넣어 둔다. null 이면 넣어 둔다 */
 put(id:string,slot:string|null,now=Date.now()){
  const seen=this.owned,o=seen.find(o=>o.id===id);if(!o||slot!==null&&!this.fits(id,slot))return false;
  const when=Math.min(8.64e15,Math.max(now,...seen.map(o=>o.when+1))),others=slot===null?[]:seen.filter(q=>q!==o&&clash(q.slot,slot)),from=slots.find(s=>s.id===o.slot),
   back=others.length===1&&from&&this.fits(others[0].id,from.id)&&(from.id===thing(others[0].id)!.home||this.suits(others[0].id,from))&&!clash(from.id,slot)?from.id:null;
  for(const q of this.things){
   if(q.id===id||others.some(p=>p.id===q.id)){q.slot=q.id===id?slot:back;q.when=when;if(q.slot)delete q.out;else q.out=-1-when}
   // 떠난 자리나 새 자리를 두고 다투다 밀려 있던 물건은 상자에 있던 것으로 적어, 자리가 비었다고 저절로 나오지 않게 한다.
   // 옮긴 때는 그 자리를 차지한 물건의 바로 뒤로 해서, 다른 창에서 그 뒤에 옮긴 것을 되돌리지 않는다
   else{const held=q.slot&&[o,...others].find(p=>clash(p.slot,q.slot));if(held){q.out=hand(q);q.slot=null;q.when=Math.min(8.64e15,held.when+1)}}
  }
  return true;
 }
}
