import * as THREE from 'three';
import type { Cat, Leg } from './cat';
import { PAW_H } from './constants';
import { clamp, clamp01, forwardFromYaw, lerp, rightFromYaw, smoothstep, wrapAngle } from '../math';

/**
 * 쉬는 자세 (Phase 2): 앉기, 식빵.
 *
 * 앉기 (실제 고양이처럼):
 *  - 뒷발은 그 자리에 두고, 뒷발허리를 바닥에 눕히며(뒤꿈치가 바닥에) 엉덩이가 뒤·아래로 내려앉는다
 *  - 몸이 약 45° 로 서면서 가슴이 뒤로 오고, 앞발이 번갈아 잔걸음으로 물러나 어깨 밑에 선다 (앞다리는 곧게)
 *  - 앞발은 한 번에 하나만 든다: 앞몸 무게를 늘 다른 앞발이 받친다
 *  - 엉덩이가 닿으면 몸이 무게로 살짝 눌렸다가 돌아온다
 *  - 앉아 있는 동안 숨을 쉰다 (가슴이 오르내리고 등이 아주 조금 굽었다 펴짐)
 *  - 일어설 땐 거꾸로: 엉덩이가 들리며 앞으로, 앞발이 한 발씩 앞으로. 갈 곳이 있으면 멈추지 않고 그대로 걸음으로 이어진다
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
  enterT: 1.25,
  exitT: 0.9,
};

/**
 * 식빵: 배를 바닥에 대고 몸은 수평, 네 발을 몸 밑에 접어 넣는다.
 *  - 몸 자리는 그대로, 높이만 낮춘다 (척추가 바닥에서 약 11~12cm — 서 있을 때 척추 → 배 밑 거리)
 *  - 앞발: 손목을 뒤로 접어 가슴 밑에 넣는다 (발허리가 발 → 손목 방향으로 앞을 향함), 팔꿈치는 뒤쪽 바닥에
 *  - 뒷발: 앉을 때처럼 뒤꿈치를 바닥에 눕혀 배 옆 앞쪽에
 */
export const LOAF = {
  front: 0.1, // 가슴을 살짝 낮춰 접어 넣은 앞발을 덮는다
  rear: 0.118, // 등 뒤쪽이 가장 높은 둥근 덩어리 (11/10 참고 사진: 0.11/0.112 평평한 등 → 0.105/0.118)
  /** 등을 둥글게 (11/10: 0.05 → 0.4, 12/27: 0.95 — 허리가 길게 펴져 몸이 원통처럼 보였다) */
  arch: 0.95,
  /** 가슴↔골반 직선거리 비율: 몸을 웅크려 짧게 (11/10: 1 → 0.88, 12/27: 0.865) */
  chord: 0.865,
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
  breathAmp: 0.0017,
  enterT: 1.55,
  exitT: 1.1,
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
/** 일어서서 바로 걸어 나갈 때 다 일어선 순간의 빠르기 (m/s) */
const FLOW = 0.2;
/** 돌면서 걸어 나갈 때의 빠르기 (m/s). 도는 걸음은 이보다 빨라지지 않는다 */
const FLOW_TURN = 0.15;
/** 거의 다 일어선 뒤에 부르면 빠르기를 바꾸느라 늦추는 때 (초) */
const LATE = 0.12;
/** 다 일어선 자리에서 더 나아가도 되는 거리 (m). 더 나가면 디딘 뒷다리가 다 펴진다 */
const REACH = 0.03;
/** 되풀이해 바꿔 불러도 일어서기가 이보다 더 늘어지지는 않는다 (초) */
const LATEST = 0.4;
/** 앉다가 말고 되돌아올 때 발이 움직이는 가장 빠른 빠르기 (m/s). 이보다 빨라질 것 같으면 천천히 되돌아온다 */
const PAW_SPEED = 1.5;
/** 걷다 섰을 때 두 뒷발 가운데가 가슴보다 뒤에 있는 거리 (m, 재 본 값의 큰 쪽). 한 번 나가서도 모자랐으면 더 넉넉히 잡는다 */
const HIND_LAG = [0.275, 0.29];
/** 엉덩이가 닿을 때 몸이 눌리는 깊이 (m) */
const SQUASH = 0.004;
/** 다 일어섰을 때 앞발바닥 관절이 목 밑동보다 이만큼 뒤 */
const STAND_PAW = 0.022;

/** 진행도 s 가 a~b 를 지나는 동안 0 → 1. 처음과 끝에서 빠르기와 힘이 모두 0 이라 툭 멈추지 않는다 */
const ease = (s: number, a: number, b: number) => {
  const u = clamp01((s - a) / (b - a));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
type Phase = 'enter' | 'hold' | 'exit' | 'done';

interface Step {
  leg: Leg;
  t0: number;
  t1: number;
  /** 든 자리 */
  from: THREE.Vector3;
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
  /** 시작할 때 몸이 옆으로 휘어 있던 정도: 40° 아래 0, 90° 위 1 */
  private bent = 0;
  /** 휜 채 앉을 때 앞발이 닿도록 앞몸을 잠깐 낮추는 깊이 (m) */
  private dip = 0;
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

  /** 앉다가 말았을 때: 그때의 진행도와, 되돌아가는 데 걸리는 시간 */
  private backFrom = 0;
  private backT = 1;
  /** 앞으로 나아가며 일어서는 중 (그 자리에서 일어설 땐 걸음으로 이어 갈 수 없다) */
  private striding = false;
  /** 앉기 시작할 때 몸이 휘어 있던 정도 0~1. 되돌아가면 다시 휘므로 그만큼 천천히 걸어 나간다 */
  private curved = 0;
  /** 앉다가 말고 되돌아온 것인가 */
  get undone() {
    return this.back;
  }
  /** 마지막에 옮긴 앞발 (앉다가 말았으면 걸음을 시작할 앞발의 반대쪽) */
  get lastFront() {
    if (this.back) return this.leadPaw()?.id === 'LF' ? 'RF' : 'LF';
    return this.steps.filter((st) => st.leg.front).at(-1)?.leg.id;
  }
  /** 일어서며 걸음으로 이어 갈 때 가슴이 나아가는 곡선: t0~t1 초 동안 x0(m)에서 x1 로, 빠르기 v0 에서 v1 로. 없으면 서서 멈춘다 */
  private glide: { t0: number; t1: number; x0: number; v0: number; a0: number; x1: number; v1: number } | null = null;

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
    const bend = Math.abs(wrapAngle(this.yaw - Math.atan2(c.chest.x - c.pelvis.x, c.chest.z - c.pelvis.z)));
    this.bent = smoothstep((bend - 0.7) / 0.87);
    this.curved = smoothstep((bend - 0.3) / 0.35);
    this.dip = kind === 'sit' && !from ? 0.01 * this.curved : 0;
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
      if (from) this.planFrontSteps(this.chestSit, SIT.frontPawBehindChest, SIT.frontPawSide, [[0.06, 0.28], [0.3, 0.52]]);
      else this.planBackSteps();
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
      // 뒷발을 한 발씩 배 옆 앞쪽으로 디디며 몸을 낮추고, 다 내려갈 무렵 앞발을 한 발씩 가슴 밑으로 접어 넣는다
      this.planHindSteps(this.pelvisSit, LOAF.hindPawAhead, LOAF.hindPawSide, [[0.1, 0.3], [0.32, 0.52]]);
      this.planFrontSteps(this.chestSit, LOAF.frontPawBehindChest, LOAF.frontPawSide, [[0.54, 0.74], [0.76, 0.96]]);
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
    this.planFrontSteps(this.chestSit, LOAF.frontPawBehindChest, LOAF.frontPawSide, [[0.08, 0.3], [0.32, 0.54]]);
    this.planHindSteps(this.pelvisSit, LOAF.hindPawAhead, LOAF.hindPawSide, [[0.56, 0.75], [0.77, 0.96]]);
  }

  private get cfg() {
    return this.kind === 'sit' ? SIT : this.kind === 'loaf' ? LOAF : CURL;
  }

  /** (자기) 눕는 쪽: +1 = 왼쪽 옆구리가 바닥 */
  private side = 1;
  private curlFeetPlanned = false;

  /** 이 자세를 할 수 있는 자리인지: 앉은 엉덩이(식빵이면 몸 전체) 자리가 지금 딛고 있는 면 위인지 */
  static canSit(c: Cat, kind: RestKind = 'sit', chest = c.chest): boolean {
    if (c.jump || c.isWalking || c.unbending) return false;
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
    return c.legs.every((l) => l.planted) && SitAction.roomToSit(c);
  }

  /** 지금 방향 그대로 가슴이 ahead(m) 만큼 나가서 앉으면 엉덩이와 가슴이 한 면에 놓이는가 */
  static roomToSit(c: Cat, ahead = 0, tries = 0): boolean {
    const fwd = forwardFromYaw(c.yaw, new THREE.Vector3());
    const [, , LH, RH] = c.legs;
    const mid = new THREE.Vector3().addVectors(LH.pos, RH.pos).multiplyScalar(0.5);
    if (ahead > 0) {
      // 걸어가 서면 뒷발은 가슴에서 이만큼 뒤에 놓인다. 지금 그보다 앞에 있으면 그만큼 덜 따라온다
      const lag = (c.chest.x - mid.x) * fwd.x + (c.chest.z - mid.z) * fwd.z;
      mid.addScaledVector(fwd, ahead - Math.max(0, HIND_LAG[Math.min(tries, 1)] - lag));
    }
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
    return Math.abs(c.room.heightAt(c.chest.x + fwd.x * ahead, c.chest.z + fwd.z * ahead) - h) < 0.005;
  }

  /** 지금 하는 동작이 끝났을 때의 가슴 자리 */
  get chestEnd() {
    return this.phase === 'exit' || this.undoable ? this.chestStand : this.chestSit;
  }

  /** 앉는 중이라 지금 일어서면 온 길을 거꾸로 밟아 처음 선 자리로 돌아가는가 */
  private get undoable() {
    return this.phase === 'enter' && !this.from && this.kind !== 'curl';
  }

  /** 앉은 자세에서 일어서는 중인가 (앉다가 말고 되돌아가는 중이면 앉을 때의 곡선을 거꾸로 밟으므로 아니다) */
  get rising() {
    return this.phase === 'exit' && !this.back;
  }

  /** 앉기 시작한 뒤 몇 초의 몸인가. 앉다가 말면 거꾸로 줄어든다. 그 밖의 때는 null */
  get enterAt() {
    if (this.phase === 'enter' && !this.from) return this.t;
    return this.back ? this.backAt(this.t) * this.enterT : null;
  }

  /** 일어서는 중이거나 다 옮긴 뒤 일어설 예정인가 */
  get leaving() {
    return this.phase === 'exit' || this.standAfter || this.undoable;
  }

  /** 일어선다 (끝나면 goal 로 걸어간다) */
  stand(goal: THREE.Vector3 | null = null) {
    if (goal) this.pendingGoal = goal.clone();
    if (this.phase === 'exit' || this.phase === 'done') {
      // 일어서는 도중에 갈 곳이 생기거나 바뀌면 남은 동작에서 걸음으로 이어 준다
      if (goal && (this.back || this.striding)) this.planFlow(goal);
      return;
    }
    if (this.from) {
      this.standAfter = true;
      return;
    }
    // 지금 앉은 정도에서 거꾸로 (앉는 중이었으면 그만큼만)
    const c = this.cat;
    this.back = this.undoable;
    this.phase = 'exit';
    this.backFrom = clamp01(this.t / this.enterT);
    // 옮기던 발이 걸음마다 가던 빠르기에 견줘 너무 빨리 되돌아오지 않게 한다 (되돌아오는 가운데가 평균의 1.5배쯤 빠르다)
    const paw = Math.max(0, ...this.steps.filter((s) => s.lifted).map((s) => (2 * s.target.distanceTo(s.from)) / (s.t1 - s.t0)));
    this.backT = Math.max(0.3, 0.85 * this.backFrom * this.enterT, (1.5 * this.backFrom * this.enterT * paw) / PAW_SPEED);
    this.t = this.back ? 0 : (1 - this.w) * this.cfg.exitT;
    const rp = c.skel.restHead.get('pelvis')!;
    const rt = c.skel.restHead.get('toes_L')!;
    const pawAhead = rt.z - rp.z; // 서 있을 때 뒷발바닥은 골반 머리보다 이만큼 앞
    const dy = c.NF - c.NR;
    const horizStand = Math.sqrt(c.chordRest * c.chordRest - dy * dy);
    if (this.back) {
      // 앉다가 만 것: 선 자세를 새로 정하지 않고 몸도 발도 온 길을 거꾸로 밟는다 (휘어 있던 몸이 한 칸에 펴지지 않게)
      if (this.pendingGoal) this.planFlow(this.pendingGoal);
      return;
    }
    this.steps = [];
    // 선 자세: 뒷발은 그 자리에 두고 골반은 뒷발 바로 뒤, 가슴은 시위만큼 앞
    const [, , LH, RH] = c.legs;
    _v.addVectors(LH.pos, RH.pos).multiplyScalar(0.5).setY(0);
    const pelvis = _v.clone().addScaledVector(this.fwd, -pawAhead);
    const chest = pelvis.clone().addScaledVector(this.fwd, horizStand);
    if (this.kind === 'sit' || (this.kind === 'loaf' && this.flatAhead(chest))) {
      this.pelvisStand.copy(pelvis);
      this.chestStand.copy(chest);
      // 걸음은 먼저 옮긴 앞발부터 이어지고 그 대각선 뒷발이 따라 든다 → 더 뒤에 남은 뒷발이 먼저 들리게 앞발 차례를 정한다
      const lead = this.leadPaw();
      this.planFrontSteps(chest, STAND_PAW, SIT.frontPawSide, this.kind === 'sit' ? [[0.05, 0.37], [0.4, 0.74]] : [[0.03, 0.29], [0.32, 0.58]], lead);
      this.striding = true;
      if (this.pendingGoal) this.planFlow(this.pendingGoal);
    } else {
      // 앞으로 나갈 자리가 없는 식빵·자기에서: 가슴은 그 자리, 먼저 앞발을 펴 어깨 밑으로, 뒷발을 엉덩이 밑으로 디디며 몸을 든다
      // (자기는 몸이 반쯤 바로 선 뒤에 발을 옮긴다)
      this.chestStand.copy(this.chestSit);
      this.pelvisStand.copy(this.chestStand).addScaledVector(this.fwd, -horizStand);
      const at = this.kind === 'curl' ? 0.45 : 0;
      const gap = this.kind === 'curl' ? 0.13 : 0.24;
      const slot = (i: number) => [at + 0.01 + gap * i, at + gap * (i + 1) - 0.01];
      this.planFrontSteps(this.chestStand, STAND_PAW, SIT.frontPawSide, [slot(0), slot(1)]);
      this.planHindSteps(this.pelvisStand, pawAhead, Math.abs(rt.x), [slot(2), slot(3)]);
    }
    this.frontStand = c.room.heightAt(this.chestStand.x, this.chestStand.z) + c.NF;
    this.rearStand = this.groundR + c.NR;
    // 다른 자세에서 옮겨 왔으면 처음 휨은 앉은 등이다 → 다 섰을 때의 휨으로 편다 (선 뒤에 한꺼번에 풀리지 않게)
    this.arch0 = c.standArch(Math.asin(clamp((this.frontStand - this.rearStand) / c.chordRest, -1, 1)));
    this.horiz0 = Math.sqrt(Math.max(0.0025, c.chordRest * c.chordRest - (this.frontStand - this.rearStand) ** 2));
  }

  /** 걸음을 넣는다. 때는 이 동작 길이에 대한 비율 [들 때, 디딜 때] */
  private addStep(leg: Leg, target: THREE.Vector3, [a, b]: number[]) {
    const T = this.phase === 'exit' ? this.cfg.exitT : this.enterT;
    this.steps.push({ leg, t0: a * T, t1: b * T, from: leg.pos.clone(), target, lifted: false, landed: false });
  }

  /** 두 발을 한 발씩 차례로 옮긴다: lead 부터, 없으면 더 멀리 가야 하는 발부터. 이미 거기 있는 발은 그대로 둔다 */
  private planPair(pair: [Leg, THREE.Vector3][], when: number[][], lead?: Leg) {
    pair
      .filter(([leg, target]) => target.distanceTo(leg.pos) >= 0.015)
      .sort((a, b) => Number(b[0] === lead) - Number(a[0] === lead) || Math.round((b[1].distanceTo(b[0].pos) - a[1].distanceTo(a[0].pos)) * 100))
      .forEach(([leg, target], i) => this.addStep(leg, target, when[i]));
  }

  private spot(at: THREE.Vector3, ahead: number, side: number) {
    const target = new THREE.Vector3().copy(at).addScaledVector(this.fwd, ahead).addScaledVector(this.right, -side);
    target.y = this.cat.room.heightAt(at.x, at.z) + PAW_H;
    return target;
  }

  private planHindSteps(pelvis: THREE.Vector3, ahead: number, side: number, when: number[][]) {
    const [, , LH, RH] = this.cat.legs;
    this.planPair([[LH, this.spot(pelvis, ahead, side)], [RH, this.spot(pelvis, ahead, -side)]], when);
  }

  private planFrontSteps(chest: THREE.Vector3, behind: number, side: number, when: number[][], lead?: Leg) {
    const [LF, RF] = this.cat.legs;
    this.planPair([[LF, this.spot(chest, -behind, side)], [RF, this.spot(chest, -behind, -side)]], when, lead);
  }

  /** 앉을 때 앞발: 번갈아 물러난다. 멀면 앞선 발이 반쯤 갔다가, 다른 발이 다 간 뒤 마저 간다 */
  private planBackSteps() {
    const [LF, RF] = this.cat.legs;
    const at = (leg: Leg) => this.spot(this.chestSit, -SIT.frontPawBehindChest, leg === LF ? SIT.frontPawSide : -SIT.frontPawSide);
    const [A, B] = at(LF).distanceTo(LF.pos) >= at(RF).distanceTo(RF.pos) ? [LF, RF] : [RF, LF];
    if (at(A).distanceTo(A.pos) < 0.11) {
      this.planPair([[A, at(A)], [B, at(B)]], [[0.12, 0.42], [0.46, 0.78]]);
      return;
    }
    const half = A.pos.clone().lerp(at(A), 0.52);
    half.y = this.cat.room.heightAt(half.x, half.z) + PAW_H;
    this.addStep(A, half, [0.05, 0.29]);
    // 몸이 많이 휘어 있었으면 가슴이 더 돌아온 뒤에 디딘다 (먼저 디디면 앞발이 닿지 않아 끌린다)
    const wait = 0.08 * this.bent;
    this.addStep(B, at(B), [0.31 + wait / 2, 0.59 + wait]);
    this.addStep(A, at(A), [0.61 + wait, 0.86 + 0.08 * this.bent]);
  }

  /** 다 일어섰을 때 앞몸이 놓일 자리까지 같은 면이 이어지는가 */
  private flatAhead(chest: THREE.Vector3) {
    const c = this.cat;
    for (const lat of [-0.05, 0, 0.05]) {
      for (let a = -0.04; a <= 0.05; a += 0.03) {
        const x = chest.x + this.fwd.x * a + this.fwd.z * lat;
        const z = chest.z + this.fwd.z * a - this.fwd.x * lat;
        if (Math.abs(c.room.heightAt(x, z) - this.groundR) > 0.005) return false;
      }
    }
    return true;
  }

  /** 걸음을 시작할 앞발: 더 뒤에 남은 뒷발의 대각선 쪽. 두 뒷발이 나란하면 없다 */
  private leadPaw() {
    const [LF, RF, LH, RH] = this.cat.legs;
    const gap = (LH.pos.x - RH.pos.x) * this.fwd.x + (LH.pos.z - RH.pos.z) * this.fwd.z;
    return Math.abs(gap) < 0.01 ? undefined : gap > 0 ? LF : RF;
  }

  /** 갈 곳이 앞쪽이고 넉넉히 멀면 멈추지 않고 걸음으로 이어 간다 */
  private planFlow(goal: THREE.Vector3) {
    const dx = goal.x - this.chestStand.x;
    const dz = goal.z - this.chestStand.z;
    const turn = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw));
    const far = Math.hypot(dx, dz);
    const want = lerp(FLOW, FLOW_TURN, smoothstep((turn - 0.3) / 0.3)) * smoothstep((1.9 - turn) / 0.6) * smoothstep((far - 0.03) / 0.03) * (this.back ? 1 - this.curved : 1);
    const T = this.back ? this.backT : this.cfg.exitT;
    const run = this.back ? 0 : this.run;
    if ((!this.back && run <= 0.02) || (this.glide ? Math.abs(want - this.glide.v1) < 0.01 : want < 0.01)) return;
    // 지금 자리와 빠르기에서 새 빠르기까지 한 곡선으로 잇는다. 때가 모자라면 바꿀 빠르기만큼만 늦춘다
    // (앉다가 말고 되돌아오는 중이면 다 돌아올 무렵에야 앞으로 나아가기 시작한다)
    const { x, v, a } = this.stride(this.t);
    const from = this.back && (!this.glide || this.t < this.glide.t0) ? Math.max(this.t, T - 0.08) : this.t;
    const over = (left: number) => x + ((v + want) / 2) * left - run;
    let left = Math.min(T + LATEST, Math.max(T, from + LATE * clamp(Math.abs(want - v) / FLOW, 0.3, 1))) - from;
    // 여러 번 바꿔 불러도 뒷다리가 다 펴져 멈칫하지 않게, 너무 멀리 나가면 서둘러 바꾼다
    if (from + left > T && over(left) > REACH) left = Math.max(T - from, (REACH - over(0)) / Math.max(0.01, (v + want) / 2));
    if (left < 0.03) return;
    // 때가 넉넉하면 다 일어설 자리에 맞춰 끝내고, 짧으면 두 빠르기의 가운데로 나아간 자리에서 끝낸다
    // (다 일어설 자리에 못 미친 채 끝나면 선 자세로 넘어갈 때 그만큼 튄다)
    const on = x + ((v + want) / 2) * left;
    const x1 = this.back ? on : Math.max(run, lerp(on, run, smoothstep((T - from) / T / 0.35)));
    this.glide = { t0: from, t1: from + left, x0: x, v0: v, a0: a, x1, v1: want };
  }

  /** 앉은 가슴 자리에서 선 가슴 자리까지 (m) */
  private get run() {
    return Math.hypot(this.chestStand.x - this.chestSit.x, this.chestStand.z - this.chestSit.z);
  }

  /** 일어선 지 t 초에 가슴이 앞으로 나온 거리 x (m), 빠르기 v, 가속 a */
  private stride(t: number) {
    const g = this.glide;
    if (this.back && (!g || t < g.t0)) return { x: 0, v: 0, a: 0 };
    if (!g) {
      const T = this.cfg.exitT;
      const u = clamp01(t / T);
      return { x: this.run * smoothstep(u), v: (this.run * 6 * u * (1 - u)) / T, a: u < 1 ? (this.run * (6 - 12 * u)) / (T * T) : 0 };
    }
    if (t >= g.t1) return { x: g.x1 + g.v1 * (t - g.t1), v: g.v1, a: 0 };
    // 양 끝의 자리·빠르기·가속이 맞는 5차 곡선 (끝에서 가속은 0)
    const L = g.t1 - g.t0;
    const u = (t - g.t0) / L;
    const p = g.x1 - g.x0 - g.v0 * L - (g.a0 * L * L) / 2;
    const q = (g.v1 - g.v0 - g.a0 * L) * L;
    const r = -g.a0 * L * L;
    const c3 = 10 * p - 4 * q + r / 2;
    const c4 = -15 * p + 7 * q - r;
    const c5 = 6 * p - 3 * q + r / 2;
    return {
      x: g.x0 + g.v0 * L * u + (g.a0 * L * L * u * u) / 2 + u ** 3 * (c3 + u * (c4 + u * c5)),
      v: g.v0 + g.a0 * L * u + (u * u * (3 * c3 + u * (4 * c4 + u * 5 * c5))) / L,
      a: g.a0 + (u * (6 * c3 + u * (12 * c4 + u * 20 * c5))) / (L * L),
    };
  }

  /** 다 일어선 순간 앞으로 나아가던 빠르기 (m/s) */
  get flow() {
    return this.glide ? Math.max(0, this.stride(this.t).v) : 0;
  }

  /** 다 선 자리보다 더 나아간 거리 (m). 뒷발은 그만큼 뒤처져 있다 */
  get ahead() {
    return this.glide ? Math.max(0, this.stride(this.t).x - (this.back ? 0 : this.run)) : 0;
  }

  /** 일어서기가 끝나는 때 (초) */
  private get riseEnd() {
    return Math.max(this.back ? this.backT : this.cfg.exitT, this.glide?.t1 ?? 0);
  }

  update(dt: number) {
    const c = this.cat;
    this.t += dt;
    const t = this.t;
    const rising = this.rising;
    // 자세의 진행도: 앉을 땐 0 → 1, 앉다가 말면 온 길을 거꾸로, 일어설 땐 따로 0 → 1
    const s = this.phase === 'enter' ? clamp01(t / this.enterT) : this.phase === 'exit' ? this.back ? this.backAt(t) : clamp01(t / this.cfg.exitT) : 1;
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
      this.w = this.back ? smoothstep(s) : 1 - smoothstep(t / this.cfg.exitT);
      if (t >= this.riseEnd && this.stepsDone()) this.phase = 'done';
    }
    const w = this.w;

    // 몸: 가슴·골반 수평 자리와 높이를 서 있음 ↔ 앉음 사이로
    const cfg = this.cfg;
    if (this.kind === 'curl') {
      this.updateCurl(dt, w);
      this.updateSteps(t, dt);
      return;
    }
    // 앉기: 가슴이 물러나며 엉덩이가 내려앉는다. 식빵: 뒤가 조금 먼저 내려가고 앞이 따라 내려간다. 일어서기: 앞몸이 먼저 나가며 엉덩이가 들린다
    let wr: number, wf: number, wc: number;
    if (this.from) {
      wr = this.kind === 'loaf' ? smoothstep(w) : smoothstep(w / 0.8);
      wf = this.kind === 'loaf' ? smoothstep(w) : smoothstep((w - 0.15) / 0.85);
      wc = smoothstep(w);
    } else if (rising) {
      wr = 1 - (this.kind === 'loaf' ? ease(s, 0.2, 1) : ease(s, 0.04, 0.98));
      wf = 1 - ease(s, 0, 0.8);
      wc = this.run > 0.02 ? Math.max(0, 1 - this.stride(t).x / this.run) : 1 - smoothstep(s);
    } else if (this.kind === 'loaf') {
      wr = ease(s, 0.08, 0.84);
      wf = ease(s, lerp(0.16, 0, this.bent), lerp(0.94, 0.7, this.bent));
      wc = ease(s, 0.08, 0.9);
    } else {
      wr = ease(s, 0.06, 0.88);
      wf = ease(s, 0.2, 0.95);
      wc = ease(s, -0.02, 0.92);
    }
    // 엉덩이가 닿는 무게로 몸이 살짝 눌렸다 돌아온다
    const press = this.from || rising ? 0 : ease(s, 0.68, 0.84) - ease(s, 0.8, 1);
    // 숨: 앉아 있는 동안만 (들고 날 때 섞임)
    this.breath += dt * Math.PI * 2 * cfg.breathHz;
    const b = Math.sin(this.breath) * lerp(this.from?.cfg.breathAmp ?? 0, cfg.breathAmp, w);
    const frontY = lerp(this.frontStand, this.groundF + cfg.front, wf) + b - SQUASH * 1.5 * press - (rising ? 0 : this.dip * (ease(s, 0, 0.3) - ease(s, 0.5, 0.9)));
    const rearY = lerp(this.rearStand, this.groundR + cfg.rear, wr) - SQUASH * press;
    // 가슴은 엉덩이와 같은 박자로 뒤로 오고(높이만 조금 늦게), 골반은 가슴에서 척추 길이(시위)만큼 — 높이 차가 커진 만큼 가까이.
    // (가슴·골반을 따로 옮기면 그 사이가 척추보다 길어지는 순간이 생겨 높이를 잘라 내다 몸이 1.7cm 튀었다)
    c.chest.set(lerp(this.chestStand.x, this.chestSit.x, wc), 0, lerp(this.chestStand.z, this.chestSit.z, wc));
    // 다 일어선 뒤 남은 짧은 때에도 이어질 걸음만큼 나아간다 (한 칸 멈칫하지 않게)
    // (rising 은 이 칸을 시작할 때의 값이다. 옮긴 자세가 이 칸에 끝나 막 일어서기 시작했으면 t 가 옛 시각이라 더하지 않는다)
    if (rising || this.back) {
      c.chest.addScaledVector(this.fwd, Math.max(0, this.stride(t).x - (this.back ? 0 : this.run)));
    }
    // 등을 둥글게 말면 가슴↔골반 직선거리(시위)가 짧아진다 (cfg.chord)
    const chordLen = c.chordRest * lerp(1, (cfg as typeof SIT).chord ?? 1, wc);
    const horiz = Math.sqrt(Math.max(0.0025, chordLen * chordLen - (frontY - rearY) ** 2));
    // 시작할 때 몸이 휘어 있었으면 그 어긋남을 처음 자리에서 서서히 없앤다 (식빵은 뒷발을 옮기므로 엉덩이가 먼저 바로 온다)
    const off = this.kind === 'loaf' && !this.from && !rising ? 1 - ease(s, 0, lerp(0.5, 0.7, this.bent)) : 1 - wc;
    c.pelvis.set(
      c.chest.x - this.fwd.x * horiz + (this.pelvisStand.x - (this.chestStand.x - this.fwd.x * this.horiz0)) * off,
      0,
      c.chest.z - this.fwd.z * horiz + (this.pelvisStand.z - (this.chestStand.z - this.fwd.z * this.horiz0)) * off,
    );
    c.yaw = this.yaw;
    c.bodyOverride = { frontY, rearY };
    // 척추: 시작할 때의 휨 → 앉은 자세(등이 살짝 둥글게). (걸을 때 공식 '앞이 높으면 허리를 내림'과 섞으면
    //  앉는 중간에 허리가 크게 내려앉아 가슴이 꺼졌다)
    c.archOverride = lerp(this.arch0, cfg.arch + 0.03 * Math.sin(this.breath + 0.6) * w, wr) + 0.05 * press;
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
    if (this.back) this.undoSteps(s * this.enterT);
    else this.updateSteps(this.t, dt);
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
      this.steps.push({ leg, t0: start + dt, t1: start + dt + 0.35, from: new THREE.Vector3(), target, lifted: false, landed: false });
    }
  }

  /** 든 발을 걸음의 u (0~1) 자리에 놓는다 */
  private swing(s: Step, u: number) {
    const c = this.cat;
    const leg = s.leg;
    if (!leg.targetPos.equals(s.target)) {
      // 되돌아오다 앞선 걸음으로 넘어오면 그 걸음의 디딜 자리로 되돌린다
      leg.targetPos.copy(s.target);
      c.computeEnv(leg);
    }
    c.swingPos(leg, u, leg.pos);
  }

  /** 앉다가 말았을 때: 옮긴 발을 옮긴 길 그대로 거꾸로 되돌린다 (t = 앉는 동작의 때). 몸도 같은 때로 되돌아가 서로 어긋나지 않는다 */
  private undoSteps(t: number) {
    const busy = new Set<Leg>();
    for (let i = this.steps.length - 1; i >= 0; i--) {
      const s = this.steps[i];
      const leg = s.leg;
      if (!s.lifted || busy.has(leg)) continue;
      const u = clamp01((t - s.t0) / (s.t1 - s.t0));
      const down = u <= 0 || u >= 1;
      if (u <= 0) s.lifted = false;
      else busy.add(leg);
      if (down) leg.pos.copy(u <= 0 ? s.from : s.target);
      else {
        leg.liftPos.copy(s.from);
        this.swing(s, u);
      }
      if (down && !leg.planted) this.cat.onTouchdown?.(leg);
      leg.planted = down;
      leg.free = false;
      leg.u = down ? 0 : u;
    }
  }

  /** 앉다가 말았을 때 t 초 뒤의 진행도: 내려앉던 빠르기에서 부드럽게 멈춰 되돌아간다 (한 칸에 멈추지 않게) */
  private backAt(t: number) {
    const u = clamp01(t / this.backT);
    return clamp01(this.backFrom * (1 - smoothstep(u)) + (this.backT / this.enterT) * u * (1 - u) ** 3);
  }

  private stepsDone() {
    return this.steps.every((s) => (this.back ? !s.lifted : s.landed));
  }

  private updateSteps(t: number, dt: number) {
    const c = this.cat;
    for (const s of this.steps) {
      const leg = s.leg;
      if (!s.lifted && t >= s.t0) {
        s.lifted = true;
        leg.planted = false;
        leg.free = false;
        s.from.copy(leg.pos);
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
        this.swing(s, u);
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
