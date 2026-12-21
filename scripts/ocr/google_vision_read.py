"""② 글자 읽기 시험: 구글 Vision(문서 글자 읽기)으로 사진을 읽어 채점 도구가 읽는 JSON(예전 paddle_read.py와 같은 모양)을 남긴다.

출고 정비일지는 손글씨가 많아 PaddleOCR이 약하다(실제 사진 9장 25/56칸, "1개"→174).
손글씨에 강하다는 후보(구글 Vision·네이버 CLOVA)를 같은 사진으로 비교해 고르기로 해서(2026-12-18 결정) 만든 시험 도구다.
판독 엔진(백엔드)은 출고(2026-12-18)에 이어 입고도(2026-12-21) 구글로 읽고, PaddleOCR(paddle_read.py)은 지웠다.
입고 서류를 구글로 읽은 점수는 이 도구 + score_ocr.py로 낸다(아직 안 함).

- 운영과 같게 읽으려고 예전 paddle_read.py와 똑같이 긴 변 1600px, JPEG 85%로 줄여서 보낸다(vlm_split.as_uploaded_jpeg).
- 열쇠는 backend/data/ai.env의 GOOGLE_VISION_API_KEY 줄에서 읽는다. 주소(URL)가 아니라 요청 머리글로 보내고,
  화면·결과 파일 어디에도 남기지 않는다.
- 이미 결과 JSON이 있는 사진은 다시 보내지 않는다(같은 사진으로 무료 한도를 쓰지 않게). 다시 읽으려면 GOOGLE_FORCE=1
- 구글이 돌려준 원본 답은 <결과 폴더>/raw/에 남긴다(줄 나누기가 이상할 때 확인용).
- 비교: GOOGLE_COMPARE=<예전 paddle_read.py 결과 폴더>를 붙이면 사진마다 Paddle 줄과 구글 줄을 위아래로 보여 준다.

요금(2026-12-18 기준): 문서 글자 읽기는 매달 1,000장까지 무료, 넘으면 1,000장에 1.5달러.

실행(Git Bash, 저장소 맨 위에서). 새로 설치할 것 없이 시험용 환경으로 돌린다:
  GOOGLE_COMPARE=backend/target/ocr-real /c/devtools/paddleocr-venv-test/Scripts/python.exe \\
      scripts/ocr/google_vision_read.py backend/target/ocr-google <사진 또는 폴더> [...]
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vlm_split import AI_ENV, as_uploaded_jpeg  # noqa: E402

ENDPOINT = "https://vision.googleapis.com/v1/images:annotate"
KEY_NAME = "GOOGLE_VISION_API_KEY"
# 이 끊김 뒤에서 줄을 나눈다. SPACE·SURE_SPACE는 같은 줄의 띄어쓰기
LINE_BREAKS = {"EOL_SURE_SPACE", "LINE_BREAK", "HYPHEN"}
SPACES = {"SPACE", "SURE_SPACE"}


def api_key():
    """ai.env에서 구글 열쇠만 읽는다. #으로 꺼 둔 줄은 읽지 않는다(Cloudflare·OpenRouter 줄과 섞이지 않게)"""
    if not AI_ENV.exists():
        sys.exit(f"{AI_ENV} 파일이 없습니다")
    for line in AI_ENV.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if s.startswith(KEY_NAME + "="):
            key = s.split("=", 1)[1].strip()
            if key:
                return key
    sys.exit(f"ai.env에 {KEY_NAME}= 줄이 없거나 비어 있습니다")


def photos(args):
    for a in args:
        p = Path(a)
        if p.is_dir():
            yield from sorted(x for x in p.iterdir() if x.suffix.lower() in (".jpg", ".jpeg", ".png"))
        else:
            yield p


def call_vision(jpeg: bytes, key: str) -> dict:
    body = {
        "requests": [{
            "image": {"content": base64.b64encode(jpeg).decode("ascii")},
            # 문서·손글씨용 읽기. TEXT_DETECTION(간판·짧은 글자용)보다 줄·문단 구조가 자세하다
            "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
            # 한국어 서류라고 알려 준다. 숫자·영문 품번은 그대로 읽는다
            "imageContext": {"languageHints": ["ko"]},
        }]
    }
    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8", "X-goog-api-key": key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        # 구글 오류 문구(키 제한·API 꺼짐·결제 계정 없음 등)를 그대로 보여 준다. 열쇠 값은 오류 문구에 들어 있지 않다
        detail = e.read().decode("utf-8", "replace")
        try:
            detail = json.loads(detail)["error"]["message"]
        except (ValueError, KeyError, TypeError):
            pass
        raise RuntimeError(f"구글 오류 {e.code}: {detail}") from None


def _box(vertices):
    # 구글은 0인 좌표를 빼고 보낸다(예: {"y": 10}이면 x=0)
    xs = [v.get("x", 0) for v in vertices]
    ys = [v.get("y", 0) for v in vertices]
    return [min(xs), min(ys), max(xs), max(ys)]


def to_lines(response: dict):
    """구글 답(페이지 → 블록 → 문단 → 낱말 → 글자)을 paddle_read.py와 같은 글자 줄 목록으로 바꾼다

    줄 = 줄바꿈 끊김(LINE_BREAK·EOL_SURE_SPACE·HYPHEN)이 나오거나 문단이 끝날 때까지의 낱말들.
    줄 자신감 = 그 줄 낱말 자신감의 평균(Paddle은 줄마다 자신감 하나라 맞춰 비교하려고). 위치 = 낱말 위치를 모두 감싸는 상자.
    """
    lines = []
    pages = (response.get("fullTextAnnotation") or {}).get("pages") or []
    for page in pages:
        for block in page.get("blocks", []):
            for para in block.get("paragraphs", []):
                text, scores, boxes = "", [], []

                def close():
                    nonlocal text, scores, boxes
                    if text.strip():
                        xs1, ys1, xs2, ys2 = zip(*boxes)
                        lines.append({
                            "text": text.strip(),
                            "score": round(sum(scores) / len(scores), 3),
                            "box": [min(xs1), min(ys1), max(xs2), max(ys2)],
                        })
                    text, scores, boxes = "", [], []

                for word in para.get("words", []):
                    scores.append(word.get("confidence", 0))
                    boxes.append(_box(word.get("boundingBox", {}).get("vertices", [{}])))
                    end_line = False
                    for sym in word.get("symbols", []):
                        text += sym.get("text", "")
                        brk = ((sym.get("property") or {}).get("detectedBreak") or {}).get("type")
                        if brk in SPACES:
                            text += " "
                        elif brk == "HYPHEN":
                            text += "-"
                        if brk in LINE_BREAKS:
                            end_line = True
                    if end_line:
                        close()
                close()
    # paddle_read.py와 같은 순서(위에서 아래, 왼쪽에서 오른쪽)
    lines.sort(key=lambda l: (round(l["box"][1] / 15), l["box"][0]))
    return lines


def average_score(lines):
    """paddle_read.average_score와 같은 규칙(글자 없는 줄은 뺌). paddle을 불러오지 않으려고 따로 둔다"""
    read = [l["score"] for l in lines if l["text"].strip()]
    return sum(read) / len(read) if read else 0


def show(title, lines):
    print(f"  [{title}] {len(lines)}줄, 평균 자신감 {average_score(lines):.2f}")
    for l in lines:
        print(f"    {l['score']:.2f}  {l['text']}")


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    out_dir = Path(sys.argv[1])
    (out_dir / "raw").mkdir(parents=True, exist_ok=True)
    force = os.environ.get("GOOGLE_FORCE") == "1"
    compare = os.environ.get("GOOGLE_COMPARE")
    key = api_key()
    sent = 0

    for path in photos(sys.argv[2:]):
        out = out_dir / (path.stem + ".json")
        print(f"\n=== {path.name}")
        if out.exists() and not force:
            result = json.loads(out.read_text(encoding="utf-8"))
            print("  (전에 읽은 결과를 씀. 다시 보내려면 GOOGLE_FORCE=1)")
        else:
            jpeg = as_uploaded_jpeg(path)
            t = time.time()
            try:
                response = call_vision(jpeg, key)
            except RuntimeError as e:
                print(f"  {e}")
                continue
            sent += 1
            seconds = round(time.time() - t, 2)
            answer = (response.get("responses") or [{}])[0]
            if "error" in answer:
                print(f"  구글 오류: {answer['error'].get('message')}")
                continue
            (out_dir / "raw" / (path.stem + ".json")).write_text(
                json.dumps(answer, ensure_ascii=False, indent=1), encoding="utf-8")
            page = ((answer.get("fullTextAnnotation") or {}).get("pages") or [{}])[0]
            result = {
                "file": path.name,
                "seconds": seconds,
                "size": [page.get("width", 0), page.get("height", 0)],
                "lines": to_lines(answer),
            }
            out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"  ({seconds}초)")

        if compare:
            paddle = Path(compare) / (path.stem + ".json")
            if paddle.exists():
                show("Paddle", json.loads(paddle.read_text(encoding="utf-8"))["lines"])
            else:
                print(f"  [Paddle] {paddle} 없음")
        show("Google", result["lines"])

    print(f"\n이번에 구글에 보낸 사진: {sent}장")


if __name__ == "__main__":
    main()
