/** 쿠팡이츠 packages/text-swap/TextSwap.tsx에서 복사. React 대신 앱의 DOM에 그린다. */
/* ---------- 이징 (피그마 프로토타입 이름 + 스프링) ---------- */
type Bezier = [number, number, number, number];
type Spring = { stiffness: number; damping: number; mass?: number };
type Ease = { bezier?: Bezier; spring?: Spring; fn?: (t: number) => number };

export const EASINGS: Record<string, Ease> = {
  linear: { bezier: [0, 0, 1, 1] },
  easeIn: { bezier: [0.42, 0, 1, 1] },
  easeOut: { bezier: [0, 0, 0.58, 1] },
  easeInOut: { bezier: [0.42, 0, 0.58, 1] },
  easeInBack: { bezier: [0.3, -0.05, 0.7, -0.5] },
  easeOutBack: { bezier: [0.45, 1.45, 0.8, 1] },
  easeInOutBack: { bezier: [0.7, -0.4, 0.4, 1.4] },
  smoothOut: { bezier: [0.2, 0.8, 0.2, 1] },
  cubicOut: { fn: (t) => 1 - Math.pow(1 - t, 3) },
  quintOut: { fn: (t) => 1 - Math.pow(1 - t, 5) },
  expoOut: { fn: (t) => 1 - Math.pow(1 - t, 7) },
  inOutStrong: { bezier: [0.65, 0, 0.35, 1] },
  gentle: { spring: { stiffness: 100, damping: 15 } },
  quick: { spring: { stiffness: 300, damping: 20 } },
  bouncy: { spring: { stiffness: 600, damping: 15 } },
  slow: { spring: { stiffness: 80, damping: 20 } },
  badgePop: { spring: { stiffness: 260, damping: 14 } },
};

function bezierFn([x1, y1, x2, y2]: Bezier) {
  if (x1 === y1 && x2 === y2) return (t: number) => t;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = sx(t) - x; const d = dx(t); if (Math.abs(e) < 1e-5) return sy(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1; t = x;
    for (let i = 0; i < 30; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return sy(t);
  };
}
function springFn({ stiffness, damping, mass = 1 }: Spring, durationMs: number) {
  const w0 = Math.sqrt(stiffness / mass);
  const z = damping / (2 * Math.sqrt(stiffness * mass));
  return (p: number) => {
    const t = (p * durationMs) / 1000;
    if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t)); }
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  };
}
/** 'spring:강도:감쇠:질량' (Motion Studio 에서 만든 스프링 이름)도 읽음 */
function easeInfo(name: string): Ease {
  if (name.startsWith('spring:')) {
    const [st, d, m] = name.slice(7).split(':').map(Number);
    return { spring: { stiffness: st > 0 ? st : 300, damping: d >= 0 ? d : 20, mass: m > 0 ? m : 1 } };
  }
  return EASINGS[name] || EASINGS.linear;
}
const easeCache = new Map<string, (t: number) => number>();
export function easeFn(name: string, durationMs = 1000) {
  const key = `${name}|${durationMs}`;
  const hit = easeCache.get(key); if (hit) return hit;
  const e = easeInfo(name);
  const f = e.fn || (e.spring ? springFn(e.spring, durationMs) : bezierFn(e.bezier || [0, 0, 1, 1]));
  if (easeCache.size > 200) easeCache.clear();
  easeCache.set(key, f);
  return f;
}

/* ---------- 설정 ---------- */
export type Pose = { x: number; y: number; scale: number; rotate: number; blur: number; opacity: number };
export type Fx = {
  unit: 'char' | 'word' | 'all'; // 글자 · 단어 · 통째
  order: 'start' | 'end' | 'center' | 'random';
  inDur: number; inStagger: number; inEase: string; inDelay: number;
  outDur: number; outStagger: number; outEase: string;
  from: Pose; // 들어오는 글자의 출발 모습
  to: Pose; // 나가는 글자의 마지막 모습
  clip: 0 | 1; // 1 = 글자 줄 밖은 잘라냄(슬롯처럼)
  width: 0 | 1; // 1 = 너비도 옛 글자 → 새 글자로 부드럽게
  widthDur: number; widthEase: string;
};
export type FxInput = Partial<Omit<Fx, 'from' | 'to'>> & { from?: Partial<Pose>; to?: Partial<Pose>; label?: string };

export const FX_DEFAULT: Fx = {
  unit: 'char', order: 'start',
  inDur: 420, inStagger: 28, inEase: 'easeOutBack', inDelay: 120,
  outDur: 220, outStagger: 14, outEase: 'easeIn',
  from: { x: 0, y: 0.7, scale: 1, rotate: 0, blur: 3, opacity: 0 },
  to: { x: 0, y: -0.7, scale: 1, rotate: 0, blur: 3, opacity: 0 },
  clip: 0, width: 1, widthDur: 360, widthEase: 'easeInOut',
};

export const PRESETS: Record<string, FxInput> = {
  riseUp: {}, // 아래에서 올라옴 (기본)
  slot: { inEase: 'cubicOut', inStagger: 22, outStagger: 10, clip: 1, inDelay: 40, // 잘려서 굴러감
    from: { y: 1.1, blur: 0, opacity: 1 }, to: { y: -1.1, blur: 0, opacity: 1 } },
  pop: { inDur: 380, inStagger: 24, // 톡 튀어나옴
    from: { y: 0, scale: 0.3, rotate: -12, blur: 0 }, to: { y: 0, scale: 0.6, blur: 0 } },
  blurFade: { unit: 'word', inEase: 'cubicOut', inDur: 500, inStagger: 60, outDur: 260, // 흐릿하게 바뀜
    from: { y: 0, scale: 1.04, blur: 8 }, to: { y: 0, scale: 0.98, blur: 8 } },
  slideLeft: { unit: 'all', inEase: 'cubicOut', inDur: 360, outDur: 260, inDelay: 60, // 오른쪽에서 밀려옴
    from: { x: 1.2, y: 0, blur: 2 }, to: { x: -1.2, y: 0, blur: 2 } },
  blurType: { inDelay: 100, inDur: 600, inStagger: 55, inEase: 'cubicOut', outDur: 200, outStagger: 15, // 한 글자씩 흐림
    from: { y: 0, blur: 10 }, to: { y: 0, blur: 8 } },
  toast: { unit: 'all', inEase: 'cubicOut', inDur: 220, inDelay: 70, outDur: 150, widthDur: 260, widthEase: 'cubicOut', // 토스트처럼
    from: { y: -0.4, scale: 0.97, blur: 10 }, to: { y: -0.25, scale: 0.97, blur: 10 } },
};

export function resolveFx(preset?: string, fx?: FxInput): Fx {
  const base = (preset && PRESETS[preset]) || {};
  const { label: _a, ...b } = base; const { label: _b, ...o } = fx || {};
  return {
    ...FX_DEFAULT, ...b, ...o,
    from: { ...FX_DEFAULT.from, ...(base.from || {}), ...(fx?.from || {}) },
    to: { ...FX_DEFAULT.to, ...(base.to || {}), ...(fx?.to || {}) },
  } as Fx;
}

/* ---------- 계산 ---------- */
const split = (text: string, unit: Fx['unit']) => {
  if (unit === 'all') return [text];
  if (unit === 'word') return text.split(/(\s+)/).filter((w) => w.length);
  return Array.from(text); // 한글·이모지도 한 글자씩
};
const seeded = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const orderIndex = (n: number, order: Fx['order']) => {
  const idx = [...Array(n).keys()];
  if (order === 'end') return idx.map((i) => n - 1 - i);
  if (order === 'center') { const c = (n - 1) / 2; return idx.map((i) => Math.round(Math.abs(i - c))); }
  if (order === 'random') { const out: number[] = []; idx.map((i) => [seeded(i + n), i]).sort((a, b) => a[0] - b[0]).forEach(([, i], k) => { out[i] = k; }); return out; }
  return idx;
};
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const REST: Pose = { x: 0, y: 0, scale: 1, rotate: 0, blur: 0, opacity: 1 };
const styleOf = (a: Pose, b: Pose, p: number) => {
  const bl = Math.max(0, lerp(a.blur, b.blur, p)), op = Math.max(0, Math.min(1, lerp(a.opacity, b.opacity, p)));
  return {
    transform: `translate(${lerp(a.x, b.x, p)}em, ${lerp(a.y, b.y, p)}em) scale(${lerp(a.scale, b.scale, p)}) rotate(${lerp(a.rotate, b.rotate, p)}deg)`,
    filter: bl > 0.05 ? `blur(${bl}px)` : 'none', opacity: String(op),
  };
};
const prog = (t: number, start: number, dur: number, ease: string) => {
  const p = dur <= 0 ? (t >= start ? 1 : 0) : Math.max(0, Math.min(1, (t - start) / dur));
  return p <= 0 ? 0 : p >= 1 ? 1 : easeFn(ease, dur)(p);
};
/** 전체 길이(ms) */
export function fxLength(fx: Fx, outText: string, inText: string) {
  const nOut = split(outText, fx.unit).length, nIn = split(inText, fx.unit).length;
  return Math.max(fx.outDur + fx.outStagger * Math.max(0, nOut - 1), fx.inDelay + fx.inDur + fx.inStagger * Math.max(0, nIn - 1), fx.width ? fx.widthDur : 0);
}
// 너비는 새 문구가 먼저 차지한다. 버튼의 누르는 영역과 여러 줄 안내의 줄바꿈을 유지한다.
const digits = resolveFx('slot', {
  width: 0, inDur: 210, outDur: 175, inDelay: 0, inStagger: 10, outStagger: 10,
  outEase: 'cubicOut', from: {y: 1.1, opacity: .35}, to: {y: -1.1, opacity: 0},
});
// 매초 보이는 시계는 움직이지 않고 바뀐 자리의 농도만 동시에 바꾼다.
const clockFade = resolveFx(undefined, {
  width: 0, inDur: 180, outDur: 180, inDelay: 24, inStagger: 0, outStagger: 0,
  inEase: 'easeInOut', outEase: 'easeInOut',
});
const label = resolveFx('riseUp', {
  width: 0, inDur: 245, inStagger: 16, inDelay: 32, outDur: 115, outStagger: 5, outEase: 'cubicOut',
  from: {y: .42, blur: 1.5}, to: {y: -.38, blur: 1.5},
});
const message = resolveFx('blurFade', {
  unit: 'all', width: 0, inDelay: 20, inDur: 250, outDur: 105,
  from: {scale: 1, blur: 3}, to: {scale: 1, blur: 2},
});
const toast = resolveFx('toast', {width: 0, inDelay: 0, from: {blur: 3}, to: {blur: 2}});

// 원본의 보간 함수를 한 번만 계산하고 재생은 브라우저에 맡긴다.
function frames(fx: Fx, entering: boolean) {
  const dur = entering ? fx.inDur : fx.outDur;
  const ease = entering ? fx.inEase : fx.outEase;
  return Array.from({length: 25}, (_, i) => {
    const p = prog(i * dur / 24, 0, dur, ease);
    if (fx === clockFade) return {opacity: entering ? p : 1 - p};
    return entering ? styleOf(fx.from, REST, p) : styleOf(REST, fx.to, p);
  });
}
const motion = new Map([digits, clockFade, label, message, toast].map(fx => [fx, {
  enter: frames(fx, true), exit: frames(fx, false),
}]));

/** 옛 글은 가상 요소로만 그린다. textContent와 화면 읽기에는 새 글만 남는다. */
function swap(node: Text, before: string) {
  const host = node.parentElement!;
  const text = node.data;
  const numeric = host.matches('#coins, #much, .dial b') ||
    (host.matches('.main') && /^\d+분으로 정하기$/.test(text) && text.length === before.length);
  const fx = host.id === 'clock' ? clockFade : numeric ? digits : host.closest('#toast, #bubble') ? toast :
    text.length <= 12 && !text.includes('\n') && !host.closest('p, small, .times') ? label : message;
  const keys = motion.get(fx)!;
  const run = document.createElement('ts-run');
  const parts = split(text, fx.unit);
  const order = orderIndex(parts.length, fx.order);
  const old = split(before, fx.unit);
  const steady = (numeric || fx === clockFade) && parts.length === old.length;
  const animations: Animation[] = [];
  function leave(box: HTMLElement, value: string, delay: number) {
    const ghost = document.createElement('ts-old');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.dataset.text = value;
    if (value.includes('\n')) ghost.style.whiteSpace = 'pre-line';
    box.append(ghost);
    animations.push(ghost.animate(keys.exit, {duration: fx.outDur, delay, fill: 'both'}));
  }
  node.replaceWith(run);
  if (fx.clip) run.className = 'slot';
  // 100:00 → 99:59처럼 자릿수가 바뀌면 길이가 다른 두 시각을 겹치지 않는다.
  if (before && !steady && fx !== clockFade) leave(run, before, 0);
  parts.forEach((part, i) => {
    if ((steady && part === old[i]) || !part.trim()) { run.append(part); return; }
    const box = document.createElement('ts-part');
    const ink = document.createElement('ts-ink');
    ink.textContent = part;
    box.append(ink);
    run.append(box);
    if (steady) leave(box, old[i], order[i] * fx.outStagger);
    animations.push(ink.animate(keys.enter, {
      duration: fx.inDur, delay: fx.inDelay + order[i] * fx.inStagger, fill: 'backwards',
    }));
  });
  return {run, animations};
}

/** 이미 보이던 글이 다른 글로 바뀔 때만 전환한다. 창이 열릴 때는 창 자체의 움직임만 남긴다. */
export function watchText() {
  if (!Element.prototype.animate || !Element.prototype.checkVisibility) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const restored = new WeakSet<Text>();
  const active = new Set<Animation>();
  const roots = 'header,main,footer,dialog,#loading,#toast,#bubble,#drawer,#dressing,#placing';
  function draw(text: Text, before: string) {
    const {run, animations} = swap(text, before);
    for (const a of animations) active.add(a);
    const finish = () => {
      for (const a of animations) active.delete(a);
      if (run.isConnected) { restored.add(text); run.replaceWith(text); }
    };
    Promise.all(animations.map(a => a.finished)).then(finish, finish);
  }
  reduced.addEventListener('change', () => {
    if (reduced.matches) for (const a of active) a.cancel();
  });
  const observer = new MutationObserver(records => {
    if (reduced.matches || document.hidden) return;
    const changes = new Map<HTMLElement,string>();
    const opening = new Set<HTMLElement>();
    for (const r of records) {
      const el = r.target as HTMLElement;
      if (r.type === 'attributes') {
        if ((r.attributeName === 'open' && el.hasAttribute('open')) ||
            (r.attributeName === 'hidden' && r.oldValue !== null && !el.hidden) ||
            (r.attributeName === 'class' && el.classList.contains('shown') && !r.oldValue?.includes('shown')))
          opening.add(el);
        continue;
      }
      const next = r.addedNodes[0], prev = r.removedNodes[0];
      if (next instanceof Text && !restored.delete(next) && prev && !changes.has(el))
        changes.set(el,prev.textContent ?? '');
      // 안내를 넘기거나 기록의 주를 바꾸면 같은 자리의 요소도 새로 그린다.
      if (el.id === 'options' && prev) {
        for (const selector of ['#guided','.step span','.weeks span','.weeks b']) {
          const current = el.querySelector<HTMLElement>(selector);
          if (!current) continue;
          for (const old of r.removedNodes) {
            if (!(old instanceof HTMLElement)) continue;
            const prior = old.matches(selector) ? old : old.querySelector(selector);
            if (prior) changes.set(current,prior.textContent ?? '');
          }
        }
      }
    }
    const pending: [Text,string][] = [];
    for (const [el, before] of changes) {
      const node = el.firstChild;
      if (!(node instanceof Text) || !node.isConnected || !before.trim() || !node.data.trim() ||
          node.data === before || el.closest('ts-run,[hidden],dialog:not([open]),[inert]') ||
          [...opening].some(root => root.contains(el)) || !el.checkVisibility({visibilityProperty:true})) continue;
      pending.push([node,before]);
    }
    for (const [node,before] of pending) draw(node,before);
    // 이번에 만든 효과용 레이어는 다시 관찰하지 않는다.
    observer.takeRecords();
  });
  for (const root of document.querySelectorAll(roots)) {
    const attrs = ['hidden','open'];
    if (root.matches('#bubble,#drawer')) attrs.push('class');
    observer.observe(root,{subtree:true,childList:true,attributeOldValue:true,attributeFilter:attrs});
  }
}
