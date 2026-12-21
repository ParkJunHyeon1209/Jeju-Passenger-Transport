#!/usr/bin/env bash
# AI 판독 연결(Git Bash에서 실행). Cloudflare 계정 ID와 API 키만 붙여 넣으면 나머지는 알아서 넣는다.
#   - 설정 3개(ai.base_url · ai.model · reading.mode)는 개발 DB에 저장
#   - 사진 글자는 구글 Vision이 읽는다. 열쇠는 backend/data/ai.env의 GOOGLE_VISION_API_KEY 줄(이 스크립트는 건드리지 않음)
#   - API 키는 backend/data/ai.env(Git 제외)에만 저장. 화면과 명령 기록에 남기지 않는다
# npm start로 백엔드를 켠 뒤:  bash scripts/ai-setup.sh [백엔드 주소]
set -euo pipefail
cd "$(dirname "$0")/.."

B=${1:-http://localhost:8080}
MODEL="@cf/qwen/qwen3.8-27b"
ENV_FILE=backend/data/ai.env
DB_ENV=backend/data/postgres.env   # 개발용 로그인 비밀번호(APP_DEV_PASSWORD)가 있는 곳. 값은 출력하지 않는다

WORK=$(mktemp -d)
# Windows용 curl은 /tmp 같은 Git Bash 경로를 못 읽으므로 C:/… 형식으로 바꾼다(api-flow.sh와 같음)
command -v cygpath > /dev/null && WORK=$(cygpath -m "$WORK")
trap 'rm -rf "$WORK"' EXIT
C="$WORK/cookie"

clean() { printf '%s' "$1" | tr -d '[:space:]'; }   # 붙여 넣을 때 딸려 온 빈칸·줄바꿈 지우기
token() { grep XSRF-TOKEN "$C" | awk '{print $7}'; }
send() { # $1 방식, $2 주소, $3 본문 → 응답 번호만
  curl -s -o /dev/null -w '%{http_code}' -b "$C" -c "$C" -H "X-XSRF-TOKEN: $(token)" \
       -H "Content-Type: application/json" -X "$1" -d "$3" "$B$2" || true
}
put() {
  local code
  code=$(send PUT "/api/settings/$1" "{\"value\":\"$2\"}")
  if [ "$code" != 200 ]; then
    echo "$1 설정을 저장하지 못했습니다(응답 $code). API 키는 저장하지 않았습니다."
    exit 1
  fi
}

# 값을 다 입력한 뒤에 실패하지 않게 백엔드부터 확인한다
if ! curl -s -o /dev/null -m 5 -c "$C" "$B/api/auth/me"; then
  echo "백엔드가 꺼져 있습니다. 다른 창에서 npm start를 실행한 뒤 다시 해 주세요."
  exit 1
fi

PW=$(grep '^APP_DEV_PASSWORD=' "$DB_ENV" 2> /dev/null | head -1 | cut -d= -f2- | tr -d '\r' || true)
if [ -z "$PW" ]; then
  echo "개발용 로그인 비밀번호가 없습니다. npm run db:setup을 실행하고 npm start를 다시 켠 뒤 해 주세요."
  exit 1
fi

echo "붙여 넣기는 마우스 오른쪽 버튼 또는 Shift+Insert 입니다."
read -rp "Cloudflare 계정 ID: " ID
ID=$(clean "$ID")
if ! [[ "$ID" =~ ^[0-9a-fA-F]{32}$ ]]; then
  echo "계정 ID는 숫자와 a~f로 된 32글자입니다. 다시 확인해 주세요."
  exit 1
fi

KEY=""
CHANGE_KEY=y
if [ -f "$ENV_FILE" ] && grep -q '^APP_AI_API_KEY=.' "$ENV_FILE"; then
  read -rp "API 키가 이미 있습니다. 바꿀까요? (y/N): " CHANGE_KEY
fi
if [[ "$CHANGE_KEY" =~ ^[yY]$ ]]; then
  read -rsp "API 키 (화면에 보이지 않습니다): " KEY
  echo
  KEY=$(clean "$KEY")
  if [ -z "$KEY" ]; then
    echo "API 키가 비어 있습니다."
    exit 1
  fi
fi

code=$(send POST /api/auth/login "{\"email\":\"admin.a@example.com\",\"password\":\"$PW\"}")
if [ "$code" != 200 ]; then
  echo "관리팀 계정(admin.a)으로 로그인하지 못했습니다(응답 $code)."
  echo "npm start를 다시 켜 보세요. admin.a의 비밀번호를 따로 바꿨다면 이 스크립트로는 들어갈 수 없습니다."
  exit 1
fi
put ai.base_url "https://api.cloudflare.com/client/v4/accounts/$ID/ai/v1"
put ai.model "$MODEL"
put reading.mode AI

if [ -n "$KEY" ]; then
  mkdir -p "$(dirname "$ENV_FILE")"
  # 다른 줄은 그대로 두고 키 줄만 바꾼다
  { [ ! -f "$ENV_FILE" ] || grep -v '^APP_AI_API_KEY=' "$ENV_FILE" || true; } > "$ENV_FILE.new"
  printf 'APP_AI_API_KEY=%s\n' "$KEY" >> "$ENV_FILE.new"
  mv "$ENV_FILE.new" "$ENV_FILE"
  echo "저장했습니다. 키는 켤 때 읽으므로 npm start 창을 Ctrl+C로 끄고 다시 켜 주세요."
else
  echo "저장했습니다. API 키는 그대로 두었습니다."
fi
grep -q '^GOOGLE_VISION_API_KEY=.' "$ENV_FILE" 2>/dev/null \
  || echo "구글 Vision 열쇠(GOOGLE_VISION_API_KEY)가 $ENV_FILE 에 없습니다. 없으면 OCR 없이 AI가 사진만 보고 읽습니다."
