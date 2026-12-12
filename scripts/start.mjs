// jeju 실행(aica-site scripts/start.mjs 와 같은 방식) — 저장소 맨 위에서:
//   npm start            개발 DB를 켜고, 백엔드(http://localhost:8080)와 화면(http://localhost:5173)을 같이 켜요
//   npm run backend      백엔드만(개발 DB 포함)
//   npm run front        화면만
// 이 창에서 Ctrl+C 를 누르면 같이 꺼져요. 개발 DB는 계속 켜져 있어요(끄기: npm run db:stop).
// DB: DB_URL 을 환경변수로 직접 정했으면 그 DB, 아니면 npm run db:setup 으로 만든 개발 PostgreSQL(backend/data/postgres.env, 꺼져 있으면 켬).
// 백엔드는 접속 정보를 backend/data/postgres.env 에서 직접 읽으므로 여기서 넘기지 않아요(IntelliJ ▶ 실행과 같은 값).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { postgresEnv, start as startPostgres } from './postgres.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const frontend = join(root, 'frontend');
const win = process.platform === 'win32';
const which = process.argv[2] || 'all';
const children = [];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(name, command, args, options) {
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  child.on('error', error => console.error(`${name}: ${error.message}`));
  child.on('exit', code => {
    if (code) console.error(`${name}이(가) 꺼졌어요(코드 ${code}).`);
  });
  children.push(child);
  return child;
}

function startBackend() {
  if (!process.env.DB_URL) {
    if (!postgresEnv()) fail('개발 PostgreSQL이 아직 없어요. 먼저 npm run db:setup 을 실행해 주세요.');
    try {
      startPostgres();
    } catch (error) {
      fail(error.message);
    }
  }
  console.log('백엔드: http://localhost:8080  — 처음 켤 때는 Maven과 부품을 받느라 몇 분 걸려요');
  // Windows는 backend\mvnw.cmd 를 전체 경로로(현재 폴더 실행을 막아 둔 PC도 됨), macOS · Linux는 ./mvnw
  if (win) run('백엔드', join(backend, 'mvnw.cmd'), ['-B', '-ntp', 'spring-boot:run'], { cwd: backend, shell: true });
  else run('백엔드', './mvnw', ['-B', '-ntp', 'spring-boot:run'], { cwd: backend });
}

function startFront() {
  const npm = win ? 'npm.cmd' : 'npm';
  if (!existsSync(join(frontend, 'node_modules'))) {
    console.log('화면 부품이 없어 먼저 받아요(npm install)...');
    const installed = spawnSync(npm, ['install', '--no-audit', '--no-fund'], { cwd: frontend, stdio: 'inherit', shell: win });
    if (installed.status !== 0) fail('화면 부품을 받지 못했어요(frontend 에서 npm install).');
  }
  // 5173이 이미 쓰이고 있으면 Vite가 다음 빈 포트(5174 …)를 골라 아래에 주소를 보여 줘요
  console.log('화면: http://localhost:5173 (다른 화면이 쓰고 있으면 아래 Vite가 알려 주는 주소)');
  run('화면', npm, ['run', 'dev'], { cwd: frontend, shell: win });
}

if (!['all', 'backend', 'front'].includes(which)) fail('사용법: npm start · npm run backend · npm run front');
if (which !== 'front') startBackend();
if (which !== 'backend') startFront();

// Ctrl+C: 켠 것들을 같이 끔. Windows는 mvnw.cmd → java 처럼 프로세스가 이어져 있어 묶음(/T)으로 끔
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of children) {
      if (child.exitCode !== null) continue;
      if (win) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill(signal);
    }
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
