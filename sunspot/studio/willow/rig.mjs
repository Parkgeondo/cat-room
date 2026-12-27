// 기존 앱을 그대로 두고 이 버전의 시뮬레이션과 앱에 같은 관절 설정을 적용한다.
export function rigTransform(code,id){
 code=code.replaceAll('\r\n','\n');
 const file=id.replaceAll('\\','/');
 function edit(before,after){
  if(!code.includes(before))throw Error('리그 변경 위치 확인 필요 '+before);
  code=code.replace(before,after);
 }
 if(file.endsWith('/src/cat/pose.ts')){
  edit('c.tailRest = wr;', 'c.tailRest = smoothstep(w);');  edit('rear: 0.118','rear: 0.098');
  edit('c.swingPos(leg, u, leg.pos);',`leg.pos.lerpVectors(leg.liftPos,s.target,smoothstep(u));
    leg.pos.y+=Math.sin(Math.PI*u)**2*(leg.front?.019:.014);`);  edit('rear: 0.078','rear: 0.056');
  edit('frontPawBehindChest: 0.04','frontPawBehindChest: -0.016');
  edit('frontPawSide: 0.024','frontPawSide: 0.029');
  edit('pelvisBehindHindPaw: 0.115','pelvisBehindHindPaw: 0.116');
  edit('hindAlpha: 1.42','hindAlpha: 1.46');
  edit('hindPawAhead: 0.075','hindPawAhead: 0.09');
  edit('hindPawSide: 0.032','hindPawSide: 0.034');
  edit('frontPawBehindChest: 0.08','frontPawBehindChest: 0.02');
  edit('frontPawSide: 0.008','frontPawSide: 0.026');
  edit('frontAlpha: -1.5','frontAlpha: -1.4');
  edit('c.poseHind = { alpha: cfg.hindAlpha, w: wr };', `const flex=this.kind==='sit'&&!this.rising&&!this.from? .09*Math.sin(Math.PI*smoothstep((w-.35)/.65))**2:0;
    c.poseHind = {alpha:cfg.hindAlpha-flex,w:wr};`);  return code;
 }
 if(file.endsWith('/src/cat/cat.ts')){
  edit('const d = this.room.escape(p.x, p.y - 0.013, p.z, _w);','const d = this.room.escape(p.x, p.y - TAIL_R[i], p.z, _w);');
  edit('if (d > 0) p.addScaledVector(_w, d);',`if(d>0){
          p.addScaledVector(_w,d);
          // 접촉 후 길이가 줄어들면 남은 길이만큼 바닥을 따라 이동한다.
          if(_w.y>.95){
            const dy=p.y-pp.y,len=this.tailLen[i-1];
            _t.subVectors(p,pp).setY(0);
            if(_t.lengthSq()<1e-12)_t.set(-Math.sin(this.chordYaw),0,-Math.cos(this.chordYaw));
            _t.setLength(Math.sqrt(Math.max(0,len*len-dy*dy)));
            p.set(pp.x+_t.x,p.y,pp.z+_t.z);
          }
        }`);
  edit('if (this.poseFront && leg.planted)', 'if(this.sit&&!leg.planted)target=.28-.38*Math.sin(Math.PI*leg.u);\n    if (this.poseFront)');
  edit('leg.alpha = leg.planted ? lerp(leg.alpha, target, damp(20, dt)) : target;', '[leg.alpha, leg.alphaVel] = settle(leg.alpha, leg.alphaVel, this.sit?target:clamp(target,-.76,.94), leg.planted||this.sit?32:FOOT_SPRING, dt);');
  edit('if (this.poseHind && leg.planted)','if (this.poseHind)');
  edit('theta = lerp(flat, pth + 0.3, keyCurve(curlKeys, leg.u));',`const lift=clamp01((base.y-this.room.heightAt(base.x,base.z)-.012)/.029);
        theta=lerp(flat,clamp(pth+.15,.08,this.sit?.42:1.36),keyCurve(curlKeys, leg.u)*lift);`);
  edit('solveTwoBone(J, W, ch.la, ch.lb, _pole.copy(fwd).negate(), _mid, _end);',`
    _pole.copy(fwd).negate();
    if((this.sit?.weight('loaf')??0)>0){
      const reach=_tmp.subVectors(W,J);
      _pole.copy(fwd).multiplyScalar(reach.y).addScaledVector(UP,-reach.dot(fwd)).normalize();
    }
    solveTwoBone(J,W,ch.la,ch.lb,_pole,_mid,_end);`);
  edit('scale.set(1, 1, s)','scale.set(1, 1, 1)');
  edit('const s = lerp(1, EYES.closedScale, this.eyeClose);','// 눈꺼풀의 Blink 키에서 눈을 닫는다.');
  edit('setFromAxisAngle(Y_AXIS, a)','setFromAxisAngle(Y_AXIS, a*.73)');
  edit('b.updateMatrixWorld(true);\n    }\n  }\n\n  private solveHead',`const tip=this.skel.bone(k===0?'ear_L_02':'ear_R_02');
      tip.quaternion.copy(this.skel.restLocalQ.get(tip.name)!).multiply(_qa.setFromAxisAngle(X_AXIS,tw*.32));
      b.updateMatrixWorld(true);
    }
  }

  private solveHead`);
  edit('leg.scapAngle = lerp(leg.scapAngle, ang, damp(30, dt));',`
      const seated=this.sit?.weight('sit')??0;
      if (seated>0) {
        // 앉을 때 가슴의 회전량을 상쇄하고 팔꿈치 아래가 수직에 가깝게 내려오게 한다.
        const wrist = _c.copy(P).addScaledVector(_w, ch.lc);
        const elbow = _end.copy(wrist).addScaledVector(UP, ch.lb).addScaledVector(fwd,-.004);
        ang=lerp(ang,this.solveScapAngle(scap,ch.a.position,elbow,ch.la,ang),smoothstep((seated-.35)/.65));
      }
      leg.scapAngle = lerp(leg.scapAngle, ang, damp(30, dt));`);
  edit('clamp(raw + this.headLead, -1.1, 1.1)','clamp(raw + this.headLead, -.94, .94)');
  edit('const fy = this.room.heightAt(cx, cz) + 0.013;', 'const fy = this.room.heightAt(cx, cz) + 0.015;');
  // 식빵에서는 골반을 말아 꼬리 뿌리가 몸 쪽으로 들어간다. 그대로 두면 아래로 꺾인 뿌리가 엉덩이 위에 혹처럼 솟는다.
  edit('const base = this.tailBones[0].getWorldPosition(this.tailDesired[0]);',`const root=this.tailBones[0], hug=smoothstep(this.sit?.weight('loaf')??0);
    // 엎드리는 동안에는 느슨하게 내려놓고, 뒤이어 천천히 당겨 붙인다. 풀 때는 자세를 바로 따른다
    this.tailPull=Math.min(hug,this.tailPull+(hug**4-this.tailPull)*damp(1.6,dt));
    const tuck=this.tailCurl=this.tailPull*this.tailHug;
    root.position.copy(this.skel.restLocalPos.get(root.name)!);
    if(tuck>0)root.position.add(_w.set(Math.sin(this.chordYaw)*.016,-.002,Math.cos(this.chordYaw)*.016).multiplyScalar(tuck).applyQuaternion(root.parent!.getWorldQuaternion(_qa).invert()));
    root.updateMatrixWorld(true);
    const base = root.getWorldPosition(this.tailDesired[0]);`);
  const begin=code.indexOf('const rb = 0.11'),end=code.indexOf('// 길 위를',begin);
  if(begin<0||end<0)throw Error('꼬리 경로 확인 필요');
  code=code.slice(0,begin)+`
      // 엉덩이에서 바닥까지 하나의 곡선으로 이어지게 하고 바닥에 닿을 때 기울기를 없앤다.
      const pts = _restPts;
      const height=Math.max(0,base.y-fy);
      // 식빵일 때는 둥근 엉덩이를 타고 내려와 옆구리를 따라 감는다.
      const down=smoothstep(this.sit?.weight('loaf')??0);
      const extent=lerp(.065+.22*height,.067,down), fore=lerp(.057,.068,down), wide=lerp(.057,.042,down), low=lerp(.36+height*1.8,.38,down);
      // 다 엎드리면 몸에 바짝 붙인다: 뿌리에서 곧장 아래로 내려와 엉덩이에 붙고, 바닥에 닿으면 옆구리에 붙어 앞으로 간다.
      // 몸통은 뿌리보다 hub 앞을 가운데로 둥글고, 꼬리의 가운데 줄은 살갗에서 꼬리 굵기만큼 떨어진다 (모델에서 잰 값)
      const loaf=this.tailCurl, hub=.093, girth=.086, swell=.024, turn=.95, drop=24;
      const curled=(k,out)=>{
        const u=Math.min(1,k/drop), h=Math.pow(1-u,1.6), phi=turn*Math.pow(u,1.7)+Math.max(0,k-drop)*.005/girth;
        const r=girth+Math.pow(h,1.2)*lerp(swell,.012,Math.sin(Math.min(phi,Math.PI/2)));
        // 옆구리에 이르면 더 돌지 않고 곧게 앞으로 간다
        const past=Math.max(0,phi-Math.PI/2)*girth, a=Math.min(phi,Math.PI/2);
        const ahead=hub-r*Math.cos(a)+past, side=r*Math.sin(a)-.011*smoothstep(past/.06);
        return out.set(base.x+fx*ahead+sx*side,fy+height*h,base.z+fz*ahead+sz*side);
      };
      for(let k=0;k<=60;k++){
        const u=k/60, phi=3.45*u;
        const back=extent*Math.sin(phi)-fore*(1-Math.cos(phi));
        const side=wide*(1-Math.cos(phi))+.032*Math.sin(phi);
        const h=height*Math.pow(1-Math.min(1,u/low),1.7);
        (pts[k]??=new THREE.Vector3()).set(base.x-fx*back+sx*side,fy+h,base.z-fz*back+sz*side);
        if(loaf>0)pts[k].lerp(curled(k,_w),loaf);
      }
      `+code.slice(end);
  edit('for (let i = 0; i < N; i++) aimBone(this.tailBones[i], this.tailPos[i + 1], right);',`
    // 꼬리가 몸 옆을 지날 때 축이 뒤집히지 않도록 직전 마디의 축을 이어받는다.
    for (let i=0;i<N;i++){
      const dir=_t.subVectors(this.tailPos[i+1],this.tailPos[i]).normalize();
      if(i>0)right.applyQuaternion(_qa.setFromUnitVectors(_dd,dir));
      _dd.copy(dir);
      aimBone(this.tailBones[i],this.tailPos[i+1],right);
      right.set(1,0,0).applyQuaternion(this.tailBones[i].getWorldQuaternion(_qa));
    }`);

  // 몸에 붙인 꼬리는 끝만 살짝 움직인다. 크게 쓸면 몸에서 떨어진다.
  edit('const wide = Math.sign(curl) * this.tailWagNow *',"const wide = Math.sign(curl) * this.tailWagNow * lerp(1, .1, this.tailCurl) *");
  // 다 감은 꼬리는 제 무게로 천에 살짝 눌러앉는다
  edit('this.cloth(p.x, p.z) + 0.0015) : h;','this.cloth(p.x, p.z) + 0.0015 - 0.003 * this.tailCurl) : h;');
  // 견갑골의 슬라이드와 회전을 시간에 따라 감쇠한다. 발이 지면에 닿아 있는 동안에도 어깨가 끊기지 않는다.
  edit('scap.position.copy(this.skel.restLocalPos.get(scap.name)!).addScaledVector(Z_AXIS, slide * 0.018);',`
    const baseScap=this.skel.restLocalPos.get(scap.name)!;
    const lift=lerp(.013,.018,smoothstep(this.sit?.weight('loaf')??0));
    const targetScap=_tmp.copy(baseScap).addScaledVector(Z_AXIS,slide*lift);
    scap.position.lerp(targetScap,damp(21,dt));`);
  edit('leg.scapAngle = lerp(leg.scapAngle, ang, damp(30, dt));',`
    const maxTurn=dt*(this.sit?1.72:3.6);
    leg.scapAngle+=clamp((ang-leg.scapAngle)*damp(this.sit?16:24,dt),-maxTurn,maxTurn);`);
  // 접는 동안 무릎이 갈비뼈 바깥쪽으로 약간 벌어지게 한다. 발바닥 기준점과 뼈 길이는 유지한다.
  edit('solveTwoBone(H, K, ch.la, ch.lb, this.hindPole(fwd), _mid, _end);\n    aimBone(ch.a',`const kneePole=this.hindPole(fwd);
    if(this.poseHind){
      const w=this.poseHind.w;
      const spread=(.10+.06*Math.sin(Math.PI*w))*smoothstep(w);
      kneePole.addScaledVector(right,leg.id.startsWith('L')?-spread:spread);
    }
    solveTwoBone(H,K,ch.la,ch.lb,kneePole,_mid,_end);
    aimBone(ch.a`);
  return code;
 }
}









