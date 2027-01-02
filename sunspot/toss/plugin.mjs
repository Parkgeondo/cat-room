import {rolldown} from 'rolldown';
import {edit} from '../studio/miniature/tune.mjs';

export const plugin={
 name:'near-toss',
 transform(code,id){
  if(!id.replaceAll('\\','/').endsWith('/src/main.ts'))return;
  let s=code.replaceAll(/\blocalStorage\b/g,'nearBridge.storage');
  const change=(a,b)=>{s=edit(s,a,b,'toss: '+a)};
  change('server=address(location),hall=address(location,HALL)',"server='',hall=''");
  change("else if(page==='account')account();",'');
  change("link();void landing().then(welcome);","void welcome();");
  change("let me=who(()=>nearBridge.storage);","const me=null;");
  change("if(e.key===WHO)swapped();",'');
  const keep=s.match(/const keep=\(\)=>\{if\(!server\)return;[^\n]+/);
  if(!keep)throw Error("Unexpected diary UI");
  change(keep[0],"const keep=()=>{};");
  change('awake=new Awake()','awake=nearBridge.awake');
  change("new BroadcastChannel('sunspot')","new BroadcastChannel(nearBridge.prefix+'sunspot')");
  change("if(!('Notification' in window))","if(true)");
  change("const allows=()=>'Notification' in window&&Notification.permission==='granted'","const allows=()=>false");
  change("q('#photo').onclick=()=>","q('#photo').onclick=async()=>");
  change("const a=document.createElement('a');a.download='내-곁의-고양이-'+Date.now()+'.jpg';a.href=view.photo();a.click();",
    "try{await nearBridge.save(view.photo())}catch{toast('사진을 저장하지 못했어요');return}");
  change("window.addEventListener('storage',({key})=>{","window.addEventListener('storage',({key})=>{if(!key?.startsWith(nearBridge.prefix))return;key=key.slice(nearBridge.prefix.length);");
  change("window.addEventListener('storage',e=>{","window.addEventListener('storage',ev=>{if(!ev.key?.startsWith(nearBridge.prefix))return;const e={key:ev.key.slice(nearBridge.prefix.length),newValue:ev.newValue};");
  change('ready.begun=true;',`
   nearBridge.onBack(()=>{
    const notice=q('#notice');
    if(notice.open)notice.close();
    else if(panel.open)panel.close();
    else if(placing)place('');
    else if(dressing)dress(false);
    else if(drawn){if(held)pickUp(held);else leave()}
    else if(!q('#volume').hidden)volume(false);
    else if(document.body.classList.contains('near'))q('#near').click();
    else return false;
    return true
   });
   ready.begun=true;`);
  return s;
 }
};

export async function wrap(code){
 const bridge=await rolldown({input:'toss/bridge.js',platform:'browser'});
 const result=await bridge.generate({format:'iife',name:'NearToss',minify:true});
 await bridge.close();
 return 'ready.begun=true;'+result.output[0].code+'\nNearToss.boot(nearBridge=>{'+code+'\n}).catch(()=>failed("토스 앱을 업데이트하고 다시 열어 주세요."));';
}
