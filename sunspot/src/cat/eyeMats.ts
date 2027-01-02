import * as THREE from 'three';
import { CAT_LIGHT, G, softMat } from '../gfx/soft';

/*
 * 고양이 눈: 홍채(CAT_Eye) + 그 위를 덮는 투명하고 볼록한 각막(CAT_Cornea).
 *
 * 홍채: 방과 같은 부드러운 셰이딩에 '패럴랙스'를 더한다. 보는 각도만큼 홍채 텍스처를 밀어
 *   각막 아래 깊이 들어가 있는 것처럼 보이게 한다 (옆에서 보면 홍채가 안쪽으로 쑥 들어가 보이는 고양이 눈).
 *   동공은 텍스처가 아니라 계산으로 그린다 — material.userData.uPupil (0 슬릿 ~ 1 둥글게), src/cat/pupil.ts 가 조절.
 * 각막: 색은 없고 반사만 더한다(더하기 섞기). 창(해)·채움빛 반짝임 + 하늘/바닥 반사 + 카메라 기준 반짝임 하나.
 *   반짝임이 그림이 아니라 빛·시선을 따라 움직인다. 반투명 정렬 문제가 없고 휴대폰에서도 가볍다.
 */

/** 홍채 깊이 (UV 단위). 눈 UV 원판 반지름 0.23 = 눈알 둘레 70° ≈ 14.8mm → 0.028 ≈ 1.8mm */
const IRIS_DEPTH = 0.028;

const PARALLAX = /* glsl */ `
#ifdef USE_MAP
	vec2 eUv = vMapUv;
	{
		// 화면 미분으로 접평면(UV 축) 을 구해 시선을 그 위에 투영한다 (탄젠트 속성 없이)
		vec3 V = normalize( vViewPosition );
		vec3 N = normalize( vNormal );
		vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
		vec2 s0 = dFdx( vMapUv ), s1 = dFdy( vMapUv );
		vec3 q1p = cross( q1, N ), q0p = cross( N, q0 );
		vec3 T = q1p * s0.x + q0p * s1.x;
		vec3 B = q1p * s0.y + q0p * s1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float sc = det == 0.0 ? 0.0 : inversesqrt( det );
		vec2 vt = vec2( dot( V, T * sc ), dot( V, B * sc ) );
		float vz = max( dot( V, N ), 0.25 );
		eUv -= vt / vz * uIrisDepth;
	}
	// 동공: 텍스처에는 홍채만 있고, 동공은 여기서 그린다 (uPupil 0 = 가는 세로 슬릿, 1 = 거의 동그랗게)
	vec2 ec = vec2( vMapUv.x < 0.5 ? 0.25 : 0.75, 0.5 );
	vec2 d = eUv - ec;
	float hw = mix( PUPIL_W0, PUPIL_W1, uPupil );
	float hh = mix( PUPIL_H0, PUPIL_H1, uPupil );
	float pk = mix( 1.0, 2.0, smoothstep( 0.0, 0.85, uPupil ) ); // 1 = 위아래가 뾰족한 렌즈, 2 = 타원
	float rr = length( d );
	if ( rr > 1e-5 && rr < IRIS_FILL ) {
		// 홍채가 동공에 밀려난다: 지금 동공 경계 → 텍스처를 그릴 때의 동공 경계로 홍채 무늬를 다시 편다
		vec2 cs = d / rr;
		float rb = inversesqrt( cs.x * cs.x / ( hw * hw ) + cs.y * cs.y / ( hh * hh ) );
		float rb0 = inversesqrt( cs.x * cs.x / ( PUPIL_TEX_W * PUPIL_TEX_W ) + cs.y * cs.y / ( PUPIL_TEX_H * PUPIL_TEX_H ) );
		rb = min( rb, IRIS_SHOW * 0.95 );
		float t = saturate( ( rr - rb ) / ( IRIS_SHOW - rb ) );
		eUv = ec + cs * mix( rb0, IRIS_EDGE, t );
	}
	vec4 sampledDiffuseColor = texture2D( map, eUv );
	diffuseColor *= sampledDiffuseColor;
	float pf = pow( abs( d.x ) / hw, pk ) + pow( abs( d.y ) / hh, 2.0 ) - 1.0;
	float paa = fwidth( pf ) * 1.2 + 1e-4;
	float pm = 1.0 - smoothstep( - paa, paa, pf );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012, 0.010, 0.010 ), pm );
#endif
`;

/** 동공 모양 (눈 UV 단위. 눈 원판 가운데 = 동공 가운데, 홍채 반지름 ≈ 0.146) */
const PUPIL_DEFINES = {
  IRIS_R: '0.146',
  // 화면에 보일 홍채 반지름, 그 가장자리에서 읽을 그림의 자리, 가장자리 색을 이어 칠할 데까지. 홍채를 눈구멍만큼 넓힐 때 바꾼다
  IRIS_SHOW: 'IRIS_R',
  IRIS_EDGE: 'IRIS_R',
  IRIS_FILL: 'IRIS_SHOW',
  // 텍스처를 그릴 때의 동공(지금은 홍채로 채워 둠) — 홍채 무늬를 이 경계 기준으로 늘이고 줄인다
  PUPIL_TEX_W: '0.033',
  PUPIL_TEX_H: '0.083',
  // uPupil 0 / 1 일 때 반폭·반높이
  PUPIL_W0: '0.010',
  PUPIL_W1: '0.100',
  PUPIL_H0: '0.084',
  PUPIL_H1: '0.106',
};

export function irisMat(std: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  const m = softMat({ color: std.color, map: std.map, rim: 0.04, side: std.side });
  m.name = std.name;
  m.defines = { ...m.defines, EYE_PARALLAX: '', ...PUPIL_DEFINES };
  const uIrisDepth = { value: IRIS_DEPTH };
  const uPupil = { value: 0.3 };
  m.userData.uIrisDepth = uIrisDepth;
  m.userData.uPupil = uPupil;
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uIrisDepth = uIrisDepth;
    shader.uniforms.uPupil = uPupil;
    let f = shader.fragmentShader;
    f = f.replace('#include <common>', '#include <common>\nuniform float uIrisDepth, uPupil;');
    if (!f.includes('#include <map_fragment>')) throw new Error('iris: map_fragment not found');
    f = f.replace('#include <map_fragment>', PARALLAX);
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'soft-iris';
  return m;
}

const CORNEA_PARS = /* glsl */ `
${CAT_LIGHT}
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uFillDir, uFillCol;
`;

const CORNEA_OUT = /* glsl */ `
	vec3 N = normalize( vNormal );
	vec3 V = normalize( vViewPosition );
	float F = 0.04 + 0.96 * pow( 1.0 - saturate( dot( N, V ) ), 5.0 );
	vec3 Rv = reflect( - V, N );
	vec3 Rw = normalize( ( vec4( Rv, 0.0 ) * viewMatrix ).xyz );
	// 방 반사: 위는 하늘빛, 아래는 바닥빛 — 비스듬히 볼수록(프레넬) 진해진다
	vec3 env = mix( uGroundCol, uSkyCol, smoothstep( - 0.3, 0.6, Rw.y ) );
	vec3 col = env * F * 0.9;
	// 창(해) 반짝임: 또렷한 점 + 넓게 번진 창빛
	float sd = saturate( dot( Rw, uSunDir ) );
	col += uSunCol * ( 2.2 * pow( sd, 350.0 ) + 0.18 * pow( sd, 14.0 ) ) * ( 0.35 + F );
	col += uFillCol * 1.4 * pow( saturate( dot( Rw, uFillDir ) ), 220.0 );
	// 카메라 기준 반짝임 (보는 사람 왼쪽 위) — 어느 각도에서도 눈이 살아 보이게
	float cl = saturate( dot( Rv, normalize( vec3( - 0.35, 0.45, 1.0 ) ) ) );
	float sparkle = eyeLight( cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz );
	col += sparkle * ( vec3( 1.0 ) * smoothstep( 0.986, 0.993, cl ) + vec3( 0.12 ) * pow( cl, 60.0 ) );
	gl_FragColor = vec4( col, 1.0 );
`;

/** 각막: 반사만 더하는 투명 덮개 (스킨 메시를 그대로 쓰려고 Lambert 재질의 출력만 바꾼다) */
export function corneaMat(name = 'CAT_Cornea'): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uWeather: G.uWeather,
      uSunDir: G.uSunDir,
      uSunCol: G.uSunCol,
      uSkyCol: G.uSkyCol,
      uGroundCol: G.uGroundCol,
      uFillDir: G.uFillDir,
      uFillCol: G.uFillCol,
    });
    let f = shader.fragmentShader;
    f = f.replace('#include <common>', '#include <common>\n' + CORNEA_PARS);
    if (!f.includes('#include <opaque_fragment>')) throw new Error('cornea: opaque_fragment not found');
    f = f.replace('#include <opaque_fragment>', CORNEA_OUT);
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'cornea';
  return m;
}
