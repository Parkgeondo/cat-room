import test from 'node:test';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const build=await rolldown({input:'src/stray.ts'}),code=(await build.generate({format:'esm'})).output[0].code;await build.close();
const {Stray,beside}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const S=1000,MIN=60*S;
/** 늘 같은 차례로 나오는 무작위 */
const dice=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
test('집중을 시작하고 조금 뒤에 놀러 왔다가, 머물고 나서 돌아간다',()=>{
 for(let seed=1;seed<60;seed++){
  let told=0;const s=new Stray(()=>'cheese',()=>told++,dice(seed)),turns=[];let had=false;
  for(let t=5*S;t<=5*S+50*MIN;t+=S/4){s.tick(true,t);if(!!s.cat!==had){had=!!s.cat;turns.push(t-5*S)}}
  assert.ok(turns[0]>=20*S&&turns[0]<=91*S,'처음 '+turns[0]);assert.ok(turns.length>=6);assert.equal(told,turns.length);
  for(let i=1;i<turns.length;i++){const d=(turns[i]-turns[i-1])/MIN;assert.ok(i%2?d>=4&&d<=9.01:d>=1&&d<=4.01,i+' '+d)}
 }
});
test('내 고양이나 바로 앞에 온 고양이와 같은 털은 오지 않는다',()=>{
 const seen=new Set();let mine='siamese',last='',id='';const s=new Stray(()=>mine,()=>{},dice(7));
 for(let t=1;t<2000*MIN;t+=S){s.tick(true,t);if(s.cat&&s.cat.id!==id){id=s.cat.id;const [coat,build]=s.cat.look.split(',');assert.notEqual(coat,mine);assert.notEqual(coat,last);assert.ok(['slim','plain','plump'].includes(build));last=coat;seen.add(coat)}}
 assert.equal(seen.size,7)
});
test('집중이 끝나면 바로 돌아가고, 다시 시작하면 처음부터 기다린다',()=>{
 let told=0;const s=new Stray(()=>'cheese',()=>told++,()=>.999);
 s.tick(true,1);s.tick(true,1+90*S);assert.ok(s.cat);s.tick(false,2+90*S);assert.equal(s.cat,null);assert.equal(told,2);s.tick(false,3+90*S);assert.equal(told,2);
 s.tick(true,200*S);s.tick(true,215*S);assert.equal(s.cat,null)
});
test('사람으로 보이지 않게 고양이의 털 이름으로 부른다',()=>{
 assert.equal(beside('삼색이'),'놀러 온 삼색이와 함께');assert.equal(beside('샴'),'놀러 온 샴과 함께');assert.equal(beside('생닭'),'놀러 온 생닭과 함께')
});
