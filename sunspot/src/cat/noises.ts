import type {Cat} from './cat';
import type {Acts} from './acts';
import type {Petting} from './petting';
import type {Room} from '../world/room';
import type {Sound} from '../voice';

/**
 * 호두가 내는 소리를 듣는 쪽. touched 는 쓰다듬는 손 때문에 난 소리인지, long 은 하품의 길이(초)다.
 * sound 의 null 은 하던 하품을 그만뒀다는 뜻, purr 는 골골거리는 정도(0~1)와 지금 쓰다듬는 중인지(petted), place 는 화면에서의 자리(-1~1)와 가까운 정도(0~1)다
 */
/** hears 는 지금 야옹 소리를 낼 수 있는지다. 소리를 껐거나 아직 준비되지 않았는데 입만 벙긋하지 않게 한다 */
export interface Ears{hears(touched:boolean):boolean;sound(name:Sound|null,touched:boolean,loud?:number,long?:number):void;purr(k:number,petted:boolean):void;place(x:number,near:number):void}

/** 오래 떨어져 있다가 만지면 반갑게 운다 (초) */
const MISSED=25;
/** 다음에 야옹할 때까지 (초). 쓰다듬는 동안에는 조금 더 자주 운다 */
const LEAST=12,pause=(pet:boolean)=>pet?LEAST+Math.random()*18:45+Math.random()*60;

/** 움직임을 지켜보다가 소리가 날 때를 알린다. 매 칸 자세를 다 만든 뒤에 부른다 */
export class Noises{
 private planted:boolean[];private lain='';private seen=false;
 private clock=0;private touch=-MISSED;private next=20+Math.random()*25;private cried=-Infinity;
 /** 쓰다듬느라 앞당기기 전의 때. 손을 떼면 이때로 되돌린다 */
 private usual:number|null=null;
 /** 기분이 좋은 정도. 쓰다듬는 동안 차오르고 손을 떼면 천천히 줄어든다 */
 joy=0;
 constructor(private cat:Cat,private acts:Acts,private pet:Petting,private room:Room,private ears:Ears,private guest=false){
  this.planted=cat.legs.map(l=>l.planted);acts.onSound=(s,long)=>this.say(s,1,long);if(!guest)pet.lifted=()=>this.purr(false);
 }
 /** 손길 때문에 난 소리인지. 손을 뗀 뒤에도 잠깐은 그렇게 본다 */
 private get touched(){return !this.stale&&(this.pet.on||!!this.acts.hold)||this.clock-this.touch<2.5}
 /** 소리를 끄기 전부터 이어지던 손길 그대로인지. 새로 만지면 바로 아니게 된다 */
 private get stale(){return this.past&&(this.clung&&!!this.acts.hold||this.pet.marks===this.marks&&(this.pet.on||!!this.acts.hold))}
 private say(s:Sound|null,loud=1,long?:number){
  if((s==='grab'||s==='kick')&&this.stale)return;this.ears.sound(s,this.touched,loud,long);
 }
 /** 야옹. 자는 척하거나 다른 일을 하는 중이면 조금 뒤에 다시 해 본다 */
 private mew(){
  const {cat,acts,pet}=this,on=pet.on&&!this.stale;
  // 소리를 낼 수 없는 동안의 울음은 미뤄 두지 않고 버린다. 미뤄 두면 처음 만지는 참에 "므르릉"과 겹친다
  const heard=this.ears.hears(this.touched);
  if(!heard||!acts.hold&&(on||(cat.eyeHold??0)<.5)&&acts.meow()){if(heard)this.cried=this.clock;this.next=this.clock+pause(on);this.usual=on?this.clock+pause(false):null}else this.next=this.clock+3;
 }
 /** 소리를 끄거나 화면을 떠났다. 그 전에 쓰다듬은 기분으로 나중에 혼자 골골거리거나 울지 않는다. 저절로 이어지던 쓰다듬기도 새로 만질 때까지는 손길로 치지 않는다. 울던 입도 다문다 */
 hush(){
  this.acts.quiet();
  this.joy=0;this.clung=!!this.acts.hold;this.past=this.pet.on||this.clung;this.marks=this.pet.marks;this.touch=Math.min(this.touch,this.clock-2.5);
  if(this.usual!==null){this.next=Math.max(this.usual,this.clock+LEAST);this.usual=null}
 }
 /** 소리를 끄기 전부터 이어지던 쓰다듬기인지와, 그때까지 손을 댄 횟수 */
 private past=false;private marks=0;
 /** 소리를 끌 때 손을 붙잡고 있었는지. 놓을 때까지는 손가락을 움직여도 그때의 손길이다 */
 private clung=false;
 update(dt:number,visible:boolean){
  const {cat,acts,pet}=this;this.clock+=dt;
  const back=visible&&!this.seen&&this.clock>1;this.seen=visible;
  cat.legs.forEach((l,i)=>{
   if(visible&&l.planted&&!this.planted[i]&&cat.isWalking)this.say(this.room.heightAt(l.pos.x,l.pos.z)<.03?'wood':'cloth',(l.front?1:.7)*(this.guest?.7:1));
   this.planted[i]=l.planted;
  });
  // 엉덩이를 붙이거나 엎드린 참
  const lain=cat.sit?.phase==='hold'?cat.sit.kind:'';
  if(visible&&lain&&lain!==this.lain&&this.clock>1)this.say('settle',.7);
  this.lain=lain;
  if(this.guest)return;
  if(back)this.say('trill');
  if(!acts.hold)this.clung=false;this.past=this.stale;
  const petted=pet.on&&!this.past;
  if(petted){
   // 오랜만에 만지면 "므르릉" 하고, 계속 쓰다듬으면 이따금 야옹한다
   if(this.clock-this.touch>MISSED&&!acts.hold&&visible)this.say('trill');
   if(this.usual===null){this.usual=this.next;this.next=Math.max(this.cried+LEAST,this.clock+4,Math.min(this.next,this.clock+4+Math.random()*8))}
   this.touch=this.clock;
  }else if(this.usual!==null&&this.clock-this.touch>.5){this.next=Math.max(this.usual,this.clock+3);this.usual=null}
  if(visible&&this.clock>=this.next)this.mew();
  // 손을 붙잡고 노는 동안에는 골골거리지 않는다
  if(!visible||acts.hold)this.joy=Math.max(0,this.joy-dt*1.2);
  else if(petted)this.joy=Math.min(1,Math.max(.4,this.joy)+dt*.11);
  else this.joy=Math.max(0,this.joy-dt*.2);
  // 손을 뗀 뒤에 남은 기분은 이미 나던 골골송을 줄이는 데만 쓴다. 배에서 손을 떼고 붙잡히기를 기다리는 동안도 뗀 것이다
  this.purr(petted&&!acts.hold&&!pet.parted);
 }
 /** 서랍만 보는 동안처럼 셈을 쉴 때. 나던 골골송이 이어지지 않게 거둔다 */
 rest(){this.ears.purr(0,false)}
 private purr(petted:boolean){this.ears.purr(Math.round(this.joy*4)/4,petted)}
}
