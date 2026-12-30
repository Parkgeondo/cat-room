// 후보 파일의 보기. 이 모양으로 임시 폴더에 새로 쓴다. 후보는 셋이면 넉넉하고, 서로 방향이 달라야 고르기 쉽다.
const RATE=32000;
/** 나무 막대를 두드린 듯한 음. [시작(초), 높이(Hz)] 를 늘어놓는다. 높은 배음이 먼저 사그라진다 */
function wood(notes:[number,number][],fade:number){
 const x=new Float32Array(Math.round((Math.max(...notes.map(n=>n[0]))+fade*6)*RATE));
 for(const [at,hz] of notes)for(const [k,loud,slow] of [[1,1,1],[2.76,.22,.3],[5.4,.09,.11]])
  for(let i=Math.round(at*RATE),j=0;i<x.length;i++,j++){const t=j/RATE;x[i]+=loud*Math.sin(2*Math.PI*hz*k*t)*Math.min(1,t/.006)*Math.exp(-t/(fade*slow))}
 const top=x.reduce((m,v)=>Math.max(m,Math.abs(v)),0),n=RATE*.02;
 return x.map((v,i)=>v/top*Math.min(1,(x.length-1-i)/n));
}
export default {
 쓰는곳:'집중 끝 알림',
 /** 이 용도의 가장 긴 길이(초). SOUND.md 의 표를 따른다 */
 길이:2,
 후보:{
  '가. 두 음이 올라간다':{크기:.22,만들기:()=>wood([[0,659.3],[.26,987.8]],.28)},
  '나. 세 음이 천천히 올라간다':{크기:.22,만들기:()=>wood([[0,523.3],[.22,659.3],[.44,784]],.24)},
  '다. 낮은 한 음':{크기:.24,만들기:()=>wood([[0,440]],.34)},
 },
};
