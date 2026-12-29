import {rigTransform} from '../willow/rig.mjs';
import {readFileSync} from 'node:fs';

export function edit(code,from,to,label){
 if(!code.includes(from))throw Error(`치환 대상 없음: ${label}`);
 return code.replace(from,()=>to);
}

/** 앱이 고양이 코드에 적용하는 관절과 눈, 털빛의 값. 앱(build.mjs)과 행동 보기(studio/acts)가 함께 쓴다. 손댈 것이 없는 파일이면 undefined */
export function tune(code,id){
  if(id.endsWith('rig_tabby.json'))return readFileSync('studio/linden/rig.json','utf8');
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
   out=edit(out,'alb+=vec3(.066,.035,.012)*orange;','alb*=mix(vec3(1.),vec3(.92,.83,.62),orange);','hodu: fur tone');
   return out;
  }
}
