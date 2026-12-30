import type {Timer} from './timer';
import {clips} from './clips';

/** 끝난 뒤 이만큼(ms) 넘게 지나서 알았으면 소리와 창 밖 알림은 내지 않는다. 앱을 닫아 두었거나 컴퓨터가 자고 있던 것이다 */
export const LATE=90000;
type Clock=Pick<Timer,'phase'|'kind'|'id'|'end'>;
/** 시계가 끝난 순간을 알아챈다. 한 번 끝난 것은 한 번만 알린다 */
export class Watch{
 private going='';
 /** 처음 보았을 때 이미 끝날 때가 지나 있었는지. 앱을 닫아 둔 사이 끝난 것이다 */
 private old=false;
 /** 시계를 지금에 맞추기 전과 후에 부른다. 하던 것이 막 끝났으면 무엇이 끝났는지와 늦게 알았는지를 돌려준다 */
 look({phase,kind,id,end}:Clock,now:number):{kind:Clock['kind'],id:number,late:boolean}|undefined{
  const key=kind+id;
  if(phase==='active'||phase==='paused'){if(this.going!==key)this.old=phase==='active'&&now>=end;this.going=key;return}
  const ended=phase==='done'&&this.going===key;this.going='';
  if(ended)return {kind,id,late:this.old||now-end>LATE};
 }
}
/** 여러 창이 함께 쓰는 켬과 끔. 저장된 것이 바뀌었을 때만 따르므로, 저장하지 못하는 브라우저에서는 이 창에서 고른 것이 그대로 남는다 */
export class Flag{
 on=false;private seen:string|null=null;
 constructor(private key:string,private box:()=>Storage){this.heed()}
 /** 그사이 다른 창에서 바꾼 것을 따르고, 지금 켜져 있는지를 돌려준다 */
 heed(){try{const v=this.box().getItem(this.key);if(v!==this.seen){this.seen=v;this.on=v==='1'}}catch{}return this.on}
 set(on:boolean){this.on=on;try{const v=on?'1':'0';this.box().setItem(this.key,v);this.seen=v}catch{}}
}
/** 여러 창이 함께 알아챈 일(id)을 한 창만 맡게 한다. 저장한 것은 다른 창에 조금 늦게 보일 수 있으므로 자물쇠로 가리고, 다른 창이 늦게라도 알아챌 수 있는 동안(LATE) 쥐고 있는다 */
export function claim(key:string,id:number,locks:LockManager|undefined,box:()=>Storage):Promise<boolean>{
 const first=()=>{try{const s=box();if(s.getItem(key)===String(id))return false;s.setItem(key,String(id))}catch{}return true};
 if(!locks)return Promise.resolve(first());
 return new Promise(r=>{locks.request(key+'/'+id,{ifAvailable:true},lock=>{const ok=!!lock&&first();r(ok);return ok?new Promise<void>(done=>{setTimeout(done,LATE+30000)}):undefined}).catch(()=>r(first()))});
}
/** 띄운 알림이 정말 떴는지. 알려 주지 않는 브라우저면 undefined */
export const shown=(n:Pick<Notification,'onshow'|'onerror'>,wait=4000)=>new Promise<boolean|undefined>(r=>{n.onshow=()=>r(true);n.onerror=()=>r(false);setTimeout(()=>r(undefined),wait)});
/** 파일로 담은 종소리의 크기 */
const TOLL=.25;
/** 부드러운 종소리를 울린다. 담아 둔 파일(focus, break)이 있으면 그것을 한 번 틀고, 없으면 셈해서 낸다. 셈할 때는 집중이 끝나면 올라가는 세 음을 두 번, 쉬는 시간이 끝나면 두 음을 한 번. 길이(초)와, 남은 음까지 바로 거두는 일을 돌려준다 */
export function chime(ctx:BaseAudioContext,to:AudioNode,kind:Timer['kind']){
 const file=clips(kind)[0];
 if(file){
  const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=file;g.gain.value=TOLL;s.connect(g).connect(to);s.start(ctx.currentTime+.03);
  return {long:file.duration,stop(){g.disconnect();try{s.stop()}catch{}}};
 }
 const tune=kind==='break'?[[0,784],[.28,988]]:[0,1.7].flatMap(t=>[[t,659.3],[t+.24,784],[t+.48,1046.5]]);
 const out=ctx.createGain(),all:OscillatorNode[]=[];out.connect(to);
 // 나무 막대를 두드린 것처럼 높은 배음이 먼저 사그라진다
 for(const [at,hz] of tune)for(const [k,loud,long] of [[1,.2,1.5],[2.76,.045,.45],[5.4,.018,.16]]){
  const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+.03+at;
  o.frequency.value=hz*k;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(loud,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+long);
  all.push(o);o.connect(g).connect(out);o.onended=()=>g.disconnect();o.start(t);o.stop(t+long+.02);
 }
 return {long:tune[tune.length-1][0]+1.6,stop(){out.disconnect();for(const o of all)try{o.stop()}catch{}}};
}
