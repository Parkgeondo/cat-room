import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fill,read,values} from '../studio/tokens.mjs';
const css=readFileSync('src/style.css','utf8'),md=readFileSync('DESIGN.md','utf8').replaceAll('\r','');

test('DESIGN.md 에 적힌 값이 style.css 와 같다',()=>{
 assert.equal(md,fill(md,css),'값이 달라요. node studio/tokens.mjs 를 돌려 주세요');
});
test('style.css 의 색, 글자 크기, 둥글기, 간격이 빠짐없이 적힌다',()=>{
 const out=Object.values(values(css)).join('\n');
 for(const {name,value} of read(css).filter(t=>/^(color|font-size|radius|space|size|font-weight|shadow|blur)-/.test(t.name??'')))if(!value.includes('var('))assert.ok(out.includes(value),name+' '+value);
});
test('색을 고치고 옮기지 않으면 알아챈다',()=>{
 const other=css.replace('--color-accent-brick:#b4572b','--color-accent-brick:#123456');
 assert.notEqual(other,css);assert.notEqual(fill(md,other),md);
});
