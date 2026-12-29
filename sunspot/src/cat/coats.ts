import * as T from 'three';
import {take} from '../pack';
import type {Coat} from './looks';
/**
 * 털 그림. 치즈는 모델에 든 그림을 쓰고, 나머지는 같은 자리에 맞춰 구운 그림(studio/linden/pelts)을 골랐을 때 꺼낸다.
 * 그림을 만든 방법은 studio/linden/pelts/README.md 에 있다.
 */
const kept=new Map<Coat,Promise<T.Texture>>(),users=new Map<T.Texture,number>();
export function pelt(coat:Coat):Promise<T.Texture|null>{
 if(coat==='cheese')return Promise.resolve(null);
 let p=kept.get(coat);
 if(!p){
  p=(async()=>{
   const text=take('pelt-'+coat);if(!text)throw Error('털 그림이 없습니다: '+coat);
   const image=new Image();image.src='data:image/webp;base64,'+text;await image.decode();
   const map=new T.Texture(image);map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4;map.needsUpdate=true;return map;
  })();
  kept.set(coat,p);
 }
 return p;
}
/** 입은 그림을 세어, 아무도 입지 않은 그림은 그래픽 메모리에서 내린다 (다시 입으면 저절로 올라간다) */
export function hold(map:T.Texture|null,by:1|-1){if(!map)return;const n=(users.get(map)??0)+by;users.set(map,n);if(n<=0)map.dispose()}

/** 치즈의 옆구리에 더하는 줄무늬. p 는 모델이 처음 빚어진 자리(mm)다. 등은 높이 305, 배는 135, 몸통은 앞뒤로 -140~140 이다 */
export const COAT_GLSL=`
   float fHash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
   float fNoise(vec3 x){
    vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
    return mix(mix(mix(fHash(i),fHash(i+vec3(1,0,0)),f.x),mix(fHash(i+vec3(0,1,0)),fHash(i+vec3(1,1,0)),f.x),f.y),
     mix(mix(fHash(i+vec3(0,0,1)),fHash(i+vec3(1,0,1)),f.x),mix(fHash(i+vec3(0,1,1)),fHash(i+vec3(1,1,1)),f.x),f.y),f.z);
   }
   // 가는 세로줄. 굵기가 다르고, 배 쪽에서 끊기고, 사이에 옅은 줄이 하나씩 더 있다
   float ribBars(vec3 p,float w1,float w2,float tuft,float tail,float skull){
    float side=abs(p.x),phase=(p.z+34.*(w1-.5)+11.*(w2-.5)+.17*(p.y-210.))*.262,row=floor(phase/6.28318+.25);
    float low=1.-smoothstep(190.,250.,p.y),gap=fNoise(vec3(row*5.31,p.y*.05,side*.02+row)),thr=.18+.55*(fHash(vec3(row,3.,7.))-.4)+.25*low;
    float rib=smoothstep(thr,thr+.42,sin(phase)+.55*(tuft-.5))*mix(1.,smoothstep(.24,.44,gap),.35+.65*low);
    float thin=.42*smoothstep(.80,.99,-sin(phase)+.25*(tuft-.5))*smoothstep(.45,.65,gap);
    float zone=smoothstep(118.,150.,p.y)*(1.-smoothstep(112.,140.,p.z))*(1.-tail)*mix(1.,smoothstep(16.,40.,side),1.-smoothstep(165.,200.,p.y));
    float spine=(1.-smoothstep(4.,11.,side+7.*(w2-.5)+4.*(tuft-.5)))*smoothstep(262.,284.,p.y)*(1.-skull)*(1.-tail);
    return max(max(rib*.88,thin)*zone,spine);
   }
`;
