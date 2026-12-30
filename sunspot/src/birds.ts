// 창밖의 바람과 겨울 새소리. 일레븐랩스로 만들어 담은 것(clips.ts)을 틀고, 파일을 담을 때까지는 휘파람처럼 미끄러지는 음으로 대신한다.

import {clips} from './clips';

/** 한 음. 시작(초), 길이(초), 음높이가 지나는 점들(Hz), 세기 */
export type Note={at:number;long:number;pitch:number[];loud:number};
export type Bird='박새'|'참새'|'오목눈이';
type Dice=()=>number;
/** 소리를 왼쪽과 오른쪽으로 나누는 마디. 그것을 모르는 예전 브라우저에서는 그냥 지나 보내는 마디를 써서 가운데서 들린다 */
export const panner=(ctx:BaseAudioContext):StereoPannerNode|GainNode=>ctx.createStereoPanner?.()??ctx.createGain();

/** 새마다 부르는 노래. 같은 새도 부를 때마다 조금씩 다르다 */
export const songs:Record<Bird,(dice:Dice)=>Note[]>={
 // 쯔삐 쯔삐 쯔삐: 높고 짧은 음과 낮고 긴 음을 되풀이한다
 박새(dice){
  const high=4900+dice()*500,low=high*(.74+dice()*.05),pace=.34+dice()*.07,times=3+Math.floor(dice()*3),out:Note[]=[];
  for(let k=0;k<times;k++){
   const at=k*pace,loud=.75+.25*Math.sin(Math.PI*(k+.7)/(times+.4));
   out.push({at,long:.095,pitch:[high*.985,high*1.01,high],loud:loud*.8},{at:at+.125,long:.15,pitch:[low*1.03,low,low*.99],loud});
  }
  return out;
 },
 // 짹 짹짹: 높은 데서 뚝 떨어지는 짧은 소리가 고르지 않게 이어진다
 참새(dice){
  const times=2+Math.floor(dice()*4),out:Note[]=[];
  for(let k=0,at=0;k<times;k++,at+=.17+dice()*.24){
   const top=4300+dice()*1100;
   out.push({at,long:.06+dice()*.035,pitch:[top*.80,top,top*.66,top*.60],loud:.6+dice()*.4});
  }
  return out;
 },
 // 찌르르: 아주 높고 여린 떨림
 오목눈이(dice){
  const top=6100+dice()*600,times=6+Math.floor(dice()*5),out:Note[]=[];
  for(let k=0;k<times;k++)out.push({at:k*.062,long:.045,pitch:[top*1.03,top*.95],loud:.42*Math.sin(Math.PI*(k+.8)/(times+.6))});
  return out;
 },
};

/** 다음 새가 울 때까지 (초) */
export const pause=(dice:Dice)=>3+dice()*8;

/** 새소리의 크기. 창가 소리에 얹히되 집중을 깨지 않을 만큼 */
const LEVEL=.030;

/** 창밖 어딘가에서 들려오는 새들 */
export class Birds{
 private out:GainNode;private echo:ConvolverNode;private wet:GainNode;
 private next:number;private last:Bird|null=null;
 /** 미리 걸어 둔 음들 */
 private live=new Set<AudioScheduledSourceNode>();
 constructor(private ctx:BaseAudioContext,to:AudioNode=ctx.destination,private dice:Dice=Math.random){
  // 유리창을 지나며 날카로운 소리가 깎인다
  const pane=ctx.createBiquadFilter();pane.type='lowpass';pane.frequency.value=6800;pane.Q.value=.4;
  this.out=ctx.createGain();this.out.gain.value=LEVEL;this.out.connect(pane).connect(to);
  // 눈 덮인 들판에서 옅게 돌아오는 울림
  const n=Math.round(ctx.sampleRate*.9),tail=ctx.createBuffer(2,n,ctx.sampleRate);
  for(let c=0;c<2;c++){const d=tail.getChannelData(c);for(let i=0;i<n;i++)d[i]=(dice()*2-1)*Math.exp(-i/n*6.5)*Math.min(1,i/(ctx.sampleRate*.012))}
  this.wet=ctx.createGain();this.wet.gain.value=.34;this.wet.connect(this.out);
  this.echo=this.field(tail);
  this.next=ctx.currentTime+1.2;
 }
 private field(tail:AudioBuffer|null){const e=this.ctx.createConvolver();e.buffer=tail;e.connect(this.wet);return e}
 /** 걸어 둔 노래를 버린다. 소리를 끄면 장치의 시계가 멈추므로, 버리지 않으면 다시 켤 때 부르다 만 데부터 이어진다. 울림도 안에 남은 소리를 이어 내므로 새것으로 바꾼다 */
 stop(){
  for(const o of this.live){o.onended=null;try{o.stop()}catch{}o.disconnect()}
  this.live.clear();this.echo.disconnect();this.echo=this.field(this.echo.buffer);this.next=this.ctx.currentTime+1.2;
 }
 /** 자주 불러 준다. 소리를 끈 동안에는 시계도 멈추므로 새들도 기다린다 */
 tick(ahead=.6){
  if(this.ctx.currentTime+ahead<this.next)return;
  const all=(Object.keys(songs) as Bird[]).filter(b=>b!==this.last||this.dice()<.35),bird=all[Math.floor(this.dice()*all.length)];
  this.next=Math.max(this.next,this.ctx.currentTime+.05);
  this.next+=this.sing(bird,this.next)+pause(this.dice);this.last=bird;
 }
 /** 한 번 운다. 노래의 길이(초)를 돌려준다 */
 sing(bird:Bird,at:number){
  const {ctx,dice}=this,files=clips(bird),notes=files.length?[]:songs[bird](dice),far=.35+dice()*.65,side=panner(ctx),near=ctx.createGain();
  // 창은 왼쪽에 있다
  if('pan' in side)side.pan.value=-.75+dice()*.95;near.gain.value=far;
  near.connect(side);side.connect(this.out);side.connect(this.echo);
  let end=0;
  if(files.length){
   const s=ctx.createBufferSource(),b=files[Math.floor(dice()*files.length)];s.buffer=b;s.playbackRate.value=.96+.08*dice();s.connect(near);
   s.start(at);this.live.add(s);s.onended=()=>{this.live.delete(s);near.disconnect()};end=b.duration/s.playbackRate.value;
  }
  for(const {at:t,long,pitch,loud} of notes){
   const from=at+t,env=ctx.createGain(),rise=Math.min(.014,long*.3);
   env.gain.setValueAtTime(0,from);env.gain.linearRampToValueAtTime(loud,from+rise);env.gain.setValueAtTime(loud,from+long*.55);env.gain.exponentialRampToValueAtTime(.0008,from+long);env.gain.linearRampToValueAtTime(0,from+long+.004);env.connect(near);
   // 기본음에 옅은 배음 하나
   for(const [times,much] of [[1,1],[2,.07]]){
    const o=ctx.createOscillator(),g=ctx.createGain();g.gain.value=much;
    o.frequency.setValueAtTime(pitch[0]*times,from);pitch.forEach((f,k)=>{if(k)o.frequency.exponentialRampToValueAtTime(f*times,from+long*k/(pitch.length-1))});
    o.connect(g).connect(env);o.start(from);o.stop(from+long+.01);this.live.add(o);o.onended=()=>{this.live.delete(o)};
   }
   end=Math.max(end,t+long);
  }
  return end;
 }
}

/** 창가 소리. 옅은 바람에 새소리가 얹힌다. 문(gate)을 연 동안에만 들리므로, 장치가 다른 소리 때문에 깨어나도 혼자 새어 나오지 않는다 */
/** 파일로 담은 바람의 크기 */
const WIND=.19;
export class Outside{
 private gate:GainNode;private birds:Birds;private wind?:AudioBufferSourceNode;private real=false;
 constructor(private ctx:BaseAudioContext,private to:AudioNode){
  this.gate=ctx.createGain();this.birds=new Birds(ctx,this.gate);
  if(this.blow())return;
  const b=ctx.createBuffer(1,ctx.sampleRate*6,ctx.sampleRate),samples=b.getChannelData(0);
  let drift=0;for(let i=0;i<samples.length;i++){drift=.981*drift+.016*(Math.random()-.5);samples[i]=drift*.8}
  const wind=this.wind=ctx.createBufferSource();wind.buffer=b;wind.loop=true;wind.connect(this.gate);wind.start();
 }
 /** 담아 둔 바람을 튼다. 처음 켤 때 아직 풀리지 않았으면 셈한 바람을 내다가, 풀리는 대로 바꾼다. 바꿨거나 이미 틀고 있으면 true */
 private blow(){
  const b=clips('wind')[0];if(this.real||!b)return this.real;
  const {ctx}=this,s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;s.loop=true;g.gain.value=WIND;s.connect(g).connect(this.gate);s.start();
  this.wind?.disconnect();this.wind=s;return this.real=true;
 }
 open(){this.gate.connect(this.to)}
 shut(){this.gate.disconnect();this.birds.stop()}
 tick(){this.blow();this.birds.tick()}
}
