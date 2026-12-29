/**
 * 털 무늬를 칠하는 셰이더 조각. hodu.ts 의 fur 가 넣고 uCoat 로 고른다 (번호는 looks.ts 의 COATS 차례).
 * p 는 모델이 처음 빚어진 자리(mm)다. 등은 높이 305, 배는 135, 몸통은 앞뒤로 -140~140, 머리는 앞쪽 150 부터, 꼬리는 -160 뒤다.
 *
 * 실제 고양이에게서 가져온 것
 * - 줄무늬 사이의 털은 한 올이 짙고 옅은 띠로 나뉘고(아구티), 줄무늬 자리의 털은 끝까지 한 색이다 → tick
 * - 고등어 줄은 등줄기에서 갈라져 내려오며 배 쪽에서 끊긴다. 소용돌이는 옆구리의 과녁과 어깨의 나비 무늬를 넓은 띠가 두른다
 * - 흰 털이 많으면 얼룩이 크고 또렷하고(삼색이), 없으면 두 색이 잘게 섞인다(카오스). 주황 털에는 늘 줄무늬가 있다
 * - 샴은 몸에서 차가운 곳(얼굴, 귀, 발, 꼬리)만 짙다
 */
export const COAT_GLSL=`
   float fHash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
   float fNoise(vec3 x){
    vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
    return mix(mix(mix(fHash(i),fHash(i+vec3(1,0,0)),f.x),mix(fHash(i+vec3(0,1,0)),fHash(i+vec3(1,1,0)),f.x),f.y),
     mix(mix(fHash(i+vec3(0,0,1)),fHash(i+vec3(1,0,1)),f.x),mix(fHash(i+vec3(0,1,1)),fHash(i+vec3(1,1,1)),f.x),f.y),f.z);
   }
   float blob(vec3 p,vec3 c,vec3 r){return 1.-length((p-c)/r);}
   // 털빛마다 정하는 것. tick 은 털끝에 곱하는 색과 띠의 세기, root 는 털뿌리에 곱하는 값
   struct Fur{vec3 alb;vec4 tick;float root;};
   // 이마의 M, 뺨으로 흐르는 줄, 눈꼬리의 줄
   float faceBars(vec3 p,float drift,float tuft,float eye){
    float side=abs(p.x),open=1.+.022*max(0.,p.y-338.)+.007*max(0.,232.-p.z);
    float brow=smoothstep(.15,.8,cos(side/open*.72+.9)+.35*(tuft-.5))*smoothstep(334.,346.,p.y)*(1.-smoothstep(17.,23.,side/open));
    float cheek=smoothstep(.25,.85,sin((p.y-.30*(p.z-230.)+3.*drift)*.40)+.4*(tuft-.5))*smoothstep(29.,38.,side)*(1.-smoothstep(334.,342.,p.y))*smoothstep(268.,284.,p.y);
    float tear=p.y-(329.+.10*(side-37.)-.010*(side-37.)*(side-37.));
    tear=(1.-smoothstep(.4,1.9+.03*max(0.,side-37.),abs(tear+1.2*drift+1.4*(tuft-.5))))*smoothstep(36.,40.,side)*(1.-smoothstep(54.,64.,side))*smoothstep(200.,215.,p.z);
    return max(max(brow*.95,cheek*.8),tear*.76)*smoothstep(.6,2.4,eye);
   }
   // 다리의 고리, 꼬리의 고리와 짙은 끝, 목걸이
   float limbBars(vec3 p,float w1,float w2,float tuft,float tail,float skull,float broad){
    float side=abs(p.x),k=mix(.30,.215,broad),thr=.25-.25*broad;
    float ring=smoothstep(thr,thr+.45,sin((p.y+10.*(w2-.5)+.10*p.z)*k)+.5*(tuft-.5))*(1.-smoothstep(120.,150.,p.y))*smoothstep(22.,42.,p.y)*(1.-tail);
    float loop=smoothstep(thr-.2,thr+.3,sin((p.z+8.*(w2-.5))*mix(.21,.165,broad))+.5*(tuft-.5))*tail;
    float tip=1.-smoothstep(-372.,-354.,p.z+8.*(tuft-.5));
    float t=(p.z-120.)*.8+(p.y-255.)*.45+16.*(w1-.5);
    float lace=smoothstep(.35,.8,sin(t*.24+.6)+.5*(tuft-.5))*smoothstep(108.,128.,p.z)*(1.-skull)*smoothstep(14.,30.,side)*smoothstep(165.,195.,p.y);
    return max(max(ring*.82,lace*.75),max(loop*.92,tip));
   }
   // 고등어의 가는 세로줄. 굵기가 다르고, 배 쪽에서 끊기고, 사이에 옅은 줄이 하나씩 더 있다
   float ribBars(vec3 p,float w1,float w2,float tuft,float tail,float skull){
    float side=abs(p.x),phase=(p.z+34.*(w1-.5)+11.*(w2-.5)+.17*(p.y-210.))*.262,row=floor(phase/6.28318+.25);
    float low=1.-smoothstep(190.,250.,p.y),gap=fNoise(vec3(row*5.31,p.y*.05,side*.02+row)),thr=.18+.55*(fHash(vec3(row,3.,7.))-.4)+.25*low;
    float rib=smoothstep(thr,thr+.42,sin(phase)+.55*(tuft-.5))*mix(1.,smoothstep(.24,.44,gap),.35+.65*low);
    float thin=.42*smoothstep(.80,.99,-sin(phase)+.25*(tuft-.5))*smoothstep(.45,.65,gap);
    float zone=smoothstep(118.,150.,p.y)*(1.-smoothstep(112.,140.,p.z))*(1.-tail)*mix(1.,smoothstep(16.,40.,side),1.-smoothstep(165.,200.,p.y));
    float spine=(1.-smoothstep(4.,11.,side+7.*(w2-.5)+4.*(tuft-.5)))*smoothstep(262.,284.,p.y)*(1.-skull)*(1.-tail);
    return max(max(rib*.88,thin)*zone,spine);
   }
   // 소용돌이. 옆구리의 과녁과 어깨의 나비 무늬까지의 거리를 부드럽게 이어 그 등고선을 넓은 띠로 칠한다
   float swirlBars(vec3 p,float w1,float w2,float tuft,float tail,float skull){
    float side=abs(p.x),w3=fNoise(p*.034+21.)-.5,a=length(vec2(p.z+46.+40.*(w1-.5),p.y-212.+34.*w3)*vec2(.74,1.)),b=length(vec2(p.z-92.+.42*(p.y-230.)+30.*w3,(p.y-262.)*.42));
    float h=clamp(.5+.5*(b-a)/22.,0.,1.),f=mix(b,a,h)-22.*h*(1.-h)+13.*(w2-.5);
    float band=smoothstep(-.10,.26,cos(max(f-9.,0.)*.158)+.5*(tuft-.5)+.9*w3);
    float zone=smoothstep(122.,150.,p.y)*(1.-smoothstep(118.,142.,p.z))*(1.-tail)*mix(1.,smoothstep(16.,40.,side),1.-smoothstep(165.,200.,p.y));
    // 등에는 가운데 줄과 그 양옆의 줄이 나란하다
    float s=side+7.*(w2-.5)+4.*(tuft-.5),top=smoothstep(268.,290.,p.y)*(1.-smoothstep(25.,34.,side))*(1.-skull)*(1.-tail);
    float lines=max(1.-smoothstep(3.5,6.5,s),smoothstep(10.,13.,s)*(1.-smoothstep(20.,24.,s)));
    return mix(band*zone*.96,lines,top);
   }
   Fur dressFur(int coat,vec3 p,float shade,float warm,vec3 raw,float white,float det,float tuft,float front,float eye){
    float side=abs(p.x),skull=smoothstep(236.,262.,p.y)*smoothstep(140.,176.,p.z),tail=1.-smoothstep(-182.,-160.,p.z);
    float w1=fNoise(p*.021+vec3(5.,0.,0.)),w2=fNoise(p*.062+9.),drift=w2*2.-1.;
    float below=(1.-smoothstep(120.,195.,p.y))*(1.-smoothstep(20.,55.,side))*smoothstep(-150.,-120.,p.z);
    float muzzle=1.-smoothstep(.5,1.2,length(vec2((side-11.)/17.,(p.y-291.)/12.)));muzzle*=smoothstep(258.,274.,p.z);
    // 그림에 있던 얼굴의 짙은 결. 눈과 코 옆의 얼룩은 뺀다
    float old=skull*(1.-smoothstep(.10,.27,shade))*warm*smoothstep(4.,11.,eye)*(1.-.6*(1.-smoothstep(5.,11.,length(vec2(side-13.,p.y-313.)))));
    vec3 snow=vec3(.76,.725,.67)*mix(1.,det,.6),pink=vec3(.60,.35,.275)*det;
    vec3 rust=mix(vec3(.50,.235,.082),vec3(.62,.36,.17),below)*det,rustInk=vec3(.33,.118,.030)*det,coal=vec3(.021,.019,.0195)*(.35+.75*det);
    // 귀 안쪽. 정수리와 귀가 만나는 비스듬한 선 위에서 앞을 보는 면이다
    float ear=smoothstep(1.,7.,(side-28.)*.76+(p.y-378.)*.65)*skull*smoothstep(.10,.42,front);
    Fur f;f.tick=vec4(.30,.26,.22,1.);f.root=.60;
    if(coat==1||coat==7){
     // 고등어는 회갈색에 가는 줄, 실버는 은빛에 넓은 소용돌이
     bool silver=coat==7;
     vec3 base=silver?mix(vec3(.43,.425,.42),vec3(.66,.65,.63),max(below,.35*w1)):mix(vec3(.262,.226,.172),vec3(.46,.395,.31),max(below*.8,.30*w1));
     // 등은 짙고 옆구리로 갈수록 옅다
     base*=mix(1.12,.80,smoothstep(225.,300.,p.y)*(1.-skull))*det;
     vec3 ink=(silver?vec3(.026,.026,.028):vec3(.036,.028,.021))*(.5+.6*det);
     float body=silver?swirlBars(p,w1,w2,tuft,tail,skull):ribBars(p,w1,w2,tuft,tail,skull);
     float dark=clamp(max(max(body,limbBars(p,w1,w2,tuft,tail,skull,silver?1.:0.)),max(skull*faceBars(p,drift,tuft,eye),old*(silver?.7:.8))),0.,1.);
     f.alb=mix(base,ink,dark);
     f.alb=mix(f.alb,silver?vec3(.62,.61,.59)*det:raw*vec3(.98,.98,1.),silver?white*.75:white);
     f.alb=mix(f.alb,vec3(.80,.74,.65)*mix(1.,det,.6),.8*muzzle);
     f.alb=mix(f.alb,(silver?vec3(.68,.67,.65):vec3(.62,.545,.45))*det,.70*(1.-dark)*smoothstep(1.1,2.4,eye)*(1.-smoothstep(3.5,8.,eye)));
     f.tick.a=(1.-dark)*(1.-white)*(1.-muzzle)*mix(1.,.6,skull);
     if(silver){f.tick.rgb=vec3(.34);f.root=1.12;}
    }else if(coat==2){
     // 턱시도: 검은 털에 흰 주둥이와 콧등 줄, 가슴받이, 배, 양말
     float edge=(fNoise(p*.09)*2.-1.)*5.+5.*(tuft-.5);
     float blaze=1.-smoothstep(3.,4.6,side-1.6*max(0.,324.-p.y)*.55+edge*.35),front3=skull*smoothstep(206.,232.,p.z);
     float mask=front3*max(blaze*(1.-smoothstep(342.,352.,p.y+edge)),1.-smoothstep(.93,1.03,length(vec2(side/29.,(p.y-289.)/16.))+edge*.012));
     float bib=(1.-smoothstep(27.,30.5,side+edge-.12*max(0.,250.-p.y)))*smoothstep(112.,150.,p.z)*smoothstep(128.,150.,p.y)*(1.-smoothstep(284.,300.,p.y));
     float belly=(1.-smoothstep(24.,28.,side+edge))*(1.-smoothstep(150.,172.,p.y))*smoothstep(118.,132.,p.y)*smoothstep(-135.,-110.,p.z);
     float sock=1.-smoothstep(40.,43.5,p.y+edge+(p.z<0.?-10.:14.));
     float pure=clamp(max(max(mask,bib),max(belly,sock)),0.,1.)*(1.-tail);
     // 검은 털에도 줄무늬가 아주 옅게 비치고, 볕에 바랜 끝은 붉은 기가 돈다
     coal*=1.+.45*(1.-ribBars(p,w1,w2,tuft,tail,skull))*(1.-skull);
     f.alb=mix(mix(coal,vec3(.105,.058,.050)*det,ear*.8),snow,pure);
     f.tick=vec4(1.5,1.22,1.05,1.-pure);f.root=.85;
    }else if(coat==4){
     // 삼색이: 흰 바탕에 큼직한 검은 얼룩과 주황 얼룩
     vec3 q=p+(vec3(fNoise(p*.034),fNoise(p*.034+17.),fNoise(p*.034+31.))-.5)*34.+(tuft-.5)*5.;
     float black=max(max(blob(q,vec3(36.,360.,226.),vec3(33.,52.,60.)),max(blob(q,vec3(-34.,296.,14.),vec3(60.,56.,48.)),blob(q,vec3(-58.,244.,-18.),vec3(46.,44.,34.)))),max(blob(q,vec3(40.,258.,-112.),vec3(56.,80.,46.)),blob(q,vec3(0.,205.,-262.),vec3(60.,60.,46.))));
     float red=max(max(blob(q,vec3(-37.,356.,226.),vec3(34.,50.,62.)),blob(q,vec3(44.,264.,60.),vec3(58.,82.,50.))),max(blob(q,vec3(-46.,250.,-104.),vec3(50.,72.,42.)),max(blob(q,vec3(0.,268.,-172.),vec3(60.,60.,42.)),blob(q,vec3(0.,140.,-370.),vec3(60.,60.,62.)))));
     float any=max(black,red),on=smoothstep(.0,.045,any),dk=smoothstep(-.02,.03,black-red);
     float bars=max(ribBars(p,w1,w2,tuft,tail,skull),max(limbBars(p,w1,w2,tuft,tail,skull,0.),skull*faceBars(p,drift,tuft,eye)));
     f.alb=mix(snow,mix(mix(rust,rustInk,bars*.75),coal,dk),on);
     f.alb=mix(f.alb,pink,ear*.85);
     f.tick=vec4(.55,.38,.25,on*(1.-dk)*(1.-bars));f.root=.85;
    }else if(coat==5){
     // 카오스: 검은 털과 주황 털이 잘게 섞인다. 얼굴은 반쪽씩 다른 색이기 쉽다
     float v=.56*fNoise(p*vec3(.050,.040,.030)+3.)+.29*fNoise(p*vec3(.12,.10,.07)+11.)+.15*tuft;
     float half2=skull*smoothstep(205.,235.,p.z)*clamp((p.x+5.*(w2-.5))/2.5,-1.,1.);
     float red=smoothstep(.535,.60,v+.115*half2-.05*(1.-smoothstep(20.,60.,p.y))+.05*smoothstep(.55,.8,w1));
     float bars=max(ribBars(p,w1,w2,tuft,tail,skull),limbBars(p,w1,w2,tuft,tail,skull,0.));
     f.alb=mix(coal*1.2,mix(rust*.92,rustInk,bars*.6),red);
     f.alb=mix(f.alb,mix(vec3(.105,.058,.050),pink,red)*mix(1.,det,.5),ear*.7);
     f.tick=vec4(.45,.32,.24,.8*red);f.root=.8;
    }else{
     // 샴: 크림빛 몸에 차가운 곳만 짙은 밤색
     float n=(w2-.5)*.22+(tuft-.5)*.12;
     float mask=skull*(1.-smoothstep(.66,1.14,length(vec3(p.x/40.,(p.y-311.)/39.,(p.z-266.)/58.))+n));
     float ears=skull*smoothstep(-13.,5.,(side-28.)*.76+(p.y-378.)*.65+22.*n),leg=1.-smoothstep(38.,128.,p.y+40.*n);
     float rear=1.-smoothstep(-238.,-168.,p.z+40.*n),point=1.-(1.-mask)*(1.-ears)*(1.-leg*leg*(3.-2.*leg))*(1.-rear);
     vec3 cream=mix(vec3(.74,.665,.55),vec3(.44,.335,.235),.78*smoothstep(205.,300.,p.y+30.*(w1-.5))*(1.-.75*skull))*mix(1.,det,.6);
     vec3 seal=vec3(.046,.029,.021)*(.4+.7*det);
     // 옅은 데서 짙은 데로 넘어가는 자리는 따뜻한 밤색을 거친다
     f.alb=mix(mix(cream,vec3(.235,.150,.098)*det,smoothstep(0.,.55,point)),seal,smoothstep(.35,.95,point));
     f.alb=mix(f.alb,vec3(.098,.060,.050)*det,ear*.7);
     f.tick=vec4(.62,.52,.42,.55*(1.-point));f.root=1.08;
    }
    return f;
   }
`;
