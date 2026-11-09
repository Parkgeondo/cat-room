import * as THREE from 'three';
import type { Cat, Leg } from './cat';
import { GRAVITY, PAW_H } from './constants';
import { UP, clamp, clamp01, forwardFromYaw, keyCurve, lerp, rightFromYaw, smoothstep } from '../math';

export type JumpPhase = 'aim' | 'crouch' | 'takeoff' | 'flight' | 'land';

export const JUMP_PHASE_LABELS: Record<JumpPhase, string> = {
  aim: '높이 재는 중',
  crouch: '웅크림',
  takeoff: '도약',
  flight: '공중',
  land: '착지',
};

interface LegPlan {
  leg: Leg;
  liftT: number;
  touchT: number;
  target: THREE.Vector3;
  lifted: boolean;
  landed: boolean;
}

/** 웅크릴 때 뒷발을 앞으로 모으는 한 걸음 (땅 위에서) */
interface GatherStep {
  leg: Leg;
  liftT: number;
  touchT: number;
  target: THREE.Vector3;
  lifted: boolean;
  landed: boolean;
}

/**
 * 모으기: 뛰어오르기 전 뒷발을 앞발 바로 뒤(약 9cm)로 끌어오고, 등을 둥글게 말아 몸 길이를 줄인다.
 * 착지: 뒷발은 앞발이 내린 자리 바로 뒤에 내린다 (몸을 모은 채 내려앉았다가 일어서며 늘인다).
 */
const GATHER_GAP = 0.09;
const GATHER_CHORD = 0.88;
const LAND_CHORD = 0.9;

const _v = new THREE.Vector3();

// 공중 다리 자세 키 (s = 그 발의 스윙 진행도)
const FRONT_FWD_UP: [number, number][] = [[0, 0.0], [0.35, 0.03], [1, 0.12]];
const FRONT_DOWN_UP: [number, number][] = [[0, 0.11], [0.35, 0.1], [1, 0.17]];
const FRONT_FWD_DOWN: [number, number][] = [[0, 0.04], [1, 0.1]];
const FRONT_DOWN_DOWN: [number, number][] = [[0, 0.14], [1, 0.19]];
const HIND_FWD: [number, number][] = [[0, -0.14], [0.45, -0.03], [1, 0.02]];
const HIND_DOWN: [number, number][] = [[0, 0.18], [0.45, 0.13], [1, 0.17]];

/** 3차 에르미트 보간: p0(속도 m0) → p1(속도 m1), m 은 '구간 길이 × 속도' */
function hermite(p0: THREE.Vector3, m0: THREE.Vector3, p1: THREE.Vector3, m1: THREE.Vector3, u: number, out: THREE.Vector3) {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return out.set(
    h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
    h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
    h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
  );
}

/**
 * 점프 한 번. 몸 무게중심(CoM)의 궤적과 몸 기울기를 직접 정하고, 네 발은 각자 정해진 시각에 들어서 착지점에 놓는다.
 *
 *  ① 높이 재기  착지할 곳을 보며 머리를 까딱 (고양이는 거리를 잰다)
 *  ② 웅크림     엉덩이를 낮추고(올라갈 때) 씰룩 / 앞을 낮추고 내려다봄(내려갈 때)
 *  ③ 도약       앞발이 먼저 뜨고 몸이 들리며, 뒷발이 끝까지 밀어낸다
 *  ④ 공중       실제 중력(9.81 m/s²)을 따르는 포물선
 *  ⑤ 착지       앞발 먼저 → 뒷발. 무릎을 굽혀 충격을 흡수하고 일어선다
 */
export class JumpAction {
  phase: JumpPhase = 'aim';
  done = false;
  t = 0;
  readonly up: boolean;
  readonly dh: number;
  readonly yaw: number;
  /** 머리가 볼 곳 */
  readonly lookAt = new THREE.Vector3();

  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly comStand = new THREE.Vector3();
  private readonly comCrouch = new THREE.Vector3();
  private readonly comLaunch = new THREE.Vector3();
  private readonly vLaunch = new THREE.Vector3();
  private readonly comLand = new THREE.Vector3();
  private readonly vLand = new THREE.Vector3();
  private readonly comFinal = new THREE.Vector3();
  private readonly landSpot = new THREE.Vector3();
  private pitchStand = 0;
  private pitchCrouch = 0;
  private pitchLaunch = 0;
  private pitchLand = 0;
  private pitchFinal = 0;
  // 단계 경계 시각
  private readonly t0: number; // 웅크림 시작
  private readonly t1: number; // 도약 시작
  private readonly t2: number; // 발이 땅을 떠남
  private readonly t3: number; // 앞발 착지
  private readonly t4: number; // 끝
  private readonly flightT: number;
  private readonly legPlans: LegPlan[] = [];
  private readonly gather: GatherStep[] = [];
  /** 뒷발을 앞발 가까이 모으고 뛰는지 (높이 뛰어오를 때만) */
  private gatherOn = false;

  constructor(private readonly cat: Cat, to: THREE.Vector3, dh: number, yaw: number) {
    this.up = dh > 0;
    this.dh = dh;
    this.yaw = yaw;
    const c = cat;
    forwardFromYaw(yaw, this.fwd);
    rightFromYaw(yaw, this.right);
    const half = c.chordRest / 2;
    // 낮은 점프(방석·상자 정도)는 재고 웅크리는 시간을 줄여 가볍게 툭 뛴다: 8cm → 1, 33cm 이상 → 0
    const low = 1 - smoothstep((Math.abs(dh) - 0.08) / 0.25);
    this.gatherOn = this.up && dh > 0.2; // 뒷발 모으기는 20cm 넘게 뛰어오를 때만

    // 지금 서 있는 자세
    this.comStand.set((c.chest.x + c.pelvis.x) / 2, (c.frontY + c.rearY) / 2, (c.chest.z + c.pelvis.z) / 2);
    this.pitchStand = Math.asin(clamp((c.frontY - c.rearY) / c.chordRest, -1, 1));

    // 착지 후 서 있을 자세: 가슴(목 밑동)이 to, 몸은 점프 방향으로 곧게
    const hb = c.room.heightAt(to.x, to.z);
    this.comFinal.set(to.x, hb + (c.NF + c.NR) / 2, to.z).addScaledVector(this.fwd, -half);
    this.pitchFinal = Math.asin((c.NF - c.NR) / c.chordRest);

    if (this.up) {
      // 올라갈 때: 뒷발을 앞발 가까이 모으며 등을 말고(앞발은 그대로 → 엉덩이가 앞으로), 뒤를 낮춰 웅크린 뒤 크게 솟구친다
      this.comCrouch.copy(this.comStand).addScaledVector(UP, -lerp(0.045, 0.02, low)).addScaledVector(this.fwd, this.gatherOn ? (c.chordRest * (1 - GATHER_CHORD)) / 2 : 0);
      this.pitchCrouch = this.pitchStand + 0.08;
      this.comLaunch.copy(this.comCrouch).addScaledVector(this.fwd, 0.07).addScaledVector(UP, 0.1);
      this.pitchLaunch = 0.5;
      this.pitchLand = -0.05;
    } else {
      // 내려갈 때: 앞을 낮춰 내려다보고, 짧게 떠서 앞발부터 떨어진다
      this.comCrouch.copy(this.comStand).addScaledVector(UP, -0.02).addScaledVector(this.fwd, 0.01);
      this.pitchCrouch = this.pitchStand - 0.15;
      this.comLaunch.copy(this.comCrouch).addScaledVector(this.fwd, 0.06).addScaledVector(UP, 0.03);
      this.pitchLaunch = -0.15;
      this.pitchLand = -0.3;
    }
    // 착지 순간: 앞발 위의 가슴은 최종 자리보다 3.5cm 뒤, 몸은 모은 길이(LAND_CHORD) — 뒷발이 앞발 바로 뒤에 내리도록
    this.comLand.copy(to).addScaledVector(this.fwd, -0.035 - (c.chordRest * LAND_CHORD) / 2);
    this.comLand.y = this.comFinal.y + 0.025;

    // 포물선: 꼭대기 높이를 정하면 위로 던지는 속도와 비행 시간이 정해진다
    const y0 = this.comLaunch.y;
    const y1 = this.comLand.y;
    // 내려갈 때도 살짝 떠야 엉덩이가 모서리를 넘어간 뒤에 떨어진다 (높을수록 조금 더)
    const apex = Math.max(y0, y1) + lerp(this.up ? 0.07 : 0.05 + 0.04 * clamp01(-dh / 0.9), this.up ? 0.035 : 0.025, low);
    const vy = Math.sqrt(2 * GRAVITY * (apex - y0));
    const T = Math.max(0.18, (vy + Math.sqrt(Math.max(0, vy * vy - 2 * GRAVITY * (y1 - y0)))) / GRAVITY);
    this.flightT = T;
    this.vLaunch.set((this.comLand.x - this.comLaunch.x) / T, vy, (this.comLand.z - this.comLaunch.z) / T);
    this.vLand.set(this.vLaunch.x, vy - GRAVITY * T, this.vLaunch.z);

    // 시간표
    const aim = lerp(this.up ? 0.7 + Math.random() * 0.5 : 0.45 + Math.random() * 0.3, 0.12 + Math.random() * 0.1, low);
    const crouch = this.gatherOn ? 0.55 : lerp(this.up ? 0.42 : 0.25, this.up ? 0.2 : 0.12, low); // 모을 땐 뒷발 두 걸음 시간 포함
    const takeoff = lerp(this.up ? 0.13 : 0.11, 0.09, low);
    this.t0 = aim;
    this.t1 = this.t0 + crouch;
    this.t2 = this.t1 + takeoff;
    this.t3 = this.t2 + T;
    this.t4 = this.t3 + 0.32;

    // 착지점: 앞발은 가슴 아래(최종 자리보다 조금 뒤), 뒷발은 앞발이 내린 자리 바로 뒤 (모두 같은 면 위, 모서리는 피해서)
    const fx = to.x - this.fwd.x * 0.08;
    const fz = to.z - this.fwd.z * 0.08;
    const hx = fx - this.fwd.x * GATHER_GAP;
    const hz = fz - this.fwd.z * GATHER_GAP;
    const sameH = (h: number) => Math.abs(h - hb) < 0.005;
    const spotOn = (gx: number, gz: number, side: number, track: number, h: number) => {
      const px = gx - this.right.x * track * side;
      const pz = gz - this.right.z * track * side;
      const out = new THREE.Vector3();
      c.room.safeFoothold(px, pz, this.fwd.x, this.fwd.z, out, (y) => Math.abs(y - h) < 0.005);
      out.y = h + PAW_H;
      return out;
    };
    const spot = (gx: number, gz: number, side: number, track: number) => spotOn(gx, gz, side, track, hb);
    void sameH;
    const [LF, RF, LH, RH] = c.legs;
    // 모으기 (높이 뛰어오를 때): 뒷발이 한 발씩 앞발 바로 뒤로 온다 — 왼뒤 → 오른뒤
    if (this.gatherOn) {
      const h0 = c.room.heightAt(LF.pos.x, LF.pos.z);
      const gx = (LF.pos.x + RF.pos.x) / 2 - this.fwd.x * GATHER_GAP;
      const gz = (LF.pos.z + RF.pos.z) / 2 - this.fwd.z * GATHER_GAP;
      this.gather.push(
        { leg: LH, liftT: this.t0 + 0.02, touchT: this.t0 + 0.22, target: spotOn(gx, gz, 1, 0.034, h0), lifted: false, landed: false },
        { leg: RH, liftT: this.t0 + 0.16, touchT: this.t0 + 0.36, target: spotOn(gx, gz, -1, 0.034, h0), lifted: false, landed: false },
      );
    }
    // 앞발은 도약과 함께 뜨고, 뒷발은 끝까지 밀어낸 뒤 뜬다. 착지는 앞 → 뒤 (좌우가 살짝 어긋나야 자연스럽다)
    this.legPlans.push(
      { leg: LF, liftT: this.t1, touchT: this.t3, target: spot(fx, fz, 1, 0.032), lifted: false, landed: false },
      { leg: RF, liftT: this.t1 + 0.02, touchT: this.t3 + 0.03, target: spot(fx, fz, -1, 0.032), lifted: false, landed: false },
      { leg: LH, liftT: this.t2 - 0.01, touchT: this.t3 + 0.08, target: spot(hx, hz, 1, 0.036), lifted: false, landed: false },
      { leg: RH, liftT: this.t2, touchT: this.t3 + 0.1, target: spot(hx, hz, -1, 0.036), lifted: false, landed: false },
    );
    this.landSpot.copy(this.legPlans[0].target).lerp(this.legPlans[1].target, 0.5);
    this.lookAt.copy(this.landSpot);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const com = _v;
    let pitch: number;
    let lateral = 0;
    // 등의 앞뒤 휨: + = 둥글게 굽힘(웅크림·착지), − = 쭉 젖힘(밀어낼 때)
    let arch = 0;
    let heel: number | null = null;
    let frontDip = 0;
    // 몸 길이 비율: 모을 땐 등을 말아 짧게, 도약하며 쭉 펴고, 공중에서 다시 모아 착지, 일어서며 늘인다
    let chord = 1;
    const CROUCH_ARCH = this.up ? 0.24 : 0.16;
    const PUSH_ARCH = this.up ? -0.24 : -0.12;
    const TUCK_ARCH = 0.14;

    if (t < this.t0) {
      // ① 높이 재기: 몸은 그대로, 머리를 까딱이며 착지점을 본다
      this.phase = 'aim';
      com.copy(this.comStand);
      pitch = this.pitchStand;
      const bob = Math.sin(t * 9) * 0.012 * smoothstep(t / 0.3);
      this.lookAt.copy(this.landSpot).addScaledVector(UP, bob);
    } else if (t < this.t1) {
      // ② 웅크림: 뒷다리를 모으며 등이 둥글어진다
      this.phase = 'crouch';
      const k = smoothstep((t - this.t0) / (this.t1 - this.t0));
      com.lerpVectors(this.comStand, this.comCrouch, k);
      pitch = lerp(this.pitchStand, this.pitchCrouch, k);
      arch = CROUCH_ARCH * k;
      // 뒷발이 앞으로 모이는 만큼 엉덩이도 앞으로 (등을 말아 몸이 짧아진다)
      if (this.gatherOn) chord = lerp(1, GATHER_CHORD, smoothstep((t - this.t0 - 0.08) / 0.38));
      heel = 0.15 * k; // 뒤꿈치를 낮춰 힘을 모은다
      if (this.up) lateral = Math.sin((t - this.t0) * Math.PI * 2 * 3.2) * 0.008 * smoothstep(((t - this.t0) / (this.t1 - this.t0) - 0.25) / 0.4);
      this.lookAt.copy(this.landSpot);
    } else if (t < this.t2) {
      // ③ 도약: 정지 → 던지는 속도까지 부드럽게 가속, 뒷다리가 밀며 등이 쭉 펴진다
      this.phase = 'takeoff';
      const dur = this.t2 - this.t1;
      const u = (t - this.t1) / dur;
      hermite(this.comCrouch, _m0.set(0, 0, 0), this.comLaunch, _m1.copy(this.vLaunch).multiplyScalar(dur), u, com);
      pitch = lerp(this.pitchCrouch, this.pitchLaunch, smoothstep(u));
      arch = lerp(CROUCH_ARCH, PUSH_ARCH, smoothstep(u));
      chord = lerp(this.gatherOn ? GATHER_CHORD : 1, 1, smoothstep(u));
      // 엉덩이 → 무릎 → 발목 순서로 펴진다 (몸통이 먼저 솟고, 발목은 마지막에 차낸다)
      heel = lerp(0.15, -0.75, smoothstep((u - 0.4) / 0.6));
    } else if (t < this.t3) {
      // ④ 공중: 포물선. 펴졌던 등이 뒷다리를 끌어당기며 다시 굽는다
      this.phase = 'flight';
      const tau = t - this.t2;
      com.copy(this.comLaunch).addScaledVector(this.vLaunch, tau);
      com.y -= 0.5 * GRAVITY * tau * tau;
      pitch = lerp(this.pitchLaunch, this.pitchLand, smoothstep(tau / this.flightT));
      arch = lerp(PUSH_ARCH, TUCK_ARCH, smoothstep(tau / this.flightT));
      chord = lerp(1, LAND_CHORD, smoothstep(tau / this.flightT)); // 뒷다리를 끌어당겨 앞발 바로 뒤에 내릴 준비
    } else if (t < this.t4) {
      // ⑤ 착지: 들어오던 속도를 받아 살짝 주저앉았다가 일어선다 (등이 한 번 움츠렸다 펴짐)
      this.phase = 'land';
      const dur = this.t4 - this.t3;
      const u = (t - this.t3) / dur;
      hermite(this.comLand, _m0.copy(this.vLand).multiplyScalar(dur * 0.5), this.comFinal, _m1.set(0, 0, 0), u, com);
      pitch = lerp(this.pitchLand, this.pitchFinal, smoothstep(u));
      arch = lerp(TUCK_ARCH, 0, smoothstep(u)) + 0.12 * Math.sin(Math.PI * u);
      chord = lerp(LAND_CHORD, 1, smoothstep(u)); // 일어서며 앞을 내밀어 몸을 늘인다
      // 착지 충격은 앞다리가 더 크게 받는다 → 앞쪽이 더 주저앉는다 (착지 하중 연구, 2019)
      frontDip = 0.03 * Math.sin(Math.PI * Math.min(1, u * 1.4));
      this.lookAt.copy(this.comFinal).addScaledVector(this.fwd, 0.8).setY(this.comFinal.y - 0.1);
    } else {
      com.copy(this.comFinal);
      pitch = this.pitchFinal;
      this.done = true;
    }

    this.cat.archOverride = arch;
    this.cat.jumpHeel = heel;
    this.applyBody(com, pitch, lateral, chord);
    if (frontDip > 0 && this.cat.bodyOverride) this.cat.bodyOverride.frontY -= frontDip;
    this.updateGather(t);
    this.updateLegs(t);
  }

  /** 웅크리는 동안 뒷발을 앞발 바로 뒤로 한 걸음씩 옮긴다 */
  private updateGather(t: number) {
    const c = this.cat;
    for (const g of this.gather) {
      const leg = g.leg;
      if (!g.lifted && t >= g.liftT) {
        g.lifted = true;
        leg.planted = false;
        leg.free = false;
        leg.liftPos.copy(leg.pos);
        leg.targetPos.copy(g.target);
        leg.u = 0;
        c.computeEnv(leg);
      }
      if (g.lifted && !g.landed) {
        const s = clamp01((t - g.liftT) / (g.touchT - g.liftT));
        leg.u = s;
        c.swingPos(leg, s, leg.pos);
        if (s >= 1) {
          g.landed = true;
          leg.pos.copy(g.target);
          leg.planted = true;
          leg.u = 0;
          leg.plantYaw = this.yaw;
          c.onTouchdown?.(leg);
        }
      }
    }
  }

  /** 무게중심과 기울기 → 앞/뒤 기준점. chord = 몸 길이 비율 (등을 말면 짧아진다) */
  private applyBody(com: THREE.Vector3, pitch: number, lateral: number, chord = 1) {
    const c = this.cat;
    const half = (c.chordRest / 2) * chord;
    const ch = Math.cos(pitch) * half;
    const sv = Math.sin(pitch) * half;
    c.chest.set(com.x + this.fwd.x * ch, 0, com.z + this.fwd.z * ch);
    c.pelvis.set(com.x - this.fwd.x * ch + this.right.x * lateral, 0, com.z - this.fwd.z * ch + this.right.z * lateral);
    c.yaw = this.yaw;
    c.bodyOverride = { frontY: com.y + sv, rearY: com.y - sv };
  }

  /**
   * 공중 자세 (거들 기준 앞(+)/아래(+) 오프셋, m).
   * 앞발: 뜰 때 가슴 밑으로 접었다가 → 착지할 곳을 향해 앞으로 뻗는다 (내려갈 땐 처음부터 아래로 뻗음)
   * 뒷발: 끝까지 밀어낸 뒤 뒤로 뻗어 있다가 → 몸 밑으로 끌어당긴다
   */
  private flightPose(leg: Leg, s: number, out: THREE.Vector3) {
    const c = this.cat;
    const g = leg.front ? c.frontGirdle : c.rearGirdle;
    let a: number;
    let b: number;
    if (leg.front) {
      a = this.up ? keyCurve(FRONT_FWD_UP, s) : keyCurve(FRONT_FWD_DOWN, s);
      b = this.up ? keyCurve(FRONT_DOWN_UP, s) : keyCurve(FRONT_DOWN_DOWN, s);
    } else {
      a = keyCurve(HIND_FWD, s);
      b = keyCurve(HIND_DOWN, s);
    }
    const side = -leg.side * (leg.front ? 0.032 : 0.036);
    out.copy(g).addScaledVector(this.fwd, a).addScaledVector(this.right, side);
    out.y -= b;
    return out;
  }

  private updateLegs(t: number) {
    const c = this.cat;
    for (const p of this.legPlans) {
      const leg = p.leg;
      if (!p.lifted && t >= p.liftT) {
        p.lifted = true;
        leg.planted = false;
        leg.free = false;
        leg.liftPos.copy(leg.pos);
        leg.targetPos.copy(p.target);
        leg.u = 0;
        c.computeEnv(leg);
      }
      if (p.lifted && !p.landed) {
        const s = clamp01((t - p.liftT) / (p.touchT - p.liftT));
        leg.u = s;
        // 공중에서는 몸 기준 자세(접기·뻗기)를 따르다가, 끝 무렵 착지점으로 가는 궤적에 합류한다
        c.swingPos(leg, s, _sw);
        this.flightPose(leg, s, _fp);
        // 뜬 자리에서 공중 자세로 처음 30% 동안 옮겨 간다 (한 프레임에 공중 자세로 바뀌면 발이 10~20cm 튄다)
        _fp.lerpVectors(leg.liftPos, _fp, smoothstep(s / 0.3));
        const blend = this.up ? smoothstep((s - 0.5) / 0.45) : smoothstep((s - 0.68) / 0.3);
        leg.pos.lerpVectors(_fp, _sw, blend);
        // 공중에서는 발이 다리 길이 밖으로 나가지 않게 어깨/엉덩이 관절 쪽으로 당긴다 (착지 직전은 그대로)
        if (s < 0.95) {
          const ch = leg.chain;
          const joint = ch.a.getWorldPosition(_jt);
          const reach = (ch.la + ch.lb + ch.lc) * 0.96;
          const d = leg.pos.distanceTo(joint);
          if (d > reach) leg.pos.sub(joint).multiplyScalar(reach / d).add(joint);
        }
        leg.pos.y = Math.max(leg.pos.y, c.room.heightAt(leg.pos.x, leg.pos.z) + PAW_H);
        if (s >= 1) {
          p.landed = true;
          leg.pos.copy(p.target);
          leg.planted = true;
          leg.u = 0;
          leg.plantYaw = this.yaw;
          if (leg.front) (leg.lastPrint ??= new THREE.Vector3()).copy(leg.pos);
          c.onTouchdown?.(leg);
        }
      }
    }
  }
}

const _m0 = new THREE.Vector3();
const _m1 = new THREE.Vector3();
const _sw = new THREE.Vector3();
const _jt = new THREE.Vector3();
const _fp = new THREE.Vector3();
