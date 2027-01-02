// 앱의 주소가 바뀌어도 기록을 이어 준다. 브라우저는 주소마다 따로 저장하므로, 예전 주소의 작은 화면(studio/moved/index.html)이 기록을 눌러 담아 새 주소의 # 뒤에 붙여 보낸다. # 뒤는 서버로 가지 않는다
import {BOOK,TIMER,type Store} from './store';

export const MOVE='#move=';
const OLD='https://parkgeondo.github.io';
/** 받는 값. 주소마다 다시 허락받아야 하는 알림과, 로그인은 옮기지 않는다 */
const KEPT=[BOOK,TIMER,...['look','photo','loud','quiet','bed','meet','guide'].map(k=>'sunspot:'+k+':v1')];
type Box=Pick<Storage,'getItem'|'setItem'>;

/** 담아 온 글을 푼다. 첫 글자는 눌러 담았는지(g) 그대로인지(p)다 */
async function open(text:string):Promise<Record<string,unknown>>{
 const raw=Uint8Array.from(atob(text.slice(1).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 const all=text[0]==='g'?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text():new TextDecoder().decode(raw);
 const o=JSON.parse(all);if(!o||typeof o!=='object')throw Error('move');return o
}
/**
 * 예전 주소에서 담아 온 기록을 받는다. 장부는 여기 있던 것과 합치고, 나머지는 여기에 없는 것만 적는다. 같은 것을 여러 번 받아도 한 번 받은 것과 같다.
 * again 이면 받은 것으로 처음부터 다시 열어야 하고, lost 면 받지 못했다
 */
export async function receive(mark:string,box:()=>Box,store:Pick<Store,'join'>,from:string):Promise<'none'|'joined'|'again'|'lost'>{
 if(!mark.startsWith(MOVE))return 'none';
 try{
  const got=await open(mark.slice(MOVE.length)),b=box(),book=got[BOOK],had=b.getItem(BOOK)!==null;
  // 이미 쓰고 있는 브라우저에는 예전 주소에서 온 것만 합친다. 누가 꾸민 주소를 눌러도 기록이 바뀌지 않는다
  if(had&&!(from+'/').startsWith(OLD+'/'))return 'lost';
  if(had&&typeof book==='string')store.join(book);
  let fresh=false;
  for(const k of KEPT){const v=got[k];if(typeof v==='string'&&b.getItem(k)===null&&!(had&&k===TIMER)){b.setItem(k,v);fresh=true}}
  return fresh?'again':'joined'
 }catch{return 'lost'}
}
