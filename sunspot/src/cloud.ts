// 카카오로 로그인해 기록을 계정에 맡기는 곳. 서버는 server/ 에 있다. 서버에 닿지 못해도 앱은 이 브라우저의 기록으로 그대로 돈다
import {hash} from './book';

/** 공개한 서버의 주소. 비어 있으면 로그인이 화면에 나오지 않는다 */
const SERVER='';
/** 쓸 서버. 이 컴퓨터에서 연 앱은 이 컴퓨터의 서버(npm --prefix server run dev)를 쓴다. 내려받아 연 파일에서는 로그인할 수 없다 */
export const address=({protocol,hostname}:Pick<Location,'protocol'|'hostname'>,open=SERVER)=>['localhost','127.0.0.1'].includes(hostname)?'http://'+hostname+':8787':protocol==='https:'?open:'';

/** 로그인한 계정. tag 는 계정을 가리는 이름표, name 은 서버가 지어 준 별명이다. token 이 없으면 다시 로그인해야 한다 */
export interface Who{tag:string;name:string;token?:string}
export const WHO='sunspot:who:v1';
const LOGIN='sunspot:login:v1';
type Box=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const parse=(s:string|null)=>{try{return JSON.parse(s??'null')}catch{return null}};
/** 지금 로그인한 계정 */
export function who(box:()=>Box):Who|null{
 let w:Who|null=null;try{w=parse(box().getItem(WHO))}catch{}
 return w&&typeof w.tag==='string'&&/^[\w-]{8,64}$/.test(w.tag)&&typeof w.name==='string'?{tag:w.tag,name:w.name,...typeof w.token==='string'&&{token:w.token}}:null
}
/** 계정마다 장부를 따로 적는 자리. 로그인하지 않았으면 처음부터 쓰던 자리다. 한 기기를 여럿이 써도 기록이 섞이지 않는다 */
export const shelf=(book:string,w:Who|null)=>w?book+':'+w.tag:book;

const text=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
/** 카카오로 가는 주소를 만든다. 비밀은 이 브라우저에 두고 해시만 보내, 돌아왔을 때 같은 브라우저인지 서버가 알게 한다 */
export async function depart(server:string,back:string,box:Box,now:number){
 const verifier=text(crypto.getRandomValues(new Uint8Array(32))),challenge=text(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 box.setItem(LOGIN,JSON.stringify({verifier,at:now}));
 return server+'/login?'+new URLSearchParams({challenge,back})
}
/** 카카오에서 돌아온 주소(# 뒤)를 읽어 로그인을 마친다. 돌아온 것이 아니면 null, 하지 못했으면 까닭 */
export async function arrive(server:string,mark:string,box:Box,now:number,call:typeof fetch):Promise<Who|string|null>{
 const p=new URLSearchParams(mark.replace(/^#/,'')),code=p.get('login'),bad=p.get('login-error');if(!code&&!bad)return null;
 const kept=parse(box.getItem(LOGIN));box.removeItem(LOGIN);
 if(bad)return bad==='denied'?'카카오 로그인을 그만두었어요':'카카오로 로그인하지 못했어요. 잠시 뒤에 다시 해 주세요';
 if(typeof kept?.verifier!=='string'||!(now-kept.at<900000))return '로그인을 시작한 브라우저에서 이어서 해 주세요';
 try{
  const r=await call(server+'/token',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,verifier:kept.verifier})});
  if(!r.ok)return '로그인 시간이 지났어요. 다시 해 주세요';const {token,tag,name}=await r.json();return {token,tag,name}
 }catch{return '서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요'}
}

/** 앱이 맡기고 돌려받는 것. share 는 맡길 장부, plain 은 받은 장부를 같은 꼴로 고친 글, join 은 받은 장부를 합치는 일이다 */
export interface Goods{share():string;plain(book:string):string;join(book:string):void;look():string;wear(look:string):void}
/** saved 는 모두 맡겼다, busy 는 맡기는 중, away 는 서버에 닿지 못했다, out 은 다시 로그인해야 한다 */
export type Mood='busy'|'saved'|'away'|'out';
/**
 * 기록을 계정과 맞춘다. 서버는 맡은 글에 번호(rev)만 매기고, 합치는 일은 여러 창을 합칠 때와 같은 셈으로 앱이 한다.
 * 창을 열면 먼저 서버의 것을 모두 받아 합친 뒤에만 올린다. 그래서 이 브라우저의 기록이 지워졌어도 계정의 기록을 빈 것으로 덮지 않는다
 */
export class Cloud{
 mood:Mood='busy';
 /** 이 창이 합친 서버의 번호와 그때의 장부. -1 이면 아직 받지 않았다 */
 private rev=-1;private sent=0;
 private going:Promise<boolean>|null=null;private again=false;
 constructor(private server:string,private me:Who,private box:()=>Box,private goods:Goods,private call:typeof fetch,private told:()=>void=()=>{}){}
 private get key(){return 'sunspot:worn:v1:'+this.me.tag}
 /** 마지막으로 계정과 맞춘 모습. 이 뒤로 달라진 쪽이 새로 고른 것이다 */
 private get worn(){try{return this.box().getItem(this.key)}catch{return null}}
 private set worn(v:string|null){try{if(v)this.box().setItem(this.key,v)}catch{}}
 /** 이 기기에 적어 둔 것을 지운다 */
 forget(){try{this.box().removeItem(this.key)}catch{}}
 private feel(m:Mood){if(m!==this.mood){this.mood=m;this.told()}}
 ask(method:string,path:string,body?:object){
  return this.call(this.server+path,{method,headers:{authorization:'Bearer '+this.me.token,...body&&{'content-type':'application/json'}},...body&&{body:JSON.stringify(body)},signal:AbortSignal.timeout(20000)})
 }
 /** 계정과 맞춘다. 맞추는 사이에 또 부르면 끝난 뒤 한 번 더 한다. 모두 맡겼으면 true */
 sync():Promise<boolean>{
  if(this.going){this.again=true;return this.going}
  return this.going=(async()=>{
   try{let ok;do{this.again=false;ok=await this.pass()}while(ok&&this.again);return ok}
   catch{this.feel('away');return false}
   finally{this.going=null}
  })()
 }
 /** 받은 것을 합친다. 모습은 이 기기에서 새로 고른 것이 없을 때만 계정의 것을 입는다 */
 private take({rev,book,look}:{rev:number,book?:string,look?:string}){
  if(book!==undefined){
   if(book)this.goods.join(book);this.sent=hash(this.goods.plain(book));
   if(look){const {worn}=this;if(look!==worn&&(!worn||this.goods.look()===worn))this.goods.wear(look);this.worn=look}
  }
  this.rev=rev
 }
 private async pass(){
  if(!this.me.token){this.feel('out');return false}
  this.feel('busy');
  let r=await this.ask('GET','/save'+(this.rev<0?'':'?rev='+this.rev));
  for(let i=0;i<6;i++){
   if(r.status===401){this.feel('out');return false}
   if(!r.ok&&r.status!==409)break;
   this.take(await r.json());
   const book=this.goods.share(),look=this.goods.look(),now=hash(book);
   if(now===this.sent&&look===this.worn){this.feel('saved');return true}
   r=await this.ask('PUT','/save',{rev:this.rev,book,look});
   if(r.ok){this.rev=(await r.json()).rev;this.sent=now;this.worn=look;this.feel('saved');return true}
  }
  this.feel('away');return false
 }
}
