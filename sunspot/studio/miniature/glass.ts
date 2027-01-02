import * as T from 'three';

// 창유리 여섯 장. 옅은 푸른빛, 비스듬한 반사, 창틀 쪽의 두께감, 구석에 낀 성에로 유리가 있다는 것을 느끼게 한다.

/** 창살 사이의 칸: 왼쪽, 오른쪽 */
export const PANES=[[-1.697,-1.263],[-1.217,-.773],[-.727,-.225]] as const;
/** 아래, 위 */
export const ROWS=[[.109,.568],[.612,1.158]] as const;
/** 반사, 두께 빛, 성에의 진하기 */
const LOOK={sheen:.50,edge:.34,frost:.62,tint:.055};

// 눈밭과 집의 불빛이 유리 안팎에서 이어지도록 같은 색을 쓴다.
export const VIEW_COLOR=/* glsl */`
uniform vec3 weather;
vec3 viewColor(vec3 day,vec2 uv){
 float lightness=dot(day,vec3(.2126,.7152,.0722));
 vec3 overcast=vec3(.036,.059,.087)+lightness*vec3(.18,.25,.31);
 vec3 night=vec3(.002,.006,.022)+lightness*vec3(.018,.047,.107);
 vec2 house=abs(uv-vec2(.46,.435));
 float windows=(1.-smoothstep(.072,.093,house.x))*(1.-smoothstep(.01,.022,house.y))*smoothstep(.22,.85,day.r-day.b)*day.r*day.r*day.r;
 night+=vec3(1.32,.60,.17)*windows;
 return day*(1.-weather.x-weather.y)+overcast*weather.x+night*weather.y;
}
`;

type View={map:T.Texture;toPlane:T.Matrix4;size:T.Vector2;left:T.Vector3;right:T.Vector3};
export function windowGlass(weather=new T.Vector3(),view?:View){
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
  uniforms:{
   weather:{value:weather},uLook:{value:new T.Vector4(LOOK.sheen,LOOK.edge,LOOK.frost,LOOK.tint)},
   uView:{value:view?.map??null},uToPlane:{value:view?.toPlane??new T.Matrix4()},uViewSize:{value:view?.size??new T.Vector2(1,1)},
   uLeft:{value:view?.left??new T.Vector3()},uRight:{value:view?.right??new T.Vector3(1,0,0)},
  },
  vertexShader:`attribute vec2 size;attribute float pane;varying vec2 vAt,vSize;varying float vPane;varying vec3 vPos;
void main(){vAt=uv*size;vSize=size;vPane=pane;vPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,
  fragmentShader:`${VIEW_COLOR}
uniform vec4 uLook;varying vec2 vAt,vSize;varying float vPane;varying vec3 vPos;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
uniform sampler2D uView;
uniform mat4 uToPlane;
uniform vec2 uViewSize;
uniform vec3 uLeft,uRight;

// 유리에서 출발한 빛이 그림에 닿는 자리. 그림 아래로 넘어가면 이어 붙인 눈밭의 두 삼각형을 따른다.
vec2 viewUV(vec3 ray){
 vec3 o=(uToPlane*vec4(vPos,1.)).xyz,d=mat3(uToPlane)*ray;
 vec2 uv=.5+(o.xy+d.xy*(o.z/max(.001,-d.z)))/uViewSize;
 if(uv.y<0.){
  vec3 p=vPos+ray*((uLeft.y-vPos.y)/min(-.001,ray.y));
  float x=(p.x-uLeft.x)/(uRight.x-uLeft.x);
  float y=p.z<mix(-.8,uRight.z,x)?(p.z-mix(uLeft.z,uRight.z,x))/(-.8-uLeft.z):1.-(-.8-p.z)/(-.8-uRight.z);
  uv=vec2(x,y*.12);
 }
 return clamp(uv,0.,1.);
}
vec3 seed(vec2 cell){
 vec3 a=fract(cell.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.xxy+a.yzz)*a.zyx);
}
// 유리 위 거리는 mm. 한 점보다 작은 방울은 기울기와 함께 서서히 지운다.
vec4 bead(vec2 delta,float r,float skew,float px,float strength){
 vec2 p=delta/r;
 p.x=(p.x+skew*p.y)*(1.+.16*clamp(p.y,-1.,1.));
 p.y*=.94;
 float aa=.55*px/r;
 float mask=1.-smoothstep(1.-aa,1.+aa,length(p));
 return vec4(p,r,mask*strength*smoothstep(.48,1.65,2.*r/px));
}
vec4 stillDrops(vec2 p,mat2 turn,float span,vec2 radii,float px,bool fine){
 vec2 grid=turn*p/span,cell=floor(grid);
 vec3 k=seed(cell+floor(vPane*47.)+span);
 float r=mix(radii.x,radii.y,k.z*k.z);
 vec2 delta=((fract(grid)-.5)*span-(k.xy-.5)*(span-2.55*r))*turn;
 float phase=fract(weather.z*floor(105.+140.*k.y)/3600.+k.x);
 float life=fine?smoothstep(.0,.23,phase)*(1.-smoothstep(.75,1.,phase)):1.;
 return bead(delta,r,(k.x-.5)*.32,px,life*step(fine?.31:.53,h(cell+floor(vPane*19.))));
}
// 한 구간을 쉬었다가 내려간다. 지나간 길은 유리 좌표에 고정한다.
vec4 runningDrop(vec2 p,float px,out float wipe,out float thread){
 float lane=(p.x+.024*p.y)/74.;
 vec3 k=seed(vec2(floor(lane)+17.,floor(vPane*39.)+7.));
 float span=575.+420.*k.z;
 float phase=fract(weather.z*floor(148.+191.*k.x)/3600.+k.y);
 float stops=9.+floor(9.*k.z),s=phase*stops;
 float slide=(floor(s)+mix(fract(s),smoothstep(.32,.93,fract(s)),.95))/stops;
 float y=(fract(p.y/span+slide)-.06)*span;
 float x=(fract(lane)-.22-.56*k.y)*74.-3.1*sin(p.y*.042+k.x*30.)-1.2*sin(p.y*.097+k.y*21.);
 float r=4.+2.5*k.x,live=step(.28,k.z);
 float tail=live*smoothstep(-r,0.,y)*(1.-smoothstep(22.,225.+95.*k.y,y));
 wipe=tail*(1.-smoothstep(.38*r,1.35*r+px,abs(x)));
 thread=tail*(1.-smoothstep(.0,1.6+px,abs(x)))*min(1.,1.8/px)*clamp(x,-1.,1.);
 vec4 head=bead(vec2(x,y),r,.04,px,live);
 float row=p.y/19.;
 vec3 b=seed(vec2(floor(lane)+k.x,floor(row)));
 vec4 drip=bead(vec2(x+3.*(b.x-.5),(fract(row)-.24-.52*b.y)*19.),.7+1.35*b.z,.08,px,tail*step(.45,b.z));
 return head.w>drip.w?head:drip;
}
float streaks(vec2 p,float rate,float slant){
 vec2 a=vec2(p.x-slant*p.y,p.y);
 a.y+=weather.z*rate+h(vec2(floor(a.x),rate))*13.;
 float k=h(vec2(floor(a.x),mod(floor(a.y),48.)));
 vec2 d=abs(fract(a)-vec2(.18+.64*k,.5));
 return (1.-smoothstep(.0,.087,d.x))*(1.-smoothstep(.0,.24,d.y))*step(.56,k);
}
vec3 rain(vec3 eye,float e){
 vec2 p=vAt*1000.,width=fwidth(p);
 float px=max(width.x,width.y),wipe,thread;
 vec4 small=stillDrops(p,mat2(.96,.28,-.28,.96),8.7,vec2(.5,1.5),px,true);
 vec4 mid=stillDrops(p,mat2(.8,-.6,.6,.8),23.5,vec2(2.,4.),px,false);
 vec4 run=runningDrop(p,px,wipe,thread);
 vec4 drop=mid.w>small.w?mid:small;
 drop.w*=1.-wipe;
 if(run.w>drop.w)drop=run;

 // 김이 닦인 곳은 원래 해상도로 읽는다. 먼 비는 물방울 뒤에 놓는다.
 float mist=.21+.39*exp(-e/.047)+.27*(1.-smoothstep(.0,.22,vAt.y))+.13*n(vAt*12.+vPane);
 mist*=1.-max(wipe,run.w);
 vec2 uv=viewUV(eye),texel=uv*vec2(textureSize(uView,0));
 float lod=log2(max(1.,max(length(dFdx(texel)),length(dFdy(texel)))));
 // 물길의 양쪽은 반대로 휜다. 흐림은 휘기 전의 시야로 정한다.
 uv.x-=.024*thread;
 vec3 sky=viewColor(textureLod(uView,uv,max(lod,5.4*sqrt(mist))).rgb,uv);
 sky=mix(sky,vec3(.43,.53,.62),.16*mist);
 vec2 farAt=eye.xy/max(.1,-eye.z);
 float farRain=streaks((vPos.xy+farAt*.88)*vec2(87.,11.),4.8,1.16);
 float nearRain=streaks((vPos.xy+farAt*.28)*vec2(55.,7.),7.2,1.39);
 sky+=vec3(.75,.87,1.)*(.027*farRain+.045*nearRain);
 sky+=vec3(.028,.041,.052)*abs(thread);

 // 볼록한 물방울의 반대편을 보며, 작아진 풍경은 밉맵으로 거른다.
 if(drop.w>0.){
  vec3 water=refract(eye,vec3(0.,0.,1.),.75);
  vec3 normal=normalize(vec3(drop.xy*(.84+.24*min(1.,dot(drop.xy,drop.xy))),-1.));
  // 물에서 나올 때 전반사에 가까워지면 마지막으로 보이는 풍경이 어두워진다.
  float facing=dot(water,normal),k=1.-(16./9.)*(1.-facing*facing);
  vec3 ray=water*(4./3.)-normal*(facing*(4./3.)-sqrt(max(0.,k)));
  vec2 bent=viewUV(ray);
  float level=clamp(log2(42.*px/drop.z),1.,5.6);
  vec3 lens=viewColor(textureLod(uView,bent,level).rgb,bent);
  lens*=.38+.62*smoothstep(.48,.83,facing);
  float spot=1.-smoothstep(.04,.31,length(drop.xy-vec2(-.26,.39)));
  lens+=vec3(.23,.26,.27)*spot;
  sky=mix(sky,lens,drop.w);
 }
 return sky;
}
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
 b*=1.-weather.x*.75-weather.y*.90;f*=1.-weather.x*.92-weather.y*.83;c*=1.-weather.x*.55-weather.y*.82;a*=1.-weather.y*.9;
 float all=1.-(1.-a)*(1.-b)*(1.-c)*(1.-f);
 vec3 ink=(pale*a+warm*b+vec3(.62,.86,.86)*c+white*f)/(a+b+c+f);
 if(weather.x>.001){
  gl_FragColor=vec4(rain(eye,e),1.);
  #include <tonemapping_fragment>
  float wet=weather.x*smoothstep(0.,.006,e)*(1.-all);
  ink=(ink*all+gl_FragColor.rgb*wet)/(all+wet);
  all+=wet;
 }
 gl_FragColor=vec4(ink,all);
 #include <colorspace_fragment>
}`,
 });
 const glass=new T.Mesh(g,m);glass.name='Glass';glass.castShadow=glass.receiveShadow=false;
 return glass;
}
