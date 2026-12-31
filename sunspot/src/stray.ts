// 집중하는 동안 이 기기 안에서 놀러 오는 고양이. 다른 사람과 이어진 것이 아니므로 사람의 별명을 붙이지 않고 털의 이름으로 부른다
import {BUILDS,COATS,write} from './cat/looks';
import type {Near} from './crowd';
const MIN=60000;
/** 집중을 시작하고 처음 올 때까지, 머무는 동안, 다음 고양이가 올 때까지(ms). 그 사이에서 무작위로 고른다 */
const FIRST=[20000,90000],STAY=[4*MIN,9*MIN],GAP=[MIN,4*MIN];
export class Stray{
 cat:Near|null=null;private turn=0;private count=0;private last='';
 /** mine 은 내 고양이의 털. 똑같은 고양이가 나란히 앉지 않게 한다 */
 constructor(private mine:()=>string,private told:()=>void,private dice=Math.random){}
 private among([a,b]:number[]){return a+(b-a)*this.dice()}
 private pick<T>(l:readonly T[]){return l[Math.min(l.length-1,Math.floor(this.dice()*l.length))]}
 /** 때때로 부른다. on 은 지금 놀러 와도 되는지, now 는 되돌아가지 않는 시계(ms) */
 tick(on:boolean,now:number){
  if(!on){this.turn=0;if(this.cat){this.cat=null;this.told()}return}
  if(!this.turn){this.turn=now+this.among(FIRST);return}
  if(now<this.turn)return;
  if(this.cat){this.cat=null;this.turn=now+this.among(GAP)}
  else{
   const mine=this.mine(),coat=this.pick(COATS.filter(c=>c.id!==mine&&c.id!==this.last));this.last=coat.id;
   this.cat={id:'stray-'+ ++this.count,name:coat.name,look:write({coat:coat.id,build:this.pick(BUILDS).id})};this.turn=now+this.among(STAY)
  }
  this.told()
 }
}
/** 놀러 온 고양이와 함께라는 말. 받침이 있으면 '과'를 붙인다 */
export const beside=(name:string)=>'놀러 온 '+name+((name.charCodeAt(name.length-1)-0xac00)%28?'과':'와')+' 함께';
