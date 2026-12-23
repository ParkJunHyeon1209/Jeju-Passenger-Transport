import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 내 PC 전용 개발 PostgreSQL(aica-site scripts/postgres.mjs 와 같은 방식).
// 설치된 PostgreSQL 프로그램(initdb · pg_ctl · psql)만 빌려 backend/data/postgres 에 jeju 전용 서버를 만들고 켭니다
// (포트 5434, 계정 jeju, DB jeju). 컴퓨터에 원래 있던 PostgreSQL 서버(보통 5432)와 그 비밀번호는 쓰지 않습니다.
// 5433은 aica-site 개발 DB가 쓰므로 피했습니다. 다른 포트가 필요하면 JEJU_PG_PORT 환경변수로 정합니다.
// 접속 정보는 backend/data/postgres.env(Git 제외)에 적고, 백엔드는 켤 때 이 파일을 읽습니다(application.yml spring.config.import).
//   npm run db:setup   처음 한 번: 만들고 켜기(이미 있으면 켜기만, 빠진 개발용 로그인 비밀번호는 채움)
//   npm run db:start · db:stop · db:status

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = join(root, 'backend', 'data');
const cluster = join(data, 'postgres');
const envFile = join(data, 'postgres.env');
const HOST = '127.0.0.1';
const USER = 'jeju';
const DATABASE = 'jeju';
const windows = process.platform === 'win32';
const exe = name => name + (windows ? '.exe' : '');
const defaultPort = () => Number(process.env.JEJU_PG_PORT || 5434);

/** postgres.env → 이름=값(없으면 null) */
export function postgresEnv() {
  if (!existsSync(envFile)) return null;
  const env = {};
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at > 0 && !line.startsWith('#')) env[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return env.DB_URL ? env : null;
}

/**
 * 가상 계정의 개발용 로그인 비밀번호가 없으면 만들어 postgres.env 끝에 붙인다. 이미 쓰던 개발 DB도 지우지 않고 바뀌게
 * 켤 때마다 본다. 값은 화면(터미널)에 찍지 않고 파일에서만 본다. 앞의 글자는 "숫자만" 비밀번호가 되지 않게 붙인다.
 */
function ensureDevPassword(env) {
  if (env.APP_DEV_PASSWORD) return;
  const before = readFileSync(envFile, 'utf8');
  appendFileSync(envFile, [
    (before.endsWith('\n') ? '' : '\n') + '# 가상 계정(mech.a ~ admin.b)이 함께 쓰는 개발용 로그인 비밀번호입니다.',
    `APP_DEV_PASSWORD=jeju-${randomBytes(5).toString('hex')}`,
    ''
  ].join('\n'));
  console.log(`개발용 로그인 비밀번호를 만들었어요. 값은 ${envFile} 의 APP_DEV_PASSWORD 줄에서 보세요.`);
}

function port(env) {
  const match = /:(\d+)\//.exec(env?.DB_URL || '');
  return match ? Number(match[1]) : defaultPort();
}

/** initdb · pg_ctl 이 있는 폴더: PG_BIN → PATH → 기본 설치 위치(새 버전 먼저) */
function findBin() {
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(process.env.PG_BIN);
  candidates.push(...(process.env.PATH || '').split(delimiter).filter(Boolean));
  const roots = windows ? ['C:\\Program Files\\PostgreSQL']
    : ['/Applications/Postgres.app/Contents/Versions', '/opt/homebrew/opt', '/usr/local/opt', '/usr/lib/postgresql'];
  for (const base of roots) {
    if (!existsSync(base)) continue;
    const versions = readdirSync(base).map(name => ({ name, n: Number((/(\d+)/.exec(name) || [])[1] || 0) }))
      .sort((a, b) => b.n - a.n);
    for (const v of versions) candidates.push(join(base, v.name, 'bin'));
  }
  const found = candidates.find(dir => existsSync(join(dir, exe('pg_ctl'))) && existsSync(join(dir, exe('initdb'))));
  if (!found) {
    throw new Error('PostgreSQL 프로그램(initdb · pg_ctl)을 찾지 못했어요. PostgreSQL 16 이상을 설치하거나 '
      + 'PG_BIN 환경변수에 bin 폴더를 적어 주세요. 설치할 때 정하는 postgres 비밀번호는 여기서 쓰지 않아요.');
  }
  return found;
}

function run(bin, tool, args, options = {}) {
  const result = spawnSync(join(bin, exe(tool)), args, {
    encoding: 'utf8', stdio: options.quiet ? 'ignore' : ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      // macOS: 로캘 환경변수가 없으면 서버가 "postmaster became multithreaded during startup"으로 멈춘다(클러스터는 --locale=C)
      ...(process.platform !== 'win32' && !process.env.LC_ALL ? { LC_ALL: 'C' } : {}),
      ...(options.password ? { PGPASSWORD: options.password } : {})
    }
  });
  if (result.error) throw result.error;
  return result;
}

function ready(bin, p) {
  return run(bin, 'pg_isready', ['-h', HOST, '-p', String(p)], { quiet: true }).status === 0;
}

function ours(bin) {
  return existsSync(join(cluster, 'PG_VERSION')) && run(bin, 'pg_ctl', ['status', '-D', cluster], { quiet: true }).status === 0;
}

function setup() {
  const bin = findBin();
  mkdirSync(data, { recursive: true });
  if (!existsSync(join(cluster, 'PG_VERSION'))) {
    const p = defaultPort();
    if (ready(bin, p)) {
      throw new Error(`포트 ${p}번을 다른 PostgreSQL이 이미 쓰고 있어요. JEJU_PG_PORT 환경변수로 다른 포트(예: 5436)를 정한 뒤 다시 실행해 주세요.`);
    }
    const password = randomBytes(18).toString('base64url');
    const pwfile = join(data, `postgres-pw-${process.pid}.txt`);
    writeFileSync(pwfile, password, { mode: 0o600 });
    try {
      console.log(`jeju 전용 PostgreSQL을 처음 만들어요: ${cluster}`);
      const init = run(bin, 'initdb', ['-D', cluster, '-U', USER, '-A', 'scram-sha-256', `--pwfile=${pwfile}`, '-E', 'UTF8', '--locale=C']);
      if (init.status !== 0) throw new Error(`initdb 실패:\n${init.stdout}${init.stderr}`);
    } finally {
      rmSync(pwfile, { force: true });
    }
    writeFileSync(envFile, [
      '# npm run db:setup 이 만든 내 PC 전용 개발 DB 접속 정보입니다. 커밋하지 마세요(backend/data/ 는 Git 제외).',
      '# 백엔드는 켤 때 이 파일을 읽습니다(IntelliJ ▶ 실행 · npm start 모두).',
      `DB_URL=jdbc:postgresql://${HOST}:${p}/${DATABASE}`,
      `DB_USERNAME=${USER}`,
      `DB_PASSWORD=${password}`,
      '# 개발 DB라서 가상 계정의 개발용 비밀번호 + 빈 DB에 초기 데이터(DB v4) 넣기를 켭니다. 운영 서버에는 이 파일이 없습니다.',
      'APP_DEV_LOGIN_ENABLED=true',
      'APP_SEED_ENABLED=true',
      ''
    ].join('\n'), { mode: 0o600 });
  } else if (!postgresEnv()) {
    throw new Error('backend/data/postgres 는 있는데 접속 정보(backend/data/postgres.env)가 없어요. '
      + '서버를 끄고(npm run db:stop) backend/data/postgres 폴더를 지운 뒤 다시 npm run db:setup 해 주세요.');
  }
  start();
}

export function start() {
  const env = postgresEnv();
  if (!env) throw new Error('개발 PostgreSQL이 아직 없어요. 먼저 npm run db:setup 을 실행해 주세요.');
  ensureDevPassword(env);
  const bin = findBin();
  const p = port(env);
  if (!ours(bin)) {
    if (ready(bin, p)) {
      throw new Error(`포트 ${p}번을 다른 PostgreSQL이 쓰고 있어요. 그 서버를 끄거나 backend/data/postgres.env 의 포트를 바꾼 뒤 다시 실행해 주세요.`);
    }
    console.log(`jeju 전용 PostgreSQL을 켜요(포트 ${p})...`);
    const started = run(bin, 'pg_ctl', ['start', '-w', '-t', '60', '-D', cluster, '-l', join(data, 'postgres.log'), '-o', `-p ${p}`], { quiet: true });
    if (started.status !== 0) throw new Error(`PostgreSQL을 켜지 못했어요. 자세한 내용: ${join(data, 'postgres.log')}`);
  }
  const password = env.DB_PASSWORD;
  const exists = run(bin, 'psql', ['-h', HOST, '-p', String(p), '-U', USER, '-d', 'postgres', '-tAc',
    `SELECT 1 FROM pg_database WHERE datname = '${DATABASE}'`], { password });
  if (exists.status !== 0) throw new Error(`PostgreSQL에 접속하지 못했어요:\n${exists.stderr}`);
  if (exists.stdout.trim() !== '1') {
    const created = run(bin, 'createdb', ['-h', HOST, '-p', String(p), '-U', USER, '-E', 'UTF8', '-T', 'template0', DATABASE], { password });
    if (created.status !== 0) throw new Error(`데이터베이스를 만들지 못했어요:\n${created.stderr}`);
    console.log(`데이터베이스를 만들었어요: ${DATABASE}`);
  }
  console.log(`PostgreSQL 준비됨: ${HOST}:${p}/${DATABASE} (계정 ${USER}). 접속 정보: ${envFile}`);
}

function stop() {
  const bin = findBin();
  if (!ours(bin)) { console.log('jeju 전용 PostgreSQL은 꺼져 있어요.'); return; }
  const stopped = run(bin, 'pg_ctl', ['stop', '-m', 'fast', '-D', cluster], { quiet: true });
  if (stopped.status !== 0) throw new Error('PostgreSQL을 끄지 못했어요.');
  console.log('jeju 전용 PostgreSQL을 껐어요.');
}

function status() {
  const env = postgresEnv();
  if (!env) { console.log('개발 PostgreSQL 없음. 백엔드를 켜기 전에 npm run db:setup 을 한 번 실행해 주세요.'); return; }
  console.log(`${ours(findBin()) ? '켜져 있음' : '꺼져 있음'} · ${env.DB_URL} (계정 ${env.DB_USERNAME}) · 폴더 ${cluster}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const commands = { setup, start, stop, status };
  const command = commands[process.argv[2]];
  try {
    if (!command) throw new Error('setup, start, stop, status 중 하나를 적어 주세요.');
    command();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
