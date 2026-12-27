/** 집중하는 동안 화면이 저절로 꺼지지 않게 잡아 둔다. 지원하지 않거나 거절되면 조용히 넘어간다 */
export class Awake {
 private lock?:WakeLockSentinel;
 private want=false;
 private asking=false;
 /** 절전 모드 등으로 거절당했다. 화면을 만지거나 창이 다시 보일 때까지 거듭 부탁하지 않는다 */
 private refused=false;
 constructor(private api:()=>WakeLock|undefined=()=>navigator.wakeLock,private hidden=()=>document.hidden){}
 get held(){return !!this.lock}
 /** 자주 불러도 된다. 창이 가려지면 브라우저가 스스로 풀므로, 다시 보일 때 여기서 다시 잡는다 */
 keep(want:boolean){
  this.want=want;
  if(!want)this.refused=false;
  if(!want||this.hidden()){this.free();return}
  if(!this.lock&&!this.asking&&!this.refused)void this.ask()
 }
 /** 거절당한 뒤 다시 부탁해 볼 만한 때에 부른다 */
 retry(){if(this.refused){this.refused=false;this.keep(this.want)}}
 private free(){const l=this.lock;this.lock=undefined;l?.release().catch(()=>{})}
 private async ask(){
  const api=this.api();if(!api)return;
  this.asking=true;
  try{
   const l=await api.request('screen');
   if(l.released)return;
   this.lock=l;l.addEventListener('release',()=>{if(this.lock===l)this.lock=undefined});
   // 부탁한 사이에 멈췄거나 창이 가려졌으면 바로 놓는다
   if(!this.want||this.hidden())this.free()
  }catch{
   // 창이 가려져서 거절된 것이면 다시 보일 때 그냥 부탁한다
   this.refused=this.want&&!this.hidden()
  }finally{this.asking=false}
 }
}
