import type {Cat} from './cat';
import type {Acts} from './acts';
import type {Petting} from './petting';
import type {Room} from '../world/room';
import type {Sound} from '../voice';

/**
 * 호두가 내는 소리를 듣는 쪽. touched 는 쓰다듬는 손 때문에 난 소리인지, long 은 하품의 길이(초)다.
 * sound 의 null 은 하던 하품을 그만뒀다는 뜻, purr 는 골골거리는 정도(0~1), place 는 화면에서의 자리(-1~1)와 가까운 정도(0~1)다
 */
/** hears 는 지금 소리를 낼 수 있는지다. 소리를 껐는데 입만 벙긋하지 않게 한다 */
export interface Ears{hears(touched:boolean):boolean;sound(name:Sound|null,touched:boolean,loud?:number,long?:number):void;purr(k:number):void;place(x:number,near:number):void}

/** 오래 떨어져 있다가 만지면 반갑게 운다 (초) */
const MISSED=25;
/** 다음에 야옹할 때까지 (초). 쓰다듬는 동안에는 조금 더 자주 운다 */
const pause=(pet:boolean)=>pet?12+Math.random()*18:45+Math.random()*60;

/** 움직임을 지켜보다가 소리가 날 때를 알린다. 매 칸 자세를 다 만든 뒤에 부른다 */
export class Noises{
 private planted:boolean[];private rest='';private seen=false;
 private clock=0;private touch=-MISSED;private next=20+Math.random()*25;
 /** 기분이 좋은 정도. 쓰다듬는 동안 차오르고 손을 떼면 천천히 줄어든다 */
 joy=0;
 constructor(private cat:Cat,private acts:Acts,private pet:Petting,private room:Room,private ears:Ears,private guest=false){
  this.planted=cat.legs.map(l=>l.planted);acts.onSound=(s,long)=>this.say(s,1,long);
 }
 /** 손길 때문에 난 소리인지. 손을 뗀 뒤에도 잠깐은 그렇게 본다 */
 private get touched(){return this.pet.on||!!this.acts.hold||this.clock-this.touch<2.5}
 private say(s:Sound|null,loud=1,long?:number){this.ears.sound(s,this.touched,loud,long)}
 /** 야옹. 자는 척하거나 다른 일을 하는 중이면 조금 뒤에 다시 해 본다 */
 private mew(){
  const {cat,acts,pet}=this;
  if(this.ears.hears(this.touched)&&!acts.hold&&(pet.on||(cat.eyeHold??0)<.5)&&acts.meow())this.next=this.clock+pause(pet.on);else this.next=this.clock+3;
 }
 update(dt:number,visible:boolean){
  const {cat,acts,pet}=this;this.clock+=dt;
  const back=visible&&!this.seen&&this.clock>1;this.seen=visible;
  cat.legs.forEach((l,i)=>{
   if(visible&&l.planted&&!this.planted[i]&&cat.isWalking)this.say(this.room.heightAt(l.pos.x,l.pos.z)<.03?'wood':'cloth',(l.front?1:.7)*(this.guest?.7:1));
   this.planted[i]=l.planted;
  });
  // 엉덩이를 붙이거나 엎드린 참
  const rest=cat.sit?.phase==='hold'?cat.sit.kind:'';
  if(visible&&rest&&rest!==this.rest&&this.clock>1)this.say('settle',.7);
  this.rest=rest;
  if(this.guest)return;
  if(back)this.say('trill');
  if(pet.on){
   // 오랜만에 만지면 "므르릉" 하고, 계속 쓰다듬으면 이따금 야옹한다
   if(this.clock-this.touch>MISSED&&!acts.hold&&visible)this.say('trill');
   if(this.clock-this.touch>.5)this.next=Math.min(this.next,this.clock+4+Math.random()*8);
   this.touch=this.clock;
  }
  if(visible&&this.clock>=this.next)this.mew();
  // 손을 붙잡고 노는 동안에는 골골거리지 않는다
  if(!visible||acts.hold)this.joy=Math.max(0,this.joy-dt*1.2);
  else if(pet.on)this.joy=Math.min(1,Math.max(.4,this.joy)+dt*.11);
  else this.joy=Math.max(0,this.joy-dt*.2);
  this.ears.purr(Math.round(this.joy*4)/4);
 }
}
