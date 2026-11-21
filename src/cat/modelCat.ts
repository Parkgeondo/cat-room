import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { BoneDef, CatSkeleton } from './skeleton';
import { softMat } from '../gfx/soft';
import { corneaMat, irisMat } from './eyeMats';

/**
 * 진짜 고양이 모델(스킨 메시 GLB)을 게임 뼈대에 붙인다.
 *
 * GLB 는 tools/blender_fit_tabby.py 로 게임 리그(RIG_Cat)에 맞춰 가중치를 준 것이라 뼈 이름이 게임 뼈대와 같다.
 * 모델 뼈 대신 게임 뼈대(CatSkeleton)의 뼈를 그대로 쓰고, 묶는 행렬(bone inverse)은 게임 뼈대의 쉬는 자세로 다시 계산한다
 * → 절차적 걷기·점프·꼬리·고개가 이 모델을 그대로 움직인다.
 */
export class ModelCat {
  readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly swapped = new Map<THREE.Material, THREE.Material>();
  private pupil: { value: number } | null = null;

  private constructor() {}

  static async load(url: string, skel: CatSkeleton, parent: THREE.Object3D): Promise<ModelCat> {
    const loader = new GLTFLoader();
    // .json(버퍼를 base64 로 품은 glTF)은 직접 풀어 메모리에서 GLB 로 다시 조립해 읽는다.
    // 로더에 맡기면 data: 주소를 다시 내려받는데, 공유 페이지(Artifact)는 그런 내려받기를 막는다
    const gltf = url.endsWith('.json')
      ? await loader.parseAsync(await embeddedGltfToGlb(await (await fetch(url)).json()), '')
      : await loader.loadAsync(url);
    const mc = new ModelCat();
    const found: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) found.push(o as THREE.SkinnedMesh);
    });
    const one = new THREE.Vector3(1, 1, 1);
    for (const m of found) {
      const names = m.skeleton.bones.map((b) => b.name);
      const bones = names.map((n) => skel.bone(n));
      // 게임 뼈대의 쉬는 자세(뼈대 공간)에서의 월드 행렬의 역 — 메시 꼭짓점도 같은 공간(게임 좌표)에 있다
      const inverses = names.map((n) => new THREE.Matrix4().compose(skel.restHead.get(n)!, skel.restWorldQ.get(n)!, one).invert());
      m.removeFromParent();
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      m.scale.set(1, 1, 1);
      parent.add(m);
      m.updateMatrixWorld(true);
      m.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
      m.frustumCulled = false; // 쉬는 자세 기준 경계로는 움직이는 몸이 잘려 보일 수 있다
      m.castShadow = true;
      m.receiveShadow = true;
      // 모델 재질(PBR) → 방과 같은 부드러운 셰이딩 (색 텍스처만 넘겨받고, 털 느낌은 테두리빛으로)
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mat) => mc.soften(mat));
      m.material = Array.isArray(m.material) ? mats : mats[0];
      mc.meshes.push(m);
    }
    if (mc.meshes.length === 0) throw new Error('no skinned mesh in ' + url);
    return mc;
  }

  private soften(src: THREE.Material): THREE.Material {
    let out = this.swapped.get(src);
    if (out) return out;
    const std = src as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial) return src;
    // 눈: 각막은 반사만 더하는 투명 덮개(반투명 끄기·켜기 대상이 아님), 홍채는 깊이감(패럴랙스)
    if (std.name === 'CAT_Cornea') {
      out = corneaMat(std.name);
      this.swapped.set(src, out);
      src.dispose();
      return out;
    }
    if (std.name === 'CAT_Eye') {
      out = irisMat(std);
      this.pupil = out.userData.uPupil as { value: number };
      this.swapped.set(src, out);
      this.materials.push(out);
      src.dispose();
      return out;
    }
    const soft = softMat({ color: std.color, map: std.map, rim: 0.32, side: std.side });
    soft.alphaTest = std.alphaTest;
    soft.vertexColors = std.vertexColors;
    soft.name = std.name;
    out = soft;
    this.swapped.set(src, out);
    this.materials.push(out);
    src.dispose();
    return out;
  }

  /** 동공 크기: 0 = 가는 세로 슬릿 (밝을 때), 1 = 거의 동그랗게 (어둡거나 흥분했을 때) */
  setPupil(v: number) {
    if (this.pupil) this.pupil.value = Math.min(1, Math.max(0, v));
  }

  /** 모델은 다리 색 구분을 하지 않는다 (캡슐 고양이 전용) */
  setLegColors(_on: boolean) {}

  setGhost(on: boolean) {
    for (const m of this.materials) {
      m.transparent = on;
      m.opacity = on ? 0.35 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }
}

/** 버퍼 하나를 data: 주소(base64)로 품은 glTF JSON → GLB 바이트 (내려받기 없이) */
async function embeddedGltfToGlb(json: { buffers: { uri?: string; byteLength: number }[] }): Promise<ArrayBuffer> {
  const uri = json.buffers[0].uri ?? '';
  const comma = uri.indexOf(',');
  if (!uri.startsWith('data:') || comma < 0) throw new Error('expected an embedded data: buffer');
  const b64 = atob(uri.slice(comma + 1));
  const bin = new Uint8Array(b64.length);
  for (let i = 0; i < b64.length; i++) bin[i] = b64.charCodeAt(i);
  delete json.buffers[0].uri;
  json.buffers[0].byteLength = bin.length;
  const enc = new TextEncoder().encode(JSON.stringify(json));
  const pad4 = (n: number) => (n + 3) & ~3;
  const jsonLen = pad4(enc.length);
  const binLen = pad4(bin.length);
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + binLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(enc, 20);
  out.fill(0x20, 20 + enc.length, 20 + jsonLen); // JSON 덩어리는 공백으로 채운다
  const bo = 20 + jsonLen;
  dv.setUint32(bo, binLen, true);
  dv.setUint32(bo + 4, 0x004e4942, true); // 'BIN'
  out.set(bin, bo + 8);
  return out.buffer;
}

/** rig_*.json (Blender 에서 내보낸 뼈 위치) → 게임 뼈 정의 */
export function bonesFromJson(j: { bones: { name: string; parent: string | null; head: number[]; tail: number[] }[] }): BoneDef[] {
  return j.bones.map((b) => ({
    name: b.name,
    parent: b.parent,
    head: [b.head[0], b.head[1], b.head[2]],
    tail: [b.tail[0], b.tail[1], b.tail[2]],
  }));
}
