// 앱과 같은 관절 설정(rigTransform)을 적용한 고양이의 움직임을 잰다.
import {Sole,makeCushions} from '../src/world/cushion';
import {BufferAttribute,BufferGeometry,Matrix4,Quaternion,Ray,Vector3} from 'three';
import type {Object3D,SkinnedMesh} from 'three';
import type {CatSkeleton} from '../src/cat/skeleton';
import {shapeMouth} from '../src/cat/mouth';
import {Acts} from '../src/cat/acts';
import type {Act} from '../src/cat/acts';
import {Cat} from '../src/cat/cat';
import {Habits} from '../src/cat/habits';
import {Petting} from '../src/cat/petting';
import {type Ears,Noises} from '../src/cat/noises';
import type {Sound} from '../src/voice';
import {bonesFromJson} from '../src/cat/modelCat';
import {Roam,homeSpot,leaving} from '../src/cat/roam';
import rig from '../src/cat/rig_tabby.json';
import {NavGrid} from '../src/world/nav';
import {Room} from '../src/world/room';
import {seeded} from './check';
const DT=1/120;
/** 걷는 도중에 다시 부르는 동선: 놓는 자리(x, z, 방향), 지나는 곳(x, z, 칸 수), 마지막 목적지(x, z) */
type Recall={place:number[],via:number[][],to:number[]};
export function measure(seed:number,mode:'정해진'|'자유'|'무작위'|'짧은'|'전환'|'유턴'|'곧게'|Recall='정해진'){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),nav=new NavGrid(room);
  const cat=new Cat(room,nav,{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});
  cat.clipWalk=false;
  const names=[...cat.skel.restLocalQ.keys()].filter(n=>!/^(ear|eye|jaw)/.test(n));
  const bones=names.map(n=>cat.skel.bone(n));
  const prev=bones.map(()=>new Quaternion()),vel=bones.map(()=>new Vector3());
  const q=new Quaternion(),d=new Quaternion(),w=new Vector3(),p=new Vector3();
  const paws=cat.legs.map(l=>l.chain.d.getWorldPosition(new Vector3()));
  let hop=0,warm=0,jumps=0,worst=0,where='',sink=0,time=0,pace=1,out=false,slip=0,slipAt='',bend=0,bendAt='',ease=0,left=-1,back=0;
  const planted=cat.legs.map(()=>0);
  let sinkAt='',hopAt='',late=0,lateAt='';const drag=cat.legs.map(()=>0);
  function step(n=1){
   for(let k=0;k<n;k++){
    // 앱과 같이 걸을 때 시간을 조금 빨리 돌린다 (scene.ts 의 pace)
    const hurry=cat.isWalking||cat.sit?.phase==='exit';
    pace+=((hurry?(out||Math.abs(cat.skel.root.position.x)>.45?1.57:1.14):1)-pace)*(1-Math.exp(-6*DT));
    cat.update(DT*pace);time+=DT;cat.skel.root.updateMatrixWorld(true);
    bones.forEach((b,i)=>{
     b.getWorldQuaternion(q);d.copy(q).multiply(prev[i].invert());prev[i].copy(q);
     if(d.w<0)d.set(-d.x,-d.y,-d.z,-d.w);
     const s=Math.hypot(d.x,d.y,d.z);w.set(d.x,d.y,d.z).multiplyScalar(s>1e-9?2*Math.atan2(s,d.w)/s*180/Math.PI:0);
     const j=p.copy(w).sub(vel[i]).length();vel[i].copy(w);
     if(warm>2){if(j>15)jumps++;if(j>worst){worst=j;where=names[i]+' '+time.toFixed(2)+'초 '+(cat.sit?cat.sit.kind+':'+cat.sit.phase:'서기·걷기')}}
    });
    cat.legs.forEach((l,i)=>{
     l.chain.d.getWorldPosition(p);const h=p.distanceTo(paws[i]);if(warm>2&&h>hop){hop=h;hopAt=l.id+' '+time.toFixed(2)+'초'}paws[i].copy(p);
     // 디딘 발이 디딘 자리에서 벗어난 거리
     planted[i]=l.planted?planted[i]+1:0;const e=p.distanceTo(l.pos);
     // 끌리는 채로 오래 버티면 발들이 서로 기다리는 것이다
     drag[i]=l.planted&&e>.008?drag[i]+DT:0;if(warm>2&&drag[i]>late){late=drag[i];lateAt=l.id+' '+time.toFixed(2)+'초'}
     if(planted[i]>1&&e>slip){slip=e;slipAt=l.id+' '+time.toFixed(2)+'초'}
    });
    for(let i=2;i<=10;i++){
     const axis=(k:number,v:Vector3)=>v.set(0,1,0).applyQuaternion(cat.skel.bone('tail_'+String(k).padStart(2,'0')).getWorldQuaternion(q));
     const a=axis(i-1,w).angleTo(axis(i,p))*180/Math.PI;
     if(warm>2&&a>bend){bend=a;bendAt=i+' '+time.toFixed(2)+'초 '+(cat.sit?cat.sit.kind+':'+cat.sit.phase:'서기·걷기')}
    }
    // 일어선 뒤 0.1초 동안 등이 한꺼번에 풀리는 정도 (rad)
    const arch=(cat as unknown as {arch:number}).arch;
    if(cat.sit){left=12;back=arch}else if(left>0){left--;ease=Math.max(ease,Math.abs(arch-back))}
    warm++;
    // 화면 밖으로 나간 동안은 벽 자리라서 뺀다
    if(warm>3&&Math.abs(cat.chest.x)<1)for(const n of names)if(n.startsWith('tail')){cat.skel.bone(n).getWorldPosition(p);const d=room.heightAt(p.x,p.z)-p.y;if(d>sink&&d<1){sink=d;sinkAt=n+' '+time.toFixed(2)+'초'}}
   }
  }
  function until(ok:()=>boolean,sec:number,what:string){for(let t=0;t<sec;t+=DT){if(ok())return;step()}throw Error(what+' 실패')}
  function go(x:number,z:number){
   if(!cat.setGoal(new Vector3(x,room.heightAt(x,z),z)))throw Error('이동 시작 실패');
   step(8);until(()=>!cat.sit&&!cat.isWalking,20,'도착 '+x);
  }
  if(typeof mode==='object'){cat.placeAt(mode.place[0],mode.place[1],mode.place[2]);step(60)}
  else if(mode!=='곧게'){
  cat.placeAt(-.111,.018,.936);step(120);
  cat.sitDown('sit');cat.tailRestSide=-1;until(()=>cat.sit?.phase==='hold',4,'앉기');step(120)}
  const shift=(kind:'sit'|'loaf')=>{
   let rear=0;const hip=()=>cat.skel.bone('pelvis').getWorldPosition(p).y,from=hip();
   if(!cat.shiftRest(kind))throw Error('옮기기 거절 '+kind);
   for(let k=0;k<3/DT&&cat.sit?.phase!=='hold';k++){step();rear=Math.max(rear,hip()-from)}
   if(cat.sit?.kind!==kind||cat.sit.phase!=='hold')throw Error('옮기기 실패 '+kind);
   return rear;
  };
  // 처음 자리로 옮겨 놓는다 (옮겨 놓은 순간의 튐은 재지 않는다)
  const again=()=>{cat.placeAt(-.111,.018,.936);warm=0;planted.fill(0);step(60)};
  const report=()=>({jumps,worst,where,sink:sink*1000,sinkAt,hop:hop*1000,hopAt,slip:slip*1000,slipAt,bend,bendAt,ease,late,lateAt});
  if(mode==='곧게'){
   cat.placeAt(-.42,.05,1.57);step(120);
   if(!cat.setGoal(new Vector3(.54,room.heightAt(.54,.05),.05)))throw Error('이동 시작 실패');
   step(70);
   const log=cat.legs.map(()=>[] as boolean[]),touch=cat.legs.map(()=>[] as number[]),was=cat.legs.map(l=>l.planted),hits:number[]=[];
   let n=0,both=0,many=0,freq=0;
   // 몸통이 발과 박자를 맞추는지: 왼쪽−오른쪽 값이 걸음 주기의 언제 가장 큰지를 발의 값과 견준다
   const wave:Record<string,number[]>={},add=(k:string,x:number)=>(wave[k]??=[]).push(x);
   const at=(name:string)=>cat.skel.bone(name).getWorldPosition(new Vector3()),phase:number[]=[];
   for(let k=0;k<230&&cat.isWalking;k++){
    step();n++;
    freq+=(cat as unknown as {freq:number}).freq;
    cat.legs.forEach((l,i)=>{
     log[i].push(l.planted);
     if(!was[i]&&l.planted){touch[i].push(k);if(i===2)hits.push(time)}
     was[i]=l.planted;
    });
    if(!cat.legs[2].planted&&!cat.legs[3].planted)both++;
    {
     // +x로 걷는다 → 왼쪽은 −z
     const [LF,RF,LH,RH]=cat.legs,pelvis=at('pelvis'),chest=at('chest');
     phase.push((cat as unknown as {phase:number}).phase);
     add('앞발 디딤',+LF.planted-+RF.planted);add('뒷발 디딤',+LH.planted-+RH.planted);
     add('앞발 앞뒤',LF.pos.x-RF.pos.x);add('뒷발 앞뒤',LH.pos.x-RH.pos.x);
     add('어깨뼈 높이',at('scapula_L').y-at('scapula_R').y);
     add('엉덩이 높이',at('thigh_L').y-at('thigh_R').y);
     add('엉덩이 앞뒤',at('thigh_L').x-at('thigh_R').x);
     // 뼈의 x축은 오른쪽을 본다 → −x축이 앞을 볼수록 왼쪽 어깨가 앞
     add('가슴 돌림',w.set(-1,0,0).applyQuaternion(cat.skel.bone('chest').getWorldQuaternion(q)).x);
     add('등 휨',at('spine_02').z-(pelvis.z+chest.z)/2);
     add('가슴 쏠림',-chest.z);
    }
    if(cat.legs.filter(l=>!l.planted).length>=3)many++;
   }
   if(hits.length<2)throw Error('뒷발 착지 부족');
   // 주기 중간에서 끊긴 앞뒤 자투리가 비율을 흔들지 않도록 첫 착지~마지막 착지 바로 앞까지만 잰다.
   const duty=cat.legs.map((l,i)=>{
    if(touch[i].length<2)throw Error('발 착지 부족 '+l.id);
    const a=touch[i][0],b=touch[i][touch[i].length-1];
    let on=0;for(let k=a;k<b;k++)if(log[i][k])on++;
    return on/(b-a);
   });
   // 걸음 주기에 맞는 성분의 가장 큰 때(0~1)와 폭
   const peak=(k:string)=>{
    const a=wave[k],m=a.reduce((s,x)=>s+x,0)/a.length;let c=0,s=0;
    a.forEach((x,i)=>{c+=(x-m)*Math.cos(2*Math.PI*phase[i]);s+=(x-m)*Math.sin(2*Math.PI*phase[i])});
    return {when:Math.atan2(s,c)/(2*Math.PI),size:4*Math.hypot(c,s)/a.length};
   };
   // 몸통 값이 견줄 발보다 늦은 정도 (걸음 주기의 비율, −.5~.5)
   const lag=(k:string,foot:string)=>{const g=peak(k).when-peak(foot).when;return g-Math.round(g)};
   const body={
    '어깨뼈 높이':lag('어깨뼈 높이','앞발 디딤'),'엉덩이 높이':lag('엉덩이 높이','뒷발 디딤'),
    '엉덩이 앞뒤':lag('엉덩이 앞뒤','뒷발 앞뒤'),'가슴 돌림':lag('가슴 돌림','앞발 앞뒤'),'등 휨':lag('등 휨','뒷발 앞뒤'),
   };
   // scap = 좌우 어깨뼈 높이 차가 바뀌는 폭(mm), sway = 가슴이 좌우로 쏠리는 폭(mm)
   return {...report(),body,scap:peak('어깨뼈 높이').size*1000,sway:peak('가슴 쏠림').size*1000,duty,both:both/n,many,beat:(hits.length-1)/(hits[hits.length-1]-hits[0]),freq:freq/n};
  }
  if(mode==='짧은'){
   // 짧게 불러 급히 멈추면 휜 허리가 풀리며 디딘 앞발이 끌렸다
   go(0,.18);step(90);if(seed%2)go(-.13,.15);else go(-.12,.16);step(120);
   // 앉기 시작하자마자 부르면 휘어 있던 몸이 한 칸에 펴졌다
   for(const [x,z] of [[.3,.1],[-.2,.12],[.1,-.08],[-.3,-.05]]){go(x,z);until(()=>cat.sit!==null||cat.sitDown('loaf'),6,'앉기 시작');step(4);go(-x,z)}
   // 앉다가 말면 온 길로 되돌아간다: 골반이 건너뛰지 않고, 들지 않은 발은 그대로 있다
   let shove=0,stray=0;
   for(const kind of ['sit','loaf'] as const)for(const k of [15,30,50,80,110]){
    again();go(0,.18);until(()=>cat.sit!==null||cat.sitDown(kind),8,'앉기 시작');
    const home=cat.legs.map(l=>l.pos.clone()),lifted=home.map(()=>false),watch=()=>cat.legs.forEach((l,i)=>{if(!l.planted)lifted[i]=true});
    for(let i=0;i<k;i++){step();watch()}
    const was=cat.pelvis.clone();cat.standUp();step();shove=Math.max(shove,was.distanceTo(cat.pelvis)*1000);
    until(()=>{cat.legs.forEach((l,i)=>{if(!lifted[i])stray=Math.max(stray,l.pos.distanceTo(home[i])*1000)});return !cat.sit},6,'서기');
   }
   return {...report(),shove,stray};
  }
  if(mode==='전환'){
   // 자세를 옮기는 중에 가까운 곳을 부르면 요청이 사라졌다
   shift('loaf');step(30);
   if(!cat.shiftRest('sit'))throw Error('옮기기 시작 실패');
   step(20);const x=cat.chest.x+.02,z=cat.chest.z+.01,took=cat.setGoal(new Vector3(x,room.heightAt(x,z),z));
   const settle=()=>{step(8);until(()=>!cat.isWalking&&(!cat.sit||cat.sit.phase==='hold'&&!cat.sit.pendingGoal),12,'도착')};
   settle();const miss=Math.hypot(cat.chest.x-x,cat.chest.z-z)*1000;
   // 일어서기로 한 뒤 앉을 자리와 같은 칸을 불러도 받는다
   again();until(()=>{if(!cat.sit)cat.sitDown('sit');return cat.sit?.phase==='hold'},4,'앉기');step(30);shift('loaf');step(20);
   if(!cat.shiftRest('sit'))throw Error('옮기기 시작 실패');
   step(18);cat.standUp();step(2);
   const end=cat.sit!.chestEnd.clone(),heard=cat.setGoal(new Vector3(end.x,room.heightAt(end.x,end.z),end.z));settle();
   return {...report(),took:took&&heard,miss:Math.max(miss,Math.hypot(cat.chest.x-end.x,cat.chest.z-end.z)*1000)};
  }
  if(typeof mode==='object'){
   const [x,z]=mode.to,call=(x:number,z:number)=>{if(!cat.setGoal(new Vector3(x,room.heightAt(x,z),z)))throw Error('이동 시작 실패')};
   for(const [vx,vz,k] of mode.via){call(vx,vz);step(k)}
   call(x,z);let folded=0,circled=0,off=0;const from=time;
   // 출렁임: 걷다가 5cm/s 넘게 느려진 뒤 다시 5cm/s 넘게 빨라진 횟수 (도착하며 느려지는 건 세지 않는다)
   let lurch=0,peak=0,low=0,falling=false;const h=room.heightAt(cat.chest.x,cat.chest.z);
   // 둘레 5cm 원 안이 모두 같은 면인지. 깔개가 만나는 모서리도 잡히게 안쪽까지 촘촘히 본다
   const flat=(q:Vector3)=>{
    for(let R=0;R<=5;R++)for(let i=0;i<120;i++)if(Math.abs(room.heightAt(q.x+Math.sin(i*Math.PI/60)*R*.01,q.z+Math.cos(i*Math.PI/60)*R*.01)-h)>.01)return false;
    return true;
   };
   until(()=>{
    const v=cat.speed;
    if(!falling){if(v>peak)peak=v;else if(peak-v>.05){falling=true;low=v}}
    else if(v<low)low=v;else if(v-low>.05){lurch++;falling=false;peak=v}
    if((cat as unknown as {fold:unknown}).fold){
     folded++;
     // 도는 동안 가슴과 엉덩이는 딛고 있던 면을 벗어나지 않는다
     for(const q of [cat.chest,cat.pelvis])if(!flat(q))off++;
    }
    // 반지름 15cm 이하의 원이나 제자리에서 돈 칸
    const turn=cat as unknown as {uturn:unknown,pivoting:boolean};if(turn.uturn||turn.pivoting)circled++;
    return !cat.sit&&!cat.isWalking;
   },20,'다시 부르기');
   return {...report(),folded,circled,off,lurch,took:time-from,miss:Math.hypot(cat.chest.x-x,cat.chest.z-z)*1000};
  }
  if(mode==='유턴'){
   // 등 뒤로 멀리 부르면 몸 가운데를 축으로 돈다: 머리 → 가슴 → 엉덩이 순, 몸은 반으로 꺾이지 않는다
   let shift=0,twist=0,lead=9,lag=9,behind=0,miss=0;
   for(const [x,face,to] of [[.2,1.57,-.36],[-.3,-1.57,.3]]){
    cat.placeAt(x,.02,face);warm=0;planted.fill(0);step(120);
    const root=cat.skel.bone('neck_01'),head=cat.skel.bone('head'),n=new Vector3();
    const look=()=>{head.getWorldPosition(p);root.getWorldPosition(n);return Math.atan2(p.x-n.x,p.z-n.z)};
    const turned=(a:number)=>Math.abs(Math.atan2(Math.sin(a-face),Math.cos(a-face)));
    const hips=()=>(cat as unknown as {hipYaw:number}).hipYaw,middle=()=>cat.pelvis.clone().lerp(cat.chest,.5);
    const from=middle();let headAt=0,chestAt=0,rearAt=0,t=0,around=false;
    cat.setGoal(new Vector3(to,room.heightAt(to,.03),.03));step(8);
    until(()=>{
     t+=DT;
     if(!headAt&&turned(look())>.8)headAt=t;
     if(!chestAt&&turned(cat.yaw)>.8)chestAt=t;
     if(!rearAt&&turned(hips())>.8)rearAt=t;
     // 가장 많이 휜 각도
     twist=Math.max(twist,Math.abs(Math.atan2(Math.sin(cat.yaw-hips()),Math.cos(cat.yaw-hips())))*180/Math.PI);
     // 가슴이 거의 뒤로 돌 때까지 몸 가운데가 밀려난 거리
     if(turned(cat.yaw)>2.4)around=true;
     if(!around)shift=Math.max(shift,from.distanceTo(middle())*1000);
     return !cat.isWalking;
    },20,'도착 '+to);
    if(!headAt||!chestAt||!rearAt)throw Error('유턴 감지 실패');
    lead=Math.min(lead,chestAt-headAt);lag=Math.min(lag,rearAt-chestAt);behind=Math.max(behind,rearAt-chestAt);miss=Math.max(miss,Math.hypot(cat.chest.x-to,cat.chest.z-.03)*1000);
   }
   return {...report(),shift,twist,lead,lag,behind,miss};
  }
  if(mode==='무작위'){
   // 앱(scene.ts)처럼 아무도 부르지 않을 때 스스로 돌아다닌다. 옮겨 간 자리, 쉰 횟수, 방석 밖을 디딘 때를 잰다
   let still=0,alone=0,longest=0,stray=0,homes=0,rests=0,moving=false;const spots:number[][]=[];
   const walk=(x:number,z:number)=>{cat.setGoal(new Vector3(x,room.heightAt(x,z),z));still=0};
   const roam=new Roam(cat,walk,()=>{homes++;walk(-.13,.018)});
   for(const end=time+120;time<end;){
    const was=cat.sit?.phase;
    roam.watch(true,DT);
    if(!cat.isWalking){still+=DT;if(roam.idle(time,still,false))still=0}else still=0;
    step();
    if(cat.sit?.phase==='hold'&&was!=='hold')rests++;
    if(moving&&!cat.isWalking)spots.push([cat.chest.x,cat.chest.z]);
    moving=cat.isWalking;
    alone=cat.sit||cat.isWalking?0:alone+DT;longest=Math.max(longest,alone);
    if(cat.legs.some(l=>l.planted&&l.pos.y<.05))stray+=DT;
   }
   return {...report(),spots,rests,longest,stray,homes};
  }
  if(mode==='자유'){
   // 앱(scene.ts)과 같은 규칙으로 부르기, 집중, 나갔다 오기를 아무 때나 섞는다
   const root=cat.skel.root.position,walk=(x:number,z:number)=>{cat.setGoal(new Vector3(x,room.heightAt(x,z),z));linger=0};
   const home=()=>{
    const dir=new Vector3(-.13-root.x,0,-root.z);
    if(dir.length()<.09)dir.set(Math.sin(cat.yaw),0,Math.cos(cat.yaw));
    dir.normalize();walk(-.13+dir.x*.146,.018+dir.z*.132);
   };
   let calm=false,wanted=true,manual=0,linger=0,next=1,rests=0,inside=0,chance=0;
   for(const end=time+90;time<end;){
    if(time>next){
     next=time+.4+6*Math.random();const r=Math.random();
     if(r<.5&&!calm&&wanted){walk(-.41+.95*Math.random(),-.13+.31*Math.random());manual=time+5}
     else if(r<.8){calm=!calm;manual=0;if(calm&&wanted&&(cat.isWalking||!cat.sit&&Math.abs(root.x+.13)>.174))home()}
     else{wanted=!wanted;if(wanted)home();else walk(-1.35,-.054)}
    }
    if(!wanted&&!cat.isWalking&&!cat.sit&&root.x>-1.02)walk(-1.35,-.054);
    if(wanted&&!cat.isWalking){
     linger+=DT;const pose=calm?'loaf':'sit';
     if(cat.sit?.phase==='hold'&&cat.sit.kind!==pose&&(!manual||time>manual)&&linger>1.2){if(!cat.shiftRest(pose))cat.standUp();linger=0}
     if(!cat.sit&&linger>.35&&time>manual){
      if(Math.abs(root.x+.13)>.174||Math.abs(root.z)>.133)home();
      else{chance+=DT;if(cat.sitDown(pose))rests++;else if(linger>3.5)home()}
     }
    }else linger=0;
    if(wanted)inside+=DT;out=!wanted;step();
   }
   return {...report(),rests,inside,chance};
  }
  const toLoaf=shift('loaf');step(120);const toSit=shift('sit');step(60);
  // 되풀이해도 자리가 밀리지 않고 거절되지도 않는다
  const spot=cat.skel.bone('pelvis').getWorldPosition(new Vector3());
  for(let k=0;k<6;k++){shift('loaf');step(30);shift('sit');step(30)}
  const drift=spot.distanceTo(cat.skel.bone('pelvis').getWorldPosition(p));
  // 옮기는 도중에 일어서라고 하거나 갈 곳이 생기면 다 옮긴 뒤 그대로 한다
  const begin=(kind:'sit'|'loaf')=>{if(!cat.shiftRest(kind)||cat.sit?.phase!=='enter')throw Error('옮기기 시작 실패 '+kind);step(40)};
  const rest=(kind:'sit'|'loaf')=>{until(()=>{if(!cat.sit)cat.sitDown(kind);return cat.sit?.phase==='hold'},8,kind);step(90)};
  const up=()=>{cat.standUp();until(()=>!cat.sit,6,'서기');step(60)};
  let gone=0;
  const leave=()=>{out=true;go(-1.35,-.054);out=false;gone=Math.max(gone,Math.abs(cat.chest.x+1.35));go(-.111,.018);step(60)};
  begin('loaf');up();rest('loaf');begin('sit');up();
  rest('sit');begin('loaf');leave();
  rest('loaf');begin('sit');leave();
  until(()=>{if(!cat.sit)cat.sitDown('loaf');return cat.sit?.phase==='hold'},8,'식빵');step(120);
  return {jumps,worst,where,sink:sink*1000,hop:hop*1000,drift:drift*1000,slip:slip*1000,slipAt,bend,bendAt,ease,toLoaf:toLoaf*1000,toSit:toSit*1000,gone};
 }finally{Math.random=old}
}
/**
 * 앉거나 식빵이 됐다가 일어나 앞으로 걸어 나가는 한 번.
 * angle 을 주면 그쪽(도)으로 far(m) 만큼 걸려 몸이 휜 채 시작하고, undo 를 주면 그만큼(초) 하다가 되돌린다.
 * undoTo 까지 주면 되돌리기만 하지 않고 앱처럼 그곳을 부른다.
 * took 은 부를 때마다 받아 줬는지, end 는 멈춘 곳에서 마지막에 부른 곳까지의 거리, miss 는 걷다 멈출 때마다 잰 그 거리의 최댓값(mm)이다.
 * rise 는 일어서기(앉다가 말았으면 되돌아가기)를 시작한 때부터 끝날 때까지 걸린 시간, turns 는 다시 부른 때마다 아직 일어서는 중이었는지다.
 * late 를 주면 갈 곳 없이 일어서기 시작하고 그만큼(초) 뒤에 부른다.
 * place 는 처음 놓을 자리와 방향 [x, z, 라디안], to 는 부르는 곳이다.
 * app 을 주면 앱(scene.ts)처럼 걷거나 일어서는 동안 시간을 1.14배까지 빨리 돌린다.
 * taps 를 주면 부른 뒤 그때(초)마다 tapTo 를 (없으면 같은 곳을) 다시 부른다
 */
export function restOnce(kind:'sit'|'loaf',{seed=1,angle=0,far=.13,undo=0,undoTo=null as number[]|null,late=0,walkTo=null as number[]|null,taps=[] as number[],place=[-.14,.03,Math.PI/2],to=[.5,.03],tapTo=to as number[]|number[][],app=false}={}){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),nav=new NavGrid(room);
  const cat=new Cat(room,nav,{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});
  cat.clipWalk=false;
  const p=new Vector3(),was=new Vector3(),chest=cat.skel.bone('chest');
  const paws=cat.legs.map(()=>new Vector3());
  let hop=0,stride=0,time=0,hung=0,air=0,slip=0,slipAt='',jolt=0,last=NaN,rate=1,took=true,goal=to;const pace:number[]=[],left:number[]=[];
  const step=()=>{
   if(app)rate+=((cat.isWalking||cat.sit?.phase==='exit'?1.14:1)-rate)*(1-Math.exp(-6*DT));
   cat.update(DT*rate);time+=DT;cat.skel.root.updateMatrixWorld(true);
   chest.getWorldPosition(p);const go=Math.hypot(p.x-was.x,p.z-was.z)*1000;was.copy(p);
   return go;
  };
  const watch=()=>{
   const go=step(),up=cat.legs.map(l=>!l.planted);
   cat.legs.forEach((l,i)=>{
    const e=l.chain.d.getWorldPosition(p).distanceTo(l.pos)*1000;
    if(l.planted&&e>slip){slip=e;slipAt=l.id+' '+time.toFixed(2)+'초'}
    // 디뎠다고 해도 다리가 모자라 실제 발이 떨어져 있으면 뜬 것으로 본다
    if(e>8)up[i]=true;
    // 한 칸에 발이 옮겨 간 거리: 앉고 일어서는 동안(hop)과 걷거나 서서 발을 마저 딛는 동안(stride)을 따로 잰다
    const by=paws[i].y?p.distanceTo(paws[i])*1000:0;if(!cat.sit)stride=Math.max(stride,by);else hop=Math.max(hop,by);paws[i].copy(p);
   });
   if(up[0]&&up[1])hung+=DT;
   if(up.filter(Boolean).length>2)air+=DT;
   return go;
  };
  // 바로 앞 칸과 견준 가슴 빠르기의 변화도 함께 잰다
  const feel=()=>{const go=watch();if(!Number.isNaN(last))jolt=Math.max(jolt,Math.abs(go-last));last=go;pace.push(go);left.push(Math.hypot(cat.chest.x-goal[0],cat.chest.z-goal[1]));return go};
  // 0.1초 평균 빠르기의 최저 (mm/초)
  const lowest=(a:number,b:number)=>{let low=1e9;for(let i=a;i+12<=b;i++)low=Math.min(low,pace.slice(i,i+12).reduce((n,v)=>n+v,0)/12/DT);return low};
  const until=(ok:()=>boolean,go:()=>void,sec=10)=>{for(let i=0;i<sec/DT;i++){if(ok())return;go()}throw new Error(kind+' 시간 초과')};
  // 부를 때마다 받아 줬는지 모으고(took), 마지막에 부른 곳을 기억한다. 이미 그곳에 와서 서 있으면 갈 길이 없는 것이 맞다
  const call=(x:number,z:number)=>{goal=[x,z];const ok=cat.setGoal(new Vector3(x,room.heightAt(x,z),z));took=took&&(ok||!cat.sit&&off()<30);return ok};
  const off=()=>Math.hypot(cat.chest.x-goal[0],cat.chest.z-goal[1])*1000;
  cat.placeAt(place[0],place[1],place[2]);for(let i=0;i<30;i++)step();
  let miss=0;const stop=()=>{miss=Math.max(miss,off())};
  if(walkTo){call(walkTo[0],walkTo[1]);step();until(()=>!cat.isWalking,step);stop()}
  if(angle){const a=Math.PI/2+angle*Math.PI/180;call(-.14+Math.sin(a)*far,.03+Math.cos(a)*far);step();until(()=>!cat.isWalking,step);stop()}
  const bent=Math.abs(Math.atan2(Math.sin(cat.yaw-cat.chordYaw),Math.cos(cat.yaw-cat.chordYaw)))*180/Math.PI;
  // 앱(scene.ts)과 같은 규칙: 멈추고 0.35초 뒤부터 앉아 보고, 자리가 밖이거나 3.5초가 지나도 못 앉으면 방석 가운데로 간다
  // 부른 곳으로 가다 멈출 때마다 그곳까지 남은 거리를 잰다 (가장 큰 것이 miss)
  const root=cat.skel.root.position,from=time;let linger=0,moved=0,heading=false;
  const home=()=>{
   const dir=new Vector3(-.13-root.x,0,-root.z);
   if(dir.length()<.09)dir.set(Math.sin(cat.yaw),0,Math.cos(cat.yaw));
   dir.normalize();heading=call(-.13+dir.x*.146,.018+dir.z*.132);moved++;linger=0;
  };
  until(()=>cat.sit?.kind===kind,()=>{
   linger=cat.isWalking?0:linger+DT;
   if(heading&&!cat.isWalking){heading=false;stop()}
   if(linger>.35){
    if(Math.abs(root.x+.13)>.174||Math.abs(root.z)>.133)home();
    else if(cat.sitDown(kind))return;
    else if(linger>3.5)home();
   }
   // 앉을 자리를 찾아 나가는 걸음부터는 발도 잰다 (그 앞은 재지 않으므로 발 자리를 새로 잡는다)
   if((cat as any).scoots)watch();else{step();paws.forEach(q=>q.set(0,0,0))}
  },25);
  const wait=time-from;
  // 정한 때마다 다시 부른다. tapTo 가 여러 곳이면 차례로. 그사이 다 일어섰으면 걷는 중에 부른다
  let called=0;const next=[...taps],turns:boolean[]=[];
  const again=()=>{if(next.length&&time-called>=next[0]-1e-6){const k=taps.length-next.length;next.shift();const g=Array.isArray(tapTo[0])?(tapTo as number[][])[k]:tapTo as number[];turns.push(!!cat.sit);call(g[0],g[1])}};
  if(undo){
   for(let i=0;i<undo/DT;i++)feel();
   const ok=undoTo?call(undoTo[0],undoTo[1]):(cat.standUp(),true);
   called=time;if(ok)until(()=>!cat.sit,()=>{feel();again()});
   const rise=time-called;
   // 되돌아온 뒤 0.9초 동안 0.1초 평균 빠르기의 최저
   const back=pace.length;let slowest=0;
   if(ok&&undoTo){for(let i=0;i<108;i++){feel();again()}slowest=lowest(back,pace.length);until(()=>!next.length&&!cat.isWalking,()=>{watch();again()});stop()}
   return {bent,moved,wait,hop,stride,hung,air,slip,slipAt,jolt,slowest,seam:0,cruise:0,rise,took,miss,end:undoTo?off():0,turns,left:next.length};
  }
  until(()=>cat.sit?.phase==='hold',watch);
  const enter={hung,air};
  if(angle)return {bent,moved,wait,hop,stride,...enter,slip,slipAt,jolt,slowest:0,seam:0,cruise:0,rise:0,took,miss,end:off(),turns,left:0};
  for(let i=0;i<60;i++)step();
  const up=time;if(late){cat.standUp();for(let i=0;i<late/DT;i++)feel()}
  call(to[0],to[1]);called=time;
  until(()=>cat.sit?.phase!=='exit',()=>{feel();again()});
  const rise=time-up,end=pace.length;
  // 다 일어선 때부터 0.9초 동안(slowest), 그리고 다 일어서기 0.1초 앞부터 0.25초 뒤까지 이음매에서(seam) 0.1초 평균 빠르기의 최저
  for(let i=0;i<108;i++){feel();again()}
  const out=pace.length;until(()=>!next.length,()=>{feel();again()});
  const slowest=lowest(end,out),seam=lowest(end-12,end+30);
  // 도착해서 멈추려고 느려지기 전까지(목적지가 6cm 넘게 남은 동안)의 최저 빠르기. 다 일어서기 0.1초 앞부터 본다
  let near=end-12;while(near<out&&left[near]>.06)near++;
  const cruise=lowest(end-12,near);
  until(()=>!cat.isWalking&&cat.sit?.phase!=='exit',step);stop();
  return {bent,moved,wait,hop,stride,hung,air,slip,slipAt,jolt,slowest,seam,cruise,rise,took,miss,end:off(),turns,left:next.length};
 }finally{Math.random=old}
}
/** 짧게 불러 몸이 꺾인 채 멈춘 뒤 그대로 서 있게 두었을 때, 멈춘 순간과 3초 뒤에 휜 각도 (도) */
export function standStill(angle:number,far:number){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),nav=new NavGrid(room);
  const cat=new Cat(room,nav,{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});
  cat.clipWalk=false;
  let time=0,late=0;const p=new Vector3(),drag=cat.legs.map(()=>0);
  const step=()=>{
   cat.update(DT);time+=DT;cat.skel.root.updateMatrixWorld(true);
   cat.legs.forEach((l,i)=>{drag[i]=l.planted&&l.chain.d.getWorldPosition(p).distanceTo(l.pos)>.008?drag[i]+DT:0;late=Math.max(late,drag[i])});
  };
  const bend=()=>Math.abs(Math.atan2(Math.sin(cat.yaw-cat.chordYaw),Math.cos(cat.yaw-cat.chordYaw)))*180/Math.PI;
  cat.placeAt(-.14,.03,Math.PI/2);for(let i=0;i<30;i++)step();
  const a=Math.PI/2+angle*Math.PI/180,x=-.14+Math.sin(a)*far,z=.03+Math.cos(a)*far;
  cat.setGoal(new Vector3(x,room.heightAt(x,z),z));step();
  while(cat.isWalking&&time<20)step();
  const from=bend();for(let i=0;i<3/DT;i++)step();
  return {from,to:bend(),late};
 }finally{Math.random=old}
}

/** 옆 방석으로 가려고 일어서는 도중(late 초 뒤)에 가운데로 부른다. 부르기 전에 떠나는 중으로 보였는지와, 그 뒤 가장 멀리 간 x */
export function callBack(late:number){
 const old=Math.random;Math.random=seeded(3);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});
  cat.clipWalk=false;
  const run=(sec:number,each=()=>{})=>{for(let t=0;t<sec;t+=DT){cat.update(DT);cat.skel.root.updateMatrixWorld(true);each()}};
  const call=(x:number,z:number)=>cat.setGoal(new Vector3(x,room.heightAt(x,z),z));
  cat.placeAt(-.111,.018,.936);run(1);cat.sitDown('sit');run(4);
  const resting=leaving(cat);call(.45,.03);run(late);
  const walking=cat.isWalking,left=leaving(cat);let far=-1;
  if(left){const to=homeSpot(cat.skel.root.position,cat.yaw);call(to.x,to.z)}
  run(8,()=>{far=Math.max(far,cat.chest.x)});
  return {resting,walking,left,far,x:cat.skel.root.position.x,z:cat.skel.root.position.z,stopped:!cat.isWalking};
 }finally{Math.random=old}
}
export {Roam,pickSpot} from '../src/cat/roam';
export {seeded};

/** 버릇 하나를 처음부터 끝까지(또는 stop 초에 그만두게) 하고, 하지 않은 고양이와 견준다 */
export function perform(kind:Act,pose:'sit'|'loaf',{seed=1,stop=-1,side=1}={}){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),make=()=>{const c=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});c.clipWalk=false;c.placeAt(-.111,.018,.936);c.viewer.set(.1,.36,1.5);return c};
  // 두 고양이에게 같은 난수를 따로 준다
  const own=Math.random,mine=seeded(seed+100),other=seeded(seed+100);
  Math.random=mine;const cat=make();Math.random=other;const twin=make();Math.random=own;
  const acts=new Acts(cat),names=[...cat.skel.restLocalQ.keys()],step=1/60;
  const both=()=>{Math.random=mine;acts.before();cat.update(step);Math.random=other;twin.update(step);Math.random=own};
  for(let t=0;t<1;t+=step)both();
  cat.sitDown('sit');twin.sitDown('sit');cat.tailRestSide=twin.tailRestSide=-1;for(let t=0;t<4;t+=step)both();
  if(pose==='loaf'){cat.shiftRest('loaf');twin.shiftRest('loaf');cat.tailRestSide=twin.tailRestSide=-1;for(let t=0;t<4;t+=step)both()}
  const viewer={x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3;
  const started=acts.start(kind,viewer),q=new Quaternion(),prev=names.map(n=>cat.skel.bone(n).getWorldQuaternion(new Quaternion()));
  let time=0,turn=0,where='',open=0,roll=0,left=-1;
  while(acts.kind&&time<40){
   if(stop>=0&&time>=stop&&left<0){acts.stop();left=time}
   both();acts.after(step);time+=step;cat.skel.root.updateMatrixWorld(true);
   open=Math.max(open,acts.open);roll=Math.max(roll,acts.roll);
   names.forEach((n,i)=>{cat.skel.bone(n).getWorldQuaternion(q);const a=q.angleTo(prev[i])*180/Math.PI;prev[i].copy(q);if(a>turn){turn=a;where=n+' '+time.toFixed(2)+'초'}});
  }
  both();
  // 드러누우면 몸에 붙인 꼬리를 풀었다가 도로 붙이므로, 꼬리(tail)는 끝난 때와 2초 뒤(late)를 따로 잰다
  const apart=(list:string[])=>{let off=0,at='';for(const n of list){const a=cat.skel.bone(n),b=twin.skel.bone(n),e=Math.max(a.quaternion.angleTo(b.quaternion),a.position.distanceTo(b.position)*10);if(e>off){off=e;at=n}}return [off,at] as const};
  const [off,offAt]=apart(names.filter(n=>!n.startsWith('tail_'))),[tail]=apart(names.filter(n=>n.startsWith('tail_')));for(let t=0;t<2;t+=step)both();const [late]=apart(names);
  return {started,time,after:left<0?-1:time-left,turn,where,open,roll,off,offAt,tail,late,finite:prev.every(p=>Number.isFinite(p.x+p.w))};
 }finally{Math.random=old}
}
/** 버릇만 minutes 분 동안 정하게 한다 (앉기와 식빵을 번갈아) */
export function habits(seed:number,minutes:number){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const done:string[]=[],looks=new Set<unknown>();let idle=0,empty=0,kind:'sit'|'loaf'='sit';
  const cat={chest:{x:-.1,z:.02},yaw:.9,viewer:new Vector3(.1,.36,1.5),sit:{phase:'hold',kind} as {phase:string,kind:string}|null};
  const h=new Habits(cat as never,{start:(a:string)=>{done.push(kind+':'+a);return true}} as never);
  for(let k=0;k<minutes*2;k++){
   const before=done.length;
   for(let t=0;t<28;t+=.1){h.rest(k*30+t,true);looks.add(h.look(k*30+t))}
   idle=done.length===before?idle+1:0;empty=Math.max(empty,idle);
   cat.sit=null;h.rest(k*30+29,true);kind=kind==='sit'?'loaf':'sit';cat.sit={phase:'hold',kind};
  }
  return {done,empty,looks:looks.size};
 }finally{Math.random=old}
}
/** 고양이 모델의 바이트에서 털가죽을 읽어 뼈대에 묶는다 (ModelCat 이 하는 만큼만). Buffer 처럼 큰 덩이의 일부를 가리키는 것도 받을 수 있게 옮겨 담는다 */
/** whole 이면 모델에 든 그대로, 아니면 앱처럼 Fold 에서 다리 끝의 몫을 떼어 낸다 */
export function pelt(glb:Uint8Array,skel:CatSkeleton,whole=false){
 glb=Uint8Array.from(glb);
 const view=new DataView(glb.buffer,glb.byteOffset,glb.byteLength),size=view.getUint32(12,true);
 const json=JSON.parse(new TextDecoder().decode(glb.subarray(20,20+size))),bin=glb.slice(28+size);
 const read=(k:number)=>{const a=json.accessors[k],v=json.bufferViews[a.bufferView],n=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4} as Record<string,number>)[a.type],A=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array} as never)[a.componentType as never] as typeof Float32Array;
  if(v.byteStride&&v.byteStride!==n*A.BYTES_PER_ELEMENT)throw Error('띄엄띄엄 놓인 자료');
  return new BufferAttribute(new A(bin.buffer,(v.byteOffset??0)+(a.byteOffset??0),a.count*n),n)};
 const p=json.meshes[0].primitives[0],g=new BufferGeometry();
 g.setAttribute('position',read(p.attributes.POSITION));g.setAttribute('normal',read(p.attributes.NORMAL));g.setAttribute('skinIndex',read(p.attributes.JOINTS_0));g.setAttribute('skinWeight',read(p.attributes.WEIGHTS_0));g.setIndex(read(p.indices));
 for(const k of ['_MOUTH','_LIFT','_PAINT'])if(k in p.attributes)g.setAttribute(k.toLowerCase(),read(p.attributes[k]));
 const part=(q:{bufferView:number,byteOffset?:number})=>(json.bufferViews[q.bufferView].byteOffset??0)+(q.byteOffset??0);
 // 표정과 자세의 변형. 바뀌는 점만 적힌 것도 있다
 const forms:string[]=json.meshes[0].extras.targetNames;
 g.morphAttributes.position=forms.map((_,f)=>{
  const id=p.targets[f].POSITION,a=json.accessors[id];if(!a.sparse)return read(id);
  const {count,indices:at,values}=a.sparse,all=new Float32Array(a.count*3),which=new (at.componentType===5125?Uint32Array:Uint16Array)(bin.buffer,part(at),count),by=new Float32Array(bin.buffer,part(values),count*3);
  which.forEach((i,k)=>all.set(by.subarray(k*3,k*3+3),i*3));return new BufferAttribute(all,3)});
 const names:string[]=json.skins[0].joints.map((j:number)=>json.nodes[j].name),bones=names.map(n=>skel.bone(n));
 const boneInverses=names.map(n=>new Matrix4().compose(skel.restHead.get(n)!,skel.restWorldQ.get(n)!,new Vector3(1,1,1)).invert());
 const mesh={geometry:g,material:{name:'CAT_Fur'},skeleton:{bones,boneInverses},morphTargetDictionary:Object.fromEntries(forms.map((n,i)=>[n,i])),morphTargetInfluences:forms.map(()=>0)} as unknown as SkinnedMesh;
 if(!whole)splitFold(mesh);return mesh;
}
/** 실제 털가죽으로 드러눕혀 골반이 한 칸에 움직인 거리와, 다 누웠을 때의 몸통과 내내의 꼬리가 방석을 파고든 깊이를 잰다 (m) */
export function settle(glb:Uint8Array,x:number,z:number,yaw:number,{seed=1,side=1,tail=1,stop=-1,soft=false,kick=false}={}){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(x,z,yaw);cat.viewer.set(.1,.36,1.5);
  // soft 면 실제 방석의 천을 깔고, kick 이면 드러누운 배를 붙잡게 한다
  const cushions=soft?makeCushions():[],cloth=(x:number,z:number)=>soft?Math.max(...cushions.map(c=>c.top(x,z))):room.heightAt(x,z);if(soft)cat.cloth=cloth;
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),sole=soft?new Sole([mesh]):null;
  // 앱에서처럼 두 칸에 한 번 몸이 닿은 만큼 천을 누른다
  let skip=0,pressed=0;const knead=()=>{if(!sole||++skip<2)return;skip=0;cat.skel.root.updateMatrixWorld(true);for(const c of cushions)c.clear();sole.each(.145,(x,y,z,light)=>{for(const c of cushions)c.touch(x,y,z,light)});for(const c of cushions)c.update(2*step);if(cushions.some(c=>c.deepest>.0005))pressed++};
  const run=(t:number)=>{for(let k=0;k<t;k+=step){acts.before();cat.update(step);acts.after(step);knead()}};
  run(.5);cat.sitDown('sit');cat.tailRestSide=tail;run(3.5);cat.shiftRest('loaf');cat.tailRestSide=tail;run(4);
  if(!acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3))return null;
  const P=mesh.geometry.attributes,{bones,boneInverses}=mesh.skeleton,tails=new Set(bones.flatMap((b,i)=>b.name.startsWith('tail_')?[i]:[])),v=new Vector3(),w=new Vector3(),floor=room.heightAt(cat.chest.x,cat.chest.z);
  const pelvis=cat.skel.bone('pelvis'),was=pelvis.getWorldPosition(new Vector3()),now=new Vector3();
  const names=[...cat.skel.restLocalQ.keys()],q=new Quaternion(),prev=names.map(n=>cat.skel.bone(n).getWorldQuaternion(new Quaternion()));
  // 다리: 무릎과 팔꿈치가 굽은 각(펴지다 못해 거꾸로 꺾이면 음수), 살갗이 방석에 잠긴 깊이, 배를 보인 동안 발끝이 몸에 대해 움직인 거리
  const joints=[['upperarm','forearm','hand'],['thigh','shin','foot']].flatMap(j=>['_L','_R'].map(e=>j.map(n=>n+e))),limbs=new Set(bones.flatMap((b,i)=>/^(forearm|hand|fingers|shin|foot|toes)_/.test(b.name)?[i]:[]));
  const flex=([a,b,c]:string[])=>{const [p,q,o]=[a,b,c].map(n=>cat.skel.bone(n).getWorldPosition(new Vector3()));q.sub(p);o.sub(p).sub(q);return Math.asin(new Vector3().crossVectors(q.normalize(),o.normalize()).dot(new Vector3(1,0,0).applyQuaternion(cat.skel.bone(a).getWorldQuaternion(new Quaternion()))))*180/Math.PI};
  const sign=joints.map(j=>Math.sign(flex(j))),paws=['hand_L','hand_R','foot_L','foot_R'],seen:Vector3[][]=paws.map(()=>[]);
  let bend=180,bendAt='',legLow=1,legAt=0,bury=1;
  const inside=pokes(mesh);
  let checks=0,laid=0,tailAt=0,spin=0,where='',hop=0,when=0,low=1,high=-1,tailLow=1,tailHigh=0,tip=0;const ends=(acts as unknown as {tailJoint(i:number,out:Vector3):Vector3}),last=ends.tailJoint(10,new Vector3());
  for(let t=0;acts.kind;t+=step){
   if(stop>=0&&t>=stop)acts.stop();if(kick&&t>=3.5&&t<3.5+step)acts.grab(cat.skel.bone('spine_02').getWorldPosition(new Vector3()));
   acts.before();cat.update(step);acts.after(step);knead();cat.skel.root.updateMatrixWorld(true);
   names.forEach((n,i)=>{cat.skel.bone(n).getWorldQuaternion(q);const a=q.angleTo(prev[i])*180/Math.PI;prev[i].copy(q);if(a>spin){spin=a;where=n+' '+t.toFixed(2)+'초'}});
   pelvis.getWorldPosition(now);const d=now.distanceTo(was);if(d>hop){hop=d;when=t}was.copy(now);
   joints.forEach((j,i)=>{const a=flex(j)*sign[i];if(a<bend){bend=a;bendAt=j[0]+' '+t.toFixed(2)+'초'}});
   if(acts.roll>=1)paws.forEach((n,i)=>seen[i].push(pelvis.worldToLocal(cat.skel.bone(n).getWorldPosition(new Vector3()))));
   // 앞발 끝이 가슴과 배에 파묻힌 깊이
   if(acts.roll>=1&&Math.round(t/step)%15===0)bury=Math.min(bury,-inside()[0]);
   {const e=ends.tailJoint(10,new Vector3());tip=Math.max(tip,e.distanceTo(last));last.copy(e);if(acts.roll>=1)for(let i=2;i<=10;i++){ends.tailJoint(i,e);tailHigh=Math.max(tailHigh,e.y-Math.max(cloth(e.x,e.z),...[0,1,2,3,4,5,6,7].map(k=>cloth(e.x+.07*Math.cos(k*Math.PI/4),e.z+.07*Math.sin(k*Math.PI/4)))))}}
   if(Math.round(t/step)%3)continue;
   let body=1,end=1,leg=1;checks++;
   // 다 누운 뒤에는 몸통을 촘촘히 잰다. 듬성듬성 재면 방석에 닿은 점을 놓쳐 떠 있는 것처럼 보인다
   for(let i=0;i<P.position.count;i++){
    const some=i%23===0;if(!some&&(acts.roll<1||i%5))continue;
    w.set(0,0,0);let own=0,limb=0;
    for(let c=0;c<4;c++){const j=P.skinIndex.getComponent(i,c),k=P.skinWeight.getComponent(i,c);if(!k)continue;if(tails.has(j))own+=k;if(limbs.has(j))limb+=k;w.addScaledVector(v.fromBufferAttribute(P.position as BufferAttribute,i).applyMatrix4(boneInverses[j]).applyMatrix4(bones[j].matrixWorld),k)}
    if(own<=.5)body=Math.min(body,w.y-floor);else if(some)end=Math.min(end,w.y-cloth(w.x,w.z));
    if(some&&limb>.5)leg=Math.min(leg,w.y-floor);
   }
   if(leg<legLow){legLow=leg;legAt=t}
   if(end<tailLow){tailLow=end;tailAt=t}
   if(acts.roll<1)continue;
   laid++;
   low=Math.min(low,body);high=Math.max(high,body);
  }
  // 배를 보이기 전에 그만두면 잰 것이 없다
  const stir=seen.map(l=>{if(!l.length)return null;const at=l.map(p=>p.distanceTo(l[0]));return Math.max(...at)-Math.min(...at)});
  return {bury,bend,bendAt,legLow,legAt,stir,hop,when,low,high,tailLow,tailHigh,tip,tailAt,pressed,checks,laid,spin,where};
 }finally{Math.random=old}
}
/** 배를 보인 다리가 정해 둔 자세보다 아래로 처진 정도(발마다, 뻗은 쪽의 위아래 성분 차이)와, 네 다리가 뻗기 시작하는 때(초, 움직이지 않으면 -1)와 그 차이 */
export function limp(seed:number,side:number){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),acts=new Acts(cat),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const run=(t:number)=>{for(let k=0;k<t;k+=step){acts.before();cat.update(step);acts.after(step)}};
  run(.5);cat.sitDown('sit');run(3.5);cat.shiftRest('loaf');run(4);
  if(!acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3))throw Error('눕기 시작 실패');
  // 무게를 더하기 직전과 직후를 견주려고 다리를 늘어뜨리는 단계만 감싼다
  const paws=['hand_L','hand_R','foot_L','foot_R'],drop=paws.map(()=>0),began=paws.map(()=>-1),first:Quaternion[]=[];let n=0,t=0;
  const own=acts as unknown as {hang:(leg:string[],...rest:unknown[])=>void},hang=own.hang.bind(acts);
  const dir=(name:string)=>new Vector3(0,1,0).applyQuaternion(cat.skel.bone(name).getWorldQuaternion(new Quaternion())).y;
  own.hang=(leg,...rest)=>{const i=paws.indexOf(leg[2]),was=dir(leg[2]);hang(leg,...rest);if(acts.roll>=1&&t>3.2&&t<4){drop[i]+=was-dir(leg[2]);if(!i)n++}};
  for(;t<4;t+=step){
   acts.before();cat.update(step);acts.after(step);
   paws.forEach((p,i)=>{const q=cat.skel.bone(p.replace('hand','forearm').replace('foot','shin')).quaternion;first[i]??=q.clone();if(began[i]<0&&q.angleTo(first[i])>.15)began[i]=t});
  }
  return {sag:drop.map(v=>v/n),began,apart:Math.max(...began)-Math.min(...began)};
 }finally{Math.random=old}
}
/** 입을 한껏 벌렸을 때 윗입술 앞면과 턱끝이 위아래로 움직이는 거리 (m). glb 는 고양이 모델의 바이트 */
export function lips(glb:Uint8Array){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),mesh=pelt(glb,cat.skel);
 shapeMouth(mesh);
 const at=cat.skel.restHead.get('jaw')!,jaw=mesh.skeleton.bones.findIndex(b=>b.name==='jaw');
 const {position:P,normal:N,skinIndex:J,skinWeight:W}=mesh.geometry.attributes,a=-.74,
  // 입술과 턱은 처음 빚은 얼굴의 자리로 고른다. 입 모양을 고쳐도 같은 곳을 잰다
  first=mesh.geometry.attributes._paint??P;
 let lip=1,top=-1,chin=-1,n=0,sum=0;
 for(let i=0;i<P.count;i++){
  let w=0,all=0;for(let c=0;c<4;c++){all+=W.getComponent(i,c);if(J.getComponent(i,c)===jaw)w+=W.getComponent(i,c)}
  sum=Math.max(sum,Math.abs(all-1));
  // 턱은 실제 턱 관절을 중심으로 돈다
  const y=P.getY(i),z=P.getZ(i),down=w*((y-at.y)*(Math.cos(a)-1)-(z-at.z)*Math.sin(-a));
  const fx=Math.abs(first.getX(i)),fy=first.getY(i),fz=first.getZ(i);
  if(fx<.0135&&fz>.2765&&fy>.2868&&fy<.302&&N.getZ(i)>.2){lip=Math.min(lip,down);top=Math.max(top,down);n++}
  if(fx<.006&&fy>.270&&fy<.284&&fz>.266)chin=Math.max(chin,down);
 }
 return {lip,top,chin,n,sum};
}

/** 앉은 호두의 머리를 문지르며 손과 고개가 한 칸에 움직인 폭을 잰다. 길이는 m, 각은 ° */
export function pet(seed:number){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),hand=new Petting(cat),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  cat.sitDown('sit');cat.tailRestSide=-1;
  const turn=()=>cat.skel.bone('head').getWorldQuaternion(new Quaternion());
  // 호두가 스스로 고개를 돌린 몫은 빼고 손 때문에 더해진 회전만 잰다
  const extra=new Quaternion(),solo=()=>{hand.before();cat.update(step);const q=turn();hand.after(step);extra.copy(turn()).multiply(q.invert())};
  for(let t=0;t<4;t+=step)solo();
  const head=()=>cat.skel.bone('head').getWorldPosition(new Vector3());
  const from=head().add(new Vector3(0,.35,1.2)),ray=(x:number,y:number)=>new Ray(from.clone(),head().add(new Vector3(x,y,0)).sub(from).normalize());
  const miss=hand.touches(ray(.3,0)),hit=hand.touches(ray(0,.02));
  hand.press(ray(0,.03));
  let jump=0,spin=0,shown=0,lean=0,was=hand.at.clone(),q=extra.clone();
  for(let t=0;t<5;t+=step){
   if(t<2.5)hand.drag(ray(.03*Math.sin(t*5),.03+.03*Math.cos(t*4)));
   solo();
   if(t>.6)jump=Math.max(jump,hand.at.distanceTo(was));
   was.copy(hand.at);spin=Math.max(spin,extra.angleTo(q)*180/Math.PI);lean=Math.max(lean,2*Math.acos(Math.min(1,Math.abs(extra.w)))*180/Math.PI);q=extra.clone();
   shown=Math.max(shown,hand.touch);
  }
  hand.release();for(let t=0;t<3;t+=step)solo();
  const left=hand.shown;
  // 짧게 누르면 두 번 쓰다듬고 저절로 간다
  hand.press(ray(0,.03));for(let i=0;i<6;i++)solo();hand.release();const again=hand.on;let last=0;
  for(let t=0;t<6;t+=step){solo();if(hand.on)last=t}
  // 손이 떠난 뒤에는 덧씌운 회전이 남지 않는다
  hand.before();const bare=['neck_02','head','ear_L_01','ear_R_01'].map(n=>cat.skel.bone(n).quaternion.clone());hand.after(step);
  const off=Math.max(...['neck_02','head','ear_L_01','ear_R_01'].map((n,i)=>cat.skel.bone(n).quaternion.angleTo(bare[i])*180/Math.PI));
  return {miss,hit,jump,spin,lean,shown,left,again,last,off,ended:hand.shown};
 }finally{Math.random=old}
}

/** 앉아서 꼬리를 흔드는 동안 꼬리 끝이 오간 폭, 한 칸에 움직인 거리, 바닥에 잠긴 깊이 (m)와 꺾인 각 (°) */
export function wag(seed:number,side:number,strength=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.tailWag=strength;
  cat.sitDown('sit');cat.tailRestSide=side;const step=1/60;for(let t=0;t<4;t+=step)cat.update(step);
  const names=[...cat.skel.restLocalQ.keys()].filter(n=>n.startsWith('tail_')).sort();
  const p=new Vector3(),q=new Quaternion(),was=new Vector3(),low=new Vector3(9,9,9),high=new Vector3(-9,-9,-9);let fast=0,sink=0,bend=0,beats=0,way=0,x0=0;
  for(let t=0;t<24;t+=step){
   cat.update(step);
   let prev:Vector3|null=null;
   for(const n of names){
    const b=cat.skel.bone(n);b.getWorldPosition(p);sink=Math.max(sink,room.heightAt(p.x,p.z)-p.y);
    const a=new Vector3(0,1,0).applyQuaternion(b.getWorldQuaternion(q));if(prev)bend=Math.max(bend,a.angleTo(prev)*180/Math.PI);prev=a;
   }
   if(t>0)fast=Math.max(fast,p.distanceTo(was));was.copy(p);low.min(p);high.max(p);
   const d=Math.sign(p.x-x0);if(Math.abs(p.x-x0)>.004){if(way&&d!==way)beats++;way=d;x0=p.x}
  }
  return {count:names.length,wide:high.clone().sub(low).setY(0).length(),fast,sink,bend,beats};
 }finally{Math.random=old}
}


/** 실제 털가죽으로 방석을 눌러 본다. 앱에서처럼 자세에 맞춰 살갗의 모양을 바꾸고, 천은 움직이는 동안 두 칸에 한 번, 쉬는 동안 여섯 칸에 한 번 고친다. 앉거나 엎드린 동안 눌린 깊이, 꼬리 때문에 더 눌린 깊이(dip, 꼬리 없이 누른 천과 견준다), 살갗이 천에 잠기거나 떠 있는 정도, 떨림, 떠난 뒤 남은 자국 (mm) */
export function squash(glb:Uint8Array,pose:'sit'|'loaf',seed=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60,cushions=makeCushions();
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.tailRestSide=-1;cat.cloth=(x,z)=>Math.max(...cushions.map(c=>c.top(x,z)));
  const mesh=pelt(glb,cat.skel),sole=new Sole([mesh]),here=cushions[0],bare=makeCushions(),P=here.cloth.attributes.position,start=(P.array as Float32Array).slice();
  let was=0,shake=0,finite=true,most=0,brush=0,clear=99,tremble=0;const tip=new Vector3(),tip0=new Vector3();
  let clock=0,skip=0,since=0;
  const run=(t:number,still=false)=>{for(let k=0;k<t;k+=step){
   cat.update(step);clock+=step;since+=step;mould(mesh,cat.eyeClose,clock,0,cat.sit);cat.skel.root.updateMatrixWorld(true);
   if(++skip>=(cat.sit?.phase==='hold'?6:2)){skip=0;for(const c of [...cushions,...bare])c.clear();sole.each(.145,(x,y,z,light)=>{for(const c of cushions)c.touch(x,y,z,light);if(!light)for(const c of bare)c.touch(x,y,z)});for(const c of cushions)c.update(since);for(const c of bare)c.update(since);since=0}
   most=Math.max(most,...cushions.map(c=>c.deepest));if(still)shake=Math.max(shake,Math.abs(here.deepest-was));was=here.deepest;
   if(cat.sit?.phase==='enter')sole.each(.16,(x,y,z,light)=>{const h=light?Math.max(...cushions.map(c=>c.at(x,z))):0;if(h)brush=Math.max(brush,h-y)});
   cat.skel.bone('tail_09').getWorldPosition(tip);if(cat.sit&&cat.tailRest>.2&&cat.tailRest<.7)clear=Math.min(clear,tip.y-Math.max(...cushions.map(c=>c.top(tip.x,tip.z))));if(still)tremble=Math.max(tremble,tip.distanceTo(tip0)/step);tip0.copy(tip);
  }};
  run(.5);cat.sitDown(pose);run(4);run(3,true);
  const pressed=here.deepest;let sunk=0,near=9,under=0,laid=0,tails=0,dip=0;
  sole.each(.16,(x,y,z,light)=>{const h=light?here.at(x,z):0;if(!h)return;tails++;under=Math.max(under,h-y);dip=Math.max(dip,bare[0].at(x,z)-h);if(Math.abs(y-h)<.006)laid++});
  sole.each(.075,(x,y,z,light)=>{const h=light?0:here.at(x,z);if(!h)return;sunk=Math.max(sunk,h-y);near=Math.min(near,Math.abs(y-h))});
  for(const c of cushions)for(const g of [c.cloth.attributes.position,c.cloth.attributes.normal])for(const v of g.array)finite&&=Number.isFinite(v);
  cat.standUp();run(2);cat.setGoal(new Vector3(1.2,0,-.054));run(9);
  let mark=0;for(let i=0;i<start.length;i++)mark=Math.max(mark,Math.abs(start[i]-P.array[i]));
  return {points:sole.size,pressed:pressed*1e3,most:most*1e3,sunk:sunk*1e3,near:near*1e3,shake:shake*1e3,mark:mark*1e3,brush:brush*1e3,clear:clear*1e3,dip:dip*1e3,tremble,under:under*1e3,laid,tails,left:cat.chest.x,finite};
 }finally{Math.random=old}
}
/** 식빵을 구운 몸의 겉모습 (mm). round 는 엉덩이 뒤가 꼬리 밑(9cm)과 바닥(5mm)을 잇는 곧은 금보다 볼록한 정도(칼로 자른 듯하면 0 에 가깝다), back 은 꼬리 밑 엉덩이가 등뼈 가운데(spine_02)에서 뒤로 나온 거리, loose 는 몸에 감은 꼬리가 살갗에서 떨어진 가장 먼 틈, paws 는 뒷발이 같은 높이의 몸 밖으로 나온 거리, gap 은 배와 바닥 사이 */
export function bread(glb:Uint8Array,seed=1,side=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),run=(t:number)=>{for(let k=0;k<t*60;k++)cat.update(1/60)};
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);run(.5);cat.sitDown('sit');run(3.5);cat.shiftRest('loaf');cat.tailRestSide=side;run(4);cat.skel.root.updateMatrixWorld(true);
  const mesh=pelt(glb,cat.skel),{bones,boneInverses}=mesh.skeleton,{position:P,skinIndex:J,skinWeight:W}=mesh.geometry.attributes;mould(mesh,0,0,0,cat.sit);
  const M=bones.map((b,i)=>new Matrix4().multiplyMatrices(b.matrixWorld,boneInverses[i])),forms=mesh.geometry.morphAttributes.position!,on=mesh.morphTargetInfluences!,v=new Vector3(),w=new Vector3(),at=cat.skel.bone('spine_02').getWorldPosition(new Vector3()),floor=room.heightAt(at.x,at.z);
  const body:number[][]=[],feet:number[][]=[];
  for(let i=0;i<P.count;i++){
   v.fromBufferAttribute(P as BufferAttribute,i);on.forEach((k,f)=>{if(k)v.addScaledVector(w.fromBufferAttribute(forms[f] as BufferAttribute,i),k)});
   const q=new Vector3();let foot=0,other=0;for(let c=0;c<4;c++){const j=J.getComponent(i,c),k=W.getComponent(i,c);if(!k)continue;q.addScaledVector(w.copy(v).applyMatrix4(M[j]),k);if(/^(foot|toes)_/.test(bones[j].name))foot+=k;if(/^(tail|head|jaw|ear|eye|neck)/.test(bones[j].name))other+=k}
   q.sub(at);const x=q.x*Math.cos(cat.yaw)-q.z*Math.sin(cat.yaw),z=q.x*Math.sin(cat.yaw)+q.z*Math.cos(cat.yaw),one=[x*1e3,(q.y+at.y-floor)*1e3,z*1e3];
   if(foot>.5)feet.push(one);else if(other<.2)body.push(one);
  }
  const rear=(y:number)=>Math.min(...body.filter(p=>Math.abs(p[1]-y)<4&&Math.abs(p[0])<25).map(p=>p[2]));
  // 앞뒤 1cm, 위아래 6mm 안의 몸통보다 옆으로 더 나온 발
  const paws=Math.max(...feet.map(f=>{const near=body.filter(p=>Math.abs(p[2]-f[2])<10&&Math.abs(p[1]-f[1])<6&&p[0]*f[0]>0);return near.length?Math.abs(f[0])-Math.max(...near.map(p=>Math.abs(p[0]))):99}));
  const line=(y:number)=>rear(5)+(rear(90)-rear(5))*(y-5)/85;
  // 꼬리 관절마다 가장 가까운 몸통 살갗까지의 거리에서 그 자리 꼬리의 굵기를 뺀다
  const loose=Math.max(...[18,17.5,17,16.8,16.5,16,15.5,13.2,10.2].map((thick,k)=>{
   const q=cat.skel.bone('tail_'+String(k+2).padStart(2,'0')).getWorldPosition(new Vector3()).sub(at),x=(q.x*Math.cos(cat.yaw)-q.z*Math.sin(cat.yaw))*1e3,y=(q.y+at.y-floor)*1e3,z=(q.x*Math.sin(cat.yaw)+q.z*Math.cos(cat.yaw))*1e3;
   return Math.min(...body.map(p=>Math.hypot(p[0]-x,p[1]-y,p[2]-z)))-thick}));
  return {round:Math.min(...[30,45,60].map(y=>line(y)-rear(y))),back:-Math.min(...[30,45,60].map(rear)),loose,paws,gap:Math.min(...body.filter(p=>Math.abs(p[2])<40).map(p=>p[1]))};
 }finally{Math.random=old}
}
/** 앉았다가 엎드리고 일어서는 동안 앞발과 앞다리 끝이 다 접히기 전에, 쉴 때보다 절반 밑으로 눌리거나 두 배 넘게 늘어난 모서리의 비율 가운데 가장 큰 값 */
export function crumple(glb:Uint8Array,whole=false){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/120,run=(t:number)=>{for(let k=0;k<t;k+=step)cat.update(step)};
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);run(.5);cat.sitDown('sit');run(3);
  const mesh=pelt(glb,cat.skel,whole),{bones,boneInverses}=mesh.skeleton,{position:P,skinIndex:J,skinWeight:W}=mesh.geometry.attributes,ix=mesh.geometry.index!,forms=mesh.geometry.morphAttributes.position!,v=new Vector3(),w=new Vector3();
  const paw=bones.map(b=>/^(forearm|hand|fingers)_/.test(b.name)),own=Array.from({length:P.count},(_,i)=>{let sum=0;for(let c=0;c<4;c++)if(paw[J.getComponent(i,c)])sum+=W.getComponent(i,c);return sum>.95}),rest=(i:number)=>new Vector3().fromBufferAttribute(P as BufferAttribute,i);
  const edges:[number,number,number][]=[];for(let t=0;t<ix.count;t+=3)for(let c=0;c<3;c++){const a=ix.getX(t+c),b=ix.getX(t+(c+1)%3),long=own[a]&&own[b]?rest(a).distanceTo(rest(b)):0;if(long>.0008)edges.push([a,b,long])}
  let most=0;const watch=(t:number)=>{for(let n=0;n<t*120;n++){
   cat.update(step);const fold=cat.sit?.weight('loaf')??0;if(n%5||fold<.4||fold>.86)continue;
   mould(mesh,0,0,0,cat.sit);cat.skel.root.updateMatrixWorld(true);
   const M=bones.map((b,i)=>new Matrix4().multiplyMatrices(b.matrixWorld,boneInverses[i])),done=new Map<number,Vector3>();
   const at=(i:number)=>{let q=done.get(i);if(q)return q;v.copy(rest(i));mesh.morphTargetInfluences!.forEach((k,f)=>{if(k)v.addScaledVector(w.fromBufferAttribute(forms[f] as BufferAttribute,i),k)});q=new Vector3();for(let c=0;c<4;c++){const k=W.getComponent(i,c);if(k)q.addScaledVector(w.copy(v).applyMatrix4(M[J.getComponent(i,c)]),k)}done.set(i,q);return q};
   most=Math.max(most,edges.filter(([a,b,long])=>{const r=at(a).distanceTo(at(b))/long;return r<.5||r>2}).length/edges.length);
  }};
  if(!cat.shiftRest('loaf'))throw Error('식빵 실패');watch(1.8);cat.standUp();watch(1.4);
  return {most,edges:edges.length};
 }finally{Math.random=old}
}
/** 아무도 없는 방석의 모양: 크기, 딛는 높이보다 도톰한 정도(mm), 뒤집힌 윗면의 수, 이음매 */
export function plump(){
 return makeCushions().map(c=>{
  const {position:p,normal:n}=c.cloth.attributes,ix=c.cloth.index!;c.cloth.computeBoundingBox();c.cord.computeBoundingBox();
  let down=0;for(let i=0;i<p.count;i++)if(p.getY(i)>.045&&n.getY(i)<=0)down++;
  const edges=new Map<string,number>();for(let t=0;t<ix.count;t+=3)for(let k=0;k<3;k++){const a=ix.getX(t+k),b=ix.getX(t+(k+1)%3),e=a+'>'+b;edges.set(e,(edges.get(e)??0)+1)}
  // 이웃한 두 면은 같은 모서리를 반대 방향으로 지난다
  let torn=0;for(const [e,m] of edges){const [a,b]=e.split('>');if(m!==1||(!edges.has(b+'>'+a)&&p.getY(+a)>.01))torn++}
  const top=(x:number,z:number)=>(c.at(c.spot.x+x*c.spot.w/2,c.spot.z+z*c.spot.d/2)-.055)*1e3;
  return {spot:c.spot,cloth:c.cloth.boundingBox,cord:c.cord.boundingBox,down,torn,middle:top(0,0),half:top(.6,.5)};
 });
}
export {windowGlass,PANES,ROWS} from '../studio/miniature/glass';
export const cushion=()=>makeCushions()[0];
export {DoubleSide as DOUBLE} from 'three';
import type {Pelt} from '../src/cat/pelt';
export {songs,pause,Birds,Outside} from '../src/birds';
import {mould,splitFold} from '../src/cat/hodu';

/** 앉은 호두의 몸(뼈 이름)을 문질러 손이 닿은 갈래와, 손이 살갗에서 떨어진 거리, 한 칸에 움직인 폭(m)을 잰다 */
export function stroke(glb:Uint8Array,bone:string,seed=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),run=(t:number,each=()=>{})=>{for(let k=0;k<t;k+=step){hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true);each()}};
  cat.sitDown('sit');cat.tailRestSide=-1;run(4);
  const at=()=>cat.skel.bone(bone).getWorldPosition(new Vector3()),eye=new Vector3(.10,.75,1.45),ray=(x=0)=>new Ray(eye.clone(),at().add(new Vector3(x,0,0)).sub(eye).normalize());
  const wide=hand.touches(new Ray(eye.clone(),at().add(new Vector3(.6,.2,0)).sub(eye).normalize())),hit=hand.touches(ray());
  if(!hit)return {hit,wide};
  hand.press(ray());const zone=(hand as unknown as {zone:string}).zone;let jump=0,off=0,shown=0,t=0;const was=hand.at.clone(),P=mesh.geometry.attributes.position,v=new Vector3();
  run(4,()=>{
   t+=step;if(t<2)hand.drag(ray(.02*Math.sin(t*5)));
   if(t>.8)jump=Math.max(jump,hand.at.distanceTo(was));was.copy(hand.at);shown=Math.max(shown,hand.touch);
   if(t>1&&Math.round(t/step)%30===0){const {skinIndex:J,skinWeight:W}=mesh.geometry.attributes,M=mesh.skeleton.bones.map((b,i)=>new Matrix4().multiplyMatrices(b.matrixWorld,mesh.skeleton.boneInverses[i])),q=new Vector3();let least=1;for(let i=0;i<P.count;i+=3){q.set(0,0,0);for(let c=0;c<4;c++)if(W.getComponent(i,c))q.addScaledVector(v.fromBufferAttribute(P,i).applyMatrix4(M[J.getComponent(i,c)]),W.getComponent(i,c));least=Math.min(least,q.distanceTo(hand.at))}off=Math.max(off,least)}
  });
  hand.release();run(3);
  return {hit,wide,zone,jump,off,shown,left:hand.shown};
 }finally{Math.random=old}
}
/** 누운 호두의 배를 잡아 뒷발차기를 시킨다. 앞발과 손 사이의 거리, 두 발이 찬 횟수, 발이 오간 폭 (m), 한 칸에 돈 각 (°), 문 입과 손 사이의 거리, 고개가 한 칸에 돈 각, 물고 있는 동안 입을 벌린 정도 */
export function clutch(seed:number,side:number,let_=-1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),acts=new Acts(cat),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const run=(t:number,each=()=>{})=>{for(let k=0;k<t;k+=step){acts.before();cat.update(step);acts.after(step);cat.skel.root.updateMatrixWorld(true);each()}},at=(n:string)=>cat.skel.bone(n).getWorldPosition(new Vector3());
  run(.5);cat.sitDown('sit');run(3.5);cat.shiftRest('loaf');run(4);
  const belly=()=>at('spine_02').add(new Vector3(0,.09,0)),early=acts.grab(belly());
  acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3);
  const rolling=(run(.6),acts.grab(belly()));run(2.9);
  const taken=acts.grab(belly());let paws=0,t=0,held=0,turn=0,where='';const kicks=[0,0],up=[false,false],near=[9,9],far=[0,0],feet=['foot_L','foot_R'],bones=['forearm_L','forearm_R','thigh_L','thigh_R','shin_L','shin_R'],prev=bones.map(n=>cat.skel.bone(n).getWorldQuaternion(new Quaternion())),q=new Quaternion();
  const {skel}=cat,jaws=()=>new Vector3(0,.283,.262).sub(skel.restHead.get('head')!).applyQuaternion(skel.restWorldQ.get('head')!.clone().invert()).applyQuaternion(skel.bone('head').getWorldQuaternion(new Quaternion())).add(at('head')),face=skel.bone('head').getWorldQuaternion(new Quaternion());
  let bite=0,nod=0;const open=[1,0];
  run(9,()=>{
   if(acts.roll>.98)nod=Math.max(nod,skel.bone('head').getWorldQuaternion(q).angleTo(face)*180/Math.PI);skel.bone('head').getWorldQuaternion(face);
   t+=step;if(let_>=0&&t>=let_&&t<let_+step)acts.free();
   bones.forEach((n,i)=>{cat.skel.bone(n).getWorldQuaternion(q);if(acts.roll>.98){const a=q.angleTo(prev[i])*180/Math.PI;if(a>turn){turn=a;where=n+' '+t.toFixed(2)+'초'}}prev[i].copy(q)});
   if(!acts.hold)return;held=t;
   if(t<.8)return;
   bite=Math.max(bite,jaws().distanceTo(acts.hold));open[0]=Math.min(open[0],acts.open);open[1]=Math.max(open[1],acts.open);
   paws=Math.max(paws,at('hand_L').distanceTo(acts.hold),at('hand_R').distanceTo(acts.hold));
   feet.forEach((n,i)=>{const d=at(n).distanceTo(acts.hold!);near[i]=Math.min(near[i],d);far[i]=Math.max(far[i],d);const on=acts.kick[i]>.6;if(on&&!up[i])kicks[i]++;up[i]=on||acts.kick[i]>.3&&up[i]});
  });
  const busy=acts.kind;run(20);
  return {early,rolling,taken,bite,nod,open,paws,held,where,kicks,sweep:far.map((f,i)=>f-near[i]),turn,busy,after:acts.kind,hold:acts.hold,legs:cat.skel.bone('shin_L').quaternion.toArray().every(Number.isFinite)};
 }finally{Math.random=old}
}
/** 앞발(손목 아래)의 살갗이 가슴과 배의 살갗을 가장 깊이 파고든 만큼(m)과 그 뼈를 재는 자 */
function pokes(mesh:SkinnedMesh):()=>[number,string]{
 const {position:P,skinIndex:J,skinWeight:W}=mesh.geometry.attributes,index=mesh.geometry.index!,{bones,boneInverses}=mesh.skeleton,mats=bones.map(()=>new Matrix4()),v=new Vector3(),tris:number[][]=[],paws:number[]=[];
 const main=[...Array(P.count).keys()].map(i=>{let b=0;for(let c=1;c<4;c++)if(W.getComponent(i,c)>W.getComponent(i,b))b=c;return W.getComponent(i,b)>.6?bones[J.getComponent(i,b)].name:''}),body=(i:number)=>/^(chest|spine_0\d)$/.test(main[i]);
 for(let i=0;i<index.count;i+=3){const t=[0,1,2].map(k=>index.getX(i+k));if(t.every(body))tris.push(t)}
 const near=[...new Set(tris.flat())];main.forEach((n,i)=>{if(/^(hand|fingers)_/.test(n)&&i%9===0)paws.push(i)});
 const skin=(i:number)=>{const o=new Vector3(),p=new Vector3().fromBufferAttribute(P as BufferAttribute,i);for(let c=0;c<4;c++){const k=W.getComponent(i,c);if(k)o.addScaledVector(v.copy(p).applyMatrix4(mats[J.getComponent(i,c)]),k)}return o};
 return ()=>{
  bones.forEach((b,i)=>mats[i].multiplyMatrices(b.matrixWorld,boneInverses[i]));
  const at=new Map(near.map(i=>[i,skin(i)])),mid=new Vector3();at.forEach(q=>mid.addScaledVector(q,1/at.size));let deep=0,who='';
  // 살갗의 점에서 몸 바깥쪽으로 곧장 나갈 때 몸의 겉을 안쪽에서 뚫고 나오면, 그 거리만큼 파고든 것이다. 여섯 쪽 가운데 가장 가까운 겉을 본다
  const spine=bones.find(b=>b.name==='spine_03')!.getWorldPosition(new Vector3()),chest=bones.find(b=>b.name==='chest')!.getWorldPosition(new Vector3()),along=chest.sub(spine).normalize(),ray=new Ray(),hit=new Vector3();
  for(const i of paws){
   const p=skin(i),o=p.clone().sub(spine).addScaledVector(along,-p.clone().sub(spine).dot(along)),far=o.length();if(far>.16)continue;o.normalize();const side=new Vector3().crossVectors(along,o);let least=Infinity;
   for(const [a,b] of [[1,0],[.8,.6],[.8,-.6]]){ray.set(p,o.clone().multiplyScalar(a).addScaledVector(side,b));let out=Infinity,n=0;for(const [x,y,z] of tris){const A=at.get(x)!,B=at.get(y)!,C=at.get(z)!;if(ray.intersectTriangle(A,B,C,false,hit)){n++;out=Math.min(out,hit.distanceTo(p))}}if(n%2===0){least=0;break}least=Math.min(least,out)}
   if(least<Infinity&&least>deep){deep=least;who=main[i]}
  }
  return [deep,who];
 };
}
/**
 * 손으로 배를 만지는 여러 경우. from 초 동안 구른 뒤 배(엉덩이 쪽으로 low 만큼 내려간 곳)를 누르고, 뗄 때와 끌 때, 그만둘 때를 정한다.
 * head 면 머리에서 시작해 그 시간(초) 뒤 배로 끌고, again 이면 그때 머리를 다시 누르며, late 면 일어나기 그만큼 전에 누른다.
 * part 를 주면 배 대신 그 뼈를 around(rad)쪽에서 보고 누르고, first 면 머리를 톡 누르고 그 시간(초) 뒤에 배를 누른다.
 * 붙잡힌 시간, 두 발이 찬 횟수, 붙잡힌 손과 보이는 손의 거리(m), 발끝이 한 칸에 움직인 폭(m), 마디가 한 칸에 돈 각(°),
 * 손이 보이지 않는데 차고 있던 시간과 그만둔 뒤에도 찬 시간(초), 앞다리가 바닥에 잠긴 깊이(m), 누른 뒤 손이 남아 있던 시간(초)을 잰다
 */
export function rub(glb:Uint8Array,{tail=0,from=3.5,low=0,lift=Infinity,pull=Infinity,quit=Infinity,head=0,again=Infinity,late=0,seed=1,side=1,deep=false,part='',around=0,first=0}){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),run=(t:number,each=()=>{})=>{for(let k=0;k<t;k+=step){hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true);each()}},at=(n:string)=>cat.skel.bone(n).getWorldPosition(new Vector3());
  run(.5);cat.sitDown('sit');run(3.5);cat.shiftRest('loaf');run(4);
  acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3);run(from);
  const aim=(n:string,to=n,k=0)=>{const p=at(n).lerp(at(to),k),b=cat.skel.bone('spine_02'),eye=new Vector3(0,-1,0).applyQuaternion(b.getWorldQuaternion(new Quaternion()).multiply(cat.skel.restWorldQ.get('spine_02')!.clone().invert())).multiplyScalar(.9).add(p);return new Ray(eye,p.sub(eye).normalize())};
  const face=()=>{const eye=new Vector3(.10,.75,1.45);return new Ray(eye,at('head').sub(eye).normalize())},inner=acts as unknown as {t:number,end:number},floor=room.heightAt(cat.chest.x,cat.chest.z);
  if(late)while(inner.end-inner.t>late)run(step);
  // 꼬리 뿌리를 톡 누르고 tail 초 뒤에 배를 누른다
  if(tail){const r=aim('tail_03');hand.touches(r);hand.press(r);if((hand as unknown as {zone:string}).zone!=='body')throw new Error('꼬리가 아닌 곳');run(.1);hand.release();run(tail-.1)}
  if(first){hand.touches(face());hand.press(face());run(.1);hand.release();run(first-.1)}
  const from0=()=>new Vector3(cat.chest.x+1.45*Math.sin(around),.75,cat.chest.z+1.45*Math.cos(around));
  hand.press(part?new Ray(from0(),at(part).sub(from0()).normalize()):head?face():aim('spine_02','pelvis',low));const zone=(hand as unknown as {zone:string}).zone;
  const ends=['hand_L','hand_R','foot_L','foot_R'],was=ends.map(at),bones=['hand_L','hand_R','fingers_L','fingers_R','foot_L','foot_R'],prev=bones.map(n=>cat.skel.bone(n).getWorldQuaternion(new Quaternion())),q=new Quaternion();
  let leap=0,gone=0;const spot0=new Vector3();let t=0,held=0,gap=0,far=0,hop=0,turn=0,where='',air=0,after=0,sink=0,stay=0,snap=0,bury=0,buried='';const kicks=[0,0],up=[false,false],inside=pokes(mesh);
  run(12,()=>{
   t+=step;if(deep&&acts.roll>=1&&Math.round(t/step)%6===0){const [d,n]=inside();if(d>bury){bury=d;buried=n+' '+t.toFixed(2)+'초'}}if(head&&t>=head&&t<head+.6)hand.drag(aim('spine_02','pelvis',low));if(t>=again&&t<again+step)hand.press(face());if(hand.shown>.05)stay=t;
   if(t>=lift&&t<lift+step)hand.release();if(t>=pull&&t<pull+1){const eye=new Vector3(.10,.75,1.45);hand.drag(new Ray(eye,at('head').sub(eye).normalize()))}if(t>=quit&&t<quit+step){hand.stop();acts.stop()}
   ends.forEach((n,i)=>{const p=at(n);hop=Math.max(hop,p.distanceTo(was[i]));if(i<2&&t>quit-step/2&&t<quit+.15)snap=Math.max(snap,p.distanceTo(was[i]));was[i].copy(p)});
   bones.forEach((n,i)=>{cat.skel.bone(n).getWorldQuaternion(q);const a=q.angleTo(prev[i])*180/Math.PI;if(a>turn){turn=a;where=n+' '+t.toFixed(2)+'초'}prev[i].copy(q)});
   if(acts.kind)for(const n of ['forearm_L','forearm_R','hand_L','hand_R'])sink=Math.max(sink,floor-at(n).y);
   if(Math.max(...acts.kick)>.3){if(hand.shown<.3)air+=step;if(t>quit+.1)after+=step}
   // 붙잡혔다가 거두는 손이 0.1초 동안 살갗을 따라 움직인 폭
   if(acts.hold){spot0.copy(hand.at);gone=0}else if(held&&gone<.1){gone+=step;leap=Math.max(leap,hand.at.distanceTo(spot0))}
   if(!acts.hold)return;if(!held)far=hand.at.distanceTo(acts.hold);held+=step;gap=Math.max(gap,hand.at.distanceTo(acts.hold));
   [0,1].forEach(i=>{const on=acts.kick[i]>.6;if(on&&!up[i])kicks[i]++;up[i]=on||acts.kick[i]>.3&&up[i]});
  });
  return {zone,held,kicks,gap,far,hop,snap,leap,turn,where,air,after,sink,stay,on:hand.on,left:hand.shown,bury,buried};
 }finally{Math.random=old}
}
/** 머리를 톡 누르고 wait 초 뒤에 등을 누를 때 손이 한 칸에 옮겨 가는 가장 먼 거리 */
export function cross(glb:Uint8Array,wait:number){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const mesh=pelt(glb,cat.skel),hand=new Petting(cat,mesh,new Acts(cat)),was=new Vector3();let jump=0;
 const run=(t:number,watch=false)=>{for(let k=0;k<t;k+=step){hand.before();cat.update(step);hand.after(step);cat.skel.root.updateMatrixWorld(true);if(watch)jump=Math.max(jump,hand.at.distanceTo(was));was.copy(hand.at)}};
 const ray=(n:string)=>{const p=cat.skel.bone(n).getWorldPosition(new Vector3()),eye=new Vector3(.10,.75,1.45);return new Ray(eye,p.sub(eye).normalize())},press=(n:string)=>{const r=ray(n);hand.touches(r);hand.press(r)};
 run(.5);cat.sitDown('sit');run(3.5);press('head');run(.1);hand.release();run(wait);const shown=hand.shown;press('spine_02');const zone=(hand as unknown as {zone:string}).zone;run(1,true);
 return {zone,shown,jump};
}
/** 머리를 문지르던 손가락을 떼지 않고 등으로, 다시 머리로 천천히 끈다. 손이 한 칸에 움직인 가장 먼 거리와 지난 부위 */
export function glide(glb:Uint8Array,long:number,seed=1){
 const old=Math.random;Math.random=seeded(seed);try{
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const mesh=pelt(glb,cat.skel),hand=new Petting(cat,mesh,new Acts(cat)),was=new Vector3(),zones:string[]=[];let jump=0,where='';
 const run=(t:number,each?:(u:number)=>void)=>{for(let k=0;k<t;k+=step){each?.(k/t);hand.before();cat.update(step);hand.after(step);cat.skel.root.updateMatrixWorld(true);const z=(hand as unknown as {zone:string}).zone;if(each){if(zones.at(-1)!==z)zones.push(z);const d=hand.at.distanceTo(was);if(d>jump){jump=d;where=z+' '+(k/t).toFixed(2)}}was.copy(hand.at)}};
 const eye=new Vector3(.10,.75,1.45),to=(u:number)=>{const a=cat.skel.bone('head').getWorldPosition(new Vector3()),b=cat.skel.bone('spine_01').getWorldPosition(new Vector3());return new Ray(eye,a.lerp(b,u).sub(eye).normalize())};
 run(.5);cat.sitDown('sit');run(3.5);const first=to(0);hand.touches(first);hand.press(first);run(.8);
 run(long,u=>hand.drag(to(u)));run(long,u=>hand.drag(to(1-u)));
 return {jump,where,zones};
 }finally{Math.random=old}
}
/**
 * 꼬리 뿌리를 long 초 누른다. pose 가 stand 면 서 있는 호두를 누르는 도중(4초)에 엎드리게 한다.
 * jump 는 꼬리 끝이 한 칸에 움직인 가장 먼 거리, sink 는 꼬리 살갗이 방석 천에 묻힌 깊이(누르지 않은 쌍둥이보다 더), hop 은 뒤이어 머리를 만질 때 손이 한 칸에 움직인 거리다
 */
export function rump(glb:Uint8Array,pose:'stand'|'stand0'|'sit'|'loaf',long:number,side=-1,next=.6){
 const step=1/60,cushions=makeCushions(),top=(x:number,z:number)=>Math.max(...cushions.map(c=>c.top(x,z)));
 const born=()=>{const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true});cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.tailRestSide=side;cat.cloth=top;return cat};
 const cat=born(),mesh=pelt(glb,cat.skel),sole=new Sole([mesh]),hand=new Petting(cat,mesh,new Acts(cat)),tip=new Vector3(),was=new Vector3(),at=new Vector3();
 let jump=0,sink=0,plain=0,hop=0,t=0,when='';
 const deep=()=>{let d=0;sole.each(.16,(x,y,z,light)=>{const h=light?Math.max(...cushions.map(c=>c.at(x,z))):0;if(h)d=Math.max(d,h-y)});return d};
 const run=(long:number,watch:''|'plain'|'tail'|'hand'='')=>{for(let k=0;k<long;k+=step){
  t+=step;hand.before();cat.update(step);
  if(watch==='tail'){cat.skel.root.updateMatrixWorld(true);plain=Math.max(plain,deep())}
  hand.after(step);cat.skel.root.updateMatrixWorld(true);
  for(const c of cushions)c.clear();sole.each(.16,(x,y,z,light)=>{for(const c of cushions)c.touch(x,y,z,light)});for(const c of cushions)c.update(step);
  cat.skel.bone('tail_09').getWorldPosition(tip);
  if(watch==='tail'){const d=tip.distanceTo(was);if(d>jump){jump=d;when=t.toFixed(2)}sink=Math.max(sink,deep())}
  if(watch==='hand'&&hand.shown>.05)hop=Math.max(hop,hand.at.distanceTo(at));was.copy(tip);at.copy(hand.at);
 }};
 const ray=(n:string)=>{const p=cat.skel.bone(n).getWorldPosition(new Vector3()),eye=p.clone().add(new Vector3(-.25,.5,.35));return new Ray(eye,p.sub(eye).normalize())},press=(n:string)=>{const r=ray(n);hand.touches(r);hand.press(r)};
 run(.5);if(pose==='sit'||pose==='loaf'){cat.sitDown(pose);run(4)}
 press('pelvis');const zone=(hand as unknown as {zone:string}).zone;
 if(pose==='stand'){run(4,'tail');cat.sitDown('loaf');run(long-4,'tail')}else run(long,'tail');
 const lift=hand['rump'];hand.release();run(next,'tail');press('head');run(1.5,'hand');
 return {zone,lift,jump:jump*1e3,when,sink:sink*1e3,plain:plain*1e3,hop:hop*1e3};
}
/** 앉은 호두의 머리와 등을 가리킬 때 살갗까지의 거리와, 그 자리의 뼈까지 실제 거리 */
export function depth(glb:Uint8Array){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const mesh=pelt(glb,cat.skel),hand=new Petting(cat,mesh,new Acts(cat));
 for(let t=0;t<.5;t+=step)cat.update(step);cat.sitDown('sit');for(let t=0;t<3.5;t+=step)cat.update(step);cat.skel.root.updateMatrixWorld(true);
 return ['head','spine_02'].map(n=>{const p=cat.skel.bone(n).getWorldPosition(new Vector3()),eye=new Vector3(.10,.75,1.45),way=p.clone().sub(eye).normalize();
  return {far:hand.reach(new Ray(eye,way)),real:p.distanceTo(eye)-.04,miss:hand.reach(new Ray(eye,new Vector3(0,1,0)))}});
}
/** 쓰다듬다가 호두가 방에서 사라지면 남는 것과, 저절로 쓰다듬는 도중에 다시 톡 누른 것이 길게 누른 것으로 바뀌는지 */
export function quit(){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),hand=new Petting(cat),step=1/60;
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();cat.update(step);hand.after(step)}},ray=()=>{const h=cat.skel.bone('head').getWorldPosition(new Vector3()),eye=h.clone().add(new Vector3(0,.35,1.2));return new Ray(eye,h.sub(eye).normalize())};
 run(1);hand.pat();run(1);hand.press(ray());run(.05);hand.release();const again=hand.on;
 hand.before();cat.update(step);const bare=cat.skel.bone('head').quaternion.clone();hand.after(step);hand.clear();
 return {again,on:hand.on,shown:hand.shown,touch:hand.touch,off:cat.skel.bone('head').quaternion.angleTo(bare)};
}
/** 머리를 0.15초 누르고 뗀 뒤에도 저절로 쓰다듬는지. tap 이 false 면 끌다가 뗀 것이다 */
export function flick(tap:boolean){
 const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),hand=new Petting(cat),step=1/60;
 cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();cat.update(step);hand.after(step)}},h=cat.skel.bone('head').getWorldPosition(new Vector3()),eye=h.clone().add(new Vector3(0,.35,1.2));
 run(1);hand.press(new Ray(eye,h.sub(eye).normalize()));run(.15);hand.release(tap);run(.3);return hand.on;
}
/** 앉은 호두가 볼 곳을 바꿀 때 고개가 옮겨 가는 모양. 걸린 때(초), 가장 빠를 때의 자리(0~1), 목이 늦는 때(초), 지나친 각(°) */
export function glance(from:number,to:number,seed=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/120,spot=(a:number)=>new Vector3(cat.chest.x+1.2*Math.sin(cat.yaw+a*Math.PI/180),.25,cat.chest.z+1.2*Math.cos(cat.yaw+a*Math.PI/180));
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);const run=(t:number,each=()=>{})=>{for(let k=0;k<t;k+=step){cat.update(step);each()}};
  run(.5);cat.sitDown('sit');cat.attention=spot(from);run(5);cat.attention=spot(to);
  const {hm}=cat as unknown as {hm:{y:number,neck:number}},ys:number[]=[],ns:number[]=[];run(1.6,()=>{ys.push(hm.y);ns.push(hm.neck)});
  const a=ys[0],b=ys.at(-1)!,n0=ns[0],n1=ns.at(-1)!,at=(l:number[],s:number,e:number,k:number)=>l.findIndex(v=>(v-s)/(e-s)>=k),v=ys.map((y,i)=>i?Math.abs(y-ys[i-1]):0),t0=at(ys,a,b,.05),t1=at(ys,a,b,.85),fast=v.indexOf(Math.max(...v));
  return {took:(t1-t0)*step,peak:(fast-t0)/(t1-t0),wait:t0*step,late:(at(ns,n0,n1,.5)-at(ys,a,b,.5))*step,over:Math.max(...ys.map(y=>(y-b)*Math.sign(b-a)))*180/Math.PI,jerk:Math.max(...v)/step*180/Math.PI};
 }finally{Math.random=old}
}
/** 앉은 호두가 고개를 크게 돌리거나 돌리지 않는 동안 공용 난수를 쓴 횟수. 눈 깜빡임과 고개가 걸음의 난수를 밀어내지 않는지 본다 */
export function draws(turn:boolean,seed=1){
 const old=Math.random,next=seeded(seed);let count=0;Math.random=()=>{count++;return next()};
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60,spot=(a:number)=>new Vector3(cat.chest.x+1.2*Math.sin(cat.yaw+a),.25,cat.chest.z+1.2*Math.cos(cat.yaw+a));
  cat.placeAt(-.111,.018,.936);cat.sitDown('sit');let blinks=0,shut=false;
  for(let t=0;t<20;t+=step){cat.attention=spot(turn&&t%2>1?.8:0);cat.update(step);const now=cat.eyeClose>.5;if(now&&!shut)blinks++;shut=now}
  return {count,blinks};
 }finally{Math.random=old}
}
export {reach} from '../src/lens';

export {Voice,unpack} from '../src/voice';
export {chime} from '../src/bell';
export {RATE,LOUD,loop,smack,wipe,rustle,grab,kick,step as pawStep} from '../src/voice';
/** 호두의 움직임에서 나는 소리를 때와 함께 적는다. what 은 볼 행동이고, 걷기는 방석 옆 책상까지 갔다 온다 */
export function noises(what:'yawn'|'cut'|'lick'|'belly'|'walk'|'pet'|'still'|'mute'|'stroke'|'nap'|'dab'|'touch'|'hush'|'gone'|'doze'|'held'|'idle'|'shut'|'refused'|'parted'|'lift'|'rest',seed=1){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),dt=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  const out:{t:number,name:Sound|null,touched:boolean,long?:number}[]=[],hum:number[]=[],acts=new Acts(cat),pet=new Petting(cat,undefined,acts);let t=0,kind='';
  const mouth:number[]=[];let voice:{purr(k:number,petted:boolean):void}|undefined;
  let deaf=what==='mute'||what==='idle';const ears:Ears={hears:()=>!deaf,sound(name,touched,_,long){out.push({t,name,touched,long})},purr(k,petted){hum.push(k);voice?.purr(k,petted)},place(){}},ear=new Noises(cat,acts,pet,room,ears);
  const run=(long:number,each=()=>{})=>{for(let k=0;k<long;k+=dt){t+=dt;pet.before();acts.before();cat.update(dt);acts.after(dt);pet.after(dt);ear.update(dt,true);mouth.push(acts.open);each()}};
  cat.sitDown(what==='belly'||what==='parted'?'loaf':'sit');run(4);
  // 앉는 소리까지만 남기고 여기서부터 잰다
  const sat=out.map(o=>o.name);out.length=hum.length=mouth.length=0;t=0;
  if(what==='yawn'||what==='cut'){acts.start('yawn');if(what==='cut'){run(.8);acts.stop()}run(4)}
  if(what==='lick'){acts.start('lick');const plan=(acts as unknown as {plan:{from:number,to:number,kind:string}[]}).plan.map(p=>({...p}));run(12);return {sat,out,hum,plan}}
  if(what==='belly'){acts.start('belly');run(3);acts.grab(cat.skel.bone('spine_02').getWorldPosition(new Vector3()));kind='hold';run(3);acts.drop();run(16)}
  // 배를 붙잡고 차는 도중에 소리를 껐다 켰다. 손을 놓은 뒤 다시 붙잡게 하면 소리가 난다
  if(what==='held'){
   const belly=()=>cat.skel.bone('spine_02').getWorldPosition(new Vector3());cat.shiftRest('loaf');run(4);acts.start('belly');run(3);acts.grab(belly());run(.6);out.length=0;ear.hush();pet.on=true;(pet as unknown as {ray:Ray}).ray=new Ray(new Vector3(0,1,1),new Vector3(0,0,-1));let n=0;run(.9,()=>pet.drag(new Ray(new Vector3(0,1,1),new Vector3(.004*(++n%5),0,-1).normalize())));pet.on=false;const still=out.slice(),on=!!acts.hold;acts.drop();run(1.8);out.length=0;acts.grab(belly());run(1);
   return {sat,out,hum,still,on};
  }
  // 소리를 낼 수 없는 채로 오래 두었다가 처음 만진다
  if(what==='idle'){run(90+seed*.7);out.length=0;deaf=false;const from=t;pet.pat(6);run(6);return {sat,out:out.map(o=>({...o,t:o.t-from})),hum}}
  // 야옹하는 도중에 소리를 껐다
  if(what==='shut'){while(!out.some(o=>o.name==='meow'))run(dt);run(.1*seed);const from=mouth.length;ear.hush();deaf=true;run(1.2);return {sat,out,hum,mouth:mouth.slice(from-1)}}
  if(what==='walk'){cat.setGoal(new Vector3(-.62,0,.25));run(6)}
  if(what==='pet'){pet.pat(6);run(5);pet.stop();run(9)}
  if(what==='still'||what==='mute')run(300);
  // 쓰다듬는 도중에 소리를 껐다 켠 뒤, 손을 떼지 않은 채 눈을 감고 있다
  if(what==='doze'){pet.pat(400);run(1);ear.hush();out.length=0;run(200,()=>{cat.eyeHold=.955});return {sat,out,hum,on:pet.on}}
  if(what==='nap'){cat.eyeHold=.955;run(200,()=>{cat.eyeHold=.955})}
  if(what==='stroke'){pet.pat(60);run(60);pet.stop()}
  // 야옹한 뒤에 0.5초만 만지고 그대로 둔다
  if(what==='touch'){while(!out.some(o=>o.name==='meow'))run(dt);const from=t;run(1);pet.pat(6);run(.5);pet.stop();run(130);return {sat,out:out.filter(o=>o.name==='meow'&&o.t>from),hum,from}}
  // 3초 쓰다듬고 손을 뗀 뒤 소리를 끈다
  if(what==='hush'){pet.pat(6);run(3);pet.stop();run(.1);const joy=ear.joy;ear.hush();hum.length=0;run(5);return {sat,out,hum,joy}}
  // 저절로 쓰다듬는 도중에 화면을 떠났다가 돌아온 뒤, 새로 만진다
  if(what==='gone'){pet.pat(60);run(5);const next=()=>(ear as unknown as {next:number,clock:number}).next-(ear as unknown as {clock:number}).clock;const soon=next();ear.hush();hum.length=out.length=0;run(8);const quiet=hum.slice(),heard=out.slice(),later=next()+8,on=pet.on;hum.length=0;pet.pat(3);run(2);return {sat,out:heard,hum,quiet,on,soon,later}}
  // 재생을 거절당한 채 6초 쓰다듬고 손을 뗀 뒤 3초 뒤에 허락되고(late), 다시 쓰다듬다가 뗀다
  if(what==='refused'){const heard:number[][]=[];let ready=false,want=0;voice={purr(k,petted){if(ready&&(petted||k<want))want=k;heard.at(-1)!.push(want)}};heard.push([]);pet.pat(60);run(6);pet.stop();run(3);const joy=ear.joy;ready=true;heard.push([]);run(6);heard.push([]);pet.pat(60);run(3);heard.push([]);pet.stop();run(9);return {sat,out,hum,joy,heard}}
  // 쓰다듬은 직후 셈을 쉬면(서랍만 볼 때) 나던 골골송을 거두는지
  if(what==='rest'){const heard:number[]=[];pet.pat(60);run(5);voice={purr(k,petted){heard.push(k,petted?1:0)}};ear.rest();return {sat,out,hum,joy:ear.joy,heard:[heard],parted:false}}
  // 손을 떼는 바로 그때, 다음 화면을 그리기 전에 뗀 것으로 전해지는지. 머리에서 뗄 때와 배에서 뗄 때
  if(what==='lift'){const heard:number[]=[];const one=(zone:string)=>{pet.pat(60);run(6);const p=pet as unknown as {zone:string,held_:number};p.zone=zone;p.held_=1;voice={purr(k,petted){heard.push(petted?1:0)}};pet.release(zone==='belly');const n=heard.length;voice=undefined;return n};one('head');run(1);one('belly');return {sat,out,hum,joy:ear.joy,heard:[heard],parted:pet.parted}}
  // 재생을 거절당한 채 머리를 쓰다듬은 뒤 배에서 손을 떼는 참에 허락된다. 붙잡힐 때까지 0.5초를 본다
  if(what==='parted'){const heard:number[]=[];let ready=false;voice={purr(k,petted){if(ready&&petted)heard.push(k)}};acts.start('belly');run(3);pet.pat(60);run(6);const joy=ear.joy;(pet as unknown as {brief:boolean}).brief=true;const parted=pet.parted;ready=true;run(.5);return {sat,out,hum,joy,heard:[heard],parted}}
  // 6초 쓰다듬고 1초 쉬기를 되풀이한다
  if(what==='dab')for(let i=0;i<16;i++){pet.pat(6);run(6);pet.stop();run(1)}
  return {sat,out,hum,plan:[],kind,mouth};
 }finally{Math.random=old}
}
/** 호두의 발과 꼬리 끝을 앞이나 around(rad)쪽에서 눌렀을 때 손이 닿는다고 본 살갗. 발보다 뒤에 있는 살갗이면 그 거리(m)를 함께 적는다 */
export function paws(glb:Uint8Array,pose:'sit'|'loaf'|'belly',seed=1,side=1,around=NaN,long=3.5){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)}};
  run(.5);cat.sitDown('sit');run(3.5);if(pose!=='sit'){cat.shiftRest('loaf');run(4)}
  if(pose==='belly'){acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3);run(long)}
  const eye=Number.isNaN(around)?new Vector3(.10,.75,1.45):new Vector3(cat.chest.x+1.45*Math.sin(around),.75,cat.chest.z+1.45*Math.cos(around)),out:{name:string,behind:number,belly:boolean,held:boolean}[]=[],inner=hand as unknown as {pelt:Pelt,zone:string};
  for(const name of ['hand_L','hand_R','foot_L','foot_R','forearm_L','forearm_R','shin_L','shin_R','tail_08']){
   const p=cat.skel.bone(name).getWorldPosition(new Vector3()),ray=new Ray(eye.clone(),p.clone().sub(eye).normalize()),far=p.distanceTo(eye),hit=inner.pelt.pick(ray);
   out.push({name,behind:hit?hit.bone.localToWorld(hit.at.clone()).distanceTo(eye)-far:0,belly:!!hit?.belly,held:false});
  }
  return out;
 }finally{Math.random=old}
}
/** 앉거나 누운 호두를 화면에서 촘촘히 눌러, 고른 자리를 살갗의 면에 실제로 처음 닿는 곳과 견준다. through 는 발을 눌렀는데 그 앞이나 뒤의 살갗을 만진 수, lost 는 보이는 살갗인데 만지지 못한 수 */
export function sight(glb:Uint8Array,pose:'sit'|'loaf'|'belly',seed:number,side:number,long:number,around:number,one?:number[]){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)}};
  run(.5);cat.sitDown('sit');run(3.5);if(pose!=='sit'){cat.shiftRest('loaf');run(4)}if(pose==='belly'){acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3);run(long)}
  // 화면에서처럼 자세의 변형까지 입힌다
  mould(mesh,0,0,0,cat.sit&&{weight:k=>cat.sit!.weight(k)*(1-acts.roll)});const skin=(hand as unknown as {pelt:Pelt}).pelt;
  if(one){const ray=new Ray(new Vector3(...one.slice(0,3)),new Vector3(...one.slice(3)).normalize()),hit=skin.pick(ray,.10);return {paws:0,skin:1,through:0,lost:+!hit,bone:hit?.bone.name,belly:hit?.belly,far:hit?hit.bone.localToWorld(hit.at.clone()).distanceTo(ray.origin):0}}
  const forms=mesh.geometry.morphAttributes.position!,on2=mesh.morphTargetInfluences!,u=new Vector3();
  const {position:p,skinIndex:j,skinWeight:w}=mesh.geometry.attributes,index=mesh.geometry.index!.array,bones=mesh.skeleton.bones,mats=bones.map((b,i)=>new Matrix4().multiplyMatrices(b.matrixWorld,mesh.skeleton.boneInverses[i])),v=new Vector3(),at:Vector3[]=[],paw:boolean[]=[];
  for(let i=0;i<p.count;i++){const o=new Vector3();let most=0,name='';for(let c=0;c<4;c++){const k=w.getComponent(i,c),b=j.getComponent(i,c);if(k>most){most=k;name=bones[b].name}if(!k)continue;v.fromBufferAttribute(p as BufferAttribute,i);on2.forEach((m,f)=>{if(m)v.addScaledVector(u.fromBufferAttribute(forms[f] as BufferAttribute,i),m)});o.addScaledVector(v.applyMatrix4(mats[b]),k)}at.push(o);paw.push(/^(forearm|hand|fingers|shin|foot|toes|tail_0[4-9]|tail_10)/.test(name))}
  const eye=new Vector3(cat.chest.x+1.45*Math.sin(around),.75,cat.chest.z+1.45*Math.cos(around)),front=cat.chest.clone();front.y=cat.skel.bone('spine_02').getWorldPosition(new Vector3()).y;front.sub(eye).normalize();
  const right=new Vector3().crossVectors(front,new Vector3(0,1,0)).normalize(),up=new Vector3().crossVectors(right,front),out={paws:0,skin:0,through:0,lost:0};
  for(let y=-9;y<=9;y++)for(let x=-9;x<=9;x++){
   const ray=new Ray(eye.clone(),front.clone().addScaledVector(right,x*.019).addScaledVector(up,y*.019).normalize());let near=Infinity,on=false;
   for(let f=0;f<index.length;f+=3)if(ray.intersectTriangle(at[index[f]],at[index[f+1]],at[index[f+2]],false,v)){const d=v.distanceTo(eye);if(d<near){near=d;on=[0,1,2].filter(c=>paw[index[f+c]]).length>1}}
   if(near===Infinity)continue;const hit=skin.pick(ray,.10);
   if(!on){out.skin++;if(!hit)out.lost++}else{out.paws++;if(hit&&Math.abs(hit.bone.localToWorld(hit.at.clone()).sub(eye).dot(ray.direction)-near)>.02)out.through++}
  }
  return out;
 }finally{Math.random=old}
}
/** 손가락을 끌 때 닿은 자리가 앞뒤로 튄 거리들. 큰 것부터. kept 는 1cm 쯤 끌어도 보이는 살갗의 깊이가 그대로인(12mm 안) 곳, over 는 1mm 쯤 끌어 몸의 가장자리를 넘는 곳, off 는 1cm 쯤 끄는 앞뒤가 모두 몸을 비껴간 곳(이것만 옮긴 거리). trail 을 주면 그 가로 자리에서 세로로 차례차례 끄는 동안 닿은 자리가 한 번에 옮긴 가장 먼 거리만 leap 로 준다 */
export function slide(glb:Uint8Array,pose:'sit'|'loaf'|'belly',seed:number,side:number,long:number,around:number,one?:number[],trail?:[number,number[]]){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)}};
  run(.5);cat.sitDown('sit');run(3.5);if(pose!=='sit'){cat.shiftRest('loaf');run(4)}if(pose==='belly'){acts.start('belly',{x:cat.chest.x+side*Math.cos(cat.yaw),z:cat.chest.z-side*Math.sin(cat.yaw)} as Vector3);run(long)}
  mould(mesh,0,0,0,cat.sit&&{weight:k=>cat.sit!.weight(k)*(1-acts.roll)});const skin=(hand as unknown as {pelt:Pelt}).pelt,index=mesh.geometry.index!.array,name:string[]=[],at:Vector3[]=[],v=new Vector3();
  const {skinIndex:j,skinWeight:w,position:p}=mesh.geometry.attributes,bones=mesh.skeleton.bones,mats=bones.map((b,i)=>new Matrix4().multiplyMatrices(b.matrixWorld,mesh.skeleton.boneInverses[i])),forms=mesh.geometry.morphAttributes.position!,on2=mesh.morphTargetInfluences!,u=new Vector3();
  for(let i=0;i<p.count;i++){const o=new Vector3(),q=new Vector3().fromBufferAttribute(p as BufferAttribute,i);on2.forEach((m,f)=>{if(m)q.addScaledVector(u.fromBufferAttribute(forms[f] as BufferAttribute,i),m)});let c=0;for(let k=0;k<4;k++){const s=w.getComponent(i,k);if(s>w.getComponent(i,c))c=k;if(s)o.addScaledVector(v.copy(q).applyMatrix4(mats[j.getComponent(i,k)]),s)}at.push(o);name.push(bones[j.getComponent(i,c)].name)}
  const look=(r:Ray,last?:Vector3)=>{let near=Infinity,on=false;for(let f=0;f<index.length;f+=3)if(r.intersectTriangle(at[index[f]],at[index[f+1]],at[index[f+2]],false,v)){const d=v.distanceTo(r.origin);if(d<near){near=d;on=[0,1,2].filter(c=>/^(forearm|hand|fingers|shin|foot|toes|tail_0[4-9]|tail_10)/.test(name[index[f+c]])).length>1}}
   const hit=on?null:skin.pick(r,.10,false,last),spot=hit?.bone.localToWorld(hit.at.clone());return spot&&{near,spot,to:spot.clone().sub(r.origin).dot(r.direction)}};
  const eye=new Vector3(cat.chest.x+1.45*Math.sin(around),.75,cat.chest.z+1.45*Math.cos(around)),front=cat.chest.clone();front.y=cat.skel.bone('spine_02').getWorldPosition(new Vector3()).y;front.sub(eye).normalize();
  if(one){eye.set(one[0],one[1],one[2]);front.set(one[3],one[4],one[5]).normalize()}
  const right=new Vector3().crossVectors(front,new Vector3(0,1,0)).normalize(),up=new Vector3().crossVectors(right,front),kept:number[]=[],over:number[]=[],off:number[]=[];
  const ray=(x:number,y:number)=>new Ray(eye.clone(),front.clone().addScaledVector(right,x).addScaledVector(up,y).normalize()),n=one?0:8;let leap=0,last:Vector3|undefined;
  if(trail){for(const y of trail[1]){const s=skin.pick(ray(trail[0],y),.10,false,last);if(!s)continue;const at=s.bone.localToWorld(s.at.clone());if(last)leap=Math.max(leap,at.distanceTo(last));last=at}return {kept,over,off,leap}}
  for(let y=-n;y<=n;y++)for(let x=-n;x<=n;x++){const a=look(ray(x*.021,y*.021));if(!a)continue;for(const [dx,dy] of one?[[.007,0],[-.007,0]]:[[.007,0],[0,.007]]){const b=look(ray(x*.021+dx,y*.021+dy),a.spot);if(!b)continue;if(Math.abs(b.near-a.near)<.012)kept.push(Math.abs(b.to-a.to));
   // 둘 다 몸을 비껴가면 가장 가까운 살갗의 자리끼리 견준다
   if(a.near===Infinity&&b.near===Infinity)off.push(b.spot.distanceTo(a.spot));
   // 한쪽만 몸에 닿으면 그 사이를 반씩 좁혀, 가장자리 바로 안팎을 견준다
   if((a.near===Infinity)!==(b.near===Infinity)){let [l,h]=[a,b],s=0,e=1;while(e-s>.12){const m=(s+e)/2,r=look(ray(x*.021+dx*m,y*.021+dy*m),l.spot);if(r&&(r.near===Infinity)===(a.near===Infinity)){l=r;s=m}else{if(r)h=r;e=m}}
    // 바로 앞의 자리(l)에서 넘어간 것으로 잰다. 귀 끝, 귀 뒤의 머리, 몸 바깥을 7mm 안에 다 지나면 처음 자리(a)는 이미 다른 살갗이다
    h=look(ray(x*.021+dx*e,y*.021+dy*e),l.spot)??h;over.push(Math.abs(h.to-l.to))}}}
  const most=(l:number[])=>l.sort((a,b)=>b-a);return {kept:most(kept),over:most(over),off:most(off),leap};
 }finally{Math.random=old}
}
/** 앉은 호두를 한 눈길로 가만히 누르고 있는 0.65초 동안 닿은 뼈들과, 닿은 자리가 한 칸에 옮긴 가장 먼 거리(leap)와 처음에서 가장 멀어진 거리(far). then 이 있으면 20칸 뒤 그쪽으로 끈다 */
export function linger(glb:Uint8Array,one:number[],then?:number[]){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;let clock=0;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),go=()=>{hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);clock+=step;mould(mesh,0,clock,0,cat.sit);cat.skel.root.updateMatrixWorld(true)};
  for(let k=0;k<30;k++)go();cat.sitDown('sit');for(let k=0;k<210;k++)go();
  const spot=()=>(hand as unknown as {spot:{bone:Object3D,at:Vector3}}).spot,at=()=>spot().bone.localToWorld(spot().at.clone());
  hand.press(new Ray(new Vector3(...one.slice(0,3)),new Vector3(...one.slice(3)).normalize()));const first=at(),names=new Set<string>();let last=first,leap=0,far=0;
  for(let k=0;k<39;k++){if(then&&k===20)hand.drag(new Ray(new Vector3(...one.slice(0,3)),new Vector3(...then).normalize()));go();const now=at();names.add(spot().bone.name);leap=Math.max(leap,now.distanceTo(last));far=Math.max(far,now.distanceTo(first));last=now}
  return {names:[...names],leap,far};
 }finally{Math.random=old}
}
/** 앉아서 옆을 보던 호두를 누르자마자 앞을 보게 할 때, 0.65초 동안 닿은 자리가 눈길에서 벗어난 가장 먼 거리(off)와 0.2초 뒤부터 그려진 손이 벗어난 가장 먼 거리(drawn), 한 칸에 옮긴 가장 먼 거리(leap) */
export function turned(glb:Uint8Array,one:number[],look=[.7,.12,.1]){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;let clock=0;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),go=()=>{hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);clock+=step;mould(mesh,0,clock,0,cat.sit);cat.skel.root.updateMatrixWorld(true)};
  cat.attention=new Vector3(...look);for(let k=0;k<30;k++)go();cat.sitDown('sit');for(let k=0;k<210;k++)go();
  const mine=hand as unknown as {zone:string,spot:{bone:Object3D,at:Vector3}},ray=new Ray(new Vector3(...one.slice(0,3)),new Vector3(...one.slice(3)).normalize());
  hand.press(ray);const zone=mine.zone,bone=mine.spot?.bone.name;cat.attention=cat.viewer.clone();let off=0,drawn=0,leap=0,last:Vector3|undefined;
  for(let k=0;k<39;k++){go();if(k>=12)drawn=Math.max(drawn,ray.distanceToPoint(hand.at));if(mine.zone!=='body')continue;const p=mine.spot.bone.localToWorld(mine.spot.at.clone());off=Math.max(off,ray.distanceToPoint(p));if(last)leap=Math.max(leap,p.distanceTo(last));last=p}
  return {zone,bone,off,drawn,leap};
 }finally{Math.random=old}
}
/** 걷는 호두의 가슴을 가만히 누르고 있을 때, 만지는 살갗이 손가락이 가리키는 곳에서 가장 멀리 벗어난 거리 */
export function chase(glb:Uint8Array,around:number){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),go=()=>{hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)};
  for(let k=0;k<30;k++)go();cat.setGoal(new Vector3(.45,room.heightAt(.45,.05),.05));let wait=0;while(!cat.isWalking&&wait++<300)go();for(let k=0;k<30;k++)go();
  const eye=new Vector3(cat.chest.x+1.45*Math.sin(around),.6,cat.chest.z+1.45*Math.cos(around)),ray=new Ray(eye,cat.skel.bone('chest').getWorldPosition(new Vector3()).sub(eye).normalize()),mine=hand as unknown as {zone:string,spot:{bone:Object3D,at:Vector3}};
  hand.press(ray);const zone=mine.zone;let off=0,went=0;const from=cat.chest.clone();
  for(let k=0;k<30&&mine.zone==='body'&&cat.isWalking&&hand.touches(ray);k++){go();if(mine.zone!=='body'||!hand.touches(ray))break;off=Math.max(off,ray.distanceToPoint(mine.spot.bone.localToWorld(mine.spot.at.clone())));went=cat.chest.distanceTo(from)}
  return {zone,off,went};
 }finally{Math.random=old}
}
/** 행동을 시작한 지 long 초에 두 뼈 사이를 0.65초 동안 가만히 눌렀을 때, 만지는 살갗이 손가락이 가리키는 곳에서 가장 멀리 벗어난 거리(off)와 한 칸에 옮긴 가장 먼 거리(leap) */
export function during(glb:Uint8Array,kind:'lick'|'yawn',seed:number,long:number,around:number,[a,b,k]:[string,string,number]){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/120;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);cat.viewer.set(.1,.36,1.5);
  const mesh=pelt(glb,cat.skel),acts=new Acts(cat,{meshes:[mesh]} as never),hand=new Petting(cat,mesh,acts),go=()=>{hand.before();acts.before();cat.update(step);acts.after(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)},run=(t:number)=>{for(let s=0;s<t;s+=step)go()};
  cat.sitDown('sit');run(4);const began=acts.start(kind);run(long);
  const at=(n:string)=>cat.skel.bone(n).getWorldPosition(new Vector3()),eye=new Vector3(cat.chest.x+1.45*Math.sin(around),.75,cat.chest.z+1.45*Math.cos(around)),ray=new Ray(eye,at(a).lerp(at(b),k).sub(eye).normalize()),mine=hand as unknown as {zone:string,spot:{bone:Object3D,at:Vector3}};
  hand.press(ray);const zone=mine.zone;let off=0,leap=0,last:Vector3|undefined;
  for(let s=0;s<78&&mine.zone==='body';s++){go();const p=mine.spot.bone.localToWorld(mine.spot.at.clone());off=Math.max(off,ray.distanceToPoint(p));if(last)leap=Math.max(leap,p.distanceTo(last));last=p}
  return {began,zone,off,leap};
 }finally{Math.random=old}
}
/** 앉은 호두의 옆구리를 만지기 전, 만지는 동안, 막 뗀 뒤, 자세가 돌아온 뒤에 쓰다듬는 중으로 보는지 */
export function lull(glb:Uint8Array){
 const old=Math.random;Math.random=seeded(1);
 try{
  const room=new Room(),cat=new Cat(room,new NavGrid(room),{defs:bonesFromJson(rig as never),probeScale:1.5,clips:true}),step=1/60;
  cat.clipWalk=false;cat.placeAt(-.111,.018,.936);
  const mesh=pelt(glb,cat.skel),hand=new Petting(cat,mesh,new Acts(cat,{meshes:[mesh]} as never)),run=(t:number)=>{for(let k=0;k<t;k+=step){hand.before();cat.update(step);hand.after(step);cat.skel.root.updateMatrixWorld(true)}};
  cat.sitDown('sit');run(4);const eye=new Vector3(.10,.75,1.45),before=hand.busy;hand.press(new Ray(eye,cat.skel.bone('spine_01').getWorldPosition(new Vector3()).sub(eye).normalize()));run(1.5);
  const during=hand.busy;hand.stop();run(.2);const just=hand.busy;run(5);return {before,during,just,later:hand.busy};
 }finally{Math.random=old}
}
