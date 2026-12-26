import {rigTransform} from '../willow/rig.mjs';import {rolldown} from 'rolldown';
import {readFileSync,writeFileSync} from 'node:fs';
const file=p=>readFileSync(p,'utf8');
const asset=p=>readFileSync((p==='cat'?'studio/linden/':'studio/solstice/')+p+'.glb').toString('base64');
const bundle=await rolldown({input:'src/main.ts',platform:'browser',plugins:[{
 name:'stride',transform(code,id){
  if(id.endsWith('rig_tabby.json'))return file('studio/linden/rig.json');
  const result=rigTransform(code,id);
  if(result)return result;
  if(id.endsWith('hodu.ts'))return code
   .replace("PUPIL_W0:'0.025',PUPIL_W1:'0.112',PUPIL_H0:'0.092',PUPIL_H1:'0.116'", "PUPIL_W0:'0.020',PUPIL_W1:'0.104',PUPIL_H0:'0.087',PUPIL_H1:'0.109'")
   .replace('Math.max(.28,size+.18+.035*smile)','Math.max(.23,size+.10+.027*smile)')
   .replace('vec3(1.2)*(1.-smoothstep(.013,.022','vec3(.62,.59,.51)*(1.-smoothstep(.007,.016')
   .replace('vec3(.34)*(1.-smoothstep(.005,.012','vec3(.135)*(1.-smoothstep(.003,.009')
   .replace('vec3(.63,.80,.32)','vec3(.60,.73,.39)')
   .replace('(.72+.32*gleam+.05*streak)','(.78+.24*gleam+.03*streak)')
   .replace('col=col*.35','col=col*.29')
   .replace('v[k.Blink]=close;',"v[k.Blink]=close;v[k.Support]=sit?1-(1-T.MathUtils.smoothstep(sit.weight('sit'),.11,.53)*(1-T.MathUtils.smoothstep(sit.weight('sit'),.58,1)))*(1-T.MathUtils.smoothstep(sit.weight('loaf'),.11,.53)*(1-T.MathUtils.smoothstep(sit.weight('loaf'),.49,1))):0;").replace("sit.weight('sit'),.12,.97","sit.weight('sit'),.58,1").replace("sit.weight('loaf'),.44,1","sit.weight('loaf'),.41,1");
  if(id.replaceAll('\\','/').endsWith('/src/scene.ts')){
   const out=code.replace('cat.clipWalk=true','cat.clipWalk=false').replace("import {furnish,softShadow}", "import {furnish} from '../studio/solstice/study';\nimport {softShadow}")
   .replace('const dust=furnish(scene);','const dust=await furnish(scene);')
   .replace('focus?.244:.316','focus?.239:.318').replace('pitch=.285','pitch=.337')
   .replace('Math.max(.902','Math.max(.885').replace(':.91);',':.936);');
   if(!out.includes('await furnish(scene)'))throw Error('배경 모듈을 찾지 못했습니다.');
   return out;
  }
 }
}]});
const {output}=await bundle.generate({format:'iife',minify:true});
await bundle.close();
if(output.length!==1)throw Error('스크립트 묶음 오류');
let page=file('index.html').replace('볕자리 3D','볕자리 | 호두의 서재 4').replace('/*STYLE*/',()=>file('src/style.css'))
 .replace('<script id="model"',()=>'<script id="atelier" type="application/octet-stream">'+asset('room')+'</script><script id="model"')
 .replace('_BASE64_',()=>asset('cat')).replace('/*SCRIPT*/',()=>output[0].code.replaceAll('</script','<\\/script'));
writeFileSync('../docs/index.html',page);

