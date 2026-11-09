import * as THREE from 'three';
import { LEG_IDS, LEG_LABELS, PAW_H, type Cat, type Leg, type LegId } from '../cat/cat';
import { LEG_COLORS } from '../cat/visual';

const PRINT_LIFE = 8;

/** 발자국, 착지 목표, 경로 표시 */
export class DebugView {
  readonly group = new THREE.Group();
  showPrints = true;
  showTargets = false;
  showPath = true;
  private readonly prints: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number }[] = [];
  private printIdx = 0;
  private readonly markers = {} as Record<LegId, THREE.Mesh>;
  private readonly pathLine: THREE.Line;
  private readonly pathGeo: THREE.BufferGeometry;
  private pathVersion = -1;

  constructor(private readonly cat: Cat) {
    const pg = new THREE.CircleGeometry(0.013, 18);
    pg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(pg, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.prints.push({ mesh, mat, age: PRINT_LIFE });
    }
    const rg = new THREE.RingGeometry(0.011, 0.017, 20);
    rg.rotateX(-Math.PI / 2);
    for (const id of LEG_IDS) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: LEG_COLORS[id], depthTest: false, transparent: true }));
      m.renderOrder = 10;
      m.visible = false;
      this.group.add(m);
      this.markers[id] = m;
    }
    this.pathGeo = new THREE.BufferGeometry();
    this.pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(256 * 3), 3));
    this.pathLine = new THREE.Line(this.pathGeo, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.75 }));
    this.pathLine.frustumCulled = false;
    this.group.add(this.pathLine);
  }

  addPrint(leg: Leg) {
    const p = this.prints[this.printIdx++ % this.prints.length];
    p.mesh.position.set(leg.pos.x, leg.pos.y - PAW_H + 0.002, leg.pos.z);
    p.mat.color.setHex(LEG_COLORS[leg.id]);
    p.age = 0;
  }

  update(dt: number) {
    for (const p of this.prints) {
      p.age += dt;
      const vis = this.showPrints && p.age < PRINT_LIFE;
      p.mesh.visible = vis;
      if (vis) p.mat.opacity = 0.85 * (1 - p.age / PRINT_LIFE);
    }
    for (const leg of this.cat.legs) {
      const m = this.markers[leg.id];
      m.visible = this.showTargets && !leg.planted;
      if (m.visible) m.position.set(leg.targetPos.x, leg.targetPos.y - PAW_H + 0.003, leg.targetPos.z);
    }
    const plan = this.cat.plan;
    this.pathLine.visible = this.showPath && plan !== null;
    if (plan && this.cat.pathVersion !== this.pathVersion) {
      this.pathVersion = this.cat.pathVersion;
      // 걷기 구간은 그대로, 점프 구간은 포물선으로
      const pts: THREE.Vector3[] = [];
      for (const seg of plan) {
        if (seg.kind === 'walk') {
          pts.push(...seg.pts);
        } else {
          const a = seg.from;
          const b = seg.to;
          const lift = 0.12 + Math.abs(seg.dh) * 0.25;
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const p = a.clone().lerp(b, t);
            p.y = a.y + (b.y - a.y) * t + 4 * lift * t * (1 - t);
            pts.push(p);
          }
        }
      }
      const arr = this.pathGeo.getAttribute('position') as THREE.BufferAttribute;
      const n = Math.min(256, pts.length);
      for (let i = 0; i < n; i++) arr.setXYZ(i, pts[i].x, pts[i].y + 0.008, pts[i].z);
      arr.needsUpdate = true;
      this.pathGeo.setDrawRange(0, n);
      this.pathLine.computeLineDistances();
    }
  }
}

/** 걸음 그래프 (Hildebrand 발 디딤 그래프): 막대 = 발이 땅에 닿아 있는 구간 */
export class GaitChart {
  private readonly hist: number[] = [];
  private readonly ctx: CanvasRenderingContext2D;
  private readonly order: LegId[] = ['LH', 'LF', 'RH', 'RF'];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly maxSamples = 240) {
    this.ctx = canvas.getContext('2d')!;
  }

  push(cat: Cat) {
    let mask = 0;
    cat.legs.forEach((l, i) => {
      if (l.planted) mask |= 1 << i;
    });
    this.hist.push(mask);
    if (this.hist.length > this.maxSamples) this.hist.shift();
  }

  draw() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(20,18,16,0.72)';
    ctx.fillRect(0, 0, W, H);
    const labelW = 46;
    const rowH = (H - 18) / 4;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    this.order.forEach((id, row) => {
      const legIdx = LEG_IDS.indexOf(id);
      const y = 4 + row * rowH;
      ctx.fillStyle = '#ddd';
      ctx.fillText(LEG_LABELS[id], 6, y + rowH / 2);
      ctx.fillStyle = '#' + LEG_COLORS[id].toString(16).padStart(6, '0');
      const n = this.hist.length;
      const sw = (W - labelW - 6) / this.maxSamples;
      for (let i = 0; i < n; i++) {
        if (this.hist[i] & (1 << legIdx)) ctx.fillRect(labelW + i * sw, y + 3, Math.ceil(sw), rowH - 6);
      }
    });
    ctx.fillStyle = '#aaa';
    ctx.fillText('← 4초 전        디딤(막대) / 공중(빈칸)        지금 →', labelW, H - 8);
  }
}
