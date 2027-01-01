import {DurableObject} from 'cloudflare:workers';

/** 한 곳에 함께 앉는 가장 많은 사람과, 한 사람에게 알려 주는 다른 고양이 수 */
export const SEATS=30;
const NEAR=5;
/** 소식(ping)이 이만큼 끊기면 떠난 것으로 본다. 앱은 40초마다 보낸다 */
const SILENT=150_000;
/** who 는 앱이 집중을 시작할 때마다 새로 뽑는 번호다. 한 사람의 여러 창을 하나로 치는 데만 쓰고 밖으로 내보내지 않는다. id 는 연결할 때마다 새로 지어, 같은 사람을 오래 쫓을 수 없다 */
interface Seat{who:string;id:string;look:string;at:number}

/** 지금 집중하고 있는 사람들이 모인 곳. 이어져 있으면 집중하는 중이다. 연결에 적어 둔 것(attachment)만 쓰므로 잠들었다 깨어도 그대로다 */
export class Hall extends DurableObject<Env>{
 constructor(ctx:DurableObjectState,env:Env){
  super(ctx,env);
  // 잠든 채로 답한다
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
 }
 async fetch(request:Request):Promise<Response>{
  const who=request.headers.get('x-who')??'',look=request.headers.get('x-look')??'';
  const seats=this.seats();
  // 이미 이 곳에 있는 사람의 다른 창은 자리를 더 차지하지 않는다
  if(!seats.some(([,s])=>s.who===who)&&new Set(seats.map(([,s])=>s.who)).size>=SEATS)return new Response(null,{status:503});
  const {0:client,1:server}=new WebSocketPair();
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({who,id:crypto.randomUUID(),look,at:Date.now()} satisfies Seat);
  this.tell();
  if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+SILENT);
  return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':'sunspot'}});
 }
 /** 앱은 ping 말고는 아무것도 보내지 않는다 */
 webSocketMessage(ws:WebSocket){ws.close(1008,'말은 받지 않는다');this.tell(ws)}
 webSocketClose(ws:WebSocket,code:number,reason:string){
  try{if(code>=1000&&code<5000&&![1004,1005,1006,1015].includes(code))ws.close(code,reason);else ws.close()}catch{}
  this.tell(ws)
 }
 webSocketError(ws:WebSocket){this.tell(ws)}
 /** 인사 없이 끊긴 사람을 치운다 */
 async alarm(){
  const now=Date.now();let gone=false;
  for(const [ws,s] of this.seats())if(now-(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime()??s.at)>SILENT){gone=true;ws.close(1001,'소식이 끊겼다')}
  if(gone)this.tell();
  if(this.seats().length)await this.ctx.storage.setAlarm(now+SILENT);
 }
 private seats(but?:WebSocket):[WebSocket,Seat][]{
  return this.ctx.getWebSockets().flatMap(ws=>{const s=ws===but||ws.readyState!==WebSocket.OPEN?null:ws.deserializeAttachment() as Seat|null;return s?[[ws,s] as [WebSocket,Seat]]:[]}).sort((a,b)=>a[1].at-b[1].at);
 }
 /** 모두에게 자기 말고 누가 있는지 알린다. 한 사람이 창을 여럿 열었으면 먼저 연 것 하나로 친다 */
 private tell(but?:WebSocket){
  const seats=this.seats(but),people=new Map<string,Seat>();for(const [,s] of seats)if(!people.has(s.who))people.set(s.who,s);
  for(const [ws,me] of seats){
   const others=[...people.values()].filter(s=>s.who!==me.who);
   // 뒤에 온 사람부터 알리면 모두가 같은 사람만 보게 된다. 자기 다음에 온 사람부터 돌아가며 고른다
   const from=others.findIndex(s=>s.at>(people.get(me.who)?.at??me.at)),turn=from<0?others:[...others.slice(from),...others.slice(0,from)];
   try{ws.send(JSON.stringify({total:others.length,near:turn.slice(0,NEAR).map(({id,look})=>({id,look}))}))}catch{}
  }
 }
}
