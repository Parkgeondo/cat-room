import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, WINDOW, setGroundBoxes, softMat, type SoftFeature } from '../gfx/soft';
import { WindowFx } from '../gfx/fx';

export interface BoxDef {
  name: string;
  label: string;
  min: [number, number, number];
  max: [number, number, number];
  color: number;
}

/**
 * 방. 단위 m. 충돌·길찾기는 아래 상자 치수 그대로이고, 보이는 모양만 꾸민다 (buildMeshes). 카메라는 +Z 쪽(방 앞)에서 -Z 쪽을 바라본다.
 * 모든 가구는 바닥부터 꽉 찬 상자로 취급한다 (Phase 0 단순화).
 */
export const BOX_DEFS: BoxDef[] = [
  { name: 'box', label: '상자 15cm', min: [-1.45, 0, 0.1], max: [-0.9, 0.15, 0.55], color: 0xc49a6c },
  { name: 'cushion', label: '방석 8cm', min: [-0.4, 0, 0.45], max: [0.05, 0.08, 0.85], color: 0x7d9fc9 },
  { name: 'step1', label: '계단 1단 14cm', min: [0.25, 0, -1.5], max: [0.51, 0.14, -0.9], color: 0xa29b92 },
  { name: 'step2', label: '계단 2단 28cm', min: [0.51, 0, -1.5], max: [0.77, 0.28, -0.9], color: 0x958e86 },
  { name: 'platform', label: '단상 42cm', min: [0.77, 0, -1.5], max: [2.0, 0.42, -0.7], color: 0x8a847c },
  { name: 'shelf', label: '책장 90cm', min: [-2.0, 0, -1.5], max: [-1.62, 0.9, -0.7], color: 0x6b4a32 },
  // Phase 1: 점프로만 오를 수 있는 높이. 바닥 → 스툴 → 책상 → 책장 으로 이어진다
  { name: 'stool', label: '스툴 45cm', min: [-1.03, 0, -1.23], max: [-0.55, 0.45, -0.75], color: 0xa8743f },
  { name: 'desk', label: '책상 75cm', min: [-1.62, 0, -1.5], max: [-1.08, 0.75, -1.0], color: 0x8d6a4a },
];

interface Solid {
  min: THREE.Vector3;
  max: THREE.Vector3;
}

export class Room {
  readonly bounds = { minX: -2, maxX: 2, minZ: -1.5, maxZ: 1.5 };
  readonly group = new THREE.Group();
  readonly pickables: THREE.Object3D[] = [];
  /** 창가 효과 (빛줄기·먼지) — 화면 크기가 바뀌면 main.ts 가 setViewport 를 부른다 */
  fx!: WindowFx;
  private readonly solids: Solid[] = [];

  constructor() {
    for (const d of BOX_DEFS) {
      this.solids.push({ min: new THREE.Vector3(...d.min), max: new THREE.Vector3(...d.max) });
    }
    this.buildMeshes();
  }

  /** (x,z) 위에서 고양이가 디딜 수 있는 가장 높은 면의 높이. 방 밖은 벽(3m). */
  heightAt(x: number, z: number): number {
    const b = this.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return 3;
    let h = 0;
    for (const s of this.solids) {
      if (x >= s.min.x && x <= s.max.x && z >= s.min.z && z <= s.max.z && s.max.y > h) h = s.max.y;
    }
    return h;
  }

  /** 점이 가구·바닥 속에 들어간 깊이 (빠져나오는 가장 짧은 거리, m). 밖이면 0. 방 벽은 제외 */
  penetration(x: number, y: number, z: number): { depth: number; solid: number } {
    let depth = Math.max(0, -y);
    let solid = -1;
    for (let i = 0; i < this.solids.length; i++) {
      const s = this.solids[i];
      if (x < s.min.x || x > s.max.x || z < s.min.z || z > s.max.z || y > s.max.y) continue;
      const d = Math.min(s.max.y - y, x - s.min.x, s.max.x - x, z - s.min.z, s.max.z - z);
      if (d > depth) {
        depth = d;
        solid = i;
      }
    }
    return { depth, solid };
  }

  /**
   * 점이 가구·바닥·벽 속에 들어갔으면 빠져나오는 가장 짧은 방향(out, 단위 벡터)과 깊이를 돌려준다. 밖이면 0.
   * (머리·목이 가구 옆면에 박히면 뒤로, 낮은 가구면 위로 빼는 데 쓴다)
   */
  escape(x: number, y: number, z: number, out: THREE.Vector3): number {
    let depth = 0;
    const b = this.bounds;
    const consider = (d: number, dx: number, dy: number, dz: number) => {
      if (d > depth) {
        depth = d;
        out.set(dx, dy, dz);
      }
    };
    consider(-y, 0, 1, 0);
    consider(b.minX - x, 1, 0, 0);
    consider(x - b.maxX, -1, 0, 0);
    consider(b.minZ - z, 0, 0, 1);
    consider(z - b.maxZ, 0, 0, -1);
    for (const s of this.solids) {
      if (x < s.min.x || x > s.max.x || z < s.min.z || z > s.max.z || y > s.max.y) continue;
      // 이 상자 안: 옆면에 닿은 거면 그 옆면 바깥으로(벽면 반대쪽으로) 민다.
      // 위로 올리는 건 윗면 바로 아래(2.5cm 안, 또는 옆면보다 한참 가까울 때)만 — 위아래로 튀며 떨리지 않게
      const faces = [x - s.min.x, s.max.x - x, z - s.min.z, s.max.z - z];
      let side = 0;
      for (let i = 1; i < 4; i++) if (faces[i] < faces[side]) side = i;
      const top = s.max.y - y;
      const dirs: [number, number, number][] = [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]];
      if (top <= Math.max(0.025, faces[side] * 0.5)) consider(top, 0, 1, 0);
      else consider(faces[side], ...dirs[side]);
    }
    return depth;
  }

  /** a→b 직선 위 n+1 개 지점의 지면 높이 */
  sampleLine(ax: number, az: number, bx: number, bz: number, n: number, out: Float32Array) {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out[i] = this.heightAt(ax + (bx - ax) * t, az + (bz - az) * t);
    }
  }

  /**
   * 발바닥이 모서리에 걸치지 않는 평평한 지점을 찾는다.
   * 고양이는 모서리에 발을 반쯤 걸치지 않는다 — 앞뒤로 조금 옮겨서 디딘다.
   */
  safeFoothold(
    x: number,
    z: number,
    fx: number,
    fz: number,
    out: THREE.Vector3,
    accept: (h: number) => boolean = () => true,
  ): THREE.Vector3 {
    const r = 0.022;
    const rs = 0.016;
    const flat = (px: number, pz: number): number | null => {
      const h = this.heightAt(px, pz);
      if (!accept(h)) return null;
      if (Math.abs(this.heightAt(px + fx * r, pz + fz * r) - h) > 0.008) return null;
      if (Math.abs(this.heightAt(px - fx * r, pz - fz * r) - h) > 0.008) return null;
      if (Math.abs(this.heightAt(px - fz * rs, pz + fx * rs) - h) > 0.008) return null;
      if (Math.abs(this.heightAt(px + fz * rs, pz - fx * rs) - h) > 0.008) return null;
      return h;
    };
    let h = flat(x, z);
    if (h !== null) return out.set(x, h, z);
    for (let k = 1; k <= 7; k++) {
      const s = k * 0.01;
      for (const sg of [1, -1]) {
        const px = x + fx * s * sg;
        const pz = z + fz * s * sg;
        h = flat(px, pz);
        if (h !== null) return out.set(px, h, pz);
      }
    }
    return out.set(x, this.heightAt(x, z), z);
  }

  private buildMeshes() {
    const b = this.bounds;
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    G.uRoom.value.set(b.minX, b.minZ, b.maxX, b.maxZ);
    setGroundBoxes(BOX_DEFS);

    const add = (mesh: THREE.Mesh, opts: { cast?: boolean; receive?: boolean; pick?: boolean } = {}) => {
      mesh.castShadow = opts.cast ?? false;
      mesh.receiveShadow = opts.receive ?? true;
      this.group.add(mesh);
      if (opts.pick) this.pickables.push(mesh);
      return mesh;
    };
    const rbox = (sx: number, sy: number, sz: number, r: number) =>
      new RoundedBoxGeometry(sx, sy, sz, 3, Math.min(r, Math.min(sx, sy, sz) * 0.45));

    // 바닥 — 판자 무늬는 셰이더가 그린다 (판자 틈이 있어야 발 미끄러짐이 눈에 보인다)
    // 방 앞(열린 쪽)으로 1.5m 더 깔아 배경색으로 스며들게 한다 — 카메라가 물러나도 바닥 끝이 뚝 잘려 보이지 않는다
    const APRON = 1.5;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d + APRON), softMat({ color: 0xd58d5f, rim: 0, features: ['floor', 'ground'] }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = APRON / 2;
    floor.name = 'floor';
    add(floor, { pick: true });

    // 둥근 러그 (보기용, 두께 6mm)
    const RUG = { x: 0.15, z: 0.45, r: 0.72 };
    G.uRug.value.set(RUG.x, RUG.z, RUG.r);
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(RUG.r, RUG.r, 0.006, 56),
      softMat({ color: 0xf29aa9, rim: 0, features: ['rug', 'ground'] }),
    );
    rug.position.set(RUG.x, 0.003, RUG.z);
    rug.name = 'rug';
    add(rug, { pick: true });

    // 벽 3면 (앞쪽은 열려 있음 — 인형의 집처럼). 뒤·왼쪽은 민트, 오른쪽은 크림
    const H = 2.4;
    const mint = softMat({ color: 0xbde8cf, rim: 0, features: ['wall'] });
    const cream = softMat({ color: 0xfcf1de, rim: 0, features: ['wall'] });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mint);
    back.position.set(0, H / 2, b.minZ);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(d, H), mint);
    left.rotation.y = Math.PI / 2;
    left.position.set(b.minX, H / 2, 0);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(d, H), cream);
    right.rotation.y = -Math.PI / 2;
    right.position.set(b.maxX, H / 2, 0);
    for (const m of [back, left, right]) add(m);

    // 걸레받이
    const trim = softMat({ color: 0xfbf3e6, rim: 0.05, features: ['contact'] });
    add(new THREE.Mesh(rbox(w, 0.07, 0.016, 0.006), trim)).position.set(0, 0.035, b.minZ + 0.008);
    add(new THREE.Mesh(rbox(0.016, 0.07, d, 0.006), trim)).position.set(b.minX + 0.008, 0.035, 0);
    add(new THREE.Mesh(rbox(0.016, 0.07, d, 0.006), trim)).position.set(b.maxX - 0.008, 0.035, 0);

    // 창문: 틀 + 창살 + 턱. 유리·번짐·빛줄기·먼지는 WindowFx
    const frameMat = softMat({ color: 0xfdf6ea, rim: 0.12 });
    const { x: wx, y: wy, hw, hh, bar } = WINDOW;
    const framePart = (sx: number, sy: number, sz: number, px: number, py: number, pz: number) =>
      add(new THREE.Mesh(rbox(sx, sy, sz, 0.012), frameMat), { receive: false }).position.set(px, py, pz);
    framePart(0.075, hh * 2 + 0.08, 0.06, wx - hw - 0.03, wy, b.minZ + 0.03);
    framePart(0.075, hh * 2 + 0.08, 0.06, wx + hw + 0.03, wy, b.minZ + 0.03);
    framePart(hw * 2 + 0.28, 0.09, 0.08, wx, wy + hh + 0.04, b.minZ + 0.04);
    framePart(hw * 2 + 0.3, 0.07, 0.13, wx, wy - hh - 0.03, b.minZ + 0.065);
    framePart(bar * 2, hh * 2, 0.04, wx, wy, b.minZ + 0.022);
    framePart(hw * 2, bar * 2, 0.04, wx, wy, b.minZ + 0.022);
    this.fx = new WindowFx(b.minZ);
    this.group.add(this.fx.group);

    // 벽 선반 + 화분 + 털실 (고양이가 닿지 않는 높이 — 충돌 없음).
    // 그림자는 드리우지 않는다: 해가 뒷벽 쪽에서 비껴 들어와 오른쪽 벽에 길쭉한 그림자가 생긴다
    const wood = softMat({ color: 0xe0b17c, rim: 0.1, features: ['grain'] });
    add(new THREE.Mesh(rbox(0.78, 0.035, 0.17, 0.012), wood)).position.set(1.25, 1.1, b.minZ + 0.085);
    this.buildPlant(1.42, 1.1175, b.minZ + 0.09);
    this.buildYarn(1.0, 1.1175, b.minZ + 0.09);

    // 액자 (오른쪽 벽)
    const pic = new THREE.Group();
    pic.add(new THREE.Mesh(rbox(0.46, 0.46, 0.035, 0.012), softMat({ color: 0xf597ae, rim: 0.12 })));
    const art = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), softMat({ map: makeCatPicture(), rim: 0 }));
    art.position.z = 0.0185;
    pic.add(art);
    pic.rotation.y = -Math.PI / 2;
    pic.position.set(b.maxX - 0.018, 1.25, -0.55);
    pic.traverse((o) => (o.receiveShadow = true));
    this.group.add(pic);

    // 가구 — 치수는 충돌 상자 그대로, 모서리만 둥글린다
    const LOOK: Record<string, { color: number; r: number; rim: number; features: SoftFeature[] }> = {
      box: { color: 0xdcb383, r: 0.008, rim: 0.1, features: ['contact'] },
      cushion: { color: 0x7fa0e6, r: 0.036, rim: 0.3, features: ['contact'] },
      step1: { color: 0xe6bd8a, r: 0.014, rim: 0.1, features: ['grain', 'contact'] },
      step2: { color: 0xe0b580, r: 0.014, rim: 0.1, features: ['grain', 'contact'] },
      platform: { color: 0xdaad77, r: 0.016, rim: 0.1, features: ['grain', 'contact'] },
      shelf: { color: 0xc98f5c, r: 0.016, rim: 0.1, features: ['grain', 'contact'] },
      stool: { color: 0xe3b47e, r: 0.02, rim: 0.1, features: ['grain', 'contact'] },
      desk: { color: 0xd4a06a, r: 0.016, rim: 0.1, features: ['grain', 'contact'] },
    };
    for (const def of BOX_DEFS) {
      const size = new THREE.Vector3(def.max[0] - def.min[0], def.max[1] - def.min[1], def.max[2] - def.min[2]);
      const look = LOOK[def.name] ?? { color: def.color, r: 0.012, rim: 0.1, features: ['contact'] as SoftFeature[] };
      const mesh = new THREE.Mesh(rbox(size.x, size.y, size.z, look.r), softMat({ color: look.color, rim: look.rim, features: look.features }));
      mesh.position.set((def.min[0] + def.max[0]) / 2, size.y / 2, (def.min[2] + def.max[2]) / 2);
      mesh.name = def.name;
      add(mesh, { cast: true, pick: true });
      if (def.name === 'box') {
        const tape = new THREE.Mesh(new THREE.BoxGeometry(size.x - 0.012, 0.002, 0.05), softMat({ color: 0xefdcae, rim: 0.05 }));
        tape.position.set(mesh.position.x, def.max[1] + 0.001, mesh.position.z);
        add(tape);
      }
    }
  }

  private buildPlant(x: number, y: number, z: number) {
    const g = new THREE.Group();
    const potMat = softMat({ color: 0xdb8a60, rim: 0.12 });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.045, 0.1, 20), potMat);
    pot.position.y = 0.05;
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.024, 20), potMat);
    lip.position.y = 0.1;
    const soil = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), softMat({ color: 0x6b4a3a, rim: 0 }));
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.1125;
    // 잎: 납작한 타원체 7장을 한 메시로
    const leaves: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 7; i++) {
      const yaw = (i / 7) * Math.PI * 2 + (i % 2) * 0.4;
      const tilt = i === 0 ? 0.08 : 0.38 + (i % 3) * 0.16;
      const len = i === 0 ? 0.15 : 0.11 + (i % 2) * 0.03;
      const leaf = new THREE.SphereGeometry(1, 10, 8);
      leaf.scale(0.036, len, 0.01);
      leaf.translate(0, len * 0.95, 0);
      q.setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ'));
      leaf.applyMatrix4(m.makeRotationFromQuaternion(q));
      leaves.push(leaf);
    }
    const foliage = new THREE.Mesh(mergeGeometries(leaves), softMat({ color: 0x6fba6c, rim: 0.28 }));
    foliage.position.y = 0.1;
    g.add(pot, lip, soil, foliage);
    g.position.set(x, y, z);
    g.traverse((o) => (o.receiveShadow = true));
    this.group.add(g);
  }

  private buildYarn(x: number, y: number, z: number) {
    const r = 0.055;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), softMat({ color: 0x9a6ad0, rim: 0.3 })));
    const rings = [[0.3, 0.2], [1.2, 0.9], [-0.7, 1.9], [0.9, -1.1]].map(([rx, rz]) => {
      const t = new THREE.TorusGeometry(r - 0.001, 0.0045, 6, 28);
      t.rotateX(rx);
      t.rotateZ(rz);
      return t;
    });
    g.add(new THREE.Mesh(mergeGeometries(rings), softMat({ color: 0x8253bd, rim: 0.2 })));
    g.position.set(x, y + r, z);
    g.traverse((o) => (o.receiveShadow = true));
    this.group.add(g);
  }
}

/** 액자 그림: 분홍 바탕에 고양이 얼굴 선 그림 */
function makeCatPicture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbd5dc';
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 7;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = '#d9788f';
  g.fillStyle = '#fff3e4';
  g.beginPath();
  g.moveTo(62, 150);
  g.lineTo(58, 70);
  g.lineTo(100, 96);
  g.quadraticCurveTo(128, 88, 156, 96);
  g.lineTo(198, 70);
  g.lineTo(194, 150);
  g.quadraticCurveTo(190, 204, 128, 204);
  g.quadraticCurveTo(66, 204, 62, 150);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#b85f76';
  for (const ex of [100, 156]) {
    g.beginPath();
    g.arc(ex, 144, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(121, 162);
  g.lineTo(135, 162);
  g.lineTo(128, 170);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(128, 170);
  g.quadraticCurveTo(118, 184, 108, 174);
  g.moveTo(128, 170);
  g.quadraticCurveTo(138, 184, 148, 174);
  for (const s of [-1, 1]) {
    g.moveTo(128 + s * 50, 158);
    g.lineTo(128 + s * 84, 152);
    g.moveTo(128 + s * 50, 170);
    g.lineTo(128 + s * 84, 174);
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
