/** 고를 수 있는 털. 차례가 셰이더의 uCoat 값이다 */
export const COATS=[
 {id:'cheese',name:'치즈'},
 {id:'mackerel',name:'고등어'},
 {id:'tuxedo',name:'턱시도'},
 {id:'sphynx',name:'생닭'},
 {id:'calico',name:'삼색이'},
 {id:'tortie',name:'카오스'},
 {id:'siamese',name:'샴'},
 {id:'silver',name:'실버'}
] as const;
export type Coat=typeof COATS[number]['id'];
/** 고를 수 있는 체형 */
export const BUILDS=[{id:'slim',name:'날씬'},{id:'plain',name:'보통'},{id:'plump',name:'통통'}] as const;
export type Build=typeof BUILDS[number]['id'];
export type Look={coat:Coat,build:Build};

export const lookKey='sunspot:look:v1';
/** 적어 둔 겉모습을 읽는다. 모르는 값이면 처음 모습으로 돌린다 */
export function parse(s:string|null):Look{
 const [c,b]=(s??'').split(',');
 return {coat:COATS.find(x=>x.id===c)?.id??'cheese',build:BUILDS.find(x=>x.id===b)?.id??'plain'}
}
export const write=({coat,build}:Look)=>coat+','+build;

/** 머리, 볼살, 눈, 귀, 살집의 정도. 생닭은 털이 없어 볼이 홀쭉하고 귀가 크다 */
export function frame({coat,build}:Look):number[]{
 const [flesh,cheek]={slim:[-.55,-.7],plain:[0,0],plump:[1,1.2]}[build],bare=coat==='sphynx';
 return [bare?-.25:0,cheek-(bare?.6:0),bare?.25:0,bare?1:0,flesh-(bare?.18:0)]
}

/** 눈동자 빛깔에 곱하는 값 */
export const IRIS:Record<Coat,[number,number,number]>={cheese:[1,1,1],mackerel:[1.02,1.06,.72],tuxedo:[1.35,1.08,.42],sphynx:[.55,1.05,2.6],calico:[1.22,1.02,.62],tortie:[1.42,1.0,.36],siamese:[.34,.72,3.1],silver:[.86,1.12,.86]};
