import * as THREE from 'three';
import data from './corrections.json';

/**
 * 블렌더 보정 레이어.
 *
 * 블렌더에서 게임 동작을 구워 온 BAKE_<clip> 위에 FIX_<clip> 동작으로 뼈를 더 돌려 두면,
 * tools/blender_export_fix.py 가 그 '더 돌린 양'을 진행도별로 뽑아 corrections.json 에 쓴다.
 * 게임은 절차적 계산(발 디딤·지형·회전)을 다 한 뒤 마지막에 이 회전을 각 뼈에 곱한다 → 블렌더에서 본 모습과 같다.
 *
 * - 회전만 (위치·크기는 안 씀)
 * - 값은 게임 뼈의 로컬 좌표계 (블렌더 뼈 축과 다르므로 내보낼 때 바꿔 둔다)
 * - 다리 뼈를 돌리면 디딘 발이 미끄러진다 (블렌더에서도 똑같이 보인다). 척추·목·머리·귀·꼬리에 쓰는 게 좋다
 */
export type CorrectionClipId = 'walk' | 'stand' | 'sit' | 'loaf' | 'jump_up' | 'jump_down' | 'climb';

interface ClipData {
  /** 진행도 값 (오름차순). walk = 걸음 위상 0..1 (한 바퀴), sit/loaf = 0..2, jump = 0..5, climb = 0..6, stand = [0] */
  x: number[];
  cyclic?: boolean;
  /** 뼈 이름 → 진행도마다 회전 [x, y, z, w] */
  bones: Record<string, number[][]>;
}

const CLIPS = (data as { clips: Partial<Record<CorrectionClipId, ClipData>> }).clips;

export const hasCorrections = () => Object.keys(CLIPS).length > 0;

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();

/** 이 클립의 보정을 진행도 x 에서 비중 w 만큼 뼈에 곱한다 */
export function applyCorrection(id: CorrectionClipId, x: number, w: number, bone: (name: string) => THREE.Bone | undefined) {
  const clip = CLIPS[id];
  if (!clip || w <= 0.001 || clip.x.length === 0) return;
  const xs = clip.x;
  const n = xs.length;
  // x 를 끼고 있는 두 표본 i, j 와 비율 f
  let i = 0;
  let j = 0;
  let f = 0;
  if (n > 1) {
    if (clip.cyclic) {
      x = ((x % 1) + 1) % 1;
      let k = xs.findIndex((v) => v > x);
      if (k === -1) k = n;
      i = (k - 1 + n) % n;
      j = k % n;
      const x0 = xs[i];
      let x1 = xs[j];
      let xx = x;
      if (x1 <= x0) x1 += 1;
      if (xx < x0) xx += 1;
      f = (xx - x0) / Math.max(1e-6, x1 - x0);
    } else if (x <= xs[0]) {
      i = j = 0;
    } else if (x >= xs[n - 1]) {
      i = j = n - 1;
    } else {
      j = xs.findIndex((v) => v > x);
      i = j - 1;
      f = (x - xs[i]) / Math.max(1e-6, xs[j] - xs[i]);
    }
  }
  for (const [name, qs] of Object.entries(clip.bones)) {
    const b = bone(name);
    if (!b) continue;
    _qa.fromArray(qs[i]).slerp(_qb.fromArray(qs[j]), f);
    if (w < 0.999) _qa.copy(IDENTITY).slerp(_qa.clone(), w);
    b.quaternion.multiply(_qa);
  }
}
