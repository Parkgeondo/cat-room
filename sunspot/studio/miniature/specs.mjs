// 앱이 쓰는 안경 모양(props.ts의 glasses)을 bake.py에 건네준다. 점과 면을 JSON 한 줄로 쓴다.
import {rolldown} from 'rolldown';
import {fileURLToPath} from 'node:url';

const build=await rolldown({input:fileURLToPath(new URL('props.ts',import.meta.url)),logLevel:'silent'});
const {code}=(await build.generate({format:'esm'})).output[0];
await build.close();
const {glasses}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {wire,tips,pads}=glasses();
process.stdout.write(JSON.stringify({wire,tips,pads},(k,v)=>['UV','L','shade'].includes(k)?undefined:v));
