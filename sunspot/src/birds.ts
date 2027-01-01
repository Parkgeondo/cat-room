// 방에 깔리는 배경음. 창밖의 바람과 겨울 새소리, 빗소리, 난로 소리 가운데 하나다. 일레븐랩스로 만들어 담은 것(clips.ts)을 튼다.

import {clips} from './clips';

const BIRDS=['박새','참새','오목눈이'] as const;
export type Bird=typeof BIRDS[number];
type Dice=()=>number;
/** 소리를 왼쪽과 오른쪽으로 나누는 마디. 그것을 모르는 예전 브라우저에서는 그냥 지나 보내는 마디를 써서 가운데서 들린다 */
export const panner=(ctx:BaseAudioContext):StereoPannerNode|GainNode=>ctx.createStereoPanner?.()??ctx.createGain();

/** 다음 새가 울 때까지 (초) */
export const pause=(dice:Dice)=>3+dice()*8;

/** 새소리의 크기. 창가 소리에 얹히되 집중을 깨지 않을 만큼 */
const LEVEL=.030;

/** 창밖 어딘가에서 들려오는 새들 */
export class Birds{
 private out:GainNode;private echo:ConvolverNode;private wet:GainNode;
 private next:number;private last:Bird|null=null;
 /** 미리 걸어 둔 노래 */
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
  const all=BIRDS.filter(b=>b!==this.last||this.dice()<.35),bird=all[Math.floor(this.dice()*all.length)];
  this.next=Math.max(this.next,this.ctx.currentTime+.05);
  this.next+=this.sing(bird,this.next)+pause(this.dice);this.last=bird;
 }
 /** 한 번 운다. 노래의 길이(초)를 돌려준다 */
 sing(bird:Bird,at:number){
  const {ctx,dice}=this,files=clips(bird);if(!files.length)return 0;
  const far=.35+dice()*.65,side=panner(ctx),near=ctx.createGain();
  // 창은 왼쪽에 있다
  if('pan' in side)side.pan.value=-.75+dice()*.95;near.gain.value=far;
  near.connect(side);side.connect(this.out);side.connect(this.echo);
  const s=ctx.createBufferSource(),b=files[Math.floor(dice()*files.length)];s.buffer=b;s.playbackRate.value=.96+.08*dice();s.connect(near);
  s.start(at);this.live.add(s);s.onended=()=>{this.live.delete(s);near.disconnect()};return b.duration/s.playbackRate.value;
 }
}

/** 고를 수 있는 배경음과 그 크기. 파일마다 귀에 들리는 크기를 바람에 맞춰 담는다 */
const BEDS={wind:.19,rain:.19,fire:.19};
export type Bed=keyof typeof BEDS;
export const isBed=(s:unknown):s is Bed=>typeof s==='string'&&Object.hasOwn(BEDS,s);
/** 다른 배경음으로 바뀌는 빠르기 (초) */
const TURN=.3;

/** 배경음. 바람에는 새소리가 얹힌다. 문(gate)을 연 동안에만 들리므로, 장치가 다른 소리 때문에 깨어나도 혼자 새어 나오지 않는다 */
export class Outside{
 private gate:GainNode;private birds:Birds;
 /** 배경음마다의 문. 고른 것만 열려 있다 */
 private doors={} as Record<Bed,GainNode>;private going=new Set<Bed>();
 constructor(private ctx:BaseAudioContext,private to:AudioNode,private bed:Bed='wind'){
  this.gate=ctx.createGain();
  for(const k of Object.keys(BEDS) as Bed[]){const g=this.doors[k]=ctx.createGain();g.gain.value=k===bed?1:0;g.connect(this.gate)}
  this.birds=new Birds(ctx,this.doors.wind);this.blow();
 }
 /** 고른 배경음을 튼다. 처음 켤 때 아직 풀리지 않았으면 풀리는 대로 튼다 */
 private blow(){
  const {bed,ctx}=this,b=clips(bed)[0];if(this.going.has(bed)||!b)return;
  const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;s.loop=true;g.gain.value=BEDS[bed];s.connect(g).connect(this.doors[bed]);s.start();this.going.add(bed);
 }
 /** 배경음을 바꾼다. 앞의 것은 잦아들고 새것이 커진다 */
 choose(bed:Bed){
  if(bed===this.bed)return;this.bed=bed;this.blow();
  for(const k of Object.keys(BEDS) as Bed[])this.doors[k].gain.setTargetAtTime(k===bed?1:0,this.ctx.currentTime,TURN)
 }
 open(){this.gate.connect(this.to)}
 shut(){this.gate.disconnect();this.birds.stop()}
 tick(){this.blow();if(this.bed==='wind')this.birds.tick()}
}
