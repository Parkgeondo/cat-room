// 일레븐랩스로 만들어 studio/miniature/cat.json 에 담은 소리. 이 앱에서만 쓰고 소리만 따로 나누지 않는다.
// 아직 파일이 없는 소리는 부르는 쪽(voice, bell, birds)이 셈해서 만든 것을 대신 낸다. 파일을 담으면 저절로 그것으로 바뀐다.

/** 셈하는 촘촘함(Hz). 파일도 이 촘촘함으로 푼다 */
export const RATE=32000;
/** 이어서 되풀이하는 소리 */
const LOOPED=['purr','wind'];
const kept=new Map<string,AudioBuffer[]>();
/** 그 이름으로 담아 둔 소리들. 없거나 아직 풀지 못했으면 빈 목록 */
export const clips=(name:string):AudioBuffer[]=>kept.get(name)??[];

/** 이어서 되풀이해도 표가 나지 않게, 끝의 lap 초를 앞의 lap 초와 겹친다. 압축 파일의 앞뒤에 붙는 빈 곳(edge 초)은 버린다 */
export function loop(x:Float32Array,rate:number,lap=.6,edge=.12){
 const {sin,cos,round,PI}=Math,e=round(edge*rate),n=round(lap*rate),long=x.length-2*e-n,out=x.slice(e,e+long);
 for(let i=0;i<n;i++){const u=i/n*PI/2;out[i]=out[i]*sin(u)+x[e+long+i]*cos(u)}
 return out;
}
/** 넣어 둔 파일을 하나씩 푼다. 푸는 일은 브라우저가 뒤에서 하므로 화면이 멈칫하지 않는다 */
export async function unpack(){
 const el=document.getElementById('asset-cat');if(!el)return;
 const all=JSON.parse(el.textContent!) as Record<string,string[]>,ctx=new OfflineAudioContext(1,1,RATE);el.remove();
 for(const name of Object.keys(all))for(const text of all[name]){
  let b=await ctx.decodeAudioData(Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer);
  if(LOOPED.includes(name)){const x=loop(b.getChannelData(0),b.sampleRate);b=ctx.createBuffer(1,x.length,b.sampleRate);b.copyToChannel(x,0)}
  kept.set(name,[...clips(name),b]);
 }
}
