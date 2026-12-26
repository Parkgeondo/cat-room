import * as T from 'three';

// 창유리 여섯 장. 옅은 푸른빛, 비스듬한 반사, 창틀 쪽의 두께감, 구석에 낀 성에로 유리가 있다는 것을 느끼게 한다.

/** 창살 사이의 칸: 왼쪽, 오른쪽 */
export const PANES=[[-1.697,-1.263],[-1.217,-.773],[-.727,-.225]] as const;
/** 아래, 위 */
export const ROWS=[[.109,.568],[.612,1.158]] as const;
/** 반사, 두께 빛, 성에의 진하기 */
const LOOK={sheen:.50,edge:.34,frost:.62,tint:.055};

export function windowGlass(){
 const P:number[]=[],U:number[]=[],S:number[]=[],K:number[]=[],I:number[]=[];
 PANES.forEach(([x0,x1],i)=>ROWS.forEach(([y0,y1],j)=>{
  const n=P.length/3;
  for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){P.push(x0+(x1-x0)*u,y0+(y1-y0)*v,-.642);U.push(u,v);S.push(x1-x0,y1-y0);K.push(((i*2+j)*.618)%1)}
  I.push(n,n+1,n+2,n+2,n+1,n+3);
 }));
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));
 g.setAttribute('size',new T.Float32BufferAttribute(S,2));g.setAttribute('pane',new T.Float32BufferAttribute(K,1));g.setIndex(I);
 const m=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{uLook:{value:new T.Vector4(LOOK.sheen,LOOK.edge,LOOK.frost,LOOK.tint)}},
  vertexShader:`attribute vec2 size;attribute float pane;varying vec2 vAt,vSize;varying float vPane;varying vec3 vPos;
void main(){vAt=uv*size;vSize=size;vPane=pane;vPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,
  fragmentShader:`uniform vec4 uLook;varying vec2 vAt,vSize;varying float vPane;varying vec3 vPos;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec3 eye=normalize(vPos-cameraPosition);
 // 손으로 편 유리라 칸마다 조금씩 다르게 기울고 물결친다
 vec2 wave=(vec2(n(vAt*7.+vPane*31.),n(vAt*6.-vPane*17.))-.5)*.10+(vec2(h(vec2(vPane,1.)),h(vec2(vPane,2.)))-.5)*.16;
 vec3 away=reflect(eye,normalize(vec3(wave,1.)));
 // 방 안의 밝은 벽과 등이 비친, 비스듬한 띠. 화면을 돌리면 따라 움직인다
 float s=(vAt.x*.86-vAt.y*.52)*3.1+away.x*2.2-away.y*1.4+vPane*2.7,band=fract(s*.42);
 float sheen=smoothstep(.10,.22,band)*(1.-smoothstep(.36,.52,band))+.55*smoothstep(.58,.62,band)*(1.-smoothstep(.66,.70,band));
 sheen*=.55+.45*smoothstep(0.,vSize.y,vAt.y);
 float glance=.35+.65*pow(1.-abs(eye.z),2.);
 vec2 d=min(vAt,vSize-vAt);float e=min(d.x,d.y);
 // 창틀 가까이에서 보이는 유리의 두께
 float edge=.55*exp(-e/.012)+(1.-smoothstep(.0,.0035,abs(e-.011)))*.45;
 // 아래 구석부터 자란 성에
 vec2 q=vAt+(vec2(n(vAt*38.),n(vAt*38.+9.))-.5)*.030;
 float corner=length(vec2(min(q.x,vSize.x-q.x),q.y*1.15)),grow=.085+.05*n(vec2(vAt.x*9.,vPane*40.));
 float fern=n(vAt*vec2(120.,60.)+q*260.)*.55+n(vAt*300.)*.45,ice=1.-smoothstep(grow*.15,grow,corner);
 float frost=ice*(.35+.65*smoothstep(.30,.72,fern+ice*.25));
 vec3 pale=vec3(.80,.93,.95),warm=vec3(1.,.95,.86),white=vec3(.93,.97,1.);
 float a=uLook.w,b=uLook.x*sheen*glance,c=uLook.y*edge,f=uLook.z*frost;
 float all=1.-(1.-a)*(1.-b)*(1.-c)*(1.-f);
 gl_FragColor=vec4((pale*a+warm*b+vec3(.62,.86,.86)*c+white*f)/(a+b+c+f),all);
 #include <colorspace_fragment>
}`,
 });
 const glass=new T.Mesh(g,m);glass.name='Glass';glass.castShadow=glass.receiveShadow=false;
 return glass;
}
