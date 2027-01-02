// 책상 위의 격자. 물건은 칸에 맞춰 놓는다. 작은 물건은 한 칸, 큰 물건은 네 칸을 차지한다. 길이는 m.
// 왼쪽 통로에 물건이 있으면 호두는 오른쪽 길로 다닌다.

/** 칸과 칸 사이의 거리 */
export const PITCH=.14;
/** 줄마다 가운데의 앞뒤 자리(z)와, 칸이 있는 곳(몇째부터 몇째까지). k 는 방석 뒤, l·m·n·a·b 는 방석 왼쪽, c·d 는 방석 앞이다 */
const ROWS:Record<string,[number,number,number]>={k:[-.395,0,9],l:[-.26,0,2],m:[-.13,0,2],n:[0,0,2],a:[.14,0,2],b:[.28,0,2],c:[.42,0,11],d:[.56,0,11]};
/** 첫 칸의 옆 자리(x) */
const LEFT=-.83;
export interface Cell{id:string;x:number;z:number}
const cm=(v:number)=>Math.round(v*1e3)/1e3;
export const CELLS:Cell[]=Object.entries(ROWS).flatMap(([row,[z,from,to]])=>Array.from({length:to-from+1},(_,i)=>({id:row+(from+i),x:cm(LEFT+(from+i)*PITCH),z:row==='k'&&from+i===0?-.38:z})));

/** 격자가 생기기 전부터 있던 자리가 차지하는 칸. 이름을 그대로 두어 전에 적은 장부가 이어진다. 펼친 노트는 여섯 칸, 책 옆은 두 칸이다 */
export const OLD:Record<string,string[]>={
 leaf:['k3'],left:['k4'],mid:['k5'],right:['k6'],vase:['k7'],bloom:['k8','k9'],
 tea:['a1','a2','b1','b2'],specs:['c3','c4','d3','d4'],note:['c5','c6','c7','d5','d6','d7'],
};
/** 놓을 자리 하나. cover 는 차지하는 칸, big 은 큰 물건의 자리 */
export interface Place{id:string;name:string;x:number;z:number;cover:string[];big:boolean}
const taken=new Set(Object.values(OLD).map(c=>c.join()));
const names:Record<string,string>={k0:'창턱 아래 왼쪽',k1:'창가 왼쪽 끝',k2:'창가 왼쪽',k8:'벽 앞 오른쪽'};
const where:Record<string,string>={l:'창가 아래 뒷줄',m:'창가 아래 가운데 줄',n:'창가 아래 앞줄',a:'방석 왼쪽 뒷줄',b:'방석 왼쪽 앞줄',c:'방석 앞줄',d:'맨 앞줄'};
const at=(id:string)=>CELLS.find(c=>c.id===id);
/** 격자와 함께 생긴 자리 */
export const PLACES:Place[]=[
 // 책에 붙은 칸은 좁아서 큰 꽃병 자리로만 쓴다
 ...CELLS.filter(c=>c.id!=='k9'&&!taken.has(c.id)).map(c=>({...c,name:names[c.id]??`${where[c.id[0]]} ${+c.id.slice(1)+1}번째 칸`,cover:[c.id],big:false})),
 ...[['k','l'],['l','m'],['m','n'],['n','a'],['a','b'],['b','c'],['c','d']].flatMap(([r,s])=>CELLS.filter(c=>c.id[0]===r).flatMap(c=>{
  const n=+c.id.slice(1),cover=[r+n,r+(n+1),s+n,s+(n+1)],last=at(cover[3]);
  return last&&at(cover[1])&&at(cover[2])&&!taken.has(cover.join())?[{id:c.id+'+',name:`${({k:'창턱 아래',l:'창가 왼쪽 뒤',m:'창가 왼쪽 앞',n:'방석 왼쪽 가운데',a:'방석 왼쪽',b:'왼쪽 앞',c:'방석 앞'} as Record<string,string>)[r]} ${n+1}번째 넓은 자리`,x:cm((c.x+last.x)/2),z:cm((c.z+last.z)/2),cover,big:true}]:[]})),
 // 방석 뒤는 한 줄뿐이라 옆으로 두 칸을 쓴다. 창턱과 방석에서 떨어진 위치에 놓는다.
 ...[-.39,-.395,-.43].map((z,i)=>({id:'k'+(i+3)+'+',name:'방석 뒤 '+(i+1)+'번째 넓은 자리',x:cm(LEFT+(i+3.5)*PITCH),z,cover:['k'+(i+3),'k'+(i+4)],big:true})),
];
