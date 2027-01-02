// 앱을 새 주소(https://nearthecat.com/)에 공개한다: npm run release
// hodu-study 에 올린 docs 를 그대로 옮긴다. 이 폴더의 것을 쓰지 않으므로, 올리지 않은 변경이나 뒤처진 판이 공개되지 않는다
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const FROM='origin/hodu-study',SITE='https://github.com/Parkgeondo/nearthecat.git',URL='https://nearthecat.com/',FILES=['index.html','THREE-LICENSE.txt'];
const git=(...a)=>execFileSync('git',a,{maxBuffer:64e6}),line=(...a)=>git(...a).toString().trim();
const hash=b=>createHash('sha256').update(b).digest('hex');

line('fetch','-q','origin');
const made=line('rev-parse','--short',FROM),files=FILES.map(f=>[f,git('show',FROM+':docs/'+f)]),app=files[0][1];
if(app.length<5e6||!app.includes('<title>내 곁의 고양이'))throw Error('docs/index.html 이 앱이 아니에요');
const dir=mkdtempSync(join(tmpdir(),'nearthecat-'));
try{
 const at=(...a)=>line('-C',dir,...a);
 line('clone','-q','--depth','1',SITE,dir);at('config','core.autocrlf','false');
 // 공개 저장소에는 이메일을 남기지 않는다
 at('config','user.name','Parkgeondo');at('config','user.email','84631043+Parkgeondo@users.noreply.github.com');
 for(const [f,b] of files)writeFileSync(join(dir,f),b);
 at('add',...FILES);
 if(!at('status','--porcelain'))console.log('새 주소는 이미 최신이에요 ('+made+')');
 else{at('commit','-q','-m','cat-room '+made+' 을 공개하기');at('push','-q','origin','HEAD:main');console.log('올렸어요 ('+made+'). 바뀔 때까지 기다려요')}
}finally{rmSync(dir,{recursive:true,force:true})}
// 실제로 바뀐 것을 본다. 2분이 지나도 그대로면 까닭을 살펴야 한다
for(const want=hash(app),end=Date.now()+120000;;){
 const now=await fetch(URL+'?'+Date.now(),{cache:'no-store'}).then(async r=>r.ok?hash(Buffer.from(await r.arrayBuffer())):'',()=>'');
 if(now===want){console.log('공개됐어요: '+URL);break}
 if(Date.now()>end){console.error('아직 예전 판이 보여요. https://github.com/Parkgeondo/nearthecat/actions 를 살펴보세요');process.exitCode=1;break}
 await new Promise(r=>setTimeout(r,6000))
}
