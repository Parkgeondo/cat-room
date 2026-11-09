import * as THREE from 'three';

export const UP = new THREE.Vector3(0, 1, 0);

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (t: number) => {
  t = clamp01(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** 프레임레이트와 무관한 지수 감쇠 계수 */
export const damp = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);
export const frac = (x: number) => x - Math.floor(x);

export function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** yaw 0 = +Z 방향. 앞 = (sin, 0, cos) */
export function forwardFromYaw(yaw: number, out = new THREE.Vector3()) {
  return out.set(Math.sin(yaw), 0, Math.cos(yaw));
}
/** 오른쪽 = forward × up = (-cos, 0, sin) */
export function rightFromYaw(yaw: number, out = new THREE.Vector3()) {
  return out.set(-Math.cos(yaw), 0, Math.sin(yaw));
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/**
 * 로컬 +Y 가 yDir 을 향하고, 로컬 +X 가 xHint 에 최대한 가까운 회전.
 * 뼈 규칙: Y = 뼈 방향(머리→꼬리), X = 몸의 오른쪽, Z = X × Y.
 */
export function basisQuat(yDir: THREE.Vector3, xHint: THREE.Vector3, out = new THREE.Quaternion()) {
  _y.copy(yDir).normalize();
  _x.copy(xHint).addScaledVector(_y, -xHint.dot(_y));
  if (_x.lengthSq() < 1e-10) {
    _x.set(1, 0, 0).addScaledVector(_y, -_y.x);
    if (_x.lengthSq() < 1e-10) _x.set(0, 0, 1).addScaledVector(_y, -_y.z);
  }
  _x.normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

/** 키 사이를 코사인으로 부드럽게 잇는 곡선. keys 는 t 오름차순. */
export function keyCurve(keys: ReadonlyArray<readonly [number, number]>, t: number) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const u = (t - t0) / (t1 - t0);
      return lerp(v0, v1, (1 - Math.cos(u * Math.PI)) * 0.5);
    }
  }
  return keys[keys.length - 1][1];
}

/** 임계 감쇠 스프링 (튀지 않고 가장 빠르게 목표에 붙음) */
export class Spring1 {
  vel = 0;
  constructor(public value = 0) {}
  update(target: number, omega: number, dt: number) {
    const x = this.value - target;
    const e = Math.exp(-omega * dt);
    const temp = (this.vel + omega * x) * dt;
    this.vel = (this.vel - omega * temp) * e;
    this.value = target + (x + temp) * e;
    return this.value;
  }
  reset(v: number) {
    this.value = v;
    this.vel = 0;
  }
}
