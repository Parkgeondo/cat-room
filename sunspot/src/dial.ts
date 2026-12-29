/** 집중 시간을 돌려서 고르는 다이얼. 한 바퀴가 120분이고 5분마다 걸린다 */
export const LEFTMOST=5,RIGHTMOST=120,NOTCH=5;
/** 5분 단위로 맞추고, 고를 수 있는 끝을 넘지 않게 한다 */
export const snap=(m:number)=>Math.min(RIGHTMOST,Math.max(LEFTMOST,Math.round(m/NOTCH)*NOTCH));
/** 다이얼 가운데에서 (x, y)만큼 떨어진 곳이 가리키는 분. 맨 위가 0이고 시계 방향으로 는다 */
export const minuteAt=(x:number,y:number)=>((Math.atan2(x,-y)/(2*Math.PI)+1)%1)*RIGHTMOST;
/** 막 누른 곳의 분. 맨 위는 0분이면서 120분이므로 지금 고른 시간에서 가까운 쪽으로 본다 */
export const grabbed=(at:number,now:number)=>{const near=NOTCH/2;return now>RIGHTMOST/2&&at<near?at+RIGHTMOST:now<=RIGHTMOST/2&&at>RIGHTMOST-near?at-RIGHTMOST:at};
/** 끄는 손을 따라간다. 맨 위를 지나도 120분에서 5분으로 건너뛰지 않게, 앞의 자리(raw)에서 가까운 쪽으로 잇는다 */
export const follow=(raw:number,at:number)=>{const by=((at-raw)%RIGHTMOST+RIGHTMOST*1.5)%RIGHTMOST-RIGHTMOST/2;return raw+by};
/** 글쇠를 눌렀을 때의 분. 다이얼이 쓰지 않는 글쇠면 undefined */
export const keyed=(key:string,now:number)=>{
 const by=({ArrowUp:NOTCH,ArrowRight:NOTCH,ArrowDown:-NOTCH,ArrowLeft:-NOTCH,PageUp:15,PageDown:-15} as Record<string,number>)[key];
 return by?snap(now+by):key==='Home'?LEFTMOST:key==='End'?RIGHTMOST:undefined
};

const R=88,ROUND=2*Math.PI*R;
/** 다이얼을 만든다. 고른 분이 바뀔 때마다 change 를 부른다 */
export function dial(first:number,change:(m:number)=>void){
 const el=document.createElement('div');let now=first,raw=first,held=-1;
 el.className='dial';el.tabIndex=0;
 for(const [k,v] of Object.entries({role:'slider','aria-label':'집중 시간','aria-valuemin':LEFTMOST,'aria-valuemax':RIGHTMOST}))el.setAttribute(k,String(v));
 const ticks=Array.from({length:RIGHTMOST/NOTCH},(_,i)=>`<path class="${i%6?'':'long'}" d="M0-${i%6?68:66}V-${i%6?64:59}" transform="rotate(${i*360*NOTCH/RIGHTMOST})"/>`).join('');
 el.innerHTML=`<svg viewBox="-108 -108 216 216" aria-hidden="true"><circle class="rail" r="${R}"/><circle class="arc" r="${R}" transform="rotate(-90)"/><g class="ticks">${ticks}</g><circle class="knob" r="14"/></svg><p aria-hidden="true"><b></b>분</p>`;
 const arc=el.querySelector<SVGElement>('.arc')!,knob=el.querySelector<SVGElement>('.knob')!,text=el.querySelector('b')!;
 function set(m:number){
  now=m;const a=m/RIGHTMOST*2*Math.PI;
  arc.setAttribute('stroke-dasharray',`${m/RIGHTMOST*ROUND} ${ROUND}`);
  knob.setAttribute('cx',String(Math.sin(a)*R));knob.setAttribute('cy',String(-Math.cos(a)*R));
  text.textContent=String(m);el.setAttribute('aria-valuenow',String(m));el.setAttribute('aria-valuetext',m+'분')
 }
 const pick=(m:number)=>{if(m!==now){set(m);change(m)}};
 const from=(e:PointerEvent)=>{const b=el.getBoundingClientRect();return [e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2,b.width/2] as const};
 el.onpointerdown=e=>{
  const [x,y,half]=from(e);
  // 가운데의 숫자는 어느 쪽을 가리키는지 알 수 없으므로 듣지 않는다
  if(held>=0||Math.hypot(x,y)<half*.42)return;
  held=e.pointerId;el.setPointerCapture(held);raw=grabbed(minuteAt(x,y),now);pick(snap(raw))
 };
 el.onpointermove=e=>{if(e.pointerId!==held)return;const [x,y,half]=from(e);if(Math.hypot(x,y)<half*.15)return;raw=follow(raw,minuteAt(x,y));pick(snap(raw))};
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{if(e.pointerId===held)held=-1};
 el.onkeydown=e=>{const m=keyed(e.key,now);if(m===undefined)return;e.preventDefault();pick(m)};
 set(first);return {el,set}
}
