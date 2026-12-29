import * as THREE from 'three';
import type { Cat, Leg } from './cat';
import { GRAVITY, PAW_H } from './constants';
import { UP, clamp, clamp01, forwardFromYaw, keyCurve, lerp, rightFromYaw, smoothstep } from '../math';
import { MAX_JUMP_UP } from '../world/nav';

export type JumpPhase = 'aim' | 'crouch' | 'takeoff' | 'flight' | 'scramble' | 'land';

export const JUMP_PHASE_LABELS: Record<JumpPhase, string> = {
  aim: '높이 재는 중',
  crouch: '웅크림',
  takeoff: '도약',
  flight: '공중',
  scramble: '모서리 기어오름',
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
/** 기어오르기: 매달려 기어오르는 시간, 올라선 뒤 발을 옮겨 서는 시간 (초), 그동안 몸 길이 비율 */
const CLIMB_SCRAMBLE_T = 0.75;
const CLIMB_SETTLE_T = 1.0;
const CLIMB_CHORD = 0.92;

const _v = new THREE.Vector3();

// 공중 다리 자세 키 (s = 그 발의 스윙 진행도)
const FRONT_FWD_UP: [number, number][] = [[0, 0.0], [0.35, 0.03], [1, 0.12]];
const FRONT_DOWN_UP: [number, number][] = [[0, 0.11], [0.35, 0.1], [1, 0.17]];
const FRONT_FWD_DOWN: [number, number][] = [[0, 0.04], [1, 0.1]];
const FRONT_DOWN_DOWN: [number, number][] = [[0, 0.14], [1, 0.19]];
const HIND_FWD: [number, number][] = [[0, -0.14], [0.45, -0.03], [1, 0.02]];
const HIND_DOWN: [number, number][] = [[0, 0.18], [0.45, 0.13], [1, 0.17]];
// 내려갈 때 뒷발: 세게 차지 않고 모서리에서 떨어져 몸 밑으로 접었다가 앞발 바로 뒤로 뻗는다
const HIND_FWD_DESC: [number, number][] = [[0, -0.05], [0.5, 0.0], [1, 0.03]];
const HIND_DOWN_DESC: [number, number][] = [[0, 0.16], [0.5, 0.1], [1, 0.16]];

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

  /**
   * 진행도: 단계 번호 + 그 단계 안의 비율 (재기 0~1, 웅크림 1~2, 도약 2~3, 공중 3~4, 착지 4~5).
   * 점프마다 단계 길이가 달라도 같은 순간을 가리킨다 — 블렌더 보정 레이어가 이 값으로 키를 찾는다
   */
  get progress() {
    // 기어오르기는 공중과 착지 사이에 '기어오름'이 끼어 0~6
    const b = this.climb ? [0, this.t0, this.t1, this.t2, this.t3, this.t3s, this.t4] : [0, this.t0, this.t1, this.t2, this.t3, this.t4];
    const n = b.length - 1;
    for (let i = 0; i < n; i++) if (this.t < b[i + 1]) return i + Math.max(0, (this.t - b[i]) / Math.max(1e-6, b[i + 1] - b[i]));
    return n;
  }

  /**
   * 모서리 기어오르기: 뛰어올라도 위에 바로 설 수 없는 높이(점프 한계 60cm 초과)면
   * 앞발로 모서리를 걸고 매달린 뒤(가슴은 윗면 조금 아래), 뒷발로 옆면을 두 번 긁으며 몸을 끌어올리고, 앞뒤 발을 옮겨 위에 선다
   */
  readonly climb: boolean;
  private readonly t3s: number = 0; // 기어오름 끝 (= 착지 시작)
  private readonly edge = new THREE.Vector3(); // 착지 면 모서리 (윗면 높이)
  private readonly comHang = new THREE.Vector3();
  private readonly comOver = new THREE.Vector3();
  private pitchHang = 0;
  private pitchOver = 0;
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
  /**
   * 점프를 시작할 때의 실제 몸 (가슴·골반 자리, 방향). 방향 맞추기가 덜 끝난 채(하체가 덜 돌았거나 몸이 휜 채)
   * 시작해도 한 프레임에 일직선으로 바뀌지 않고, 이 시간 동안 엉덩이가 점프 방향 뒤로 돌아온다
   */
  private readonly chest0 = new THREE.Vector3();
  private readonly pelvis0 = new THREE.Vector3();
  private readonly yaw0: number;
  private readonly blendT: number;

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
    // 뒷발 모으기: 20cm 넘게 뛰어오를 때, 그리고 12cm 넘게 내려갈 때 (모서리에서 몸을 모아 앞발부터 흘러내린다)
    this.gatherOn = this.up ? dh > 0.2 : dh < -0.12;
    /** 내려가는 깊이 0..1 (12cm → 0, 60cm → 1) */
    const drop = this.up ? 0 : clamp01((-dh - 0.12) / 0.48);

    // 지금 서 있는 자세. 가슴(앞발) 자리는 그대로 두고 몸을 점프 방향으로 곧게 편 자세를 기준으로 삼는다
    // (예전엔 가슴·골반의 가운데를 기준으로 → 몸이 휘어 있으면 가슴과 엉덩이가 한 프레임에 8~10cm 튀었다)
    this.pitchStand = Math.asin(clamp((c.frontY - c.rearY) / c.chordRest, -1, 1));
    this.comStand.copy(c.chest).addScaledVector(this.fwd, -Math.cos(this.pitchStand) * half);
    this.comStand.y = (c.frontY + c.rearY) / 2;
    this.chest0.copy(c.chest).setY(0);
    this.pelvis0.copy(c.pelvis).setY(0);
    this.yaw0 = c.yaw;
    const pelvisAligned = new THREE.Vector3().copy(this.comStand).addScaledVector(this.fwd, -Math.cos(this.pitchStand) * half).setY(0);
    const pelvisMove = pelvisAligned.distanceTo(this.pelvis0);
    const turnLeft = Math.abs(Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)));
    // 엉덩이를 옮길 거리·남은 회전에 따라 0.25~0.7초
    // 엉덩이가 크게(12cm 넘게) 돌아 들어와야 하면(좁은 스툴 위에서 돌다 엉덩이가 못 따라온 채) 천천히, 뒷발이 여러 걸음 따라 디디며
    const bigSweep = pelvisMove > 0.12;
    this.blendT = pelvisMove > 0.01 || turnLeft > 0.03 ? clamp(0.25 + pelvisMove * 2.5 + turnLeft * 0.3, 0.25, bigSweep ? 1.6 : 0.7) : 0;
    const settle = pelvisMove > 0.025; // 엉덩이가 많이 옮겨 가면 뒷발도 한 발씩 따라 디딘다
    // 앞발: 몸이 휜 채 시작하면 곧게 펴는 동안 어깨가 옮겨 가 디딘 앞발과 멀어진다 (스툴 → 책상에서 11cm).
    // 곧게 편 몸의 어깨 아래 자리에서 3cm 넘게 벗어난 앞발은 먼저 한 발씩 그 자리로 옮긴다
    const rc = c.skel.restHead.get('chest')!;
    const rf = c.skel.restHead.get('fingers_L')!;
    const frontAhead = rf.z - rc.z;
    const frontAt = (side: number, out: THREE.Vector3) =>
      out.copy(this.chest0).addScaledVector(this.fwd, frontAhead).addScaledVector(this.right, -Math.abs(rf.x) * side);
    const settleFront = c.legs.slice(0, 2).some((l) => {
      frontAt(l.side, _v);
      return Math.hypot(_v.x - l.pos.x, _v.z - l.pos.z) > 0.03;
    });
    const hindStart = settleFront ? 0.3 : 0;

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
      // 내려갈 때: 뒷발을 앞발 쪽으로 모으며(엉덩이가 앞으로) 앞을 낮춰 내려다본다.
      // 도약은 '뛰기'가 아니라 앞발이 먼저 아래로 뻗고 몸이 앞으로 기울며 흘러내리는 것 — 뒷발은 모서리에 남아 있다가 따라간다
      this.comCrouch.copy(this.comStand).addScaledVector(UP, -0.02)
        .addScaledVector(this.fwd, 0.015 + (this.gatherOn ? (c.chordRest * (1 - GATHER_CHORD)) / 2 : 0));
      this.pitchCrouch = this.pitchStand - lerp(0.15, 0.25, drop);
      this.comLaunch.copy(this.comCrouch).addScaledVector(this.fwd, 0.07).addScaledVector(UP, -0.01);
      this.pitchLaunch = -lerp(0.3, 0.55, drop) * (1 - 0.4 * low);
      this.pitchLand = -lerp(0.3, 0.4, drop);
    }
    // 착지 순간: 앞발 위의 가슴은 최종 자리보다 3.5cm 뒤, 몸은 모은 길이(LAND_CHORD) — 뒷발이 앞발 바로 뒤에 내리도록
    this.comLand.copy(to).addScaledVector(this.fwd, -0.035 - (c.chordRest * LAND_CHORD) / 2);
    this.comLand.y = this.comFinal.y + 0.025;
    this.climb = this.up && dh > MAX_JUMP_UP + 0.005;
    if (this.climb) {
      // 모서리: 착지점에서 뒤로 윗면이 끝나는 곳
      let e = 0;
      while (e < 0.6 && Math.abs(c.room.heightAt(to.x - this.fwd.x * (e + 0.005), to.z - this.fwd.z * (e + 0.005)) - hb) < 0.005) e += 0.005;
      this.edge.set(to.x - this.fwd.x * e, hb, to.z - this.fwd.z * e);
      const comAt = (out: THREE.Vector3, chestFwd: number, frontY: number, pitch: number, chord: number) => {
        const h = (c.chordRest / 2) * chord;
        out.copy(this.edge).addScaledVector(this.fwd, chestFwd - Math.cos(pitch) * h);
        out.y = frontY - Math.sin(pitch) * h;
        return out;
      };
      // 매달림: 가슴(목 밑동)은 옆면에서 11cm 앞(배가 옆면에 닿지 않게), 윗면 3cm 아래. 몸은 54° 들림
      this.pitchHang = 0.95;
      comAt(this.comHang, -0.11, hb - 0.03, this.pitchHang, CLIMB_CHORD);
      // 다 올라섬: 가슴은 모서리 8cm 안, 서 있는 높이의 85%. 엉덩이는 아직 모서리 밖 위
      this.pitchOver = 0.35;
      comAt(this.comOver, 0.08, hb + c.NF * 0.85, this.pitchOver, CLIMB_CHORD);
      this.comLand.copy(this.comHang);
      this.pitchLand = this.pitchHang;
    }

    // 포물선: 꼭대기 높이를 정하면 위로 던지는 속도와 비행 시간이 정해진다
    const y0 = this.comLaunch.y;
    const y1 = this.comLand.y;
    // 내려갈 때도 살짝 떠야 엉덩이가 모서리를 넘어간 뒤에 떨어진다 (높을수록 조금 더)
    // (뛰어오르지 않고 흘러내리므로 내려갈 땐 조금만 — 엉덩이가 모서리를 넘을 만큼)
    // 기어오르기는 매달릴 높이를 겨우 넘게만 (닿을락 말락)
    const apex = Math.max(y0, y1) + (this.climb ? 0.03 : lerp(this.up ? 0.07 : 0.03 + 0.03 * drop, this.up ? 0.035 : 0.02, low));
    const vy = Math.sqrt(2 * GRAVITY * (apex - y0));
    const T = Math.max(0.18, (vy + Math.sqrt(Math.max(0, vy * vy - 2 * GRAVITY * (y1 - y0)))) / GRAVITY);
    this.flightT = T;
    this.vLaunch.set((this.comLand.x - this.comLaunch.x) / T, vy, (this.comLand.z - this.comLaunch.z) / T);
    this.vLand.set(this.vLaunch.x, vy - GRAVITY * T, this.vLaunch.z);

    // 시간표
    let aim = lerp(this.up ? 0.7 + Math.random() * 0.5 : 0.45 + Math.random() * 0.3, 0.12 + Math.random() * 0.1, low);
    // 뒷발 정리 걸음 시간표: 엉덩이가 옮겨 갈 거리 8cm 마다 한 쌍 (최대 4쌍)
    const pairs = !settle ? 0 : bigSweep ? clamp(Math.ceil(pelvisMove / 0.08), 2, 4) : 1;
    const first = hindStart + 0.15 * this.blendT;
    const gap = pairs > 1 ? Math.max(0.13, (this.blendT - first - 0.1) / (2 * pairs - 1)) : 0.14;
    const settleEnd = settle ? first + (2 * pairs - 1) * gap + 0.2 : 0;
    aim = Math.max(aim, this.blendT + 0.02, settleEnd + 0.02, settleFront ? 0.34 : 0); // 몸을 곧게 펴고 발을 정리할 시간
    const crouch = this.gatherOn ? 0.55 : lerp(this.up ? 0.42 : 0.25, this.up ? 0.2 : 0.12, low); // 모을 땐 뒷발 두 걸음 시간 포함
    // 내려갈 때 도약 = 앞발이 먼저 떠서 아래로 뻗는 동안 (뒷발은 아직 모서리에)
    const takeoff = this.up ? lerp(0.13, 0.09, low) : lerp(0.2 + 0.08 * drop, 0.12, low);
    this.t0 = aim;
    this.t1 = this.t0 + crouch;
    this.t2 = this.t1 + takeoff;
    this.t3 = this.t2 + T;
    this.t3s = this.t3 + (this.climb ? CLIMB_SCRAMBLE_T : 0);
    this.t4 = this.t3s + (this.climb ? CLIMB_SETTLE_T : this.up ? 0.32 : 0.4);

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
    // 엉덩이를 점프 방향 뒤로 옮기는 동안 뒷발도 새 엉덩이 아래로 한 발씩 (왼뒤 → 오른뒤)
    if (settleFront) {
      const h = c.room.heightAt(LF.pos.x, LF.pos.z);
      frontAt(1, _v);
      this.gather.push({ leg: LF, liftT: 0, touchT: 0.18, target: spotOn(_v.x, _v.z, 0, 0, h), lifted: false, landed: false });
      frontAt(-1, _v);
      this.gather.push({ leg: RF, liftT: 0.12, touchT: 0.3, target: spotOn(_v.x, _v.z, 0, 0, c.room.heightAt(RF.pos.x, RF.pos.z)), lifted: false, landed: false });
    }
    if (settle) {
      const rp = c.skel.restHead.get('pelvis')!;
      const rt = c.skel.restHead.get('toes_L')!;
      const ahead = rt.z - rp.z; // 서 있을 때 뒷발바닥은 골반 관절보다 이만큼 앞
      const T = this.blendT;
      // 걸음마다 그때 엉덩이가 있을 자리 아래로
      const a0 = Math.atan2(this.pelvis0.x - this.chest0.x, this.pelvis0.z - this.chest0.z);
      const d0 = Math.hypot(this.pelvis0.x - this.chest0.x, this.pelvis0.z - this.chest0.z);
      const a1 = Math.atan2(pelvisAligned.x - this.chest0.x, pelvisAligned.z - this.chest0.z);
      const d1 = Math.hypot(pelvisAligned.x - this.chest0.x, pelvisAligned.z - this.chest0.z);
      const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      for (let i = 0; i < 2 * pairs; i++) {
        const leg = i % 2 === 0 ? LH : RH;
        const liftT = first + i * gap;
        const touchT = liftT + 0.2;
        // 이 걸음이 디딜 때 엉덩이 자리 (마지막 쌍은 최종 자리)
        const k = i >= 2 * pairs - 2 ? 1 : smoothstep(Math.min(1, (touchT + 0.05) / T));
        const a = a0 + da * k;
        const d = lerp(d0, d1, k);
        const fx = -Math.sin(a); // 엉덩이 → 가슴 = 몸 앞
        const fz = -Math.cos(a);
        const side = leg === LH ? 1 : -1;
        // 왼쪽(+1) = 오른쪽 벡터(fz, −fx)의 반대
        const px = this.chest0.x + Math.sin(a) * d + fx * ahead - fz * Math.abs(rt.x) * side;
        const pz = this.chest0.z + Math.cos(a) * d + fz * ahead + fx * Math.abs(rt.x) * side;
        this.gather.push({ leg, liftT, touchT, target: spotOn(px, pz, 0, 0, c.room.heightAt(leg.pos.x, leg.pos.z)), lifted: false, landed: false });
      }
    }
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
    // 내려갈 땐 뒷발이 더 늦게 따라 내린다 (앞발로 받은 뒤 엉덩이가 내려온다)
    const hindLag = this.up ? 0 : lerp(0.07, 0.03, low);
    if (this.climb) {
      this.planClimbLegs(spotOn, hb);
    } else this.legPlans.push(
      { leg: LF, liftT: this.t1, touchT: this.t3, target: spot(fx, fz, 1, 0.032), lifted: false, landed: false },
      { leg: RF, liftT: this.t1 + 0.02, touchT: this.t3 + 0.03, target: spot(fx, fz, -1, 0.032), lifted: false, landed: false },
      { leg: LH, liftT: this.t2 - 0.01, touchT: this.t3 + 0.08 + hindLag, target: spot(hx, hz, 1, 0.036), lifted: false, landed: false },
      { leg: RH, liftT: this.t2, touchT: this.t3 + 0.1 + hindLag, target: spot(hx, hz, -1, 0.036), lifted: false, landed: false },
    );
    this.landSpot.copy(this.legPlans[0].target).lerp(this.legPlans[1].target, 0.5);
    if (this.climb) this.landSpot.copy(this.edge).addScaledVector(this.fwd, 0.1);
    this.lookAt.copy(this.landSpot);
  }

  update(dt: number) {
    const c = this.cat;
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
      heel = lerp(0.15, this.up ? -0.75 : -0.3, smoothstep((u - 0.4) / 0.6)); // 내려갈 땐 차내지 않고 발끝으로 떨어진다
    } else if (t < this.t3) {
      // ④ 공중: 포물선. 펴졌던 등이 뒷다리를 끌어당기며 다시 굽는다
      this.phase = 'flight';
      const tau = t - this.t2;
      com.copy(this.comLaunch).addScaledVector(this.vLaunch, tau);
      com.y -= 0.5 * GRAVITY * tau * tau;
      pitch = lerp(this.pitchLaunch, this.pitchLand, smoothstep(tau / this.flightT));
      arch = lerp(PUSH_ARCH, TUCK_ARCH, smoothstep(tau / this.flightT));
      chord = lerp(1, LAND_CHORD, smoothstep(tau / this.flightT)); // 뒷다리를 끌어당겨 앞발 바로 뒤에 내릴 준비
    } else if (this.climb && t < this.t3s) {
      // ⑤ 기어오름: 앞발로 모서리에 매달려 잠깐 미끄러졌다가(1.5cm), 뒷발이 옆면을 긁는 동안 몸을 끌어올린다
      this.phase = 'scramble';
      const u = (t - this.t3) / (this.t3s - this.t3);
      const slip = 0.015 * Math.sin(Math.PI * clamp01(u / 0.3));
      const k = smoothstep((u - 0.15) / 0.85);
      com.lerpVectors(this.comHang, this.comOver, k);
      com.y -= slip;
      // 끌어올릴 때 앞다리를 당기며 두 번 꿈틀 (뒷발이 긁는 박자)
      com.y += 0.006 * Math.sin(u * Math.PI * 4) * (1 - k);
      pitch = lerp(this.pitchHang, this.pitchOver, k);
      arch = -0.12 * Math.sin(Math.PI * u); // 등을 젖혀 앞으로 끌어당김
      chord = CLIMB_CHORD;
      this.lookAt.copy(this.landSpot).addScaledVector(this.fwd, 0.2);
    } else if (this.climb && t < this.t4) {
      // ⑥ 올라선 뒤: 앞발 두 걸음·뒷발 두 걸음으로 윗면 안쪽에 선다
      this.phase = 'land';
      const u = (t - this.t3s) / (this.t4 - this.t3s);
      const k = smoothstep(u);
      com.lerpVectors(this.comOver, this.comFinal, k);
      pitch = lerp(this.pitchOver, this.pitchFinal, k);
      arch = 0.06 * Math.sin(Math.PI * u);
      chord = lerp(CLIMB_CHORD, 1, k);
      this.lookAt.copy(this.comFinal).addScaledVector(this.fwd, 0.8).setY(this.comFinal.y - 0.1);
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
    if (t < this.blendT) {
      // 시작할 때의 실제 몸에서 점프 자세로 (가슴은 거의 그대로, 엉덩이가 돌아 들어온다)
      const k = smoothstep(t / this.blendT);
      // 엉덩이는 가슴을 중심으로 돌아 들어온다 (직선으로 옮기면 몸이 크게 휘었을 때 가운데서 몸 길이가 줄어 접힌다)
      const a0 = Math.atan2(this.pelvis0.x - this.chest0.x, this.pelvis0.z - this.chest0.z);
      const d0 = Math.hypot(this.pelvis0.x - this.chest0.x, this.pelvis0.z - this.chest0.z);
      const a1 = Math.atan2(c.pelvis.x - c.chest.x, c.pelvis.z - c.chest.z);
      const d1 = Math.hypot(c.pelvis.x - c.chest.x, c.pelvis.z - c.chest.z);
      const a = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * k;
      const d = lerp(d0, d1, k);
      c.chest.set(lerp(this.chest0.x, c.chest.x, k), 0, lerp(this.chest0.z, c.chest.z, k));
      c.pelvis.set(c.chest.x + Math.sin(a) * d, 0, c.chest.z + Math.cos(a) * d);
      c.yaw = this.yaw0 + Math.atan2(Math.sin(this.yaw - this.yaw0), Math.cos(this.yaw - this.yaw0)) * k;
    }
    if (frontDip > 0 && this.cat.bodyOverride) this.cat.bodyOverride.frontY -= frontDip;
    if ((!this.up && this.phase !== 'aim') || (this.climb && (this.phase === 'scramble' || this.phase === 'land'))) this.keepAboveLedge();
    this.updateGather(t);
    this.updateLegs(t);
  }

  /**
   * 기어오르기 발 계획 (시각은 점프 시작부터 초):
   *  앞발: 도약과 함께 떠서 모서리 바로 안쪽(3cm)에 걸침 → 올라선 뒤 두 걸음에 서는 자리로
   *  뒷발: 밀어낸 뒤 옆면(매달린 엉덩이 높이 쯤)에 닿음 → 한 번 더 위를 긁음 → 모서리 위로 → 서는 자리로
   */
  private planClimbLegs(spotOn: (gx: number, gz: number, side: number, track: number, h: number) => THREE.Vector3, hb: number) {
    const c = this.cat;
    const [LF, RF, LH, RH] = c.legs;
    const E = this.edge;
    const f = this.fwd;
    const r = this.right;
    const at = (fwd: number, side: number, track: number, y: number) =>
      new THREE.Vector3(E.x + f.x * fwd - r.x * track * side, y, E.z + f.z * fwd - r.z * track * side);
    const top = (fwd: number, side: number, track: number) => {
      const p = at(fwd, 0, 0, hb);
      return spotOn(p.x, p.z, side, track, hb);
    };
    // 옆면: 모서리 평면에서 6mm 앞(고양이 쪽), 높이는 매달린 엉덩이 기준
    const rearHang = this.comHang.y - Math.sin(this.pitchHang) * (c.chordRest / 2) * CLIMB_CHORD;
    const floorH = c.room.heightAt(E.x - f.x * 0.05, E.z - f.z * 0.05) + PAW_H;
    const wall = (side: number, y: number) => at(-0.006, side, 0.036, Math.max(y, floorH));
    const t3 = this.t3;
    const t3s = this.t3s;
    // 서는 자리 (가슴 = to): 앞발은 가슴 조금 앞, 뒷발은 엉덩이 아래
    const rp = c.skel.restHead.get('pelvis')!;
    const rt = c.skel.restHead.get('toes_L')!;
    const rc = c.skel.restHead.get('chest')!;
    const rf = c.skel.restHead.get('fingers_L')!;
    const half = c.chordRest / 2;
    const chestFinal = new THREE.Vector3().copy(this.comFinal).addScaledVector(f, half * Math.cos(this.pitchFinal));
    const toE = (p: THREE.Vector3) => (p.x - E.x) * f.x + (p.z - E.z) * f.z;
    const frontFinal = toE(chestFinal) + (rf.z - rc.z);
    const hindFinal = toE(chestFinal) - c.chordRest * Math.cos(this.pitchFinal) + (rt.z - rp.z);
    const S = CLIMB_SETTLE_T;
    this.legPlans.push(
      { leg: LF, liftT: this.t1, touchT: t3, target: top(0.03, 1, 0.032), lifted: false, landed: false },
      { leg: RF, liftT: this.t1 + 0.02, touchT: t3 + 0.03, target: top(0.03, -1, 0.032), lifted: false, landed: false },
      { leg: LH, liftT: this.t2 - 0.01, touchT: t3 + 0.04, target: wall(1, rearHang - 0.02), lifted: false, landed: false },
      { leg: RH, liftT: this.t2, touchT: t3 + 0.07, target: wall(-1, rearHang - 0.04), lifted: false, landed: false },
    );
    const step = (leg: Leg, liftT: number, touchT: number, target: THREE.Vector3) =>
      this.gather.push({ leg, liftT, touchT, target, lifted: false, landed: false });
    const D = t3s - t3;
    // 옆면 긁기 (번갈아 한 번씩 더 위로), 그다음 모서리 위로
    step(LH, t3 + 0.1, t3 + 0.24, wall(1, rearHang + 0.08));
    step(RH, t3 + 0.18, t3 + 0.32, wall(-1, rearHang + 0.1));
    step(LH, t3 + D * 0.62, t3 + D * 0.88, top(0.035, 1, 0.036));
    step(RH, t3 + D * 0.74, t3s + 0.04, top(0.035, -1, 0.036));
    // 올라선 뒤 서는 자리로: 앞 → 앞 → 뒤 → 뒤, 앞발은 두 번에 나눠
    const midF = (0.03 + frontFinal) / 2;
    step(LF, t3s + 0.06 * S, t3s + 0.26 * S, top(midF, 1, 0.032));
    step(RF, t3s + 0.18 * S, t3s + 0.38 * S, top(midF + 0.01, -1, 0.032));
    step(LF, t3s + 0.4 * S, t3s + 0.6 * S, top(frontFinal, 1, 0.032));
    step(RF, t3s + 0.52 * S, t3s + 0.72 * S, top(frontFinal, -1, 0.032));
    step(LH, t3s + 0.62 * S, t3s + 0.84 * S, top(hindFinal, 1, 0.036));
    step(RH, t3s + 0.76 * S, t3s + 0.98 * S, top(hindFinal, -1, 0.036));
  }

  /**
   * 내려갈 때 앞을 숙이며 흘러내리는 동안, 몸 아랫면이 아직 그 아래 있는 가구 윗면보다 낮아지지 않게 한다
   * (가슴이 모서리를 넘기 전에 앞이 내려가 배가 모서리에 4~5cm 박혔다). 척추 → 배 깊이 = 서 있는 높이의 약 48%
   */
  private keepAboveLedge() {
    const c = this.cat;
    const bo = c.bodyOverride;
    if (!bo) return;
    const depthF = c.NF * 0.48;
    const depthR = c.NR * 0.5;
    for (let i = 0; i <= 4; i++) {
      const k = i / 4; // 0 = 가슴, 1 = 골반
      const x = lerp(c.chest.x, c.pelvis.x, k);
      const z = lerp(c.chest.z, c.pelvis.z, k);
      const need = c.room.heightAt(x, z) + lerp(depthF, depthR, k) + 0.005;
      const y = lerp(bo.frontY, bo.rearY, k);
      if (y < need) {
        // 모자란 만큼 그 점 쪽 끝을 더 올린다 (몸이 덜 숙여진다)
        const d = need - y;
        bo.frontY += d * (1 - k);
        bo.rearY += d * k;
      }
    }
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
          // 그 순간의 몸 방향으로 딛는다 (엉덩이가 아직 돌아 들어오는 중이면 최종 점프 방향과 다르다)
          leg.plantYaw = leg.front ? c.yaw : c.hipYaw;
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
      a = keyCurve(this.up ? HIND_FWD : HIND_FWD_DESC, s);
      b = keyCurve(this.up ? HIND_DOWN : HIND_DOWN_DESC, s);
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
