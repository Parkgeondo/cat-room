// 행동 보기를 연다: npm run acts  →  http://127.0.0.1:5174
// 앱과 같은 관절 설정(studio/miniature/tune.mjs)을 거치므로 움직임이 앱과 같다. 만들어지는 파일은 없고 공개되는 docs/ 와도 상관없다
import {createServer} from 'vite';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tune} from '../miniature/tune.mjs';

const root=fileURLToPath(new URL('../..',import.meta.url));process.chdir(root);
const pack=(id,path)=>`<script id="${id}" type="application/octet-stream">${readFileSync(path).toString('base64')}</script>`;

const server=await createServer({
 configFile:false,root:'studio/acts',cacheDir:root+'node_modules/.vite-acts',
 server:{host:'127.0.0.1',port:Number(process.env.PORT)||5174,strictPort:true,fs:{allow:[root]}},
 plugins:[{
  name:'acts',enforce:'pre',
  transform:(code,id)=>tune(code,id.split('?')[0]),
  transformIndexHtml:{order:'pre',handler:html=>html.replace('<!--ASSETS-->',()=>pack('asset-hand','studio/miniature/hand.bin')
   +readdirSync('studio/linden/pelts').filter(f=>f.endsWith('.webp')).map(f=>pack('pelt-'+f.slice(0,-5),'studio/linden/pelts/'+f)).join(''))},
  configureServer(s){
   // 모델이나 관절, 털 그림을 새로 넣으면 화면도 새로 연다
   s.watcher.add(['cat.glb','rig.json','pelts'].map(f=>root+'studio/linden/'+f));
   s.watcher.on('change',f=>{if(/cat\.glb$|rig\.json$|\.webp$/.test(f)){s.moduleGraph.invalidateAll();s.ws.send({type:'full-reload'})}});
   s.middlewares.use('/cat.glb',(_,res)=>{res.setHeader('Content-Type','model/gltf-binary');res.end(readFileSync('studio/linden/cat.glb'))});
  },
 }],
});
await server.listen();server.printUrls();
