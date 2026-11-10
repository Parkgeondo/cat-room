import GUI from 'three/addons/libs/lil-gui.module.min.js';
import type { Cat } from '../cat/cat';
import { DEFAULTS, TUNABLE, changedValues } from '../cat/tuning';

/**
 * '조정' 패널 (화면 오른쪽 위). 자세·고개 값을 슬라이더로 바꾸면 바로 반영된다 (자세는 다음에 앉을 때부터).
 * '저장'을 누르면 개발 서버가 src/cat/tuning.json 에 기본값과 다른 값만 기록한다 (npm run dev 로 띄운 경우만).
 */

const LABELS: Record<string, string> = {
  sit: '앉기',
  loaf: '식빵',
  curl: '자기',
  head: '고개·귀',
  gait: '걸음 (회전)',
  eyes: '눈 깜빡임',
};

/** 항목별 슬라이더 범위 — 기본값을 보고 대충 정한다 (각도는 rad, 길이는 m, 시간은 초) */
function range(key: string, v: number): [number, number, number] {
  if (/Alpha|roll|arch/i.test(key)) return [-3.2, 3.2, 0.01];
  if (/Hz/.test(key)) return [0.05, 2, 0.01];
  if (/Amp/.test(key) && Math.abs(v) < 0.05) return [0, 0.02, 0.0005];
  if (/T$/.test(key)) return [0.2, 5, 0.05];
  if (/stiff/.test(key)) return [2, 40, 0.5];
  if (/damping|Chance|Frac|earLead|wobble|turnStride/.test(key)) return [0, 1.5, 0.01];
  if (key === 'overReach') return [0.85, 1.1, 0.005];
  if (Math.abs(v) <= 0.5) return [Math.min(0, v * 3), Math.max(0.5, v * 3), 0.001];
  return [0, Math.max(1, v * 3), 0.01];
}

export function createTuningPanel(cat: Cat, actions: Record<string, () => void>) {
  const gui = new GUI({ title: '조정 (자세·고개)' });
  gui.close();
  const act = gui.addFolder('해 보기');
  for (const [name, fn] of Object.entries(actions)) act.add({ [name]: fn }, name);
  for (const [k, table] of Object.entries(TUNABLE)) {
    const f = gui.addFolder(LABELS[k] ?? k);
    f.close();
    for (const key of Object.keys(table)) {
      const [lo, hi, step] = range(key, DEFAULTS[k][key]);
      f.add(table, key, lo, hi, step).listen();
    }
    f.add(
      {
        기본값으로: () => {
          Object.assign(table, DEFAULTS[k]);
        },
      },
      '기본값으로',
    );
  }
  const status = { 상태: '' };
  gui.add(
    {
      '저장 (tuning.json)': async () => {
        try {
          const r = await fetch('/__tuning', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(changedValues()) });
          status.상태 = r.ok ? '저장했습니다' : '저장 실패: ' + (await r.text());
        } catch (e) {
          status.상태 = '저장 실패 (npm run dev 로 띄운 개발 서버에서만 저장된다): ' + e;
        }
      },
    },
    '저장 (tuning.json)',
  );
  gui.add({ '바뀐 값 복사': () => navigator.clipboard?.writeText(JSON.stringify(changedValues(), null, 2)) }, '바뀐 값 복사');
  gui.add(status, '상태').listen().disable();
  void cat;
  return gui;
}
