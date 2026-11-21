import * as THREE from 'three';
import { G } from '../gfx/soft';
import type { Cat } from './cat';

/**
 * 동공 크기 (0 = 가는 세로 슬릿, 1 = 거의 동그랗게) 를 정한다.
 *   밝기: 머리가 창 햇빛 조각 안에 있으면 좁게, 그늘이면 넓게
 *   상태: 점프를 노릴 때(겨냥·웅크림)·뛰는 중엔 커지고(사냥 집중), 빨리 걸으면 조금 커지고, 식빵으로 졸 땐 조금 작아진다
 *   속도: 좁아질 땐 빠르게, 넓어질 땐 천천히 (진짜 동공처럼)
 */
export const PUPIL = {
  shade: 0.42,
  sun: 0.1,
  aim: 0.45,
  jump: 0.3,
  move: 0.12,
  loaf: -0.08,
  constrictT: 0.18,
  dilateT: 0.6,
};

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** soft.ts 의 windowCookie 와 같은 계산: 이 점에서 해 쪽으로 간 직선이 뒷벽 창 유리를 지나면 1 */
function windowCookie(p: THREE.Vector3): number {
  const s = G.uSunDir.value;
  const room = G.uRoom.value;
  const win = G.uWin.value;
  const bar = G.uBar.value;
  const t = Math.max((room.y - p.z) / s.z, 0);
  const hx = p.x + s.x * t - win.x;
  const hy = p.y + s.y * t - win.y;
  const soft = 0.008 + 0.014 * t;
  const m = smooth(0, soft, win.z - Math.abs(hx)) * smooth(0, soft, win.w - Math.abs(hy));
  return m * smooth(bar - soft * 0.5, bar + soft * 0.5, Math.abs(hx)) * smooth(bar - soft * 0.5, bar + soft * 0.5, Math.abs(hy));
}

export class PupilDriver {
  /** 지금 동공 크기 */
  value = 0.35;
  /** 고정값 (테스트용, null 이면 자동) */
  override: number | null = null;
  private readonly tmp = new THREE.Vector3();
  private sunLit = 0;

  update(dt: number, cat: Cat) {
    if (dt <= 0) return;
    cat.skel.bone('head').getWorldPosition(this.tmp);
    // 창살 그림자를 지날 때마다 깜빡이지 않게 밝기도 조금 늦게 따라간다
    this.sunLit += (windowCookie(this.tmp) - this.sunLit) * (1 - Math.exp(-dt / 0.25));
    let target = PUPIL.shade + (PUPIL.sun - PUPIL.shade) * this.sunLit;
    const jp = cat.jumpPhase;
    if (jp === 'aim' || jp === 'crouch') target += PUPIL.aim;
    else if (jp) target += PUPIL.jump;
    target += PUPIL.move * Math.min(1, cat.speed / 0.4);
    if (cat.sit?.kind === 'loaf' && cat.sit.phase === 'hold') target += PUPIL.loaf;
    target = Math.min(1, Math.max(0, this.override ?? target));
    const T = target < this.value ? PUPIL.constrictT : PUPIL.dilateT;
    this.value += (target - this.value) * (1 - Math.exp(-dt / T));
  }
}
