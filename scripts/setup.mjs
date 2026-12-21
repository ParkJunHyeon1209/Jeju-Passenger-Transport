// npm run setup — 처음 한 번만. 처음 온 사람이 명령 하나로 화면에서 바로 해 볼 수 있게 아래 네 가지를 차례로 해요.
//   1) 개발 DB 만들고 켜기 (npm run db:setup 과 같음. 이미 있으면 켜기만)
//   2) 화면을 목데이터 대신 실제 백엔드에 연결 (frontend/.env.development.local 에 VITE_API_MOCKING=disabled)
//   3) 테이블 · 초기 데이터(DB v4) · 가상 입출고 기록 30건 넣기 (npm run db:sample 과 같음. 빈 DB면 테이블과 초기 데이터부터 만듦)
//   4) 사진 판독용 OCR 전용 Python 환경 만들고 OCR 프로그램 설치 (scripts/ocr.mjs. 판독은 꼭 필요해서 실패하면 오류로 끝냄)
// 끝나면 npm start 로 켜요. 두 번 실행해도 같은 것을 또 넣지 않아요.
// Cloudflare 연결(scripts/ai-setup.sh)은 키를 직접 붙여 넣어야 해서 여기에 넣지 않아요.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare as prepareOcr } from './ocr.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontEnv = join(root, 'frontend', '.env.development.local');

function step(title, script, args = []) {
  console.log(`\n=== ${title} ===`);
  const result = spawnSync(process.execPath, [join(root, 'scripts', script), ...args], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\n'${title}'에서 멈췄어요. 위의 오류 내용을 확인한 뒤 npm run setup 을 다시 실행해 주세요.`);
    process.exit(result.status ?? 1);
  }
}

step('1/4 개발 DB 만들기', 'postgres.mjs', ['setup']);

console.log('\n=== 2/4 화면을 실제 백엔드에 연결 ===');
// 이미 VITE_API_MOCKING 을 정해 둔 사람(목데이터로 화면만 보는 프론트 작업 등)의 값은 덮어쓰지 않아요
if (existsSync(frontEnv) && /^VITE_API_MOCKING=/m.test(readFileSync(frontEnv, 'utf8'))) {
  console.log(`이미 정해져 있어 그대로 둬요: ${frontEnv}`);
} else {
  const before = existsSync(frontEnv) ? readFileSync(frontEnv, 'utf8') : '';
  writeFileSync(frontEnv, `${before}${before && !before.endsWith('\n') ? '\n' : ''}VITE_API_MOCKING=disabled\n`);
  console.log(`만들었어요: ${frontEnv}`);
}

step('3/4 테이블 · 초기 데이터 · 가상 입출고 기록 넣기 (처음에는 Maven을 받느라 몇 분 걸려요)', 'sample.mjs');

console.log('\n=== 4/4 OCR 전용 Python 환경 (사진 판독) ===');
if (!prepareOcr()) {
  console.error('\nOCR 환경을 준비하지 못했어요. 위의 안내대로 고친 뒤 npm run setup 을 다시 실행해 주세요(앞에서 끝난 단계는 건너뜀).');
  process.exit(1);
}

console.log('\n준비가 끝났어요. 안내서 2장 "켜기"대로 npm start 와 npm run ocr 을 각각 켜 주세요.');
