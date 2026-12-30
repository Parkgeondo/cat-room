import type {BufferAttribute,BufferGeometry,InterleavedBufferAttribute} from 'three';
import {MeshoptSimplifier as simplifier} from 'three/addons/libs/meshopt_simplifier.module.js';

type Attr=BufferAttribute|InterleavedBufferAttribute;
/** 남길 면의 몫과, 원래 살갗에서 벗어나도 되는 거리 (m). 가장 안쪽 털 겹이 살갗 위로 뜬 높이보다 작아야 한다 */
const KEEP=.25,OFF=.0004;
/**
 * 털이 쓸 성긴 면을 고른다. 점은 새로 만들지 않고 있던 점만 이어서, 관절과 자세 변형과 무늬가 살갗과 똑같이 따라온다.
 * long 은 점마다의 털 길이다. 털이 없는 면은 뺀다. shapes 는 모양을 크게 바꾸는 자세로, 그 자세에서도 살갗에서 벗어나지 않게 한다.
 * 이 기기에서 도구를 쓸 수 없으면 null 이고, 그때는 원래 면을 그대로 쓴다.
 */
export async function thin(g:BufferGeometry,long:(i:number)=>number,shapes:Attr[],keep=KEEP,off=OFF){
 try{
  if(!simplifier.supported)return null;await simplifier.ready;
  const ix=g.index!,pos=g.attributes.position,count=pos.count,hairy:number[]=[];
  for(let t=0;t<ix.count;t+=3){const q=[ix.getX(t),ix.getX(t+1),ix.getX(t+2)];if(q.some(i=>long(i)>=.0004))hairy.push(...q)}
  const p=new Float32Array(count*3),low=[1/0,1/0,1/0],high=[-1/0,-1/0,-1/0];
  for(let i=0;i<count;i++)for(let c=0;c<3;c++){const v=p[i*3+c]=pos.getComponent(i,c);low[c]=Math.min(low[c],v);high[c]=Math.max(high[c],v)}
  // 도구는 몸 크기를 1 로 놓고 잰다. 자세 변형과 털 길이도 같은 자로 견준다
  const size=Math.max(...high.map((v,c)=>v-low[c])),wide=shapes.length*3+1,extra=new Float32Array(count*wide);
  for(let i=0;i<count;i++){shapes.forEach((s,k)=>{for(let c=0;c<3;c++)extra[i*wide+k*3+c]=s.getComponent(i,c)});extra[i*wide+wide-1]=long(i)}
  const [index]=simplifier.simplifyWithAttributes(new Uint32Array(hairy),p,3,extra,wide,Array(wide).fill(1/size),null,Math.floor(ix.count*keep/3)*3,off,['ErrorAbsolute']);
  return index.length?index:null;
 }catch(e){console.warn('털을 가볍게 하지 못해 그대로 그려요',e);return null}
}
