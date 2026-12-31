import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rolldown} from 'rolldown';
import {stripTypeScriptTypes} from 'node:module';
const b=await rolldown({input:'src/cat/looks.ts'}),bundle=(await b.generate({format:'esm'})).output[0].code;await b.close();
const {COATS,BUILDS,IRIS,parse,write,frame}=await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'));

test('고른 겉모습은 적었다가 읽어도 그대로이고, 모르는 값이면 처음 모습이 된다',()=>{
 for(const {id:coat} of COATS)for(const {id:build} of BUILDS)assert.deepEqual(parse(write({coat,build})),{coat,build});
 const first={coat:'cheese',build:'plain'};
 for(const s of [null,'','없는털,없는체형','{"coat":1}',',',',,','__proto__,constructor'])assert.deepEqual(parse(s),first,String(s));
 assert.deepEqual(parse('tuxedo'),{coat:'tuxedo',build:'plain'});assert.deepEqual(parse('x,plump'),{coat:'cheese',build:'plump'});
});
test('치즈와 보통은 모델 그대로이고, 살집은 날씬, 보통, 통통의 차례로 는다',()=>{
 assert.deepEqual(frame({coat:'cheese',build:'plain'}),[0,0,0,0,0]);
 for(const {id:coat} of COATS){const all=BUILDS.map(b=>frame({coat,build:b.id}));for(const k of [1,4])assert.ok(all[0][k]<all[1][k]&&all[1][k]<all[2][k]);assert.ok(all.flat().every(v=>Math.abs(v)<=1.4));assert.equal(IRIS[coat].length,3)}
});
test('셰이더의 털 번호는 고르는 차례와 같다',()=>{
 const code=readFileSync('src/cat/hodu.ts','utf8'),coats=readFileSync('src/cat/coats.ts','utf8');
 assert.equal(COATS.findIndex(c=>c.id==='sphynx'),3);assert.match(code,/uCoat==3/);
 assert.deepEqual(COATS.map(c=>c.id),['cheese','mackerel','tuxedo','sphynx','calico','tortie','siamese','silver']);
 assert.match(coats,/coat==='cheese'\)return Promise\.resolve\(null\)/);
 // 치즈 말고는 모두 그림이 있고, 빌드가 담으며, 크기가 같다
 const build=readFileSync('studio/miniature/build.mjs','utf8'),packed=/const PELTS=\[([^\]]*)\]/.exec(build)[1].match(/\w+/g);
 assert.deepEqual([...packed].sort(),COATS.slice(1).map(c=>c.id).sort());
 for(const id of packed){const b=readFileSync(`studio/linden/pelts/${id}.webp`);assert.equal(b.toString('latin1',8,15),'WEBPVP8',id);assert.deepEqual([b.readUInt16LE(26)&16383,b.readUInt16LE(28)&16383],[1536,1536],id)}
});
test('여러 창에서 고르면 저장소의 마지막 모습을 따르고, 저장하지 못하면 이 창에서 고른 것이 남는다',()=>{
 const main=readFileSync('src/main.ts','utf8').replaceAll('\r\n','\n'),i=main.indexOf('let wrote:'),code=stripTypeScriptTypes(main.slice(i,main.indexOf('/** 고를 것을 늘어놓는다',i)));
 const open=(box,said=[])=>({said,...new Function('localStorage','parse','write','lookKey','view','rack','toast','dressed',code+';return {fresh,wear}')(box,parse,write,'k',{wear(){}},()=>{},s=>said.push(s),()=>{})});
 const saved={},box={getItem:k=>saved[k]??null,setItem(k,v){saved[k]=v}},a=open(box),b=open(box);
 a.wear({...a.fresh(),coat:'tuxedo'});b.wear({...b.fresh(),build:'plump'});assert.equal(saved.k,'tuxedo,plump');
 // 늦게 온 알림이 가리키는 값이 아니라 지금 저장된 값을 입는다
 b.wear({...b.fresh(),coat:'sphynx'});a.wear({...a.fresh(),coat:'mackerel'});b.wear(b.fresh(),false);assert.deepEqual(b.fresh(),{coat:'mackerel',build:'plump'});assert.equal(saved.k,'mackerel,plump');
 for(const shut of [{getItem:()=>null,setItem(){throw Error('가득 참')}},{getItem(){throw Error('막힘')},setItem(){throw Error('막힘')}}]){const c=open(shut);c.wear({...c.fresh(),coat:'tuxedo'});c.wear({...c.fresh(),build:'slim'});assert.deepEqual(c.fresh(),{coat:'tuxedo',build:'slim'});assert.equal(c.said.length,2)}
 // 여는 사이 다른 창에서 바꾼 것도 고양이에게 입힌다
 assert.ok(main.includes('},look);view.wear(look);')&&main.includes('if(e.key===lookKey)wear(fresh(),false)'));
});
