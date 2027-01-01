// 앱을 여러 화면 크기로 띄워 화면마다 찍고, 눈으로 놓치기 쉬운 것을 잰다.
// sunspot 폴더에서: node ../.claude/skills/ui-review/check.mjs <결과 폴더> [--size 390x844,...] [--only 대기,가게] [--app 만들어 둔.html]
import {execFileSync,spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const args=process.argv.slice(2),opt=k=>{const i=args.indexOf('--'+k);return i<0?undefined:args[i+1]};
if(!args[0]||args[0].startsWith('--'))throw Error('결과를 둘 폴더를 먼저 적어 주세요');
const out=resolve(args[0]);mkdirSync(out,{recursive:true});
const SIZES=(opt('size')??'390x844,360x640,320x568,844x390,768x1024,1440x900').split(',').map(s=>s.split('x').map(Number));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const CUP='#tags [data-id=cup]:not([hidden])',YARN='#tags [data-id=yarn]:not([hidden])';
/** 대기 화면에서 go 를 차례로 누르면 나오는 화면. [누를 곳, 기다릴 시간, 이미 보이면 건너뛸 것]이고, at 이 보여야 도착한 것이다. back 으로 돌아온다. seed 는 저장해 둔 것을 비우고 그것만 넣은 채로 새로 연다. 화면을 새로 만들면 여기에 더한다 */
const SCREENS={
 대기:{at:'#go'},
 '집중 시간':{go:[['#choose',500]],at:'.dial',back:[['#close',500]]},
 '소리 막대':{go:[['#sound',500]],at:'#volume',back:[['#hush',500]]},
 '고양이 곁':{go:[['#near',2200]],at:'#near[aria-pressed=true]',back:[['#near',2000]]},
 '배경음':{go:[['#sound',500],['#which',500]],at:'#options .beds',back:[['#close',500],['#sound',400],['#hush',400]]},
 '함께한 기록':{seed:()=>{const now=Date.now(),log=[...Array(28)].map((_,i)=>{const end=now-i*.55*864e5-6e5,min=i%3?25:50;return {id:i+1,end:Math.round(end),min,goal:min,coins:min+5}});return {'sunspot:book:v1':JSON.stringify({log})}},go:[['#today',500]],at:'#options .weeks',back:[['#close',500]]},
 '함께한 기록 처음':{seed:()=>({}),go:[['#today',500]],at:'#options .none',back:[['#close',500]]},
 '안내 1':{seed:()=>({'sunspot:guide:v1':'0'}),go:[()=>new Promise(r=>setTimeout(r,2600))],at:'body[data-guide=pet] .line'},
 '안내 2':{seed:()=>({'sunspot:guide:v1':'0'}),go:[['#options .main',900]],at:'body[data-guide=focus] .line'},
 '안내 3':{seed:()=>({'sunspot:guide:v1':'0'}),go:[['#options .main',900],['#options .main',4000]],at:'body[data-guide=shop] .line',back:[['#options .main',3000]]},
 '안내 다시 보기':{seed:()=>({}),go:[['#info',2600]],at:'body[data-guide=pet] .line',back:[['#options .skip',900]]},
 꾸미기:{go:[['#dress',2500]],at:'#dressing',back:[['#dressed',2200]]},
 // 알림은 기기의 허락이 있어야 뜨므로 글만 넣어 띄운다
 '알림 창':{go:[['#choose',500],()=>{const n=document.querySelector('#notice');n.querySelector('h2').textContent='알림을 켰어요';n.querySelector('p').textContent='방금 시험 삼아 하나 띄웠어요. 보이지 않으면 기기의 알림 설정이나 방해 금지를 살펴봐 주세요';n.showModal()}],at:'#notice',back:[['#noticed',400],['#close',500]]},
 '가게 첫 서랍':{go:[['#shop',3200],['#next',2500,YARN]],at:YARN,back:[['#leave',3000]]},
 '살 물건 보기':{go:[['#shop',3200],['#next',2500,YARN],[YARN,1500]],at:'#card',back:[['#leave',1500],['#leave',3000]]},
 '가게 둘째 서랍':{go:[['#shop',3200],['#next',2500,CUP]],at:CUP,back:[['#leave',3000]]},
 '있는 물건 보기':{go:[['#shop',3200],['#next',2500,CUP],[CUP,1500]],at:'#take',back:[['#leave',1500],['#leave',3000]]},
 '자리 고르기':{go:[['#shop',3200],['#next',2500,CUP],[CUP,1500],['#take',4500]],at:'#spots button',back:[['#placed',3500]]},
 '집중하는 중':{go:[['#go',1200]],at:'#track',back:[['#short',500],['#options button:nth-of-type(2)',1500]]},
 '그만할까요':{go:[['#go',900],['#short',500]],at:'#panel',back:[['#options button:nth-of-type(2)',1500]]},
};
const only=opt('only')?.split(','),names=Object.keys(SCREENS).filter(n=>!only||only.includes(n));if(!names.length)throw Error('그런 화면이 없어요. '+Object.keys(SCREENS).join(', '));

/** DESIGN.md 의 규격 표. 줄마다 [표의 갈래, 이름, 앱에서 찾는 법, {열: 값}] */
const COLS=['너비','높이','글자','굵기','좌우 여백','둥글기','바탕','글자색','줄 높이'];
function readSpec(md){
 const part=md.replaceAll('\r','').split('\n### 규격\n')[1]?.split('\n## ')[0];if(!part)throw Error('DESIGN.md 에서 규격을 찾지 못했어요');
 let kind='',head=null;const out=[];
 for(const l of part.split('\n')){
  if(/^\*\*/.test(l)){kind=l.split('**')[1];head=null}
  if(!l.startsWith('|')||/^\|[-|]+\|$/.test(l))continue;
  const c=l.split('|').slice(1,-1).map(s=>s.trim());if(!head){head=c;continue}if(head[1]!=='앱에서')continue;
  const bad=head.slice(2).find(h=>!COLS.includes(h));if(bad)throw Error('규격 표에 모르는 열이 있어요: '+bad);
  if(c.length!==head.length)throw Error('규격 표의 칸 수가 맞지 않아요: '+c[0]);
  out.push([kind,c[0],c[1].replaceAll('`',''),Object.fromEntries(head.slice(2).map((h,i)=>[h,c[i+2]]))])
 }
 if(!out.length)throw Error('DESIGN.md 의 규격 표가 비었어요');return out
}
const SPEC=readSpec(readFileSync('DESIGN.md','utf8'));

/** 페이지 안에서 돈다. 규격 표와 다른 곳을 찾는다 */
function compare(spec){
 const top=[...document.querySelectorAll('dialog[open]')].pop(),root=top??document.body,phone=innerWidth<=700,found=[],met=[],vars=getComputedStyle(document.documentElement);
 const name=e=>(e.id?'#'+e.id:e.tagName.toLowerCase())+' “'+(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,18)+'”';
 const probe=document.createElement('i');probe.hidden=true;document.body.append(probe);
 const PRE={높이:'size-',글자:'font-size-',굵기:'font-weight-','좌우 여백':'space-',둥글기:'radius-',바탕:'color-',글자색:'color-'},lost=new Set();
 const token=(col,v)=>{if(v==='0')return '0px';if(/^[\d.]+(px|%|vw)$/.test(v)||!PRE[col])return v;const got=vars.getPropertyValue('--'+PRE[col]+v).trim();if(!got)lost.add(col+' '+v);return got};
 const color=v=>{probe.style.color='';probe.style.color=v;return getComputedStyle(probe).color};
 const px=v=>v.endsWith('vw')?parseFloat(v)*innerWidth/100:parseFloat(v);
 const seen=e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true})&&!e.closest('#loading');
 const test=(e,row)=>{
  const c=getComputedStyle(e),b=e.getBoundingClientRect(),state=e.matches(':disabled,[aria-pressed=true]')||!!e.closest('.drawing #shop'),off=[];
  for(const [col,cell] of Object.entries(row[3])){
   const half=cell.split(' / '),want=half[phone&&half[1]?1:0];if(want==='-'||state&&['굵기','바탕','글자색'].includes(col))continue;
   const v=want.split(' ').map(w=>token(col,w));if(v.some(x=>!x))continue;
   const say=(now,then)=>off.push(col+' '+now+'(규격 '+then+')'),near=(a,w)=>Math.abs(a-w)<=.75;
   if(col==='너비'||col==='높이'){const now=col==='너비'?e.offsetWidth:e.offsetHeight,w=px(v[0]);if(!near(now,w)&&!(want.endsWith('vw')&&Math.abs(now-w)<=1.5))say(now,Math.round(w))}
   if(col==='글자'&&!near(parseFloat(c.fontSize),px(v[0])))say(parseFloat(c.fontSize),px(v[0]));
   if(col==='굵기'&&c.fontWeight!==v[0])say(c.fontWeight,v[0]);
   if(col==='좌우 여백'){const l=px(v[0]),r=px(v[1]??v[0]),a=parseFloat(c.paddingLeft),z=parseFloat(c.paddingRight);if(!near(a,l)||!near(z,r))say(a+'·'+z,l+'·'+r)}
   if(col==='둥글기'&&c.borderTopLeftRadius!==v[0])say(c.borderTopLeftRadius,v[0]);
   if(col==='바탕'&&c.backgroundColor!==color(v[0]))say(c.backgroundColor,want);
   if(col==='글자색'&&c.color!==color(v[0]))say(c.color,want);
   if(col==='줄 높이'&&Math.abs(parseFloat(c.lineHeight)/parseFloat(c.fontSize)-parseFloat(v[0]))>.02)say(+(parseFloat(c.lineHeight)/parseFloat(c.fontSize)).toFixed(2),v[0]);
  }
  met.push(row[1]);if(off.length)found.push({level:'중간',kind:'규격과 다름: '+off.join(', '),what:row[1]+' '+name(e)})
 };
 for(const e of [root,...root.querySelectorAll('*')]){
  if(!seen(e)||!e.getBoundingClientRect().width)continue;
  // 한 단추에 여러 줄이 맞으면 먼저 적힌 줄이 이긴다
  const row=spec.find(r=>e.matches(r[2]));if(row)test(e,row);else if(e.matches('button')&&!e.closest('#cut'))found.push({level:'중간',kind:'규격에 없음',what:name(e)})
 }
 probe.remove();for(const l of lost)found.push({level:'중간',kind:'규격의 토큰이 없음',what:l});
 return {found,met:[...new Set(met)]}
}

/** 페이지 안에서 돈다. 열린 창이 있으면 맨 위의 창만 본다 */
function measure(){
 const top=[...document.querySelectorAll('dialog[open]')].pop(),root=top??document.body,seen=e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true}),W=innerWidth,H=innerHeight,found=[];
 const name=e=>(e.id?'#'+e.id:e.tagName.toLowerCase()+(typeof e.className==='string'&&e.className?'.'+e.className.split(' ')[0]:''))+' “'+(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,18)+'”';
 const all=[...root.querySelectorAll('*')].filter(e=>!e.closest('#loading,script,style,svg')&&seen(e)),touch=all.filter(e=>e.matches('button,input,a[href],[role=slider],[role=switch]'));
 /** 넘기는 상자 안에서 잘린 것은 넘기면 보인다 */
 const scrolled=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY+getComputedStyle(p).overflowX))return p;return null};
 const words=all.filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()));
 /** ::after 로 넓혀 둔 누르는 자리까지 친다 */
 const area=e=>{const r=e.getBoundingClientRect(),a=getComputedStyle(e,'::after'),on=a.content!=='none'&&a.position==='absolute',g=k=>on?Math.max(0,-parseFloat(a[k])||0):0;return {w:r.width+g('left')+g('right'),h:r.height+g('top')+g('bottom')}};
 const add=(level,kind,what)=>found.push({level,kind,what});
 for(const e of new Set([...touch,...words])){
  const r=e.getBoundingClientRect(),c=getComputedStyle(e),box=scrolled(e);if(!r.width||!r.height)continue;
  if((r.left<-1||r.right>W+1||r.top<-1||r.bottom>H+1)&&!box)add('높음','화면 밖',name(e));
  if(words.includes(e)&&c.display!=='inline'){let far=0;for(const n of e.childNodes)if(n.nodeType===3&&n.data.trim()){const t=document.createRange();t.selectNodeContents(n);const q=t.getBoundingClientRect();far=Math.max(far,r.left-q.left,q.right-r.right,q.bottom-r.bottom-parseFloat(c.fontSize)*.3)}if(far>2)add('높음','글이 칸을 넘침 '+Math.round(far)+'px',name(e))}
 }
 for(const e of words){const s=parseFloat(getComputedStyle(e).fontSize);if(s<12)add('중간','글자가 작음 '+s+'px',name(e))}
 for(const e of touch){
  const r=e.getBoundingClientRect(),{w,h}=area(e),x=r.x+r.width/2,y=r.y+r.height/2,marker=getComputedStyle(e).pointerEvents==='none';
  if(!marker&&Math.min(w,h)<24)add('높음','누르기 어려움 '+Math.round(w)+'×'+Math.round(h),name(e));else if(!marker&&Math.min(w,h)<40&&W<1000)add('낮음','단추가 작은 편 '+Math.round(w)+'×'+Math.round(h),name(e));
  if(!marker&&!e.disabled&&x>0&&y>0&&x<W&&y<H){const hit=document.elementFromPoint(x,y),box=scrolled(e)?.getBoundingClientRect();if(hit&&!e.contains(hit)&&!hit.contains(e)&&!(box&&(y<box.top||y>box.bottom)))add('높음','다른 것에 가려짐',name(e)+' ← '+name(hit))}
 }
 const pair=(a,b,gap)=>{const p=a.getBoundingClientRect(),q=b.getBoundingClientRect();return Math.min(p.right,q.right)-Math.max(p.left,q.left)>gap&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>gap};
 const parts=[...new Set([...touch,...words.filter(e=>!e.closest('button'))])].filter(e=>!scrolled(e));
 parts.forEach((a,i)=>{for(const b of parts.slice(0,i))if(!a.contains(b)&&!b.contains(a)&&pair(a,b,1))add('높음','서로 겹침',name(a)+' × '+name(b))});
 // 배경이 비치지 않는 곳에서만 글자의 대비를 잰다. 방 위의 글은 사진으로 본다
 const rgb=s=>(s.match(/[\d.]+/g)??[]).map(Number),lum=([r,g,b])=>[r,g,b].map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
 for(const e of words){
  let back=null;for(let p=e;p;p=p.parentElement){const c=rgb(getComputedStyle(p).backgroundColor);if(c.length===3||c[3]===1){back=c;break}if(c[3]>0||+getComputedStyle(p).opacity<1)break}
  if(!back||e.closest(':disabled')||!e.closest('dialog,button'))continue;const c=getComputedStyle(e),f=rgb(c.color);if(f.length===4&&f[3]<1)continue;
  const [a,b]=[lum(f),lum(back)].sort((x,y)=>y-x),k=(a+.05)/(b+.05),big=parseFloat(c.fontSize)>=24||parseFloat(c.fontSize)>=18.66&&+c.fontWeight>=700;if(k<(big?3:4.5))add('중간','글자가 흐림 '+k.toFixed(1)+':1',name(e))
 }
 // 칸 밖의 글이 시작하는 곳이 조금씩(2~20px) 다르면 어긋나 보인다. 가운데로 맞춘 글과 옆으로 늘어놓은 것은 뺀다. 칸의 끝은 글보다 2px 밖이어야 한다
 if(top){
  const starts=words.filter(e=>!e.closest('button,.who')).flatMap(e=>{const n=[...e.childNodes].find(n=>n.nodeType===3&&n.data.trim()),t=document.createRange(),c=getComputedStyle(e);if(/center|right|end/.test(c.textAlign)&&!/flex/.test(c.display)||/flex/.test(c.display)&&(c.flexDirection.startsWith('column')?c.alignItems:c.justifyContent)==='center')return [];t.selectNodeContents(n);return [{e,x:t.getBoundingClientRect().left}]});
  const first=Math.min(...starts.map(s=>s.x)),off=starts.filter(s=>s.x-first>=2&&s.x-first<=20).sort((a,b)=>b.x-a.x)[0];
  if(off)add('낮음','글 시작선이 어긋남 '+Math.round(off.x-first)+'px',name(starts.find(s=>s.x===first).e)+' ↔ '+name(off.e));
  const edge=touch.find(e=>e.tagName==='BUTTON'&&e.parentElement?.id==='options'),gap=edge&&first-edge.getBoundingClientRect().left;if(edge&&isFinite(first)&&Math.abs(gap-2)>1&&Math.abs(gap)<=20)add('낮음','글이 칸 끝에서 2px 안이 아님 '+Math.round(gap)+'px',name(edge));
 }
 const o=document.querySelector('#options');return {found,scroll:top&&o?.closest('dialog')===top&&o.scrollHeight>o.clientHeight+1?o.scrollHeight-o.clientHeight:0}
}

const temp=mkdtempSync(join(tmpdir(),'ui-'));let app=opt('app');
// docs 는 공개되는 폴더라 건드리지 않고 임시 폴더에 만든다
if(!app){app=join(temp,'app.html');execFileSync(process.execPath,['studio/miniature/build.mjs',app],{stdio:'ignore'})}
const srv=createServer((q,r)=>{if(q.url!=='/'){r.writeHead(404).end();return}r.writeHead(200,{'content-type':'text/html; charset=utf-8'});createReadStream(app).pipe(r)});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port+'/';
const exe=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome'].find(p=>p&&existsSync(p));if(!exe)throw Error('크롬을 찾지 못했어요. CHROME 에 경로를 적어 주세요');
const chrome=spawn(exe,['--headless=new',...(process.platform==='win32'?['--use-angle=d3d11']:[]),'--enable-gpu','--ignore-gpu-blocklist','--hide-scrollbars','--no-first-run','--mute-audio','--remote-debugging-port=0','--user-data-dir='+join(temp,'chrome'),'about:blank'],{stdio:['ignore','ignore','pipe']});
let ok=true;
try{
 const at=await new Promise((yes,no)=>{let s='';chrome.stderr.on('data',d=>{s+=d;const m=/ws:\/\/\S+/.exec(s);if(m)yes(m[0])});setTimeout(()=>no(Error('크롬이 뜨지 않아요')),20000)}),ws=new WebSocket(at);await new Promise(r=>ws.onopen=r);
 let id=0;const wait=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),w=wait.get(m.id);if(w){wait.delete(m.id);m.error?w[1](Error(m.error.message)):w[0](m.result)}};
 const send=(method,params={},sessionId)=>new Promise((yes,no)=>{wait.set(++id,[yes,no]);ws.send(JSON.stringify({id,method,params,sessionId}))});
 async function page(to,width,height,scale){
  const {browserContextId}=await send('Target.createBrowserContext'),{targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}),S=(m,p)=>send(m,p,sessionId);
  await S('Page.enable');await S('Page.addScriptToEvaluateOnNewDocument',{source:`try{const k='sunspot:guide:v1';if(!localStorage.getItem(k))localStorage.setItem(k,'1')}catch{}`});await S('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false});await S('Page.navigate',{url:to});
  /** 사람처럼 마우스로 누른다. 가려졌거나 화면 밖이면 누르지 못한다 */
  const press=async sel=>{const at=await run(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.checkVisibility({visibilityProperty:true}));if(!e)return '보이지 않음';const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return h&&(e.contains(h)||h.contains(e))?[x,y]:'가려졌거나 화면 밖'})()`);if(typeof at==='string')throw Error(sel+' 를 누를 수 없음: '+at);
   const m=(type,x,y,more)=>S('Input.dispatchMouseEvent',{type,x,y,...more});await m('mouseMoved',at[0],at[1]);await m('mousePressed',at[0],at[1],{button:'left',buttons:1,clickCount:1});await m('mouseReleased',at[0],at[1],{button:'left',clickCount:1});await m('mouseMoved',width/2,1)};
  const run=async x=>{const r=await S('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value};
  const sees=sel=>run(`[...document.querySelectorAll(${JSON.stringify(sel)})].some(e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true}))`);
  return {run,press,sees,shot:async()=>Buffer.from((await S('Page.captureScreenshot',{format:'jpeg',quality:88})).data,'base64'),reload:()=>S('Page.navigate',{url:to}),close:()=>send('Target.disposeBrowserContext',{browserContextId})}
 }
 const rows=[],pics={},met=new Set(),opened=async p=>{for(let i=0;i<300;i++){const why=await p.run(`document.querySelector('#loading.failed p')?.textContent`).catch(()=>'');if(why)throw Error('앱이 열리지 않아요: '+why);if(await p.run(`!!document.querySelector('#loading.opened,#loading[hidden]')`).catch(()=>false)){await sleep(1800);return}await sleep(400)}throw Error('앱이 열리지 않아요')};
 const jobs=[...SIZES];
 // 그래픽 장치를 나누어 쓰므로 한 번에 세 크기만 본다
 await Promise.all([0,1,2].map(async()=>{for(let s;s=jobs.shift();){const [w,h]=s,size=w+'x'+h,p=await page(url,w,h,1);
  const home=()=>p.run(`(()=>{const g=document.querySelector('#go'),r=g.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return g.contains(h)&&document.querySelector('#track').hidden&&!document.querySelector('.near,#volume:not([hidden])')})()`).catch(()=>false);
  await opened(p);
  for(const n of names){const {go=[],at,back=[],seed}=SCREENS[n];
   try{
    // 앞 화면에서 돌아오지 못했으면 새로 연다
    if(seed){await p.run(`{localStorage.clear();const o=(${seed})();for(const k in o)localStorage.setItem(k,o[k])}0`);await p.reload();await sleep(400);await opened(p)}
    else if(!await home()){await p.run('localStorage.clear();0');await p.reload();await sleep(400);await opened(p)}
    for(const step of go)if(typeof step==='function'){await p.run(`(${step})()`);await sleep(400)}else if(!step[2]||!await p.sees(step[2])){await p.press(step[0]);await sleep(step[1])}
    if(!await p.sees(at))throw Error('화면이 나오지 않음: '+at);
    const file=size+' '+n+'.jpg',pic=await p.shot();writeFileSync(join(out,file),pic);(pics[size]??=[]).push([n,pic.toString('base64')]);
    // 낮은 화면은 더 줄인 값을 쓰므로 규격과 견주지 않는다
    if(h>=700){const r=await p.run(`(${compare})(${JSON.stringify(SPEC)})`);for(const f of r.found)rows.push({size,screen:n,...f});for(const m of r.met)met.add(m)}
    const r=await p.run(`(${measure})()`);for(const f of r.found)rows.push({size,screen:n,...f});if(r.scroll)rows.push({size,screen:n,level:'참고',kind:'창 안을 넘겨야 함',what:r.scroll+'px'});
    for(const [sel,ms] of back){await p.press(sel);await sleep(ms)}
   }catch(e){ok=false;rows.push({size,screen:n,level:'높음',kind:'가지 못함',what:e.message.split('\n')[0]})}
  }
  await p.close()}}));
 for(const [w,h] of SIZES){const size=w+'x'+h,list=pics[size];if(!list)continue;const wide=w>h,cols=wide?3:6,each=wide?460:250,tall=Math.round(each*h/w)+26,lines=Math.ceil(list.length/cols);
  const p=await page('about:blank',cols*(each+10)+10,lines*(tall+10)+10,1);await p.run(`document.body.style.cssText='margin:10px;display:grid;grid-template-columns:repeat(${cols},${each}px);gap:10px;background:#222;color:#fff;font:14px sans-serif';document.body.innerHTML=${JSON.stringify(list.map(([n,d])=>`<div>${n}<img style="display:block;width:100%;margin-top:4px" src="data:image/jpeg;base64,${d}"></div>`).join(''))};Promise.all([...document.images].map(i=>i.decode())).then(()=>0)`);
  writeFileSync(join(out,'모음 '+size+'.jpg'),await p.shot());await p.close()}
 // 같은 곳의 같은 문제는 화면과 크기를 묶어 한 줄로 적는다
 const same=new Map();for(const r of rows){const k=[r.level,r.kind.startsWith('규격')?r.kind:r.kind.replace(/[\d.]+(px|:1|×\d+)?/g,''),r.what].join('|'),m=same.get(k)??same.set(k,{...r,sizes:new Set(),screens:new Set()}).get(k);m.sizes.add(r.size);m.screens.add(r.screen)}
 const order=['높음','중간','낮음','참고'],list=[...same.values()].sort((a,b)=>order.indexOf(a.level)-order.indexOf(b.level)),text=['# 잰 결과','','화면 '+names.length+'가지 × 크기 '+SIZES.length+'가지. '+order.map(l=>l+' '+list.filter(r=>r.level===l).length).join(', '),'','| 정도 | 무엇 | 어디 | 화면 | 크기 |','|---|---|---|---|---|',...list.map(r=>`| ${r.level} | ${r.kind} | ${r.what.replaceAll('|','/')} | ${r.screens.size>3?[...r.screens].slice(0,2).join(', ')+' 등 '+r.screens.size+'곳':[...r.screens].join(', ')} | ${[...r.sizes].join(', ')} |`)].join('\n');
 const missed=SPEC.filter(r=>!met.has(r[1])).map(r=>r[1]),note=met.size?'\n\n규격 '+SPEC.length+'줄 가운데 '+met.size+'줄을 견주었다.'+(missed.length?' 이번 화면에 나오지 않은 줄: '+missed.join(' · '):''):'\n\n높이 700px 이상인 크기가 없어 규격과 견주지 않았다.';
 writeFileSync(join(out,'잰 결과.md'),text+note+'\n');console.log(text+note);ws.close()
}finally{srv.close();const gone=new Promise(r=>chrome.once('exit',r));chrome.kill();await Promise.race([gone,sleep(4000)]);try{rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{}}
process.exit(ok?0:1);
