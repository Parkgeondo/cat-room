import * as THREE from 'three';
import type { Cat } from '../cat/cat';
import { BOX_DEFS } from '../world/room';

/**
 * 게임 동작 굽기 (블렌더로 가져가서 보고 고치기용).
 *
 * 정해 둔 장면을 시뮬레이션으로 돌리며 초당 60번, 뼈마다 '쉬는 자세 대비 변형'(회전 + 이동, 게임 좌표)을 기록한다.
 * 블렌더(tools/blender_bake_import.py)는 이 변형을 리그의 쉬는 자세에 곱해 포즈를 만든다 → 뼈 축이 달라도 메시가 게임과 똑같이 움직인다.
 * 같이 기록하는 수치(속도·걸음 위상·척추 휨·발 디딤·다리 오차 등)는 블렌더에서 리그의 사용자 속성 곡선으로 보인다.
 *
 * 클립의 corr = 이 클립으로 고친 보정이 게임 어디에 들어가는지 (src/cat/corrections.ts), x = 프레임마다 그 진행도
 */
export const BAKE_CLIPS = ['walk', 'stand', 'uturn', 'jump_up', 'jump_down', 'climb', 'sit', 'loaf'] as const;
export type BakeClip = (typeof BAKE_CLIPS)[number];

const FPS = 60;

type Frame = { d: number[]; ch: Record<string, number>; x: number };

export function bakeClip(cat: Cat, step: (dt: number) => void, dt: number, clip: BakeClip) {
  const names = [...cat.skel.bones.keys()];
  const restInv = new Map<string, THREE.Matrix4>();
  const one = new THREE.Vector3(1, 1, 1);
  for (const n of names) restInv.set(n, new THREE.Matrix4().compose(cat.skel.restHead.get(n)!, cat.skel.restWorldQ.get(n)!, one).invert());
  const frames: Frame[] = [];
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const r = (v: number, k = 5) => +v.toFixed(k);
  const deg = (v: number) => r((v * 180) / Math.PI, 2);
  let xOf: () => number = () => 0;

  const sample = () => {
    cat.object.updateMatrixWorld(true);
    const d: number[] = [];
    for (const n of names) {
      // 뼈 크기(눈 깜빡임)는 빼고 옮긴다 — 크기가 섞인 채 쉬는 자세의 역을 곱하면 위치가 어긋나 블렌더에서 눈이 튄다
      cat.skel.bone(n).matrixWorld.decompose(p, q, s);
      m.compose(p, q, one).multiply(restInv.get(n)!).decompose(p, q, s);
      d.push(r(q.x), r(q.y), r(q.z), r(q.w), r(p.x), r(p.y), r(p.z));
    }
    const ch: Record<string, number> = {
      speed_cms: r(cat.speed * 100, 2),
      gait_phase: r(cat.phase, 4),
      gait_hz: r(cat.freq, 3),
      duty: r(cat.duty, 3),
      bend_deg: deg(cat.bend),
      rear_bend_deg: deg(cat.rearBend),
      yaw_deg: deg(cat.yaw),
      front_y_cm: r(cat.frontY * 100, 2),
      rear_y_cm: r(cat.rearY * 100, 2),
      jump_progress: cat.jump ? r(cat.jump.progress, 3) : -1,
      sit_progress: cat.sit ? r(cat.sit.progress, 3) : -1,
    };
    for (const l of cat.legs) {
      l.chain.d.getWorldPosition(tip);
      ch[`${l.id}_planted`] = l.planted ? 1 : 0;
      ch[`${l.id}_swing`] = r(l.planted ? 0 : l.u, 3);
      ch[`${l.id}_ik_cm`] = r(tip.distanceTo(l.pos) * 100, 2);
      ch[`${l.id}_paw_y_cm`] = r(l.pos.y * 100, 2);
    }
    frames.push({ d, ch, x: r(xOf(), 4) });
  };
  const per = Math.max(1, Math.round(1 / FPS / dt));
  let k = 0;
  const run = (sec: number, rec: boolean, until?: () => boolean) => {
    for (let i = 0; i < Math.round(sec / dt); i++) {
      step(dt);
      if (rec && k++ % per === 0) sample();
      if (until?.()) return true;
    }
    return false;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  let corr: string | null = null;
  let cyclic = false;
  switch (clip) {
    case 'walk': {
      // 바닥 직선 걷기: 속도가 오른 뒤 걸음 위상이 0 으로 넘어가는 때부터 다음 0 까지 한 주기
      cat.placeAt(-0.7, 0, Math.PI / 2);
      run(1, false);
      cat.setGoal(V(1.4, 0, 0));
      run(2.5, false);
      let prev = cat.phase;
      run(2, false, () => {
        const wrap = cat.phase < prev;
        prev = cat.phase;
        return wrap;
      });
      corr = 'walk';
      cyclic = true;
      xOf = () => cat.phase;
      sample();
      prev = cat.phase;
      run(2, true, () => {
        const wrap = cat.phase < prev;
        prev = cat.phase;
        return wrap;
      });
      frames.pop(); // 마지막 프레임은 다음 주기의 시작 (= 첫 프레임)
      break;
    }
    case 'stand':
      cat.placeAt(0.3, 0.1, 0.4);
      run(1.5, false);
      corr = 'stand';
      run(3, true);
      break;
    case 'uturn':
      cat.placeAt(-0.3, 0.2, Math.PI);
      run(1, false);
      cat.setGoal(V(-0.3, 0, 0.7));
      xOf = () => cat.time;
      run(7, true, () => !cat.isWalking);
      break;
    case 'jump_up':
    case 'jump_down':
    case 'climb': {
      // climb = 바닥 → 책상(75cm) 모서리 기어오르기
      if (clip === 'jump_up') cat.placeAt(-0.79, -0.3, Math.PI);
      else if (clip === 'climb') cat.placeAt(-1.35, -0.45, Math.PI);
      else cat.placeAt(-0.79, -0.99, 0);
      run(1.2, false);
      cat.setGoal(clip === 'jump_up' ? V(-0.79, 0.45, -0.99) : clip === 'climb' ? V(-1.35, 0.75, -1.25) : V(-0.79, 0, -0.2));
      corr = clip;
      let seen = false;
      xOf = () => (cat.jump ? cat.jump.progress : seen ? 5 : 0);
      run(10, true, () => {
        if (cat.jump) seen = true;
        return seen && !cat.jump;
      });
      run(0.8, true);
      break;
    }
    case 'sit':
    case 'loaf': {
      cat.placeAt(0.3, 0.1, 0.4);
      run(1.5, false);
      corr = clip;
      let after = false;
      xOf = () => (cat.sit ? cat.sit.progress : after ? 2 : 0);
      run(0.4, true);
      cat.sitDown(clip);
      run(6, true, () => cat.sit?.phase === 'hold');
      run(1.2, true);
      cat.standUp();
      run(5, true, () => {
        if (!cat.sit) after = true;
        return after;
      });
      run(0.5, true);
      break;
    }
  }

  return {
    source: 'cat-room src/debug/bake.ts (__cat.bake)',
    clip,
    corr,
    cyclic,
    fps: FPS,
    coords: '게임 좌표: Y 위, +Z 정면, +X 고양이 왼쪽. 블렌더 = (x, -z, y)',
    bones: names,
    rest: Object.fromEntries(names.map((n) => [n, { head: cat.skel.restHead.get(n)!.toArray().map((v) => r(v, 6)), q: cat.skel.restWorldQ.get(n)!.toArray().map((v) => r(v, 6)) }])),
    boxes: BOX_DEFS.map((b) => ({ name: b.name, label: b.label, min: b.min, max: b.max })),
    frames: frames.map((f) => ({ x: f.x, d: f.d })),
    channels: Object.fromEntries(Object.keys(frames[0]?.ch ?? {}).map((key) => [key, frames.map((f) => f.ch[key])])),
  };
}
