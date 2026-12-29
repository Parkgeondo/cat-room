import {LEAST,type Focus} from './book';

/** 하루의 기록. at 은 그날 0시, min 은 함께한 분, list 는 그날 끝난 집중(이른 것부터) */
export interface Day{at:number;min:number;list:Focus[]}
/** 그날이 시작하는 때. more 만큼 뒤의 날. 하루가 24시간이 아닌 날이 있어 날짜로 셈하고, 0시가 없는 날(자정에 서머타임이 시작한다)도 있어 날짜를 옮긴 다음에 0시로 맞춘다 */
export function dawn(t:number,more=0){const d=new Date(t);d.setDate(d.getDate()+more);d.setHours(0,0,0,0);return d.getTime()}
/** 세는 집중. 5분을 못 채운 것은 오늘의 분과 마찬가지로 세지 않는다 */
const counted=(log:Focus[])=>log.filter(f=>f.coins>0);
/** from 부터 이레의 기록 */
export function week(log:Focus[],from:number):Day[]{
 const all=counted(log);
 return Array.from({length:7},(_,i)=>{
  const at=dawn(from,i),to=dawn(from,i+1),list=all.filter(f=>f.end>=at&&f.end<to).sort((a,b)=>a.end-b.end);
  return {at,min:list.reduce((n,f)=>n+f.min,0),list};
 });
}
/** 모두 함께한 분, 끝까지 마친 횟수(5분이 안 되는 예전 시계는 뺀다), 하루도 거르지 않고 이어 온 날. 오늘 아직 하지 않았으면 어제까지 이어 온 날을 센다. 예전 판에서 이어받은 하루가 5분이 안 되면 시간만 더한다 */
export function sums(log:Focus[],now:number){
 const all=counted(log),days=new Set(all.filter(f=>f.min>=LEAST).map(f=>dawn(f.end)));let run=0;
 for(let i=days.has(dawn(now))?0:-1;days.has(dawn(now,i));i--)run++;
 return {min:all.reduce((n,f)=>n+f.min,0),full:all.filter(f=>!carried(f)&&f.min>=LEAST&&f.min>=f.goal).length,run};
}
/** 집중마다 따로 적기 전 판에서 하루치를 한 줄로 이어받은 것 */
export const carried=(f:Focus)=>f.id===f.end;
/** 가장 이른 기록의 때. 없으면 now */
export const first=(log:Focus[],now:number)=>counted(log).reduce((t,f)=>Math.min(t,f.end),now);
/** 분을 읽는 말로 */
export const spell=(min:number)=>min<60?min+'분':Math.floor(min/60)+'시간'+(min%60?' '+min%60+'분':'');
