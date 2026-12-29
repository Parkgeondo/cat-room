import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const {snap,minuteAt,grabbed,follow,keyed}=await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(readFileSync('src/dial.ts','utf8'))));
test('다이얼은 맨 위에서 시계 방향으로 5분씩 늘고, 5분과 120분을 넘지 않는다',()=>{
 for(const [x,y,m] of [[0,-1,0],[1,0,30],[0,1,60],[-1,0,90]])assert.ok(Math.abs(minuteAt(x,y)-m)<1e-9,x+','+y);
 assert.equal(snap(27.4),25);assert.equal(snap(27.6),30);assert.equal(snap(0),5);assert.equal(snap(-30),5);assert.equal(snap(133),120)
});
test('다이얼을 끌다가 맨 위를 지나도 끝에서 끝으로 건너뛰지 않는다',()=>{
 // 110분에서 시계 방향으로 맨 위를 지난다
 let raw=110;for(const at of [115,119,3,20]){raw=follow(raw,at);assert.ok(snap(raw)>=115,at+' → '+snap(raw))}assert.equal(snap(raw),120);
 // 되돌리면 지난 만큼 돌아와서 다시 줄어든다
 for(const at of [3,118,100])raw=follow(raw,at);assert.equal(snap(raw),100);
 raw=10;for(const at of [4,118,100])raw=follow(raw,at);assert.equal(snap(raw),5);for(const at of [118,4,20])raw=follow(raw,at);assert.equal(snap(raw),20)
});
test('맨 위를 누르면 지금 시간에서 가까운 끝으로 가고, 글쇠로도 고를 수 있다',()=>{
 assert.equal(snap(grabbed(1,100)),120);assert.equal(snap(grabbed(1,25)),5);assert.equal(snap(grabbed(119,25)),5);assert.equal(snap(grabbed(119,100)),120);assert.equal(snap(grabbed(45,100)),45);
 assert.equal(keyed('ArrowUp',25),30);assert.equal(keyed('ArrowLeft',5),5);assert.equal(keyed('PageUp',115),120);assert.equal(keyed('Home',50),5);assert.equal(keyed('End',50),120);assert.equal(keyed('Tab',50),undefined)
});
