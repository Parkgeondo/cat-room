/*
 * 걸을 때 골반·등·가슴·어깨뼈의 움직임과 목 높이 (한 곳에서 정한다).
 *
 * 예전에는 골반·가슴·어깨뼈·등·머리가 저마다 따로 만든 사인파로 흔들려 발과 박자가 어긋났다
 * (가슴은 같은 쪽 앞발과 거의 반대로 돌고, 엉덩이와 등은 1/4바퀴 넘게 늦었다).
 * 여기서는 네 발의 디딤에서 모든 값을 끌어낸다:
 *  - load: 그 발이 디딤 한가운데면 1, 옮기는 한가운데면 −1 → 어깨뼈·골반의 높이와 무게 쏠림
 *  - reach: 그 발이 가장 앞이면 1, 가장 뒤면 −1 → 골반과 가슴의 회전, 거기서 생기는 등의 물결
 * 어깨뼈: 디딤 한가운데 가장 높고 옮기는 한가운데 가장 낮다 (Boczek-Funcke 등 1996, X선)
 */

const TAU = Math.PI * 2;

export const WALK_BODY = {
  /** 어깨뼈가 등 위로 오르내리는 정도 (0~1, 어깨뼈 미끄럼 한계에 대한 비율) */
  scap: 0.62,
  /** 골반 좌우 기울기 / 가슴 좌우 기울기 (rad) */
  rollP: 0.06,
  rollC: 0.045,
  /** 골반 / 가슴이 같은 쪽 발을 따라 앞뒤로 도는 각 (rad) */
  yawP: 0.085,
  yawC: 0.05,
  /** 디딘 발 쪽으로 쏠림: 골반 / 가슴 (m) */
  swayP: 0.009,
  swayC: 0.007,
  /** 거들이 오르내림 (m, 한 걸음에 두 번) */
  bob: 0.005,
  /** 걸을 때 목을 앞으로 뻗어 낮추는 정도 (0 = 서 있을 때 그대로 약 54°, 1 = 약 35°) */
  neck: 1,
};

/** 한 발의 디딤 한가운데를 기준으로 한 위상 (rad). offset = 닿는 때, duty = 디딤 비율 */
const mid = (phase: number, offset: number, duty: number) => TAU * (phase - offset - duty / 2);

export interface WalkBody {
  /** 왼쪽 앞·뒷발의 load (오른쪽은 부호 반대), 왼쪽 앞·뒷발의 reach */
  loadF: number;
  loadH: number;
  reachF: number;
  reachH: number;
}

/** 지금 위상에서 온몸이 따를 네 값. 왼뒷발이 닿는 때가 위상 0, 왼앞발은 offF */
export function walkBody(phase: number, offF: number, dutyF: number, dutyH: number, out: WalkBody): WalkBody {
  out.loadF = Math.cos(mid(phase, offF, dutyF));
  out.loadH = Math.cos(mid(phase, 0, dutyH));
  // 발은 닿기 직전에 가장 앞, 떼기 직후에 가장 뒤 → 두 때의 가운데 위상을 쓴다 (디딤 한가운데보다 1/4바퀴 앞)
  out.reachF = -Math.sin(mid(phase, offF, dutyF));
  out.reachH = -Math.sin(mid(phase, 0, dutyH));
  return out;
}

/**
 * 걸을 때 척추의 옆 물결: 골반은 p, 가슴은 c 만큼 돌아 있고, 가슴 자리는 옆으로 밀리지 않게 하는 마디별 회전.
 * 몸 방향에 대한 각을 θ(s) = p + a·s + b·s² (s = 0 골반 … 1 가슴) 로 두고, 마디 길이로 잰 옆 밀림 Σ L·θ 가 0 이 되게 푼다.
 * len = 골반부터 마지막 척추까지의 마디 길이. out[i] = i 번째 척추뼈가 앞 마디보다 더 도는 각
 */
export function spineWave(p: number, c: number, len: readonly number[], out: number[]): number[] {
  const n = len.length;
  let l0 = 0;
  let l1 = 0;
  let l2 = 0;
  for (let i = 0; i < n; i++) {
    const s = i / n;
    l0 += len[i];
    l1 += len[i] * s;
    l2 += len[i] * s * s;
  }
  const b = (p * l0 + (c - p) * l1) / (l1 - l2);
  const a = c - p - b;
  const at = (s: number) => p + a * s + b * s * s;
  for (let i = 0; i < n; i++) out[i] = at((i + 1) / n) - at(i / n);
  return out;
}
