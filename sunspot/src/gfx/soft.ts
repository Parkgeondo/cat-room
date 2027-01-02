import * as THREE from 'three';

/*
 * 방 전체가 함께 쓰는 '부드러운 장난감' 셰이딩.
 *
 * MeshLambertMaterial 의 조명 계산을 통째로 바꿔 끼운다 (뼈대·그림자 지도·텍스처는 three 것을 그대로 씀).
 *   빛 = 하늘/바닥 색 환경광 + 카메라 쪽 채움빛 + 창에서 오는 넓은 빛(그림자) + 창살 모양 햇빛 조각 + 테두리빛
 * 햇빛 조각은 텍스처 없이 계산한다: 픽셀에서 해 쪽으로 쏜 직선이 뒷벽의 창 유리를 지나는지.
 * 바닥 판자·러그 무늬·가구 밑 그늘도 계산으로 그려 텍스처 메모리가 들지 않는다.
 *
 * 휴대폰 기준: 화면 전체 후처리 없음, 그림자 지도 1장(5번 읽기), 픽셀당 텍스처 읽기는 고양이 색 1번뿐.
 */

export const isMobile =
  typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600);

export const QUALITY = {
  /** 화면 해상도 배율 상한 (느리면 main.ts 가 더 낮춘다) */
  maxPixelRatio: isMobile ? 1.5 : 2,
  minPixelRatio: 1,
  shadowMapSize: isMobile ? 1024 : 2048,
  dust: isMobile ? 24 : 56,
};

/** 해 방향 (픽셀 → 해). 뒷벽 창에서 방 안쪽·오른쪽 아래로 비춘다 */
export const SUN_DIR = new THREE.Vector3(-0.36, 0.66, -0.66).normalize();
/** 뒷벽 창 유리: 가운데 (x, y), 반폭·반높이, 창살 반폭 (m) */
export const WINDOW = { x: -0.6, y: 1.3, hw: 0.5, hh: 0.4, bar: 0.03 };

const rgb = (r: number, g: number, b: number, k = 1) => new THREE.Color(r * k, g * k, b * k);

/** 모든 재질이 함께 쓰는 값 */
export const G = {
  uSunDir: { value: SUN_DIR },
  uSunCol: { value: rgb(1.0, 0.74, 0.4, 0.95) }, // 햇빛 조각 (따뜻한 노랑)
  uKeyCol: { value: rgb(1.0, 0.93, 0.82, 0.34) }, // 창에서 오는 넓은 빛
  uSkyCol: { value: rgb(0.96, 0.95, 1.0, 0.56) }, // 위에서 오는 환경광
  uGroundCol: { value: rgb(1.0, 0.82, 0.72, 0.4) }, // 바닥에서 튀어 오르는 빛 (그늘이 따뜻해진다)
  uFillDir: { value: new THREE.Vector3(0.25, 0.55, 0.8).normalize() },
  uFillCol: { value: rgb(1.0, 0.95, 0.92, 0.36) },
  uRimCol: { value: rgb(1.0, 0.9, 0.78) },
  uWin: { value: new THREE.Vector4(WINDOW.x, WINDOW.y, WINDOW.hw, WINDOW.hh) },
  uBar: { value: WINDOW.bar },
  /** 방: minX, minZ, maxX, maxZ */
  uRoom: { value: new THREE.Vector4(-2, -1.5, 2, 1.5) },
  /** 러그: 가운데 x, z, 반지름 */
  uRug: { value: new THREE.Vector3(0, 0, 1) },
  /** 가구 바닥 자리 (minX, minZ, maxX, maxZ) 와 그늘 반지름 — 바닥에 가구 밑 그늘을 그린다 */
  uBox: { value: [] as THREE.Vector4[] },
  uBoxR: { value: [] as number[] },
  /** 방 밖 배경색 — 바닥 앞쪽 끝이 이 색으로 스며든다 */
  uBgCol: { value: new THREE.Color(0x2b2429) },
  uTime: { value: 0 },
  uWeather: { value: new THREE.Vector3() },
  /** 방의 주변 빛 (구면 조화 9개, 코사인을 적용하고 π 로 나눈 값). studio/miniature/env.hdr 에서 계산 */
  uSH: { value: [
    [1.4891, 1.1232, 0.8862], [-0.1559, 0.0005, 0.1512], [-0.1016, -0.0059, 0.1094], [0.0721, -0.0151, -0.0307], [-0.0746, -0.0281, -0.0083],
    [-0.0895, -0.0284, 0.0061], [0.0384, 0.0143, -0.0034], [0.0265, 0.0329, 0.0234], [-0.0028, -0.0172, -0.0067],
  ].map((v) => new THREE.Vector3(...v)) },
};

export function setGroundBoxes(boxes: { min: number[]; max: number[] }[]) {
  G.uBox.value = boxes.map((b) => new THREE.Vector4(b.min[0], b.min[2], b.max[0], b.max[2]));
  G.uBoxR.value = boxes.map((b) => THREE.MathUtils.clamp(0.05 + b.max[1] * 0.25, 0.07, 0.22));
}

export type SoftFeature = 'floor' | 'ground' | 'wall' | 'contact' | 'rug' | 'grain';

export interface SoftOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  /** 테두리빛 세기 (털·천: 0.3 안팎, 딱딱한 것: 0.1, 바닥·벽: 0) */
  rim?: number;
  features?: SoftFeature[];
  side?: THREE.Side;
}

export const ROOM_LIGHT = /* glsl */ `
vec3 roomLight(vec3 p,vec3 weather){
 vec3 d=p-vec3(.635,.33,-.31);
 float lamp=1./(1.+5.*dot(d,d));
 return 1.+weather.x*(vec3(.39,.60,.84)-1.)+weather.y*(vec3(.065,.12,.24)+vec3(1.05,.49,.12)*lamp-1.);
}
`;

// 어두운 곳에서도 얼굴 무늬와 눈빛은 남긴다.
export const CAT_LIGHT = /* glsl */ `
${ROOM_LIGHT}
uniform vec3 uWeather;
vec3 catLight(vec3 p){
 if(uWeather.x==0.&&uWeather.y==0.)return vec3(1.);
 const float strength=.8;
 return max(vec3(.2),mix(vec3(1.),roomLight(p,uWeather),strength));
}
float eyeLight(vec3 p){
 return max(.5,1.+dot(catLight(p)-1.,vec3(.2126,.7152,.0722)));
}
`;

const PARS = /* glsl */ `
${CAT_LIGHT}
varying vec3 vWPos;
uniform vec3 uSunDir, uSunCol, uKeyCol, uSkyCol, uGroundCol, uFillDir, uFillCol, uRimCol;
uniform vec4 uWin, uRoom;
uniform vec3 uRug, uBgCol;
uniform float uBar, uRim;
#ifdef F_GROUND
uniform vec4 uBox[ NB ];
uniform float uBoxR[ NB ];
#endif

float h21( vec2 p ) {
	p = fract( p * vec2( 123.34, 456.21 ) );
	p += dot( p, p + 45.32 );
	return fract( p.x * p.y );
}
float vnoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( h21( i ), h21( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h21( i + vec2( 0.0, 1.0 ) ), h21( i + 1.0 ), f.x ), f.y );
}
// 이 점에서 해 쪽으로 간 직선이 뒷벽 창 유리(창살 제외)를 지나면 1. 멀수록 가장자리가 번진다
float windowCookie( vec3 p ) {
	float t = max( ( uRoom.y - p.z ) / uSunDir.z, 0.0 );
	vec2 h = p.xy + uSunDir.xy * t - uWin.xy;
	float soft = 0.008 + 0.014 * t;
	vec2 d = uWin.zw - abs( h );
	float m = smoothstep( 0.0, soft, d.x ) * smoothstep( 0.0, soft, d.y );
	vec2 b = smoothstep( uBar - soft * 0.5, uBar + soft * 0.5, abs( h ) );
	return m * b.x * b.y;
}
`;

const SHADE = /* glsl */ `
	vec3 sN = normalize( normal );
	vec3 wN = normalize( ( vec4( sN, 0.0 ) * viewMatrix ).xyz );
	vec3 alb = diffuseColor.rgb;
	float ao = 1.0;

	#ifdef F_FLOOR
	{
		// 나무 판자: 폭 22cm, 길이 1.1m, 줄마다 어긋나게. 판자마다 밝기가 조금 다르고 틈은 어둡게, 틈 옆은 살짝 밝게
		vec2 p = vWPos.xz;
		const float PW = 0.22;
		const float PL = 1.1;
		float row = floor( p.x / PW );
		float zi = ( p.y + h21( vec2( row, 7.0 ) ) * PL ) / PL;
		float idx = floor( zi );
		float aw = max( fwidth( p.x ), fwidth( p.y ) );
		float near = clamp( 0.004 / aw, 0.0, 1.0 );
		alb *= 0.91 + 0.18 * h21( vec2( row, idx ) );
		float e = min( ( 0.5 - abs( fract( p.x / PW ) - 0.5 ) ) * PW, ( 0.5 - abs( fract( zi ) - 0.5 ) ) * PL );
		float groove = 1.0 - smoothstep( 0.003, 0.003 + aw * 1.5, e );
		float bevel = smoothstep( 0.004, 0.011, e ) * ( 1.0 - smoothstep( 0.011, 0.03, e ) );
		float grain = vnoise( vec2( p.x * 90.0, p.y * 4.0 + row * 13.0 ) );
		alb *= 1.0 + ( grain - 0.5 ) * 0.07 * near + bevel * 0.05;
		alb *= mix( 1.0, 0.66, groove * mix( 0.45, 1.0, near ) );
	}
	#endif

	#ifdef F_RUG
	{
		float rr = length( vWPos.xz - uRug.xy ) / uRug.z;
		float aw = fwidth( rr );
		alb = mix( alb, mix( alb, vec3( 1.0 ), 0.34 ), smoothstep( 0.86, 0.86 + aw * 1.5, rr ) );
		alb *= 1.0 - 0.13 * ( 1.0 - smoothstep( 0.0, 0.006 + aw, abs( rr - 0.86 ) ) );
		alb *= 0.975 + 0.05 * vnoise( vWPos.xz * 240.0 ) * clamp( 0.002 / ( aw * uRug.z ), 0.0, 1.0 );
	}
	#endif

	#ifdef F_GRAIN
	{
		// 나뭇결: 윗면은 z 를 따라, 옆면은 가로로 흐르는 옅은 줄
		float up = step( 0.5, abs( wN.y ) );
		float across = mix( vWPos.y, vWPos.z, up );
		float along = vWPos.x + vWPos.z * ( 1.0 - up );
		alb *= 0.972 + 0.056 * vnoise( vec2( across * 42.0, along * 2.5 ) );
	}
	#endif

	#ifdef F_GROUND
	{
		// 가구 밑·벽 밑 그늘 (바닥에 닿는 곳이 어두워진다)
		vec2 p = vWPos.xz;
		for ( int i = 0; i < NB; i ++ ) {
			vec4 b = uBox[ i ];
			vec2 q = abs( p - ( b.xy + b.zw ) * 0.5 ) - ( b.zw - b.xy ) * 0.5;
			float k = 1.0 - saturate( length( max( q, 0.0 ) ) / uBoxR[ i ] );
			ao *= 1.0 - 0.38 * k * k;
		}
		float k = 1.0 - saturate( min( min( p.x - uRoom.x, uRoom.z - p.x ), p.y - uRoom.y ) / 0.32 );
		ao *= 1.0 - 0.2 * k * k;
	}
	#endif

	#ifdef F_WALL
	{
		// 벽: 바닥·옆 벽과 만나는 구석이 어둡고, 위로 갈수록 조금 밝다
		vec3 an = abs( wN ) * 9.0;
		float d = vWPos.y + an.y;
		d = min( d, min( vWPos.x - uRoom.x, uRoom.z - vWPos.x ) + an.x );
		d = min( d, vWPos.z - uRoom.y + an.z );
		float k = 1.0 - saturate( d / 0.5 );
		ao *= 1.0 - 0.2 * k * k;
		alb *= 0.965 + 0.05 * saturate( vWPos.y / 2.4 );
	}
	#endif

	#ifdef F_CONTACT
	{
		float k = 1.0 - saturate( vWPos.y / 0.12 );
		ao *= 1.0 - 0.24 * k * k * ( 1.0 - abs( wN.y ) );
	}
	#endif

	float shadow = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		DirectionalLightShadow dls = directionalLightShadows[ 0 ];
		if ( receiveShadow ) shadow = getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] );
	#endif

	float lit = smoothstep( -0.1, 0.55, dot( wN, uSunDir ) ) * shadow;
	vec3 Lt = mix( uGroundCol, uSkyCol, wN.y * 0.5 + 0.5 );
	float fl = dot( wN, uFillDir ) * 0.5 + 0.5;
	Lt += uFillCol * fl * fl + uKeyCol * lit;
	Lt *= ao;
	Lt += uSunCol * ( windowCookie( vWPos ) * lit );
	vec3 rimCol = uRimCol;
	vec3 col = alb * Lt;

	float rim = 1.0 - saturate( dot( sN, normalize( vViewPosition ) ) );
	col += rimCol * ( uRim * rim * rim * rim * ( 0.4 + 0.6 * lit ) );

	vec3 outgoingLight = col + totalEmissiveRadiance;
`;

const FLOOR_FADE = /* glsl */ `
#ifdef F_FLOOR
	gl_FragColor.rgb = mix( gl_FragColor.rgb, uBgCol, smoothstep( uRoom.w + 0.25, uRoom.w + 1.45, vWPos.z ) );
#endif
`;

function swap(src: string, from: string, to: string): string {
  if (!src.includes(from)) throw new Error(`soft shading: shader chunk not found: ${from}`);
  return src.replace(from, to);
}

/** 부드러운 셰이딩 재질. three 의 MeshLambertMaterial 이라 스킨 메시·그림자·투명도 설정이 그대로 통한다 */
export function softMat(o: SoftOptions = {}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: o.color ?? 0xffffff, map: o.map ?? null, side: o.side ?? THREE.FrontSide });
  const feats = o.features ?? [];
  const defines: Record<string, string | number> = {};
  for (const f of feats) defines[`F_${f.toUpperCase()}`] = '';
  if (feats.includes('ground')) defines.NB = Math.max(1, G.uBox.value.length);
  mat.defines = defines;
  const uRim = { value: o.rim ?? 0.1 };
  mat.userData.uRim = uRim;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, G, { uRim });
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', '#include <common>\nvarying vec3 vWPos;');
    v = swap(v, '#include <project_vertex>', '#include <project_vertex>\n\tvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', '#include <common>\n' + PARS);
    for (const chunk of ['lights_lambert_fragment', 'lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end']) {
      f = swap(f, `#include <${chunk}>`, '');
    }
    f = swap(f, 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', SHADE);
    // 바닥은 방 앞(열린 쪽)으로 더 이어지다 배경색으로 사라진다 (톤 매핑 뒤에 섞어야 배경과 색이 맞는다)
    f = swap(f, '#include <tonemapping_fragment>', '#include <tonemapping_fragment>\n' + FLOOR_FADE);
    shader.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'soft';
  return mat;
}
