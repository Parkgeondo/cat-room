import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 개발 서버 전용: 게임 화면 '조정' 패널의 '저장'이 보낸 값을 src/cat/tuning.json 에 쓴다.
 * - 이 파일 하나에만 쓴다 (경로는 고정), 표 이름과 숫자 값만 받는다, 64KB 넘으면 거절
 * - `npm run dev` 는 --host 로 같은 와이파이의 다른 기기도 접속할 수 있으니, 그 기기에서도 저장할 수 있다는 점에 주의
 */
const TUNING_FILE = path.resolve(process.cwd(), 'src/cat/tuning.json');
const TABLES = new Set(['sit', 'loaf', 'curl', 'head', 'gait', 'eyes']);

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

/**
 * 개발 서버 전용: 게임 동작 굽기(__cat.bake)가 보낸 클립을 blender/bake/<이름>.json 에 쓴다.
 * 이름은 영문 소문자·숫자·_ 만, 30MB 넘으면 거절
 */
const BAKE_DIR = path.resolve(process.cwd(), 'blender/bake');
function saveBake() {
  return {
    name: 'cat-room-bake-save',
    configureServer(server) {
      server.middlewares.use('/__bake', (req, res) => {
        const name = new URL(req.url, 'http://x').searchParams.get('name') ?? '';
        if (req.method !== 'POST' || !/^[a-z0-9_]{1,40}$/.test(name)) {
          res.statusCode = 400;
          res.end('POST /__bake?name=<clip>');
          return;
        }
        const chunks = [];
        let size = 0;
        req.on('data', (c) => {
          size += c.length;
          if (size > 30 * 1024 * 1024) req.destroy();
          else chunks.push(c);
        });
        req.on('end', () => {
          try {
            const body = Buffer.concat(chunks).toString('utf8');
            JSON.parse(body);
            fs.mkdirSync(BAKE_DIR, { recursive: true });
            fs.writeFileSync(path.join(BAKE_DIR, `${name}.json`), body);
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
  plugins: [saveTuning(), saveBake()],
  // 굽기 파일이 바뀌어도 페이지를 다시 불러오지 않는다
  server: { watch: { ignored: ['**/blender/**'] } },
});
