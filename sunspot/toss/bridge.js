import { User, Screen, File, graniteEvent } from '@apps-in-toss/web-framework';

export async function boot(start) {
  const local = location.protocol === 'file:' || ['localhost','127.0.0.1'].includes(location.hostname);
  let id = 'preview';
  if (!local) {
    const key = await Promise.race([User.getAnonymousKey(), new Promise((_,reject)=>setTimeout(reject,8000))]);
    if (key?.type !== 'HASH' || !key.hash) throw Error('No user key');
    id = key.hash;
  }
  const prefix = 'near:' + id + ':';
  const storage = {
    getItem: k => window.localStorage.getItem(prefix+k),
    setItem: (k,v) => window.localStorage.setItem(prefix+k,v),
    removeItem: k => window.localStorage.removeItem(prefix+k),
  };
  let wanted=false, held=false;
  function sync() {
    const enabled=wanted && !document.hidden;
    if(local || enabled===held)return;
    held=enabled;
    Screen.setAwakeMode({enabled}).catch(()=>{});
  }
  function release(){wanted=false;sync()}
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',release);
  const awake={keep(on){wanted=on;sync()},retry:sync};
  function onBack(back) {
    const handle=()=>{if(!back()&&!local){release();void Screen.close().catch(()=>{})}};
    if(local){window.addEventListener('keydown',e=>{if(e.key==='BrowserBack'){e.preventDefault();handle()}});return}
    graniteEvent.addEventListener('backEvent',{onEvent:handle});
  }
  const save=async url=>File.saveBase64({data:url.split(',')[1],mimeType:'image/jpeg',fileName:'nearthecat-'+Date.now()+'.jpg'});
  document.getElementById('expand').hidden=true;
  document.getElementById('photo').hidden=local || !File.saveBase64.isSupported();
  start({storage,awake,onBack,save,prefix});
}
