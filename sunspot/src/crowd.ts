// 지금 함께 집중하는 사람들. 집중하는 동안에만 서버와 이어 두고, 이어져 있는 것이 곧 집중하는 중이라는 뜻이다
/** 함께 집중하는 고양이. id 는 이어질 때마다 달라진다 */
export interface Near{id:string;name:string;look:string}
/** 소식을 보내는 사이와, 답이 없으면 끊긴 것으로 보는 때(ms) */
const BEAT=40000,DEAD=100000;
export class Crowd{
 total=0;near:Near[]=[];
 private ws?:WebSocket;private now=0;private beat=0;private heard=0;private retry=0;private misses=0;
 /** token 이 없으면 잇지 않는다 */
 constructor(private server:string,private token:()=>string|undefined,private told:()=>void,private Socket=globalThis.WebSocket,private dice=Math.random){}
 /** 때때로 부른다. on 은 지금 함께하고 싶은지, now 는 되돌아가지 않는 시계(ms) */
 tick(on:boolean,now:number){
  this.now=now;const token=on?this.token():undefined;
  if(!token){this.misses=this.retry=0;if(this.ws)this.close();return}
  if(!this.ws){if(now>=this.retry)this.open(token,now);return}
  if(now-this.heard>DEAD){this.close();this.wait();return}
  if(this.ws.readyState===1&&now-this.beat>=BEAT){this.beat=now;this.ws.send('ping')}
 }
 /** 모습을 바꾼 뒤처럼, 새 모습으로 다시 앉는다 */
 again(){if(this.ws){this.close();this.retry=0}}
 private clear(){const some=this.total||this.near.length;this.total=0;this.near=[];if(some)this.told()}
 private close(){const {ws}=this;this.ws=undefined;ws?.close();this.clear()}
 /** 끊길수록 뜸하게 다시 잇는다. 서버가 돌아왔을 때 모두가 한꺼번에 몰리지 않게 저마다 다르게 쉰다 */
 private wait(){this.retry=this.now+Math.min(120000,4000*2**this.misses++)*(.5+this.dice()/2)}
 private open(token:string,now:number){
  let ws:WebSocket;try{ws=new this.Socket(this.server.replace(/^http/,'ws')+'/live',['sunspot',token])}catch{this.wait();return}
  this.ws=ws;this.heard=this.beat=now;
  ws.onmessage=e=>{
   if(ws!==this.ws)return;this.heard=this.now;if(e.data==='pong')return;
   let l:any;try{l=JSON.parse(e.data)}catch{return}
   if(!Number.isInteger(l?.total)||!Array.isArray(l.near))return;
   this.misses=0;this.total=l.total;this.near=l.near.filter((n:Near)=>typeof n?.id==='string'&&typeof n.name==='string'&&typeof n.look==='string');this.told()
  };
  ws.onclose=()=>{if(ws!==this.ws)return;this.ws=undefined;this.wait();this.clear()}
 }
}
