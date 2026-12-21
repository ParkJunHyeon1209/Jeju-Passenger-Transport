// OCR 서버(scripts/ocr/ocr_server.py)용 Python 환경 — 저장소 맨 위에서:
//   npm run ocr      OCR 서버 켜기(http://127.0.0.1:8866). 이 창에서 Ctrl+C 를 누르면 꺼져요
// npm run setup 은 여기의 prepare()로 OCR 전용 Python 환경을 만들고 OCR 프로그램(약 1GB)을 설치해요.
// OCR 프로그램을 다른 Python과 섞지 않으려고 전용 환경(venv)에 담아요. 위치는 JEJU_OCR_VENV 로 바꿀 수 있어요.
// Windows 기본 위치 C:\devtools\paddleocr-venv-test 는 안내서와 scripts/ocr/*.py 사용법에 적힌 경로와 같아요.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const venv = process.env.JEJU_OCR_VENV
  || (win ? 'C:\\devtools\\paddleocr-venv-test' : join(homedir(), '.jeju', 'paddleocr-venv'));
const venvPython = win ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');

function works(command, args) {
  const r = spawnSync(command, [...args, '--version'], { encoding: 'utf8' });
  return r.status === 0 && /Python 3\.12/.test(`${r.stdout}${r.stderr}`);
}

/** Python 3.12 찾기. JEJU_PYTHON → py -3.12 → python3.12 → python 순서. 못 찾으면 null */
function findPython() {
  const tries = [
    process.env.JEJU_PYTHON && [process.env.JEJU_PYTHON, []],
    win && ['py', ['-3.12']],
    ['python3.12', []],
    ['python', []],
    win && ['C:\\devtools\\python312\\python.exe', []]
  ].filter(Boolean);
  return tries.find(([command, args]) => works(command, args)) || null;
}

function installed() {
  return existsSync(venvPython)
    && spawnSync(venvPython, ['-c', 'import paddleocr, cv2'], { stdio: 'ignore' }).status === 0;
}

/** OCR 전용 환경 만들기 + 설치. 이미 있으면 건너뜀. 성공하면 true */
export function prepare() {
  if (installed()) {
    console.log(`이미 설치되어 있어 건너뛰어요: ${venv}`);
    return true;
  }
  if (!existsSync(venvPython)) {
    const python = findPython();
    if (!python) {
      console.error('Python 3.12를 찾지 못했어요. 안내서 1장대로 설치한 뒤 npm run setup 을 다시 실행해 주세요.');
      console.error('설치했는데도 못 찾으면 JEJU_PYTHON 환경변수에 python.exe 경로를 넣고 다시 실행해 주세요.');
      return false;
    }
    console.log(`OCR 전용 Python 환경을 만들어요: ${venv}`);
    if (spawnSync(python[0], [...python[1], '-m', 'venv', venv], { stdio: 'inherit' }).status !== 0) return false;
  }
  console.log('OCR 프로그램을 설치해요(약 1GB, 처음에는 몇 분 걸려요)...');
  const pip = spawnSync(venvPython, ['-m', 'pip', 'install', '-r', join(root, 'scripts', 'ocr', 'requirements.txt')],
    { stdio: 'inherit' });
  return pip.status === 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!existsSync(venvPython)) {
    console.error(`OCR 전용 Python 환경이 없어요(${venv}). 먼저 npm run setup 을 실행해 주세요.`);
    process.exit(1);
  }
  const r = spawnSync(venvPython, [join(root, 'scripts', 'ocr', 'ocr_server.py'), ...process.argv.slice(2)],
    { cwd: root, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
