// 책상 위의 격자. 물건은 칸에 맞춰 놓는다. 작은 물건은 한 칸, 큰 물건은 네 칸을 차지한다. 길이는 m.
// 칸을 깐 곳은 방석과 책, 창턱, 호두가 다니는 길을 비킨 곳뿐이다 (tests/grid.test.mjs 가 잰다)

/** 칸과 칸 사이의 거리 */
export const PITCH=.14;
/** 줄마다 가운데의 앞뒤 자리(z)와, 칸이 있는 곳(몇째부터 몇째까지). k 는 방석 뒤, a·b 는 방석 왼쪽, c·d 는 방석 앞이다 */
const ROWS:Record<string,[number,number,number]>={k:[-.395,1,9],a:[.14,0,2],b:[.28,0,2],c:[.42,0,11],d:[.56,0,11]};
/** 첫 칸의 옆 자리(x) */
const LEFT=-.83;
export interface Cell{id:string;x:number;z:number}
const cm=(v:number)=>Math.round(v*1e3)/1e3;
export const CELLS:Cell[]=Object.entries(ROWS).flatMap(([row,[z,from,to]])=>Array.from({length:to-from+1},(_,i)=>({id:row+(from+i),x:cm(LEFT+(from+i)*PITCH),z})));

/** 격자가 생기기 전부터 있던 자리가 차지하는 칸. 이름을 그대로 두어 전에 적은 장부가 이어진다. 펼친 노트는 여섯 칸, 책 옆은 두 칸이다 */
export const OLD:Record<string,string[]>={
 leaf:['k3'],left:['k4'],mid:['k5'],right:['k6'],vase:['k7'],bloom:['k8','k9'],
 tea:['a1','a2','b1','b2'],specs:['c3','c4','d3','d4'],note:['c5','c6','c7','d5','d6','d7'],
};
/** 놓을 자리 하나. cover 는 차지하는 칸, big 은 큰 물건의 자리 */
export interface Place{id:string;name:string;x:number;z:number;cover:string[];big:boolean}
const taken=new Set(Object.values(OLD).map(c=>c.join()));
const names:Record<string,string>={k1:'창가 왼쪽 끝',k2:'창가 왼쪽',k8:'벽 앞 오른쪽'};
const where:Record<string,string>={a:'방석 왼쪽 뒷줄',b:'방석 왼쪽 앞줄',c:'방석 앞줄',d:'맨 앞줄'};
const at=(id:string)=>CELLS.find(c=>c.id===id);
/** 격자와 함께 생긴 자리 */
export const PLACES:Place[]=[
 // 책에 붙은 칸은 좁아서 큰 꽃병 자리로만 쓴다
 ...CELLS.filter(c=>c.id!=='k9'&&!taken.has(c.id)).map(c=>({...c,name:names[c.id]??`${where[c.id[0]]} ${+c.id.slice(1)+1}번째 칸`,cover:[c.id],big:false})),
 ...[['a','b'],['b','c'],['c','d']].flatMap(([r,s])=>CELLS.filter(c=>c.id[0]===r).flatMap(c=>{
  const n=+c.id.slice(1),cover=[r+n,r+(n+1),s+n,s+(n+1)],last=at(cover[3]);
  return last&&at(cover[1])&&at(cover[2])&&!taken.has(cover.join())?[{id:c.id+'+',name:`${({a:'방석 왼쪽',b:'왼쪽 앞',c:'방석 앞'} as Record<string,string>)[r]} ${n+1}번째 넓은 자리`,x:cm((c.x+last.x)/2),z:cm((c.z+last.z)/2),cover,big:true}]:[]})),
];
