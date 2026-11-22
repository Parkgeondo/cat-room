import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Room, BOX_DEFS } from './world/room';
import { NavGrid } from './world/nav';
import { Cat } from './cat/cat';
import { CapsuleCat } from './cat/visual';
import { ModelCat, bonesFromJson } from './cat/modelCat';
import { PupilDriver } from './cat/pupil';
import { CURL, LOAF, SIT } from './cat/pose';
import { createTuningPanel } from './debug/tuningPanel';
import { TUNABLE } from './cat/tuning';
import { JUMP_CASES, jumpTest } from './debug/jumpTests';
import { BAKE_CLIPS, bakeClip, type BakeClip } from './debug/bake';
import { CLIP_TEST_PATHS, clipTest, stopStartTest } from './debug/clipTest';
import TABBY_RIG from './cat/rig_tabby.json';
import { JUMP_PHASE_LABELS } from './cat/jump';
import { FRONT_SWING_KEYS, HIND_SWING_KEYS } from './cat/walkKeys';
import { DebugView, GaitChart } from './debug/debug';
import { damp, forwardFromYaw, rightFromYaw } from './math';
import { G, QUALITY, SUN_DIR } from './gfx/soft';

// ── 렌더러 / 장면 ───────────────────────────────────────────────
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// 해상도 배율: 휴대폰은 1.5 까지. 느리면 프레임 루프가 한 칸씩 낮춘다 (adaptResolution)
let pixelRatio = Math.min(window.devicePixelRatio, QUALITY.maxPixelRatio);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// 파스텔 색이 바래지 않게 (ACES 는 채도를 뺀다)
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = G.uBgCol.value;

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.01, 40);
camera.position.set(0.35, 0.9, 2.45);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-0.05, 0.12, -0.3);
// 세로 화면(휴대폰): 화각을 넓히고 뒤로 물러나 방이 가로로 잘리지 않게
if (camera.aspect < 1) {
  camera.fov = 50;
  camera.updateProjectionMatrix();
  camera.position.sub(controls.target).multiplyScalar(Math.min(1.5, 0.75 / camera.aspect)).add(controls.target);
}
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 0.3;
controls.maxDistance = 6;
controls.update();

// 조명 계산은 src/gfx/soft.ts 의 셰이더가 한다. 이 빛은 그림자 지도를 만드는 데만 쓰인다 (창에서 들어오는 방향)
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.copy(SUN_DIR).multiplyScalar(5).add(new THREE.Vector3(0, 0.3, 0));
sun.target.position.set(0, 0.3, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
sun.shadow.camera.left = -2.3;
sun.shadow.camera.right = 2.3;
sun.shadow.camera.top = 2.0;
sun.shadow.camera.bottom = -2.0;
sun.shadow.camera.near = 1.5;
sun.shadow.camera.far = 8.5;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.012;
sun.shadow.radius = QUALITY.shadowMapSize >= 2048 ? 3.5 : 2.2;
scene.add(sun, sun.target);

// ── 세계 / 고양이 ───────────────────────────────────────────────
const room = new Room();
scene.add(room.group);
const nav = new NavGrid(room);
// 모델: 기본은 주황 고양이(Tripo 모델을 게임 리그에 맞춘 것). ?model=capsule 이면 캡슐 고양이
// (주소 끝 #capsule 또는 ?model=capsule — 공유 페이지(Artifact)에서는 # 만 전달된다)
const useTabby = location.hash !== '#capsule' && new URLSearchParams(location.search).get('model') !== 'capsule';
const cat = new Cat(room, nav, useTabby ? { defs: bonesFromJson(TABBY_RIG), probeScale: 1.5, clips: true } : {});
let visual: { setLegColors(on: boolean): void; setGhost(on: boolean): void } = useTabby
  ? { setLegColors() {}, setGhost() {} }
  : new CapsuleCat(cat.skel);
scene.add(cat.object);
// 동공: 밝기·상태에 따라 자동 (주소에 ?pupil=0~1 을 붙이면 그 값으로 고정 — 확인용)
let modelCat: ModelCat | null = null;
const pupil = new PupilDriver();
const pupilParam = new URLSearchParams(location.search).get('pupil');
if (pupilParam !== null && Number.isFinite(Number(pupilParam))) pupil.override = Number(pupilParam);
if (useTabby) {
  // tabby.json = tabby.glb 를 한 파일 glTF(JSON)로 바꾼 것 (tools/glb_to_json.cjs) — 공유 페이지도 .json 은 내보낸다
  ModelCat.load(`${import.meta.env.BASE_URL}models/tabby.json`, cat.skel, cat.object)
    .then((m) => {
      visual = m;
      modelCat = m;
    })
    .catch((e) => {
      // 모델을 못 불러오면 캡슐 고양이로
      console.error('tabby model load failed', e);
      visual = new CapsuleCat(cat.skel);
      // 공유 페이지에서는 콘솔을 보기 어려우니 화면에도 이유를 남긴다
      const note = document.createElement('div');
      note.textContent = `주황 고양이 모델을 불러오지 못해 캡슐 고양이로 보여요 (${e instanceof Error ? e.message : String(e)})`;
      note.style.cssText = 'position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:5;max-width:min(90vw,420px);padding:8px 10px;border-radius:8px;background:#3a2a22;color:#f3e6d8;font-size:12px;line-height:1.4';
      document.body.appendChild(note);
    });
}
cat.viewer.copy(camera.position);
cat.placeAt(-0.2, 0.05, 0.9);

const debug = new DebugView(cat);
scene.add(debug.group);
cat.onTouchdown = (leg) => debug.addPrint(leg);
const gaitChart = new GaitChart(document.getElementById('gait') as HTMLCanvasElement);

const skeletonHelper = new THREE.SkeletonHelper(cat.object);
(skeletonHelper.material as THREE.LineBasicMaterial).depthTest = false;
skeletonHelper.renderOrder = 20;
skeletonHelper.visible = false;
scene.add(skeletonHelper);

// ── 자동 산책 (Phase 3 '두뇌'가 들어올 자리) ─────────────────────────
const SPOTS: [number, number][] = [
  [-1.17, 0.33], // 상자 위
  [-0.17, 0.65], // 방석 위
  [1.25, -1.1], // 단상 위
  [1.55, -1.05], // 단상 안쪽
  [-0.6, -0.3],
  [0.5, 0.45],
  [1.4, 0.4],
  [-1.3, 1.0],
  [0.0, -0.45],
  [-0.75, -0.45],
  [-0.79, -0.99], // 스툴 위 (점프)
  [-1.4, -1.25], // 책상 위 (스툴을 거쳐 점프)
  [-1.8, -1.2], // 책장 위 (책상에서 한 칸 올라감)
];
const wander = {
  enabled: true,
  wait: 1.5,
  last: -1,
  /** 도착해서 멈추면 이 확률로 앉아 쉰다 (콘솔에서 바꿔 볼 수 있다) */
  sitChance: 0.5,
  wasWalking: false,
  /** 앉으려고 기다리는 시간 (도착 직후엔 발이 아직 정리 중이라 조금 뒤에 앉는다). < 0 = 안 앉음 */
  sitIn: -1,
  update(dt: number) {
    if (!this.enabled) return;
    const walking = cat.isWalking;
    if (this.wasWalking && !walking) this.sitIn = Math.random() < this.sitChance ? 0.6 : -1;
    this.wasWalking = walking;
    if (walking) return;
    if (this.sitIn >= 0) {
      this.sitIn -= dt;
      if (this.sitIn < 0) {
        // 앉기 또는 식빵 (식빵은 더 오래)
        if (Math.random() < 0.45 && cat.sitDown('loaf')) this.wait = 10 + Math.random() * 12;
        else if (cat.sitDown('sit')) this.wait = 6 + Math.random() * 8; // 앉으면 좀 오래 쉰다
        else this.sitIn = 0.3; // 발 정리 중이거나 자리가 좁으면 쉬는 동안 0.3초마다 다시 본다
      }
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    for (let tries = 0; tries < 6; tries++) {
      let i = Math.floor(Math.random() * SPOTS.length);
      if (i === this.last) i = (i + 1) % SPOTS.length;
      const [x, z] = SPOTS[i];
      if (cat.setGoal(new THREE.Vector3(x, 0, z))) {
        this.last = i;
        this.wait = 2 + Math.random() * 4;
        return;
      }
    }
    this.wait = 1;
  },
};

// ── 시뮬레이션 루프 (고정 시간 간격) ─────────────────────────────────
const FIXED = 1 / 120;
let timeScale = 1;
let paused = false;
let pendingStep = 0;
let acc = 0;
let chartAcc = 0;

function simStep(dt: number) {
  wander.update(dt);
  cat.update(dt);
  chartAcc += dt;
  if (chartAcc >= 1 / 60) {
    chartAcc -= 1 / 60;
    gaitChart.push(cat);
  }
}

// ── 카메라 모드 ───────────────────────────────────────────────
type CamMode = 'free' | 'follow' | 'side';
let camMode: CamMode = 'free';
const camGoal = new THREE.Vector3();
const catCenter = new THREE.Vector3();
let sideSign = 1;

function updateCamera(dt: number) {
  catCenter.set((cat.chest.x + cat.pelvis.x) / 2, (cat.frontY + cat.rearY) / 2 - 0.05, (cat.chest.z + cat.pelvis.z) / 2);
  if (camMode === 'follow') {
    const delta = camGoal.copy(catCenter).sub(controls.target).multiplyScalar(damp(3, dt));
    controls.target.add(delta);
    camera.position.add(delta);
  } else if (camMode === 'side') {
    const r = rightFromYaw(cat.chordYaw);
    // 카메라 쪽(+Z)에 있는 옆면을 보여준다 (자주 뒤집히지 않게 히스테리시스)
    if (r.z * sideSign < -0.3) sideSign = -sideSign;
    camGoal.copy(catCenter).addScaledVector(r, 1.25 * sideSign).add(new THREE.Vector3(0, 0.15, 0));
    camGoal.addScaledVector(forwardFromYaw(cat.chordYaw), 0.05);
    camera.position.lerp(camGoal, damp(2.5, dt));
    controls.target.lerp(catCenter, damp(4, dt));
  }
  controls.update();
}

// ── UI ──────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const tsInput = $<HTMLInputElement>('timeScale');
const tsVal = $('timeScaleVal');
const pauseBtn = $<HTMLButtonElement>('pause');
const statsEl = $('stats');
const gaitCanvas = $<HTMLCanvasElement>('gait');

tsInput.addEventListener('input', () => {
  timeScale = parseFloat(tsInput.value);
  tsVal.textContent = `×${timeScale.toFixed(2)}`;
});
function setPaused(p: boolean) {
  paused = p;
  pauseBtn.textContent = paused ? '▶ 계속' : '⏸ 일시정지';
}
pauseBtn.addEventListener('click', () => setPaused(!paused));
$('step').addEventListener('click', () => {
  setPaused(true);
  pendingStep += 2;
});
$('togglePanel').addEventListener('click', () => {
  const p = $('panel');
  p.classList.toggle('collapsed');
  $('togglePanel').textContent = p.classList.contains('collapsed') ? '디버그 ▸' : '디버그 ▾';
});
$<HTMLSelectElement>('camMode').addEventListener('change', (e) => {
  camMode = (e.target as HTMLSelectElement).value as CamMode;
});
const bindCheck = (id: string, fn: (on: boolean) => void) => {
  const el = $<HTMLInputElement>(id);
  el.addEventListener('change', () => fn(el.checked));
  fn(el.checked);
};
bindCheck('chkAuto', (on) => (wander.enabled = on));
bindCheck('chkKeyed', (on) => (cat.keyedWalk = on));
{
  // 클립 걷기: 블렌더 CLIP_walk 그대로 재생 (주황 고양이만). 기본으로 켠다 — 주소에 ?walk=proc 을 붙이면 절차적 걸음으로 연다
  const chk = $<HTMLInputElement>('chkClip');
  chk.disabled = !cat.walkClip;
  chk.checked = !!cat.walkClip && new URLSearchParams(location.search).get('walk') !== 'proc';
  bindCheck('chkClip', (on) => (cat.clipWalk = on));
}
{
  // 모델 바꾸기: 뼈대 치수가 달라 고양이를 새로 만들어야 하므로 페이지를 다시 연다
  const chk = $<HTMLInputElement>('chkTabby');
  chk.checked = useTabby;
  chk.addEventListener('change', () => {
    location.hash = chk.checked ? '' : 'capsule';
    location.reload();
  });
}
bindCheck('chkPrints', (on) => (debug.showPrints = on));
bindCheck('chkLegColors', (on) => visual.setLegColors(on));
bindCheck('chkTargets', (on) => (debug.showTargets = on));
bindCheck('chkPath', (on) => (debug.showPath = on));
bindCheck('chkBones', (on) => (skeletonHelper.visible = on));
bindCheck('chkGhost', (on) => visual.setGhost(on));
bindCheck('chkChart', (on) => (gaitCanvas.style.display = on ? 'block' : 'none'));

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    setPaused(!paused);
    e.preventDefault();
  } else if (e.code === 'ArrowRight') {
    setPaused(true);
    pendingStep += 2;
  }
});

// 클릭/탭한 곳으로 이동
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt: [number, number] | null = null;
renderer.domElement.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(room.pickables, false)[0];
  if (hit && cat.setGoal(hit.point)) wander.wait = 6;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  syncViewport();
});

function syncViewport() {
  room.fx.setViewport(window.innerHeight * pixelRatio, camera);
}
syncViewport();

// 느린 기기: 1.5초 평균이 초당 45장 아래면 해상도 배율을 0.25 씩 낮춘다 (다시 올리지는 않음 — 오르내리며 깜빡이지 않게)
const perf = { ms: 0, n: 0 };
function adaptResolution(realMs: number) {
  if (realMs > 100 || document.hidden) return; // 탭 전환·멈춤은 세지 않는다
  perf.ms += realMs;
  if (++perf.n < 90) return;
  const avg = perf.ms / perf.n;
  perf.ms = perf.n = 0;
  if (avg > 22 && pixelRatio > QUALITY.minPixelRatio) {
    pixelRatio = Math.max(QUALITY.minPixelRatio, pixelRatio - 0.25);
    renderer.setPixelRatio(pixelRatio);
    syncViewport();
  }
}

function stateLabel() {
  const jp = cat.jumpPhase;
  if (jp) return `점프 · ${JUMP_PHASE_LABELS[jp]}`;
  if (cat.isWalking && !cat.path) return '점프 준비 (방향 맞추는 중)';
  if (cat.isWalking) return cat.speed < 0.2 ? '조심조심 걷는 중' : '걷는 중';
  return cat.freq > 0 ? '발 정리 중' : '서 있음';
}

let statsTimer = 0;
function updateStats(dt: number) {
  statsTimer -= dt;
  if (statsTimer > 0) return;
  statsTimer = 0.15;
  statsEl.textContent = [
    `상태      ${stateLabel()}`,
    `속도      ${cat.speed.toFixed(2)} m/s`,
    `걸음 주기  ${cat.freq.toFixed(2)} Hz · 디딤 ${(cat.duty * 100).toFixed(0)}%`,
    `척추 휨    ${((cat.bend * 180) / Math.PI).toFixed(0)}°`,
    `IK 오차    ${(cat.stats.curIkErr * 1000).toFixed(1)} mm (최대 ${(cat.stats.maxIkErr * 1000).toFixed(1)})`,
    `발 파묻힘  ${cat.stats.penetrations} 프레임`,
  ].join('\n');
}

let last = performance.now();
function frame(now: number) {
  adaptResolution(now - last);
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  G.uTime.value += real;
  if (!paused) acc += real * timeScale;
  if (pendingStep > 0) {
    acc += FIXED * pendingStep;
    pendingStep = 0;
  }
  let n = 0;
  while (acc >= FIXED && n < 40) {
    simStep(FIXED);
    acc -= FIXED;
    n++;
  }
  if (n === 40) acc = 0;
  pupil.update(real * (paused ? 0 : timeScale), cat);
  modelCat?.setPupil(pupil.value);
  debug.update(real * (paused ? 0 : timeScale));
  updateCamera(real);
  gaitChart.draw();
  updateStats(real);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// '조정' 패널: 자세·고개 값을 슬라이더로 바꾸고 저장 (src/debug/tuningPanel.ts)
createTuningPanel(cat, {
  앉기: () => cat.sitDown('sit'),
  식빵: () => cat.sitDown('loaf'),
  // 자기(curl)는 아직 작업 중 — 몸이 덜 말리고 엉덩이 메시가 찢어진다 (콘솔 __cat.curl() 로만)
  일어서기: () => cat.standUp(),
  '자동 산책 쉬기 끄기/켜기': () => (wander.enabled = !wander.enabled),
});

// 검증용 훅: 콘솔에서 __cat.simulate(60) 처럼 빠르게 돌려 볼 수 있다
Object.assign(window, {
  __cat: {
    cat,
    room,
    nav,
    camera,
    controls,
    simulate(sec: number) {
      const steps = Math.round(sec / FIXED);
      for (let i = 0; i < steps; i++) simStep(FIXED);
      return { ...cat.stats };
    },
    /**
     * 몸통·머리 메시가 바닥/가구 속으로 들어간 깊이 (m). 메시의 모든 꼭짓점을 지형 높이와 비교.
     * (다리·꼬리는 바닥에 닿는 게 정상이라 뺀다)
     */
    bodyPen() {
      const names = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'chest', 'neck_01', 'neck_02', 'head', 'jaw'];
      let depth = 0;
      let where: { bone: string; x: number; y: number; z: number; solid: string } | null = null;
      const v = new THREE.Vector3();
      for (const n of names) {
        const bone = cat.skel.bone(n);
        for (const ch of bone.children) {
          const m = ch as THREE.Mesh;
          if (!m.isMesh) continue;
          m.updateMatrixWorld(true);
          const pos = m.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            const p = room.penetration(v.x, v.y, v.z);
            if (p.depth > depth) {
              depth = p.depth;
              where = { bone: n, x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3), solid: p.solid >= 0 ? BOX_DEFS[p.solid].name : 'floor' };
            }
          }
        }
      }
      // 모델 고양이(스킨 메시): 몸통·머리 뼈에 가장 크게 붙은 꼭짓점만 (예전엔 캡슐 메시만 봐서 모델은 늘 0 이었다)
      cat.object.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (!sm.isSkinnedMesh) return;
        let idx = sm.userData.trunkVerts as number[] | undefined;
        if (!idx) {
          const si = sm.geometry.getAttribute('skinIndex');
          const sw = sm.geometry.getAttribute('skinWeight');
          const boneNames = sm.skeleton.bones.map((b) => b.name);
          idx = [];
          for (let i = 0; i < si.count; i++) {
            let best = 0;
            let bi = 0;
            for (let k = 0; k < 4; k++) {
              const w = sw.getComponent(i, k);
              if (w > best) {
                best = w;
                bi = si.getComponent(i, k);
              }
            }
            if (names.includes(boneNames[bi])) idx.push(i);
          }
          sm.userData.trunkVerts = idx;
        }
        sm.updateMatrixWorld(true);
        for (const i of idx) {
          sm.getVertexPosition(i, v).applyMatrix4(sm.matrixWorld);
          const p = room.penetration(v.x, v.y, v.z);
          if (p.depth > depth) {
            depth = p.depth;
            where = { bone: 'model', x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3), solid: p.solid >= 0 ? BOX_DEFS[p.solid].name : 'floor' };
          }
        }
      });
      return { depth, where };
    },
    wander,
    /** 걷기 스윙 키 포즈 표 (콘솔에서 값을 바꿔 보며 다듬을 수 있다) */
    keys: { front: FRONT_SWING_KEYS, hind: HIND_SWING_KEYS },
    /** 앉은 자세 값 (높이·각도). 바꾸면 다음에 앉을 때부터 */
    sitPose: SIT,
    sit: () => cat.sitDown('sit'),
    loaf: () => cat.sitDown('loaf'),
    curl: () => cat.sitDown('curl'),
    curlPose: CURL,
    /** 조정 값 표 (sit·loaf·head·gait) — 콘솔에서 바꿔 보기 */
    tune: TUNABLE,
    loafPose: LOAF,
    stand: () => cat.standUp(),
    /** 시험용: 실시간 진행을 멈추고(true) 카메라를 고양이에 맞춰 한 장 그린다. view: 'top' | 'side' | 'front' */
    snap(view: 'top' | 'side' | 'front' = 'top', dist = 0.9) {
      paused = true;
      camMode = 'free';
      const c = new THREE.Vector3((cat.chest.x + cat.pelvis.x) / 2, (cat.frontY + cat.rearY) / 2 - 0.08, (cat.chest.z + cat.pelvis.z) / 2);
      const f = forwardFromYaw(cat.chordYaw);
      const r = rightFromYaw(cat.chordYaw);
      if (view === 'top') camera.position.set(c.x + 0.001, c.y + dist, c.z + 0.02);
      else if (view === 'side') camera.position.copy(c).addScaledVector(r, dist).add(new THREE.Vector3(0, 0.12, 0));
      else camera.position.copy(c).addScaledVector(f, dist).add(new THREE.Vector3(0, 0.15, 0));
      controls.target.copy(c);
      controls.update();
      renderer.render(scene, camera);
      return 'ok';
    },
    /** 시험용: 지금 카메라로 한 장 그린다 (snap 뒤 카메라를 옮겨 다른 각도로 볼 때) */
    render() {
      controls.update();
      renderer.render(scene, camera);
      return 'ok';
    },
    /**
     * 회전 시험: (x,z)에 yaw 로 세운 뒤 (gx,gz)로 가게 하고, 다 갈 때까지 회전 품질을 잰다.
     * 자동 산책은 끈다 (끝나면 원래대로).
     */
    turnTest(x: number, z: number, yaw: number, gx: number, gz: number, sec = 10) {
      const wasOn = wander.enabled;
      wander.enabled = false;
      cat.placeAt(x, z, yaw);
      for (let i = 0; i < 60; i++) simStep(FIXED);
      this.resetStats();
      const ok = cat.setGoal(new THREE.Vector3(gx, 0, gz));
      const head = new THREE.Vector3();
      const hip = new THREE.Vector3();
      let t = 0;
      let maxIk = 0;
      let maxPen = 0;
      let pivotT = 0;
      let stillT = 0; // 거의 안 움직이고 안 도는 시간 (머뭇거림)
      let flips = 0;
      let lastSign = 0;
      let maxBend = 0;
      let minHeadHip = 9;
      let crossT = 0;
      let travel = 0;
      const prev = cat.chest.clone();
      const frames = Math.round(sec / FIXED);
      let i = 0;
      for (; i < frames; i++) {
        simStep(FIXED);
        t += FIXED;
        for (const l of cat.legs) maxIk = Math.max(maxIk, l.ikError);
        if (i % 4 === 0) maxPen = Math.max(maxPen, this.bodyPen().depth);
        if (cat.pivoting) pivotT += FIXED;
        const rate = cat.yawRate + cat.pivotRate;
        if (cat.speed < 0.02 && Math.abs(rate) < 0.1 && cat.isWalking) stillT += FIXED;
        const s = Math.abs(rate) > 0.15 ? Math.sign(rate) : 0;
        if (s !== 0) {
          if (lastSign !== 0 && s !== lastSign) flips++;
          lastSign = s;
        }
        maxBend = Math.max(maxBend, Math.abs(cat.bend));
        cat.skel.bone('head').getWorldPosition(head);
        cat.skel.bone('pelvis').getWorldPosition(hip);
        minHeadHip = Math.min(minHeadHip, Math.hypot(head.x - hip.x, head.z - hip.z));
        // 좌우 발이 몸 아래에서 엇갈림 (왼발이 오른발보다 1cm 넘게 오른쪽). 앞발은 어깨, 뒷발은 엉덩이 방향 기준
        const side = (a: THREE.Vector3, b: THREE.Vector3, yaw: number) => (a.x - b.x) * -Math.cos(yaw) + (a.z - b.z) * Math.sin(yaw);
        if (side(cat.legs[0].pos, cat.legs[1].pos, cat.yaw) > 0.01 || side(cat.legs[2].pos, cat.legs[3].pos, cat.hipYaw) > 0.01) crossT += FIXED;
        travel += Math.hypot(cat.chest.x - prev.x, cat.chest.z - prev.z);
        prev.copy(cat.chest);
        if (!cat.isWalking && !cat.jump && i > 30) break;
      }
      wander.enabled = wasOn;
      return {
        ok, done: !cat.isWalking, t: +t.toFixed(2), travel: +travel.toFixed(2), pivotT: +pivotT.toFixed(2), stillT: +stillT.toFixed(2),
        flips, maxBendDeg: Math.round((maxBend * 180) / Math.PI), maxIkCm: +(maxIk * 100).toFixed(1), maxPenCm: +(maxPen * 100).toFixed(1),
        minHeadHipCm: +(minHeadHip * 100).toFixed(1), crossT: +crossT.toFixed(2),
        end: [+cat.chest.x.toFixed(2), +cat.chest.z.toFixed(2)], jumps: cat.stats.jumps,
      };
    },
    /**
     * 동작 굽기 → blender/bake/<클립>.json (개발 서버만). 블렌더에서 tools/blender_bake_import.py 로 가져간다.
     * 클립을 안 주면 전부. 자동 산책은 잠시 끈다. 보정 레이어는 끄고 굽는다 (보정 전 원래 동작을 블렌더로)
     */
    async bake(clips: BakeClip[] = [...BAKE_CLIPS]) {
      const wasOn = wander.enabled;
      const corrWas = cat.correctionsOn;
      wander.enabled = false;
      cat.correctionsOn = false;
      const out: Record<string, string> = {};
      try {
        for (const clip of clips) {
          const data = bakeClip(cat, simStep, FIXED, clip);
          const res = await fetch(`/__bake?name=${clip}`, { method: 'POST', body: JSON.stringify(data) });
          out[clip] = res.ok ? `${data.frames.length} 프레임` : `실패 ${res.status} ${await res.text()}`;
        }
      } finally {
        wander.enabled = wasOn;
        cat.correctionsOn = corrWas;
      }
      return out;
    },
    /**
     * 클립 걷기 ↔ 절차적 걸음 비교 (src/debug/clipTest.ts): 같은 길을 두 방식으로 걷고 발 미끄러짐·디딘 발 높이·몸 오르내림을 잰다.
     * path: 'flat' (빈 바닥 직선) | 'cushion' (방석을 가로질러)
     */
    clipTest(path: keyof typeof CLIP_TEST_PATHS = 'flat') {
      const wasOn = wander.enabled;
      wander.enabled = false;
      const out = { clip: clipTest(cat, simStep, FIXED, path, true), proc: clipTest(cat, simStep, FIXED, path, false) };
      wander.enabled = wasOn;
      return out;
    },
    /** 걷기 시작·정지 때 발이 바닥을 끄는 거리 (src/debug/clipTest.ts): 발 넘겨주기 / 섞기만 / 절차적 걸음 비교 */
    stopStartTest() {
      const wasOn = wander.enabled;
      wander.enabled = false;
      const out = (['hand', 'blend', 'proc'] as const).map((m) => stopStartTest(cat, simStep, FIXED, m));
      wander.enabled = wasOn;
      return out;
    },
    /** 점프 시험 모음 (src/debug/jumpTests.ts). 자동 산책은 잠시 끈다. 한 줄 = 한 경우 */
    jumpTests() {
      const wasOn = wander.enabled;
      wander.enabled = false;
      const out: Record<string, string> = {};
      for (const [name, a] of Object.entries(JUMP_CASES)) {
        const r = jumpTest(cat, simStep, FIXED, a);
        out[name] = `${r.jumped ? '' : '안 뜀 '}dh${r.dh} 점프 전 ${r.preT}s·${r.turnDeg}° 정리걸음 ${r.stillSteps} | ` + Object.entries(r.errCm).map(([k, v]) => `${k} ${v}`).join(' ');
      }
      wander.enabled = wasOn;
      return out;
    },
    /** 자동 산책 sec 초 동안 몸통이 가구·바닥에 파묻힌 사건들 */
    diagBody(sec: number, every = 3) {
      cat.placeAt(-0.2, 0.05, 0.9);
      const frames = Math.round(sec / FIXED);
      type Ev = { t: number; frames: number; max: number; where: unknown; fy: number; ry: number; feet: string[]; speed: number; jump: string | false };
      const evs: Ev[] = [];
      let cur: Ev | null = null;
      let over1 = 0;
      let samples = 0;
      for (let i = 0; i < frames; i++) {
        simStep(FIXED);
        if (i % every) continue;
        samples++;
        const p = this.bodyPen();
        if (p.depth > 0.01) over1++;
        if (p.depth > 0.01) {
          if (!cur) evs.push((cur = { t: +(i * FIXED).toFixed(2), frames: 0, max: 0, where: null, fy: 0, ry: 0, feet: [], speed: 0, jump: false }));
          cur.frames++;
          if (p.depth > cur.max) {
            Object.assign(cur, {
              max: +p.depth.toFixed(3), where: p.where, fy: +cat.frontY.toFixed(3), ry: +cat.rearY.toFixed(3),
              feet: cat.legs.map((l) => `${l.id}:${l.pos.y.toFixed(2)}${l.planted ? '' : '~'}`), speed: +cat.speed.toFixed(2), jump: cat.jump ? `${cat.jump.up ? "up" : "down"} ${cat.jump.dh.toFixed(2)} ${cat.jump.phase} ${cat.jump.t.toFixed(2)}` : false,
            });
          }
        } else cur = null;
      }
      return { over1cmPct: +((100 * over1) / samples).toFixed(2), events: evs.length, worst: evs.sort((a, b) => b.max - a.max).slice(0, 8) };
    },
    resetStats() {
      cat.stats.maxIkErr = 0;
      cat.stats.penetrations = 0;
      cat.stats.steps = 0;
      cat.stats.recoverySteps = 0;
      cat.stats.jumps = 0;
      cat.stats.jumpFrames = 0;
    },
    /** 자동 산책을 sec 초 동안 빠르게 돌리고 IK 오차가 2cm 를 넘은 사건들을 모은다 */
    diag(sec: number) {
      cat.placeAt(-0.2, 0.05, 0.9);
      this.resetStats();
      const hist = { gt5mm: 0, gt1cm: 0, gt3cm: 0 };
      type Inc = Record<string, unknown> & { t: number; frames: number; max: number };
      const incidents: Inc[] = [];
      let cur: Inc | null = null;
      let goals = 0;
      let lastV = cat.pathVersion;
      const r3 = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(3));
      const frames = Math.round(sec / FIXED);
      for (let i = 0; i < frames; i++) {
        simStep(FIXED);
        if (cat.pathVersion !== lastV) {
          goals++;
          lastV = cat.pathVersion;
        }
        let w = cat.legs[0];
        for (const l of cat.legs) {
          if (l.ikError > 0.005) hist.gt5mm++;
          if (l.ikError > 0.01) hist.gt1cm++;
          if (l.ikError > 0.03) hist.gt3cm++;
          if (l.ikError > w.ikError) w = l;
        }
        if (w.ikError > 0.02) {
          if (!cur) incidents.push((cur = { t: +(i * FIXED).toFixed(2), frames: 0, max: 0 }));
          cur.frames++;
          if (w.ikError > cur.max) {
            Object.assign(cur, {
              max: +w.ikError.toFixed(3), leg: w.id, planted: w.planted, u: +w.u.toFixed(2),
              paw: r3(w.pos), lift: r3(w.liftPos), target: r3(w.targetPos),
              chest: r3(cat.chest), pelvis: r3(cat.pelvis), fy: +cat.frontY.toFixed(3), ry: +cat.rearY.toFixed(3),
              ground: +room.heightAt(w.pos.x, w.pos.z).toFixed(2), pivot: cat.pivoting, speed: +cat.speed.toFixed(2),
            });
          }
        } else cur = null;
      }
      return {
        legFrames: frames * 4, hist, goals, steps: cat.stats.steps, recoverySteps: cat.stats.recoverySteps, jumps: cat.stats.jumps,
        penetrations: cat.stats.penetrations, maxIkErrCm: +(cat.stats.maxIkErr * 100).toFixed(1),
        incidentCount: incidents.length, worst: incidents.sort((a, b) => b.max - a.max).slice(0, 6),
      };
    },
  },
});
