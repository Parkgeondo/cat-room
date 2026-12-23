import * as THREE from 'three';
import type { Cat, Leg } from './cat';
import { PAW_H } from './constants';
import { clamp, clamp01, forwardFromYaw, lerp, rightFromYaw, smoothstep, wrapAngle } from '../math';

/**
 * 쉬는 자세 (Phase 2): 앉기, 식빵.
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
  front: 0.246, // (11/10: 0.252 → 0.246, 등을 더 말면서 앞발이 8mm 떴다)
  /** 골반 머리 높이 — 엉덩이가 바닥에 닿음 */
  rear: 0.078,
  /** 척추 앞뒤 휨 (+ = 등이 둥글게). 앉은 고양이는 등이 둥근 활 (11/10: 0.12 → 0.5, 참고 사진) */
  arch: 0.5,
  /** 가슴↔골반 직선거리 비율: 등을 말아 몸이 짧아지고 더 곧추선다 (11/10: 1 → 0.9) */
  chord: 0.9,
  /**
   * 골반 머리가 뒷발바닥 관절보다 이만큼 뒤. 앉은 고양이는 뒤꿈치가 엉덩관절보다 2~3cm 앞·아래에 놓이고
   * 넓적다리가 앞으로 뻗어 무릎이 앞에 온다 (뒤꿈치를 엉덩관절 뒤에 두면 무릎이 바닥으로 내려앉거나 옆으로 엇갈린다)
   */
  pelvisBehindHindPaw: 0.115,
  /** 뒷발허리 기울기 (수직 기준 rad, π/2 = 바닥에 눕힘) — 뒤꿈치가 바닥에 닿는다 */
  hindAlpha: 1.42,
  /** 앞발바닥 관절이 목 밑동보다 이만큼 뒤 */
  frontPawBehindChest: 0.04, // 0.01 이면 앞다리가 앞으로 비스듬했다 — 어깨 바로 밑에 곧게
  /** 앞발 좌우 간격(한쪽) */
  frontPawSide: 0.024,
  /** 숨: 초당 횟수, 가슴 오르내림(m) */
  breathHz: 0.45,
  breathAmp: 0.0025,
  /** 앉는(일어서는) 데 걸리는 시간 */
  enterT: 1.0,
  exitT: 0.8,
};

/**
 * 식빵: 배를 바닥에 대고 몸은 수평, 네 발을 몸 밑에 접어 넣는다.
 *  - 몸 자리는 그대로, 높이만 낮춘다 (척추가 바닥에서 약 11~12cm — 서 있을 때 척추 → 배 밑 거리)
 *  - 앞발: 손목을 뒤로 접어 가슴 밑에 넣는다 (발허리가 발 → 손목 방향으로 앞을 향함), 팔꿈치는 뒤쪽 바닥에
 *  - 뒷발: 앉을 때처럼 뒤꿈치를 바닥에 눕혀 배 옆 앞쪽에
 */
export const LOAF = {
  front: 0.105, // 가슴을 살짝 낮춰 접어 넣은 앞발을 덮는다
  rear: 0.118, // 등 뒤쪽이 가장 높은 둥근 덩어리 (11/10 참고 사진: 0.11/0.112 평평한 등 → 0.105/0.118)
  /** 등을 둥글게 (11/10: 0.05 → 0.4) */
  arch: 0.4,
  /** 가슴↔골반 직선거리 비율: 몸을 웅크려 짧게 (11/10: 1 → 0.88) */
  chord: 0.88,
  /** 뒷발바닥 관절이 골반 머리보다 이만큼 앞, 좌우 간격(한쪽) */
  hindPawAhead: 0.075,
  hindPawSide: 0.032, // 0.05 면 흰 뒷발이 배 옆으로 길게 나와 보였다
  hindAlpha: 1.45,
  /** 앞발바닥 관절이 목 밑동보다 이만큼 뒤 (가슴 밑에 접어 넣음), 좌우 간격(한쪽) */
  frontPawBehindChest: 0.08, // 0.03 이면 앞발 끝이 가슴 앞으로 보였다
  frontPawSide: 0.008,
  /** 앞발허리 기울기 (수직 기준 rad, − = 발에서 손목이 앞쪽) — 손목을 뒤로 접어 발을 가슴 밑에 */
  frontAlpha: -1.5,
  breathHz: 0.4,
  breathAmp: 0.002,
  enterT: 1.3,
  exitT: 0.9,
};

/**
 * 자기 (동그랗게 말기): 식빵처럼 내려간 뒤 옆으로 굴러 눕고, 등을 크게 둥글게 말아 위에서 보면 도넛 모양.
 *  - 옆으로 누우면 척추의 앞뒤 휨(등 굽힘)이 바닥과 나란한 면에서 일어나 몸이 말린다
 *  - 네 발은 말린 안쪽(배 쪽)으로 모아 늘어뜨리고, 머리는 꼬리 쪽으로 파묻는다
 *  - 숨은 느리고 깊게
 */
export const CURL = {
  /** 옆으로 누웠을 때 척추 높이 — 몸 두께의 절반쯤 */
  front: 0.072,
  rear: 0.075,
  /** 옆으로 굴리는 각 (rad, 90° 보다 조금 덜 — 등이 살짝 위를 향함) */
  roll: 1.35,
  /** 등을 둥글게 마는 정도 (rad) */
  arch: 1.5,
  /** 발이 거들(어깨·엉덩관절) 아래에서 배 쪽으로 나가는 거리, 앞쪽으로 나가는 거리 */
  pawOut: 0.11,
  pawFwd: 0.04,
  frontAlpha: 0.6,
  hindAlpha: 0.9,
  breathHz: 0.3,
  breathAmp: 0.0035,
  enterT: 2.6,
  exitT: 1.8,
};

export type RestKind = 'sit' | 'loaf' | 'curl';

/** 앉기 ↔ 식빵을 바로 옮기는 시간 (초) */
const SHIFT_T = 1.5;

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
  readonly kind: RestKind;
  phase: Phase = 'enter';
  t = 0;
  /** 0 = 서 있음, 1 = 다 앉음 */
  w = 0;

  /** 진행도: 앉는 중 0~1 (시간 비율), 앉아 있음 1, 일어서는 중 1~2. 블렌더 보정 레이어가 이 값으로 키를 찾는다 */
  get progress() {
    if (this.phase === 'enter') return Math.min(1, this.t / this.enterT);
    if (this.phase === 'hold') return 1;
    return 1 + Math.min(1, this.t / this.cfg.exitT);
  }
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
  /** 시작할 때 척추 앞뒤 휨 (일어설 땐 다 섰을 때의 휨) */
  private arch0 = 0;
  private rearStand = 0;
  private groundF = 0;
  private groundR = 0;
  private steps: Step[] = [];
  private breath = 0;

  /** 앞선 쉬는 자세 (바로 옮겨 온 경우). 다 옮기면 null */
  private from: SitAction | null = null;
  /** 옮기는 도중에 일어서라고 했으면 다 옮긴 뒤 일어선다 */
  private standAfter = false;
  /** 앉다가 말고 온 길로 되돌아가는 중 */
  private back = false;
  /** 시작할 때 네 발이 있던 자리 */
  private readonly pawsStand: THREE.Vector3[];

  /** 이 자세 모양이 지금 얼마나 섞여 있는지 0~1 (옮기는 동안엔 앞 자세가 1−w) */
  weight(kind: RestKind) {
    return kind === this.kind ? this.w : kind === this.from?.kind ? 1 - this.w : 0;
  }

  private get enterT() {
    return this.from ? SHIFT_T : this.cfg.enterT;
  }

  constructor(private readonly cat: Cat, kind: RestKind = 'sit', from: SitAction | null = null) {
    const c = cat;
    this.kind = kind;
    this.from = from;
    if (from) this.breath = from.breath;
    this.pawsStand = c.legs.map((l) => l.pos.clone());
    this.yaw = c.yaw;
    forwardFromYaw(this.yaw, this.fwd);
    rightFromYaw(this.yaw, this.right);
    this.chestStand.copy(c.chest).setY(0);
    this.pelvisStand.copy(c.pelvis).setY(0);
    // 옮겨 오는 순간의 숨 높이는 빼 둔다 (update 가 다시 더한다)
    this.frontStand = c.frontY - (from ? Math.sin(from.breath) * from.cfg.breathAmp : 0);
    this.rearStand = c.rearY;
    this.horiz0 = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (c.frontY - c.rearY) ** 2));
    this.arch0 = c.arch;
    const [, , LH, RH] = c.legs;
    if (kind === 'sit') {
      // 뒷발은 그 자리 → 골반은 뒷발 사이에서 뒤로, 가슴은 몸 길이(시위)만큼 앞으로
      _v.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0);
      this.groundR = c.room.heightAt(_v.x, _v.z);
      this.pelvisSit.copy(_v).addScaledVector(this.fwd, -SIT.pelvisBehindHindPaw);
      const dy = SIT.front - SIT.rear;
      const horiz = Math.sqrt(Math.max(0.01, (c.chordRest * SIT.chord) ** 2 - dy * dy));
      this.chestSit.copy(this.pelvisSit).addScaledVector(this.fwd, horiz);
      this.groundF = c.room.heightAt(this.chestSit.x, this.chestSit.z);
      this.planFrontSteps(this.chestSit, 0.25 * SIT.enterT, SIT.frontPawBehindChest, SIT.frontPawSide);
    } else if (kind === 'curl') {
      // 자기: 몸 자리는 그대로 (말리면서 앞뒤가 저절로 가까워진다). 발은 옆으로 누울 때 정한다
      this.side = Math.random() < 0.5 ? 1 : -1;
      this.chestSit.copy(this.chestStand);
      const dy = CURL.front - CURL.rear;
      this.pelvisSit.copy(this.chestSit).addScaledVector(this.fwd, -Math.sqrt(c.chordRest * c.chordRest - dy * dy));
      this.groundF = c.room.heightAt(this.chestSit.x, this.chestSit.z);
      this.groundR = c.room.heightAt(this.pelvisSit.x, this.pelvisSit.z);
    } else {
      // 식빵: 가슴은 그 자리, 골반은 가슴에서 시위만큼 (몸이 거의 수평이라 거의 그대로)
      this.chestSit.copy(this.chestStand);
      const dy = LOAF.front - LOAF.rear;
      this.pelvisSit.copy(this.chestSit).addScaledVector(this.fwd, -Math.sqrt((c.chordRest * LOAF.chord) ** 2 - dy * dy));
      this.groundF = c.room.heightAt(this.chestSit.x, this.chestSit.z);
      this.groundR = c.room.heightAt(this.pelvisSit.x, this.pelvisSit.z);
      // 몸이 내려가는 동안 뒷발이 배 옆 앞쪽으로, 끝 무렵 앞발을 가슴 밑으로 접어 넣는다
      this.planHindSteps(this.pelvisSit, LOAF.hindPawAhead, LOAF.hindPawSide, 0.2 * LOAF.enterT);
      this.planFrontSteps(this.chestSit, 0.55 * LOAF.enterT, LOAF.frontPawBehindChest, LOAF.frontPawSide);
      if (from) this.planShiftToLoaf();
    }
  }

  /** 앉기에서 바로 식빵이 될 때의 골반·가슴 자리. 뒷발이 그대로 있게 잡아 되풀이해도 밀려나지 않는다 */
  static shiftSpot(c: Cat, pelvis: THREE.Vector3, chest: THREE.Vector3) {
    const fwd = forwardFromYaw(c.yaw, new THREE.Vector3());
    const [, , LH, RH] = c.legs;
    const dy = LOAF.front - LOAF.rear;
    pelvis.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0).addScaledVector(fwd, -LOAF.hindPawAhead);
    chest.copy(pelvis).addScaledVector(fwd, Math.sqrt((c.chordRest * LOAF.chord) ** 2 - dy * dy));
  }

  /** 앉기 → 식빵: 엉덩이는 그 자리에 두고 앞발을 한 발씩 내밀며 가슴을 앞으로 내린다 */
  private planShiftToLoaf() {
    const c = this.cat;
    SitAction.shiftSpot(c, this.pelvisSit, this.chestSit);
    this.groundR = c.room.heightAt(this.pelvisSit.x, this.pelvisSit.z);
    this.groundF = c.room.heightAt(this.chestSit.x, this.chestSit.z);
    this.steps = [];
    this.planHindSteps(this.pelvisSit, LOAF.hindPawAhead, LOAF.hindPawSide, 0.5 * SHIFT_T);
    this.planFrontSteps(this.chestSit, 0.12 * SHIFT_T, LOAF.frontPawBehindChest, LOAF.frontPawSide);
  }

  private get cfg() {
    return this.kind === 'sit' ? SIT : this.kind === 'loaf' ? LOAF : CURL;
  }

  /** (자기) 눕는 쪽: +1 = 왼쪽 옆구리가 바닥 */
  private side = 1;
  private curlFeetPlanned = false;

  /** 이 자세를 할 수 있는 자리인지: 앉은 엉덩이(식빵이면 몸 전체) 자리가 지금 딛고 있는 면 위인지 */
  static canSit(c: Cat, kind: RestKind = 'sit', chest = c.chest): boolean {
    if (c.jump || c.isWalking) return false;
    if (kind === 'curl') {
      // 몸 가운데 둘레 반지름 25cm 가 같은 면
      const mx = (c.chest.x + c.pelvis.x) / 2;
      const mz = (c.chest.z + c.pelvis.z) / 2;
      const h = c.room.heightAt(mx, mz);
      for (let a = 0; a < 16; a++) {
        for (const r of [0.12, 0.25]) {
          const x = mx + Math.cos((a / 16) * Math.PI * 2) * r;
          const z = mz + Math.sin((a / 16) * Math.PI * 2) * r;
          if (Math.abs(c.room.heightAt(x, z) - h) > 0.005) return false;
        }
      }
      return c.legs.every((l) => l.planted);
    }
    if (kind === 'loaf') {
      const fwd = forwardFromYaw(c.yaw, new THREE.Vector3());
      const h = c.room.heightAt(chest.x, chest.z);
      // 가슴 앞 6cm(앞발·턱) ~ 골반 뒤 6cm, 폭 ±7cm (식빵은 옆으로 퍼진다)
      const len = c.chordRest + 0.12;
      for (let a = 0; a <= len; a += 0.04) {
        for (const lat of [-0.07, 0, 0.07]) {
          const x = chest.x - fwd.x * (a - 0.06) + fwd.z * lat;
          const z = chest.z - fwd.z * (a - 0.06) - fwd.x * lat;
          if (Math.abs(c.room.heightAt(x, z) - h) > 0.005) return false;
        }
      }
      return c.legs.every((l) => l.planted);
    }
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

  /** 지금 하는 동작이 끝났을 때의 가슴 자리 */
  get chestEnd() {
    return this.phase === 'exit' ? this.chestStand : this.chestSit;
  }

  /** 앉은 자세에서 일어서는 중인가 (앉다가 말고 되돌아가는 중이면 앉을 때의 곡선을 거꾸로 밟으므로 아니다) */
  get rising() {
    return this.phase === 'exit' && !this.back;
  }

  /** 일어서는 중이거나 다 옮긴 뒤 일어설 예정인가 */
  get leaving() {
    return this.phase === 'exit' || this.standAfter;
  }

  /** 일어선다 (끝나면 goal 로 걸어간다) */
  stand(goal: THREE.Vector3 | null = null) {
    if (goal) this.pendingGoal = goal.clone();
    if (this.phase === 'exit' || this.phase === 'done') return;
    if (this.from) {
      this.standAfter = true;
      return;
    }
    // 지금 앉은 정도에서 거꾸로 (앉는 중이었으면 그만큼만)
    const c = this.cat;
    this.back = this.phase === 'enter' && this.kind !== 'curl';
    this.phase = 'exit';
    this.t = (1 - (this.back ? clamp01(this.t / this.enterT) : this.w)) * this.cfg.exitT;
    const rp = c.skel.restHead.get('pelvis')!;
    const rt = c.skel.restHead.get('toes_L')!;
    const pawAhead = rt.z - rp.z; // 서 있을 때 뒷발바닥은 골반 머리보다 이만큼 앞
    const dy = c.NF - c.NR;
    const horizStand = Math.sqrt(c.chordRest * c.chordRest - dy * dy);
    if (this.back) {
      // 앉다가 만 것: 선 자세를 새로 정하지 않고 온 길을 거꾸로 밟는다 (휘어 있던 몸이 한 칸에 펴지지 않게).
      // 이미 들었던 발만 처음 자리로 되돌린다
      const moved = this.steps.filter((s) => s.lifted).map((s) => s.leg);
      this.steps = c.legs.filter((leg) => moved.includes(leg)).map((leg, i) => {
        const t0 = this.t + 0.02 + 0.14 * i;
        return { leg, t0, t1: t0 + 0.375, target: this.pawsStand[c.legs.indexOf(leg)], lifted: false, landed: false };
      });
      return;
    }
    this.steps = [];
    if (this.kind === 'sit') {
      // 선 자세: 골반은 뒷발 바로 뒤, 가슴은 시위만큼 앞
      const [, , LH, RH] = c.legs;
      _v.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0);
      this.pelvisStand.copy(_v).addScaledVector(this.fwd, -pawAhead);
      this.chestStand.copy(this.pelvisStand).addScaledVector(this.fwd, horizStand);
      this.planFrontSteps(this.chestStand, this.t + 0.2 * SIT.exitT, SIT.frontPawBehindChest, SIT.frontPawSide);
    } else {
      // 식빵·자기에서: 가슴은 그 자리, 먼저 앞발을 펴 어깨 밑으로, 뒷발을 엉덩이 밑으로 디디며 몸을 든다
      // (자기는 몸이 반쯤 바로 선 뒤에 발을 옮긴다)
      this.chestStand.copy(this.chestSit);
      this.pelvisStand.copy(this.chestStand).addScaledVector(this.fwd, -horizStand);
      const t0 = this.kind === 'curl' ? this.t + 0.45 * CURL.exitT : this.t + 0.02;
      this.planFrontSteps(this.chestStand, t0, SIT.frontPawBehindChest, SIT.frontPawSide);
      this.planHindSteps(this.pelvisStand, pawAhead, Math.abs(rt.x), t0 + 0.13 * this.cfg.exitT);
    }
    this.frontStand = c.room.heightAt(this.chestStand.x, this.chestStand.z) + c.NF;
    this.rearStand = this.groundR + c.NR;
    // 다른 자세에서 옮겨 왔으면 처음 휨은 앉은 등이다 → 다 섰을 때의 휨으로 편다 (선 뒤에 한꺼번에 풀리지 않게)
    this.arch0 = c.standArch(Math.asin(clamp((this.frontStand - this.rearStand) / c.chordRest, -1, 1)));
    this.horiz0 = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (this.frontStand - this.rearStand) ** 2));
  }

  private planHindSteps(pelvis: THREE.Vector3, ahead: number, side: number, start: number) {
    const c = this.cat;
    const [, , LH, RH] = c.legs;
    const h = c.room.heightAt(pelvis.x, pelvis.z);
    for (const [leg, sd, dt] of [[LH, 1, 0], [RH, -1, 0.14]] as [Leg, number, number][]) {
      const target = new THREE.Vector3().copy(pelvis).addScaledVector(this.fwd, ahead).addScaledVector(this.right, -sd * side);
      target.y = h + PAW_H;
      if (target.distanceTo(leg.pos) < 0.015) continue;
      this.steps.push({ leg, t0: start + dt, t1: start + dt + 0.26, target, lifted: false, landed: false });
    }
  }

  private planFrontSteps(chest: THREE.Vector3, start: number, behind: number, sideW: number) {
    const c = this.cat;
    const [LF, RF] = c.legs;
    const h = c.room.heightAt(chest.x, chest.z);
    const spot = (side: number) => {
      const out = new THREE.Vector3().copy(chest).addScaledVector(this.fwd, -behind);
      out.addScaledVector(this.right, -side * sideW);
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
      this.w = smoothstep(t / this.enterT);
      if (t >= this.enterT && this.stepsDone()) {
        this.phase = 'hold';
        this.t = 0;
        this.from = null;
        if (this.standAfter) this.stand();
      }
    } else if (this.phase === 'hold') {
      this.w = 1;
    } else if (this.phase === 'exit') {
      this.w = 1 - smoothstep(t / this.cfg.exitT);
      if (t >= this.cfg.exitT && this.stepsDone()) this.phase = 'done';
    }
    const w = this.w;

    // 몸: 가슴·골반 수평 자리와 높이를 서 있음 ↔ 앉음 사이로
    // 엉덩이가 먼저 내려가고(뒷다리를 접으며) 가슴은 조금 늦게 뒤로 온다 (일어설 땐 거꾸로 엉덩이가 먼저 들린다)
    const cfg = this.cfg;
    if (this.kind === 'curl') {
      this.updateCurl(dt, w);
      this.updateSteps(t, dt);
      return;
    }
    let wr = this.rising ? smoothstep((w - 0.15) / 0.85) : smoothstep(w / 0.8);
    let wf = this.rising ? smoothstep(w / 0.8) : smoothstep((w - 0.15) / 0.85);
    if (this.kind === 'loaf') wr = wf = smoothstep(w); // 식빵은 앞뒤가 함께 내려간다
    // 숨: 앉아 있는 동안만 (들고 날 때 섞임)
    this.breath += dt * Math.PI * 2 * cfg.breathHz;
    const b = Math.sin(this.breath) * lerp(this.from?.cfg.breathAmp ?? 0, cfg.breathAmp, w);
    const frontY = lerp(this.frontStand, this.groundF + cfg.front, wf) + b;
    const rearY = lerp(this.rearStand, this.groundR + cfg.rear, wr);
    // 가슴은 엉덩이와 같은 박자로 뒤로 오고(높이만 조금 늦게), 골반은 가슴에서 척추 길이(시위)만큼 — 높이 차가 커진 만큼 가까이.
    // (가슴·골반을 따로 옮기면 그 사이가 척추보다 길어지는 순간이 생겨 높이를 잘라 내다 몸이 1.7cm 튀었다)
    const wc = smoothstep(w);
    c.chest.set(lerp(this.chestStand.x, this.chestSit.x, wc), 0, lerp(this.chestStand.z, this.chestSit.z, wc));
    // 등을 둥글게 말면 가슴↔골반 직선거리(시위)가 짧아진다 (cfg.chord)
    const chordLen = c.chordRest * lerp(1, (cfg as typeof SIT).chord ?? 1, wc);
    const horiz = Math.sqrt(Math.max(0.0025, chordLen * chordLen - (frontY - rearY) ** 2));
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
    c.archOverride = lerp(this.arch0, cfg.arch + 0.03 * Math.sin(this.breath + 0.6) * w, wr);
    // 뒷발허리를 바닥에 눕힌다 (식빵이면 앞발도 손목을 접어 가슴 밑에)
    c.poseHind = { alpha: cfg.hindAlpha, w: wr };
    c.poseFront = this.kind === 'loaf' ? { alpha: LOAF.frontAlpha, w: smoothstep((wf - 0.4) / 0.6) } : null;
    c.tailRest = wr;
    if (this.from) {
      // 옮기는 동안엔 선 자세를 거치지 않는다: 뒷발은 눕힌 채, 꼬리도 바닥에 둔 채 앞발만 접거나 편다
      c.poseHind = { alpha: lerp(this.from.cfg.hindAlpha, cfg.hindAlpha, w), w: 1 };
      if (this.kind === 'sit') c.poseFront = { alpha: LOAF.frontAlpha, w: 1 - smoothstep(w / 0.5) };
      c.tailRest = 1;
    }
    // 방금 자세가 바뀌어 시간이 0 으로 돌아갔으면 새 시간으로 (지난 시간으로 하면 새 걸음이 한 칸에 끝나 버린다)
    this.updateSteps(this.t, dt);
  }

  /**
   * 자기: 0 ~ 0.45 식빵처럼 내려가고, 0.4 ~ 1 옆으로 구르며 등을 만다. 옆으로 눕기 시작할 때 네 발을 배 쪽으로 옮긴다.
   * 일어설 땐 거꾸로 (몸을 펴며 바로 서고 → 발을 디디고 → 든다)
   */
  private updateCurl(dt: number, w: number) {
    const c = this.cat;
    const k1 = smoothstep(w / 0.45);
    const k2 = smoothstep((w - 0.4) / 0.6);
    this.breath += dt * Math.PI * 2 * CURL.breathHz;
    const b = Math.sin(this.breath) * CURL.breathAmp * k2;
    const frontY = lerp(this.frontStand, this.groundF + lerp(LOAF.front, CURL.front, k2), k1) + b;
    const rearY = lerp(this.rearStand, this.groundR + lerp(LOAF.rear, CURL.rear, k2), k1);
    const wc = k1;
    c.chest.set(lerp(this.chestStand.x, this.chestSit.x, wc), 0, lerp(this.chestStand.z, this.chestSit.z, wc));
    const horiz = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (frontY - rearY) ** 2));
    const off = 1 - wc;
    c.pelvis.set(
      c.chest.x - this.fwd.x * horiz + (this.pelvisStand.x - (this.chestStand.x - this.fwd.x * this.horiz0)) * off,
      0,
      c.chest.z - this.fwd.z * horiz + (this.pelvisStand.z - (this.chestStand.z - this.fwd.z * this.horiz0)) * off,
    );
    c.yaw = this.yaw;
    c.bodyOverride = { frontY, rearY };
    c.bodyRoll = this.side * CURL.roll * k2;
    c.archOverride = lerp(this.arch0, lerp(LOAF.arch, CURL.arch + 0.05 * Math.sin(this.breath + 0.6) * k2, k2), k1);
    c.poseHind = { alpha: lerp(LOAF.hindAlpha, CURL.hindAlpha, k2), w: k1 };
    c.poseFront = { alpha: lerp(LOAF.frontAlpha, CURL.frontAlpha, k2), w: k1 };
    c.tailRest = k1;
    c.sleepy = k2;
    // 옆으로 눕기 시작하면 네 발을 배 쪽(말린 안쪽)으로 — 아래쪽 다리는 바닥에, 위쪽 다리는 그 위에 얹는다
    if (this.phase === 'enter' && !this.curlFeetPlanned && w > 0.42) {
      this.curlFeetPlanned = true;
      this.planCurlFeet(this.t);
    }
  }

  private planCurlFeet(start: number) {
    const c = this.cat;
    const belly = new THREE.Vector3().copy(this.right).multiplyScalar(-this.side); // 왼쪽으로 누우면 배는 왼쪽(=−오른쪽)
    const [LF, RF, LH, RH] = c.legs;
    const gF = c.frontGirdle;
    const gR = c.rearGirdle;
    const plan: [Leg, THREE.Vector3, number, number][] = [
      [LH, gR, 1, 0],
      [RH, gR, -1, 0.12],
      [LF, gF, 1, 0.3],
      [RF, gF, -1, 0.42],
    ];
    for (const [leg, g, legSide, dt] of plan) {
      const lower = legSide === this.side; // 바닥 쪽 다리
      const target = new THREE.Vector3().copy(g).setY(0).addScaledVector(belly, CURL.pawOut * (lower ? 0.85 : 1.1))
        .addScaledVector(this.fwd, CURL.pawFwd + (leg.front ? 0.02 : 0));
      target.y = c.room.heightAt(target.x, target.z) + PAW_H + (lower ? 0 : 0.035);
      this.steps.push({ leg, t0: start + dt, t1: start + dt + 0.35, target, lifted: false, landed: false });
    }
  }

  private stepsDone() {
    return this.steps.every((s) => s.landed);
  }

  private updateSteps(t: number, dt: number) {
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
      // 디딘 발끝은 몸 방향으로 천천히 돌린다 (닿는 순간 홱 돌지 않게)
      if (s.landed) leg.plantYaw = wrapAngle(leg.plantYaw + clamp(wrapAngle(this.yaw - leg.plantYaw), -3 * dt, 3 * dt));
      if (s.lifted && !s.landed) {
        const u = clamp01((t - s.t0) / (s.t1 - s.t0));
        leg.u = u;
        c.swingPos(leg, u, leg.pos);
        if (u >= 1) {
          s.landed = true;
          leg.pos.copy(s.target);
          leg.planted = true;
          leg.u = 0;
          c.onTouchdown?.(leg);
        }
      }
    }
  }
}
