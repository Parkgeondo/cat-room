/** 화면에 담아 둔 파일의 글자를 꺼내고 지운다. 큰 파일은 빌드가 여러 조각으로 나누어 담는다 (data-more 는 이어지는 조각) */
export function take(id:string){
 const all=[document.getElementById(id),...document.querySelectorAll(`script[data-more="${id}"]`)];if(!all[0])return null;
 const text=all.map(e=>e!.textContent!.trim()).join('');for(const e of all)e!.remove();return text;
}
