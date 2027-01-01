import {nickname} from './names';
export {Hall} from './hall';

const DAY=86_400_000;
/** 로그인을 마쳐야 하는 시간, 앱이 열쇠로 바꿔 가야 하는 시간, 쓰지 않은 기기를 내보내는 때 */
const LOGIN=600_000,SWAP=120_000,IDLE=180*DAY;
/** 저장할 수 있는 가장 긴 장부. D1 의 한 줄은 2MB 까지다 */
const LONG=1_500_000;
const HALLS=20;
/** 고양이 모습. 모르는 털이면 앱이 처음 모습으로 그린다 */
const LOOK=/^[a-z]{1,16},[a-z]{1,16}$/;

/** 앱에 돌려주는 잘못. code 를 보고 앱이 할 말을 고른다 */
class Wrong extends Error{constructor(public status:number,public code:string,public more:object={}){super(code)}}
const text=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const random=()=>text(crypto.getRandomValues(new Uint8Array(32)));
const sha=async(s:string)=>text(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const KEY=/^[\w-]{43}$/;
const loopback=(host:string)=>['localhost','127.0.0.1','[::1]'].includes(host);
/** 이 컴퓨터에서 시험하는 중인지. 설정이 잘못 올라가도 공개한 주소에서는 열리지 않게 주소도 함께 본다 */
const trying=(env:Env,url:URL)=>env.DEV_LOGIN==='1'&&loopback(url.hostname);

/** 앱의 주소인지. 로그인한 뒤에는 여기로만 돌려보낸다 */
function app(env:Env,url:URL,back:string|null){
 let to:URL;try{to=new URL(back??'')}catch{throw new Wrong(400,'back')}
 to.hash='';to.search='';
 if(env.APPS.split(',').some(a=>a.trim()===to.href)||trying(env,url)&&loopback(to.hostname))return to.href;
 throw new Wrong(400,'back')
}
const friendly=(env:Env,url:URL,origin:string|null)=>{
 if(!origin)return false;
 if(env.APPS.split(',').some(a=>new URL(a.trim()).origin===origin))return true;
 try{return trying(env,url)&&loopback(new URL(origin).hostname)}catch{return false}
};
async function heed(limit:RateLimit,key:string){if(!(await limit.limit({key})).success)throw new Wrong(429,'busy')}
const door=(request:Request,env:Env)=>heed(env.DOOR,request.headers.get('cf-connecting-ip')??'here');
async function body(request:Request):Promise<Record<string,unknown>>{
 const size=Number(request.headers.get('content-length')??NaN);
 // 길이를 밝히지 않은 것은 얼마나 길지 모르므로 받지 않는다. 한글은 한 글자가 3바이트다
 if(!(size<=LONG+10_000))throw new Wrong(413,'long');
 let v:unknown;try{v=await request.json()}catch{throw new Wrong(400,'json')}
 if(!v||typeof v!=='object')throw new Wrong(400,'json');return v as Record<string,unknown>
}

// ---- 로그인 ----
/** 카카오로 보낸다. challenge 는 앱이 쥐고 있는 비밀의 해시로, 나중에 같은 브라우저인지 확인한다 */
async function login(request:Request,env:Env,url:URL){
 await door(request,env);
 const back=app(env,url,url.searchParams.get('back')),challenge=url.searchParams.get('challenge')??'';if(!KEY.test(challenge))throw new Wrong(400,'challenge');
 const state=random(),now=Date.now();
 await env.DB.batch([
  env.DB.prepare('DELETE FROM ticket WHERE made<?').bind(now-LOGIN),
  env.DB.prepare('DELETE FROM session WHERE used<?').bind(now-IDLE),
  env.DB.prepare('INSERT INTO ticket(hash,challenge,back,made) VALUES(?,?,?,?)').bind(await sha(state),challenge,back,now)
 ]);
 if(!env.KAKAO_KEY){
  if(trying(env,url))return page(state);
  return Response.redirect(back+'#login-error=closed',302)
 }
 const to=new URL(env.KAKAO_AUTH+'/oauth/authorize');
 to.search=new URLSearchParams({response_type:'code',client_id:env.KAKAO_KEY,redirect_uri:url.origin+'/login/kakao',state}).toString();
 return Response.redirect(to.href,302)
}
/** 카카오 키가 없을 때 이 컴퓨터에서만 보이는 시험 로그인 */
const page=(state:string)=>new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>시험 로그인</title><body style="font:16px/1.6 sans-serif;max-width:360px;margin:15vh auto;padding:0 24px"><h1 style="font-size:20px">시험 로그인</h1><p>카카오 키를 넣기 전에 이 컴퓨터에서만 보이는 화면이에요. 누구로 들어갈까요?</p>${[1,2,3].map(n=>`<p><a href="/login/try?state=${state}&amp;who=${n}">시험 사용자 ${n}</a></p>`).join('')}`,{headers:{'content-type':'text/html;charset=utf-8','content-security-policy':"default-src 'none';style-src 'unsafe-inline'",'cache-control':'no-store','referrer-policy':'no-referrer'}});
/** 카카오에 다녀온 표를 한 번만 쓴다 */
async function ticket(env:Env,secret:string|null,account:boolean){
 const now=Date.now(),t=secret&&KEY.test(secret)?await env.DB.prepare(`DELETE FROM ticket WHERE hash=? AND account IS ${account?'NOT ':''}NULL RETURNING challenge,back,account,made`).bind(await sha(secret)).first<{challenge:string,back:string,account:number|null,made:number}>():null;
 return t&&now-t.made<(account?SWAP:LOGIN)?t:null
}
/** 계정을 찾거나 만들고, 앱이 열쇠로 바꿔 갈 표를 들려 돌려보낸다. 주소의 # 뒤는 서버로 가지 않는다 */
async function enter(env:Env,kakao:string,{challenge,back}:{challenge:string,back:string}){
 const now=Date.now(),code=random();
 await env.DB.batch([
  env.DB.prepare('INSERT INTO account(kakao,tag,name,made) VALUES(?,?,?,?) ON CONFLICT(kakao) DO NOTHING').bind(kakao,crypto.randomUUID(),nickname(),now),
  env.DB.prepare('INSERT INTO save(account,at) SELECT id,? FROM account WHERE kakao=? ON CONFLICT(account) DO NOTHING').bind(now,kakao),
  env.DB.prepare('INSERT INTO ticket(hash,challenge,back,account,made) SELECT ?,?,?,id,? FROM account WHERE kakao=?').bind(await sha(code),challenge,back,now,kakao)
 ]);
 return Response.redirect(back+'#login='+code,302)
}
async function kakao(request:Request,env:Env,url:URL){
 await door(request,env);
 const t=await ticket(env,url.searchParams.get('state'),false);if(!t)throw new Wrong(400,'state');
 const code=url.searchParams.get('code');
 if(!code)return Response.redirect(t.back+'#login-error='+(url.searchParams.get('error')==='access_denied'?'denied':'kakao'),302);
 try{return await enter(env,await member(env,code,url.origin+'/login/kakao'),t)}
 catch(e){console.error(JSON.stringify({what:'kakao',why:String(e)}));return Response.redirect(t.back+'#login-error=kakao',302)}
}
/** 카카오 회원번호를 묻는다. 받은 토큰은 여기서만 쓰고 적어 두지 않는다 */
async function member(env:Env,code:string,redirect_uri:string){
 const form=new URLSearchParams({grant_type:'authorization_code',client_id:env.KAKAO_KEY,redirect_uri,code});if(env.KAKAO_SECRET)form.set('client_secret',env.KAKAO_SECRET);
 const got=await fetch(env.KAKAO_AUTH+'/oauth/token',{method:'POST',body:form,signal:AbortSignal.timeout(8000)});
 const token=await got.json<{access_token?:string,error_code?:string}>();if(!got.ok||!token.access_token)throw Error('token '+got.status+' '+(token.error_code??''));
 const who=await fetch(env.KAKAO_API+'/v1/user/access_token_info',{headers:{authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000)});
 const {id}=await who.json<{id?:number}>();if(!who.ok||!Number.isSafeInteger(id))throw Error('member '+who.status);return String(id)
}
/** 앱이 표와 비밀을 내고 열쇠를 받는다 */
async function swap(request:Request,env:Env){
 await door(request,env);
 const {code,verifier}=await body(request),t=await ticket(env,typeof code==='string'?code:null,true);
 if(!t||typeof verifier!=='string'||await sha(verifier)!==t.challenge)throw new Wrong(400,'code');
 const token=random(),a=await env.DB.prepare('SELECT tag,name FROM account WHERE id=?').bind(t.account).first<{tag:string,name:string}>();if(!a)throw new Wrong(400,'code');
 await env.DB.prepare('INSERT INTO session(hash,account,used) VALUES(?,?,?)').bind(await sha(token),t.account,Date.now()).run();
 return Response.json({token,...a})
}
interface Me{account:number;hash:string}
/** 열쇠의 주인. 하루에 한 번만 쓴 때를 고쳐 적는다 */
async function me(env:Env,token:string|undefined):Promise<Me>{
 const now=Date.now(),hash=token&&KEY.test(token)?await sha(token):'',s=hash?await env.DB.prepare('SELECT account,used FROM session WHERE hash=?').bind(hash).first<{account:number,used:number}>():null;
 if(!s||now-s.used>IDLE)throw new Wrong(401,'login');
 if(now-s.used>DAY)await env.DB.prepare('UPDATE session SET used=? WHERE hash=?').bind(now,hash).run();
 await heed(env.DESK,String(s.account));return {account:s.account,hash}
}
async function leave(env:Env,{hash}:Me){await env.DB.prepare('DELETE FROM session WHERE hash=?').bind(hash).run();return Response.json({})}
/** 계정과 기록을 모두 지운다. 딸린 줄은 ON DELETE CASCADE 로 함께 지워진다 */
async function forget(env:Env,{account}:Me){
 const gone=await env.DB.prepare('DELETE FROM account WHERE id=? RETURNING kakao').bind(account).first<{kakao:string}>();
 if(gone&&env.KAKAO_ADMIN&&!gone.kakao.startsWith('try-')){
  const r=await fetch(env.KAKAO_API+'/v1/user/unlink',{method:'POST',headers:{authorization:'KakaoAK '+env.KAKAO_ADMIN},body:new URLSearchParams({target_id_type:'user_id',target_id:gone.kakao}),signal:AbortSignal.timeout(8000)}).catch(()=>null);
  if(!r?.ok)console.error(JSON.stringify({what:'unlink',status:r?.status??0}))
 }
 return Response.json({})
}

const bytes=(s:string)=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const part=(s:string)=>JSON.parse(new TextDecoder().decode(bytes(s))) as Record<string,unknown>;
/** 카카오의 공개 키. 자주 물으면 막히므로 들고 있다가, 모르는 번호가 오면 1분에 한 번까지만 다시 묻는다 */
let ring={at:0,keys:new Map<string,CryptoKey>()};
async function signer(env:Env,kid:string){
 const age=Date.now()-ring.at;
 if(age>DAY||!ring.keys.has(kid)&&age>60_000){
  const r=await fetch(env.KAKAO_AUTH+'/.well-known/jwks.json',{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('jwks '+r.status);
  const {keys}=await r.json<{keys:(JsonWebKey&{kid:string})[]}>(),next=new Map<string,CryptoKey>();
  for(const k of keys)if(k.kty==='RSA')next.set(k.kid,await crypto.subtle.importKey('jwk',{kty:k.kty,n:k.n,e:k.e},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
  ring={at:Date.now(),keys:next}
 }
 return ring.keys.get(kid)
}
const UNLINKED='https://schemas.openid.net/secevent/oauth/event-type/user-unlinked';
/** 카카오의 계정 상태 변경 알림(SET). 카카오가 서명한 것만 믿고, 연결을 끊은 사람의 것을 지운다. 지우지 못하면 500 을 주어 카카오가 다시 보내게 한다 */
async function told(request:Request,env:Env){
 const no=(err:string)=>Response.json({err,description:err},{status:400});
 if(!(Number(request.headers.get('content-length')??NaN)<=10_000))return no('invalid_request');
 const [head,load,sign,...rest]=(await request.text()).trim().split('.');
 let h,p,s;try{if(!sign||rest.length)throw 0;h=part(head);p=part(load);s=bytes(sign)}catch{return no('invalid_request')}
 if(p.iss!=='https://kauth.kakao.com')return no('invalid_issuer');
 if(!env.KAKAO_KEY||p.aud!==env.KAKAO_KEY)return no('invalid_audience');
 const key=h.alg==='RS256'&&typeof h.kid==='string'?await signer(env,h.kid):undefined;
 if(!key||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,s,new TextEncoder().encode(head+'.'+load)))return no('invalid_key');
 const when=Number(p.toe??p.iat);
 // 늦게 다시 온 알림이 그 뒤에 새로 만든 계정을 지우지 않게, 끊은 때보다 먼저 만든 것만 지운다
 if(p.events&&typeof p.events==='object'&&UNLINKED in p.events&&typeof p.sub==='string'&&when>0)await env.DB.prepare('DELETE FROM account WHERE kakao=? AND made<?').bind(p.sub,(when+1)*1000).run();
 return new Response(null,{status:202})
}

// ---- 기록 ----
type Save={rev:number,book:string,look:string};
const read=(env:Env,account:number)=>env.DB.prepare('SELECT rev,book,look FROM save WHERE account=?').bind(account).first<Save>();
/** 앱이 아는 것(rev)과 같으면 번호만 준다 */
async function load(env:Env,{account}:Me,url:URL){
 const s=await read(env,account);if(!s)throw new Wrong(401,'login');
 return Response.json(url.searchParams.get('rev')===String(s.rev)?{rev:s.rev}:s)
}
/** 앱이 본 것(rev) 위에만 적는다. 그사이 다른 기기가 적었으면 그것을 돌려주고, 앱이 합쳐서 다시 보낸다 */
async function store(request:Request,env:Env,{account}:Me){
 const {rev,book,look}=await body(request);
 if(!Number.isSafeInteger(rev)||typeof book!=='string'||book[0]!=='{'||typeof look!=='string'||!LOOK.test(look))throw new Wrong(400,'save');
 if(book.length>LONG)throw new Wrong(413,'long');
 const done=await env.DB.prepare('UPDATE save SET rev=rev+1,book=?,look=?,at=? WHERE account=? AND rev=? RETURNING rev').bind(book,look,Date.now(),account,rev).first<{rev:number}>();
 if(done)return Response.json(done);
 const now=await read(env,account);if(!now)throw new Wrong(401,'login');throw new Wrong(409,'behind',now)
}

// ---- 함께 집중하기 ----
/** 로그인하지 않는다. 받는 것은 집중마다 새로 뽑는 번호와 고양이 모습뿐이고, 어디에도 적어 두지 않는다. 이어진 동안에만 연결에 붙어 있다 */
async function live(request:Request,env:Env,url:URL){
 if(request.headers.get('upgrade')?.toLowerCase()!=='websocket')throw new Wrong(426,'upgrade');
 if(!friendly(env,url,request.headers.get('origin')))throw new Wrong(403,'origin');
 if(request.headers.get('sec-websocket-protocol')!=='sunspot')throw new Wrong(400,'protocol');
 const who=url.searchParams.get('who')??'',look=url.searchParams.get('look')??'';
 if(!/^[a-z0-9]{6,16}$/.test(who)||!LOOK.test(look))throw new Wrong(400,'seat');
 await door(request,env);
 const headers={upgrade:'websocket','x-who':who,'x-look':look};
 // 앞에서부터 빈자리가 있는 곳에 앉힌다. 사람이 적을 때 흩어지지 않는다
 for(let i=0;i<HALLS;i++){const r=await env.HALL.getByName('hall-'+i).fetch('https://hall/',{headers});if(r.status!==503)return r}
 throw new Wrong(503,'full')
}

async function route(request:Request,env:Env,url:URL):Promise<Response>{
 const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
 switch(request.method+' '+url.pathname){
  case 'GET /login':return login(request,env,url);
  case 'GET /login/kakao':return kakao(request,env,url);
  case 'GET /login/try':{
   const who=url.searchParams.get('who')??'';if(!trying(env,url)||env.KAKAO_KEY||!/^\d$/.test(who))break;
   const t=await ticket(env,url.searchParams.get('state'),false);if(!t)throw new Wrong(400,'state');return enter(env,'try-'+who,t)
  }
  case 'POST /token':return swap(request,env);
  case 'GET /save':return load(env,await me(env,token),url);
  case 'PUT /save':return store(request,env,await me(env,token));
  case 'POST /logout':return leave(env,await me(env,token));
  case 'DELETE /account':return forget(env,await me(env,token));
  case 'POST /kakao':return told(request,env);
  case 'GET /live':return live(request,env,url);
 }
 throw new Wrong(404,'none')
}
export default {
 async fetch(request,env){
  const url=new URL(request.url),origin=request.headers.get('origin'),known=friendly(env,url,origin);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:known?{'access-control-allow-origin':origin!,'access-control-allow-methods':'GET,PUT,POST,DELETE','access-control-allow-headers':'authorization,content-type','access-control-max-age':'86400',vary:'origin'}:{}});
  let r:Response;
  try{r=await route(request,env,url)}
  catch(e){
   if(!(e instanceof Wrong)){console.error(JSON.stringify({what:'broken',path:url.pathname,why:String(e)}));e=new Wrong(500,'broken')}
   const {status,code,more}=e as Wrong;r=Response.json({error:code,...more},{status})
  }
  if(r.webSocket)return r;
  r=new Response(r.body,r);r.headers.set('cache-control','no-store');r.headers.set('referrer-policy','no-referrer');
  if(known){r.headers.set('access-control-allow-origin',origin!);r.headers.append('vary','origin')}
  return r
 }
} satisfies ExportedHandler<Env>;
