import * as THREE from 'three';
import { TAIL_COUNT, tailName, type CatSkeleton } from './skeleton';
import { lerp } from '../math';
import type { LegId } from './cat';

/*
 * 임시 '캡슐 고양이'. 뼈마다 캡슐/구를 붙인 것.
 * 나중에 리토폴로지 모델(SkinnedMesh)로 교체될 때 이 파일만 바뀐다.
 * 뼈 로컬축: +Y = 뼈 방향, +X = 몸 오른쪽, +Z = 등 쪽(가로 뼈 기준)
 */

type MatKey = 'fur' | 'cream' | 'pink' | 'eye' | 'pupil';
interface Part {
  bone: string;
  kind: 'capsule' | 'sphere' | 'cone';
  r: number;
  len?: number;
  y?: number;
  off?: [number, number, number];
  scale?: [number, number, number];
  mat?: MatKey;
  leg?: LegId;
}

export const LEG_COLORS: Record<LegId, number> = { LF: 0xff5d5d, RF: 0x3fcf6e, LH: 0x4f8cff, RH: 0xffc02e };

function partList(): Part[] {
  const P: Part[] = [
    // 몸통: 척추는 등 쪽에 있으므로 몸통 덩어리는 척추보다 아래(−Z)로
    { bone: 'pelvis', kind: 'capsule', r: 0.047, len: 0.07, y: 0.01, off: [0, 0, -0.02], scale: [0.92, 1, 1.0] },
    { bone: 'spine_01', kind: 'capsule', r: 0.051, off: [0, 0, -0.03], scale: [0.9, 1, 1.12] },
    { bone: 'spine_02', kind: 'capsule', r: 0.05, off: [0, 0, -0.032], scale: [0.88, 1, 1.15] },
    { bone: 'spine_03', kind: 'capsule', r: 0.052, off: [0, 0, -0.033], scale: [0.88, 1, 1.16] },
    { bone: 'chest', kind: 'capsule', r: 0.055, off: [0, 0, -0.034], scale: [0.86, 1, 1.18] },
    { bone: 'neck_01', kind: 'capsule', r: 0.036, off: [0, 0, -0.014] },
    { bone: 'neck_02', kind: 'capsule', r: 0.032, off: [0, 0, -0.008] },
    // 머리
    { bone: 'head', kind: 'sphere', r: 0.043, y: 0.032, off: [0, 0, 0.004], scale: [1.08, 1.0, 0.92] },
    { bone: 'head', kind: 'sphere', r: 0.02, y: 0.07, off: [0, 0, -0.014], scale: [1.3, 0.9, 0.8] },
    { bone: 'head', kind: 'sphere', r: 0.0055, y: 0.088, off: [0, 0, -0.003], mat: 'pink' },
    { bone: 'jaw', kind: 'sphere', r: 0.013, y: 0.035, mat: 'cream' },
  ];
  for (const s of ['L', 'R'] as const) {
    const fl: LegId = s === 'L' ? 'LF' : 'RF';
    const hl: LegId = s === 'L' ? 'LH' : 'RH';
    P.push(
      { bone: `ear_${s}_01`, kind: 'cone', r: 0.016, len: 0.046, y: 0.021, scale: [1, 1, 0.42] },
      { bone: `eye_${s}`, kind: 'sphere', r: 0.0105, y: 0, mat: 'eye' },
      { bone: `eye_${s}`, kind: 'sphere', r: 0.0062, y: 0.0068, scale: [0.42, 1, 1.35], mat: 'pupil' },
      // 견갑골·위팔은 몸통 피부 안에 있다: 가늘게, 몸 안쪽으로
      { bone: `scapula_${s}`, kind: 'capsule', r: 0.016, off: [s === 'L' ? 0.006 : -0.006, 0, 0] },
      { bone: `upperarm_${s}`, kind: 'capsule', r: 0.019, off: [s === 'L' ? 0.005 : -0.005, 0, 0], scale: [0.8, 1, 1.1] },
      { bone: `forearm_${s}`, kind: 'capsule', r: 0.0145, leg: fl },
      { bone: `hand_${s}`, kind: 'capsule', r: 0.0115, mat: 'cream', leg: fl },
      { bone: `fingers_${s}`, kind: 'sphere', r: 0.0155, y: 0.009, off: [0, 0, 0.003], scale: [1.0, 1.35, 0.62], mat: 'cream', leg: fl },
      { bone: `thigh_${s}`, kind: 'capsule', r: 0.028, off: [0, 0, -0.002], scale: [0.78, 1, 1.1] },
      { bone: `shin_${s}`, kind: 'capsule', r: 0.0165, leg: hl },
      { bone: `foot_${s}`, kind: 'capsule', r: 0.0115, leg: hl },
      { bone: `toes_${s}`, kind: 'sphere', r: 0.016, y: 0.009, off: [0, 0, 0.003], scale: [1.0, 1.3, 0.6], mat: 'cream', leg: hl },
    );
  }
  for (let i = 1; i <= TAIL_COUNT; i++) {
    P.push({ bone: tailName(i), kind: 'capsule', r: lerp(0.017, 0.0105, (i - 1) / (TAIL_COUNT - 1)) });
  }
  return P;
}

export class CapsuleCat {
  readonly mats: Record<MatKey, THREE.MeshStandardMaterial>;
  private readonly legMeshes: Record<LegId, THREE.Mesh[]> = { LF: [], RF: [], LH: [], RH: [] };
  private readonly legMats: Record<LegId, THREE.MeshStandardMaterial>;

  constructor(skel: CatSkeleton) {
    this.mats = {
      fur: new THREE.MeshStandardMaterial({ color: 0xd08a48, roughness: 0.85 }),
      cream: new THREE.MeshStandardMaterial({ color: 0xf1e2c8, roughness: 0.9 }),
      pink: new THREE.MeshStandardMaterial({ color: 0xd98c8c, roughness: 0.6 }),
      eye: new THREE.MeshStandardMaterial({ color: 0xc9c23a, roughness: 0.15 }),
      pupil: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }),
    };
    this.legMats = {
      LF: new THREE.MeshStandardMaterial({ color: LEG_COLORS.LF, roughness: 0.7 }),
      RF: new THREE.MeshStandardMaterial({ color: LEG_COLORS.RF, roughness: 0.7 }),
      LH: new THREE.MeshStandardMaterial({ color: LEG_COLORS.LH, roughness: 0.7 }),
      RH: new THREE.MeshStandardMaterial({ color: LEG_COLORS.RH, roughness: 0.7 }),
    };

    for (const p of partList()) {
      const bone = skel.bone(p.bone);
      const boneLen = skel.len(p.bone);
      let geo: THREE.BufferGeometry;
      let y = p.y;
      if (p.kind === 'capsule') {
        const len = p.len ?? boneLen;
        geo = new THREE.CapsuleGeometry(p.r, Math.max(0.001, len), 6, 14);
        if (y === undefined) y = len / 2;
      } else if (p.kind === 'sphere') {
        geo = new THREE.SphereGeometry(p.r, 18, 14);
      } else {
        const len = p.len ?? boneLen;
        geo = new THREE.ConeGeometry(p.r, len, 14);
      }
      const mat = this.mats[p.mat ?? 'fur'];
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.off?.[0] ?? 0, (y ?? 0) + (p.off?.[1] ?? 0), p.off?.[2] ?? 0);
      if (p.scale) mesh.scale.set(...p.scale);
      mesh.castShadow = true;
      mesh.userData.baseMat = mat;
      bone.add(mesh);
      if (p.leg) this.legMeshes[p.leg].push(mesh);
    }
  }

  setLegColors(on: boolean) {
    for (const id of Object.keys(this.legMeshes) as LegId[]) {
      for (const m of this.legMeshes[id]) m.material = on ? this.legMats[id] : (m.userData.baseMat as THREE.Material);
    }
  }

  setGhost(on: boolean) {
    for (const m of [this.mats.fur, this.mats.cream]) {
      m.transparent = on;
      m.opacity = on ? 0.32 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }
}
