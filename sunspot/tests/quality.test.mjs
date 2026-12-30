import test from 'node:test';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const load=async p=>{const b=await rolldown({input:p,platform:'browser'}),c=(await b.generate({format:'esm'})).output[0].code;await b.close();return import('data:text/javascript;base64,'+Buffer.from(c).toString('base64'))};
const {Quality,PHONE,WIDE}=await load('src/quality.ts'),{thin}=await load('src/cat/thin.ts'),T=await import('three');
/** cost 는 지금 단계에서 한 장에 걸리는 시간 (초) */
const run=(q,cost,frames=600,slow=.024)=>{const seen=[q.level];for(let i=0;i<frames;i++)if(q.tick(cost(q,i),slow))seen.push(q.level);return seen};

test('화질의 단계는 뒤로 갈수록 가볍고, 휴대폰은 처음부터 더 가볍다',()=>{
 for(const s of [PHONE,WIDE])for(let i=1;i<s.length;i++)assert.ok(s[i].ratio<s[i-1].ratio&&s[i].hair<s[i-1].hair);
 assert.ok(PHONE[0].ratio<WIDE[0].ratio&&PHONE[0].hair<WIDE[0].hair);
});
test('잘 돌아가면 그대로 두고, 끊기면 넉넉해질 때까지만 낮춘다',()=>{
 assert.deepEqual(run(new Quality(PHONE),()=>.0167),[0]);
 assert.deepEqual(run(new Quality(PHONE),q=>[.040,.030,.020,.015][q.level]),[0,1,2]);
 assert.deepEqual(run(new Quality(PHONE),q=>[.09,.07,.05,.04][q.level]),[0,1,2,3]);
});
test('낮춰도 빨라지지 않으면 되돌리고 더 건드리지 않는다',()=>{
 assert.deepEqual(run(new Quality(PHONE),()=>.0333),[0,1,0]);
 assert.deepEqual(run(new Quality(PHONE),q=>q.level?.0333:.045),[0,1,2,1]);
});
test('처음 몇 장과 어쩌다 한 번 멈춘 것, 일부러 느리게 그리는 집중 시간에는 낮추지 않는다',()=>{
 assert.deepEqual(run(new Quality(PHONE),(q,i)=>i<28?.4:.0167),[0]);
 assert.deepEqual(run(new Quality(PHONE),(q,i)=>i%10?.0167:.3),[0]);
 assert.deepEqual(run(new Quality(PHONE),()=>.0333,600,.042),[0]);
});
test('성긴 털은 있던 점만 잇고, 살갗에서 벗어나지 않고, 털이 없는 곳은 뺀다',async()=>{
 const g=new T.SphereGeometry(.2,96,64),pos=g.attributes.position,bare=i=>pos.getY(i)>.15,ix=await thin(g,i=>bare(i)?0:.01,[pos],.25,.0008);
 assert.ok(ix&&ix.length%3===0&&ix.length<g.index.count*.4,'면 '+ix?.length/3);assert.ok(ix.every(i=>i<pos.count));
 const p=[0,1,2].map(()=>new T.Vector3());let off=0;
 for(let t=0;t<ix.length;t+=3){p.forEach((v,c)=>v.fromBufferAttribute(pos,ix[t+c]));assert.ok(![0,1,2].every(c=>bare(ix[t+c])));off=Math.max(off,.2-p[0].add(p[1]).add(p[2]).length()/3)}
 assert.ok(off<.002,'벗어난 거리 '+off);
});
