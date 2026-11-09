import { CURL, LOAF, SIT } from './pose';
import SAVED from './tuning.json';

/**
 * 직접 조정하는 값들 (게임 화면의 '조정' 패널에서 슬라이더로 바꾸고 '저장'하면 src/cat/tuning.json 에 기록된다).
 * 코드의 기본값 위에 tuning.json 의 값이 덮어씌워진다 — 기본값으로 돌아가려면 tuning.json 에서 그 항목을 지우면 된다.
 */

/** 고개·귀 움직임 (Cat.headMotion / solveEars) */
export const HEAD = {
  /** 용수철 단단함 (rad/s): 쉴 때 / 걸을 때 — 클수록 빨리 돈다 */
  stiffIdle: 13,
  stiffWalk: 16,
  /** 감쇠비 — 작을수록 많이 지나쳤다 돌아온다 (1 = 안 지나침) */
  damping: 0.62,
  /** 최대 고개 속도 (rad/s) */
  maxSpeed: 4.5,
  /** 새로 볼 곳이 생기면 고개가 출발하기까지 (초): 최소 + 무작위 */
  delayMin: 0.1,
  delayRand: 0.08,
  /** 이보다 크게(rad) 돌아야 하면 나눠 돈다, 첫 번에 도는 비율, 쉬는 시간 */
  splitAbove: 1.0,
  splitFrac: 0.55,
  pauseMin: 0.1,
  pauseRand: 0.15,
  /** 멈춰 있을 때 작은 흔들림 배율 (0 = 없음) */
  wobble: 1,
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
  /** 돌 때 보폭 줄이기: 보폭 ÷ (1 + 이 값 × 회전 속도 rad/s). 0 = 안 줄임 (11/09: 0.7 은 너무 잔걸음 → 0.35) */
  turnStride: 0.35,
  /** 디딘 뒷다리가 다리 길이의 이 비율보다 펴지면 박자를 기다리지 않고 한 걸음 (1 이상 = 끔. 11/09: 0.93 → 0.965) */
  overReach: 0.965,
};

/** 패널에 나오는 표들 (이름 → 값 묶음) */
// (자기 CURL 은 아직 작업 중이라 패널에 넣지 않는다)
export const TUNABLE: Record<string, Record<string, number>> = { sit: SIT, loaf: LOAF, head: HEAD, gait: GAIT };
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
