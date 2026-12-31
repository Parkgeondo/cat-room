// 일레븐랩스에서 받은 효과음 후보를 재고, 지금 쓰는 소리와 나란히 들어 볼 수 있는 페이지를 만든다. 앱은 고치지 않는다.
// sunspot 폴더에서: node ../.claude/skills/hodu-make/listen.mjs <후보 폴더> <결과 폴더> <넘지 않을 길이(초)> <넘지 않을 크기>
// 후보의 앞뒤 빈 곳은 잘라 내고, 가장 큰 곳을 <크기>에 맞춘다. ffmpeg 가 있어야 한다.
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {basename,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

const [from,to,long,loud]=process.argv.slice(2);if(!from||!to||!(+long>0)||!(+loud>0))throw Error('후보 폴더, 결과를 둘 폴더, 넘지 않을 길이와 크기를 적어 주세요');
const {rolldown}=await import(pathToFileURL(createRequire(resolve('package.json')).resolve('rolldown')).href);
const out=resolve(to);mkdirSync(out,{recursive:true});
const bundle=async(code,format,name)=>{
 const b=await rolldown({input:'entry',plugins:[{name:'entry',resolveId:i=>i==='entry'?i:null,load:i=>i==='entry'?code:null}]}),{output}=await b.generate({format,name});await b.close();return output[0].code
};
const path=p=>JSON.stringify(resolve(p).replaceAll('\\','/'));
const code=await bundle(`export * as voice from ${path('src/voice.ts')}`,'esm');
const {voice}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')),{RATE,LOUD}=voice;
const dice=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296};

/** 파일을 풀어 앞뒤의 빈 곳을 자르고 가장 큰 곳을 1로 맞춘다 */
function read(file){
 const b=execFileSync('ffmpeg',['-v','error','-i',file,'-ac','1','-ar',String(RATE),'-f','f32le','-'],{maxBuffer:1<<28}),x=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+(b.length&~3)));
 const top=x.reduce((m,v)=>Math.max(m,Math.abs(v)),0);if(!top)throw Error(file+'에 소리가 없다');
 let a=0,z=x.length-1;while(Math.abs(x[a])<top/100)a++;while(Math.abs(x[z])<top/200)z--;
 const y=x.slice(Math.max(0,a-RATE*.005),z+1),n=Math.min(y.length>>1,Math.round(RATE*.004));return y.map((v,i)=>v/top*Math.min(1,i/n,(y.length-1-i)/n));
}
const files=readdirSync(from).filter(f=>/\.(mp3|wav|opus|ogg|m4a)$/i.test(f)).sort();if(!files.length)throw Error(from+'에 소리 파일이 없다');
const want={쓰는곳:basename(resolve(from)),길이:+long,후보:Object.fromEntries(files.map(f=>[f.replace(/\.\w+$/,''),{크기:+loud,만들기:()=>read(join(from,f))}]))};
/** 앱에서 나는 크기로 맞춘 뒤 잰다. 길이는 가장 큰 곳의 200분의 1보다 작아질 때까지 */
function measure(x){
 let top=0,at=0;x.forEach((v,i)=>{if(Math.abs(v)>top){top=Math.abs(v);at=i}});
 let last=x.length-1;while(last>0&&Math.abs(x[last])<top/200)last--;
 const n=Math.round(RATE*.05);let sum=0,most=0;for(let i=0;i<x.length;i++){sum+=x[i]**2-(i>=n?x[i-n]**2:0);most=Math.max(most,sum)}
 return {long:last/RATE,top,body:Math.sqrt(most/n),rise:at/RATE*1000,edge:Math.max(Math.abs(x[0]),Math.abs(x.at(-1)))/(top||1),ok:x.every(Number.isFinite)}
}
/** 지금 쓰는 소리 가운데 셈해서 만드는 것 */
const now={
 '천에 앉기':[d=>voice.rustle(d,.25),LOUD.settle],'드러눕기':[d=>voice.rustle(d,1),LOUD.flop],'앞발로 잡기':[voice.grab,LOUD.grab],
 '나무 딛기':[d=>voice.step(d,true),LOUD.wood],'천 딛기':[d=>voice.step(d,false),LOUD.cloth],
 '서랍 열기':[d=>voice.drawer(d,false),LOUD.slide],'서랍 닫기':[d=>voice.drawer(d,true),LOUD.shut],
};
const rows=[];
const take=(group,name,make,loud)=>{const x=make(dice(1)).map(v=>v*loud);rows.push({group,name,x,...measure(x)})};
for(const [name,{만들기,크기}] of Object.entries(want.후보))take('후보',name,만들기,크기);
for(const [name,[make,loud]] of Object.entries(now))take('지금',name,make,loud);
const odd=r=>[!r.ok&&'숫자가 깨짐',r.edge>.03&&'앞뒤 끝이 딸깍거림',r.long>want.길이&&r.group==='후보'&&want.길이+'초보다 김',r.top>.35&&r.group==='후보'&&'너무 큼'].filter(Boolean).join(', ');
const cells=r=>[r.name,r.long.toFixed(2)+'초',r.top.toFixed(3),r.body.toFixed(3),r.rise.toFixed(0)+'ms',odd(r)||'없음'],head=['소리','길이','가장 큰 곳','들리는 크기','커지는 데','걸리는 점'];
const text=['# '+want.쓰는곳,'',...['후보','지금'].flatMap(g=>['## '+(g==='후보'?'후보':'지금 쓰는 소리'),'','| '+head.join(' | ')+' |','|'+head.map(()=>'---|').join(''),...rows.filter(r=>r.group===g).map(r=>'| '+cells(r).join(' | ')+' |'),''])].join('\n');
writeFileSync(join(out,'잰 결과.md'),text);console.log(text);

const wav=x=>{const b=Buffer.alloc(44+x.length*2);b.write('RIFF');b.writeUInt32LE(36+x.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(x.length*2,40);x.forEach((v,i)=>b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));return b};
const bell=await bundle(`export {chime} from ${path('src/bell.ts')}`,'iife','Bell'),safe=s=>String(s).replace(/[&<"]/g,c=>'&#'+c.charCodeAt(0)+';');
const list=g=>rows.map((r,i)=>[r,i]).filter(([r])=>r.group===g).map(([r,i])=>`<button data-i="${i}"><b>${safe(r.name)}</b><small>${r.long.toFixed(2)}초</small></button>`).join('');
writeFileSync(join(out,'들어 보기.html'),`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(want.쓰는곳)} 들어 보기</title>
<style>body{margin:0 auto;max-width:640px;padding:32px 20px;background:#fffaf1;color:#48311d;font:15px/1.6 Pretendard,'Malgun Gothic',sans-serif;word-break:keep-all}h1{font-size:22px;margin:0}h2{font-size:18px;margin:28px 0 8px}p{color:#766653;margin:4px 0}div{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}button{font:inherit;color:inherit;text-align:left;padding:14px;min-height:44px;border:1px solid #e5d9ca;border-radius:14px;background:#fffaf1;cursor:pointer}button:hover,button.on{background:#f4ead9;border-color:#b7865b}b,small{display:block}small{color:#766653}</style>
<h1>${safe(want.쓰는곳)}</h1><p>크기는 앱에서 소리를 60으로 두었을 때와 거의 같아요. 평소 쓰는 기기에서, 다른 일을 하면서 들어 보세요.</p>
<h2>후보</h2><div>${list('후보')}</div><h2>지금 쓰는 소리</h2><div><button data-c="focus"><b>집중 끝 알림</b></button><button data-c="break"><b>쉬는 시간 끝 알림</b></button>${list('지금')}</div>
<script>${bell.replaceAll('</script','<\\/script')}</script><script>
var S=${JSON.stringify(rows.map(r=>wav(r.x).toString('base64')))},ctx,quit;
document.querySelectorAll('button').forEach(function(b){b.onclick=async function(){ctx=ctx||new AudioContext();await ctx.resume();if(quit)quit();document.querySelectorAll('.on').forEach(function(e){e.className=''});b.className='on';
 if(b.dataset.c){quit=Bell.chime(ctx,ctx.destination,b.dataset.c).stop;return}
 var a=await ctx.decodeAudioData(Uint8Array.from(atob(S[b.dataset.i]),function(c){return c.charCodeAt(0)}).buffer),s=ctx.createBufferSource();s.buffer=a;s.connect(ctx.destination);s.onended=function(){b.className=''};s.start();quit=function(){try{s.stop()}catch(e){}}}});
</script></html>`);
console.log('들어 보기: '+join(out,'들어 보기.html'));
