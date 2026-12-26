/** 집중 한 번의 기록 */
export interface Focus{
 /** 시작할 때 정한 번호. 창을 두 개 열어 두어도 같은 집중이 두 번 적히지 않게 한다 */
 id:number;
 /** 끝난 때 */
 end:number;
 /** 집중한 분과 처음에 정한 분 */
 min:number;goal:number;
 coins:number;
}
/** 산 물건. slot 이 null 이면 상자에 넣어 둔 것 */
export interface Owned{id:string;got:number;paid:number;slot:string|null}
export interface Ware{id:string;name:string;price:number;about:string;/** 벽에도 걸 수 있다 */wall?:boolean}
export interface Slot{id:string;name:string;wall?:boolean;/** 세로 화면에서는 보이지 않는 자리 */wide?:boolean}

/** 끝까지 마치면 더 주는 코인과, 중간에 그만둬도 남기는 가장 짧은 시간(분) */
export const BONUS=5,LEAST=5;
export const wares:Ware[]=[
 {id:'walnut',name:'호두 한 알',price:25,about:'이름이 같은 친구예요'},
 {id:'yarn',name:'털실 뭉치',price:60,about:'호두가 자꾸 쳐다봐요'},
 {id:'jar',name:'낙엽 유리병',price:150,about:'지난가을을 담아 두었어요'},
 {id:'frame',name:'사진 액자',price:300,about:'찍은 사진이 들어가요',wall:true},
 {id:'clock',name:'탁상시계',price:500,about:'지금 시각을 가리켜요'},
 {id:'sprout',name:'새싹 화분',price:800,about:'함께 집중한 만큼 자라요'},
 {id:'globe',name:'유리 구슬',price:1500,about:'작은 겨울이 들어 있어요'},
];
export const slots:Slot[]=[
 {id:'leaf',name:'화분 앞'},{id:'left',name:'커튼 왼쪽'},{id:'mid',name:'커튼 가운데'},{id:'right',name:'커튼 오른쪽'},{id:'vase',name:'꽃병 옆'},
 {id:'sill',name:'창턱',wide:true},{id:'lamp',name:'램프 옆',wide:true},{id:'wall',name:'벽',wall:true},
];
const day=(t:number)=>new Date(t).toDateString();
const whole=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;

/** 집중 기록과 산 물건을 적는 장부. 오늘 집중한 분과 남은 코인은 늘 여기서 셈한다 */
export class Book{
 log:Focus[]=[];
 owned:Owned[]=[];
 /** 저장해 둔 글을 읽는다. 읽을 수 없는 줄은 버리고 나머지를 살린다 */
 static read(text:string|null){
  const b=new Book();let raw:{log?:unknown,owned?:unknown}|null=null;
  try{raw=JSON.parse(text??'null')}catch{}
  if(Array.isArray(raw?.log))for(const f of raw.log as Focus[])if(f&&whole(f.id)&&whole(f.end)&&whole(f.min)&&whole(f.goal)&&whole(f.coins)&&!b.log.some(o=>o.id===f.id))b.log.push({id:f.id,end:f.end,min:f.min,goal:f.goal,coins:f.coins});
  if(Array.isArray(raw?.owned))for(const o of raw.owned as Owned[]){
   if(!o||!wares.some(w=>w.id===o.id)||!whole(o.got)||!whole(o.paid)||b.has(o.id))continue;
   const slot=typeof o.slot==='string'&&b.fits(o.id,o.slot)&&!b.at(o.slot)?o.slot:null;
   b.owned.push({id:o.id,got:o.got,paid:o.paid,slot});
  }
  return b;
 }
 /** 코인이 생기기 전에 적어 둔 오늘의 집중(분)을 이어받는다 */
 carry(min:number,now:number){
  const id=new Date(now).setHours(0,0,0,0);
  if(min>0&&whole(min)&&!this.log.some(f=>f.id===id))this.log.push({id,end:now,min,goal:min,coins:min});
 }
 today(now:number){return this.log.reduce((n,f)=>n+(day(f.end)===day(now)?f.min:0),0)}
 /** 어느 때부터 함께 집중한 분 */
 since(t:number){return this.log.reduce((n,f)=>n+(f.end>=t?f.min:0),0)}
 get coins(){return this.log.reduce((n,f)=>n+f.coins,0)-this.owned.reduce((n,o)=>n+o.paid,0)}
 /** 집중을 적고 받은 코인을 돌려준다. 너무 짧거나 이미 적은 집중이면 0 */
 add(id:number,ms:number,goal:number,end:number){
  const min=Math.min(goal,Math.floor(ms/60000+1e-6)),full=min>=goal;
  if(this.log.some(f=>f.id===id)||!full&&min<LEAST)return 0;
  const coins=min+(full?BONUS:0);this.log.push({id,end,min,goal,coins});return coins;
 }
 has(id:string){return this.owned.find(o=>o.id===id)}
 at(slot:string){return this.owned.find(o=>o.slot===slot)}
 fits(id:string,slot:string){const w=wares.find(w=>w.id===id),s=slots.find(s=>s.id===slot);return !!w&&!!s&&(!s.wall||!!w.wall)}
 /** 산다. 코인이 모자라거나 이미 있으면 false */
 buy(id:string,now:number){
  const w=wares.find(w=>w.id===id);if(!w||this.has(id)||this.coins<w.price)return false;
  this.owned.push({id,got:now,paid:w.price,slot:null});return true;
 }
 /** 자리에 놓는다. 다른 물건이 있으면 서로 자리를 바꾸고, 바꿀 수 없으면 그 물건은 넣어 둔다. null 이면 넣어 둔다 */
 put(id:string,slot:string|null){
  const o=this.has(id);if(!o||slot!==null&&!this.fits(id,slot))return false;
  const other=slot===null?undefined:this.at(slot);
  if(other&&other!==o)other.slot=o.slot&&this.fits(other.id,o.slot)?o.slot:null;
  o.slot=slot;return true;
 }
}
