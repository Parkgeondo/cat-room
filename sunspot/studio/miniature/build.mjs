import {rigTransform} from '../willow/rig.mjs';
import {rolldown} from 'rolldown';
import {readFileSync,writeFileSync} from 'node:fs';

const file=p=>readFileSync(p,'utf8');
const b64=p=>readFileSync(p).toString('base64');

function edit(code,from,to,label){
 if(!code.includes(from))throw Error(`치환 대상 없음: ${label}`);
 return code.replace(from,()=>to);
}

const ASSETS=['light','shade','wood','wood_n','linen','linen_n','plaster','plaster_n','view','env'];

const bundle=await rolldown({input:'src/main.ts',platform:'browser',plugins:[{
 name:'miniature',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return file('studio/linden/rig.json');
  const result=rigTransform(code,id);
  if(result)return result;
  if(id.endsWith('hodu.ts')){
   let out=code;
   out=edit(out,"PUPIL_W0:'0.025',PUPIL_W1:'0.112',PUPIL_H0:'0.092',PUPIL_H1:'0.116'","PUPIL_W0:'0.020',PUPIL_W1:'0.104',PUPIL_H0:'0.087',PUPIL_H1:'0.109'",'hodu: pupil bounds');
   out=edit(out,'Math.max(.28,size+.18+.035*smile)','Math.max(.23,size+.10+.027*smile)','hodu: pupil size');
   out=edit(out,'vec3(1.2)*(1.-smoothstep(.013,.022','vec3(.62,.59,.51)*(1.-smoothstep(.007,.016','hodu: glint main');
   out=edit(out,'vec3(.34)*(1.-smoothstep(.005,.012','vec3(.135)*(1.-smoothstep(.003,.009','hodu: glint sub');
   out=edit(out,'vec3(.63,.80,.32)','vec3(.60,.73,.39)','hodu: iris color');
   out=edit(out,'(.72+.32*gleam+.05*streak)','(.78+.24*gleam+.03*streak)','hodu: iris gleam');
   out=edit(out,'col=col*.35','col=col*.29','hodu: cornea mix');
   out=edit(out,'v[k.Blink]=close;',"v[k.Blink]=close;v[k.Support]=sit?1-(1-T.MathUtils.smoothstep(sit.weight('sit'),.11,.53)*(1-T.MathUtils.smoothstep(sit.weight('sit'),.58,1)))*(1-T.MathUtils.smoothstep(sit.weight('loaf'),.11,.53)*(1-T.MathUtils.smoothstep(sit.weight('loaf'),.49,1))):0;",'hodu: support morph');
   out=edit(out,"sit.weight('sit'),.12,.97","sit.weight('sit'),.58,1",'hodu: seated morph');
   out=edit(out,"sit.weight('loaf'),.44,1","sit.weight('loaf'),.41,1",'hodu: fold morph');
   out=edit(out,'alb+=vec3(.066,.035,.012)*orange;','alb*=mix(vec3(1.),vec3(.92,.83,.62),orange);','hodu: fur tone');
   return out;
  }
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
 `<script id="asset-hand" type="application/octet-stream">${b64('studio/miniature/hand.bin')}</script>`,
 ...ASSETS.map(name=>{
  const ext=name==='env'?'.hdr':'.webp';
  const mime=name==='env'?'application/octet-stream':'image/webp';
  return `<script id="asset-${name}" type="application/octet-stream" data-type="${mime}">${b64('studio/miniature/'+name+ext)}</script>`;
 }),
].join('');

let page=file('index.html');
page=edit(page,'볕자리 3D','볕자리 | 호두의 서재 4','html: title');
page=edit(page,'/*STYLE*/',file('src/style.css'),'html: style');
// 담긴 것을 받을 때마다 여는 화면의 막대가 찬다. 큰 파일은 조각으로 나누어 담아 막대가 고르게 가게 한다 (꺼내는 곳은 src/pack.ts)
const PIECE=1.2e6,packed=assetTags+`<script id="model" type="application/octet-stream">${b64('studio/linden/cat.glb')}</script>`;let got=0;
const step=n=>{got+=n;return `<script>ready(${(.04+.66*got/packed.length).toFixed(3)})</script>`};
const pieces=packed.replace(/(<script id="([\w-]+)"[^>]*>)([^<]*)<\/script>/g,(all,open,id,text)=>{
 let out='';for(let i=0;i<text.length;i+=PIECE){const part=text.slice(i,i+PIECE);out+=(i?`<script type="application/octet-stream" data-more="${id}">`:open)+part+'</script>'+step(part.length)}return out});
page=edit(page,'<script id="model" type="application/octet-stream">_BASE64_</script>',pieces,'html: assets');
page=edit(page,'/*SCRIPT*/',output[0].code.replaceAll('</script','<\\/script'),'html: script');

writeFileSync(process.argv[2]||'../docs/index.html',page);
