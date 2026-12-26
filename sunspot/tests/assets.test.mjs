import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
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
 return Buffer.from(parts.map(m=>m[1]).join(''),'base64');
}

test('HTML 용량과 남은 자리표시자 확인',()=>{
 assert.ok(raw.length<=18*1024*1024,`크기 초과: ${raw.length}`);
 for(const marker of ['_BASE64_','/*SCRIPT*/','/*STYLE*/']){
  assert.ok(!html.includes(marker),`남은 자리표시자: ${marker}`);
 }
});

test('여는 화면은 큰 파일보다 먼저 나오고, 막대는 줄지 않고 고르게 찬다',()=>{
 const steps=[...html.matchAll(/<script>ready\(([\d.]+)\)<\/script>/g)],at=steps.map(m=>Number(m[1]));
 assert.ok(html.indexOf('id="loading"')<html.indexOf('id="atelier"')&&html.indexOf('function ready(')<steps[0].index);
 assert.ok(at.length>=15&&at.at(-1)<=.7,at.join());
 for(let i=1;i<at.length;i++)assert.ok(at[i]>=at[i-1]&&at[i]-at[i-1]<.08,`${at[i-1]} 다음 ${at[i]}`);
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
 ];
 for(const [id,rel] of pairs){
  const actual=extract(id);
  const expected=readFileSync(join(root,rel));
  assert.ok(actual.equals(expected),`바이트 불일치: ${id}`);
 }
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
