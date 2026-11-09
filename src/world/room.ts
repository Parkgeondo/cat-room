import * as THREE from 'three';

export interface BoxDef {
  name: string;
  label: string;
  min: [number, number, number];
  max: [number, number, number];
  color: number;
}

/**
 * 회색 방(greybox). 단위 m. 카메라는 +Z 쪽(방 앞)에서 -Z 쪽을 바라본다.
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

    // 바닥 (나무 판자) — 판자 무늬가 있어야 발 미끄러짐이 눈에 보인다
    const floorMat = new THREE.MeshStandardMaterial({ map: makeWoodTexture(w, d), roughness: 0.78 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.group.add(floor);
    this.pickables.push(floor);

    // 러그 (보기용)
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xa8604f, roughness: 0.95 }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.3, 0.002, 0.3);
    rug.receiveShadow = true;
    this.group.add(rug);
    this.pickables.push(rug);

    // 벽 3면 (앞쪽은 열려 있음 — 인형의 집처럼)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xebe4d8, roughness: 0.92 });
    const H = 2.4;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat);
    back.position.set(0, H / 2, b.minZ);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(d, H), wallMat);
    left.rotation.y = Math.PI / 2;
    left.position.set(b.minX, H / 2, 0);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(d, H), wallMat);
    right.rotation.y = -Math.PI / 2;
    right.position.set(b.maxX, H / 2, 0);
    for (const m of [back, left, right]) {
      m.receiveShadow = true;
      this.group.add(m);
    }

    // 걸레받이
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e8, roughness: 0.6 });
    const bb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.012), baseMat);
    bb.position.set(0, 0.03, b.minZ + 0.006);
    this.group.add(bb);

    // 창문 (보기용)
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5 }),
    );
    frame.position.set(-0.6, 1.3, b.minZ + 0.02);
    this.group.add(frame);
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xbfdcf2, emissive: 0x9cc8ea, emissiveIntensity: 0.6, roughness: 0.2 }),
    );
    pane.position.set(-0.6, 1.3, b.minZ + 0.042);
    this.group.add(pane);

    // 가구 상자들
    for (const def of BOX_DEFS) {
      const size = new THREE.Vector3(def.max[0] - def.min[0], def.max[1] - def.min[1], def.max[2] - def.min[2]);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size.x, size.y, size.z),
        new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.85 }),
      );
      mesh.position.set((def.min[0] + def.max[0]) / 2, size.y / 2, (def.min[2] + def.max[2]) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = def.name;
      this.group.add(mesh);
      this.pickables.push(mesh);
      if (def.name === 'box') {
        const tape = new THREE.Mesh(
          new THREE.BoxGeometry(size.x + 0.002, 0.002, 0.05),
          new THREE.MeshStandardMaterial({ color: 0xd9c08f, roughness: 0.4 }),
        );
        tape.position.set(mesh.position.x, def.max[1] + 0.001, mesh.position.z);
        this.group.add(tape);
      }
    }
  }
}

function makeWoodTexture(w: number, d: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  // 512px = 1m, 판자 폭 12.5cm
  const plank = 64;
  for (let i = 0; i < 8; i++) {
    let y = 0;
    let row = 0;
    while (y < 512) {
      const len = 180 + ((i * 97 + row * 53) % 200);
      const l = 46 + ((i * 31 + row * 17) % 12);
      g.fillStyle = `hsl(30, 38%, ${l}%)`;
      g.fillRect(i * plank, y, plank, len);
      g.fillStyle = 'rgba(60,35,15,0.55)';
      g.fillRect(i * plank, y, plank, 2);
      y += len;
      row++;
    }
    g.fillStyle = 'rgba(50,30,12,0.6)';
    g.fillRect(i * plank, 0, 2, 512);
  }
  // 결 무늬
  g.globalAlpha = 0.08;
  for (let k = 0; k < 300; k++) {
    g.fillStyle = k % 2 ? '#3a2410' : '#fff3df';
    g.fillRect(Math.random() * 512, Math.random() * 512, 1, 20 + Math.random() * 60);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w, d);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
