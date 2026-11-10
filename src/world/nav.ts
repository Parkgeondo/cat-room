import * as THREE from 'three';
import type { Room } from './room';

class MinHeap {
  private readonly ids: number[] = [];
  private readonly pri: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(id: number, p: number) {
    const a = this.ids;
    const b = this.pri;
    a.push(id);
    b.push(p);
    let c = a.length - 1;
    while (c > 0) {
      const par = (c - 1) >> 1;
      if (b[par] <= b[c]) break;
      [a[par], a[c]] = [a[c], a[par]];
      [b[par], b[c]] = [b[c], b[par]];
      c = par;
    }
  }
  pop(): number {
    const a = this.ids;
    const b = this.pri;
    const top = a[0];
    const li = a.pop()!;
    const lp = b.pop()!;
    if (a.length > 0) {
      a[0] = li;
      b[0] = lp;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1;
        const r = l + 1;
        let m = c;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === c) break;
        [a[m], a[c]] = [a[c], a[m]];
        [b[m], b[c]] = [b[c], b[m]];
        c = m;
      }
    }
    return top;
  }
}

/**
 * 고양이 몸 길이(앞발~뒷발 + 여유)와 그 안에서 감당 가능한 최대 높이 차.
 * 계단을 곧게 내려가는 건 되지만(28cm), 단상 모서리에서 옆으로 바닥까지 질러가는 건(42cm) 안 된다.
 */
const BODY_LEN = 0.45;
const BODY_DH = 0.29;

/** 점프로 바로 올라설 수 있는 높이 / 뛰어내릴 수 있는 높이 */
export const MAX_JUMP_UP = 0.6;
/** 이보다 높으면(60cm 초과 ~ 80cm) 뛰어올라 앞발로 모서리를 걸고 기어오른다 (cat/jump.ts climb). 힘들어서 길 비용을 더 매긴다.
 * 80cm: 바닥 → 책상(75cm)은 되고 책장(90cm)은 책상을 거쳐 간다 (95cm 로 하면 바닥에서 책장으로 바로 올라가 좁은 책장 주변에서 몸이 모서리에 스쳤다) */
export const MAX_CLIMB_UP = 0.8;
const CLIMB_COST = 0.8;
export const MAX_JUMP_DOWN = 0.95;
/** 올라갈 때 착지 후 가슴(목 밑동)이 모서리에서 들어가 있는 거리 — 뒷발까지 위에 올라가야 하므로 몸 길이만큼 */
const LAND_DISTS_UP = [0.36, 0.34, 0.38, 0.32];
/**
 * 내려갈 때 (모서리에서 가슴 착지점까지): 멀리 뛰지 않고 앞발부터 흘러내린다.
 * 착지 순간 골반 뼈는 가슴보다 약 28cm 뒤, 엉덩이 살은 그보다 6cm 더 뒤 → 42cm 면 엉덩이가 모서리를 약 8cm 벗어난다
 * (예전 50~65cm 는 뛰어내리는 궤적, 34cm 는 엉덩이가 스툴 옆면에 스쳤다)
 */
const LAND_DISTS_DOWN = [0.44, 0.42, 0.48, 0.52];
/** 낮은 단(20cm 미만)에서 내려갈 땐 가볍게 툭: 엉덩이가 모서리를 막 벗어날 만큼만 */
const LAND_DISTS_DOWN_LOW = [0.36, 0.33, 0.4, 0.3];

const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

interface JumpLink {
  from: number;
  to: number;
  takeoff: [number, number];
  land: [number, number];
  dh: number;
  yaw: number;
  cost: number;
}

export type NavSegment =
  | { kind: 'walk'; pts: THREE.Vector3[] }
  | { kind: 'jump'; from: THREE.Vector3; to: THREE.Vector3; dh: number; yaw: number };

/**
 * 높이 격자 위 A* 경로 탐색.
 * - 한 칸 사이 높이 차가 오를 땐 maxUp, 내려갈 땐 maxDown 이하면 걸어서 가는 연결
 * - 주변 clearance 안에 몸보다 높은 벽/가구가 있으면 지나갈 수 없음
 * - 그보다 큰 높이 차는 점프 연결(jump link): 모서리 가까이에서 맞은편 면으로
 * 결과는 걷기 구간과 점프 구간이 번갈아 나오는 계획(NavSegment[]).
 */
export class NavGrid {
  readonly cell = 0.03;
  readonly nx: number;
  readonly nz: number;
  private readonly x0: number;
  private readonly z0: number;
  readonly h: Float32Array;
  readonly ok: Uint8Array;
  readonly links: JumpLink[] = [];
  private readonly linksFrom = new Map<number, number[]>();

  constructor(
    private readonly room: Room,
    /**
     * 걸어서 오를 수 있는 단 높이. 방석(8cm)은 점프하지 않고 걸어서 넘어간다 (사용자 지정, 11/09 — 11/08 엔 방석부터 점프).
     * 상자(15cm)부터는 점프. 발 단계에서도 이 높이를 넘게 딛지 않는다 — Cat.footTarget
     */
    readonly maxUp = 0.09,
    readonly clearance = 0.12,
    /** 내려갈 수 없는 낭떠러지(단차 > maxDown)에서 떨어져 있어야 하는 거리 — 발이 옆으로 빠지지 않게 */
    readonly edgeMargin = 0.11,
    /** 걸어서 내려갈 수 있는 단 높이. 방석(8cm)은 걸어서 내려오고, 상자(15cm)부터는 점프 (사용자 지정, 11/09) */
    readonly maxDown = 0.09,
  ) {
    const b = room.bounds;
    this.x0 = b.minX;
    this.z0 = b.minZ;
    this.nx = Math.round((b.maxX - b.minX) / this.cell);
    this.nz = Math.round((b.maxZ - b.minZ) / this.cell);
    const N = this.nx * this.nz;
    this.h = new Float32Array(N);
    this.ok = new Uint8Array(N);
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const [x, z] = this.center(ix, iz);
        this.h[iz * this.nx + ix] = room.heightAt(x, z);
      }
    }
    const r = Math.ceil(clearance / this.cell);
    const re = edgeMargin / this.cell;
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const [x, z] = this.center(ix, iz);
        if (x - b.minX < clearance || b.maxX - x < clearance || z - b.minZ < clearance || b.maxZ - z < clearance) continue;
        const i = iz * this.nx + ix;
        const h0 = this.h[i];
        let good = true;
        for (let dz = -r; dz <= r && good; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const d2 = dx * dx + dz * dz;
            if (d2 > r * r) continue;
            const jx = ix + dx;
            const jz = iz + dz;
            if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
            const hj = this.h[jz * this.nx + jx];
            // 몸보다 높은 벽 / 가까운 낭떠러지.
            // 걸어서 못 오르는 높이(방석·상자 포함)는 모두 벽으로 친다 → 그 옆을 12cm 떨어져 지나가 발이 위로 올라가지 않는다
            // (그 위에서 내려올 땐 점프 연결을 쓴다)
            if (hj > h0 + this.maxUp || (d2 <= re * re && hj < h0 - this.maxDown)) {
              good = false;
              break;
            }
          }
        }
        this.ok[i] = good ? 1 : 0;
      }
    }
    this.buildJumpLinks();
  }

  center(ix: number, iz: number): [number, number] {
    return [this.x0 + (ix + 0.5) * this.cell, this.z0 + (iz + 0.5) * this.cell];
  }

  cellOf(x: number, z: number): [number, number] {
    const ix = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.cell)));
    const iz = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.cell)));
    return [ix, iz];
  }

  private idxOf(x: number, z: number) {
    const [ix, iz] = this.cellOf(x, z);
    return iz * this.nx + ix;
  }

  /** 높이 차 dh(+ = 오름)를 걸어서 갈 수 있는지 */
  walkable(dh: number) {
    return dh <= this.maxUp && -dh <= this.maxDown;
  }

  isWalkable(x: number, z: number) {
    return this.ok[this.idxOf(x, z)] === 1;
  }

  // ── 점프 연결 만들기 ───────────────────────────────────────────

  /**
   * 큰 높이 차 근처의 칸에서 16방향으로 광선을 쏴서 높이 단면을 보고,
   * '모서리 가까이 서서 → 맞은편 면에 가슴이 몸 길이만큼 들어가게 착지'할 수 있으면 연결한다.
   * 사이에 좁은 틈(더 낮은 곳)이 있으면 건너뛰어도 된다 (스툴 → 책상).
   */
  private buildJumpLinks() {
    const { nx, nz } = this;
    const N = nx * nz;
    // 1) 큰 높이 차가 있는 칸에서 50cm 안의 칸만 후보로
    const near = new Uint8Array(N);
    const R = Math.ceil(0.5 / this.cell);
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const i = iz * nx + ix;
        const h0 = this.h[i];
        const edge =
          (ix + 1 < nx && Math.abs(this.h[i + 1] - h0) > this.maxUp) ||
          (iz + 1 < nz && Math.abs(this.h[i + nx] - h0) > this.maxUp);
        if (!edge) continue;
        for (let dz = -R; dz <= R; dz++) {
          for (let dx = -R; dx <= R; dx++) {
            const jx = ix + dx;
            const jz = iz + dz;
            if (jx >= 0 && jz >= 0 && jx < nx && jz < nz && dx * dx + dz * dz <= R * R) near[jz * nx + jx] = 1;
          }
        }
      }
    }
    // 2) 광선 단면
    const DS = 0.015;
    const NS = Math.round(1.0 / DS);
    const prof = new Float32Array(NS + 1);
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = (iz & 1); ix < nx; ix += 2) {
        const i = iz * nx + ix;
        if (!this.ok[i] || !near[i]) continue;
        const [ax, az] = this.center(ix, iz);
        const ha = this.h[i];
        for (let d = 0; d < 16; d++) {
          const yaw = (d * Math.PI) / 8;
          const dx = Math.sin(yaw);
          const dz = Math.cos(yaw);
          for (let k = 0; k <= NS; k++) prof[k] = this.room.heightAt(ax + dx * k * DS, az + dz * k * DS);
          let k = 1;
          let maxBetween = ha;
          while (k <= NS) {
            const h0 = prof[k];
            let k2 = k;
            while (k2 + 1 <= NS && Math.abs(prof[k2 + 1] - h0) < 0.005) k2++;
            if (h0 >= 2) break; // 벽
            const dh = h0 - ha;
            if (Math.abs(dh) <= 0.005) {
              k = k2 + 1;
              continue;
            }
            if (this.walkable(dh)) break; // 걸어서 갈 수 있는 단차 → 이 방향은 걷기로
            const sStart = k * DS;
            // 뛰어오를 땐 모서리에서 18cm 이상 떨어져 선다: 코끝이 목 밑동보다 13cm 앞이라, 더 가까우면 위를 올려다볼 때
            // 이마·가슴 앞이 옆면에 3~6cm 박혔다
            let okRange = dh > 0 ? dh <= MAX_CLIMB_UP && sStart >= 0.18 && sStart <= 0.42 : -dh <= MAX_JUMP_DOWN && sStart <= 0.2;
            // 올라갈 때: 도약 지점에서 착지면 모서리까지 몸 폭(좌우 7cm) 띠 안에 출발 바닥보다 높은 다른 단이 없어야 한다
            // (가운데 줄만 보면 옆의 계단 모서리에 가슴이 박힌 채 웅크렸다 뛴다)
            if (okRange && dh > 0) {
              for (let s = 0; s < sStart - 0.01 && okRange; s += DS) {
                for (const lat of [-0.07, 0.07]) {
                  if (this.room.heightAt(ax + dx * s + dz * lat, az + dz * s - dx * lat) > ha + 0.01) okRange = false;
                }
              }
            }
            let linked = false;
            if (okRange && maxBetween <= Math.max(ha, h0) + 0.01) {
              for (const land of dh > 0 ? LAND_DISTS_UP : -dh < 0.2 ? LAND_DISTS_DOWN_LOW : LAND_DISTS_DOWN) {
                const sl = sStart + land;
                if (Math.round(sl / DS) + 2 > k2) continue; // 착지면이 몸 길이만큼 길지 않다
                const lx = ax + dx * sl;
                const lz = az + dz * sl;
                const j = this.idxOf(lx, lz);
                if (!this.ok[j]) continue;
                // 착지한 몸이 놓일 자리(가슴 → 엉덩이 살 끝 36cm, 폭 ±7cm)가 모두 같은 면인지.
                // (예전엔 네 발 자리 네 점만 봐서, 책상에서 대각선으로 뛰어내릴 때 엉덩이가 스툴 옆면에 붙은 자리에 착지했다
                //  → 엉덩이가 스툴에 박히고 뒷발이 스툴 위를 넘어 휘었다)
                let flat = true;
                for (const back of [0, 0.1, 0.2, 0.3, 0.36]) {
                  for (const lat of [-0.07, -0.035, 0, 0.035, 0.07]) {
                    const px = lx - dx * back + dz * lat;
                    const pz = lz - dz * back - dx * lat;
                    if (Math.abs(this.room.heightAt(px, pz) - h0) > 0.005) flat = false;
                  }
                }
                if (!flat) continue;
                // 올라갈 때는 벽에 코를 박고 서지 않는다: 위가 보이는 20~30cm 거리를 선호
                const standOff = dh > 0 ? Math.max(0, 0.24 - sStart) * 4 : 0;
                const cost = sl + (dh > 0 ? 0.9 + 2.0 * dh : 0.6 + 1.2 * -dh) + standOff + (dh > MAX_JUMP_UP ? CLIMB_COST : 0);
                const id = this.links.length;
                this.links.push({ from: i, to: j, takeoff: [ax, az], land: [lx, lz], dh, yaw, cost });
                const arr = this.linksFrom.get(i);
                if (arr) arr.push(id);
                else this.linksFrom.set(i, [id]);
                linked = true;
                break;
              }
            }
            // 좁은 틈(더 낮은 곳)은 건너뛰고 그 너머를 본다. 더 높은 장애물은 넘지 않는다
            if (!linked && dh < 0) {
              k = k2 + 1;
              continue;
            }
            maxBetween = Math.max(maxBetween, h0);
            break;
          }
        }
      }
    }
  }

  /**
   * (ax,az) 에서 yaw 방향으로 곧장 뛰어 높이 hTo 인 면에 착지할 수 있으면 착지점, 아니면 null.
   * 점프 연결(buildJumpLinks)과 같은 조건 (모서리 거리, 몸 폭 띠, 착지 거리, 착지한 몸 전체가 같은 면).
   * 연결은 16방향·격자 칸에서만 만들어져, 좁은 가구 위에선 바로 옆 칸 도약 자리까지 걸어가려고 빙 돌곤 했다.
   */
  jumpFromHere(ax: number, az: number, yaw: number, hTo: number): { to: THREE.Vector3; dh: number } | null {
    const ha = this.room.heightAt(ax, az);
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const DS = 0.015;
    const H = (s: number, lat = 0) => this.room.heightAt(ax + dx * s + dz * lat, az + dz * s - dx * lat);
    // 착지 면이 시작되는 곳(모서리). 그 사이 틈은 출발·착지 면보다 높지 않아야 한다 (더 낮은 틈은 건너뛴다)
    let s = DS;
    while (s < 1 && Math.abs(H(s) - hTo) > 0.005) {
      if (H(s) > Math.max(ha, hTo) + 0.01) return null;
      s += DS;
    }
    if (s >= 1) return null;
    const sStart = s;
    const dh = hTo - ha;
    if (Math.abs(dh) <= 0.005 || this.walkable(dh)) return null;
    if (dh > 0 ? !(dh <= MAX_CLIMB_UP && sStart >= 0.18 && sStart <= 0.42) : !(-dh <= MAX_JUMP_DOWN && sStart <= 0.2)) return null;
    if (dh > 0) {
      // 몸 폭 띠: 모서리 바로 앞 3cm 는 봐주기 (비스듬히 뛸 땐 띠 끝이 모서리 모퉁이에 걸린다)
      for (let q = 0; q < sStart - 0.03; q += DS) for (const lat of [-0.07, 0.07]) if (H(q, lat) > ha + 0.01) return null;
    }
    for (const land of dh > 0 ? LAND_DISTS_UP : -dh < 0.2 ? LAND_DISTS_DOWN_LOW : LAND_DISTS_DOWN) {
      const sl = sStart + land;
      let flat = true;
      for (let q = sStart; q <= sl + 0.03 && flat; q += DS) if (Math.abs(H(q) - hTo) > 0.005) flat = false;
      for (const back of [0, 0.1, 0.2, 0.3, 0.36]) {
        for (const lat of [-0.07, -0.035, 0, 0.035, 0.07]) if (Math.abs(H(sl - back, lat) - hTo) > 0.005) flat = false;
      }
      if (!flat) continue;
      const lx = ax + dx * sl;
      const lz = az + dz * sl;
      if (!this.ok[this.idxOf(lx, lz)]) continue;
      return { to: new THREE.Vector3(lx, hTo, lz), dh };
    }
    return null;
  }

  // ── 경로 탐색 ─────────────────────────────────────────────────

  private nearestOk(ix: number, iz: number): number {
    if (this.ok[iz * this.nx + ix]) return iz * this.nx + ix;
    let best = -1;
    let bestD = Infinity;
    for (let rad = 1; rad < 25; rad++) {
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
          const jx = ix + dx;
          const jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
          const j = jz * this.nx + jx;
          if (!this.ok[j]) continue;
          const d = dx * dx + dz * dz;
          if (d < bestD) {
            bestD = d;
            best = j;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  findPath(from: THREE.Vector3, to: THREE.Vector3): NavSegment[] | null {
    const s = this.nearestOk(...this.cellOf(from.x, from.z));
    const g = this.nearestOk(...this.cellOf(to.x, to.z));
    if (s < 0 || g < 0) return null;
    const nx = this.nx;
    const N = nx * this.nz;
    const gScore = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const viaLink = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = new MinHeap();
    const [gx, gz] = [g % nx, (g / nx) | 0];
    const heur = (i: number) => Math.hypot((i % nx) - gx, ((i / nx) | 0) - gz) * this.cell;
    gScore[s] = 0;
    heap.push(s, heur(s));
    let found = s === g;
    while (heap.size && !found) {
      const cur = heap.pop();
      if (cur === g) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % nx;
      const cz = (cur / nx) | 0;
      const ch = this.h[cur];
      for (const [dx, dz, w] of DIRS) {
        const jx = cx + dx;
        const jz = cz + dz;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= this.nz) continue;
        const j = jz * nx + jx;
        if (!this.ok[j] || closed[j]) continue;
        if (dx && dz && (!this.ok[cz * nx + jx] || !this.ok[jz * nx + cx])) continue;
        if (!this.walkable(this.h[j] - ch)) continue;
        const dh = Math.abs(this.h[j] - ch);
        // 몸 길이(≈45cm) 안에서 감당할 수 있는 높이 차: 경로를 거슬러 올라가 비교 (점프 이전은 보지 않음)
        if (dh > 0.01 && this.maxDiffBack(cur, came, viaLink, BODY_LEN, this.h[j]) > BODY_DH) continue;
        const cost = gScore[cur] + w * this.cell + dh * 2.5;
        if (cost < gScore[j]) {
          gScore[j] = cost;
          came[j] = cur;
          viaLink[j] = -1;
          heap.push(j, cost + heur(j));
        }
      }
      const ls = this.linksFrom.get(cur);
      if (ls) {
        for (const id of ls) {
          const L = this.links[id];
          const j = L.to;
          if (closed[j]) continue;
          const cost = gScore[cur] + L.cost;
          if (cost < gScore[j]) {
            gScore[j] = cost;
            came[j] = cur;
            viaLink[j] = id;
            heap.push(j, cost + heur(j));
          }
        }
      }
    }
    if (!found) return null;

    const cells: number[] = [];
    for (let c = g; c !== -1; c = came[c]) {
      cells.push(c);
      if (c === s) break;
    }
    cells.reverse();

    // 점프 지점에서 걷기 구간을 끊는다
    const segs: NavSegment[] = [];
    let walk: [number, number][] = [[from.x, from.z]];
    for (let k = 1; k < cells.length; k++) {
      const c = cells[k];
      const id = viaLink[c];
      if (id >= 0) {
        const L = this.links[id];
        walk.push(L.takeoff);
        segs.push({ kind: 'walk', pts: this.smooth(walk) });
        segs.push({
          kind: 'jump',
          from: new THREE.Vector3(L.takeoff[0], this.room.heightAt(...L.takeoff), L.takeoff[1]),
          to: new THREE.Vector3(L.land[0], this.room.heightAt(...L.land), L.land[1]),
          dh: L.dh,
          yaw: L.yaw,
        });
        walk = [L.land];
      } else {
        walk.push(this.center(c % nx, (c / nx) | 0));
      }
    }
    if (this.isWalkable(to.x, to.z) && cells.length > 1 && viaLink[g] < 0) walk[walk.length - 1] = [to.x, to.z];
    segs.push({ kind: 'walk', pts: this.smooth(walk) });
    const out = segs.filter((sg) => sg.kind === 'jump' || sg.pts.length >= 2);
    return out.length ? out : null;
  }

  /** 줄 당기기: 직선으로 갈 수 있으면 중간 점을 건너뛴다. 이미 만든 경로의 높이 기록까지 보고 몸 길이 제약을 검사 */
  private smooth(pts: [number, number][]): THREE.Vector3[] {
    // 중복 점 제거
    const p: [number, number][] = [];
    for (const q of pts) {
      const l = p[p.length - 1];
      if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.005) p.push(q);
    }
    if (p.length < 2) return p.map(([x, z]) => new THREE.Vector3(x, this.room.heightAt(x, z), z));
    const out: [number, number][] = [p[0]];
    const hist: { s: number; h: number }[] = [{ s: 0, h: this.room.heightAt(p[0][0], p[0][1]) }];
    let s0 = 0;
    let i = 0;
    while (i < p.length - 1) {
      let j = i + 1;
      while (j + 1 < p.length && this.los(p[i], p[j + 1], hist, s0)) j++;
      this.los(p[i], p[j], hist, s0, true);
      s0 += Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
      out.push(p[j]);
      i = j;
    }
    return out.map(([x, z]) => new THREE.Vector3(x, this.room.heightAt(x, z), z));
  }

  /** 경로를 dist 만큼 거슬러 올라가며 ref 높이와의 최대 차이 (점프로 들어온 칸에서 멈춤) */
  private maxDiffBack(cell: number, came: Int32Array, viaLink: Int32Array, dist: number, ref: number): number {
    let c = cell;
    let acc = 0;
    let m = Math.abs(this.h[c] - ref);
    while (acc < dist) {
      if (viaLink[c] >= 0) break;
      const p = came[c];
      if (p < 0) break;
      acc += Math.hypot((p % this.nx) - (c % this.nx), ((p / this.nx) | 0) - ((c / this.nx) | 0)) * this.cell;
      c = p;
      m = Math.max(m, Math.abs(this.h[c] - ref));
    }
    return m;
  }

  /**
   * a→b 직선으로 갈 수 있는지. hist = 지금까지 만든 경로의 (누적거리, 높이) 기록, s0 = a 의 누적거리.
   * commit 이면 검사 없이 이 구간의 샘플을 hist 에 추가한다.
   */
  private los(a: [number, number], b: [number, number], hist: { s: number; h: number }[], s0: number, commit = false): boolean {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    const local: { s: number; h: number }[] = [];
    let prevH = this.room.heightAt(a[0], a[1]);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      const hh = this.room.heightAt(x, z);
      const s = s0 + d * t;
      if (!commit) {
        if (!this.isWalkable(x, z)) return false;
        if (!this.walkable(hh - prevH)) return false;
        for (let k = hist.length - 1; k >= 0 && s - hist[k].s <= BODY_LEN; k--) if (Math.abs(hh - hist[k].h) > BODY_DH) return false;
        for (let k = local.length - 1; k >= 0 && s - local[k].s <= BODY_LEN; k--) if (Math.abs(hh - local[k].h) > BODY_DH) return false;
      }
      local.push({ s, h: hh });
      prevH = hh;
    }
    if (commit) hist.push(...local);
    return true;
  }
}
