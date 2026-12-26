import * as THREE from 'three';
import { basisQuat } from '../math';

export type V3 = [number, number, number];

export interface BoneDef {
  name: string;
  parent: string | null;
  head: V3;
  tail: V3;
}

/*
 * ── 리그 규격 (Rig contract) ──────────────────────────────────────────
 * 나중에 들어올 리토폴로지 모델도 이 뼈 이름/계층/방향 규칙만 지키면 그대로 교체된다.
 * - 단위: m, 실제 집고양이 크기 (몸길이 ≈ 46cm, 어깨높이 ≈ 25cm, 꼬리 ≈ 30cm)
 * - 기본 자세: 네 발로 선 중립 자세, +Z 를 바라봄, Y 가 위, 고양이의 왼쪽 = +X
 * - 뼈 로컬축: +Y = 뼈 방향(머리→꼬리), +X = 몸의 오른쪽, +Z = X × Y
 * 자세한 내용은 RIG.md
 */
const CENTER: BoneDef[] = [
  { name: 'root', parent: null, head: [0, 0, 0], tail: [0, 0, 0.1] },
  { name: 'pelvis', parent: 'root', head: [0, 0.245, -0.17], tail: [0, 0.255, -0.12] },
  { name: 'spine_01', parent: 'pelvis', head: [0, 0.255, -0.12], tail: [0, 0.262, -0.05] },
  { name: 'spine_02', parent: 'spine_01', head: [0, 0.262, -0.05], tail: [0, 0.264, 0.02] },
  { name: 'spine_03', parent: 'spine_02', head: [0, 0.264, 0.02], tail: [0, 0.26, 0.085] },
  { name: 'chest', parent: 'spine_03', head: [0, 0.26, 0.085], tail: [0, 0.255, 0.15] },
  { name: 'neck_01', parent: 'chest', head: [0, 0.255, 0.15], tail: [0, 0.276, 0.188] },
  { name: 'neck_02', parent: 'neck_01', head: [0, 0.276, 0.188], tail: [0, 0.3, 0.22] },
  { name: 'head', parent: 'neck_02', head: [0, 0.3, 0.22], tail: [0, 0.29, 0.305] },
  { name: 'jaw', parent: 'head', head: [0, 0.284, 0.232], tail: [0, 0.27, 0.29] },
];

/** 왼쪽(+X) 뼈. 오른쪽은 거울 복사 */
const LEFT: BoneDef[] = [
  { name: 'ear_L_01', parent: 'head', head: [0.022, 0.326, 0.236], tail: [0.03, 0.35, 0.234] },
  { name: 'ear_L_02', parent: 'ear_L_01', head: [0.03, 0.35, 0.234], tail: [0.034, 0.368, 0.231] },
  { name: 'eye_L', parent: 'head', head: [0.021, 0.309, 0.282], tail: [0.021, 0.309, 0.294] },
  // 앞다리: 견갑골(몸통 위를 미끄러지듯 움직임) → 위팔 → 아래팔 → 앞발허리 → 발가락
  { name: 'scapula_L', parent: 'chest', head: [0.034, 0.268, 0.1], tail: [0.04, 0.205, 0.14] },
  { name: 'upperarm_L', parent: 'scapula_L', head: [0.04, 0.205, 0.14], tail: [0.04, 0.12, 0.103] },
  { name: 'forearm_L', parent: 'upperarm_L', head: [0.04, 0.12, 0.103], tail: [0.038, 0.032, 0.118] },
  { name: 'hand_L', parent: 'forearm_L', head: [0.038, 0.032, 0.118], tail: [0.036, 0.012, 0.128] },
  { name: 'fingers_L', parent: 'hand_L', head: [0.036, 0.012, 0.128], tail: [0.036, 0.008, 0.15] },
  // 뒷다리: 넓적다리 → 정강이 → 뒷발허리(발꿈치=hock 가 높이 떠 있음) → 발가락
  { name: 'thigh_L', parent: 'pelvis', head: [0.045, 0.226, -0.176], tail: [0.047, 0.137, -0.11] },
  { name: 'shin_L', parent: 'thigh_L', head: [0.047, 0.137, -0.11], tail: [0.045, 0.075, -0.205] },
  { name: 'foot_L', parent: 'shin_L', head: [0.045, 0.075, -0.205], tail: [0.042, 0.012, -0.18] },
  { name: 'toes_L', parent: 'foot_L', head: [0.042, 0.012, -0.18], tail: [0.042, 0.008, -0.155] },
];

export const TAIL_COUNT = 10;
export const tailName = (i: number) => `tail_${String(i).padStart(2, '0')}`;

function tailDefs(): BoneDef[] {
  const out: BoneDef[] = [];
  let p: V3 = [0, 0.25, -0.205];
  let pitch = -0.2;
  for (let i = 1; i <= TAIL_COUNT; i++) {
    const len = 0.03;
    const t: V3 = [p[0], p[1] + Math.sin(pitch) * len, p[2] - Math.cos(pitch) * len];
    out.push({ name: tailName(i), parent: i === 1 ? 'pelvis' : tailName(i - 1), head: p, tail: t });
    p = t;
    pitch -= 0.06;
  }
  return out;
}

function mirror(d: BoneDef): BoneDef {
  const m = (s: string) => s.replace('_L', '_R');
  return {
    name: m(d.name),
    parent: d.parent ? m(d.parent) : null,
    head: [-d.head[0], d.head[1], d.head[2]],
    tail: [-d.tail[0], d.tail[1], d.tail[2]],
  };
}

/**
 * 몸통 길이 조정: 골반·뒷다리·꼬리는 통째로 앞으로 옮기고, 그 사이 척추는 고르게 줄인다.
 * (뒷다리 마디 길이·각도는 그대로)
 */
const BODY_SHORTEN = 0.04;
const CHEST_Z = 0.085;
const SPINE_START_Z = -0.12;
const isRear = (n: string) => /^(pelvis|thigh|shin|foot|toes|tail)/.test(n);
function shorten(d: BoneDef): BoneDef {
  const fz = (z: number) => {
    if (isRear(d.name)) return z + BODY_SHORTEN;
    if (z >= CHEST_Z) return z;
    return z + BODY_SHORTEN * clamp01((CHEST_Z - z) / (CHEST_Z - SPINE_START_Z));
  };
  return { ...d, head: [d.head[0], d.head[1], fz(d.head[2])], tail: [d.tail[0], d.tail[1], fz(d.tail[2])] };
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const CAT_BONE_DEFS: BoneDef[] = [...CENTER, ...LEFT, ...LEFT.map(mirror), ...tailDefs()].map(shorten);

const RIGHT_HINT = new THREE.Vector3(-1, 0, 0);

export class CatSkeleton {
  readonly root: THREE.Bone;
  readonly bones = new Map<string, THREE.Bone>();
  readonly lengths = new Map<string, number>();
  readonly restLocalQ = new Map<string, THREE.Quaternion>();
  readonly restLocalPos = new Map<string, THREE.Vector3>();
  readonly restWorldQ = new Map<string, THREE.Quaternion>();
  readonly restHead = new Map<string, THREE.Vector3>();
  readonly restTail = new Map<string, THREE.Vector3>();

  constructor(defs: BoneDef[] = CAT_BONE_DEFS) {
    for (const d of defs) {
      const head = new THREE.Vector3(...d.head);
      const tail = new THREE.Vector3(...d.tail);
      const dir = tail.clone().sub(head);
      const wq = basisQuat(dir, RIGHT_HINT);
      const bone = new THREE.Bone();
      bone.name = d.name;
      if (d.parent) {
        const parent = this.bone(d.parent);
        const inv = this.restWorldQ.get(d.parent)!.clone().invert();
        bone.position.copy(head.clone().sub(this.restHead.get(d.parent)!).applyQuaternion(inv));
        bone.quaternion.copy(inv.multiply(wq));
        parent.add(bone);
      } else {
        bone.position.copy(head);
        bone.quaternion.copy(wq);
      }
      this.bones.set(d.name, bone);
      this.lengths.set(d.name, dir.length());
      this.restLocalQ.set(d.name, bone.quaternion.clone());
      this.restLocalPos.set(d.name, bone.position.clone());
      this.restWorldQ.set(d.name, wq);
      this.restHead.set(d.name, head);
      this.restTail.set(d.name, tail);
    }
    this.root = this.bone('root');
  }

  bone(name: string): THREE.Bone {
    const b = this.bones.get(name);
    if (!b) throw new Error(`bone not found: ${name}`);
    return b;
  }

  len(name: string): number {
    return this.lengths.get(name)!;
  }
}
