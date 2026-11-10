import * as THREE from 'three';
import type { Cat } from '../cat/cat';

/**
 * 점프 시험: 정해 둔 출발 자리·방향에서 가구 위/아래 목표로 보내고 단계별로 잰다.
 *  - 점프 전 시간·돈 각도 (좁은 가구 위에서 빙빙 돌다 뛰는지)
 *  - 단계별 다리 오차 최대 (발이 닿아야 할 자리와 실제 발 끝 거리, cm)
 *  - 착지 후 2초 동안 멈춰서 옮긴 걸음 수 (정리 걸음)
 */
export const JUMP_CASES: Record<string, [number, number, number, number, number, number]> = {
  'floor→stool': [-0.79, -0.3, Math.PI, -0.79, -0.99, 0.45],
  'floor→platform': [1.2, -0.2, Math.PI, 1.2, -1.0, 0.42],
  'floor→box': [-1.17, 0.9, Math.PI, -1.17, 0.32, 0.15],
  'stool→desk': [-0.75, -0.95, -Math.PI / 2, -1.3, -1.25, 0.75],
  'stool→desk(돌아서)': [-0.8, -0.9, 0, -1.3, -1.25, 0.75],
  'desk→floor': [-1.3, -1.2, 0, -1.3, -0.3, 0],
  'desk→stool': [-1.3, -1.2, Math.PI / 2, -0.75, -0.95, 0.45],
  'platform→floor': [1.2, -1.0, 0, 1.2, -0.2, 0],
  'stool→floor': [-0.79, -0.99, 0, -0.79, -0.2, 0],
  'stool→floor(돌아서)': [-0.79, -0.99, Math.PI, -0.79, -0.2, 0],
  'box→floor': [-1.17, 0.32, 0, -1.17, 0.95, 0],
  'floor→desk(기어오르기)': [-1.35, -0.45, Math.PI, -1.35, -1.25, 0.75],
};

export function jumpTest(cat: Cat, step: (dt: number) => void, dt: number, a: number[]) {
  const [sx, sz, syaw, gx, gz, gy] = a;
  const tmp = new THREE.Vector3();
  const err = (l: Cat['legs'][number]) => {
    l.chain.d.getWorldPosition(tmp);
    return tmp.distanceTo(l.pos);
  };
  cat.placeAt(sx, sz, syaw);
  for (let i = 0; i < Math.round(1.2 / dt); i++) step(dt);
  cat.setGoal(new THREE.Vector3(gx, gy, gz));
  const ph: Record<string, number> = {};
  let jumped = false;
  let endT = -1;
  let t = 0;
  let stillSteps = 0;
  let dh = 0;
  let preT = 0;
  let turn = 0;
  let py = cat.yaw;
  let last = cat.legs.map((l) => l.planted);
  for (let i = 0; i < Math.round(12 / dt); i++) {
    step(dt);
    t += dt;
    const j = cat.jump;
    if (!jumped && !j) turn += Math.abs(Math.atan2(Math.sin(cat.yaw - py), Math.cos(cat.yaw - py)));
    py = cat.yaw;
    let p: string | null = null;
    if (j) {
      if (!jumped) preT = t;
      jumped = true;
      dh = j.dh;
      p = j.phase;
    } else if (jumped) {
      if (endT < 0) endT = t;
      if (t - endT < 2) p = 'after';
    }
    if (p) for (const l of cat.legs) ph[p] = Math.max(ph[p] ?? 0, err(l));
    cat.legs.forEach((l, k) => {
      if (endT >= 0 && t - endT < 2 && last[k] && !l.planted && cat.speed < 0.03) stillSteps++;
    });
    last = cat.legs.map((l) => l.planted);
    if (endT >= 0 && t - endT > 2) break;
  }
  const cm = (x: number) => Math.round(x * 1000) / 10;
  return {
    jumped, dh: +dh.toFixed(2), preT: +preT.toFixed(1), turnDeg: Math.round((turn * 180) / Math.PI), stillSteps,
    errCm: Object.fromEntries(Object.entries(ph).map(([k, v]) => [k, cm(v)])),
  };
}
