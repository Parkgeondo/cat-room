// 앱과 같은 관절 설정(rigTransform)을 적용한 고양이의 움직임을 잰다.
import {Quaternion,Vector3} from 'three';
import {Cat} from '../src/cat/cat';
import {bonesFromJson} from '../src/cat/modelCat';
import rig from '../src/cat/rig_tabby.json';
import {NavGrid} from '../src/world/nav';
import {Room} from '../src/world/room';
import {seeded} from './check';
const DT=1/120;
/** 걷는 도중에 다시 부르는 동선: 놓는 자리(x, z, 방향), 지나는 곳(x, z, 칸 수), 마지막 목적지(x, z) */
type Recall={place:number[],via:number[][],to:number[]};
export function measure(seed:number,mode:'정해진'|'자유'|'짧은'|'전환'|'유턴'|'곧게'|Recall='정해진'){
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
