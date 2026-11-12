import * as THREE from 'three';
import { G, QUALITY, SUN_DIR, WINDOW } from './soft';

/*
 * 창가 효과: 빛나는 유리, 창 둘레 번짐, 빛줄기, 떠다니는 먼지.
 * 모두 작은 더하기 섞기 메시 — 화면 전체 후처리(블룸) 대신 필요한 곳에만 그린다.
 */

const END = /* glsl */ `
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
`;

export class WindowFx {
  readonly group = new THREE.Group();
  private readonly dustMat: THREE.ShaderMaterial;

  constructor(wallZ: number) {
    const { x, y, hw, hh } = WINDOW;

    // 유리: 위는 흰빛, 아래는 따뜻한 노랑
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(hw * 2, hh * 2),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vec3 c = mix( vec3( 1.0, 0.86, 0.6 ), vec3( 1.0, 0.97, 0.88 ), smoothstep( 0.0, 0.9, vUv.y ) );
            c += 0.12 * smoothstep( 0.25, 0.0, abs( vUv.x + vUv.y * 0.6 - 0.75 ) );
            gl_FragColor = vec4( c * 0.98, 1.0 );
            ${END}
          }`,
      }),
    );
    pane.position.set(x, y, wallZ + 0.012);
    this.group.add(pane);

    // 번짐: 창 둘레로 퍼지는 따뜻한 빛
    const gw = hw * 2 + 1.0;
    const gh = hh * 2 + 1.0;
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gh),
      new THREE.ShaderMaterial({
        uniforms: { uHalf: { value: new THREE.Vector2(hw, hh) }, uSize: { value: new THREE.Vector2(gw, gh) } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform vec2 uHalf, uSize;
          void main() {
            vec2 q = abs( ( vUv - 0.5 ) * uSize ) - uHalf;
            float d = length( max( q, 0.0 ) );
            float a = exp( -d * 7.0 ) * ( 1.0 - smoothstep( 0.3, 0.5, d ) ) * smoothstep( -0.02, 0.05, max( q.x, q.y ) );
            gl_FragColor = vec4( vec3( 1.0, 0.82, 0.52 ) * a * 0.16, 1.0 );
            ${END}
          }`,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    glow.position.set(x, y, wallZ + 0.075);
    glow.renderOrder = 5;
    this.group.add(glow);

    // 빛줄기: 창 네 변에서 바닥의 햇빛 조각까지 이어지는 얇은 막 4장
    const z0 = wallZ + 0.05;
    const top = [
      new THREE.Vector3(x - hw, y - hh, z0),
      new THREE.Vector3(x + hw, y - hh, z0),
      new THREE.Vector3(x + hw, y + hh, z0),
      new THREE.Vector3(x - hw, y + hh, z0),
    ];
    const bottom = top.map((p) => p.clone().addScaledVector(SUN_DIR, -p.y / SUN_DIR.y));
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = top[i];
      const b = top[(i + 1) % 4];
      const c = bottom[(i + 1) % 4];
      const d = bottom[i];
      for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]] as [THREE.Vector3, number, number][]) {
        pos.push(p.x, p.y, p.z);
        uv.push(u, v);
      }
    }
    const shaftGeo = new THREE.BufferGeometry();
    shaftGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shaftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const shaft = new THREE.Mesh(
      shaftGeo,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            float a = smoothstep( 0.0, 0.22, vUv.x ) * smoothstep( 1.0, 0.78, vUv.x );
            a *= smoothstep( 1.0, 0.7, vUv.y ) * smoothstep( 0.0, 0.3, vUv.y ) * ( 0.45 + 0.55 * ( 1.0 - vUv.y ) );
            gl_FragColor = vec4( vec3( 1.0, 0.86, 0.6 ) * a * 0.05, 1.0 );
            ${END}
          }`,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    shaft.renderOrder = 6;
    shaft.frustumCulled = false;
    this.group.add(shaft);

    // 먼지: 빛줄기 안을 천천히 떠다니는 점 (움직임은 정점 셰이더에서)
    const n = QUALITY.dust;
    const dpos = new Float32Array(n * 3);
    const seed = new Float32Array(n * 2);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      tmp.set(x + (Math.random() * 2 - 1) * hw, y + (Math.random() * 2 - 1) * hh, z0);
      tmp.addScaledVector(SUN_DIR, (-tmp.y / SUN_DIR.y) * (0.08 + Math.random() * 0.8));
      dpos.set([tmp.x, tmp.y, tmp.z], i * 3);
      seed.set([Math.random() * 6.283, 0.5 + Math.random()], i * 2);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime, uPx: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec2 aSeed;
        uniform float uTime, uPx;
        varying float vA;
        void main() {
          float t = uTime * 0.35 * aSeed.y + aSeed.x;
          vec3 p = position + vec3( sin( t ), sin( t * 0.7 + aSeed.x ) * 0.6, cos( t * 0.8 ) ) * 0.07;
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          gl_Position = projectionMatrix * mv;
          gl_PointSize = 0.008 * aSeed.y * uPx / -mv.z;
          vA = 0.35 + 0.65 * ( 0.5 + 0.5 * sin( t * 2.3 ) );
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float d = length( gl_PointCoord - 0.5 );
          float a = smoothstep( 0.5, 0.1, d ) * vA;
          gl_FragColor = vec4( vec3( 1.0, 0.93, 0.75 ) * a * 0.5, 1.0 );
          ${END}
        }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    const dust = new THREE.Points(dustGeo, this.dustMat);
    dust.renderOrder = 7;
    dust.frustumCulled = false;
    this.group.add(dust);
  }

  /** 점 크기를 화면 픽셀로 바꾸는 값 (화면 크기·해상도 배율·화각이 바뀌면 다시) */
  setViewport(drawHeight: number, camera: THREE.PerspectiveCamera) {
    this.dustMat.uniforms.uPx.value = drawHeight * 0.5 * camera.projectionMatrix.elements[5];
  }
}
