import * as THREE from 'three';
import type { Cat } from '../cat/cat';
import { PAW_H } from '../cat/constants';

/**
 * 클립 걷기 ↔ 절차적 걸음 비교 (같은 길을 두 번 걷게 하고 발을 잰다).
 *
 * 발 볼(발가락 뼈 머리)의 실제 월드 위치로 잰다 — 보이는 그대로.
 *  - 미끄러짐: 디딘 동안 발 볼이 처음 디딘 자리에서 수평으로 벗어난 최대 거리 (디딤마다 → 그중 최대·평균)
 *  - 디딘 발 높이: 지형 + 발바닥 두께 대비 (− = 파묻힘, + = 뜸)
 *  - 몸: 골반·가슴 뼈 높이가 오르내린 폭
 * 걷는 속도가 붙은 뒤(0.2 m/s 넘고, 클립이면 다 섞인 뒤)만 센다.
 */
export const CLIP_TEST_PATHS = {
  /** 빈 바닥 직선 2.1m */
  flat: { from: [-0.7, 0, Math.PI / 2], to: [1.4, 0] },
  /** 방석(8cm)을 가로질러 */
  cushion: { from: [-0.95, 0.65, Math.PI / 2], to: [0.65, 0.65] },
} as const;

/**
 * 걷기 시작·정지 때 발이 바닥을 끄는 거리. 빈 바닥을 같은 방향으로 네 번 끊어 걷게 하고(가다 서다),
 * 발이 디디고 있는 동안 발 볼이 수평으로 움직인 거리를 모두 더한다.
 * (디딤 = 클립만 재생 중이면 클립의 디딤, 절차적만이면 절차적 다리의 디딤, 섞이는 중이면 둘 다 디딤일 때)
 *  mode: 'hand' = 클립 + 발 넘겨주기, 'blend' = 클립 + 섞기만(예전), 'proc' = 절차적 걸음
 *  slideMm = 네 발 합계, transMm = 그중 클립이 섞이는 동안(0 < clipW < 1), maxMmPerFrame = 한 프레임 최대
 */
export function stopStartTest(cat: Cat, step: (dt: number) => void, dt: number, mode: 'hand' | 'blend' | 'proc') {
  const was = [cat.clipWalk, cat.clipHandover];
  cat.clipWalk = mode !== 'proc';
  cat.clipHandover = mode === 'hand';
  cat.placeAt(-0.9, 0, Math.PI / 2);
  for (let i = 0; i < Math.round(1 / dt); i++) step(dt);
  const p = new THREE.Vector3();
  const prev = cat.legs.map(() => ({ p: new THREE.Vector3(), low: false }));
  let slide = 0;
  let trans = 0;
  let mx = 0;
  let walked = 0;
  const rootPrev = cat.skel.root.position.clone();
  const tick = () => {
    step(dt);
    walked += Math.hypot(cat.skel.root.position.x - rootPrev.x, cat.skel.root.position.z - rootPrev.z);
    rootPrev.copy(cat.skel.root.position);
    cat.legs.forEach((leg, k) => {
      leg.chain.d.getWorldPosition(p);
      // '디디고 있다' = 지금 자세를 정하는 쪽이 그렇다고 할 때: 클립만이면 클립, 절차적만이면 절차적, 섞이는 중이면 둘 다
      const clipOn = cat.walkClip ? cat.walkClip.planted(leg.id, cat.clipPhase) : false;
      const low = cat.clipW >= 1 ? clipOn : cat.clipW <= 0 ? leg.planted : leg.planted && clipOn;
      if (low && prev[k].low) {
        const d = Math.hypot(p.x - prev[k].p.x, p.z - prev[k].p.z);
        slide += d;
        if (cat.clipW > 0 && cat.clipW < 1) trans += d;
        mx = Math.max(mx, d);
      }
      prev[k].p.copy(p);
      prev[k].low = low;
    });
  };
  for (const x of [-0.3, 0.3, 0.9, 1.4]) {
    cat.setGoal(new THREE.Vector3(x, 0, 0));
    for (let i = 0; i < Math.round(8 / dt) && (cat.isWalking || i < 30); i++) tick();
    for (let i = 0; i < Math.round(1.5 / dt); i++) tick();
  }
  cat.clipWalk = was[0];
  cat.clipHandover = was[1];
  const mm = (v: number) => +(v * 1000).toFixed(1);
  return { mode, walkedM: +walked.toFixed(2), slideMm: mm(slide), transMm: mm(trans), maxMmPerFrame: mm(mx) };
}

export function clipTest(cat: Cat, step: (dt: number) => void, dt: number, path: keyof typeof CLIP_TEST_PATHS, useClip: boolean) {
  const { from, to } = CLIP_TEST_PATHS[path];
  const was = cat.clipWalk;
  cat.clipWalk = useClip;
  cat.placeAt(from[0], from[1], from[2]);
  for (let i = 0; i < Math.round(1 / dt); i++) step(dt);
  const ok = cat.setGoal(new THREE.Vector3(to[0], 0, to[1]));
  const p = new THREE.Vector3();
  const legs = cat.legs.map(() => ({ on: false, start: new THREE.Vector3(), slip: 0, slips: [] as number[] }));
  let lo = Infinity;
  let hi = -Infinity;
  let pen = 0;
  let frames = 0;
  let dist = 0;
  const prev = cat.skel.root.position.clone();
  const range = { pelvis: [Infinity, -Infinity], chest: [Infinity, -Infinity] };
  let cycles = 0;
  let lastPh = 0;
  for (let i = 0; i < Math.round(14 / dt); i++) {
    step(dt);
    if (!cat.isWalking && i > 30) break;
    const steady = cat.speed > 0.2 && !cat.jump && (useClip ? cat.clipW >= 1 : true);
    const root = cat.skel.root.position;
    if (steady) {
      frames++;
      dist += Math.hypot(root.x - prev.x, root.z - prev.z);
      const ph = useClip ? cat.clipPhase : cat.phase;
      if (ph < lastPh) cycles++;
      lastPh = ph;
      for (const [name, r] of Object.entries(range)) {
        cat.skel.bone(name).getWorldPosition(p);
        const g = cat.room.heightAt(p.x, p.z);
        r[0] = Math.min(r[0], p.y - g);
        r[1] = Math.max(r[1], p.y - g);
      }
    }
    prev.copy(root);
    cat.legs.forEach((leg, k) => {
      const L = legs[k];
      leg.chain.d.getWorldPosition(p);
      const on = steady && (useClip ? cat.clipPlanted(leg) === true : leg.planted);
      const h = p.y - (cat.room.heightAt(p.x, p.z) + PAW_H);
      if (steady) pen = Math.min(pen, h);
      if (on) {
        if (!L.on) {
          L.start.copy(p);
          L.slip = 0;
        }
        L.slip = Math.max(L.slip, Math.hypot(p.x - L.start.x, p.z - L.start.z));
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      } else if (L.on) L.slips.push(L.slip);
      L.on = on;
    });
  }
  cat.clipWalk = was;
  const all = legs.flatMap((l) => l.slips);
  const mm = (v: number) => +(v * 1000).toFixed(1);
  return {
    ok,
    mode: useClip ? '클립' : '절차적',
    sec: +(frames * dt).toFixed(2),
    speedCms: +((dist / Math.max(1e-6, frames * dt)) * 100).toFixed(1),
    cycles,
    stances: all.length,
    slipMaxMm: mm(Math.max(0, ...all)),
    slipMeanMm: mm(all.reduce((a, b) => a + b, 0) / Math.max(1, all.length)),
    slipPerLegMm: Object.fromEntries(cat.legs.map((l, k) => [l.id, mm(Math.max(0, ...legs[k].slips))])),
    plantedPawMm: [mm(lo), mm(hi)],
    deepestPawMm: mm(pen),
    pelvisBobMm: mm(range.pelvis[1] - range.pelvis[0]),
    chestBobMm: mm(range.chest[1] - range.chest[0]),
  };
}
