import * as THREE from 'three';
import type { Cat, Leg } from './cat';
import { PAW_H } from './constants';
import { clamp, clamp01, forwardFromYaw, lerp, rightFromYaw, smoothstep } from '../math';

/**
 * 쉬는 자세 (Phase 2). 지금은 앉기.
 *
 * 앉기 (실제 고양이처럼):
 *  - 뒷발은 그 자리에 두고, 뒷발허리를 바닥에 눕히며(뒤꿈치가 바닥에) 엉덩이가 뒤·아래로 내려앉는다
 *  - 몸이 약 45° 로 서면서 가슴이 뒤로 오고, 앞발이 한 발씩 뒤로 옮겨 어깨 밑에 선다 (앞다리는 곧게)
 *  - 앉아 있는 동안 숨을 쉰다 (가슴이 오르내리고 등이 아주 조금 굽었다 펴짐)
 *  - 일어설 땐 거꾸로: 엉덩이가 들리며 앞으로, 앞발이 한 발씩 앞으로
 *
 * 자세 값은 SIT 표 하나에 모여 있다 (콘솔 __cat.sitPose 로 바꿔 볼 수 있다). 높이는 모두 그 자리 지면 기준.
 */
export const SIT = {
  /** 목 밑동(가슴 끝) 높이 — 앞다리를 곧게 펴고 앉음 (0.272 면 앞발이 2cm 떴다) */
  front: 0.252,
  /** 골반 머리 높이 — 엉덩이가 바닥에 닿음 */
  rear: 0.078,
  /** 척추 앞뒤 휨 (+ = 등이 둥글게) */
  arch: 0.12,
  /**
   * 골반 머리가 뒷발바닥 관절보다 이만큼 뒤. 앉은 고양이는 뒤꿈치가 엉덩관절보다 2~3cm 앞·아래에 놓이고
   * 넓적다리가 앞으로 뻗어 무릎이 앞에 온다 (뒤꿈치를 엉덩관절 뒤에 두면 무릎이 바닥으로 내려앉거나 옆으로 엇갈린다)
   */
  pelvisBehindHindPaw: 0.115,
  /** 뒷발허리 기울기 (수직 기준 rad, π/2 = 바닥에 눕힘) — 뒤꿈치가 바닥에 닿는다 */
  hindAlpha: 1.42,
  /** 앞발바닥 관절이 목 밑동보다 이만큼 뒤 */
  frontPawBehindChest: 0.01,
  /** 앞발 좌우 간격(한쪽) */
  frontPawSide: 0.024,
  /** 숨: 초당 횟수, 가슴 오르내림(m) */
  breathHz: 0.45,
  breathAmp: 0.0025,
  /** 앉는(일어서는) 데 걸리는 시간 */
  enterT: 1.0,
  exitT: 0.8,
};

type Phase = 'enter' | 'hold' | 'exit' | 'done';

interface Step {
  leg: Leg;
  t0: number;
  t1: number;
  target: THREE.Vector3;
  lifted: boolean;
  landed: boolean;
}

const _v = new THREE.Vector3();

export class SitAction {
  phase: Phase = 'enter';
  t = 0;
  /** 0 = 서 있음, 1 = 다 앉음 */
  w = 0;
  /** 일어서고 나서 걸어갈 곳 (앉아 있는 동안 받은 목표) */
  pendingGoal: THREE.Vector3 | null = null;

  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly yaw: number;
  // 서 있을 때와 앉았을 때의 가슴·골반 자리 (수평) 와 높이
  private readonly chestStand = new THREE.Vector3();
  private readonly pelvisStand = new THREE.Vector3();
  private readonly chestSit = new THREE.Vector3();
  private readonly pelvisSit = new THREE.Vector3();
  private frontStand = 0;
  /** 선 자세의 가슴~골반 수평 거리 (시작 자세 어긋남 계산용) */
  private horiz0 = 0;
  /** 시작할 때 척추 앞뒤 휨 */
  private arch0 = 0;
  private rearStand = 0;
  private groundF = 0;
  private groundR = 0;
  private steps: Step[] = [];
  private breath = 0;

  constructor(private readonly cat: Cat) {
    const c = cat;
    this.yaw = c.yaw;
    forwardFromYaw(this.yaw, this.fwd);
    rightFromYaw(this.yaw, this.right);
    this.chestStand.copy(c.chest).setY(0);
    this.pelvisStand.copy(c.pelvis).setY(0);
    this.frontStand = c.frontY;
    this.rearStand = c.rearY;
    this.horiz0 = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (c.frontY - c.rearY) ** 2));
    this.arch0 = c.arch;
    const [, , LH, RH] = c.legs;
    // 뒷발은 그 자리 → 골반은 뒷발 사이에서 뒤로, 가슴은 몸 길이(시위)만큼 앞으로
    _v.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0);
    this.groundR = c.room.heightAt(_v.x, _v.z);
    this.pelvisSit.copy(_v).addScaledVector(this.fwd, -SIT.pelvisBehindHindPaw);
    const dy = SIT.front - SIT.rear;
    const horiz = Math.sqrt(Math.max(0.01, c.chordRest * c.chordRest - dy * dy));
    this.chestSit.copy(this.pelvisSit).addScaledVector(this.fwd, horiz);
    this.groundF = c.room.heightAt(this.chestSit.x, this.chestSit.z);
    this.planFrontSteps(this.chestSit, 0.25 * SIT.enterT, 0);
  }

  /** 앉을 수 있는 자리인지: 앉은 엉덩이·가슴 자리가 지금 딛고 있는 면 위(주변 4cm 포함)인지 */
  static canSit(c: Cat): boolean {
    if (c.jump || c.isWalking) return false;
    const fwd = forwardFromYaw(c.yaw, new THREE.Vector3());
    const [, , LH, RH] = c.legs;
    const mid = new THREE.Vector3().addVectors(LH.pos, RH.pos).multiplyScalar(0.5);
    const h = c.room.heightAt(mid.x, mid.z);
    const p = mid.clone().addScaledVector(fwd, -SIT.pelvisBehindHindPaw);
    // 엉덩이 살은 골반 뒤로 약 6cm
    for (const back of [0, 0.06]) {
      for (const lat of [-0.05, 0, 0.05]) {
        const x = p.x - fwd.x * back + fwd.z * lat;
        const z = p.z - fwd.z * back - fwd.x * lat;
        if (Math.abs(c.room.heightAt(x, z) - h) > 0.005) return false;
      }
    }
    return c.legs.every((l) => l.planted) && Math.abs(c.room.heightAt(c.chest.x, c.chest.z) - h) < 0.005;
  }

  /** 일어선다 (끝나면 goal 로 걸어간다) */
  stand(goal: THREE.Vector3 | null = null) {
    if (goal) this.pendingGoal = goal.clone();
    if (this.phase === 'exit' || this.phase === 'done') return;
    // 지금 앉은 정도에서 거꾸로 (앉는 중이었으면 그만큼만)
    const c = this.cat;
    this.phase = 'exit';
    this.t = (1 - this.w) * SIT.exitT;
    // 선 자세: 골반은 뒷발 바로 뒤(서 있을 때 뒷발바닥은 골반 관절보다 약 4cm 앞), 가슴은 시위만큼 앞
    const [, , LH, RH] = c.legs;
    _v.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0);
    const rp = c.skel.restHead.get('pelvis')!;
    const rt = c.skel.restHead.get('toes_L')!;
    this.pelvisStand.copy(_v).addScaledVector(this.fwd, -(rt.z - rp.z));
    const dy = c.NF - c.NR;
    this.chestStand.copy(this.pelvisStand).addScaledVector(this.fwd, Math.sqrt(c.chordRest * c.chordRest - dy * dy));
    this.frontStand = c.room.heightAt(this.chestStand.x, this.chestStand.z) + c.NF;
    this.rearStand = this.groundR + c.NR;
    this.horiz0 = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (this.frontStand - this.rearStand) ** 2));
    this.steps = [];
    this.planFrontSteps(this.chestStand, this.t + 0.2 * SIT.exitT, 0);
  }

  private planFrontSteps(chest: THREE.Vector3, start: number, _unused: number) {
    const c = this.cat;
    const [LF, RF] = c.legs;
    const h = c.room.heightAt(chest.x, chest.z);
    const spot = (side: number) => {
      const out = new THREE.Vector3().copy(chest).addScaledVector(this.fwd, -SIT.frontPawBehindChest);
      out.addScaledVector(this.right, -side * SIT.frontPawSide);
      out.y = h + PAW_H;
      return out;
    };
    for (const [leg, side, dt] of [[LF, 1, 0], [RF, -1, 0.16]] as [Leg, number, number][]) {
      const target = spot(side);
      if (target.distanceTo(leg.pos) < 0.015) continue; // 이미 거기 있으면 옮기지 않는다
      this.steps.push({ leg, t0: start + dt, t1: start + dt + 0.26, target, lifted: false, landed: false });
    }
  }

  update(dt: number) {
    const c = this.cat;
    this.t += dt;
    const t = this.t;
    if (this.phase === 'enter') {
      this.w = smoothstep(t / SIT.enterT);
      if (t >= SIT.enterT && this.stepsDone()) {
        this.phase = 'hold';
        this.t = 0;
      }
    } else if (this.phase === 'hold') {
      this.w = 1;
    } else if (this.phase === 'exit') {
      this.w = 1 - smoothstep(t / SIT.exitT);
      if (t >= SIT.exitT && this.stepsDone()) this.phase = 'done';
    }
    const w = this.w;

    // 몸: 가슴·골반 수평 자리와 높이를 서 있음 ↔ 앉음 사이로
    // 엉덩이가 먼저 내려가고(뒷다리를 접으며) 가슴은 조금 늦게 뒤로 온다 (일어설 땐 거꾸로 엉덩이가 먼저 들린다)
    const wr = this.phase === 'exit' ? smoothstep((w - 0.15) / 0.85) : smoothstep(w / 0.8);
    const wf = this.phase === 'exit' ? smoothstep(w / 0.8) : smoothstep((w - 0.15) / 0.85);
    // 숨: 앉아 있는 동안만 (들고 날 때 섞임)
    this.breath += dt * Math.PI * 2 * SIT.breathHz;
    const b = Math.sin(this.breath) * SIT.breathAmp * w;
    const frontY = lerp(this.frontStand, this.groundF + SIT.front, wf) + b;
    const rearY = lerp(this.rearStand, this.groundR + SIT.rear, wr);
    // 가슴은 엉덩이와 같은 박자로 뒤로 오고(높이만 조금 늦게), 골반은 가슴에서 척추 길이(시위)만큼 — 높이 차가 커진 만큼 가까이.
    // (가슴·골반을 따로 옮기면 그 사이가 척추보다 길어지는 순간이 생겨 높이를 잘라 내다 몸이 1.7cm 튀었다)
    const wc = smoothstep(w);
    c.chest.set(lerp(this.chestStand.x, this.chestSit.x, wc), 0, lerp(this.chestStand.z, this.chestSit.z, wc));
    const horiz = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (frontY - rearY) ** 2));
    // 시작할 때 몸이 휘어 있었으면 그 어긋남을 처음 자리에서 서서히 없앤다
    const off = 1 - wc;
    c.pelvis.set(
      c.chest.x - this.fwd.x * horiz + (this.pelvisStand.x - (this.chestStand.x - this.fwd.x * this.horiz0)) * off,
      0,
      c.chest.z - this.fwd.z * horiz + (this.pelvisStand.z - (this.chestStand.z - this.fwd.z * this.horiz0)) * off,
    );
    c.yaw = this.yaw;
    c.bodyOverride = { frontY, rearY };
    // 척추: 시작할 때의 휨 → 앉은 자세(등이 살짝 둥글게). (걸을 때 공식 '앞이 높으면 허리를 내림'과 섞으면
    //  앉는 중간에 허리가 크게 내려앉아 가슴이 꺼졌다)
    c.archOverride = lerp(this.arch0, SIT.arch + 0.03 * Math.sin(this.breath + 0.6) * w, wr);
    // 뒷발허리를 바닥에 눕힌다
    c.poseHind = { alpha: SIT.hindAlpha, w: wr };
    c.tailRest = wr;
    this.updateSteps(t);
  }

  private stepsDone() {
    return this.steps.every((s) => s.landed);
  }

  private updateSteps(t: number) {
    const c = this.cat;
    for (const s of this.steps) {
      const leg = s.leg;
      if (!s.lifted && t >= s.t0) {
        s.lifted = true;
        leg.planted = false;
        leg.free = false;
        leg.liftPos.copy(leg.pos);
        leg.targetPos.copy(s.target);
        leg.u = 0;
        c.computeEnv(leg);
      }
      if (s.lifted && !s.landed) {
        const u = clamp01((t - s.t0) / (s.t1 - s.t0));
        leg.u = u;
        c.swingPos(leg, u, leg.pos);
        if (u >= 1) {
          s.landed = true;
          leg.pos.copy(s.target);
          leg.planted = true;
          leg.u = 0;
          leg.plantYaw = this.yaw;
          c.onTouchdown?.(leg);
        }
      }
    }
  }
}
