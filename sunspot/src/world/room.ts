import * as THREE from 'three';
export const beds=[
 { x:-.128,z:0,w:.724,d:.554,h:.055 },
 { x:.512,z:-.005,w:.54,d:.51,h:.055 },
];
interface Solid {min:THREE.Vector3;max:THREE.Vector3}
export class Room {
 /** 돌 때 가슴이 넘지 않을 앞쪽 선. 앞발은 이보다 15cm쯤 앞을 딛는데, 그 앞에는 찻잔과 노트가 놓인다 */
 readonly front = .2;
 /** 뒷발을 디딜 수 있는 가장 앞쪽. 방석 앞 끝(z .277)의 조금 안쪽이다 */
 readonly edge = .25;
 readonly bounds = {minX:-1.7,maxX:1.7,minZ:-.59,maxZ:.78};
 // 맞닿은 두 방석의 둥근 봉제선은 발보다 좁다. 이 틈을 연속된 지지면으로 취급한다.
 readonly solids:Solid[]=beds.map(({x,z,w,d,h})=>({min:new THREE.Vector3(x-w/2-.005,0,z-d/2),max:new THREE.Vector3(x+w/2+.005,h,z+d/2)}));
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

}

