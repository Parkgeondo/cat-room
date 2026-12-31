import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'sunspot-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const out=join(dir,'index.html');
let html='';
let raw=Buffer.alloc(0);
before(()=>{
 execFileSync(process.execPath,['studio/miniature/build.mjs',out],{cwd:root,stdio:'pipe'});
 html=readFileSync(out,'utf8');
 raw=readFileSync(out);
});

/** 큰 파일은 여러 조각으로 나뉘어 있다. 이어지는 조각은 data-more 로 찾는다 */
function extract(id){
 const parts=[...html.matchAll(new RegExp(`<script (?:id="${id}"|type="application/octet-stream" data-more="${id}")[^>]*>([^<]*)</script>`,'g'))];
 assert.ok(parts.length&&parts[0][0].includes(`id="${id}"`),`스크립트 #${id} 없음`);
 const bytes=Buffer.from(parts.map(m=>m[1]).join(''),'base64');return /^<script [^>]*data-gzip/.test(parts[0][0])?gunzipSync(bytes):bytes;
}

test('HTML 용량과 남은 자리표시자 확인',()=>{
 assert.ok(raw.length<=18*1024*1024,`크기 초과: ${raw.length}`);
 for(const marker of ['_BASE64_','/*SCRIPT*/','/*STYLE*/','<!--ROLL-->']){
  assert.ok(!html.includes(marker),`남은 자리표시자: ${marker}`);
 }
});

test('호두 모델에는 앱이 읽는 입안 자료와 혀, 이빨, 셰이프 키가 있다',async()=>{
 const {open}=await import('../studio/linden/glb.mjs'),g=open(readFileSync(join(root,'studio/linden/cat.glb'))),{json}=g,body=json.meshes[0],fur=body.primitives[0];
 assert.equal(json.materials[fur.material].name,'CAT_Fur');
 for(const k of ['HeadSize','Cheeks','EarSize','EyeSize','BodySize','Breath','Smiling','Blink','Gape','Fold','Seated','Support'])assert.ok(body.extras.targetNames.includes(k),k);
 const mouth=g.read(fur.attributes._MOUTH),lift=g.read(fur.attributes._LIFT),w=g.read(fur.attributes.WEIGHTS_0);
 assert.ok(mouth.some(v=>v>.5)&&mouth.some(v=>v<.5)&&lift.some(v=>v>0));
 for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<.01,'웨이트 '+i/4);
 const under=name=>json.nodes.filter(n=>n.children?.some(c=>json.nodes[c].name.startsWith(name))).map(n=>n.name);
 assert.deepEqual(under('Hodu_Tongue'),['jaw']);assert.deepEqual(under('Hodu_Tooth').sort(),['head','jaw']);
});

test('꼬리뼈는 꼬리 살의 가운데를 지나고, 꼬리는 뿌리가 가장 굵고 끝으로 갈수록 가늘다',async()=>{
 const {open}=await import('../studio/linden/glb.mjs'),g=open(readFileSync(join(root,'studio/linden/cat.glb'))),a=g.json.meshes[0].primitives[0],p=g.read(a.attributes.POSITION),I=g.read(a.indices);
 const at=JSON.parse(readFileSync(join(root,'studio/linden/rig.json'),'utf8')).bones.filter(b=>b.name.startsWith('tail_')).map(b=>b.head);assert.equal(at.length,10);
 let last=99;
 for(let k=1;k<9;k++){
  // 관절에서 꼬리에 수직으로 자른 단면. 몸통이나 다리가 걸리지 않게 가까운 것만 본다
  const o=at[k],d=at[k+1].map((v,i)=>v-at[k-1][i]),n=Math.hypot(...d),y=-d[2]/n,z=d[1]/n,up=[],side=[];
  for(let i=0;i<I.length;i+=3){const v=[0,1,2].map(c=>[0,1,2].map(e=>p[I[i+c]*3+e]-o[e])),s=v.map(q=>q[1]*d[1]+q[2]*d[2]);
   for(let c=0;c<3;c++){const e=(c+1)%3;if(s[c]*s[e]>=0)continue;const u=s[c]/(s[c]-s[e]),q=v[c].map((x,j)=>x+(v[e][j]-x)*u);if(Math.hypot(...q)<.03){side.push(q[0]*1e3);up.push((q[1]*y+q[2]*z)*1e3)}}}
  const [l,r,b,t]=[Math.min(...side),Math.max(...side),Math.min(...up),Math.max(...up)],why=`tail_${k+1}: 폭 ${(r-l).toFixed(1)}, 높이 ${(t-b).toFixed(1)}, 치우침 ${((l+r)/2).toFixed(1)} ${((b+t)/2).toFixed(1)}`;
  assert.ok(Math.abs(l+r)/2<1.5&&Math.abs(b+t)/2<1.5,why);assert.ok(r-l<last+.3&&r-l>(k<8?30:25),why);last=r-l;
 }
});
test('여는 화면은 큰 파일보다 먼저 나오고, 막대는 줄지 않고 고르게 찬다',()=>{
 const steps=[...html.matchAll(/<script>ready\(([\d.]+)\)<\/script>/g)],at=steps.map(m=>Number(m[1]));
 const order=['function failed(','DOMContentLoaded','function ready(','<style>','id="loading"','id="atelier"'].map(s=>{const i=html.indexOf(s);assert.ok(i>=0,s+' 없음');return i});
 assert.ok(steps.length&&order.every((v,i)=>!i||v>order[i-1])&&order[4]<steps[0].index&&order[2]<8000,order.join());
 // 크롬은 body 를 받기 전에는 아무것도 그리지 않는다. 안내가 보이려면 첫 스크립트부터 body 안에 있어야 한다
 assert.ok(/^<!doctype html><html lang="ko"><head>(<meta [^>]*>\s*)+<\/head><body><a id="cut"[^>]*>[^<]*<\/a><script>/.test(html)&&html.match(/<body/g).length===1);
 // 끊긴 것을 알리는 첫 스크립트는 파일의 맨 앞 1,700바이트 안에서 닫는 태그까지 끝난다
 assert.ok(raw.indexOf('</script>')+9<=1700,'첫 스크립트의 끝 '+raw.indexOf('</script>'));
 assert.ok(at.length>=15&&at.at(-1)<=.7,at.join());
 for(let i=1;i<at.length;i++)assert.ok(at[i]>=at[i-1]&&at[i]-at[i-1]<.08,`${at[i-1]} 다음 ${at[i]}`);
});
test('여는 화면의 호두는 한 장씩 뚝뚝 넘어가고, 다 열리면 가운데에서 원이 열린다',()=>{
 const roll=html.slice(html.indexOf('<div class="roll">'),html.indexOf('</svg>',html.indexOf('<div class="roll">'))),[,W,H]=/viewBox="0 0 (\d+) (\d+)"/.exec(roll).map(Number);
 const at=[...roll.matchAll(/<path transform="translate\((\d+) (\d+)\)" d="M[^"]+"\/>/g)].map(m=>[+m[1]/W,+m[2]/H]);
 // 그림은 가볍고, 큰 파일보다 먼저 다 받는다
 assert.ok(at.length>=24&&roll.length<64000,at.length+' '+roll.length);assert.ok(html.indexOf('<div class="roll">')<html.search(/<script>ready\(/));
 const css=/@keyframes roll\{((?:[\d.]+%\{[^}]+\})+)\}/.exec(html)[1],keys=[...css.matchAll(/([\d.]+)%\{transform:translate\((-?[\d.]+)%,(-?[\d.]+)%\)\}/g)].map(m=>[+m[1]/100,-m[2]/100,-m[3]/100]);
 // 그림마다 한 번씩, 차례대로, 그 그림의 자리에 정확히 선다
 assert.equal(keys.length,at.length);keys.forEach(([,x,y],i)=>assert.ok(Math.abs(x-at[i][0])<1e-4&&Math.abs(y-at[i][1])<1e-4,i+'번 그림'));
 // 사이를 잇지 않고(step-end), 머무는 시간은 모두 1/12초의 배수다
 const long=+/animation:roll ([\d.]+)s step-end infinite/.exec(html)[1];
 keys.forEach(([t],i)=>{const n=((keys[i+1]?.[0]??1)-t)*long*12;assert.ok(n>.98&&Math.abs(n-Math.round(n))<.02,i+'번이 머무는 칸 '+n)});
 assert.match(html,/#loading\[hidden\]\{[^}]*mask:radial-gradient\(circle,#0000 var\(--iris\)[^}]*animation:iris/);
 assert.match(html,/prefers-reduced-motion:reduce\)\{#loading svg,#loading\[hidden\]\{animation:none\}/);
});
test('받던 중에 끊기거나 열지 못하면 까닭과 다시 여는 단추를 보이고, 다 열리면 보이지 않는다',()=>{
 const [first,second]=[...html.matchAll(/<script>\r?\n(\/\/ [^]*?)<\/script>/g)].map(m=>m[1]);assert.match(second,/function ready\(/);
 /** 여는 화면을 흉내 낸 문서 위에서 돌린다. tick 은 1초. bare 면 여는 화면을 받기도 전이고, half 면 여는 화면까지만 받았고, early 면 첫 스크립트만 받았다 */
 const open=(bare=false,half=false,early=false)=>{
  const node=()=>{const on=new Set(),kids={p:{textContent:''},button:{}};return {style:{},classList:{add:c=>on.add(c),remove:c=>on.delete(c),contains:c=>on.has(c)},textContent:'',hidden:true,inert:false,querySelector:s=>kids[s],remove(){r.cut=null}}};
  const all=new Map(),q=s=>{if(s==='#cut')return r.cut;if(r.bare||half&&s==='#room')return null;if(!all.has(s))all.set(s,node());return all.get(s)},r={q,bare,cut:null,again:0,scope:{},stopped:false,text:''};
  const page={get childNodes(){return [{textContent:r.text},...r.cut?[r.cut]:[]]},appendChild(e){r.cut=e}};
  const doc={readyState:'loading',querySelector:q,createElement:node,addEventListener:(k,f)=>{assert.equal(k,'DOMContentLoaded');r.done=()=>{doc.readyState='interactive';f()}},get body(){return page},head:page,documentElement:page};
  Object.assign(r,new Function('window','document','location','setInterval','clearInterval',first+(early?'':second+';window.ready=ready')+';return {ready:window.ready,failed:w=>failed(w)}')(r.scope,doc,{reload(){r.again++}},(f,ms)=>{assert.equal(ms,1000);r.tick=(n=1)=>{while(n--&&!r.stopped)f()};return 7},id=>{assert.equal(id,7);r.stopped=true}));
  r.shown=()=>{if(r.bare||r.cut)return !!r.cut&&/<button/.test(r.cut.innerHTML);assert.equal(q('#loading').classList.contains('failed'),!q('#again').hidden);return !q('#again').hidden};r.doc=doc;return r};
 // 여는 화면을 받기도 전에 끊겨도 안내하고, 다시 받아지면 거둔다
 {const r=open(true);r.text='a';r.tick(12);assert.ok(!r.shown());r.tick();assert.ok(r.shown());assert.match(r.cut.querySelector('p').textContent,/받다가 멈췄어요/);r.cut.querySelector('button').onclick();assert.equal(r.again,1);r.tick(30);assert.ok(r.shown());r.text+='a';r.tick();assert.ok(!r.shown())}
 // 첫 스크립트도 다 받지 못했으면 다시 여는 글씨가 남고, 스크립트가 돌면 거둔다
 assert.match(html,/<body><a id="cut" href="">다시 열기<\/a><script>/);assert.match(first,/\}calm\(\);/);
 // 스크립트가 돌면 여는 화면을 받기 전에도 글이 보이고, 여는 화면이 오면 거둔다. 끊겼다가 다시 받아져도 글로 돌아온다
 {const r=open(true);assert.match(r.cut.innerHTML,/가져오고 있어요/);const was=r.cut;r.text='a';r.tick(12);assert.equal(r.cut,was);r.tick();assert.ok(r.shown());r.text+='a';r.tick();assert.ok(!r.shown());assert.match(r.cut.innerHTML,/가져오고 있어요/);r.bare=false;r.text+='a';r.tick();assert.equal(r.cut,null)}
 // 문서가 끝난 것을 두 번 알아채도 안내는 한 번만 띄운다. 누르고 있던 단추가 바뀌지 않는다
 {const r=open(true,false,true),f=r.done;f();const was=r.cut;r.tick();f();assert.equal(r.cut,was)}
 // 첫 스크립트만 받고 문서가 끝나도 안내한다
 {const r=open(true,false,true);r.done();assert.ok(r.shown());assert.match(r.cut.querySelector('p').textContent,/다 받지 못했어요/)}
 // 여는 화면을 받던 중이면 단추의 글자까지 받았는지 알 수 없으므로 따로 안내한다. 여는 화면은 건드리지 않아, 안내를 띄운 것을 다시 받아지는 것으로 잘못 알지 않는다
 {const r=open(false,true);r.text='a';r.tick(13);assert.ok(r.cut);assert.ok(r.q('#again').hidden&&!r.q('#loading').classList.contains('failed'));r.tick(30);assert.ok(r.cut);r.text+='a';r.tick();assert.ok(!r.cut)}
 // 맨 위의 안내가 뜬 뒤 다음에 살피기 전에 방까지 받고 문서가 끝났으면, 그 안내를 거두고 하나만 보인다
 {const r=open(true);r.text='a';r.tick(13);assert.ok(r.cut);r.bare=false;r.done();assert.equal(r.cut,null);assert.ok(r.shown());assert.match(r.q('#loading p').textContent,/다 받지 못했어요/)}
 // 방을 보이기 시작한 뒤에 멈췄으면 다시 가리고, 뒤의 단추를 누를 수 없게 한다
 {const r=open();r.q('#loading').hidden=true;r.q('footer').hidden=false;r.failed('까닭');assert.ok(r.shown());assert.equal(r.q('#loading').hidden,false);assert.equal(r.q('footer').hidden,true);for(const t of ['header','main'])assert.equal(r.q(t).inert,true)}
 // 문서가 도중에 끝난 때와 다 받은 때
 for(const begun of [false,true]){
  const r=open();r.ready(.4,'호두네 방');if(begun)r.ready.begun=true;r.done();assert.equal(r.shown(),!begun);
  if(!begun){assert.match(r.q('#loading p').textContent,/다 받지 못했어요/);r.q('#again').onclick();assert.equal(r.again,1)}
  r.tick(30);assert.ok(r.stopped);assert.equal(r.shown(),!begun)
 }
 // 브라우저에서 받기를 멈추면 다 받았다는 알림 없이 문서만 끝난다
 {const r=open();r.doc.readyState='complete';r.tick();assert.ok(r.shown());assert.ok(r.stopped)}
 // 연결이 끊겨 문서가 더 자라지 않는 때. 느리게라도 자라면 기다리고, 다시 받아지면 안내를 거둔다
 const r=open();for(let i=0;i<60;i++){if(i%10===0)r.text+='a';r.tick();assert.ok(!r.shown())}
 r.tick(12);assert.ok(r.shown());assert.match(r.q('#loading p').textContent,/받다가 멈췄어요/);r.tick(40);assert.ok(r.shown());
 r.text+='a';r.tick();assert.ok(!r.shown());assert.match(r.q('#loading p').textContent,/가져오고 있어요/);
 r.tick(12);assert.ok(r.shown());r.ready(.5);assert.ok(!r.shown());r.ready.begun=true;r.tick();assert.ok(r.stopped);
 // 다 열리기 전에는 뒤의 단추를 누를 수 없다
 for(const tag of ['header','main'])assert.ok(html.includes(`<${tag} inert>`),tag);assert.ok(html.includes('<footer hidden>'))
});
test('모든 자산 바이트 일치',()=>{
 const pairs=[
  ['model','studio/linden/cat.glb'],
  ['atelier','studio/miniature/room.glb'],
  ['asset-light','studio/miniature/light.webp'],
  ['asset-wood','studio/miniature/wood.webp'],
  ['asset-wood_n','studio/miniature/wood_n.webp'],
  ['asset-linen','studio/miniature/linen.webp'],
  ['asset-linen_n','studio/miniature/linen_n.webp'],
  ['asset-plaster','studio/miniature/plaster.webp'],
  ['asset-plaster_n','studio/miniature/plaster_n.webp'],
  ['asset-view','studio/miniature/view.webp'],
  ['asset-env','studio/miniature/env.hdr'],
  ['asset-hand','studio/miniature/hand.bin'],
  ['asset-shade','studio/miniature/shade.webp'],
  ...['mackerel','tuxedo','sphynx','calico','tortie','siamese','silver'].map(n=>['pelt-'+n,`studio/linden/pelts/${n}.webp`]),
 ];
 // 앱이 꺼내는 방법 그대로, 나뉜 조각을 이어 원본과 견준다. 꺼낸 조각은 화면에서 지운다
 const parts=[...html.matchAll(/<script (?:id="([\w-]+)"|type="application\/octet-stream" data-more="([\w-]+)")[^>]*>([^<]*)<\/script>/g)].map(m=>({id:m[1],more:m[2],textContent:m[3],remove(){this.gone=true}}));
 const document={getElementById:id=>parts.find(p=>p.id===id&&!p.gone)??null,querySelectorAll:s=>parts.filter(p=>p.more&&!p.gone&&s===`script[data-more="${p.more}"]`)};
 const take=new Function('document',stripTypeScriptTypes(readFileSync(join(root,'src/pack.ts'),'utf8')).replaceAll('export ','')+';return take')(document);
 for(const [id,rel] of pairs){
  const expected=readFileSync(join(root,rel));
  assert.ok(extract(id).equals(expected),`바이트 불일치: ${id}`);const got=Buffer.from(take(id),'base64');assert.ok((id==='asset-hand'?gunzipSync(got):got).equals(expected),`꺼낸 것이 다름: ${id}`);assert.equal(take(id),null);
 }
 assert.equal(take('asset-cat'),readFileSync(join(root,'studio/miniature/cat.json'),'utf8').trim());
 assert.ok(parts.filter(p=>p.more).length>5);assert.deepEqual(parts.filter(p=>!p.gone).map(p=>p.id??p.more),[]);
});

test('room.glb 노드 수와 정점 속성 확인',()=>{
 const glb=extract('atelier');
 const len=glb.readUInt32LE(12);
 const json=JSON.parse(glb.subarray(20,20+len).toString('utf8'));
 const expectedNodes=['Lit_Map','Lit_Vertex','Full_Map','Full_Vertex','Full_Hanging'].sort();
 assert.deepEqual(json.nodes.map(n=>n.name).sort(),expectedNodes);
 const uvNodes=new Set(['Lit_Map','Full_Map']);
 const colNodes=new Set(['Lit_Vertex','Full_Vertex','Full_Hanging']);
 for(const node of json.nodes){
  const mesh=json.meshes[node.mesh];
  for(const prim of mesh.primitives){
   if(uvNodes.has(node.name))assert.ok(prim.attributes.TEXCOORD_0!==undefined,`${node.name}: TEXCOORD_0 없음`);
   if(node.name==='Lit_Map')assert.ok(prim.attributes.TEXCOORD_1!==undefined,'Lit_Map: TEXCOORD_1 없음');
   if(colNodes.has(node.name))assert.ok(prim.attributes.COLOR_0!==undefined,`${node.name}: COLOR_0 없음`);
  }
 }
});
test('열지 못했다는 안내가 화면보다 길면 끝까지 내려 볼 수 있다',()=>{
 const css=readFileSync(root+'src/style.css','utf8'),rule=/#loading\.failed\{([^}]*)\}/.exec(css)?.[1]??'';assert.match(rule,/overflow-y:auto/);assert.match(rule,/justify-content:safe center/)
});
test('낮은 화면에서도 여는 화면의 막대가 눌리지 않고, 끊긴 것을 알리는 안내를 밀어 볼 수 있다',()=>{
 const css=readFileSync(join(root,'src/style.css'),'utf8');assert.match(css,/#loading \.meter\{flex:none;/);assert.match(css,/@media\(max-height:300px\)\{#loading\{gap:10px/);
 assert.match(html,/c\.style\.cssText='[^']*overflow:auto;padding:calc\(50vh - 80px\) 24px 0;/)
});
