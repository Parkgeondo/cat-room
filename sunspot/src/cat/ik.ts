import * as THREE from 'three';
import { basisQuat, clamp } from '../math';

const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _b = new THREE.Vector3();

/** 뼈의 월드 회전을 지정 (부모 기준 로컬로 변환해서 넣음) */
export function setBoneWorldQuat(bone: THREE.Object3D, worldQ: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(worldQ));
}

/** 뼈의 월드 위치를 지정 */
export function setBoneWorldPos(bone: THREE.Object3D, worldPos: THREE.Vector3) {
  const parent = bone.parent!;
  parent.updateWorldMatrix(true, false);
  _v.copy(worldPos);
  parent.worldToLocal(_v);
  bone.position.copy(_v);
}

/** 뼈의 +Y 가 target 을 향하도록 회전 (길이는 그대로). xHint = 몸의 오른쪽 */
export function aimBone(bone: THREE.Bone, target: THREE.Vector3, xHint: THREE.Vector3) {
  bone.getWorldPosition(_v);
  _w.subVectors(target, _v);
  if (_w.lengthSq() < 1e-12) return;
  basisQuat(_w, xHint, _q);
  setBoneWorldQuat(bone, _q);
  bone.updateMatrixWorld(true);
}

/**
 * 두 마디 IK (law of cosines).
 * a: 뿌리 관절, target: 끝 목표, poleDir: 가운데 관절이 튀어나갈 방향.
 * 반환값: 닿지 못한 거리 (0 이면 정확히 닿음)
 */
export function solveTwoBone(
  a: THREE.Vector3,
  target: THREE.Vector3,
  l1: number,
  l2: number,
  poleDir: THREE.Vector3,
  outMid: THREE.Vector3,
  outEnd: THREE.Vector3,
): number {
  _d.subVectors(target, a);
  let dist = _d.length();
  if (dist < 1e-6) {
    _d.set(0, -1, 0);
    dist = 1e-6;
  } else {
    _d.divideScalar(dist);
  }
  const dc = clamp(dist, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const cosA = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  _b.copy(poleDir).addScaledVector(_d, -poleDir.dot(_d));
  if (_b.lengthSq() < 1e-10) _b.set(0, 1, 0).addScaledVector(_d, -_d.y);
  _b.normalize();
  outMid.copy(a).addScaledVector(_d, l1 * cosA).addScaledVector(_b, l1 * sinA);
  outEnd.copy(a).addScaledVector(_d, dc);
  return Math.max(0, dist - dc);
}
