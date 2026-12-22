// 테스트가 공유하는 결정적 난수 발생기
export function seeded(seed:number){
 return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
