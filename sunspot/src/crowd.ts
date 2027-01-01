// 지금 함께 집중하는 사람들. 로그인하지 않고, 집중마다 새로 뽑는 번호와 고양이 모습만 보낸다. 집중하는 동안에만 서버와 이어 두고, 이어져 있는 것이 곧 집중하는 중이라는 뜻이다
import {COATS,parse} from './cat/looks';
/** 공개한 서버의 주소. 비어 있으면 혼자 놀러 오는 고양이만 온다 */
export const HALL='https://cat-room.sunspot-server.workers.dev';
/** 놀러 온 고양이. name 은 털의 이름이고, id 는 이어질 때마다 달라진다 */
export interface Near{id:string;name:string;look:string}
/** 소식을 보내는 사이와, 답이 없으면 끊긴 것으로 보는 때(ms) */
const BEAT=40000,DEAD=100000;
export class Crowd{
 total=0;near:Near[]=[];
 private ws?:WebSocket;private sat='';private now=0;private beat=0;private heard=0;private retry=0;private misses=0;
 /** seat 은 이번 집중의 번호와 내 고양이의 모습. 없으면 잇지 않고, 바뀌면 새로 앉는다 */
 constructor(private server:string,private seat:()=>{who:string,look:string}|undefined,private told:()=>void,private Socket=globalThis.WebSocket,private dice=Math.random){}
 /** 때때로 부른다. on 은 지금 함께하고 싶은지, now 는 되돌아가지 않는 시계(ms) */
 tick(on:boolean,now:number){
  this.now=now;const s=on&&this.server?this.seat():undefined,seat=s?new URLSearchParams({...s}).toString():'';
  if(!seat){this.misses=this.retry=0;if(this.ws)this.close();return}
  if(this.ws&&seat!==this.sat)this.close();
  if(!this.ws){if(now>=this.retry)this.open(seat,now);return}
  if(now-this.heard>DEAD){this.close();this.wait();return}
  if(this.ws.readyState===1&&now-this.beat>=BEAT){this.beat=now;this.ws.send('ping')}
 }
 private clear(){const some=this.total||this.near.length;this.total=0;this.near=[];if(some)this.told()}
 private close(){const {ws}=this;this.ws=undefined;ws?.close();this.clear()}
 /** 끊길수록 뜸하게 다시 잇는다. 서버가 돌아왔을 때 모두가 한꺼번에 몰리지 않게 저마다 다르게 쉰다 */
 private wait(){this.retry=this.now+Math.min(120000,4000*2**this.misses++)*(.5+this.dice()/2)}
 private open(seat:string,now:number){
  let ws:WebSocket;try{ws=new this.Socket(this.server.replace(/^http/,'ws')+'/live?'+seat,['sunspot'])}catch{this.wait();return}
  this.ws=ws;this.sat=seat;this.heard=this.beat=now;
  ws.onmessage=e=>{
   if(ws!==this.ws)return;this.heard=this.now;if(e.data==='pong')return;
   let l:any;try{l=JSON.parse(e.data)}catch{return}
   if(!Number.isInteger(l?.total)||!Array.isArray(l.near))return;
   this.misses=0;this.total=l.total;this.near=l.near.filter((n:Near)=>typeof n?.id==='string'&&typeof n.look==='string').map(({id,look}:Near)=>({id,look,name:COATS.find(c=>c.id===parse(look).coat)!.name}));this.told()
  };
  ws.onclose=()=>{if(ws!==this.ws)return;this.ws=undefined;this.wait();this.clear()}
 }
}
/** 받침이 있으면 '과', 없으면 '와' */
export const along=(name:string)=>name+((name.charCodeAt(name.length-1)-0xac00)%28?'과':'와')+' 함께';
/** 정말로 지금 집중하고 있는 사람의 고양이와 함께라는 말. total 은 나 말고 집중하는 사람 수 */
export const amid=(name:string,total:number)=>'누군가의 '+along(total>1?name+' 외 '+(total-1)+'마리':name);
