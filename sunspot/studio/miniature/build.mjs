import {edit,tune} from './tune.mjs';
import {rolldown} from 'rolldown';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

const file=p=>readFileSync(p,'utf8');
const b64=p=>readFileSync(p).toString('base64');

const PELTS=['mackerel','tuxedo','sphynx','calico','tortie','siamese','silver'];
const ASSETS=['light','drape','shade','wood','linen','plaster','view','env'];

const toss=process.argv[3]==='--toss'?await import('../../toss/plugin.mjs'):null;
const bundle=await rolldown({input:'src/main.ts',platform:'browser',plugins:[...(toss?[toss.plugin]:[]),{
 name:'miniature',transform(code,id){
  const cat=tune(code,id);if(cat)return cat;
  if(id.replaceAll('\\','/').endsWith('/src/scene.ts')){
   let out=code;
   out=edit(out,'cat.clipWalk=true','cat.clipWalk=false','scene: clipWalk');
   out=edit(out,'import {furnish,softShadow}',"import {furnish} from '../studio/miniature/study';\nimport {softShadow}",'scene: furnish import');
   out=edit(out,'const dust=furnish(scene);','const dust=await furnish(scene,renderer);','scene: furnish call');
   out=edit(out,'.04,12)','.04,40)','scene: camera far');
   out=edit(out,'focus?.244:.316','focus?.239:.318','scene: elevation');
   out=edit(out,'pitch=.285','pitch=.337','scene: pitch');
   out=edit(out,'Math.max(.902','Math.max(.885','scene: camera height');
   out=edit(out,':.91);',':.936);','scene: cat spawn z');
   return out;
  }
 }
}]});

const {output}=await bundle.generate({format:'iife',minify:true});
await bundle.close();
if(output.length!==1)throw Error('스크립트 묶음 오류');

const assetTags=[
 `<script id="asset-cat" type="application/json">${file('studio/miniature/cat.json').trim()}</script>`,
 `<script id="atelier" type="application/octet-stream">${b64('studio/miniature/room.glb')}</script>`,
 // 그림과 달리 눌러 두지 않은 자료라 눌러 담는다. 푸는 곳은 src/pack.ts 의 unzip
 `<script id="asset-hand" type="application/octet-stream" data-gzip>${gzipSync(readFileSync('studio/miniature/hand.bin'),{level:9}).toString('base64')}</script>`,
 ...ASSETS.map(name=>{
  const ext=name==='env'?'.hdr':'.webp';
  const mime=name==='env'?'application/octet-stream':'image/webp';
  return `<script id="asset-${name}" type="application/octet-stream" data-type="${mime}">${b64('studio/miniature/'+name+ext)}</script>`;
 }),
 ...PELTS.map(name=>`<script id="pelt-${name}" type="application/octet-stream">${b64('studio/linden/pelts/'+name+'.webp')}</script>`),
].join('');

let page=file('index.html');
// 앱이 읽지 않는 것은 담지 않는다. 줄인 스크립트에서 줄이 바뀌는 곳은 셰이더 글뿐이라, 줄 앞의 빈칸과 설명을 빼도 하는 일은 같다
const bare=code=>code.replace(/\r/g,'').replace(/\/\* ?@__PURE__ ?\*\//g,' ').replace(/\n[ \t]*\/\/[^\n`]*(?=\n)/g,'').replace(/([;{}])[ \t]*\/\/ [^\n`]*(?=\n)/g,'$1').replace(/\n[ \t]+/g,'\n').replace(/\n{2,}/g,'\n');
page=edit(page,'/*STYLE*/',file('src/style.css').replace(/\/\*[^]*?\*\//g,'').replace(/\s*\n\s*/g,'\n'),'html: style');
page=edit(page,'<!--ROLL-->',file('studio/miniature/roll.svg'),'html: roll');
// 담긴 것을 받을 때마다 여는 화면의 막대가 찬다. 큰 파일은 조각으로 나누어 담아 막대가 고르게 가게 한다 (꺼내는 곳은 src/pack.ts)
const PIECE=1.2e6,packed=assetTags+`<script id="model" type="application/octet-stream">${b64('studio/linden/cat.glb')}</script>`;let got=0;
const step=n=>{got+=n;return `<script>ready(${(.04+.66*got/packed.length).toFixed(3)})</script>`};
const pieces=packed.replace(/(<script id="([\w-]+)"[^>]*>)([^<]*)<\/script>/g,(all,open,id,text)=>{
 let out='';for(let i=0;i<text.length;i+=PIECE){const part=text.slice(i,i+PIECE);out+=(i?`<script type="application/octet-stream" data-more="${id}">`:open)+part+'</script>'+step(part.length)}return out});
page=edit(page,'<script id="model" type="application/octet-stream">_BASE64_</script>',pieces,'html: assets');
page=edit(page,'/*SCRIPT*/',(toss?await toss.wrap(bare(output[0].code)):bare(output[0].code)).replaceAll('</script','<\\/script'),'html: script');

writeFileSync(process.argv[2]||'../docs/index.html',page);
