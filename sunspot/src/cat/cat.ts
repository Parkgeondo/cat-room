import * as THREE from 'three';
import { WALK_BODY, spineWave, walkBody } from './walkBody';
import { CatSkeleton, TAIL_COUNT, tailName, type BoneDef } from './skeleton';
import type { Room } from '../world/room';
import type { NavGrid, NavSegment } from '../world/nav';
import { aimBone, setBoneWorldPos, setBoneWorldQuat, solveTwoBone } from './ik';
import {
  UP, Spring1, basisQuat, clamp, clamp01, damp, forwardFromYaw, frac, keyCurve, lerp,
  rightFromYaw, smoothstep, smootherstep, wrapAngle,
} from '../math';
import { PAW_H } from './constants';
import { SitAction, type RestKind } from './pose';
import { EYES, GAIT, HEAD } from './tuning';
import { JumpAction, type JumpPhase } from './jump';
import { FRONT_SWING_KEYS, HIND_SWING_KEYS, keyedAlpha, keyedPawOffset } from './walkKeys';
import { applyCorrection } from './corrections';
import { loadClip, type PoseClip } from './clip';

export { PAW_H };
export type LegId = 'LF' | 'RF' | 'LH' | 'RH';
export const LEG_IDS: readonly LegId[] = ['LF', 'RF', 'LH', 'RH'];
export const LEG_LABELS: Record<LegId, string> = { LF: '왼앞', RF: '오른앞', LH: '왼뒤', RH: '오른뒤' };

/** 꼬리 점마다의 굵기 반지름 (m, 모델에서 잰 값에 휘며 눌리는 몫 1.5mm 를 더했다) — 바닥에서 이만큼 뜬다 */
const TAIL_R = [0.021, 0.02, 0.0193, 0.0187, 0.0183, 0.018, 0.0176, 0.017, 0.0148, 0.0115, 0.009];
/** 꼬리 마디 방향이 도는 속도의 한계 (rad/s) */
const TAIL_TURN = 12;
/** 앉거나 엎드리며 꼬리를 감는 동안, 그리고 일어나며 푸는 동안 꼬리가 움직이는 빠르기의 한계 (m/s) */
const TAIL_SWING = 0.4;
const _tailBase = new THREE.Vector3();
const _tailWas = new THREE.Vector3();
const _tailTip = new THREE.Vector3();
const _tailQ = new THREE.Quaternion();
const _tailTurn = new THREE.Quaternion();
/** 꼬리가 앞의 모서리를 미리 살피는 네 방향 (m). 마디가 도는 속도에 한계가 있어, 가까이 와서야 살피면 앉을 때 끝이 다 못 올라가고 모서리에 잠긴다 */
const TAIL_EDGE = [[0.045, 0], [-0.045, 0], [0, 0.045], [0, -0.045]];
/** 꼬리 관절 하나가 꺾이는 한계 (rad) */
const TAIL_BEND = 0.75;
/** 빠르게 움직이는 동안에도 넘지 않는 꺾임 (rad, 약 60°). 펴면 바닥에 잠길 때만 1.4배까지 조금씩 늘린다 */
const TAIL_BEND_MAX = 1.05;
/** 디딘 발이 이만큼 넘게 끌리면 박자를 기다리지 않고 새로 딛는다 (m) */
const DRAG = 0.008;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const CRUISE_SPEED = 0.26; // m/s, 느긋한 걸음 (0.3 은 다리가 끝까지 펴져 걸음마다 멈칫했다)
const CAREFUL_SPEED = 0.19; // 단차 앞에서 조심스러운 걸음 (너무 느리면 앞뒤가 다른 높이에 오래 걸쳐 있다)
const MAX_BEND = 2.6; // 척추 좌우 휨 한계 (rad, 약 150° — 거의 U자로 접힘). 고양이 척추는 아주 유연하다
/** 유턴 원 반지름의 기준 (m). 실제 반지름·빠르기는 GAIT.uturnR / uturnRate */
const UTURN_RADIUS = 0.1;
/** 목적지가 이만큼 가까우면 크게 돌지 않고 도착한 것으로 본다 (m) */
const HERE = 0.05;
/** 제자리에서 이만큼 돌지 못하고 있으면 멈춘다 (초) */
const PIVOT_JAM = 0.8;
/** 걸어 나가 도는 길은 곧은 길보다 이만큼까지만 길어도 된다 (m). 가까운 곳을 부르면 큰 고리를 도는 것보다 작게 도는 편이 낫다 */
const LEAD_EXTRA = 0.6;
/** 출발 곡선: [곧장 나가는 거리, 도는 반지름] 을 앞에서부터 견준다 (m). 서 있는 자리에서 바로 돌 수 없으면 조금 걸어 나간 뒤 돈다 */
const LEAD_TURNS = [0, 0.1, 0.2, 0.3].flatMap((lead) => (lead ? [0.18, 0.15, 0.13] : [0.25, 0.18, 0.13]).map((R) => [lead, R]));
/**
 * 돌기: 차례로 견주는 [도는 축이 놓이는 곳 (0 = 엉덩이 … 1 = 가슴), 엉덩이가 가슴을 따라오는 데 걸리는 시간 (초), 도는 동안 비켜서는 거리 (m), 비켜서는 쪽 (rad)].
 * 몸 가운데를 축으로 제자리에서 도는 것부터 보고, 자리가 모자라면 축을 앞뒤로 옮기고, 그래도 안 되면 빈 쪽으로 비켜서거나 몸을 더 접는다
 */
const FOLD_TRIES = (() => {
  const t: [number, number, number, number][] = [];
  const at = [0, -0.2, 0.2, -0.4, 0.4].map((d) => clamp(GAIT.turnPivot + d, 0, 1));
  for (const p of at) t.push([p, GAIT.turnLag, 0, 0]);
  for (const far of [0.05, 0.1]) for (let k = 0; k < 8; k++) t.push([GAIT.turnPivot, GAIT.turnLag, far, (k * Math.PI) / 4]);
  for (const p of at) t.push([p, GAIT.turnLag + 0.35, 0, 0]);
  for (let k = 0; k < 8; k++) t.push([GAIT.turnPivot, GAIT.turnLag + 0.35, 0.1, (k * Math.PI) / 4]);
  return t;
})();
/** 돌기를 정할 때 내다보는 길 (m): 다 돈 뒤 이 앞의 점을 바라보며 걸어 나간다 */
const FOLD_LOOK = 0.8;
/** 도는 동안 가슴과 골반 둘레로 같은 면이 이어져야 하는 반지름 (m) */
const FOLD_CLEAR = 0.05;
/** 돌 때 앞몸의 회전이 붙는 빠르기 (1/초). 미리 돌려 볼 때도 같은 값을 쓴다 */
const FOLD_EASE = 5;
/** 돌 때 엉덩이의 회전이 붙는 빠르기 (1/초) */
const TURN_HIP_EASE = 8;
/** 남은 각도가 이보다 작으면 유턴을 끝내고 걸어 나간다 (rad) */
const TURN_DONE = 0.35;
/** 이만큼(약 26°)은 휘어 있어도 편한 자세 — 하체가 따라 돌거나 뒷발이 정리하지 않는다 */
const BEND_COMFORT = 0.7;
/** 척추 좌우 휨 분배 (spine_01 → chest) */
const LAT_WEIGHTS = [0.12, 0.2, 0.3, 0.38];
/** 몸 아래 지형을 볼 점들 (앞뒤 a, 좌우 b; m) — 몸 폭·발 간격 정도 */
const TERRAIN_TAPS: [number, number][] = [
  [0.05, 0], [-0.05, 0], [0, 0.035], [0, -0.035],
  [0.05, 0.035], [0.05, -0.035], [-0.05, 0.035], [-0.05, -0.035],
];
const ENV_N = 12;

/**
 * 몸 아랫면 탐침: 뼈 로컬 좌표(y = 뼈 방향 거리 m 또는 'len' 기준 비율, z = 등 쪽 +)로 찍은 점들.
 * 몸통 캡슐의 배 쪽 면, 목·머리·턱 밑. 이 점들이 지형 속으로 들어가지 않게 몸 높이를 정하고 앞으로 나갈지 정한다.
 * part: 'rear' = 엉덩이 높이를 따라 움직임, 'front' = 가슴 높이를 따라 움직임, 'mid' = 둘 사이,
 * 'head' = 머리·턱 (고개를 숙이면 내려가므로 몸 높이 계산에는 안 쓰고, 앞으로 나갈지 판단에만 쓴다)
 * (모델을 바꾸면 이 값만 새 몸 모양에 맞추면 된다)
 */
type ProbePart = 'rear' | 'mid' | 'front' | 'head';
const BODY_PROBES: { bone: string; y: number; rel?: boolean; z: number; part: ProbePart; s: number }[] = [
  { bone: 'pelvis', y: -0.035, z: -0.067, part: 'rear', s: 0 },
  { bone: 'pelvis', y: 0.055, z: -0.067, part: 'rear', s: 0.1 },
  { bone: 'spine_01', y: 0.5, rel: true, z: -0.087, part: 'rear', s: 0.25 },
  { bone: 'spine_02', y: 0.5, rel: true, z: -0.09, part: 'mid', s: 0.45 },
  { bone: 'spine_03', y: 0.5, rel: true, z: -0.093, part: 'mid', s: 0.65 },
  { bone: 'chest', y: 0, rel: true, z: -0.099, part: 'front', s: 0.8 },
  { bone: 'chest', y: 1, rel: true, z: -0.095, part: 'front', s: 0.95 },
  { bone: 'chest', y: 1.6, rel: true, z: -0.06, part: 'front', s: 1 },
  { bone: 'neck_01', y: 0.5, rel: true, z: -0.05, part: 'front', s: 1 },
  { bone: 'neck_02', y: 0.5, rel: true, z: -0.04, part: 'front', s: 1 },
  { bone: 'head', y: 0.032, z: -0.036, part: 'head', s: 1 },
  { bone: 'head', y: 0.07, z: -0.03, part: 'head', s: 1 },
  { bone: 'head', y: 0.092, z: -0.008, part: 'head', s: 1 }, // 코끝
  { bone: 'jaw', y: 0.035, z: -0.013, part: 'head', s: 1 },
  // 가슴 앞면·이마·귀 끝 (예전엔 몸·머리 아랫면만 봐서, 가구 앞에서 돌거나 위를 올려다볼 때 가슴 앞과 이마가 옆면에 3~4cm 박혔다)
  { bone: 'chest', y: 2.2, rel: true, z: -0.03, part: 'front', s: 1 },
  { bone: 'head', y: 0.06, z: 0.03, part: 'head', s: 1 },
  { bone: 'ear_L_02', y: 1, rel: true, z: 0, part: 'head', s: 1 },
  { bone: 'ear_R_02', y: 1, rel: true, z: 0, part: 'head', s: 1 },
];
/** 몸 아랫면과 지형 사이에 남길 틈 (m) */
const BODY_CLEAR = 0.008;
/** 단 위에 발 올릴 곳을 찾을 방향 (몸 정면 기준, rad) */
const STEP_SEARCH_ANGLES = [0, 0.3, -0.3, 0.6, -0.6];

/** 걸음 순서 (lateral sequence walk): 왼뒤 → 왼앞 → 오른뒤 → 오른앞 */
const PHASE_OFFSET: Record<LegId, number> = { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 };
/** 같은 거들의 짝 발 (legs 배열 인덱스: LF 0, RF 1, LH 2, RH 3) */
const MATE: Record<LegId, number> = { LF: 1, RF: 0, LH: 3, RH: 2 };
/** 거들(어깨/엉덩이) 기준 중립 발 위치 */
// 뒷발은 엉덩이보다 살짝 뒤를 딛는다 → 다리가 비스듬히 뒤로 뻗어 몸을 밀고 가는 자세
// TODO(자세): 실제 고양이는 디딤 가운데에 아래팔(요골)이 거의 수직이고 손목만 약 20° 앞으로 꺾인다
// (Caliebe 등 1991 X선 연구: 디딤 내내 손목 각 ≈ 200°). 지금은 아래팔이 약 20° 앞으로 기운다.
// 앞발 위치만 뒤로 옮겨서는 견갑골·팔꿈치가 같이 따라가 나아지지 않았다 → 팔꿈치/견갑골 IK 를 손봐야 한다
// 앞발 중립 3 → 5.5cm 앞: 예전엔 앞발이 어깨 관절 4.5cm 앞에서 딛고 11cm 뒤에서 떼 디딤의 3/4이 어깨 뒤에서 일어났다 (실제 ≈ 7cm 앞 / 10cm 뒤)
// 앞발 중립 3 → 2cm 앞: 견갑골 회전을 줄이자 어깨 관절이 뒤에 머물러 디딤이 앞으로 쏠렸다 (목 밑동 기준 착지 +8.8 / 뗌 −12.8cm → 실제 ≈ +4 / −15)
const NEUTRAL_FWD = { front: 0.02, hind: -0.01 };
/** 고양이는 발을 거의 한 줄로 놓는다 */
const TRACK = { front: 0.029, hind: 0.033 };

/*
 * alpha = 발허리뼈의 기울기(수직 기준, rad). + 면 위쪽 관절(앞발목/뒤꿈치)이 발 뒤쪽에 있다.
 * 앞발 스윙: 앞발목이 꺾이며 발이 뒤로 접혔다가(−) 착지 직전에 앞으로 펴진다.
 */
const FRONT_SWING_ALPHA: [number, number][] = [[0, -0.3], [0.25, -1.1], [0.55, -0.3], [0.8, 0.25], [1, 0.4]]; // 손목은 스윙 중반(55%)이면 거의 펴진다
/** 판토그래프 관계: 발허리 기울기 = 넓적다리 기울기 + δ (기본 자세에서 36° vs 22°) */
const HIND_PANTO_DELTA = -0.25;
/** 스윙 중 추가로 접는 양 (−: 발이 뒤꿈치 뒤로 처짐) */
const HIND_SWING_FOLD: [number, number][] = [[0, 0], [0.3, -0.55], [0.7, -0.2], [1, 0]];
/** 발가락 말림 정도 (0 = 평평, 1 = 발허리를 따라 말림) */
const FRONT_CURL: [number, number][] = [[0, 0.3], [0.25, 1], [0.7, 0.6], [0.92, 0], [1, 0]];
/** 한 걸음에서 발이 떠 있는 최소 시간 (초) */
const MIN_SWING = 0.17;
/** 다리를 펴는 한계 (다리 길이 비율). 1 에 가까우면 거리가 조금만 변해도 무릎·팔꿈치가 홱 꺾인다 */
const REACH_MAX = 0.985;
/** 발목·발가락 용수철의 빠르기 (rad/s) */
const FOOT_SPRING = 55;
const HIND_CURL: [number, number][] = [[0, 0.5], [0.3, 1], [0.7, 0.4], [0.92, 0], [1, 0]];

interface LegChain {
  scap: THREE.Bone | null;
  a: THREE.Bone;
  b: THREE.Bone;
  c: THREE.Bone;
  d: THREE.Bone;
  la: number;
  lb: number;
  lc: number;
  ld: number;
}

export class Leg {
  /** 발바닥 관절의 현재 월드 위치 (디딤 중에는 고정) */
  readonly pos = new THREE.Vector3();
  readonly liftPos = new THREE.Vector3();
  readonly targetPos = new THREE.Vector3();
  /** 스윙 경로 아래 지형 윤곽 (발이 모서리에 걸리지 않게) */
  readonly env = new Float32Array(ENV_N + 1);
  envMax = 0;
  planted = true;
  /** 이번 걸음 주기에서 이미 들었는지 */
  cycleDone = false;
  /** 박자 밖 만회 걸음 중인지 (시간 기반 스윙) */
  free = false;
  freeT = 0;
  freeDur = 0.3;
  needsStep = false;
  /** 스윙 진행도 0..1 */
  u = 0;
  u0 = 0;
  prevP = 0;
  plantYaw = 0;
  alpha = 0.4;
  /** (앞다리) 견갑골 회전각 — 매 프레임 목표로 부드럽게 따라간다 */
  scapAngle = 0;
  /** 이번 스윙에서 착지 면을 이미 바꿨는지 */
  surfSwitched = false;
  /** 이번 스윙을 키 포즈로 하는지, 그 비중(짧은 걸음은 작게), 뗄 때 키 포즈 발 위치 */
  keyed = false;
  keyW = 0;
  readonly keyA0 = new THREE.Vector3();
  lastPrint: THREE.Vector3 | null = null;
  ikError = 0;
  /** 발목(alpha)과 발가락(digit) 각도의 용수철 속도. 딛기와 들기가 바뀌어도 각도가 끊기지 않게 한다 */
  alphaVel = 0;
  /** 다리가 안 닿아 발허리가 몸 옆으로 누운 정도 (발 방향 기준 오른쪽 성분, −1~1) */
  lean = 0;
  digit = 0.12;
  digitVel = 0;
  constructor(
    readonly id: LegId,
    readonly front: boolean,
    readonly side: 1 | -1,
    public phaseOffset: number,
    readonly chain: LegChain,
  ) {}
}

// 임시 벡터들
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _restPts: THREE.Vector3[] = [];
const _pc = new THREE.Vector3();
const _latC = new THREE.Vector3();
const _latP = new THREE.Vector3();
const _ext = new THREE.Vector3();
const _pp = new THREE.Vector3();
const _f = new THREE.Vector3();
const _f2 = new THREE.Vector3();
const _r = new THREE.Vector3();
const _r2 = new THREE.Vector3();
const _t = new THREE.Vector3();
const _F = new THREE.Vector3();
const _P = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _end = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _w = new THREE.Vector3();
const _wp = new THREE.Vector3();
const _tr = new THREE.Vector3();
const _dd = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _lr = new THREE.Vector3();
const _q = new THREE.Quaternion();
/**
 * 부드러운 위 한계 (Johansen 2009 'Automated Semi-Procedural Animation for Character Locomotion' §7.4.2 식 7.17).
 * 원하는 높이 want 가 한계 cap 보다 한참 아래면 want 그대로, 한참 위면 cap, 그 사이는 매끄럽게 이어진다.
 * min(want, cap) 으로 자르면 둘이 엇갈릴 때마다 움직임이 꺾이고, 다리가 완전히 펴져 뻣뻣해 보인다.
 */
function softCap(want: number, cap: number, k: number) {
  const base = Math.min(want, cap) - k;
  const a = want - base;
  const b = cap - base;
  return base + (a * b) / (a + b);
}

/** 임계 감쇠 용수철 한 칸 (dt 가 커도 발산하지 않는 정확한 풀이). [값, 속도] */
function settle(x: number, v: number, target: number, w: number, dt: number): [number, number] {
  const e = x - target;
  const c = (v + w * e) * dt;
  const k = Math.exp(-w * dt);
  return [target + (e + c) * k, (v - w * c) * k];
}

/** p 를 c 를 중심으로 수평 회전 (yaw 규칙: + 면 앞이 +Z 에서 +X 쪽으로) */
function rotateAround(p: THREE.Vector3, c: THREE.Vector3, a: number) {
  const vx = p.x - c.x;
  const vz = p.z - c.z;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  p.x = c.x + vx * ca + vz * sa;
  p.z = c.z - vx * sa + vz * ca;
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qc = new THREE.Quaternion();
const _u = new THREE.Vector3();
const _dp = new THREE.Vector3();
const _envRaw = new Float32Array(ENV_N + 1);
const _sw = new THREE.Vector3();
const _sw2 = new THREE.Vector3();
const _kj = new THREE.Vector3();
const _ka = new THREE.Vector3();
const _kb = new THREE.Vector3();
const _kc = new THREE.Vector3();
const _ko = { fwd: 0, down: 0 };
const _cq = new THREE.Quaternion();
const _land = { x: 0, z: 0, dphase: 0 };
const _pawAt = { x: 0, z: 0, on: false };
const _cfwd = new THREE.Vector3();
const _cright = new THREE.Vector3();
const _cw = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _cb = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _cwq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
/** 키프레임 클립이 움직이는 뼈: 몸통과 다리. 목·머리·귀·꼬리·눈은 절차적으로 남는다 (시선·관성·깜빡임) */
const CLIP_BONES = [
  'pelvis', 'spine_01', 'spine_02', 'spine_03', 'chest',
  ...['scapula', 'upperarm', 'forearm', 'hand', 'fingers', 'thigh', 'shin', 'foot', 'toes'].flatMap((n) => [n + '_L', n + '_R']),
];

/** 뼈를 월드에서 from 방향이 to 방향이 되도록 가장 적게 돌린다 (뼈 비틀림은 그대로) */
function swingBone(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) {
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  _cq.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_q);
  setBoneWorldQuat(bone, _q.premultiply(_cq));
  bone.updateMatrixWorld(true);
}

/** 모델(리그)마다 다른 설정: 뼈 위치, 몸통 아랫면 탐침 깊이 배율 (몸통이 두꺼운 모델은 배가 척추에서 더 멀다) */
export interface CatRigOptions {
  /** 블렌더 키프레임 클립(src/cat/clips.json)을 이 뼈대에 쓴다 — 클립을 만든 모델(주황 고양이)일 때만 */
  clips?: boolean;
  defs?: BoneDef[];
  probeScale?: number;
}

export class Cat {
  readonly skel: CatSkeleton;
  readonly object = new THREE.Group();
  readonly legs: Leg[];

  // ── 이동 제어: 가슴이 경로를 따라가고, 골반은 트레일러처럼 따라온다
  /** 앞 기준점 (목 밑동) xz */
  readonly chest = new THREE.Vector3();
  /** 뒤 기준점 (골반) xz */
  readonly pelvis = new THREE.Vector3();
  yaw = 0;
  yawRate = 0;
  speed = 0;
  /** 이번 프레임에 내린 목표 속도 (착지점 예측에서 가속·감속을 내다볼 때) */
  private speedCmd = 0;
  chordYaw = 0;
  /** 엉덩이(골반)가 향하는 방향. 허리가 활처럼 휘면 시위보다 바깥쪽으로 틀어진다 (U자 = 가슴과 거의 반대) */
  hipYaw = 0;
  /** 시위 대비 엉덩이 쪽 휨 (척추 휨의 엉덩이 몫) */
  rearBend = 0;
  private hipTrailYaw = NaN;
  /** 어깨·엉덩이 아래 지형 높이 (걸러낸 값) */
  private groundF = NaN;
  private groundR = NaN;
  bend = 0;
  frontY = 0;
  rearY = 0;
  /** 목표까지의 전체 계획 (걷기 구간과 점프 구간) */
  plan: NavSegment[] | null = null;
  private planIdx = 0;
  /** 지금 따라가는 걷기 구간 */
  path: THREE.Vector3[] | null = null;
  pathVersion = 0;
  /** 점프 직전: 점프 방향으로 몸을 돌리는 중 */
  private alignYaw: number | null = null;
  private alignBendMin = Infinity;
  private alignStall = 0;
  private alignTimer = 0;
  private pendingJump: Extract<NavSegment, { kind: 'jump' }> | null = null;
  jump: JumpAction | null = null;
  /** 점프 중에는 몸 높이를 발이 아니라 점프 궤적이 정한다 */
  bodyOverride: { frontY: number; rearY: number } | null = null;
  /** 점프 중 척추 앞뒤 휨 (null 이면 몸 기울기로 자동) */
  archOverride: number | null = null;
  /** 쉬는 자세 (앉기) — 있으면 걸음·몸 높이를 넘겨받는다 */
  sit: SitAction | null = null;
  /** 쉬는 자세가 뒷발허리 기울기를 정할 때 (w = 섞는 비중) */
  poseHind: { alpha: number; w: number } | null = null;
  /** 쉬는 자세가 앞발허리 기울기를 정할 때 (식빵: 손목을 접어 발을 가슴 밑에) */
  poseFront: { alpha: number; w: number } | null = null;
  /** 몸통을 옆으로 굴린 각 (자기). + = 왼쪽 옆구리가 바닥 */
  bodyRoll = 0;
  /** 잠든 정도 0..1 (고개를 파묻고 둘러보지 않음) */
  sleepy = 0;
  /** 꼬리를 바닥에 내려 몸 옆으로 감는 정도 0..1, 감는 쪽 (+1 왼쪽) */
  tailRest = 0;
  /** 눈에 보이는 방석 천의 높이. 있으면 꼬리는 딛는 높이가 아니라 도톰한 천 위에 얹힌다 */
  cloth: ((x: number, z: number) => number) | null = null;
  tailRestSide = 1;
  /** 식빵에서 몸에 바짝 붙인 꼬리를 남겨 두는 정도 0..1. 드러누우면 0 으로 푼다 (감긴 채 구르면 꼬리가 홱 풀린다) */
  tailHug = 1;
  /** 엎드린 뒤에 천천히 당겨 붙이는 정도와, 거기에 tailHug 를 곱한 지금의 정도 0..1 */
  private tailPull = 0;
  private tailCurl = 0;
  /** 현재 척추 앞뒤 휨 (rad, + = 등이 둥글게) */
  arch = 0;
  /** 점프 중 디딘 뒷발의 뒤꿈치 각 (null 이면 걸음 위상으로 자동) */
  jumpHeel: number | null = null;
  private strideJitter = 1;
  private dutyJitter = 0;
  private readonly swayOut = { rollP: 0, rollC: 0, bend: 0, arch: 0, yawP: 0 };
  /** 0 = 평소 걸음(lateral sequence), 1 = pace (같은 쪽 앞뒤 다리를 함께) */
  paceBlend = 0;
  private headLead = 0;
  private pivotBlocked = 0;
  private headSide = 0;
  private headRel = 0;
  private lastDt = 1 / 120;
  /**
   * 고개 움직임 (몸 기준 좌우 hy·위아래 hp, rad): 목표로 가는 용수철(조금 덜 감쇠 → 살짝 지나쳤다 돌아옴).
   * 새로 볼 곳이 생기면 귀가 먼저 돌고 고개는 0.1~0.18초 뒤에, 크게 돌 땐 반쯤 돌고 잠깐 멈췄다가 마저 돈다
   */
  private readonly hm = {
    y: 0, vy: 0, p: 0, vp: 0, // 지금 각도·속도
    py: 0, pp: 0, // 볼 곳
    gy: { off: 0, t: 1, dur: 1, gain: 1 }, gp: { off: 0, t: 1, dur: 1, gain: 1 }, // 좌우·위아래로 옮기는 중인 움직임 (남은 각, 흐른 때, 걸리는 때, 한 번에 가는 몫)
    rest: false, // 멈춰 있었나
    again: -1, // 덜 간 만큼 마저 옮길 때까지 (초)
    my: 0, mp: 0, nextMicro: 1, neck: 0, dipT: 1, dip: 0, // 보는 곳 안에서 옮긴 눈길, 목이 따라온 각, 돌면서 숙이는 몫
    roll: 0, vroll: 0, troll: 0, rollIn: 0,
    earY: 0, vEarY: 0, earAim: 0,
    twitch: [0, 0], twitchT: [3, 5], twitchSign: [1, 1],
    noiseT: 0, ph: [Math.random() * 6, Math.random() * 6, Math.random() * 6, Math.random() * 6],
  };
  private pathLen: number[] = [];
  private pathS = 0;
  private pathIdx = 0;
  private stuckTimer = 0;
  private readonly trail: THREE.Vector3[] = [];
  pivoting = false;
  pivotRate = 0;
  idleTime = 0;

  // ── 걸음
  phase = 0;
  freq = 0;
  duty = 0.7;

  // ── 몸
  private readonly hf = new Spring1();
  private readonly hr = new Spring1();
  readonly frontGirdle = new THREE.Vector3();
  readonly rearGirdle = new THREE.Vector3();
  private readonly frontVel = new THREE.Vector3();
  private readonly rearVel = new THREE.Vector3();
  private readonly prevFront = new THREE.Vector3();
  private readonly prevRear = new THREE.Vector3();
  private hasPrev = false;

  // ── 머리
  readonly lookTarget = new THREE.Vector3();
  readonly gaze = new THREE.Vector3();
  private glanceTimer = 0;
  /** 화면(카메라) 위치 — 가끔 쳐다본다 */
  readonly viewer = new THREE.Vector3(0, 0.9, 2.4);

  // ── 꼬리
  private readonly tailBones: THREE.Bone[] = [];
  private readonly tailLen: number[] = [];
  /** 직전 칸의 꼬리 마디 방향 */
  private readonly tailDir: THREE.Vector3[] = [];
  private readonly tailPos: THREE.Vector3[] = [];
  private readonly tailPrev: THREE.Vector3[] = [];
  private readonly tailDesired: THREE.Vector3[] = [];
  private tailMood = 0;
  /** 숨 위상 (서 있을 때 가슴 오르내림·등 굽힘) */
  private breathPh = 0;
  /** 출발 문: 멈춰 있다 길을 받으면 첫발이 떠날 때까지 몸이 먼저 나가지 않는다 */
  private startGateOn = false;
  /** 일어서던 빠르기를 이어받은 걸음의 몸 흔들림이 켜진 정도. 멈춰 있다 걸을 땐 늘 1 (빠르기가 0 부터 오르므로) */
  private gaitIn = 1;
  private startGateT = 0;
  private tailPhase = 0;
  /** 앉아 쉴 때 꼬리를 흔드는 정도 (0~1). 졸 때는 작게 한다 */
  tailWag = 1;
  private tailWagNow = 0;
  private tailWagOn = true;
  private tailWagLeft = 6;
  private tailWagPhase = 0;
  private readonly tailLay = Array.from({ length: TAIL_COUNT + 1 }, () => new THREE.Vector3());
  private tailFlickTimer = 4;
  private tailFlickAge = 9;
  private tailFlickSign = 1;

  time = 0;
  onTouchdown: ((leg: Leg) => void) | null = null;
  readonly stats = { maxIkErr: 0, curIkErr: 0, penetrations: 0, steps: 0, recoverySteps: 0, jumps: 0, jumpFrames: 0 };
  readonly dbg = { tf: 0, tr: 0 };

  // ── 뼈대에서 읽어 온 상수 (모델이 바뀌어도 자동으로 맞춰짐)
  /** 서 있을 때 목 밑동 높이 (발바닥 기준) */
  readonly NF: number;
  /** 서 있을 때 골반 높이 (발바닥 기준) */
  readonly NR: number;
  /** 골반 ~ 목 밑동 거리 (몸통 길이) */
  readonly chordRest: number;
  /** 다리 길이 배율 (캡슐 고양이 = 1). 작은 고양이는 보폭이 짧고 발을 더 자주 놀린다 */
  readonly legScale: number;
  private readonly pelvisOffsetQ = new THREE.Quaternion();
  private readonly headOffsetQ = new THREE.Quaternion();
  private readonly spineBones: THREE.Bone[];
  private readonly neck1: THREE.Bone;
  /** 기본 자세에서 목 밑동 → 머리 관절 (z 앞, y 위) */
  private readonly neckRest = new THREE.Vector3();
  private readonly neck2: THREE.Bone;
  private readonly head: THREE.Bone;

  constructor(readonly room: Room, private readonly nav: NavGrid, rig: CatRigOptions = {}) {
    this.skel = new CatSkeleton(rig.defs);
    if (rig.probeScale) for (const pr of this.probes) if (pr.part !== 'head') pr.z *= rig.probeScale;
    const s = this.skel;
    this.object.add(s.root);
    const rh = (n: string) => s.restHead.get(n)!;
    const rt = (n: string) => s.restTail.get(n)!;
    this.NR = rh('pelvis').y - PAW_H;
    this.NF = rt('chest').y - PAW_H;
    const chordVec = rt('chest').clone().sub(rh('pelvis'));
    this.chordRest = chordVec.length();
    // 다리 길이 배율: 캡슐 고양이(앞 20.4 + 뒤 29.2cm) 기준. 보폭·발 뻗는 거리처럼 다리로 닿는 길이에 곱한다
    const legLen = (n: string[]) => n.reduce((a, b) => a + s.len(b), 0);
    this.legScale = (legLen(['upperarm_L', 'forearm_L', 'hand_L']) + legLen(['thigh_L', 'shin_L', 'foot_L'])) / 0.4965;
    const right0 = new THREE.Vector3(-1, 0, 0);
    this.pelvisOffsetQ.copy(basisQuat(chordVec, right0).invert().multiply(s.restWorldQ.get('pelvis')!));
    this.headOffsetQ.copy(basisQuat(new THREE.Vector3(0, 0, 1), right0).invert().multiply(s.restWorldQ.get('head')!));
    this.spineBones = ['spine_01', 'spine_02', 'spine_03', 'chest'].map((n) => s.bone(n));
    this.neck1 = s.bone('neck_01');
    this.neckRest.subVectors(rt('neck_02'), rh('neck_01'));
    this.neck2 = s.bone('neck_02');
    this.head = s.bone('head');
    this.walkClip = rig.clips ? loadClip('walk', s, CLIP_BONES) : null;

    const mk = (id: LegId): Leg => {
      const front = id[1] === 'F';
      const sfx = id[0] === 'L' ? '_L' : '_R';
      const names = front ? ['upperarm', 'forearm', 'hand', 'fingers'] : ['thigh', 'shin', 'foot', 'toes'];
      const [a, b, c, d] = names.map((n) => s.bone(n + sfx));
      const chain: LegChain = {
        scap: front ? s.bone('scapula' + sfx) : null,
        a, b, c, d,
        la: s.len(a.name), lb: s.len(b.name), lc: s.len(c.name), ld: s.len(d.name),
      };
      return new Leg(id, front, id[0] === 'L' ? 1 : -1, PHASE_OFFSET[id], chain);
    };
    this.legs = LEG_IDS.map(mk);

    for (let i = 1; i <= TAIL_COUNT; i++) {
      const bn = s.bone(tailName(i));
      this.tailBones.push(bn);
      this.tailLen.push(s.len(bn.name));
    }
    for (let i = 0; i <= TAIL_COUNT; i++) {
      this.tailPos.push(new THREE.Vector3());
      this.tailPrev.push(new THREE.Vector3());
      this.tailDesired.push(new THREE.Vector3());
    }
  }

  /** 목표를 향해 가는 중인지 (걷기·점프 모두) */
  // ── 눈 깜빡임 ──────────────────────────────────────────────────
  /** 0 = 뜸, 1 = 감음 (지금 값) */
  eyeClose = 0;
  /** 강제로 감은 정도 (자기 등에서 정함, null = 깜빡임만) */
  eyeHold: number | null = null;
  private headSeed = (Math.random() * 2 ** 32) | 0;
  private blinkT = -1;
  private blinkDur = 0.2;
  private blinkSlow = false;
  private nextBlink = 2 + this.chance() * 3;
  private drowsy = 0;

  /**
   * 눈: 몇 초마다 짧게 깜빡이고, 앉거나 식빵으로 쉴 땐 가끔 천천히 감았다 뜬다(느린 눈 깜빡임).
   * 식빵으로 오래 있으면 졸려서 반쯤 감는다. 점프 착지 순간에도 한 번 깜빡인다
   */
  private updateEyes(dt: number) {
    const resting = this.sit?.phase === 'hold';
    const loafing = resting && this.sit?.kind === 'loaf';
    this.drowsy = lerp(this.drowsy, loafing ? EYES.loafDrowsy : 0, damp(loafing ? 0.15 : 3, dt));
    if (this.blinkT < 0) {
      this.nextBlink -= dt;
      const landing = this.jump?.phase === 'land' && this.jump.progress < 4.05;
      if (this.nextBlink <= 0 || landing) {
        this.blinkSlow = resting && !landing && this.chance() < EYES.slowChance;
        this.blinkDur = this.blinkSlow ? EYES.slowT : EYES.blinkT;
        this.blinkT = 0;
        this.nextBlink = EYES.blinkMinT + this.chance() * (EYES.blinkMaxT - EYES.blinkMinT);
      }
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const u = this.blinkT / this.blinkDur;
      // 빨리 감고(30%) 잠깐 있다가(15%) 천천히 뜬다. 느린 깜빡임은 감은 채 더 오래(35%)
      const a = 0.3;
      const h = this.blinkSlow ? 0.35 : 0.15;
      blink = u < a ? smoothstep(u / a) : u < a + h ? 1 : 1 - smoothstep((u - a - h) / (1 - a - h));
      if (u >= 1) {
        this.blinkT = -1;
        blink = 0;
      }
    }
    const target = this.eyeHold ?? this.drowsy;
    this.eyeClose = Math.max(blink, target);
    const s = lerp(1, EYES.closedScale, this.eyeClose);
    for (const n of ['eye_L', 'eye_R']) this.skel.bones.get(n)?.scale.set(1, 1, s);
  }

  // ── 키프레임 클립 걷기 (src/cat/clip.ts) ─────────────────────────
  /** 걷는 동안 몸통·다리를 블렌더 걷기 클립(CLIP_walk) 그대로 재생한다. 끄면 절차적 걸음 */
  clipWalk = false;
  /** 지금 클립이 섞인 정도 0..1 (걷기 시작·끝에서 절차적 자세와 0.3초쯤 섞인다) */
  clipW = 0;
  /** 클립 위상 0..1 (한 바퀴 = 보폭만큼 감) */
  clipPhase = 0;
  readonly walkClip: PoseClip | null;
  private readonly clipSaveP: THREE.Vector3[] = [];
  private readonly clipSaveQ: THREE.Quaternion[] = [];
  private readonly clipRootPrev = new THREE.Vector3();
  private clipHasPrev = false;
  /** 발마다 그 아래 지형 높이 (걸러낸 값) */
  private readonly clipGround = [0, 0, 0, 0];
  /** 발마다 마지막으로 디뎠던 자리의 높이 */
  private readonly clipLift = [NaN, NaN, NaN, NaN];
  /**
   * 걷기 ↔ 서기 발 넘겨주기: 걷기 시작 땐 디딘 발을 그 자리에 붙잡았다가 클립이 들 때 놓고,
   * 클립이 끝나는 순간엔 절차적 다리 상태를 클립 발 자리에 맞춰 그 자리에서 이어받는다.
   * 끄면 예전처럼 0.3초 섞기만 한다 (비교용 — 그동안 발이 미끄러진다)
   */
  clipHandover = true;
  private readonly clipPin: (THREE.Vector3 | null)[] = [null, null, null, null];
  private readonly clipPinV: THREE.Vector3[] = [];
  /** 놓아준 발: 놓는 순간의 자리 차이 (그 스윙 동안 0 으로 줄인다) */
  private readonly clipOff = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly clipOffOn = [false, false, false, false];

  /**
   * 걷기 클립 재생 (절차적 계산으로 몸의 틀·몸통·다리를 다 푼 뒤에 부른다 — 그 위에 덮어쓴다).
   *
   * 클립이 정하는 것: 몸통(골반·척추·가슴·견갑골)과 네 다리의 자세 전부. 디딜 곳도 클립이 정한다.
   * 절차적으로 남는 얇은 층:
   *  - 틀(root): 길 따라가기가 정한 자리·방향 그대로. 위상은 틀이 실제로 나아간 거리 / 보폭 → 디딘 발이 안 미끄러진다
   *  - 좌우 휨: 길이 굽으면 척추를 그만큼 휜다 (클립은 곧은 몸)
   *  - 높이: 어깨·엉덩이 아래 지형만큼 몸을 올리고 기울인다
   *  - 발 높이 IK: 발 아래 지형만큼 발목(손목)을 올리고 위·아래 다리 두 마디만 다시 푼다. 평지에선 아무것도 안 건드린다
   *  - 목·머리·귀·꼬리·눈은 이 뒤에 평소대로 푼다
   */
  private applyWalkClip(dt: number) {
    const clip = this.walkClip;
    if (!clip) return;
    const root = this.skel.root;
    // 클립의 틀: 가슴 기준점(길을 일정하게 따라간다)에서 몸통 반 길이 뒤, 방향은 골반 → 가슴.
    // 절차적 걸음의 root 는 걸음 박자에 맞춰 좌우·앞뒤로 흔들린다(solveSpine 의 쏠림, 엉덩이 밀기) — 그 흔들림은 이제
    // 클립 안에 들어 있으므로 틀에는 넣지 않는다 (넣으면 디딘 발이 1~2cm 미끄러진다)
    const cyaw = Math.atan2(this.chest.x - this.pelvis.x, this.chest.z - this.pelvis.z);
    // (전용 벡터에 — 아래에서 부르는 footTarget 등이 공용 임시 벡터를 덮어쓴다)
    const fwd = forwardFromYaw(cyaw, _cfwd);
    const right = rightFromYaw(cyaw, _cright);
    // 틀이 이번 프레임에 앞으로 간 거리 (순간이동·점프는 세지 않는다)
    let ds = 0;
    if (this.clipHasPrev) ds = (this.chest.x - this.clipRootPrev.x) * fwd.x + (this.chest.z - this.clipRootPrev.z) * fwd.z;
    this.clipRootPrev.copy(this.chest);
    this.clipHasPrev = true;
    ds = clamp(ds, 0, 0.02);

    // (길이 끝나도(path === null) 몸이 아직 가고 있으면 클립을 계속 돌린다 — 도착 직전 초속 10cm 에서 넘겨주면
    //  그 뒤 감속하는 동안 절차적 걸음이 몇 걸음 더 딛으며 섞여 발이 끌렸다)
    const want = this.clipWalk && !this.jump && !this.sit && this.alignYaw === null && !this.pivoting && this.speed > 0.04;
    const hand = this.clipHandover;
    if (want && this.clipW === 0) {
      for (let k = 0; k < 4; k++) {
        this.clipGround[k] = this.clipLift[k] = NaN;
        this.clipOffOn[k] = false;
        // 걷기 시작: 디디고 있는 발은 그 자리에 붙잡아 둔다 (클립이 그 발을 들 때 놓아준다) → 섞이는 동안 발이 안 미끄러진다
        const leg = this.legs[k];
        this.clipPin[k] = hand && leg.planted ? (this.clipPinV[k] ??= new THREE.Vector3()).copy(leg.pos) : null;
      }
      // 지금 발 자리와 가장 비슷한 클립 위상에서 시작 (끄면 예전처럼 절차적 걸음의 박자에서)
      this.clipPhase = hand ? this.bestClipPhase(clip, fwd, cyaw) : this.phase;
    }
    /** 이번 프레임에 들어올 때 클립이 다 섞여 있었나 (그동안은 절차적 다리 상태를 클립 발에 맞춰 둔다) */
    const wasFull = this.clipW >= 1;
    this.clipW = want ? Math.min(1, this.clipW + dt / 0.3) : Math.max(0, this.clipW - dt / 0.35);
    if (this.clipW === 0) return;
    this.clipPhase = frac(this.clipPhase + ds / clip.stride);

    const bones = clip.bones;
    const w = smoothstep(this.clipW);
    if (w < 1) {
      for (let i = 0; i < bones.length; i++) {
        (this.clipSaveP[i] ??= new THREE.Vector3()).copy(bones[i].position);
        (this.clipSaveQ[i] ??= new THREE.Quaternion()).copy(bones[i].quaternion);
      }
    }
    clip.apply(this.clipPhase);
    root.position.lerp(_a.set(this.chest.x, 0, this.chest.z).addScaledVector(fwd, -this.chordRest / 2), w);
    root.quaternion.slerp(basisQuat(fwd, right, _q), w);
    root.updateMatrixWorld(true);

    // 좌우 휨 (solveSpine 과 같은 나눔: 골반은 엉덩이 쪽 휨만큼 돌고, 척추 4마디가 나눠 휜다)
    const pelvis = this.skel.bone('pelvis');
    // (틀이 골반 → 가슴을 잇는 곧은 선이므로, 가슴이 향하는 방향과의 차이가 휨이다)
    const cbend = clamp(wrapAngle(this.yaw - cyaw), -MAX_BEND, MAX_BEND);
    if (Math.abs(cbend) > 1e-4 || Math.abs(this.rearBend) > 1e-4) {
      pelvis.getWorldQuaternion(_q);
      setBoneWorldQuat(pelvis, _q.premultiply(_qa.setFromAxisAngle(UP, -this.rearBend)));
      const n = this.spineBones.length;
      const even = clamp01((Math.abs(cbend) + Math.abs(this.rearBend) - GAIT.evenBendFrom) / 0.8);
      for (let i = 0; i < n; i++) {
        const a = cbend * lerp(LAT_WEIGHTS[i], 1 / n, even) + this.rearBend * lerp(LAT_WEIGHTS[n - 1 - i], 1 / n, even);
        this.spineBones[i].quaternion.multiply(_qa.setFromAxisAngle(Z_AXIS, a));
      }
    }
    pelvis.updateMatrixWorld(true);

    // 평지였다면 발목(손목)·발 볼이 있을 자리와 발허리 방향
    for (let k = 0; k < 4; k++) {
      const ch = this.legs[k].chain;
      ch.c.getWorldPosition(_cw[k]);
      ch.c.getWorldQuaternion(_cwq[k]);
      ch.d.getWorldPosition(_cb[k]);
    }

    // 몸 높이: 엉덩이 아래 지형만큼 올리고, 어깨 아래 지형과의 차이만큼 골반을 축으로 기울인다
    const gR = Number.isNaN(this.groundR) ? this.rearY - this.NR : this.groundR;
    const gF = Number.isNaN(this.groundF) ? this.frontY - this.NF : this.groundF;
    if (Math.abs(gR) > 1e-5 || Math.abs(gF - gR) > 1e-5) {
      pelvis.getWorldPosition(_a);
      _a.y += gR;
      setBoneWorldPos(pelvis, _a);
      const pitch = Math.asin(clamp((gF - gR) / this.chordRest, -0.8, 0.8));
      pelvis.getWorldQuaternion(_q);
      setBoneWorldQuat(pelvis, _q.premultiply(_qa.setFromAxisAngle(right, pitch)));
      pelvis.updateMatrixWorld(true);
    }

    // 발 높이 IK
    for (let k = 0; k < 4; k++) {
      const leg = this.legs[k];
      const ch = leg.chain;
      const bodyG = leg.front ? gF : gR;
      // 걸어서 못 오르내리는 높이(가구 옆면·낭떠러지)는 딛지 않는다
      const at = (x: number, z: number) => {
        const y = this.room.heightAt(x, z);
        return Math.abs(y - bodyG) > 0.12 ? bodyG : y;
      };
      let h = at(_cb[k].x, _cb[k].z);
      // 떠 있는 발: 뗀 자리 높이 → 딛을 자리 높이로 옮겨 가되, 지나는 길(발 아래·4cm 앞)이 더 높으면 그 위로 넘는다
      // → 방석 모서리를 뚫지 않고, 딛는 순간엔 딛을 면 높이에 와 있다. 디딘 발은 그 자리 높이 그대로
      const u = clip.swing(leg.id, this.clipPhase);
      if (u >= 0) {
        const L = clip.landing(leg.id, this.clipPhase, _land);
        const ahead = L.z + clip.stride * L.dphase;
        const landG = at(root.position.x + fwd.x * ahead - right.x * L.x, root.position.z + fwd.z * ahead - right.z * L.x);
        const lift = Number.isNaN(this.clipLift[k]) ? h : this.clipLift[k];
        // (스윙 한가운데의 앞발은 프레임마다 1cm 넘게 간다 → 12cm 앞까지 본다)
        let over = Math.max(h, lerp(lift, landG, smoothstep(u)));
        for (const a of [0.04, 0.08, 0.12]) over = Math.max(over, at(_cb[k].x + fwd.x * a, _cb[k].z + fwd.z * a));
        // 딛을 자리 예측이 모서리에서 몇 mm 어긋나도 파묻히지 않게, 끝에서도 발 바로 아래 면보다 낮게는 안 간다
        h = lerp(over, Math.max(landG, h), smoothstep((u - 0.7) / 0.3));
      }
      const g = (this.clipGround[k] = Number.isNaN(this.clipGround[k]) ? h : lerp(this.clipGround[k], h, damp(u >= 0 ? 35 : 60, dt)));
      if (u < 0) this.clipLift[k] = g;
      const W = _t.copy(_cw[k]);
      W.y += g;
      // 붙잡아 둔 발: 클립의 발 자리 대신 붙잡은 자리에. 클립이 그 발을 들면 놓고, 그 스윙 동안 차이를 0 으로 줄여 클립 자리에 딛는다
      const pin = this.clipPin[k];
      if (pin) {
        if (u >= 0 && want) {
          this.clipOff[k].set(pin.x - _cb[k].x, 0, pin.z - _cb[k].z);
          this.clipOffOn[k] = true;
          this.clipPin[k] = null;
        } else {
          W.x += pin.x - _cb[k].x;
          W.z += pin.z - _cb[k].z;
        }
      }
      if (this.clipOffOn[k]) {
        if (u < 0) this.clipOffOn[k] = false;
        else W.addScaledVector(this.clipOff[k], 1 - smoothstep(u / 0.7));
      }
      this.reachWrist(ch, W);
      // 발허리·발가락은 평지 자세의 방향 그대로 (몸이 기울어도 발바닥은 바닥과 나란히)
      setBoneWorldQuat(ch.c, _cwq[k]);
      ch.c.updateMatrixWorld(true);

      // 클립이 끝나는 프레임(멈춤·제자리 회전 등): 절차적 다리 상태를 클립 발에 맞춘다 (발 자리·디딤 여부)
      // → 절차적 쪽이 클립의 발 자리에서 그대로 이어받는다.
      // (클립이 도는 내내 매 프레임 맞춰 두는 것도 해 봤다 — 길 따라가기가 '절차적 발이 단 위에 올라설 때까지 몸을 세우는'
      //  판단을 하는데, 발을 덮어쓰니 방석 앞에서 몸이 멈춰 버렸다. 클립 중엔 밑에서 도는 절차적 걸음을 그대로 둔다)
      if (hand && wasFull && !want) {
        const was = leg.planted;
        ch.d.getWorldPosition(leg.pos);
        leg.free = false;
        leg.keyed = false;
        leg.cycleDone = true;
        leg.needsStep = false;
        if (u < 0) {
          leg.planted = true;
          leg.pos.y = g + PAW_H;
          leg.plantYaw = leg.front ? this.yaw : this.hipYaw;
          // 섞여 나가는 동안 클립 쪽 발도 이 자리에 붙잡는다
          this.clipPin[k] = (this.clipPinV[k] ??= new THREE.Vector3()).copy(leg.pos);
        } else {
          if (was) leg.liftPos.copy(leg.pos);
          leg.planted = false;
          leg.u = u;
          leg.u0 = 0;
          if (!this.jump && !this.sit) {
            // 떠 있던 발은 절차적 쪽이 짧은 걸음으로 서는 자리에 내려놓는다
            leg.free = true;
            leg.freeT = 0;
            leg.freeDur = 0.22;
            leg.liftPos.copy(leg.pos);
            leg.surfSwitched = false;
            this.footTarget(leg, 0, leg.targetPos);
            leg.u = 0;
            this.computeEnv(leg);
          }
        }
      }
    }
    if (hand && wasFull && !want) this.phase = this.clipPhase;

    if (w < 1) {
      for (let i = 0; i < bones.length; i++) {
        bones[i].position.lerpVectors(this.clipSaveP[i], bones[i].position, w);
        bones[i].quaternion.copy(_q.copy(this.clipSaveQ[i]).slerp(bones[i].quaternion, w));
      }
      root.updateMatrixWorld(true);
      // 붙잡아 둔 발: 두 자세 모두 발이 그 자리에 있어도 관절 각도를 섞으면 발끝이 몇 mm ~ 1cm 벗어난다 → 섞은 뒤 한 번 더 그 자리로
      for (let k = 0; k < 4; k++) {
        const pin = this.clipPin[k];
        if (!pin) continue;
        const ch = this.legs[k].chain;
        ch.d.getWorldPosition(_a);
        ch.c.getWorldQuaternion(_cwq[k]);
        const W = ch.c.getWorldPosition(_t);
        W.x += pin.x - _a.x;
        W.z += pin.z - _a.z;
        this.reachWrist(ch, W);
        setBoneWorldQuat(ch.c, _cwq[k]);
        ch.c.updateMatrixWorld(true);
      }
    }
    root.updateMatrixWorld(true);
  }

  /** 발목(손목)이 W 에 오도록 위·아래 다리 두 마디만 가장 적게 돌린다 (무릎·팔꿈치는 지금 자세가 향하던 쪽으로) */
  private reachWrist(ch: LegChain, W: THREE.Vector3) {
    ch.c.getWorldPosition(_c);
    if (_c.distanceToSquared(W) <= 1e-8) return;
    const J = ch.a.getWorldPosition(_b);
    const E = ch.b.getWorldPosition(_d);
    solveTwoBone(J, W, E.distanceTo(J), _c.distanceTo(E), _pole.subVectors(E, J), _mid, _end);
    swingBone(ch.a, _tmp.subVectors(E, J), _w.subVectors(_mid, J));
    ch.b.getWorldPosition(E);
    ch.c.getWorldPosition(_c);
    swingBone(ch.b, _tmp.subVectors(_c, E), _w.subVectors(_end, E));
  }

  /**
   * 걷기를 시작할 클립 위상: 지금 디디고 있는 발들의 자리가 클립의 발 자리와 가장 가까운 프레임.
   * (디딘 발인데 클립에선 떠 있는 프레임은 벌점 — 시작하자마자 여러 발이 동시에 뜨지 않게)
   */
  private bestClipPhase(clip: PoseClip, fwd: THREE.Vector3, cyaw: number) {
    const right = rightFromYaw(cyaw, _r2);
    const ox = this.chest.x - fwd.x * this.chordRest * 0.5;
    const oz = this.chest.z - fwd.z * this.chordRest * 0.5;
    let best = 0;
    let bestCost = Infinity;
    for (let i = 0; i < clip.frames; i++) {
      let cost = 0;
      for (const leg of this.legs) {
        const p = clip.pawAt(leg.id, i, _pawAt);
        if (!leg.planted) {
          // 이미 떠 있는 발(출발하며 먼저 든 발)은 클립에서도 떠 있는 프레임이 좋다
          if (p.on) cost += 0.0036;
          continue;
        }
        const dx = ox + fwd.x * p.z - right.x * p.x - leg.pos.x;
        const dz = oz + fwd.z * p.z - right.z * p.x - leg.pos.z;
        cost += dx * dx + dz * dz + (p.on ? 0 : 0.0036);
      }
      if (cost < bestCost) [best, bestCost] = [i, cost];
    }
    return best / clip.frames;
  }

  /** 클립 걷기 중 이 다리가 디디고 있는지 (클립이 꺼져 있으면 null) */
  clipPlanted(leg: Leg): boolean | null {
    return this.walkClip && this.clipW >= 1 ? this.walkClip.planted(leg.id, this.clipPhase) : null;
  }

  /** 블렌더 보정 레이어 켜기 (src/cat/corrections.ts) */
  correctionsOn = true;

  /**
   * 블렌더에서 만든 보정 회전을 지금 동작의 진행도에 맞춰 뼈에 곱한다 (절차적 계산이 다 끝난 뒤).
   * 걷기 ↔ 서 있기는 속도로 섞는다 (초속 15cm 에서 걷기 보정이 다 들어간다)
   */
  private applyCorrections() {
    const bone = (n: string) => this.skel.bones.get(n);
    if (this.jump) {
      applyCorrection(this.jump.climb ? 'climb' : this.jump.up ? 'jump_up' : 'jump_down', this.jump.progress, 1, bone);
    } else if (this.sit) {
      if (this.sit.kind === 'sit' || this.sit.kind === 'loaf') applyCorrection(this.sit.kind, this.sit.progress, 1, bone);
    } else {
      const walkW = this.gait(0.15);
      // 클립 걷기 중에는 걷기 보정을 얹지 않는다 (보정은 절차적 걸음을 고치던 것 — 클립은 이미 블렌더 자세 그대로)
      applyCorrection('walk', this.phase, walkW * (1 - smoothstep(this.clipW)), bone);
      applyCorrection('stand', 0, 1 - walkW, bone);
    }
  }

  get isWalking() {
    return this.plan !== null || this.jump !== null;
  }

  get jumpPhase(): JumpPhase | null {
    return this.jump?.phase ?? null;
  }

  // ────────────────────────────────────────────────────────────── 배치 / 목표

  placeAt(x: number, z: number, yaw: number) {
    // 쉬는 자세 중이었으면 풀고 놓는다 (안 풀면 앉은 자세 그대로 순간이동해 발이 엉뚱한 곳에 남았다)
    this.sit = null;
    this.poseHind = this.poseFront = null;
    this.bodyRoll = this.sleepy = this.tailRest = this.tailPull = this.tailCurl = 0;
    this.yaw = this.chordYaw = this.hipYaw = yaw;
    this.rearBend = 0;
    this.hipTrailYaw = NaN;
    this.groundF = this.groundR = NaN;
    this.stepUp = this.stepHold = this.rearHold = null;
    this.gatedT = 0;
    this.clearNeedMid = 0;
    this.bodyShort = 0;
    this.uturn = null;
    this.fold = null;
    this.yawRate = 0;
    this.speed = 0;
    this.path = null;
    this.plan = null;
    this.jump = null;
    this.pendingJump = null;
    this.alignYaw = null;
    this.shuffleTo = null;
    this.bodyOverride = null;
    this.archOverride = null;
    this.arch = 0;
    this.jumpHeel = null;
    this.pathVersion++;
    const fwd = forwardFromYaw(yaw, _f);
    this.chest.set(x, 0, z).addScaledVector(fwd, this.chordRest * 0.5);
    this.pelvis.set(x, 0, z).addScaledVector(fwd, -this.chordRest * 0.5);
    this.pivoting = false;
    this.pivotRate = 0;
    this.resetTrail();
    this.frontY = this.room.heightAt(this.chest.x, this.chest.z) + this.NF;
    this.rearY = this.room.heightAt(this.pelvis.x, this.pelvis.z) + this.NR;
    this.hf.reset(this.frontY);
    this.hr.reset(this.rearY);
    for (const leg of this.legs) {
      const g = leg.front ? this.chest : this.pelvis;
      leg.pos.set(g.x, this.room.heightAt(g.x, g.z) + PAW_H, g.z);
      leg.targetPos.copy(leg.pos);
      leg.planted = true;
      leg.free = false;
      leg.cycleDone = false;
      leg.u = 0;
      leg.ikError = 0;
    }
    this.hasPrev = false;
    this.frontVel.set(0, 0, 0);
    this.rearVel.set(0, 0, 0);
    this.solveBody(1 / 120);
    for (const leg of this.legs) {
      this.footTarget(leg, 0.5, leg.pos);
      leg.plantYaw = leg.front ? this.yaw : this.hipYaw;
      leg.lastPrint = leg.front ? leg.pos.clone() : null;
      leg.alpha = 0.4;
    }
    this.phase = 0;
    this.freq = 0;
    this.solveBody(1 / 120);
    this.solveLegs(1 / 120);
    this.lookTarget.copy(this.chest).addScaledVector(fwd, 1).setY(0.1);
    this.gaze.copy(this.lookTarget);
    this.solveHead(1 / 120);
    this.computeTailDesired(0);
    for (let i = 0; i <= TAIL_COUNT; i++) {
      this.tailPos[i].copy(this.tailDesired[i]);
      this.tailPrev[i].copy(this.tailDesired[i]);
    }
    this.tailDir.length = 0;
    this.solveTail(1 / 120);
  }

  setGoal(goal: THREE.Vector3): boolean {
    if (this.jump) return false; // 공중에서는 마음을 바꿀 수 없다
    this.scoots = 0;
    if (this.sit) {
      // 앉아 있으면 먼저 일어서고, 다 일어선 뒤 그리로 간다
      // 앉거나 옮기는 중에는 가슴이 아직 움직이므로 다 움직인 자리에서 길을 찾는다
      const end = this.sit.chestEnd;
      // 곧 일어설 거면 같은 칸이라도 받아 둔다 — 일어선 자리는 앉은 자리와 달라서 그때 다시 길을 찾는다
      const near = this.sit.leaving && this.nav.isWalkable(goal.x, goal.z) && Math.hypot(end.x - goal.x, end.z - goal.z) < 0.1;
      if (!near && !this.nav.findPath(end, goal)) return false;
      this.sit.stand(goal);
      return true;
    }
    const plan = this.nav.findPath(this.chest, goal);
    if (!plan) return false;
    const last = plan[plan.length - 1];
    if (last.kind === 'walk') this.fitEndOnOneSurface(last.pts);
    this.plan = plan;
    this.planIdx = -1;
    this.path = null;
    this.alignYaw = null;
    this.shuffleTo = null;
    this.pendingJump = null;
    this.nextSegment();
    return true;
  }

  /**
   * 도착 지점을 앞뒤로 조금 옮겨서, 멈춰 섰을 때 네 발이 모두 한 면 위에 있게 한다
   * (모서리에 앞발만 올리고/뒷발만 남기고 서 있지 않게).
   */
  private fitEndOnOneSurface(pts: THREE.Vector3[]) {
    if (pts.length < 2) return;
    const e = pts[pts.length - 1];
    const p = pts[pts.length - 2];
    let dx = e.x - p.x;
    let dz = e.z - p.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    dx /= len;
    dz /= len;
    const L = this.chordRest;
    const fits = (ex: number, ez: number) => {
      if (!this.nav.isWalkable(ex, ez)) return false;
      const h = this.room.heightAt(ex, ez);
      for (const back of [0, L * 0.5, L + 0.01]) {
        for (const lat of [-0.04, 0.04]) {
          if (Math.abs(this.room.heightAt(ex - dx * back + dz * lat, ez - dz * back - dx * lat) - h) > 0.005) return false;
        }
      }
      return true;
    };
    for (let k = 0; k <= 2; k++) {
      const d = (k % 2 === 1 ? -1 : 1) * Math.ceil(k / 2) * 0.04; // 0, −4, +4cm (더 옮기면 부른 자리와 눈에 띄게 어긋난다)
      if (d < -len + 0.02) continue;
      const ex = e.x + dx * d;
      const ez = e.z + dz * d;
      if (fits(ex, ez)) {
        e.set(ex, this.room.heightAt(ex, ez), ez);
        return;
      }
    }
  }

  /** 계획의 다음 구간으로 */
  private nextSegment() {
    this.pathVersion++;
    this.path = null;
    this.uturn = null;
    this.fold = null;
    if (!this.plan) return;
    this.planIdx++;
    if (this.planIdx >= this.plan.length) {
      this.plan = null;
      return;
    }
    const seg = this.plan[this.planIdx];
    if (seg.kind === 'walk') {
      let len = 0;
      for (let i = 1; i < seg.pts.length; i++) len += Math.hypot(seg.pts[i].x - seg.pts[i - 1].x, seg.pts[i].z - seg.pts[i - 1].z);
      // 몇 cm 짜리 구간은 걷지 않는다 (점프 전 방향 맞추기가 대신한다) — 뒤돌아 2cm 걸으려다 제자리에서 맴도는 것 방지
      if (len < 0.08 && this.planIdx < this.plan.length - 1) {
        this.nextSegment();
        return;
      }
      // 점프 앞의 짧은 걷기(30cm 미만): 지금 자리에서 그 착지점으로 곧장 뛸 수 있으면 걷지 않고 방향만 맞춰 뛴다.
      // (좁은 스툴 위에서 옆 19cm 도약 자리로 가려고 270° 빙 돈 뒤, 다시 돌 자리가 없어 125° 어긋난 채 뛰었다)
      const nxt = this.plan[this.planIdx + 1];
      if (len < 0.3 && nxt?.kind === 'jump') {
        // 방향 후보: 지금 보는 방향 → 착지점 쪽 → 원래 점프 방향 (덜 돌아도 되는 것부터)
        const toward = Math.atan2(nxt.to.x - this.chest.x, nxt.to.z - this.chest.z);
        const cands = [this.yaw, toward, nxt.yaw].sort((p, q) => Math.abs(wrapAngle(p - this.yaw)) - Math.abs(wrapAngle(q - this.yaw)));
        for (const yaw of cands) {
          const j = this.nav.jumpFromHere(this.chest.x, this.chest.z, yaw, nxt.to.y);
          if (!j) continue;
          nxt.from.set(this.chest.x, this.room.heightAt(this.chest.x, this.chest.z), this.chest.z);
          // 착지 뒤 걷기 구간은 새 착지점에서 시작
          const after = this.plan[this.planIdx + 2];
          if (after?.kind === 'walk' && after.pts.length) after.pts[0].copy(j.to);
          nxt.to.copy(j.to);
          nxt.dh = j.dh;
          nxt.yaw = yaw;
          this.nextSegment();
          return;
        }
        // 그래도 옆·뒤로 몇 걸음 가야 하면 걸어서 빙 돌지 않고(유턴 + 되돌아 돌기 = 6초, 300°)
        // 제자리에서 점프 방향으로 돌면서 몸을 그 자리로 옆걸음질해 옮긴다
        const end = seg.pts[seg.pts.length - 1];
        const toEnd = Math.atan2(end.x - this.chest.x, end.z - this.chest.z);
        if (Math.abs(wrapAngle(toEnd - this.yaw)) > 1.0) {
          this.nextSegment();
          if (this.pendingJump === nxt) this.shuffleTo = new THREE.Vector3(end.x, 0, end.z);
          return;
        }
      }
      // 지금 서 있는 곳에서 시작하는 구간이면 바라보는 방향으로 나서는 곡선으로 (점프 착지 후도 마찬가지)
      const fromHere = Math.hypot(seg.pts[0].x - this.chest.x, seg.pts[0].z - this.chest.z) < 0.12;
      seg.pts = this.curvePath(seg.pts, fromHere ? this.yaw : null);
      this.setPath(seg.pts);
    } else {
      // 점프: 먼저 점프 방향으로 몸을 돌리고 발을 정리한 뒤 뛴다
      this.pendingJump = seg;
      this.alignYaw = seg.yaw;
      this.alignTimer = 0;
      this.alignBendMin = Infinity;
      this.alignStall = 0;
      this.alignLastYaw = this.yaw;
      this.alignNoTurn = 0;
    }
  }

  // ── 곡선 경로 ─────────────────────────────────────────────────
  /*
   * 길찾기 결과는 꺾인 직선이다. 고양이는 그렇게 걷지 않는다:
   * - 출발할 때 지금 바라보는 방향으로 나서서 부드럽게 휘어 길에 올라탄다 (뒤쪽 목표면 크게 돌아 나간다)
   * - 모퉁이는 둥글게 돈다
   * 휘는 곳은 걸을 수 있고 높이가 같은 평평한 곳일 때만. 자리가 없으면 원래 꺾인 길 (→ 유턴/제자리 회전이 맡는다)
   */
  private curvePath(pts: THREE.Vector3[], startYaw: number | null): THREE.Vector3[] {
    let p = pts.map((v) => v.clone());
    if (startYaw !== null && p.length >= 2) {
      // 크게 돌아야 하고 제자리에서 돌 수 있으면 크게 휘어 나가지 않는다 (곧은 길로 두면 걷기 시작하며 돈다)
      const far = p[0].clone();
      let left = FOLD_LOOK;
      for (let i = 1; i < p.length && left > 0; i++) {
        const d = Math.hypot(p[i].x - far.x, p[i].z - far.z);
        far.lerp(p[i], d > left ? left / d : 1);
        left -= d;
      }
      const turn = this.turnError(Math.atan2(far.x - p[0].x, far.z - p[0].z));
      if (!this.foldPlan(turn, far)) p = this.curveStart(p, startYaw) ?? p;
    }
    return this.roundCorners(p);
  }

  /** 곡선 위 점들이 모두 걸을 수 있고 높이 h 인 평평한 곳인지, 휘는 반지름이 minR 이상인지 */
  private curveOk(c: THREE.Vector3[], h: number, minR: number) {
    for (const q of c) {
      if (!this.nav.isWalkable(q.x, q.z) || Math.abs(this.room.heightAt(q.x, q.z) - h) > 0.005) return false;
    }
    for (let i = 1; i < c.length - 1; i++) {
      const a = Math.hypot(c[i].x - c[i - 1].x, c[i].z - c[i - 1].z);
      const b = Math.hypot(c[i + 1].x - c[i].x, c[i + 1].z - c[i].z);
      const d = Math.hypot(c[i + 1].x - c[i - 1].x, c[i + 1].z - c[i - 1].z);
      const area2 = Math.abs((c[i].x - c[i - 1].x) * (c[i + 1].z - c[i - 1].z) - (c[i + 1].x - c[i - 1].x) * (c[i].z - c[i - 1].z));
      if (area2 > 1e-9 && (a * b * d) / (2 * area2) < minR) return false;
    }
    return true;
  }

  /**
   * 출발 곡선: 지금 바라보는 방향으로 나서서 한쪽으로 원호(반지름 R)를 그리며 돌다가, 길 위 D 앞의 점을 바라보게 되면 곧장 간다.
   * 반지름은 25 → 18 → 13cm, 좌우 양쪽, D 는 60·40cm·끝점을 견줘 평평하고 걸을 수 있는 것 중 가장 짧은 길.
   * (뒤에 있는 곳으로 갈 때 고양이는 제자리에서 돌지 않고 한쪽으로 크게 휘어 돌아 나간다)
   */
  private curveStart(p: THREE.Vector3[], yaw: number): THREE.Vector3[] | null {
    const L = [0];
    for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
    const total = L[L.length - 1];
    if (total < 0.05) return null;
    // 이미 거의 바라보는 쪽으로 난 길이면 그대로
    const fx = p[1].x - p[0].x;
    const fz = p[1].z - p[0].z;
    const fl = Math.hypot(fx, fz);
    if (fl > 1e-6 && (fx * Math.sin(yaw) + fz * Math.cos(yaw)) / fl > Math.cos(0.25)) return null;
    const h0 = this.room.heightAt(p[0].x, p[0].z);
    const at = (s: number) => {
      let i = 0;
      while (i < L.length - 2 && L[i + 1] < s) i++;
      const t = clamp01((s - L[i]) / Math.max(1e-9, L[i + 1] - L[i]));
      return { i, x: lerp(p[i].x, p[i + 1].x, t), z: lerp(p[i].z, p[i + 1].z, t) };
    };
    for (const [lead, R] of LEAD_TURNS) {
      const sx = p[0].x + Math.sin(yaw) * lead;
      const sz = p[0].z + Math.cos(yaw) * lead;
      let best: THREE.Vector3[] | null = null;
      let bestLen = lead > 0 ? total + LEAD_EXTRA : Infinity;
      for (const D0 of [0.6, 0.4, total]) {
        const D = Math.min(D0, total);
        const j = at(D);
        for (const side of [1, -1]) {
          // 원 중심: 왼쪽으로 돌면(+yaw) 가슴의 왼쪽
          const cx = sx + Math.cos(yaw) * R * side;
          const cz = sz - Math.sin(yaw) * R * side;
          if (Math.hypot(j.x - cx, j.z - cz) < R * 1.05) continue; // 목표가 원 안이면 이 원으로는 못 간다
          const c: THREE.Vector3[] = [new THREE.Vector3(p[0].x, h0, p[0].z)];
          for (let q = 0.05; q < lead - 0.01; q += 0.05) c.push(new THREE.Vector3(p[0].x + Math.sin(yaw) * q, h0, p[0].z + Math.cos(yaw) * q));
          const pos = new THREE.Vector3(sx, h0, sz);
          if (lead > 0) c.push(pos.clone());
          let a = 0;
          let len = lead;
          const da = 0.03 / R;
          let facing = false;
          for (; a < Math.PI * 1.9; a += da) {
            const hy = yaw + a * side;
            const tx = j.x - pos.x;
            const tz = j.z - pos.z;
            // 바라보는 방향과 목표 방향의 각 (진행 방향 쪽으로 넘어가면 그만 돈다)
            const cross = Math.sin(hy) * tz - Math.cos(hy) * tx;
            const dot = Math.sin(hy) * tx + Math.cos(hy) * tz;
            if (dot > 0 && cross * side >= 0) {
              facing = true;
              break;
            }
            rotateAround(pos, _u.set(cx, 0, cz), da * side);
            c.push(pos.clone());
            len += 0.03;
          }
          if (!facing) continue;
          const sl = Math.hypot(j.x - pos.x, j.z - pos.z);
          const n = Math.max(1, Math.ceil(sl / 0.05));
          for (let q = 1; q <= n; q++) c.push(new THREE.Vector3(lerp(pos.x, j.x, q / n), h0, lerp(pos.z, j.z, q / n)));
          len += sl + (total - D);
          if (len >= bestLen || !this.curveOk(c, h0, 0)) continue;
          const rest = p.slice(j.i + 1).filter((v) => Math.hypot(v.x - j.x, v.z - j.z) > 0.01);
          best = [...c, ...rest];
          bestLen = len;
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** 모퉁이를 둥글게: 모퉁이 앞뒤 c(최대 18cm)에서 시작·끝나는 2차 베지어. 평평하고 걸을 수 있을 때만 */
  private roundCorners(p: THREE.Vector3[]): THREE.Vector3[] {
    if (p.length < 3) return p;
    const out: THREE.Vector3[] = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1];
      const o = p[i];
      const b = p[i + 1];
      const la = Math.hypot(o.x - a.x, o.z - a.z);
      const lb = Math.hypot(b.x - o.x, b.z - o.z);
      const cosT = ((o.x - a.x) * (b.x - o.x) + (o.z - a.z) * (b.z - o.z)) / Math.max(1e-9, la * lb);
      let done = false;
      if (cosT < Math.cos(0.15) && la > 0.02 && lb > 0.02) {
        const h = this.room.heightAt(o.x, o.z);
        for (let c = Math.min(0.18, 0.45 * la, 0.45 * lb); c > 0.03 && !done; c *= 0.5) {
          const A = new THREE.Vector3(o.x - ((o.x - a.x) / la) * c, h, o.z - ((o.z - a.z) / la) * c);
          const B = new THREE.Vector3(o.x + ((b.x - o.x) / lb) * c, h, o.z + ((b.z - o.z) / lb) * c);
          const arc: THREE.Vector3[] = [];
          for (let q = 0; q <= 6; q++) {
            const t = q / 6;
            arc.push(new THREE.Vector3(
              (1 - t) * (1 - t) * A.x + 2 * (1 - t) * t * o.x + t * t * B.x, h,
              (1 - t) * (1 - t) * A.z + 2 * (1 - t) * t * o.z + t * t * B.z,
            ));
          }
          if (this.curveOk(arc, h, 0)) {
            out.push(...arc);
            done = true;
          }
        }
      }
      if (!done) out.push(o);
    }
    out.push(p[p.length - 1]);
    return out;
  }

  private setPath(path: THREE.Vector3[]) {
    if (this.speed < 0.02 && !this.path) {
      this.startGateOn = true;
      this.startGateT = 0;
    }
    this.path = path;
    this.pathLen = [0];
    for (let i = 1; i < path.length; i++) {
      this.pathLen.push(this.pathLen[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    }
    this.pathS = 0;
    this.pathIdx = 0;
    this.stuckTimer = 0;
    this.gatedT = this.gatedS = this.pivotJam = 0; // 앞 길에서 막혔던 기록을 새 길로 가져오지 않는다
  }


  private startJump() {
    const j = this.pendingJump!;
    this.pendingJump = null;
    this.alignYaw = null;
    this.shuffleTo = null;
    this.speed = 0;
    this.yawRate = 0;
    this.pivotRate = 0;
    this.pivoting = false;
    this.freq = 0;
    for (const leg of this.legs) leg.free = false;
    this.jump = new JumpAction(this, j.to, j.dh, j.yaw);
    this.stats.jumps++;
  }

  /** 그 자리에서 쉬는 자세(앉기·식빵)를 한다 (할 수 없는 자리면 false) */
  sitDown(kind: RestKind = 'sit'): boolean {
    if (this.sit) return false;
    // 식빵은 앞발을 제자리에 둔 채 몸부터 낮추므로, 뒤처진 앞발이 제자리를 딛고 나서 시작한다
    if (kind === 'loaf' && this.legs.some((l) => l.front && this.lagBehind(l) > 0.1)) return false;
    if (!SitAction.canSit(this, kind)) {
      if (kind === 'sit') this.scoot();
      return false;
    }
    this.scoots = 0;
    this.alignYaw = null;
    this.shuffleTo = null;
    this.pendingJump = null;
    this.speed = 0;
    this.yawRate = 0;
    this.pivotRate = 0;
    this.pivoting = false;
    this.freq = 0;
    for (const leg of this.legs) leg.free = false;
    this.tailRestSide = Math.random() < 0.5 ? 1 : -1;
    this.sit = new SitAction(this, kind);
    this.sitBends = [{ t: 0, bend: this.rearBend }];
    return true;
  }

  /** 앉을 자리를 만들려고 앞으로 나간 횟수 (새로 부르거나 앉으면 0) */
  private scoots = 0;

  /** 뒤가 모서리라 엉덩이를 내릴 자리가 모자라면 몇 cm 앞으로 나간다 (그대로 두면 앉지도 가지도 못하고 서 있는다) */
  private scoot() {
    if (this.scoots >= 3 || this.isWalking || this.jump || this.unbending || !this.legs.every((l) => l.planted)) return;
    if (SitAction.roomToSit(this)) return;
    const tries = this.scoots + 1;
    const fwd = forwardFromYaw(this.yaw, new THREE.Vector3());
    for (let d = 0.02; d < 0.255; d += 0.01) {
      // 걸음은 목적지 2cm 앞에서 멈출 수 있어 그만큼 더 나가도 되는 곳만 고른다
      if (!SitAction.roomToSit(this, d, this.scoots) || !SitAction.roomToSit(this, d + 0.02, this.scoots)) continue;
      const goal = this.chest.clone().addScaledVector(fwd, d + 0.02);
      goal.y = this.room.heightAt(goal.x, goal.z);
      if (!this.setGoal(goal)) continue;
      this.scoots = tries;
      // 휜 채 섰던 몸이라 발들이 앞뒤로 벌어져 있다 → 저마다 제 차례가 올 때까지 뒤로 뻗을 여유가 가장 많이 남는 발부터 든다
      // 앞발은 가슴에서 14.5cm, 뒷발은 38cm 뒤까지 닿고, 한 주기에 약 20cm 나아간다
      const room = this.legs.map((l) => (l.front ? 0.145 : 0.38) + (l.pos.x - this.chest.x) * fwd.x + (l.pos.z - this.chest.z) * fwd.z);
      const turn = (l: Leg) => frac(l.phaseOffset + this.legDuty(l));
      const spare = (l: Leg) => Math.min(...this.legs.map((o, i) => room[i] - 0.2 * frac(turn(o) - turn(l) + 1e-6)));
      const lead = this.legs.reduce((a, b) => (spare(b) > spare(a) ? b : a));
      this.phase = turn(lead);
      lead.cycleDone = false; // 멈추기 전에 딛은 표시가 남아 있으면 이번 차례를 거른다
      this.strideJitter = 0.55; // 휜 채 섰던 발들이 앞뒤로 벌어져 있어, 첫 걸음을 짧게 떼야 뒤에 남은 발이 다 펴지기 전에 들린다
      return;
    }
  }

  /** 앉은 채로 다른 쉬는 자세로 바로 옮긴다 (앉기 ↔ 식빵). 옮길 수 없으면 false */
  shiftRest(kind: 'sit' | 'loaf'): boolean {
    const from = this.sit;
    if (!from || from.phase !== 'hold' || from.kind === kind || from.kind === 'curl') return false;
    // 식빵은 지금 가슴이 아니라 옮겨 갈 가슴 자리로 따진다
    const chest = this.chest.clone();
    if (kind === 'loaf') SitAction.shiftSpot(this, new THREE.Vector3(), chest);
    if (!SitAction.canSit(this, kind, chest)) return false;
    this.sit = new SitAction(this, kind, from);
    return true;
  }

  /** 앉아 있으면 일어선다 */
  standUp() {
    this.sit?.stand();
  }

  /** 멈춰 서서 엉덩이 쪽 휨을 푸는 빠르기 (rad/s). 자세를 마친 뒤엔 0 에서 서서히 빨라진다 */
  private loosenRate = 1;
  /** 앉는 동안 때마다의 엉덩이 쪽 휨 (앉다가 말면 거꾸로 따라간다) */
  private sitBends: { t: number; bend: number }[] = [];

  /** 걸을 때 몸이 흔들리는 정도 0~1. full = 다 흔들리는 빠르기 (m/s) */
  private gait(full: number) {
    return this.jump || this.freq === 0 ? 0 : clamp01(this.speed / full) * smoothstep(this.gaitIn);
  }

  private endSit() {
    const goal = this.sit!.pendingGoal;
    const flow = this.sit!.flow;
    const last = this.sit!.lastFront;
    const undone = this.sit!.undone;
    const ahead = this.sit!.ahead;
    this.sit = null;
    this.loosenRate = 0;
    this.bodyOverride = null;
    this.archOverride = null;
    this.poseHind = null;
    this.poseFront = null;
    this.bodyRoll = 0;
    this.sleepy = 0;
    this.tailRest = 0;
    this.hf.reset(this.frontY);
    this.hr.reset(this.rearY);
    this.resetTrail();
    this.hasPrev = false;
    this.groundF = this.groundR = NaN;
    for (const leg of this.legs) {
      leg.planted = true;
      leg.cycleDone = false;
      leg.u = 0;
    }
    if (goal && this.setGoal(goal) && flow > 0) {
      // 일어서던 빠르기로 그대로 걸어 나간다. 먼저 디뎠던 앞발부터 든다
      this.speed = flow;
      this.gaitIn = 0;
      // 첫 주기는 흔들림 없이 (디딤이 길어지면 뒷다리가 다 펴져 몸이 멈칫한다)
      // 앉다가 말았으면 뒷발이 멈춰 섰던 자리에 5cm쯤 더 뒤처져 있으니 첫 걸음을 짧고 빠르게 뗀다
      // 때를 늘려 다 선 자리보다 더 나아갔을 때도 그만큼 줄인다
      this.strideJitter = undone ? 0.75 : 1 - 0.25 * clamp01(ahead / 0.02);
      this.dutyJitter = 0;
      const lead = this.legs[last === 'RF' ? 0 : 1];
      this.phase = frac(lead.phaseOffset + this.legDuty(lead));
    }
  }

  private endJump() {
    this.jump = null;
    this.bodyOverride = null;
    this.archOverride = null;
    this.jumpHeel = null;
    this.hf.reset(this.frontY);
    this.hr.reset(this.rearY);
    this.resetTrail();
    this.hasPrev = false;
    this.stepUp = this.stepHold = this.rearHold = null;
    this.gatedT = 0;
    this.bodyShort = 0;
    for (const leg of this.legs) {
      leg.planted = true;
      leg.cycleDone = false;
      leg.u = 0;
    }
    this.nextSegment();
  }

  // ────────────────────────────────────────────────────────────── 매 프레임

  update(dt: number) {
    this.time += dt;
    this.lastDt = dt;
    if (this.jump) {
      this.jump.update(dt);
    } else if (this.sit) {
      this.sit.update(dt);
      this.speed = 0;
    } else {
      this.updateController(dt);
      this.updateGait(dt);
    }
    this.solveBody(dt);
    // 점프 전(재기·웅크림)에 몸이 돌아 들어오는 동안에도 디딘 발이 발바닥을 축으로 몸을 따라 돈다.
    // (걸을 때만 따라 돌아서, 엉덩이가 돌아 들어오면 뒷발바닥이 엉덩이와 73~85° 비틀려 어색했다)
    if (this.jump && (this.jump.phase === 'aim' || this.jump.phase === 'crouch')) {
      for (const leg of this.legs) {
        if (leg.planted) leg.plantYaw = wrapAngle(leg.plantYaw + clamp(this.pawTwist(leg), -2.5 * dt, 2.5 * dt));
      }
    }
    this.solveLegs(dt);
    this.applyWalkClip(dt);
    this.solveHead(dt);
    this.updateProbes();
    this.solveTail(dt);
    if (this.correctionsOn) this.applyCorrections();
    this.updateEyes(dt);
    if (this.jump) {
      this.stats.jumpFrames++;
      if (this.jump.done) this.endJump();
    } else {
      this.measure();
      if (this.sit?.phase === 'done') this.endSit();
    }
  }

  // ── 몸 아랫면 탐침 ─────────────────────────────────────────────

  /** 탐침 점들의 월드 위치 (매 프레임 자세를 다 정한 뒤) */
  readonly probes = BODY_PROBES.map((d) => ({ ...d, p: new THREE.Vector3() }));

  private updateProbes() {
    for (const pr of this.probes) {
      const bone = this.skel.bone(pr.bone);
      const y = pr.rel ? pr.y * this.skel.len(pr.bone) : pr.y;
      pr.p.set(0, y, pr.z).applyMatrix4(bone.matrixWorld);
    }
  }

  /** 탐침 p 를 수평으로 (dx,dz) 옮겼을 때 지형 속으로 들어가는 깊이 (방 밖 = 벽) */
  private probeDepth(p: THREE.Vector3, dx: number, dz: number) {
    return this.room.heightAt(p.x + dx, p.z + dz) + BODY_CLEAR - p.y;
  }

  /**
   * 앞으로 얼마나 더 나가도 몸(배·가슴·목·머리)이 지형에 박히지 않는지 (m, 최대 look).
   * 지금 이미 조금 걸쳐 있는 탐침은 '더 나빠지지만 않으면' 통과 (갇히지 않게).
   * 막는 게 오를 수 있는 단(계단·상자)이면 그 모서리 정보를 남긴다 → 앞발이 먼저 올라간다.
   */
  private freeAhead(look: number) {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    this.stepUp = null;
    const h0 = this.room.heightAt(this.chest.x, this.chest.z);
    for (let d = 0.005; d <= look + 1e-6; d += 0.005) {
      for (const pr of this.probes) {
        const now = Math.max(0, this.probeDepth(pr.p, 0, 0));
        if (this.probeDepth(pr.p, fx * d, fz * d) > now + 0.002) {
          const hb = this.room.heightAt(pr.p.x + fx * d, pr.p.z + fz * d);
          // 머리는 오를 수 있는 낮은 단이면 고개를 들어 넘긴다 (몸을 세우지 않는다). 벽·높은 가구면 멈춘다
          if (pr.part === 'head' && hb <= h0 + 0.19) continue;
          if (hb > h0 + 0.03 && hb <= h0 + this.nav.maxUp + 0.005) {
            this.stepUp = { h: hb, x: pr.p.x + fx * d, z: pr.p.z + fz * d };
            this.stepHold = this.stepUp;
          }
          return d - 0.005;
        }
      }
    }
    return look;
  }

  /** 제자리 회전: (cx,cz) 축으로 a 만큼 돌면 가슴·머리 쪽 몸이 가구·벽에 더 박히는지 (머리는 따로 피하므로 여유를 둔다) */
  private probesHitWhenTurned(cx: number, cz: number, a: number) {
    for (const pr of this.probes) {
      if (pr.part === 'rear') continue;
      _w.copy(pr.p);
      rotateAround(_w, _u.set(cx, 0, cz), a * 3); // 몇 프레임 앞을 본다
      const now = Math.max(0, this.probeDepth(pr.p, 0, 0));
      const tol = pr.part === 'head' ? 0.03 : 0.002;
      if (this.probeDepth(_w, 0, 0) > now + tol) return true;
    }
    return false;
  }

  /** 앞을 막은 오를 수 있는 단 (앞발을 먼저 올린다) */
  private stepUp: { h: number; x: number; z: number } | null = null;
  /** 제자리에서 돌다가 더 돌지 못하고 있는 시간 (초) */
  private pivotJam = 0;
  /** 몸이 막혀 멈춰 있는 시간 */
  private gatedT = 0;
  /** 막히기 시작했을 때 길에서의 위치 (m) */
  private gatedS = 0;
  /** 배 가운데가 지형에 닿지 않으려면 더 올라가야 하는 높이 (등을 둥글게 하는 데 씀) */
  private clearNeedMid = 0;
  /** 모서리를 넘기에 발이 몸을 덜 올려 주는 만큼 (> 0 이면 발이 따라올 때까지 앞으로 가지 않는다) */
  private bodyShort = 0;
  /** 앞발을 올려 둔 단: 어깨가 그 위로 넘어갈 때까지 앞발은 계속 단 위를 딛는다 (다시 내려딛지 않게) */
  private stepHold: { h: number; x: number; z: number } | null = null;

  /** 뒷발을 올려 둘 단: 엉덩이가 모서리를 넘기엔 낮은데 뒷발이 아직 아래 있을 때. 두 뒷발이 다 올라가면 끝 */
  private rearHold: { h: number } | null = null;

  /** 거들 앞쪽(±34°) reach 안에서 발 높이 hLow 보다 한 단(3cm ~ maxUp) 높은 면 */
  private findStepAhead(g: THREE.Vector3, yaw: number, hLow: number, reach: number) {
    for (const ang of STEP_SEARCH_ANGLES) {
      const fx = Math.sin(yaw + ang);
      const fz = Math.cos(yaw + ang);
      for (let d = 0; d <= reach; d += 0.01) {
        const h = this.room.heightAt(g.x + fx * d, g.z + fz * d);
        if (h > hLow + 0.03 && h <= hLow + this.nav.maxUp + 0.005) return { h };
        if (h > hLow + this.nav.maxUp + 0.005) break;
      }
    }
    return null;
  }

  /**
   * 발을 단 위로: 모서리에서 3.5cm 안쪽. 앞발은 어깨에서 17cm, 뒷발은 엉덩이에서 14cm 까지 (넘으면 null).
   * 정면만 보지 않고 좌우 ±34° 까지 훑어 가장 가까운 곳 — 계단에 비스듬히 다가갈 때도 발을 올릴 수 있게
   */
  private stepUpTarget(leg: Leg, su: { h: number }, out: THREE.Vector3): THREE.Vector3 | null {
    const g = leg.front ? this.frontGirdle : this.rearGirdle;
    const yaw = leg.front ? this.yaw : this.hipYaw;
    const reach = (leg.front ? 0.17 : 0.14) * this.legScale;
    const tr = (leg.front ? TRACK.front : TRACK.hind) * -leg.side;
    const x0 = g.x - Math.cos(yaw) * tr;
    const z0 = g.z + Math.sin(yaw) * tr;
    let bestD = Infinity;
    let bfx = 0;
    let bfz = 0;
    for (const ang of STEP_SEARCH_ANGLES) {
      const fx = Math.sin(yaw + ang);
      const fz = Math.cos(yaw + ang);
      for (let d = 0; d <= reach && d + Math.abs(ang) * 0.03 < bestD; d += 0.01) {
        if (Math.abs(this.room.heightAt(x0 + fx * d, z0 + fz * d) - su.h) > 0.005) continue;
        bestD = d + Math.abs(ang) * 0.03; // 옆으로 틀수록 조금 손해 (발이 엇갈리지 않게 정면 우선)
        [bfx, bfz] = [fx, fz];
        break;
      }
    }
    if (bestD === Infinity) return null;
    // 고른 방향으로 모서리까지 거리를 5mm 단위로 다시 재고, 모서리에서 3.5cm 안쪽을 딛는다
    let dd = 0;
    while (dd <= reach && Math.abs(this.room.heightAt(x0 + bfx * dd, z0 + bfz * dd) - su.h) > 0.005) dd += 0.005;
    dd += 0.035;
    if (dd > reach) return null;
    this.room.safeFoothold(x0 + bfx * dd, z0 + bfz * dd, bfx, bfz, out, (h) => Math.abs(h - su.h) < 0.005);
    if (Math.abs(out.y - su.h) > 0.005) return null;
    out.y += PAW_H;
    return out;
  }

  /** 몸 아랫면이 지형에 닿지 않으려면 앞(가슴)·뒤(엉덩이) 높이가 지금보다 얼마나 더 높아야 하나 (ahead m 앞을 미리 본다) */
  private clearanceNeed(ahead: number) {
    const fx = Math.sin(this.yaw) * ahead;
    const fz = Math.cos(this.yaw) * ahead;
    let front = 0;
    let rear = 0;
    let mid = 0;
    this.pushF.set(0, 0, 0);
    this.pushR.set(0, 0, 0);
    for (const pr of this.probes) {
      if (pr.part === 'head') continue; // 머리는 고개로 피한다 (solveHead)
      // 지금 이미 닿아 있으면: 윗면 바로 아래면 위로(몸을 올림), 옆면에 닿았으면 그 면 바깥쪽으로 옆으로 민다
      let need = 0;
      const d = this.room.escape(pr.p.x, pr.p.y - BODY_CLEAR, pr.p.z, _w);
      if (d > 0 && d < 0.25) {
        if (_w.y > 0.5) need = d;
        else {
          const k = Math.min(d + 0.002, 0.01); // 한 프레임에 1cm 까지
          if (pr.part !== 'rear') this.pushF.addScaledVector(_w, pr.part === 'mid' ? k * 0.5 : k);
          if (pr.part !== 'front') this.pushR.addScaledVector(_w, pr.part === 'mid' ? k * 0.5 : k);
        }
      }
      // 앞으로 나가면 닿을 단(계단 앞면 등)은 몸을 올려 넘는다 (앞발이 올라가면 가슴이 들린다)
      need = Math.max(need, this.probeDepth(pr.p, fx, fz) - Math.max(0, this.probeDepth(pr.p, 0, 0)));
      if (need <= 0 || need > 0.25) continue; // 벽·높은 가구(오를 수 없는 것)는 높이로 해결하지 않는다
      if (pr.part === 'front') front = Math.max(front, need);
      else if (pr.part === 'rear') rear = Math.max(rear, need / Math.max(0.5, 1 - pr.s));
      else mid = Math.max(mid, need);
    }
    // 옆으로 미는 양은 각 축마다 가장 큰 것만 (여러 탐침이 같은 면에 닿아도 겹쳐 밀지 않게)
    for (const v of [this.pushF, this.pushR]) {
      v.x = clamp(v.x, -0.01, 0.01);
      v.z = clamp(v.z, -0.01, 0.01);
      v.y = 0;
    }
    return { front, rear, mid };
  }

  /** 몸통 옆면이 가구·벽에 닿았을 때 가슴/엉덩이를 그 면 바깥쪽으로 미는 양 (다음 프레임에 적용) */
  private readonly pushF = new THREE.Vector3();
  private readonly pushR = new THREE.Vector3();

  // ── 1. 이동 제어 ───────────────────────────────────────────────

  private updateController(dt: number) {
    let targetSpeed = 0;
    let rateCmd = 0;
    let pivotCmd = 0;
    if (this.path) {
      // 유턴 중에는 멀리(50cm 앞)를 본다: 가까운 점을 보면 원을 다 돌고도 원래 길 위로 돌아가려고 더 돈다(S자)
      const r = this.followPath(this.uturn || this.fold ? 0.5 : 0);
      let err = this.turnError(r.yaw);
      // 크게 돌아야 하고 돌고 나서 걸어 나갈 자리가 있으면 몸 가운데를 축으로 돈다 (startFold).
      // 목표가 몸 바로 옆이라 그렇게 못 하면 멈추지 않고 앞으로 걸으며 작은 원을 그려 유턴한다 (가슴이 원을 그리고 골반이 자취를 따라와 몸이 U자로 접힌다).
      // 원은 양쪽 방향 × 반지름 10 → 7.5 → 6cm 로 찾아보고, 그릴 자리가 없거나 모두 목적지를 품으면 제자리에서 돈다.
      const bigTurn = Math.abs(err) > 0.9;
      if (bigTurn && !this.pivoting && !this.uturn && !this.fold && !this.startFold(err)) {
        this.uturn = this.chooseUturn(err);
        if (!this.uturn) this.pivoting = true;
      }
      if (this.fold) err = this.fold.left;
      const turnSide = this.uturn?.side;
      if (turnSide && Math.sign(err) !== turnSide && Math.abs(err) > 0.6) err += turnSide * Math.PI * 2; // 정한 쪽으로 계속
      if ((this.uturn || this.fold || this.pivoting) && Math.abs(err) < TURN_DONE) {
        // 다 돌았다: 지금 자리에서 길을 다시 잡는다 (원래 길로 되돌아가려고 S자를 그리지 않게)
        this.uturn = null;
        this.fold = null;
        this.pivoting = false;
        this.replanWalk();
      }
      let v = r.terrain > 0.035 ? CAREFUL_SPEED : CRUISE_SPEED;
      if (this.pivoting) {
        v = 0.025;
        pivotCmd = clamp(err * 2.2, -1.2, 1.2);
      } else {
        v *= clamp(1.25 - Math.abs(err) / 1.4, 0.3, 1);
        const R = this.uturn ? this.uturn.R : UTURN_RADIUS;
        if (this.uturn) v = GAIT.uturnRate * R; // 회전 빠르기는 같게 — 작은 원일수록 천천히 걷는다
        if (this.fold) v = GAIT.foldSpeed;
        // 돌 수 있는 빠르기 = 속도 / 반지름 (멈춰서 돌지 않는다)
        const maxRate = this.fold ? GAIT.foldRate : Math.max(0.35, this.speed / R);
        rateCmd = clamp(err * 4.5, -maxRate, maxRate);
      }
      // 다리가 버거우면(발이 안 닿으면) 천천히 — 발이 따라올 시간을 준다
      let strain = clamp(1 - (this.stats.curIkErr - 0.01) / 0.03, 0.25, 1);
      // 앞뒤 높이 차가 한 계단(≈15cm)을 넘으면 앞을 늦춰 뒷발이 따라오게 한다
      strain = Math.min(strain, clamp(1 - (Math.abs(this.frontY - this.rearY) - 0.15) / 0.08, 0.25, 1));
      if (!this.pivoting) v = Math.max(v * strain, 0.05); // 아무리 늦춰도 기어가듯은 움직인다 (멈추면 포기로 판정됨)
      if (!this.fold) v = Math.min(v, Math.sqrt(2 * 0.5 * Math.max(0, r.remaining - 0.01)));
      targetSpeed = v;
      const last = this.planIdx === this.plan!.length - 1;
      // 이미 몇 cm 앞인데 크게 돌아야 하면 그대로 선다 (도느라 오히려 멀어진다)
      const here = last && bigTurn && !this.fold && r.endDist < HERE;
      // 바로 뒤 가까운 곳은 몸 밑이라 끝까지 돌지 못할 때가 있다. 그대로 두면 조금씩 걸어 멀어지므로 거기서 멈춘다
      const jammed = last && this.pivoting && Math.abs(this.pivotRate) < 0.15 && r.endDist < 0.15;
      this.pivotJam = jammed ? this.pivotJam + dt : 0;
      const turning = this.pivoting && Math.abs(this.pivotRate) > 0.15;
      this.stuckTimer = this.speed < 0.02 && !turning ? this.stuckTimer + dt : 0;
      if (this.stuckTimer > 3 || this.pivotBlocked > 2) {
        this.pivotBlocked = 0;
        // 포기: 남은 계획도 버린다
        this.plan = null;
        this.pivoting = false;
        this.nextSegment();
      } else if (here || this.pivotJam > PIVOT_JAM || (!this.fold && ((r.remaining < 0.02 && this.speed < 0.04) || r.endDist < 0.02 || (this.gatedT > 0.4 && !this.stepUp && r.remaining < 0.15)))) {
        // (끝 몇 cm 앞에서 몸이 막혀 멈췄으면 — 벽·가구 앞 — 거기서 도착으로 친다. 점프 구간이 이어지면 거기서 뛴다)
        this.pivoting = false;
        this.nextSegment();
      }
    } else if (this.alignYaw !== null) {
      // 점프 방향으로 제자리 회전 → 발 정리 → 점프
      this.alignTimer += dt;
      let err = this.turnError(this.alignYaw);
      // 크게(115° 넘게) 돌아야 하면 몸의 휨이 풀리는 쪽으로 돈다. 걸어오던 회전 방향을 이어 가면 몸이 더 휘어
      // 좁은 가구 위에선 엉덩이가 따라 돌 자리가 없어 중간에 막혔다 (스툴 → 책상: 125° 어긋난 채로 뛰었다)
      if (Math.abs(err) > 2.0) {
        const bendNow = wrapAngle(this.yaw - this.chordYaw);
        const other = err - Math.sign(err) * Math.PI * 2;
        if (Math.abs(bendNow + other) < Math.abs(bendNow + err)) err = other;
      }
      // 낮은 점프(20cm 미만)는 대충 맞으면 바로 툭 뛴다 — 오래 재고 발을 정리하면 무거워 보인다
      const lowJ = !!this.pendingJump && Math.abs(this.pendingJump.dh) < 0.2;
      const tol = lowJ ? 0.15 : 0.05;
      if (Math.abs(err) > tol) pivotCmd = clamp(err * 2.5, -1.2, 1.2);
      // 발이 다 디뎌 있으면 된다. (예전엔 중립 자리 2cm 안까지 요구 — 방향을 맞추는 동안 발은 계속 제자리걸음을 해서
      //  한 번도 만족하지 못하고 늘 3초 제한까지 꼼지락거렸다. 남은 발 정리는 점프가 시작하며 한다)
      const settled = this.legs.every((l) => l.planted);
      const bend = Math.abs(wrapAngle(this.yaw - this.chordYaw));
      const bodyStraight = bend < (lowJ ? 0.3 : 0.15); // 하체까지 거의 따라왔는지 (남은 건 점프가 시작하며 편다)
      // 좁은 곳(스툴 위)에선 엉덩이가 돌 자리가 없어 더 펴지지 않는다 → 0.5초 동안 나아지지 않으면 그대로 뛴다
      if (bend < this.alignBendMin - 0.005) {
        this.alignBendMin = bend;
        this.alignStall = 0;
      } else this.alignStall += dt;
      const aligned = Math.abs(err) <= tol && Math.abs(this.pivotRate) < 0.05 && !this.shuffleTo;
      // 돌 자리가 없어 회전이 막혔으면(0.5초 동안 3° 도 못 돎) 더 기다리지 않는다 — 남은 방향은 점프가 시작하며
      // 엉덩이를 돌려 넣고 뒷발을 여러 걸음 디뎌 맞춘다 (예전엔 3초 제한까지 제자리에 서 있었다)
      if (Math.abs(wrapAngle(this.yaw - this.alignLastYaw)) > 0.05 || this.shuffleTo) {
        this.alignLastYaw = this.yaw;
        this.alignNoTurn = 0;
      } else this.alignNoTurn += dt;
      const blocked = this.alignNoTurn > 0.5 && Math.abs(err) > tol && settled;
      if ((aligned && (settled || lowJ) && (bodyStraight || this.alignStall > 0.5)) || blocked || this.alignTimer > (lowJ ? 1.2 : 3)) {
        this.startJump();
        return;
      }
    }
    // 서서 몸을 펴는데 엉덩이가 돌 자리가 없으면 앞몸이 그쪽으로 돌아온다
    if (this.hipsStuck) {
      const over = this.unbendRate();
      if (over !== 0) pivotCmd = -Math.sign(over) * Math.min(0.9, Math.abs(over));
      else this.hipsStuck = false;
    }
    // 척추가 너무 휘면 더 돌지 않고 몸이 따라오길 기다린다
    const bendNow = wrapAngle(this.yaw - this.chordYaw);
    if ((bendNow > MAX_BEND * 0.85 && rateCmd > 0) || (bendNow < -MAX_BEND * 0.85 && rateCmd < 0)) rateCmd = 0;
    if ((bendNow > MAX_BEND * 0.85 && pivotCmd > 0) || (bendNow < -MAX_BEND * 0.85 && pivotCmd < 0)) pivotCmd = 0;
    this.yawRate = lerp(this.yawRate, rateCmd, damp(this.fold ? FOLD_EASE : 10, dt));
    this.pivotRate = lerp(this.pivotRate, pivotCmd, damp(6, dt));
    // 출발: 첫발이 떠날 때까지(최대 0.6초) 몸은 거의 나가지 않는다 — 예전엔 발을 떼기도 전에 몸이 먼저 미끄러져 나갔다
    if (this.startGateOn) {
      this.startGateT += dt;
      if (this.legs.some((l) => !l.planted) || this.startGateT > 0.6 || !this.path) this.startGateOn = false;
      else targetSpeed = Math.min(targetSpeed, 0.03);
    }
    this.speedCmd = targetSpeed;
    this.gaitIn = Math.min(1, this.gaitIn + dt / 0.4);
    const acc = targetSpeed > this.speed ? 0.45 : 1.2; // 0.6 → 0.45: 최고 속도까지 두 걸음쯤 걸린다
    this.speed += clamp(targetSpeed - this.speed, -acc * dt, acc * dt);

    // 디딘 다리가 뒤로 거의 다 펴졌으면 그 발이 떨어질 때까지 몸을 늦춘다 (발이 끌리지 않게).
    // 0.05 아래로는 늦추지 않는다 — 제자리 회전으로 바뀌며 휜 허리가 풀려 어깨가 밀린다
    let stretch = 0;
    for (const leg of this.legs) if (leg.planted && this.isBehind(leg)) stretch = Math.max(stretch, this.legExtension(leg));
    const slow = smoothstep((stretch - 0.95) / 0.05);
    this.speed = Math.max(this.speed - 3 * dt, Math.min(this.speed, lerp(0.7, 0.08, slow)));

    // 안전장치: 바로 앞이 벽이거나 내려갈 수 없는 낭떠러지면 멈춘다
    const fwd = forwardFromYaw(this.yaw, _f);
    const hHere = this.room.heightAt(this.chest.x, this.chest.z);
    const hAhead = this.room.heightAt(this.chest.x + fwd.x * 0.06, this.chest.z + fwd.z * 0.06);
    if (Math.abs(hAhead - hHere) > 0.2) this.speed = 0;
    // 몸이 먼저: 앞으로 나가면 배·가슴·머리가 지형에 박히면 그 앞에서 천천히 멈춘다.
    // 오를 수 있는 단이 막은 거라면 앞발이 먼저 단 위로 올라가고(footTarget), 그러면 가슴이 들려 길이 열린다
    // 어깨가 단 위로 넘어갔거나, 길이 끝났거나, 단에서 멀어졌으면 '앞발 먼저 올리기'를 끝낸다
    const sh = this.stepHold;
    if (sh && (!this.path || this.room.heightAt(this.frontGirdle.x, this.frontGirdle.z) >= sh.h - 0.005 || Math.hypot(sh.x - this.chest.x, sh.z - this.chest.z) > 0.25)) {
      this.stepHold = null;
    }
    if (targetSpeed > 0 && !this.pivoting) {
      let free = this.freeAhead(0.06);
      if (this.bodyShort > 0.004) free = Math.min(free, 0.003 + Math.max(0, 0.02 - this.bodyShort)); // 발이 몸을 올려 줄 때까지
      this.speed = Math.min(this.speed, Math.sqrt(2 * 1.5 * Math.max(0, free - 0.003)));
      // 막혔다고 나와도 길을 3cm 넘게 나아갔으면 막힌 게 아니다
      if (this.gatedT === 0 || this.pathS - this.gatedS > 0.03) {
        this.gatedT = 0;
        this.gatedS = this.pathS;
      }
      this.gatedT = free < 0.02 ? this.gatedT + dt : 0;
    } else {
      this.stepUp = null;
      this.gatedT = 0;
    }

    _pc.copy(this.chest);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);
    if (!this.path) this.fold = null;
    if (this.fold) {
      this.fold.c.add(this.pushR);
      this.turnFold(this.fold, this.yaw, this.yawRate, this.speed, dt, this.chest);
    }
    else this.chest.addScaledVector(forwardFromYaw(this.yaw, _f), this.speed * dt);
    this.chest.add(this.pushF); // 가슴 옆면이 벽·가구에 닿았으면 그 면 바깥쪽으로
    // 점프 전 옆걸음: 초당 10cm 로 도약 자리까지 (같은 면 위로만). 발은 중립 자리에서 벗어나면 따라 디딘다
    if (this.shuffleTo && this.alignYaw !== null) {
      const dx = this.shuffleTo.x - this.chest.x;
      const dz = this.shuffleTo.z - this.chest.z;
      const d = Math.hypot(dx, dz);
      const h = this.room.heightAt(this.chest.x, this.chest.z);
      const st = Math.min(d, 0.1 * dt);
      const nx = this.chest.x + (dx / (d || 1)) * st;
      const nz = this.chest.z + (dz / (d || 1)) * st;
      if (d < 0.01 || Math.abs(this.room.heightAt(nx, nz) - h) > 0.005) this.shuffleTo = null;
      else this.chest.set(nx, this.chest.y, nz);
    }

    // 제자리 회전: 축은 몸 가운데(좁은 스툴 위에서도 발이 밖으로 안 나가게).
    // 상체(가슴)는 다 돌고 하체(골반)는 35%만 돈 뒤, 척추가 휜 만큼 뒤따라 돈다 → 상체가 먼저 움직인다
    let turned = false;
    const mid = _mid.set((this.chest.x + this.pelvis.x) / 2, 0, (this.chest.z + this.pelvis.z) / 2);
    let rearTurn = 0;
    if (Math.abs(this.pivotRate) > 1e-4) {
      const a = this.pivotRate * dt;
      // 가슴이 지금 딛고 있는 면 밖(가구 속, 모서리 밖)으로 돌아 나가지 않게: 몸 가운데 → 가슴 쪽 → 제자리 순으로 축을 바꿔 본다
      // 돌고 나서 골반이 (몸통 길이를 맞추며) 놓일 자리까지 미리 보고, 둘 다 면 위일 때만 돈다.
      // 축 후보: 몸 가운데 → 가슴 쪽 → 가슴 → 골반. 어느 것도 안 되면 이번엔 돌지 않는다
      const hc = this.room.heightAt(this.chest.x, this.chest.z);
      const hp = this.room.heightAt(this.pelvis.x, this.pelvis.z);
      const dist = Math.hypot(this.chest.x - this.pelvis.x, this.chest.z - this.pelvis.z);
      let rotated = false;
      // 1차: 주변 5cm 까지 같은 면(엄격) / 2차: 그 점만 같은 면(느슨 — 벽에 붙은 구석에서 갇히지 않게)
      for (const strict of [true, false]) {
        const on = (x: number, z: number, h: number) =>
          strict ? this.surfaceOk(x, z, h) : Math.abs(this.room.heightAt(x, z) - h) < 0.01;
        // 축: 가슴 → 가슴 쪽 → 몸 가운데 → 골반. 가슴을 축으로 돌면 앞발은 제자리에서 방향만 바꾸고(발이 엇갈리지 않음)
        // 몸이 C자로 휜 뒤 엉덩이가 따라 돈다 — 좁은 곳에서 고양이가 도는 모습
        for (const k of [1, 0.5, 0, -1]) {
          const cx = lerp(mid.x, this.chest.x, k);
          const cz = lerp(mid.z, this.chest.z, k);
          _t.copy(this.chest);
          rotateAround(_t, _u.set(cx, 0, cz), a);
          _dp.subVectors(this.pelvis, _t).setY(0);
          const dl = _dp.length() || 1;
          const px = _t.x + (_dp.x / dl) * dist;
          const pz = _t.z + (_dp.z / dl) * dist;
          if (on(_t.x, _t.z, hc) && (on(px, pz, hp) || on(px, pz, hc)) && !this.probesHitWhenTurned(cx, cz, a)) {
            this.chest.copy(_t);
            rotated = true;
            break;
          }
        }
        if (rotated) break;
      }
      if (rotated) {
        rearTurn += a * 0.1;
        this.yaw = wrapAngle(this.yaw + a);
        turned = true;
        this.pivotBlocked = 0;
      } else if (Math.abs(this.pivotRate) > 0.15) {
        this.pivotBlocked += dt; // 돌 자리가 없어 계속 막히면 '막힘'으로 보고 다른 길을 찾게 한다
      }
    }
    // 상체와 하체는 따로 움직이고 척추는 잇기만 한다: 편한 만큼(약 26°) 휜 건 그대로 두고,
    // 그보다 더 휘었을 때만 넘친 만큼 하체가 따라 돈다 (멈춘 뒤 일부러 허리를 펴지 않음). 점프 직전만 곧게 정렬.
    const lag = wrapAngle(this.yaw - this.chordYaw);
    const excess = Math.sign(lag) * Math.max(0, Math.abs(lag) - this.bendComfort());
    if (this.speed < 0.05 && !this.fold && Math.abs(excess) > 0.01) {
      rearTurn += clamp(excess * 2.5 * dt, -0.03, 0.03);
      turned = true;
    }
    // 엉덩이는 뒷발이 걸음을 옮길 때만 돈다 (발이 바닥에 붙은 채로 엉덩이가 미끄러지듯 쓸려 가지 않게).
    // 뒷발 하나가 떠 있으면 그 걸음 동안 몰아서 돈다
    const hindSwing = (this.legs[2].planted ? 0 : 1) + (this.legs[3].planted ? 0 : 1);
    rearTurn *= hindSwing > 0 ? 2.2 : 0;
    // 엉덩이가 너무 빨리 쓸려 돌면 디딘 뒷발이 비틀려 좌우가 엇갈린다 → 뒷발이 따라 디딜 수 있는 빠르기(초당 약 57°)까지만
    rearTurn = clamp(rearTurn, -1.0 * dt, 1.0 * dt);
    if (rearTurn !== 0) {
      // 골반도 지금 면 밖으로 돌아 나가지 않을 때만 (스툴 위에서 엉덩이가 뒤로 빠지지 않게)
      _t.copy(this.pelvis);
      rotateAround(_t, mid, rearTurn);
      // 지금 골반이 있는 면, 또는 가슴이 있는 면(밖으로 빠졌던 엉덩이를 되돌리는 경우)이면 허용
      const hp = this.room.heightAt(this.pelvis.x, this.pelvis.z);
      const hc = this.room.heightAt(this.chest.x, this.chest.z);
      const free = this.surfaceOk(_t.x, _t.z, hp) || this.surfaceOk(_t.x, _t.z, hc);
      if (free) this.pelvis.copy(_t);
      this.hipsStuck = !free;
    }
    if (this.fold) this.layFoldTrail(this.fold, this.trail);
    else if (turned) this.resetTrail();
    else this.pushTrail();

    // 골반은 가슴이 지나간 자리를 그대로 따라온다 → 뒷발이 앞발 자국을 밟는다
    const dyMax = this.chordRest * 0.9;
    const dy = clamp(this.frontY - this.rearY, -dyMax, dyMax);
    // dh 는 자취를 '따라 잰' 길이 — 척추는 휘어도 길이가 그대로라, 접히면 양 끝이 저절로 가까워진다
    let dh = Math.sqrt(Math.max(0.01, this.chordRest * this.chordRest - dy * dy));
    // 뒷발이 바닥을 밀 때(디딤 후반) 엉덩이가 조금 더 나아간다 → 끌려가지 않고 밀고 가는 박자
    const sp = this.gait(0.25);
    dh -= 0.007 * sp * Math.cos(4 * Math.PI * (this.phase - this.duty * 0.8));
    _pp.copy(this.pelvis);
    if (!this.pelvisFromTrail(dh)) {
      _d.subVectors(this.chest, this.pelvis).setY(0);
      const len = _d.length();
      if (len > 1e-6) this.pelvis.copy(this.chest).addScaledVector(_d, -dh / len);
    }
    this.pelvis.add(this.pushR); // 엉덩이 옆면이 벽·가구에 닿았으면 그 면 바깥쪽으로
    // 엉덩이는 가슴이 움직인 것보다 초당 40cm (멈춰 있으면 20cm) 넘게 더 빨리 움직이지 않는다.
    // 급히 멈추면 접혀 있던 몸이 펴지는데, 디딘 발이 따라 디딜 수 있게 천천히 편다.
    // (몸이 U자로 휜 채 제자리 회전을 시작하면 자취가 '골반 → 가슴 직선'으로 다시 만들어지는데, 그 직선이 몸 길이보다
    //  짧아 엉덩이가 한 프레임에 10cm 튕겨 나갔다)
    const maxMove = this.chest.distanceTo(_pc) + lerp(0.2, 0.4, clamp01((this.speed - 0.05) / 0.1)) * dt;
    const moved = this.pelvis.distanceTo(_pp);
    if (moved > maxMove) this.pelvis.lerpVectors(_pp, this.pelvis, maxMove / moved);
    this.idleTime = this.path ? 0 : this.idleTime + dt;
  }

  /**
   * 진행 중인 돌기: 몸 가운데를 축으로 앞발과 뒷발이 함께 디디며 돈다. 머리 → 가슴 → 엉덩이 순으로 이어지고,
   * 엉덩이는 가슴을 lag 초만큼 늦게 따라오므로 휜 정도가 저절로 (도는 빠르기 × lag) 근처에 머문다.
   * (예전에는 엉덩이를 거의 세워 두고 척추를 접어, 몸이 반으로 꺾였다가 1초 뒤에야 펴졌다)
   * left = 더 돌아야 할 각도(부호 포함), hip = 엉덩이 방향, rate = 엉덩이가 도는 빠르기, bend = 엉덩이에서 가슴까지 휜 각도, len = 척추 길이,
   * p = 축이 놓인 곳(0 엉덩이 … 1 가슴), c = 축의 자리, side = 도는 동안 비켜설 거리, turn = 돌 각도 전체, to = 돌아서 바라볼 곳, at = 엉덩이 자리, off = 시작할 때 활 모양과의 차이(서서히 사라짐)
   */
  private fold: { left: number; hip: number; rate: number; bend: number; len: number; p: number; lag: number; c: THREE.Vector3; side: THREE.Vector3; turn: number; to: THREE.Vector3; at: THREE.Vector3; off: THREE.Vector3 } | null = null;

  /** 엉덩이 at 에서 hip 방향으로 시작해 고르게 bend 만큼 휜 척추의 t(0~1) 지점 */
  private foldPoint(at: THREE.Vector3, hip: number, bend: number, len: number, t: number, out: THREE.Vector3) {
    const a = bend * t;
    const l = len * t;
    const f = Math.abs(a) < 1e-3 ? l : (l * Math.sin(a)) / a;
    const w = Math.abs(a) < 1e-3 ? 0 : (l * (1 - Math.cos(a))) / a; // + = 왼쪽
    return out.set(at.x + Math.sin(hip) * f + Math.cos(hip) * w, 0, at.z + Math.cos(hip) * f - Math.sin(hip) * w);
  }

  /** 앞길을 보고 돌 자리가 있으면 돌기 시작한다 */
  private startFold(err: number): boolean {
    const total = this.pathLen[this.pathLen.length - 1];
    this.fold = this.foldPlan(err, this.pointAtS(Math.min(total, this.pathS + FOLD_LOOK), new THREE.Vector3()));
    return this.fold !== null;
  }

  /** 돌 자리가 있으면 그 시작 상태 (지나갈 자리는 foldFits 가 본다) */
  private foldPlan(err: number, to: THREE.Vector3): Cat['fold'] {
    if (Math.abs(err) < GAIT.foldFrom || Math.abs(this.frontY - this.rearY) > 0.05) return null;
    const h0 = this.room.heightAt(this.chest.x, this.chest.z);
    if (Math.abs(this.room.heightAt(this.pelvis.x, this.pelvis.z) - h0) > 0.01) return null;
    const hip = Number.isNaN(this.hipTrailYaw) ? this.chordYaw : this.hipTrailYaw;
    const bend = wrapAngle(this.yaw - hip);
    if (Math.abs(bend) > MAX_BEND) return null;
    const len = Math.sqrt(this.chordRest ** 2 - (this.frontY - this.rearY) ** 2); // 척추는 휘어도 길이가 그대로다
    const other = err - Math.sign(err) * Math.PI * 2;
    // 거의 뒤쪽이면 양쪽을 다 본다. 몸이 이미 휘어 있으면 그 쪽부터
    const ways = Math.abs(err) < 2.6 ? [err] : Math.sign(bend) !== Math.sign(err) && Math.abs(bend) > 0.3 ? [other, err] : [err, other];
    const at = this.pelvis.clone().setY(0);
    const off = this.foldPoint(at, hip, bend, len, 1, new THREE.Vector3()).negate().add(this.chest).setY(0);
    for (const [p, lag, far, way] of FOLD_TRIES) {
      for (const left of ways) {
        const f = { left, hip, rate: 0, bend, len, p, lag, c: this.foldPoint(at, hip, bend, len, p, new THREE.Vector3()), to: to.clone().setY(0), side: forwardFromYaw(way, new THREE.Vector3()).multiplyScalar(far), turn: Math.abs(left), at: at.clone(), off: off.clone() };
        // 성기게 먼저 훑고, 되겠다 싶은 것만 실제와 같은 칸으로 다시 본다
        if (this.foldFits(f, h0, 1 / 30, 1) && this.foldFits(f, h0, 1 / 120, 4)) return f;
      }
    }
    return null;
  }

  /** 도는 동안 앞몸이 도는 빠르기 (rad/s, 부호 포함) */
  private foldRate(f: NonNullable<Cat['fold']>) {
    return clamp(f.left * 4.5, -GAIT.foldRate, GAIT.foldRate);
  }

  /** 실제와 같은 빠르기로 미리 돌려 본다: 앞몸·코끝·엉덩이가 모두 같은 면 위에 있고, 다 돌았을 때 몸을 펼 거리가 남는지 */
  private foldFits(from: NonNullable<Cat['fold']>, h0: number, dt: number, every: number) {
    // 돌기 전부터 모서리에 걸쳐 서 있으면 돌지 않는다
    if (!this.discOk(this.chest.x, this.chest.z, h0) || !this.discOk(this.pelvis.x, this.pelvis.z, h0)) return false;
    const f = { ...from, c: from.c.clone(), at: from.at.clone(), off: from.off.clone() };
    const trail: THREE.Vector3[] = [];
    const hips = new THREE.Vector3();
    let rate = this.yawRate;
    let speed = this.speed;
    let yaw = this.yaw;
    let turned = 0;
    const around = every > 1 ? 90 : 12;
    const c = _u;
    for (let k = 0; Math.abs(f.left) >= TURN_DONE; k++) {
      if (k * dt > 4 || turned > GAIT.foldMax) return false; // 목표가 너무 가까워 맴돌게 되면 돌지 않는다
      rate = lerp(rate, this.foldRate(f), damp(FOLD_EASE, dt));
      speed += clamp(GAIT.foldSpeed - speed, -1.2 * dt, 0.45 * dt);
      yaw += rate * dt;
      turned += Math.abs(rate * dt);
      this.turnFold(f, yaw, rate, speed, dt, c);
      if (k % every) continue;
      if (!this.discOk(c.x, c.z, h0, around)) return false;
      // 골반은 실제처럼 자취를 되짚어 찾는다. 걸음 박자에 따라 앞뒤로 7mm까지 오가므로 양 끝을 모두 본다
      this.layFoldTrail(f, trail);
      for (const e of [-0.007, 0.007]) {
        this.trailPoint(f.len + e, hips, trail, c);
        if (!this.discOk(hips.x, hips.z, h0, around)) return false;
      }
      if (this.room.heightAt(c.x + Math.sin(yaw) * 0.15, c.z + Math.cos(yaw) * 0.15) > h0 + 0.19) return false;
    }
    return Math.hypot(f.to.x - c.x, f.to.z - c.z) >= GAIT.foldRoom;
  }

  /** 돌기 한 칸 (yaw = 앞몸이 지금 향한 방향, rate = 도는 빠르기). 축을 그 자리에 두고 엉덩이가 가슴을 뒤따라 돈다. 가슴 자리를 chest 에 쓴다 */
  private turnFold(f: NonNullable<Cat['fold']>, yaw: number, rate: number, speed: number, dt: number, chest: THREE.Vector3) {
    f.bend += rate * dt;
    f.rate = lerp(f.rate, f.bend / f.lag, damp(TURN_HIP_EASE, dt));
    f.hip += f.rate * dt;
    f.bend -= f.rate * dt;
    // 다 돌아갈수록 앞으로 걸어 나간다
    const out = smoothstep((1.3 - Math.abs(f.left)) / 0.95);
    f.c.addScaledVector(forwardFromYaw(f.hip + f.bend * f.p, _f), lerp(GAIT.foldCreep, GAIT.foldSpeed, out) * clamp01(speed / 0.08) * dt);
    f.c.addScaledVector(f.side, Math.abs(rate * dt) / f.turn);
    f.off.multiplyScalar(Math.exp(-3 * dt));
    this.foldPoint(_t.set(0, 0, 0), f.hip, f.bend, f.len, f.p, f.at).negate().add(f.c);
    this.foldPoint(f.at, f.hip, f.bend, f.len, 1, chest).add(f.off);
    // 남은 각도: 지금 가슴 자리에서 바라볼 곳까지. 정한 쪽으로 계속 돈다
    const want = wrapAngle(Math.atan2(f.to.x - chest.x, f.to.z - chest.z) - yaw);
    const next = f.left - rate * dt;
    f.left = Math.hypot(f.to.x - chest.x, f.to.z - chest.z) < 0.06 ? next : next + wrapAngle(want - next);
  }

  /** 휜 몸의 활을 자취로 깐다 → 골반이 그 자리에 놓이고, 다 돌고 걸어 나가면 엉덩이가 이 활을 밟고 따라온다 */
  private layFoldTrail(f: NonNullable<Cat['fold']>, trail: THREE.Vector3[]) {
    const back = forwardFromYaw(f.hip, _f);
    trail.length = Math.min(trail.length, 37); // 있던 점을 다시 쓴다
    while (trail.length < 37) trail.push(new THREE.Vector3());
    // 엉덩이 뒤로 12cm 곧게, 그다음 활을 따라 가슴까지
    for (let i = 0; i < 12; i++) trail[i].set(f.at.x - back.x * (12 - i) * 0.01, 0, f.at.z - back.z * (12 - i) * 0.01);
    for (let i = 0; i <= 24; i++) this.foldPoint(f.at, f.hip, f.bend, f.len, i / 24, trail[12 + i]).addScaledVector(f.off, i / 24);
  }

  /** 진행 중인 유턴: side = +1 왼쪽 / −1 오른쪽, R = 가슴이 그리는 원의 반지름 */
  private uturn: { side: number; R: number } | null = null;
  /** 점프 전 옆걸음으로 옮겨 갈 도약 자리 (방향 맞추기와 함께) */
  private shuffleTo: THREE.Vector3 | null = null;
  private alignLastYaw = 0;
  private alignNoTurn = 0;

  /**
   * 유턴 원 고르기: 반지름 10 → 7.5 → 6cm, 도는 쪽 → (거의 정반대면) 반대쪽 순으로 그릴 수 있는 원.
   * 고양이는 좁은 곳에서 몸을 U자로 접어 앞이 작은 원을 돌고 뒤가 따라온다 — 제자리에서 몸통째 도는 일은 드물다.
   */
  private chooseUturn(err: number): Cat['uturn'] {
    const s = Math.sign(err) || 1;
    const sides = Math.abs(err) > 2.6 ? [s, -s] : [s];
    const end = this.path![this.path!.length - 1];
    for (const R of [Math.max(GAIT.uturnR, UTURN_RADIUS), UTURN_RADIUS, 0.075, 0.06]) {
      for (const side of sides) {
        if (this.uturnBlocked(side, R)) continue;
        // 목적지를 품은 원은 돌아도 그쪽을 바라볼 수 없다 → 그런 원뿐이면 제자리에서 돈다
        const dx = this.chest.x + Math.cos(this.yaw) * R * side - end.x;
        const dz = this.chest.z - Math.sin(this.yaw) * R * side - end.z;
        if (Math.hypot(dx, dz) > R + 0.03) return { side, R };
      }
    }
    return null;
  }

  /**
   * 지금 자리에서 side(+1 왼쪽으로 회전 / −1 오른쪽) 방향으로 반지름 R 유턴 원을 그릴 수 있는지.
   * 가슴이 지나갈 원 위와 그 둘레 4cm(발 디딜 곳)가 모두 지금과 같은 면이어야 하고,
   * 그때 코끝(15cm 앞)이 벽·높은 가구에 박히지 않아야 한다. (낮은 단은 고개를 들어 넘긴다)
   */
  private uturnBlocked(side: number, R: number): boolean {
    const h0 = this.room.heightAt(this.chest.x, this.chest.z);
    // 회전 중심: +yaw(왼쪽으로 회전)이면 가슴의 왼쪽(= 오른쪽 벡터의 반대)
    const rx = -Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);
    const cx = this.chest.x - rx * R * side;
    const cz = this.chest.z - rz * R * side;
    for (let k = 1; k <= 8; k++) {
      const a = (k / 8) * Math.PI * side;
      const px = cx + (this.chest.x - cx) * Math.cos(a) + (this.chest.z - cz) * Math.sin(a);
      const pz = cz - (this.chest.x - cx) * Math.sin(a) + (this.chest.z - cz) * Math.cos(a);
      if (Math.abs(px) < 0.4 && pz > Math.max(this.room.front, this.chest.z + 0.01)) return true; // 책상 앞쪽 물건을 밟지 않게
      for (const [dx, dz] of [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.04], [0, -0.04]]) {
        if (Math.abs(this.room.heightAt(px + dx, pz + dz) - h0) > 0.01) return true;
      }
      const yaw = this.yaw + a;
      const nx = px + Math.sin(yaw) * 0.15;
      const nz = pz + Math.cos(yaw) * 0.15;
      if (this.room.heightAt(nx, nz) > h0 + 0.19) return true; // 낮은 단은 고개를 들어 넘긴다
    }
    return false;
  }

  /** 걷는 구간을 지금 자리에서 다시 잡는다 (같은 끝점). 걷기 하나로 이어지지 않으면 그대로 둔다 */
  private replanWalk() {
    if (!this.path || !this.plan) return;
    const end = this.path[this.path.length - 1];
    const plan = this.nav.findPath(this.chest, end);
    if (!plan || plan.length !== 1 || plan[0].kind !== 'walk') return;
    const pts = plan[0].pts;
    pts[pts.length - 1].copy(end);
    const curved = this.curvePath(pts, this.yaw);
    const seg = this.plan[this.planIdx];
    if (seg && seg.kind === 'walk') seg.pts = curved;
    this.setPath(curved);
    this.pathVersion++;
  }

  /** 목표 방향까지의 각도 차. 거의 정반대(±180°)면 이미 돌고 있던 쪽으로 계속 돈다 (매 프레임 좌우가 뒤집혀 멈추는 것 방지) */
  private turnError(targetYaw: number) {
    let err = wrapAngle(targetYaw - this.yaw);
    const spin = Math.abs(this.pivotRate) > 0.02 ? this.pivotRate : this.yawRate;
    if (Math.abs(err) > 2.6 && Math.abs(spin) > 0.02 && Math.sign(err) !== Math.sign(spin)) {
      err += Math.sign(spin) * Math.PI * 2;
    } else if (Math.abs(err) > 2.6 && Math.abs(spin) <= 0.02 && Math.abs(this.headSide) > 0.3 && Math.sign(err) !== Math.sign(this.headSide)) {
      // 아직 돌기 전: 고개가 먼저 돌아간 쪽으로 몸을 돌린다
      err += Math.sign(this.headSide) * Math.PI * 2;
    }
    return err;
  }

  private resetTrail() {
    this.trail.length = 0;
    const n = 24;
    for (let i = 0; i <= n; i++) this.trail.push(new THREE.Vector3().lerpVectors(this.pelvis, this.chest, i / n).setY(0));
  }

  private pushTrail() {
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - this.chest.x, last.z - this.chest.z) > 0.005) {
      this.trail.push(new THREE.Vector3(this.chest.x, 0, this.chest.z));
      if (this.trail.length > 320) this.trail.shift();
    }
  }

  /**
   * 가슴이 지나간 자취를 따라 길이 len 만큼 뒤의 점 (직선거리가 아니라 자취를 따라 잰 길이).
   * 척추는 휘어도 길이가 그대로다 → U자로 접히며 돌면 엉덩이는 자취를 그대로 밟고 따라온다.
   * (직선거리로 찾으면 좁게 돌 때 가슴 옆을 지나는 자취의 다른 가지로 엉덩이가 순간이동한다)
   */
  private pelvisFromTrail(len: number): boolean {
    if (!this.trailPoint(len, this.pelvis)) {
      this.hipTrailYaw = NaN;
      return false;
    }
    // 엉덩이가 향하는 방향 = 그 자리에서 자취가 나아가던 방향
    this.hipTrailYaw = this.trailPoint(len + 0.04, _t)
      ? Math.atan2(this.pelvis.x - _t.x, this.pelvis.z - _t.z)
      : NaN;
    return true;
  }

  private trailPoint(len: number, out: THREE.Vector3, tr = this.trail, chest: THREE.Vector3 = this.chest): boolean {
    if (tr.length === 0) return false;
    let b = chest;
    let left = len;
    for (let i = tr.length - 1; i >= 0; i--) {
      const a = tr[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (seg >= left) {
        const t = left / Math.max(1e-9, seg);
        out.set(lerp(b.x, a.x, t), 0, lerp(b.z, a.z, t));
        return true;
      }
      left -= seg;
      b = a;
    }
    // 자취가 모자라면 가장 오래된 자취 방향으로 연장
    const o = tr[0];
    const p = tr.length > 1 ? tr[1] : chest;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return false;
    out.set(o.x + (dx / l) * left, 0, o.z + (dz / l) * left);
    return true;
  }

  /** 경로 따라가기 (pure pursuit). look > 0 이면 그만큼 앞의 점을 본다 (기본은 속도에 따라 12~21cm) */
  private followPath(look = 0) {
    const path = this.path!;
    const L = this.pathLen;
    const c = this.chest;
    let best = Infinity;
    let bestS = this.pathS;
    let bestIdx = this.pathIdx;
    const i0 = Math.max(0, this.pathIdx - 1);
    const i1 = Math.min(path.length - 2, this.pathIdx + 6);
    for (let i = i0; i <= i1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const l2 = abx * abx + abz * abz;
      const t = l2 > 1e-9 ? clamp(((c.x - a.x) * abx + (c.z - a.z) * abz) / l2, 0, 1) : 0;
      const d = Math.hypot(c.x - (a.x + abx * t), c.z - (a.z + abz * t));
      if (d < best) {
        best = d;
        bestIdx = i;
        bestS = L[i] + t * Math.sqrt(l2);
      }
    }
    this.pathIdx = bestIdx;
    const total = L[L.length - 1];
    // 원을 도는 동안에는 길 끝 옆을 스쳐도 도착이 아니다 (30cm 옆에서 멈췄다)
    if (this.uturn) bestS = Math.min(bestS, total - 0.16);
    if (bestS > this.pathS) this.pathS = bestS;
    const end = path[path.length - 1];
    const endDist = Math.hypot(end.x - c.x, end.z - c.z);
    const lp = this.pointAtS(Math.min(total, this.pathS + (look > 0 ? look : 0.12 + 0.3 * this.speed)), _t);
    let yaw = this.yaw;
    if (Math.hypot(lp.x - c.x, lp.z - c.z) > 0.02) yaw = Math.atan2(lp.x - c.x, lp.z - c.z);
    const h0 = this.room.heightAt(c.x, c.z);
    let terrain = 0;
    for (let k = 1; k <= 8; k++) {
      const p = this.pointAtS(Math.min(total, this.pathS + k * 0.05), _t);
      terrain = Math.max(terrain, Math.abs(this.room.heightAt(p.x, p.z) - h0));
    }
    return { yaw, remaining: Math.max(0, total - this.pathS), endDist, terrain };
  }

  private pointAtS(s: number, out: THREE.Vector3) {
    const p = this.path!;
    const L = this.pathLen;
    if (s <= 0) return out.copy(p[0]);
    for (let i = 0; i < p.length - 1; i++) {
      if (s <= L[i + 1]) {
        const t = (s - L[i]) / Math.max(1e-9, L[i + 1] - L[i]);
        return out.lerpVectors(p[i], p[i + 1], t);
      }
    }
    return out.copy(p[p.length - 1]);
  }

  // ── 2. 걸음 (어느 발을 언제, 어디에) ───────────────────────────────

  /** 디딘 발끝이 몸(앞발 = 어깨, 뒷발 = 엉덩이) 방향과 얼마나 비틀려 있나 (rad) */
  private pawTwist(leg: Leg) {
    return wrapAngle((leg.front ? this.yaw : this.hipYaw) - leg.plantYaw);
  }

  private updateGait(dt: number) {
    // 디딘 발은 발바닥을 축으로 몸 방향을 천천히 따라 돈다 (초당 약 70°) — 몸만 돌고 발끝은 그대로 남아 비틀리지 않게
    for (const leg of this.legs) {
      if (!leg.planted) continue;
      leg.plantYaw = wrapAngle(leg.plantYaw + clamp(this.pawTwist(leg), -1.2 * dt, 1.2 * dt));
    }
    // 돌 때는 앞몸과 뒷몸 가운데 더 빨리 움직이는 쪽에 박자를 맞춘다 (앞몸에만 맞추면 크게 도는 엉덩이를 뒷발이 못 따라가 끌린다)
    const v = this.fold ? Math.max(this.speed, Math.hypot(this.frontVel.x, this.frontVel.z), 0.85 * Math.hypot(this.rearVel.x, this.rearVel.z)) : this.speed;
    const moving = this.path !== null || this.alignYaw !== null || v > 0.015;
    // 경사(앞뒤 높이 차)가 있으면 보폭을 줄이고 디딤을 길게 (Carlson-Kuhta 등 1998: 오르막에서 웅크리고 보폭 감소)
    const slope = this.slopeAmount();
    // 걸음마다 보폭·디딤 비율이 조금씩 다르다 (Halbertsma: 보행 주기의 어떤 요소도 일정하지 않음)
    this.duty = lerp(0.72, 0.6, clamp01(v / 0.5)) + this.dutyJitter + 0.04 * slope;
    // 돌 때는 보폭을 줄여 잔걸음으로 (바깥쪽 다리가 원을 더 멀리 돌아 다리 길이를 넘게 당겨졌다)
    const turnK = 1 / (1 + GAIT.turnStride * Math.abs(this.yawRate + this.pivotRate));
    const stride = (this.fold ? GAIT.foldStride : GAIT.stride) * (0.22 + 0.35 * v) * this.legScale * this.strideJitter * (1 - 0.3 * slope) * turnK;
    // 아주 가파른 내리막에서는 같은 쪽 앞뒤 다리를 함께 내딛는 pace 로 서서히 바뀐다 (Carlson-Kuhta 등 1998)
    const steepDown = this.frontY < this.rearY - 0.17 && slope > 0.95;
    this.paceBlend = lerp(this.paceBlend, steepDown ? 1 : 0, damp(1.5, dt));
    for (const leg of this.legs) leg.phaseOffset = PHASE_OFFSET[leg.id] - (leg.front ? 0.25 * this.paceBlend : 0);
    let fT = 0;
    if (moving) fT = Math.max(0.75, v / stride);
    else if (this.legs.some((l) => !l.planted || l.needsStep)) fT = 0.9;
    if (fT === 0) this.freq = 0;
    else this.freq = this.freq === 0 ? fT : lerp(this.freq, fT, damp(6, dt));

    if (this.freq === 0) {
      for (const leg of this.legs) leg.needsStep = this.needsStepNow(leg);
      return;
    }
    const prevPhase = this.phase;
    // 박자대로 옮기는 발의 짝이 끌리고 있으면 박자를 당겨 서둘러 딛게 한다
    const late = this.legs.some((l) => !l.planted && !l.free && this.mateDrags(l));
    this.phase = frac(this.phase + this.freq * (late ? 2.5 : 1) * dt);
    if (this.phase < prevPhase && this.gaitIn >= 1) {
      // 새 걸음 주기: 보폭 ±5%, 디딤 비율 ±2% 흔들림 (앉을 자리로 나가는 짧은 걸음은 끝까지 짧은 보폭 그대로)
      const jitter = 1 + (Math.random() - 0.5) * 0.1;
      if (!this.scoots) this.strideJitter = jitter;
      this.dutyJitter = (Math.random() - 0.5) * 0.04;
    }

    for (const leg of this.legs) {
      const p = frac(this.phase - leg.phaseOffset);
      const duty = this.legDuty(leg);
      const inSwing = p >= duty;
      const u = inSwing ? (p - duty) / (1 - duty) : 0;

      // ── 박자 밖 '만회 걸음': 디딘 발이 너무 늘어졌거나 닿지 않으면 짝 발이 땅에 있을 때 바로 한 걸음
      if (leg.planted && !leg.free) {
        const mate = this.legs[MATE[leg.id]];
        const lag = this.lagBehind(leg);
        // 원래 박자의 걸음이 곧(0.15초 안에) 시작되면 기다린다 — 바로 앞에 한 걸음 더 끼우면 허둥대 보인다
        const untilSwing = inSwing ? 0 : (duty - p) / Math.max(this.freq, 0.5);
        const soon = untilSwing < 0.15 && !leg.cycleDone;
        // 발이 몸 가운데 선을 넘어 엇갈렸으면 한 걸음. 옆으로 벌어진 건 멈춰 있거나 제자리에서 돌 때만 고친다
        // (앉을 자리로 막 나가기 시작할 때도 고치지 않는다 — 그 발이 떠 있느라 더 뒤처진 짝 발이 제때 들리지 못한다)
        // (곡선을 걸을 땐 디딘 발이 몸 기준으로 옆으로 5~6cm 밀리는 게 정상 — 그때마다 끼어들면 박자가 깨진다)
        const latBad = !this.scoots && (this.crossedMidline(leg) || ((this.speed < 0.05 || this.pivoting) && this.lateralError(leg) > 0.05))
          || Math.abs(this.pawTwist(leg)) > 0.8; // 발끝이 45° 넘게 비틀렸으면 다시 딛는다
        // 두 발이 이미 떠 있으면 들지 않는다 (걷는 고양이는 세 발을 동시에 들지 않는다)
        const airborne = this.legs.reduce((n, l) => n + (l.planted ? 0 : 1), 0);
        // 디딘 뒷다리가 다리 길이의 96.5% 넘게 펴졌으면(돌 때 바깥쪽 다리) 다 펴져 끌리기 전에 한 걸음
        const overReach = !leg.front && leg.planted && this.legExtension(leg) > GAIT.overReach;
        if (mate.planted && !this.shouldYield(leg) && (!soon || leg.ikError > DRAG) && airborne <= 1 && (leg.ikError > DRAG || lag > 0.2 || latBad || overReach)) {
          const dur = clamp((1 - duty) / Math.max(this.freq, 0.6), 0.2, 0.4);
          leg.free = true;
          leg.freeT = 0;
          leg.freeDur = dur;
          leg.planted = false;
          leg.liftPos.copy(leg.pos);
          leg.surfSwitched = false;
          leg.keyed = false; // 만회 걸음은 짧고 급하다 — 절차적 궤적
          this.footTarget(leg, 0, leg.targetPos);
          leg.u = 0;
          leg.cycleDone = true;
          this.computeEnv(leg);
          this.stats.recoverySteps++;
        }
      }
      if (leg.free) {
        // 짝 발이 끌리고 있으면 서둘러 딛고 차례를 넘긴다
        leg.freeT += this.mateDrags(leg) ? dt * 1.8 : dt;
        const s = clamp01(leg.freeT / leg.freeDur);
        if (s >= 1) this.land(leg);
        else {
          if (s < 0.6) this.retarget(leg, Math.min(0.99, s), s, dt);
          leg.u = s;
          this.applySwing(leg, s);
        }
        leg.prevP = p;
        continue;
      }

      if (leg.planted) {
        // 이번 주기의 스윙 구간에 들어왔는데 아직 안 들었으면 든다 (늦게 들어도 남은 시간 안에 딛는다)
        const airNow = this.legs.reduce((n, l) => n + (l.planted ? 0 : 1), 0);
        // 멈춰 서서 고쳐 디디거나 막 걷기 시작할 때는 짝 발(앞발끼리, 뒷발끼리)이 디딘 다음에 든다
        const alone = (moving && this.speed > 0.05 && !this.scoots) || this.legs[MATE[leg.id]].planted;
        if (inSwing && !leg.cycleDone && u < 0.6 && airNow <= 1 && alone && !this.shouldYield(leg)) {
          const tgt = this.footTarget(leg, u, _t);
          // 걷고 있으면 박자대로, 멈춰 있으면(점프 전 방향 맞추기·제자리 회전·단 앞에서 기다림) 발이 정말 옮겨야 할 때만 든다
          // (멈춘 뒤엔 5cm 넘게 어긋난 발만 — 1.5cm 로 하면 도착하고 1초 동안 네 발을 다 고쳐 디뎠다. 제자리 회전·점프 전 정렬은 그대로 1.5cm)
          const idleTol = this.pivoting || this.alignYaw !== null || (!leg.front && this.unbendRate() !== 0) ? 0.015 : 0.05;
          if ((moving && this.speed > 0.02) || tgt.distanceTo(leg.pos) > (moving ? 0.015 : idleTol)) {
            leg.planted = false;
            leg.liftPos.copy(leg.pos);
            leg.surfSwitched = false;
            leg.targetPos.copy(tgt);
            leg.u0 = u;
            leg.u = 0;
            leg.cycleDone = true;
            this.computeEnv(leg);
            const rest = ((1 - u) * (1 - duty)) / Math.max(this.freq, 0.5);
            if (rest < MIN_SWING) {
              // 늦게 든 발이 남은 짧은 시간에 휙 옮겨지지 않게 제 시간을 준다
              leg.free = true;
              leg.keyed = false;
              leg.freeT = 0;
              leg.freeDur = MIN_SWING;
            } else this.beginKeyedSwing(leg);
          }
        }
        if (!inSwing) leg.cycleDone = false;
        leg.needsStep = this.needsStepNow(leg);
      } else if (!inSwing) {
        // 박자는 끝났는데 발이 아직 착지점에서 멀면 순간이동하지 않고 남은 거리를 짧은 만회 걸음으로 마저 간다
        this.land(leg);
      } else {
        const s = clamp01((u - leg.u0) / Math.max(1e-3, 1 - leg.u0));
        if (s < 0.7) this.retarget(leg, u, s, dt);
        leg.u = s;
        this.applySwing(leg, s);
      }
      leg.prevP = p;
    }
  }

  /** 짝 발이 디딘 채 끌리고 있나 */
  private mateDrags(leg: Leg) {
    const mate = this.legs[MATE[leg.id]];
    return mate.planted && mate.ikError > DRAG;
  }

  /** 디딘 발을 얼마나 서둘러 옮겨야 하나: 끌리는 중이면 1 이상, 걷다가 뒤로 거의 다 펴졌으면 0~1, 아니면 0 */
  private urgency(leg: Leg) {
    if (!leg.planted) return 0;
    if (leg.ikError > DRAG) return 1 + leg.ikError;
    if (this.speed < 0.02 || !this.isBehind(leg)) return 0;
    return clamp01(this.legExtension(leg) - 0.96);
  }

  /** 더 급한 발이 있으면 그 발이 먼저 들리게 기다린다. 가장 급한 발은 기다리지 않으므로 서로 막히지 않는다 */
  private shouldYield(leg: Leg) {
    const mine = this.urgency(leg);
    return this.legs.some((o) => o !== leg && this.urgency(o) > mine);
  }

  /** 디딘 발이 엉덩관절(어깨)보다 뒤에 있나 */
  private isBehind(leg: Leg) {
    leg.chain.a.getWorldPosition(_ext).sub(leg.pos);
    return _ext.x * Math.sin(this.yaw) + _ext.z * Math.cos(this.yaw) > 0;
  }

  /** 스윙 시간이 다 됐을 때: 발이 착지점에 와 있으면 딛고, 아직 멀면 남은 거리를 짧은 걸음으로 마저 간다 */
  private land(leg: Leg) {
    // 몸이 다른 높이로 올라가 착지점에 다리가 닿지 않게 됐으면 지금 몸 아래로 다시 잡는다
    const far = this.legExtension(leg, leg.targetPos);
    let again = false; // 착지점을 새로 잡았으면 새 걸음으로 본다
    if (far > REACH_MAX) {
      this.footTarget(leg, 1, _t);
      if (this.legExtension(leg, _t) < far - 0.05) {
        leg.targetPos.copy(_t);
        again = true;
      }
    }
    let left = leg.pos.distanceTo(leg.targetPos);
    // 벽에 막혀 짧은 걸음으로도 다가가지 못했으면 계속 떠 있지 않고 그 자리에 딛는다
    if (left > 0.03 && !again && leg.free && leg.liftPos.distanceTo(leg.targetPos) - left < 0.01) {
      leg.targetPos.set(leg.pos.x, this.room.heightAt(leg.pos.x, leg.pos.z) + PAW_H, leg.pos.z);
      left = 0;
    }
    if (left <= 0.03) {
      leg.free = false;
      this.touchdown(leg);
      return;
    }
    leg.free = true;
    leg.keyed = false;
    leg.freeDur = clamp(left / 1.2, 0.12, 0.3);
    leg.freeT = 0;
    leg.liftPos.copy(leg.pos);
    this.computeEnv(leg);
  }

  /** 엉덩관절(어깨)에서 발까지 거리 / 다리 길이 (1 = 완전히 폄) */
  private legExtension(leg: Leg, paw = leg.pos) {
    const ch = leg.chain;
    ch.a.getWorldPosition(_ext);
    return _ext.distanceTo(paw) / (ch.la + ch.lb + ch.lc);
  }

  /** 발을 옮겨야 하나: 중립 위치에서 2cm 넘게 벗어났거나, (뒷발) 엉덩이가 아직 몸을 다 따라 돌지 못했을 때 */
  private needsStepNow(leg: Leg) {
    // 멈춰 있을 땐 6cm 까지는 그대로 둔다 (2cm 로 하면 멈춘 뒤 1초 동안 네 번이나 발을 고쳐 디뎠다). 걸을 땐 2cm
    if (this.footTarget(leg, 0.5, _t).distanceTo(leg.pos) > (this.speed < 0.05 && !this.path ? 0.06 : 0.02)) return true;
    if (leg.planted && Math.abs(this.pawTwist(leg)) > 0.8) return true;
    return !leg.front && Math.abs(wrapAngle(this.yaw - this.chordYaw)) > this.bendComfort() + 0.03 && this.speed < 0.05;
  }

  /** 하체가 따라오지 않아도 되는 척추 좌우 휨 (점프 직전, 또는 좁은 곳에서 엉덩이가 면 밖으로 빠지려 하면 곧게) */
  private bendComfort() {
    if (this.alignYaw !== null) return 0.05;
    const hc = this.room.heightAt(this.chest.x, this.chest.z);
    if (!this.surfaceOk(this.pelvis.x, this.pelvis.z, hc)) return 0.05;
    return BEND_COMFORT;
  }

  /** 서 있는데 몸이 편한 정도보다 더 꺾여 있을 때 엉덩이가 따라 돌 빠르기 (rad/s, 부호 포함). 아니면 0 */
  private unbendRate() {
    if (this.path || this.sit || this.jump || this.fold || this.speed > 0.05) return 0;
    const lag = wrapAngle(this.yaw - this.chordYaw);
    const over = Math.abs(lag) - BEND_COMFORT;
    return over > 0.03 ? Math.sign(lag) * Math.min(0.7, 0.3 + over * 2.5) : 0;
  }

  /** 엉덩이가 돌아갈 자리가 면 밖이라 막혔나 → 앞몸이 대신 돌아온다 */
  private hipsStuck = false;

  /** 앉기 전에 몸을 더 펴야 하나. 자리가 좁아 끝내 펴지지 않으면 2.5초까지만 기다린다 */
  get unbending() {
    return this.idleTime < 2.5 && Math.abs(wrapAngle(this.yaw - this.chordYaw)) > 0.84;
  }

  /** (x,z)와 그 주변 5cm 가 모두 높이 h 인 면인지 (모서리·벽에 너무 붙지 않았는지) */
  private surfaceOk(x: number, z: number, h: number) {
    const r = 0.05;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      if (Math.abs(this.room.heightAt(x + dx, z + dz) - h) > 0.01) return false;
    }
    return true;
  }

  /** 돌 때 몸 둘레 (FOLD_CLEAR) 가 모두 같은 면인지. 두 깔개가 만나는 모서리도 놓치지 않게 2mm 밖을 4° 간격으로 본다 */
  private discOk(x: number, z: number, h: number, around = 90) {
    if (Math.abs(this.room.heightAt(x, z) - h) > 0.01) return false;
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      if (Math.abs(this.room.heightAt(x + Math.sin(a) * (FOLD_CLEAR + 0.002), z + Math.cos(a) * (FOLD_CLEAR + 0.002)) - h) > 0.01) return false;
    }
    return true;
  }

  // ── 키프레임 스윙 (walkKeys.ts) ──────────────────────────────────

  /** 걷기 스윙을 키 포즈로 할지 (끄면 예전 절차적 궤적) */
  keyedWalk = true;

  /** 박자 걸음을 뗄 때: 키 포즈를 쓸지와 비중을 정하고, 뗀 순간의 키 포즈 발 위치를 기억한다 */
  private beginKeyedSwing(leg: Leg) {
    // 짧은 걸음(제자리 정리·방향 맞추기)에서 다리를 크게 접었다 펴면 과하다 → 5cm 이하는 절차적, 15cm 이상은 키 포즈
    const len = Math.hypot(leg.targetPos.x - leg.liftPos.x, leg.targetPos.z - leg.liftPos.z);
    leg.keyW = this.keyedWalk ? smoothstep((len - 0.05) / 0.1) : 0;
    leg.keyed = leg.keyW > 0;
    if (leg.keyed) this.keyedPawAt(leg, 0, leg.keyA0);
  }

  /** 키 포즈 u 에서 발바닥 관절의 월드 위치 (지금 어깨/엉덩이 관절 기준) */
  private keyedPawAt(leg: Leg, u: number, out: THREE.Vector3) {
    const ch = leg.chain;
    const J = ch.a.getWorldPosition(_kj);
    const yaw = leg.front ? this.yaw : this.hipYaw;
    keyedPawOffset(leg.front ? FRONT_SWING_KEYS : HIND_SWING_KEYS, u, ch.la, ch.lb, ch.lc, _ko);
    return out.set(J.x + Math.sin(yaw) * _ko.fwd, J.y - _ko.down, J.z + Math.cos(yaw) * _ko.fwd);
  }

  /**
   * 키프레임 스윙 위치: 키 포즈가 그리는 발 길(어깨/엉덩이를 따라 몸과 함께 움직임)에
   * '뗀 자리와의 차이'에서 '착지점과의 차이'로 서서히 넘어가는 보정을 더한다 (Johansen 2009 의 발 궤적 보정과 같은 생각).
   * → 처음엔 실제 뗀 자리, 끝엔 실제 착지점. 그 사이 모양은 키 포즈. 모서리·바닥은 넘지 않는다
   */
  private keyedSwingPos(leg: Leg, s: number, out: THREE.Vector3) {
    const A = this.keyedPawAt(leg, s, _ka);
    const A1 = this.keyedPawAt(leg, 1, _kb);
    const w = smoothstep(s);
    out.copy(A)
      .addScaledVector(_kc.subVectors(leg.liftPos, leg.keyA0), 1 - w)
      .addScaledVector(_kc.subVectors(leg.targetPos, A1), w);
    // 스윙 길 아래 지형(모서리를 넓힌 윤곽)보다 위로
    const a = leg.liftPos;
    const b = leg.targetPos;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const h = l2 > 1e-8 ? clamp01(((out.x - a.x) * dx + (out.z - a.z) * dz) / l2) : s;
    const fi = h * ENV_N;
    const i0 = Math.min(ENV_N - 1, Math.floor(fi));
    const env = lerp(leg.env[i0], leg.env[i0 + 1], fi - i0);
    const margin = 0.012 * smoothstep(h / 0.15) * (1 - smoothstep((h - 0.85) / 0.15));
    this.keepOutOfWall(leg, out);
    out.y = Math.max(out.y, env + PAW_H + margin, this.room.heightAt(out.x, out.z) + PAW_H);
    return out;
  }

  /**
   * 스윙 위치를 발에 적용: 한 프레임에 3cm(초속 3.6m)를 넘게 움직이지 않는다.
   * (착지점이 바뀌거나 모서리를 넘는 궤적이 꺾일 때 발이 순간이동하듯 튀지 않게. 끝 무렵엔 착지점으로 붙는다)
   */
  private applySwing(leg: Leg, s: number) {
    if (leg.keyed && this.keyedWalk) {
      this.keyedSwingPos(leg, s, _sw);
      if (leg.keyW < 1) {
        this.swingPos(leg, s, _sw2);
        _sw.lerpVectors(_sw2, _sw, leg.keyW);
      }
    } else this.swingPos(leg, s, _sw);
    const max = 0.03;
    const { x, y, z } = leg.pos;
    const d = _sw.distanceTo(leg.pos);
    if (d > max) leg.pos.lerp(_sw, max / d);
    else leg.pos.copy(_sw);
    this.keepOutOfWall(leg, leg.pos);
    leg.pos.y = Math.max(leg.pos.y, this.room.heightAt(leg.pos.x, leg.pos.z) + PAW_H);
    // 턱에 걸려 한 칸에 너무 많이 솟으면 그 자리에서 발부터 들어 올린다
    if (Math.hypot(leg.pos.x - x, leg.pos.y - y, leg.pos.z - z) > max + 1e-6) leg.pos.set(x, Math.min(leg.pos.y, y + max), z);
  }

  /** 스윙 중에도 몸의 움직임에 맞춰 착지점을 계속 고친다 (후반엔 고정) */
  private retarget(leg: Leg, u: number, s: number, dt: number) {
    this.footTarget(leg, u, _t);
    if (Math.abs(_t.y - leg.targetPos.y) > 0.01) {
      // 다른 면으로 바뀌면 바로 (높이를 섞으면 허공을 딛는다). 단 스윙 초반에만 — 마음을 바꾸며 허우적대지 않게
      if (s < 0.3 && !leg.surfSwitched) {
        leg.targetPos.copy(_t);
        leg.surfSwitched = true; // 한 스윙에 한 번만 (바닥↔방석을 오락가락하면 발이 튄다)
      }
    } else {
      const k = damp(25, dt);
      leg.targetPos.x = lerp(leg.targetPos.x, _t.x, k);
      leg.targetPos.z = lerp(leg.targetPos.z, _t.z, k);
      leg.targetPos.y = this.room.heightAt(leg.targetPos.x, leg.targetPos.z) + PAW_H;
    }
    this.computeEnv(leg);
  }

  /**
   * 디딘 발이 몸 가운데 선(거들 기준)을 3cm 넘게 넘어가 반대쪽에 있는지.
   * (고양이는 발을 거의 한 줄로 놓고 걸을 때 몸이 좌우로 흔들리므로 1~2cm 넘는 건 정상)
   */
  private crossedMidline(leg: Leg) {
    const g = leg.front ? this.frontGirdle : this.rearGirdle;
    const yaw = leg.front ? this.yaw : this.hipYaw;
    const lat = (leg.pos.x - g.x) * Math.cos(yaw) - (leg.pos.z - g.z) * Math.sin(yaw); // + = 왼쪽
    return lat * leg.side < -0.03;
  }

  /** 디딘 발이 제 발 줄(거들 기준 좌우 TRACK)에서 옆으로 벗어난 거리 (m) */
  private lateralError(leg: Leg) {
    const g = leg.front ? this.frontGirdle : this.rearGirdle;
    const yaw = leg.front ? this.yaw : this.hipYaw;
    const lat = (leg.pos.x - g.x) * Math.cos(yaw) - (leg.pos.z - g.z) * Math.sin(yaw); // + = 왼쪽
    return Math.abs(lat - (leg.front ? TRACK.front : TRACK.hind) * leg.side);
  }

  /** 디딘 발이 거들의 중립 위치보다 몸 진행 방향으로 얼마나 뒤처졌는지 (m) */
  private lagBehind(leg: Leg) {
    const g = leg.front ? this.frontGirdle : this.rearGirdle;
    const yaw = leg.front ? this.yaw : this.hipYaw;
    const nf = leg.front ? NEUTRAL_FWD.front : NEUTRAL_FWD.hind;
    return (g.x - leg.pos.x) * Math.sin(yaw) + (g.z - leg.pos.z) * Math.cos(yaw) + nf;
  }

  private touchdown(leg: Leg) {
    leg.pos.copy(leg.targetPos);
    leg.planted = true;
    leg.u = 0;
    leg.plantYaw = leg.front ? this.yaw : this.hipYaw;
    if (leg.front) (leg.lastPrint ??= new THREE.Vector3()).copy(leg.pos);
    this.stats.steps++;
    this.onTouchdown?.(leg);
  }

  /**
   * 착지점 예측: 다음 디딤의 한가운데 시점에 거들(어깨/엉덩이)이 있을 위치 바로 아래.
   * u = 현재 스윙 진행도.
   */
  footTarget(leg: Leg, u: number, out: THREE.Vector3): THREE.Vector3 {
    // 몸이 단 앞에서 기다리는 중이면 앞발은 단 위로 (몸보다 발이 먼저 올라간다)
    const hold = leg.front ? this.stepHold : this.rearHold;
    if (hold) {
      const st = this.stepUpTarget(leg, hold, out);
      if (st) return st;
    }
    const g = leg.front ? this.frontGirdle : this.rearGirdle;
    const gv = leg.front ? this.frontVel : this.rearVel;
    const yaw0 = leg.front ? this.yaw : this.hipYaw;
    const f = Math.max(this.freq, 0.6);
    const duty = this.legDuty(leg);
    const tAhead = ((1 - u) * (1 - duty) + 0.5 * duty) / f;
    const unbend = leg.front ? 0 : this.unbendRate();
    const spin = this.fold && !leg.front ? this.fold.rate : this.yawRate + this.pivotRate + unbend; // 돌 때 엉덩이는 제 빠르기로
    const yaw = yaw0 + spin * tAhead * 0.5;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const nf = leg.front ? NEUTRAL_FWD.front : NEUTRAL_FWD.hind;
    // 왼쪽(+1) = 오른쪽 벡터의 반대. 돌 때 뒷발은 원 바깥쪽으로 내디뎌 엉덩이를 밀어 돌린다
    const turnOut = leg.front ? 0 : clamp(spin * 0.03, -0.03, 0.03);
    const tr = (leg.front ? TRACK.front : TRACK.hind) * -leg.side + turnOut;
    // 속도가 바뀌는 중이면(출발·멈춤) 그만큼 내다본다: 지금 속도로만 재면 출발 첫걸음이 너무 가까이 떨어져
    // 몸이 그 발을 25cm 넘게 지나치도록 디딤이 이어졌다 (앞발이 엉덩이 밑까지 처져 다리 오차 5~12cm)
    const dv = clamp(this.speedCmd - this.speed, -1.2 * tAhead, 0.45 * tAhead);
    const lead = this.jump ? 0 : 0.5 * dv * tAhead;
    const fwx = Math.sin(yaw0);
    const fwz = Math.cos(yaw0);
    let x = g.x + gv.x * tAhead + fwx * lead + fx * nf - fz * tr;
    let z = g.z + gv.z * tAhead + fwz * lead + fz * nf + fx * tr;
    if (unbend !== 0) {
      // 서서 몸을 펴는 중: 엉덩이가 몸 가운데를 축으로 돌아갈 자리로 디딘다 (제자리에 디디면 발을 들 까닭이 없어 꺾인 채 굳는다)
      const a = unbend * tAhead;
      x += (this.chest.z - this.pelvis.z) * -0.5 * a;
      z += (this.chest.x - this.pelvis.x) * 0.5 * a;
    } else if (!leg.front) {
      // 뒷발은 같은 쪽 앞발 자국에 거의 그대로 놓는다 (direct register)
      const fl = leg.side === 1 ? this.legs[0] : this.legs[1];
      if (fl.lastPrint) {
        const dx = fl.lastPrint.x - x;
        const dz = fl.lastPrint.z - z;
        if (dx * dx + dz * dz < 0.05 * 0.05) {
          x += dx * 0.6;
          z += dz * 0.6;
        }
      }
    }
    // 좌우 발이 엇갈리지 않게: 짝 발(같은 거들의 반대쪽 발)보다 2.5cm 넘게 제 쪽에 딛는다.
    // 몸이 빠르게 돌 때 발마다 따로 착지점을 정하면 바깥 발이 안쪽 발 너머로 넘어간다
    const mate = this.legs[MATE[leg.id]];
    {
      const mp = mate.planted ? mate.pos : mate.targetPos;
      const lat = ((x - mp.x) * fz - (z - mp.z) * fx) * leg.side; // + = 제 쪽
      const GAP = 0.025;
      if (lat < GAP) {
        // 최대 4cm 까지만, 그리고 밀어낸 곳이 같은 높이(같은 면)일 때만 — 벽 속·낭떠러지로 밀지 않는다
        const push = Math.min(GAP - lat, 0.04);
        const nx = x + fz * push * leg.side;
        const nz = z - fx * push * leg.side;
        if (Math.abs(this.room.heightAt(nx, nz) - this.room.heightAt(x, z)) < 0.005) {
          x = nx;
          z = nz;
        }
      }
    }
    // 방석 위에서 돌 때 바깥쪽 뒷발이 방석 앞으로 나가 거기 놓인 물건을 스치지 않게 한다
    if (!leg.front && Math.abs(x) < 0.42 && g.z < this.room.edge) z = Math.min(z, this.room.edge);
    // 디딜 수 있는 곳인지: 거들 밑 지면, 짝 발(같은 거들의 반대쪽 발)과 높이 차가 다리로 감당할 만해야 한다
    const gx = g.x + gv.x * tAhead;
    const gz = g.z + gv.z * tAhead;
    const mateH = (mate.planted ? mate.pos.y : mate.targetPos.y) - PAW_H;
    let gh = this.room.heightAt(gx, gz);
    // 거들이 모서리 바로 위라 아래 높이가 애매하면, 이 발과 짝 발이 함께 딛고 있는 면을 믿는다
    const ownH = (leg.planted ? leg.pos.y : leg.liftPos.y) - PAW_H;
    if (mate.planted && Math.abs(gh - mateH) > 0.1 && Math.abs(ownH - mateH) < 0.01) gh = mateH;
    // 반대편 거들(앞발이면 뒷발들)의 높이: 몸 길이 안에서 감당할 수 있는 높이 차는 한계가 있다
    const [o1, o2] = leg.front ? [this.legs[2], this.legs[3]] : [this.legs[0], this.legs[1]];
    const otherH = ((o1.planted ? o1.pos.y : o1.targetPos.y) + (o2.planted ? o2.pos.y : o2.targetPos.y)) / 2 - PAW_H;
    const okH = (h: number) => Math.abs(h - gh) <= 0.16 && Math.abs(h - mateH) <= 0.17 && Math.abs(h - otherH) <= 0.3;
    const ok = (px: number, pz: number) => okH(this.room.heightAt(px, pz));
    if (!ok(x, z)) {
      // 원래 착지점 주변(보폭을 줄이는 쪽 위주 + 좌우)을 훑어서 조건을 만족하는 가장 가까운 곳을 고른다.
      // 없으면 높이 조건을 가장 덜 어기는 곳. (예: 짝 발이 2칸 위에 있는데 바닥으로 내려가려 할 때 → 1칸 아래 계단에)
      const lx = fz;
      const lz = -fx; // 왼쪽(오른쪽 벡터의 반대) — 몸 기준 좌우 탐색용
      let best = Infinity;
      let bx = x;
      let bz = z;
      let worstBest = Infinity;
      for (let a = -2; a <= 7; a++) {
        const along = -a * 0.02; // + = 앞, − = 뒤 (보폭 줄이기)
        for (let b = -3; b <= 3; b++) {
          const side = b * 0.02;
          const px = x + fx * along + lx * side;
          const pz = z + fz * along + lz * side;
          const h = this.room.heightAt(px, pz);
          const cost = along * along * 0.7 + side * side;
          if (okH(h)) {
            if (cost < best) [best, bx, bz] = [cost, px, pz];
          } else if (best === Infinity) {
            const viol = Math.max(0, Math.abs(h - gh) - 0.16) + Math.max(0, Math.abs(h - mateH) - 0.17) + Math.max(0, Math.abs(h - otherH) - 0.3);
            if (viol * 10 + cost < worstBest) [worstBest, bx, bz] = [viol * 10 + cost, px, pz];
          }
        }
      }
      x = bx;
      z = bz;
    } else if (mate.planted && Math.abs(mateH - gh) < 0.01 && Math.abs(this.room.heightAt(x, z) - mateH) > 0.01) {
      // 짝 발이 몸 아래와 같은 면에 있는데 이 발만 다른 높이로 가려 하면, 6cm 안에 같은 높이로 디딜 곳이 있으면 거기를 쓴다.
      // → 한 발만 다른 높이에 오래 걸쳐 있지 않고, 두 발이 연달아 같이 올라가거나 내려간다
      const lx = fz;
      const lz = -fx;
      const x0 = x;
      const z0 = z;
      let best = Infinity;
      for (let a = -3; a <= 3; a++) {
        for (let b = -1; b <= 1; b++) {
          const px = x0 + fx * a * 0.02 + lx * b * 0.02;
          const pz = z0 + fz * a * 0.02 + lz * b * 0.02;
          const h = this.room.heightAt(px, pz);
          if (Math.abs(h - mateH) > 0.005 || !okH(h)) continue;
          const cost = a * a + b * b;
          if (cost < best) [best, x, z] = [cost, px, pz];
        }
      }
    }
    // 모서리를 피해 옮길 때도 같은 조건을 지킨다 (옮기다 낭떠러지로 떨어지지 않게)
    const h0 = this.room.heightAt(x, z);
    this.room.safeFoothold(x, z, fx, fz, out, ok(x, z) ? okH : (h) => Math.abs(h - h0) < 0.005);
    // 마지막 안전장치: 벽 속(방 밖)이나, 발 하나로는 못 딛는 높이(22cm 넘게 위, 32cm 넘게 아래)로는 딛지 않는다.
    // (방석 8cm 부터 점프로 오르는 건 길찾기가 정한다 — 몸이 이미 방석 위를 지나는데 발만 바닥에 묶여 있으면 안 되므로
    //  발 하나는 낮은 모서리를 딛을 수 있다)
    // 넘으면 지금 발과 목표 사이에서 딛을 수 있는 중간 단(예: 계단 한 칸)을 찾고, 없으면 제자리
    const src = leg.planted ? leg.pos : leg.liftPos;
    const cur = src.y - PAW_H;
    // 위로는 걸어 오를 수 있는 높이(9cm)까지만, 아래로도 걸어 내려갈 수 있는 높이까지만.
    // 단, 몸(거들) 아래가 이미 그 높이면 따라간다 (점프 착지 뒤 등).
    // (예전엔 아래로는 몸과 상관없이 32cm 까지 디뎌, 책상 위에서 돌다 앞발 하나가 30cm 아래 스툴로 내려가 몸이 책상 모서리에
    //  11cm 끌려 박히고, 단상 옆에서 앞발 하나만 계단 아래 칸에 서 있었다)
    const reachable = (h: number) =>
      h < 2 && cur - h <= 0.32 &&
      (h - cur <= this.nav.maxUp + 0.005 || (Math.abs(h - gh) < 0.01 && h - cur <= 0.22)) &&
      (cur - h <= this.nav.maxDown + 0.005 || Math.abs(h - gh) < 0.01);
    if (!reachable(out.y)) {
      const tx = out.x;
      const tz = out.z;
      let found = false;
      for (let k = 1; k <= 8 && !found; k++) {
        const t = 1 - k / 9;
        const px = lerp(src.x, tx, t);
        const pz = lerp(src.z, tz, t);
        const h = this.room.heightAt(px, pz);
        if (!reachable(h)) continue;
        this.room.safeFoothold(px, pz, fx, fz, out, (y) => Math.abs(y - h) < 0.005);
        found = reachable(out.y);
      }
      if (!found) {
        out.copy(src);
        return out;
      }
    }
    out.y += PAW_H;
    return out;
  }

  /** 스윙 경로 아래 지형 윤곽: 모서리 근처는 넓혀서(dilate) 발이 걸리지 않게 */
  computeEnv(leg: Leg) {
    const a = leg.liftPos;
    const b = leg.targetPos;
    this.room.sampleLine(a.x, a.z, b.x, b.z, ENV_N, _envRaw);
    const spacing = Math.hypot(b.x - a.x, b.z - a.z) / ENV_N;
    const k = spacing > 1e-4 ? Math.min(3, Math.ceil(0.014 / spacing)) : 0;
    let mx = 0;
    for (let i = 0; i <= ENV_N; i++) {
      let m = _envRaw[i];
      if (i > 0 && i < ENV_N) {
        for (let j = Math.max(0, i - k); j <= Math.min(ENV_N, i + k); j++) m = Math.max(m, _envRaw[j]);
      }
      leg.env[i] = m;
      mx = Math.max(mx, m);
    }
    leg.envMax = mx;
  }

  /** 스윙 궤적: 올라갈 땐 '먼저 들고 → 앞으로 뻗어 → 위에 놓기', 내려갈 땐 '앞으로 뻗고 → 내리기' */
  swingPos(leg: Leg, s: number, out: THREE.Vector3) {
    const a = leg.liftPos;
    const b = leg.targetPos;
    const climb = Math.max(0, leg.envMax + PAW_H - a.y);
    const delay = clamp01(climb / 0.12) * 0.2;
    const h = smootherstep((s - 0.05 - delay) / (0.87 - delay));
    out.x = lerp(a.x, b.x, h);
    out.z = lerp(a.z, b.z, h);
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    // 다리는 앞뒤로만 움직이지 않는다: 스윙 중 발이 살짝 바깥으로 호를 그린다 (3D 뒷다리 운동학, 2018)
    if (dist > 0.02) {
      const w = (leg.front ? 0.006 : 0.009) * Math.sin(Math.PI * h) * leg.side;
      out.x += ((b.z - a.z) / dist) * w;
      out.z -= ((b.x - a.x) / dist) * w;
    }
    const clear = (leg.front ? 0.026 : 0.02) * (0.4 + 0.6 * clamp01(dist / 0.14)) + 0.004;
    const peak = Math.max(a.y, b.y, leg.envMax + PAW_H) + clear;
    const pk = 0.38 + delay * 0.4;
    const nominal = s < pk
      ? lerp(a.y, peak, Math.sin((s / pk) * Math.PI * 0.5))
      : lerp(peak, b.y, smoothstep((s - pk) / (1 - pk)));
    const fi = h * ENV_N;
    const i0 = Math.min(ENV_N - 1, Math.floor(fi));
    const env = lerp(leg.env[i0], leg.env[i0 + 1], fi - i0);
    const margin = clear * 0.6 * smoothstep(h / 0.15) * (1 - smoothstep((h - 0.85) / 0.15));
    const y = Math.max(nominal, env + PAW_H + margin);
    this.keepOutOfWall(leg, out);
    out.y = Math.max(y, this.room.heightAt(out.x, out.z) + PAW_H);
  }

  /**
   * 스윙 중인 발이 벽 속(방 밖)으로 들어가지 않게: 들어갔으면 뗀 자리 쪽으로 되돌린다.
   * (책상 위 벽 가까이에서 돌 때 엉덩이가 벽 쪽으로 밀리며 뒷발이 벽 선을 넘었고, 벽 높이(3m)를 지면으로 읽어 발이 3m 로 튀었다)
   */
  private keepOutOfWall(leg: Leg, p: THREE.Vector3) {
    if (this.room.heightAt(p.x, p.z) < 2) return;
    const a = leg.liftPos;
    for (let k = 1; k <= 10; k++) {
      const x = lerp(p.x, a.x, k / 10);
      const z = lerp(p.z, a.z, k / 10);
      if (this.room.heightAt(x, z) < 2) {
        p.x = x;
        p.z = z;
        return;
      }
    }
    p.x = a.x;
    p.z = a.z;
  }

  /** 몸 높이 계산용 발 높이: 스윙 중인 발은 착지할 높이를 미리 반영 (몸이 먼저 내려가/올라가 준비) */
  private supportY(leg: Leg) {
    return (leg.planted ? leg.pos.y : lerp(leg.liftPos.y, leg.targetPos.y, smoothstep(leg.u / 0.65))) - PAW_H;
  }

  /** 디딤 중인 발 중 가장 낮은 발 (몸이 이보다 높으면 다리가 안 닿는다) */
  private minPlanted(a: Leg, b: Leg) {
    let m = Infinity;
    if (a.planted) m = Math.min(m, a.pos.y - PAW_H);
    if (b.planted) m = Math.min(m, b.pos.y - PAW_H);
    return m;
  }

  // ── 3. 몸통: 지형 → 앞/뒤 높이 (발은 허락만) → 척추 ─────────────────

  private solveBody(dt: number) {
    if (this.bodyOverride) {
      // 점프 중: 몸 높이는 점프 궤적이 정한다
      this.frontY = this.bodyOverride.frontY;
      this.rearY = this.bodyOverride.rearY;
      this.hf.reset(this.frontY);
      this.hr.reset(this.rearY);
      this.groundF = this.groundR = NaN;
      this.pushF.set(0, 0, 0);
      this.pushR.set(0, 0, 0);
    } else {
      this.updateBodyHeights(dt);
    }
    this.solveSpine(dt);
  }

  /**
   * 거들(어깨·엉덩이) 아래 지형 높이. 한 점이 아니라 몸 폭·길이만큼의 바닥을 고르게 본다 → 모서리를 지날 때 완만한 경사로.
   * 기준점보다 19cm 넘게 높거나 낮은 곳(벽·가구 옆면·낭떠러지)은 몸이 올라탈 면이 아니므로 기준 높이로 본다.
   */
  private terrainUnder(x: number, z: number, yaw: number) {
    const hc = this.room.heightAt(x, z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let sum = hc * 2;
    let w = 2;
    for (const [a, b] of TERRAIN_TAPS) {
      const h = this.room.heightAt(x + fx * a + fz * b, z + fz * a - fx * b);
      sum += Math.abs(h - hc) <= 0.19 ? h : hc;
      w += 1;
    }
    return sum / w;
  }

  /**
   * 몸 높이: 몸이 먼저 정하고 발은 허락만 한다.
   * 1) 어깨·엉덩이 아래 지형 + 서 있는 높이 → 몸이 가고 싶은 높이
   * 2) 발이 허락하는 범위로 자름: 딛고 있는 가장 낮은 발이 닿는 높이까지만 오르고(앞발이 위에 올라서야 가슴이 오른다),
   *    가장 높은 발 위로 다리가 접힐 수 있는 높이 아래로는 내려가지 않는다
   * 예전처럼 발 높이의 평균을 쓰지 않으므로, 한 발이 방석 모서리를 디뎌도 몸은 흔들리지 않는다.
   */
  private updateBodyHeights(dt: number) {
    const [LF, RF, LH, RH] = this.legs;
    const f1 = this.supportY(LF);
    const f2 = this.supportY(RF);
    const r1 = this.supportY(LH);
    const r2 = this.supportY(RH);
    // 지형 높이는 표본이 모서리를 넘을 때마다 계단식으로 바뀐다 → 한 번 더 걸러 매끄럽게
    const gF = this.terrainUnder(this.frontGirdle.x, this.frontGirdle.z, this.yaw);
    const gR = this.terrainUnder(this.rearGirdle.x, this.rearGirdle.z, this.hipYaw);
    if (Number.isNaN(this.groundF)) this.groundF = gF;
    if (Number.isNaN(this.groundR)) this.groundR = gR;
    this.groundF = lerp(this.groundF, gF, damp(8, dt));
    this.groundR = lerp(this.groundR, gR, damp(8, dt));
    let tf = this.groundF + this.NF;
    let tr = this.groundR + this.NR;
    // 몸 아랫면(배·가슴)이 단 모서리에 닿지 않을 높이 — 아래 한계. 모서리를 넘는 동안 등을 둥글게도 한다(solveSpine)
    const need = this.clearanceNeed(0.03);
    this.clearNeedMid = need.mid;
    // (닿을 게 없을 땐 걸지 않는다 — 예전엔 need 가 0 이어도 '지금 높이 아래로는 못 내려감'이 되어
    //  걸을 때 엉덩이를 드는 값이 매 프레임 쌓여 엉덩이가 1~2cm 떠 있었다)
    if (need.front > 0 || need.mid > 0) tf = Math.max(tf, this.frontY + need.front + 0.5 * need.mid);
    if (need.rear > 0 || need.mid > 0) tr = Math.max(tr, this.rearY + need.rear + 0.5 * need.mid);
    // 발의 허락: 낮은 쪽 발이 닿는 높이까지만. 위 한계로 딱 자르지 않고 부드럽게 다가간다 (Johansen 2009, §7.4.2)
    // 뒷발은 발꿈치를 들어 조금 더 닿지만, 발이 몸 뒤로 멀리 처져 있으면 그만큼 덜 닿는다
    const lagR = Math.max(this.lagBehind(LH), this.lagBehind(RH));
    const reachF = Math.min(f1, f2) + this.NF + 0.008;
    const reachR = Math.min(r1, r2) + this.NR + 0.04 - 0.3 * Math.max(0, lagR - 0.05);
    // 몸이 모서리를 넘으려면 더 높아야 하는데 발이 아직 그만큼 못 올려 주면 → 몸은 앞으로 가지 않고 발을 기다린다
    // (넘을 모서리가 없을 땐 걸지 않는다 — 평평한 곳을 걸으면서도 걸음마다 멈칫했다)
    const shortF = need.front > 0 ? this.frontY + need.front - reachF : 0;
    const shortR = need.rear > 0 ? this.rearY + need.rear - reachR : 0;
    this.bodyShort = Math.max(shortF, shortR, 0);
    // 엉덩이가 모자라면 뒷발을 앞쪽 단 위로 올린다 (앞발 먼저 올리기와 같은 원리). 두 뒷발이 다 올라가면 끝
    const lowR = Math.min(LH.planted ? LH.pos.y : LH.targetPos.y, RH.planted ? RH.pos.y : RH.targetPos.y) - PAW_H;
    if (this.rearHold && (lowR >= this.rearHold.h - 0.005 || !this.path)) this.rearHold = null;
    if (!this.rearHold && this.path && this.rearY + need.rear - reachR > 0.004) {
      this.rearHold = this.findStepAhead(this.rearGirdle, this.hipYaw, lowR, 0.12);
    }
    tf = softCap(tf, reachF, 0.015);
    tr = softCap(tr, reachR, 0.015);
    // 높은 쪽 다리가 접히는 한계보다 낮을 수는 없다
    tf = Math.max(tf, Math.max(f1, f2) + 0.11);
    tr = Math.max(tr, Math.max(r1, r2) + 0.11);
    // 앞다리는 목 밑동이 아니라 5cm 뒤의 견갑골에 매달려 있다: 몸이 앞으로 기울면 어깨가 그만큼 높아지므로 보정
    tf += 0.05 * clamp((tf - tr) / this.chordRest, -1, 1);
    // 몸통 기울기 한계 (약 58°): 앞뒤 높이 차가 너무 크면 양쪽에서 반씩 줄인다
    const maxDy = this.chordRest * 0.85;
    const over = Math.abs(tf - tr) - maxDy;
    if (over > 0) {
      if (tf < tr) {
        // 내려갈 때: 앞다리는 이미 많이 굽어 있으니 뒷다리를 더 굽혀 엉덩이를 낮춘다
        tr -= over * 0.75;
        tf += over * 0.25;
      } else {
        tf -= over * 0.5;
        tr += over * 0.5;
      }
    }
    // 걸을 때 몸이 살짝 오르내림 (각 거들의 디딤 중간에서 가장 높다)
    // 살금살금: 고양이는 효율보다 은밀함 — 몸을 거의 오르내리지 않고, 빨라질수록 더 웅크린다 (Bishop 등 2008)
    // (2mm 로 했더니 몸이 레일 위를 미끄러지듯 보였다 → 6mm: 어깨가 약 1.2cm 오르내림. 실제 걷는 고양이 어깨 높이 변화 3~4%)
    const bob = WALK_BODY.bob * clamp01(this.speed / 0.3);
    tf += bob * Math.cos(4 * Math.PI * (this.phase - 0.25 - this.duty * 0.5));
    tr += bob * Math.cos(4 * Math.PI * (this.phase - this.duty * 0.5));
    // 서 있을 때 숨쉬기 (분당 약 27번): 가슴이 ±1.8mm, 엉덩이는 조금 늦게 ±0.8mm. 걷기 시작하면 사라진다
    this.breathPh += dt * Math.PI * 2 * 0.45;
    const idleK = 1 - clamp01(this.speed / 0.08);
    tf += 0.0018 * Math.sin(this.breathPh) * idleK;
    tr += 0.0008 * Math.sin(this.breathPh + 0.4) * idleK;
    const slope = this.slopeAmount();
    // 걸을 때 웅크림은 앞(어깨)에만. 엉덩이는 오히려 살짝 들어 등이 수평~약간 앞으로 기울게 (뒤가 처져 무거워 보이지 않게)
    const walkK = clamp01(this.speed / 0.3);
    // 앞 1.2 → 2cm: 엉덩이가 위로 쌓이던 버그(위 clearance)를 고친 뒤 몸이 덜 숙여져, 거의 곧게 선 모델 앞다리가
    // 보폭 끝에서 모자랐다 (10분 ×3: 3cm 넘는 다리 오차 1.2cm 일 때 평균 511, 2cm 일 때 241 프레임)
    tf -= 0.02 * walkK + 0.015 * slope;
    tr += 0.008 * walkK - 0.015 * slope;
    // 내리막: 앞다리를 더 굽혀 제동한다
    if (tf < tr - 0.03) tf -= 0.012 * slope;
    this.dbg.tf = tf;
    this.dbg.tr = tr;
    this.frontY = this.hf.update(tf, 15, dt);
    this.rearY = this.hr.update(tr, 15, dt);
    // 딛고 있는 발이 닿지 않을 만큼 몸이 떠 있으면 즉시 낮춘다
    const capF = this.minPlanted(LF, RF) + this.NF + 0.012 + 0.05 * clamp((this.frontY - this.rearY) / this.chordRest, -1, 1);
    if (this.frontY > capF) {
      this.hf.value = this.frontY = capF;
      this.hf.vel = Math.min(this.hf.vel, 0);
    }
    const capR = this.minPlanted(LH, RH) + this.NR + 0.045;
    if (this.rearY > capR) {
      this.hr.value = this.rearY = capR;
      this.hr.vel = Math.min(this.hr.vel, 0);
    }
  }

  /** 서 있을 때 앞뒤 기울기(rad)에 맞는 등 굽힘 */
  standArch(chordPitch: number) {
    return clamp(-0.7 * chordPitch, -0.45, 0.42);
  }

  /** 앞/뒤 기준점과 높이 → 골반·척추 자세, 거들 위치/속도 */
  private solveSpine(dt: number) {
    walkBody(this.phase, this.legs[0].phaseOffset, this.legDuty(this.legs[0]), this.legDuty(this.legs[2]), this.wb);
    const F = _F.set(this.chest.x, this.frontY, this.chest.z);
    const P = _P.set(this.pelvis.x, this.rearY, this.pelvis.z);
    // 걸을 때 몸이 디딘 발 쪽으로 실린다: 왼뒷발이 떠 있으면 엉덩이가 오른쪽으로 1cm, 가슴은 앞발 박자에 맞춰 7mm
    // (예전엔 0 — 두 발로 서는 순간에도 몸이 전혀 쏠리지 않아 레일 위를 가는 것처럼 보였다)
    {
      const s = this.gait(0.25);
      if (s > 0) {
        P.addScaledVector(rightFromYaw(this.hipYaw, _latP), -WALK_BODY.swayP * s * this.wb.loadH);
        F.addScaledVector(rightFromYaw(this.yaw, _latC), -WALK_BODY.swayC * s * this.wb.loadF);
      }
    }
    const fr = _d.subVectors(F, P).normalize();
    this.chordYaw = Math.atan2(fr.x, fr.z);
    const right = rightFromYaw(this.chordYaw, _r);
    // 엉덩이 쪽 휨: 자취를 따라 엉덩이가 향하던 방향. 가슴 쪽 휨과 같은 방향, 그보다 크지 않게 (활 모양)
    {
      const bendC = wrapAngle(this.yaw - this.chordYaw);
      let target = 0;
      if (this.bodyOverride === null && !Number.isNaN(this.hipTrailYaw)) {
        const r = wrapAngle(this.chordYaw - this.hipTrailYaw);
        if (Math.sign(r) === Math.sign(bendC)) target = Math.sign(r) * Math.min(Math.abs(r), Math.abs(bendC));
      }
      // 멈추면 자취가 지워져 목표가 바로 0 이 된다. 디딘 발이 따라 디딜 수 있게 천천히 푼다
      const loosen = Math.abs(target) < Math.abs(this.rearBend) && this.speed < 0.05;
      // 앉다가 말고 되돌아올 땐 풀었던 휨을 온 길대로 되살린다 (곧은 채 돌아오면 어깨가 옆으로 밀려 앞발이 닿지 않는다)
      const at = this.sit?.enterAt ?? null;
      const past = this.sitBends;
      // 앉는 동안엔 앉은 진행도가 나아간 만큼만 푼다 (앉다가 막 말아 느려진 사이에 많이 풀리면 되돌아올 때 튄다)
      const step = at === null ? dt : Math.max(0, at - past[past.length - 1].t);
      const next = lerp(this.rearBend, target, damp(7, step));
      const i = at === null ? -1 : past.findIndex((b) => b.t > at);
      if (at !== null && i > 0) this.rearBend = lerp(past[i - 1].bend, past[i].bend, (at - past[i - 1].t) / (past[i].t - past[i - 1].t));
      else {
        this.loosenRate = Math.min(1, this.loosenRate + 3 * step);
        this.rearBend = loosen ? this.rearBend + clamp(next - this.rearBend, -this.loosenRate * step, this.loosenRate * step) : next;
        if (at !== null) past.push({ t: at, bend: this.rearBend });
      }
      this.hipYaw = this.chordYaw - this.rearBend;
    }

    const root = this.skel.root;
    root.position.set((F.x + P.x) / 2, 0, (F.z + P.z) / 2);
    basisQuat(forwardFromYaw(this.chordYaw, _f), right, root.quaternion);
    root.updateMatrixWorld(true);

    const pelvis = this.skel.bone('pelvis');
    setBoneWorldPos(pelvis, P);

    /*
     * 척추 앞뒤 휨 (arch). θ > 0 = 등이 위로 둥글게(굽힘), θ < 0 = 허리가 내려앉음(젖힘).
     * 같은 몸길이(시위)를 유지한 채 골반은 시위보다 θ/2 위를, 가슴은 θ/2 아래를 향하게 하고
     * 그 사이를 척추 4마디가 고르게 나눠 휜다.
     * - 오를 때(앞이 높을 때): 허리는 수평에 가깝고 가슴만 들린다 → θ < 0
     * - 내려갈 때: 등이 둥글게 말린다 → θ > 0
     * - 점프 중에는 점프가 정한다 (웅크림 굽힘 → 도약 젖힘 → 착지 굽힘)
     */
    const chordPitch = Math.asin(clamp(fr.y, -1, 1));
    let targetArch = this.archOverride ?? this.standArch(chordPitch);
    // 모서리가 배 밑에 있으면 허리를 내려앉히지 않고 등을 둥글게 (활의 가운데가 L·θ/8 만큼 올라간다)
    if (this.archOverride === null && this.clearNeedMid > 0) targetArch = Math.max(targetArch, Math.min(0.42, (8 * this.clearNeedMid) / this.chordRest));
    this.arch = lerp(this.arch, targetArch, damp(this.archOverride !== null ? 30 : 10, dt));
    const sway = this.gaitSway();
    const arch = this.arch + sway.arch;
    _u.copy(UP).addScaledVector(fr, -fr.y).normalize(); // 시위에 수직인 '위'
    // 옆으로 누우면(자기) 몸의 '위'(등 쪽)도 같이 굴린다 → 등 굽힘이 바닥과 나란한 면에서 일어나 몸이 말린다
    if (this.bodyRoll !== 0) _u.applyAxisAngle(fr, -this.bodyRoll);
    _dp.copy(fr).multiplyScalar(Math.cos(arch / 2)).addScaledVector(_u, Math.sin(arch / 2));
    basisQuat(_dp, right, _q).multiply(this.pelvisOffsetQ);
    _q.premultiply(_qa.setFromAxisAngle(_dp, sway.rollP - this.bodyRoll)); // 골반 좌우 기울기 (+ 옆으로 눕기)
    _q.premultiply(_qa.setFromAxisAngle(UP, sway.yawP - this.rearBend)); // 골반 회전 (스윙 다리 쪽 엉덩이가 앞으로) + 엉덩이 쪽 휨
    setBoneWorldQuat(pelvis, _q);

    // 좌우 휨 + 앞뒤 휨 + 가슴 기울기를 척추 4마디에 나눠서 (골반 회전은 척추가 되돌려 가슴은 그대로)
    this.bend = clamp(wrapAngle(this.yaw - this.chordYaw), -MAX_BEND, MAX_BEND);
    const n = this.spineBones.length;
    // 좌우 휨은 가슴 쪽에 더 많이: 어깨가 먼저 돌고 허리는 덜 휜다 (허리 → 가슴 순 12·20·30·38%)
    // 엉덩이 쪽 휨은 반대로 엉덩이 쪽 마디에 더 → 양쪽이 같으면 고른 활(U자)이 되어 척추 끝이 가슴 자리에 맞는다
    const latTotal = this.bend;
    // 걸음의 옆 물결은 따로: 가슴 자리가 옆으로 밀리지 않게 마디마다 푼다 (걷지 않으면 모두 0)
    if (this.waveLen.length === 0) {
      let prev: THREE.Object3D = pelvis;
      for (const b of this.spineBones) {
        this.waveLen.push(b.getWorldPosition(_a).distanceTo(prev.getWorldPosition(_b)));
        prev = b;
      }
    }
    spineWave(sway.yawP, sway.bend, this.waveLen, this.wave);
    const archPer = -arch / n;
    // 크게 휠수록 마디마다 고르게 (가슴 쪽 한 마디에 몰리면 한 점에서 꺾여 보인다)
    const even = clamp01((Math.abs(this.bend) + Math.abs(this.rearBend) - GAIT.evenBendFrom) / 0.8);
    const rollPer = (sway.rollC - sway.rollP) / n;
    for (let i = 0; i < n; i++) {
      const b = this.spineBones[i];
      b.quaternion
        .copy(this.skel.restLocalQ.get(b.name)!)
        .multiply(_qa.setFromAxisAngle(Z_AXIS, latTotal * lerp(LAT_WEIGHTS[i], 1 / n, even) + this.rearBend * lerp(LAT_WEIGHTS[n - 1 - i], 1 / n, even) + this.wave[i]))
        .multiply(_qb.setFromAxisAngle(X_AXIS, archPer))
        .multiply(_qc.setFromAxisAngle(Y_AXIS, rollPer));
    }
    pelvis.updateMatrixWorld(true);

    // 거들 위치/속도 (착지점 예측용)
    this.skel.bone('scapula_L').getWorldPosition(_a);
    this.skel.bone('scapula_R').getWorldPosition(_b);
    this.frontGirdle.addVectors(_a, _b).multiplyScalar(0.5);
    this.skel.bone('thigh_L').getWorldPosition(_a);
    this.skel.bone('thigh_R').getWorldPosition(_b);
    this.rearGirdle.addVectors(_a, _b).multiplyScalar(0.5);
    if (this.hasPrev && dt > 0) {
      _a.subVectors(this.frontGirdle, this.prevFront).divideScalar(dt).setY(0);
      this.frontVel.lerp(_a, damp(12, dt));
      _a.subVectors(this.rearGirdle, this.prevRear).divideScalar(dt).setY(0);
      this.rearVel.lerp(_a, damp(12, dt));
      // 몸이 기울며 골반이 자취 위를 미끄러질 때 생기는 순간 속도는 예측에 쓰지 않는다
      const vmax = this.speed * 1.3 + 0.12;
      this.frontVel.clampLength(0, vmax);
      this.rearVel.clampLength(0, vmax);
    }
    this.prevFront.copy(this.frontGirdle);
    this.prevRear.copy(this.rearGirdle);
    this.hasPrev = true;
  }

  /**
   * 걸을 때 몸통의 작은 흔들림 (걸음 위상에 맞춤). 몸통이 한 판처럼 굳어 보이지 않게.
   * - 골반: 뒷발이 공중에 있는 쪽 엉덩이가 살짝 내려간다
   * - 가슴: 앞발이 공중에 있는 쪽 어깨가 살짝 내려간다
   * - 척추: 걸음마다 좌우로 작게 물결치고, 한 걸음에 두 번 살짝 굽혔다 편다
   */
  /** 경사 정도 0..1 (앞뒤 높이 차 2cm → 0, 17cm → 1) */
  private slopeAmount() {
    return clamp01((Math.abs(this.frontY - this.rearY - (this.NF - this.NR)) - 0.02) / 0.15);
  }

  /** 목을 앞으로 뻗어 낮춘 정도 (0 = 서 있음, 1 = 걷는 중) */
  private neckLow = 0;
  /** 골반부터 가슴까지 척추 마디 길이 (처음 한 번 잰다) / 이번 프레임의 마디별 옆 물결 (rad) */
  private readonly waveLen: number[] = [];
  private readonly wave: number[] = [];
  /** 네 발의 디딤에서 끌어낸 이번 프레임의 온몸 박자 (walkBody.ts) */
  private readonly wb = { loadF: 0, loadH: 0, reachF: 0, reachH: 0 };

  private gaitSway() {
    const s = this.gait(0.25);
    const out = this.swayOut;
    if (s <= 0) {
      out.rollP = out.rollC = out.bend = out.yawP = 0;
      out.arch = this.jump ? 0 : 0.012 * Math.sin(this.breathPh + 0.6); // 숨에 맞춰 등이 아주 조금 굽었다 펴짐
      return out;
    }
    const w = this.wb;
    // + 회전 = 몸 윗면이 오른쪽으로 기움(오른쪽이 내려감). 왼뒤(LH 위상 0) 스윙 중 → 왼쪽이 내려가야 하므로 −
    out.rollP = WALK_BODY.rollP * s * w.loadH;
    out.rollC = WALK_BODY.rollC * s * w.loadF;
    // 가슴은 앞발을, 골반은 뒷발을 따라 돈다. 그 차이를 척추가 나눠 가져 등이 물결친다 (+yaw = 왼쪽이 뒤로)
    out.bend = -WALK_BODY.yawC * s * w.reachF;
    out.arch = 0.02 * s * Math.cos(this.phase * 4 * Math.PI);
    out.yawP = -WALK_BODY.yawP * s * w.reachH;
    return out;
  }

  // ── 4. 다리 IK ─────────────────────────────────────────────────

  private solveLegs(dt: number) {
    for (const leg of this.legs) {
      if (leg.front) this.solveFront(leg, dt);
      else this.solveHind(leg, dt);
    }
  }

  private stanceProgress(leg: Leg) {
    if (this.freq === 0) return -1;
    const p = frac(this.phase - leg.phaseOffset);
    const duty = this.legDuty(leg);
    if (p < duty) return p / duty;
    // 뗄 때가 됐는데 다른 발을 기다리는 동안엔 뒤꿈치를 든 채로 있는다 (내렸다가 다시 들면 발목이 튄다)
    return leg.cycleDone || this.speed < 0.02 ? -1 : 1;
  }

  /** 이 다리의 디딤 비율: 뒷발은 앞발보다 일찍 떼어 몸 뒤로 길게 끌리지 않는다 (닿는 박자는 같다) */
  private legDuty(leg: Leg) {
    return leg.front ? this.duty : Math.max(0.4, this.duty - GAIT.hindLiftLead);
  }

  /** 든 발의 끝은 디뎠던 방향에서 몸이 향한 쪽으로 서서히 돈다 */
  private turnLiftedPaw(leg: Leg, yaw: number, dt: number) {
    // 크게 비틀린 발도 드는 순간 홱 돌지 않게 초당 약 700° 까지만
    if (!leg.planted) leg.plantYaw = wrapAngle(leg.plantYaw + clamp(wrapAngle(yaw - leg.plantYaw) * damp(18, dt), -12 * dt, 12 * dt));
  }

  private solveFront(leg: Leg, dt: number) {
    const ch = leg.chain;
    const fwd = forwardFromYaw(this.yaw, _f);
    const right = rightFromYaw(this.yaw, _r);
    this.turnLiftedPaw(leg, this.yaw, dt);
    const fwdP = forwardFromYaw(leg.plantYaw, _f2);
    const P = leg.pos;

    // 앞발목: 디딤 후반에 발꿈치를 들고(−), 스윙 중엔 접는다
    const st = leg.planted ? this.stanceProgress(leg) : -1;
    let target: number;
    // 디딤 중 발허리 기울기 약 19°: 아래팔이 수직일 때 손목이 약 20° 꺾이는 각 (Caliebe 등 1991: 손목 ≈ 200°)
    // 스윙 끝~디딤 초반엔 손목을 곧게 편 채(발허리 = 아래팔과 한 줄) 딛고, 체중이 실리며 디딤 30% 까지 서서히 꺾인다
    const el = ch.b.getWorldPosition(_t);
    const wr = ch.c.getWorldPosition(_c);
    const lean = clamp(Math.atan2(_d.subVectors(wr, el).dot(fwdP), el.y - wr.y), -0.6, 1.1); // 지난 프레임 아래팔 기울기
    if (leg.planted) {
      if (st < 0) target = 0.33;
      else {
        // 곧게 딛고(손목 0°) → 디딤 30% 까지 손목 20° 로 꺾임 → 그 각을 지키며 아래팔을 따라감 → 70% 부터 발꿈치(손목 뒤 패드)를 든다
        const hold = clamp(lean + 0.35 * smoothstep(st / 0.3), -0.3, 1.1);
        target = lerp(hold, -0.3, smoothstep((st - 0.7) / 0.3));
      }
    } else {
      target = lerp(keyCurve(FRONT_SWING_ALPHA, leg.u), Math.max(0.33, lean), smoothstep((leg.u - 0.75) / 0.25));
      // 키프레임 스윙이면 손목 각도도 키 포즈대로 (발바닥이 뒤로 뒤집혔다가 착지 직전 펴짐)
      if (leg.keyed && this.keyedWalk) target = lerp(target, keyedAlpha(FRONT_SWING_KEYS, leg.u), leg.keyW);
    }
    // 쉬는 자세: 앞발허리를 정해진 각으로 (식빵 = 손목을 접어 발을 가슴 밑에)
    if (this.poseFront && leg.planted) target = lerp(target, this.poseFront.alpha, this.poseFront.w);
    leg.alpha = leg.planted ? lerp(leg.alpha, target, damp(20, dt)) : target;
    _w.copy(UP).multiplyScalar(Math.cos(leg.alpha)).addScaledVector(fwdP, -Math.sin(leg.alpha));
    this.leanDir(leg, dt);

    // 견갑골: 다리가 눌리면 등 위로 솟고 늘어나면 아래로 내려온다
    // (고양이는 쇄골이 거의 없어 어깨뼈가 근육에만 매달려 크게 움직인다 → 걸을 때 어깨가 오르내림)
    const scap = ch.scap!;
    const S = scap.getWorldPosition(_a);
    // 걸을 때는 다리가 접힌 정도가 아니라 디딤 박자를 따른다 (예전엔 발을 옮기며 다리를 접을 때 어깨뼈가 솟았다)
    const walkS = this.sit ? 0 : this.gait(0.25);
    const slide = lerp(clamp((0.258 - S.distanceTo(P)) / 0.06, -1, 1), WALK_BODY.scap * this.wb.loadF * leg.side, walkS);
    scap.position.copy(this.skel.restLocalPos.get(scap.name)!).addScaledVector(Z_AXIS, slide * 0.018);
    // 회전: 스윙 중엔 발을 따라 앞뒤로 (발이 앞이면 앞으로).
    // 디딤 중엔 아래팔(요골)이 정해진 각도로 서도록 견갑골 각을 거꾸로 푼다 — 앞다리 움직임은 견갑골이 주도한다(Fischer 등 2002).
    // 아래팔: 착지 때 약 17° 앞으로 기울었다가 디딤 40% 쯤 수직, 떼기 직전 약 26° 뒤로. 손목은 그 위에서 약 20° 꺾인다(Caliebe 등 1991)
    const rel = _t.subVectors(P, S).dot(fwd) - (NEUTRAL_FWD.front - 0.002);
    // 견갑골 회전 범위 ±0.6/0.7 → −0.35/0.4 rad: 예전엔 어깨 관절이 한 걸음에 위아래 6cm·앞뒤 7cm 움직여(약 55°) 펌프질처럼 보였다.
    // 실제 걷는 고양이의 견갑골 회전은 30~35° (Boczek-Funcke 등 1996)
    let ang = clamp(rel * 2.2, -0.3, 0.36);
    // 스윙 끝 무렵(60% 이후)부터는 착지 자세(아래팔 약 17° 앞으로)를 미리 맞춘다 → 착지 뒤 어깨가 크게 되돌아가지 않게
    const late = !leg.planted && !this.bodyOverride ? smoothstep((leg.u - 0.6) / 0.4) : 0;
    if ((leg.planted && !this.bodyOverride) || late > 0) {
      const phi = leg.planted ? (st < 0 ? 0.04 : lerp(0.3, -0.45, st)) : 0.3;
      // 원하는 팔꿈치 자리: 손목에서 아래팔 길이만큼, phi 만큼 기울여 위로 (스윙 중엔 착지할 곳 기준)
      const W0 = _c.copy(leg.planted ? P : leg.targetPos).addScaledVector(_w, ch.lc);
      const E = _end.copy(W0).addScaledVector(UP, ch.lb * Math.cos(phi)).addScaledVector(fwd, -ch.lb * Math.sin(phi));
      const solved = this.solveScapAngle(scap, ch.a.position, E, ch.la, ang);
      // 디딤 끝 8% 는 스윙 방식과 섞어 이음매가 튀지 않게
      const k = leg.planted ? (st < 0 ? 1 : smoothstep((1 - st) / 0.08)) : late;
      ang = lerp(ang, solved, k);
    }
    leg.scapAngle = lerp(leg.scapAngle, ang, damp(30, dt));
    scap.quaternion.copy(this.skel.restLocalQ.get(scap.name)!).multiply(_qa.setFromAxisAngle(X_AXIS, leg.scapAngle));
    scap.updateMatrixWorld(true);
    const J = ch.a.getWorldPosition(_b);
    const W = this.reachFix(J, P, _w, ch.lc, ch.la + ch.lb, _wp);
    this.keepAlpha(leg, W, fwdP);

    solveTwoBone(J, W, ch.la, ch.lb, _pole.copy(fwd).negate(), _mid, _end); // 팔꿈치는 뒤로
    aimBone(ch.a, _mid, right);
    aimBone(ch.b, _end, right);
    aimBone(ch.c, P, right);
    this.aimDigits(leg, fwdP, right, FRONT_CURL);
  }

  /**
   * 견갑골 회전각 θ: 어깨 관절(위팔뼈 머리)이 원하는 팔꿈치 E 에서 위팔 길이 la 만큼 떨어지게.
   * 견갑골 범위(−0.6 ~ 0.8 rad)를 훑어 거리 차가 0 이 되는 곳 중 지금(near)과 가장 가까운 곳, 없으면 가장 덜 어긋나는 곳.
   * (scap.position 은 이미 이번 프레임 값으로 놓여 있어야 한다)
   */
  private solveScapAngle(scap: THREE.Bone, armLocal: THREE.Vector3, E: THREE.Vector3, la: number, near: number) {
    const parentM = scap.parent!.matrixWorld;
    const qRest = this.skel.restLocalQ.get(scap.name)!;
    const f = (th: number) => {
      _q.copy(qRest).multiply(_qa.setFromAxisAngle(X_AXIS, th));
      _tmp.copy(armLocal).applyQuaternion(_q).add(scap.position).applyMatrix4(parentM);
      return _tmp.distanceTo(E) - la;
    };
    const LO = -0.3;
    const HI = 0.36;
    const N = 14;
    let best = near;
    let bestScore = Infinity;
    let prevT = LO;
    let prevF = f(LO);
    for (let i = 1; i <= N; i++) {
      const t = LO + ((HI - LO) * i) / N;
      const v = f(t);
      if (Math.sign(v) !== Math.sign(prevF)) {
        // 근 사이를 이분법으로
        let a = prevT;
        let b = t;
        let fa = prevF;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          const fm = f(m);
          if (Math.sign(fm) === Math.sign(fa)) [a, fa] = [m, fm];
          else b = m;
        }
        const root = (a + b) / 2;
        const score = Math.abs(root - near);
        if (score < bestScore) [best, bestScore] = [root, score];
      } else if (bestScore === Infinity || bestScore >= 10) {
        // 근이 없을 때 대비: 가장 덜 어긋나는 각 (점수는 10 이상으로 두어 진짜 근이 있으면 그쪽을 쓴다)
        const score = 10 + Math.abs(v);
        if (score < bestScore) [best, bestScore] = [t, score];
      }
      prevT = t;
      prevF = v;
    }
    return best;
  }

  private solveHind(leg: Leg, dt: number) {
    const ch = leg.chain;
    const fwd = forwardFromYaw(this.hipYaw, _f);
    const right = rightFromYaw(this.hipYaw, _r);
    this.turnLiftedPaw(leg, this.hipYaw, dt);
    const fwdP = forwardFromYaw(leg.plantYaw, _f2);
    const P = leg.pos;
    const H = ch.a.getWorldPosition(_b);

    /*
     * 판토그래프 다리: 고양이 뒷다리는 넓적다리뼈와 뒷발허리뼈가 거의 평행하게 움직인다.
     * 그래서 발이 뒤로 갈수록 다리 전체가 비스듬히 펴진다 (정강이만 눕지 않는다).
     * alpha(발허리 기울기) = 넓적다리 기울기 + δ 가 되도록 몇 번 반복해서 맞춘다.
     * 스윙 중에는 뒤꿈치를 더 접어 발을 끌어올린다.
     */
    // 디딤 후반: 발가락은 붙인 채 뒤꿈치를 들어 앞으로 밀어낸다 (push-off)
    const st = leg.planted ? this.stanceProgress(leg) : -1;
    const heelLift = this.jumpHeel ?? (st < 0 ? 0 : -0.5 * smoothstep((st - 0.5) / 0.5));
    const off = HIND_PANTO_DELTA + (leg.planted ? heelLift : keyCurve(HIND_SWING_FOLD, leg.u));
    let alpha = leg.alpha;
    let K = _wp;
    for (let it = 0; it < 4; it++) {
      _w.copy(UP).multiplyScalar(Math.cos(alpha)).addScaledVector(fwdP, -Math.sin(alpha));
      K = this.reachFix(H, P, _w, ch.lc, ch.la + ch.lb, _wp);
      solveTwoBone(H, K, ch.la, ch.lb, this.hindPole(fwd), _mid, _end); // 무릎은 앞으로
      _a.subVectors(_mid, H);
      const femur = Math.atan2(_a.dot(fwdP), -_a.dot(UP)); // 0 = 수직, + = 앞쪽으로 기울어짐
      alpha = lerp(alpha, clamp(femur + off, -1.1, 1.1), 0.7);
    }
    // 키프레임 스윙이면 발허리 각도도 키 포즈대로 (발목을 접어 발을 감아올렸다가 펴서 딛는다)
    if (!leg.planted && leg.keyed && this.keyedWalk) alpha = lerp(alpha, keyedAlpha(HIND_SWING_KEYS, leg.u), leg.keyW);
    // 쉬는 자세: 뒷발허리를 정해진 각으로 (앉기 = 바닥에 눕혀 뒤꿈치를 바닥에)
    if (this.poseHind && leg.planted) alpha = lerp(alpha, this.poseHind.alpha, this.poseHind.w);
    [leg.alpha, leg.alphaVel] = settle(leg.alpha, leg.alphaVel, alpha, FOOT_SPRING, dt);
    alpha = leg.alpha;
    _w.copy(UP).multiplyScalar(Math.cos(alpha)).addScaledVector(fwdP, -Math.sin(alpha));
    this.leanDir(leg, dt);
    K = this.reachFix(H, P, _w, ch.lc, ch.la + ch.lb, _wp);
    this.keepAlpha(leg, K, fwdP);
    solveTwoBone(H, K, ch.la, ch.lb, this.hindPole(fwd), _mid, _end);
    aimBone(ch.a, _mid, right);
    aimBone(ch.b, _end, right);
    aimBone(ch.c, P, right);
    this.aimDigits(leg, fwdP, right, HIND_CURL);
  }

  /** 무릎이 튀어나갈 방향: 앞 (앉을 땐 살짝 위로 — 무릎이 바닥에 끌리지 않게) */
  private hindPole(fwd: THREE.Vector3) {
    _pole.copy(fwd);
    if (this.poseHind) _pole.addScaledVector(UP, 0.3 * this.poseHind.w);
    return _pole;
  }

  /** 발허리 위 관절 위치. 다리가 안 닿으면 발허리를 세워서 길이를 번다. */
  private reachFix(root: THREE.Vector3, paw: THREE.Vector3, dir: THREE.Vector3, len: number, reach: number, out: THREE.Vector3) {
    out.copy(paw).addScaledVector(dir, len);
    if (out.distanceTo(root) <= reach * REACH_MAX) return out;
    const toR = _tr.subVectors(root, paw).normalize();
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const m = (lo + hi) / 2;
      _dd.copy(dir).lerp(toR, m).normalize();
      _tmp.copy(paw).addScaledVector(_dd, len);
      if (_tmp.distanceTo(root) > reach * REACH_MAX) lo = m;
      else hi = m;
    }
    _dd.copy(dir).lerp(toR, hi).normalize();
    return out.copy(paw).addScaledVector(_dd, len);
  }

  /** 다리가 안 닿아 발허리를 세웠으면 그 각도에서 이어 움직인다 (닿게 된 순간 한 칸에 되돌아가지 않게) */
  private keepAlpha(leg: Leg, top: THREE.Vector3, fwdP: THREE.Vector3) {
    _d.subVectors(top, leg.pos);
    const alpha = Math.atan2(-_d.dot(fwdP), _d.y);
    if (Math.abs(alpha - leg.alpha) > 0.02) {
      leg.alphaVel = 0;
      leg.alpha = alpha;
    }
    leg.lean = clamp(_d.normalize().dot(rightFromYaw(leg.plantYaw, _lr)), -0.95, 0.95);
  }

  /** 다리가 안 닿아 옆으로 누웠던 발허리를 서서히 곧게 되돌린다 */
  private leanDir(leg: Leg, dt: number) {
    leg.lean *= 1 - damp(15, dt);
    const s = leg.lean;
    if (Math.abs(s) > 1e-3) _w.multiplyScalar(Math.sqrt(1 - s * s)).addScaledVector(rightFromYaw(leg.plantYaw, _lr), s);
  }

  private aimDigits(leg: Leg, fwdP: THREE.Vector3, right: THREE.Vector3, curlKeys: [number, number][]) {
    const ch = leg.chain;
    const base = ch.d.getWorldPosition(_c);
    const flat = 0.12;
    let theta = flat;
    if (!leg.planted) {
      ch.c.getWorldPosition(_a);
      _a.subVectors(base, _a).normalize();
      const pth = Math.atan2(-_a.dot(UP), _a.dot(fwdP));
      theta = lerp(flat, pth + 0.3, keyCurve(curlKeys, leg.u));
    }
    [leg.digit, leg.digitVel] = settle(leg.digit, leg.digitVel, theta, FOOT_SPRING, this.lastDt);
    theta = leg.digit;
    _t.copy(base).addScaledVector(fwdP, Math.cos(theta) * ch.ld).addScaledVector(UP, -Math.sin(theta) * ch.ld);
    aimBone(ch.d, _t, right);
  }

  // ── 5. 머리: 시선 → 머리 → 몸 순서 ────────────────────────────────

  attention: THREE.Vector3 | null = null;
  private updateLook(dt: number) {
    if (this.attention && !this.isWalking) {
      this.lookTarget.copy(this.attention);
      return damp(9, dt);
    }
    if (this.jump) {
      // 점프 중: 착지할 곳을 뚫어지게 본다
      this.lookTarget.copy(this.jump.lookAt);
      return damp(10, dt);
    }
    if (this.pendingJump) {
      this.lookTarget.copy(this.pendingJump.to).setY(this.pendingJump.to.y + 0.02);
      return damp(6, dt);
    }
    if (this.path) {
      const total = this.pathLen[this.pathLen.length - 1];
      const ahead = 0.25 + 0.6 * this.speed;
      const h0 = this.room.heightAt(this.chest.x, this.chest.z);
      let found = false;
      // 앞에 단차가 있으면 그 모서리를 본다
      for (let k = 1; k <= 8 && !found; k++) {
        const p = this.pointAtS(Math.min(total, this.pathS + (k / 8) * ahead * 1.4), _t);
        const h = this.room.heightAt(p.x, p.z);
        if (Math.abs(h - h0) > 0.04) {
          this.lookTarget.set(p.x, h + 0.02, p.z);
          found = true;
        }
      }
      if (!found) {
        // 평지에선 두세 걸음 앞(약 0.8m)을 본다. 0.4m 앞 바닥을 보면 고개를 30° 넘게 숙여 땅만 보고 걷는 것처럼 보였다
        const p = this.pointAtS(Math.min(total, this.pathS + ahead * 1.8), _t);
        if (Math.hypot(p.x - this.chest.x, p.z - this.chest.z) < 0.1) {
          p.copy(this.chest).addScaledVector(forwardFromYaw(this.yaw, _f), 0.6);
        }
        // 높이는 바닥이 아니라 가슴보다 조금 아래: 영상의 걷는 고양이는 고개를 등선 위로 들고 거의 수평으로 앞을 본다
        // (바닥 5cm 를 보면 코끝이 20° 아래로 처져 땅을 보며 걷는다)
        this.lookTarget.set(p.x, Math.max(this.room.heightAt(p.x, p.z) + 0.05, this.frontY - 0.07), p.z);
      }
      this.glanceTimer = 0.6;
      return damp(5, dt);
    }
    this.glanceTimer -= dt;
    if (this.glanceTimer <= 0) {
      const r = Math.random();
      const fwd = forwardFromYaw(this.yaw, _f);
      if (r < 0.35) this.lookTarget.copy(this.chest).addScaledVector(fwd, 1.2).setY(this.frontY + 0.05);
      else if (r < 0.6) this.lookTarget.set(lerp(-1.8, 1.8, Math.random()), Math.random() * 1.3, lerp(-1.4, 1.4, Math.random()));
      else if (r < 0.82 || this.sit) this.lookTarget.copy(this.viewer); // 앉아 있을 땐 발 앞 바닥은 안 본다
      else {
        this.lookTarget.copy(this.chest).addScaledVector(fwd, 0.25);
        this.lookTarget.y = this.room.heightAt(this.lookTarget.x, this.lookTarget.z);
      }
      this.glanceTimer = 1.2 + Math.random() * 3.5;
    }
    return damp(7, dt); // 가만히 있을 땐 휙 돌아본다
  }

  /** 손이 머리나 몸에 닿은 정도 0..1. 만져 주는 동안에는 고개를 천천히 돌리고 눈길을 옮기지 않는다 */
  petted = 0;
  /** 고개와 눈만 쓰는 난수. 고개를 어떻게 움직이고 언제 깜빡이든 걷기와 앉기의 난수 차례가 바뀌지 않는다 */
  private chance() {
    this.headSeed = (this.headSeed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.headSeed ^ (this.headSeed >>> 15), 1 | this.headSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }

  /**
   * 고개 각도 목표 → 실제 각도. 볼 곳이 바뀔 때마다 고개를 한 번 "던진다":
   *  - 귀가 먼저 그쪽으로, 고개는 0.1~0.18초 뒤에 출발. 위아래는 좌우와 조금 어긋나게 움직여 코끝이 곧은 선이 아니라 휘어 간다
   *  - 많이 돌수록 오래 걸린다. 빨리 출발해 느리게 멎는다
   *  - 크게 돌 때는 조금 모자라게 갔다가, 잠깐 뒤 작게 한 번 더 옮긴다. 눈을 깜빡이기도 한다
   *  - 보는 동안에도 눈길을 조금씩 옮긴다. 가만히 볼 땐 가끔 고개를 10~15° 갸웃
   * 걷거나 뛸 때는 볼 곳이 이어서 바뀌므로 던지지 않고 용수철(감쇠비 0.62)로 바로 따라간다
   */
  private headMotion(ty: number, tp: number, dt: number) {
    const h = this.hm;
    const idle = this.speed < 0.05 && !this.jump;
    const throwTo = (g: { off: number; t: number; dur: number; gain: number }, off: number, wait: number, gain: number, size: number) => {
      g.off = off;
      g.dur = (HEAD.moveMin + HEAD.movePer * size) * (0.88 + this.chance() * 0.24) * (1 + 0.9 * this.petted);
      g.t = -wait / g.dur;
      g.gain = gain;
    };
    // 던지고 남은 각 (1 → 0). 앞쪽 0.4 쯤에서 가장 빠르다
    const left = (g: { off: number; t: number; gain: number }) => {
      const u = clamp01(g.t) ** 0.8;
      return g.off * (1 - g.gain * u * u * u * (10 - 15 * u + 6 * u * u));
    };
    const dy = ty - h.py;
    const dp = tp - h.pp;
    const woke = idle && !h.rest;
    h.rest = idle;
    if (!idle) {
      h.earAim = Math.abs(dy) > 0.17 || Math.abs(dp) > 0.17 ? ty : lerp(h.earAim, ty, damp(6, dt));
      h.gy.off = h.gp.off = 0;
      h.again = -1;
      h.dipT = 1;
    } else if (woke || Math.max(Math.abs(dy), Math.abs(dp)) > Math.max(0.02, HEAD.jump * dt)) {
      // 볼 곳이 한 칸 사이에 건너뛰었다. 몸이 돌거나 상대가 걸어서 이어 바뀔 때는 그대로 따라간다
      const oy = woke ? h.y - ty : left(h.gy) - dy;
      const op = woke ? h.p - tp : left(h.gp) - dp;
      const size = Math.hypot(oy, op);
      const wait = woke ? 0 : HEAD.delayMin + this.chance() * HEAD.delayRand;
      const short = size > HEAD.shortAbove && this.chance() < 0.7 ? 0.88 + this.chance() * 0.07 : 1;
      throwTo(h.gy, oy, wait, short, size);
      throwTo(h.gp, op, wait + this.chance() * 0.06, short, size * (0.75 + this.chance() * 0.5));
      h.again = short < 1 ? wait + Math.max(h.gy.dur, h.gp.dur) + 0.1 + this.chance() * 0.25 : -1;
      h.dip = -HEAD.arc * Math.min(1, Math.abs(oy));
      h.dipT = h.gy.t;
      if (size > 0.17) {
        h.earAim = ty; // 귀가 먼저
        // 가만히 볼 때 가끔 갸웃 (보기 시작하고 0.8초쯤 뒤)
        h.troll = 0;
        h.rollIn = this.chance() < HEAD.tiltChance ? 0.8 + this.chance() * 0.6 : -1;
        h.my = h.mp = 0;
        h.nextMicro = wait + h.gy.dur + 0.5 + this.chance();
        if (size > 0.4 && this.blinkT < 0 && this.chance() < HEAD.blinkChance) {
          this.blinkSlow = false;
          this.blinkDur = EYES.blinkT;
          this.blinkT = 0;
        }
      }
    } else h.earAim = lerp(h.earAim, ty, damp(6, dt));
    h.py = ty;
    h.pp = tp;
    if (h.again > 0) {
      h.again -= dt;
      if (h.again <= 0) {
        const oy = left(h.gy);
        const op = left(h.gp);
        const size = Math.hypot(oy, op);
        throwTo(h.gy, oy, 0, 1, size);
        throwTo(h.gp, op, 0, 1, size);
      }
    }
    h.gy.t += dt / h.gy.dur;
    h.gp.t += dt / h.gp.dur;
    // 보는 동안 눈길을 조금씩 옮긴다
    h.nextMicro -= dt;
    if (h.nextMicro <= 0) {
      h.nextMicro = 0.5 + this.chance() * this.chance() * 3.2;
      h.my = (this.chance() - 0.5) * 2 * HEAD.micro;
      h.mp = (this.chance() - 0.5) * 1.3 * HEAD.micro;
    }
    const mi = idle ? 1 - this.petted : 0;
    h.dipT += dt / h.gy.dur;
    const bell = h.dipT > 0 && h.dipT < 1 ? Math.sin(Math.PI * h.dipT) ** 2 * h.dip : 0;
    // 도중에 볼 곳이 또 바뀌어도 홱 꺾이지 않게, 아주 단단한 용수철이 뒤를 따른다
    const w = idle ? HEAD.follow : HEAD.stiffWalk;
    const z = idle ? 1 : HEAD.dampWalk;
    h.vy += (w * w * (ty + left(h.gy) + h.my * mi - h.y) - 2 * z * w * h.vy) * dt;
    h.vp += (w * w * (tp + left(h.gp) + h.mp * mi + bell - h.p) - 2 * z * w * h.vp) * dt;
    // 고개는 아무리 빨라도 초당 약 260° 이상 돌지 않는다
    h.vy = clamp(h.vy, -HEAD.maxSpeed, HEAD.maxSpeed);
    h.vp = clamp(h.vp, -HEAD.maxSpeed, HEAD.maxSpeed);
    h.y = clamp(h.y + h.vy * dt, -1.2, 1.2);
    h.p = clamp(h.p + h.vp * dt, -1.05, 0.65);
    // 목은 머리보다 늦게 따라오고, 많이 돌수록 큰 몫을 맡는다
    const share = idle ? lerp(0.44, 0.66, clamp01(Math.abs(h.y) / 0.9)) : 0.62;
    h.neck = lerp(h.neck, h.y * share, damp(idle ? HEAD.neckFollow : 30, dt));
    // 갸웃
    if (h.rollIn > 0) {
      h.rollIn -= dt;
      if (h.rollIn <= 0) h.troll = (this.chance() < 0.5 ? -1 : 1) * (HEAD.tiltMin + this.chance() * HEAD.tiltRand);
    }
    if (!idle) h.troll = 0;
    h.vroll += (36 * (h.troll - h.roll) - 2 * 0.8 * 6 * h.vroll) * dt;
    h.roll += h.vroll * dt;
    // 아주 작은 흔들림 (서로 다른 박자의 사인 두 개씩 — 멈춰 있을 때 더)
    h.noiseT += dt;
    const n = h.noiseT;
    const amp = (idle ? 1 : 0.35) * HEAD.wobble;
    const ny = amp * (0.018 * Math.sin(0.7 * n + h.ph[0]) + 0.009 * Math.sin(1.9 * n + h.ph[1]));
    const np = amp * (0.012 * Math.sin(0.9 * n + h.ph[2]) + 0.006 * Math.sin(2.4 * n + h.ph[3]));
    // 목이 앞으로 기울어 있어서, 고개를 돌리면 정수리도 함께 기운다
    return { rel: h.y + ny, pitch: h.p + np, roll: h.roll + HEAD.lean * h.y + HEAD.sway * h.vy };
  }

  /**
   * 귀: 볼 곳 쪽으로 고개보다 먼저 돈다 (귓바퀴를 세로축으로 비틂). 가끔 한쪽 귀만 톡 까딱.
   * 뼈 로컬 Y = 귀 방향, +각 = 귓구멍이 왼쪽으로
   */
  private solveEars() {
    const h = this.hm;
    const dt = this.lastDt;
    const target = clamp((h.earAim - h.y) * HEAD.earLead, -0.9, 0.9);
    h.vEarY += (30 * 30 * (target - h.earY) - 2 * 0.7 * 30 * h.vEarY) * dt;
    h.earY += h.vEarY * dt;
    for (let k = 0; k < 2; k++) {
      h.twitchT[k] -= dt;
      if (h.twitchT[k] <= 0) {
        h.twitch[k] = 0.3;
        h.twitchSign[k] = Math.random() < 0.5 ? -1 : 1;
        h.twitchT[k] = HEAD.twitchMin + Math.random() * HEAD.twitchRand;
      }
      if (h.twitch[k] > 0) h.twitch[k] = Math.max(0, h.twitch[k] - dt);
    }
    const names = ['ear_L_01', 'ear_R_01'];
    for (let k = 0; k < 2; k++) {
      const b = this.skel.bones.get(names[k]);
      if (!b) continue;
      const tw = h.twitch[k] > 0 ? Math.sin(((0.3 - h.twitch[k]) / 0.3) * Math.PI) * HEAD.twitchAmp * h.twitchSign[k] : 0;
      // 바깥쪽 귀가 더 많이 돈다 (왼쪽을 보면 왼귀가 크게)
      const side = k === 0 ? 1 : -1;
      const a = h.earY * (Math.sign(h.earY) === side ? 1 : 0.6) + tw;
      b.quaternion.copy(this.skel.restLocalQ.get(names[k])!).multiply(_qa.setFromAxisAngle(Y_AXIS, a));
      b.updateMatrixWorld(true);
    }
  }

  private solveHead(dt: number) {
    const k = this.updateLook(dt);
    this.gaze.lerp(this.lookTarget, k);
    const N = this.neck1.getWorldPosition(_a);
    // 시선 방향 (몸 기준 ±63° 까지만). 고개 목표는 볼 곳 그 자체 — 부드럽게 다가가는 건 headMotion 이 한다
    // (예전엔 부드럽게 다가가는 시선점을 그대로 겨눠, 언제 새로 볼 곳이 생겼는지 알 수 없었다)
    _d.subVectors(this.lookTarget, N);
    let gy = Math.atan2(_d.x, _d.z);
    // 도는 중에는 머리가 회전 방향으로 먼저 간다 (머리 → 어깨 → 엉덩이 순)
    this.headLead = lerp(this.headLead, clamp((this.yawRate + this.pivotRate) * 0.45, -0.6, 0.6), damp(8, dt));
    // 보는 곳이 거의 등 뒤면 몸이 도는 쪽으로 고개를 돌린다 (좌우로 홱 뒤집히지 않게)
    let raw = wrapAngle(gy - this.yaw);
    const spin = this.yawRate + this.pivotRate;
    if (Math.abs(raw) > 2.3 && Math.abs(spin) > 0.05 && Math.sign(raw) !== Math.sign(spin)) raw += Math.sign(spin) * Math.PI * 2;
    else if (Math.abs(raw) > 2.3 && Math.abs(spin) <= 0.05 && Math.sign(raw) !== Math.sign(this.headSide)) raw += Math.sign(this.headSide) * Math.PI * 2;
    this.headSide = raw;
    const relTarget = clamp(raw + this.headLead, -1.1, 1.1);
    const pitchTarget = clamp(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)), -1.0, 0.6);
    const { rel, pitch: pitch0, roll } = this.headMotion(relTarget, pitchTarget, dt);
    // 걸을 때 머리가 걸음에 맞춰 살짝 끄덕인다 (앞발이 딛을 때 아래로 약 1.7°, 목 밑동도 ±4mm) — 머리가 몸에 용접된 느낌을 없앤다
    const gs = this.gait(0.25);
    const nodPh = 4 * Math.PI * (this.phase - 0.25 - this.duty * 0.5);
    const pitch = pitch0 - 0.02 * gs * Math.cos(nodPh);
    this.headRel = rel;
    gy = this.yaw + rel;
    const dip = clamp01(-pitch / 0.9);
    const rise = clamp01(pitch / 0.6);

    // 목: 몸이 기울어도 머리는 수평을 유지하려 한다 (머리 안정화)
    const ny = this.yaw + this.hm.neck;
    const nf = forwardFromYaw(ny, _f);
    // 목 끝 목표: 기본 자세의 목(밑동 → 머리 관절) 그대로 + 내려다볼 땐 앞으로·아래로, 올려다볼 땐 위로.
    // (예전엔 캡슐 고양이 목(앞 7.2·위 4.6cm)으로 고정 → 목이 짧은 모델은 목이 앞으로 쭉 뻗고 머리가 6cm 처졌다)
    const nk = this.neckRest.length() / 0.085;
    // 걸을 때는 목을 앞으로 뻗어 머리를 등선 가까이 낮춘다 (서 있을 때 54° → 걸을 때 약 35°). 출발·정지 때 서서히
    this.neckLow = lerp(this.neckLow, (this.jump ? 0 : clamp01((this.speed - 0.04) / 0.2)) * WALK_BODY.neck, damp(4, dt));
    const low = this.neckLow;
    _c.copy(N).addScaledVector(nf, this.neckRest.z + 0.016 * low + 0.012 * nk * dip * (1 - low)).addScaledVector(UP, this.neckRest.y - 0.018 * low + (-0.035 * dip * (1 - low) + 0.012 * rise) * nk)
      .addScaledVector(UP, 0.004 * gs * Math.cos(nodPh));
    const nr = rightFromYaw(ny, _r);
    _pole.copy(UP).addScaledVector(nf, -0.4);
    _t.set(Math.sin(gy) * Math.cos(pitch), Math.sin(pitch), Math.cos(gy) * Math.cos(pitch));
    basisQuat(_t, rightFromYaw(gy, _r2), _q).multiply(this.headOffsetQ);
    if (roll !== 0) _q.premultiply(_qa.setFromAxisAngle(_t, roll)); // 갸웃
    const pose = () => {
      solveTwoBone(N, _c, this.skel.len('neck_01'), this.skel.len('neck_02'), _pole, _mid, _end);
      aimBone(this.neck1, _mid, nr);
      aimBone(this.neck2, _end, nr);
      setBoneWorldQuat(this.head, _q);
      this.head.updateMatrixWorld(true);
    };
    pose();
    // 머리·턱·목이 가구나 벽 속으로 들어가면 가장 짧은 쪽으로 고개를 뺀다:
    // 낮은 가구면 들어 넘어다보고(책상 모서리 너머를 보듯), 벽·높은 옆면이면 고개를 뒤로 당긴다
    for (let it = 0; it < 3; it++) {
      let worst = 0;
      for (const pr of this.probes) {
        if (pr.part !== 'head' && pr.bone !== 'neck_02') continue;
        const y = pr.rel ? pr.y * this.skel.len(pr.bone) : pr.y;
        _w.set(0, y, pr.z).applyMatrix4(this.skel.bone(pr.bone).matrixWorld);
        const d = this.room.escape(_w.x, _w.y - BODY_CLEAR, _w.z, _wp);
        if (d > worst) {
          worst = d;
          _dd.copy(_wp);
        }
      }
      if (worst < 0.001) break;
      _c.addScaledVector(_dd, worst + 0.004);
      pose();
    }
    this.solveEars();
  }

  // ── 6. 꼬리: 목표 자세 + 관성(verlet) ──────────────────────────────

  /**
   * 꼬리 목표 자세.
   * - 살랑살랑: 밑동에서 끝으로 흘러가는 물결 (마디마다 각을 누적 → 끝으로 갈수록 크게, 늦게 움직임)
   * - 가끔 꼬리 끝만 톡 튕긴다
   * - 걸을 땐 들어 올리고 끝을 위로 만다(물음표 꼬리), 서 있을 땐 내리고 더 크게 천천히 흔든다
   */
  private computeTailDesired(dt: number) {
    const base = this.tailBones[0].getWorldPosition(this.tailDesired[0]);
    const bx = -Math.sin(this.chordYaw);
    const bz = -Math.cos(this.chordYaw);
    const rx = -Math.cos(this.chordYaw);
    const rz = Math.sin(this.chordYaw);
    const mood = this.tailMood;
    // 골반 기울기(척추 휨 포함)를 꼬리 밑동이 따른다
    const bodyPitch = Math.asin(clamp((this.frontY - this.rearY) / this.chordRest, -1, 1)) + this.arch * 0.5;

    // 물결 위상 (주파수가 바뀌어도 끊기지 않게 누적)
    this.tailPhase += dt * Math.PI * 2 * lerp(0.4, 0.7, mood);
    // 끝 튕기기
    this.tailFlickTimer -= dt;
    if (this.tailFlickTimer <= 0) {
      this.tailFlickAge = 0;
      this.tailFlickSign = Math.random() < 0.5 ? -1 : 1;
      this.tailFlickTimer = 3 + Math.random() * 6;
    }
    this.tailFlickAge += dt;
    const flick = this.tailFlickAge < 0.7 ? Math.sin(this.tailFlickAge * Math.PI * 2 * 3.2) * Math.exp(-this.tailFlickAge * 5) * 0.45 * this.tailFlickSign : 0;

    // 밑동: 서 있을 땐 뒤로 약 17° 아래로 늘어뜨리고, 걸을 땐 약 40° 들어 올린다 (예전 −5°/+24° 는 지금 모델에서 수평 막대기로 보였다)
    // (11/10: 모델 꼬리 뿌리를 등선 끝으로 올린 뒤 −0.3/0.7 은 걸을 때 뿌리가 꺾여 솟았다. 참고 사진의 걷는 고양이는
    //  꼬리를 등선에서 이어 뒤로 낮게 끌고 끝만 살짝 든다 → 서 있을 때 26° 아래, 걸을 때 9° 위)
    // (11/22: 걷는 고양이 영상 — 꼬리를 들지 않고 엉덩이에서 약 30° 아래로 늘어뜨린 채 거의 곧게 끌고, 끝 1/3 만 살짝 들린다
    //  → 걸을 때 밑동 +9° → −29°, 처짐 마디당 7° → 2°, 끝 말림 0.36 → 0.22)
    let pitch = lerp(-0.45, -0.5, mood) - bodyPitch * 0.7;
    // 꼬리 전체가 좌우로 쓸고, 끝은 조금 늦게(꼬리 길이에 걸쳐 약 90°) 따라온다.
    // (지연이 너무 크면 좌우가 서로 상쇄돼 뱀처럼 S자로만 꿈틀거린다)
    let yaw = lerp(0.22, 0.18, mood) * Math.sin(this.tailPhase);
    const waveAmp = lerp(0.09, 0.07, mood);
    let p = base;
    for (let i = 0; i < TAIL_COUNT; i++) {
      const t = i / (TAIL_COUNT - 1);
      yaw += waveAmp * t * Math.sin(this.tailPhase - 0.3 * i); // 끝으로 갈수록 늦게 따라와 채찍처럼 휜다
      if (i >= TAIL_COUNT - 3) yaw += flick * 0.33;
      const cp = Math.cos(pitch);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      _t.set((bx * cy + rx * sy) * cp, Math.sin(pitch), (bz * cy + rz * sy) * cp);
      p = this.tailDesired[i + 1].copy(p).addScaledVector(_t, this.tailLen[i]);
      // 처지는 곡선 + 끝을 위로 말기 (걸을 땐 더 크게 — 물음표 꼬리)
      // 처지는 곡선(마디마다 9~11° 아래) + 끝 1/2 을 위로 말기 (걸을 땐 갈고리처럼 크게 — 물음표 꼬리)
      pitch += lerp(-0.16, -0.035, mood) + lerp(0.3, 0.22, mood) * smoothstep((t - 0.5) / 0.5);
    }
    // 쉬는 자세: 꼬리를 바닥으로 내려 엉덩이를 돌아 몸 옆을 따라 앞으로 감는다 (끝만 가끔 톡톡).
    // 엉덩이(골반보다 4cm 앞)를 중심으로 앞뒤 11cm·옆 9cm 타원을 따라가는 길을 만들고 꼬리 마디 길이로 다시 나눈다
    if (this.tailRest > 0) {
      const fx = -bx;
      const fz = -bz;
      const sx = rx * -this.tailRestSide; // 감는 쪽 (+1 = 왼쪽)
      const sz = rz * -this.tailRestSide;
      this.skel.bone('pelvis').getWorldPosition(_a);
      const cx = _a.x + fx * 0.04;
      const cz = _a.z + fz * 0.04;
      const fy = this.room.heightAt(cx, cz) + 0.013;
      // 꼬리 뿌리가 바닥에서 높을수록(식빵) 더 뒤에서 바닥에 닿는다 — 뿌리에서 수직으로 떨어지지 않고 엉덩이를 타고 비스듬히 내려온다
      const rb = 0.11 + 0.6 * Math.max(0, base.y - fy - 0.05);
      const pts = _restPts;
      pts.length = 0;
      pts.push(base.clone());
      for (let k = 0; k <= 30; k++) {
        const phi = (k / 30) * 3.0;
        const rk = phi < Math.PI / 2 ? lerp(rb, 0.11, phi / (Math.PI / 2)) : 0.11;
        pts.push(new THREE.Vector3(cx - fx * Math.cos(phi) * rk + sx * Math.sin(phi) * 0.09, fy, cz - fz * Math.cos(phi) * rk + sz * Math.sin(phi) * 0.09));
      }
      // 길 위를 꼬리 마디 길이만큼씩 걸어가며 점을 찍는다
      let seg = 0;
      let along = 0;
      let cur = pts[0].clone();
      for (let i = 0; i < TAIL_COUNT; i++) {
        let need = this.tailLen[i];
        while (seg < pts.length - 1) {
          const rest = cur.distanceTo(pts[seg + 1]);
          if (rest >= need) {
            cur.lerp(pts[seg + 1], need / rest);
            break;
          }
          need -= rest;
          cur.copy(pts[seg + 1]);
          seg++;
        }
        along += this.tailLen[i];
        _t.copy(cur);
        if (i >= TAIL_COUNT - 2) _t.y += Math.max(0, flick) * 0.05; // 끝을 톡 든다
        this.tailLay[i + 1].copy(_t);
      }
      void along;
      this.wagTail(dt, base);
      // 다 앉으면 천 위에 얹고, 엉덩이가 내려오거나 올라가는 동안에는 방석을 쓸지 않게 살짝 든다
      const w = this.tailRest;
      const lifted = smoothstep(w / 0.12) * (1 - smoothstep((w - 0.5) / 0.5));
      const raise = 0.05 * lifted;
      _tailWas.copy(base);
      _tailTip.copy(base);
      for (let i = 1; i <= TAIL_COUNT; i++) {
        const L = this.tailLay[i];
        const D = this.tailDesired[i];
        if (this.cloth) L.y += Math.max(0, this.tailFloor(L) - this.room.heightAt(L.x, L.z));
        D.lerp(L, w);
        if (raise > 0) {
          // 높이만 올리면 마디들이 한곳에 몰려 꼬리가 구겨졌다 튄다. 마디 길이를 지키며, 못 내려간 만큼 뒤로 뻗는다
          const len = this.tailLen[i - 1];
          _t.subVectors(D, _tailWas);
          _tailWas.copy(D);
          _t.setLength(len);
          const low = this.tailFloor(D) + TAIL_R[i] + raise * smoothstep(i / 5);
          if (_tailTip.y + _t.y < low) {
            const dy = clamp(low - _tailTip.y, -len, len);
            const run = Math.sqrt(len * len - dy * dy);
            _t.set(_t.x + bx * len * 0.3, 0, _t.z + bz * len * 0.3).setLength(run);
            _t.y = dy;
          }
          _tailTip.add(_t);
          D.y = Math.max(D.y, low);
          D.lerp(_tailTip, lifted);
        }
      }
    }
  }

  /**
   * 살랑살랑: 몸에 감아 둔 꼬리의 뒤쪽 절반이 바닥을 쓸며 바깥으로 나갔다가 돌아온다.
   * 끝으로 갈수록 크게, 조금 늦게 따라온다. 한동안 흔들다 잠깐 쉬고, 흔드는 폭과 빠르기도 조금씩 달라진다.
   */
  private wagTail(dt: number, base: THREE.Vector3) {
    this.tailWagLeft -= dt;
    if (this.tailWagLeft <= 0) {
      this.tailWagOn = !this.tailWagOn;
      this.tailWagLeft = this.tailWagOn ? 6 + Math.random() * 7 : 1.2 + Math.random() * 2;
    }
    this.tailWagNow = lerp(this.tailWagNow, this.tailWagOn ? this.tailWag : 0, damp(1.4, dt));
    this.tailWagPhase += dt * Math.PI * 2 * lerp(0.3, 0.46, this.tailWagNow) * (1 + 0.18 * Math.sin(this.tailPhase * 0.23));
    const L = this.tailLay;
    L[0].copy(base);
    // 감긴 쪽의 반대가 바깥이다
    let curl = 0;
    for (let i = 4; i < TAIL_COUNT; i++) curl += (L[i].x - L[i - 1].x) * (L[i + 1].z - L[i].z) - (L[i].z - L[i - 1].z) * (L[i + 1].x - L[i].x);
    const wide = Math.sign(curl) * this.tailWagNow * (0.92 + 0.16 * Math.sin(this.tailPhase * 0.37));
    let px = L[0].x;
    let pz = L[0].z;
    let ox = px;
    let oz = pz;
    for (let i = 1; i <= TAIL_COUNT; i++) {
      const t = smoothstep((i - 2.5) / (TAIL_COUNT - 2.5));
      const wave = 0.5 - 0.5 * Math.cos(this.tailWagPhase - 0.34 * (i - 3));
      const a = wide * t * wave;
      const dx = L[i].x - ox;
      const dz = L[i].z - oz;
      ox = L[i].x;
      oz = L[i].z;
      px += dx * Math.cos(a) + dz * Math.sin(a);
      pz += dz * Math.cos(a) - dx * Math.sin(a);
      // 쓸고 지나가는 동안 끝이 살짝 들린다
      const lift = 0.012 * this.tailWagNow * Math.max(0, (i - 7) / (TAIL_COUNT - 7)) * Math.sin(this.tailWagPhase - 0.34 * (i - 3)) ** 2;
      L[i].set(px, L[i].y + lift, pz);
    }
  }

  /** 꼬리가 얹힐 높이. 방석 모서리에 닿기 조금 전부터 윗면 높이로 본다 (모서리 속으로 파고들지 않게) */
  private tailFloor(p: THREE.Vector3) {
    let h = this.room.heightAt(p.x, p.z);
    for (const [dx, dz] of TAIL_EDGE) {
      const near = this.room.heightAt(p.x + dx, p.z + dz);
      if (near > h && near - p.y < 0.05) h = near;
    }
    // 천은 두 칸에 한 번 고쳐지므로, 막 부푸는 천에 묻히지 않게 조금 띄운다
    return h > 0.03 && this.cloth ? Math.max(h, this.cloth(p.x, p.z) + 0.0015) : h;
  }

  /** 바닥에 닿은 꼬리가 한 마디에서 꺾이지 않게, 휨을 이웃 마디로 나눠 완만한 곡선으로 만든다 */
  private relaxTail() {
    const P = this.tailPos;
    for (let it = 0; it < 8; it++) {
      for (let i = 1; i <= TAIL_COUNT; i++) {
        const floor = this.tailFloor(P[i]) + TAIL_R[i];
        if (P[i].y < floor && floor - P[i].y < 0.05) P[i].y = floor;
      }
      for (let i = 2; i <= TAIL_COUNT; i++) {
        // 두 마디의 양 끝이 이보다 가까우면 그 사이 관절이 TAIL_BEND 넘게 꺾인 것이다
        const min = (this.tailLen[i - 2] + this.tailLen[i - 1]) * Math.cos(TAIL_BEND / 2);
        _t.subVectors(P[i], P[i - 2]);
        const d = _t.length();
        if (d < 1e-6 || d >= min) continue;
        _t.multiplyScalar((min - d) / d);
        if (i > 2) {
          P[i].addScaledVector(_t, 0.5);
          P[i - 2].addScaledVector(_t, -0.5);
        } else P[i].add(_t);
      }
      for (let i = 1; i <= TAIL_COUNT; i++) {
        _t.subVectors(P[i], P[i - 1]);
        const d = _t.length() || 1e-6;
        _t.multiplyScalar((this.tailLen[i - 1] - d) / d);
        if (i > 1) {
          P[i].addScaledVector(_t, 0.5);
          P[i - 1].addScaledVector(_t, -0.5);
        } else P[i].add(_t);
      }
    }
  }

  /** 꼬리 마디의 방향이 한 번에 TAIL_TURN 보다 빨리 돌지 않게 한다 (바닥에 눌린 끝이 반대로 홱 접히지 않게) */
  private limitTailTurn(dt: number) {
    const P = this.tailPos;
    const max = TAIL_TURN * dt;
    for (let i = 1; i <= TAIL_COUNT; i++) {
      const len = this.tailLen[i - 1];
      _t.copy(P[i]).sub(_tailBase.copy(P[i - 1])).normalize();
      const prev = (this.tailDir[i - 1] ??= _t.clone());
      const ang = prev.angleTo(_t);
      if (dt > 0 && ang > max) {
        _tailQ.setFromUnitVectors(prev, _t);
        _t.copy(prev).applyQuaternion(_tailTurn.identity().slerp(_tailQ, max / ang));
      }
      P[i].copy(P[i - 1]).addScaledVector(_t, len); // 앞 마디가 옮겨졌을 수 있으니 늘 길이를 맞춘다
      // 덜 돌아서 바닥에 잠긴 만큼은 마디 길이를 지키며 들어 올린다
      const floor = this.tailFloor(P[i]) + TAIL_R[i];
      const rise = floor - P[i - 1].y;
      if (P[i].y < floor && floor - P[i].y < 0.05 && Math.abs(rise) < len) {
        const flat = Math.hypot(_t.x, _t.z);
        const hx = flat > 1e-4 ? _t.x / flat : -Math.sin(this.chordYaw);
        const hz = flat > 1e-4 ? _t.z / flat : -Math.cos(this.chordYaw);
        const run = Math.sqrt(len * len - rise * rise);
        _t.set(hx * run, rise, hz * run).divideScalar(len);
        // 들어 올릴 때도 홱 돌지 않게 한다 (끝이 반대로 뒤집히느니 잠깐 털끝만 잠긴다)
        const lift = prev.angleTo(_t);
        if (dt > 0 && lift > 2 * max) {
          _tailQ.setFromUnitVectors(prev, _t);
          _t.copy(prev).applyQuaternion(_tailTurn.identity().slerp(_tailQ, (2 * max) / lift));
        }
        P[i].copy(P[i - 1]).addScaledVector(_t, len);
      }
      // 앞 마디와 너무 꺾였으면 한계까지 편다. 펴다가 뼈가 면 아래로 내려가면 조금 더 굽게 둔다
      const before = i > 1 ? this.tailDir[i - 2] : _t;
      const bend = before.angleTo(_t);
      if (bend > TAIL_BEND_MAX) {
        _tailQ.setFromUnitVectors(before, _t);
        for (const more of [1, 1.1, 1.2, 1.3, 1.4]) {
          _t.copy(before).applyQuaternion(_tailTurn.identity().slerp(_tailQ, Math.min(1, (TAIL_BEND_MAX * more) / bend)));
          P[i].copy(P[i - 1]).addScaledVector(_t, len);
          if (P[i].y >= this.room.heightAt(P[i].x, P[i].z)) break;
        }
      }
      prev.copy(_t);
    }
  }

  private solveTail(dt: number) {
    this.tailMood = lerp(this.tailMood, this.speed > 0.06 || this.jump ? 1 : 0, damp(this.jump ? 4 : 1.2, dt));
    this.computeTailDesired(dt);
    const N = TAIL_COUNT;
    this.tailPos[0].copy(this.tailDesired[0]);
    this.tailPrev[0].copy(this.tailDesired[0]);
    for (let i = 1; i <= N; i++) {
      const p = this.tailPos[i];
      const q = this.tailPrev[i];
      _t.subVectors(p, q).multiplyScalar(0.9);
      q.copy(p);
      p.add(_t);
      p.y -= 1.5 * dt * dt;
      p.lerp(this.tailDesired[i], damp(lerp(30, 6, (i - 1) / (N - 1)), dt));
      // 앉거나 엎드리며 꼬리를 몸 옆으로 돌릴 때 휙 휘두르지 않는다
      const far = p.distanceTo(q);
      if (this.tailRest > 0 && this.tailRest < 1 && far > TAIL_SWING * dt) p.lerpVectors(q, p, (TAIL_SWING * dt) / far);
    }
    this.relaxTail();
    for (let i = 1; i <= N; i++) {
      const p = this.tailPos[i];
      const pp = this.tailPos[i - 1];
      _t.subVectors(p, pp);
      const l = _t.length() || 1e-6;
      p.copy(pp).addScaledVector(_t, this.tailLen[i - 1] / l);
      // 바닥·가구·벽에 닿으면 그 면 바깥쪽으로 민다 (벽 옆면이면 옆으로 — 예전처럼 벽 높이(3m)까지 들어 올리지 않는다)
      const d = this.room.escape(p.x, p.y - 0.013, p.z, _w);
      if (d > 0) p.addScaledVector(_w, d);
    }
    this.limitTailTurn(dt);
    const right = rightFromYaw(this.chordYaw, _r);
    for (let i = 0; i < N; i++) aimBone(this.tailBones[i], this.tailPos[i + 1], right);
  }

  // ── 측정 (튜닝/검증용) ───────────────────────────────────────────

  private measure() {
    if (this.clipW > 0.5) {
      // 클립 걷기 중: 뼈는 클립 자세라 절차적 발 자리와 비교할 수 없다 (만회 걸음이 헛돌지 않게 0 으로)
      for (const leg of this.legs) leg.ikError = 0;
      this.stats.curIkErr = 0;
      return;
    }
    let mx = 0;
    for (const leg of this.legs) {
      leg.chain.d.getWorldPosition(_a);
      const e = _a.distanceTo(leg.pos);
      leg.ikError = e;
      mx = Math.max(mx, e);
      if (_a.y < this.room.heightAt(_a.x, _a.z) + PAW_H - 0.006) this.stats.penetrations++;
    }
    this.stats.curIkErr = mx;
    this.stats.maxIkErr = Math.max(this.stats.maxIkErr, mx);
  }
}

