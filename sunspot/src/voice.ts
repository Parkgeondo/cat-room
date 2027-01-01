// 호두와 서랍이 내는 소리. 일레븐랩스로 만들어 담은 것(clips.ts)을 튼다.

import {panner} from './birds';
import {clips} from './clips';

export {RATE,loop,unpack} from './clips';

type Dice=()=>number;
const {min,max,floor}=Math;

export type Sound='meow'|'trill'|'yawn'|'lick'|'smack'|'wipe'|'grab'|'kick'|'flop'|'settle'|'slide'|'shut'|'wood'|'cloth'|'bell';
/** 소리마다의 크기. 창가 소리에 얹히되 집중을 깨지 않을 만큼 */
export const LOUD:Record<Sound|'purr',number>={purr:.80,meow:.30,trill:.24,yawn:.26,lick:.17,smack:.22,wipe:.24,grab:.44,kick:.42,flop:.40,settle:.22,slide:.26,shut:.30,wood:.10,cloth:.085,bell:.24};

/** 호두의 소리를 튼다. 소리를 처음 켤 때 만든다 */
export class Voice{
 private out:GainNode;private side:StereoPannerNode|GainNode;
 private hum:{gain:GainNode,speed:AudioParam}|null=null;
 /** 지금 나고 있는 소리 마디 */
 private live=new Set<AudioBufferSourceNode>();
 /** 골골송의 크기가 언제(at) 얼마에서(from) 얼마로(to) 얼마나 천천히(slow) 바뀌는 중인지 */
 private tide={at:0,from:0,to:0,slow:1};
 private get level(){const {at,from,to,slow}=this.tide;return to+(from-to)*Math.exp((at-this.ctx.currentTime)/slow)}
 private want=0;private until=0;private spot=[0,-1];private gasp:GainNode|null=null;private last?:AudioBuffer;
 constructor(private ctx:BaseAudioContext,to:AudioNode=ctx.destination,private dice:Dice=Math.random){
  this.side=panner(ctx);this.out=ctx.createGain();this.out.connect(this.side).connect(to);
 }
 /** 소리를 낼 수 있는지. 브라우저가 아직 허락하지 않았으면 false */
 get ready(){return this.ctx.state==='running'}
 /** 파일로 넣어 둔 소리를 다 풀어 놓았는지 */
 has(sound:Sound){return !!clips(sound).length}
 /** 나고 있던 소리를 모두 바로 그친다 */
 stop(){
  for(const s of this.live){s.onended=null;try{s.stop()}catch{}s.disconnect()}
  this.live.clear();this.hum?.gain.disconnect();this.hum=this.gasp=null;this.want=this.until=0;this.tide={at:0,from:0,to:0,slow:1};
 }
 /** 아직 소리가 나고 있는지 */
 get busy(){return this.want>0||this.ctx.currentTime<this.until}
 /** 호두가 화면 어디에 얼마나 가까이 있는지. x 는 -1~1, near 는 0~1 */
 place(x:number,near:number){
  const {spot}=this,t=this.ctx.currentTime;if(Math.abs(x-spot[0])<.05&&Math.abs(near-spot[1])<.05)return;this.spot=[x,near];
  if('pan' in this.side)this.side.pan.setTargetAtTime(max(-.6,min(.6,x*.6)),t,.15);this.out.gain.setTargetAtTime(.75+.45*near,t,.2);
 }
 /** 골골거리는 정도 (0~1). 천천히 커지고, 손을 떼도 한동안 남았다가 잦아든다. petted 가 아니면 나던 것을 줄이기만 하고, 새로 시작하거나 키우지 않는다 */
 purr(k:number,petted=true){
  if(k&&petted&&!this.ready)return;const t=this.ctx.currentTime,level=this.level;if(!petted)k=min(k,this.want);
  // 손을 뗐으면 커지던 것도 지금 크기에서 멈추고 줄어들기만 한다
  const to=petted?k*LOUD.purr:min(k*LOUD.purr,level,this.tide.to);if(k===this.want&&to===this.tide.to)return;
  if(!this.hum){
   const b=clips('purr')[0];if(!k||!b)return;
   const s=this.ctx.createBufferSource(),gain=this.ctx.createGain();s.buffer=b;s.loop=true;gain.gain.value=0;
   s.connect(gain).connect(this.out);s.start(0,this.dice()*b.duration);this.live.add(s);this.hum={gain,speed:s.playbackRate};
  }
  const {gain,speed}=this.hum,slow=to>level?.7:1.6;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(level,t);gain.gain.setTargetAtTime(to,t,slow);this.tide={at:t,from:level,to,slow};
  // 좋아할수록 조금 빨라진다
  speed.setTargetAtTime(.96+.07*k,t,1.5);this.want=k;this.until=max(this.until,t+slow*6);
 }
 /** 틀 것을 고른다. 방금 튼 것을 잇달아 고르지 않는다 */
 private pick(sound:Sound):AudioBuffer|undefined{
  const files=clips(sound).filter((b,_,l)=>l.length<2||b!==this.last);return this.last=files[floor(this.dice()*files.length)];
 }
 /** 한 번 낸다. 낼 수 없을 때의 소리는 쌓아 두지 않고 버린다. long 은 하품의 길이(초) */
 play(sound:Sound,loud=1,long?:number){
  if(!this.ready)return;
  const {ctx,dice}=this,b=this.pick(sound);if(!b)return;
  const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;s.playbackRate.value=long?b.duration/long:sound==='meow'?.97+.06*dice():.95+.1*dice();if(sound==='yawn')this.gasp=g;g.gain.value=LOUD[sound]*loud*(.85+.3*dice());
  s.connect(g).connect(this.out);this.live.add(s);s.onended=()=>{this.live.delete(s);g.disconnect()};s.start();this.until=max(this.until,ctx.currentTime+b.duration*1.2);
 }
 /** 하던 하품을 그만뒀다 */
 hush(){this.gasp?.gain.setTargetAtTime(0,this.ctx.currentTime,.09);this.gasp=null}
}
