import {MathUtils,Scene} from 'three';
import {softShadow} from '../world/desk';
import type {Cat} from './cat';
import type {Room} from '../world/room';

// 꼬리가 땅에서 멀어질수록 접촉 그림자가 사라진다.
export function tailContact(scene:Scene,cat:Cat,room:Room,soft=false){
 const ref=softShadow(.086,.086,.28);
 const items=Array.from({length:9},(_,i)=>{
  const mesh=ref.clone();
  mesh.material=ref.material.clone();
  scene.add(mesh);
  return {mesh,bone:cat.skel.bone('tail_'+String(i+2).padStart(2,'0'))};
 });
 return (visible=true)=>{
  for(const {mesh,bone} of items){
   mesh.visible=visible;
   if(!visible)continue;
   const p=bone.getWorldPosition(mesh.position);
   const h=room.heightAt(p.x,p.z);
   // 눌리는 방석에서는 천이 스스로 그늘진다
   if(soft&&h>.03){mesh.visible=false;continue}
   mesh.material.opacity=.27*(1-MathUtils.smoothstep(p.y-h,.012,.062));
   p.y=h+.0025;
  }
 };
}
