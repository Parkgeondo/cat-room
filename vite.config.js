import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 개발 서버 전용: 게임 화면 '조정' 패널의 '저장'이 보낸 값을 src/cat/tuning.json 에 쓴다.
 * - 이 파일 하나에만 쓴다 (경로는 고정), 표 이름과 숫자 값만 받는다, 64KB 넘으면 거절
 * - `npm run dev` 는 --host 로 같은 와이파이의 다른 기기도 접속할 수 있으니, 그 기기에서도 저장할 수 있다는 점에 주의
 */
const TUNING_FILE = path.resolve(process.cwd(), 'src/cat/tuning.json');
const TABLES = new Set(['sit', 'loaf', 'curl', 'head', 'gait']);

function saveTuning() {
  return {
    name: 'cat-room-tuning-save',
    configureServer(server) {
      server.middlewares.use('/__tuning', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('POST only');
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 65536) req.destroy();
        });
        req.on('end', () => {
          try {
            const data = JSON.parse(body);
            const clean = {};
            for (const [table, values] of Object.entries(data)) {
              if (!TABLES.has(table) || typeof values !== 'object' || values === null) continue;
              for (const [key, v] of Object.entries(values)) {
                if (typeof v === 'number' && Number.isFinite(v) && /^[A-Za-z]\w*$/.test(key)) (clean[table] ??= {})[key] = v;
              }
            }
            fs.writeFileSync(TUNING_FILE, JSON.stringify(clean, null, 2) + '\n');
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveTuning()],
});
