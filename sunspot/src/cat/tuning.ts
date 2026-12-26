import { CURL, LOAF, SIT } from './pose';
import SAVED from './tuning.json';

/**
 * 직접 조정하는 값들 (게임 화면의 '조정' 패널에서 슬라이더로 바꾸고 '저장'하면 src/cat/tuning.json 에 기록된다).
 * 코드의 기본값 위에 tuning.json 의 값이 덮어씌워진다 — 기본값으로 돌아가려면 tuning.json 에서 그 항목을 지우면 된다.
 */

/** 고개·귀 움직임 (Cat.headMotion / solveEars) */
export const HEAD = {
  /** 볼 곳을 옮기는 데 걸리는 때 (초): 아무리 조금이라도 + 1rad 마다 */
  moveMin: 0.24,
  movePer: 0.36,
  /** 볼 곳이 이보다 빨리(rad/s) 바뀌면 새로 볼 곳이 생긴 것으로 본다 */
  jump: 3.5,
  /** 움직임의 꺾인 곳을 둥글리는 용수철 (rad/s) */
  follow: 30,
  /** 걸을 때 볼 곳을 따라가는 용수철과 감쇠비 (1 = 안 지나침) */
  stiffWalk: 16,
  dampWalk: 0.62,
  /** 이보다 크게(rad) 돌 때는 조금 모자라게 갔다가 마저 간다 */
  shortAbove: 0.45,
  /** 크게 돌 때 코끝을 숙였다 드는 정도 (rad) */
  arc: 0.09,
  /** 목이 머리를 따라오는 빠르기 (1/초) */
  neckFollow: 9,
  /** 돌린 만큼, 도는 빠르기만큼 정수리가 기우는 몫 */
  lean: 0.13,
  sway: 0.03,
  /** 크게 돌 때 눈을 깜빡일 확률 */
  blinkChance: 0.5,
  /** 보는 동안 눈길을 옮기는 폭 (rad) */
  micro: 0.045,
  /** 최대 고개 속도 (rad/s) */
  maxSpeed: 4.5,
  /** 새로 볼 곳이 생기면 고개가 출발하기까지 (초): 최소 + 무작위 */
  delayMin: 0.1,
  delayRand: 0.08,
  /** 멈춰 있을 때 작은 흔들림 배율 (0 = 없음) */
  wobble: 0.5,
  /** 갸웃: 확률, 각도(rad) 최소 + 무작위 */
  tiltChance: 0.3,
  tiltMin: 0.17,
  tiltRand: 0.1,
  /** 귀가 볼 곳 쪽으로 미리 도는 정도 (0 = 안 돎) */
  earLead: 0.9,
  /** 한쪽 귀 까딱: 간격(초) 최소 + 무작위, 크기(rad) */
  twitchMin: 2.5,
  twitchRand: 6,
  twitchAmp: 0.45,
};

/** 걸음 */
export const GAIT = {
  /** 보폭 배율. 크면 다리가 끝까지 펴져 몸이 멈칫하고 관절이 튀고, 작으면 종종걸음이 된다 (12/24: 0.65 → 0.9) */
  stride: 0.9,
  /** 크게 돌 때의 보폭 배율. 작으면 종종걸음이 되고, 크면 디딘 다리가 끝까지 펴져 손목이 튀고 발이 끌린다 (0.65 → 0.9, 박자를 뒷몸에도 맞추면서) */
  foldStride: 0.9,
  /** 돌 때 보폭 줄이기: 보폭 ÷ (1 + 이 값 × 회전 속도 rad/s). 0 = 안 줄임 (11/09: 0.7 은 너무 잔걸음 → 0.35) */
  turnStride: 0.35,
  /** 디딘 뒷다리가 다리 길이의 이 비율보다 펴지면 박자를 기다리지 않고 한 걸음 (1 이상 = 끔. 11/09: 0.93 → 0.965) */
  overReach: 0.965,
  /** 뒷발은 앞발보다 걸음 주기의 이만큼 먼저 뗀다 (디딤 비율 − 이 값, 닿는 박자는 그대로. 11/10: 0 → 0.07 → 0.5 → 0.05 (12/24: 일찍 떼면 뒷발 둘이 함께 떴다). 뒷발 디딤은 40% 아래로 안 내려가므로 0.32 넘으면 같다) */
  hindLiftLead: 0.05,
  /** 유턴할 때 가슴이 그리는 원의 반지름 (m). 자리가 없으면 10 → 7.5 → 6cm 로 줄인다 (11/10: 10cm → 15cm) */
  uturnR: 0.15,
  /** 유턴 회전 빠르기 (rad/s). 걷는 속도 = 이 값 × 반지름 (11/10: 1.3 → 1.0. 1.0 은 돌기 시작할 때 속도가 뚝 떨어져 1.8) */
  uturnRate: 1.8,
  /** 돌기: 이 각도(rad) 넘게 돌아야 할 때 */
  foldFrom: 0.9,
  /** 돌기: 앞몸이 도는 빠르기 (rad/s) */
  foldRate: 1.9,
  /** 돌기: 도는 축이 놓이는 곳 (0 = 엉덩이 … 1 = 가슴). 엉덩이에 두면 앞발만 크게 돌고 뒷발은 멈춰 있다 */
  turnPivot: 0.4,
  /** 돌기: 엉덩이가 가슴보다 늦게 도는 시간 (초). 클수록 몸이 깊게 접힌다 (휨 ≈ 도는 빠르기 × 이 값) */
  turnLag: 0.42,
  /** 돌기: 다 돌고 걸어 나가는 빠르기 (m/s) */
  foldSpeed: 0.15,
  /** 돌기: 도는 동안 몸이 앞으로 나가는 빠르기 (m/s) */
  foldCreep: 0.04,
  /** 돌기: 이보다 더 돌아야 목표를 바라볼 수 있으면(목표가 몸 바로 옆) 돌지 않는다 (rad) */
  foldMax: 3.6,
  /** 돌기: 다 돈 자리에서 목표까지 이만큼은 남아야 한다 (m) */
  foldRoom: 0.05,
  /** 척추가 이만큼(rad) 넘게 휘면 휨을 마디마다 고르게 나눈다 (적게 휠 땐 가슴 쪽에 몰아서). 2 넘게 = 끔 */
  evenBendFrom: 0.5,
};

/**
 * 눈: 눈꺼풀 뼈가 없어 눈알 뼈(eye_L/R)를 위아래로 납작하게 눌러 감는다 (눈 둘레가 털이라 감은 눈처럼 보인다)
 */
export const EYES = {
  /** 깜빡임 사이 시간 (초, 이 사이에서 무작위) */
  blinkMinT: 2.5,
  blinkMaxT: 7,
  /** 한 번 깜빡이는 시간 (초): 감기 30% → 잠깐 → 뜨기 */
  blinkT: 0.2,
  /** 쉴 때(앉기·식빵) 깜빡임이 '느린 눈 깜빡임'(천천히 감았다 오래 뜸)일 확률 */
  slowChance: 0.35,
  /** 느린 눈 깜빡임 시간 (초) */
  slowT: 1.6,
  /** 식빵 자세로 오래 있으면 졸려서 눈을 이만큼 감는다 (0 = 뜸, 1 = 감음) */
  loafDrowsy: 0.45,
  /** 다 감았을 때 눈알 높이 비율 */
  closedScale: 0.05,
};

/** 패널에 나오는 표들 (이름 → 값 묶음) */
// (자기 CURL 은 아직 작업 중이라 패널에 넣지 않는다)
export const TUNABLE: Record<string, Record<string, number>> = { sit: SIT, loaf: LOAF, head: HEAD, gait: GAIT, eyes: EYES };
void CURL;
export const DEFAULTS: Record<string, Record<string, number>> = Object.fromEntries(
  Object.entries(TUNABLE).map(([k, v]) => [k, { ...v }]),
);

// 저장해 둔 값 덮어쓰기 (알 수 없는 항목은 무시)
const saved = SAVED as Record<string, Record<string, number>>;
for (const [k, table] of Object.entries(TUNABLE)) {
  const s = saved[k];
  if (!s) continue;
  for (const [key, val] of Object.entries(s)) if (key in table && typeof val === 'number') table[key] = val;
}

/** 지금 값 중 기본값과 다른 것만 (tuning.json 에 저장할 내용) */
export function changedValues() {
  const out: Record<string, Record<string, number>> = {};
  for (const [k, table] of Object.entries(TUNABLE)) {
    for (const [key, val] of Object.entries(table)) {
      if (Math.abs(val - DEFAULTS[k][key]) > 1e-9) (out[k] ??= {})[key] = +val.toFixed(5);
    }
  }
  return out;
}
