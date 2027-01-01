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
/** 여러 창이 함께 쓰는 켬과 끔. 저장된 것이 바뀌었을 때만 따르므로, 저장하지 못하는 브라우저에서는 이 창에서 고른 것이 그대로 남는다. first 는 아직 고르지 않았을 때의 값이다 */
export class Flag{
 on=false;private seen:string|null=null;
 constructor(private key:string,private box:()=>Storage,private first=false){this.on=first;this.heed()}
 /** 그사이 다른 창에서 바꾼 것을 따르고, 지금 켜져 있는지를 돌려준다 */
 heed(){try{const v=this.box().getItem(this.key);if(v!==this.seen){this.seen=v;this.on=v===null?this.first:v==='1'}}catch{}return this.on}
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
/** 끝났다고 알리는 소리(focus, break)를 한 번 튼다. 아직 풀리지 않았으면 내지 않는다. 길이(초)와, 바로 거두는 일을 돌려준다 */
export function chime(ctx:BaseAudioContext,to:AudioNode,kind:Timer['kind']){
 const file=clips(kind)[0];if(!file)return {long:0,stop(){}};
 const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=file;g.gain.value=TOLL;s.connect(g).connect(to);s.start(ctx.currentTime+.03);
 return {long:file.duration,stop(){g.disconnect();try{s.stop()}catch{}}};
}
