import {Ray,Vector3} from 'three';
import type {Acts} from '../../src/cat/acts';
import type {Cat} from '../../src/cat/cat';
import type {Petting} from '../../src/cat/petting';
import {homeSpot} from '../../src/cat/roam';
import {DOOR} from '../../src/world/things';

/** 행동이 고양이를 부릴 때 쓰는 것. mood 는 이어지는 상태다 (졸기, 마우스 보기, 알아서 지내기) */
export interface Stage{cat:Cat,acts:Acts,hand:Petting,clock:number,mood:''|'nap'|'mouse'|'free',look:Vector3|null,cam:Vector3}
type Step=Generator<void,void,void>;
export interface Play{id:string,name:string,note:string,run:(s:Stage)=>Step}

const V=Vector3;
function* wait(s:Stage,t:number):Step{const to=s.clock+t;while(s.clock<to)yield}
function* until(s:Stage,ok:()=>boolean,what:string,limit=12):Step{const to=s.clock+limit;while(!ok()){if(s.clock>to)throw Error(what);yield}}
const still=(s:Stage)=>!s.cat.isWalking&&!s.cat.sit?.pendingGoal;

/** 하던 것을 마치게 한다 */
function* settle(s:Stage):Step{
 s.mood='';s.look=null;s.hand.stop();s.acts.stop();
 yield* until(s,()=>!s.acts.kind,'하던 행동이 끝나지 않아요');
 yield* until(s,()=>still(s)&&s.cat.sit?.phase!=='exit','걸음이 멈추지 않아요',20);
 yield* until(s,()=>!s.cat.sit||s.cat.sit.phase==='hold','자세가 잡히지 않아요');
}
function* go(s:Stage,x:number,z:number):Step{
 if(!s.cat.setGoal(new V(x,s.cat.room.heightAt(x,z),z)))throw Error('그리로 가는 길이 없어요');
 yield;yield* until(s,()=>still(s)&&!s.cat.sit,'가려던 곳에 닿지 못했어요',25);
}
function* home(s:Stage):Step{const to=homeSpot(s.cat.skel.root.position,s.cat.yaw);yield* go(s,to.x,to.z)}
function* stand(s:Stage):Step{
 yield* settle(s);
 if(s.cat.sit){s.cat.standUp();yield* until(s,()=>!s.cat.sit,'일어서지 못했어요')}
}
/** 그 자세로 쉬게 한다. 이미 그 자세면 그대로 둔다 */
function* rest(s:Stage,kind:'sit'|'loaf'):Step{
 yield* settle(s);
 if(s.cat.sit&&s.cat.sit.kind!==kind&&!s.cat.shiftRest(kind))yield* stand(s);
 for(let n=0;!s.cat.sit;n++){
  if(n>3)throw Error('앉을 자리가 나오지 않아요');
  // 자리가 좁으면 앱처럼 가운데로 옮겨 앉는다
  if(n||Math.abs(s.cat.skel.root.position.x+.13)>.174||Math.abs(s.cat.skel.root.position.z)>.133)yield* home(s);
  const to=s.clock+2.5;while(!s.cat.sitDown(kind)&&s.clock<to)yield;
 }
 yield* until(s,()=>s.cat.sit?.phase==='hold'&&s.cat.sit.kind===kind,'자세가 잡히지 않아요');
}
function* act(s:Stage,kind:'yawn'|'lick'|'belly'):Step{
 yield* wait(s,.3);if(!s.acts.start(kind))throw Error('지금은 할 수 없어요');
}
const over=(s:Stage)=>until(s,()=>!s.acts.kind,'행동이 끝나지 않아요',40);

/** 걸을 곳. 방석 위에서 몸이 다 올라오는 자리들이다 */
const SPOTS=[-.35,-.1,.12,.4].flatMap(x=>[.02,.08].map(z=>[x,z]));
/** back 이 켜지면 가장 많이 돌아야 하는 곳, 아니면 가장 덜 도는 곳을 고른다 */
function spot(s:Stage,back:boolean){
 const {chest:c,yaw}=s.cat,far=(p:number[])=>Math.hypot(p[0]-c.x,p[1]-c.z),turn=(p:number[])=>Math.abs(Math.atan2(Math.sin(Math.atan2(p[0]-c.x,p[1]-c.z)-yaw),Math.cos(Math.atan2(p[0]-c.x,p[1]-c.z)-yaw)));
 const can=SPOTS.filter(p=>far(p)>.28);
 return can.sort((a,b)=>back?turn(b)-turn(a)||far(b)-far(a):turn(a)-far(a)-turn(b)+far(b))[0];
}
/** 뼈의 자리를 손으로 문지른다. from 은 고양이 앞이나 위에서 손이 뻗어 오는 곳 */
function* rub(s:Stage,at:(t:number)=>Vector3,time:number):Step{
 const ray=(t:number)=>new Ray(s.cam.clone(),at(t).sub(s.cam).normalize()),from=s.clock;
 s.hand.press(ray(0));while(s.clock<from+time){yield;s.hand.drag(ray(s.clock-from))}
 s.hand.release(false);yield* until(s,()=>!s.hand.busy,'손이 떨어지지 않아요');
}
const bone=(s:Stage,n:string)=>s.cat.skel.bone(n).getWorldPosition(new V());

export const PLAYS:{title:string,list:Play[]}[]=[
 {title:'자세',list:[
  {id:'stand',name:'서기',note:'가만히 서서 숨 쉬기',*run(s){yield* stand(s);yield* wait(s,2.5)}},
  {id:'sit',name:'앉기',note:'섰다가 앉기',*run(s){if(s.cat.sit)yield* stand(s);yield* wait(s,.4);yield* rest(s,'sit');yield* wait(s,1.5)}},
  {id:'loaf',name:'식빵 굽기',note:'앉았다가 발을 접고 엎드리기',*run(s){if(s.cat.sit?.kind!=='sit')yield* stand(s);yield* rest(s,'sit');yield* wait(s,.4);yield* rest(s,'loaf');yield* wait(s,1.5)}},
  {id:'rise',name:'일어서기',note:'앉거나 엎드린 자세에서 일어서기',*run(s){if(!s.cat.sit)yield* rest(s,'sit');yield* wait(s,.6);yield* stand(s);yield* wait(s,1)}},
  {id:'nap',name:'졸기',note:'식빵 자세로 눈 감고 고개 숙이기',*run(s){yield* rest(s,'loaf');s.mood='nap';yield* wait(s,6)}}]},
 {title:'이동',list:[
  {id:'walk',name:'걷기',note:'되도록 앞으로 곧게 걷기',*run(s){yield* settle(s);const [x,z]=spot(s,false);yield* go(s,x,z);yield* wait(s,.5)}},
  {id:'turn',name:'돌아서 걷기',note:'뒤쪽으로 돌아서 걷기',*run(s){yield* settle(s);const [x,z]=spot(s,true);yield* go(s,x,z);yield* wait(s,.5)}},
  {id:'trip',name:'나갔다 오기',note:'방석에서 내려가 문까지 갔다가 돌아오기',*run(s){yield* settle(s);yield* go(s,-1.35,DOOR);yield* wait(s,.5);yield* home(s);yield* wait(s,.5)}}]},
 {title:'버릇',list:[
  {id:'yawn',name:'하품',note:'앉아서 입을 끝까지 벌리기',*run(s){yield* rest(s,'sit');yield* act(s,'yawn');yield* over(s);yield* wait(s,.6)}},
  {id:'lick',name:'핥고 세수하기',note:'앞발을 핥고 얼굴 닦기',*run(s){yield* rest(s,'sit');yield* act(s,'lick');yield* over(s);yield* wait(s,.6)}},
  {id:'belly',name:'배 보이기',note:'옆으로 굴러 드러눕기',*run(s){yield* rest(s,'loaf');yield* act(s,'belly');yield* over(s);yield* wait(s,.6)}},
  {id:'kick',name:'뒷발 차기',note:'배를 만진 손을 껴안고 물며 차기',*run(s){
   yield* rest(s,'loaf');yield* act(s,'belly');yield* until(s,()=>s.acts.bare,'드러눕지 못했어요');yield* wait(s,.8);
   // 배 위에서 내려온 손을 붙잡게 한다. 뒤척이던 참이라 손이 빗나가면 손 없이 붙잡는다
   const belly=()=>bone(s,'spine_02');s.hand.press(new Ray(belly().add(new V(0,.6,0)),new V(0,-1,0)));
   for(const to=s.clock+1.2;!s.acts.hold&&s.clock<to;)yield;if(!s.acts.hold){s.hand.stop();s.acts.grab(belly())}
   yield* over(s);yield* wait(s,.6)}},
  {id:'meow',name:'야옹',note:'입을 벌려 울기 (소리는 없음)',*run(s){yield* rest(s,'sit');yield* wait(s,.3);if(!s.acts.meow())throw Error('지금은 울 수 없어요');yield* wait(s,1.8)}}]},
 {title:'반응',list:[
  {id:'look',name:'둘러보기',note:'왼쪽, 오른쪽, 위, 아래 보기',*run(s){
   yield* rest(s,'sit');const {chest:c,yaw}=s.cat;
   for(const [side,y,ahead] of [[.9,.3,.25],[-.9,.3,.25],[0,1.3,.6],[0,-.05,.3]]){s.look=new V(c.x+Math.sin(yaw)*ahead+Math.cos(yaw)*side,y,c.z+Math.cos(yaw)*ahead-Math.sin(yaw)*side);yield* wait(s,1.4)}
   s.look=null;yield* wait(s,1)}},
  {id:'mouse',name:'마우스 보기',note:'마우스를 눈과 고개로 따라가기',*run(s){yield* rest(s,'sit');s.mood='mouse';yield* wait(s,6)}},
  {id:'head',name:'머리 쓰다듬기',note:'손 쪽으로 고개 밀기',*run(s){yield* rest(s,'sit');yield* rub(s,t=>bone(s,'head').add(new V(.02*Math.sin(t*5),.03+.02*Math.cos(t*4),0)),4);yield* wait(s,1)}},
  {id:'back',name:'등 쓰다듬기',note:'어깨에서 엉덩이까지 쓸어 주기',*run(s){yield* rest(s,'sit');yield* rub(s,t=>bone(s,'spine_03').lerp(bone(s,'spine_01'),.5-.5*Math.cos(t*2.2)).add(new V(0,.03,0)),5);yield* wait(s,1)}}]},
 {title:'전체',list:[
  {id:'free',name:'알아서 지내기',note:'앱에서처럼 스스로 걷고 쉬고 버릇 하기',*run(s){yield* settle(s);s.mood='free';for(;;)yield}}]},
];
