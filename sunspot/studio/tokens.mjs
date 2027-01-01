// style.css 의 토큰 값을 DESIGN.md 에 옮긴다. 맨 위에는 구글 DESIGN.md 형식의 값을, '그 밖의 값'에는 그 형식에 칸이 없는 값을 적는다. sunspot 폴더에서: node studio/tokens.mjs
// 값은 style.css 에서만 고친다. 옮기지 않으면 tests/tokens.test.mjs 가 알린다
import {readFileSync,writeFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';
const NOTE='값 시작: node studio/tokens.mjs 가 채운다. 손으로 고치지 않는다',TOP=['# '+NOTE+'\n','# 값 끝'],REST=['<!-- '+NOTE+' -->\n\n','\n<!-- 값 끝 -->'];
export const read=css=>[...css.replaceAll('\r','').match(/:root\{([\s\S]*?)\n\}/)[1].matchAll(/\/\*\s*([\s\S]*?)\s*\*\/|--([\w-]+):([^;]+);/g)].map(([,note,name,value])=>note?{note}:{name,value:value.trim()});
export function values(css){
 const all=read(css),of=p=>all.filter(t=>t.name?.startsWith(p)).map(t=>[t.name.slice(p.length),t.value]),get=n=>all.find(t=>t.name===n).value;
 const num=v=>v.replace(/^(-?)\./,'$10.'),font=n=>get('font-'+n).split(',')[0],o=['colors:',`  primary: "${get('color-fill-main')}" # 가장 중요한 단추. fill-main 과 같다`];
 // 색은 style.css 의 설명 글까지 함께 옮긴다. 색 다음에 나오는 설명은 색의 것이 아니다
 const last=all.findLastIndex(t=>t.name?.startsWith('color-'));
 for(const t of all.slice(0,last+1))if(t.note)o.push('  # '+t.note);else if(t.name.startsWith('color-'))o.push(`  ${t.name.slice(6)}: "${t.value}"`);
 o.push('typography:');
 for(const [n,v] of of('font-size-'))if(/^[\d.]+px$/.test(v)){const clock=/^(dial|clock)/.test(n);o.push(`  ${n}:`,`    fontFamily: ${font(clock?'clock':'body')}`,`    fontSize: ${v}`);if(!clock)o.push(`    letterSpacing: ${num(get('font-tracking-body'))}`)}
 o.push('rounded:',...of('radius-').map(([n,v])=>`  ${n}: ${v}`),'spacing:',...of('space-').map(([n,v])=>`  space-${n}: ${v}`));
 const rest=['| 무엇 | 이름 | 값 |','|---|---|---|'];
 const plain=v=>v.replace(/var\(--color-([\w-]+)\)/g,'$1');
 for(const [what,p] of [['높이와 크기','size-'],['굵기','font-weight-'],['그림자','shadow-'],['흐림','blur-']])for(const [n,v] of of(p))rest.push(`| ${what} | \`${p==='size-'||p==='font-weight-'?n:p+n}\` | ${plain(v)} |`);
 rest.push(`| 시계 글자 | \`clock\` | ${get('font-size-clock')} |`,`| 시계 자간 | \`tracking-clock\` | ${num(get('font-tracking-clock'))} |`);
 return {top:o.join('\n'),rest:rest.join('\n')}}
const put=(md,[open,shut],text)=>{const a=md.indexOf(open),b=md.indexOf(shut,a);if(a<0||b<a)throw Error('DESIGN.md 에서 값 칸을 찾지 못했어요');return md.slice(0,a)+open+text+'\n'+md.slice(b)};
export const fill=(md,css)=>{const v=values(css);return put(put(md,TOP,v.top),REST,v.rest)};
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const md=readFileSync('DESIGN.md','utf8').replaceAll('\r',''),next=fill(md,readFileSync('src/style.css','utf8'));
 if(next===md)console.log('이미 같아요');else{writeFileSync('DESIGN.md',next);console.log('DESIGN.md 의 값을 고쳤어요')}}
