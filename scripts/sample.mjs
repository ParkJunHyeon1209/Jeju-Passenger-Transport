// npm run db:sample — 내 PC 개발 DB에 지난 7일의 가상 입출고 기록 30건을 넣어요(seed/SampleDocumentLoader).
// 이미 쓰던 개발 DB에도 들어가고, 있던 문서는 그대로 둬요. 두 번 실행해도 한 번만 들어가요. 서버를 켜 둔 채 실행해도 돼요.
// 가짜 기록이 다른 DB(운영 등)에 들어가지 않게, 환경변수로 정한 DB·사진 저장소는 무시하고 npm run db:setup 으로 만든 DB에만 넣어요.
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start as startPostgres } from './postgres.mjs';

const backend = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'backend');
const win = process.platform === 'win32';

try {
  startPostgres();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const env = { ...process.env };
for (const name of ['DB_URL', 'DB_USERNAME', 'DB_PASSWORD', 'APP_PHOTO_STORE', 'SPRING_PROFILES_ACTIVE']) delete env[name];
Object.assign(env, {
  APP_SEED_DOCUMENTS: 'true',
  APP_READING_SCHEDULER_ENABLED: 'false', // 켜 둔 서버의 판독 작업을 가로채지 않게
  PORT: '0', // 켜 둔 서버(8080)와 부딪히지 않게 빈 포트로
  SERVER_ADDRESS: '127.0.0.1'
});

console.log('가상 입출고 기록을 넣어요. 1분쯤 걸리고, 다 넣으면 저절로 끝나요.');
// Windows는 backend\mvnw.cmd 를 전체 경로로, macOS · Linux는 ./mvnw (start.mjs 와 같은 방식)
const options = { cwd: backend, env, stdio: 'inherit' };
const result = win ? spawnSync(join(backend, 'mvnw.cmd'), ['-B', '-ntp', 'spring-boot:run'], { ...options, shell: true })
  : spawnSync('./mvnw', ['-B', '-ntp', 'spring-boot:run'], options);
if (result.error) console.error(result.error.message);
if (result.status !== 0) console.error('가상 입출고 기록을 넣지 못했어요. 위의 오류 내용을 확인해 주세요.');
process.exit(result.status ?? 1);
