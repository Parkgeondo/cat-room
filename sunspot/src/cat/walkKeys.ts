/*
 * 걷기 스윙 키 포즈 (키프레임 + 발만 절차적).
 *
 * 다리가 떠 있는 동안(스윙)의 다리 모양을 키 포즈로 정하고 그 사이를 매끄럽게 잇는다.
 * 디딜 곳·걸음 타이밍·디딘 발·몸 높이는 절차적으로 그대로 — 스윙 중 발은 키 포즈가 그리는 길을 따라가되
 * 처음엔 실제로 뗀 자리에서 시작하고 끝엔 실제 착지점에 닿도록 그 차이만 서서히 보정한다 (Cat.keyedSwingPos).
 *
 * 각 키: u = 스윙 진행도 (0 = 발을 뗌, 1 = 딛음),
 *        a / b / c = 위 마디 / 가운데 마디 / 발허리 의 각도 (rad, 수직 기준, + = 아래 끝이 앞쪽)
 *        앞다리: a 위팔(어깨→팔꿈치), b 아래팔(팔꿈치→손목), c 손(손목→발바닥 관절)
 *        뒷다리: a 넓적다리(엉덩이→무릎), b 정강이(무릎→뒤꿈치), c 발허리(뒤꿈치→발바닥 관절)
 *
 * 출발점은 지금 절차적 걸음을 마디 각도로 잰 값(떼는 순간·딛는 순간과 1~2cm 안으로 맞음)이고,
 * 그 사이 모양은 고양이 걸음 연구에서 알려진 형태로 다듬었다:
 *  - 앞다리 (English 1978; Miller 등 1975): 떼자마자 팔꿈치·손목을 접어 발바닥이 뒤를 향하게 뒤집고(약 −80°),
 *    아래팔을 앞으로 뻗은 뒤 착지 직전 손목을 편다. 발은 4~5cm 들린다
 *  - 뒷다리 (Goslow 등 1973 의 F → E1): 떼면 무릎·발목을 접어 발을 감아올리고, 넓적다리를 앞으로 보내며
 *    무릎·발목을 펴 딛는다. 발은 약 3cm 들린다 (살금살금 걷는 고양이는 발을 낮게 든다)
 *
 * 나중에 진짜 모델이 오면 이 표를 Blender 에서 만든 걷기 동작에서 뽑은 값으로 바꾸면 된다.
 */

import BLENDER_KEYS from './walk_keys.json';

export interface SwingKey {
  u: number;
  a: number;
  b: number;
  c: number;
}

/** 손으로 넣은 첫 키 포즈 (Blender 파일이 없을 때 / 비교용) */
export const HAND_FRONT_SWING_KEYS: SwingKey[] = [
  { u: 0.0, a: -0.7, b: -0.35, c: -0.2 }, // 뗌: 다리가 뒤로 뻗어 있고 손목 뒤 패드가 들려 있다
  { u: 0.15, a: -0.95, b: -0.05, c: -1.25 }, // 팔꿈치를 접어 올리며 손목이 꺾여 발바닥이 뒤를 향한다
  { u: 0.35, a: -0.9, b: 0.4, c: -1.45 }, // 가장 높이: 발이 뒤집힌 채 몸 밑을 지난다
  { u: 0.55, a: -0.5, b: 0.9, c: -0.85 }, // 아래팔이 앞으로 휙, 손목이 펴지기 시작
  { u: 0.75, a: -0.05, b: 1.05, c: 0.15 }, // 앞으로 뻗음
  { u: 0.9, a: 0.18, b: 0.8, c: 0.7 }, // 손목을 곧게 펴고 내려딛는다
  { u: 1.0, a: 0.15, b: 0.6, c: 0.68 }, // 딛음 (디딤 첫 자세와 이어진다)
];

export const HAND_HIND_SWING_KEYS: SwingKey[] = [
  { u: 0.0, a: 0.29, b: -1.04, c: -0.44 }, // 뗌: 뒤꿈치가 들린 채 뒤로 뻗어 있다
  { u: 0.2, a: 0.35, b: -1.25, c: -0.7 }, // 무릎·발목을 접어 발을 감아올린다
  { u: 0.45, a: 0.7, b: -1.15, c: -0.35 }, // 넓적다리를 앞으로 보내며 발이 몸 밑을 지난다
  { u: 0.7, a: 1.0, b: -0.75, c: 0.35 }, // 무릎·발목을 펴며 앞으로
  { u: 0.88, a: 1.05, b: -0.4, c: 0.62 }, // 발허리를 세워 내려딛는다
  { u: 1.0, a: 0.92, b: -0.42, c: 0.65 }, // 딛음
];

/**
 * 게임이 쓰는 키 포즈: Blender 걷기 동작(tools/blender_export_walk.py 가 쓴 walk_keys.json)이 있으면 그것, 없으면 손으로 넣은 값.
 * Blender 에서 동작을 고치고 내보내면 개발 서버가 자동으로 다시 불러온다.
 */
const fromBlender = (k: unknown): SwingKey[] | null =>
  Array.isArray(k) && k.length >= 2 && k.every((x) => typeof x?.u === 'number') ? (k as SwingKey[]) : null;
export const FRONT_SWING_KEYS: SwingKey[] = fromBlender((BLENDER_KEYS as { front?: unknown }).front) ?? HAND_FRONT_SWING_KEYS;
export const HIND_SWING_KEYS: SwingKey[] = fromBlender((BLENDER_KEYS as { hind?: unknown }).hind) ?? HAND_HIND_SWING_KEYS;
export const WALK_KEYS_SOURCE: string = (BLENDER_KEYS as { source?: string }).source ?? '손으로 넣은 값';

/** 키 사이를 3차 에르미트로 (기울기 = 양옆 키의 차분 — 지나치게 튀지 않는 Catmull-Rom) */
export function sampleSwingKeys(keys: SwingKey[], u: number, out: { a: number; b: number; c: number }) {
  const n = keys.length;
  if (u <= keys[0].u) return Object.assign(out, { a: keys[0].a, b: keys[0].b, c: keys[0].c });
  if (u >= keys[n - 1].u) return Object.assign(out, { a: keys[n - 1].a, b: keys[n - 1].b, c: keys[n - 1].c });
  let i = 0;
  while (i < n - 2 && keys[i + 1].u < u) i++;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(n - 1, i + 2)];
  const h = k2.u - k1.u;
  const t = (u - k1.u) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const slope = (p0: number, p2: number, u0: number, u2: number) => (p2 - p0) / Math.max(1e-6, u2 - u0);
  for (const key of ['a', 'b', 'c'] as const) {
    const m1 = slope(k0[key], k2[key], k0.u, k2.u) * h;
    const m2 = slope(k1[key], k3[key], k1.u, k3.u) * h;
    out[key] = h00 * k1[key] + h10 * m1 + h01 * k2[key] + h11 * m2;
  }
  return out;
}

const _k = { a: 0, b: 0, c: 0 };

/**
 * 키 포즈의 발바닥 관절 위치: 위 관절(어깨/엉덩이) 기준 앞(fwd)·아래(down) 거리 (m).
 * la/lb/lc = 세 마디 길이
 */
export function keyedPawOffset(keys: SwingKey[], u: number, la: number, lb: number, lc: number, out: { fwd: number; down: number }) {
  sampleSwingKeys(keys, u, _k);
  out.fwd = la * Math.sin(_k.a) + lb * Math.sin(_k.b) + lc * Math.sin(_k.c);
  out.down = la * Math.cos(_k.a) + lb * Math.cos(_k.b) + lc * Math.cos(_k.c);
  return out;
}

/** 키 포즈의 발허리 각도 (= Cat 의 leg.alpha 와 같은 약속: + 면 위 관절이 발 뒤) */
export function keyedAlpha(keys: SwingKey[], u: number) {
  return sampleSwingKeys(keys, u, _k).c;
}
