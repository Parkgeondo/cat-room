import {Vector3} from 'three';

/** 단추나 두 번 누르기로 다가갔을 때 멈추는 정도 */
export const BESIDE=.5;
/** 방 전체를 볼 때의 배율 한계 */
const ZOOM_IN=.92,ZOOM_OUT=1.32;
/** 다가가는 빠르기 (임계 감쇠 용수철). 천천히 떠나 부드럽게 멈춘다 */
const PACE=3.4;
/** 따라가는 좌우 끝 (두 방석이 놓인 자리) */
const EDGE=[-.5,.8];

/**
 * 호두에게 다가가는 카메라.
 * near 0 은 방 전체, 1 은 얼굴 앞이다. 다가가 있는 동안에는 호두가 걸으면 따라간다.
 */
export class Closeup{
 near=0;
 zoom=1;
 /** 화면에 쓰는 배율. zoom 을 부드럽게 뒤따른다 */
 private scale=1;
 /** 바라볼 곳. 걸음에 따라 흔들리지 않게 늦게 따라간다 */
 readonly at=new Vector3();
 private want=0;
 private speed=0;
 private to=new Vector3();
 private started=false;
 get on(){return this.want>0}
 set(on:boolean){this.want=on?Math.max(this.want,BESIDE):0}
 reset(){this.want=0;this.zoom=1}
 /** 지금 고른 배율과 다가간 정도. go 에 주면 그리로 돌아간다 */
 get spot(){return {want:this.want,zoom:this.zoom}}
 go({want,zoom}:{want:number,zoom:number}){this.want=want;this.zoom=zoom}
 /** 휠과 두 손가락. 양수면 멀어진다. 방 배율을 다 쓰면 호두에게 다가가고, 멀어질 때는 거꾸로 */
 move(step:number,allowed:boolean){
  if(step>0&&this.want>0){this.want=Math.max(0,this.want-step*2.2);return}
  const zoom=this.zoom+step;
  this.zoom=Math.min(ZOOM_OUT,Math.max(ZOOM_IN,zoom));
  if(zoom<ZOOM_IN&&allowed)this.want=Math.min(1,this.want+(ZOOM_IN-zoom)*2.2);
 }
 /** root 는 몸의 자리, head 는 머리의 자리 */
 update(dt:number,root:{x:number,z:number},head:{x:number,y:number,z:number}){
  const gap=this.near-this.want,push=(this.speed+PACE*gap)*dt,fade=Math.exp(-PACE*dt);
  this.speed=(this.speed-PACE*push)*fade;
  this.near=Math.min(1,Math.max(0,this.want+(gap+push)*fade));
  this.scale+=(this.zoom-this.scale)*(1-Math.exp(-9*dt));
  // 곁에서는 온몸을, 더 다가가면 얼굴을 본다
  const face=Math.min(1,Math.max(0,(this.near-BESIDE)/(1-BESIDE))),mid=.5+.5*face;
  // 놀러 나가거나 돌아오는 호두를 따라 방 밖까지 가지 않는다
  this.to.set(Math.min(EDGE[1],Math.max(EDGE[0],root.x+(head.x-root.x)*mid)),head.y*(.68+.3*face),root.z+(head.z-root.z)*mid);
  if(this.started)this.at.lerp(this.to,1-Math.exp(-3.2*dt));
  else{this.at.copy(this.to);this.started=true}
 }
 /** 바라볼 곳을 방 가운데에서 호두에게 옮기는 정도 */
 get pull(){return 1-(1-this.near)**3}
 /** 방 전체를 볼 때의 거리에서 얼굴 앞까지 */
 distance(room:number,aspect:number){
  const face=.55*Math.max(1,.95/aspect);
  return room*this.scale*(Math.min(room,face)/(room*this.scale))**this.near;
 }
 /** 다가갈수록 좌우로 더 돌아볼 수 있는 만큼 */
 get turn(){return .4*this.near}
}
