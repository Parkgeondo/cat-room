import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {createTestHarness} from 'wrangler';

// 시험 도구는 https 로 불러도 서버에 http 로 전한다
const APP='https://parkgeondo.github.io/cat-room/',ORIGIN='https://parkgeondo.github.io',HOST='http://cat-room.example';
/** 가짜 카카오. 코드 'user-7' 이면 회원번호 7 을 준다 */
const asked=[],{publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const fake=createServer((q,s)=>{
 let b='';q.on('data',d=>b+=d).on('end',()=>{
  const form=new URLSearchParams(b);asked.push({url:q.url,form,auth:q.headers.authorization});s.setHeader('content-type','application/json');
  if(q.url==='/oauth/token'){const n=form.get('code');if(!n.startsWith('user-')){s.statusCode=400;return s.end('{"error":"invalid_grant","error_code":"KOE320"}')}return s.end(JSON.stringify({access_token:'at-'+n.slice(5)}))}
  if(q.url==='/v1/user/access_token_info')return s.end(JSON.stringify({id:Number(q.headers.authorization.slice(10)),expires_in:100}));
  if(q.url==='/.well-known/jwks.json')return s.end(JSON.stringify({keys:[{...publicKey.export({format:'jwk'}),kid:'k1',alg:'RS256',use:'sig'}]}));
  if(q.url==='/v1/user/unlink')return s.end(JSON.stringify({id:Number(form.get('target_id'))}));
  s.statusCode=404;s.end('{}')
 })
});
let real,trial,worker;
before(async()=>{
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));const at='http://127.0.0.1:'+fake.address().port;
 const make=(vars,secrets)=>createTestHarness({workers:[{configPath:'./wrangler.jsonc',vars:{KAKAO_AUTH:at,KAKAO_API:at,...vars},secrets}]});
 real=make({DEV_LOGIN:'1'},{KAKAO_KEY:'key',KAKAO_SECRET:'secret',KAKAO_ADMIN:'admin'});
 trial=make({},{DEV_LOGIN:'1',KAKAO_KEY:'',KAKAO_SECRET:'',KAKAO_ADMIN:''});
 await Promise.all([real.listen(),trial.listen()]);
 worker=real.getWorker();await Promise.all([worker.applyD1Migrations('DB'),trial.getWorker().applyD1Migrations('DB')]);
});
after(async()=>{await Promise.all([real.close(),trial.close()]);fake.close()});

let ip=0;
/** 사람마다 다른 주소에서 온 것으로 해서 횟수 제한에 걸리지 않게 한다 */
const call=(path,o={},s=real)=>s.fetch(path.startsWith('http')?path:HOST+path,{redirect:'manual',...o,headers:{origin:ORIGIN,'cf-connecting-ip':'10.0.0.'+(++ip),...o.headers}});
const pair=()=>{const verifier=randomBytes(32).toString('base64url');return {verifier,challenge:createHash('sha256').update(verifier).digest('base64url')}};
const begin=(challenge,back=APP)=>call('/login?'+new URLSearchParams({challenge,back}));
const swap=(code,verifier)=>call('/token',{method:'POST',body:JSON.stringify({code,verifier})});
async function code(n,challenge){
 const go=await begin(challenge),to=new URL(go.headers.get('location'));
 const back=await call('/login/kakao?'+new URLSearchParams({code:'user-'+n,state:to.searchParams.get('state')}));
 return {to,back:back.headers.get('location'),code:back.headers.get('location').split('#login=')[1]}
}
async function join(n){const {verifier,challenge}=pair();const r=await swap((await code(n,challenge)).code,verifier);assert.equal(r.status,200);return r.json()}
const as=(token,path,o={})=>call(path,{...o,headers:{authorization:'Bearer '+token}});
const put=(token,rev,book,look='cheese,plain')=>as(token,'/save',{method:'PUT',body:JSON.stringify({rev,book,look})});

test('카카오에 다녀오면 앱으로 돌아와 열쇠를 받고, 회원번호 말고는 묻지 않는다',async()=>{
 const {verifier,challenge}=pair(),{to,back,code:c}=await code(1,challenge);
 assert.equal(to.searchParams.get('client_id'),'key');assert.equal(to.searchParams.get('redirect_uri'),HOST+'/login/kakao');assert.equal(to.searchParams.get('scope'),null);
 assert.ok(back.startsWith(APP+'#login='));
 const token=asked.find(a=>a.url==='/oauth/token');assert.equal(token.form.get('client_secret'),'secret');
 const r=await swap(c,verifier),a=await r.json();assert.equal(r.status,200);assert.match(a.token,/^[\w-]{43}$/);assert.match(a.name,/^\S.* \S+$/);
 assert.equal((await swap(c,verifier)).status,400,'표는 한 번만 쓴다');
 const again=await join(1);assert.equal(again.tag,a.tag);assert.equal(again.name,a.name);assert.notEqual(again.token,a.token);
 const {DB}=await worker.getEnv(),rows=JSON.stringify((await DB.prepare('SELECT * FROM session').all()).results);
 assert.ok(!rows.includes(a.token)&&!rows.includes(again.token),'열쇠를 그대로 적어 두지 않는다')
});
test('새 주소와 예전 주소의 앱만 받아 준다',async()=>{
 const seat='/live?'+new URLSearchParams({who:'abc123',look:'cheese,plain'}),knock=origin=>call(seat,{headers:{origin,upgrade:'websocket','sec-websocket-protocol':'other'}});
 for(const origin of ['https://nearthecat.com',ORIGIN]){
  assert.equal((await call('/save',{method:'OPTIONS',headers:{origin}})).headers.get('access-control-allow-origin'),origin);
  // 주소는 통과하고 그다음 검사(약속한 말)에서 걸린다
  assert.equal((await knock(origin)).status,400,origin);
 }
 for(const origin of ['https://nearthecat.com.evil.example','http://nearthecat.com','https://evil.example'])assert.equal((await knock(origin)).status,403,origin);
 assert.equal((await begin(pair().challenge,'https://nearthecat.com/')).status,302)
});
test('다른 브라우저가 가로챈 표나 모르는 주소로는 들어갈 수 없다',async()=>{
 const {challenge}=pair(),{code:c}=await code(2,challenge);assert.equal((await swap(c,pair().verifier)).status,400);
 for(const back of ['https://evil.example/','https://parkgeondo.github.io/other/','http://localhost:5173/','javascript:alert(1)',''])assert.equal((await begin(challenge,back)).status,400,back);
 assert.equal((await call('/login/kakao?code=user-1&state='+randomBytes(32).toString('base64url'))).status,400);
 const s=new URL((await begin(challenge)).headers.get('location')).searchParams.get('state');
 assert.equal((await call('/login/kakao?error=access_denied&state='+s)).headers.get('location'),APP+'#login-error=denied');
 const s2=new URL((await begin(challenge)).headers.get('location')).searchParams.get('state');
 assert.equal((await call('/login/kakao?code=bad&state='+s2)).headers.get('location'),APP+'#login-error=kakao');
 assert.equal((await call('/save')).status,401);assert.equal((await as(randomBytes(32).toString('base64url'),'/save')).status,401)
});
test('시험 로그인은 이 컴퓨터로 열었을 때만 열린다',async()=>{
 const {verifier,challenge}=pair(),q='/login?'+new URLSearchParams({challenge,back:'http://127.0.0.1:5173/'}),here='http://127.0.0.1:8787';
 const page=await call(here+q,{},trial);assert.equal(page.status,200);const s=(await page.text()).match(/state=([\w-]{43})/)[1];
 assert.equal((await call(HOST+'/login/try?who=1&state='+s,{},trial)).status,404);
 const back=(await call(here+'/login/try?who=1&state='+s,{},trial)).headers.get('location');assert.ok(back.startsWith('http://127.0.0.1:5173/#login='));
 assert.equal((await call(here+'/token',{method:'POST',headers:{origin:'http://127.0.0.1:5173'},body:JSON.stringify({code:back.split('=')[1],verifier})},trial)).status,200);
 assert.equal((await call(HOST+q,{},trial)).status,400);
 assert.equal((await call(HOST+'/login?'+new URLSearchParams({challenge,back:APP}),{},trial)).headers.get('location'),APP+'#login-error=closed');
 // 카카오 키가 있으면 시험 로그인은 없다
 assert.equal((await call(here+'/login/try?who=1&state='+s)).status,404)
});
test('기록을 계정마다 따로 보관하고, 뒤처진 기기는 합칠 것을 돌려받는다',async()=>{
 const [a,b]=await Promise.all([join(10),join(11)]),phone=await join(10);
 assert.deepEqual(await (await as(a.token,'/save')).json(),{rev:0,book:'',look:''});
 assert.deepEqual(await (await put(a.token,0,'{"n":1}')).json(),{rev:1});
 const late=await put(phone.token,0,'{"n":2}','tuxedo,plump');assert.equal(late.status,409);assert.deepEqual(await late.json(),{error:'behind',rev:1,book:'{"n":1}',look:'cheese,plain'});
 assert.deepEqual(await (await put(phone.token,1,'{"n":3}','tuxedo,plump')).json(),{rev:2});
 assert.deepEqual(await (await as(a.token,'/save?rev=2')).json(),{rev:2});
 assert.equal((await (await as(a.token,'/save?rev=1')).json()).book,'{"n":3}');
 assert.equal((await (await as(b.token,'/save')).json()).rev,0);
 // 한꺼번에 적어도 하나만 들어간다
 const both=await Promise.all([put(a.token,2,'{"n":4}'),put(phone.token,2,'{"n":5}')]);assert.deepEqual(both.map(r=>r.status).sort(),[200,409])
});
test('이상하거나 너무 긴 것은 적지 않는다',async()=>{
 const {token}=await join(12);
 for(const look of ['<b>,x','cheese',''])assert.equal((await put(token,0,'{}',look)).status,400);
 assert.equal((await put(token,0,'글')).status,400);assert.equal((await put(token,'0','{}')).status,400);
 assert.equal((await put(token,0,'{'+' '.repeat(1_600_000))).status,413);
 assert.equal((await put(token,0,'{'+' '.repeat(1_400_000)+'}')).status,200)
});
test('로그아웃한 기기만 나가고, 탈퇴하면 모두 지워지고 카카오 연결도 끊는다',async()=>{
 const pc=await join(20),phone=await join(20);await put(pc.token,0,'{"n":1}');
 assert.equal((await as(pc.token,'/logout',{method:'POST'})).status,200);assert.equal((await as(pc.token,'/save')).status,401);assert.equal((await as(phone.token,'/save')).status,200);
 assert.equal((await as(phone.token,'/account',{method:'DELETE'})).status,200);assert.equal((await as(phone.token,'/save')).status,401);
 const cut=asked.find(a=>a.url==='/v1/user/unlink');assert.equal(cut.auth,'KakaoAK admin');assert.equal(cut.form.get('target_id'),'20');
 const {DB}=await worker.getEnv();for(const t of ['session','save'])assert.equal((await DB.prepare(`SELECT count(*) n FROM ${t} WHERE account NOT IN (SELECT id FROM account)`).first()).n,0,t);
 const back=await join(20);assert.notEqual(back.tag,pc.tag);assert.equal((await (await as(back.token,'/save')).json()).book,'')
});
test('카카오가 서명한 알림만 믿고, 연결을 끊은 사람의 것만 지운다',async()=>{
 const gone=await join(70),stay=await join(71),now=()=>Math.floor(Date.now()/1000),b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const event=(sub,more={},type='user-unlinked')=>({iss:'https://kauth.kakao.com',aud:'key',sub,iat:now(),toe:now(),jti:randomBytes(8).toString('hex'),events:{['https://schemas.openid.net/secevent/oauth/event-type/'+type]:{subject:{subject_type:'iss-sub',iss:'https://kauth.kakao.com',sub},reason:'UNLINK_FROM_APPS'}},...more});
 const seal=(p,h={})=>{const s=b64({kid:'k1',typ:'secevent+jwt',alg:'RS256',...h})+'.'+b64(p);return s+'.'+sign('sha256',Buffer.from(s),privateKey).toString('base64url')};
 const tell=body=>call('/kakao',{method:'POST',headers:{origin:'','content-type':'application/secevent+jwt'},body}),no=async(body,err)=>{const r=await tell(body);assert.equal(r.status,400,err);assert.equal((await r.json()).err,err)};
 const good=seal(event('70')),[h,,s]=good.split('.');
 await no('hello','invalid_request');await no(h+'.%%.'+s,'invalid_request');
 await no(seal(event('70',{iss:'https://evil.example'})),'invalid_issuer');await no(seal(event('70',{aud:'other'})),'invalid_audience');
 await no(h+'.'+b64(event('71'))+'.'+s,'invalid_key');await no(seal(event('70'),{kid:'k2'}),'invalid_key');await no(seal(event('70'),{alg:'none'}),'invalid_key');
 assert.equal((await tell(seal(event('70',{},'user-linked')))).status,202);
 assert.equal((await tell(seal(event('70',{toe:now()-3600})))).status,202);
 assert.equal((await as(gone.token,'/save')).status,200,'다른 알림이나, 계정을 만들기 전에 끊은 알림으로는 지우지 않는다');
 assert.equal((await tell(good)).status,202);assert.equal((await tell(good)).status,202);
 assert.equal((await as(gone.token,'/save')).status,401);assert.equal((await as(stay.token,'/save')).status,200);
 assert.ok(asked.filter(a=>a.url==='/.well-known/jwks.json').length<=2,'공개 키를 매번 묻지 않는다')
});
test('앱의 주소에서만 부를 수 있다',async()=>{
 const pre=await call('/save',{method:'OPTIONS'});assert.equal(pre.headers.get('access-control-allow-origin'),ORIGIN);assert.match(pre.headers.get('access-control-allow-methods'),/DELETE/);
 assert.equal((await call('/save',{method:'OPTIONS',headers:{origin:'https://evil.example'}})).headers.get('access-control-allow-origin'),null);
 // 잘못을 알릴 때도 앱이 읽을 수 있어야 한다
 assert.equal((await call('/save')).headers.get('access-control-allow-origin'),ORIGIN);
 assert.equal((await call('/none')).status,404)
});
test('같은 곳에서 로그인을 너무 자주 하면 쉬게 한다',async()=>{
 const {challenge}=pair(),r=await Promise.all(Array.from({length:40},()=>call('/login?'+new URLSearchParams({challenge,back:APP}),{headers:{'cf-connecting-ip':'9.9.9.9'}})));
 assert.ok(r.some(x=>x.status===429)&&r.some(x=>x.status===302))
});

// ---- 함께 집중하기 ----
/** 이어서 마지막으로 들은 것을 last 에 둔다 */
async function sit(who,{look='cheese,plain',origin=ORIGIN,ip:from='10.1.0.'+(++ip)}={}){
 const {url}=await real.listen(),ws=new WebSocket(url.href.replace('http','ws')+'live?'+new URLSearchParams({who,look}),{protocols:['sunspot'],headers:{origin,'cf-connecting-ip':from}});
 const o={ws,last:null,async until(ok){for(let i=0;i<200;i++){if(o.last&&ok(o.last))return o.last;await new Promise(r=>setTimeout(r,20))}assert.fail('기다린 소식이 오지 않았다: '+JSON.stringify(o.last))}};
 ws.addEventListener('message',e=>{if(e.data!=='pong')o.last=JSON.parse(e.data);else o.pong=true});
 await new Promise((r,x)=>{ws.addEventListener('open',r);ws.addEventListener('error',()=>x(Error('막힘')))});return o
}
test('로그인하지 않아도 집중하는 사람끼리 고양이만 보이고, 떠나면 바로 사라진다',async()=>{
 const x=await sit('person1');assert.deepEqual(await x.until(l=>l.total===0),{total:0,near:[]});
 const y=await sit('person2',{look:'siamese,plump'}),seen=(await x.until(l=>l.total===1)).near[0];
 assert.deepEqual(Object.keys(seen).sort(),['id','look']);assert.equal(seen.look,'siamese,plump');assert.ok(!JSON.stringify(x.last).includes('person2'),'번호를 남에게 알리지 않는다');
 assert.equal((await y.until(l=>l.total===1)).near[0].look,'cheese,plain');
 // 같은 집중을 창을 하나 더 열어도 한 마리다
 const twin=await sit('person2');await twin.until(l=>l.total===1);assert.equal((await x.until(l=>l.total===1)).near[0].id,seen.id);
 const z=await sit('person3');await Promise.all([x,y,z].map(s=>s.until(l=>l.total===2)));
 // 잠들었다 깨어도 누가 있는지 안다
 await worker.evictDurableObject('HALL',{name:'hall-0',webSockets:'hibernate'});
 z.ws.close();await x.until(l=>l.total===1);y.ws.close();twin.ws.close();await x.until(l=>l.total===0);
 x.ws.send('ping');for(let i=0;i<100&&!x.pong;i++)await new Promise(r=>setTimeout(r,20));assert.ok(x.pong);
 // 다른 말을 하면 내보낸다
 const out=new Promise(r=>x.ws.addEventListener('close',r));x.ws.send('안녕');await out
});
test('다른 주소나 이상한 모습, 너무 잦은 연결은 받지 않는다',async()=>{
 await assert.rejects(sit('person4',{origin:'https://evil.example'}));await assert.rejects(sit('person4',{look:'<b>,x'}));await assert.rejects(sit(''));
 const all=await Promise.allSettled(Array.from({length:40},()=>sit('person5',{ip:'9.9.9.8'})));
 assert.ok(all.some(r=>r.status==='rejected')&&all.some(r=>r.status==='fulfilled'));for(const r of all)r.value?.ws.close()
});
test('한 곳이 차면 다음 곳에 앉는다',async()=>{
 const all=[];for(let i=0;i<31;i++)all.push(await sit('crowd'+(100+i)));
 assert.equal((await all[0].until(l=>l.total===29)).near.length,5);await all[30].until(l=>l.total===0);
 // 모두가 같은 사람만 보지 않는다
 const first=new Set();for(const s of all.slice(0,30))first.add((await s.until(l=>l.total===29)).near[0].id);assert.ok(first.size>25);
 for(const s of all)s.ws.close()
});
