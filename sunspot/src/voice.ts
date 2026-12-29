// 호두가 내는 소리. 목과 혀로 내는 소리는 studio/miniature/cat.json 에 담은 것(일레븐랩스로 만들었다. 이 앱에서만 쓰고 소리만 따로 나누지 않는다)을 틀고,
// 발과 천이 닿는 소리는 여기서 파형을 셈해 만든다.

import {panner} from './birds';

type Dice=()=>number;
/** 셈하는 촘촘함(Hz) */
export const RATE=32000;
const {sin,cos,exp,PI,min,max,floor}=Math;
const ease=(x:number)=>{const u=min(1,max(0,x));return u*u*(3-2*u)};

/** 2차 거르개. 낮은 쪽(low), 높은 쪽(high), 한 대역(band)만 남긴다 */
function filter(x:Float32Array,kind:'low'|'high'|'band',hz:number|((t:number)=>number),q=.7){
 const y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0,b0=0,b1=0,b2=0,a1=0,a2=0;
 for(let i=0;i<x.length;i++){
  if(!i||typeof hz==='function'&&i%32===0){
   const w=2*PI*min(RATE*.45,typeof hz==='function'?hz(i/RATE):hz)/RATE,c=cos(w),s=sin(w)/(2*q),a0=1+s;
   if(kind==='band'){b0=s/a0;b1=0;b2=-b0}else{const g=kind==='low'?1-c:1+c;b0=g/2/a0;b1=(kind==='low'?g:-g)/a0;b2=b0}
   a1=-2*c/a0;a2=(1-s)/a0;
  }
  const v=b0*x[i]+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=x[i];y2=y1;y1=y[i]=v;
 }
 return y;
}
const blank=(long:number)=>new Float32Array(Math.round(long*RATE));
const noise=(long:number,dice:Dice,shape:(t:number)=>number=()=>1)=>blank(long).map((_,i)=>(dice()*2-1)*shape(i/RATE));
/** 여러 소리를 크기를 매겨 섞는다 */
function mix(...parts:[Float32Array,number][]){
 const out=new Float32Array(max(...parts.map(p=>p[0].length)));
 for(const [x,g] of parts)for(let i=0;i<x.length;i++)out[i]+=x[i]*g;
 return out;
}
/** 가장 큰 곳을 top 에 맞추고, 앞뒤 끝을 0으로 이어 딸깍거리지 않게 한다 */
function finish(x:Float32Array,top:number,edge=.004){
 let m=0;for(const v of x)m=max(m,Math.abs(v));
 const n=min(x.length>>1,Math.round(edge*RATE));
 for(let i=0;i<x.length;i++)x[i]*=(m?top/m:0)*min(1,i/n,(x.length-1-i)/n);
 return x;
}
/** 낮게 떨어지며 사그라드는 울림. 발이나 몸이 닿는 소리의 바탕 */
const thud=(long:number,from:number,to:number,fade:number)=>{let p=0;return blank(long).map((_,i)=>{const t=i/RATE;p+=2*PI*(to+(from-to)*exp(-t/fade*1.6))/RATE;return sin(p)*exp(-t/fade)*min(1,t/.0025)})};

/** 입맛을 다시는 소리 */
export function smack(dice:Dice){
 const tick=(at:number,hz:number)=>filter(noise(.13,dice,t=>t<at?0:exp(-(t-at)/.006)),'band',hz,2.2);
 return finish(mix([tick(.004,1500+dice()*300),1],[tick(.072,2100+dice()*400),.6],[filter(noise(.13,dice,t=>sin(PI*t/.13)),'band',900,1),.10]),.4);
}
/** 앞발로 얼굴을 쓸어내리는, 털이 스치는 소리 */
export function wipe(dice:Dice){
 const long=.52+dice()*.08;let v=1;
 return finish(filter(filter(noise(long,dice,t=>{v+=(.4+1.2*dice()-v)*.004;return v*ease(t/.2)*ease((long-t)/.26)}),'band',1500,.5),'low',3600),.26,.02);
}
/** 천이 스치는 소리에 몸무게가 실린 소리. heavy 는 0~1 */
export function rustle(dice:Dice,heavy=1){
 const long=.42+.4*heavy;let v=1;
 const cloth=noise(long,dice,t=>{if(dice()<.0016)v=.3+1.3*dice();return v*ease(t/.05)*exp(-t/(long*.32))*ease((long-t)/.1)});
 return finish(mix([filter(filter(cloth,'high',260),'low',2300),1],[thud(.3,120,62,.07),.75*heavy]),.30+.22*heavy,.006);
}
/** 앞발로 손을 덥석 잡는 소리 */
export const grab=(dice:Dice)=>finish(mix([thud(.16,190,105,.035),.7],[filter(noise(.16,dice,t=>exp(-t/.03)),'band',1100,.7),2.6]),.5);
/** 뒷발로 한 번 차는 소리. 털 난 발이 손과 천에 부딪힌다 */
export const kick=(dice:Dice)=>finish(mix([thud(.15,150+dice()*40,78,.032),1],[filter(noise(.15,dice,t=>exp(-t/.022)),'band',620+dice()*260,.8),3]),.55);
/** 말랑한 발바닥이 나무나 천을 딛는 아주 작은 소리 */
export const step=(dice:Dice,wood:boolean)=>finish(mix([thud(.11,wood?260:170,wood?165:95,wood?.018:.026),1],[filter(noise(.11,dice,t=>exp(-t/(wood?.007:.016))),'band',wood?1700:700,.8),wood?9:4]),.4);
/** 나무 서랍이 미끄러지는 소리. 열 때는 끝에서 살짝 걸리고, 닫을 때는 책상에 톡 닿는다 */
export function drawer(dice:Dice,shut:boolean){
 const long=shut?.86:1.02,hit=shut?.70:.84;let v=1;
 const rub=noise(long,dice,t=>{v+=(.35+1.3*dice()-v)*.006;const u=(t-.10)/(hit-.10);return u>0&&u<1?v*Math.pow(sin(PI*u),.8):0});
 const knock=blank(long),k=thud(.15,shut?210:260,shut?120:170,shut?.030:.018);knock.set(k,Math.round(hit*RATE)-1);
 return finish(mix([filter(filter(rub,'high',180),'low',1300),1],[filter(rub,'band',420,1.4),.8],[knock,shut?.16:.05]),.42,.01);
}
/** 셈해서 만드는 소리. 같은 소리도 조금씩 달라 여러 벌 만들어 둔다 */
const MADE={
 smack,wipe,grab,kick,
 flop:(d:Dice)=>rustle(d,1),settle:(d:Dice)=>rustle(d,.25),
 slide:(d:Dice)=>drawer(d,false),shut:(d:Dice)=>drawer(d,true),
 wood:(d:Dice)=>step(d,true),cloth:(d:Dice)=>step(d,false),
} satisfies Record<string,(d:Dice)=>Float32Array>;
/** 파일로 넣어 둔 소리 */
type Kept='meow'|'trill'|'yawn'|'lick';
export type Sound=keyof typeof MADE|Kept;
/** 소리마다의 크기. 창가 소리에 얹히되 집중을 깨지 않을 만큼 */
export const LOUD:Record<Sound|'purr',number>={purr:.80,meow:.30,trill:.24,yawn:.26,lick:.17,smack:.22,wipe:.24,grab:.44,kick:.42,flop:.40,settle:.22,slide:.26,shut:.30,wood:.10,cloth:.085};

/** 이어서 되풀이해도 표가 나지 않게, 끝의 lap 초를 앞의 lap 초와 겹친다. 압축 파일의 앞뒤에 붙는 빈 곳(edge 초)은 버린다 */
export function loop(x:Float32Array,rate:number,lap=.6,edge=.12){
 const e=Math.round(edge*rate),n=Math.round(lap*rate),long=x.length-2*e-n,out=x.slice(e,e+long);
 for(let i=0;i<n;i++){const u=i/n*PI/2;out[i]=out[i]*sin(u)+x[e+long+i]*cos(u)}
 return out;
}
const kept=new Map<Kept|'purr',AudioBuffer[]>();
/** 넣어 둔 파일을 하나씩 푼다. 푸는 일은 브라우저가 뒤에서 하므로 화면이 멈칫하지 않는다 */
export async function unpack(){
 const el=document.getElementById('asset-cat');if(!el)return;
 const all=JSON.parse(el.textContent!) as Record<Kept|'purr',string[]>,ctx=new OfflineAudioContext(1,1,RATE);el.remove();
 for(const name of Object.keys(all) as (Kept|'purr')[])for(const text of all[name]){
  let b=await ctx.decodeAudioData(Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer);
  if(name==='purr'){const x=loop(b.getChannelData(0),b.sampleRate);b=ctx.createBuffer(1,x.length,b.sampleRate);b.copyToChannel(x,0)}
  kept.set(name,[...kept.get(name)??[],b]);
 }
}

/** 호두의 소리를 튼다. 소리를 처음 켤 때 만든다 */
export class Voice{
 private out:GainNode;private side:StereoPannerNode|GainNode;
 private made=new Map<keyof typeof MADE,AudioBuffer[]>();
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
 has(sound:Kept){return !!kept.get(sound)?.length}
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
   const b=kept.get('purr')?.[0];if(!k||!b)return;
   const s=this.ctx.createBufferSource(),gain=this.ctx.createGain();s.buffer=b;s.loop=true;gain.gain.value=0;
   s.connect(gain).connect(this.out);s.start(0,this.dice()*b.duration);this.live.add(s);this.hum={gain,speed:s.playbackRate};
  }
  const {gain,speed}=this.hum,slow=to>level?.7:1.6;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(level,t);gain.gain.setTargetAtTime(to,t,slow);this.tide={at:t,from:level,to,slow};
  // 좋아할수록 조금 빨라진다
  speed.setTargetAtTime(.96+.07*k,t,1.5);this.want=k;this.until=max(this.until,t+slow*6);
 }
 /** 틀 것을 고른다. 파일은 방금 튼 것을 잇달아 고르지 않고, 셈하는 소리는 세 벌까지 만들어 돌려쓴다 */
 private pick(sound:Sound):AudioBuffer|undefined{
  const {ctx,dice}=this;
  if(!(sound in MADE)){const all=(kept.get(sound as Kept)??[]).filter((b,_,l)=>l.length<2||b!==this.last);return this.last=all[floor(dice()*all.length)]}
  const name=sound as keyof typeof MADE;let all=this.made.get(name);if(!all)this.made.set(name,all=[]);
  if(all.length>=3)return all[floor(dice()*3)];
  const x=MADE[name](dice),b=ctx.createBuffer(1,x.length,RATE);b.copyToChannel(x as Float32Array<ArrayBuffer>,0);all.push(b);return b;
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
