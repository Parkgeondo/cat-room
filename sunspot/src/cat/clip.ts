import * as THREE from 'three';
import type { CatSkeleton } from './skeleton';
import data from './clips.json';

/**
 * 키프레임 클립: 블렌더에서 만든 동작(CLIP_<이름>)을 그대로 재생한다.
 *
 * tools/blender_export_clip.py 가 프레임마다 뼈의 '쉬는 자세 → 지금' 변형 D(게임 좌표, root 기준)를 clips.json 에 쓴다.
 * 여기서는 그걸 게임 뼈대의 쉬는 자세에 곱해 뼈마다 부모 기준 위치·회전으로 바꿔 둔다 (불러올 때 한 번).
 * → 블렌더와 게임의 뼈 축 약속이 달라도 메시는 블렌더 화면과 똑같이 움직인다.
 *
 * 클립은 제자리 동작이다: root 는 움직이지 않고, 게임이 root(= 몸의 틀)를 길 위로 옮긴다.
 * 걷기 클립의 보폭(stride) = 한 바퀴 동안 디딘 발이 뒤로 가는 거리 → 몸이 보폭만큼 가면 위상이 1 돈다 (발이 안 미끄러진다).
 */
interface ClipJson {
  fps: number;
  frames: number;
  cyclic: boolean;
  stride: number;
  bones: string[];
  /** 프레임마다 뼈 순서대로 [qx, qy, qz, qw, x, y, z] */
  d: number[][];
  contact: Record<string, number[]>;
}

const CLIPS = (data as unknown as { clips: Record<string, ClipJson> }).clips;

export class PoseClip {
  readonly frames: number;
  readonly cyclic: boolean;
  /** 한 바퀴에 몸이 가는 거리 (m). 걷기가 아니면 0 */
  readonly stride: number;
  /** 한 바퀴 시간 (초, 블렌더에서 만든 속도 그대로일 때) */
  readonly duration: number;
  /** 이 클립이 움직이는 뼈 (부모가 먼저) */
  readonly bones: THREE.Bone[];
  /** 다리(LF·RF·LH·RH)마다 프레임별 디딤 여부 */
  readonly contact: Record<string, number[]>;
  private readonly pos: Float32Array;
  private readonly quat: Float32Array;
  /** 다리마다 프레임별 발 볼 자리 (틀 기준: x = 고양이 왼쪽, z = 앞) */
  private readonly paw: Record<string, Float32Array> = {};

  constructor(json: ClipJson, skel: CatSkeleton, drive: string[]) {
    this.frames = json.frames;
    this.cyclic = json.cyclic;
    this.stride = json.stride;
    this.duration = json.frames / json.fps;
    this.contact = json.contact;
    const order = [...skel.bones.keys()]; // 부모가 먼저
    this.bones = order.filter((n) => drive.includes(n)).map((n) => skel.bone(n));
    const nb = this.bones.length;
    this.pos = new Float32Array(json.frames * nb * 3);
    this.quat = new Float32Array(json.frames * nb * 4);

    const one = new THREE.Vector3(1, 1, 1);
    const col = new Map(json.bones.map((n, i) => [n, i * 7]));
    const restW = new Map<string, THREE.Matrix4>();
    const restL = new Map<string, THREE.Matrix4>();
    for (const n of order) {
      restW.set(n, new THREE.Matrix4().compose(skel.restHead.get(n)!, skel.restWorldQ.get(n)!, one));
      restL.set(n, new THREE.Matrix4().compose(skel.restLocalPos.get(n)!, skel.restLocalQ.get(n)!, one));
    }
    const world = new Map<string, THREE.Matrix4>(order.map((n) => [n, new THREE.Matrix4()]));
    const D = new THREE.Matrix4();
    const L = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const slot = new Map(this.bones.map((b, i) => [b.name, i]));
    for (let f = 0; f < json.frames; f++) {
      const row = json.d[f];
      for (const n of order) {
        const W = world.get(n)!;
        const parent = skel.bone(n).parent as THREE.Bone | null;
        const pw = parent && (parent as THREE.Bone).isBone ? world.get(parent.name)! : null;
        const k = col.get(n);
        if (!pw) {
          W.copy(restW.get(n)!); // root = 제자리 틀
        } else if (k === undefined) {
          W.multiplyMatrices(pw, restL.get(n)!); // 클립에 없는 뼈는 부모를 따라간다
        } else {
          q.set(row[k], row[k + 1], row[k + 2], row[k + 3]).normalize();
          D.compose(p.set(row[k + 4], row[k + 5], row[k + 6]), q, one);
          W.multiplyMatrices(D, restW.get(n)!);
        }
        for (const [leg, bn] of PAW_BONES) {
          if (bn === n) (this.paw[leg] ??= new Float32Array(json.frames * 2)).set([W.elements[12], W.elements[14]], f * 2);
        }
        const i = slot.get(n);
        if (i === undefined || !pw) continue;
        L.copy(pw).invert().multiply(W).decompose(p, q, s);
        p.toArray(this.pos, (f * nb + i) * 3);
        q.toArray(this.quat, (f * nb + i) * 4);
      }
    }
  }

  /** 위상 0..1 (한 바퀴)의 자세를 뼈에 쓴다 (프레임 사이는 보간) */
  apply(phase: number) {
    const nb = this.bones.length;
    const n = this.frames;
    let x = this.cyclic ? (phase - Math.floor(phase)) * n : Math.min(Math.max(phase, 0), 1) * (n - 1);
    let i = Math.floor(x);
    if (i >= n) i = n - 1;
    x -= i;
    const j = this.cyclic ? (i + 1) % n : Math.min(i + 1, n - 1);
    for (let b = 0; b < nb; b++) {
      const bone = this.bones[b];
      const a = (i * nb + b) * 3;
      const c = (j * nb + b) * 3;
      bone.position.set(
        this.pos[a] + (this.pos[c] - this.pos[a]) * x,
        this.pos[a + 1] + (this.pos[c + 1] - this.pos[a + 1]) * x,
        this.pos[a + 2] + (this.pos[c + 2] - this.pos[a + 2]) * x,
      );
      _qa.fromArray(this.quat, (i * nb + b) * 4);
      _qb.fromArray(this.quat, (j * nb + b) * 4);
      bone.quaternion.copy(_qa).slerp(_qb, x);
    }
  }

  /** 이 위상에서 다리가 디디고 있는지 */
  planted(leg: string, phase: number) {
    const c = this.contact[leg];
    if (!c) return false;
    return c[Math.min(this.frames - 1, Math.floor((phase - Math.floor(phase)) * this.frames))] === 1;
  }

  /** 스윙 진행도 0..1 (발을 뗀 뒤 다시 딛기까지). 디디고 있으면 −1 */
  swing(leg: string, phase: number) {
    const c = this.contact[leg];
    if (!c) return -1;
    const n = this.frames;
    const x = (phase - Math.floor(phase)) * n;
    const i = Math.min(n - 1, Math.floor(x));
    if (c[i] === 1) return -1;
    let back = 0;
    let ahead = 0;
    while (back < n && c[(i - back - 1 + n) % n] !== 1) back++;
    while (ahead < n && c[(i + ahead + 1) % n] !== 1) ahead++;
    return Math.min(1, (back + (x - i)) / (back + ahead + 1));
  }

  /** 프레임 i (0 ~ frames−1) 에서 발 볼 자리 (틀 기준 x = 왼쪽, z = 앞) 와 디딤 여부 */
  pawAt(leg: string, i: number, out: { x: number; z: number; on: boolean }) {
    const p = this.paw[leg];
    out.x = p[i * 2];
    out.z = p[i * 2 + 1];
    out.on = this.contact[leg][i] === 1;
    return out;
  }

  /**
   * 떠 있는 발이 다음에 딛는 자리 (틀 기준 x·z) 와 그때까지 남은 위상.
   * 틀은 그동안 보폭 × 남은 위상만큼 앞으로 가므로, 월드에서 딛을 곳 = 지금 틀 + 앞으로 (z + stride·dphase), 왼쪽으로 x
   */
  landing(leg: string, phase: number, out: { x: number; z: number; dphase: number }) {
    const c = this.contact[leg];
    const p = this.paw[leg];
    const n = this.frames;
    const x = (phase - Math.floor(phase)) * n;
    let j = Math.min(n - 1, Math.floor(x));
    let steps = 0;
    while (steps < n && c[j] !== 1) {
      j = (j + 1) % n;
      steps++;
    }
    out.x = p[j * 2];
    out.z = p[j * 2 + 1];
    out.dphase = Math.max(0, Math.floor(x) + steps - x) / n;
    return out;
  }
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
/** 다리 → 발 볼 뼈 (발가락 뼈의 머리 = 발 볼 관절) */
const PAW_BONES: [string, string][] = [['LF', 'fingers_L'], ['RF', 'fingers_R'], ['LH', 'toes_L'], ['RH', 'toes_R']];

/** clips.json 에 그 이름의 클립이 있으면 이 뼈대용으로 풀어 돌려준다 */
export function loadClip(name: string, skel: CatSkeleton, drive: string[]): PoseClip | null {
  const json = CLIPS[name];
  if (!json || !json.frames || json.d.length < json.frames) return null;
  return new PoseClip(json, skel, drive);
}
