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
export function measure(seed:number,mode:'정해진'|'자유'|'짧은'|'전환'|'유턴'|Recall='정해진'){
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
  if(typeof mode==='object'){cat.placeAt(mode.place[0],mode.place[1],mode.place[2]);step(60)}else{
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
   call(x,z);let folded=0,off=0;const h=room.heightAt(cat.chest.x,cat.chest.z);
   // 둘레 5cm 원 안이 모두 같은 면인지. 깔개가 만나는 모서리도 잡히게 안쪽까지 촘촘히 본다
   const flat=(q:Vector3)=>{
    for(let R=0;R<=5;R++)for(let i=0;i<120;i++)if(Math.abs(room.heightAt(q.x+Math.sin(i*Math.PI/60)*R*.01,q.z+Math.cos(i*Math.PI/60)*R*.01)-h)>.01)return false;
    return true;
   };
   until(()=>{
    if((cat as unknown as {fold:unknown}).fold){
     folded++;
     // 접어 도는 동안 가슴과 엉덩이는 딛고 있던 면을 벗어나지 않는다
     for(const q of [cat.chest,cat.pelvis])if(!flat(q))off++;
    }
    return !cat.sit&&!cat.isWalking;
   },20,'다시 부르기');
   return {...report(),folded,off,miss:Math.hypot(cat.chest.x-x,cat.chest.z-z)*1000};
  }
  if(mode==='유턴'){
   // 등 뒤로 멀리 부르면 엉덩이를 축으로 앞몸이 접혀 돈다: 머리 → 가슴 → 엉덩이 순 (큰 원을 그리며 걷지 않는다)
   let roll=0,lead=9,lag=9,miss=0;
   for(const [x,face,to] of [[.2,1.57,-.36],[-.3,-1.57,.3]]){
    cat.placeAt(x,.02,face);warm=0;planted.fill(0);step(120);
    const root=cat.skel.bone('neck_01'),head=cat.skel.bone('head'),n=new Vector3();
    const look=()=>{head.getWorldPosition(p);root.getWorldPosition(n);return Math.atan2(p.x-n.x,p.z-n.z)};
    const turned=(a:number)=>Math.abs(Math.atan2(Math.sin(a-face),Math.cos(a-face)));
    const from=cat.pelvis.clone();let headAt=0,chestAt=0,rearAt=0,t=0,around=false;
    cat.setGoal(new Vector3(to,room.heightAt(to,.03),.03));step(8);
    until(()=>{
     t+=DT;
     if(!headAt&&turned(look())>.8)headAt=t;
     if(!chestAt&&turned(cat.yaw)>.8)chestAt=t;
     if(!rearAt&&turned((cat as unknown as {hipYaw:number}).hipYaw)>.8)rearAt=t;
     // 가슴이 거의 뒤로 돌 때까지 엉덩이가 밀려난 거리
     if(turned(cat.yaw)>2.4)around=true;
     if(!around)roll=Math.max(roll,from.distanceTo(cat.pelvis)*1000);
     return !cat.isWalking;
    },20,'도착 '+to);
    if(!headAt||!chestAt||!rearAt)throw Error('유턴 감지 실패');
    lead=Math.min(lead,chestAt-headAt);lag=Math.min(lag,rearAt-chestAt);miss=Math.max(miss,Math.hypot(cat.chest.x-to,cat.chest.z-.03)*1000);
   }
   return {...report(),roll,lead,lag,miss};
  }
  if(mode==='자유'){
   // 앱(scene.ts)과 같은 규칙으로 부르기, 집중, 나갔다 오기를 아무 때나 섞는다
   const root=cat.skel.root.position,walk=(x:number,z:number)=>{cat.setGoal(new Vector3(x,room.heightAt(x,z),z));linger=0};
   const home=()=>{
    const dir=new Vector3(-.13-root.x,0,-root.z);
    if(dir.length()<.09)dir.set(Math.sin(cat.yaw),0,Math.cos(cat.yaw));
    dir.normalize();walk(-.13+dir.x*.146,.018+dir.z*.132);
   };
   let calm=false,wanted=true,manual=0,linger=0,next=1,rests=0;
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
      else if(cat.sitDown(pose))rests++;else if(linger>3.5)home();
     }
    }else linger=0;
    out=!wanted;step();
   }
   return {...report(),rests};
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
