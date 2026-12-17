#!/usr/bin/env bash
# 화면 없이 API만으로 흐름 한 바퀴 보기(Git Bash에서 실행).
#   정비원: 입고 사진 등록 → 판독 기다리기 → 결과 확인 → 확인 누르기
#   관리팀: 검토 대기 문서의 확인 항목 보기, 첫 화면 숫자 보기
# 백엔드를 local 프로필로 켠 뒤:  bash scripts/api-flow.sh [백엔드 주소]
set -euo pipefail
B=${1:-http://localhost:8080}
# 개발용 로그인 비밀번호는 npm run db:setup 이 만든 파일에서 읽는다. 값은 출력하지 않는다
PW=$(grep '^APP_DEV_PASSWORD=' "$(dirname "$0")/../backend/data/postgres.env" 2> /dev/null | head -1 | cut -d= -f2- | tr -d '\r' || true)
if [ -z "$PW" ]; then
  echo "개발용 로그인 비밀번호가 없습니다. npm run db:setup을 실행하고 npm start를 다시 켠 뒤 해 주세요."
  exit 1
fi
WORK=$(mktemp -d)
# Windows용 curl은 /tmp 같은 Git Bash 경로를 못 읽으므로 C:/… 형식으로 바꾼다
command -v cygpath > /dev/null && WORK=$(cygpath -m "$WORK")
trap 'rm -rf "$WORK"' EXIT

login() { # $1 쿠키 파일, $2 이메일
  curl -s -c "$1" -b "$1" "$B/api/auth/me" > /dev/null          # XSRF-TOKEN 쿠키 받기
  curl -s -c "$1" -b "$1" -H "X-XSRF-TOKEN: $(token "$1")" -H "Content-Type: application/json" \
       -d "{\"email\":\"$2\",\"password\":\"$PW\"}" "$B/api/auth/login" > /dev/null
}
token() { grep XSRF-TOKEN "$1" | awk '{print $7}'; }
items() { grep -oE '"rawName":"[^"]*"|"mappingMethod":"[^"]*"' | sed 's/"rawName"://; s/"mappingMethod"://' | paste - -; }

echo "1) 정비원(mech.a) 로그인, 입고 서류 사진 등록"
login "$WORK/m" mech.a@example.com
printf '\xff\xd8\xff\xe0 fake jpeg' > "$WORK/photo.jpg"      # 시뮬레이션 판독은 사진 내용을 보지 않음
CREATED=$(curl -s -b "$WORK/m" -c "$WORK/m" -H "X-XSRF-TOKEN: $(token "$WORK/m")" \
          -F direction=IN -F "photo=@$WORK/photo.jpg;type=image/jpeg" "$B/api/documents/mine")
ID=$(echo "$CREATED" | grep -oE '^\{"id":[0-9]+' | grep -oE '[0-9]+')
echo "   문서 id=$ID, 판독 대기"

echo "2) 판독 기다리기(백그라운드 작업)"
for _ in $(seq 1 15); do
  DOC=$(curl -s -b "$WORK/m" "$B/api/documents/mine/$ID")
  echo "$DOC" | grep -q '"readStatus":"DONE"\|"readStatus":"FAILED"' && break
  sleep 1
done
echo "$DOC" | grep -oE '"readStatus":"[A-Z]+"'
echo "   품목(원문 품명 / 표준코드 정한 방법):"
echo "$DOC" | items | sed 's/^/     /'

echo "3) 정비원 확인 → 검토 대기"
curl -s -b "$WORK/m" -c "$WORK/m" -H "X-XSRF-TOKEN: $(token "$WORK/m")" -X POST "$B/api/documents/mine/$ID/confirm" \
  | grep -oE '"status":"[A-Z_]+"'

echo "4) 관리팀(admin.a) 로그인, 검토 화면 값"
login "$WORK/a" admin.a@example.com
DETAIL=$(curl -s -b "$WORK/a" "$B/api/documents/$ID")
echo "$DETAIL" | grep -oE '"canApprove":(true|false)|"blockingLineCount":[0-9]+'
echo "   막는 확인 항목:"
echo "$DETAIL" | grep -oE '"code":"[A-Z_]+","label":"[^"]*","blocking":true' | sed 's/^/     /' | sort -u

echo "5) 관리팀 첫 화면 숫자"
curl -s -b "$WORK/a" "$B/api/report/dashboard"; echo
echo "이어서 브라우저(화면 초안) 또는 docs/api.md 의 검토 API로 후보 고르기·부품 아님·승인을 해 보세요."
