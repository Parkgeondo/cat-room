import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// 구워 둔 방(room.glb)은 첫 화면에 보이는 데까지만 있다. 물건 자리를 고르려고 위에서 내려다보면 드러나는 끝을 여기서 잇는다:
// 창문 위의 벽과 상인방, 화분을 매단 들보, 커튼 봉, 벽 나무살의 윗막이. 길이는 m.

/** 벽의 왼쪽과 오른쪽 끝, 벽 앞면의 z */
const LEFT=-2.945,RIGHT=3.07,FACE=-.646;
/** 옆의 벽에 구워진 빛을 x 마다 잰 값(0~255). 앞은 높이 1.5, 뒤는 1.8 */
const LIGHT:[number,number[],number[]][]=[
 [-2.9,[71,72,76],[69,71,77]],[-1.8,[73,73,75],[72,73,77]],[-.9,[88,82,80],[76,76,79]],[-.12,[103,93,83],[78,78,80]],
 [.3,[84,82,82],[78,78,80]],[.7,[82,80,80],[77,76,79]],[1.6,[75,74,77],[72,73,77]],[2.9,[68,71,77],[68,71,77]],
];
function glow(x:number,y:number,k:number){
 // 창 옆의 낮은 곳은 책상에서 되비친 빛으로 더 따뜻하다
 if(y<1&&x<.3)return [122,101,81][k]/255;
 let i=1;while(i<LIGHT.length-1&&x>LIGHT[i][0])i++;
 const [a,b]=[LIGHT[i-1],LIGHT[i]],u=T.MathUtils.clamp((x-a[0])/(b[0]-a[0]),0,1),v=T.MathUtils.clamp((y-1.5)/.3,0,1),mix=T.MathUtils.lerp;
 return mix(mix(a[1][k],b[1][k],u),mix(a[2][k],b[2][k],u),v)/255;
}

/** 방의 재질과 빛을 그대로 쓰도록, study.ts 가 재질을 입히기 전에 부른다 */
export function crown(room:T.Object3D){
 const home=room.getObjectByName('Lit_Vertex')!,tints=new Map<string,T.Color>();
 room.traverse(o=>{if(o instanceof T.Mesh){const m=o.material as T.MeshStandardMaterial;tints.set(m.name,m.color)}});
 /** wide 와 high 는 되풀이하는 그림 한 장의 크기, off 는 판자마다 결을 다르게 하는 값 */
 const add=(short:string,g:T.BufferGeometry,at:[number,number,number],wide=2,high=.8,off=0)=>{
  const wall=short==='Plaster',P=g.translate(...at).attributes.position,N=g.attributes.normal,color=new Float32Array(P.count*3),tile=new Float32Array(P.count*2);
  for(let i=0;i<P.count;i++){
   const x=P.getX(i),y=P.getY(i),z=P.getZ(i),dim=wall?1:.82+.20*N.getY(i);
   for(let k=0;k<3;k++)color[i*3+k]=glow(x,y,k)*dim;
   tile[i*2]=x/wide+off;tile[i*2+1]=(wall?y:z-y*.83)/high+off*1.7;
  }
  g.setAttribute('color',new T.BufferAttribute(color,3));g.setAttribute('uv1',new T.BufferAttribute(tile,2));
  const name='Atelier_'+short,m=new T.MeshStandardMaterial({color:tints.get(name)});m.name=name;home.add(new T.Mesh(g,m));
 };
 const plank=(short:string,x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,off:number)=>add(short,new RoundedBoxGeometry(x1-x0-.001,y1-y0,z1-z0,2,.004),[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],2,.8,off);
 // 창문 위의 벽. 이미 있는 벽도 함께 덮어 이음매가 상인방 뒤로 숨는다
 add('Plaster',new T.PlaneGeometry(RIGHT-LEFT,1.8,28,6),[(LEFT+RIGHT)/2,2.2,FACE+.0025],1.4,1.4);
 // 상인방: 창살의 위쪽 끝(1.33)을 덮는다
 [LEFT,-1.80,-.12,1.52,RIGHT].forEach((x,i,l)=>{if(i)plank('Oak',l[i-1],x,1.205,1.345,-.66,-.575,i*.37)});
 // 화분의 끈(1.80까지)이 걸린 들보
 [LEFT,.42,RIGHT].forEach((x,i,l)=>{if(i)plank('Oak2',l[i-1],x,1.785,1.90,-.425,-.315,i*.61)});
 // 나무살의 윗막이. 가운데는 선반이 막고 있다
 plank('Birch',-.205,.238,.844,.880,FACE-.002,-.620,.2);plank('Birch',1.622,2.545,.844,.880,FACE-.002,-.620,.7);
 // 커튼 봉과 벽에 박은 받침
 const y=1.456,z=-.436,rod=(r:number,long:number,across=false)=>{const g=new T.CylinderGeometry(r,r,long,20);return across?g.rotateZ(Math.PI/2):g.rotateX(Math.PI/2)};
 add('Brass',rod(.0085,1.80,true),[-.90,y,z]);
 for(const x of [-1.80,0])add('Brass',new T.SphereGeometry(.018,24,16),[x,y,z]);
 for(const x of [-1.765,-.90,-.035]){add('Brass',rod(.006,z-FACE),[x,y,(z+FACE)/2]);add('Brass',rod(.021,.010),[x,y,FACE+.006])}
}
